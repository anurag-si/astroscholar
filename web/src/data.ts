import { useEffect, useState } from "react";
export type Paper = {
  id: string;
  title: string;
  year: string;
  authors: string[];
  kind: string;
  abstract: string;
  citation_url: string;
  pdf_url: string | null;
  pages?: number;
  chunks?: number;
};
export type Source = {
  id: string;
  title: string;
  page: number;
  text: string;
  score: number;
};
export type Turn = {
  question: string;
  text: string;
  sources: Source[];
  searches?: string[];
  error?: string;
  step?: string;
};
export type Chat = {
  id: string;
  turns: Turn[];
  ids: string[];
  research: boolean;
};
export type Catalog = { papers: Paper[]; model: string; local: boolean };
export type Summary = {
  overview: string;
  findings: string[];
  limitations: string;
};

export function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(
    () => JSON.parse(localStorage.getItem(key) || "null") ?? initial,
  );
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      console.warn("Browser storage is full");
    }
  }, [value, key]);
  return [value, setValue] as const;
}

export async function api<T>(url: string, method = "GET"): Promise<T> {
  const response = await fetch("/api/" + url, { method });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => ({}))).detail ||
        "Request failed. Please retry.",
    );
  return response.json();
}

export async function stream(
  chat: Chat,
  local: boolean,
  signal: AbortSignal,
  onUpdate: (data: Partial<Turn>) => void,
) {
  const question = chat.turns.at(-1)!.question;
  const history = chat.turns
    .slice(0, -1)
    .filter((t) => !t.error)
    .slice(-4)
    .map((t) => [t.question, t.text]);
  const response = await fetch("/api/chat", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      history,
      ids: chat.ids,
      local,
      research: chat.research,
    }),
  });
  if (!response.ok || !response.body)
    throw Error("Could not start chat. Check your question and retry.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) throw Error("Stream interrupted. Please retry.");
    buffer += value;
    const events = buffer.split("\n\n");
    buffer = events.pop()!;
    for (const event of events) {
      const payload = event.slice(6);
      if (payload === "[DONE]") return;
      onUpdate(JSON.parse(payload));
    }
  }
}

const pictures: Record<string, string> = {
  "20250001217": "26344",
  "20240000548": "25325",
  "20230001083": "19400",
  "20220000501": "23386",
  "20140010165": "04893",
  "20130014467": "21934",
  "20160001767": "05040",
  "20090014114": "23623",
  "20240000509": "24542",
  "20230000535": "26252",
  "20210026260": "26368",
  "20150001273": "23202",
  "20160005328": "11996",
  "20130009716": "19962",
  "20160012384": "24833",
  "20230000588": "24923",
  "20140013470": "26574",
  "20140010431": "21591",
  "20140017076": "24926",
  "20230016438": "25212",
  "20220002150": "25212",
};
export const cover = (paper: Paper) =>
  pictures[paper.id] ? "/images/PIA" + pictures[paper.id] + ".jpg" : "";
export const author = (p: Paper) =>
  (p.authors[0] || "NASA") + (p.authors.length > 1 ? " et al." : "");
export const pdf = (id: string, page = 1) => "/api/pdf/" + id + "#page=" + page;
export const suggestions = [
  "Could Mars have supported life?",
  "What did Curiosity find?",
  "Why did Spirit stop communicating?",
];
