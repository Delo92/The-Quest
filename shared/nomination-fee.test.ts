import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateNominationHostShareCents,
  getCompetitionNominationFeeCents,
} from "./nomination-fee";

test("uses the event-specific fee when configured", () => {
  assert.equal(getCompetitionNominationFeeCents(2500, 1000), 2500);
});

test("falls back to the site-wide fee when no event override is set", () => {
  assert.equal(getCompetitionNominationFeeCents(null, 1000), 1000);
  assert.equal(getCompetitionNominationFeeCents(undefined, 1000), 1000);
});

test("preserves a zero-dollar event override", () => {
  assert.equal(getCompetitionNominationFeeCents(0, 1000), 0);
});

test("rejects invalid fee data", () => {
  assert.throws(() => getCompetitionNominationFeeCents(-1, 1000));
  assert.throws(() => getCompetitionNominationFeeCents(null, 0.5));
});

test("calculates Raplahoma Undisputed promoter nomination share for standard and EJDASTARR nominations", () => {
  const rule = {
    standardShareCents: 3000,
    promoCode: "EJDASTARR",
    promoShareCents: 3000,
  };

  // Standard $80 nomination without promo code: promoter gets $30, platform keeps $50
  assert.equal(calculateNominationHostShareCents(8000, null, rule), 3000);

  // Discounted $30 nomination with EJDASTARR: promoter gets all $30, platform keeps $0
  assert.equal(calculateNominationHostShareCents(3000, "ejdastarr", rule), 3000);

  // Free nomination ($0 paid): promoter gets $0
  assert.equal(calculateNominationHostShareCents(0, "INHOUSE2026", rule), 0);

  // No rule configured: host share defaults to $0
  assert.equal(calculateNominationHostShareCents(8000, null, null), 0);
});
