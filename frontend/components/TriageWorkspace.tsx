"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Gavel, ListChecks, Radar, FileSearch } from "lucide-react";
import type { Scenario, TriageState } from "@/lib/types";
import { SeverityPill } from "./ui";

type Tab = "queue" | "containment" | "compliance";

type Props = {
  scenario: Scenario;
  triage: Record<string, TriageState>;
  containment: string[];
  compliance: Record<string, string[]>;
  opened: Set<string>;
  readOnly: boolean;
  onTriage: (fid: string, t: TriageState) => void;
  onContainment: (ids: string[]) => void;
  onCompliance: (qid: string, ans: string[]) => void;
  onViewFinding: (fid: string) => void;
  onOpenEvidence: (eid: string) => void;
};

const short = (n: string) => {
  const base = n.split(" ")[0].replace(/\.[a-z]+$/i, "");
  return base.length > 22 ? base.slice(0, 21) + "…" : base;
};

const EMPTY: TriageState = { classification: null, severity: null, linked_evidence: [], rationale: null };

export function TriageWorkspace(p: Props) {
  const [tab, setTab] = useState<Tab>("queue");
  const triaged = p.scenario.findings.filter((f) => p.triage[f.id]?.classification && p.triage[f.id]?.severity).length;
  const answered = p.scenario.compliance_questions.filter((q) => (p.compliance[q.id] ?? []).length).length;

  const tabs: { id: Tab; label: string; icon: typeof Radar; meta: string }[] = [
    { id: "queue", label: "Alert queue", icon: Radar, meta: `${triaged}/${p.scenario.findings.length}` },
    { id: "containment", label: "Containment plan", icon: ListChecks, meta: `${p.containment.length} selected` },
    { id: "compliance", label: "Compliance decisions", icon: Gavel, meta: `${answered}/${p.scenario.compliance_questions.length}` },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex gap-1.5">
        {tabs.map(({ id, label, icon: Icon, meta }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm transition ${
              tab === id ? "border-signal/50 bg-ink-800 text-ink-100" : "border-ink-700 text-ink-400 hover:text-ink-100"}`}>
            <Icon size={15} className={tab === id ? "text-signal" : ""} /> {label}
            <span className="rounded bg-ink-700 px-1.5 text-[11px] text-ink-300">{meta}</span>
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === "queue" && <AlertQueue {...p} />}
        {tab === "containment" && <Containment {...p} />}
        {tab === "compliance" && <Compliance {...p} />}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
function AlertQueue({ scenario, triage, opened, readOnly, onTriage, onViewFinding, onOpenEvidence }: Props) {
  const [sel, setSel] = useState(scenario.findings[0].id);
  const f = scenario.findings.find((x) => x.id === sel)!;
  const t = triage[sel] ?? EMPTY;
  const [rationale, setRationale] = useState(t.rationale ?? "");
  useEffect(() => setRationale(triage[sel]?.rationale ?? ""), [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch: Partial<TriageState>) => onTriage(sel, { ...t, ...patch });
  const toggleEv = (eid: string) =>
    save({ linked_evidence: t.linked_evidence.includes(eid) ? t.linked_evidence.filter((x) => x !== eid) : [...t.linked_evidence, eid] });

  return (
    <div className="grid h-full grid-cols-[340px_1fr] gap-4">
      <ul className="panel scroll-thin space-y-1 overflow-y-auto p-1.5">
        {scenario.findings.map((x) => {
          const st = triage[x.id];
          const done = st?.classification && st?.severity;
          return (
            <li key={x.id}>
              <button onClick={() => { setSel(x.id); onViewFinding(x.id); }}
                className={`w-full rounded-lg p-3 text-left transition ${sel === x.id ? "bg-ink-800" : "hover:bg-ink-850"}`}>
                <div className="flex items-start gap-2">
                  {done ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-ok" /> : <CircleDashed size={15} className="mt-0.5 shrink-0 text-ink-500" />}
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-snug">{x.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-400">
                      <span>{x.source}</span><span>·</span><span>{x.time}</span>
                      {st?.classification && (
                        <span className={`chip py-0 ${st.classification === "true_positive" ? "text-crit" : st.classification === "false_positive" ? "text-ok" : "text-med"}`}>
                          {st.classification === "true_positive" ? "TP" : st.classification === "false_positive" ? "FP" : "Investigate"}
                        </span>
                      )}
                      {st?.severity && <SeverityPill value={st.severity} />}
                    </div>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="panel scroll-thin overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="label-xs">{f.id} · {f.source}</div>
            <h3 className="mt-1 text-lg font-semibold">{f.title}</h3>
            <div className="mt-1 font-mono text-xs text-ink-400">{f.entity} · {f.time}</div>
          </div>
          <AlertTriangle className="shrink-0 text-high" size={20} />
        </div>
        <p className="mt-3 rounded-lg border border-ink-700 bg-ink-850 p-3 text-sm text-ink-300">{f.detail}</p>

        <fieldset disabled={readOnly} className="mt-5 space-y-5">
          <div>
            <div className="label-xs">Classification</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {scenario.classification_options.map((o) => (
                <button key={o.id} onClick={() => save({ classification: o.id })}
                  className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                    t.classification === o.id ? "border-signal bg-signal/10 text-ink-100" : "border-ink-700 text-ink-300 hover:border-ink-500"}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="label-xs">Severity</div>
            <div className="mt-2 flex gap-2">
              {scenario.severity_options.map((o) => (
                <button key={o.id} onClick={() => save({ severity: o.id })}
                  className={`rounded-lg border px-4 py-1.5 text-sm transition ${
                    t.severity === o.id ? "border-signal bg-signal/10" : "border-ink-700 text-ink-300 hover:border-ink-500"}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="label-xs">Supporting evidence</div>
            <p className="mt-1 text-xs text-ink-500">Link the files that justify this decision.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {scenario.evidence.map((e) => {
                const on = t.linked_evidence.includes(e.id);
                return (
                  <button key={e.id} onClick={() => toggleEv(e.id)} title={e.name}
                    className={`chip font-mono transition ${on ? "border-signal bg-signal/10 text-signal" : "hover:border-ink-500"}`}>
                    {e.id} {short(e.name)}
                    {!opened.has(e.id) && <span className="text-ink-500">· unread</span>}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => onOpenEvidence(t.linked_evidence[0] ?? "E1")}
              className="mt-2 flex items-center gap-1 text-xs text-signal hover:underline">
              <FileSearch size={12} /> Open in Evidence Vault
            </button>
          </div>

          <div>
            <div className="label-xs">Analyst note (optional)</div>
            <textarea value={rationale} onChange={(e) => setRationale(e.target.value)}
              onBlur={() => rationale !== (t.rationale ?? "") && save({ rationale })}
              rows={3} maxLength={1000} placeholder="Why did you make this call?"
              className="mt-2 w-full rounded-lg border border-ink-700 bg-ink-850 p-2.5 text-sm outline-none focus:border-signal" />
          </div>
        </fieldset>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Containment({ scenario, containment, readOnly, onContainment }: Props) {
  // alphabetical order mixes good and harmful options so position gives nothing away
  const actions = [...scenario.containment_actions].sort((a, b) => a.label.localeCompare(b.label));
  const toggle = (id: string) =>
    onContainment(containment.includes(id) ? containment.filter((x) => x !== id) : [...containment, id]);
  return (
    <div className="panel scroll-thin h-full overflow-y-auto p-5">
      <h3 className="font-serif text-xl font-bold">Containment &amp; remediation plan</h3>
      <p className="mt-1 text-sm text-ink-400">
        Select every action you would authorise in the next few hours. Some options cause harm: choose only what the evidence supports.
      </p>
      <ul className="mt-4 grid gap-2 lg:grid-cols-2">
        {actions.map((a) => {
          const on = containment.includes(a.id);
          return (
            <li key={a.id}>
              <label className={`flex h-full cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition ${
                on ? "border-signal bg-signal/5" : "border-ink-700 hover:border-ink-500"} ${readOnly ? "pointer-events-none opacity-70" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(a.id)} className="mt-0.5 accent-[var(--color-signal)]" />
                <span className={on ? "text-ink-100" : "text-ink-300"}>{a.label}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Compliance({ scenario, compliance, readOnly, onCompliance, onOpenEvidence }: Props) {
  return (
    <div className="panel scroll-thin h-full overflow-y-auto p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-xl font-bold">Regulatory &amp; policy decisions</h3>
          <p className="mt-1 text-sm text-ink-400">Apply Finvera policy to the facts of the case. Answers save automatically.</p>
        </div>
        <button onClick={() => onOpenEvidence("E6")} className="btn btn-ghost shrink-0"><FileSearch size={14} /> Open policy</button>
      </div>
      <ol className="mt-5 space-y-5">
        {scenario.compliance_questions.map((q, i) => {
          const ans = compliance[q.id] ?? [];
          const pick = (oid: string) => {
            if (readOnly) return;
            if (q.type === "single") onCompliance(q.id, [oid]);
            else {
              const next = ans.includes(oid) ? ans.filter((x) => x !== oid) : [...ans, oid];
              if (next.length) onCompliance(q.id, next);
            }
          };
          return (
            <li key={q.id} className="rounded-lg border border-ink-700 p-4">
              <div className="flex gap-2 text-[14.5px] font-medium">
                <span className="text-signal">{i + 1}.</span> {q.prompt}
                {q.type === "multi" && <span className="chip ml-auto shrink-0 py-0">multi-select</span>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((o) => {
                  const on = ans.includes(o.id);
                  return (
                    <button key={o.id} onClick={() => pick(o.id)} disabled={readOnly}
                      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition ${
                        on ? "border-signal bg-signal/10 text-ink-100" : "border-ink-700 text-ink-300 hover:border-ink-500"}`}>
                      <span className={`grid h-4 w-4 shrink-0 place-items-center border ${q.type === "single" ? "rounded-full" : "rounded"} ${
                        on ? "border-signal bg-signal" : "border-ink-500"}`}>
                        {on && <span className={`h-1.5 w-1.5 bg-ink-950 ${q.type === "single" ? "rounded-full" : "rounded-sm"}`} />}
                      </span>
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
