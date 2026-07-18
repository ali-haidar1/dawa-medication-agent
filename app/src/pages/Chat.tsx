import { useEffect, useRef, useState } from "react";
import { Send, Check, X, ShieldCheck } from "lucide-react";
import {
  addMedicationFromAssistant,
  askAssistant,
  updateMedication,
  type AssistantAction,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "../components/Toast";
import { Logo } from "../components/Logo";

type ActionStatus = "pending" | "applied" | "declined";

interface ChatMsg {
  id: number;
  role: "user" | "assistant";
  /** User messages are plain strings; assistant messages are bilingual. */
  text: string | { en: string; ar: string };
  action?: AssistantAction;
  actionStatus?: ActionStatus;
  /** Newly-arrived assistant message: revealed with the typewriter effect once. */
  fresh?: boolean;
}

/** Reveals text like a model generating tokens; calls onDone when finished. */
function TypewriterText({ text, onDone }: { text: string; onDone: () => void }) {
  const [n, setN] = useState(0);
  const doneRef = useRef(false);

  useEffect(() => {
    // Hidden tab: timers are throttled to ~1Hz, which would crawl the reveal for
    // minutes — show the full text at once instead.
    if (document.hidden) {
      setN(text.length);
      return;
    }
    setN(0);
    const iv = setInterval(() => setN((v) => Math.min(v + 2, text.length)), 18);
    return () => clearInterval(iv);
  }, [text]);

  // Completion is reported from an effect, never from inside a state updater
  // (updaters must stay pure — calling setMessages from one is undefined behaviour).
  useEffect(() => {
    if (!doneRef.current && text.length > 0 && n >= text.length) {
      doneRef.current = true;
      onDone();
    }
  }, [n, text.length, onDone]);

  return (
    <p className="whitespace-pre-wrap">
      {text.slice(0, n)}
      {n < text.length && (
        <span aria-hidden className="animate-pulse-soft text-primary-strong">
          ▍
        </span>
      )}
    </p>
  );
}

// Module-level cache so the conversation survives tab switches within a session.
let chatCache: ChatMsg[] = [];
let nextId = 1;

export function Chat() {
  const { t, lang } = useI18n();
  const { showToast } = useToast();
  const [messages, setMessages] = useState<ChatMsg[]>(chatCache);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatCache = messages;
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  function renderText(text: ChatMsg["text"]): string {
    return typeof text === "string" ? text : text[lang];
  }

  async function send() {
    const message = input.trim();
    if (!message || thinking) return;
    setInput("");
    setMessages((prev) => [...prev, { id: nextId++, role: "user", text: message }]);
    setThinking(true);
    try {
      // The rule-based advisor answers in ~50ms, which flashed the typing indicator and
      // read as glitchy. "Thinking" time now scales with the length of the answer (like
      // a model generating), floored so the beat always registers; the reply itself is
      // never delayed beyond that.
      const started = Date.now();
      const reply = await askAssistant(message);
      const target = 900 + Math.min(reply.text.en.length * 5, 1700);
      const remaining = target - (Date.now() - started);
      if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
      setMessages((prev) => [
        ...prev,
        {
          id: nextId++,
          role: "assistant",
          text: reply.text,
          action: reply.action,
          actionStatus: reply.action ? "pending" : undefined,
          fresh: true,
        },
      ]);
    } catch {
      showToast(t("chat.error"), "error");
    } finally {
      setThinking(false);
    }
  }

  async function decideAction(msgId: number, action: AssistantAction, accept: boolean) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, actionStatus: accept ? "applied" : "declined" } : m,
      ),
    );
    if (accept) {
      try {
        let applied: string;
        if (action.kind === "add") {
          // Writes only happen HERE, after the explicit tap — the advisor itself
          // never inserts anything (safety invariant).
          const { dosesCreated } = await addMedicationFromAssistant(action);
          applied = t("chat.addApplied", { n: dosesCreated });
        } else {
          await updateMedication(action.medicationId, action.patch);
          applied = t("chat.applied");
        }
        setMessages((prev) => [
          ...prev,
          { id: nextId++, role: "assistant", text: { en: applied, ar: applied }, fresh: true },
        ]);
      } catch {
        showToast(t("chat.error"), "error");
      }
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId++,
          role: "assistant",
          text: { en: t("chat.cancelled"), ar: t("chat.cancelled") },
          fresh: true,
        },
      ]);
    }
  }

  return (
    <div className="flex flex-col">
      <div className="space-y-4 pb-28">
        {/* Welcome bubble */}
        <div className="flex items-end gap-2">
          <Logo size={32} className="mb-1 shrink-0" />
          <div className="max-w-[85%] rounded-2xl rounded-es-md border border-border bg-card px-4 py-3 text-base shadow-sm">
            {t("chat.welcome")}
          </div>
        </div>

        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ee-md bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-sm">
                {renderText(m.text)}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-end gap-2">
              <Logo size={32} className="mb-1 shrink-0" />
              <div className="max-w-[85%] space-y-3 rounded-2xl rounded-es-md border border-border bg-card px-4 py-3 text-base shadow-sm">
                {m.fresh ? (
                  <TypewriterText
                    text={renderText(m.text)}
                    onDone={() =>
                      setMessages((prev) =>
                        prev.map((x) => (x.id === m.id ? { ...x, fresh: false } : x)),
                      )
                    }
                  />
                ) : (
                  <p className="whitespace-pre-wrap">{renderText(m.text)}</p>
                )}
                {/* The proposal card appears once the "generated" text has finished —
                    the agent explains, then asks. */}
                {!m.fresh && m.action && (
                  <div className="rounded-xl border-2 border-primary bg-primary-soft p-3">
                    <p className="flex items-start gap-1.5 text-base font-bold text-primary-strong">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                      {m.action.summary[lang]}
                    </p>
                    {m.actionStatus === "pending" ? (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          data-demo="confirm-action"
                          onClick={() => void decideAction(m.id, m.action as AssistantAction, true)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-extrabold text-primary-foreground"
                        >
                          <Check className="h-5 w-5" aria-hidden />
                          {t("chat.confirmChange")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void decideAction(m.id, m.action as AssistantAction, false)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-border bg-card px-4 text-base font-bold text-muted-foreground"
                        >
                          <X className="h-5 w-5" aria-hidden />
                          {t("common.cancel")}
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 flex items-center gap-1 text-sm font-bold text-muted-foreground">
                        {m.actionStatus === "applied" ? (
                          <Check className="h-4 w-4 text-primary-strong" aria-hidden />
                        ) : (
                          <X className="h-4 w-4" aria-hidden />
                        )}
                        {m.actionStatus === "applied"
                          ? t("chat.confirmChange")
                          : t("common.cancel")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ),
        )}

        {thinking && (
          <div className="flex items-end gap-2" role="status" aria-label={t("chat.thinking")}>
            <Logo size={32} className="mb-1 shrink-0" />
            <div className="flex gap-1.5 rounded-2xl rounded-es-md border border-border bg-card px-4 py-4 shadow-sm">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="animate-typing-dot block h-2 w-2 rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer — sits just above the tab bar */}
      <div className="fixed inset-x-0 bottom-[88px] z-20">
        <div className="mx-auto max-w-md px-4">
          <p className="mb-1.5 text-center text-xs text-muted-foreground">
            {t("chat.disclaimer")}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="flex items-center gap-2 rounded-full border border-border bg-card p-1.5 shadow-lg"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("chat.placeholder")}
              aria-label={t("chat.placeholder")}
              className="min-h-[44px] flex-1 bg-transparent px-4 text-base font-semibold text-foreground outline-none placeholder:font-normal"
            />
            <button
              type="submit"
              disabled={!input.trim() || thinking}
              aria-label={t("chat.send")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
            >
              <Send className="h-5 w-5 rtl:-scale-x-100" aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
