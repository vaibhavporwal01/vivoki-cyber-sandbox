"use client";

import { X } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-signal font-bold text-ink-950">V</div>
      {!compact && (
        <div className="leading-tight">
          <div className="font-semibold">Vivoki Sandbox</div>
          <div className="text-[11px] text-ink-400">Cybersecurity &amp; Compliance</div>
        </div>
      )}
    </div>
  );
}

const SEV: Record<string, string> = {
  critical: "text-crit border-crit/40 bg-crit/10",
  high: "text-high border-high/40 bg-high/10",
  medium: "text-med border-med/40 bg-med/10",
  low: "text-low border-low/40 bg-low/10",
};

export function SeverityPill({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="chip text-ink-500">unset</span>;
  return <span className={`chip capitalize ${SEV[value]}`}>{value}</span>;
}

export function Modal({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="panel w-full max-w-lg p-6 animate-slide-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-100"><X size={18} /></button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function ScoreRing({ value, size = 132, stroke = 10, label }: {
  value: number; size?: number; stroke?: number; label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = value >= 85 ? "var(--color-ok)" : value >= 70 ? "var(--color-signal)" : value >= 50 ? "var(--color-med)" : "var(--color-crit)";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-ink-700)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value) / 100)}
          style={{ transition: "stroke-dashoffset 0.8s ease" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-3xl font-semibold tabular-nums">{Math.round(value)}</div>
          {label && <div className="text-[11px] text-ink-400">{label}</div>}
        </div>
      </div>
    </div>
  );
}

export function Bar({ pct }: { pct: number }) {
  const color = pct >= 85 ? "bg-ok" : pct >= 70 ? "bg-signal" : pct >= 50 ? "bg-med" : "bg-crit";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700">
      <div className={`h-full ${color}`} style={{ width: `${Math.max(2, pct)}%`, transition: "width 0.6s" }} />
    </div>
  );
}
