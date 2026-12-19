import assert from "node:assert/strict";
import { test } from "node:test";
import { isReminderVotingWindowOpen } from "./voter-reminder-job";

test("date-only reminder windows follow Central calendar dates", () => {
  assert.equal(isReminderVotingWindowOpen("2026-12-20", "2026-12-21", new Date("2026-12-22T03:00:00Z")), true);
  assert.equal(isReminderVotingWindowOpen("2026-12-20", "2026-12-21", new Date("2026-12-22T06:00:00Z")), false);
});

test("explicit voting deadlines and missing or malformed closes fail closed", () => {
  const now = new Date("2026-12-21T17:00:00Z");
  assert.equal(isReminderVotingWindowOpen(null, "2026-12-21T17:00:01Z", now), true);
  assert.equal(isReminderVotingWindowOpen(null, "2026-12-21T16:59:59Z", now), false);
  assert.equal(isReminderVotingWindowOpen(null, null, now), false);
  assert.equal(isReminderVotingWindowOpen(null, "bad", now), false);
});
