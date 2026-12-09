// tools/serve.py serves /data/ and /demo-data/ from the repository, and nothing outside those folders: a
// traversal, encoded or not, or a symlink pointing out of the folder gets a 404. The script runs from a copy in a
// temporary repository, since it serves the folders next to its own tools/ folder.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { cleanUp, ROOT, tempDir } from "./helpers.mjs";

let server, port;

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

/** The status of a GET for `target`, sent as written (no path normalization). */
const status = (target) => new Promise((resolve, reject) => {
  http.get({ host: "127.0.0.1", port, path: target }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
});

before(async () => {
  const repo = tempDir("serve");
  mkdirSync(path.join(repo, "tools"));
  copyFileSync(path.join(ROOT, "tools", "serve.py"), path.join(repo, "tools", "serve.py"));
  mkdirSync(path.join(repo, "dist"));
  writeFileSync(path.join(repo, "dist", "index.html"), "site");
  mkdirSync(path.join(repo, "data"));
  writeFileSync(path.join(repo, "data", "inside.json"), "{}");
  writeFileSync(path.join(repo, "secret.txt"), "secret");
  symlinkSync(path.join(repo, "secret.txt"), path.join(repo, "data", "escape.txt"));
  port = await freePort();
  server = spawn("python3", [path.join(repo, "tools", "serve.py"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("exit", (code) => reject(new Error(`serve.py exited (${code})`)));
  });
});

after(() => { server?.kill(); cleanUp(); });

for (const [target, expected] of [
  ["/data/inside.json", 200],
  ["/data/inside.json/", 404],
  ["/data/../secret.txt", 404],
  ["/data/%2e%2e/secret.txt", 404],
  ["/demo-data/../secret.txt", 404],
  ["/data/escape.txt", 404],
  ["/index.html", 200],
]) {
  test(`GET ${target} → ${expected}`, async () => assert.equal(await status(target), expected));
}
