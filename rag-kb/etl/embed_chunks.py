#!/usr/bin/env python3
"""向量化：chunks.jsonl -> embeddings.jsonl（增量，只算变更块）。

后端二选一（环境变量 EMBED_BACKEND）：
  api   OpenAI 兼容 Embedding API：EMBED_API_BASE / EMBED_API_KEY / EMBED_MODEL
        （如阿里云百炼、硅基流动托管 BAAI/bge-m3；key 只走环境变量，不写文件）
  local 本地 sentence-transformers：EMBED_MODEL 为记录的模型名，
        EMBED_MODEL_PATH 可选，指向本地模型目录（如魔搭下载的 BAAI/bge-m3），
        未设时按 EMBED_MODEL 名加载；EMBED_BATCH 可调批量（CPU 建议 8）。
默认模型 BAAI/bge-m3，1024 维，L2 归一化，批量 32。
铁律：离线建库与在线提问必须用完全相同的模型与维度，换模型全量重算。
增量：与已有 embeddings.jsonl 按 chunk_id+content_hash+model 对比，
未变更块直接复用旧向量，只对新增/变更块调用模型。
"""
import json, math, os, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
MODEL = os.environ.get("EMBED_MODEL", "BAAI/bge-m3")
MODEL_PATH = os.environ.get("EMBED_MODEL_PATH", MODEL)
DIM = int(os.environ.get("EMBED_DIM", "1024"))
BATCH = int(os.environ.get("EMBED_BATCH", "32"))


def normalize(vec):
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [x / norm for x in vec]


def embed_api(texts):
    base = os.environ["EMBED_API_BASE"].rstrip("/")
    req = urllib.request.Request(
        f"{base}/embeddings",
        data=json.dumps({"model": MODEL, "input": texts}).encode(),
        headers={"Content-Type": "application/json",
                 "Authorization": f"Bearer {os.environ['EMBED_API_KEY']}"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.load(resp)["data"]
    return [d["embedding"] for d in sorted(data, key=lambda d: d["index"])]


def embed_local(texts, _model=[]):
    if not _model:  # 延迟导入：无 GPU/未装包时 import 本脚本不报错
        from sentence_transformers import SentenceTransformer
        _model.append(SentenceTransformer(MODEL_PATH))
    return _model[0].encode(texts, normalize_embeddings=False).tolist()


def main():
    backend = os.environ.get("EMBED_BACKEND", "api")
    embed = embed_api if backend == "api" else embed_local
    chunks = [json.loads(l) for l in (DATA / "chunks.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    old = {}
    out_file = DATA / "embeddings.jsonl"
    if out_file.exists():
        for line in out_file.read_text(encoding="utf-8").splitlines():
            if line.strip():
                o = json.loads(line)
                old[o["chunk_id"]] = o
    todo, reused = [], {}
    for c in chunks:
        o = old.get(c["chunk_id"])
        if o and o["content_hash"] == c["content_hash"] and o.get("embedding_model", o.get("model")) == MODEL:
            reused[c["chunk_id"]] = o
        else:
            todo.append(c)
    print(f"总块 {len(chunks)}，复用旧向量 {len(reused)}，需新算 {len(todo)}，模型 {MODEL} dim={DIM}")
    if "--dry-run" in sys.argv:
        print("dry-run：不调用模型。待算 chunk_id:", [c["chunk_id"] for c in todo][:20], "...")
        return
    fresh = {}
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        vecs = embed([c["text"] for c in batch])
        for c, v in zip(batch, vecs):
            assert len(v) == DIM, f"{c['chunk_id']} 维度 {len(v)} != {DIM}，模型/维度不一致，拒绝写入"
            fresh[c["chunk_id"]] = {"chunk_id": c["chunk_id"], "content_hash": c["content_hash"],
                                    "embedding_model": MODEL, "model": MODEL, "dim": DIM,
                                    "embedding": normalize(v)}
        print(f"已算 {min(i + BATCH, len(todo))}/{len(todo)}")
    merged = {**reused, **fresh}
    out_file.write_text("\n".join(json.dumps(merged[c["chunk_id"]], ensure_ascii=False)
                                  for c in chunks) + "\n", encoding="utf-8")
    print(f"写入 {out_file}：{len(merged)} 条向量")


if __name__ == "__main__":
    main()
