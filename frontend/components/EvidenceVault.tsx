"use client";

import { useMemo, useState } from "react";
import { FileJson, FileText, FileSpreadsheet, ScrollText, Flag, Eye, Info } from "lucide-react";
import type { Evidence } from "@/lib/types";

const ICON: Record<string, typeof FileText> = {
  json: FileJson,
  csv: FileSpreadsheet,
  log: ScrollText,
  markdown: FileText,
  text: FileText,
};

type Props = {
  evidence: Evidence[];
  opened: Set<string>;
  flags: Set<string>; // "E1:6"
  readOnly: boolean;
  selected: string | null;
  onSelect: (id: string) => void;
  onToggleFlag: (eid: string, line: number) => void;
};

export function EvidenceVault({ evidence, opened, flags, readOnly, selected, onSelect, onToggleFlag }: Props) {
  const [filter, setFilter] = useState("");
  const current = evidence.find((e) => e.id === selected) ?? null;

  const flagCount = (eid: string) => [...flags].filter((f) => f.startsWith(eid + ":")).length;
  const flagged = useMemo(
    () =>
      [...flags]
        .map((f) => {
          const [eid, ln] = f.split(":");
          const ev = evidence.find((e) => e.id === eid);
          return ev ? { eid, ln: Number(ln), name: ev.name, text: ev.lines[Number(ln) - 1] } : null;
        })
        .filter(Boolean)
        .sort((a, b) => (a!.eid === b!.eid ? a!.ln - b!.ln : a!.eid.localeCompare(b!.eid))) as {
        eid: string; ln: number; name: string; text: string;
      }[],
    [flags, evidence],
  );

  const shown = evidence.filter(
    (e) => !filter || (e.name + e.source + e.summary).toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="grid h-full grid-cols-[290px_1fr] gap-4">
      {/* File list */}
      <div className="panel flex min-h-0 flex-col">
        <div className="border-b border-ink-700 p-3">
          <div className="label-xs">Case files · {opened.size}/{evidence.length} reviewed</div>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by name or source"
            className="mt-2 w-full rounded-md border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-sm outline-none focus:border-signal"
          />
        </div>
        <ul className="scroll-thin flex-1 overflow-y-auto p-1.5">
          {shown.map((e) => {
            const Icon = ICON[e.type] ?? FileText;
            const n = flagCount(e.id);
            return (
              <li key={e.id}>
                <button
                  onClick={() => onSelect(e.id)}
                  className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                    selected === e.id ? "bg-ink-800" : "hover:bg-ink-850"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <Icon size={15} className={opened.has(e.id) ? "mt-0.5 text-signal" : "mt-0.5 text-ink-500"} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[12.5px]">{e.name}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-400">
                        <span>{e.source}</span>
                        {!opened.has(e.id) && <span className="text-signal">● new</span>}
                        {n > 0 && (
                          <span className="flex items-center gap-0.5 text-flag">
                            <Flag size={10} /> {n}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Viewer + flagged indicators */}
      <div className="grid min-h-0 grid-rows-[1fr_auto] gap-4">
        <div className="panel flex min-h-0 flex-col">
          {current ? (
            <>
              <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate font-mono text-sm">{current.name}</div>
                  <div className="text-xs text-ink-400">{current.source} · {current.summary}</div>
                </div>
                <span className="chip shrink-0"><Eye size={11} /> {current.lines.length} lines</span>
              </div>
              {!readOnly && (
                <div className="flex items-center gap-1.5 border-b border-ink-800 bg-ink-850 px-4 py-1.5 text-[11.5px] text-ink-400">
                  <Info size={12} /> Click a line number to flag it as a key indicator. Click again to remove.
                </div>
              )}
              <div className="scroll-thin flex-1 overflow-auto py-2 font-mono text-[12.5px] leading-[1.7]">
                {current.lines.map((line, i) => {
                  const ln = i + 1;
                  const isFlagged = flags.has(`${current.id}:${ln}`);
                  return (
                    <div key={ln} className={`group flex ${isFlagged ? "bg-flag/10" : "hover:bg-ink-850"}`}>
                      <button
                        disabled={readOnly}
                        onClick={() => onToggleFlag(current.id, ln)}
                        title={isFlagged ? "Remove flag" : "Flag as key indicator"}
                        className={`flex w-14 shrink-0 select-none items-center justify-end gap-1 pr-3 text-right tabular-nums ${
                          isFlagged ? "text-flag" : "text-ink-600 group-hover:text-ink-400"
                        }`}
                      >
                        {isFlagged ? <Flag size={10} /> : <Flag size={10} className="opacity-0 group-hover:opacity-60" />}
                        {ln}
                      </button>
                      <pre className={`whitespace-pre pr-6 ${isFlagged ? "text-ink-100" : "text-ink-300"}`}>{line}</pre>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-10 text-center text-ink-400">
              <div>
                <ScrollText className="mx-auto text-ink-600" size={36} />
                <p className="mt-3">Select a case file to inspect it.</p>
                <p className="mt-1 text-sm text-ink-500">Every file you open is logged as part of your investigation.</p>
              </div>
            </div>
          )}
        </div>

        <div className="panel max-h-52 overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2">
            <div className="label-xs">Flagged indicators ({flagged.length})</div>
          </div>
          <ul className="scroll-thin max-h-40 overflow-y-auto px-2 py-1.5">
            {flagged.length === 0 && <li className="px-2 py-2 text-sm text-ink-500">No lines flagged yet.</li>}
            {flagged.map((f) => (
              <li key={`${f.eid}:${f.ln}`}>
                <button
                  onClick={() => onSelect(f.eid)}
                  className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left hover:bg-ink-850"
                >
                  <span className="shrink-0 font-mono text-[11px] text-flag">{f.eid}:{f.ln}</span>
                  <span className="truncate font-mono text-[12px] text-ink-300">{f.text.trim()}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
