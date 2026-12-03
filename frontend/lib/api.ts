import type { AttemptState, PublicRubric, Result, Scenario, TriageState } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export type TelemetryEvent = { type: string; target?: string | null; payload?: Record<string, unknown>; client_ts?: string };

export const api = {
  scenario: () => req<Scenario>("/api/scenario"),
  rubric: () => req<PublicRubric>("/api/rubric"),
  start: (name: string, email: string) =>
    req<{ id: string }>("/api/attempts", json("POST", { name, email })),
  state: (id: string) => req<AttemptState>(`/api/attempts/${id}`),
  events: (id: string, events: TelemetryEvent[]) =>
    req(`/api/attempts/${id}/events`, json("POST", { events })),
  flag: (id: string, evidence_id: string, line_no: number, flagged: boolean) =>
    req(`/api/attempts/${id}/flags`, json("PUT", { evidence_id, line_no, flagged })),
  triage: (id: string, fid: string, t: TriageState) =>
    req(`/api/attempts/${id}/triage/${fid}`, json("PUT", t)),
  containment: (id: string, action_ids: string[]) =>
    req(`/api/attempts/${id}/containment`, json("PUT", { action_ids })),
  compliance: (id: string, qid: string, answer: string[]) =>
    req(`/api/attempts/${id}/compliance/${qid}`, json("PUT", { answer })),
  respond: (id: string, mid: string, action: "reply" | "forward", body: string, forward_to: string | null) =>
    req(`/api/attempts/${id}/messages/${mid}/respond`, json("POST", { action, body, forward_to })),
  submit: (id: string) => req<Result>(`/api/attempts/${id}/submit`, { method: "POST" }),
  result: (id: string) => req<Result>(`/api/attempts/${id}/result`),
};
