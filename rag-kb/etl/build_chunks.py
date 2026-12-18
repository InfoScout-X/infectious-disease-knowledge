#!/usr/bin/env python3
"""传染病 RAG 知识库 ETL：结构优先切块（严禁固定字数盲切）。

读 ../infectious-disease-knowledge/ 源文件，生成：
  data/pathogen_taxonomy.json  188 条主数据（catalog.csv 与 md 对账，100% 对应才通过）
  data/chunks.jsonl            结构化切块，每块带上下文头 + 强元数据 + content_hash
  data/manifest.json           版本/计数/源文件 hash
  data/changed_chunks.json     与上一版 chunks.jsonl 对比的增量清单（只重算变更块向量）
纯标准库。用法：python3 etl/build_chunks.py
"""
import csv, hashlib, json, re, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent / "infectious-disease-knowledge"
DATA = ROOT / "data"
VERSION = "1.0.0"

TIER = {"重点档案": "FEATURED_36", "简卡": "BRIEF_148", "附录": "APPENDIX_4"}
# epidemic_status 口径：天花已全球根除；SARS 2003 年后无持续传播（历史疫情）；
# 其余（含中国已消除但全球仍流行的丝虫病、近根除的麦地那龙线虫病）均为现存 ACTIVE。
STATUS = {"天花": "ERADICATED", "SARS": "HISTORICAL"}
CODE_OVERRIDE = {
    "艾滋病": "HIV_AIDS", "新冠": "COVID_19", "SARS": "SARS", "MERS": "MERS",
    "人乳头瘤病毒感染": "HPV", "Q热": "Q_FEVER",
    "B组链球菌感染": "GROUP_B_STREPTOCOCCUS",
    "人嗜T淋巴细胞病毒1型感染": "HTLV_1",
}
ALIASES = {
    "鼠疫": ["黑死病", "肺鼠疫", "腺鼠疫"],
    "流感": ["流行性感冒", "甲型H1N1", "H1N1"],
    "结核病": ["肺结核", "痨病"], "艾滋病": ["HIV", "AIDS"],
    "新冠": ["新型冠状病毒感染", "COVID-19", "新冠病毒"],
    "脊髓灰质炎": ["脊灰", "小儿麻痹症"], "流行性脑脊髓膜炎": ["流脑"],
    "流行性乙型脑炎": ["乙脑", "日本脑炎"],
    "肾综合征出血热": ["流行性出血热", "汉坦病毒"],
    "手足口病": ["EV-A71", "EV71"], "人乳头瘤病毒感染": ["HPV", "宫颈癌"],
    "禽流感": ["H5N1", "H7N9", "人感染新亚型流感"], "猴痘": ["mpox"],
    "黑热病": ["内脏利什曼病"], "丝虫病": ["象皮病"],
    "发热伴血小板减少综合征": ["SFTS"],
    "传染性单核细胞增多症": ["EB病毒"], "克雅病": ["朊病毒病", "CJD"],
}
URL_RE = re.compile(r"https?://[^\s；;，,）)】\]]+")


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def urls(text):
    seen, out = set(), []
    for u in URL_RE.findall(text):
        u = u.rstrip(".。")
        if u not in seen:
            seen.add(u)
            out.append(u)
    return out


def statutory(raw):
    return {"甲": "CLASS_A", "乙": "CLASS_B", "丙": "CLASS_C"}.get(raw[:1], "NON_STATUTORY")


STAT_CN = {"CLASS_A": "甲类", "CLASS_B": "乙类", "CLASS_C": "丙类", "NON_STATUTORY": "非法定"}


def make_code(row):
    if row["中文名"] in CODE_OVERRIDE:
        return CODE_OVERRIDE[row["中文名"]]
    code = re.sub(r"[^A-Z0-9]+", "_", row["英文名"].upper()).strip("_")
    return re.sub(r"_(DISEASE|INFECTION|INFECTIONS)$", "", code) or code


def load_taxonomy():
    rows = list(csv.DictReader((SRC / "catalog.csv").open(encoding="utf-8")))
    assert len(rows) == 188, f"catalog.csv 应为188行，实际{len(rows)}"
    tax, codes = [], set()
    for r in rows:
        code = make_code(r)
        if code in codes:
            code = f"{code}_{len(codes)}"
        codes.add(code)
        status = STATUS.get(r["中文名"], "ACTIVE")
        tier = TIER[r["层级"]]
        tax.append({
            "pathogen_code": code, "name_cn": r["中文名"], "name_en": r["英文名"],
            "aliases": ALIASES.get(r["中文名"], []), "category": r["分类"], "tier": tier,
            "statutory_class": statutory(r["中国法定类别"]),
            "statutory_raw": r["中国法定类别"],
            "epidemic_status": status,
            "is_classic_infectious": 0 if tier == "APPENDIX_4" else 1,
            "qa_enabled": 1 if (tier in ("FEATURED_36", "BRIEF_148") and status == "ACTIVE") else 0,
            "source_urls": urls(r["主要来源URL"]),
        })
    return tax


def reconcile(tax):
    """catalog 188 条与 03/04 标题 100% 对账，对不上报错退出。"""
    t03 = (SRC / "03-重点36种档案.md").read_text(encoding="utf-8")
    t04 = (SRC / "04-全量目录与简卡.md").read_text(encoding="utf-8")
    h03 = [m.group(1) for m in re.finditer(r"^### \d+\. (.+?)（", t03, re.M)]
    h04 = [m.group(1) for m in re.finditer(r"^#### (.+?)（", t04, re.M)]
    featured = [t["name_cn"] for t in tax if t["tier"] == "FEATURED_36"]
    brief = [t["name_cn"] for t in tax if t["tier"] != "FEATURED_36"]
    errors = []
    if sorted(h03) != sorted(featured):
        errors.append(f"03标题({len(h03)})与重点档案({len(featured)})不一致: "
                      f"多{set(h03)-set(featured)} 缺{set(featured)-set(h03)}")
    if sorted(h04) != sorted(brief):
        errors.append(f"04标题({len(h04)})与简卡+附录({len(brief)})不一致: "
                      f"多{set(h04)-set(brief)} 缺{set(brief)-set(h04)}")
    if errors:
        sys.exit("对账失败，拒绝生成：\n" + "\n".join(errors))
    return {"catalog_rows": len(tax), "md03_headings": len(h03),
            "md04_headings": len(h04), "matched": len(tax), "match_rate": 1.0}


def chunk(cid, entry, section, section_cn, body, source_urls, tier=None):
    if entry:
        tier_cn = {"FEATURED_36": "重点档案", "BRIEF_148": "简卡",
                   "APPENDIX_4": "附录非传染病"}[entry["tier"]]
        header = (f"【疾病：{entry['name_cn']}（{entry['name_en']}）｜层级：{tier_cn}｜"
                  f"中国法定：{STAT_CN[entry['statutory_class']]}｜章节：{section_cn}】")
        meta = {k: entry[k] for k in ("pathogen_code", "name_cn", "name_en", "tier",
                "epidemic_status", "statutory_class", "qa_enabled", "is_classic_infectious")}
    else:
        header = f"【{section_cn}】"
        meta = {"pathogen_code": None, "name_cn": None, "name_en": None, "tier": tier,
                "epidemic_status": "ACTIVE", "statutory_class": "NON_STATUTORY",
                "qa_enabled": 0, "is_classic_infectious": 1}
    text = f"{header}\n{body.strip()}"
    return {"chunk_id": cid, **meta, "section_key": section, "section_cn": section_cn,
            "text": text, "source_urls": source_urls, "content_hash": sha(text),
            "version": VERSION, "status": "ACTIVE"}


def parse_featured(by_name):
    """03：按 ### 编号切每病，提取加粗字段，每病 ORIGIN/CLINICAL/EVENTS 三块。"""
    text = (SRC / "03-重点36种档案.md").read_text(encoding="utf-8")
    chunks, missing = [], []
    for sec in re.split(r"^### ", text, flags=re.M)[1:]:
        name = re.match(r"\d+\. (.+?)（", sec).group(1)
        entry = by_name[name]
        fields = dict(re.findall(r"- \*\*(.+?)\*\*：(.+)", sec))
        groups = [("ORIGIN", "来历与前世今生", ["来历/前世今生"]),
                  ("CLINICAL", "传播与症状与预防", ["传播", "症状", "预防"]),
                  ("EVENTS", "重要事件", ["中国重要事件", "全球重要事件"])]
        src = urls(fields.get("来源", "")) or entry["source_urls"]
        for key, cn, keys in groups:
            parts = []
            for k in keys:
                if k in fields:
                    parts.append(f"{k}：{fields[k].strip()}")
                else:
                    missing.append(f"{name}.{k}")
            if parts:
                chunks.append(chunk(f"{entry['pathogen_code']}_{key}", entry, key, cn,
                                    "\n".join(parts), src))
    return chunks, missing


def parse_brief(by_name):
    """04：按 #### 切卡，1 病 1 块 BRIEF_CARD。"""
    text = (SRC / "04-全量目录与简卡.md").read_text(encoding="utf-8")
    chunks = []
    for sec in re.split(r"^#### ", text, flags=re.M)[1:]:
        name = re.match(r"(.+?)（", sec).group(1)
        entry = by_name[name]
        body = "\n".join(l for l in sec.splitlines()[1:]
                         if l.strip() and not l.startswith("## "))
        body = re.sub(r"^- ", "", body, flags=re.M)
        chunks.append(chunk(f"{entry['pathogen_code']}_BRIEF_CARD", entry, "BRIEF_CARD",
                            "简卡", body, urls(sec) or entry["source_urls"]))
    return chunks


def parse_timeline(tax):
    """02：表格每行 1 块 TIMELINE，尽量关联 pathogen_code。"""
    text = (SRC / "02-前世今生重要事件时间线.md").read_text(encoding="utf-8")
    lookup = []
    for t in tax:
        for term in [t["name_cn"], *t["aliases"]]:
            if len(term) >= 2:
                lookup.append((term, t))
    lookup.sort(key=lambda x: -len(x[0]))  # 长词优先，避免短词误匹配
    chunks = []
    for line in text.splitlines():
        m = re.match(r"\| (\d+) \| (.+?) \| (.+?) \| (.+?) \| (.+?) \|", line)
        if not m:
            continue
        num, year, event, meaning, src = m.groups()
        hit = next((t for term, t in lookup if term in event + meaning), None)
        body = f"[历史事件｜{year.strip()}] {event.strip()}。历史意义：{meaning.strip()}"
        c = chunk(f"TIMELINE_{int(num):03d}", hit, "TIMELINE",
                  f"历史事件 {year.strip()}", body, urls(src), tier="TIMELINE")
        if hit:  # 时间线块不进现症线索匹配
            c["tier"], c["qa_enabled"] = "TIMELINE", 0
        chunks.append(c)
    return chunks


def parse_overview():
    """01：按 ## 拆，法定 42 种按甲/乙/丙拆 3 块，共 8 块 OVERVIEW。"""
    text = (SRC / "01-总览.md").read_text(encoding="utf-8")
    chunks = []
    for sec in re.split(r"^## ", text, flags=re.M)[1:]:
        title, _, body = sec.partition("\n")
        title = title.strip()
        if title.startswith("中国法定传染病全表"):
            intro, _, rest = body.partition("### ")
            chunks.append(chunk("OVERVIEW_STATUTORY_INTRO", None, "OVERVIEW",
                                "总览·中国法定传染病口径", intro, urls(intro),
                                tier="OVERVIEW"))
            for sub in ("### " + rest).split("### ")[1:]:
                sub_title, _, sub_body = sub.partition("\n")
                cls = {"甲": "A", "乙": "B", "丙": "C"}[sub_title.strip()[0]]
                c = chunk(f"OVERVIEW_STATUTORY_CLASS_{cls}", None, "OVERVIEW",
                          f"总览·法定{sub_title.strip()}", sub_body, urls(body),
                          tier="OVERVIEW")
                c["statutory_class"] = f"CLASS_{cls}"
                chunks.append(c)
        else:
            cid = "OVERVIEW_" + sha(title)[:8].upper()
            chunks.append(chunk(cid, None, "OVERVIEW", f"总览·{title}", body,
                                urls(body) or ["https://www.chinacdc.cn/", "https://www.who.int/health-topics/infectious-diseases"], tier="OVERVIEW"))
    return chunks


def _prev_embedding():
    """保留已有 manifest 的 embedding 状态；embeddings.jsonl 存在则标 DONE，不覆写回 PENDING。"""
    mf = DATA / "manifest.json"
    if mf.exists():
        try:
            prev = json.loads(mf.read_text(encoding="utf-8")).get("embedding")
            if prev and prev.get("status") == "DONE":
                return prev
        except Exception:
            pass
    if (DATA / "embeddings.jsonl").exists():
        return {"status": "DONE", "model": "BAAI/bge-m3", "dim": 1024,
                "note": "embeddings.jsonl 已存在；离线在线必须同模型同维度"}
    return {"status": "PENDING", "model": "BAAI/bge-m3", "dim": 1024,
            "note": "待生成；离线在线必须同模型同维度"}


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    tax = load_taxonomy()
    report = reconcile(tax)
    by_name = {t["name_cn"]: t for t in tax}
    featured, missing = parse_featured(by_name)
    chunks = featured + parse_brief(by_name) + parse_timeline(tax) + parse_overview()

    old = {}
    old_file = DATA / "chunks.jsonl"
    if old_file.exists():
        for line in old_file.read_text(encoding="utf-8").splitlines():
            if line.strip():
                o = json.loads(line)
                old[o["chunk_id"]] = o["content_hash"]
    new = {c["chunk_id"]: c["content_hash"] for c in chunks}
    changed = {"added": sorted(set(new) - set(old)),
               "changed": sorted(k for k in new if k in old and new[k] != old[k]),
               "removed": sorted(set(old) - set(new)),
               "unchanged": sum(1 for k in new if old.get(k) == new[k])}

    (DATA / "pathogen_taxonomy.json").write_text(
        json.dumps(tax, ensure_ascii=False, indent=1), encoding="utf-8")
    old_file.write_text(
        "\n".join(json.dumps(c, ensure_ascii=False) for c in chunks) + "\n",
        encoding="utf-8")
    (DATA / "changed_chunks.json").write_text(
        json.dumps(changed, ensure_ascii=False, indent=1), encoding="utf-8")
    manifest = {
        "version": VERSION, "generated_from": "infectious-disease-knowledge/",
        "source_hashes": {p.name: sha(p.read_text(encoding="utf-8"))
                          for p in sorted(SRC.glob("*")) if p.is_file()},
        "taxonomy_count": len(tax), "reconcile": report,
        "chunk_count": len(chunks),
        "chunks_by_tier": dict(Counter(c["tier"] for c in chunks)),
        "chunks_by_section": dict(Counter(c["section_key"] for c in chunks)),
        "missing_fields": missing, "incremental_vs_previous": changed,
        "embedding": _prev_embedding(),
    }
    (DATA / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"对账: {report}")
    print(f"taxonomy: {len(tax)} 条; chunks: {len(chunks)} 块 "
          f"{dict(Counter(c['tier'] for c in chunks))}")
    print(f"section: {dict(Counter(c['section_key'] for c in chunks))}")
    print(f"缺失字段: {missing or '无'}")
    print(f"增量: added={len(changed['added'])} changed={len(changed['changed'])} "
          f"removed={len(changed['removed'])} unchanged={changed['unchanged']}")


if __name__ == "__main__":
    main()
