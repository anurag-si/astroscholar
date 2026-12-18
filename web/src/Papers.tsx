import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  Columns2,
  ExternalLink,
  FileText,
  Grid2X2,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { Paper, Source, Summary, api, author, cover, pdf } from "./data";

type Props = {
  page: string;
  papers: Paper[];
  saved: string[];
  save: (id: string) => void;
  ask: (ids: string[], q?: string) => void;
  refresh: () => Promise<void>;
  local: boolean;
};
function BookmarkButton({
  paper,
  saved,
  save,
}: {
  paper: Paper;
  saved: string[];
  save: Props["save"];
}) {
  const active = saved.includes(paper.id);
  return (
    <button
      className={"bookmark " + (active ? "on" : "")}
      aria-label={active ? "Remove bookmark" : "Bookmark paper"}
      aria-pressed={active}
      onClick={() => save(paper.id)}
    >
      <Bookmark fill={active ? "currentColor" : "none"} />
    </button>
  );
}

function Detail({
  paper: p,
  close,
  ask,
  save,
  saved,
  refresh,
  local,
}: Props & { paper: Paper; close: () => void }) {
  const [summary, setSummary] = useState<Summary>();
  const [loading, setLoading] = useState("");
  const [error, fail] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function run(mode: string) {
    setLoading(mode);
    fail("");
    try {
      if (mode === "summary")
        setSummary(await api<Summary>("summary/" + p.id + "?local=" + local));
      else {
        await api("library/" + p.id, "POST");
        await refresh();
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setLoading("");
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <section className="detail">
        <div className="row">
          <span>
            {p.year} · {p.kind.split(" (")[0]}
          </span>
          <button aria-label="Close paper" onClick={close}>
            <X size={21} />
          </button>
        </div>
        <h2>{p.title}</h2>
        <p className="byline">
          {p.authors.slice(0, 6).join(" · ")}
          {p.authors.length > 6 ? " et al." : ""}
        </p>
        <div className="row wrap">
          {p.pages ? (
            <>
              <button className="primary" onClick={() => ask([p.id])}>
                <Sparkles />
                Ask paper
              </button>
              <a
                className="outline"
                href={pdf(p.id)}
                target="_blank"
                rel="noreferrer"
              >
                <FileText />
                PDF · {p.pages} {p.pages === 1 ? "page" : "pages"}
              </a>
              <BookmarkButton {...{ paper: p, saved, save }} />
            </>
          ) : p.pdf_url ? (
            <button
              className="primary"
              disabled={!!loading}
              onClick={() => run("add")}
            >
              <Plus />
              {loading === "add" ? "Indexing…" : "Add to library"}
            </button>
          ) : (
            <span>Abstract only</span>
          )}
          <a
            className="outline"
            href={p.citation_url}
            target="_blank"
            rel="noreferrer"
          >
            NASA
            <ExternalLink />
          </a>
        </div>
        {error && <p className="error">{error}</p>}
        {p.abstract && (
          <>
            <h3>Abstract</h3>
            <p>{p.abstract}</p>
            {!summary ? (
              <button
                className="outline"
                disabled={!!loading}
                onClick={() => run("summary")}
              >
                <Sparkles />
                {loading === "summary" ? "Summarizing…" : "Summarize abstract"}
              </button>
            ) : (
              <section className="summary">
                <h3>AI summary</h3>
                {summary.overview}
                <ul>
                  {summary.findings.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <strong>Scope</strong>
                <p>{summary.limitations}</p>
              </section>
            )}
          </>
        )}
      </section>
    </dialog>
  );
}

export default function Papers(props: Props) {
  const { page, papers, saved, save, ask } = props;
  const discover = page === "Discover";
  const [selected, select] = useState<Paper>();
  const [compare, setCompare] = useState<string[]>([]);
  const comparing = page === "Compare";
  const [q, search] = useState("");
  const [sort, sortBy] = useState("Newest first");
  const [filters, showFilters] = useState(false);
  const [list, setList] = useState(discover);
  const [results, setResults] = useState<Paper[]>();
  const [offline, setOffline] = useState(false);
  const [hits, setHits] = useState<Source[]>();
  const [error, fail] = useState("");
  const [busy, waiting] = useState(false);
  useEffect(() => {
    let active = true;
    if (!q.trim()) {
      setOffline(false);
      setHits(undefined);
      setResults(undefined);
      waiting(false);
      fail("");
      return;
    }
    waiting(true);
    fail("");
    const timer = setTimeout(
      async () => {
        try {
          const query = "?q=" + encodeURIComponent(q.trim());
          if (discover) {
            try {
              const data = await api<Paper[]>("discover" + query);
              if (active) {
                setOffline(false);
                setResults(data);
              }
            } catch {
              const matches = await api<Source[]>("search" + query);
              if (active) {
                setOffline(true);
                const keys = new Set(matches.filter(s => s.score >= 0.35).map(s => s.id));
                setResults(papers.filter(p => keys.has(p.id) || p.title.toLowerCase().includes(q.trim().toLowerCase())));
              }
            }
          } else {
            const data = await api<Source[]>("search" + query);
            if (active) setHits(data.filter((s) => s.score >= 0.3));
          }
        } catch (e) {
          if (active) fail((e as Error).message);
        } finally {
          if (active) waiting(false);
        }
      },
      discover ? 650 : 300,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, discover, papers]);
  const indexed = (p: Paper) => papers.find((x) => x.id === p.id) || p;
  const rank = (p: Paper) =>
    p.title.toLowerCase().includes(q.trim().toLowerCase())
      ? -1
      : (hits?.findIndex((s) => s.id === p.id) ?? -1);
  let visible = discover
    ? (results || []).map(indexed)
    : papers.filter((p) => page !== "Saved papers" || saved.includes(p.id));
  if (!discover) {
    visible.sort((a, b) =>
      sort === "Title A–Z"
        ? a.title.localeCompare(b.title)
        : sort === "Most pages"
          ? b.pages! - a.pages!
          : sort === "Oldest first"
            ? a.year.localeCompare(b.year)
            : b.year.localeCompare(a.year),
    );
    if (q.trim())
      visible = visible
        .filter(
          (p) =>
            [p.title, ...p.authors, p.year]
              .join(" ")
              .toLowerCase()
              .includes(q.trim().toLowerCase()) ||
            hits?.some((s) => s.id === p.id),
        )
        .sort((a, b) => rank(a) - rank(b));
  }
  return (
    <section className="library">
      <div className="bar row wrap">
        <h2>
          {page === "Overview"
            ? "Paper library"
            : discover
              ? "Discover NASA papers"
              : page}
          {!discover && <small>{visible.length}</small>}
        </h2>
        {!discover && (
          <>
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Search library"
                placeholder="Search papers"
                maxLength={250}
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="relative">
              <button
                className="outline"
                aria-label="Sort papers"
                onClick={() => showFilters(!filters)}
              >
                <SlidersHorizontal />
              </button>
              {filters && (
                <div className="pop sort">
                  {[
                    "Newest first",
                    "Oldest first",
                    "Most pages",
                    "Title A–Z",
                  ].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        sortBy(s);
                        showFilters(false);
                      }}
                    >
                      {s}
                      {sort === s && <Check />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="views">
              <button
                aria-label="Grid view"
                aria-pressed={!list}
                onClick={() => setList(false)}
              >
                <Grid2X2 />
              </button>
              <button
                aria-label="List view"
                aria-pressed={list}
                onClick={() => setList(true)}
              >
                <List />
              </button>
            </div>
          </>
        )}
      </div>
      {discover && (
        <>
          <label className="search wide">
            <Search />
            <input
              autoFocus
              type="search"
              placeholder="Search the NASA Technical Reports Server"
              maxLength={250}
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {!q && (
            <div className="prompts">
              {[
                "Mars habitats",
                "Perseverance rover",
                "Lunar exploration",
                "James Webb telescope",
              ].map((t) => (
                <button key={t} onClick={() => search(t)}>
                  {t}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {comparing && (
        <div className="compare row wrap">
          <span>Select 2 to 4 papers</span>
          <button
            className="primary"
            disabled={compare.length < 2}
            onClick={() =>
              ask(
                compare,
                "Compare the objectives, key findings and limitations of these papers.",
              )
            }
          >
            <Columns2 />
            Compare ({compare.length})
          </button>
        </div>
      )}
      {busy && (
        <p className="thinking">Searching {discover ? "NASA" : "passages"}…</p>
      )}
      {offline && !busy && <p>Live catalog unavailable. Showing matches from the library.{" "}
        <a href={"https://ntrs.nasa.gov/search?q=" + encodeURIComponent(q)} target="_blank" rel="noreferrer"><u>Search all NASA reports ↗</u></a>
      </p>}
      {error && <p className="error">{error}</p>}
      {!busy && !error && !visible.length && (!discover || q) && (
        <div className="empty">
          <BookOpen />
          <h3>
            {page === "Saved papers" && !saved.length
              ? "Bookmark a paper to save it here."
              : "No matching papers found."}
          </h3>
        </div>
      )}
      <div className={list ? "list" : "grid"}>
        {visible.map((p) => {
          const chosen = compare.includes(p.id);
          const image = cover(p);
          return (
            <article
              className={"card " + (chosen ? "selected" : "")}
              key={p.id}
            >
              <button
                className="open"
                disabled={comparing && !chosen && compare.length === 4}
                onClick={() =>
                  comparing
                    ? setCompare(
                        chosen
                          ? compare.filter((x) => x !== p.id)
                          : [...compare, p.id],
                      )
                    : select(p)
                }
              >
                {image ? (
                  <img className="photo" src={image} alt="" />
                ) : (
                  <div className="photo placeholder">
                    <FileText size={28} />
                  </div>
                )}
                <div className="info">
                  <div className="meta">
                    {p.year}
                    <i />
                    {p.kind.split(" (")[0]}
                    {discover && (
                      <b>
                        {p.pages
                          ? "In library"
                          : p.pdf_url
                            ? "PDF available"
                            : "Abstract"}
                      </b>
                    )}
                  </div>
                  <h3>{p.title}</h3>
                  <div className="author">
                    {author(p)}
                    {p.pages && (
                      <span>
                        <FileText />
                        {p.pages} {p.pages === 1 ? "page" : "pages"}
                      </span>
                    )}
                  </div>
                </div>
              </button>
              {comparing ? (
                <span className="checkbox">{chosen && <Check />}</span>
              ) : p.pages ? (
                <BookmarkButton {...{ paper: p, saved, save }} />
              ) : (
                <button
                  className="bookmark"
                  aria-label="View paper"
                  onClick={() => select(p)}
                >
                  <ArrowUpRight />
                </button>
              )}
            </article>
          );
        })}
      </div>
      {selected && (
        <Detail
          {...props}
          paper={indexed(selected)}
          close={() => select(undefined)}
        />
      )}
    </section>
  );
}
