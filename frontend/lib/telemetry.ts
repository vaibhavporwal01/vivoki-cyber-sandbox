import { api, type TelemetryEvent } from "./api";

/**
 * Batches UI interaction events and flushes them to the backend every few
 * seconds, on page hide, and when the queue fills. Failed sends are re-queued.
 */
export class Telemetry {
  private queue: TelemetryEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private attemptId: string, private intervalMs = 3000) {}

  start() {
    this.timer = setInterval(() => void this.flush(), this.intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    void this.flush();
  }

  track(type: string, target?: string | null, payload?: Record<string, unknown>) {
    this.queue.push({ type, target: target ?? null, payload: payload ?? {}, client_ts: new Date().toISOString() });
    if (this.queue.length >= 25) void this.flush();
  }

  async flush() {
    if (!this.queue.length) return;
    const batch = this.queue.splice(0, 50);
    try {
      await api.events(this.attemptId, batch);
    } catch (e) {
      // 409 = attempt already submitted: drop silently. Otherwise retry later.
      if (!(e instanceof Error && "status" in e && (e as { status: number }).status === 409)) {
        this.queue.unshift(...batch);
      }
    }
  }
}
