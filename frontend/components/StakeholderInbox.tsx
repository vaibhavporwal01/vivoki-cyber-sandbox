"use client";

import { useEffect, useState } from "react";
import { CornerUpLeft, Forward, Mail, MailOpen, Send, ShieldOff } from "lucide-react";
import type { Message, Option, ResponseState } from "@/lib/types";
import { Modal } from "./ui";

type Props = {
  messages: Message[];          // already filtered to arrived ones
  pendingCount: number;         // messages not yet arrived
  read: Set<string>;
  responses: Record<string, ResponseState>;
  forwardTargets: Option[];
  readOnly: boolean;
  onOpen: (mid: string) => void;
  onRespond: (mid: string, action: "reply" | "forward", body: string, forwardTo: string | null) => Promise<boolean>;
  onPasteBlocked: (mid: string) => void;
  onDraftStarted: (mid: string) => void;
};

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export function StakeholderInbox(p: Props) {
  const [sel, setSel] = useState<string | null>(p.messages[0]?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"reply" | "forward">("reply");
  const [fwd, setFwd] = useState<string>("");
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!sel && p.messages[0]) open(p.messages[0].id);
  }, [p.messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function open(mid: string) {
    setSel(mid);
    setMode("reply");
    setFwd("");
    p.onOpen(mid);
  }

  const msg = p.messages.find((m) => m.id === sel) ?? null;
  const sent = msg ? p.responses[msg.id] : undefined;
  const draft = msg ? drafts[msg.id] ?? "" : "";
  const canSend = mode === "reply" ? words(draft) >= 3 : !!fwd;

  async function send() {
    if (!msg) return;
    setSending(true);
    const ok = await p.onRespond(msg.id, mode, draft, mode === "forward" ? fwd : null);
    setSending(false);
    if (ok) setConfirm(false);
  }

  return (
    <div className="grid h-full grid-cols-[320px_1fr] gap-4">
      <div className="panel flex min-h-0 flex-col">
        <div className="border-b border-ink-700 p-3">
          <div className="label-xs">Inbox · SOC shared mailbox</div>
        </div>
        <ul className="scroll-thin flex-1 overflow-y-auto p-1.5">
          {[...p.messages].reverse().map((m) => {
            const unread = !p.read.has(m.id);
            const done = !!p.responses[m.id];
            return (
              <li key={m.id} className="animate-slide-in">
                <button onClick={() => open(m.id)}
                  className={`w-full rounded-lg p-3 text-left transition ${sel === m.id ? "bg-ink-800" : "hover:bg-ink-850"}`}>
                  <div className="flex items-center gap-2">
                    {unread ? <Mail size={14} className="text-signal" /> : <MailOpen size={14} className="text-ink-500" />}
                    <span className={`truncate text-sm ${unread ? "font-semibold" : ""}`}>{m.from_name}</span>
                    {m.priority === "high" && <span className="chip border-crit/40 py-0 text-[10px] text-crit">high</span>}
                    {done && <span className="chip ml-auto py-0 text-[10px] text-ok">{p.responses[m.id].action === "reply" ? "replied" : "forwarded"}</span>}
                  </div>
                  <div className="mt-1 truncate text-[13px] text-ink-300">{m.subject}</div>
                  <div className="mt-0.5 text-[11px] text-ink-500">{m.from_role}</div>
                </button>
              </li>
            );
          })}
          {p.pendingCount > 0 && (
            <li className="px-3 py-3 text-xs text-ink-500">More messages may arrive while you work.</li>
          )}
        </ul>
      </div>

      <div className="panel flex min-h-0 flex-col">
        {!msg ? (
          <div className="grid flex-1 place-items-center text-ink-500">No message selected.</div>
        ) : (
          <>
            <div className="border-b border-ink-700 p-5">
              <h3 className="font-serif text-xl font-bold">{msg.subject}</h3>
              <div className="mt-1 text-sm text-ink-400">
                <span className="text-ink-100">{msg.from_name}</span>, {msg.from_role} &lt;{msg.from_email}&gt;
              </div>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto p-5">
              <p className="whitespace-pre-line leading-relaxed text-ink-300">{msg.body}</p>

              {sent ? (
                <div className="mt-6 rounded-lg border border-ok/30 bg-ok/5 p-4">
                  <div className="label-xs text-ok">
                    {sent.action === "reply" ? "Your reply" : `Forwarded to ${p.forwardTargets.find((t) => t.id === sent.forward_to)?.label}`}
                  </div>
                  {sent.body && <p className="mt-2 whitespace-pre-line text-sm text-ink-100">{sent.body}</p>}
                </div>
              ) : p.readOnly ? (
                <p className="mt-6 text-sm text-ink-500">No response was sent.</p>
              ) : (
                <div className="mt-6 rounded-lg border border-ink-700">
                  <div className="flex border-b border-ink-700">
                    {msg.allowed_actions.map((a) => (
                      <button key={a} onClick={() => setMode(a)}
                        className={`flex items-center gap-1.5 px-4 py-2 text-sm ${mode === a ? "border-b-2 border-signal text-ink-100" : "text-ink-400"}`}>
                        {a === "reply" ? <CornerUpLeft size={14} /> : <Forward size={14} />} {a === "reply" ? "Reply" : "Forward"}
                      </button>
                    ))}
                  </div>
                  {mode === "forward" && (
                    <div className="border-b border-ink-700 p-3">
                      <select value={fwd} onChange={(e) => setFwd(e.target.value)}
                        className="w-full rounded-md border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-sm outline-none focus:border-signal">
                        <option value="">Forward to...</option>
                        {p.forwardTargets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                    </div>
                  )}
                  <textarea
                    value={draft}
                    onChange={(e) => {
                      if (!draft && e.target.value) p.onDraftStarted(msg.id);
                      setDrafts({ ...drafts, [msg.id]: e.target.value });
                    }}
                    onPaste={(e) => { e.preventDefault(); p.onPasteBlocked(msg.id); }}
                    rows={mode === "reply" ? 9 : 3}
                    maxLength={5000}
                    placeholder={mode === "reply" ? `Write your reply to ${msg.from_name.split(" ")[0]}...` : "Optional note to the recipient"}
                    className="w-full resize-y bg-transparent p-3 text-sm leading-relaxed outline-none"
                  />
                  <div className="flex items-center justify-between border-t border-ink-700 px-3 py-2">
                    <span className="flex items-center gap-1.5 text-xs text-ink-500">
                      <ShieldOff size={12} /> Paste disabled · {words(draft)} words
                    </span>
                    <button disabled={!canSend} onClick={() => setConfirm(true)} className="btn btn-primary">
                      <Send size={14} /> {mode === "reply" ? "Send reply" : "Forward"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Send this response?">
        <p className="text-sm text-ink-300">Like real email, a sent message can't be edited or recalled. It will be scored as written.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setConfirm(false)} className="btn btn-ghost">Keep editing</button>
          <button onClick={send} disabled={sending} className="btn btn-primary"><Send size={14} /> {sending ? "Sending..." : "Send"}</button>
        </div>
      </Modal>
    </div>
  );
}
