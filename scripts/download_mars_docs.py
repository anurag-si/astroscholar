"""Download a small, curated Mars rover corpus from NASA NTRS."""

import json
from pathlib import Path

import requests


BASE_URL = "https://ntrs.nasa.gov"
ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
MANIFEST_PATH = ROOT / "data" / "manifest.json"
MAX_PDF_BYTES = 50 * 1024 * 1024

# A focused starter corpus spanning Perseverance, Curiosity, and Spirit.
CITATION_IDS = [
    "20250001217",  # Potential biosignature observed by Perseverance
    "20240000548",  # Jezero crater rocks
    "20230001083",  # Martian atmosphere at Jezero crater
    "20220000501",  # Perseverance exploration of the Jezero crater floor
    "20140010165",  # Curiosity methane measurement
    "20130014467",  # Curiosity and the Martian climate
    "20160001767",  # Spirit end of mission report
    "20090014114",  # Mars Exploration Rover mission
    "20240000509",  # Field geologic mapping
    "20230000535",  # Sediments in the delta
    "20210026260",  # Máaz formation samples
    "20150001273",  # Atmospheric gases
    "20160005328",  # Ancient and modern habitability
    "20130009716",  # Rocknest deposit
    "20160012384",  # ChemCam
    "20230000588",  # Jezero delta front
    "20140013470",  # Mars 2020 mission
    "20140010431",  # Peace Vallis fan
    "20140017076",  # Yellowknife Bay
    "20230016438",  # Jezero floor geology
]


def download_pdf(session: requests.Session, url: str, destination: Path) -> None:
    temporary = destination.with_suffix(".pdf.part")
    try:
        with session.get(url, stream=True, timeout=(10, 60)) as response:
            response.raise_for_status()
            written = 0
            with temporary.open("wb") as output:
                for chunk in response.iter_content(chunk_size=64 * 1024):
                    if not chunk:
                        continue
                    written += len(chunk)
                    if written > MAX_PDF_BYTES:
                        raise ValueError(f"PDF exceeds {MAX_PDF_BYTES} bytes: {url}")
                    output.write(chunk)
        if not is_pdf(temporary):
            raise ValueError(f"Response is not a PDF: {url}")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def is_pdf(path: Path) -> bool:
    if not path.exists():
        return False
    with path.open("rb") as source:
        return source.read(5) == b"%PDF-"


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    records = []
    with requests.Session() as session:
        session.headers.update({"User-Agent": "nasa-rag-starter/0.1"})
        for citation_id in CITATION_IDS:
            citation_url = f"{BASE_URL}/citations/{citation_id}" # url for fetching
            response = session.get(f"{BASE_URL}/api/citations/{citation_id}", timeout=30)
            response.raise_for_status()
            citation = response.json() # url response
            pdfs = [
                item for item in citation.get("downloads", [])
                if item.get("mimetype") == "application/pdf" and item.get("links", {}).get("pdf")
            ] # pdf files
            if not pdfs:
                print(f"Skipping {citation_id}: no public PDF")
                continue
            pdf_url = BASE_URL + pdfs[0]["links"]["pdf"]
            destination = RAW_DIR / f"{citation_id}.pdf"
            if not is_pdf(destination):
                download_pdf(session, pdf_url, destination)
                print(f"Downloaded {destination.name}")
            else:
                print(f"Already present: {destination.name}")
            records.append({
                "id": citation_id,
                "title": citation["title"],
                "citation_url": citation_url,
                "pdf_url": pdf_url,
                "local_path": str(destination.relative_to(ROOT)),
            })

    MANIFEST_PATH.write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n")
    print(f"Saved {len(records)} records to {MANIFEST_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
