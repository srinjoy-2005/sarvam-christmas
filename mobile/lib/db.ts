/**
 * Local SQLite mirror + pending_mutations offline outbox stub (wired in M2–M3).
 * Server Postgres (pgvector) is the single source of truth; on cold start with
 * an empty DB, call GET /v1/bootstrap to hydrate local tables.
 */

export interface PendingMutation {
  id: string; // Client-generated UUIDv4 (idempotency key)
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  payloadJson: string;
  createdAt: string;
}

export async function initLocalDb(): Promise<void> {
  // M2: open margin.db via expo-sqlite and create mirror + pending_mutations tables
}
