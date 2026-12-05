import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { openDb } from "./db.js";
import { RelayStore } from "./store.js";
import { registerRoutes } from "./routes.js";
import { registerTileProxy } from "./tileProxy.js";
import { CONFIG } from "./config.js";

/**
 * Builds the relay app. The relay is deliberately "dumb": it only ever
 * handles opaque high-entropy tokens and ciphertext blobs. It never sees a
 * trip's destination, vehicle, driver, or plaintext coordinates. See
 * /THREAT_MODEL.md for what this is, and is not, protection against.
 */
export async function buildServer(dbPath?: string) {
  const app = Fastify({ logger: false, trustProxy: true });

  await app.register(cors, {
    origin: CONFIG.corsOrigin === "*" ? true : CONFIG.corsOrigin.split(","),
    methods: ["GET", "POST"],
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
  });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Robots-Tag", "noindex, nofollow");
    reply.header("X-Content-Type-Options", "nosniff");
  });

  const db = await openDb(dbPath);
  const store = new RelayStore(db);
  registerRoutes(app, store);
  registerTileProxy(app);

  const sweepHandle = setInterval(() => store.sweepExpired(), CONFIG.sweepIntervalMs);
  app.addHook("onClose", async () => {
    clearInterval(sweepHandle);
    db.close();
  });

  return { app, store };
}
