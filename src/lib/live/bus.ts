// One shared Postgres LISTEN connection per server process. Database triggers send a NOTIFY on every
// change (drizzle/0007_live_notify.sql, renamed in 0011); this fans each one out to the open live streams.
// Because the signal comes from the database, it works across several app servers too.
import "server-only";
import { Client } from "pg";

export interface LiveEvent {
  clinic: string;
  table: string;
  op: string;
}
type Listener = (e: LiveEvent) => void;

const CHANNEL = "dhanvaani";
const RETRY_MS = 2000;

class LiveBus {
  private listeners = new Set<Listener>();
  private client: Client | null = null;
  private starting: Promise<void> | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    void this.start();
    return () => this.listeners.delete(fn);
  }

  private start(): Promise<void> {
    if (this.client || this.starting) return this.starting ?? Promise.resolve();
    this.starting = (async () => {
      const client = new Client({ connectionString: process.env.DATABASE_URL });
      const retry = () => {
        if (this.client !== client) return;
        this.client = null;
        client.removeAllListeners();
        client.end().catch(() => {});
        setTimeout(() => void this.start(), RETRY_MS);
      };
      client.on("notification", (msg) => {
        if (msg.channel !== CHANNEL || !msg.payload) return;
        try {
          const event = JSON.parse(msg.payload) as LiveEvent;
          for (const fn of this.listeners) fn(event);
        } catch {
          /* not our payload */
        }
      });
      client.on("error", retry);
      client.on("end", retry);
      try {
        await client.connect();
        await client.query(`LISTEN ${CHANNEL}`);
        this.client = client;
      } catch {
        client.end().catch(() => {});
        setTimeout(() => void this.start(), RETRY_MS);
      }
    })().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }
}

// Survives dev hot reloads, so there is only ever one listener per process.
const g = globalThis as unknown as { __dhanvaaniLive?: LiveBus };
export const liveBus = (g.__dhanvaaniLive ??= new LiveBus());
