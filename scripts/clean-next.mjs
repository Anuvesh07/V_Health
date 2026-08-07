import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";

const workspace = resolve(process.cwd());
const generated = resolve(workspace, ".next");

if (dirname(generated) !== workspace) {
  throw new Error(`Refusing to clear unexpected path: ${generated}`);
}

rmSync(generated, { recursive: true, force: true });
console.log(`[dev] cleared generated Next.js cache: ${generated}`);
