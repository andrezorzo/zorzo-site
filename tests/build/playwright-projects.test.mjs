// playwright.config.ts starts the edge runtime only when the run can reach the `edge` project
// (tests/edge/projects.mjs): `--project=chromium` alone skips it, no --project or one matching `edge` starts it.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { test } from "node:test";
import { selectsProject } from "../edge/projects.mjs";

for (const [argv, expected] of [
  [["test"], true],
  [["test", "--project=chromium"], false],
  [["test", "--project", "chromium"], false],
  [["test", "--project=edge"], true],
  [["test", "--project", "chromium", "--project", "edge"], true],
  [["test", "--project", "chromium", "edge"], true],
  [["test", "--project", "chromium", "--workers=2", "edge"], false],
  [["test", "--project=Edge"], true],
  [["test", "--project=ed*"], true],
  [["test", "--project=chrom*"], false],
  [["test", "--project"], true],
]) {
  test(`${argv.join(" ")} → edge ${expected ? "runs" : "skipped"}`, () => assert.equal(selectsProject(argv, "edge"), expected));
}
