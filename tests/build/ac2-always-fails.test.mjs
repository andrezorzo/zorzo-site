// Throwaway (F02-T41 AC2): always fails, to show a failing build test fails browser-tests. Never merged.
import assert from "node:assert/strict";
import { test } from "node:test";

test("AC2 throwaway: always fails", () => {
  assert.equal(1, 2);
});
