export interface NominationHostShareRule {
  /** Host share in cents for a standard paid nomination (capped at amount paid). */
  standardShareCents: number;
  /** Optional promo code whose paid nominations use promoShareCents. */
  promoCode?: string | null;
  /** Host share in cents when promoCode is applied (capped at amount paid). */
  promoShareCents?: number | null;
}

export function getCompetitionNominationFeeCents(
  competitionFeeCents: number | null | undefined,
  siteWideFeeCents: number,
): number {
  const feeCents = competitionFeeCents ?? siteWideFeeCents;
  if (!Number.isSafeInteger(feeCents) || feeCents < 0) {
    throw new Error("Nomination fee must be a non-negative whole number of cents");
  }
  return feeCents;
}

export function calculateNominationHostShareCents(
  amountPaidCents: number,
  promoCode: string | null | undefined,
  rule: NominationHostShareRule | null | undefined,
): number {
  if (!rule) return 0;
  const paid = Number.isFinite(amountPaidCents) ? Math.max(0, Math.round(amountPaidCents)) : 0;
  if (paid <= 0) return 0;

  const normalizedSubmissionCode = typeof promoCode === "string"
    ? promoCode.trim().replace(/\s+/g, "").toUpperCase()
    : "";
  const normalizedRuleCode = typeof rule.promoCode === "string"
    ? rule.promoCode.trim().replace(/\s+/g, "").toUpperCase()
    : "";

  const targetShare = normalizedRuleCode
    && normalizedSubmissionCode === normalizedRuleCode
    && typeof rule.promoShareCents === "number"
    && Number.isFinite(rule.promoShareCents)
    ? Math.max(0, Math.round(rule.promoShareCents))
    : Math.max(0, Math.round(Number(rule.standardShareCents) || 0));

  return Math.min(paid, targetShare);
}
