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
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    // The hosted API (Render free tier) sleeps when idle and needs ~50s to wake.
    // Show a notice if it is slow, and retry a few times before giving up.
    let cancelled = false;
    const slow = setTimeout(() => !cancelled && setWaking(true), 3000);
    const load = async (attempt: number): Promise<void> => {
      try {
        const data = await api.scenario();
        if (!cancelled) setS(data);
      } catch {
        if (attempt < 4 && !cancelled) {
          await new Promise((r) => setTimeout(r, 5000));
          return load(attempt + 1);
        }
        if (!cancelled) setErr(`Can't reach the API at ${API_URL}. Start the backend first.`);
      } finally {
        clearTimeout(slow);
        if (!cancelled) setWaking(false);
      }
    };
    void load(1);
    return () => {
      cancelled = true;
      clearTimeout(slow);
    };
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
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="flex items-center justify-between">
        <Brand />
        <Link href="/rubric" className="btn btn-ghost">How scoring works</Link>
      </header>

      {waking && !s && (
        <div className="mx-auto mt-8 flex max-w-2xl items-start gap-3 rounded-xl border border-signal-dim bg-[#f3f8ff] px-5 py-4 text-sm text-ink-300">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-signal" />
          <div>
            <div className="font-semibold text-ink-100">Waking up the server...</div>
            The API is hosted on Render&apos;s free tier, which sleeps after 15 minutes without traffic.
            The first load can take up to about 50 seconds. After that, everything responds instantly.
          </div>
        </div>
      )}

      <section className="mx-auto mt-14 max-w-3xl text-center">
        <span className="kicker">{s?.pillar ?? "Cybersecurity & Compliance"} Simulation</span>
        <h1 className="mt-6 text-5xl leading-[1.1] md:text-6xl">
          Work a live incident.
          <br />
          <span className="accent-italic">Prove real judgment.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-ink-400">
          Step into a security operations inbox, review confidential evidence, apply company policy and answer
          stakeholders. Scored on three skills with a transparent rubric.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm">
          {s && (
            <>
              <span className="chip">{s.incident_id}</span>
              <span className="chip">{s.role}</span>
              <span className="chip"><Timer size={12} /> about {s.time_limit_minutes} min</span>
              <span className="chip text-ok">3 skills scored</span>
            </>
          )}
        </div>
      </section>

      <section className="mt-14 grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className="label-xs">Today&apos;s case</div>
          <h2 className="mt-2 text-3xl">{s?.title ?? "Loading scenario..."}</h2>
          <p className="mt-2 text-ink-400">{s ? `${s.company.name}. ${s.company.description}` : ""}</p>

          <div className="panel mt-6 p-6">
            <div className="label-xs">Briefing</div>
            <ul className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-ink-300">
              {s?.briefing.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {MODULES.map(({ icon: Icon, name, text }) => (
              <div key={name} className="panel p-4">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-ink-800"><Icon size={17} className="text-signal" /></div>
                <div className="mt-2 font-semibold">{name}</div>
                <p className="mt-1 text-sm text-ink-400">{text}</p>
              </div>
            ))}
          </div>
        </div>

        <aside className="space-y-5">
          <form onSubmit={start} className="panel p-6">
            <div className="font-serif text-2xl font-bold">Start your shift</div>
            <p className="mt-1 text-sm text-ink-400">Your work is saved as you go. Refreshing will not lose progress.</p>
            <label className="mt-5 block text-sm text-ink-300">Full name
              <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 outline-none focus:border-signal focus:ring-2 focus:ring-signal/15" />
            </label>
            <label className="mt-3 block text-sm text-ink-300">Email
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 outline-none focus:border-signal focus:ring-2 focus:ring-signal/15" />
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
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-navy text-xs font-semibold text-white">{i + 1}</span>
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
