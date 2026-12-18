"""Export the local demo corpus, or restore it at container startup."""
import gzip
import json
import os
import sys

from cryptography.fernet import Fernet
from dotenv import load_dotenv

from .library import ROOT, CATALOG, DATA, index, library


def main():
    load_dotenv(ROOT / ".env")
    cipher = Fernet(os.environ["CORPUS_KEY"].encode())
    path = DATA / "demo.enc"
    if "--export" in sys.argv:
        records = index.get(include=["embeddings", "documents", "metadatas"])
        payload = {k: records[k] for k in ("ids", "documents", "metadatas")}
        payload["embeddings"] = records["embeddings"].tolist()
        payload["papers"] = library()
        path.write_bytes(cipher.encrypt(gzip.compress(json.dumps(payload).encode())))
    else:
        payload = json.loads(gzip.decompress(cipher.decrypt(path.read_bytes())))
        papers = payload.pop("papers")
        index.upsert(**payload)
        CATALOG.write_text(json.dumps(papers))
        print("Restored", len(papers), "papers", flush=True)


if __name__ == "__main__":
    main()
