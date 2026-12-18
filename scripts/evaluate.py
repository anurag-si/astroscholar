"""Small, reproducible retrieval smoke test against a running AstroScholar server."""

import requests

CASES = [
    ("Did Curiosity detect methane in the Martian atmosphere?", {"20140010165"}),
    ("Why did Spirit stop communicating?", {"20160001767"}),
    (
        "What rocks did Perseverance find on the Jezero crater floor?",
        {"20220000501", "20240000548", "20230016438"},
    ),
    (
        "What do pressure measurements reveal about the Jezero atmosphere?",
        {"20230001083"},
    ),
    ("What potential biosignature did Perseverance detect?", {"20250001217"}),
    ("What was the composition of gases measured by Curiosity?", {"20150001273"}),
]
BASE = "http://127.0.0.1:8000/api"


def main():
    ranks = []
    for question, expected in CASES:
        result = requests.get(BASE + "/search", params={"q": question}, timeout=30)
        result.raise_for_status()
        hits = result.json()[:5]
        rank = next((i for i, hit in enumerate(hits, 1) if hit["id"] in expected), None)
        ranks.append(rank)
        print(f"{rank or 'miss'} | {question}")
    print(f"Document hit@5: {sum(bool(i) for i in ranks)}/{len(ranks)}")
    print(f"MRR@5: {sum(1 / i for i in ranks if i) / len(ranks):.3f}")


if __name__ == "__main__":
    main()
