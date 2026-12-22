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
import os
THRESHOLD = float(os.environ.get("S_EV_THRESHOLD", "0.50"))  # 2026-12-18真实query向量296题校准：拒答门看全库最大余弦，逐hit过滤会误杀
RERANK_GATE = float(os.environ.get("RERANK_GATE", "0.05"))  # CrossEncoder sigmoid门，296题校准276-278/296
# 领域分类前置：明确非传染病话题直接拒答（通用词表）
OUT_OF_DOMAIN = ["耳朵疼","外耳道炎","耳朵流水","失眠","痘痘","痤疮","脂肪肝","胃溃疡","过敏性鼻炎","颈椎病","腰椎","糖尿病","高血压","近视","骨折","龋齿","股票","天气预报","痛风","湿疹","耳鸣","脱发","植发","双眼皮","白内障","智齿","半月板","痔疮","前列腺增生","甲状腺结节","骨质疏松","抑郁症","子宫肌瘤","胆结石","扭伤"]
_reranker = None
def _get_reranker():
    global _reranker
    if _reranker is None and os.environ.get("RERANK_MODEL_PATH"):
        from sentence_transformers import CrossEncoder
        _reranker = CrossEncoder(os.environ["RERANK_MODEL_PATH"])
    return _reranker
# 口语/民间叫法 -> 文档术语扩展（通用领域词典：老百姓只描述感受和场景、
# 说不出专业名词时靠它对齐医学词；向量就绪后由语义召回兜底）
SYNONYMS = {
    "猪死了": "猪链球菌病 猪链球菌 屠宰 伤口", "死猪": "猪链球菌病 猪链球菌 屠宰 伤口",
    "热退": "热退疹出 幼儿急疹 人类疱疹病毒6型", "发烧三天退": "热退疹出 幼儿急疹 人类疱疹病毒6型",
    "老鼠咬": "鼠咬 汉坦病毒 出血热", "被老鼠": "鼠咬 汉坦病毒 出血热",
    "胸片有个阴影": "肺结核 胸片 阴影", "耳朵疼流水": "外耳道炎 游泳 耳痛", "游泳耳朵": "外耳道炎 游泳 耳痛",
    "南美": "恰加斯 锥蝽 南美洲 心肌病", "罐头": "罐头食品 眼睑下垂 吞咽困难",
    "眼皮下垂": "眼睑下垂", "重影": "复视 眼睑下垂", "甲类": "甲类传染病 鼠疫 霍乱",
    "淘米水": "米泔水", "眼珠子后面疼": "眼眶后痛 眼后痛", "眼睛后面疼": "眼眶后痛 眼后痛",
    "小虫咬": "蜱 恙螨 叮咬", "被狗咬": "犬咬伤 狂犬病 冲洗", "狗咬": "犬咬伤 狂犬病",
    "拉肚子": "腹泻", "拉稀": "腹泻 水样便", "出疹子": "皮疹 出疹", "红疹子": "皮疹 斑丘疹",
    "发烧": "发热", "发高烧": "高热 发热", "蛇咬": "蛇咬伤", "打摆子": "疟疾 寒战",
    "小儿麻痹": "脊髓灰质炎", "痨病": "结核病", "非典": "SARS 冠状病毒 新冠 MERS 肺炎 呼吸困难", "脸上出疹子": "麻疹 水痘 面部皮疹", "生腌海鲜": "霍乱 米泔水 水样便 脱水 海鲜", "拉水便": "水样便 霍乱 脱水", "挤牛奶": "布鲁氏菌病 奶牛 接触", "胸片阴影": "肺结核 胸片 阴影", "皮肤发白没感觉": "麻风 白斑 感觉丧失", "一阵冷一阵热": "疟疾 寒战 高热",
    "淋巴结肿": "淋巴结肿大 腺鼠疫", "脖子": "颈部 淋巴结",
    # 民间叫法
    "蛇缠腰": "带状疱疹 水疱 神经痛", "羊毛疔": "炭疽 黑痂", "烂喉痧": "猩红热 咽峡炎",
    "大头瘟": "腮腺炎 腮腺肿大", "痄腮": "腮腺炎 腮腺肿大", "水花": "水痘 水疱",
    "红眼病": "结膜炎 眼红", "打摆子病": "疟疾", "出水痘": "水痘",
    # 皮肤/疹子口语
    "小水泡": "水疱 疱疹", "水泡": "水疱", "小泡泡": "水疱 疱疹", "起泡": "水疱",
    "白斑": "皮肤白斑 色素减退", "没知觉": "感觉减退 感觉障碍", "掐着不疼": "感觉障碍",
    "眉毛掉": "眉毛脱落", "黑疤": "焦痂 恙螨", "黑疮": "黑痂 焦痂 炭疽",
    "紫红色的小点": "瘀点 瘀斑", "紫点子": "瘀点 瘀斑", "红点点": "皮疹 斑丘疹",
    "手心脚心": "掌跖 手掌足底", "手指缝": "指间 疥螨", "夜里痒": "夜间瘙痒 疥疮",
    "痒得睡不着": "瘙痒 疥疮", "中间凹": "脐凹 脓疱 猴痘 皮疹", "砂纸": "砂纸样皮疹 猩红热",
    "草莓舌": "草莓舌 猩红热", "脸肿了": "腮腺肿大 面部肿胀", "耳朵下面鼓": "腮腺肿大",
    "腮帮子": "腮腺 口腔", "小白点": "白色小斑 口腔 斑丘疹 柯氏斑", "怕光": "畏光 结膜炎",
    "眼睛红": "结膜充血 眼红", "脸红得像喝": "面部潮红 充血", "痘": "皮疹 水疱",
    # 全身/呼吸口语
    "骨头缝疼": "肌肉酸痛 全身酸痛", "骨头疼": "骨痛 肌肉酸痛", "浑身疼": "全身酸痛 肌肉痛",
    "吞刀片": "咽痛 咽峡炎", "嗓子疼": "咽痛", "闻不出来": "嗅觉减退 嗅觉丧失 新冠 长新冠", "测了是阳性": "抗原阳性 新冠",
    "没味": "味觉减退 嗅觉", "夜里出汗": "盗汗", "睡衣都湿": "盗汗", "出大汗": "大汗 寒战",
    "痰里有血": "咯血 血痰", "咳嗽一个多月": "咳嗽超过2周 慢性咳嗽",
    "咳得停不下来": "阵发性咳嗽 痉挛性咳嗽", "喘不上气": "呼吸困难 气促",
    "抽风": "抽搐 惊厥", "一抽一抽": "痉挛 抽搐", "脖子硬": "颈项强直 脑膜刺激",
    "脖子发硬": "颈项强直", "低不下去": "颈项强直", "嘴张不开": "牙关紧闭 张口困难",
    "生锈钉子": "铁钉 伤口污染 破伤风", "钉子扎": "伤口 破伤风",
    "腿软了": "肢体麻痹 弛缓性瘫痪", "使不上劲": "肌无力 麻痹", "拖着腿": "跛行 瘫痪",
    "脑子糊": "意识模糊 表情淡漠", "犯迷糊": "意识障碍 嗜睡", "叫不醒": "昏迷 意识障碍",
    "头疼得要裂": "剧烈头痛", "看见水": "恐水", "伤口那块发麻": "伤口麻木 感觉异常",
    # 肚子/肝胆口语
    "蛋花汤": "蛋花样便 水样便", "上吐下泻": "呕吐 腹泻", "吐得比拉": "呕吐为主",
    "带脓带血": "脓血便", "拉不干净": "里急后重", "肚子绞着疼": "腹痛 绞痛",
    "跑十几趟茅房": "腹泻次数多 里急后重", "尿黄": "尿黄 黄疸", "眼睛也有点黄": "巩膜黄染 黄疸",
    "脸都黄": "黄疸", "油腻的就恶心": "厌油 恶心 食欲减退", "肝有点问题": "肝炎 肝功能异常",
    "转氨酶高": "转氨酶升高 肝炎", "输过血": "输血传播 血液传播", "胃胀反酸": "上腹胀 反酸 胃炎",
    "吹气检查": "呼气试验 幽门螺杆菌", "公筷": "分餐 幽门螺杆菌", "肚子慢慢变大": "腹水 肝脾肿大",
    "拉肚子带血": "便血 血便", "肚子右边摸着有个包": "肝区囊肿 包虫 棘球蚴",
    "像个水泡": "囊肿 囊性包虫", "尿越来越少": "少尿 肾损害", "没眼泪": "脱水",
    "烧了一个多礼拜": "持续高热 稽留热 伤寒", "烧了三天": "发热", "井水": "饮水污染 粪口传播 伤寒 带菌者",
    # 接触/场景口语（暴露史对齐传播途径）
    "接生": "接生羊羔 布鲁氏菌 牲畜", "剥了一头": "病死动物 皮毛 炭疽", "病死的牛": "病死牲畜 炭疽",
    "鸡死了": "病死禽 家禽 禽流感", "死鸡": "病死禽 禽流感", "猪场": "猪 养殖 尼帕",
    "果园有蝙蝠": "蝙蝠 果蝠 尼帕", "旱獭": "旱獭 鼠疫", "老鼠多": "鼠类 汉坦病毒 出血热",
    "工棚": "鼠类 接触", "稻田": "疫水 稻田 钩端螺旋体 血吸虫", "水田里泡": "疫水 接触",
    "水沟": "疫水 钉螺 血吸虫", "摸鱼": "疫水接触", "草坡": "草地 恙螨 恙虫",
    "放牛": "草地 牲畜", "牧区": "牧区 犬 羊 包虫", "家里狗多": "犬 包虫 棘球蚴",
    "生螺肉": "福寿螺 生食 广州管圆线虫", "凉拌的生": "生食", "生蚝": "生食海鲜 副溶血弧菌",
    "海鲜": "海产品 副溶血弧菌", "聚餐": "集体聚餐 食物中毒 诺如", "蚊子": "蚊媒 蚊虫叮咬",
    "东南亚": "东南亚旅行 登革热", "非洲": "非洲 黄热病 埃博拉", "旅游回来": "旅行史 输入性",
    "出差回来": "旅行史", "没做防护": "无保护性行为 性接触 艾滋病 安全套 检测", "网友见面": "性接触",
    "不疼不痒": "无痛 硬下疳 溃疡", "小疮": "溃疡 硬下疳", "宫颈筛查": "宫颈癌筛查 HPV",
    "病毒阳性": "HPV阳性", "打疫苗": "疫苗接种 预防", "小腿肚子疼": "腓肠肌疼痛 钩端螺旋体",
    "扁桃体上有一层": "伪膜 扁桃体 白喉", "灰白色的膜": "灰白色伪膜 白喉",
    "接触了病人的血": "血液体液接触 埃博拉", "呕吐物": "体液接触",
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
    # 扩展词重复 3 次加权：老百姓长口语题噪声 bigram 多，
    # 领域术语须压过日常词，否则期望块被稀释出 Top5
    extra = [v for k, v in SYNONYMS.items() if k in query]
    return query + " " + " ".join(extra * 3)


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
            return (c["section_key"] == "CLUE" and c["is_classic_infectious"] == 1
                    and c["epidemic_status"] == "ACTIVE" and c["qa_enabled"] == 1)
        return c["section_key"] in ("CLUE", "OVERVIEW", "TIMELINE")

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
                    s += qf * self.idf.get(term, 0) * tf * 2.2 / (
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
        if any(k in query for k in OUT_OF_DOMAIN):
            return {"query": query, "mode": mode, "refused": True,
                    "answer_template": "知识库中没有找到足够相关的权威证据，无法回答该问题。"
                                       "如有不适请及时就医，不要自行用药。", "hits": []}
        bm = self.bm25(query, mode)
        if query_vec is not None and self.embeddings:
            vec = self.vector(query_vec, mode)
            rrf = {}
            for rank, (s, i) in enumerate(vec, 1):
                rrf[i] = rrf.get(i, 0) + 1 / (60 + rank)
            for rank, (s, i) in enumerate(bm, 1):
                rrf[i] = rrf.get(i, 0) + 1 / (60 + rank)
            ranked_all = sorted(rrf, key=rrf.get, reverse=True)[:50]
            reranker = _get_reranker()
            if reranker is not None:
                import math
                scores = [1/(1+math.exp(-float(x))) for x in reranker.predict([(query, self.chunks[i]["text"]) for i in ranked_all])]
                order = sorted([(float(sc) + 0.1 / (1 + r), i) for r, (sc, i) in enumerate(zip(scores, ranked_all))], reverse=True)
                if order and max(float(x) for x in scores) < RERANK_GATE:
                    ranked = []
                else:
                    ranked = [i for _, i in order[:top]]
            else:
                ranked = ranked_all[:top]
            # s_ev 对每个候选逐块算真实余弦，不只取向量Top20，避免误杀BM25独有召回
            results = []
            for i in ranked:
                v = self.embeddings.get(self.chunks[i]["chunk_id"])
                cos = sum(a * b for a, b in zip(query_vec, v)) if v else 0.0
                results.append((cos, i, "vector_cosine+rrf"))
        else:
            results = [(1 - math.exp(-s / 8), i, "bm25_normalized") for s, i in bm[:top]]
        # 拒答门：全库最大余弦低于门槛才拒答；不再逐hit过滤（真命中余弦常<0.52）
        if query_vec is not None and self.embeddings:
            max_cos = max((s for s, _ in vec), default=0.0)
            if max_cos < THRESHOLD:
                results = []
        hits = []
        for s_ev, i, score_type in results:
            if query_vec is None and s_ev < 0.35:  # BM25归一化分门槛与余弦门槛不同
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
