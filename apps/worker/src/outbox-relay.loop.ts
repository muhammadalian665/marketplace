import pg from "pg";
import type { PrismaClient } from "@ibm/db";
import { OUTBOX_CHANNEL, relayOutboxBatch, type OutboxHandler } from "@ibm/platform";

/**
 * outbox-relay job (SDD 10.1): woken by LISTEN on commit, and polls every 5 s as a
 * safety net. Runs are serialised; a wake-up during a run triggers one more run.
 */
export class OutboxRelayLoop {
  private listener?: pg.Client;
  private timer?: NodeJS.Timeout;
  private running = false;
  private again = false;
  private stopped = false;
  private current: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: PrismaClient,
    private readonly listenUrl: string,
    private readonly handlers: readonly OutboxHandler[],
    private readonly pollMs = 5_000,
    private readonly onError: (e: unknown) => void = () => {},
  ) {}

  async start(): Promise<void> {
    this.listener = new pg.Client({ connectionString: this.listenUrl });
    this.listener.on("notification", () => this.wake());
    this.listener.on("error", (e) => this.onError(e));
    await this.listener.connect();
    await this.listener.query(`LISTEN ${OUTBOX_CHANNEL}`);
    this.timer = setInterval(() => this.wake(), this.pollMs);
    this.wake();
  }

  wake(): void {
    if (this.stopped) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.current = this.drain().finally(() => {
      this.running = false;
    });
  }

  private async drain(): Promise<void> {
    do {
      this.again = false;
      try {
        // Keep going while full batches are published.
        while (!this.stopped && (await relayOutboxBatch(this.db, this.handlers)) === 100);
      } catch (e) {
        this.onError(e);
      }
    } while (this.again && !this.stopped);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    await this.current;
    await this.listener?.end();
  }
}
