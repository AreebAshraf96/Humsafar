import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const runtimeRoot = process.env.SITES_RUNTIME_ROOT || path.join(root, ".sites-runtime");
process.env.SITES_RUNTIME_ROOT = runtimeRoot;
process.env.WRANGLER_LOG_PATH ||= path.join(runtimeRoot, "wrangler/logs");
process.env.WRANGLER_REGISTRY_PATH ||= path.join(runtimeRoot, "wrangler/dev-registry");
process.env.MINIFLARE_REGISTRY_PATH ||= path.join(runtimeRoot, "wrangler/registry");

for (const directory of [process.env.WRANGLER_LOG_PATH, process.env.WRANGLER_REGISTRY_PATH, process.env.MINIFLARE_REGISTRY_PATH]) {
  mkdirSync(directory, { recursive: true });
}

const port = process.env.PORT || "8787";
const child = spawn(process.execPath, [
  "--import", "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js", "dev",
  "--config", "dist/server/wrangler.json",
  "--local", "--persist-to", ".wrangler/state",
  "--ip", "0.0.0.0", "--port", port,
  "--inspector-port", "0",
], { stdio: "inherit", env: process.env });

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
child.on("error", error => {
  console.error("Could not start the Humsafar container server:", error.message);
  process.exit(1);
});
