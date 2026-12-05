export const CONFIG = {
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? "0.0.0.0",
  dbPath: process.env.RELAY_DB_PATH ?? "./relay-data.sqlite",
  /** Absolute ceiling on how long any trip can exist, regardless of client-requested duration. */
  absoluteMaxDurationMinutes: Number(process.env.RELAY_ABSOLUTE_MAX_MINUTES ?? 24 * 60),
  /** Default share duration if the client doesn't specify one. */
  defaultDurationMinutes: Number(process.env.RELAY_DEFAULT_DURATION_MINUTES ?? 6 * 60),
  /** How many of the most recent location points to retain per trip, for the map trail. */
  maxTrailPoints: Number(process.env.RELAY_MAX_TRAIL_POINTS ?? 300),
  /** How often the expiry sweep runs. */
  sweepIntervalMs: Number(process.env.RELAY_SWEEP_INTERVAL_MS ?? 30_000),
  /** Allowed CORS origins for the web viewer; "*" in development. */
  corsOrigin: process.env.RELAY_CORS_ORIGIN ?? "*",
};
