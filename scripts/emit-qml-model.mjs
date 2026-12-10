import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// TypeScript 7 has no JS transpile API, so compile src/model.mts to ES2017 with tsc
// (tsconfig.qml.json) into a temp dir and wrap it as a QML `.pragma library`.
const outDir = mkdtempSync(join(tmpdir(), "a0t-qml-model-"));
try {
  execFileSync("tsc", ["-p", "tsconfig.qml.json", "--outDir", outDir], { stdio: "inherit" });
  const compiled = readFileSync(join(outDir, "model.mjs"), "utf8");
  const qmlLib = `.pragma library\n// Generated from src/model.mts via pnpm build — do not edit directly.\n${compiled.replace(/^export\s+/gm, "")}`;
  writeFileSync(resolve("Model.js"), qmlLib, "utf8");
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
