// tools/serve.py serves /data/ and /demo-data/ from the repository, regular files only and nothing outside those
// folders: a folder, a traversal (encoded or not), a symlink pointing out of the folder or a name the filesystem
// refuses gets a 404, and so does a dot segment. /api/ and /dash/ (the bare /dash too, and HEAD as well as GET) go to
// their upstream, matched on the normalized path and sent on it still encoded (ASCII; a %2F stays in its segment, and
// a segment hiding a .. behind one is refused). The script runs from a copy in a temporary repository,
// since it serves the folders next to its own tools/ folder; two local servers stand in for the API and the dashboard.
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
const upstreams = [];

/** The response to a `method` request for `target`, sent as written (no path normalization), with its body. */
const request = (target, method = "GET") => new Promise((resolve, reject) => {
  http.request({ host: "127.0.0.1", port, path: target, method }, (res) => {
    let body = "";
    res.setEncoding("utf8").on("data", (chunk) => { body += chunk; }).on("end", () => resolve({ statusCode: res.statusCode, headers: res.headers, body }));
  }).on("error", reject).end();
});
const get = (target) => request(target);

/** A local server standing in for an upstream: it answers every request with its name, the method and the path. */
const fakeUpstream = (name) => new Promise((resolve) => {
  const fake = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(req.method === "HEAD" ? undefined : JSON.stringify({ name, method: req.method, url: req.url }));
  });
  upstreams.push(fake);
  fake.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${fake.address().port}`));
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
  symlinkSync(path.join(repo, "data", "inside.json"), path.join(repo, "data", "page.html"));
  const env = { ...process.env, API_URL: await fakeUpstream("api"), DASH_URL: await fakeUpstream("dash") };
  // port 0: serve.py binds a free port itself and prints the one it got, so no other process can take it first
  server = spawn("python3", [path.join(repo, "tools", "serve.py"), "0"], { env, stdio: ["ignore", "pipe", "pipe"] });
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

after(() => { server?.kill(); for (const fake of upstreams) fake.close(); cleanUp(); });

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
  ["/data/inside.json/.", 404],
  ["/data/./inside.json", 404],
  ["/data/%2e/inside.json", 404],
  ["/demo-data/../data/inside.json", 404],
  ["//host/data/inside.json", 404],
  ["/index.html", 200],
]) {
  test(`GET ${target} → ${expected}`, async () => assert.equal((await get(target)).statusCode, expected));
}

test("a symlink inside the folder is served, typed by the name asked for", async () => {
  const res = await get("/data/current/a.json");   // → data/snap/blob, a name without an extension
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["content-type"], "application/json");
});

test("HEAD of a repository file answers like its GET, with no body", async () => {
  const res = await request("/data/inside.json", "HEAD");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["content-type"], "application/json");
  assert.equal(res.body, "");
});

test("a repository file is sent with nosniff, so a symlink named *.html is not read as a page", async () => {
  const res = await get("/data/page.html");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["x-content-type-options"], "nosniff");
});

for (const [method, target, name, url] of [
  ["GET", "/api/v1/health?x=1", "api", "/api/v1/health?x=1"],
  ["POST", "/api/v1/ask", "api", "/api/v1/ask"],
  ["GET", "/dash/t/abc/", "dash", "/dash/t/abc/"],
  ["GET", "/dash", "dash", "/dash"],
  ["HEAD", "/dash/t/abc/", "dash", null],
  ["GET", "/dash/../api/v1/health", "api", "/api/v1/health"],
  ["GET", "/dash/%2e%2e/api/v1/health", "api", "/api/v1/health"],
  ["GET", "/dash/t/ab%2Fcd", "dash", "/dash/t/ab%2Fcd"],
  ["GET", "/dash/t/%c3%a9", "dash", "/dash/t/%C3%A9"],
  ["GET", "/dash//t/./abc", "dash", "/dash/t/abc"],
]) {
  test(`${method} ${target} goes to the ${name} upstream${url ? ` as ${url}` : ""}`, async () => {
    const res = await request(target, method);
    assert.equal(res.statusCode, 200);
    if (url) assert.deepEqual(JSON.parse(res.body), { name, method, url });
  });
}

for (const target of ["/dash%2F..%2Fdata/inside.json", "/dash/%2e%2e%2fapi/v1/health", "/api/v1/%2E%2E%2F..%2Fx"]) {
  test(`${target} hides a .. behind an escaped slash: 404, sent nowhere`, async () => {
    assert.equal((await get(target)).statusCode, 404);
  });
}

test("a raw non-ASCII byte in the path is forwarded escaped, so the upstream gets an ASCII path", async () => {
  const head = await new Promise((resolve, reject) => {
    let reply = "";
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.end(Buffer.concat([Buffer.from("GET /dash/t/"), Buffer.from([0xe9]), Buffer.from(" HTTP/1.0\r\n\r\n")]));
    });
    socket.setEncoding("latin1").on("data", (chunk) => { reply += chunk; }).on("end", () => resolve(reply)).on("error", reject);
  });
  assert.match(head, /^HTTP\/1\.[01] 200 /);
  assert.deepEqual(JSON.parse(head.slice(head.indexOf("\r\n\r\n") + 4)), { name: "dash", method: "GET", url: "/dash/t/%E9" });
});
