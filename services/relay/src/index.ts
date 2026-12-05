import { buildServer } from "./server.js";
import { CONFIG } from "./config.js";

const { app } = await buildServer();

app
  .listen({ port: CONFIG.port, host: CONFIG.host })
  .then(() => {
    // eslint-disable-next-line no-console
    console.log(`Payana Thunai relay listening on http://${CONFIG.host}:${CONFIG.port}`);
  })
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  });
