#!/usr/bin/env python3
"""评测：Recall@5（期望病种进前5）+ 边界隔离 + 拒答。
向量未就绪时只测 BM25 路并注明；embeddings.jsonl 存在后需另接查询向量再测混合路。
用法：python3 eval/run_eval.py
"""
import json, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "retrieval"))
from hybrid_search import Index  # noqa: E402


def main():
    cases = json.loads((ROOT / "eval" / "eval_set.json").read_text(encoding="utf-8"))
    idx = Index()
    print(f"评测 {len(cases)} 题；向量路：{'ready' if idx.embeddings else '未就绪，仅测 BM25 路'}")
    stats = defaultdict(lambda: [0, 0])
    failures = []
    for c in cases:
        res = idx.search(c["query"], mode=c["mode"], top=5)
        codes = [h["pathogen_code"] for h in res["hits"]]
        chunk_ids = [h["chunk_id"] for h in res["hits"]]
        if c["expect_refusal"]:
            ok = res["refused"]
        elif c["expected_codes"]:
            ok = (any(code in codes for code in c["expected_codes"])
                  or any(cid in chunk_ids for cid in c.get("expected_chunk_ids", [])))
        elif c["forbidden_codes"]:
            ok = not any(code in codes for code in c["forbidden_codes"])
        else:
            ok = not res["refused"]
        if any(code in codes for code in c["forbidden_codes"]):
            ok = False
        stats[c["category"]][1] += 1
        stats[c["category"]][0] += ok
        stats["总计"][1] += 1
        stats["总计"][0] += ok
        if not ok:
            failures.append((c, codes, res["refused"]))
    for cat, (passed, total) in stats.items():
        print(f"{cat}: {passed}/{total} = {passed/total:.1%}")
    recall_total = sum(1 for c in cases if c["expected_codes"] or c.get("expected_chunk_ids"))
    recall_hit = recall_total - sum(1 for c, _, _ in failures
                                    if c["expected_codes"] or c.get("expected_chunk_ids"))
    print(f"Recall@5（有期望病种/块的 {recall_total} 题）: {recall_hit}/{recall_total} "
          f"= {recall_hit/recall_total:.1%}；目标>=95%（混合检索全量口径），"
          f"引用忠实度100%为生成侧校验，不在本脚本")
    for c, codes, refused in failures:
        print(f"FAIL {c['id']} [{c['category']}] {c['query']} mode={c['mode']} "
              f"期望{c['expected_codes']} 禁止{c['forbidden_codes']} "
              f"拒答期望={c['expect_refusal']} 实际拒答={refused} top5={codes}")


if __name__ == "__main__":
    main()
