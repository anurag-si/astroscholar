import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Compass,
  History,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Orbit,
  PanelLeft,
  Plus,
  Sparkles,
  Telescope,
  Trash2,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./style.css";
import Papers from "./Papers";
import { Composer, ChatPage } from "./Chat";
import { api, Catalog, Chat, stream, suggestions, useSaved } from "./data";

const blank = (ids: string[] = [], research = false): Chat => ({
  id: crypto.randomUUID(),
  turns: [],
  ids,
  research,
});
const links = [
  ["Overview", LayoutDashboard],
  ["Discover", Compass],
  ["Saved papers", Bookmark],
  ["Compare", Columns2],
  ["Deep research", Telescope],
] as const;

function App() {
  const [catalog, setCatalog] = useState<Catalog>({
    papers: [],
    model: "Connecting…",
    local: false,
  });
  const [error, fail] = useState("");
  const [page, show] = useState("Overview");
  const [saved, save] = useSaved<string[]>("astro.saved", []);
  const [chats, history] = useSaved<Chat[]>("astro.history", []);
  const [local, setLocal] = useSaved("astro.local", false);
  const [chat, setChat] = useState(() => blank());
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [mobile, open] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  async function refresh() {
    try {
      setCatalog(await api<Catalog>("library"));
      fail("");
    } catch {
      fail("Could not connect to the research library.");
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(false);
        open(false);
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const localMode = catalog.local && (local || catalog.model.includes("local"));
  function go(next: string, c = blank()) {
    ctrl.current?.abort();
    ctrl.current = null;
    setBusy(false);
    setMenu(false);
    open(false);
    setChat(c);
    show(next);
    window.scrollTo(0, 0);
  }
  async function ask(q: string, base = chat) {
    if (busy) return;
    const current = {
      ...base,
      turns: [...base.turns, { question: q, text: "", sources: [] }],
    };
    go("Chat", current);
    const request = new AbortController();
    ctrl.current = request;
    setBusy(true);
    function commit() {
      setChat({ ...current, turns: [...current.turns] });
      history((old) =>
        [current, ...old.filter((c) => c.id !== current.id)].slice(0, 25),
      );
    }
    try {
      await stream(current, localMode, request.signal, (event) => {
        if (request.signal.aborted) return;
        const last = current.turns.at(-1)!;
        current.turns[current.turns.length - 1] = {
          ...last,
          ...event,
          text: last.text + (event.text || ""),
        };
        setChat({ ...current, turns: [...current.turns] });
      });
      if (!request.signal.aborted) commit();
    } catch (e) {
      if (ctrl.current === request) {
        current.turns.at(-1)!.error = request.signal.aborted
          ? "Generation stopped."
          : (e as Error).message;
        commit();
      }
    } finally {
      if (ctrl.current === request) setBusy(false);
    }
  }
  const props = {
    papers: catalog.papers,
    chat,
    update: setChat,
    ask,
    busy,
    stop: () => ctrl.current?.abort(),
  };
  return (
    <div
      className={
        "shell " + (collapsed ? "collapsed " : "") + (mobile ? "mobile" : "")
      }
    >
      {mobile && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => open(false)}
        />
      )}
      <aside>
        <div className="brand row">
          <button onClick={() => go("Overview")}>
            <img src="/orbit.svg" alt="" />
            AstroScholar
          </button>
          <button
            className="compact"
            aria-label="Close sidebar"
            onClick={() => open(false)}
          >
            <X />
          </button>
        </div>
        <button className="new" onClick={() => go("Chat")}>
          <Plus size={19} />
          New chat
        </button>
        <nav>
          {links.map(([label, Icon]) => (
            <button
              key={label}
              className={
                page === label ||
                (label === "Deep research" && page === "Chat" && chat.research)
                  ? "active"
                  : ""
              }
              onClick={() =>
                label === "Deep research"
                  ? go("Chat", blank([], true))
                  : go(label)
              }
            >
              <Icon />
              {label}
              {label === "Saved papers" && saved.length > 0 && (
                <small>{saved.length}</small>
              )}
            </button>
          ))}
        </nav>
        <div className="recent">
          <div className="row">
            <History />
            Recent chats
          </div>
          {!chats.length && <p>Your chats will appear here.</p>}
          {chats.map((c) => (
            <div
              key={c.id}
              className={"row history " + (chat.id === c.id ? "active" : "")}
            >
              <button onClick={() => go("Chat", c)}>
                <MessageSquare />
                <span>{c.turns[0].question}</span>
              </button>
              <button
                aria-label="Delete chat"
                onClick={() => {
                  history(chats.filter((x) => x.id !== c.id));
                  if (chat.id === c.id) go("Chat");
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className="index">
          <div className="row">
            <Orbit />
            Knowledge base
          </div>
          <p>
            {catalog.papers.length} papers ·{" "}
            {catalog.papers.reduce((n, p) => n + (p.pages || 0), 0)} pages
          </p>
        </div>
      </aside>
      <main>
        <header className="row">
          <button
            className="desktop"
            aria-label="Toggle sidebar"
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft />
          </button>
          <button
            className="compact"
            aria-label="Open navigation"
            onClick={() => open(true)}
          >
            <Menu />
          </button>
          <span>Workspace</span>
          <ChevronRight size={14} />
          <strong>
            {page === "Chat" && chat.research ? "Deep research" : page}
          </strong>
          <div className="relative models">
            <button
              className="outline"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Sparkles />
              {localMode
                ? "Qwen3 local"
                : catalog.model === "gemini-3.1-flash-lite"
                  ? "Gemini 3.1 Flash-Lite"
                  : catalog.model}
              <ChevronDown size={14} />
            </button>
            {menu && (
              <div className="pop">
                {catalog.model.startsWith("gemini") && (
                  <button
                    onClick={() => {
                      setLocal(false);
                      setMenu(false);
                    }}
                  >
                    Gemini · Cloud {!localMode && <Check />}
                  </button>
                )}
                {catalog.local && (
                  <button
                    onClick={() => {
                      setLocal(true);
                      setMenu(false);
                    }}
                  >
                    Qwen3 · Local {localMode && <Check />}
                  </button>
                )}
                <p>
                  {localMode
                    ? "Questions and passages stay on this Mac."
                    : catalog.model.startsWith("gemini")
                      ? "Selected passages and questions go to Gemini."
                      : "Set GEMINI_API_KEY in .env to enable chat."}
                </p>
              </div>
            )}
          </div>
        </header>
        {error && (
          <p className="error">
            {error} <button onClick={refresh}>Retry</button>
          </p>
        )}
        {page === "Overview" && (
          <div className="hero">
            <div className="sky" />
            <div className="planet" />
            <div className="orbit" />
            <div className="orbit second" />
            <div className="heroContent">
              <div className="eyebrow">
                <span />
                Mars exploration
              </div>
              <h1>Ask AstroScholar</h1>
              <Composer {...props} />
              <div className="quick">
                {suggestions.slice(0, 2).map((q) => (
                  <button key={q} onClick={() => ask(q)}>
                    {q}
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {page === "Chat" ? (
          <ChatPage {...props} />
        ) : (
          <Papers
            key={page}
            page={page}
            local={localMode}
            saved={saved}
            save={(id) =>
              save(
                saved.includes(id)
                  ? saved.filter((x) => x !== id)
                  : [...saved, id],
              )
            }
            papers={catalog.papers}
            refresh={refresh}
            ask={(ids, q) => (q ? ask(q, blank(ids)) : go("Chat", blank(ids)))}
          />
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
