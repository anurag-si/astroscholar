import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Orbit,
  Sparkles,
  Square,
  Telescope,
  X,
} from "lucide-react";
import { Chat, Paper, Turn, pdf, suggestions } from "./data";

type Props = {
  chat: Chat;
  papers: Paper[];
  busy: boolean;
  update: (c: Chat) => void;
  ask: (q: string) => void;
  stop: () => void;
};
export function Composer({ chat, papers, busy, update, ask, stop }: Props) {
  const [input, setInput] = useState("");
  const [picker, setPicker] = useState(false);
  function submit() {
    if (input.trim() && !busy) {
      ask(input.trim());
      setInput("");
      setPicker(false);
    }
  }
  return (
    <div className="compose">
      <textarea
        value={input}
        maxLength={2000}
        aria-label="Ask a research question"
        placeholder={
          chat.turns.length
            ? "Ask a follow-up question…"
            : "Ask a question about your papers…"
        }
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="row">
        <button
          className="tool"
          disabled={busy}
          onClick={() => setPicker(!picker)}
        >
          <BookOpen />
          {chat.ids.length ? chat.ids.length + " selected" : "All papers"}
          <ChevronDown size={14} />
        </button>
        <button
          disabled={busy}
          aria-pressed={chat.research}
          className={"tool " + (chat.research ? "chosen" : "")}
          onClick={() => update({ ...chat, research: !chat.research })}
          title="Run multiple searches and write a research brief"
        >
          <Telescope />
          Deep research
        </button>
        {busy ? (
          <button className="send" aria-label="Stop generating" onClick={stop}>
            <Square size={15} fill="white" />
          </button>
        ) : (
          <button
            className="send"
            disabled={!input.trim()}
            onClick={submit}
            aria-label="Send question"
          >
            <ArrowUp size={21} />
          </button>
        )}
      </div>
      {picker && (
        <div className="picker pop">
          <div className="row">
            <strong>Choose up to 4 papers</strong>
            <button
              onClick={() => setPicker(false)}
              aria-label="Close selection"
            >
              <X />
            </button>
          </div>
          <button onClick={() => update({ ...chat, ids: [] })}>
            All papers {!chat.ids.length && <Check />}
          </button>
          {papers.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={chat.ids.includes(p.id)}
                disabled={chat.ids.length >= 4 && !chat.ids.includes(p.id)}
                onChange={(e) =>
                  update({
                    ...chat,
                    ids: e.target.checked
                      ? [...chat.ids, p.id]
                      : chat.ids.filter((i) => i !== p.id),
                  })
                }
              />
              {p.title}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function Answer({ turn: t, pending }: { turn: Turn; pending: boolean }) {
  const [copied, setCopied] = useState(false);
  const formatted = t.text.replace(
    /\[(\d+(?:,\s*\d+)*)\](?!\()/g,
    (_, group: string) =>
      group
        .split(",")
        .map((n) => {
          const i = Number(n);
          return t.sources[i - 1] ? "[" + i + "](#ref" + i + ")" : "";
        })
        .join(" "),
  );
  const references = t.sources
    .map(
      (s, i) =>
        i +
        1 +
        ". " +
        s.title +
        " · p. " +
        s.page +
        " https://ntrs.nasa.gov/citations/" +
        s.id,
    )
    .join("\n");
  const report = "# " + t.question + "\n\n" + t.text + "\n\n" + references;
  return (
    <article className="conversation">
      <div className="question">{t.question}</div>
      <div className="row ai">
        <img src="/orbit.svg" width="26" alt="" />
        AstroScholar
      </div>
      {t.searches && t.searches.length > 1 && (
        <details>
          <summary>{t.searches.length} research searches</summary>
          {t.searches.map((q) => (
            <p key={q}>{q}</p>
          ))}
        </details>
      )}
      {pending && !t.text && !t.error && (
        <p className="thinking">
          {t.sources.length
            ? "Reading the evidence…"
            : t.step || "Searching your papers…"}
        </p>
      )}
      <Markdown
        components={{
          a: ({ href, children }) => {
            const source = href?.startsWith("#ref")
              ? t.sources[Number(href.slice(4)) - 1]
              : null;
            return source ? (
              <a
                className="cite"
                href={pdf(source.id, source.page)}
                target="_blank"
                rel="noreferrer"
                title={source.title + " · p. " + source.page}
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
          img: () => null,
        }}
      >
        {formatted}
      </Markdown>
      {t.error && <p className="error">{t.error}</p>}
      {t.sources.length > 0 && (
        <details className="sources">
          <summary>{t.sources.length} retrieved passages</summary>
          {t.sources.map((s, i) => (
            <div key={i}>
              <a href={pdf(s.id, s.page)} target="_blank" rel="noreferrer">
                [{i + 1}] {s.title} · p. {s.page}
              </a>
              <p>{s.text}</p>
            </div>
          ))}
        </details>
      )}
      {!pending && t.text && (
        <div className="actions row">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(report);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </button>
          <a
            download="AstroScholar.md"
            href={
              "data:text/markdown;charset=utf-8," + encodeURIComponent(report)
            }
          >
            <Download />
            Export
          </a>
        </div>
      )}
    </article>
  );
}

export function ChatPage(props: Props) {
  const { chat, papers, ask, busy } = props;
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [chat.id, chat.turns.length]);
  return (
    <section className="chatpage">
      {!chat.turns.length ? (
        <div className="intro">
          <Orbit size={43} />
          <h1>{chat.research ? "Deep research" : "Ask AstroScholar"}</h1>
          <p>
            {chat.research
              ? "Explore multiple questions and get a cited research brief."
              : "Ask questions and check answers against the original pages."}
          </p>
          {chat.ids.map((id) => (
            <div key={id} className="scope">
              <FileText />
              {papers.find((p) => p.id === id)?.title}
            </div>
          ))}
          <div className="prompts">
            {(chat.ids.length
              ? [
                  "Summarize the main findings",
                  "Explain this research in simple terms",
                  "What are the limitations?",
                ]
              : suggestions
            ).map((q) => (
              <button key={q} onClick={() => ask(q)}>
                <Sparkles />
                {q}
              </button>
            ))}
          </div>
        </div>
      ) : (
        chat.turns.map((t, i) => (
          <Answer
            key={i}
            turn={t}
            pending={busy && i === chat.turns.length - 1}
          />
        ))
      )}
      <div ref={bottom} />
      <div className="dock">
        <Composer {...props} />
      </div>
    </section>
  );
}
