import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldSendCompetitionCloseout } from "./competition-closeout-job";

const now = Date.parse("2026-12-22T12:00:00Z");
const event = { status: "voting", endDate: "2026-12-20", votingEndDate: "2026-12-22T12:00:00Z" };

test("closeout starts at the voting deadline, not the earlier event date", () => {
  assert.equal(shouldSendCompetitionCloseout(event, now - 1), false);
  assert.equal(shouldSendCompetitionCloseout(event, now), true);
});

test("closeout skips drafts, cancelled events, missing deadlines, and historical backfill", () => {
  for (const status of ["draft", "cancelled"]) assert.equal(shouldSendCompetitionCloseout({ ...event, status }, now), false);
  assert.equal(shouldSendCompetitionCloseout({ ...event, endDate: null, votingEndDate: null }, now), false);
  assert.equal(shouldSendCompetitionCloseout({ ...event, status: "completed" }, now + 48 * 60 * 60 * 1000), false);
});
