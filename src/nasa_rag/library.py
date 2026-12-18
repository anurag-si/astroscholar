"""NASA catalog, page-aware ingestion and hybrid retrieval."""

import json
import re
from functools import lru_cache
from pathlib import Path
from threading import RLock

import chromadb
import numpy as np
import onnxruntime as ort
import pymupdf
import requests
from chromadb.config import Settings
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
LOCAL = DATA / "local"
CATALOG = LOCAL / "library.json"
NASA = "https://ntrs.nasa.gov"
LOCK = RLock()
LOCAL.mkdir(parents=True, exist_ok=True)
client = chromadb.PersistentClient(
    path=str(LOCAL / "index"), settings=Settings(anonymized_telemetry=False)
)
index = client.get_or_create_collection(
    "mars_v1", embedding_function=None, metadata={"hnsw:space": "cosine"}
)


def library():
    return json.loads(CATALOG.read_text()) if CATALOG.exists() else {}


def nasa(path, **params):
    response = requests.get(NASA + "/api/citations/" + path, params=params, timeout=30)
    response.raise_for_status()
    return response.json()


def metadata(item):
    key = str(item["id"])
    files = [
        d["links"]["pdf"]
        for d in item.get("downloads", [])
        if d.get("links", {})
        .get("pdf", "")
        .startswith(f"/api/citations/{key}/downloads/")
    ]
    names = [
        a["meta"]["author"]["name"]
        for a in item.get("authorAffiliations", [])
        if (a.get("meta", {}).get("author") or {}).get("name")
    ]
    return {
        "id": key,
        "title": item["title"].strip(),
        "authors": names,
        "abstract": (item.get("abstract") or "").strip(),
        "year": key[:4],
        "kind": item.get("stiTypeDetails") or "Research paper",
        "citation_url": f"{NASA}/citations/{key}",
        "pdf_url": NASA + files[0] if files else None,
    }


def discover(query):
    data = nasa("search", q=query, **{"page.size": 40})
    return sorted(
        [metadata(item) for item in data["results"]], key=lambda d: not d["pdf_url"]
    )


@lru_cache
def encoder():
    path = LOCAL / "encoder"
    files = ["tokenizer.json", "onnx/model.onnx"]
    if not all((path / f).exists() for f in files):
        from huggingface_hub import snapshot_download

        snapshot_download(
            "sentence-transformers/all-MiniLM-L6-v2",
            allow_patterns=files,
            local_dir=path,
        )
    tokenizer = Tokenizer.from_file(str(path / files[0]))
    tokenizer.enable_truncation(max_length=256)
    tokenizer.enable_padding()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    return tokenizer, ort.InferenceSession(
        str(path / files[1]), options, providers=["CPUExecutionProvider"]
    )


def embed(texts):
    tokenizer, model = encoder()
    tokens = tokenizer.encode_batch(texts)
    ids = np.array([t.ids for t in tokens], dtype=np.int64)
    mask = np.array([t.attention_mask for t in tokens], dtype=np.int64)
    states = model.run(
        None,
        {
            "input_ids": ids,
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(ids),
        },
    )[0]
    vectors = (states * mask[..., None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
    return (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).astype("float32")


def passages(doc):
    for number, page in enumerate(doc, 1):
        text = re.sub(r"(?<=\w)-\n(?=[a-z])", "", page.get_text())
        words = re.sub(r"[\x00-\x1f]", " ", text).split()
        for start in range(0, len(words), 95):
            chunk = " ".join(words[start : start + 120])
            if len(chunk) >= 60:
                yield number, chunk
            if start + 120 >= len(words):
                break


def pdf_path(key):
    return DATA / "raw" / f"{key}.pdf"


def fetch_pdf(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    try:
        with (
            requests.get(url, stream=True, timeout=45) as response,
            tmp.open("wb") as dest,
        ):
            response.raise_for_status()
            for block in response.iter_content(65536):
                dest.write(block)
                if dest.tell() > 50 * 1024**2:
                    raise ValueError("This PDF exceeds the 50 MB import limit.")
        with pymupdf.open(tmp, filetype="pdf") as doc:
            if not doc.is_pdf or doc.needs_pass:
                raise ValueError("This report requires an accessible PDF.")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def ingest(key, seed=None):
    with LOCK:
        papers = library()
        path = pdf_path(key)
        if key in papers and path.exists():
            return papers[key]
        try:
            paper = metadata(nasa(key))
        except requests.RequestException:
            if not seed:
                raise
            paper = dict(
                seed, authors=[], abstract="", year=key[:4], kind="Research paper"
            )
        if not path.exists():
            if not paper["pdf_url"]:
                raise ValueError("NASA has no public PDF for this record.")
            fetch_pdf(paper["pdf_url"], path)
        with pymupdf.open(path) as doc:
            chunks = list(passages(doc))
            paper.update(pages=len(doc), chunks=len(chunks))
        if not chunks:
            raise ValueError("No readable text found in the PDF.")
        for offset in range(0, len(chunks), 24):
            batch = chunks[offset : offset + 24]
            texts = [s for _, s in batch]
            index.upsert(
                ids=[f"{key}:{offset + i}" for i in range(len(batch))],
                documents=texts,
                embeddings=embed(texts),
                metadatas=[{"paper": key, "page": p} for p, _ in batch],
            )
        papers[key] = paper
        tmp = CATALOG.with_suffix(".tmp")
        tmp.write_text(json.dumps(papers, ensure_ascii=False, indent=2))
        tmp.replace(CATALOG)
        return paper


def terms(text):
    return set(re.findall(r"[a-z0-9]{3,}", text.lower())) - {
        "what",
        "when",
        "where",
        "does",
        "from",
        "were",
        "about",
        "which",
        "the",
        "and",
        "for",
        "did",
        "how",
        "this",
        "that",
        "are",
        "with",
        "was",
        "can",
        "why",
    }


def retrieve(query, ids=None, limit=5, balanced=False):
    papers = library()
    keys = [k for k in (ids or papers) if k in papers]
    if not keys:
        return []
    vector = embed([query])
    selected = []
    for group in [[k] for k in keys] if balanced else [keys]:
        matches = index.query(
            query_embeddings=vector,
            n_results=min(40, sum(papers[k]["chunks"] for k in group)),
            where={"paper": {"$in": group}},
        )
        ranked = []
        for text, meta, distance in zip(
            matches["documents"][0], matches["metadatas"][0], matches["distances"][0]
        ):
            paper = papers[meta["paper"]]
            keywords = terms(query)
            overlap = len(keywords & terms(text)) / max(len(keywords), 1)
            score = 1 - distance + 0.23 * overlap
            ranked.append(
                {
                    "id": paper["id"],
                    "title": paper["title"],
                    "page": meta["page"],
                    "text": text,
                    "score": round(score, 4),
                }
            )
        ranked.sort(key=lambda hit: -hit["score"])
        selected.extend(ranked[: max(1, limit // len(keys)) if balanced else limit])
    return sorted(selected, key=lambda hit: -hit["score"])[:limit]


if __name__ == "__main__":
    for record in json.loads((DATA / "manifest.json").read_text()):
        paper = ingest(record["id"], record)
        print(
            paper["id"],
            paper["pages"],
            "pages",
            paper["chunks"],
            "passages",
            flush=True,
        )
