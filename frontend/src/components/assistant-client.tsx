"use client";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Eraser, Loader2, Send, User } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { useToast } from "./toast";
import { Button, Card, cx } from "./ui";

type Msg = { id: string; role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Which programs am I most likely to get into, and why?",
  "Where am I lacking in ECTS and how do I fix it?",
  "Explain my German grade conversion",
  "Make me a month-by-month timeline for my target intake",
  "Outline an SOP for my top match",
  "Do I need APS and the dMAT?",
];

export function AssistantClient({ initial, aiEnabled, prefill }: { initial: Msg[]; aiEnabled: boolean; prefill?: string }) {
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [input, setInput] = useState(prefill ?? "");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    const uid = crypto.randomUUID();
    const aid = crypto.randomUUID();
    setMsgs((m) => [...m, { id: uid, role: "user", content: message }, { id: aid, role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Assistant unavailable");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, content: x.content + chunk } : x)));
      }
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Assistant unavailable");
      setMsgs((m) => m.filter((x) => x.id !== aid));
    } finally {
      setBusy(false);
      taRef.current?.focus();
    }
  }

  async function clear() {
    if (!confirm("Clear the whole conversation?")) return;
    await fetch("/api/assistant", { method: "DELETE" });
    setMsgs([]);
  }

  return (
    <Card className="flex h-[calc(100dvh-15rem)] min-h-[480px] flex-col overflow-hidden lg:h-[calc(100dvh-16rem)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <div className="flex items-center gap-2 text-sm">
          <span className={cx("size-2 rounded-full", aiEnabled ? "bg-good" : "bg-warn")} aria-hidden />
          <span className="text-ink-2">{aiEnabled ? "AI assistant · knows your profile, matches and gaps" : "Offline mode · rule-based answers (add ANTHROPIC_API_KEY for full AI)"}</span>
        </div>
        {msgs.length > 0 && (
          <Button size="sm" variant="ghost" onClick={clear}>
            <Eraser className="size-3.5" /> Clear
          </Button>
        )}
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6" aria-live="polite">
        {msgs.length === 0 && (
          <div className="mx-auto max-w-xl py-6 text-center">
            <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-primary text-white shadow-e2">
              <Bot className="size-6" />
            </div>
            <h2 className="font-display text-2xl">Ask me anything about your application</h2>
            <p className="mt-2 text-sm text-ink-3">I can see your grades, ECTS, scores, matches and gaps — not your raw documents.</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-sm text-ink-2 transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-ink">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m) => (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cx("flex gap-3", m.role === "user" && "flex-row-reverse")}>
              <div className={cx("grid size-8 shrink-0 place-items-center rounded-full", m.role === "user" ? "bg-accent-soft text-[#7a5200]" : "bg-primary text-white")}>
                {m.role === "user" ? <User className="size-4" /> : <Bot className="size-4" />}
              </div>
              <div className={cx("max-w-[85%] rounded-2xl px-4 py-3 text-[0.9375rem] leading-relaxed", m.role === "user" ? "bg-primary text-white" : "border border-line bg-surface-2/50 text-ink")}>
                {m.content ? (
                  <div className="prose-chat">
                    <Markdown text={m.content} />
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-2 text-ink-3">
                    <Loader2 className="size-4 animate-spin" /> Thinking…
                  </span>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        <div ref={endRef} />
      </div>
      <form
        className="border-t border-line bg-surface p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-bg p-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder="Ask about ECTS, deadlines, APS, your SOP…"
            aria-label="Message"
            className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[0.9375rem] focus:outline-none"
          />
          <Button type="submit" disabled={busy || !input.trim()} aria-label="Send">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Minimal, safe markdown: paragraphs, bullet/numbered lists, **bold**, *italic*, `code`. No HTML injection. */
function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n").filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          const ordered = /^\s*\d/.test(lines[0]);
          const items = lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</li>);
          return ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
        }
        if (/^#{1,4}\s/.test(b)) return <p key={i}><strong>{inline(b.replace(/^#{1,4}\s/, ""))}</strong></p>;
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

function inline(s: string) {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    if (/^\*\*.+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(p)) return <code key={i}>{p.slice(1, -1)}</code>;
    if (/^(_.+_|\*.+\*)$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}
