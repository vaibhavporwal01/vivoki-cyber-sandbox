"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronDown, Printer, Sparkles, TrendingUp, TriangleAlert, Lightbulb, ShieldCheck, Bot } from "lucide-react";
import { api } from "@/lib/api";
import type { Result } from "@/lib/types";
import { Bar, Brand, ScoreRing } from "@/components/ui";

const mins = (s: number | null) => (s == null ? "-" : `${Math.floor(s / 60)}m ${s % 60}s`);

export default function Summary() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [r, setR] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api.result(attemptId).then(setR).catch((e) => setErr(e.message));
  }, [attemptId]);

  if (err) return <div className="grid min-h-screen place-items-center text-crit">{err}</div>;
  if (!r) return <div className="grid min-h-screen place-items-center text-ink-400">Scoring...</div>;

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="no-print flex items-center justify-between">
        <Brand />
        <div className="flex gap-2">
          <Link href="/rubric" className="btn btn-ghost">Scoring rubric</Link>
          <button onClick={() => window.print()} className="btn btn-ghost"><Printer size={14} /> Print</button>
        </div>
      </header>

      {/* Hero */}
      <section className="panel mt-8 grid items-center gap-8 p-7 md:grid-cols-[auto_1fr_auto]">
        <ScoreRing value={r.overall_score} size={150} stroke={12} label="overall / 100" />
        <div>
          <div className="label-xs">Project summary · INC-2047</div>
          <h1 className="mt-1 text-3xl font-semibold">{r.candidate_name}</h1>
          <p className="mt-1 text-ink-300">
            Overall level: <span className="font-semibold text-signal">{r.level}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="chip">Rubric v{r.rubric_version}</span>
            <span className="chip">
              {r.llm_used ? <><Bot size={11} /> Rules 70% + AI review 30% on written replies</> : <><ShieldCheck size={11} /> 100% rule-based scoring</>}
            </span>
            <span className="chip">Time used {mins(r.integrity.duration_seconds)}</span>
          </div>
        </div>
        <div className="grid gap-2 text-sm">
          {r.skills.map((s) => (
            <div key={s.skill_id} className="flex items-center gap-3">
              <span className="w-48 truncate text-ink-300">{s.name}</span>
              <span className="w-10 text-right font-semibold tabular-nums">{Math.round(s.score)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Skills */}
      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        {r.skills.map((s) => (
          <div key={s.skill_id} className="panel flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label-xs">Skill</div>
                <h2 className="mt-1 font-semibold leading-snug">{s.name}</h2>
              </div>
              <ScoreRing value={s.score} size={72} stroke={7} />
            </div>
            <span className="chip mt-3 w-fit text-signal">{s.level}</span>
            <p className="mt-3 text-sm text-ink-300">{s.feedback}</p>
            <ul className="mt-4 space-y-3">
              {s.breakdown.map((c) => {
                const key = `${s.skill_id}:${c.id}`;
                return (
                  <li key={key}>
                    <button onClick={() => setOpen(open === key ? null : key)} className="w-full text-left">
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="truncate pr-2 text-ink-300">{c.label}</span>
                        <span className="flex items-center gap-1 tabular-nums text-ink-400">
                          {+c.points.toFixed(1)}/{c.max}
                          <ChevronDown size={13} className={`transition ${open === key ? "rotate-180" : ""}`} />
                        </span>
                      </div>
                      <div className="mt-1.5"><Bar pct={c.pct} /></div>
                    </button>
                    {open === key && (
                      <ul className="mt-2 space-y-1 rounded-md bg-ink-850 p-2.5 text-xs text-ink-400">
                        {c.notes.map((n, i) => <li key={i}>• {n}</li>)}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      {/* Strengths / weaknesses / recs */}
      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <ListCard title="Strengths" icon={<TrendingUp size={16} className="text-ok" />} empty="No component reached 80% yet."
          items={r.strengths.map((x) => ({ k: x.skill, t: x.text }))} />
        <ListCard title="Weaknesses" icon={<TriangleAlert size={16} className="text-high" />} empty="No component fell below 50%."
          items={r.weaknesses.map((x) => ({ k: x.skill, t: x.text }))} />
        <ListCard title="Improvement recommendations" icon={<Lightbulb size={16} className="text-med" />}
          empty="Strong run. Try the scenario again under a tighter time limit."
          items={r.recommendations.map((x) => ({ k: `${x.skill} · up to +${x.impact} pts`, t: x.text }))} />
      </section>

      {/* Integrity */}
      <section className="panel mt-6 flex flex-wrap items-center gap-6 p-5 text-sm">
        <div className="flex items-center gap-2 font-medium"><Sparkles size={16} className="text-signal" /> Integrity signals</div>
        <span className="text-ink-300">Tab switches: <b className="tabular-nums">{r.integrity.tab_switches}</b></span>
        <span className="text-ink-300">Paste attempts: <b className="tabular-nums">{r.integrity.paste_attempts}</b></span>
        <span className="text-ink-300">Over time limit: <b>{r.integrity.over_time ? "yes" : "no"}</b></span>
        <span className="text-xs text-ink-500">{r.integrity.note}</span>
      </section>

      <div className="no-print mt-8 text-center">
        <Link href="/" className="btn btn-ghost">Back to start</Link>
      </div>
    </main>
  );
}

function ListCard({ title, icon, items, empty }: { title: string; icon: React.ReactNode; items: { k: string; t: string }[]; empty: string }) {
  return (
    <div className="panel p-5">
      <div className="flex items-center gap-2 font-semibold">{icon} {title}</div>
      <ul className="mt-3 space-y-3">
        {items.length === 0 && <li className="text-sm text-ink-500">{empty}</li>}
        {items.map((x, i) => (
          <li key={i} className="text-sm">
            <div className="text-[11px] text-ink-500">{x.k}</div>
            <div className="text-ink-300">{x.t}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
