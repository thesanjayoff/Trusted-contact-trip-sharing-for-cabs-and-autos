import type { FastifyInstance } from "fastify";

/**
 * Proxies OpenStreetMap map tiles through the relay, so a contact's
 * browser never makes a direct request to a third-party tile host (which
 * would otherwise learn the contact's IP address and roughly when/where
 * they're looking at a map — a metadata leak outside this app's control).
 *
 * This default upstream (OSM's own tile servers) is fine for development
 * and small-scale use but does not meet OSM's tile usage policy at
 * production scale: a real deployment should point `OSM_TILE_UPSTREAM` at
 * a paid/self-hosted tile provider instead. See README "Map tiles".
 */
const UPSTREAM = process.env.OSM_TILE_UPSTREAM ?? "https://tile.openstreetmap.org";
const TILE_CACHE_MAX_AGE_S = 60 * 60 * 24;

export function registerTileProxy(app: FastifyInstance) {
  app.get<{ Params: { z: string; x: string; y: string } }>(
    "/tiles/:z/:x/:y.png",
    { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { z, x, y } = req.params;
      if (![z, x, y].every((v) => /^\d+$/.test(v))) {
        return reply.code(400).send({ error: "invalid_tile_coords" });
      }
      const upstreamUrl = `${UPSTREAM}/${z}/${x}/${y}.png`;
      try {
        const res = await fetch(upstreamUrl, {
          headers: { "User-Agent": "PayanaThunai-TileProxy/0.1 (contact: see project README)" },
        });
        if (!res.ok || !res.body) {
          return reply.code(502).send({ error: "upstream_error" });
        }
        reply.header("Content-Type", res.headers.get("content-type") ?? "image/png");
        reply.header("Cache-Control", `public, max-age=${TILE_CACHE_MAX_AGE_S}`);
        return reply.send(Buffer.from(await res.arrayBuffer()));
      } catch {
        return reply.code(502).send({ error: "upstream_unreachable" });
      }
    }
  );
}
