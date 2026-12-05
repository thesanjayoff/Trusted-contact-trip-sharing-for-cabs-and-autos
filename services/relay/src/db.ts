import type { DatabaseSync } from "node:sqlite";
import { CONFIG } from "./config.js";

/**
 * The relay's entire datastore. It never holds anything the traveller
 * didn't already encrypt on their own device: no plaintext location, no
 * trip card, no contact list, no account. Just opaque tokens and ciphertext,
 * kept only until the trip ends or expires.
 *
 * node:sqlite is imported dynamically with a literal, prefixed specifier:
 * some bundler/test-runner tool-chains (Vite/vite-node included) rewrite a
 * static `import ... from "node:sqlite"` by stripping the "node:" prefix,
 * which then fails because this built-in, unlike older ones, is only
 * resolvable under its prefixed name.
 */
export async function openDb(path = CONFIG.dbPath): Promise<DatabaseSync> {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const sqliteModuleName = ["node", "sqlite"].join(":");
  const { DatabaseSync } = require(sqliteModuleName);
  const db: DatabaseSync = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS trips (
      share_token TEXT PRIMARY KEY,
      write_token TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', -- active | ended | revoked | expired
      last_counter INTEGER NOT NULL DEFAULT -1
    );

    CREATE TABLE IF NOT EXISTS locations (
      share_token TEXT NOT NULL,
      counter INTEGER NOT NULL,
      nonce_b64 TEXT NOT NULL,
      cipher_b64 TEXT NOT NULL,
      received_at INTEGER NOT NULL,
      PRIMARY KEY (share_token, counter)
    );

    CREATE INDEX IF NOT EXISTS idx_locations_share_token ON locations (share_token, counter);

    CREATE TABLE IF NOT EXISTS recipients (
      share_token TEXT NOT NULL,
      recipient_token TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      accepted_at INTEGER,
      left_at INTEGER,
      acked_at INTEGER,
      PRIMARY KEY (share_token, recipient_token)
    );
  `);
  return db;
}
