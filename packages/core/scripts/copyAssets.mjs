// tsc doesn't copy non-TS files; the i18n JSON files are imported with
// `resolveJsonModule` at the source path, so the compiled dist/ needs its
// own copies sitting next to the compiled i18n module.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const files = ["src/i18n/en.json", "src/i18n/ta.json"];

for (const file of files) {
  const src = join(root, "..", file);
  const dest = join(root, "..", file.replace(/^src\//, "dist/"));
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}
