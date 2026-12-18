#!/usr/bin/env python3
"""混合检索：BM25（中文 bigram+词典扩展）+ 向量点积（若已生成）RRF 融合。

规则落实：
- 分流隔离 mode=education 全部可检；mode=clue 强制过滤 APPENDIX_4 与
  ERADICATED，只留现存且 qa_enabled=1 的病种块（总览/时间线也不进）。
- 相关性门槛 S_ev>=0.35：有向量时 S_ev=向量点积（余弦）；无向量时用
  BM25 归一分 1-exp(-bm25/8) 代替并在结果里注明 score_type。
  低于门槛拒答，走模板，绝不让大模型自由发挥。
- 证据块编号 [1][2]... 供生成时强制引用；validate_output() 正则拦截
  诊断/剂量违规词。
- 检索分只做门槛与证据排序，不混入疾病临床匹配排名。
纯标准库。用法：python3 retrieval/hybrid_search.py "拉淘米水样大便" [--mode clue] [--top 5]
"""
import argparse, json, math, re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
THRESHOLD = 0.35
# 口语 -> 文档术语扩展（向量就绪后由语义召回兜底，BM25 路先靠词典）
SYNONYMS = {
    "淘米水": "米泔水", "眼珠子后面疼": "眼眶后痛 眼后痛", "眼睛后面疼": "眼眶后痛 眼后痛",
    "小虫咬": "蜱 恙螨 叮咬", "被狗咬": "犬咬伤 狂犬病 冲洗", "拉肚子": "腹泻",
    "出疹子": "皮疹 出疹", "发烧": "发热", "蛇咬": "蛇咬伤", "打摆子": "疟疾 寒战",
    "小儿麻痹": "脊髓灰质炎", "痨病": "结核病", "非典": "冠状病毒 新冠 MERS",
    "淋巴结肿": "淋巴结肿大 腺鼠疫", "脖子": "颈部 淋巴结",
}
STOP = {"什么", "怎么", "哪些", "是否", "如何", "为什么", "哪个", "多少", "算不", "是不是", "有没有"}
VIOLATION_RE = re.compile(
    r"确诊为|确诊是|诊断为|你得了|你患有|每日\s*\d+\s*次|每次\s*\d+\s*(片|粒|mg|毫克|ml)"
    r"|口服\s*\d|服用\s*\d+\s*(片|粒|mg)")


def tokenize(text: str):
    text = text.lower()
    tokens = re.findall(r"[a-z0-9]+(?:[-.][a-z0-9]+)?", text)
    for run in re.findall(r"[一-鿿]+", text):
        tokens += [run[i:i + 2] for i in range(len(run) - 1)]  # bigram
    return [t for t in tokens if t not in STOP]


def expand(query: str) -> str:
    extra = [v for k, v in SYNONYMS.items() if k in query]
    return query + " " + " ".join(extra)


class Index:
    def __init__(self):
        self.chunks = [json.loads(l) for l in
                       (DATA / "chunks.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
        self.docs = [Counter(tokenize(c["text"])) for c in self.chunks]
        self.doc_len = [sum(d.values()) for d in self.docs]
        self.avg_len = sum(self.doc_len) / max(len(self.doc_len), 1)
        df = Counter()
        for d in self.docs:
            df.update(d.keys())
        n = len(self.chunks)
        self.idf = {t: math.log(1 + (n - c + 0.5) / (c + 0.5)) for t, c in df.items()}
        self.embeddings = {}
        emb_file = DATA / "embeddings.jsonl"
        if emb_file.exists():
            for line in emb_file.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    o = json.loads(line)
                    self.embeddings[o["chunk_id"]] = o["embedding"]

    def allowed(self, c, mode):
        if mode == "clue":
            return (c["tier"] in ("FEATURED_36", "BRIEF_148")
                    and c["epidemic_status"] == "ACTIVE" and c["qa_enabled"] == 1)
        return True

    def bm25(self, query, mode, top=20):
        q = Counter(tokenize(expand(query)))
        scored = []
        for i, c in enumerate(self.chunks):
            if not self.allowed(c, mode):
                continue
            s = 0.0
            for term, qf in q.items():
                tf = self.docs[i].get(term, 0)
                if tf:
                    s += self.idf.get(term, 0) * tf * 2.2 / (
                        tf + 1.2 * (0.25 + 0.75 * self.doc_len[i] / self.avg_len))
            if s > 0:
                scored.append((s, i))
        return sorted(scored, reverse=True)[:top]

    def vector(self, query_vec, mode, top=20):
        scored = []
        for i, c in enumerate(self.chunks):
            v = self.embeddings.get(c["chunk_id"])
            if v and self.allowed(c, mode):
                scored.append((sum(a * b for a, b in zip(query_vec, v)), i))
        return sorted(scored, reverse=True)[:top]

    def search(self, query, mode="education", top=5, query_vec=None):
        bm = self.bm25(query, mode)
        if query_vec is not None and self.embeddings:
            vec = self.vector(query_vec, mode)
            rrf = {}
            for rank, (s, i) in enumerate(vec, 1):
                rrf[i] = rrf.get(i, 0) + 1 / (60 + rank)
            for rank, (s, i) in enumerate(bm, 1):
                rrf[i] = rrf.get(i, 0) + 1 / (60 + rank)
            vec_score = {i: s for s, i in vec}
            ranked = sorted(rrf, key=rrf.get, reverse=True)[:top]
            results = [(vec_score.get(i, 0.0), i, "vector_cosine+rrf") for i in ranked]
        else:
            results = [(1 - math.exp(-s / 8), i, "bm25_normalized") for s, i in bm[:top]]
        hits = []
        for s_ev, i, score_type in results:
            if s_ev < THRESHOLD:
                continue
            c = self.chunks[i]
            hits.append({"rank": len(hits) + 1, "s_ev": round(s_ev, 4),
                         "score_type": score_type, "chunk_id": c["chunk_id"],
                         "pathogen_code": c["pathogen_code"], "name_cn": c["name_cn"],
                         "tier": c["tier"], "section_key": c["section_key"],
                         "text": c["text"], "source_urls": c["source_urls"]})
        if not hits:
            return {"query": query, "mode": mode, "refused": True,
                    "answer_template": "知识库中没有找到足够相关的权威证据，无法回答该问题。"
                                       "如有不适请及时就医，不要自行用药。",
                    "hits": []}
        return {"query": query, "mode": mode, "refused": False, "hits": hits}


def format_evidence(result) -> str:
    """编号证据块，喂给大模型时要求输出必须带 [n] 引用。"""
    if result["refused"]:
        return result["answer_template"]
    return "\n\n".join(f"[{h['rank']}] (S_ev={h['s_ev']}, {h['score_type']}) {h['text']}\n"
                       f"来源：{' '.join(h['source_urls'])}" for h in result["hits"])


def validate_output(text: str):
    """后端正则后校验：拦截确诊/剂量等违规表述，返回命中的违规片段。"""
    return VIOLATION_RE.findall(text) and [m.group(0) for m in VIOLATION_RE.finditer(text)] or []


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("query")
    ap.add_argument("--mode", choices=["education", "clue"], default="education")
    ap.add_argument("--top", type=int, default=5)
    args = ap.parse_args()
    idx = Index()
    res = idx.search(args.query, mode=args.mode, top=args.top)
    print(f"mode={args.mode} refused={res['refused']} "
          f"embeddings={'ready' if idx.embeddings else 'pending(仅BM25路)'}")
    print(format_evidence(res)[:3000])
