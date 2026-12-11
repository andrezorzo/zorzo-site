import { expect, test } from "@playwright/test";

// Throwaway (F02-T41 AC2): always fails, to show a failing shard fails browser-tests. Never merged.
test("AC2 throwaway: always fails", () => {
  expect(1).toBe(2);
});
