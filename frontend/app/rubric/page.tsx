"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { PublicRubric } from "@/lib/types";
import { Brand } from "@/components/ui";

export default function RubricPage() {
  const [r, setR] = useState<PublicRubric | null>(null);
  useEffect(() => {
    api.rubric().then(setR).catch(() => {});
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="flex items-center justify-between">
        <Brand />
        <Link href="/" className="text-sm text-ink-300 hover:text-ink-100">Back</Link>
      </header>
      <h1 className="mt-10 text-3xl font-semibold">How this sandbox is scored</h1>
      <p className="mt-2 max-w-3xl text-ink-300">
        Each skill is scored out of 100 from your saved decisions using fixed rules. The overall score is the weighted
        average of the three skills. Answers are hidden here; the components and points are not.
      </p>
      {!r ? (
        <p className="mt-8 text-ink-400">Loading rubric...</p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap gap-2 text-sm">
            <span className="chip">Rubric v{r.rubric_version}</span>
            {r.levels.map((l) => <span key={l.label} className="chip">{l.label}: {l.min}+</span>)}
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            {r.skills.map((s) => (
              <div key={s.id} className="panel p-5">
                <div className="label-xs">Weight {Math.round(r.skill_weights[s.id] * 100)}%</div>
                <h2 className="mt-1 font-semibold">{s.name}</h2>
                <ul className="mt-4 space-y-3 text-sm">
                  {s.components.map((c) => (
                    <li key={c.id}>
                      <div className="flex justify-between gap-2">
                        <span className="text-ink-300">{c.label}</span>
                        <span className="tabular-nums text-ink-400">{c.max} pts</span>
                      </div>
                      {c.criteria && c.criteria.length > 0 && (
                        <ul className="mt-1 space-y-0.5 pl-3 text-xs text-ink-500">
                          {c.criteria.map((k) => <li key={k.label}>{k.label} ({k.weight})</li>)}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="panel mt-6 p-5 text-sm text-ink-300">
            <div className="font-semibold text-ink-100">AI assistance</div>
            <p className="mt-1">{r.ai_assist.note}</p>
          </div>
        </>
      )}
    </main>
  );
}
