// tools/serve.py serves /data/ and /demo-data/ from the repository, regular files only and nothing outside those
// folders: a folder, a traversal (encoded or not), a symlink pointing out of the folder or a name the filesystem
// refuses gets a 404. The script runs from a copy in a
// temporary repository, since it serves the folders next to its own tools/ folder.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { cleanUp, ROOT, tempDir } from "./helpers.mjs";

let server, port;

/** The response to a GET for `target`, sent as written (no path normalization). */
const get = (target) => new Promise((resolve, reject) => {
  http.get({ host: "127.0.0.1", port, path: target }, (res) => { res.resume(); resolve(res); }).on("error", reject);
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
  mkdirSync(path.join(repo, "outside"));
  writeFileSync(path.join(repo, "outside", "index.html"), "outside");
  symlinkSync(path.join(repo, "outside"), path.join(repo, "data", "linked"));
  mkdirSync(path.join(repo, "data", "sub"));
  symlinkSync(path.join(repo, "outside", "index.html"), path.join(repo, "data", "sub", "index.html"));
  symlinkSync("loop", path.join(repo, "data", "loop"));
  mkdirSync(path.join(repo, "data", "snap"));
  writeFileSync(path.join(repo, "data", "snap", "blob"), "{}");
  symlinkSync("blob", path.join(repo, "data", "snap", "a.json"));
  symlinkSync("snap", path.join(repo, "data", "current"));
  mkdirSync(path.join(repo, "demo-data"));
  writeFileSync(path.join(repo, "demo-data", "manifest.json"), "{}");
  // port 0: serve.py binds a free port itself and prints the one it got, so no other process can take it first
  server = spawn("python3", [path.join(repo, "tools", "serve.py"), "0"], { stdio: ["ignore", "pipe", "pipe"] });
  server.stderr.resume();   // each request is logged there; the test output stays clean
  port = await new Promise((resolve, reject) => {
    server.stdout.once("data", (line) => {
      const match = /^http:\/\/127\.0\.0\.1:(\d+)/.exec(String(line));
      if (match) resolve(Number(match[1]));
      else reject(new Error(`serve.py printed ${line}`));
    });
    server.once("exit", (code) => reject(new Error(`serve.py exited (${code})`)));
    server.once("error", reject);
  });
});

after(() => { server?.kill(); cleanUp(); });

for (const [target, expected] of [
  ["/data/inside.json", 200],
  ["/data/inside.json/", 404],
  ["/demo-data/manifest.json", 200],
  ["/data/", 404],
  ["/demo-data/", 404],
  ["/data/linked/", 404],
  ["/data/linked/index.html", 404],
  ["/data/sub/", 404],
  ["/data/sub/index.html", 404],
  ["/data/sub", 404],
  ["/data", 404],
  ["/data/loop", 404],
  ["/data/%00", 404],
  ["/data/../secret.txt", 404],
  ["/data/%2e%2e/secret.txt", 404],
  ["/demo-data/../secret.txt", 404],
  ["/data/escape.txt", 404],
  ["/index.html", 200],
]) {
  test(`GET ${target} → ${expected}`, async () => assert.equal((await get(target)).statusCode, expected));
}

test("a symlink inside the folder is served, typed by the name asked for", async () => {
  const res = await get("/data/current/a.json");   // → data/snap/blob, a name without an extension
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["content-type"], "application/json");
});
