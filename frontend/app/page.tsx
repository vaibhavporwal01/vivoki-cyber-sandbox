"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ClipboardCheck, FolderSearch, Inbox, ShieldAlert, Timer, ArrowRight } from "lucide-react";
import { api, API_URL } from "@/lib/api";
import type { Scenario } from "@/lib/types";
import { Brand } from "@/components/ui";

const MODULES = [
  { icon: FolderSearch, name: "Evidence Vault", text: "Logs, alerts, policy and vendor files. Read raw lines and flag the indicators that matter." },
  { icon: ShieldAlert, name: "Triage Workspace", text: "Classify the alert queue, size severity, plan containment and make compliance calls." },
  { icon: Inbox, name: "Stakeholder Inbox", text: "Messages arrive while you work. Reply or route each one with the right level of detail." },
  { icon: ClipboardCheck, name: "Project Summary", text: "Scores for all three skills with the exact rubric points, strengths and next steps." },
];

export default function Landing() {
  const router = useRouter();
  const [s, setS] = useState<Scenario | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.scenario().then(setS).catch(() => setErr(`Can't reach the API at ${API_URL}. Start the backend first.`));
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const a = await api.start(name, email);
      router.push(`/sandbox/${a.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not start");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="flex items-center justify-between">
        <Brand />
        <Link href="/rubric" className="text-sm text-ink-300 hover:text-ink-100">How scoring works</Link>
      </header>

      <section className="mt-14 grid gap-10 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <span className="chip border-signal-dim text-signal">{s?.pillar ?? "Cybersecurity & Compliance"} · Simulation</span>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight">
            {s?.title ?? "Loading scenario..."}
          </h1>
          <p className="mt-3 text-ink-300">
            {s ? `${s.company.name}. ${s.company.description}` : ""}
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            {s && (
              <>
                <span className="chip">Incident {s.incident_id}</span>
                <span className="chip">Role: {s.role}</span>
                <span className="chip"><Timer size={12} /> {s.time_limit_minutes} min</span>
              </>
            )}
          </div>

          <div className="panel mt-8 p-5">
            <div className="label-xs">Briefing</div>
            <ul className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-ink-300">
              {s?.briefing.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {MODULES.map(({ icon: Icon, name, text }) => (
              <div key={name} className="panel p-4">
                <Icon size={18} className="text-signal" />
                <div className="mt-2 font-medium">{name}</div>
                <p className="mt-1 text-sm text-ink-400">{text}</p>
              </div>
            ))}
          </div>
        </div>

        <aside className="space-y-5">
          <form onSubmit={start} className="panel p-6">
            <div className="text-lg font-semibold">Start your shift</div>
            <p className="mt-1 text-sm text-ink-400">Your work is saved as you go. Refreshing will not lose progress.</p>
            <label className="mt-5 block text-sm text-ink-300">Full name
              <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 outline-none focus:border-signal" />
            </label>
            <label className="mt-3 block text-sm text-ink-300">Email
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 outline-none focus:border-signal" />
            </label>
            <button disabled={busy || !s} className="btn btn-primary mt-5 w-full justify-center py-2.5">
              {busy ? "Opening workspace..." : <>Enter the SOC <ArrowRight size={15} /></>}
            </button>
            {err && <p className="mt-3 text-sm text-crit">{err}</p>}
            <p className="mt-4 text-xs text-ink-500">
              Pasting into reply boxes is disabled and tab switches are recorded, as in Vivoki assessments.
            </p>
          </form>

          <div className="panel p-6">
            <div className="label-xs">Skills assessed</div>
            <ol className="mt-3 space-y-4">
              {s?.skills.map((k, i) => (
                <li key={k.id} className="flex gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-800 text-xs text-signal">{i + 1}</span>
                  <div>
                    <div className="font-medium">{k.name}</div>
                    <p className="text-sm text-ink-400">{k.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </section>
    </main>
  );
}
