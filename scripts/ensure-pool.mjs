// The ranked problem pool is private (git-ignored). Without it, the site runs on the public samples.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const dir = new URL("../src/problems/pool/", import.meta.url);
const file = new URL("index.ts", dir);
if (!existsSync(file)) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, 'import type { Template } from "../index";\n\nexport const pool: Template[] = [];\n');
}
