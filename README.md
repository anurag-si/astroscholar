# AstroScholar

Ask questions about Mars exploration, compare NASA reports, and open the PDF page behind a claim. This local research workspace combines a React and TypeScript interface with a FastAPI retrieval and generation pipeline.

![AstroScholar overview with Mars research papers](docs/workspace.jpg)

## Try the demo

1. Ask **Why did Spirit stop communicating?** Open a numbered citation and compare the answer to the original PDF. Expand the retrieved passages to see the evidence supplied to the model.
2. In **Compare**, select two Jezero Crater papers and compare their objectives, findings, and limitations. Ask a follow-up or export the result as Markdown.
3. In **Deep research**, ask **What evidence suggests Jezero Crater once had liquid water?** Expand the searches to inspect the subquestions.
4. Open **Discover**, search for a topic and select a NASA record. Summarize the abstract or add an available PDF to the local knowledge base.

## Run locally

Use Python 3.10+ and Node 24. From the repository root, set up a fresh checkout with the following commands.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
cp -n .env.example .env
npm --prefix web ci
npm --prefix web run build
python -m nasa_rag.library
astroscholar
```

Open [the workspace](http://127.0.0.1:8000) or [FastAPI documentation](http://127.0.0.1:8000/docs). On subsequent runs use `.venv/bin/astroscholar`. For frontend development, run `npm --prefix web run dev` alongside the API. The Vite dev server proxies API requests to port 8000. A Python dependency lock is also included for `uv sync --locked`.

The first index build downloads the embedding model and the 20 public PDFs listed in [the manifest](data/manifest.json). If NASA times out, rerun the indexing command to resume. Local PDFs, the Chroma index, model files and credentials are excluded from Git.

### Generation options

- **Gemini** — Set `GEMINI_API_KEY` in `.env` using [Google AI Studio](https://aistudio.google.com/apikey). The server reads this file at request time. The default is `gemini-3.1-flash-lite`. Gemini receives the question, relevant excerpts and up to four recent turns, or the selected abstract for summaries.
- **Local Qwen3** — On Apple silicon, install the optional dependencies and download the quantized model once. Refresh the workspace and choose Qwen3 in the model menu. This uses about 1 GB of additional model storage.

```sh
python -m pip install -e '.[mac]'
python -c "from huggingface_hub import snapshot_download; snapshot_download('mlx-community/Qwen3-1.7B-4bit', local_dir='data/local/qwen')"
```

Without either generator, library retrieval can still display matching source passages. This app runs as a single-user workspace bound to localhost. Bookmarks and up to 25 chats live in browser storage on the current origin. The indexed library lives on the server.

## How it works

```mermaid
flowchart LR
  A[NASA NTRS] --> B[PyMuPDF page extraction]
  B --> C[Overlapping passages]
  C --> D[MiniLM embeddings]
  D --> E[(Chroma)]
  F[Question] --> G[LangGraph search plan]
  G --> H[LangChain search tool]
  H --> E
  E --> I[Keyword reranking]
  I --> J[Gemini or Qwen3]
  J --> K[Streaming answer and PDF citations]
```

- [Ingestion and retrieval](src/nasa_rag/library.py) preserve PDF page numbers and split each page into windows of up to 120 words with 25 words of overlap. MiniLM runs locally through ONNX Runtime. Chroma finds up to 40 candidate passages by cosine distance. Query term overlap adjusts their ranking.
- [Research workflow](src/nasa_rag/research.py) selects passages from the whole library or up to four papers. Comparison allocates retrieval slots per paper. Deep research uses Gemini function calls to plan up to two extra searches. Local mode uses two fixed query expansions. The graph combines results and removes duplicates before generation.
- [FastAPI](src/nasa_rag/api.py) streams updates as server-sent events. Pydantic validates the structured abstract summaries. [React](web/src/Chat.tsx) maps numbered references to local PDF links, including the page fragment.
- [Discovery](web/src/Papers.tsx) searches live NASA metadata. Imports accept public PDFs up to 50 MB with extractable text. Scanned images, figures and table layouts can lose information during extraction. The displayed year comes from the NTRS identifier.

## Evaluation

Run these checks against a running server with the starter collection.

```sh
python scripts/evaluate.py
npm --prefix web test
```

The retrieval check asks six fixed questions. In the original 20-document index (201 PDF pages, 807 passages), an expected paper ranked first for all six. This measures document retrieval on those examples only. A citation links to a retrieved page and still needs human verification for factual support.

The Playwright suite uses installed Google Chrome. It checks bookmarks and PDF bytes, comparison across both selected papers, chat restoration, and mobile NASA discovery. The live tests require network access and a configured generator.

## Sources

Research records and downloads come from [NASA STI's Technical Reports Server](https://ntrs.nasa.gov/). See the individual records for authorship and rights information. The cover images illustrate the topics. The [Mars globe](https://science.nasa.gov/resource/mars-planet-globe/) is credited to NASA/JPL-Caltech. Other images use their original PIA identifiers from the [NASA Image and Video Library](https://images.nasa.gov/). AstroScholar is an independent project.
