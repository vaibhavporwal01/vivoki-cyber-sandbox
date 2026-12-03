"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderSearch, Inbox, ShieldAlert, Send, Clock, CheckCircle2, Circle, Bell, CloudCheck, CloudUpload } from "lucide-react";
import { api } from "@/lib/api";
import { Telemetry } from "@/lib/telemetry";
import type { AttemptState, Panel, Scenario, TriageState } from "@/lib/types";
import { Brand, Modal } from "./ui";
import { EvidenceVault } from "./EvidenceVault";
import { TriageWorkspace } from "./TriageWorkspace";
import { StakeholderInbox } from "./StakeholderInbox";

const fmt = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};

export function Workspace({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [st, setSt] = useState<AttemptState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("vault");
  const [selectedEv, setSelectedEv] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [readMsgs, setReadMsgs] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const tel = useRef<Telemetry | null>(null);
  const arrivedRef = useRef<number>(-1);

  // ---------- load ----------
  useEffect(() => {
    Promise.all([api.scenario(), api.state(attemptId)])
      .then(([s, a]) => {
        if (a.status === "submitted") return router.replace(`/sandbox/${attemptId}/summary`);
        setScenario(s);
        setSt(a);
        setReadMsgs(new Set(Object.keys(a.responses)));
      })
      .catch((e) => setError(e.message));
  }, [attemptId, router]);

  // ---------- telemetry + integrity ----------
  useEffect(() => {
    const t = new Telemetry(attemptId);
    tel.current = t;
    t.start();
    const onVis = () => {
      t.track(document.hidden ? "tab_hidden" : "tab_visible");
      if (document.hidden) void t.flush();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      t.stop();
    };
  }, [attemptId]);

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const elapsed = st ? (now - new Date(st.started_at).getTime()) / 1000 : 0;
  const limit = (scenario?.time_limit_minutes ?? 45) * 60;
  const remaining = limit - elapsed;

  // ---------- derived ----------
  const opened = useMemo(() => new Set(st?.opened_evidence ?? []), [st?.opened_evidence]);
  const flags = useMemo(() => new Set((st?.flags ?? []).map((f) => `${f.evidence_id}:${f.line_no}`)), [st?.flags]);
  const arrived = useMemo(
    () => (scenario?.messages ?? []).filter((m) => m.arrive_after_sec <= elapsed),
    [scenario, Math.floor(elapsed / 5)], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const unread = arrived.filter((m) => !readMsgs.has(m.id)).length;

  useEffect(() => {
    if (!scenario || !st) return; // start counting only once data is loaded
    if (arrivedRef.current < 0) {
      arrivedRef.current = arrived.length; // messages already here on load: no popup
      return;
    }
    if (arrived.length > arrivedRef.current) {
      const m = arrived[arrived.length - 1];
      setToast(`New message from ${m.from_name}: ${m.subject}`);
      setTimeout(() => setToast(null), 5000);
    }
    arrivedRef.current = arrived.length;
  }, [arrived]);

  // ---------- mutations (optimistic, then persisted) ----------
  const persist = useCallback(async (fn: () => Promise<unknown>) => {
    setSaving((n) => n + 1);
    try {
      await fn();
      return true;
    } catch (e) {
      setToast(`Not saved: ${e instanceof Error ? e.message : "network error"}`);
      setTimeout(() => setToast(null), 5000);
      return false;
    } finally {
      setSaving((n) => n - 1);
    }
  }, []);

  const openEvidence = (eid: string) => {
    setSelectedEv(eid);
    setPanel("vault");
    if (!opened.has(eid)) {
      setSt((s) => (s ? { ...s, opened_evidence: [...s.opened_evidence, eid] } : s));
      tel.current?.track("open_evidence", eid);
      void tel.current?.flush();
    }
  };

  const toggleFlag = (eid: string, line: number) => {
    const on = !flags.has(`${eid}:${line}`);
    setSt((s) => s && {
      ...s,
      flags: on ? [...s.flags, { evidence_id: eid, line_no: line, note: null }]
        : s.flags.filter((f) => !(f.evidence_id === eid && f.line_no === line)),
    });
    void persist(() => api.flag(attemptId, eid, line, on));
  };

  const setTriage = (fid: string, t: TriageState) => {
    setSt((s) => s && { ...s, triage: { ...s.triage, [fid]: t } });
    void persist(() => api.triage(attemptId, fid, t));
  };

  const setContainment = (ids: string[]) => {
    setSt((s) => s && { ...s, containment: ids });
    void persist(() => api.containment(attemptId, ids));
  };

  const setCompliance = (qid: string, ans: string[]) => {
    setSt((s) => s && { ...s, compliance: { ...s.compliance, [qid]: ans } });
    void persist(() => api.compliance(attemptId, qid, ans));
  };

  const respond = async (mid: string, action: "reply" | "forward", body: string, fwd: string | null) => {
    const ok = await persist(() => api.respond(attemptId, mid, action, body, fwd));
    if (ok) {
      setSt((s) => s && {
        ...s,
        responses: { ...s.responses, [mid]: { action, body: body.trim(), forward_to: fwd, sent_at: new Date().toISOString() } },
      });
    }
    return ok;
  };

  const submit = useCallback(async () => {
    setSubmitting(true);
    await tel.current?.flush();
    try {
      await api.submit(attemptId);
      router.push(`/sandbox/${attemptId}/summary`);
    } catch (e) {
      if (e instanceof Error && "status" in e && (e as { status: number }).status === 409) {
        router.push(`/sandbox/${attemptId}/summary`);
        return;
      }
      setSubmitting(false);
      setToast(`Submit failed: ${e instanceof Error ? e.message : ""}`);
    }
  }, [attemptId, router]);

  // auto-submit when time runs out
  useEffect(() => {
    if (st && scenario && remaining <= 0 && !submitting) void submit();
  }, [remaining <= 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (p: Panel) => {
    setPanel(p);
    tel.current?.track("switch_panel", p);
  };

  if (error) return <div className="grid min-h-screen place-items-center text-crit">{error}</div>;
  if (!scenario || !st) return <div className="grid min-h-screen place-items-center text-ink-400">Loading workspace...</div>;

  const triaged = scenario.findings.filter((f) => st.triage[f.id]?.classification && st.triage[f.id]?.severity).length;
  const answered = scenario.compliance_questions.filter((q) => (st.compliance[q.id] ?? []).length).length;
  const handled = Object.keys(st.responses).length;

  const checklist = [
    { label: "Evidence reviewed", v: opened.size, of: scenario.evidence.length },
    { label: "Indicators flagged", v: flags.size, of: null },
    { label: "Alerts triaged", v: triaged, of: scenario.findings.length },
    { label: "Containment actions", v: st.containment.length, of: null },
    { label: "Compliance answered", v: answered, of: scenario.compliance_questions.length },
    { label: "Messages handled", v: handled, of: scenario.messages.length },
  ];

  const NAV: { id: Panel; label: string; icon: typeof Inbox; badge?: string | number }[] = [
    { id: "vault", label: "Evidence Vault", icon: FolderSearch, badge: `${opened.size}/${scenario.evidence.length}` },
    { id: "triage", label: "Triage Workspace", icon: ShieldAlert, badge: `${triaged}/${scenario.findings.length}` },
    { id: "inbox", label: "Stakeholder Inbox", icon: Inbox, badge: unread || undefined },
    { id: "submit", label: "Submit & Summary", icon: Send },
  ];

  return (
    <div className="grid h-screen grid-rows-[64px_1fr] overflow-hidden">
      {/* Top bar */}
      <header className="flex items-center gap-4 border-b border-ink-700 bg-ink-900 px-5">
        <Brand compact />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px] text-ink-400">
            <span>Simulations</span><span>/</span><span>Cybersecurity &amp; Compliance</span><span>/</span>
            <span className="font-semibold text-ink-100">{scenario.incident_id}</span>
            <span className="ml-1 rounded bg-[#e6f6ee] px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-ok">Live</span>
          </div>
          <div className="truncate font-serif text-[15px] font-bold">{scenario.title}</div>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <span className="hidden items-center gap-1.5 text-xs text-ink-400 md:flex">{st.candidate_name} ·
            {saving > 0 ? <><CloudUpload size={14} /> Saving</> : <><CloudCheck size={14} className="text-ok" /> Saved</>}
          </span>
          <span className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-sm tabular-nums ${
            remaining < 300 ? "border-crit/50 bg-crit/5 text-crit" : "border-ink-700 bg-ink-850 text-ink-100"}`}>
            <Clock size={14} /> {fmt(remaining)}
          </span>
        </div>
      </header>

      <div className="grid min-h-0 grid-cols-[248px_1fr]">
        {/* Sidebar */}
        <nav className="theme-dark flex flex-col bg-ink-950 p-3">
          <div className="px-3 pb-3 pt-2 label-xs">Workspace</div>
          <ul className="space-y-1">
            {NAV.map(({ id, label, icon: Icon, badge }) => (
              <li key={id}>
                <button onClick={() => go(id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
                    panel === id ? "bg-ink-800 text-ink-100 ring-1 ring-ink-600" : "text-ink-400 hover:bg-ink-850 hover:text-ink-100"}`}>
                  <Icon size={16} className={`shrink-0 ${panel === id ? "text-signal" : ""}`} />
                  <span className="whitespace-nowrap">{label}</span>
                  {badge !== undefined && (
                    <span className={`ml-auto rounded px-1.5 text-[11px] ${id === "inbox" ? "bg-signal text-ink-950" : "bg-ink-700 text-ink-300"}`}>{badge}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 px-3">
            <div className="label-xs">Case progress</div>
            <ul className="mt-2 space-y-1.5 text-[12.5px]">
              {checklist.map((c) => {
                const done = c.of ? c.v >= c.of : c.v > 0;
                return (
                  <li key={c.label} className="flex items-center gap-2 text-ink-300">
                    {done ? <CheckCircle2 size={13} className="text-ok" /> : <Circle size={13} className="text-ink-600" />}
                    {c.label}
                    <span className="ml-auto tabular-nums text-ink-500">{c.v}{c.of ? `/${c.of}` : ""}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="mt-auto px-3 text-[11px] leading-relaxed text-ink-500">
            Every action is recorded. Tab switches and paste attempts are reported to reviewers.
          </p>
        </nav>

        {/* Main */}
        <main className="min-h-0 overflow-hidden bg-ink-950 p-5">
          {panel === "vault" && (
            <EvidenceVault evidence={scenario.evidence} opened={opened} flags={flags} readOnly={false}
              selected={selectedEv} onSelect={openEvidence} onToggleFlag={toggleFlag} />
          )}
          {panel === "triage" && (
            <TriageWorkspace scenario={scenario} triage={st.triage} containment={st.containment} compliance={st.compliance}
              opened={opened} readOnly={false} onTriage={setTriage} onContainment={setContainment} onCompliance={setCompliance}
              onViewFinding={(fid) => tel.current?.track("view_finding", fid)} onOpenEvidence={openEvidence} />
          )}
          {panel === "inbox" && (
            <StakeholderInbox messages={arrived} pendingCount={scenario.messages.length - arrived.length} read={readMsgs}
              responses={st.responses} forwardTargets={scenario.forward_targets} readOnly={false}
              onOpen={(mid) => { setReadMsgs((r) => new Set(r).add(mid)); tel.current?.track("open_message", mid); }}
              onRespond={respond}
              onPasteBlocked={(mid) => {
                tel.current?.track("paste_blocked", mid);
                setToast("Pasting is disabled in this assessment. Please type your response.");
                setTimeout(() => setToast(null), 3500);
              }}
              onDraftStarted={(mid) => tel.current?.track("draft_started", mid)} />
          )}
          {panel === "submit" && (
            <div className="panel mx-auto max-w-2xl p-6">
              <h2 className="text-2xl">Submit your investigation</h2>
              <p className="mt-1 text-sm text-ink-400">
                Submission is final. Scores are computed from your saved decisions using the published rubric.
              </p>
              <ul className="mt-5 divide-y divide-ink-800 rounded-lg border border-ink-700">
                {checklist.map((c) => {
                  const done = c.of ? c.v >= c.of : c.v > 0;
                  return (
                    <li key={c.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      {done ? <CheckCircle2 size={16} className="text-ok" /> : <Circle size={16} className="text-med" />}
                      {c.label}
                      <span className="ml-auto tabular-nums text-ink-400">{c.v}{c.of ? ` / ${c.of}` : ""}</span>
                    </li>
                  );
                })}
              </ul>
              {arrived.length < scenario.messages.length && (
                <p className="mt-3 text-sm text-med">Some stakeholder messages have not arrived yet. Unanswered messages score zero.</p>
              )}
              <div className="mt-6 flex justify-between">
                <a href="/rubric" target="_blank" className="btn btn-ghost">View scoring rubric</a>
                <button onClick={() => setConfirmSubmit(true)} className="btn btn-primary"><Send size={14} /> Submit assessment</button>
              </div>
            </div>
          )}
        </main>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-40 flex max-w-sm items-start gap-2.5 rounded-lg border border-ink-700 bg-ink-900 px-4 py-3 text-sm shadow-[0_8px_30px_rgba(17,0,69,0.12)] animate-slide-in">
          <Bell size={15} className="mt-0.5 shrink-0 text-signal" />
          <button className="text-left" onClick={() => { if (toast.startsWith("New message")) go("inbox"); setToast(null); }}>{toast}</button>
        </div>
      )}

      <Modal open={confirmSubmit} onClose={() => setConfirmSubmit(false)} title="Submit and end your shift?">
        <p className="text-sm text-ink-300">You won't be able to change answers after this. Time used: {fmt(elapsed)}.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setConfirmSubmit(false)} className="btn btn-ghost">Keep working</button>
          <button onClick={submit} disabled={submitting} className="btn btn-primary">{submitting ? "Scoring..." : "Submit"}</button>
        </div>
      </Modal>
    </div>
  );
}
