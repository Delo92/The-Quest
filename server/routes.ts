import { normalizePromoVideos, withVimeoAccessHashes } from "./promo-videos";
import { randomUUID } from "crypto";
import type { Express, Request, Response } from "express";
import type { ParamsFlatDictionary } from "express-serve-static-core";
import { createServer, type Server } from "http";
import {
  DEFAULT_NONPROFIT_CONTRIBUTION_PERCENT,
  normalizeNonprofitContributionRate,
} from "@shared/nonprofit-policy";
import {
  getCompetitionPublicDescription,
  getContestantDivisionLabel,
  getContestantDivisionOptions,
  resolveContestantDivision,
} from "@shared/competition-divisions";
import {
  MARKETING_GUIDELINES_ACKNOWLEDGMENT_VERSION,
  VOTED_ARTIST_REMINDER_ACKNOWLEDGMENT_VERSION,
  type WeeklyConsentRole,
} from "@shared/weekly-consent";
import { storage } from "./storage";
import { calculateNominationPromoQuote, normalizeNominationPromoCodes } from "./nomination-promos";
import { normalizeImageCropPositions } from "./image-crop";
import { calculateNominationHostShareCents, getCompetitionNominationFeeCents } from "../shared/nomination-fee";
import { DEFAULT_TALENT_IMAGE_CROP_POSITION } from "../shared/image-crop";
import { formatNominationPromoDiscount, type NominationPromoContext } from "../shared/nomination-promos";
import {
  collectPublicNonprofitOrganizations,
  FEATURED_NONPROFIT_ORGANIZATIONS,
  nonprofitLogoLiveryDefault,
  nonprofitLogoMediaKey,
  nonprofitPageTextLiveryDefaults,
} from "../shared/nonprofit-page";
import { escapeXml, getPublicOrigin } from "./share-meta";
import { getCompetitionScopedTalentVideos } from "./competition-videos";
import { getCompetitionShareVideo, getContestantShareVideo, registerShareVideoRoutes } from "./share-video";
import { parseCustomPublicLinks, parsePublicLinks, safeExternalHttpUrl } from "../shared/public-links";
import { trackChronicBrandsPromo, lookupCodeRegistry } from "./chronic-brands";
import { firebaseAuth, requireAdmin, requireHost, requireTalent } from "./auth-middleware";
import { getEffectiveCompetitionStatus } from "./competition-lifecycle";
import {
  verifyFirebaseToken,
  createFirebaseUser,
  deleteFirebaseUser,
  setUserLevel,
  getFirestoreUser,
  createFirestoreUser,
  updateFirestoreUser,
  getFirebaseAuth,
  getFirestore,
  uploadToFirebaseStorage,
  deleteFromFirebaseStorage,
  listFirebaseStorageFiles,
  getAllFirestoreUsers,
} from "./firebase-admin";
import { createQuestStripeIntent, assertQuestStripePayment } from "./quest-stripe-checkout";
import {
  resolveAppManagedPromoDiscount as resolveAppManagedPromoDiscountFromSettings,
  resolveStripePromoDiscount,
  VotePromoCodeError,
} from "./vote-promo-codes";
import {
  getWeeklyConsentStatus,
  getWeeklyConsentWeekStart,
  recordWeeklyConsent,
} from "./weekly-consent";
import {
  createErrorContext,
  logError,
  type ErrorSeverity,
  type ErrorType,
} from "./services/errorLogger";
import { paymentRequestTelemetry, tracedProviderFetch, logPaymentEvent, startStalledPaymentSweep } from "./services/paymentTelemetry";
import {
  firestoreCategories,
  firestoreVotePackages,
  firestoreSettings,
  firestoreViewerProfiles,
  firestoreVotePurchases,
  firestoreVotes,
  firestoreJoinSettings,
  firestoreJoinSubmissions,
  firestoreHostSettings,
  firestoreHostSubmissions,
  firestoreInvitations,
  firestoreArtistProfileReminders,
  firestoreEmailActivity,
  firestoreReferrals,
  firestoreCompetitions,
  firestoreTalentProfiles,
  firestoreContestants,
  firestoreChronicBrandsTicketPurchases,
  firestoreStageSubmissions,
} from "./firestore-collections";
import { chargePaymentNonce, type BillingAddress } from "./authorize-net";
import {
  getBuyerPaymentConfig,
  saveBuyerPaymentSettings,
  getStripeBuyerClient,
  getPayPalAccessToken,
  getPayPalApiBase,
} from "./buyer-payment-providers";
import {
  isOCAdapterConfigured,
  getOCConnectionStatus,
  createOCPayment,
  getOCPayment,
  captureOCPayPalPayment,
  refundOCPayment,
} from "./services/ocAdapter";
import { completePayment, enforcePaymentVelocity, failPayment, getPaymentAttempts, markPaymentCharged, recordAuthorizeNetWebhook, reservePayment, verifyAuthorizeNetWebhook } from "./payment-security";
import { mirrorAuthorizeNetWebhook, queueOCPurchase } from "./services/ocPurchaseFeed";
import { registerQuestPayrollAdmin } from "./quest-payroll-admin";
import { registerQuestTaxAndDonations } from "./quest-tax-donations";
import { registerPaymentProviderWebhooks } from "./payment-provider-webhooks";
import { registerQuestForms } from "./quest-forms";
import { registerOCSocialProfileRoutes } from "./oc-social-profile-routes";
import { registerOCAccountRoutes } from "./oc-account-routes";
import { registerOCReferralRoutes } from "./oc-referral-routes";
import { queueOCSocialProfileSyncForUser } from "./services/ocSocialProfileSync";
import { getOwnerAnalytics } from "./services/ownerAnalytics";
import { sendInviteEmail, sendNominationCongrats, sendNominationReceipt, sendPurchaseReceipt, sendVoteThankYou, sendApplicationApproved, sendTestEmail, isEmailConfigured, isGmailEmailConfigured, getGmailAuthUrl, exchangeGmailCode, sendContactEmail, resetTransporter, sendCodeUsedNotification, sendLaunchpadWelcomeEmail, verifyAccountAccessEmailDelivery } from "./email";
import {
  getMicrosoftEmailOAuthStatus,
  pollMicrosoftEmailDeviceAuthorization,
  startMicrosoftEmailDeviceAuthorization,
  MicrosoftMailboxPermissionError,
} from "./microsoft-email-oauth";
import {
  getMicrosoftInboxMessage,
  listMicrosoftInboxMessages,
  replyToMicrosoftInboxMessage,
} from "./microsoft-mailbox";
import {
  getMicrosoftEmailForwardingStatus,
  setMicrosoftEmailForwardingEnabled,
} from "./microsoft-email-forwarding";
import { logEmailDiagnostic } from "./email-diagnostics";
import { notifyHostOfCompetitionSignup } from "./host-notifications";
import {
  uploadImageToDrive,
  uploadFileToDriveFolder,
  listFilesInFolder,
  getFileStream,
  deleteFile,
  getDriveImageUrl,
  getDriveThumbnailUrl,
  createCompetitionDriveFolder,
  createContestantDriveFolders,
  getDriveStorageUsage,
  syncCompetitionToChronicTV,
  syncContestantToChronicTV,
} from "./google-drive";
import {
  listTalentVideos,
  listLegacyQuestTalentVideos,
  listAllTalentVideos,
  deleteVideo,
  renameVideo,
  addVideoToFolder,
  getVideoThumbnail,
  resolveVideoThumbnail,
  createCompetitionVimeoFolder,
  createContestantVimeoFolder,
  getCompetitionFolder,
  getTalentFolderInCompetition,
  getVimeoStorageUsage,
  createAdminLiveryUploadTicket,
  createCompetitionCoverUploadTicket,
  createChronicTVUploadTicket,
  syncVideoToChronicTV,
  parseVimeoFolderUri,
  getVideoById,
  getVideoPlayUrls,
  getChronicTVEventVimeoFolder,
  getChronicTVContestantVimeoFolder,
  listCompetitionVideos,
  getQuestVimeoAnalytics,
  formatVimeoDisplayName,
  resolveDirectVideoUrl,
  invalidateVideoPlayCache,
  prewarmVideoPlayUrl,
  extractVimeoVideoId,
} from "./vimeo";
import { z } from "zod";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { getTemporaryAccountPassword, nomineeAccountLevel } from "./account-email-access";
import { sendAccountAccessEmail } from "./email";
import { recordVoterReminderVote, unsubscribeVoterReminder } from "./voter-reminder-job";
import { resetAdminAccount } from "./admin-account-reset";
import {
  requireTalentManagerByProfileId,
  requireTalentManagerByUid,
  recordAccessAudit,
  getPrivateContact,
  savePrivateContact,
} from "./host-contestant-access";
import QRCode from "qrcode";
import {
  slugify,
  slugifyWithId,
  extractIdFromSlug,
  competitionSlug as competitionSlugOf,
  findCompetitionByRouteSlug,
} from "../shared/slugify";
import type { CompetitionStage } from "../shared/schema";

function generateUniqueFilename(originalName: string): string {
  const ext = path.extname(originalName);
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `${timestamp}-${random}${ext}`;
}

function getCompetitionStage(competition: any, stageId: string | null | undefined): CompetitionStage | null {
  if (!stageId) return null;
  return (competition.stages || []).find((stage: CompetitionStage) => stage.id === stageId) || null;
}

async function getVimeoCoverThumbnail(coverVideo: string | null | undefined): Promise<string | null> {
  const videoId = coverVideo ? extractVimeoVideoId(coverVideo) : null;
  if (!videoId) return null;

  // Vimeo's API poster is the uploaded/custom frame. Vumbnail can return
  // Vimeo's generic privacy/lock placeholder even when a real poster exists.
  try {
    const playUrls = await getVideoPlayUrls(videoId);
    if (playUrls.thumbnailUrl) return playUrls.thumbnailUrl;
  } catch {
    // Keep the public fallback below if Vimeo's API is temporarily unavailable.
  }

  return `https://vumbnail.com/${videoId}.jpg`;
}

function normalizeCategoryArtworkUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  // WebP is not supported by older Explorer/Edge builds. The shipped PNG
  // companion is visually identical and works across the supported browsers.
  return url.replace(
    /^(\/images\/categories\/[^/]+)\.webp$/i,
    "$1.png",
  );
}

function getVimeoCoverEmbedUrl(coverVideo: string | null | undefined): string | null {
  const match = coverVideo?.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (!match) return null;
  try {
    const source = new URL(coverVideo!);
    const query = source.searchParams.toString();
    return `https://player.vimeo.com/video/${match[1]}${query ? `?${query}` : ""}`;
  } catch {
    return `https://player.vimeo.com/video/${match[1]}`;
  }
}

async function getOrCreateCompetitionReferralCode(competition: any) {
  const ownerId = competition.createdBy || `competition:${competition.id}`;
  const ownerCodes = await firestoreReferrals.getCodesByOwner(ownerId);
  const existing = ownerCodes.find((code) =>
    code.competitionId === competition.id || code.competitionIds?.includes(competition.id)
  );
  if (existing) return existing;

  const profile = competition.createdBy
    ? await storage.getTalentProfileByUserId(competition.createdBy)
    : null;
  const ownerName = profile?.stageName || profile?.displayName || competition.title;
  const ownerType = !competition.createdBy
    ? "custom"
    : profile?.role === "admin" ? "admin" : "host";
  const baseCode = competitionSlugOf(competition).replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 16) || `COMP${competition.id}`;

  let code = baseCode;
  const collision = await firestoreReferrals.getCodeByCode(code);
  if (collision && collision.ownerId !== ownerId) {
    code = `${baseCode.slice(0, 11)}${competition.id}`.slice(0, 20);
  }

  return firestoreReferrals.generateCode(ownerId, ownerType, ownerName, profile?.id || null, {
    customCode: code,
    competitionId: competition.id,
    competitionIds: [competition.id],
    skipDuplicateCheck: true,
  });
}

async function getOrCreatePartnerCompetitionReferralCode(competition: any) {
  const configuredCode = typeof competition.partnerReferralCode === "string"
    ? competition.partnerReferralCode.trim().toUpperCase()
    : "";
  if (!configuredCode) return null;

  const ownerName = competition.partnerReferralName?.trim() || "Competition Partner";
  const ownerId = `competition:${competition.id}:partner:${configuredCode}`;
  const existing = await firestoreReferrals.getCodeByCode(configuredCode);
  if (existing) {
    if (existing.ownerId !== ownerId || existing.competitionId !== competition.id) {
      throw new Error(`Partner referral code ${configuredCode} is already in use`);
    }
    return existing;
  }

  return firestoreReferrals.generateCode(ownerId, "custom", ownerName, null, {
    customCode: configuredCode,
    competitionId: competition.id,
    competitionIds: [competition.id],
    skipDuplicateCheck: true,
  });
}

async function getOrCreateUserReferralCode(
  uid: string,
  ownerTypeOverride?: "talent" | "host" | "admin",
) {
  const ownerCodes = await firestoreReferrals.getCodesByOwner(uid);
  const existingGlobal = ownerCodes.find((code) =>
    !code.competitionId && !(code.competitionIds || []).length && !code.contestantId
  );
  if (existingGlobal) return existingGlobal;

  const fsUser = await getFirestoreUser(uid);
  if (!fsUser) return null;
  const profile = await storage.getTalentProfileByUserId(uid);
  const level = typeof fsUser.level === "number"
    ? fsUser.level
    : (fsUser.level === "admin" ? 4 : fsUser.level === "host" ? 3 : 2);
  if (level < 2) return null;

  const ownerType = ownerTypeOverride || (level >= 4 ? "admin" : level >= 3 ? "host" : "talent");
  const ownerName = profile?.displayName || fsUser.displayName || fsUser.email || uid;
  const rawName = profile?.stageName || profile?.displayName || fsUser.displayName || fsUser.email?.split("@")[0] || uid;
  const preferredCode = rawName.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20) || (ownerType === "host" ? "HOST" : "TALENT");
  const collision = await firestoreReferrals.getCodeByCode(preferredCode);

  if (!collision) {
    return firestoreReferrals.generateCode(uid, ownerType, ownerName, profile?.id || null, {
      ownerEmail: fsUser.email || undefined,
      customCode: preferredCode,
      skipDuplicateCheck: true,
    });
  }

  return firestoreReferrals.generateCode(uid, ownerType, ownerName, profile?.id || null, {
    ownerEmail: fsUser.email || undefined,
    skipDuplicateCheck: true,
  });
}

function dateBoundary(value: string | null | undefined, endOfDay = false): number | null {
  if (!value) return null;
  const parsed = Date.parse(value.includes("T") ? value : `${value}${endOfDay ? "T23:59:59.999" : "T00:00:00.000"}`);
  return Number.isNaN(parsed) ? null : parsed;
}

function isStageWindowOpen(start: string | null | undefined, end: string | null | undefined): boolean {
  const startTime = dateBoundary(start);
  const endTime = dateBoundary(end, true);
  if (startTime === null || endTime === null) return false;
  const now = Date.now();
  return now >= startTime && now <= endTime;
}

function getStageWindow(stage: CompetitionStage, kind: "submission" | "voting"): [string | null, string | null] {
  if (kind === "submission") {
    return [stage.submissionStartDate || stage.startDate, stage.submissionEndDate || stage.endDate];
  }
  return [stage.votingStartDate || stage.startDate, stage.votingEndDate || stage.endDate];
}

function normalizeAndValidateStages(
  input: unknown,
  existingStages: CompetitionStage[] = [],
): { stages: CompetitionStage[]; error?: string } {
  if (!Array.isArray(input)) {
    return { stages: [], error: "Stages must be an array" };
  }

  const stages: CompetitionStage[] = input.map((rawStage: any, index) => ({
    id: typeof rawStage?.id === "string" && rawStage.id.trim() ? rawStage.id.trim() : crypto.randomUUID(),
    order: index + 1,
    name: typeof rawStage?.name === "string" ? rawStage.name.trim() : "",
    description: typeof rawStage?.description === "string" && rawStage.description.trim()
      ? rawStage.description.trim()
      : null,
    startDate: typeof rawStage?.startDate === "string" && rawStage.startDate ? rawStage.startDate : null,
    endDate: typeof rawStage?.endDate === "string" && rawStage.endDate ? rawStage.endDate : null,
    submissionStartDate: typeof rawStage?.submissionStartDate === "string" && rawStage.submissionStartDate
      ? rawStage.submissionStartDate
      : null,
    submissionEndDate: typeof rawStage?.submissionEndDate === "string" && rawStage.submissionEndDate
      ? rawStage.submissionEndDate
      : null,
    votingStartDate: typeof rawStage?.votingStartDate === "string" && rawStage.votingStartDate
      ? rawStage.votingStartDate
      : null,
    votingEndDate: typeof rawStage?.votingEndDate === "string" && rawStage.votingEndDate
      ? rawStage.votingEndDate
      : null,
    eliminationCount: Number.isFinite(Number(rawStage?.eliminationCount))
      ? Math.max(0, Math.floor(Number(rawStage.eliminationCount)))
      : 0,
    isFinale: rawStage?.isFinale === true,
  }));

  const ids = new Set<string>();
  for (const stage of stages) {
    if (!stage.name) return { stages, error: `Stage ${stage.order} needs a name` };
    if (ids.has(stage.id)) return { stages, error: "Each stage must have a unique ID" };
    ids.add(stage.id);

    const datePairs: Array<[string, string | null, string | null]> = [
      ["stage", stage.startDate, stage.endDate],
      ["submission", stage.submissionStartDate, stage.submissionEndDate],
      ["voting", stage.votingStartDate, stage.votingEndDate],
    ];
    for (const [label, start, end] of datePairs) {
      if ((start && !end) || (!start && end)) {
        return { stages, error: `${stage.name}: ${label} start and end dates must both be set` };
      }
      if (start && end && (Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end)))) {
        return { stages, error: `${stage.name}: invalid ${label} dates` };
      }
      if (start && end && Date.parse(start) > Date.parse(end)) {
        return { stages, error: `${stage.name}: ${label} start must be before its end` };
      }
    }

    if (stage.submissionStartDate && stage.startDate &&
        Date.parse(stage.submissionStartDate) < Date.parse(stage.startDate)) {
      return { stages, error: `${stage.name}: submission window cannot start before the stage` };
    }
    if (stage.submissionEndDate && stage.endDate &&
        Date.parse(stage.submissionEndDate) > Date.parse(stage.endDate)) {
      return { stages, error: `${stage.name}: submission window cannot end after the stage` };
    }
    if (stage.votingStartDate && stage.startDate &&
        Date.parse(stage.votingStartDate) < Date.parse(stage.startDate)) {
      return { stages, error: `${stage.name}: voting window cannot start before the stage` };
    }
    if (stage.votingEndDate && stage.endDate &&
        Date.parse(stage.votingEndDate) > Date.parse(stage.endDate)) {
      return { stages, error: `${stage.name}: voting window cannot end after the stage` };
    }
  }

  const datedStages = stages
    .filter((stage) => stage.startDate && stage.endDate)
    .sort((a, b) => Date.parse(a.startDate!) - Date.parse(b.startDate!));
  for (let index = 1; index < datedStages.length; index++) {
    const previous = datedStages[index - 1];
    const current = datedStages[index];
    if (Date.parse(current.startDate!) <= Date.parse(previous.endDate!)) {
      return { stages, error: `Stage dates overlap: ${previous.name} and ${current.name}` };
    }
  }

  const existingById = new Map(existingStages.map((stage) => [stage.id, stage]));
  for (const stage of stages) {
    const existing = existingById.get(stage.id);
    const existingEndTime = existing?.endDate
      ? Date.parse(`${existing.endDate}T23:59:59.999`)
      : Number.NaN;
    if (existing?.endDate && existingEndTime < Date.now()) {
      const prior = { ...existing, order: stage.order };
      if (JSON.stringify(prior) !== JSON.stringify(stage)) {
        return { stages, error: `${existing.name} has ended and is locked for editing` };
      }
    }
  }

  return { stages };
}

type PublicCacheEntry = {
  value: unknown;
  expiresAt: number;
};

const publicResponseCache = new Map<string, PublicCacheEntry>();
const publicResponseInflight = new Map<string, Promise<unknown>>();

function invalidatePublicResponseCache(...keys: string[]) {
  for (const key of keys) {
    publicResponseCache.delete(key);
  }
}

async function getCachedPublicResponse<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const cached = publicResponseCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  const inflight = publicResponseInflight.get(key);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const request = loader()
    .then((value) => {
      publicResponseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      publicResponseInflight.delete(key);
    });
  publicResponseInflight.set(key, request);
  return request;
}

function setPublicCacheHeaders(res: any, maxAgeSeconds: number) {
  res.setHeader(
    "Cache-Control",
    `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`,
  );
}

const compCoverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req: any, file: any, cb: any) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedImage = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"];
    const allowedVideo = [".mp4", ".webm", ".mov"];
    if (allowedImage.includes(ext) || allowedVideo.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only image and video files are allowed"));
    }
  },
});

const liveryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 35 * 1024 * 1024 },
  fileFilter: (_req: any, file: any, cb: any) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedImage = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"];
    const allowedVideo = [".mp4", ".webm", ".mov"];
    if (allowedImage.includes(ext) || allowedVideo.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only image and video files are allowed"));
    }
  },
});

function isVideoFile(filename: string): boolean {
  return /\.(mp4|webm|mov)$/i.test(filename);
}

function nonprofitGalleryEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{6,}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }

    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      const id = url.searchParams.get("v")
        || url.pathname.match(/^\/embed\/([A-Za-z0-9_-]{6,})/)?.[1];
      return id && /^[A-Za-z0-9_-]{6,}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }

    if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(host)) {
      const match = url.pathname.match(/(?:^|\/)(?:video\/)?(\d+)(?:\/([^/]+))?/);
      if (!match) return null;
      const embed = new URL(`https://player.vimeo.com/video/${match[1]}`);
      const accessHash = url.searchParams.get("h") || match[2];
      if (accessHash && /^[A-Za-z0-9]+$/.test(accessHash)) embed.searchParams.set("h", accessHash);
      return embed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function nonprofitGalleryStoragePath(downloadUrl: string): string | null {
  try {
    const url = new URL(downloadUrl);
    if (url.hostname !== "firebasestorage.googleapis.com") return null;
    const match = url.pathname.match(/\/o\/([^/]+)$/);
    if (!match) return null;
    const decoded = decodeURIComponent(match[1]);
    return decoded.startsWith("nonprofit-gallery/") ? decoded : null;
  } catch {
    return null;
  }
}

function readOptionalVideoTitle(value: unknown): { title: string; error?: string } {
  if (value === undefined || value === null) return { title: "" };
  if (typeof value !== "string") return { title: "", error: "Video title must be text" };
  const title = value.trim();
  if (title.length > 120) return { title: "", error: "Video title must be 120 characters or fewer" };
  return { title };
}

async function getVideoDurationFromBuffer(buffer: Buffer): Promise<number> {
  const { execSync } = await import("child_process");
  const os = await import("os");
  const tmpPath = path.join(os.tmpdir(), `vid-check-${Date.now()}.mp4`);
  try {
    fs.writeFileSync(tmpPath, buffer);
    const output = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${tmpPath}"`,
      { encoding: "utf-8", timeout: 10000 }
    );
    return parseFloat(output.trim());
  } catch {
    return -1;
  } finally {
    try { fs.unlinkSync(tmpPath); } catch {}
  }
}

const talentImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const invitationMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

function isValidBillingAddress(value: unknown): value is BillingAddress {
  if (!value || typeof value !== "object") return false;
  const address = value as Partial<BillingAddress>;
  return [address.address, address.city, address.state, address.zip]
    .every((part) => typeof part === "string" && part.trim().length > 0);
}

async function secureAuthorizeCharge(
  req: Request,
  details: {
    route: string;
    amountDollars: number;
    ownerKey: string;
    packageKey: string;
    competitionId?: number | null;
    contestantId?: number | null;
    dataDescriptor?: string;
    dataValue?: string;
    stripePaymentIntentId?: string;
    promoDiscountAmountCents?: number;
    referralCode?: string | null;
    /** OC payment ID returned by OC's /api/integrations/quest/payments endpoint */
    ocPaymentId?: string;
    paypalOrderId?: string;
    description: string;
    customerEmail?: string;
    customerName?: string;
    billingAddress?: BillingAddress;
  },
) {
  const billingAddress = details.billingAddress;
  if (!isValidBillingAddress(billingAddress)) {
    throw Object.assign(new Error("Billing address is required for payment"), { status: 400 });
  }

  // ── OC-routed Stripe payment ──────────────────────────────────────────────
  // When Quest created the PaymentIntent via OC, verify through OC so Quest
  // never needs OC's Stripe secret key.
  if (details.ocPaymentId && isOCAdapterConfigured()) {
    const ocPayment = await getOCPayment(details.ocPaymentId);
    const expectedAmount = Math.round(details.amountDollars * 100);
    if (ocPayment.status !== "paid" || (ocPayment.amountCents && ocPayment.amountCents !== expectedAmount)) {
      throw Object.assign(new Error("OC payment has not completed for this order"), { status: 400 });
    }
    const transactionId = ocPayment.stripePaymentIntentId || `oc_${details.ocPaymentId}`;
    const reservation = await reserveExternalPayment(req, details);
    if (reservation.replay) return reservation;
    await markPaymentCharged(reservation.paymentId, transactionId, {
      provider: "stripe",
      paymentIntentId: transactionId,
      ocPaymentId: details.ocPaymentId,
    });
    return {
      replay: false as const,
      paymentId: reservation.paymentId,
      charge: { transactionId },
    };
  }

  const buyerConfig = await getBuyerPaymentConfig();
  if (buyerConfig.provider === "stripe") {
    if (!details.stripePaymentIntentId) {
      throw Object.assign(new Error("Stripe payment confirmation is required"), { status: 400 });
    }
    const stripe = await getStripeBuyerClient();
    const intent = await stripe.paymentIntents.retrieve(details.stripePaymentIntentId);
    const expectedAmount = Math.round(details.amountDollars * 100);
    assertQuestStripePayment(intent, {
      idempotencyKey: String(req.body?.idempotencyKey || req.headers["idempotency-key"] || ""),
      amountCents: expectedAmount,
      order: {
        ...req.body,
        purpose: details.route === "/api/host/submit" ? "host" : details.route === "/api/join/nominate" ? "nominate" : "join",
        ...(details.promoDiscountAmountCents !== undefined
          ? { promoDiscountAmountCents: details.promoDiscountAmountCents }
          : {}),
      },
    });
    const reservation = await reserveExternalPayment(req, details);
    if (reservation.replay) return reservation;
    await markPaymentCharged(reservation.paymentId, intent.id, {
      provider: "stripe",
      paymentIntentId: intent.id,
    });
    return {
      replay: false as const,
      paymentId: reservation.paymentId,
      charge: { transactionId: intent.id },
    };
  }

  if (buyerConfig.provider === "paypal") {
    if (!details.paypalOrderId) {
      throw Object.assign(new Error("PayPal order confirmation is required"), { status: 400 });
    }
    const token = await getPayPalAccessToken(buyerConfig);
    const base = getPayPalApiBase(buyerConfig.paypalEnvironment);
    const orderResponse = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(details.paypalOrderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!orderResponse.ok) throw Object.assign(new Error("PayPal order could not be verified"), { status: 400 });
    const currentOrder = await orderResponse.json() as any;
    let capture = currentOrder;
    if (currentOrder.status !== "COMPLETED") {
      const captureResponse = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(details.paypalOrderId)}/capture`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!captureResponse.ok) throw Object.assign(new Error("PayPal could not complete this payment"), { status: 400 });
      capture = await captureResponse.json();
    }
    const captureUnit = capture.purchase_units?.[0];
    const capturedAmount = captureUnit?.payments?.captures?.[0]?.amount?.value
      || captureUnit?.amount?.value;
    if (capture.status !== "COMPLETED" || Number(capturedAmount) !== Number(details.amountDollars.toFixed(2))) {
      throw Object.assign(new Error("PayPal payment amount could not be verified"), { status: 400 });
    }
    const reservation = await reserveExternalPayment(req, details);
    if (reservation.replay) return reservation;
    const transactionId = `paypal_${details.paypalOrderId}`;
    await markPaymentCharged(reservation.paymentId, transactionId, {
      provider: "paypal",
      orderId: details.paypalOrderId,
    });
    return {
      replay: false as const,
      paymentId: reservation.paymentId,
      charge: { transactionId },
    };
  }

  if (!details.dataDescriptor || !details.dataValue) {
    throw Object.assign(new Error("Payment token is required"), { status: 400 });
  }

  const idempotencyKey = String(req.body?.idempotencyKey || req.headers["idempotency-key"] || "");
  try {
    await enforcePaymentVelocity(req.ip || "unknown", details.customerEmail);
  } catch (error: any) {
    if (error.retryAfterSeconds) req.res?.set("Retry-After", String(error.retryAfterSeconds));
    throw error;
  }
  const reservation = await reservePayment({
    idempotencyKey,
    route: details.route,
    amountCents: Math.round(details.amountDollars * 100),
    ownerKey: details.ownerKey,
    packageKey: details.packageKey,
    competitionId: details.competitionId,
    contestantId: details.contestantId,
    customerEmail: details.customerEmail?.trim().toLowerCase() || null,
    customerName: details.customerName?.trim() || null,
  });
  if (reservation.state === "completed") return { replay: true as const, paymentId: reservation.paymentId, response: reservation.response };
  if (reservation.state !== "reserved") {
    throw Object.assign(new Error(reservation.state === "charged"
      ? "Payment was charged and is awaiting fulfillment; contact support with the payment reference"
      : "This payment request is already processing"), { status: 409 });
  }
  let charge;
  try {
    charge = await chargePaymentNonce(
      details.amountDollars,
      details.dataDescriptor,
      details.dataValue,
      details.description,
      details.customerEmail,
      details.customerName,
      reservation.paymentId,
      billingAddress,
      req.ip,
    );
  } catch (error) {
    if ((error as any)?.indeterminate) {
      console.error("[PaymentSecurity] Gateway result is indeterminate; payment remains locked", {
        paymentId: reservation.paymentId,
        errorCode: (error as any)?.errorCode,
      });
      throw Object.assign(new Error("Payment status is being reconciled; do not submit another payment"), { status: 503 });
    }
    // Only explicit gateway declines/rejections are retryable.
    await failPayment(reservation.paymentId, error).catch(() => {});
    throw error;
  }
  try {
    await markPaymentCharged(reservation.paymentId, charge.transactionId, {
      authCode: charge.authCode,
      accountNumber: charge.accountNumber,
      accountType: charge.accountType,
    });
  } catch (error) {
    console.error("[PaymentSecurity] Gateway charged but result persistence is uncertain", {
      paymentId: reservation.paymentId,
      transactionId: charge.transactionId,
    });
    throw Object.assign(new Error("Payment status is being reconciled; do not submit another payment"), { status: 503 });
  }
  return { replay: false as const, paymentId: reservation.paymentId, charge };
}

async function reserveExternalPayment(
  req: Request,
  details: {
    route: string;
    amountDollars: number;
    ownerKey: string;
    packageKey: string;
    competitionId?: number | null;
    contestantId?: number | null;
    customerEmail?: string;
    customerName?: string;
  },
) {
  const idempotencyKey = String(req.body?.idempotencyKey || req.headers["idempotency-key"] || "");
  try {
    await enforcePaymentVelocity(req.ip || "unknown", details.customerEmail);
  } catch (error: any) {
    if (error.retryAfterSeconds) req.res?.set("Retry-After", String(error.retryAfterSeconds));
    throw error;
  }
  const reservation = await reservePayment({
    idempotencyKey,
    route: details.route,
    amountCents: Math.round(details.amountDollars * 100),
    ownerKey: details.ownerKey,
    packageKey: details.packageKey,
    competitionId: details.competitionId,
    contestantId: details.contestantId,
    customerEmail: details.customerEmail?.trim().toLowerCase() || null,
    customerName: details.customerName?.trim() || null,
  });
  if (reservation.state === "completed") {
    return { replay: true as const, paymentId: reservation.paymentId, response: reservation.response };
  }
  if (reservation.state !== "reserved") {
    throw Object.assign(new Error(reservation.state === "charged"
      ? "Payment was charged and is awaiting fulfillment; contact support with the payment reference"
      : "This payment request is already processing"), { status: 409 });
  }
  return { replay: false as const, paymentId: reservation.paymentId };
}

function normalizeNonprofitDeclaration(value: any) {
  if (!value || typeof value !== "object") return null;
  const clean = (input: unknown, max: number) => typeof input === "string" ? input.trim().slice(0, max) : "";
  const legalStatus = ["501c3", "other", "pending", "not_verified"].includes(value.legalStatus) ? value.legalStatus : "pending";
  const taxIdStatus = ["not_provided", "on_file_external", "verified"].includes(value.taxIdStatus) ? value.taxIdStatus : "not_provided";
  const requestedRate = value.contributionRate === null || value.contributionRate === undefined || value.contributionRate === ""
    ? null
    : Number(value.contributionRate);
  const contributionRate = requestedRate === null
    ? DEFAULT_NONPROFIT_CONTRIBUTION_PERCENT
    : normalizeNonprofitContributionRate(requestedRate);
  const programAcknowledged = value.programAcknowledged === true && contributionRate !== null;
  return {
    publicName: clean(value.publicName, 180),
    legalName: clean(value.legalName, 240),
    legalStatus,
    taxIdStatus,
    taxIdLast4: clean(value.taxIdLast4, 4).replace(/\D/g, "").slice(-4) || null,
    mailingAddress: clean(value.mailingAddress, 500),
    website: clean(value.website, 320) || null,
    donationContactName: clean(value.donationContactName, 160),
    donationContactEmail: clean(value.donationContactEmail, 320).toLowerCase(),
    donationContactPhone: clean(value.donationContactPhone, 50) || null,
    designation: clean(value.designation, 500) || null,
    contributionRate,
    contributionRateAtAcknowledgment: programAcknowledged ? contributionRate : null,
    programAcknowledged,
    programAcknowledgedAt: programAcknowledged
      ? clean(value.programAcknowledgedAt, 64) || new Date().toISOString()
      : null,
    consentToDonate: value.consentToDonate === true,
    verificationStatus: "unverified",
    verifiedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

function installApiErrorTelemetry(app: Express): void {
  app.use(paymentRequestTelemetry);
  app.use((req, res, next) => {
    const originalJson = res.json.bind(res);
    const originalSend = res.send.bind(res);
    let captured = false;

    const captureErrorResponse = (body: unknown) => {
      const status = res.statusCode;
      if (captured || status < 400 || !req.path.startsWith("/api")) return;

      const isSessionCheck = (
        req.path === "/api/admin/session" ||
        req.path === "/api/portal/session"
      ) && status === 401;
      const isCartMiss = req.path.startsWith("/api/cart") && status === 404;
      if (isSessionCheck || isCartMiss) return;
      captured = true;

      const pathname = req.path.toLowerCase();
      let errorType: ErrorType = "api";
      if (pathname.includes("/login") || pathname.includes("/logout") || pathname.includes("/session")
        || pathname.includes("/auth") || pathname.includes("/register")) errorType = "authentication";
      else if (pathname.includes("/payment") || pathname.includes("/paypal")
        || pathname.includes("/subscribe") || pathname.includes("/checkout")) errorType = "payment";
      else if (pathname.includes("/email") || pathname.includes("/contact")
        || pathname.includes("/send")) errorType = "email";
      else if (pathname.includes("/upload") || pathname.includes("/image")
        || pathname.includes("/vimeo") || pathname.includes("/photo")
        || pathname.includes("/cover")) errorType = "form_upload";
      else if (pathname.includes("/admin")) errorType = "admin_operation_error";
      else if (status >= 500) errorType = "system";

      const severity: ErrorSeverity = status >= 500
        ? "error"
        : status === 401 || status === 403 ? "warning" : "info";
      const responseMessage = body && typeof body === "object" && !Buffer.isBuffer(body)
        && "message" in body && typeof body.message === "string"
        ? body.message
        : undefined;
      const responseStack = new Error(
        `API error response: ${req.method} ${req.path} (${status})`,
      ).stack;

      void logError({
        errorType,
        severity,
        message: responseMessage || `HTTP ${status} ${req.method} ${req.path}`,
        stackTrace: responseStack?.slice(0, 12_000),
        endpoint: req.path,
        method: req.method,
        statusCode: status,
        wasShownToUser: status < 500,
        context: createErrorContext({
          ip: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip,
          userAgent: req.headers["user-agent"]?.substring(0, 250),
          referer: req.headers.referer,
          responseType: res.getHeader("content-type"),
          bodyFields: req.method !== "GET" && req.body && typeof req.body === "object"
            ? Object.keys(req.body).slice(0, 40)
            : undefined,
          userUid: req.firebaseUser?.uid,
          userEmail: req.firebaseUser?.email,
          userLevel: req.firebaseUser?.level,
          role: req.firebaseUser?.level === 4 ? "admin"
            : req.firebaseUser?.level === 3 ? "host"
            : req.firebaseUser?.level === 2 ? "talent"
            : req.firebaseUser?.level === 1 ? "viewer"
            : undefined,
        }),
      }).catch(() => {});
    };

    res.json = ((body: any) => {
      captureErrorResponse(body);
      return originalJson(body);
    }) as Response["json"];
    res.send = ((body?: any) => {
      captureErrorResponse(body);
      return originalSend(body);
    }) as Response["send"];
    next();
  });
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  installApiErrorTelemetry(app);

  // Marketing aliases (competition.slugAliases) redirect to the competition's canonical URL.
  app.get(/^\/thequest\/([^/]+)\/([^/]+)(\/.*)?$/, async (req, res, next) => {
    try {
      const [, categorySlug, aliasRaw, rest = ""] = req.path.match(/^\/thequest\/([^/]+)\/([^/]+)(\/.*)?$/) || [];
      const alias = slugify(decodeURIComponent(aliasRaw || ""));
      if (!alias) return next();
      const competitions = await getCachedPublicResponse("competition-slug-aliases", 30_000, () => storage.getCompetitions());
      const target = competitions.find((c) =>
        slugify(c.category) === slugify(categorySlug) &&
        (c.slugAliases || []).some((a) => slugify(a) === alias) &&
        competitionSlugOf(c) !== alias);
      if (!target) return next();
      const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      return res.redirect(302, `/thequest/${slugify(target.category)}/${competitionSlugOf(target)}${rest}${query}`);
    } catch {
      return next();
    }
  });
  registerQuestPayrollAdmin(app);
  registerQuestTaxAndDonations(app);
  registerQuestForms(app);
  registerOCSocialProfileRoutes(app);
  registerOCAccountRoutes(app);
  registerOCReferralRoutes(app);

  const clientErrorTypes = new Set<ErrorType>([
    "registration",
    "payment",
    "approval",
    "queue",
    "api",
    "client",
    "email",
    "sms",
    "pdf",
    "security_alert",
    "workflow",
    "system",
    "database",
    "authentication",
    "validation",
    "form_upload",
    "admin_operation_error",
    "workflow_error",
    "commission_error",
    "email_error",
    "sms_error",
    "package_not_found",
    "manual_action",
    "media_permission",
    "uncategorized",
  ]);
  const clientSeverities = new Set<ErrorSeverity>(["critical", "error", "warning", "info"]);

  async function receiveClientError(req: Request, res: Response) {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1_000) : "";
    if (!message) {
      return res.status(400).json({ message: "An error message is required" });
    }

    let authenticatedUser: { uid: string; email: string; level: number } | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const decoded = await verifyFirebaseToken(authHeader.slice("Bearer ".length));
        authenticatedUser = {
          uid: decoded.uid,
          email: decoded.email || "",
          level: (decoded.level as number) || 0,
        };
      } catch {
        // Client error reporting remains available when an expired token is attached.
      }
    }

    const requestedType = typeof body.errorType === "string" ? body.errorType : "client";
    const requestedSeverity = typeof body.severity === "string" ? body.severity : "error";
    const userLevel = Number(body.userLevel);
    const verifiedUserLevel = authenticatedUser?.level;

    await logError({
      errorType: clientErrorTypes.has(requestedType as ErrorType) ? requestedType as ErrorType : "client",
      severity: clientSeverities.has(requestedSeverity as ErrorSeverity) ? requestedSeverity as ErrorSeverity : "error",
      message,
      stackTrace: typeof body.stackTrace === "string" ? body.stackTrace.slice(0, 12_000) : undefined,
      userUid: authenticatedUser?.uid || (typeof body.userUid === "string" ? body.userUid.slice(0, 200) : undefined),
      userName: typeof body.userName === "string" ? body.userName.slice(0, 200) : undefined,
      userEmail: authenticatedUser?.email || (typeof body.userEmail === "string" ? body.userEmail.slice(0, 320) : undefined),
      userLevel: verifiedUserLevel !== undefined && verifiedUserLevel >= 1 && verifiedUserLevel <= 4
        ? verifiedUserLevel as 1 | 2 | 3 | 4
        : Number.isInteger(userLevel) && userLevel >= 1 && userLevel <= 4
          ? userLevel as 1 | 2 | 3 | 4
          : undefined,
      endpoint: typeof body.endpoint === "string" ? body.endpoint.slice(0, 500) : undefined,
      method: typeof body.method === "string" ? body.method.slice(0, 20) : "CLIENT",
      statusCode: Number.isInteger(body.statusCode) ? body.statusCode : undefined,
      wasShownToUser: Boolean(body.wasShownToUser),
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 300) : undefined,
      context: createErrorContext({
        ...(body.context && typeof body.context === "object" ? body.context : {}),
        route: typeof body.route === "string" ? body.route.slice(0, 500) : undefined,
        userAgent: req.headers["user-agent"]?.slice(0, 300),
        ip: (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.ip,
        sourceEndpoint: req.path,
        verifiedIdentity: Boolean(authenticatedUser),
      }),
    });

    return res.status(202).json({ success: true });
  }

  // These endpoints intentionally remain unauthenticated so failures before login
  // can still be lodged in the centralized error log.
  app.post("/api/error-logger/client-error", receiveClientError);
  app.post("/api/error/log-client-error", receiveClientError);

  app.post("/api/webhooks/authorize-net", async (req, res) => {
    const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from("");
    const signature = req.headers["x-anet-signature"] as string | undefined;
    if (!verifyAuthorizeNetWebhook(rawBody, signature)) {
      console.warn("[AuthorizeNetWebhook] Rejected invalid signature", {
        ip: req.ip,
        notificationId: req.body?.notificationId || null,
      });
      return res.status(401).json({ message: "Invalid webhook signature" });
    }
    try {
      const result = await recordAuthorizeNetWebhook(req.body);
      if (!result?.duplicate) {
        void mirrorAuthorizeNetWebhook(req.body).catch((error) => {
          console.warn("[OCPurchaseFeed] Authorize.Net state update enqueue failed:", error instanceof Error ? error.message : String(error));
        });
      }
      return res.status(200).json({ received: true, duplicate: result?.duplicate || false });
    } catch (error: any) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error("[AuthorizeNetWebhook] Persistence failed:", error);
      return res.status(500).json({ message: "Webhook persistence failed" });
    }
  });

  registerPaymentProviderWebhooks(app);

  app.get("/api/firebase-config", (_req, res) => {
    res.json({
      apiKey: process.env.FIREBASE_API_KEY,
      authDomain: "thequest-2dc77.firebaseapp.com",
      projectId: "thequest-2dc77",
      storageBucket: "thequest-2dc77.firebasestorage.app",
      messagingSenderId: "886107413539",
      appId: "1:886107413539:web:f7c6bdf8adb2b032bf2596",
      measurementId: "G-7LBW9HVXWE",
    });
  });

  /* ── CBUSA Partner Pipeline: Launchpad Enrollment Webhook ─────────────────
     CBUSA (parent company) POSTs here after an artist pays on their platform.
     We create the artist's account, enroll them in the competition, and send
     a welcome email with credentials. Returns 200 so CBUSA flips
     cbpublishingSynced = true in their Firestore.
  ─────────────────────────────────────────────────────────────────────────── */
  app.post("/api/webhooks/launchpad-enrollment", async (req, res) => {
    // 1. Verify shared secret
    const apiKey = req.headers["x-api-key"];
    const expectedKey = process.env.PROMO_API_KEY;
    if (!expectedKey || apiKey !== expectedKey) {
      console.warn("[LaunchpadWebhook] Rejected — invalid or missing x-api-key");
      return res.status(401).json({ message: "Unauthorized" });
    }

    const {
      firstName,
      lastName,
      email,
      phone,
      artistName,
      city,
      genre,
      instagramHandle,
      orderId,
      package: enrollPackage,
      pricePaid,
      currency,
      purchasedAt,
      promoCode,
      source,
      partnerStudio,
      market,
      competition,
      competitionCategory,
      enrollmentStatus,
      nextSteps,
      cbusaTransactionId,
      cbusaOrderId,
    } = req.body;

    if (!email || !firstName) {
      return res.status(400).json({ message: "Missing required fields: email, firstName" });
    }

    const siteUrl = process.env.SITE_URL ? `https://${process.env.SITE_URL}` : `https://${req.get("host")}`;
    const displayName = `${firstName} ${lastName || ""}`.trim();

    try {
      // 2. Create or retrieve Firebase Auth account (idempotent — safe to retry)
      let firebaseUser: any;
      let tempPassword: string | null = null;
      let isNewAccount = false;

      try {
        firebaseUser = await getFirebaseAuth().getUserByEmail(email.toLowerCase().trim());
        console.log(`[LaunchpadWebhook] Existing account for ${email} (uid: ${firebaseUser.uid})`);
      } catch (lookupErr: any) {
        if (lookupErr.code === "auth/user-not-found") {
          // Generate a secure temp password
          tempPassword = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6).toUpperCase() + "!";
          firebaseUser = await createFirebaseUser(email, tempPassword, artistName || displayName);
          await setUserLevel(firebaseUser.uid, 2); // level 2 = talent
          isNewAccount = true;
          console.log(`[LaunchpadWebhook] Created new account for ${email} (uid: ${firebaseUser.uid})`);
        } else {
          throw lookupErr;
        }
      }

      // 3. Create Firestore user record (skip if account already existed)
      if (isNewAccount) {
        await createFirestoreUser({
          uid: firebaseUser.uid,
          email: email.toLowerCase().trim(),
          displayName,
          level: 2,
          stageName: artistName || undefined,
        });
      }

      // 4. Build or update talent profile
      let talentProfile = await firestoreTalentProfiles.getByUserId(firebaseUser.uid);
      if (!talentProfile) {
        const socialLinksJson = instagramHandle
          ? JSON.stringify({ instagram: instagramHandle })
          : null;

        // firestoreTalentProfiles.create accepts any extra fields (Firestore is flexible)
        const createdTalentProfile = await (firestoreTalentProfiles.create as any)({
          userId: firebaseUser.uid,
          displayName,
          stageName: artistName || null,
          email: email.toLowerCase().trim(),
          bio: null,
          category: competitionCategory || genre || null,
          location: city || null,
          imageUrls: [],
          videoUrls: [],
          socialLinks: socialLinksJson,
          role: "talent",
          // Attribution fields stored alongside the standard profile
          launchpadEnrollment: {
            promoCode: promoCode || null,
            partnerStudio: partnerStudio || null,
            source: source || null,
            market: market || null,
            orderId: orderId || cbusaOrderId || null,
            cbusaTransactionId: cbusaTransactionId || null,
            enrollPackage: enrollPackage || null,
            pricePaid: pricePaid ?? null,
            currency: currency || "USD",
            enrolledAt: purchasedAt || new Date().toISOString(),
          },
        });
        if (!createdTalentProfile) {
          throw new Error("Unable to create talent profile");
        }
        talentProfile = createdTalentProfile;
        console.log(`[LaunchpadWebhook] Created talent profile ${createdTalentProfile.id} for uid ${firebaseUser.uid}`);
      }
      if (!talentProfile) {
        throw new Error("Unable to create or load talent profile");
      }

      // 5. Find the matching competition by title (case-insensitive) or category
      let matchedCompetition: any = null;
      if (competition || competitionCategory) {
        const allComps = await storage.getCompetitions();
        const searchTitle = (competition || "").toLowerCase().replace(/\s+/g, "");
        const searchCat = (competitionCategory || genre || "").toLowerCase();

        matchedCompetition = allComps.find((c: any) => {
          const titleNorm = (c.title || "").toLowerCase().replace(/\s+/g, "");
          const status = getEffectiveCompetitionStatus(c);
          return status !== "completed"
            && status !== "cancelled"
            && (titleNorm === searchTitle || titleNorm.includes(searchTitle) || searchTitle.includes(titleNorm));
        }) || allComps.find((c: any) => {
          const status = getEffectiveCompetitionStatus(c);
          return (c.category || "").toLowerCase() === searchCat
            && status !== "completed"
            && status !== "cancelled";
        });
      }

      let contestant: any = null;
      if (matchedCompetition) {
        // Check if already enrolled (idempotency)
        const existing = await firestoreContestants.get(matchedCompetition.id, talentProfile.id);
        if (!existing) {
          contestant = await storage.createContestant({
            competitionId: matchedCompetition.id,
            talentProfileId: talentProfile.id,
            applicationStatus: "approved",
            appliedAt: purchasedAt || new Date().toISOString(),
          });
          console.log(`[LaunchpadWebhook] Enrolled contestant ${contestant.id} in competition "${matchedCompetition.title}"`);
        } else {
          contestant = existing;
          console.log(`[LaunchpadWebhook] Already enrolled in competition "${matchedCompetition.title}" — skipping`);
        }
      } else {
        console.warn(`[LaunchpadWebhook] No matching competition found for "${competition}" / category "${competitionCategory}"`);
      }

      // 6. Send welcome email (non-blocking if email not yet configured)
      if (isNewAccount && tempPassword) {
        if (await isEmailConfigured()) {
          const steps: string[] = Array.isArray(nextSteps) && nextSteps.length > 0
            ? nextSteps
            : [
                "Complete your artist bio on your profile",
                "Upload your gallery photos",
                "Upload your music/video content — it publishes to ChronicTV with your vote link",
                "Share your vote link with your fans",
              ];

          sendLaunchpadWelcomeEmail({
            to: email.toLowerCase().trim(),
            firstName,
            artistName: artistName || displayName,
            email: email.toLowerCase().trim(),
            tempPassword,
            competitionName: matchedCompetition?.title || competition || "The Quest",
            partnerStudio: partnerStudio || "CB Publishing",
            nextSteps: steps,
            siteUrl,
          }).catch((err: any) => {
            console.warn("[LaunchpadWebhook] Welcome email failed (non-blocking):", err.message);
          });
        } else {
          console.warn("[LaunchpadWebhook] Email not configured — skipping welcome email (GMAIL_CLIENT_SECRET missing?)");
        }
      }

      // 7. Return 200 so CBUSA flips cbpublishingSynced = true
      return res.status(200).json({
        success: true,
        uid: firebaseUser.uid,
        talentProfileId: talentProfile.id,
        contestantId: contestant?.id || null,
        competitionTitle: matchedCompetition?.title || null,
        isNewAccount,
      });

    } catch (err: any) {
      console.error("[LaunchpadWebhook] Unhandled error:", err.message, err.stack);
      return res.status(500).json({ message: "Internal server error", error: err.message });
    }
  });

  // Lets the "Forgot password" form say plainly when no account (or no account of
  // the requested type) exists, instead of Firebase's silent success.
  const resetCheckHits = new Map<string, number[]>();
  app.post("/api/auth/password-reset-check", async (req, res) => {
    try {
      const now = Date.now();
      const hits = (resetCheckHits.get(req.ip || "unknown") || []).filter((t) => now - t < 60_000);
      if (hits.length >= 10) return res.status(429).json({ message: "Too many attempts. Please wait a minute and try again." });
      hits.push(now);
      resetCheckHits.set(req.ip || "unknown", hits);

      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      if (!email || email.length > 320) return res.status(400).json({ message: "Enter a valid email address." });
      const requestedLevel = Number(req.body?.level);
      let account;
      try {
        account = await getFirebaseAuth().getUserByEmail(email);
      } catch (error: any) {
        if (error.code === "auth/user-not-found") return res.json({ status: "no-account" });
        throw error;
      }
      if (requestedLevel >= 1 && requestedLevel <= 3) {
        const record = await getFirestoreUser(account.uid);
        const actual = Number(record?.level ?? account.customClaims?.level);
        const normalized = actual >= 4 ? 3 : actual;
        if (normalized >= 1 && normalized !== requestedLevel) {
          return res.json({ status: "wrong-level", actualLevel: normalized });
        }
      }
      res.json({ status: "ok" });
    } catch (error) {
      console.error("Password reset check failed:", error);
      res.status(500).json({ message: "We couldn't check that email right now. Please try again." });
    }
  });

  app.post("/api/auth/register", async (req, res) => {
    let createdUid: string | null = null;
    let createdTalentProfileId: number | null = null;
    try {
      const {
        email,
        password,
        displayName,
        stageName,
        level: requestedLevel,
        socialLinks,
        billingAddress,
        inviteToken,
        referralCode,
        competitionEntryFeesAcknowledged,
        hostEventFeesAcknowledged,
        marketingGuidelinesAcknowledged,
        votedArtistReminderAcknowledged,
        bio,
        category,
        location,
        recruitingCompetitionId,
      } = req.body || {};
      const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedDisplayName = typeof displayName === "string" ? displayName.trim() : "";
      if (!normalizedEmail || !normalizedDisplayName || typeof password !== "string" || password.length < 6) {
        return res.status(400).json({ message: "Name, email, and a password of at least 6 characters are required" });
      }

      const hasRecruitingReferral = recruitingCompetitionId !== undefined
        && recruitingCompetitionId !== null
        && recruitingCompetitionId !== "";
      if (hasRecruitingReferral && inviteToken) {
        return res.status(400).json({ message: "Recruiting signup cannot be combined with an invitation" });
      }
      if (hasRecruitingReferral && requestedLevel !== undefined && requestedLevel !== null && Number(requestedLevel) !== 2) {
        return res.status(400).json({ message: "Recruiting signup is for Competitor/Contestant accounts only" });
      }

      let recruitingCompetition: Awaited<ReturnType<typeof storage.getCompetition>> = null;
      if (hasRecruitingReferral) {
        const parsedCompetitionId = Number(recruitingCompetitionId);
        if (!Number.isInteger(parsedCompetitionId) || parsedCompetitionId < 1) {
          return res.status(400).json({ message: "A valid recruiting competition is required" });
        }
        recruitingCompetition = await storage.getCompetition(parsedCompetitionId);
        if (!recruitingCompetition || recruitingCompetition.status === "draft") {
          return res.status(404).json({ message: "Recruiting competition not found" });
        }
      }

      let level = hasRecruitingReferral
        ? 2
        : requestedLevel === undefined || requestedLevel === null
          ? 1
          : Number(requestedLevel);
      if (![1, 2, 3].includes(level)) {
        return res.status(400).json({ message: "Choose a valid account type" });
      }
      let invitation = null;

      if (inviteToken) {
        invitation = await firestoreInvitations.getByToken(inviteToken);
        if (!invitation || invitation.status !== "pending") {
          return res.status(400).json({ message: "This invitation is invalid or has already been used" });
        }
        if (invitation.invitedEmail.toLowerCase().trim() !== normalizedEmail) {
          return res.status(403).json({ message: "This invitation was sent to a different email address" });
        }
        level = invitation.targetLevel;
        if (![1, 2, 3, 4].includes(level)) {
          return res.status(400).json({ message: "This invitation has an invalid account type" });
        }
      }

      if (level === 2 && competitionEntryFeesAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge that being nominated or entering competitions may require a nomination or registration fee" });
      }
      if (level === 3 && hostEventFeesAcknowledged !== true) {
        return res.status(400).json({ message: "Please confirm that hosting an event may require a fee" });
      }
      if ([1, 2, 3].includes(level) && votedArtistReminderAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge the voted-artist reminder agreement" });
      }
      if ([2, 3].includes(level) && marketingGuidelinesAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge the marketing guidelines" });
      }

      let normalizedRecruitingSocialLinks: Record<string, string> | undefined;
      if (hasRecruitingReferral) {
        const submittedSocialLinks = socialLinks && typeof socialLinks === "object" && !Array.isArray(socialLinks)
          ? socialLinks as Record<string, unknown>
          : {};
        normalizedRecruitingSocialLinks = {};
        for (const platform of ["youtube", "instagram", "tiktok", "facebook"] as const) {
          const value = submittedSocialLinks[platform];
          if (typeof value !== "string" || !value.trim()) continue;
          const safeUrl = safeExternalHttpUrl(value);
          if (!safeUrl) {
            return res.status(400).json({ message: `Enter a valid ${platform} link` });
          }
          normalizedRecruitingSocialLinks[platform] = safeUrl;
        }
      }

      const firebaseUser = await createFirebaseUser(normalizedEmail, password, normalizedDisplayName);
      createdUid = firebaseUser.uid;
      await setUserLevel(firebaseUser.uid, level);

      await createFirestoreUser({
        uid: firebaseUser.uid,
        email: normalizedEmail,
        displayName: normalizedDisplayName,
        stageName: typeof stageName === "string" ? stageName.trim() || undefined : undefined,
        level,
        socialLinks: hasRecruitingReferral ? normalizedRecruitingSocialLinks : socialLinks || undefined,
        billingAddress: billingAddress || undefined,
        signupReferralCompetitionId: recruitingCompetition?.id,
        competitionEntryFeesAcknowledgedAt: level === 2 ? new Date().toISOString() : undefined,
        hostEventFeesAcknowledgedAt: level === 3 ? new Date().toISOString() : undefined,
        marketingGuidelinesAcknowledgedAt: [2, 3].includes(level) ? new Date().toISOString() : undefined,
        marketingGuidelinesAcknowledgedVersion: [2, 3].includes(level)
          ? MARKETING_GUIDELINES_ACKNOWLEDGMENT_VERSION
          : undefined,
        votedArtistReminderAcknowledgedAt: [1, 2, 3].includes(level) ? new Date().toISOString() : undefined,
        votedArtistReminderAcknowledgedVersion: [1, 2, 3].includes(level)
          ? VOTED_ARTIST_REMINDER_ACKNOWLEDGMENT_VERSION
          : undefined,
      });
      if (level === 2 || level === 3) {
        await recordWeeklyConsent(
          firebaseUser.uid,
          level === 2 ? "contestant" : "host",
        );
      }

      const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
      if (level >= 2) {
        const profileSocialLinks = hasRecruitingReferral
          ? normalizedRecruitingSocialLinks
          : socialLinks && typeof socialLinks === "object" && !Array.isArray(socialLinks)
            ? socialLinks as Record<string, string>
            : undefined;

        const createdProfile = await storage.createTalentProfile({
          userId: firebaseUser.uid,
          displayName: normalizedDisplayName,
          stageName: typeof stageName === "string" ? stageName.trim() || null : null,
          bio: hasRecruitingReferral && typeof bio === "string" ? bio.trim() || null : null,
          category: hasRecruitingReferral && typeof category === "string" ? category.trim() || null : null,
          location: hasRecruitingReferral && typeof location === "string" ? location.trim() || null : null,
          imageUrls: [],
          videoUrls: [],
          socialLinks: profileSocialLinks ? JSON.stringify(profileSocialLinks) : null,
          role: roleMap[level],
        });
        createdTalentProfileId = createdProfile.id;
      }

      const customToken = await getFirebaseAuth().createCustomToken(firebaseUser.uid);
      if (invitation) {
        await firestoreInvitations.markAccepted(inviteToken, firebaseUser.uid);
      }

      // Record successful sign-up referral use and send an aggregate-only notice (non-blocking).
      if (referralCode?.trim()) {
        (async () => {
          try {
            const resolvedRef = referralCode.trim().toUpperCase();
            const codeDoc = await firestoreReferrals.resolveCode(resolvedRef);
            if (codeDoc) {
              const usageCount = await firestoreReferrals.trackReferralCodeUse(codeDoc.code);
              if (usageCount === null || !await isEmailConfigured()) return;

              let ownerEmail = codeDoc.ownerEmail || null;
              if (!ownerEmail && codeDoc.ownerId) {
                try {
                  const fbUser = await getFirebaseAuth().getUser(codeDoc.ownerId);
                  ownerEmail = fbUser.email || null;
                } catch {}
              }
              if (ownerEmail) {
                await sendCodeUsedNotification({
                  to: ownerEmail,
                  code: codeDoc.code,
                  usageCount,
                });
              }
            }
          } catch (err: any) {
            console.warn("[CodeNotify] Sign-up referral owner notification failed (non-blocking):", err.message);
          }
        })();
      }

      res.status(201).json({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName,
        level,
        talentProfileId: createdTalentProfileId,
        customToken,
      });
    } catch (error: any) {
      if (createdUid) {
        await storage.deleteTalentProfileByUserId(createdUid).catch(() => false);
        await getFirestore().collection("users").doc(createdUid).delete().catch(() => {});
        await deleteFirebaseUser(createdUid).catch(() => {});
      }
      if (error.code === "auth/email-already-exists") {
        return res.status(400).json({ message: "Email already in use" });
      }
      if (error.code === "auth/weak-password") {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }
      console.error("Registration error:", error);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  const syncVerifiedLoginEmail = async (
    uid: string,
    tokenEmail: string,
    user: Awaited<ReturnType<typeof getFirestoreUser>>,
  ) => {
    if (!user) return null;
    const normalizedTokenEmail = tokenEmail.trim().toLowerCase();
    const normalizedStoredEmail = user.email?.trim().toLowerCase() || "";
    if (!normalizedTokenEmail || normalizedTokenEmail === normalizedStoredEmail) return user;

    const authUser = await getFirebaseAuth().getUser(uid);
    const verifiedEmail = authUser.email?.trim().toLowerCase() || "";
    if (!authUser.emailVerified || !verifiedEmail || verifiedEmail !== normalizedTokenEmail) return user;

    const updated = await updateFirestoreUser(uid, { email: verifiedEmail });
    if (updated) queueOCSocialProfileSyncForUser(uid);
    return updated || { ...user, email: verifiedEmail };
  };

  app.post("/api/auth/sync", firebaseAuth, async (req, res) => {
    try {
      const { uid, email } = req.firebaseUser!;

      let firestoreUser = await getFirestoreUser(uid);
      if (!firestoreUser) {
        firestoreUser = await createFirestoreUser({
          uid,
          email,
          displayName: email.split("@")[0],
          level: 1,
        });
      } else {
        firestoreUser = (await syncVerifiedLoginEmail(uid, email, firestoreUser)) || firestoreUser;
      }

      const profile = await storage.getTalentProfileByUserId(uid);

      res.json({
        uid,
        email: firestoreUser.email,
        displayName: firestoreUser.displayName,
        stageName: firestoreUser.stageName || null,
        level: firestoreUser.level,
        profileImageUrl: firestoreUser.profileImageUrl || null,
        socialLinks: firestoreUser.socialLinks || null,
        billingAddress: firestoreUser.billingAddress || null,
        hasProfile: !!profile,
        profileRole: profile?.role || null,
      });
    } catch (error: any) {
      console.error("Auth sync error:", error);
      res.status(500).json({ message: "Auth sync failed" });
    }
  });

  app.get("/api/auth/user", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      let firestoreUser = await getFirestoreUser(uid);
      if (!firestoreUser) {
        return res.status(404).json({ message: "User not found" });
      }
      firestoreUser = (await syncVerifiedLoginEmail(uid, req.firebaseUser!.email, firestoreUser)) || firestoreUser;

      const profile = await storage.getTalentProfileByUserId(uid);

      res.json({
        uid: firestoreUser.uid,
        email: firestoreUser.email,
        displayName: firestoreUser.displayName,
        stageName: firestoreUser.stageName || null,
        level: firestoreUser.level,
        profileImageUrl: firestoreUser.profileImageUrl || null,
        socialLinks: firestoreUser.socialLinks || null,
        billingAddress: firestoreUser.billingAddress || null,
        hasProfile: !!profile,
        profileRole: profile?.role || null,
      });
    } catch (error: any) {
      console.error("Get user error:", error);
      res.status(500).json({ message: "Failed to get user" });
    }
  });

  const resolveWeeklyConsentAudience = async (
    uid: string,
    fallbackLevel: number,
  ): Promise<{ exists: boolean; role: WeeklyConsentRole | null }> => {
    const [firestoreUser, profile] = await Promise.all([
      getFirestoreUser(uid),
      storage.getTalentProfileByUserId(uid),
    ]);
    if (!firestoreUser) return { exists: false, role: null };

    const level = Number(firestoreUser.level ?? fallbackLevel);
    if (profile?.role === "admin" || level >= 4) {
      return { exists: true, role: null };
    }
    if (level === 2) return { exists: true, role: "contestant" };
    if (level === 3) return { exists: true, role: "host" };
    return { exists: true, role: null };
  };

  app.get("/api/weekly-consent", firebaseAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const { uid, level } = req.firebaseUser!;
      const audience = await resolveWeeklyConsentAudience(uid, level);
      if (!audience.exists) {
        return res.status(404).json({ message: "User account not found" });
      }
      if (!audience.role) {
        return res.json({
          required: false,
          accepted: true,
          weekStart: getWeeklyConsentWeekStart(),
          version: MARKETING_GUIDELINES_ACKNOWLEDGMENT_VERSION,
          role: null,
          acceptedAt: null,
        });
      }
      return res.json(await getWeeklyConsentStatus(uid, audience.role));
    } catch (error) {
      console.error("Weekly consent status error:", error);
      return res.status(500).json({ message: "Could not verify the weekly agreement" });
    }
  });

  app.post("/api/weekly-consent", firebaseAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      if (req.body?.accepted !== true) {
        return res.status(400).json({ message: "You must agree before continuing" });
      }
      if (req.body?.termsAccepted !== true) {
        return res.status(400).json({ message: "You must agree to the Terms and Conditions before continuing" });
      }
      if (req.body?.version !== MARKETING_GUIDELINES_ACKNOWLEDGMENT_VERSION) {
        return res.status(409).json({ message: "The agreement changed. Please review the current version." });
      }

      const { uid, level } = req.firebaseUser!;
      const audience = await resolveWeeklyConsentAudience(uid, level);
      if (!audience.exists) {
        return res.status(404).json({ message: "User account not found" });
      }
      if (!audience.role) {
        return res.status(403).json({ message: "This account does not require the weekly agreement" });
      }

      return res.json(await recordWeeklyConsent(uid, audience.role));
    } catch (error) {
      console.error("Weekly consent save error:", error);
      return res.status(500).json({ message: "Could not save the weekly agreement" });
    }
  });

  app.post("/api/auth/set-admin", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;

      const admins = await storage.getAdminProfiles();
      if (admins.length > 0) {
        const firestoreUser = await getFirestoreUser(uid);
        if (!firestoreUser || firestoreUser.level < 4) {
          return res.status(403).json({ message: "Admin already exists. Contact existing admin." });
        }
      }

      await setUserLevel(uid, 4);
      await updateFirestoreUser(uid, { level: 4 });

      let profile = await storage.getTalentProfileByUserId(uid);
      if (profile) {
        profile = await storage.updateTalentProfile(uid, { role: "admin" }) || profile;
      } else {
        const firestoreUser = await getFirestoreUser(uid);
        profile = await storage.createTalentProfile({
          userId: uid,
          displayName: firestoreUser?.displayName || "Admin",
          stageName: null,
          bio: "Platform administrator",
          category: null,
          location: null,
          imageUrls: [],
          videoUrls: [],
          socialLinks: null,
          role: "admin",
        });
      }

      res.json({ message: "Admin access granted", level: 4, profile });
    } catch (error: any) {
      console.error("Set admin error:", error);
      res.status(500).json({ message: "Failed to set admin" });
    }
  });


  // Vimeo direct-play URLs (HLS + progressive) — cached server-side for 23h.
  // Clients use these to play via hls.js instead of the iframe embed.
  app.get("/api/vimeo/:videoId/play", async (req, res) => {
    try {
      const { videoId } = req.params;
      if (!/^\d+$/.test(videoId)) {
        return res.status(400).json({ message: "Invalid video ID" });
      }
      const urls = await getVideoPlayUrls(videoId);
      // Tell the client how long to trust this response (23h minus a small buffer)
      res.setHeader("Cache-Control", "private, max-age=82800"); // 23h
      res.json(urls);
    } catch (error: any) {
      console.error("Vimeo play URLs error:", error.message);
      res.status(502).json({ message: "Could not fetch Vimeo play URLs" });
    }
  });

  registerShareVideoRoutes(app);

  app.get("/api/stats/total-votes", async (req, res) => {
    try {
      const total = await getCachedPublicResponse("stats:total-votes", 10_000, () =>
        firestoreVotes.getTotalPlatformVotes(),
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ totalVotes: total });
    } catch (error: any) {
      console.error("Total votes error:", error);
      res.status(500).json({ message: "Failed to get total votes" });
    }
  });

  app.get("/api/competitions", async (req, res) => {
    try {
      const { category, status } = req.query;
      const cacheKey = `competitions:${String(category || "")}:${String(status || "")}`;
      const enriched = await getCachedPublicResponse(cacheKey, 15_000, async () => {
        const now = Date.now();
        const comps = (await storage.getCompetitions())
          .map((competition) => ({
            ...competition,
            status: getEffectiveCompetitionStatus(competition, now),
          }))
          .filter((competition) =>
            (!category || competition.category === String(category))
            && (!status || competition.status === String(status)),
          );
        return Promise.all(comps.map(async (c: any) => {
          const [contestants, creatorProfile] = await Promise.all([
            storage.getContestantsByCompetition(c.id),
            c.createdBy ? storage.getTalentProfileByUserId(c.createdBy) : Promise.resolve(null),
          ]);
          const contestantCount = contestants.length;
          const approvedCount = contestants.filter((x: any) => x.applicationStatus === "approved").length;
          let hostedBy: string | null = null;
          if (creatorProfile?.role === "admin") hostedBy = "admin";
          else if (creatorProfile?.role === "host") hostedBy = creatorProfile.displayName || "Host";
          // Resolve direct progressive MP4 for native <video> — cached 23h per video ID
          const directVideoUrl = c.coverVideo
            ? await resolveDirectVideoUrl(c.coverVideo).catch(() => null)
            : null;
          return {
            ...c,
            description: getCompetitionPublicDescription(c),
            contestantDivisions: getContestantDivisionOptions(c),
            hostedBy,
            contestantCount,
            approvedCount,
            coverVideoThumbnail: c.coverVideo ? await getVimeoCoverThumbnail(c.coverVideo) : null,
            directVideoUrl,
          };
        }));
      });
      setPublicCacheHeaders(res, 15);
      res.json(enriched);
    } catch (error: any) {
      console.error("Get competitions error:", error);
      res.status(500).json({ message: "Failed to get competitions" });
    }
  });

  app.get("/api/hero-gallery", async (req, res) => {
    try {
      const galleryItems = await getCachedPublicResponse("hero-gallery", 30_000, async () => {
        const [categories, competitions] = await Promise.all([
        firestoreCategories.getAll(),
        storage.getCompetitions(),
        ]);
        const activeCategories = categories.filter((c: any) => c.isActive !== false);

        return Promise.all(
          activeCategories.map(async (cat: any) => {
          const catComps = competitions.filter(c =>
            getEffectiveCompetitionStatus(c) !== "completed" &&
            c.status !== "cancelled" &&
            c.category === cat.name
          );

          let topContestant: any = null;
          let topVoteCount = 0;
          let topCompetition: any = null;

          const contestantsByCompetition = await Promise.all(
            catComps.map((comp) => storage.getContestantsByCompetition(comp.id)),
          );
          for (let i = 0; i < catComps.length; i++) {
            const comp = catComps[i];
            const contestants = contestantsByCompetition[i];
            for (const contestant of contestants) {
              if ((contestant.rawVoteCount ?? 0) > topVoteCount) {
                topVoteCount = contestant.rawVoteCount ?? 0;
                topContestant = contestant;
                topCompetition = comp;
              }
            }
          }

          let videoEmbedUrl: string | null = null;
          let coverVideoUrl: string | null = null;
          let directVideoUrl: string | null = null;
          let thumbnail: string | null = normalizeCategoryArtworkUrl(cat.imageUrl);
          const featuredCompetition = catComps.find((comp: any) => comp.isFeatured);
          let displayCompetition: any = featuredCompetition || null;

          const applyCompetitionCover = async (competition: any): Promise<boolean> => {
            if (!competition) return false;
            // Use the competition's real cover image as the gallery thumbnail — it shows
            // the actual competition, which is more relevant than generic category artwork.
            // Exception: template placeholder paths (e.g. /images/template/...) are never
            // real covers; a host simply hasn't uploaded one yet, so fall back to category art.
            const isTemplatePlaceholder = (url: string) =>
              !url || url.startsWith("/images/template/");
            thumbnail = normalizeCategoryArtworkUrl(cat.imageUrl);
            videoEmbedUrl = null;
            coverVideoUrl = null;
            directVideoUrl = null;
            if (competition.coverImage && !isTemplatePlaceholder(competition.coverImage)) {
              thumbnail = normalizeCategoryArtworkUrl(competition.coverImage);
            }

            const videoSources = [
              competition.coverVideo,
              competition.headerVideo,
              ...(competition.promoVideos || []),
            ]
              .filter((source: unknown): source is string => typeof source === "string" && source.trim().length > 0);
            const firstVideo = videoSources[0];
            if (!firstVideo) return false;

            if (!extractVimeoVideoId(firstVideo)) {
              coverVideoUrl = firstVideo;
              directVideoUrl = firstVideo;
              return true;
            }

            // Resolve Vimeo cover or promo sources to a stable first-party stream when available.
            const shareVideo = await getCompetitionShareVideo(competition, getPublicOrigin()).catch(() => null);
            if (shareVideo) {
              videoEmbedUrl = shareVideo.playerUrl;
              directVideoUrl = shareVideo.streamUrl || null;
              thumbnail = normalizeCategoryArtworkUrl(shareVideo.posterUrl) || thumbnail;
              return true;
            }

            // Keep Vimeo playback available even if the metadata API is temporarily unavailable.
            const vimeoEmbedUrl = getVimeoCoverEmbedUrl(firstVideo);
            if (!vimeoEmbedUrl) return false;
            videoEmbedUrl = vimeoEmbedUrl;
            const vimeoThumbnail = await getVimeoCoverThumbnail(firstVideo);
            if (vimeoThumbnail) thumbnail = normalizeCategoryArtworkUrl(vimeoThumbnail) || thumbnail;
            return true;
          };

          if (catComps.length === 0 && cat.videoUrl) {
            const categoryVideoEmbed = getVimeoCoverEmbedUrl(cat.videoUrl);
            if (categoryVideoEmbed) videoEmbedUrl = categoryVideoEmbed;
            else {
              coverVideoUrl = cat.videoUrl;
              directVideoUrl = cat.videoUrl;
            }
          }

          // Fallback: if there are competitions but no votes yet, use the earliest
          // competition's own thumbnail (or Vimeo thumbnail) instead of the generic category image
          if (catComps.length > 0 && topVoteCount === 0) {
            const earliest = [...catComps].sort((a, b) => {
              const dateA = a.startDate || a.createdAt || "";
              const dateB = b.startDate || b.createdAt || "";
              return dateA < dateB ? -1 : dateA > dateB ? 1 : 0;
            })[0];
            displayCompetition = earliest;
          }

          if (topContestant && topVoteCount > 0 && topCompetition) {
            displayCompetition = topCompetition;
          }

           // An explicitly featured competition should drive its category card,
           // regardless of whether another competition currently has more votes.
           // This keeps the dashboard's Featured control meaningful on the homepage.
           // Keep the contestant metadata paired with that competition. Otherwise
           // a high-vote contestant from a different competition can be combined
           // with the featured competition slug and generate a dead profile URL.
           if (featuredCompetition) {
             displayCompetition = featuredCompetition;
             topContestant = contestantsByCompetition[catComps.indexOf(featuredCompetition)]?.reduce(
               (best: any, contestant: any) =>
                 !best || (contestant.rawVoteCount ?? 0) > (best.rawVoteCount ?? 0) ? contestant : best,
               null,
             ) || null;
             topCompetition = featuredCompetition;
             topVoteCount = topContestant?.rawVoteCount || 0;
           }

           if (displayCompetition) {
             const hasCompetitionVideo = await applyCompetitionCover(displayCompetition);
             if (!hasCompetitionVideo && topContestant && topVoteCount > 0) {
               const talentVideo = await getContestantShareVideo(
                 displayCompetition,
                 topContestant.talentProfile,
                 getPublicOrigin(),
               ).catch(() => null);
               if (talentVideo) {
                 videoEmbedUrl = talentVideo.playerUrl;
                 directVideoUrl = talentVideo.streamUrl || null;
                 coverVideoUrl = null;
                 thumbnail = normalizeCategoryArtworkUrl(talentVideo.posterUrl) || thumbnail;
               }
             }
           }

          let competitionSlug: string | null = null;
           if (displayCompetition) {
             competitionSlug = competitionSlugOf(displayCompetition);
           }

          // Resolve a direct progressive MP4 URL for native <video> playback.
          // Eliminates Vimeo player JS overhead on background/ambient cards.
          // resolveDirectVideoUrl is cached for 23h so this only hits Vimeo API once per video.
           if (!directVideoUrl && videoEmbedUrl) {
            directVideoUrl = await resolveDirectVideoUrl(videoEmbedUrl).catch(() => null);
           } else if (!directVideoUrl && coverVideoUrl && !coverVideoUrl.includes("vimeo")) {
            // Direct non-Vimeo file — already usable as native video, no resolution needed
            directVideoUrl = coverVideoUrl;
          }

          return {
            categoryId: cat.id,
            categoryName: cat.name,
             competitionTitle: displayCompetition?.title || null,
            thumbnail,
            videoEmbedUrl,
            coverVideoUrl,
            directVideoUrl,
            voteCount: topVoteCount,
            competitionCount: catComps.length,
            competitionSlug,
            };
          }),
        );
      });

      setPublicCacheHeaders(res, 30);
      res.json(galleryItems);
    } catch (error: any) {
      console.error("Hero gallery error:", error);
      res.status(500).json({ message: "Failed to load hero gallery" });
    }
  });

  app.get("/api/competitions/featured", async (_req, res) => {
    try {
      const featured = await getCachedPublicResponse("competitions:featured", 30_000, async () => {
        const now = new Date();
        const all = await storage.getCompetitions();
        const nonDraft = all
          .map((competition) => ({
            ...competition,
            status: getEffectiveCompetitionStatus(competition, now.getTime()),
          }))
          .filter(c => c.status !== "draft");

        const explicitly = nonDraft.find(c =>
          (c as any).isFeatured &&
          (c.status === "active" || c.status === "voting")
        );
        if (explicitly) return explicitly;

        const withEnd = nonDraft.filter(c => {
          const end = c.votingEndDate || c.endDate;
          return end && new Date(end) > now;
        });
        if (withEnd.length === 0) return null;
        withEnd.sort((a, b) => {
          const aEnd = a.votingEndDate || a.endDate;
          const bEnd = b.votingEndDate || b.endDate;
          return new Date(aEnd!).getTime() - new Date(bEnd!).getTime();
        });
        return withEnd[0];
      });
      // The featured selection can be changed from the admin dashboard.
      // Avoid browser-sticking an old null response after that change.
      res.setHeader("Cache-Control", "no-store");
      return res.json(featured);
    } catch (error: any) {
      console.error("Featured competition error:", error);
      return res.status(500).json({ message: "Failed to get featured competition" });
    }
  });

  app.post("/api/competitions/:id/feature", firebaseAuth, requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const all = await storage.getCompetitions();
    const target = all.find(c => c.id === id);
    if (!target) return res.status(404).json({ message: "Competition not found" });

    const isAlreadyFeatured = !!(target as any).isFeatured;
    for (const c of all) {
      if ((c as any).isFeatured) {
        await storage.updateCompetition(c.id, { isFeatured: false } as any);
      }
    }
    if (!isAlreadyFeatured) {
      await storage.updateCompetition(id, { isFeatured: true } as any);
    }
    invalidatePublicResponseCache("hero-gallery", "competitions:featured");
    const updated = await storage.getCompetition(id);
    res.json(updated);
  });

  app.get("/api/competitions/:id/promo-thumbnails", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
    const comp = await storage.getCompetition(id);
    if (!comp) return res.status(404).json({ message: "Competition not found" });
    const thumbnails = await Promise.all((comp.promoVideos ?? []).map(async (url) => {
      const videoId = extractVimeoVideoId(url);
      if (!videoId) return null;
      try { return (await getVideoPlayUrls(videoId)).thumbnailUrl || null; } catch { return null; }
    }));
    res.set("Cache-Control", "no-store");
    res.json({ thumbnails });
  });

  app.get("/api/competitions/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const result = await getCachedPublicResponse(`competition-detail:${id}`, 15_000, async () => {
      const comp = await storage.getCompetition(id);
      if (!comp) return null;

      const [contestantsData, totalRawVotes] = await Promise.all([
        storage.getContestantsByCompetition(id),
        storage.getTotalVotesByCompetition(id),
      ]);
      const totalVotes = contestantsData.reduce((sum, contestant) => sum + contestant.voteCount, 0);

      const enrichedContestants = await Promise.all(
        contestantsData.map(async (contestant) => {
          return { ...contestant, videoThumbnail: null };
        })
      );

      let hostedBy: string | null = null;
      if (comp.createdBy) {
        const creatorProfile = await storage.getTalentProfileByUserId(comp.createdBy);
        if (creatorProfile?.role === "admin") {
          hostedBy = "admin";
        } else if (creatorProfile?.role === "host") {
          hostedBy = creatorProfile.displayName || "Host";
        }
      }

      return {
        ...comp,
        description: getCompetitionPublicDescription(comp),
        contestantDivisions: getContestantDivisionOptions(comp),
        hostedBy,
        contestants: enrichedContestants.map((contestant) => ({
          ...contestant,
          contestantDivision: getContestantDivisionLabel(comp, contestant.contestantDivision),
        })),
        totalVotes,
        totalRawVotes,
      };
    });
    if (!result) return res.status(404).json({ message: "Competition not found" });
    setPublicCacheHeaders(res, 15);
    res.json(result);
  });

  app.get("/api/competitions/:id/share-links", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
      const competition = await storage.getCompetition(id);
      if (!competition) return res.status(404).json({ message: "Competition not found" });

      const referral = await getOrCreateCompetitionReferralCode(competition);
      const partnerReferral = await getOrCreatePartnerCompetitionReferralCode(competition);
      const partnerReferralStats = partnerReferral
        ? await firestoreReferrals.getStatsByCode(partnerReferral.code)
        : null;
      res.json({
        referralCode: referral?.code || null,
        referralOwnerName: referral?.ownerName || null,
        partnerReferralCode: partnerReferral?.code || null,
        partnerReferralName: partnerReferral?.ownerName || null,
        partnerNominationCount: partnerReferralStats?.totalNominations || 0,
      });
    } catch (error: any) {
      console.error("Competition share link error:", error);
      res.status(500).json({ message: "Failed to create competition share link" });
    }
  });

  app.get("/api/competitions/:competitionId/contestants/:contestantId/referral-code", async (req, res) => {
    try {
      const competitionId = parseInt(req.params.competitionId);
      const contestantId = parseInt(req.params.contestantId);
      if (isNaN(competitionId) || isNaN(contestantId)) {
        return res.status(400).json({ message: "Invalid competition or contestant ID" });
      }

      const contestant = await firestoreContestants.getById(contestantId);
      if (
        !contestant
        || contestant.competitionId !== competitionId
        || contestant.applicationStatus !== "approved"
      ) {
        return res.status(404).json({ code: null });
      }

      const talentProfile = await storage.getTalentProfile(contestant.talentProfileId);
      const existingCodes = await firestoreReferrals.getCodesByContestant(contestantId);
      const activeCodes = existingCodes.filter((code) => !code.aliasFor);
      // Previous versions created an unbranded 8-character code for this lookup.
      // Keep those old records for historical attribution, but don't present them
      // as the contestant's chosen code on a new registration.
      const matchingCode = activeCodes.find((code) =>
        (code.competitionId === competitionId || code.competitionIds?.includes(competitionId))
        && !/^[A-F0-9]{8}$/i.test(code.code)
      );
      if (matchingCode) {
        return res.json({ code: matchingCode.code });
      }

      if (talentProfile?.userId) {
        const ownerCodes = (await firestoreReferrals.getCodesByOwner(talentProfile.userId))
          .filter((code) => !code.aliasFor);
        const isLegacyAutoGeneratedCode = (code: typeof ownerCodes[number]) =>
          code.contestantId === contestantId && /^[A-F0-9]{8}$/i.test(code.code);
        const ownerCode = ownerCodes.find((code) =>
          !isLegacyAutoGeneratedCode(code)
          &&
          (!code.contestantId || code.contestantId === contestantId)
          && (code.competitionId === competitionId || code.competitionIds?.includes(competitionId))
        ) || ownerCodes.find((code) =>
          !isLegacyAutoGeneratedCode(code)
          &&
          !code.contestantId && !code.competitionId && !(code.competitionIds || []).length
        );
        if (ownerCode) return res.json({ code: ownerCode.code });
      }

      const competition = await storage.getCompetition(competitionId);
      if (!competition) return res.json({ code: null });
      const competitionReferral = await getOrCreateCompetitionReferralCode(competition);
      res.json({ code: competitionReferral?.code || null });
    } catch (error: any) {
      console.error("Contestant referral code lookup error:", error);
      res.status(500).json({ message: "Failed to load contestant referral code" });
    }
  });

  app.get("/api/referral/:code/landing", async (req, res) => {
    try {
      const code = decodeURIComponent(req.params.code).trim().toUpperCase();
      const referral = await firestoreReferrals.resolveCode(code);
      if (!referral) return res.status(404).json({ message: "Referral event not found" });

      const landingCompetitionId = referral.competitionId
        || (referral.competitionIds?.length === 1 ? referral.competitionIds[0] : null);
      const competition = landingCompetitionId ? await storage.getCompetition(landingCompetitionId) : null;
      const hasCompetitionBinding = Boolean(referral.competitionId || referral.competitionIds?.length);
      let hostName = referral.ownerName || "The Quest";
      let hostImageUrl: string | null = null;
      let hostBio: string | null = null;

      if (referral.ownerId && !referral.ownerId.startsWith("competition:")) {
        const profile = await storage.getTalentProfileByUserId(referral.ownerId);
        if (profile) {
          hostName = profile.stageName || profile.displayName || hostName;
          hostImageUrl = profile.imageUrls?.[0] || null;
          hostBio = profile.bio || null;
        }
      }

      // Global referral codes intentionally have no single competition. They
      // still need a valid landing response so the client can open The Quest
      // home page while preserving the code for attribution.
      if (!competition) {
        if (hasCompetitionBinding) return res.status(404).json({ message: "Competition not found" });
        return res.json({
          referralCode: referral.code,
          hostName,
          hostImageUrl,
          hostBio,
          competition: null,
          isGlobal: true,
        });
      }

      res.json({
        referralCode: referral.code,
        hostName,
        hostImageUrl,
        hostBio,
        isGlobal: false,
        competition: {
          id: competition.id,
          title: competition.title,
          slug: competition.slug || null,
          category: competition.category,
          description: competition.description,
          coverImage: competition.coverImage,
          headerVideo: competition.headerVideo || null,
          titleLogo: competition.titleLogo || null,
          cardVideo: competition.cardVideo || null,
        },
      });
    } catch (error: any) {
      console.error("Referral landing error:", error);
      res.status(500).json({ message: "Failed to load referral event" });
    }
  });

  const createCompetitionSchema = z.object({
    title: z.string().min(1, "Title is required"),
    description: z.string().optional().default(""),
    category: z.string().min(1, "Category is required"),
    status: z.enum(["draft", "active", "voting", "completed"]).optional().default("active"),
    voteCost: z.number().min(0).optional().default(0),
    maxVotesPerDay: z.number().int().min(1).optional().default(10),
    maxImagesPerContestant: z.number().int().min(1).optional().nullable(),
    maxVideosPerContestant: z.number().int().min(1).optional().nullable(),
    coverImage: z.string().url("Cover image must be a valid URL").optional(),
    coverVideo: z.string().url("Cover video must be a valid URL").optional(),
    hostUid: z.string().min(1).optional(),
    startDate: z.string().optional().nullable(),
    endDate: z.string().optional().nullable(),
    startDateTbd: z.boolean().optional().default(false),
    endDateTbd: z.boolean().optional().default(false),
    votingStartDate: z.string().optional().nullable(),
    votingEndDate: z.string().optional().nullable(),
    expectedContestants: z.number().int().min(0).optional().nullable(),
    onlineVoteWeight: z.number().int().min(1).max(100).optional().default(100),
    inPersonOnly: z.boolean().optional().default(false),
    chronicBrandsPromotionEnabled: z.boolean().optional().default(true),
    chronicBrandsPromotionUrl: z.string().trim().url("Ticket sales link must be a valid URL").refine((value) => {
      try {
        const url = new URL(value);
        return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
      } catch {
        return false;
      }
    }, "Ticket sales link must use HTTP or HTTPS").optional().nullable(),
    vimeoFolderUrl: z.string().trim().refine((value) => {
      try {
        parseVimeoFolderUri(value);
        return true;
      } catch {
        return false;
      }
    }, "Vimeo folder link must be a valid Vimeo folder URL").optional().nullable(),
  });

  app.post("/api/competitions", firebaseAuth, requireHost, async (req, res) => {
    const parsed = createCompetitionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid data" });
    }

    const requesterUid = req.firebaseUser!.uid;
    let assignedCreatorUid = requesterUid;
    if (parsed.data.hostUid) {
      if (req.firebaseUser!.level < 4) {
        return res.status(403).json({ message: "Only admins can assign a competition promoter" });
      }

      const assignedHost = await storage.getTalentProfileByUserId(parsed.data.hostUid);
      if (!assignedHost || assignedHost.role !== "host") {
        return res.status(400).json({ message: "Selected promoter is not an eligible host" });
      }
      assignedCreatorUid = assignedHost.userId;
    }

    const platformDoc = await getFirestore().collection("platformSettings").doc("global").get();
    const platformData = platformDoc.exists ? platformDoc.data() : {};
    const globalMaxImages = platformData?.maxImagesPerContestant ?? 10;
    const globalMaxVideos = platformData?.maxVideosPerContestant ?? 3;
    const minVoteCost = platformData?.defaultVoteCost ?? 0;
    const minMaxVotesPerDay = platformData?.defaultMaxVotesPerDay ?? 1;

    let finalVoteCost = parsed.data.voteCost ?? 0;
    if (finalVoteCost < minVoteCost) finalVoteCost = minVoteCost;

    let finalMaxVotesPerDay = parsed.data.maxVotesPerDay ?? 10;
    if (finalMaxVotesPerDay > minMaxVotesPerDay && minMaxVotesPerDay > 0) finalMaxVotesPerDay = Math.min(finalMaxVotesPerDay, minMaxVotesPerDay);

    let compMaxImages = parsed.data.maxImagesPerContestant ?? null;
    let compMaxVideos = parsed.data.maxVideosPerContestant ?? null;
    if (compMaxImages !== null && compMaxImages > globalMaxImages) compMaxImages = globalMaxImages;
    if (compMaxVideos !== null && compMaxVideos > globalMaxVideos) compMaxVideos = globalMaxVideos;

    const parsedStartMs = parsed.data.startDate ? Date.parse(parsed.data.startDate) : Number.NaN;
    const parsedEndMs = parsed.data.endDate ? Date.parse(parsed.data.endDate) : Number.NaN;
    const parsedVotingStartMs = parsed.data.votingStartDate ? Date.parse(parsed.data.votingStartDate) : Number.NaN;
    const parsedVotingEndMs = parsed.data.votingEndDate ? Date.parse(parsed.data.votingEndDate) : Number.NaN;
    if (Number.isFinite(parsedStartMs) && Number.isFinite(parsedEndMs) && parsedStartMs > parsedEndMs) {
      return res.status(400).json({ message: "Start date must be on or before the end date" });
    }
    const effectiveVotingEndMs = Number.isFinite(parsedVotingEndMs) ? parsedVotingEndMs : parsedEndMs;
    if (Number.isFinite(parsedVotingStartMs) && Number.isFinite(effectiveVotingEndMs) && parsedVotingStartMs > effectiveVotingEndMs) {
      return res.status(400).json({ message: "Voting start date must be on or before the end date" });
    }

    const { hostUid: _hostUid, ...competitionData } = parsed.data;
    const comp = await storage.createCompetition({
      ...competitionData,
      voteCost: finalVoteCost,
      maxVotesPerDay: finalMaxVotesPerDay,
      description: parsed.data.description || null,
      coverImage: parsed.data.coverVideo ? null : (parsed.data.coverImage || null),
      coverVideo: parsed.data.coverVideo || null,
      maxImagesPerContestant: compMaxImages,
      maxVideosPerContestant: compMaxVideos,
      startDate: parsed.data.startDate || null,
      endDate: parsed.data.endDate || null,
      votingStartDate: parsed.data.votingStartDate || null,
      votingEndDate: parsed.data.votingEndDate || null,
      expectedContestants: parsed.data.expectedContestants ?? null,
      createdAt: new Date().toISOString(),
      createdBy: assignedCreatorUid,
       vimeoFolderUrl: parsed.data.vimeoFolderUrl || null,
       chronicBrandsPromotionEnabled: parsed.data.chronicBrandsPromotionEnabled ?? true,
    });

    try {
      await Promise.all([
        createCompetitionDriveFolder(comp.title),
        createCompetitionVimeoFolder(comp.title, comp.vimeoFolderUrl),
      ]);
    } catch (folderErr: any) {
      console.error("Auto-create competition folders error (non-blocking):", folderErr.message);
    }

    // ChronicTV parallel sync — fire and forget
    Promise.all([
      syncCompetitionToChronicTV(comp.title, {
        description: comp.description,
        category: comp.category,
        status: comp.status,
        endDate: comp.endDate,
      }),
      getChronicTVEventVimeoFolder(comp.title),
    ]).catch((err: any) => console.error("ChronicTV competition sync error (non-blocking):", err.message));

    res.status(201).json(comp);
  });

  app.patch("/api/competitions/:id", firebaseAuth, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const profile = await storage.getTalentProfileByUserId(uid);
    const role = profile?.role;
    if (role !== "admin" && role !== "host") {
      return res.status(403).json({ message: "Admin or host access required" });
    }

    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    if (role === "host") {
      const comp = await storage.getCompetition(id);
      if (!comp || comp.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }
    }

    const updateData = { ...req.body };

    if ("nominationFee" in updateData) {
      if (updateData.nominationFee === null || updateData.nominationFee === "") {
        updateData.nominationFee = null;
      } else if (
        typeof updateData.nominationFee !== "number" ||
        !Number.isSafeInteger(updateData.nominationFee) ||
        updateData.nominationFee < 0
      ) {
        return res.status(400).json({ message: "Nomination fee must be a non-negative amount in cents, or blank to use the site-wide fee" });
      }
    }

    if ("themeColor" in updateData) {
      if (updateData.themeColor === "" || updateData.themeColor === null) {
        updateData.themeColor = null;
      } else if (typeof updateData.themeColor !== "string" || !/^#[0-9a-f]{6}$/i.test(updateData.themeColor)) {
        return res.status(400).json({ message: "Competition accent must be a six-digit hex color" });
      } else {
        updateData.themeColor = updateData.themeColor.toUpperCase();
      }
    }

    if ("stages" in updateData) {
      const currentCompetition = await storage.getCompetition(id);
      if (!currentCompetition) return res.status(404).json({ message: "Competition not found" });
      const normalized = normalizeAndValidateStages(updateData.stages, currentCompetition.stages || []);
      if (normalized.error) return res.status(400).json({ message: normalized.error });
      updateData.stages = normalized.stages;
    }

    if ("promoVideos" in updateData) {
      try { updateData.promoVideos = await withVimeoAccessHashes(normalizePromoVideos(updateData.promoVideos), async (videoId) => (await getVideoById(videoId)).player_embed_url || null); }
      catch (error: any) { return res.status(400).json({ message: error.message }); }
    }
    if ("vimeoFolderUrl" in updateData) {
      if (updateData.vimeoFolderUrl === "" || updateData.vimeoFolderUrl === null) {
        updateData.vimeoFolderUrl = null;
      } else {
        try {
          parseVimeoFolderUri(String(updateData.vimeoFolderUrl));
          updateData.vimeoFolderUrl = String(updateData.vimeoFolderUrl).trim();
        } catch (error: any) {
          return res.status(400).json({ message: error.message || "Invalid Vimeo folder link" });
        }
      }
    }

    if ("chronicBrandsPromotionUrl" in updateData) {
      const rawTicketUrl = updateData.chronicBrandsPromotionUrl;
      if (rawTicketUrl === "" || rawTicketUrl === null) {
        updateData.chronicBrandsPromotionUrl = null;
      } else if (typeof rawTicketUrl !== "string") {
        return res.status(400).json({ message: "Ticket sales link must be a valid HTTP or HTTPS URL" });
      } else {
        const ticketUrl = rawTicketUrl.trim();
        try {
          const parsedTicketUrl = new URL(ticketUrl);
          if (
            (parsedTicketUrl.protocol !== "https:" && parsedTicketUrl.protocol !== "http:") ||
            parsedTicketUrl.username ||
            parsedTicketUrl.password
          ) {
            throw new Error("Invalid ticket sales URL");
          }
          updateData.chronicBrandsPromotionUrl = ticketUrl;
        } catch {
          return res.status(400).json({ message: "Ticket sales link must be a valid HTTP or HTTPS URL" });
        }
      }
    }

    const platformDoc = await getFirestore().collection("platformSettings").doc("global").get();
    const platformData = platformDoc.exists ? platformDoc.data() : {};
    const minVoteCost = platformData?.defaultVoteCost ?? 0;
    const minMaxVotesPerDay = platformData?.defaultMaxVotesPerDay ?? 1;
    const globalMaxImages = platformData?.maxImagesPerContestant ?? 10;
    const globalMaxVideos = platformData?.maxVideosPerContestant ?? 3;

    if (updateData.voteCost !== undefined && updateData.voteCost < minVoteCost) {
      updateData.voteCost = minVoteCost;
    }
    if (updateData.maxVotesPerDay !== undefined && minMaxVotesPerDay > 0 && updateData.maxVotesPerDay > minMaxVotesPerDay) {
      updateData.maxVotesPerDay = minMaxVotesPerDay;
    }
    if (updateData.maxImagesPerContestant !== undefined && updateData.maxImagesPerContestant > globalMaxImages) {
      updateData.maxImagesPerContestant = globalMaxImages;
    }
    if (updateData.maxVideosPerContestant !== undefined && updateData.maxVideosPerContestant > globalMaxVideos) {
      updateData.maxVideosPerContestant = globalMaxVideos;
    }

    const updated = await storage.updateCompetition(id, updateData);
    if (!updated) return res.status(404).json({ message: "Competition not found" });
    res.json(updated);
  });

  app.delete("/api/competitions/:id", firebaseAuth, requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
    await storage.deleteCompetition(id);
    res.json({ message: "Deleted" });
  });

  app.get("/api/competitions/:id/qrcode", firebaseAuth, requireHost, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const categorySlug = slugify(comp.category);
      const compSlug = competitionSlugOf(comp);
      const baseUrl = process.env.BASE_URL || `${req.headers["x-forwarded-proto"] || "https"}://${req.headers.host || "thequest-2dc77.firebaseapp.com"}`;
      const votingUrl = `${baseUrl}/thequest/${categorySlug}/${compSlug}?source=in_person`;

      const format = (req.query.format as string) || "png";

      if (format === "svg") {
        const svg = await QRCode.toString(votingUrl, {
          type: "svg",
          width: 400,
          margin: 2,
          color: { dark: "#000000", light: "#ffffff" },
        });
        res.setHeader("Content-Type", "image/svg+xml");
        res.setHeader("Content-Disposition", `attachment; filename="qr-${compSlug}.svg"`);
        return res.send(svg);
      }

      const pngBuffer = await QRCode.toBuffer(votingUrl, {
        type: "png",
        width: 600,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
        errorCorrectionLevel: "H",
      });
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Content-Disposition", `attachment; filename="qr-${compSlug}.png"`);
      return res.send(pngBuffer);
    } catch (err: any) {
      console.error("QR code generation error:", err);
      res.status(500).json({ message: "Failed to generate QR code" });
    }
  });

  app.get("/api/competitions/:id/vote-breakdown", firebaseAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const breakdown = await storage.getVoteBreakdownByCompetition(id);

      const contestants = await storage.getContestantsByCompetition(id);
      const contestantBreakdowns = await Promise.all(
        contestants.map(async (c) => {
          const cb = await storage.getContestantVoteBreakdown(c.id, id);
          return {
            contestantId: c.id,
            displayName: c.talentProfile.displayName,
            stageName: c.talentProfile.stageName || null,
            ...cb,
          };
        })
      );

      res.json({
        competitionId: id,
        ...breakdown,
        onlineVoteWeight: (comp as any).onlineVoteWeight ?? 100,
        inPersonOnly: (comp as any).inPersonOnly ?? false,
        contestants: contestantBreakdowns,
      });
    } catch (err: any) {
      console.error("Vote breakdown error:", err);
      res.status(500).json({ message: "Failed to get vote breakdown" });
    }
  });

  const voteBodySchema = z.object({
    contestantId: z.number().int().positive("contestantId is required"),
    stageId: z.string().trim().min(1).optional(),
    source: z.enum(["online", "in_person"]).optional().default("online"),
    refCode: z.string().optional().nullable(),
  });

  app.post("/api/competitions/:id/vote", firebaseAuth, async (req, res) => {
    const compId = parseInt(req.params.id);
    if (isNaN(compId)) return res.status(400).json({ message: "Invalid competition ID" });

    const parsed = voteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message || "contestantId required" });
    }

    const { contestantId, stageId } = parsed.data;

    const comp = await storage.getCompetition(compId);
    if (!comp) return res.status(404).json({ message: "Competition not found" });
    const boundContestant = await firestoreContestants.getById(contestantId);
    if (!boundContestant || boundContestant.competitionId !== compId || boundContestant.applicationStatus !== "approved") {
      return res.status(400).json({ message: "Contestant is not eligible for this competition" });
    }

    const stage = getCompetitionStage(comp, stageId);
    if (stageId && !stage) return res.status(404).json({ message: "Stage not found" });
    if (stage) {
      const [votingStart, votingEnd] = getStageWindow(stage, "voting");
      if (!isStageWindowOpen(votingStart, votingEnd)) {
        return res.status(400).json({ message: `${stage.name} voting is not open right now.` });
      }
    }

    if (comp.status !== "voting" && comp.status !== "active") {
      return res.status(400).json({ message: "Voting is not open for this competition" });
    }

    if ((comp as any).inPersonOnly && parsed.data.source !== "in_person") {
      return res.status(400).json({ message: "This is an in-person only event. Please scan the QR code at the venue to vote." });
    }

    const voterIp = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";

    const freeVotesToday = await firestoreVotes.getVotesTodayByIp(compId, voterIp, stageId);
    const maxFreeVotesPerDay = Math.max(1, Number(comp.maxVotesPerDay) || 1);
    if (freeVotesToday >= maxFreeVotesPerDay) {
      return res.status(429).json({
        message: `You've used all ${maxFreeVotesPerDay} free votes for this competition today. Make a contribution to add votes and keep supporting your favorite!`,
      });
    }

    const { source, refCode } = parsed.data;
    let resolvedRefCode = refCode || null;
    if (refCode) {
      try {
        const resolved = await firestoreReferrals.resolveCode(refCode);
        resolvedRefCode = resolved?.code || refCode;
      } catch (e) {
        console.error("Referral resolve error:", e);
      }
    }

    const vote = await storage.castVote({
      contestantId,
      competitionId: compId,
      stageId: stageId || null,
      voterIp,
      userId: req.firebaseUser!.uid,
      source,
      refCode: resolvedRefCode,
    });

    if (resolvedRefCode) {
      try {
        await firestoreReferrals.trackReferralVote(resolvedRefCode, voterIp, 1);
      } catch (e) {
        console.error("Referral tracking error:", e);
      }
    }

    if (source !== "in_person" && !comp.inPersonOnly) {
      try {
        await recordVoterReminderVote({ uid: req.firebaseUser!.uid, competitionId: compId, contestantId, stageId });
      } catch {
        console.error("[voter-reminders] Could not record reminder eligibility for a completed vote.");
      }
    }
    res.status(201).json(vote);
  });

  app.get("/api/voter-reminders/unsubscribe/:token", (req, res) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!/^[a-f0-9-]{36}$/i.test(req.params.token)) return res.status(400).send("Invalid reminder link.");
    return res.type("html").send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stop voting reminders</title><body><main><h1>Stop daily voting reminders?</h1><p>This won’t delete your account or change your votes.</p><form method="post"><button type="submit">Stop reminders</button></form></main></body></html>`);
  });

  app.post("/api/voter-reminders/unsubscribe/:token", async (req, res) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    try {
      await unsubscribeVoterReminder(req.params.token);
      return res.type("text").send("Daily voting reminders are turned off. Your account and votes have not changed.");
    } catch {
      return res.status(500).type("text").send("Could not stop reminders. Please try again.");
    }
  });

  app.post("/api/competitions/:id/apply", firebaseAuth, async (req, res) => {
    const uid = req.firebaseUser!.uid;

    const profile = await storage.getTalentProfileByUserId(uid);
    if (!profile) return res.status(400).json({ message: "Create a talent profile first" });

    const compId = parseInt(req.params.id);
    if (isNaN(compId)) return res.status(400).json({ message: "Invalid competition ID" });

    const comp = await storage.getCompetition(compId);
    if (!comp) return res.status(404).json({ message: "Competition not found" });

    const divisionSelection = resolveContestantDivision(
      comp,
      req.body?.contestantDivision,
      getContestantDivisionOptions(comp).length > 0,
    );
    if (divisionSelection.error) return res.status(400).json({ message: divisionSelection.error });

    const existing = await storage.getContestant(compId, profile.id);
    if (existing) return res.status(400).json({ message: "Already applied to this competition" });

    if (profile.role === "host" || profile.role === "admin") {
      return res.status(400).json({ message: "Hosts and admins cannot be entered as contestants." });
    }

    const allMyContests = await storage.getContestantsByTalent(profile.id);
    const activeEntries = allMyContests.filter(c => c.applicationStatus === "approved" || c.applicationStatus === "pending");

    const userDoc = await getFirestore().collection("users").doc(uid).get();
    const userLevel = userDoc.exists ? (userDoc.data()?.level || 1) : 1;
    const isAdminOrHost = userLevel >= 4;

    if (activeEntries.length > 0 && !isAdminOrHost) {
      return res.status(400).json({ message: "You can only be in one competition at a time. Contact an admin to join additional competitions." });
    }

    const applicationStatus = "approved";

    const contestant = await storage.createContestant({
      competitionId: compId,
      talentProfileId: profile.id,
      contestantDivision: divisionSelection.contestantDivision,
      applicationStatus,
      appliedAt: new Date().toISOString(),
    });

    try {
      const talentName = (profile.stageName || profile.displayName).replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
      await Promise.all([
        createContestantDriveFolders(comp.title, talentName),
        createContestantVimeoFolder(comp.title, talentName),
      ]);
      Promise.all([
        syncContestantToChronicTV(comp.title, talentName, profile.bio || null),
        getChronicTVContestantVimeoFolder(comp.title, talentName),
      ]).catch((err: any) => console.error("ChronicTV contestant sync error (non-blocking):", err.message));
    } catch (folderErr: any) {
      console.error("Auto-create contestant folders error (non-blocking):", folderErr.message);
    }

    res.status(201).json(contestant);
  });

  // Talent self-withdrawal from a competition
  app.delete("/api/contestants/me/:contestantId", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const contestantId = parseInt(req.params.contestantId);
      if (isNaN(contestantId)) return res.status(400).json({ message: "Invalid contestant ID" });

      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      // Verify the contestant record belongs to this talent
      const allMyContests = await storage.getContestantsByTalent(profile.id);
      const target = allMyContests.find(c => c.id === contestantId);
      if (!target) return res.status(404).json({ message: "Contestant record not found" });

      await storage.deleteContestant(contestantId);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Leave competition error:", error);
      res.status(500).json({ message: "Failed to leave competition" });
    }
  });

  app.get("/api/talent-profiles/me", firebaseAuth, async (req, res) => {
    const uid = req.firebaseUser!.uid;
    const profile = await storage.getTalentProfileByUserId(uid);
    res.json(profile ? { ...profile, ...(await getPrivateContact(uid)) } : null);
  });

  const createProfileSchema = z.object({
    displayName: z.string().min(1, "Display name is required"),
    stageName: z.string().optional().nullable(),
    bio: z.string().optional().default(""),
    category: z.string().optional().default(""),
    location: z.string().optional().default(""),
    imageUrls: z.array(z.string()).optional().default([]),
    videoUrls: z.array(z.string()).optional().default([]),
    socialLinks: z.string().optional().nullable(),
    nonprofitDeclaration: z.any().optional().nullable(),
  });

  app.post("/api/talent-profiles", firebaseAuth, async (req, res) => {
    const uid = req.firebaseUser!.uid;

    const existing = await storage.getTalentProfileByUserId(uid);
    if (existing) return res.status(400).json({ message: "Profile already exists" });

    const parsed = createProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid data" });
    }

    const profile = await storage.createTalentProfile({
      ...parsed.data,
      stageName: parsed.data.stageName ?? null,
      socialLinks: parsed.data.socialLinks ?? null,
      userId: uid,
      role: "talent",
    });
    if (profile.nonprofitDeclaration) invalidatePublicResponseCache("livery");
    res.status(201).json(profile);
  });

  app.patch("/api/talent-profiles/me", firebaseAuth, async (req, res) => {
    const uid = req.firebaseUser!.uid;
    const { role, userId: _, ...safeData } = req.body;
    if (safeData.imageCropPositions !== undefined) {
      const positions = safeData.imageCropPositions;
      if (!Array.isArray(positions) || positions.length > 50 || positions.some((position: any) =>
        !position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
      )) {
        return res.status(400).json({ message: "Invalid image framing settings" });
      }
      safeData.imageCropPositions = positions.map((position: { x: number; y: number }) => ({
        x: Math.max(0, Math.min(100, position.x)),
        y: Math.max(0, Math.min(100, position.y)),
      }));
    }
    if (safeData.socialLinks && typeof safeData.socialLinks === "string") {
      try {
        const parsed = JSON.parse(safeData.socialLinks);
        const sanitized: Record<string, string> = {};
        for (const [key, val] of Object.entries(parsed)) {
          if (typeof val === "string" && /^https?:\/\//i.test(val)) {
            sanitized[key] = val;
          }
        }
        safeData.socialLinks = Object.keys(sanitized).length > 0 ? JSON.stringify(sanitized) : null;
      } catch {
        safeData.socialLinks = null;
      }
    }
    if (safeData.nonprofitDeclaration !== undefined) {
      safeData.nonprofitDeclaration = normalizeNonprofitDeclaration(safeData.nonprofitDeclaration);
    }
    const { phone: phoneInput, smsOptIn: smsOptInInput, smsOptInAt: _ignoredAt, ...profileData } = safeData;
    let contactUpdate: { phone?: string | null; smsOptIn?: boolean } | null = null;
    if (phoneInput !== undefined || smsOptInInput !== undefined) {
      const currentContact = await getPrivateContact(uid);
      const rawPhone = phoneInput === undefined ? currentContact.phone || "" : phoneInput === null ? "" : String(phoneInput).trim();
      if (rawPhone && !/^[+()\-.\s\d]{7,20}$/.test(rawPhone)) {
        return res.status(400).json({ message: "Enter a valid phone number" });
      }
      const wantsSms = smsOptInInput === undefined ? currentContact.smsOptIn : smsOptInInput === true;
      if (wantsSms && !rawPhone) {
        return res.status(400).json({ message: "Add a phone number before opting in to text messages" });
      }
      contactUpdate = { phone: rawPhone || null, smsOptIn: rawPhone ? wantsSms : false };
    }
    if (safeData.payoutInfo !== undefined && safeData.payoutInfo !== null) {
      const pi = safeData.payoutInfo as any;
      const routing = String(pi.routingNumber || "").replace(/\D/g, "").slice(0, 9);
      const account = String(pi.accountNumber || "").replace(/\D/g, "").slice(0, 17);
      const accountType = ["checking", "savings"].includes(pi.accountType) ? pi.accountType : "checking";
      const legalName = String(pi.legalName || "").trim().slice(0, 200);
      const paypalEmail = String(pi.paypalEmail || "").trim().toLowerCase().slice(0, 200);
      const method = routing && account ? "ach" : paypalEmail ? "paypal" : "";
      safeData.payoutInfo = {
        method,
        routingNumber: routing,
        accountNumber: account,
        accountType,
        legalName,
        ...(paypalEmail ? { paypalEmail } : {}),
        updatedAt: new Date().toISOString(),
      };
    }
    const updated = await storage.updateTalentProfile(uid, profileData);
    if (!updated) return res.status(404).json({ message: "Profile not found" });
    if (contactUpdate) await savePrivateContact(uid, contactUpdate);
    if (safeData.nonprofitDeclaration !== undefined) invalidatePublicResponseCache("livery");
    res.json({ ...updated, ...(await getPrivateContact(uid)) });
  });

  const profileBgUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = /\.(jpg|jpeg)$/i;
      if (allowed.test(path.extname(file.originalname))) {
        cb(null, true);
      } else {
        cb(new Error("Only JPEG images are allowed (.jpg or .jpeg)"));
      }
    },
  });

  app.post("/api/talent-profiles/me/bg-image", firebaseAuth, profileBgUpload.single("image"), async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      if (!req.file) return res.status(400).json({ message: "No file uploaded. Only JPEG images are accepted." });

      const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.jpg`;
      const storagePath = `profile-backgrounds/${uid}/${uniqueName}`;
      const firebaseUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      await storage.updateTalentProfile(uid, { profileBgImage: firebaseUrl });
      res.json({ url: firebaseUrl });
    } catch (error: any) {
      console.error("Profile background upload error:", error);
      res.status(500).json({ message: error.message || "Upload failed" });
    }
  });

  // Video stills for directory cards whose artist has no photo. Kept separate from
  // the Firestore-backed listing so the page renders first and posters fill in after.
  app.get("/api/public/talent-directory/video-posters", async (_req, res) => {
    try {
      const posters = await getCachedPublicResponse("public-talent-directory-posters:v1", 6 * 60 * 60_000, async () => {
        const allProfiles = await storage.getAllTalentProfiles();
        const candidates = allProfiles.filter((profile) =>
          String(profile.role || "").toLowerCase() === "talent"
          && !(Array.isArray(profile.imageUrls) && profile.imageUrls[0]));
        const result: Record<string, string> = {};
        for (let start = 0; start < candidates.length; start += 8) {
          await Promise.all(candidates.slice(start, start + 8).map(async (profile) => {
            const uris = [
              ...Object.values(profile.competitionVideoUris || {}),
              ...(profile.videoUrls || []),
            ].filter((value): value is string => typeof value === "string" && value.length > 0);
            for (const uri of uris) {
              const videoId = extractVimeoVideoId(uri);
              if (!videoId) continue;
              try {
                const poster = await resolveVideoThumbnail(await getVideoById(videoId), 640);
                if (poster) {
                  result[String(profile.id)] = poster;
                  return;
                }
              } catch {
                // Try the artist's next video.
              }
            }
          }));
        }
        return result;
      });
      setPublicCacheHeaders(res, 600);
      res.json(posters);
    } catch (error) {
      console.error("Talent directory poster error:", error);
      res.json({});
    }
  });

  app.get("/api/public/talent-directory", async (_req, res) => {
    try {
      const directory = await getCachedPublicResponse(
        "public-talent-directory:v1",
        60_000,
        async () => {
          const [allProfiles, contestantEntries, competitions] = await Promise.all([
            storage.getAllTalentProfiles(),
            firestoreContestants.getAll(),
            storage.getCompetitions(),
          ]);
          const profiles = allProfiles.filter(
            (profile) => String(profile.role || "").toLowerCase() === "talent",
          );
          const competitionsById = new Map(competitions.map((competition) => [competition.id, competition]));
          const entriesByProfile = new Map<number, Array<{ id: number; title: string; category: string | null; status: string }>>();

          for (const entry of contestantEntries) {
            if (entry.applicationStatus !== "approved") continue;
            const competition = competitionsById.get(entry.competitionId);
            if (!competition || competition.status === "draft") continue;
            const status = getEffectiveCompetitionStatus(competition);
            const profileEntries = entriesByProfile.get(entry.talentProfileId) || [];
            profileEntries.push({
              id: competition.id,
              title: competition.title,
              category: competition.category || null,
              status,
            });
            entriesByProfile.set(entry.talentProfileId, profileEntries);
          }

          const publicEntries: Array<{
            id: number;
            name: string;
            profileSlug: string;
            imageUrl: string | null;
            category: string | null;
            location: string | null;
            hasOfficialEntry: boolean;
            needsNomination: boolean;
            nominationCompetition: { id: number; title: string; category: string | null; status: string } | null;
            officialCompetitions: Array<{ id: number; title: string; category: string | null; status: string }>;
          }> = [];

          for (let start = 0; start < profiles.length; start += 25) {
            const batch = profiles.slice(start, start + 25);
            const batchEntries = await Promise.all(batch.map(async (profile) => {
              const name = profile.stageName?.trim() || profile.displayName?.trim();
              if (!name) return null;

              const user = await storage.getUser(profile.userId);
              const sourceCompetitionId = Number(user?.signupReferralCompetitionId);
              const sourceCompetition = Number.isSafeInteger(sourceCompetitionId)
                ? competitionsById.get(sourceCompetitionId) || null
                : null;
              const officialCompetitions = entriesByProfile.get(profile.id) || [];
              const hasEntryInSourceCompetition = sourceCompetition
                ? officialCompetitions.some((entry) => entry.id === sourceCompetition.id)
                : false;
              const nominationCompetition = sourceCompetition && !hasEntryInSourceCompetition
                ? {
                    id: sourceCompetition.id,
                    title: sourceCompetition.title,
                    category: sourceCompetition.category || null,
                    status: sourceCompetition.status,
                  }
                : null;

              return {
                id: profile.id,
                name,
                profileSlug: slugifyWithId(name, profile.id),
                imageUrl: Array.isArray(profile.imageUrls) ? profile.imageUrls[0] || null : null,
                category: profile.category || null,
                location: profile.location || null,
                hasOfficialEntry: officialCompetitions.length > 0,
                needsNomination: nominationCompetition !== null || officialCompetitions.length === 0,
                nominationCompetition,
                officialCompetitions: [...officialCompetitions].sort((a, b) => a.title.localeCompare(b.title)),
              };
            }));

            publicEntries.push(...batchEntries.filter(
              (entry): entry is NonNullable<typeof entry> => entry !== null,
            ));
          }

          return publicEntries.sort((a, b) => a.name.localeCompare(b.name));
        },
      );
      setPublicCacheHeaders(res, 60);
      res.json(directory);
    } catch (error) {
      console.error("Public talent directory error:", error);
      res.status(500).json({ message: "Could not load the talent directory" });
    }
  });

  app.get("/api/talent-profiles/by-name/:name", async (req, res) => {
    const wanted = slugify(String(req.params.name || ""));
    if (!wanted) return res.status(400).json({ message: "Name is required" });
    const profiles = await storage.getAllTalentProfiles();
    const match = profiles.find((p: any) => p.role !== "host" && p.role !== "admin" && slugify(String(p.stageName || p.displayName || "")) === wanted);
    if (!match) return res.status(404).json({ message: "Profile not found" });
    res.json({ id: match.id });
  });

  app.get("/api/talent-profiles/:id/competitions", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid profile ID" });
    const entries = await storage.getContestantsByTalent(id);
    const approved = entries.filter((e) => e.applicationStatus === "approved");
    const comps = await Promise.all(approved.map((e) => storage.getCompetition(e.competitionId)));
    res.json(comps
      .filter((c): c is NonNullable<typeof c> => !!c && c.status !== "draft")
      .map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug || null,
        category: c.category || null,
        status: getEffectiveCompetitionStatus(c),
        coverImage: c.coverImage || null,
        themeColor: c.themeColor || null,
      })));
  });

  app.get("/api/talent-profiles/:id/public", async (req, res) => {
    const id = parseInt(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "Invalid profile ID" });
    const profile = await storage.getTalentProfile(id);
    if (!profile) return res.status(404).json({ message: "Profile not found" });
    if (String(profile.role || "").toLowerCase() !== "talent") {
      // Contestants who signed up with a viewer-level login still have an
      // approved competition entry and must keep a working public page.
      const entries = await storage.getContestantsByTalent(id);
      const isApprovedContestant = entries.some((entry) => entry.applicationStatus === "approved");
      if (!isApprovedContestant) return res.status(404).json({ message: "Profile not found" });
    }

    let socialLinks: Record<string, string> = {};
    let customLinks: Array<{ label: string; url: string }> = [];
    try {
      socialLinks = parsePublicLinks(profile.socialLinks);
      customLinks = parseCustomPublicLinks(profile.socialLinks);
    } catch {}
    const safeSocialLinks = JSON.stringify({
      ...socialLinks,
      ...(customLinks.length ? { customLinks } : {}),
    });

    setPublicCacheHeaders(res, 60);
    res.json({
      id: profile.id,
      role: profile.role,
      displayName: profile.displayName,
      stageName: profile.stageName || null,
      bio: profile.bio || null,
      category: profile.category || null,
      location: profile.location || null,
      email: profile.showEmail === true ? profile.email || null : null,
      showEmail: profile.showEmail === true,
      imageUrls: Array.isArray(profile.imageUrls) ? profile.imageUrls : [],
      imageBackupUrls: Array.isArray(profile.imageBackupUrls) ? profile.imageBackupUrls : [],
      imageCropPositions: Array.isArray(profile.imageCropPositions) ? profile.imageCropPositions : [],
      socialLinks: safeSocialLinks,
      profileColor: profile.profileColor || null,
      profileBgImage: profile.profileBgImage || null,
    });
  });

  app.get("/api/talent-profiles/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid profile ID" });
    const profile = await storage.getTalentProfile(id);
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    res.json(profile);
  });

  app.get("/api/talent-profiles/:id/videos", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid profile ID" });
    const profile = await storage.getTalentProfile(id);
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    try {
      const videos = await getCachedPublicResponse(`talent-videos:${id}`, 60_000, async () => {
        const talentName = (profile.stageName || profile.displayName).trim();
        const rawVideos = await listAllTalentVideos(talentName);
        return rawVideos.map(v => ({
          uri: v.uri,
          name: formatVimeoDisplayName(v.name, null, talentName),
          link: v.link,
          embedUrl: v.player_embed_url,
          duration: v.duration,
          width: v.width,
          height: v.height,
          thumbnail: getVideoThumbnail(v),
          competitionFolder: v.competitionFolder,
        }));
      });
      setPublicCacheHeaders(res, 60);
      res.json(videos);
    } catch {
      res.json([]);
    }
  });

  app.get("/api/contestants/me", firebaseAuth, async (req, res) => {
    const uid = req.firebaseUser!.uid;
    const profile = await storage.getTalentProfileByUserId(uid);
    if (!profile) return res.json([]);
    const myContests = await storage.getContestantsByTalent(profile.id);
    const enriched = await Promise.all(myContests.map(async (c) => {
      const comp = await storage.getCompetition(c.competitionId);
      const ticketPurchases = await firestoreChronicBrandsTicketPurchases.getByContestant(c.id);
      return {
        ...c,
        competitionCategory: comp?.category || "",
        chronicBrandsPromotionEnabled: comp?.chronicBrandsPromotionEnabled ?? true,
        chronicBrandsTicketGoal: 4,
        chronicBrandsTicketCount: ticketPurchases.reduce((total, purchase) => total + Math.max(1, purchase.ticketCount || 1), 0),
        chronicBrandsPromotionUrl:
          comp?.chronicBrandsPromotionUrl || process.env.CHRONIC_BRANDS_TICKET_URL || "https://chronicbrandsusa.com/",
      };
    }));
    res.json(enriched);
  });

  app.get("/api/contestants/me/stage-submissions", firebaseAuth, async (req, res) => {
    try {
      const competitionId = Number(req.query.competitionId);
      if (!Number.isInteger(competitionId)) return res.status(400).json({ message: "competitionId is required" });
      const profile = await storage.getTalentProfileByUserId(req.firebaseUser!.uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      const contestant = await storage.getContestant(competitionId, profile.id);
      if (!contestant) return res.status(404).json({ message: "You are not entered in this competition" });
      const competition = await storage.getCompetition(competitionId);
      if (!competition) return res.status(404).json({ message: "Competition not found" });
      const submissions = await firestoreStageSubmissions.getByContestant(competitionId, contestant.id);
      res.json({ competition, contestantId: contestant.id, stages: competition.stages || [], submissions });
    } catch (error: any) {
      console.error("Stage submissions lookup error:", error);
      res.status(500).json({ message: "Failed to load stage submissions" });
    }
  });

  app.delete("/api/contestants/me/stage-submissions/:competitionId/:stageId", firebaseAuth, async (req, res) => {
    try {
      const competitionId = Number(req.params.competitionId);
      const profile = await storage.getTalentProfileByUserId(req.firebaseUser!.uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      const contestant = await storage.getContestant(competitionId, profile.id);
      if (!contestant) return res.status(404).json({ message: "Contestant entry not found" });
      await firestoreStageSubmissions.delete(competitionId, req.params.stageId, contestant.id);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Stage submission delete error:", error);
      res.status(500).json({ message: "Failed to remove stage submission" });
    }
  });


  app.get("/api/host/competitions", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const now = Date.now();
    const competitions = (await storage.getCompetitionsByCreator(uid)).map((competition) => ({
      ...competition,
      status: getEffectiveCompetitionStatus(competition, now),
    }));
    res.json(competitions);
  });

  app.get("/api/analytics/my-dashboard", firebaseAuth, async (req, res) => {
    const { uid, level } = req.firebaseUser!;
    if (level !== 2 && level !== 3) {
      return res.status(403).json({ message: "Analytics are not available for this account" });
    }

    try {
      const analytics = await getOwnerAnalytics(uid, level === 3 ? "host" : "talent");
      res.json(analytics);
    } catch (error: any) {
      console.error("[OwnerAnalytics] Failed to load dashboard data:", error);
      res.status(500).json({ message: "Unable to load analytics right now" });
    }
  });

  app.get("/api/host/stats", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    await getOrCreateUserReferralCode(uid, "host");
    const competitions = await storage.getCompetitionsByCreator(uid);
    let totalContestants = 0;
    let totalVotes = 0;
    let freeVotes = 0;
    let paidVotes = 0;
    let pendingApplications = 0;

    for (const comp of competitions) {
      const allContestants = await storage.getContestantsByCompetition(comp.id);
      totalContestants += allContestants.length;
      const split = await firestoreVotes.getVoteSplitByCompetition(comp.id);
      for (const c of allContestants) {
        totalVotes += c.voteCount;
        freeVotes += split.get(c.id)?.free || 0;
        paidVotes += split.get(c.id)?.paid || 0;
      }
      const allContestantsRaw = await storage.getAllContestants();
      const pending = allContestantsRaw.filter(
        c => c.competitionId === comp.id && c.applicationStatus === "pending"
      );
      pendingApplications += pending.length;
    }

    res.json({
      totalCompetitions: competitions.length,
      totalContestants,
      totalVotes,
      freeVotes,
      paidVotes,
      pendingApplications,
    });
  });

  app.get("/api/host/contestants", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const competitions = await storage.getCompetitionsByCreator(uid);
    const compIds = new Set(competitions.map(c => c.id));
    const allContestants = await storage.getAllContestants();
    const hostContestants = allContestants.filter(c => compIds.has(c.competitionId));
    res.json(hostContestants);
  });

  app.get("/api/host/competitions/:id/contestants", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const comp = await storage.getCompetition(id);
    if (!comp || comp.createdBy !== uid) {
      return res.status(403).json({ message: "Not your competition" });
    }

    const allContestants = await storage.getAllContestants();
    const compContestants = allContestants.filter(c => c.competitionId === id);
    res.json(compContestants);
  });

  app.patch("/api/host/contestants/:id/status", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid contestant ID" });

    const { status } = req.body;
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const allContestants = await storage.getAllContestants();
    const contestant = allContestants.find(c => c.id === id);
    if (!contestant) return res.status(404).json({ message: "Contestant not found" });

    const comp = await storage.getCompetition(contestant.competitionId);
    if (!comp || comp.createdBy !== uid) {
      return res.status(403).json({ message: "Not your competition" });
    }

    const updated = await storage.updateContestantStatus(id, status);

    if (status === "approved" && updated) {
      try {
        const profile = await storage.getTalentProfile(updated.talentProfileId);
        if (profile && comp) {
          const talentName = (profile.stageName || profile.displayName).replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
          await Promise.all([
            createContestantDriveFolders(comp.title, talentName),
            createContestantVimeoFolder(comp.title, talentName),
          ]);
          Promise.all([
            syncContestantToChronicTV(comp.title, talentName, profile.bio || null),
            getChronicTVContestantVimeoFolder(comp.title, talentName),
          ]).catch((err: any) => console.error("ChronicTV contestant sync error (non-blocking):", err.message));

          // Send approval email to the talent (non-blocking)
          if (await isEmailConfigured() && profile.email) {
            const siteUrl = process.env.SITE_URL || "https://cbpublishing.live";
            sendApplicationApproved({
              to: profile.email,
              talentName: profile.stageName || profile.displayName,
              competitionName: comp.title,
              siteUrl,
            }).catch((e: any) => console.error("Application approved email error (non-blocking):", e.message));
          }
        }
      } catch (folderErr: any) {
        console.error("Auto-create contestant folders error (non-blocking):", folderErr.message);
      }
    }

    res.json(updated);
  });

  app.patch("/api/host/contestants/:id/stage-result", firebaseAuth, requireHost, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { stageId, result } = req.body;
      if (isNaN(id) || typeof stageId !== "string") return res.status(400).json({ message: "Contestant and stage are required" });
      if (!["active", "eliminated", "finalist", "winner"].includes(result)) return res.status(400).json({ message: "Invalid stage result" });
      const contestant = await firestoreContestants.getById(id);
      if (!contestant) return res.status(404).json({ message: "Contestant not found" });
      const comp = await storage.getCompetition(contestant.competitionId);
      if (!comp || comp.createdBy !== req.firebaseUser!.uid) return res.status(403).json({ message: "Not your competition" });
      const stage = getCompetitionStage(comp, stageId);
      if (!stage) return res.status(404).json({ message: "Stage not found" });
      const stageResults = { ...(contestant.stageResults || {}), [stageId]: result };
      const updated = await storage.updateContestant(id, { stageResults });
      res.json(updated);
    } catch (error: any) {
      console.error("Stage result update error:", error);
      res.status(500).json({ message: "Failed to update stage result" });
    }
  });

  app.patch("/api/host/competitions/:id", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const comp = await storage.getCompetition(id);
    if (!comp || comp.createdBy !== uid) {
      return res.status(403).json({ message: "Not your competition" });
    }

    const updateData = { ...req.body };
    if (updateData.chronicBrandsPromotionEnabled !== undefined && typeof updateData.chronicBrandsPromotionEnabled !== "boolean") {
      return res.status(400).json({ message: "chronicBrandsPromotionEnabled must be a boolean" });
    }
    if ("promoVideos" in updateData) {
      try { updateData.promoVideos = await withVimeoAccessHashes(normalizePromoVideos(updateData.promoVideos), async (videoId) => (await getVideoById(videoId)).player_embed_url || null); }
      catch (error: any) { return res.status(400).json({ message: error.message }); }
    }
    if ("vimeoFolderUrl" in updateData) {
      if (updateData.vimeoFolderUrl === "" || updateData.vimeoFolderUrl === null) {
        updateData.vimeoFolderUrl = null;
      } else {
        try {
          parseVimeoFolderUri(String(updateData.vimeoFolderUrl));
          updateData.vimeoFolderUrl = String(updateData.vimeoFolderUrl).trim();
        } catch (error: any) {
          return res.status(400).json({ message: error.message || "Invalid Vimeo folder link" });
        }
      }
    }
    if ("chronicBrandsPromotionUrl" in updateData) {
      const rawTicketUrl = updateData.chronicBrandsPromotionUrl;
      if (rawTicketUrl === "" || rawTicketUrl === null) {
        updateData.chronicBrandsPromotionUrl = null;
      } else if (typeof rawTicketUrl !== "string") {
        return res.status(400).json({ message: "Ticket sales link must be a valid HTTP or HTTPS URL" });
      } else {
        const ticketUrl = rawTicketUrl.trim();
        try {
          const parsedTicketUrl = new URL(ticketUrl);
          if (
            (parsedTicketUrl.protocol !== "https:" && parsedTicketUrl.protocol !== "http:") ||
            parsedTicketUrl.username ||
            parsedTicketUrl.password
          ) {
            throw new Error("Invalid ticket sales URL");
          }
          updateData.chronicBrandsPromotionUrl = ticketUrl;
        } catch {
          return res.status(400).json({ message: "Ticket sales link must be a valid HTTP or HTTPS URL" });
        }
      }
    }
    if (updateData.maxImagesPerContestant !== undefined || updateData.maxVideosPerContestant !== undefined) {
      const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
      const globalMaxImages = settingsDoc.exists ? (settingsDoc.data()?.maxImagesPerContestant ?? 10) : 10;
      const globalMaxVideos = settingsDoc.exists ? (settingsDoc.data()?.maxVideosPerContestant ?? 3) : 3;
      if (updateData.maxImagesPerContestant != null && updateData.maxImagesPerContestant > globalMaxImages) {
        updateData.maxImagesPerContestant = globalMaxImages;
      }
      if (updateData.maxVideosPerContestant != null && updateData.maxVideosPerContestant > globalMaxVideos) {
        updateData.maxVideosPerContestant = globalMaxVideos;
      }
    }

    const updated = await storage.updateCompetition(id, updateData);
    if (!updated) return res.status(404).json({ message: "Competition not found" });
    res.json(updated);
  });

  app.put("/api/host/competitions/:id/cover", firebaseAuth, requireHost, compCoverUpload.single("cover"), async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp || comp.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }

      if (!req.file) return res.status(400).json({ message: "No file provided" });

      const isVideo = isVideoFile(req.file.originalname);

      if (isVideo) {
        const duration = await getVideoDurationFromBuffer(req.file.buffer);
        if (duration > 30) {
          return res.status(400).json({ message: `Video must be 30 seconds or less. Uploaded video is ${Math.round(duration)} seconds.` });
        }
      }

      const ext = path.extname(req.file.originalname).toLowerCase();
      const storagePath = `covers/${id}-${Date.now()}${ext}`;
      const firebaseUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      const updateData: any = {};
      if (isVideo) {
        updateData.coverVideo = firebaseUrl;
        updateData.coverImage = null;
      } else {
        updateData.coverImage = firebaseUrl;
        updateData.coverVideo = null;
      }

      const updated = await storage.updateCompetition(id, updateData);
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Host cover upload error:", error);
      res.status(500).json({ message: "Failed to upload cover" });
    }
  });

  app.post("/api/host/competitions/:id/cover-vimeo-ticket", firebaseAuth, requireHost, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const id = parseInt(req.params.id);
      const { fileSize } = req.body;
      if (!fileSize) return res.status(400).json({ message: "fileSize is required" });
      const comp = await storage.getCompetition(id);
      if (!comp || comp.createdBy !== uid) return res.status(403).json({ message: "Not your competition" });
      const ticket = await createCompetitionCoverUploadTicket(comp.title, fileSize);
      res.json(ticket);
    } catch (error: any) {
      console.error("Host cover Vimeo ticket error:", error);
      res.status(500).json({ message: "Failed to create upload ticket: " + error.message });
    }
  });

  app.patch("/api/host/competitions/:id/cover-video-url", firebaseAuth, requireHost, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const id = parseInt(req.params.id);
      const { videoUrl } = req.body;
      if (!videoUrl) return res.status(400).json({ message: "videoUrl is required" });
      const comp = await storage.getCompetition(id);
      if (!comp || comp.createdBy !== uid) return res.status(403).json({ message: "Not your competition" });
      // Evict the old cover video URL from cache; pre-warm the new one immediately
      if (comp.coverVideo) invalidateVideoPlayCache(extractVimeoVideoId(comp.coverVideo) ?? "");
      const updated = await storage.updateCompetition(id, { coverVideo: videoUrl, coverImage: null });
      prewarmVideoPlayUrl(videoUrl);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to update cover video" });
    }
  });

  app.delete("/api/host/competitions/:id/cover", firebaseAuth, requireHost, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
      const type = req.query.type;
      if (type !== "image" && type !== "video") {
        return res.status(400).json({ message: "Cover type must be image or video" });
      }

      const comp = await storage.getCompetition(id);
      if (!comp || comp.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }

      const updateData: Record<string, null> = {};
      if (type === "video") {
        updateData.coverVideo = null;
        if (comp.coverVideo) invalidateVideoPlayCache(extractVimeoVideoId(comp.coverVideo) ?? "");
      } else {
        updateData.coverImage = null;
      }
      const updated = await storage.updateCompetition(id, updateData);
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Host cover removal error:", error);
      res.status(500).json({ message: "Failed to remove cover" });
    }
  });

  app.delete("/api/host/competitions/:id", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const comp = await storage.getCompetition(id);
    if (!comp || comp.createdBy !== uid) {
      return res.status(403).json({ message: "Not your competition" });
    }

    await storage.deleteCompetition(id);
    res.json({ message: "Deleted" });
  });

  app.get("/api/host/competitions/:id/report", firebaseAuth, requireHost, async (req, res) => {
    const { uid } = req.firebaseUser!;
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

    const comp = await storage.getCompetition(id);
    if (!comp || comp.createdBy !== uid) {
      return res.status(403).json({ message: "Not your competition" });
    }

    const [contestants, purchases, allSubmissions] = await Promise.all([
      storage.getContestantsByCompetition(id),
      storage.getVotePurchasesByCompetition(id),
      firestoreJoinSubmissions.getAll(),
    ]);

    const totalVotes = contestants.reduce((sum, c) => sum + c.voteCount, 0);
    const [voteSplit, platformDoc] = await Promise.all([
      firestoreVotes.getVoteSplitByCompetition(id),
      getFirestore().collection("platformSettings").doc("global").get(),
    ]);
    const freeVoteMultiplier = Math.max(1, Number(platformDoc.data()?.freeVoteMultiplier) || 60);
    const splitFor = (contestantId: number) => voteSplit.get(contestantId) || { free: 0, paid: 0 };
    const freeVotes = contestants.reduce((sum, c) => sum + splitFor(c.id).free, 0);
    const paidVotes = contestants.reduce((sum, c) => sum + splitFor(c.id).paid, 0);
    const leaderboard = contestants
      .sort((a, b) => b.voteCount - a.voteCount)
      .map((c, i) => ({
        rank: i + 1,
        contestantId: c.id,
        displayName: c.talentProfile.displayName,
        voteCount: c.voteCount,
        freeVotes: splitFor(c.id).free,
        paidVotes: splitFor(c.id).paid,
        paidRevenue: purchases.filter((p) => p.contestantId === c.id).reduce((sum, p) => sum + p.amount, 0),
        votePercentage: totalVotes > 0 ? Math.round((c.voteCount / totalVotes) * 100) : 0,
      }));

    const voteRevenue = purchases.reduce((sum, p) => sum + p.amount, 0);

    const compNominations = allSubmissions.filter(s => s.type === "nomination" && String(s.competitionId) === String(id));
    const nominationRevenue = compNominations.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
    const paidNominations = compNominations.filter(s => s.amountPaid && s.amountPaid > 0).length;
    const nominationHostShare = compNominations.reduce(
      (sum, s) => sum + (
        typeof s.hostShareCents === "number"
          ? s.hostShareCents
          : calculateNominationHostShareCents(s.amountPaid || 0, s.promoCode, comp.nominationHostShareRule)
      ),
      0,
    );
    const nominationPlatformShare = Math.max(0, nominationRevenue - nominationHostShare);

    res.json({
      competition: comp,
      leaderboard,
      totalVotes,
      freeVotes,
      paidVotes,
      freeVoteMultiplier,
      voteRevenue,
      nominationRevenue,
      nominationHostShare,
      nominationPlatformShare,
      totalRevenue: voteRevenue + nominationRevenue,
      totalNominations: compNominations.length,
      paidNominations,
      totalContestants: contestants.length,
      totalPurchases: purchases.length,
    });
  });

  app.post("/api/admin/test-email", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { to, template } = req.body;
      if (!to) return res.status(400).json({ error: "Missing 'to' email address" });

      const siteUrl = process.env.SITE_URL || `${req.protocol}://${req.get("host")}`;
      const results: Record<string, boolean | string> = {};

      // "all" mode — send every email type sequentially so Gmail doesn't throttle
      if (template === "all") {
        const txId = "TEST-" + Date.now();

        // 1. Welcome / Invite
        results["1_welcome_invite"] = await sendInviteEmail({
          to, inviterName: "The Quest Admin", role: "talent", siteUrl,
          nomineeName: "Sample Talent", nominatorName: "The Quest Admin",
          competitionName: "CB Publishing Music 2026",
          defaultPassword: getTemporaryAccountPassword(), accountCreated: true,
          trackDelivery: false,
        });

        // 2. Nomination Congrats (to the nominee)
        results["2_nomination_congrats"] = await sendNominationCongrats({
          to, nomineeName: "Sample Talent", nominatorName: "Jordan Smith",
          competitionName: "CB Publishing Music 2026", siteUrl,
          defaultPassword: getTemporaryAccountPassword(), accountCreated: true,
          endpoint: "/api/admin/test-email",
          trackDelivery: false,
        });

        // 3. Nomination Receipt (for the nominator)
        results["3_nomination_receipt"] = await sendNominationReceipt({
          to, nominatorName: "Jordan Smith", nomineeName: "Sample Talent",
          competitionName: "CB Publishing Music 2026",
          amount: "$25.00", transactionId: txId, isFree: false,
        });

        // 4. Vote Pack Purchase Receipt
        results["4_vote_pack_receipt"] = await sendPurchaseReceipt({
          to, buyerName: "Sample Buyer",
          items: [{ description: "Mega Pack — 50 Votes", amount: "$29.99" }],
          tax: "$2.40", total: "$32.39",
          transactionId: txId + "-V",
          competitionName: "CB Publishing Music 2026",
          contestantName: "Sample Talent",
        });

        // 5. Vote Thank-You
        results["5_vote_thankyou"] = await sendVoteThankYou({
          to, voterName: "Sample Voter", contestantName: "Sample Talent",
          competitionName: "CB Publishing Music 2026",
          voteCount: 1, siteUrl,
        });

        // 6. Application Approved
        results["6_application_approved"] = await sendApplicationApproved({
          to, talentName: "Sample Talent",
          competitionName: "CB Publishing Music 2026", siteUrl,
        });

        const sent = Object.values(results).filter(v => v === true).length;
        return res.json({ success: true, message: `Sent ${sent}/6 email types to ${to}`, results });
      }

      // Individual template modes
      if (template === "welcome") {
        await sendInviteEmail({
          to, inviterName: "The Quest Admin", role: "talent", siteUrl,
          nomineeName: "Sample Talent", nominatorName: "The Quest Admin",
          competitionName: "CB Publishing Music 2026",
          defaultPassword: getTemporaryAccountPassword(), accountCreated: true,
          trackDelivery: false,
        });
      } else if (template === "nomination_congrats") {
        await sendNominationCongrats({
          to, nomineeName: "Sample Talent", nominatorName: "Jordan Smith",
          competitionName: "CB Publishing Music 2026", siteUrl,
          defaultPassword: getTemporaryAccountPassword(), accountCreated: true,
          endpoint: "/api/admin/test-email",
          trackDelivery: false,
        });
      } else if (template === "nomination_receipt") {
        await sendNominationReceipt({
          to, nominatorName: "Jordan Smith", nomineeName: "Sample Talent",
          competitionName: "CB Publishing Music 2026",
          amount: "$25.00", transactionId: "TEST-" + Date.now(),
        });
      } else if (template === "receipt") {
        await sendPurchaseReceipt({
          to, buyerName: "Sample Buyer",
          items: [{ description: "Mega Pack — 50 Votes", amount: "$29.99" }],
          tax: "$2.40", total: "$32.39",
          transactionId: "TEST-" + Date.now(),
          competitionName: "CB Publishing Music 2026", contestantName: "Sample Talent",
        });
      } else if (template === "vote_thankyou") {
        await sendVoteThankYou({
          to, voterName: "Sample Voter", contestantName: "Sample Talent",
          competitionName: "CB Publishing Music 2026", voteCount: 1, siteUrl,
        });
      } else if (template === "application_approved") {
        await sendApplicationApproved({
          to, talentName: "Sample Talent",
          competitionName: "CB Publishing Music 2026", siteUrl,
        });
      } else {
        await sendTestEmail(to);
      }

      const labels: Record<string, string> = {
        welcome: "Welcome/Invite", nomination_congrats: "Nomination Congrats",
        nomination_receipt: "Nomination Receipt", receipt: "Vote Pack Receipt",
        vote_thankyou: "Vote Thank-You", application_approved: "Application Approved",
      };
      res.json({ success: true, message: `${labels[template] || "Generic Test"} email sent to ${to}` });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/admin/email-activity", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const requestedLimit = Number(req.query.limit ?? 100);
      const limit = Number.isFinite(requestedLimit) ? requestedLimit : 100;
      const activity = await firestoreEmailActivity.getRecent(limit);
      res.setHeader("Cache-Control", "no-store");
      res.json({ items: activity });
    } catch (error) {
      console.error("Get email activity error:", error instanceof Error ? error.message : "Unknown error");
      res.status(500).json({ message: "Failed to load email activity" });
    }
  });

  /* ── Gmail OAuth re-auth ──────────────────────────────────────── */
  app.get("/api/admin/gmail-auth-url", firebaseAuth, requireAdmin, (req, res) => {
    try {
      const redirectUri = "https://developers.google.com/oauthplayground";
      const url = getGmailAuthUrl(redirectUri);
      res.json({ url });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/admin/gmail-exchange-code", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { code } = req.body;
      if (!code) return res.status(400).json({ error: "Missing authorization code" });
      // Reject if someone accidentally pastes an auth code as a refresh token
      if (code.trim().startsWith("1//")) {
        return res.status(400).json({ error: "That looks like a refresh token, not an authorization code. Paste the short code you got from the OAuth consent page (starts with 4/)." });
      }
      const redirectUri = "https://developers.google.com/oauthplayground";
      const newToken = await exchangeGmailCode(code.trim(), redirectUri);
      // Apply in-process immediately
      process.env.GMAIL_REFRESH_TOKEN = newToken;
      resetTransporter();
      // Write to temp file so agent can read and persist it automatically
      const fs = await import("fs");
      fs.writeFileSync("/tmp/gmail_refresh_token.txt", newToken, "utf8");
      console.log("✅ GMAIL REFRESH TOKEN EXCHANGED — length:", newToken.length, "prefix:", newToken.substring(0, 10));
      res.json({ success: true, token: newToken, message: "Token saved to server memory. The system will persist it automatically." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/admin/gmail-status", firebaseAuth, requireAdmin, async (_req, res) => {
    const configured = isGmailEmailConfigured();
    let working = false;
    if (configured) {
      try {
        // Attempt a lightweight token fetch to verify the refresh token is still valid
        const { google } = await import("googleapis");
        const clientId = process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID;
        const clientSecret = process.env.GMAIL_CLIENT_SECRET || process.env.GOOGLE_OAUTH_CLIENT_SECRET;
        const refreshToken = process.env.GMAIL_REFRESH_TOKEN!;
        const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, "https://developers.google.com/oauthplayground");
        oauth2Client.setCredentials({ refresh_token: refreshToken });
        const { token } = await oauth2Client.getAccessToken();
        working = !!token;
      } catch {}
    }
    res.json({ configured, working });
  });

  app.get("/api/admin/microsoft-email/status", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      res.json(await getMicrosoftEmailOAuthStatus());
    } catch {
      res.status(500).json({ error: "Could not read Microsoft email connection status." });
    }
  });

  app.post("/api/admin/microsoft-email/connect/start", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const flow = await startMicrosoftEmailDeviceAuthorization({
        clientId: typeof req.body?.clientId === "string" ? req.body.clientId : "",
        tenantId: typeof req.body?.tenantId === "string" ? req.body.tenantId : "",
      });
      res.json(flow);
    } catch (err: any) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not start Microsoft authorization." });
    }
  });

  app.post("/api/admin/microsoft-email/connect/poll", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const flowId = typeof req.body?.flowId === "string" ? req.body.flowId : "";
      res.json(await pollMicrosoftEmailDeviceAuthorization(flowId));
    } catch {
      res.status(500).json({ error: "Could not check Microsoft authorization status." });
    }
  });

  app.post("/api/admin/microsoft-email/test", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const status = await getMicrosoftEmailOAuthStatus();
      if (!status.active) {
        res.status(409).json({ error: "Microsoft 365 must be connected and active before sending this test." });
        return;
      }
      const to = typeof req.body?.to === "string" ? req.body.to.trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        res.status(400).json({ error: "Enter a valid recipient email address." });
        return;
      }
      await sendTestEmail(to);
      res.json({
        success: true,
        message: `Test email sent from ${status.mailboxAddress} to ${to}.`,
      });
    } catch {
      res.status(502).json({ error: "Could not send the Outlook test email. Check the Microsoft mailbox connection and SMTP Authentication." });
    }
  });

  app.post("/api/admin/microsoft-email/verify", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const status = await getMicrosoftEmailOAuthStatus();
      if (!status.active) {
        return res.status(409).json({ error: "Connect the Microsoft mailbox before verifying it." });
      }
      await verifyAccountAccessEmailDelivery();
      res.json({ working: true, mailboxAddress: status.mailboxAddress });
    } catch {
      res.status(502).json({
        error: "Microsoft SMTP verification failed. Check SMTP Authentication and reconnect while signed in as info@cbpublishing.live.",
      });
    }
  });

  app.get("/api/admin/microsoft-email/inbox", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      res.json(await listMicrosoftInboxMessages());
    } catch (error) {
      if (error instanceof MicrosoftMailboxPermissionError) {
        return res.status(409).json({ error: error.message });
      }
      res.status(502).json({ error: "Could not load the Microsoft 365 inbox. Check the mailbox connection and permissions." });
    }
  });

  app.get("/api/admin/microsoft-email/inbox/:id", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      res.json(await getMicrosoftInboxMessage(req.params.id));
    } catch (error) {
      if (error instanceof MicrosoftMailboxPermissionError) {
        return res.status(409).json({ error: error.message });
      }
      if (error instanceof Error && error.message === "Invalid Microsoft message ID.") {
        return res.status(400).json({ error: error.message });
      }
      res.status(502).json({ error: "Could not load this Microsoft 365 message." });
    }
  });

  app.post("/api/admin/microsoft-email/inbox/:id/reply", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const comment = typeof req.body?.comment === "string" ? req.body.comment : "";
      res.json(await replyToMicrosoftInboxMessage(req.params.id, comment));
    } catch (error) {
      if (error instanceof MicrosoftMailboxPermissionError) {
        return res.status(409).json({ error: error.message });
      }
      if (
        error instanceof Error &&
        (error.message === "Invalid Microsoft message ID." || error.message.startsWith("Enter a reply"))
      ) {
        return res.status(400).json({ error: error.message });
      }
      res.status(502).json({ error: "Could not send the reply through Microsoft 365." });
    }
  });

  app.get("/api/admin/microsoft-email/forwarding", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      res.json(await getMicrosoftEmailForwardingStatus());
    } catch {
      res.status(502).json({ error: "Could not load automatic forwarding status." });
    }
  });

  app.put("/api/admin/microsoft-email/forwarding", firebaseAuth, requireAdmin, async (req, res) => {
    if (typeof req.body?.enabled !== "boolean") {
      return res.status(400).json({ error: "Choose whether automatic forwarding should be enabled." });
    }
    try {
      res.json(await setMicrosoftEmailForwardingEnabled(req.body.enabled));
    } catch {
      res.status(502).json({ error: "Could not update automatic forwarding." });
    }
  });

  app.get("/api/admin/contestants", firebaseAuth, requireAdmin, async (_req, res) => {
    const allContestants = await storage.getAllContestants();
    res.json(allContestants);
  });

  app.patch("/api/admin/contestants/:id/status", firebaseAuth, requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid contestant ID" });

    const { status } = req.body;
    if (!["pending", "approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const updated = await storage.updateContestantStatus(id, status);
    if (!updated) return res.status(404).json({ message: "Contestant not found" });

    if (status === "approved") {
      try {
        const profile = await storage.getTalentProfile(updated.talentProfileId);
        const comp = await storage.getCompetition(updated.competitionId);
        if (profile && comp) {
          const talentName = (profile.stageName || profile.displayName).replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
          await Promise.all([
            createContestantDriveFolders(comp.title, talentName),
            createContestantVimeoFolder(comp.title, talentName),
          ]);
          Promise.all([
            syncContestantToChronicTV(comp.title, talentName, profile.bio || null),
            getChronicTVContestantVimeoFolder(comp.title, talentName),
          ]).catch((err: any) => console.error("ChronicTV contestant sync error (non-blocking):", err.message));
        }
      } catch (folderErr: any) {
        console.error("Auto-create contestant folders error (non-blocking):", folderErr.message);
      }
    }

    res.json(updated);
  });

  app.delete("/api/admin/contestants/:id", firebaseAuth, requireHost, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid contestant ID" });

      const allContestants = await storage.getAllContestants();
      const contestant = allContestants.find(c => c.id === id);
      if (!contestant) return res.status(404).json({ message: "Contestant not found" });

      const isAdmin = req.firebaseUser!.level >= 4;
      if (!isAdmin) {
        const comp = await storage.getCompetition(contestant.competitionId);
        if (!comp || comp.createdBy !== req.firebaseUser!.uid) {
          return res.status(403).json({ message: "You can only remove contestants from your own competitions" });
        }
      }

      const deleted = await storage.deleteContestant(id);
      if (!deleted) return res.status(404).json({ message: "Contestant not found" });
      res.json({ message: "Contestant removed successfully" });
    } catch (error: any) {
      console.error("Delete contestant error:", error);
      res.status(500).json({ message: "Failed to remove contestant" });
    }
  });

  app.get("/api/admin/storage", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const [driveUsage, vimeoUsage] = await Promise.all([
        getDriveStorageUsage().catch(err => {
          console.error("Drive storage error:", err.message);
          return { totalFiles: 0, totalSizeBytes: 0, totalSizeMB: 0, folders: [] };
        }),
        getVimeoStorageUsage().catch(err => {
          console.error("Vimeo storage error:", err.message);
          return { usedGB: 0, totalGB: 0, usedPercent: 0, totalVideos: 0, folders: [] };
        }),
      ]);
      res.json({ drive: driveUsage, vimeo: vimeoUsage });
    } catch (error: any) {
      console.error("Storage usage error:", error);
      res.status(500).json({ message: error.message || "Failed to get storage usage" });
    }
  });

  app.get("/api/admin/stats", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const comps = await storage.getCompetitions();
      const profiles = await storage.getAllTalentProfiles();
      const allContestants = await storage.getAllContestants();

      let totalVotes = 0;
      const competitionStats = [];
      for (const comp of comps) {
        const compVotes = await storage.getTotalVotesByCompetition(comp.id);
        totalVotes += compVotes;
        const compContestants = allContestants.filter(c => c.competitionId === comp.id);
        competitionStats.push({
          id: comp.id,
          title: comp.title,
          category: comp.category,
          status: getEffectiveCompetitionStatus(comp),
          totalVotes: compVotes,
          totalContestants: compContestants.length,
          pendingApplications: compContestants.filter(c => c.applicationStatus === "pending").length,
          approvedContestants: compContestants.filter(c => c.applicationStatus === "approved").length,
        });
      }

      const statusCounts: Record<string, number> = {};
      for (const comp of comps) {
        const status = getEffectiveCompetitionStatus(comp);
        statusCounts[status] = (statusCounts[status] || 0) + 1;
      }

      const categoryCounts: Record<string, number> = {};
      for (const comp of comps) {
        categoryCounts[comp.category] = (categoryCounts[comp.category] || 0) + 1;
      }

      res.json({
        totalCompetitions: comps.length,
        totalTalentProfiles: profiles.length,
        totalContestants: allContestants.length,
        totalVotes,
        pendingApplications: allContestants.filter((c) => c.applicationStatus === "pending").length,
        competitionsByStatus: statusCounts,
        competitionsByCategory: categoryCounts,
        competitionStats,
      });
    } catch (error: any) {
      console.error("Admin stats error:", error);
      res.status(500).json({ message: "Failed to get stats" });
    }
  });

  app.get("/api/admin/competitions/:id/report", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const [contestantsData, totalVotes, purchases, allSubmissions] = await Promise.all([
        storage.getContestantsByCompetition(id),
        storage.getTotalVotesByCompetition(id),
        storage.getVotePurchasesByCompetition(id),
        firestoreJoinSubmissions.getAll(),
      ]);

      const voteRevenue = purchases.reduce((sum, p) => sum + p.amount, 0);
      const totalPurchasedVotes = purchases.reduce((sum, p) => sum + p.voteCount, 0);

      const compNominations = allSubmissions.filter(s => s.type === "nomination" && String(s.competitionId) === String(id));
      const nominationRevenue = compNominations.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
      const paidNominations = compNominations.filter(s => s.amountPaid && s.amountPaid > 0).length;
      const nominationHostShare = compNominations.reduce(
        (sum, s) => sum + (
          typeof s.hostShareCents === "number"
            ? s.hostShareCents
            : calculateNominationHostShareCents(s.amountPaid || 0, s.promoCode, comp.nominationHostShareRule)
        ),
        0,
      );
      const nominationPlatformShare = Math.max(0, nominationRevenue - nominationHostShare);

      const leaderboard = contestantsData
        .sort((a, b) => b.voteCount - a.voteCount)
        .map((c, index) => ({
          rank: index + 1,
          contestantId: c.id,
          talentProfileId: c.talentProfileId,
          displayName: c.talentProfile.displayName,
          stageName: c.talentProfile.stageName,
          voteCount: c.voteCount,
          votePercentage: totalVotes > 0 ? Math.round((c.voteCount / totalVotes) * 10000) / 100 : 0,
        }));

      res.json({
        competition: comp,
        totalVotes,
        totalContestants: contestantsData.length,
        voteRevenue,
        nominationRevenue,
        nominationHostShare,
        nominationPlatformShare,
        totalRevenue: voteRevenue + nominationRevenue,
        totalNominations: compNominations.length,
        paidNominations,
        totalPurchasedVotes,
        totalPurchases: purchases.length,
        leaderboard,
      });
    } catch (error: any) {
      console.error("Competition report error:", error);
      res.status(500).json({ message: "Failed to get competition report" });
    }
  });

  app.get("/api/competitions/:id/leaderboard", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const contestantsData = await storage.getContestantsByCompetition(id);
      const totalRawVotes = await storage.getTotalVotesByCompetition(id);
      const totalVotes = contestantsData.reduce((sum, contestant) => sum + contestant.voteCount, 0);

      const leaderboard = contestantsData
        .sort((a, b) => b.voteCount - a.voteCount)
        .map((c, index) => ({
          rank: index + 1,
          contestantId: c.id,
          talentProfileId: c.talentProfileId,
          displayName: c.talentProfile.displayName,
          stageName: c.talentProfile.stageName,
          category: c.talentProfile.category,
          voteCount: c.voteCount,
          votePercentage: totalVotes > 0 ? Math.round((c.voteCount / totalVotes) * 10000) / 100 : 0,
        }));

      res.json({ competitionId: id, totalVotes, totalRawVotes, leaderboard });
    } catch (error: any) {
      console.error("Leaderboard error:", error);
      res.status(500).json({ message: "Failed to get leaderboard" });
    }
  });

  app.get("/api/competitions/:id/stages/:stageId/leaderboard", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const stage = getCompetitionStage(comp, req.params.stageId);
      if (!stage) return res.status(404).json({ message: "Stage not found" });
      const contestants = await storage.getContestantsByCompetition(id);
      const votes = await firestoreVotes.getVotesByCompetition(id, stage.id);
      const leaderboard = contestants.map((contestant) => {
        const contestantVotes = votes.filter((vote) => vote.contestantId === contestant.id);
        const freeVotes = contestantVotes.filter((vote) => !vote.purchaseId).length;
        const paidVotes = contestantVotes.filter((vote) => !!vote.purchaseId).length;
        return {
          contestantId: contestant.id,
          talentProfileId: contestant.talentProfileId,
          displayName: contestant.talentProfile.displayName,
          stageName: contestant.talentProfile.stageName,
          totalVotes: freeVotes + paidVotes,
          freeVotes,
          paidVotes,
        };
      }).sort((a, b) => b.totalVotes - a.totalVotes);
      const totalVotes = leaderboard.reduce((sum, entry) => sum + entry.totalVotes, 0);
      res.json({
        competitionId: id,
        stage,
        totalVotes,
        leaderboard: leaderboard.map((entry, index) => ({
          ...entry,
          rank: index + 1,
          votePercentage: totalVotes ? Math.round((entry.totalVotes / totalVotes) * 10000) / 100 : 0,
        })),
      });
    } catch (error: any) {
      console.error("Stage leaderboard error:", error);
      res.status(500).json({ message: "Failed to get stage leaderboard" });
    }
  });

  app.get("/api/competitions/:id/stages/:stageId/submissions", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const stage = getCompetitionStage(comp, req.params.stageId);
      if (!stage) return res.status(404).json({ message: "Stage not found" });

      const submissions = await firestoreStageSubmissions.getByCompetition(id);
      setPublicCacheHeaders(res, 15);
      res.json(submissions.filter((submission) => submission.stageId === stage.id));
    } catch (error: any) {
      console.error("Stage submissions error:", error);
      res.status(500).json({ message: "Failed to get stage submissions" });
    }
  });

  app.get("/api/admin/users", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const profiles = await storage.getAllTalentProfiles();
      const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
      const enriched = await Promise.all(profiles.map(async (p) => {
        try {
          const fsUser = await getFirestoreUser(p.userId);
          const email = fsUser?.email || null;
          const level = fsUser?.level;
          if (level && roleMap[level] && roleMap[level] !== p.role) {
            await storage.updateTalentProfile(p.userId, { role: roleMap[level] as any });
            return { ...p, role: roleMap[level], email };
          }
          return { ...p, email };
        } catch (_) {}
        return { ...p, email: null };
      }));
      // Accounts with no talent profile yet (for example a fresh invitee) would
      // otherwise be invisible here, so list them too.
      const profiledUids = new Set(profiles.map((p) => p.userId));
      const accountsWithoutProfile = (await getAllFirestoreUsers())
        .filter((account) => account.uid && !profiledUids.has(account.uid))
        .map((account, index) => ({
          id: -(index + 1),
          userId: account.uid,
          displayName: (account as any).displayName || account.email || "Unnamed account",
          stageName: null,
          bio: null,
          category: null,
          imageUrls: null,
          role: roleMap[account.level as number] || "viewer",
          email: account.email || null,
          competitionVideoUris: null,
          profileMissing: true,
        }));
      res.json([...enriched, ...accountsWithoutProfile]);
    } catch (error: any) {
      console.error("Get users error:", error);
      res.status(500).json({ message: "Failed to get users" });
    }
  });

  app.get("/api/admin/hosts", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
      const allProfiles = await storage.getAllTalentProfiles();
      await Promise.all(allProfiles.map(async (p) => {
        try {
          const fsUser = await getFirestoreUser(p.userId);
          const level = fsUser?.level;
          if (level && roleMap[level] && roleMap[level] !== p.role) {
            await storage.updateTalentProfile(p.userId, { role: roleMap[level] as any });
          }
        } catch (_) {}
      }));
      const hostProfiles = await storage.getHostProfiles();
      const allComps = await storage.getCompetitions();
      const hosts = await Promise.all(hostProfiles.map(async (h) => {
        const hostComps = allComps.filter(c => c.createdBy === h.userId);
        const fsUser = await getFirestoreUser(h.userId);
        const referral = await getOrCreateUserReferralCode(h.userId, "host");
        return {
          ...h,
          email: fsUser?.email || null,
          profileImageUrl: fsUser?.profileImageUrl || (h as any).imageUrls?.[0] || null,
          socialLinks: fsUser?.socialLinks || (h as any).socialLinks || null,
          competitionCount: hostComps.length,
          activeCompetitions: hostComps.filter(c => c.status === "active" || c.status === "voting").length,
          referralCode: referral?.code || null,
        };
      }));
      res.json(hosts);
    } catch (error: any) {
      console.error("Get hosts error:", error);
      res.status(500).json({ message: "Failed to get hosts" });
    }
  });

  app.get("/api/admin/hosts/:uid/competitions", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { uid } = req.params;
      const comps = await storage.getCompetitionsByCreator(uid);
      const result = [];
      for (const comp of comps) {
        const contestants = await storage.getContestantsByCompetition(comp.id);
        result.push({
          ...comp,
          contestants: contestants.map(c => ({
            id: c.id,
            talentProfileId: c.talentProfileId,
            applicationStatus: c.applicationStatus,
            displayName: c.talentProfile.displayName,
            stageName: c.talentProfile.stageName,
            category: c.talentProfile.category,
            imageUrls: c.talentProfile.imageUrls,
            imageBackupUrls: (c.talentProfile as any).imageBackupUrls || [],
            voteCount: c.voteCount,
          })),
        });
      }
      res.json(result);
    } catch (error: any) {
      console.error("Get host competitions error:", error);
      res.status(500).json({ message: "Failed to get host competitions" });
    }
  });

  app.patch("/api/admin/competitions/:id/assign-host", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
      const { hostUid } = req.body;
      if (!hostUid) return res.status(400).json({ message: "hostUid is required" });
      const assignedHost = await storage.getTalentProfileByUserId(hostUid);
      if (!assignedHost || assignedHost.role !== "host") {
        return res.status(400).json({ message: "Selected promoter is not an eligible host" });
      }
      const updated = await storage.updateCompetition(id, { createdBy: hostUid });
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Assign host error:", error);
      res.status(500).json({ message: "Failed to assign host" });
    }
  });

  app.put("/api/admin/competitions/:id/cover", firebaseAuth, requireAdmin, compCoverUpload.single("cover"), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      if (!req.file) return res.status(400).json({ message: "No file provided" });

      const isVideo = isVideoFile(req.file.originalname);

      if (isVideo) {
        const duration = await getVideoDurationFromBuffer(req.file.buffer);
        if (duration > 30) {
          return res.status(400).json({ message: `Video must be 30 seconds or less. Uploaded video is ${Math.round(duration)} seconds.` });
        }
      }

      const ext = path.extname(req.file.originalname).toLowerCase();
      const storagePath = `covers/${id}-${Date.now()}${ext}`;
      const firebaseUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      const updateData: any = {};
      if (isVideo) {
        updateData.coverVideo = firebaseUrl;
        updateData.coverImage = null;
      } else {
        updateData.coverImage = firebaseUrl;
        updateData.coverVideo = null;
      }

      const updated = await storage.updateCompetition(id, updateData);
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Cover upload error:", error);
      res.status(500).json({ message: "Failed to upload cover" });
    }
  });

  app.post("/api/admin/competitions/:id/cover-vimeo-ticket", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { fileSize } = req.body;
      if (!fileSize) return res.status(400).json({ message: "fileSize is required" });
      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const ticket = await createCompetitionCoverUploadTicket(comp.title, fileSize);
      res.json(ticket);
    } catch (error: any) {
      console.error("Admin cover Vimeo ticket error:", error);
      res.status(500).json({ message: "Failed to create upload ticket: " + error.message });
    }
  });

  app.patch("/api/admin/competitions/:id/cover-video-url", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { videoUrl } = req.body;
      if (!videoUrl) return res.status(400).json({ message: "videoUrl is required" });
      const existing = await storage.getCompetition(id);
      if (existing?.coverVideo) invalidateVideoPlayCache(extractVimeoVideoId(existing.coverVideo) ?? "");
      const updated = await storage.updateCompetition(id, { coverVideo: videoUrl, coverImage: null });
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      prewarmVideoPlayUrl(videoUrl);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to update cover video" });
    }
  });

  app.delete("/api/admin/competitions/:id/cover", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });
      const { type } = req.query;
      const updateData: any = {};
      if (type === "video") {
        updateData.coverVideo = null;
        // Evict the deleted video from cache immediately
        const existing = await storage.getCompetition(id);
        if (existing?.coverVideo) invalidateVideoPlayCache(extractVimeoVideoId(existing.coverVideo) ?? "");
      } else {
        updateData.coverImage = null;
      }
      const updated = await storage.updateCompetition(id, updateData);
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Cover delete error:", error);
      res.status(500).json({ message: "Failed to remove cover" });
    }
  });

  async function deleteAccountData(uid: string) {
    const profile = await storage.getTalentProfileByUserId(uid);
    if (profile) {
      const contestantEntries = await storage.getContestantsByTalent(profile.id);
      for (const entry of contestantEntries) {
        await storage.deleteContestant(entry.id);
      }
    }

    await storage.deleteTalentProfileByUserId(uid);

    try {
      await getFirestore().collection("users").doc(uid).delete();
    } catch (e) {}

    try {
      await deleteFirebaseUser(uid);
    } catch (e) {}
  }

  app.delete("/api/admin/users/:uid", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      await deleteAccountData(req.params.uid);
      res.json({ message: "User fully deleted" });
    } catch (error: any) {
      console.error("Delete user error:", error);
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  // Self-service account deletion (required by the App Store and Google Play).
  // Viewer and artist accounts are removed immediately after a recent sign-in.
  // Host and admin accounts hold event and payout records, so they are reviewed.
  app.delete("/api/account", firebaseAuth, async (req, res) => {
    try {
      if (req.body?.confirm !== "DELETE") {
        return res.status(400).json({ message: "Type DELETE to confirm." });
      }
      const level = req.firebaseUser!.level;
      if (level >= 3) {
        return res.status(403).json({
          code: "review-required",
          message: "Host and admin accounts have event and payout records, so deletion is reviewed. Email support to request it.",
        });
      }
      const token = String(req.headers.authorization || "").slice("Bearer ".length);
      const decoded = await verifyFirebaseToken(token);
      const signedInAt = Number((decoded as { auth_time?: number }).auth_time) * 1000;
      if (!signedInAt || Date.now() - signedInAt > 5 * 60_000) {
        return res.status(401).json({ code: "recent-login-required", message: "Please confirm your password to delete your account." });
      }
      await deleteAccountData(req.firebaseUser!.uid);
      res.json({ message: "Account deleted" });
    } catch (error) {
      console.error("Account deletion error:", error);
      res.status(500).json({ message: "We couldn't delete your account. Please try again or contact support." });
    }
  });

  app.patch("/api/admin/users/:uid/level", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { uid } = req.params;
      const { level } = req.body;
      if (![1, 2, 3, 4].includes(level)) {
        return res.status(400).json({ message: "Level must be 1, 2, 3, or 4" });
      }

      await setUserLevel(uid, level);
      await updateFirestoreUser(uid, { level });

      const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
      await storage.updateTalentProfile(uid, { role: roleMap[level] as any });
      if (level >= 3) {
        await getOrCreateUserReferralCode(uid, level === 4 ? "admin" : "host");
      }

      res.json({ message: "User level updated", uid, level });
    } catch (error: any) {
      console.error("Update user level error:", error);
      res.status(500).json({ message: "Failed to update user level" });
    }
  });

  app.patch("/api/admin/users/:uid/profile", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { uid } = req.params;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const { displayName, stageName, bio, category, location, email } = req.body;
      if (displayName !== undefined && !String(displayName).trim()) {
        return res.status(400).json({ message: "Display name is required" });
      }
      if (email !== undefined && !String(email).trim()) {
        return res.status(400).json({ message: "Email is required" });
      }

      const firebaseUpdate: Record<string, string> = {};
      if (displayName !== undefined) firebaseUpdate.displayName = String(displayName).trim();
      if (email !== undefined) firebaseUpdate.email = String(email).trim().toLowerCase();
      if (Object.keys(firebaseUpdate).length > 0) {
        await getFirebaseAuth().updateUser(uid, firebaseUpdate);
      }

      const firestoreUpdate: Record<string, any> = {};
      if (displayName !== undefined) firestoreUpdate.displayName = String(displayName).trim();
      if (email !== undefined) firestoreUpdate.email = String(email).trim().toLowerCase();
      if (stageName !== undefined) firestoreUpdate.stageName = stageName ? String(stageName).trim() : null;
      if (Object.keys(firestoreUpdate).length > 0) {
        await updateFirestoreUser(uid, firestoreUpdate);
      }

      const profileUpdate: Record<string, any> = {};
      if (displayName !== undefined) profileUpdate.displayName = String(displayName).trim();
      if (stageName !== undefined) profileUpdate.stageName = stageName ? String(stageName).trim() : null;
      if (bio !== undefined) profileUpdate.bio = bio ? String(bio).trim() : null;
      if (category !== undefined) profileUpdate.category = category ? String(category).trim() : null;
      if (location !== undefined) profileUpdate.location = location ? String(location).trim() : null;
      if (Object.keys(profileUpdate).length > 0) {
        await storage.updateTalentProfile(uid, profileUpdate);
      }

      const updatedProfile = await storage.getTalentProfileByUserId(uid);
      const updatedUser = await getFirestoreUser(uid);
      res.json({
        ...updatedProfile,
        email: updatedUser?.email || null,
        profileImageUrl: updatedUser?.profileImageUrl || updatedProfile?.imageUrls?.[0] || null,
      });
    } catch (error: any) {
      console.error("Admin host profile update error:", error);
      res.status(500).json({ message: error.message || "Failed to update profile" });
    }
  });

  app.post(["/api/admin/users/:uid/reset-password", "/api/host/users/:uid/reset-password"], firebaseAuth, requireTalentManagerByUid, async (req, res) => {
    try {
      const { uid } = req.params;
      const scope = req.talentScope!;
      await recordAccessAudit({
        action: req.body?.sendEmail === true ? "reset-password-email" : "reset-password",
        actorUid: req.firebaseUser!.uid, actorLevel: req.firebaseUser!.level, targetUid: uid,
        competitionIds: scope.isAdmin ? [] : Array.from(scope.competitionIds || []),
      });
      const result = await resetAdminAccount({
        uid, adminUid: req.firebaseUser!.uid, sendEmail: req.body?.sendEmail === true,
        siteUrl: process.env.SITE_URL || `${req.protocol}://${req.get("host")}`,
      }, {
        getUser: getFirestoreUser,
        setPassword: (targetUid, password) => getFirebaseAuth().updateUser(targetUid, { password }),
        revokeSessions: (targetUid) => getFirebaseAuth().revokeRefreshTokens(targetUid),
        recordReset: updateFirestoreUser,
        sendEmail: sendAccountAccessEmail,
      });
      res.set("Cache-Control", "no-store").json(result);
    } catch (error: any) {
      console.error("Admin password reset error:", error);
      res.status(error.status === 404 ? 404 : 500).json({ message: error.message || "Failed to reset password" });
    }
  });

  app.get(["/api/admin/users/:uid/access-status", "/api/host/users/:uid/access-status"], firebaseAuth, requireTalentManagerByUid, async (req, res) => {
    try {
      const { uid } = req.params;
      const scope = req.talentScope!;
      if (!scope.isAdmin) {
        await recordAccessAudit({
          action: "view-access-status", actorUid: req.firebaseUser!.uid, actorLevel: req.firebaseUser!.level,
          targetUid: uid, competitionIds: Array.from(scope.competitionIds || []),
        });
      }
      const [firestoreUser, firebaseUser] = await Promise.all([
        getFirestoreUser(uid),
        getFirebaseAuth().getUser(uid),
      ]);
      if (!firestoreUser) return res.status(404).json({ message: "User not found" });

      const resetAt = firestoreUser.adminPasswordResetAt || null;
      const lastSignInAt = firebaseUser.metadata.lastSignInTime || null;
      const signedInSinceReset = !!(
        resetAt
        && lastSignInAt
        && Date.parse(lastSignInAt) >= Date.parse(resetAt)
      );

      const tokensValidAfter = firebaseUser.tokensValidAfterTime || null;
      // The reset revokes sessions just before recording resetAt; a later revocation means the
      // account's own password changed, so the stored reset password is no longer valid.
      const passwordChangedSinceReset = !!(
        resetAt && tokensValidAfter && Date.parse(tokensValidAfter) > Date.parse(resetAt) + 60_000
      );

      res.set("Cache-Control", "no-store").json({
        resetAt,
        lastSignInAt,
        signedInSinceReset,
        passwordChangedSinceReset,
        lastResetTemporaryPassword: resetAt ? getTemporaryAccountPassword() : null,
      });
    } catch (error: any) {
      console.error("Admin access status error:", error);
      res.status(500).json({ message: error.message || "Failed to get account access status" });
    }
  });

  app.post("/api/admin/users/create", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { email, password, displayName, level, stageName, socialLinks } = req.body;
      if (!email || !password || !displayName) {
        return res.status(400).json({ message: "Email, password, and display name are required" });
      }
      if (![1, 2, 3].includes(level)) {
        return res.status(400).json({ message: "Level must be 1, 2, or 3" });
      }

      const firebaseUser = await createFirebaseUser(email, password, displayName);
      await setUserLevel(firebaseUser.uid, level);

      await createFirestoreUser({
        uid: firebaseUser.uid,
        email,
        displayName,
        level,
        stageName: stageName || undefined,
        socialLinks: socialLinks || undefined,
      });

      const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
      await storage.createTalentProfile({
        userId: firebaseUser.uid,
        displayName,
        stageName: stageName || null,
        bio: null,
        category: null,
        location: null,
        imageUrls: [],
        videoUrls: [],
        socialLinks: socialLinks ? JSON.stringify(socialLinks) : null,
        role: roleMap[level],
      });
      if (level >= 3) {
        await getOrCreateUserReferralCode(firebaseUser.uid, "host");
      }

      res.status(201).json({
        uid: firebaseUser.uid,
        email,
        displayName,
        level,
      });
    } catch (error: any) {
      if (error.code === "auth/email-already-exists") {
        // Firebase already has this user — look them up and create the app profile if missing
        try {
          const { email, password, displayName, level, stageName, socialLinks } = req.body;
          const existingFbUser = await getFirebaseAuth().getUserByEmail(email);
          const existingProfile = await storage.getTalentProfileByUserId(existingFbUser.uid);
          if (existingProfile) {
            return res.status(400).json({ message: "This user already has a profile in the system" });
          }
          // Update Firebase password and display name to what admin specified
          await getFirebaseAuth().updateUser(existingFbUser.uid, { password, displayName });
          await setUserLevel(existingFbUser.uid, level);
          await createFirestoreUser({
            uid: existingFbUser.uid,
            email,
            displayName,
            level,
            ...(stageName ? { stageName } : {}),
            ...(socialLinks ? { socialLinks } : {}),
          });
          const roleMap: Record<number, string> = { 1: "viewer", 2: "talent", 3: "host", 4: "admin" };
          await storage.createTalentProfile({
            userId: existingFbUser.uid,
            displayName,
            stageName: stageName || null,
            bio: null,
            category: null,
            location: null,
            imageUrls: [],
            videoUrls: [],
            socialLinks: socialLinks ? JSON.stringify(socialLinks) : null,
            role: roleMap[level],
          });
          if (level >= 3) {
            await getOrCreateUserReferralCode(existingFbUser.uid, "host");
          }
          return res.status(201).json({ uid: existingFbUser.uid, email, displayName, level });
        } catch (recoveryErr: any) {
          console.error("Admin create user recovery error:", recoveryErr);
          return res.status(500).json({ message: "Failed to recover existing Firebase account" });
        }
      }
      console.error("Admin create user error:", error);
      res.status(500).json({ message: "Failed to create user" });
    }
  });

  app.post("/api/invitations", firebaseAuth, requireTalent, async (req, res) => {
    try {
      const { email, name, phone, targetLevel, message, competitionId, suggestedCategory, suggestedEventName, mediaUrl, password } = req.body;
      if (!email || !name || !targetLevel) {
        return res.status(400).json({ message: "Email, name, and target level are required" });
      }

      const senderLevel = req.firebaseUser!.level;
      if (targetLevel > senderLevel) {
        return res.status(403).json({ message: "You can only invite users at your level or below" });
      }
      if (targetLevel < 1) {
        return res.status(400).json({ message: "Invalid target level" });
      }
      if (password !== undefined && (typeof password !== "string" || password.length < 6)) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }

      let invitedCompetition = null;
      if (competitionId) {
        invitedCompetition = await storage.getCompetition(Number(competitionId));
        if (!invitedCompetition) {
          return res.status(400).json({ message: "Selected competition does not exist" });
        }
        const canManageCompetition = senderLevel >= 4 || invitedCompetition.createdBy === req.firebaseUser!.uid;
        if (!canManageCompetition) {
          return res.status(403).json({ message: "You cannot invite a host to this competition" });
        }
      }

      if (mediaUrl) {
        try {
          const parsedMediaUrl = new URL(String(mediaUrl));
          if (!["http:", "https:"].includes(parsedMediaUrl.protocol)) throw new Error("Invalid protocol");
        } catch {
          return res.status(400).json({ message: "Media must be a valid HTTP or HTTPS URL" });
        }
      }

      const senderUser = await getFirestoreUser(req.firebaseUser!.uid);
      const invitation = await firestoreInvitations.create({
        invitedBy: req.firebaseUser!.uid,
        invitedByEmail: req.firebaseUser!.email,
        invitedByName: senderUser?.displayName || req.firebaseUser!.email,
        invitedEmail: email,
        invitedName: name,
        invitedPhone: phone || undefined,
        targetLevel,
        message: message || undefined,
        suggestedCategory: suggestedCategory || undefined,
        suggestedEventName: suggestedEventName || undefined,
        competitionId: competitionId ? Number(competitionId) : undefined,
        mediaUrl: mediaUrl || undefined,
      });

      const siteUrl = process.env.SITE_URL || `${req.headers["x-forwarded-proto"] || "https"}://${req.headers.host || ""}`;
      const inviterName = senderUser?.displayName || req.firebaseUser!.email || "Someone";
      const roleName = targetLevel >= 4 ? "admin" : targetLevel >= 3 ? "host" : targetLevel >= 2 ? "talent" : "viewer";

      const DEFAULT_PASSWORD = typeof password === "string" && password.length > 0 ? password : getTemporaryAccountPassword();
      const inviteeEmail = email.toLowerCase().trim();
      const inviteeName = name.trim();
      let accountCreated = false;

      try {
        let existingUser: any = null;
        let firebaseUid: string | null = null;
        try {
          existingUser = await getFirebaseAuth().getUserByEmail(inviteeEmail);
          firebaseUid = existingUser.uid;
        } catch (e: any) {
          if (e.code === "auth/user-not-found") {
            const newUser = await createFirebaseUser(inviteeEmail, DEFAULT_PASSWORD, inviteeName);
            firebaseUid = newUser.uid;
            // Mark the account as created immediately so later profile/role
            // setup failures cannot suppress the credential from the email.
            accountCreated = true;
            await setUserLevel(firebaseUid, targetLevel);
            await createFirestoreUser({
              uid: firebaseUid,
              email: inviteeEmail,
              displayName: inviteeName,
              level: targetLevel,
            });
          } else {
            throw e;
          }
        }

        if (firebaseUid) {
          let existingProfile = await storage.getTalentProfileByUserId(firebaseUid);
          if (!existingProfile && targetLevel >= 2) {
            existingProfile = await storage.createTalentProfile({
              userId: firebaseUid,
              displayName: inviteeName,
              stageName: null,
              email: inviteeEmail,
              bio: null,
              category: null,
              location: null,
              imageUrls: [],
              videoUrls: [],
              socialLinks: null,
              role: targetLevel >= 3 ? "host" : "talent",
            });
          } else if (existingProfile && targetLevel >= 3 && existingProfile.role === "talent") {
            await storage.updateTalentProfile(firebaseUid, { role: "host" });
            await setUserLevel(firebaseUid, targetLevel);
          }

          if (firebaseUid && targetLevel >= 3) {
            await getOrCreateUserReferralCode(firebaseUid, targetLevel >= 4 ? "admin" : "host");
          }

          if (firebaseUid && existingProfile && competitionId && targetLevel === 2) {
            try {
              const comp = await storage.getCompetition(Number(competitionId));
              if (comp) {
                if (comp.category && !existingProfile.category) {
                  await storage.updateTalentProfile(firebaseUid, { category: comp.category });
                }
                const existingContestant = await storage.getContestant(comp.id, existingProfile.id);
                if (!existingContestant) {
                  await storage.createContestant({
                    competitionId: comp.id,
                    talentProfileId: existingProfile.id,
                    applicationStatus: "approved",
                    appliedAt: new Date().toISOString(),
                  });
                  void notifyHostOfCompetitionSignup({
                    competition: comp,
                    contestantName: inviteeName,
                    signupType: "invitation",
                    siteUrl,
                  }).catch((error) => console.warn("[HostNotifications] Invitation alert failed:", error));
                }
              }
            } catch (contestantErr: any) {
              console.error("Auto-add invited contestant error (non-fatal):", contestantErr.message);
            }
          }

          if (invitedCompetition && targetLevel === 3) {
            await storage.updateCompetition(invitedCompetition.id, { createdBy: firebaseUid });
          }
        }
      } catch (autoCreateErr: any) {
        console.error("Auto-create invited user account error (non-fatal):", autoCreateErr.message);
      }

      let emailSent = false;
      if (await isEmailConfigured()) {
        emailSent = await sendInviteEmail({
          to: inviteeEmail,
          inviterName,
          inviteToken: invitation.token,
          role: roleName,
          siteUrl,
          nomineeName: inviteeName,
          nominatorName: inviterName,
          defaultPassword: accountCreated ? DEFAULT_PASSWORD : undefined,
          accountCreated,
          competitionName: invitedCompetition?.title,
          invitationMessage: message || undefined,
          mediaUrl: mediaUrl || invitedCompetition?.coverImage || invitedCompetition?.coverVideo || undefined,
        });
      }

      res.status(201).json({ ...invitation, emailSent, accountCreated });
    } catch (error: any) {
      console.error("Create invitation error:", error);
      res.status(500).json({ message: "Failed to create invitation" });
    }
  });

  app.get("/api/invitations/sent", firebaseAuth, requireTalent, async (req, res) => {
    try {
      const invitations = await firestoreInvitations.getBySender(req.firebaseUser!.uid);
      res.json(invitations);
    } catch (error: any) {
      console.error("Get sent invitations error:", error);
      res.status(500).json({ message: "Failed to get invitations" });
    }
  });

  app.patch("/api/invitations/:id/reminders", firebaseAuth, requireTalent, async (req, res) => {
    try {
      const paused = req.body?.paused;
      if (typeof paused !== "boolean") {
        return res.status(400).json({ message: "paused must be a boolean" });
      }

      const invitation = await firestoreInvitations.getById(req.params.id);
      if (!invitation) return res.status(404).json({ message: "Invitation not found" });
      const isAdmin = req.firebaseUser!.level >= 4;
      if (!isAdmin && invitation.invitedBy !== req.firebaseUser!.uid) {
        return res.status(403).json({ message: "You cannot manage this invitation" });
      }
      if (invitation.targetLevel !== 2) {
        return res.status(400).json({ message: "Daily reminders are only enabled for artist invitations" });
      }

      const relatedInvitations = await firestoreInvitations.getAll();
      const inviteeEmail = invitation.invitedEmail.trim().toLowerCase();
      const sameInvitee = relatedInvitations.filter(
        (item) =>
          item.targetLevel === 2 &&
          item.invitedBy === invitation.invitedBy &&
          item.invitedEmail.trim().toLowerCase() === inviteeEmail,
      );
      await Promise.all(sameInvitee.map((item) => firestoreInvitations.setRemindersPaused(item.id, paused)));
      res.json({ paused, updatedInvitations: sameInvitee.length });
    } catch (error: any) {
      console.error("Update invitation reminders error:", error);
      res.status(500).json({ message: "Failed to update invitation reminders" });
    }
  });

  app.get("/api/artist-profile-reminders/stop", (req, res) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).type("html").send("<!doctype html><html><body><h1>Invalid reminder link</h1></body></html>");
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(`<!doctype html>
      <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Stop artist profile reminders</title>
      <body style="margin:0;background:#111;color:#eee;font:16px system-ui,sans-serif">
        <main style="max-width:520px;margin:12vh auto;padding:32px">
          <h1>Stop artist profile reminders?</h1>
          <p>You can stop these daily reminders. This will not delete your account or profile.</p>
          <form method="post" action="/api/artist-profile-reminders/stop?token=${encodeURIComponent(token)}">
            <button style="min-height:44px;padding:0 18px;background:#f59e0b;color:#111;border:0;border-radius:6px;font-weight:700;cursor:pointer">Stop reminders</button>
          </form>
        </main>
      </body></html>`);
  });

  app.post("/api/artist-profile-reminders/stop", async (req, res) => {
    const token = typeof req.body?.token === "string"
      ? req.body.token
      : typeof req.query.token === "string"
        ? req.query.token
        : "";
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).type("html").send("<!doctype html><html><body><h1>Invalid reminder link</h1></body></html>");
    }
    try {
      const stopped = await firestoreArtistProfileReminders.stopByToken(token);
      if (!stopped) {
        return res.status(404).type("html").send("<!doctype html><html><body><h1>Reminder link not found</h1></body></html>");
      }
      res.setHeader("Cache-Control", "no-store");
      res.type("html").send(`<!doctype html>
        <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Reminders stopped</title>
        <body style="margin:0;background:#111;color:#eee;font:16px system-ui,sans-serif">
          <main style="max-width:520px;margin:12vh auto;padding:32px">
            <h1>Reminders stopped</h1>
            <p>You will no longer receive daily artist profile reminders at this email address.</p>
          </main>
        </body></html>`);
    } catch (error) {
      console.error("Stop artist profile reminders error:", error);
      res.status(500).type("html").send("<!doctype html><html><body><h1>Could not stop reminders</h1><p>Please try again later.</p></body></html>");
    }
  });

  app.get("/api/invitations/all", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const invitations = await firestoreInvitations.getAll();
      res.json(invitations);
    } catch (error: any) {
      console.error("Get all invitations error:", error);
      res.status(500).json({ message: "Failed to get invitations" });
    }
  });

  app.get("/api/invitations/token/:token", async (req, res) => {
    try {
      const invitation = await firestoreInvitations.getByToken(req.params.token);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }
      if (invitation.status !== "pending") {
        return res.status(400).json({ message: `Invitation has already been ${invitation.status}` });
      }
      const competition = invitation.competitionId
        ? await storage.getCompetition(invitation.competitionId)
        : null;
      res.json({
        invitedEmail: invitation.invitedEmail,
        invitedName: invitation.invitedName,
        invitedPhone: invitation.invitedPhone || null,
        targetLevel: invitation.targetLevel,
        invitedByName: invitation.invitedByName,
        message: invitation.message,
        suggestedCategory: invitation.suggestedCategory || null,
        suggestedEventName: invitation.suggestedEventName || null,
        competitionId: invitation.competitionId || null,
        mediaUrl: invitation.mediaUrl || null,
        competition: competition
          ? {
              id: competition.id,
              title: competition.title,
              description: competition.description,
              category: competition.category,
              coverImage: competition.coverImage,
            }
          : null,
      });
    } catch (error: any) {
      console.error("Get invitation by token error:", error);
      res.status(500).json({ message: "Failed to get invitation" });
    }
  });

  app.post("/api/invitations/accept", firebaseAuth, async (req, res) => {
    try {
      const { inviteToken } = req.body || {};
      if (!inviteToken || typeof inviteToken !== "string") {
        return res.status(400).json({ message: "Invitation token is required" });
      }

      const invitation = await firestoreInvitations.getByToken(inviteToken);
      if (!invitation) {
        return res.status(404).json({ message: "Invitation not found" });
      }
      if (invitation.status === "accepted") {
        return res.json({ accepted: true, alreadyAccepted: true });
      }
      if (invitation.status !== "pending") {
        return res.status(400).json({ message: `Invitation has already been ${invitation.status}` });
      }
      if (invitation.invitedEmail.toLowerCase().trim() !== req.firebaseUser!.email.toLowerCase().trim()) {
        return res.status(403).json({ message: "This invitation was sent to a different email address" });
      }

      const updated = await firestoreInvitations.markAccepted(inviteToken, req.firebaseUser!.uid);
      res.json({ accepted: true, invitation: updated });
    } catch (error: any) {
      console.error("Accept invitation error:", error);
      res.status(500).json({ message: "Failed to accept invitation" });
    }
  });

  app.post("/api/invitations/media", firebaseAuth, requireTalent, invitationMediaUpload.single("media"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No image file provided" });

      const ext = path.extname(req.file.originalname).toLowerCase();
      const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const storagePath = `host-invitations/${req.firebaseUser!.uid}/${uniqueName}`;
      const url = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      res.json({ url });
    } catch (error: any) {
      console.error("Host invitation media upload error:", error);
      res.status(500).json({ message: error.message || "Failed to upload image" });
    }
  });

  app.delete("/api/invitations/:id", firebaseAuth, requireTalent, async (req, res) => {
    try {
      await firestoreInvitations.delete(req.params.id);
      res.json({ message: "Invitation deleted" });
    } catch (error: any) {
      console.error("Delete invitation error:", error);
      res.status(500).json({ message: "Failed to delete invitation" });
    }
  });

  app.get("/api/competitions/:id/detail", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const profile = await storage.getTalentProfileByUserId(uid);
      const role = profile?.role;
      if (role !== "admin" && role !== "host") {
        return res.status(403).json({ message: "Admin or host access required" });
      }

      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid competition ID" });

      const comp = await storage.getCompetition(id);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      if (role === "host" && comp.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }

      const allContestantsRaw = await storage.getAllContestants();
      const compContestants = allContestantsRaw.filter(c => c.competitionId === id);
      const [totalVotes, votePurchases] = await Promise.all([
        storage.getTotalVotesByCompetition(id),
        firestoreVotePurchases.getByCompetition(id),
      ]);
      const voteRevenue = votePurchases.reduce((sum, purchase) => sum + (purchase.amount || 0), 0) / 100;

      let creatorRole: string | null = null;
      let creatorProfile: any = null;
      if (comp.createdBy) {
        creatorProfile = await storage.getTalentProfileByUserId(comp.createdBy);
        creatorRole = creatorProfile?.role || null;
      }

      const hostSubs = await firestoreHostSubmissions.getAll();
      const matchingHosts = hostSubs.filter(h =>
        h.eventName?.toLowerCase().includes(comp.title.toLowerCase()) ||
        comp.title.toLowerCase().includes(h.eventName?.toLowerCase() || "")
      );
      type CompetitionHostRow = {
        id: string | number;
        fullName: string;
        email: string;
        organization?: string | null;
        eventName?: string;
        status: string;
        amountPaid?: number;
        isCompetitionOwner?: boolean;
      };
      const competitionHosts: CompetitionHostRow[] = matchingHosts.map((host) => ({
        id: host.id,
        fullName: host.fullName,
        email: host.email,
        organization: host.organization,
        eventName: host.eventName,
        status: host.status,
        amountPaid: host.amountPaid,
        isCompetitionOwner: false,
      }));
      if (creatorProfile?.role === "host") {
        const ownerEmail = String(creatorProfile.email || "").trim().toLowerCase();
        const existingOwnerIndex = ownerEmail
          ? competitionHosts.findIndex((host) => host.email.trim().toLowerCase() === ownerEmail)
          : -1;
        const ownerRow: CompetitionHostRow = {
          id: `owner-${String(creatorProfile.id)}`,
          fullName: String(creatorProfile.displayName || creatorProfile.stageName || "Competition host"),
          email: String(creatorProfile.email || ""),
          eventName: comp.title,
          status: "approved",
          isCompetitionOwner: true,
        };
        if (existingOwnerIndex >= 0) {
          competitionHosts[existingOwnerIndex] = { ...competitionHosts[existingOwnerIndex], ...ownerRow };
        } else {
          competitionHosts.unshift(ownerRow);
        }
      }

      const contestantDetails = [];
      for (const c of compContestants) {
        const voteCount = await storage.getVoteCountForContestantInCompetition(c.id, id);
        contestantDetails.push({
          id: c.id,
          talentProfileId: c.talentProfileId,
          applicationStatus: c.applicationStatus,
          appliedAt: c.appliedAt,
          displayName: c.talentProfile.displayName,
          stageName: (c.talentProfile as any).stageName || null,
          category: c.talentProfile.category,
          imageUrls: c.talentProfile.imageUrls,
          imageBackupUrls: (c.talentProfile as any).imageBackupUrls || [],
          imageCropPositions: (c.talentProfile as any).imageCropPositions || [],
          bio: c.talentProfile.bio,
          email: (c.talentProfile as any).email || null,
          location: (c.talentProfile as any).location || null,
          socialLinks: (c.talentProfile as any).socialLinks || null,
          voteCount,
        });
      }

      res.json({
        competition: comp,
        viewerRole: role,
        totalVotes,
        voteRevenue,
        createdByAdmin: creatorRole === "admin",
        hosts: competitionHosts,
        contestants: contestantDetails,
      });
    } catch (error: any) {
      console.error("Competition detail error:", error);
      res.status(500).json({ message: "Failed to get competition detail" });
    }
  });

  app.get("/api/competitions/:competitionId/contestants/:profileId/media", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const [profile, competition] = await Promise.all([
        storage.getTalentProfile(Number(req.params.profileId)),
        storage.getCompetition(Number(req.params.competitionId)),
      ]);
      if (!Number.isSafeInteger(Number(req.params.profileId)) || !profile) {
        return res.status(404).json({ message: "Contestant profile not found" });
      }
      if (!Number.isSafeInteger(Number(req.params.competitionId)) || !competition) {
        return res.status(404).json({ message: "Competition not found" });
      }

      const viewerProfile = await storage.getTalentProfileByUserId(uid);
      const role = viewerProfile?.role;
      if (role !== "admin" && role !== "host") {
        return res.status(403).json({ message: "Admin or host access required" });
      }
      if (role === "host" && competition.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }

      const entries = await storage.getContestantsByCompetition(competition.id);
      if (!entries.some((entry) => entry.talentProfileId === profile.id)) {
        return res.status(404).json({ message: "Contestant is not part of this competition" });
      }

      const talentName = String(profile.stageName || profile.displayName || "").trim();
      const rawVideos = await getCompetitionScopedTalentVideos(profile, competition, talentName).catch(() => []);
      const vimeoVideos = await Promise.all(rawVideos.map(async (video: any) => ({
        uri: video.uri,
        name: video.name,
        link: video.link,
        embedUrl: video.player_embed_url,
        duration: video.duration,
        thumbnail: await resolveVideoThumbnail(video),
      })));

      res.json({
        profile: {
          displayName: profile.displayName,
          stageName: profile.stageName,
          bio: profile.bio,
          location: profile.location,
          category: profile.category,
          imageUrls: profile.imageUrls || [],
          imageBackupUrls: (profile as any).imageBackupUrls || [],
          imageCropPositions: (profile as any).imageCropPositions || [],
        },
        vimeoVideos,
      });
    } catch (error: any) {
      console.error("Competition contestant media error:", error);
      res.status(500).json({ message: "Failed to load competition contestant media" });
    }
  });

  app.patch("/api/competitions/:id/contestant-image-framing", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const competitionId = Number(req.params.id);
      const profileId = Number(req.body?.profileId);
      const imageIndex = Number(req.body?.imageIndex);
      if (!Number.isSafeInteger(competitionId) || competitionId <= 0) {
        return res.status(400).json({ message: "Invalid competition ID" });
      }
      if (!Number.isSafeInteger(profileId) || profileId <= 0 || !Number.isSafeInteger(imageIndex) || imageIndex < 0) {
        return res.status(400).json({ message: "Invalid contestant photo" });
      }

      const [competition, profile, viewerProfile] = await Promise.all([
        storage.getCompetition(competitionId),
        storage.getTalentProfile(profileId),
        storage.getTalentProfileByUserId(uid),
      ]);
      if (!competition) return res.status(404).json({ message: "Competition not found" });
      if (!profile) return res.status(404).json({ message: "Contestant profile not found" });
      const role = viewerProfile?.role;
      if (role !== "admin" && role !== "host") {
        return res.status(403).json({ message: "Admin or host access required" });
      }
      if (role === "host" && competition.createdBy !== uid) {
        return res.status(403).json({ message: "Not your competition" });
      }
      if (!await storage.getContestant(competitionId, profileId)) {
        return res.status(404).json({ message: "Contestant is not part of this competition" });
      }
      if (imageIndex >= (profile.imageUrls?.length || 0)) {
        return res.status(400).json({ message: "Contestant photo does not exist" });
      }

      const [position] = normalizeImageCropPositions([req.body?.position], 1) || [];
      if (!position) return res.status(400).json({ message: "Invalid image framing position" });

      const profileKey = String(profileId);
      const imageKey = String(imageIndex);
      const contestantImageCropPositions = {
        ...(competition.contestantImageCropPositions || {}),
        [profileKey]: {
          ...(competition.contestantImageCropPositions?.[profileKey] || {}),
          [imageKey]: position,
        },
      };
      const updated = await storage.updateCompetition(competitionId, { contestantImageCropPositions });
      if (!updated) return res.status(404).json({ message: "Competition not found" });
      res.json({ contestantImageCropPositions: updated.contestantImageCropPositions || contestantImageCropPositions });
    } catch (error: any) {
      console.error("Competition contestant framing update error:", error);
      res.status(500).json({ message: "Failed to save competition photo framing" });
    }
  });

  app.get(["/api/admin/users/:profileId/detail", "/api/host/users/:profileId/detail"], firebaseAuth, requireTalentManagerByProfileId, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });

      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const talentName = String((profile as any).stageName || (profile as any).displayName || "").trim();

      // Run DB + Firestore in parallel — Vimeo is on its own separate endpoint
      const [firestoreUser, contestantEntries] = await Promise.all([
        getFirestoreUser(profile.userId),
        storage.getContestantsByTalent(profileId),
      ]);

      // For each contestant entry, run all sub-queries in parallel
      const hostScope = req.talentScope!;
      const visibleEntries = hostScope.isAdmin
        ? contestantEntries
        : contestantEntries.filter((entry) => hostScope.competitionIds!.has(entry.competitionId));
      const votingStats = (
        await Promise.all(
          visibleEntries.map(async (entry) => {
            const [comp, voteCount, totalCompVotes, allContestants] = await Promise.all([
              storage.getCompetition(entry.competitionId),
              storage.getVoteCountForContestantInCompetition(entry.id, entry.competitionId),
              storage.getTotalVotesByCompetition(entry.competitionId),
              storage.getContestantsByCompetition(entry.competitionId),
            ]);
            if (!comp) return null;
            const sorted = [...allContestants].sort((a, b) => b.voteCount - a.voteCount);
            const rank = sorted.findIndex(c => c.id === entry.id) + 1;
            return {
              competitionId: comp.id,
              competitionTitle: comp.title,
              competitionStatus: comp.status,
              applicationStatus: entry.applicationStatus,
              voteCount,
              totalVotes: totalCompVotes,
              votePercentage: totalCompVotes > 0 ? Math.round((voteCount / totalCompVotes) * 10000) / 100 : 0,
              rank: rank > 0 ? rank : null,
              totalContestants: allContestants.length,
            };
          })
        )
      ).filter(Boolean);

      const profileImageUrls = (profile as any).imageUrls || [];
      const driveImages = profileImageUrls.map((url: string, idx: number) => ({
        id: `img-${idx}`,
        name: url.split("/").pop() || `image-${idx}`,
        imageUrl: url,
        thumbnailUrl: url,
      }));

      const vimeoVideos: any[] = []; // loaded separately via /videos endpoint

      const activeStats = votingStats.filter((s: any) => s.competitionStatus === "active" || s.competitionStatus === "voting");
      const pastStats = votingStats.filter((s: any) => s.competitionStatus === "completed");
      const upcomingEvents = votingStats.filter((s: any) => s.competitionStatus === "draft" && s.applicationStatus === "approved");

      res.json({
        scope: hostScope.isAdmin ? "admin" : "host",
        entries: await Promise.all(visibleEntries.map(async (entry) => {
          const entryComp = await storage.getCompetition(entry.competitionId);
          return {
            contestantId: entry.id,
            competitionId: entry.competitionId,
            competitionTitle: entryComp?.title || entry.competitionTitle,
            competitionStatus: entryComp?.status || null,
            applicationStatus: entry.applicationStatus,
          };
        })),
        profile: {
          ...profile,
          email: firestoreUser?.email || null,
          level: firestoreUser?.level || 2,
          ...(await getPrivateContact(profile.userId)),
          socialLinks: (profile as any).socialLinks || firestoreUser?.socialLinks || null,
        },
        activeStats,
        pastStats,
        upcomingEvents,
        driveImages,
        vimeoVideos,
      });
    } catch (error: any) {
      console.error("User detail error:", error);
      res.status(500).json({ message: "Failed to get user detail" });
    }
  });

  app.patch("/api/admin/talent-profiles/:profileId/image-framing", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const profileId = Number(req.params.profileId);
      if (!Number.isSafeInteger(profileId) || profileId <= 0) {
        return res.status(400).json({ message: "Invalid profile ID" });
      }

      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const imageCount = profile.imageUrls?.length || 0;
      if (imageCount === 0) return res.status(400).json({ message: "This profile has no photos to frame" });

      const [position] = normalizeImageCropPositions([req.body?.position], 1) || [];
      if (!position) return res.status(400).json({ message: "Invalid image framing position" });

      const positions = profile.imageCropPositions == null
        ? Array.from({ length: imageCount }, () => ({ ...DEFAULT_TALENT_IMAGE_CROP_POSITION }))
        : normalizeImageCropPositions(profile.imageCropPositions, imageCount);
      if (!positions) {
        return res.status(409).json({ message: "Existing image framing is invalid and could not be preserved" });
      }
      positions[0] = position;
      await storage.updateTalentProfile(profile.userId, { imageCropPositions: positions } as any);

      res.json({ imageCropPositions: positions });
    } catch (error: any) {
      console.error("Admin image framing update error:", error);
      res.status(500).json({ message: "Failed to update image framing" });
    }
  });

  app.post("/api/admin/users/:profileId/images", firebaseAuth, requireAdmin, talentImageUpload.single("image"), async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });
      if (!req.file) return res.status(400).json({ message: "No image provided" });

      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const competitionId = req.body.competitionId ? parseInt(req.body.competitionId) : null;
      const comp = competitionId ? await storage.getCompetition(competitionId) : null;
      if (competitionId && !comp) return res.status(404).json({ message: "Competition not found" });

      const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
      const globalMaxImages = settingsDoc.exists ? (settingsDoc.data()?.maxImagesPerContestant ?? 10) : 10;
      const currentUrls = profile.imageUrls || [];
      if (currentUrls.length >= globalMaxImages) {
        return res.status(400).json({ message: `Upload limit reached. Maximum ${globalMaxImages} images allowed per contestant.` });
      }

      const talentName = (profile.stageName || profile.displayName).replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
      const uniqueName = generateUniqueFilename(req.file.originalname);
      const storagePath = `talent-images/${(comp?.title || "Admin Uploads").replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim()}/${talentName}/${uniqueName}`;
      const firebaseUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      let primaryUrl = firebaseUrl;
      let driveFileId: string | null = null;
      if (comp) {
        try {
          const result = await uploadImageToDrive(
            comp.title,
            talentName,
            req.file.originalname,
            req.file.mimetype,
            req.file.buffer,
          );
          driveFileId = result.id;
          primaryUrl = getDriveImageUrl(result.id);
        } catch (driveErr: any) {
          console.log("Google Drive admin upload skipped, using Firebase Storage:", driveErr.message?.substring(0, 100));
        }
      }

      await getFirestore().collection("imageBackups").add({
        talentProfileId: profile.id,
        userId: profile.userId,
        primaryUrl,
        firebaseUrl,
        storagePath,
        driveFileId,
        competitionId: comp?.id ?? null,
        createdAt: new Date().toISOString(),
      });

      const currentBackupUrls = (profile as any).imageBackupUrls || [];
      const currentCropPositions = Array.from(
        { length: currentUrls.length },
        (_, index) => (profile as any).imageCropPositions?.[index] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION },
      );
      const updated = await storage.updateTalentProfile(profile.userId, {
        imageUrls: [...currentUrls, primaryUrl],
        imageBackupUrls: [...currentBackupUrls, firebaseUrl],
        imageCropPositions: [...currentCropPositions, { ...DEFAULT_TALENT_IMAGE_CROP_POSITION }],
      });

      res.json({
        message: "Image uploaded",
        image: {
          id: `img-${(updated?.imageUrls || currentUrls).length - 1}`,
          name: req.file.originalname,
          imageUrl: primaryUrl,
          thumbnailUrl: driveFileId ? getDriveThumbnailUrl(driveFileId) : firebaseUrl,
          fallbackUrl: firebaseUrl,
        },
      });
    } catch (error: any) {
      console.error("Admin image upload error:", error);
      res.status(500).json({ message: error.message || "Failed to upload image" });
    }
  });

  app.delete("/api/admin/users/:profileId/images/:fileId", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });

      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const currentUrls = profile.imageUrls || [];
      const imageIndex = parseInt(req.params.fileId.replace("img-", ""));
      const imageUrl = currentUrls[imageIndex];
      if (isNaN(imageIndex) || !imageUrl) return res.status(404).json({ message: "Image not found" });

      const backupUrls = (profile as any).imageBackupUrls || [];
      const backupSnapshot = await getFirestore()
        .collection("imageBackups")
        .where("talentProfileId", "==", profileId)
        .get();
      const backupDoc = backupSnapshot.docs.find(doc => doc.data()?.primaryUrl === imageUrl || doc.data()?.firebaseUrl === backupUrls[imageIndex]);
      const backupData = backupDoc?.data();

      if (backupData?.storagePath) await deleteFromFirebaseStorage(backupData.storagePath);
      if (backupData?.driveFileId) {
        try {
          await deleteFile(backupData.driveFileId);
        } catch (driveErr: any) {
          console.warn("Admin Drive image delete skipped:", driveErr.message);
        }
      }
      if (backupDoc) await backupDoc.ref.delete();

      await storage.updateTalentProfile(profile.userId, {
        imageUrls: currentUrls.filter((_: string, i: number) => i !== imageIndex),
        imageBackupUrls: backupUrls.filter((_: string, i: number) => i !== imageIndex),
        imageCropPositions: ((profile as any).imageCropPositions || []).filter((_: unknown, i: number) => i !== imageIndex),
      });

      res.json({ message: "Image removed" });
    } catch (error: any) {
      console.error("Admin image delete error:", error);
      res.status(500).json({ message: "Failed to remove image" });
    }
  });

  // Separate lazy endpoint for Vimeo videos — admins can manage media across all competitions
  app.get(["/api/admin/users/:profileId/videos", "/api/host/users/:profileId/videos"], firebaseAuth, requireTalentManagerByProfileId, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });

      const videoScope = req.talentScope!;
      const [profile, allCompetitions] = await Promise.all([
        storage.getTalentProfile(profileId),
        storage.getCompetitions(),
      ]);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      const knownCompetitions = videoScope.isAdmin
        ? allCompetitions
        : allCompetitions.filter((comp) => videoScope.competitionIds!.has(comp.id));

      const talentName = String((profile as any).stageName || (profile as any).displayName || "").trim();

      const competitions = await Promise.all(
        knownCompetitions.map(comp => Promise.resolve(comp))
      );

      const rawVideos = (
        await Promise.all(
           knownCompetitions.map(async (comp) => {
        const [chronicVideos, legacyVideos] = await Promise.all([
               listTalentVideos(comp.title, talentName, comp.vimeoFolderUrl).catch(() => []),
               listLegacyQuestTalentVideos(comp.title, talentName).catch(() => []),
             ]);
             // The entry's saved video is authoritative; folder name matching alone misses most of them.
             const savedUri = (profile as any).competitionVideoUris?.[String(comp.id)];
             const savedVideoId = typeof savedUri === "string" ? extractVimeoVideoId(savedUri) : null;
             const savedVideo = savedVideoId ? await getVideoById(savedVideoId).catch(() => null) : null;
             const seen = new Set<string>();
             return [...(savedVideo?.uri ? [savedVideo] : []), ...chronicVideos, ...legacyVideos]
               .filter((video) => {
                 if (seen.has(video.uri)) return false;
                 seen.add(video.uri);
                 return true;
               })
               .map(v => ({ ...v, competitionFolder: comp.title }));
           })
        )
      ).flat();

       const vimeoVideos = await Promise.all(rawVideos.map(async (v: any) => ({
         uri: v.uri,
         name: v.name,
         link: v.link,
         embedUrl: v.player_embed_url,
         duration: v.duration,
         thumbnail: await resolveVideoThumbnail(v),
         competitionFolder: v.competitionFolder,
       })));

      res.json({ vimeoVideos });
    } catch (error: any) {
      console.error("User videos error:", error);
      res.status(500).json({ message: "Failed to get videos" });
    }
  });

  app.post("/api/admin/users/:profileId/videos/upload-ticket", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });

      const fileSize = Number(req.body?.fileSize);
      const competitionId = Number(req.body?.competitionId);
      const uploadRequestId = typeof req.body?.uploadRequestId === "string" ? req.body.uploadRequestId : "";
      if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || !Number.isInteger(competitionId) || competitionId <= 0) {
        return res.status(400).json({ message: "A valid file size and competition are required" });
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uploadRequestId)) {
        return res.status(400).json({ message: "A valid upload request ID is required" });
      }
      const titleInput = readOptionalVideoTitle(req.body?.videoTitle);
      if (titleInput.error) return res.status(400).json({ message: titleInput.error });

      const [profile, comp] = await Promise.all([
        storage.getTalentProfile(profileId),
        storage.getCompetition(competitionId),
      ]);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const requestHash = crypto.createHash("sha256").update(JSON.stringify({
        profileId,
        competitionId,
        fileSize,
        videoTitle: titleInput.title || "",
      })).digest("hex");
      const requestDocId = crypto.createHash("sha256").update(`${profileId}:${uploadRequestId}`).digest("hex");
      const requestRef = getFirestore().collection("adminVideoUploadRequests").doc(requestDocId);
      const reservation = await getFirestore().runTransaction(async (tx) => {
        const snapshot = await tx.get(requestRef);
        if (snapshot.exists) {
          const existing = snapshot.data()!;
          if (existing.requestHash !== requestHash) return { state: "conflict" as const };
          if (existing.status === "ready" && existing.ticket) {
            return { state: "ready" as const, ticket: existing.ticket };
          }
          return { state: "processing" as const };
        }
        tx.create(requestRef, {
          requestHash,
          profileId,
          competitionId,
          status: "creating",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        return { state: "reserved" as const };
      });
      if (reservation.state === "conflict") {
        return res.status(409).json({ message: "This upload request ID was already used for different video details." });
      }
      if (reservation.state === "processing") {
        return res.status(409).json({ message: "This video upload is already being prepared. Wait before trying again." });
      }
      if (reservation.state === "ready") return res.json(reservation.ticket);

      try {
      const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
      const globalMaxVideos = settingsDoc.exists ? (settingsDoc.data()?.maxVideosPerContestant ?? 3) : 3;
      const compMaxVideos = comp.maxVideosPerContestant;
      const maxVideos = compMaxVideos != null ? Math.min(compMaxVideos, globalMaxVideos) : globalMaxVideos;
      const talentName = (profile.stageName || profile.displayName).trim();

      const existingVideos = await listTalentVideos(comp.title, talentName, comp.vimeoFolderUrl);
      const hiddenUris: string[] = (profile as any).hiddenVideoUris || [];
      if (existingVideos.filter(v => !hiddenUris.includes(v.uri)).length >= maxVideos) {
        await requestRef.set({ status: "failed", failureMessage: "Upload limit reached", updatedAt: Date.now() }, { merge: true });
        return res.status(400).json({ message: `Upload limit reached. Maximum ${maxVideos} videos allowed per contestant.` });
      }

      const chronicTVTicket = await createChronicTVUploadTicket(
        comp.title,
        talentName,
        talentName,
        titleInput.title,
        fileSize,
        comp.vimeoFolderUrl,
      );

      const ticket = {
        uploadLink: chronicTVTicket.uploadLink,
        videoUri: chronicTVTicket.videoUri,
        completeUri: chronicTVTicket.completeUri,
        chronicTV: null,
        customFolder: null,
      };
      await requestRef.set({
        status: "ready",
        ticket,
        videoUri: chronicTVTicket.videoUri,
        updatedAt: Date.now(),
      }, { merge: true });
      return res.json(ticket);
      } catch (error) {
        await requestRef.set({
          status: "failed",
          failureMessage: error instanceof Error ? error.message.slice(0, 300) : "Ticket creation failed",
          updatedAt: Date.now(),
        }, { merge: true });
        throw error;
      }
    } catch (error: any) {
      console.error("Admin Vimeo upload ticket error:", error);
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: error.message || "Failed to create upload ticket" });
    }
  });

  app.post("/api/admin/users/:profileId/videos/finalize-upload", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const profileId = Number(req.params.profileId);
      const competitionId = Number(req.body?.competitionId);
      const videoUri = typeof req.body?.videoUri === "string" ? req.body.videoUri : "";
      const completeUri = typeof req.body?.completeUri === "string" ? req.body.completeUri : "";
      const uploadRequestId = typeof req.body?.uploadRequestId === "string" ? req.body.uploadRequestId : "";

      if (!Number.isInteger(profileId) || profileId <= 0) {
        return res.status(400).json({ message: "Invalid profile ID" });
      }
      if (!Number.isInteger(competitionId) || competitionId <= 0 || !/^\/videos\/\d+$/.test(videoUri)) {
        return res.status(400).json({ message: "A valid video and competition are required." });
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uploadRequestId)) {
        return res.status(400).json({ message: "A valid upload request ID is required." });
      }
      if (completeUri && !new RegExp(`^/videos/${videoUri.split("/").pop()}/complete$`).test(completeUri)) {
        return res.status(400).json({ message: "Invalid Vimeo completion path." });
      }

      const requestDocId = crypto.createHash("sha256").update(`${profileId}:${uploadRequestId}`).digest("hex");
      const requestRef = getFirestore().collection("adminVideoUploadRequests").doc(requestDocId);
      const requestSnapshot = await requestRef.get();
      const requestData = requestSnapshot.data();
      if (!requestData
        || requestData.profileId !== profileId
        || requestData.competitionId !== competitionId
        || requestData.videoUri !== videoUri
        || requestData.status === "failed") {
        return res.status(409).json({ message: "This upload could not be matched to an active admin upload request." });
      }
      if (requestData.status === "finalized") return res.json({ success: true, idempotentReplay: true });
      if (requestData.status !== "ready") {
        return res.status(409).json({ message: "This video upload is still being prepared." });
      }

      const [profile, competition] = await Promise.all([
        storage.getTalentProfile(profileId),
        storage.getCompetition(competitionId),
      ]);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      if (!competition) return res.status(404).json({ message: "Competition not found" });

      if (completeUri) {
        const response = await fetch(`https://api.vimeo.com${completeUri}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${process.env.VIMEO_ACCESS_TOKEN}`,
            Accept: "application/vnd.vimeo.*+json;version=3.4",
          },
        });
        if (!response.ok) {
          throw new Error(`Vimeo completion failed with status ${response.status}`);
        }
      }

      const existingUris: string[] = profile.videoUrls || [];
      const competitionVideoUris = {
        ...(profile.competitionVideoUris || {}),
        [String(competition.id)]: videoUri,
      };
      const hiddenVideoUris: string[] = (profile as any).hiddenVideoUris || [];
      await storage.updateTalentProfile(profile.userId, {
        videoUrls: Array.from(new Set([...existingUris, videoUri])),
        competitionVideoUris,
        competitionVideoLibraryUris: {
          ...(profile.competitionVideoLibraryUris || {}),
          [String(competition.id)]: Array.from(new Set([
            ...(profile.competitionVideoLibraryUris?.[String(competition.id)] || []),
            ...(profile.competitionVideoUris?.[String(competition.id)] ? [profile.competitionVideoUris[String(competition.id)]] : []),
            videoUri,
          ])),
        },
        hiddenVideoUris: hiddenVideoUris.filter((uri) => uri !== videoUri),
      } as any);
      for (const key of publicResponseCache.keys()) {
        if (key.startsWith("resolve-videos:") || key.startsWith("resolve-profile-videos:")) publicResponseCache.delete(key);
      }
      await requestRef.set({ status: "finalized", updatedAt: Date.now() }, { merge: true });

      prewarmVideoPlayUrl(videoUri);
      return res.json({ success: true });
    } catch (error: any) {
      console.error("Admin Vimeo finalize upload error:", error);
      return res.status(500).json({ message: "Failed to save the uploaded video." });
    }
  });

  app.delete(["/api/admin/users/:profileId/videos/:videoId", "/api/host/users/:profileId/videos/:videoId"], firebaseAuth, requireTalentManagerByProfileId, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });
      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const videoUri = `/videos/${req.params.videoId}`;
      const deleteScope = req.talentScope!;
      if (!deleteScope.isAdmin) {
        const talentName = String((profile as any).stageName || (profile as any).displayName || "").trim();
        const hostComps = (await storage.getCompetitions()).filter((comp) => deleteScope.competitionIds!.has(comp.id));
        const owned = (await Promise.all(hostComps.map(async (comp) => {
          const [a, b] = await Promise.all([
            listTalentVideos(comp.title, talentName, comp.vimeoFolderUrl).catch(() => []),
            listLegacyQuestTalentVideos(comp.title, talentName).catch(() => []),
          ]);
          return [...a, ...b].map((v: any) => v.uri);
        }))).flat();
        if (!owned.includes(videoUri)) {
          return res.status(403).json({ message: "That video does not belong to one of your events" });
        }
      }
      try {
        await deleteVideo(videoUri);
      } catch (vimeoErr: any) {
        console.warn("Admin Vimeo delete failed, hiding locally instead:", vimeoErr.message);
        const hiddenUris: string[] = (profile as any).hiddenVideoUris || [];
        if (!hiddenUris.includes(videoUri)) {
          await storage.updateTalentProfile(profile.userId, {
            hiddenVideoUris: [...hiddenUris, videoUri],
          } as any);
        }
      }

      res.json({ message: "Video deleted" });
    } catch (error: any) {
      console.error("Admin Vimeo delete error:", error);
      res.status(500).json({ message: "Failed to delete video" });
    }
  });

  app.post(["/api/admin/users/:profileId/assign", "/api/host/users/:profileId/assign"], firebaseAuth, requireTalentManagerByProfileId, async (req, res) => {
    try {
      const profileId = parseInt(req.params.profileId);
      if (isNaN(profileId)) return res.status(400).json({ message: "Invalid profile ID" });

      const { competitionId } = req.body;
      if (!competitionId) return res.status(400).json({ message: "competitionId is required" });

      const compId = parseInt(competitionId);
      const profile = await storage.getTalentProfile(profileId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      const comp = await storage.getCompetition(compId);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const assignScope = req.talentScope!;
      if (!assignScope.isAdmin && !assignScope.competitionIds!.has(comp.id)) {
        return res.status(403).json({ message: "You can only assign contestants to your own events" });
      }

      const existing = await storage.getContestant(compId, profileId);
      if (existing) return res.status(400).json({ message: "Already assigned to this competition" });

      if ((profile as any).role === "host" || (profile as any).role === "admin") {
        return res.status(400).json({ message: "Hosts and admins cannot be assigned as contestants." });
      }

      const contestant = await storage.createContestant({
        competitionId: compId,
        talentProfileId: profileId,
        applicationStatus: "approved",
        appliedAt: new Date().toISOString(),
      });

      try {
        const talentName = ((profile as any).stageName || (profile as any).displayName).replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
        await Promise.all([
          createContestantDriveFolders(comp.title, talentName),
          createContestantVimeoFolder(comp.title, talentName),
        ]);
        Promise.all([
          syncContestantToChronicTV(comp.title, talentName, (profile as any).bio || null),
          getChronicTVContestantVimeoFolder(comp.title, talentName),
        ]).catch((err: any) => console.error("ChronicTV contestant sync error (non-blocking):", err.message));
      } catch (folderErr: any) {
        console.error("Auto-create assigned contestant folders error (non-blocking):", folderErr.message);
      }

      res.status(201).json(contestant);
    } catch (error: any) {
      console.error("Assign user error:", error);
      res.status(500).json({ message: "Failed to assign user to competition" });
    }
  });


  app.get("/api/categories", async (_req, res) => {
    try {
      const categories = await getCachedPublicResponse("categories", 5 * 60_000, () => firestoreCategories.getAll());
      setPublicCacheHeaders(res, 60);
      res.json(categories);
    } catch (error: any) {
      console.error("Get categories error:", error);
      res.status(500).json({ message: "Failed to get categories" });
    }
  });

  app.post("/api/admin/categories", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { name, description, imageUrl, videoUrl, order, isActive } = req.body;
      if (!name) return res.status(400).json({ message: "Category name is required" });

      const category = await firestoreCategories.create({
        name,
        description: description || "",
        imageUrl: imageUrl || null,
        videoUrl: videoUrl || null,
        order: order || 0,
        isActive: isActive !== false,
      });
      invalidatePublicResponseCache("categories", "hero-gallery");
      res.status(201).json(category);
    } catch (error: any) {
      console.error("Create category error:", error);
      res.status(500).json({ message: "Failed to create category" });
    }
  });

  app.patch("/api/admin/categories/:id", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const updated = await firestoreCategories.update(id, req.body);
      if (!updated) return res.status(404).json({ message: "Category not found" });
      invalidatePublicResponseCache("categories", "hero-gallery");
      res.json(updated);
    } catch (error: any) {
      console.error("Update category error:", error);
      res.status(500).json({ message: "Failed to update category" });
    }
  });

  app.put("/api/admin/categories/:id/media", firebaseAuth, requireAdmin, liveryUpload.single("file"), async (req, res) => {
    try {
      const { id } = req.params;
      const category = await firestoreCategories.get(id);
      if (!category) return res.status(404).json({ message: "Category not found" });
      if (!req.file) return res.status(400).json({ message: "No file provided" });

      const isVideo = isVideoFile(req.file.originalname);

      const ext = path.extname(req.file.originalname).toLowerCase();
      const storagePath = `categories/${id}-${Date.now()}${ext}`;
      const firebaseUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);

      const updateData: any = {};
      if (isVideo) {
        updateData.videoUrl = firebaseUrl;
        updateData.imageUrl = null;
      } else {
        updateData.imageUrl = firebaseUrl;
        updateData.videoUrl = null;
      }

      const updated = await firestoreCategories.update(id, updateData);
      invalidatePublicResponseCache("categories", "hero-gallery");
      res.json(updated);
    } catch (error: any) {
      console.error("Category media upload error:", error);
      res.status(500).json({ message: "Failed to upload category media" });
    }
  });

  app.post("/api/admin/categories/:id/vimeo-ticket", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { fileSize } = req.body;
      if (!fileSize) return res.status(400).json({ message: "fileSize is required" });
      const category = await firestoreCategories.get(id);
      if (!category) return res.status(404).json({ message: "Category not found" });
      const label = `The Quest - ${category.name || id} Category`;
      const ticket = await createAdminLiveryUploadTicket(label, fileSize);
      res.json(ticket);
    } catch (error: any) {
      console.error("Category Vimeo ticket error:", error);
      res.status(500).json({ message: "Failed to create upload ticket: " + error.message });
    }
  });

  app.patch("/api/admin/categories/:id/video-url", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { videoUrl } = req.body;
      if (!videoUrl) return res.status(400).json({ message: "videoUrl is required" });
      const category = await firestoreCategories.get(id);
      if (!category) return res.status(404).json({ message: "Category not found" });
      const updated = await firestoreCategories.update(id, { videoUrl, imageUrl: null });
      invalidatePublicResponseCache("categories", "hero-gallery");
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to update category video" });
    }
  });

  app.delete("/api/admin/categories/:id", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      await firestoreCategories.delete(id);
      invalidatePublicResponseCache("categories", "hero-gallery");
      res.json({ message: "Category deleted" });
    } catch (error: any) {
      console.error("Delete category error:", error);
      res.status(500).json({ message: "Failed to delete category" });
    }
  });


  app.get("/api/shop/packages", async (_req, res) => {
    try {
      const packages = await firestoreVotePackages.getActive();
      res.json(packages);
    } catch (error: any) {
      console.error("Get vote packages error:", error);
      res.status(500).json({ message: "Failed to get vote packages" });
    }
  });

  app.get("/api/admin/shop/packages", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const packages = await firestoreVotePackages.getAll();
      res.json(packages);
    } catch (error: any) {
      console.error("Get all vote packages error:", error);
      res.status(500).json({ message: "Failed to get vote packages" });
    }
  });

  app.post("/api/admin/shop/packages", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { name, description, voteCount, bonusVotes, price, isActive, order } = req.body;
      if (!name || !voteCount || price === undefined) {
        return res.status(400).json({ message: "name, voteCount, and price are required" });
      }

      const pkg = await firestoreVotePackages.create({
        name,
        description: description || "",
        voteCount,
        bonusVotes: bonusVotes || 0,
        price,
        isActive: isActive !== false,
        order: order || 0,
      });
      res.status(201).json(pkg);
    } catch (error: any) {
      console.error("Create vote package error:", error);
      res.status(500).json({ message: "Failed to create vote package" });
    }
  });

  app.patch("/api/admin/shop/packages/:id", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const updated = await firestoreVotePackages.update(id, req.body);
      if (!updated) return res.status(404).json({ message: "Vote package not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Update vote package error:", error);
      res.status(500).json({ message: "Failed to update vote package" });
    }
  });

  app.delete("/api/admin/shop/packages/:id", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      await firestoreVotePackages.delete(id);
      res.json({ message: "Vote package deleted" });
    } catch (error: any) {
      console.error("Delete vote package error:", error);
      res.status(500).json({ message: "Failed to delete vote package" });
    }
  });


  app.get("/api/settings", async (_req, res) => {
    try {
      const settings = await firestoreSettings.get();
      res.json(settings || {
        siteName: "The Quest",
        siteDescription: "Competition & Voting Platform",
        contactEmail: "admin@thequest.com",
        defaultVoteCost: 0,
        defaultMaxVotesPerDay: 10,
      });
    } catch (error: any) {
      console.error("Get settings error:", error);
      res.status(500).json({ message: "Failed to get settings" });
    }
  });

  app.put("/api/admin/settings", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const updated = await firestoreSettings.update(req.body);
      
      const minVoteCost = req.body.defaultVoteCost;
      if (minVoteCost !== undefined && minVoteCost > 0) {
        const allComps = await firestoreCompetitions.getAll();
        for (const comp of allComps) {
          if ((comp.voteCost ?? 0) < minVoteCost) {
            await firestoreCompetitions.update(comp.id, { voteCost: minVoteCost });
          }
        }
      }
      
      res.json(updated);
    } catch (error: any) {
      console.error("Update settings error:", error);
      res.status(500).json({ message: "Failed to update settings" });
    }
  });


  app.post("/api/admin/enforce-min-vote-cost", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const platformDoc = await getFirestore().collection("platformSettings").doc("global").get();
      const minVoteCost = platformDoc.exists ? (platformDoc.data()?.defaultVoteCost ?? 0) : 0;
      if (minVoteCost <= 0) return res.json({ message: "No minimum set", updated: 0 });
      
      const allComps = await firestoreCompetitions.getAll();
      let updated = 0;
      for (const comp of allComps) {
        if ((comp.voteCost ?? 0) < minVoteCost) {
          await firestoreCompetitions.update(comp.id, { voteCost: minVoteCost });
          updated++;
        }
      }
      res.json({ message: `Updated ${updated} competitions to minimum vote cost $${minVoteCost}`, updated });
    } catch (error: any) {
      console.error("Enforce min vote cost error:", error);
      res.status(500).json({ message: "Failed to enforce min vote cost" });
    }
  });

  app.post("/api/admin/set-all-comp-dates", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { startDate, endDate, votingStartDate, votingEndDate, status } = req.body;
      const allComps = await firestoreCompetitions.getAll();
      let updated = 0;
      for (const comp of allComps) {
        const updateData: any = {};
        if (startDate !== undefined) { updateData.startDate = startDate; updateData.startDateTbd = false; }
        if (endDate !== undefined) { updateData.endDate = endDate; updateData.endDateTbd = false; }
        if (votingStartDate !== undefined) updateData.votingStartDate = votingStartDate;
        if (votingEndDate !== undefined) updateData.votingEndDate = votingEndDate;
        if (status !== undefined) updateData.status = status;
        await firestoreCompetitions.update(comp.id, updateData);
        updated++;
      }
      res.json({ message: `Updated ${updated} competitions`, updated });
    } catch (error: any) {
      console.error("Set all comp dates error:", error);
      res.status(500).json({ message: "Failed to update competition dates" });
    }
  });

  app.get("/api/join/settings", async (_req, res) => {
    try {
      const settings = await firestoreJoinSettings.get();
      const { freeNominationPromoCode: _legacyPromoCode, nominationPromoCodes: _promoCodes, ...publicSettings } = settings;
      res.json({ ...publicSettings, nonprofitRequired: true, hasPromoCode: true });
    } catch (error: any) {
      console.error("Get join settings error:", error);
      res.status(500).json({ message: "Failed to get join settings" });
    }
  });

  app.post("/api/join/validate-promo", async (req, res) => {
    try {
      const { code } = req.body;
      if (!code) return res.status(400).json({ valid: false });
      const settings = await firestoreJoinSettings.get();
      let nominationFee = settings.nominationFee;
      let parsedCompetitionId: number | null = null;
      if (req.body.competitionId !== undefined && req.body.competitionId !== null) {
        const competitionId = Number(req.body.competitionId);
        if (!Number.isSafeInteger(competitionId) || competitionId <= 0) {
          return res.status(400).json({ valid: false, message: "Invalid competition" });
        }
        const competition = await storage.getCompetition(competitionId);
        if (!competition) return res.status(404).json({ valid: false, message: "Competition not found" });
        parsedCompetitionId = competitionId;
        nominationFee = getCompetitionNominationFeeCents(competition.nominationFee, nominationFee);
      }
      const quote = calculateNominationPromoQuote(nominationFee, code, settings, {
        competitionId: parsedCompetitionId,
        purpose: "nominate",
      });
      if (!quote.valid || !quote.promoCode) return res.json({ valid: false });
      res.json({
        valid: true,
        code: quote.promoCode.code,
        discountType: quote.promoCode.discountType,
        discountValue: quote.promoCode.discountValue,
        discountAmountCents: quote.discountAmountCents,
        finalAmountCents: quote.finalAmountCents,
        originalAmountCents: quote.originalAmountCents,
      });
    } catch (error: any) {
      res.status(500).json({ valid: false });
    }
  });

  app.get("/api/admin/join/settings", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const settings = await firestoreJoinSettings.get();
      res.json(settings);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to load join settings" });
    }
  });

  app.put("/api/admin/join/settings", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const update = { ...req.body };
      if (Object.prototype.hasOwnProperty.call(update, "nominationPromoCodes")) {
        update.nominationPromoCodes = normalizeNominationPromoCodes(update.nominationPromoCodes);
      }
      const updated = await firestoreJoinSettings.update(update);
      res.json(updated);
    } catch (error: any) {
      console.error("Update join settings error:", error);
      const invalidRate = String(error?.message || "").includes("nonprofit share");
      res.status(error?.status === 400 || invalidRate ? 400 : 500).json({ message: error.message || "Failed to update join settings" });
    }
  });

  app.post("/api/join/submit", async (req, res) => {
    try {
      const settings = await firestoreJoinSettings.get();
      if (!settings.isActive) {
        return res.status(400).json({ message: "Join applications are currently closed" });
      }

      const {
        fullName, email, phone, address, city, state, zip, bio, category, socialLinks, mediaUrls,
        competitionId, dataDescriptor, dataValue, stripePaymentIntentId, paypalOrderId,
        ocPaymentId: joinOcPaymentId, promoCode, referralCode,
      } = req.body;
      if (!fullName || !email) {
        return res.status(400).json({ message: "Name and email are required" });
      }
      if (!competitionId) {
        return res.status(400).json({ message: "Please select a competition to apply for" });
      }
      const targetCompetition = await storage.getCompetition(Number(competitionId));
      if (!targetCompetition || ["completed", "cancelled", "draft"].includes(targetCompetition.status)) {
        return res.status(400).json({ message: "This competition is not accepting applications" });
      }
      let transactionId: string | null = null;
      let amountPaid = 0;
      let paymentId: string | null = null;
      const paidJoin = settings.mode === "purchase" && settings.price > 0;
      const joinQuote = paidJoin
        ? await resolveProviderPaymentAmount({ purpose: "join", promoCode })
        : { amountCents: 0, discountAmountCents: 0, promoCode: null, description: "Join competition application" };
      const resolvedReferralCode = referralCode
        ? await resolveReferralTrackingCode(referralCode)
        : null;
      if (referralCode && !resolvedReferralCode) {
        return res.status(400).json({ message: "This referral code is invalid or inactive." });
      }
      if (joinQuote.amountCents > 0) {
        if (!dataDescriptor && !dataValue && !stripePaymentIntentId && !paypalOrderId && !joinOcPaymentId) {
          return res.status(400).json({ message: "Payment is required to join" });
        }
        const secured = await secureAuthorizeCharge(req, {
          route: "/api/join/submit", amountDollars: joinQuote.amountCents / 100,
          ownerKey: `email:${email.toLowerCase().trim()}`, packageKey: `join:${competitionId}`,
          competitionId: Number(competitionId), dataDescriptor, dataValue,
          stripePaymentIntentId, paypalOrderId, ocPaymentId: joinOcPaymentId,
          promoDiscountAmountCents: joinQuote.discountAmountCents,
          referralCode: resolvedReferralCode,
          description: "Join competition application", customerEmail: email, customerName: fullName,
          billingAddress: req.body.billingAddress,
        });
        if (secured.replay) return res.status(200).json({ ...(secured.response as object), idempotentReplay: true });
        paymentId = secured.paymentId;
        transactionId = secured.charge.transactionId;
        amountPaid = joinQuote.amountCents;
      }

      const autoApproved = paidJoin && (amountPaid > 0 || joinQuote.discountAmountCents > 0);
      const submission = await firestoreJoinSubmissions.create({
        competitionId: competitionId || null,
        fullName: fullName.trim(),
        email: email.toLowerCase().trim(),
        phone: phone || null,
        address: address || null,
        city: city || null,
        state: state || null,
        zip: zip || null,
        bio: bio || null,
        category: category || null,
        socialLinks: socialLinks || null,
        mediaUrls: mediaUrls || [],
        transactionId,
        amountPaid,
        promoCode: joinQuote.promoCode,
        promoDiscountAmount: joinQuote.discountAmountCents,
        referralCode: resolvedReferralCode,
        type: "application",
        chosenNonprofit: null,
        nominatorName: null,
        nominatorEmail: null,
        nominatorPhone: null,
        nominationStatus: null,
      });

      if (resolvedReferralCode) {
        const amountInDollars = (amountPaid / 100).toFixed(2);
        firestoreReferrals.trackReferralVote(resolvedReferralCode, email.toLowerCase().trim(), 1)
          .catch((error: any) => console.warn("[Referral] Join application tracking failed (non-blocking):", error.message));
        trackChronicBrandsPromo({
          code: resolvedReferralCode,
          orderNumber: paymentId || submission.id,
          orderValue: amountInDollars,
          discountAmount: "0.00",
          customerName: fullName.trim(),
          customerEmail: email.toLowerCase().trim(),
          notes: `Join application for ${targetCompetition.title}`,
        }).catch((error: any) => console.warn("[ChronicBrands] Join referral tracking failed (non-blocking):", error.message));
      }
      if (joinQuote.discountAmountCents > 0 && joinQuote.promoCode) {
        trackChronicBrandsPromo({
          code: joinQuote.promoCode,
          orderNumber: paymentId || submission.id,
          orderValue: (amountPaid / 100).toFixed(2),
          discountAmount: (joinQuote.discountAmountCents / 100).toFixed(2),
          customerName: fullName.trim(),
          customerEmail: email.toLowerCase().trim(),
          notes: `${joinQuote.discountLabel || "Discount"} join application for ${targetCompetition.title}`,
        }).catch((error: any) => console.warn("[ChronicBrands] Join promo tracking failed (non-blocking):", error.message));
      }

      if (autoApproved) {
        await firestoreJoinSubmissions.updateStatus(submission.id, "approved");
        if (competitionId) {
          try {
            const comp = await storage.getCompetition(competitionId);
            if (comp) {
              const safeTalentName = fullName.trim().replace(/[^a-zA-Z0-9_\-\s]/g, "_");
              await Promise.all([
                createContestantDriveFolders(comp.title, safeTalentName),
                createContestantVimeoFolder(comp.title, safeTalentName),
              ]);
              Promise.all([
                syncContestantToChronicTV(comp.title, safeTalentName, bio || null),
                getChronicTVContestantVimeoFolder(comp.title, safeTalentName),
              ]).catch((err: any) => console.error("ChronicTV contestant sync error (non-blocking):", err.message));
            }
          } catch (folderErr: any) {
            console.error("Auto-create join contestant folders error (non-blocking):", folderErr.message);
          }
        }
      }

      const response = { ...submission, status: autoApproved ? "approved" : submission.status };
      if (paymentId) await completePayment(paymentId, response);
      void notifyHostOfCompetitionSignup({
        competition: targetCompetition,
        contestantName: fullName.trim(),
        signupType: "application",
        siteUrl: process.env.SITE_URL || `${req.protocol}://${req.get("host")}`,
      }).catch((error) => console.warn("[HostNotifications] Application alert failed:", error));
      if (amountPaid > 0 && transactionId) {
        void queueOCPurchase({
          eventId: `join_${submission.id}:paid:${transactionId}`,
          purchaseId: `join_${submission.id}`,
          orderId: transactionId,
          amountCents: amountPaid,
          customer: { email: email.toLowerCase().trim(), name: fullName.trim() },
          items: [{
            sku: `competition-join-${competitionId}`,
            name: "Competition application",
            quantity: 1,
            amountCents: amountPaid,
          }],
          occurredAt: new Date().toISOString(),
          externalReferences: {
            sourcePaymentId: paymentId || "",
            sourcePath: "/api/join/submit",
          },
        }).catch((error) => console.warn("[OCPurchaseFeed] Join purchase enqueue failed:", error instanceof Error ? error.message : String(error)));
      }
      res.status(201).json(response);
    } catch (error: any) {
      console.error("Join submission error:", error);
      if (error.errorMessage) {
        return res.status(400).json({ message: `Payment failed: ${error.errorMessage}` });
      }
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: "Submission failed. Please try again." });
    }
  });

  const nominationImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = /\.(jpg|jpeg|png|gif|webp)$/i;
      if (allowed.test(path.extname(file.originalname))) {
        cb(null, true);
      } else {
        cb(new Error("Only image files are allowed"));
      }
    },
  });

  app.post("/api/join/nomination-image", nominationImageUpload.single("image"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No image file provided" });
      const ext = path.extname(req.file.originalname).toLowerCase();
      const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const storagePath = `nominations/${uniqueName}`;
      const url = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);
      res.json({ url });
    } catch (error: any) {
      console.error("Nomination image upload error:", error);
      res.status(500).json({ message: "Failed to upload image" });
    }
  });

  app.post("/api/join/nominate", async (req, res) => {
    try {
      const settings = await firestoreJoinSettings.get();
      if (!settings.isActive) {
        return res.status(400).json({ message: "Join applications are currently closed" });
      }
      if (!settings.nominationEnabled) {
        return res.status(400).json({ message: "Nominations are not currently accepted" });
      }

      const {
        fullName, email, phone, bio, category, competitionId, nominatorEmail, suggestedNonprofit,
        talentProfileId: requestedTalentProfileId,
        contestantDivision,
        dataDescriptor, dataValue, stripePaymentIntentId, paypalOrderId, ocPaymentId: nominateOcPaymentId,
        mediaUrls, imageCropPositions, promoCode, referralCode, billingAddress,
        nominationFeeAcknowledged, marketingGuidelinesAcknowledged, votedArtistReminderAcknowledged,
        nonprofitProceedsAcknowledged,
      } = req.body;
      const hasProfileTarget = requestedTalentProfileId !== undefined
        && requestedTalentProfileId !== null
        && requestedTalentProfileId !== "";
      let profileTarget: any = null;
      let profileTargetAuthUser: any = null;
      if (hasProfileTarget) {
        const parsedProfileId = Number(requestedTalentProfileId);
        if (!Number.isSafeInteger(parsedProfileId) || parsedProfileId < 1) {
          return res.status(400).json({ message: "Invalid contestant profile" });
        }
        profileTarget = await storage.getTalentProfile(parsedProfileId);
        if (!profileTarget || String(profileTarget.role || "").toLowerCase() !== "talent") {
          return res.status(404).json({ message: "Contestant profile not found" });
        }
        try {
          profileTargetAuthUser = await getFirebaseAuth().getUser(profileTarget.userId);
        } catch {
          return res.status(404).json({ message: "Contestant account not found" });
        }
        if (typeof profileTargetAuthUser.email !== "string" || !profileTargetAuthUser.email.trim()) {
          return res.status(400).json({ message: "This contestant account cannot receive nomination updates" });
        }
      }
      const nomineeName = profileTarget
        ? String(profileTarget.stageName || profileTarget.displayName || "").trim()
        : typeof fullName === "string" ? fullName.trim() : "";
      const nomineeEmail = profileTarget
        ? String(profileTargetAuthUser.email).trim().toLowerCase()
        : typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedNominatorEmail = typeof nominatorEmail === "string" ? nominatorEmail.trim().toLowerCase() : "";
      const nonprofitSuggestion = typeof suggestedNonprofit === "string" ? suggestedNonprofit.trim() : "";
      if (!nomineeName || !nomineeEmail) {
        return res.status(400).json({
          message: profileTarget ? "Contestant account details are incomplete" : "Nominee name and email are required",
        });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nomineeEmail)) {
        return res.status(400).json({ message: "Enter a valid nominee email" });
      }
      const requestedNomineeImageUrls = Array.isArray(mediaUrls) ? mediaUrls : [];
      const nomineeImageUrls = profileTarget
        ? (Array.isArray(profileTarget.imageUrls) ? profileTarget.imageUrls : [])
        : requestedNomineeImageUrls;
      const normalizedNominationImageCropPositions = normalizeImageCropPositions(
        profileTarget ? profileTarget.imageCropPositions : imageCropPositions,
        nomineeImageUrls.length,
      );
      if (!normalizedNominationImageCropPositions) {
        return res.status(400).json({ message: "Invalid image framing settings" });
      }
      const nomineePhone = profileTarget ? null : phone || null;
      const nomineeBio = profileTarget ? profileTarget.bio || null : bio || null;
      const nomineeCategory = profileTarget ? profileTarget.category || null : category || null;
      const nomineeSocialLinks = profileTarget ? profileTarget.socialLinks || null : null;
      if (normalizedNominatorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedNominatorEmail)) {
        return res.status(400).json({ message: "Enter a valid email for nomination updates or leave it blank" });
      }
      if (nonprofitSuggestion.length > 180) {
        return res.status(400).json({ message: "The nonprofit suggestion must be 180 characters or fewer" });
      }
      if (nominationFeeAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge that nomination or competition fees may apply." });
      }
      if (marketingGuidelinesAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge the marketing guidelines." });
      }
      if (votedArtistReminderAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge the voted-artist reminder agreement." });
      }
      if (nonprofitProceedsAcknowledged !== true) {
        return res.status(400).json({ message: "Please acknowledge the nonprofit contribution policy." });
      }
      if (!competitionId) {
        return res.status(400).json({ message: "Please select a competition" });
      }
      const targetCompetition = await storage.getCompetition(Number(competitionId));
      if (!targetCompetition || ["completed", "cancelled", "draft"].includes(targetCompetition.status)) {
        return res.status(400).json({ message: "This competition is not accepting nominations" });
      }
      if (profileTarget) {
        const existingContestant = await storage.getContestant(targetCompetition.id, profileTarget.id);
        if (existingContestant) {
          return res.status(409).json({ message: `${nomineeName} is already in ${targetCompetition.title}` });
        }
      }
      const divisionSelection = resolveContestantDivision(
        targetCompetition,
        contestantDivision,
        getContestantDivisionOptions(targetCompetition).length > 0,
      );
      if (divisionSelection.error) return res.status(400).json({ message: divisionSelection.error });
      const nominationQuote = await resolveProviderPaymentAmount({
        purpose: "nominate",
        competitionId: targetCompetition.id,
        promoCode,
      });
      const resolvedReferralCode = referralCode
        ? await resolveReferralTrackingCode(referralCode)
        : null;
      if (referralCode && !resolvedReferralCode) {
        return res.status(400).json({ message: "This referral code is invalid or inactive." });
      }

      let transactionId: string | null = null;
      let amountPaid = 0;
      let paymentId: string | null = null;
      if (nominationQuote.amountCents > 0) {
        if (!dataDescriptor && !dataValue && !stripePaymentIntentId && !paypalOrderId && !nominateOcPaymentId) {
          return res.status(400).json({ message: "Payment is required for nominations" });
        }
        const secured = await secureAuthorizeCharge(req, {
          route: "/api/join/nominate", amountDollars: nominationQuote.amountCents / 100,
          ownerKey: normalizedNominatorEmail
            ? `email:${normalizedNominatorEmail}`
            : `anonymous:${req.ip || req.socket.remoteAddress || "unknown"}:${nomineeEmail}`,
          packageKey: `nomination:${competitionId}`,
          competitionId: Number(competitionId), dataDescriptor, dataValue,
          stripePaymentIntentId, paypalOrderId, ocPaymentId: nominateOcPaymentId,
          promoDiscountAmountCents: nominationQuote.discountAmountCents,
          referralCode: resolvedReferralCode,
          description: `Nomination fee for ${nomineeName}`,
          customerEmail: normalizedNominatorEmail || undefined,
          billingAddress,
        });
        if (secured.replay) return res.status(200).json({ ...(secured.response as object), idempotentReplay: true });
        paymentId = secured.paymentId;
        transactionId = secured.charge.transactionId;
        amountPaid = nominationQuote.amountCents;
      }

      const DEFAULT_PASSWORD = getTemporaryAccountPassword();
      const emailDiagnosticId = crypto.randomUUID();

      let firebaseUid: string | null = null;
      let talentProfileId: number | null = null;
      let contestantId: number | null = null;
      let contestantIsActive = false;
      let emailSent = false;
      let nomineeAccountCreated = false;

      try {
        let existingUser: any = profileTargetAuthUser || null;
        if (profileTarget) {
          firebaseUid = profileTarget.userId;
        } else {
          try {
            existingUser = await getFirebaseAuth().getUserByEmail(nomineeEmail);
            firebaseUid = existingUser.uid;
          } catch (e: any) {
            if (e.code === "auth/user-not-found") {
              const newUser = await createFirebaseUser(nomineeEmail, DEFAULT_PASSWORD, nomineeName);
              firebaseUid = newUser.uid;
              nomineeAccountCreated = true;
              await setUserLevel(firebaseUid, 2);
              await createFirestoreUser({
                uid: firebaseUid,
                email: nomineeEmail,
                displayName: nomineeName,
                level: 2,
              });
            } else {
              throw e;
            }
          }
        }

        if (firebaseUid) {
          let existingProfile = profileTarget || await storage.getTalentProfileByUserId(firebaseUid);
          if (!existingProfile) {
            existingProfile = await storage.createTalentProfile({
              userId: firebaseUid,
              displayName: nomineeName,
              stageName: null,
              email: nomineeEmail,
              bio: bio || null,
              category: category || null,
              location: null,
              imageUrls: nomineeImageUrls,
              imageCropPositions: normalizedNominationImageCropPositions,
              videoUrls: [],
              socialLinks: null,
              role: "talent",
            });
          } else if (nomineeImageUrls.length > 0 && (!Array.isArray(existingProfile.imageUrls) || existingProfile.imageUrls.length === 0)) {
            existingProfile = await storage.updateTalentProfile(firebaseUid, {
              imageUrls: nomineeImageUrls,
              imageCropPositions: normalizedNominationImageCropPositions,
            }) || existingProfile;
          }
          talentProfileId = existingProfile.id;

          if (competitionId && talentProfileId) {
            const existingContestant = await storage.getContestant(Number(competitionId), talentProfileId);
            if (!existingContestant) {
              const newContestant = await storage.createContestant({
                competitionId: Number(competitionId),
                talentProfileId,
                contestantDivision: divisionSelection.contestantDivision,
                applicationStatus: "approved",
                appliedAt: new Date().toISOString(),
              });
              contestantId = newContestant.id;
              contestantIsActive = newContestant.applicationStatus === "approved";
            } else {
              contestantId = existingContestant.id;
              contestantIsActive = existingContestant.applicationStatus === "approved";
            }
          }

          let competitionName = "a competition on The Quest";
          if (competitionId) {
            const comp = await storage.getCompetition(Number(competitionId));
            if (comp) competitionName = comp.title;
          }
          const nomineeUser = await getFirestoreUser(firebaseUid);
          const accountLevel = nomineeAccountLevel(nomineeUser?.level ?? existingUser?.customClaims?.level);
          if (!nomineeUser) {
            await createFirestoreUser({ uid: firebaseUid, email: nomineeEmail, displayName: nomineeName, level: accountLevel });
            await setUserLevel(firebaseUid, accountLevel);
          } else if (nomineeUser.level !== accountLevel) {
            await setUserLevel(firebaseUid, accountLevel);
            await updateFirestoreUser(firebaseUid, { level: accountLevel });
          }
          if (accountLevel === 2 && existingProfile.role === "viewer") {
            await storage.updateTalentProfile(firebaseUid, { role: "talent" });
          }
          const siteUrl = process.env.SITE_URL || `${req.protocol}://${req.get("host")}`;
          emailSent = await sendNominationCongrats({
            to: nomineeEmail,
            nomineeName,
            suggestedNonprofit: nonprofitSuggestion || undefined,
            competitionName,
            siteUrl,
            ...(existingUser ? {} : { defaultPassword: DEFAULT_PASSWORD }),
            accountCreated: !existingUser,
            accountLevel,
            diagnosticId: emailDiagnosticId,
            endpoint: "/api/join/nominate",
          });
        }
      } catch (autoCreateErr: any) {
        await logEmailDiagnostic({
          stage: "nominee_account_setup",
          error: autoCreateErr,
          diagnosticId: emailDiagnosticId,
          endpoint: "/api/join/nominate",
        });
        console.error(`[Nomination] Account setup failed before access email (diagnosticId=${emailDiagnosticId}).`);
      }

      const submission = await firestoreJoinSubmissions.create({
        competitionId: competitionId || null,
        contestantDivision: divisionSelection.contestantDivision,
        fullName: nomineeName,
        email: nomineeEmail,
        phone: nomineePhone,
        address: null,
        city: null,
        state: null,
        zip: null,
        bio: nomineeBio,
        category: nomineeCategory,
        socialLinks: nomineeSocialLinks,
        mediaUrls: nomineeImageUrls,
        imageCropPositions: normalizedNominationImageCropPositions,
        transactionId,
        amountPaid,
        type: "nomination",
        chosenNonprofit: null,
        suggestedNonprofit: nonprofitSuggestion || null,
        nominationFeeAcknowledged: true,
        nominationFeeAcknowledgedAt: new Date().toISOString(),
        marketingGuidelinesAcknowledged: true,
        marketingGuidelinesAcknowledgedAt: new Date().toISOString(),
        marketingGuidelinesAcknowledgedVersion: MARKETING_GUIDELINES_ACKNOWLEDGMENT_VERSION,
        votedArtistReminderAcknowledged: true,
        votedArtistReminderAcknowledgedAt: new Date().toISOString(),
        votedArtistReminderAcknowledgedVersion: VOTED_ARTIST_REMINDER_ACKNOWLEDGMENT_VERSION,
        nonprofitProceedsAcknowledged: true,
        nonprofitProceedsAcknowledgedAt: new Date().toISOString(),
        nominatorName: null,
        nominatorEmail: normalizedNominatorEmail || null,
        nominatorPhone: null,
        referralCode: resolvedReferralCode,
        promoCode: nominationQuote.promoCode,
        promoDiscountAmount: nominationQuote.discountAmountCents,
        hostShareCents: calculateNominationHostShareCents(
          amountPaid,
          nominationQuote.promoCode,
          targetCompetition.nominationHostShareRule,
        ),
        platformShareCents: Math.max(
          0,
          amountPaid - calculateNominationHostShareCents(
            amountPaid,
            nominationQuote.promoCode,
            targetCompetition.nominationHostShareRule,
          ),
        ),
        nominationStatus: "joined",
      });

      await firestoreJoinSubmissions.updateStatus(submission.id, "approved");
      await firestoreJoinSubmissions.recordAccessEmail(submission.id, emailSent);
      void notifyHostOfCompetitionSignup({
        competition: targetCompetition,
        contestantName: nomineeName,
        signupType: "nomination",
        siteUrl: process.env.SITE_URL || `${req.protocol}://${req.get("host")}`,
      }).catch((error) => console.warn("[HostNotifications] Nomination alert failed:", error));

      // Send receipt to the nominator (non-blocking)
      if (await isEmailConfigured() && normalizedNominatorEmail && firebaseUid && talentProfileId !== null && contestantId !== null && contestantIsActive) {
        const compNameForReceipt = competitionId
          ? (await storage.getCompetition(Number(competitionId)))?.title || "The Quest"
          : "The Quest";
        sendNominationReceipt({
          to: normalizedNominatorEmail,
          nomineeName,
          competitionName: compNameForReceipt,
          amount: amountPaid ? `$${(amountPaid / 100).toFixed(2)}` : "$0.00",
          transactionId: transactionId || undefined,
          isFree: !amountPaid || amountPaid === 0,
        }).catch((e: any) => console.error("Nomination receipt email error (non-blocking):", e.message));
      }

      // Track free nomination promo code redemption with Chronic Brands USA
      if (nominationQuote.discountAmountCents > 0 && nominationQuote.promoCode) {
        const compTitle = competitionId ? (await storage.getCompetition(Number(competitionId)))?.title : null;
        trackChronicBrandsPromo({
          code: nominationQuote.promoCode,
          orderNumber: submission.id,
          orderValue: (amountPaid / 100).toFixed(2),
          discountAmount: (nominationQuote.discountAmountCents / 100).toFixed(2),
          customerEmail: normalizedNominatorEmail || undefined,
          notes: `${nominationQuote.discountLabel || "Discount"} nomination for ${nomineeName}${compTitle ? ` in ${compTitle}` : ""}`,
        }).catch((err: any) => console.warn("[ChronicBrands] Nomination promo tracking failed (non-blocking):", err.message));
      }

      // Track referral code (recruit link) nomination with Chronic Brands USA + internal stats
      if (resolvedReferralCode) {
        const resolvedRef = resolvedReferralCode;
        const compTitle = competitionId ? (await storage.getCompetition(Number(competitionId)))?.title : null;
        const amountInDollars = amountPaid ? (amountPaid / 100).toFixed(2) : "0.00";

        // Internal tracking returns the aggregate use count used by the owner notice.
        const referralUseCountPromise = firestoreReferrals
          .trackReferralVote(resolvedRef, normalizedNominatorEmail || submission.id, 1)
          .catch((err: any) => {
            console.warn("[Referral] Internal nomination tracking failed (non-blocking):", err.message);
            return null;
          });
        firestoreReferrals
          .trackReferralNomination(resolvedRef, Number(competitionId))
          .catch((err: any) => console.warn("[Referral] Nomination count update failed (non-blocking):", err.message));

        // CBUSA report
        trackChronicBrandsPromo({
          code: resolvedRef,
          orderNumber: submission.id,
          orderValue: amountInDollars,
          discountAmount: "0.00",
          customerEmail: normalizedNominatorEmail || undefined,
          notes: `Nomination for ${nomineeName}${compTitle ? ` in ${compTitle}` : ""} — referred by code ${resolvedRef}`,
        }).catch((err: any) => console.warn("[ChronicBrands] Nomination referral tracking failed (non-blocking):", err.message));

        // Notify the code owner by email (non-blocking)
        if (await isEmailConfigured()) {
          (async () => {
            try {
              const usageCount = await referralUseCountPromise;
              const codeDoc = usageCount === null ? null : await firestoreReferrals.resolveCode(resolvedRef);
              if (codeDoc && usageCount !== null) {
                let ownerEmail = codeDoc.ownerEmail || null;
                if (!ownerEmail && codeDoc.ownerId) {
                  try {
                    const fbUser = await getFirebaseAuth().getUser(codeDoc.ownerId);
                    ownerEmail = fbUser.email || null;
                  } catch {}
                }
                if (ownerEmail) {
                  await sendCodeUsedNotification({
                    to: ownerEmail,
                    code: codeDoc.code,
                    usageCount,
                  });
                }
              }
            } catch (err: any) {
              console.warn("[CodeNotify] Nomination referral owner notification failed (non-blocking):", err.message);
            }
          })();
        }
      }

      const response = {
        ...submission,
        accountCreated: nomineeAccountCreated,
        nominationForExistingProfile: Boolean(profileTarget),
        talentProfileId,
        contestantId,
        emailSent,
        ...(!emailSent ? { emailDiagnosticId } : {}),
      };
      if (paymentId) await completePayment(paymentId, response);
      if (amountPaid > 0 && transactionId) {
        void queueOCPurchase({
          eventId: `nomination_${submission.id}:paid:${transactionId}`,
          purchaseId: `nomination_${submission.id}`,
          orderId: transactionId,
          amountCents: amountPaid,
          ...(normalizedNominatorEmail ? { customer: { email: normalizedNominatorEmail } } : {}),
          items: [{
            sku: `competition-nomination-${competitionId}`,
            name: `Nomination for ${nomineeName}`,
            quantity: 1,
            amountCents: amountPaid,
          }],
          occurredAt: new Date().toISOString(),
          externalReferences: {
            sourcePaymentId: paymentId || "",
            sourcePath: "/api/join/nominate",
          },
        }).catch((error) => console.warn("[OCPurchaseFeed] Nomination purchase enqueue failed:", error instanceof Error ? error.message : String(error)));
      }
      res.status(201).json(response);
    } catch (error: any) {
      console.error("Nomination submission error:", error);
      if (error.errorMessage) {
        return res.status(400).json({ message: `Payment failed: ${error.errorMessage}` });
      }
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({
        message: "Nomination could not be completed. If your card shows a charge or hold, do not pay again. Contact The Quest to check the payment.",
      });
    }
  });

  app.post("/api/admin/join/submissions/:id/send-access-email", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const submission = await firestoreJoinSubmissions.get(req.params.id);
      if (!submission || submission.type !== "nomination") {
        return res.status(404).json({ message: "Nomination not found" });
      }
      if (submission.status === "rejected" || submission.nominationStatus === "not_interested") {
        return res.status(409).json({ message: "This nomination is rejected or opted out of participation." });
      }
      if (!await isEmailConfigured()) {
        return res.status(503).json({ message: "Email delivery is not configured. No email was sent." });
      }
      if (submission.accessEmailLastAttemptAt
        && Date.now() - Date.parse(submission.accessEmailLastAttemptAt) < 60_000) {
        return res.status(429).json({ message: "Please wait one minute before sending another access email." });
      }
      const email = submission.email.trim().toLowerCase();
      let account;
      let temporaryPassword: string | undefined;
      try {
        account = await getFirebaseAuth().getUserByEmail(email);
      } catch (error: any) {
        if (error.code !== "auth/user-not-found") throw error;
        temporaryPassword = getTemporaryAccountPassword();
        try {
          account = await createFirebaseUser(email, temporaryPassword, submission.fullName);
          await setUserLevel(account.uid, 2);
          await createFirestoreUser({ uid: account.uid, email, displayName: submission.fullName, level: 2 });
        } catch (createError: any) {
          if (createError.code !== "auth/email-already-exists") throw createError;
          account = await getFirebaseAuth().getUserByEmail(email);
          temporaryPassword = undefined;
        }
      }
      if (account.disabled) return res.status(409).json({ message: "This account is disabled. Review it before sending access instructions." });
      const nomineeUser = await getFirestoreUser(account.uid);
      const accountLevel = nomineeAccountLevel(nomineeUser?.level ?? account.customClaims?.level);
      if (!nomineeUser) {
        await createFirestoreUser({ uid: account.uid, email, displayName: submission.fullName, level: accountLevel });
        await setUserLevel(account.uid, accountLevel);
      } else if (nomineeUser.level !== accountLevel) {
        await setUserLevel(account.uid, accountLevel);
        await updateFirestoreUser(account.uid, { level: accountLevel });
      }
      let profile = await storage.getTalentProfileByUserId(account.uid);
      const nomineeImageUrls = Array.isArray(submission.mediaUrls) ? submission.mediaUrls : [];
      const savedImageCropPositions = normalizeImageCropPositions(
        submission.imageCropPositions,
        nomineeImageUrls.length,
      ) || normalizeImageCropPositions(undefined, nomineeImageUrls.length) || [];
      if (!profile) {
        profile = await storage.createTalentProfile({
          userId: account.uid, email, displayName: submission.fullName,
          stageName: null, bio: submission.bio || null, category: submission.category || null,
          location: null, imageUrls: nomineeImageUrls, imageCropPositions: savedImageCropPositions,
          videoUrls: [], socialLinks: null, role: "talent",
        });
      } else if (nomineeImageUrls.length > 0 && (!Array.isArray(profile.imageUrls) || profile.imageUrls.length === 0)) {
        profile = await storage.updateTalentProfile(account.uid, {
          imageUrls: nomineeImageUrls,
          imageCropPositions: savedImageCropPositions,
        }) || profile;
      }
      if (accountLevel === 2 && profile.role === "viewer") {
        await storage.updateTalentProfile(account.uid, { role: "talent" });
      }
      const competition = submission.competitionId ? await storage.getCompetition(Number(submission.competitionId)) : null;
      if (competition && !await storage.getContestant(competition.id, profile.id)) {
        await storage.createContestant({
          competitionId: competition.id, talentProfileId: profile.id,
          contestantDivision: resolveContestantDivision(competition, submission.contestantDivision).contestantDivision,
          applicationStatus: "approved", appliedAt: new Date().toISOString(),
        });
      }
      const emailDiagnosticId = crypto.randomUUID();
      const emailSent = await sendNominationCongrats({
        to: email, nomineeName: submission.fullName,
        competitionName: competition?.title || "The Quest",
        siteUrl: process.env.SITE_URL || `${req.protocol}://${req.get("host")}`,
        accountCreated: !!temporaryPassword, defaultPassword: temporaryPassword,
        accountLevel,
        diagnosticId: emailDiagnosticId,
        endpoint: "/api/admin/join/submissions/:id/send-access-email",
      });
      await firestoreJoinSubmissions.recordAccessEmail(submission.id, emailSent);
      if (!emailSent) return res.status(502).json({
        message: "Email delivery failed. No password was changed for an existing account. Please retry or check email diagnostics.",
        emailDiagnosticId,
      });
      res.json({ emailSent: true, message: "Access email sent with login and password setup instructions." });
    } catch (error) {
      console.error("[NomineeAccessEmail] Failed:", error instanceof Error ? error.message : "Unknown error");
      res.status(500).json({ message: "Could not send the nominee access email. Please check email diagnostics." });
    }
  });

  app.patch("/api/admin/join/submissions/:id/nomination-status", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { nominationStatus } = req.body;
      if (!["pending", "joined", "unsure", "not_interested"].includes(nominationStatus)) {
        return res.status(400).json({ message: "Invalid nomination status" });
      }
      const updated = await firestoreJoinSubmissions.updateNominationStatus(req.params.id, nominationStatus);
      if (!updated) return res.status(404).json({ message: "Submission not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Update nomination status error:", error);
      res.status(500).json({ message: "Failed to update nomination status" });
    }
  });

  app.get("/api/admin/join/submissions", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const submissions = await firestoreJoinSubmissions.getAll();
      res.json(submissions);
    } catch (error: any) {
      console.error("Get join submissions error:", error);
      res.status(500).json({ message: "Failed to get submissions" });
    }
  });

  app.patch("/api/admin/join/submissions/:id/status", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { status } = req.body;
      if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }
      const updated = await firestoreJoinSubmissions.updateStatus(req.params.id, status);
      if (!updated) return res.status(404).json({ message: "Submission not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Update join submission error:", error);
      res.status(500).json({ message: "Failed to update submission" });
    }
  });

  app.get("/api/host/settings", async (_req, res) => {
    try {
      const settings = await firestoreHostSettings.get();
      res.json(settings);
    } catch (error: any) {
      console.error("Get host settings error:", error);
      res.status(500).json({ message: "Failed to get host settings" });
    }
  });

  app.put("/api/admin/host/settings", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const updated = await firestoreHostSettings.update(req.body);
      res.json(updated);
    } catch (error: any) {
      console.error("Update host settings error:", error);
      res.status(500).json({ message: "Failed to update host settings" });
    }
  });

  app.post("/api/host/submit", async (req, res) => {
    try {
      const settings = await firestoreHostSettings.get();
      if (!settings.isActive) {
        return res.status(400).json({ message: "Host applications are currently closed" });
      }

      const {
        fullName, email, phone, preferredNonprofit, organization, address, city, state, zip, eventName,
        eventDescription, eventCategory, eventDate, socialLinks, mediaUrls, dataDescriptor, dataValue,
        stripePaymentIntentId, paypalOrderId, ocPaymentId: hostOcPaymentId, selectedPackageName,
        selectedPackagePrice, inviteToken, promoCode, referralCode, billingAddress,
      } = req.body;
      const normalizedPreferredNonprofit = typeof preferredNonprofit === "string" ? preferredNonprofit.trim() : "";
      if (!fullName || !email || !eventName) {
        return res.status(400).json({ message: "Name, email, and event name are required" });
      }
      if (normalizedPreferredNonprofit.length > 180) {
        return res.status(400).json({ message: "The preferred nonprofit must be 180 characters or fewer" });
      }

      let transactionId: string | null = null;
      let amountPaid = 0;
      let paymentId: string | null = null;
      let verifiedPackageName = selectedPackageName || null;
      let verifiedPackagePrice = 0;

      if (selectedPackageName) {
        const db = getFirestore();
        const settingsDoc = await db.collection("platformSettings").doc("global").get();
        const platformData = settingsDoc.exists ? settingsDoc.data() : null;
        const packages = platformData?.hostingPackages || [
          { name: "Starter", price: 49, maxContestants: 5, revenueSharePercent: 20 },
          { name: "Pro", price: 149, maxContestants: 15, revenueSharePercent: 35 },
          { name: "Premium", price: 399, maxContestants: 25, revenueSharePercent: 50 },
        ];
        const matchedPkg = packages.find((p: any) => p.name === selectedPackageName);
        if (!matchedPkg) {
          return res.status(400).json({ message: "Invalid hosting package selected" });
        }
        verifiedPackageName = matchedPkg.name;
        verifiedPackagePrice = matchedPkg.price;
      }

      const hostQuote = verifiedPackagePrice > 0
        ? await resolveProviderPaymentAmount({ purpose: "host", selectedPackageName: verifiedPackageName || undefined, promoCode })
        : { amountCents: 0, discountAmountCents: 0, promoCode: null, discountLabel: null, description: "Host application" };
      const resolvedReferralCode = referralCode
        ? await resolveReferralTrackingCode(referralCode)
        : null;
      if (referralCode && !resolvedReferralCode) {
        return res.status(400).json({ message: "This referral code is invalid or inactive." });
      }

      if (hostQuote.amountCents > 0) {
        if (!dataDescriptor && !dataValue && !stripePaymentIntentId && !paypalOrderId && !hostOcPaymentId) {
          return res.status(400).json({ message: "Payment is required for the selected hosting package" });
        }
        const secured = await secureAuthorizeCharge(req, {
          route: "/api/host/submit", amountDollars: hostQuote.amountCents / 100,
          ownerKey: `email:${email.toLowerCase().trim()}`, packageKey: `host:${verifiedPackageName}`,
          dataDescriptor, dataValue, stripePaymentIntentId, paypalOrderId, ocPaymentId: hostOcPaymentId,
          promoDiscountAmountCents: hostQuote.discountAmountCents,
          referralCode: resolvedReferralCode,
          description: `Host package (${verifiedPackageName}): ${eventName}`,
          customerEmail: email, customerName: fullName,
          billingAddress,
        });
        if (secured.replay) return res.status(200).json({ ...(secured.response as object), idempotentReplay: true });
        paymentId = secured.paymentId;
        transactionId = secured.charge.transactionId;
        amountPaid = hostQuote.amountCents;
      }

      const submission = await firestoreHostSubmissions.create({
        fullName: fullName.trim(),
        email: email.toLowerCase().trim(),
        phone: phone || null,
        preferredNonprofit: normalizedPreferredNonprofit || null,
        organization: organization || null,
        address: address || null,
        city: city || null,
        state: state || null,
        zip: zip || null,
        eventName: eventName.trim(),
        eventDescription: eventDescription || null,
        eventCategory: eventCategory || null,
        eventDate: eventDate || null,
        socialLinks: socialLinks || null,
        mediaUrls: mediaUrls || [],
        transactionId,
        amountPaid,
        promoCode: hostQuote.promoCode,
        promoDiscountAmount: hostQuote.discountAmountCents,
        referralCode: resolvedReferralCode,
        selectedPackageName: verifiedPackageName || null,
        selectedPackagePrice: verifiedPackagePrice || 0,
      });

      if (resolvedReferralCode) {
        firestoreReferrals.trackReferralVote(resolvedReferralCode, email.toLowerCase().trim(), 1)
          .catch((error: any) => console.warn("[Referral] Host application tracking failed (non-blocking):", error.message));
      }
      if (hostQuote.discountAmountCents > 0 && hostQuote.promoCode) {
        trackChronicBrandsPromo({
          code: hostQuote.promoCode,
          orderNumber: paymentId || submission.id,
          orderValue: (amountPaid / 100).toFixed(2),
          discountAmount: (hostQuote.discountAmountCents / 100).toFixed(2),
          customerName: fullName.trim(),
          customerEmail: email.toLowerCase().trim(),
          notes: `${hostQuote.discountLabel || "Discount"} host package: ${verifiedPackageName}`,
        }).catch((error: any) => console.warn("[ChronicBrands] Host promo tracking failed (non-blocking):", error.message));
      }

      if (inviteToken) {
        try {
          const db = getFirestore();
          const invSnap = await db.collection("invitations").where("token", "==", inviteToken).limit(1).get();
          if (!invSnap.empty) {
            await invSnap.docs[0].ref.update({ status: "accepted", acceptedAt: new Date().toISOString() });
          }
        } catch (invErr) {
          console.warn("Failed to mark invitation as accepted:", invErr);
        }
      }

      // Track referral code with Chronic Brands USA if one was provided and payment was made
      if (resolvedReferralCode) {
        trackChronicBrandsPromo({
          code: resolvedReferralCode,
          orderNumber: transactionId || submission.id,
          orderValue: (amountPaid / 100).toFixed(2),
          discountAmount: (hostQuote.discountAmountCents / 100).toFixed(2),
          customerName: fullName?.trim(),
          customerEmail: email?.toLowerCase().trim(),
          customerPhone: phone || null,
          notes: `Host package: ${verifiedPackageName} — Event: ${eventName}`,
        }).catch((err: any) => console.warn("[ChronicBrands] Host referral tracking failed (non-blocking):", err.message));
      }

      if (paymentId) await completePayment(paymentId, submission);
      if (amountPaid > 0 && transactionId) {
        void queueOCPurchase({
          eventId: `host_${submission.id}:paid:${transactionId}`,
          purchaseId: `host_${submission.id}`,
          orderId: transactionId,
          amountCents: amountPaid,
          customer: { email: email.toLowerCase().trim(), name: fullName.trim() },
          items: [{
            sku: `host-package-${verifiedPackageName || "custom"}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
            name: `Host package: ${verifiedPackageName || "Hosting package"}`,
            quantity: 1,
            amountCents: amountPaid,
          }],
          occurredAt: new Date().toISOString(),
          externalReferences: {
            sourcePaymentId: paymentId || "",
            sourcePath: "/api/host/submit",
          },
        }).catch((error) => console.warn("[OCPurchaseFeed] Host purchase enqueue failed:", error instanceof Error ? error.message : String(error)));
      }
      res.status(201).json(submission);
    } catch (error: any) {
      console.error("Host submission error:", error);
      if (error.errorMessage) {
        return res.status(400).json({ message: `Payment failed: ${error.errorMessage}` });
      }
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: "Submission failed. Please try again." });
    }
  });

  app.get("/api/admin/host/submissions", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const submissions = await firestoreHostSubmissions.getAll();
      res.json(submissions);
    } catch (error: any) {
      console.error("Get host submissions error:", error);
      res.status(500).json({ message: "Failed to get submissions" });
    }
  });

  app.patch("/api/admin/host/submissions/:id/status", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { status } = req.body;
      if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }
      const updated = await firestoreHostSubmissions.updateStatus(req.params.id, status);
      if (!updated) return res.status(404).json({ message: "Submission not found" });
      res.json(updated);
    } catch (error: any) {
      console.error("Update host submission error:", error);
      res.status(500).json({ message: "Failed to update submission" });
    }
  });


  app.get("/api/payment-config", (_req, res) => {
    void (async () => {
      const buyerConfig = await getBuyerPaymentConfig();
      res.json({
        provider: buyerConfig.provider,
        requestedProvider: buyerConfig.requestedProvider,
        stripeConfigured: buyerConfig.stripeConfigured,
        stripeLocalConfigured: buyerConfig.stripeLocalConfigured,
        stripePublishableKey: buyerConfig.stripePublishableKey,
        paypalConfigured: false,
      });
    })().catch((error) => {
      console.error("Payment config error:", error);
      res.status(500).json({ message: "Failed to load payment configuration" });
    });
  });

  app.get("/api/admin/payment-settings", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const config = await getBuyerPaymentConfig();
      res.json({
        provider: config.requestedProvider,
        stripeConfigured: config.stripeConfigured,
        stripeLocalConfigured: config.stripeLocalConfigured,
        stripePublishableKey: config.stripePublishableKey,
        paypalConfigured: config.paypalConfigured,
        paypalLocalConfigured: config.paypalLocalConfigured,
        paypalClientId: config.paypalClientId,
        paypalEnvironment: config.paypalEnvironment,
        ocPaypalEnvironment: config.ocPaypalEnvironment,
        ocManaged: config.ocManaged,
        stripeWebhookConfigured: Boolean(config.stripeWebhookSecret),
        paypalWebhookConfigured: Boolean(config.paypalWebhookId),
        ocIntegration: await getOCConnectionStatus(),
        envSecretStatus: config.envSecretStatus,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to load payment settings" });
    }
  });

  app.put("/api/admin/payment-settings", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const provider = req.body?.paymentProvider;
      if (provider !== "stripe") {
        return res.status(400).json({ message: "Quest Stripe is the only supported checkout provider." });
      }
      const settings = await saveBuyerPaymentSettings({
        paymentProvider: provider,
        stripePublishableKey: req.body?.stripePublishableKey,
        stripeSecretKey: req.body?.stripeSecretKey,
        stripeWebhookSecret: req.body?.stripeWebhookSecret,
      });
      res.json({
        provider: settings.provider,
        requestedProvider: settings.requestedProvider,
        stripeConfigured: settings.stripeConfigured,
        paypalConfigured: settings.paypalConfigured,
        paypalEnvironment: settings.paypalEnvironment,
      });
    } catch (error: any) {
      res.status(error.status || 500).json({ message: error.message || "Failed to save payment settings" });
    }
  });

  app.get("/api/code-registry/lookup/:code", async (req, res) => {
    try {
      const code = (req.params.code || "").trim().toUpperCase();
      if (!code) return res.status(400).json({ found: false });
      const result = await lookupCodeRegistry(code);
      res.json(result);
    } catch (err: any) {
      console.error("[/api/code-registry/lookup] error:", err.message);
      res.status(500).json({ found: false });
    }
  });

  const chronicBrandsTicketPurchaseSchema = z.object({
    code: z.string().trim().min(1),
    competitionId: z.number().int().positive().optional(),
    contestantId: z.number().int().positive().optional(),
    orderNumber: z.string().trim().min(1).optional(),
    orderId: z.string().trim().min(1).optional(),
    ticketCount: z.number().int().min(1).optional().default(1),
    orderValue: z.union([z.number(), z.string()]).optional().default(0),
    customerName: z.string().trim().max(200).optional().nullable(),
    customerEmail: z.string().trim().email().optional().nullable(),
    customerPhone: z.string().trim().max(50).optional().nullable(),
    purchasedAt: z.string().datetime().optional(),
  });

  app.post("/api/webhooks/chronic-brands/ticket-purchase", async (req, res) => {
    const configuredKey = process.env.CHRONIC_BRANDS_API_KEY || process.env.PROMO_API_KEY;
    const receivedKey = req.get("x-api-key") || "";
    if (!configuredKey) return res.status(503).json({ message: "Chronic Brands webhook is not configured" });
    const keysMatch = receivedKey.length === configuredKey.length
      && crypto.timingSafeEqual(Buffer.from(receivedKey), Buffer.from(configuredKey));
    if (!keysMatch) return res.status(401).json({ message: "Invalid webhook credentials" });

    const parsed = chronicBrandsTicketPurchaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid ticket purchase" });
    }

    try {
      const payload = parsed.data;
      const code = await firestoreReferrals.resolveCode(payload.code);
      if (!code) return res.status(404).json({ message: "Referral code not found" });

      const codeCompetitionIds = code.competitionIds?.length
        ? code.competitionIds
        : (code.competitionId ? [code.competitionId] : []);
      const competitionId = payload.competitionId || (codeCompetitionIds.length === 1 ? codeCompetitionIds[0] : null);
      if (!competitionId) {
        return res.status(400).json({ message: "competitionId is required when a code is active for multiple competitions" });
      }

      const competition = await storage.getCompetition(competitionId);
      if (!competition) return res.status(404).json({ message: "Competition not found" });
      if (competition.chronicBrandsPromotionEnabled === false) {
        return res.json({ accepted: false, reason: "Competition is not opted in for Chronic Brands promotion" });
      }

      const contestant = payload.contestantId
        ? await firestoreContestants.getById(payload.contestantId)
        : code.talentProfileId
          ? await firestoreContestants.get(competitionId, code.talentProfileId)
          : null;
      if (!contestant || contestant.competitionId !== competitionId) {
        return res.status(404).json({ message: "Contestant could not be matched to this competition" });
      }

      const orderNumber = payload.orderNumber || payload.orderId;
      if (!orderNumber) return res.status(400).json({ message: "orderNumber is required" });

      const existing = await firestoreChronicBrandsTicketPurchases.getByOrderNumber(orderNumber);
      if (existing) return res.json({ accepted: true, duplicate: true, purchase: existing });

      const purchase = await firestoreChronicBrandsTicketPurchases.create({
        code: code.code,
        competitionId,
        contestantId: contestant.id,
        talentProfileId: contestant.talentProfileId,
        orderNumber,
        ticketCount: payload.ticketCount,
        orderValue: Number(payload.orderValue) || 0,
        customerName: payload.customerName || null,
        customerEmail: payload.customerEmail || null,
        customerPhone: payload.customerPhone || null,
        purchasedAt: payload.purchasedAt || new Date().toISOString(),
      });

      res.status(201).json({ accepted: true, purchase });
    } catch (error: any) {
      console.error("Chronic Brands ticket purchase webhook error:", error);
      res.status(500).json({ message: "Failed to record ticket purchase" });
    }
  });

  const guestCheckoutSchema = z.object({
    name: z.string().min(1, "Name is required"),
    email: z.string().email("Valid email is required"),
    competitionId: z.number().int().positive(),
    contestantId: z.number().int().positive(),
    stageId: z.string().trim().min(1).optional(),
    source: z.enum(["online", "in_person"]).optional(),
    packageId: z.string().min(1, "Package is required"),
    packageIndex: z.number().int().min(0).optional(),
    individualVoteCount: z.number().int().min(1).max(10000).optional(),
    createAccount: z.boolean().default(false),
    paymentProvider: z.enum(["authorize", "stripe", "paypal"]).optional(),
    dataDescriptor: z.string().min(1).optional(),
    dataValue: z.string().min(1).optional(),
    stripePaymentIntentId: z.string().min(1).optional(),
    paypalOrderId: z.string().min(1).optional(),
    referralCode: z.string().optional().nullable(),
    promoCode: z.string().trim().min(1).max(100).optional().nullable(),
    idempotencyKey: z.string().min(16).max(128),
    billingAddress: z.object({
      address: z.string().trim().min(1, "Billing street address is required").max(60),
      city: z.string().trim().min(1, "Billing city is required").max(40),
      state: z.string().trim().min(1, "Billing state is required").max(40),
      zip: z.string().trim().min(1, "Billing ZIP code is required").max(20),
      country: z.string().trim().max(60).optional(),
    }),
  });

  const guestPaymentSetupSchema = guestCheckoutSchema.omit({
    dataDescriptor: true,
    dataValue: true,
    stripePaymentIntentId: true,
    paypalOrderId: true,
  });

  const guestCodeValidationSchema = z.object({
    code: z.string().trim().min(1).max(100),
    competitionId: z.number().int().positive(),
    contestantId: z.number().int().positive(),
    stageId: z.string().trim().min(1).optional(),
    source: z.enum(["online", "in_person"]).optional(),
    packageId: z.string().min(1),
    packageIndex: z.number().int().min(0).optional(),
    individualVoteCount: z.number().int().min(1).max(10000).optional(),
  });

  const paymentCodeValidationSchema = z.object({
    purpose: z.enum(["join", "nominate", "host", "vote"]),
    code: z.string().trim().min(1).max(100),
    competitionId: z.number().int().positive().optional(),
    contestantId: z.number().int().positive().optional(),
    stageId: z.string().trim().min(1).optional(),
    source: z.enum(["online", "in_person"]).optional(),
    packageId: z.string().min(1).optional(),
    packageIndex: z.number().int().min(0).optional(),
    individualVoteCount: z.number().int().min(1).max(10000).optional(),
    selectedPackageName: z.string().trim().min(1).optional(),
  });

  function applyGuestVoteDiscount(
    base: {
      comp: any;
      stage: any;
      pkg: { voteCount: number; bonusVotes: number; price: number; name: string };
      totalVotes: number;
      subtotalCents: number;
      salesTaxPercent: number;
    },
    promo?: { code: string; discountAmountCents: number; discountLabel?: string } | null,
  ) {
    const discountAmountCents = Math.min(
      base.subtotalCents,
      Math.max(0, Math.round(promo?.discountAmountCents || 0)),
    );
    const discountedSubtotalCents = base.subtotalCents - discountAmountCents;
    const taxAmountCents = Math.round(discountedSubtotalCents * (base.salesTaxPercent / 100));
    const amountCents = discountedSubtotalCents + taxAmountCents;
    return {
      ...base,
      promoCode: promo?.code || null,
      discountLabel: promo?.discountLabel || null,
      discountAmountCents,
      discountedSubtotalCents,
      taxAmountCents,
      amountCents,
      subtotalDollars: base.subtotalCents / 100,
      discountedSubtotalDollars: discountedSubtotalCents / 100,
      taxAmount: taxAmountCents / 100,
      amountInDollars: amountCents / 100,
    };
  }

  async function resolveAppManagedPromoDiscountForCheckout(
    code: unknown,
    subtotalCents: number,
    context?: NominationPromoContext,
  ) {
    const settingsDoc = await getFirestore().collection("joinSettings").doc("global").get();
    return resolveAppManagedPromoDiscountFromSettings(code, subtotalCents, settingsDoc.data() || {}, context);
  }

  async function resolveCheckoutPromoDiscount(
    code: unknown,
    subtotalCents: number,
    context?: NominationPromoContext,
  ) {
    const appPromo = await resolveAppManagedPromoDiscountForCheckout(code, subtotalCents, context);
    if (appPromo) return appPromo;
    const paymentConfig = await getBuyerPaymentConfig();
    if (paymentConfig.provider !== "stripe") return null;
    return resolveStripePromoDiscount(await getStripeBuyerClient(), code, subtotalCents);
  }

  async function resolveReferralTrackingCode(rawCode: unknown, competitionId?: number): Promise<string | null> {
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    if (!code) return null;
    const internal = await firestoreReferrals.resolveCode(code);
    if (internal) return internal.code.trim().toUpperCase();
    const external = await lookupCodeRegistry(code);
    if (external.found) return external.code?.trim().toUpperCase() || code;
    return resolveProfileSlugReferralCode(rawCode, competitionId);
  }

  // A contestant's page address (e.g. haley-brooke-41) resolves to that person's registered referral code.
  async function resolveProfileSlugReferralCode(rawCode: unknown, competitionId?: number): Promise<string | null> {
    const slug = typeof rawCode === "string" ? rawCode.trim().toLowerCase() : "";
    const { baseSlug, id } = extractIdFromSlug(slug);
    if (!id) return null;
    const profile = await storage.getTalentProfile(id);
    if (!profile) return null;
    const names = [profile.stageName, profile.displayName].filter(Boolean).map((n) => slugify(String(n)));
    if (!names.includes(baseSlug)) return null;
    if (profile.userId) {
      const owned = await firestoreReferrals.getCodeByOwner(profile.userId);
      if (owned) return (await firestoreReferrals.resolveCode(owned.code))?.code.trim().toUpperCase() || owned.code.trim().toUpperCase();
    }
    // No personal code: the contestant's page address is their default code, created on first use
    // so referrals are credited to the contestant and not to the competition.
    const entries = (await storage.getContestantsByTalent(profile.id))
      .filter((c) => c.applicationStatus === "approved");
    if (!entries.length) return null;
    const defaultCode = slug.toUpperCase();
    const existing = await firestoreReferrals.getCodeByCode(defaultCode);
    if (existing) return existing.code.trim().toUpperCase();
    const created = await firestoreReferrals.generateCode(
      profile.userId || `profile-${profile.id}`,
      "talent",
      profile.stageName || profile.displayName,
      profile.id,
      { customCode: defaultCode, skipDuplicateCheck: true, contestantId: entries[0].id },
    );
    return created.code.trim().toUpperCase();
  }

  async function resolveGuestVoteCharge(input: {
    competitionId: number;
    contestantId: number;
    stageId?: string;
    packageId: string;
    packageIndex?: number;
    individualVoteCount?: number;
    promoCode?: string | null;
    source?: "online" | "in_person";
    enforceInPersonOnly?: boolean;
  }) {
    const { competitionId, contestantId, stageId, packageId, packageIndex, individualVoteCount } = input;
    const comp = await storage.getCompetition(competitionId);
    if (!comp) throw Object.assign(new Error("Competition not found"), { status: 404 });
    const source = input.source === "in_person" ? "in_person" : "online";
    if (input.enforceInPersonOnly !== false && (comp as any).inPersonOnly && source !== "in_person") {
      throw Object.assign(new Error("This competition is in-person only. Scan the event QR code to vote."), { status: 400 });
    }
    if (comp.status !== "voting" && comp.status !== "active") {
      throw Object.assign(new Error("Voting is not open for this competition"), { status: 400 });
    }
    const stage = getCompetitionStage(comp, stageId);
    if (stageId && !stage) throw Object.assign(new Error("Stage not found"), { status: 404 });
    if (stage) {
      const [votingStart, votingEnd] = getStageWindow(stage, "voting");
      if (!isStageWindowOpen(votingStart, votingEnd)) {
        throw Object.assign(new Error(`${stage.name} voting is not open right now.`), { status: 400 });
      }
    }
    const boundContestant = await firestoreContestants.getById(contestantId);
    if (!boundContestant || boundContestant.competitionId !== competitionId || boundContestant.applicationStatus !== "approved") {
      throw Object.assign(new Error("Contestant is not eligible for this competition"), { status: 400 });
    }

    let pkg: { voteCount: number; bonusVotes: number; price: number; name: string } | null = null;
    const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
    const settings = settingsDoc.exists ? settingsDoc.data() : null;
    if (packageId === "individual" && individualVoteCount) {
      const pricePerVote = settings?.pricePerVote || 1;
      pkg = {
        voteCount: individualVoteCount,
        bonusVotes: 0,
        price: individualVoteCount * pricePerVote * 100,
        name: `${individualVoteCount} Individual Vote${individualVoteCount !== 1 ? "s" : ""}`,
      };
    } else if (packageIndex !== undefined) {
      const votePackages = settings?.votePackages || [
        { name: "Starter Pack", voteCount: 500, bonusVotes: 0, price: 10 },
        { name: "Fan Pack", voteCount: 1000, bonusVotes: 300, price: 15 },
        { name: "Super Fan Pack", voteCount: 2000, bonusVotes: 600, price: 30 },
      ];
      if (packageIndex >= 0 && packageIndex < votePackages.length) {
        const vpkg = votePackages[packageIndex];
        pkg = { voteCount: vpkg.voteCount, bonusVotes: vpkg.bonusVotes || 0, price: vpkg.price * 100, name: vpkg.name };
      }
    }
    if (!pkg) {
      const firestorePkg = await firestoreVotePackages.get(packageId);
      if (firestorePkg && firestorePkg.isActive) {
        pkg = { voteCount: firestorePkg.voteCount, bonusVotes: firestorePkg.bonusVotes || 0, price: firestorePkg.price, name: firestorePkg.name };
      }
    }
    if (!pkg) throw Object.assign(new Error("Vote package not found"), { status: 404 });

    const totalVotes = pkg.voteCount + (pkg.bonusVotes || 0);
    const salesTaxPercent = settings?.salesTaxPercent || 0;
    const base = {
      comp,
      stage,
      pkg,
      totalVotes,
      subtotalCents: Math.max(0, Math.round(pkg.price)),
      salesTaxPercent,
    };
    if (!input.promoCode?.trim()) return applyGuestVoteDiscount(base);

    const promo = await resolveCheckoutPromoDiscount(input.promoCode, base.subtotalCents, {
      competitionId,
      purpose: "vote",
    });
    if (!promo) throw new VotePromoCodeError("This promo code is invalid or inactive.");
    return applyGuestVoteDiscount(base, promo);
  }

  async function resolveProviderPaymentAmount(input: {
    purpose: "join" | "nominate" | "host" | "vote";
    competitionId?: number;
    selectedPackageName?: string;
    promoCode?: string;
    packageId?: string;
    packageIndex?: number;
    individualVoteCount?: number;
    contestantId?: number;
    stageId?: string;
    source?: "online" | "in_person";
  }) {
    if (input.purpose === "vote") {
      if (!input.competitionId || !input.contestantId || !input.packageId) {
        throw Object.assign(new Error("Vote payment details are incomplete"), { status: 400 });
      }
      const charge = await resolveGuestVoteCharge({
        competitionId: input.competitionId,
        contestantId: input.contestantId,
        stageId: input.stageId,
        packageId: input.packageId,
        packageIndex: input.packageIndex,
        individualVoteCount: input.individualVoteCount,
        promoCode: input.promoCode,
        source: input.source,
      });
      return {
        amountCents: charge.amountCents,
        discountAmountCents: charge.discountAmountCents,
        promoCode: charge.promoCode,
        discountLabel: charge.discountLabel,
        description: `${charge.totalVotes} votes for ${charge.comp.title}`,
      };
    }
    if (input.purpose === "join") {
      const settings = await firestoreJoinSettings.get();
      if (settings.mode !== "purchase" || settings.price <= 0) {
        throw Object.assign(new Error("This join application does not require payment"), { status: 400 });
      }
      const promo = input.promoCode
        ? await resolveCheckoutPromoDiscount(input.promoCode, settings.price, {
            competitionId: input.competitionId ?? null,
            purpose: "join",
          })
        : null;
      if (input.promoCode && !promo) throw new VotePromoCodeError("This promo code is invalid or inactive.");
      return {
        amountCents: Math.max(0, settings.price - (promo?.discountAmountCents || 0)),
        discountAmountCents: promo?.discountAmountCents || 0,
        promoCode: promo?.code || null,
        discountLabel: promo?.discountLabel || null,
        description: "Join competition application",
      };
    }
    if (input.purpose === "nominate") {
      const settings = await firestoreJoinSettings.get();
      let nominationFee = settings.nominationFee;
      let resolvedCompetitionId: number | null = null;
      if (input.competitionId !== undefined) {
        const competitionId = Number(input.competitionId);
        if (!Number.isSafeInteger(competitionId) || competitionId <= 0) {
          throw Object.assign(new Error("Invalid competition"), { status: 400 });
        }
        const competition = await storage.getCompetition(competitionId);
        if (!competition) throw Object.assign(new Error("Competition not found"), { status: 404 });
        resolvedCompetitionId = competitionId;
        nominationFee = getCompetitionNominationFeeCents(competition.nominationFee, nominationFee);
      }
      const promo = input.promoCode
        ? await resolveCheckoutPromoDiscount(input.promoCode, nominationFee, {
            competitionId: resolvedCompetitionId,
            purpose: "nominate",
          })
        : null;
      if (input.promoCode && !promo) throw new VotePromoCodeError("This promo code is invalid or inactive.");
      return {
        amountCents: Math.max(0, nominationFee - (promo?.discountAmountCents || 0)),
        discountAmountCents: promo?.discountAmountCents || 0,
        promoCode: promo?.code || null,
        discountLabel: promo?.discountLabel || null,
        description: "Competition nomination fee",
      };
    }
    const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
    const packages = settingsDoc.data()?.hostingPackages || [
      { name: "Starter", price: 49 },
      { name: "Pro", price: 149 },
      { name: "Premium", price: 399 },
    ];
    const selected = packages.find((pkg: any) => pkg.name === input.selectedPackageName);
    if (!selected || Number(selected.price) <= 0) {
      throw Object.assign(new Error("Invalid paid hosting package"), { status: 400 });
    }
    const baseAmountCents = Math.round(Number(selected.price) * 100);
    const promo = input.promoCode
      ? await resolveCheckoutPromoDiscount(input.promoCode, baseAmountCents, {
          competitionId: input.competitionId ?? null,
          purpose: "host",
        })
      : null;
    if (input.promoCode && !promo) throw new VotePromoCodeError("This promo code is invalid or inactive.");
    return {
      amountCents: Math.max(0, baseAmountCents - (promo?.discountAmountCents || 0)),
      discountAmountCents: promo?.discountAmountCents || 0,
      promoCode: promo?.code || null,
      discountLabel: promo?.discountLabel || null,
      description: `Host package: ${selected.name}`,
    };
  }

  async function validateCheckoutCode(input: z.infer<typeof paymentCodeValidationSchema>) {
    const code = input.code.trim().toUpperCase();
    let voteCharge: Awaited<ReturnType<typeof resolveGuestVoteCharge>> | null = null;
    let amountCents: number;
    let subtotalCents: number;
    if (input.purpose === "vote") {
      if (!input.competitionId || !input.contestantId || !input.packageId) {
        throw Object.assign(new Error("Vote payment details are incomplete"), { status: 400 });
      }
      voteCharge = await resolveGuestVoteCharge({
        competitionId: input.competitionId,
        contestantId: input.contestantId,
        stageId: input.stageId,
        packageId: input.packageId,
        packageIndex: input.packageIndex,
        individualVoteCount: input.individualVoteCount,
        source: input.source,
      });
      amountCents = voteCharge.amountCents;
      subtotalCents = voteCharge.subtotalCents;
    } else {
      const providerCharge = await resolveProviderPaymentAmount({ ...input, promoCode: undefined });
      amountCents = providerCharge.amountCents;
      subtotalCents = providerCharge.amountCents;
    }

    const appPromo = await resolveAppManagedPromoDiscountForCheckout(code, subtotalCents, {
      competitionId: input.competitionId ?? null,
      purpose: input.purpose,
    });
    if (appPromo) {
      const quote = voteCharge ? applyGuestVoteDiscount(voteCharge, appPromo) : null;
      const discountAmountCents = Math.min(subtotalCents, appPromo.discountAmountCents);
      const totalAmountCents = quote?.amountCents ?? subtotalCents - discountAmountCents;
      return {
        valid: true,
        kind: "discount" as const,
        code: appPromo.code,
        discountLabel: appPromo.discountLabel,
        subtotalCents,
        discountAmountCents,
        discountedSubtotalCents: subtotalCents - discountAmountCents,
        taxAmountCents: quote?.taxAmountCents ?? 0,
        totalAmountCents,
      };
    }

    const referralCode = await resolveReferralTrackingCode(code, input.competitionId);
    if (referralCode) {
      return {
        valid: true,
        kind: "referral" as const,
        code: referralCode,
        discountLabel: null,
        subtotalCents,
        discountAmountCents: 0,
        discountedSubtotalCents: subtotalCents,
        taxAmountCents: voteCharge?.taxAmountCents ?? 0,
        totalAmountCents: amountCents,
      };
    }

    const paymentConfig = await getBuyerPaymentConfig();
    const stripePromo = paymentConfig.provider === "stripe"
      ? await resolveStripePromoDiscount(await getStripeBuyerClient(), code, subtotalCents)
      : null;
    if (!stripePromo) {
      return { valid: false, message: "This promo or referral code is invalid or inactive." };
    }

    const quote = voteCharge ? applyGuestVoteDiscount(voteCharge, stripePromo) : null;
    const discountAmountCents = Math.min(subtotalCents, stripePromo.discountAmountCents);
    return {
      valid: true,
      kind: "discount" as const,
      code: stripePromo.code,
      discountLabel: stripePromo.discountLabel,
      subtotalCents,
      discountAmountCents,
      discountedSubtotalCents: subtotalCents - discountAmountCents,
      taxAmountCents: quote?.taxAmountCents ?? 0,
      totalAmountCents: quote?.amountCents ?? subtotalCents - discountAmountCents,
    };
  }

  app.post("/api/payment/validate-code", async (req, res) => {
    const parsed = paymentCodeValidationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: "Invalid payment code request" });
    }
    try {
      const quote = await validateCheckoutCode(parsed.data);
      if (quote.valid && quote.kind === "discount" && quote.totalAmountCents > 0 && quote.totalAmountCents < 50) {
        return res.json({
          valid: false,
          message: "This discount leaves less than Stripe’s $0.50 minimum payment due.",
        });
      }
      return res.json(quote);
    } catch (error: any) {
      return res.status(error.status || 500).json({
        valid: false,
        message: error.message || "Could not validate the code.",
      });
    }
  });

  app.post("/api/payment-provider/stripe-intent", async (req, res) => {
    try {
      const input = req.body || {};
      const purpose = input.purpose as "join" | "nominate" | "host" | "vote";
      if (!["join", "nominate", "host", "vote"].includes(purpose)) return res.status(400).json({ message: "Invalid payment purpose" });
      const charge = await resolveProviderPaymentAmount({ ...input, purpose });

      const config = await getBuyerPaymentConfig();
      if (config.provider !== "stripe") return res.status(409).json({ message: "Stripe is not the active payment provider." });
      if (charge.amountCents === 0) {
        return res.status(409).json({ message: "This purchase is fully discounted and does not need a Stripe payment intent." });
      }
      if (charge.amountCents > 0 && charge.amountCents < 50) {
        return res.status(400).json({ message: "The discounted total is below Stripe’s minimum card payment of $0.50." });
      }
      const stripe = await getStripeBuyerClient();
      const intent = await createQuestStripeIntent(stripe, {
        idempotencyKey: String(input.idempotencyKey || ""),
        order: {
          ...input,
          purpose,
          ...(input.promoCode
            ? { promoDiscountAmountCents: charge.discountAmountCents }
            : {}),
        },
        amountCents: charge.amountCents,
        email: typeof input.email === "string" ? input.email : undefined,
        billingAddress: input.billingAddress,
        ip: req.ip || "unknown",
        description: charge.description,
      });
      res.json({ clientSecret: intent.client_secret, paymentIntentId: intent.id, provider: "stripe" });
    } catch (error: any) {
      console.error("Provider Stripe intent creation error:", error);
      res.status(error.status || 500).json({ message: error.message || "Unable to start Stripe checkout" });
    }
  });

  // Block all legacy new-payment/capture entry points, including stale clients.
  // Historical records, webhooks, and admin refund routes remain available.
  app.post([
    "/api/payment-provider/paypal-order",
    "/api/guest/checkout/paypal-order",
    "/api/oc/paypal-capture",
  ], (_req, res) => {
    res.status(410).json({ message: "Quest Stripe is the only supported checkout provider." });
  });

  app.post("/api/payment-provider/paypal-order", async (req, res) => {
    try {
      const input = req.body || {};
      const purpose = input.purpose as "join" | "nominate" | "host" | "vote";
      if (!["join", "nominate", "host", "vote"].includes(purpose)) return res.status(400).json({ message: "Invalid payment purpose" });
      const charge = await resolveProviderPaymentAmount({ ...input, purpose });

      // ── Route through OC when integration token is configured ──────────────
      if (isOCAdapterConfigured()) {
        const questOrderId = String(input.idempotencyKey || `${purpose}-${Date.now()}`);
        const ocPayment = await createOCPayment({
          provider: "paypal",
          amountCents: charge.amountCents,
          questOrderId,
          description: charge.description,
          idempotencyKey: questOrderId,
        });
        return res.json({
          approvalUrl: ocPayment.approvalUrl,
          ocPaymentId: ocPayment.ocPaymentId,
          provider: "oc-paypal",
        });
      }

      const config = await getBuyerPaymentConfig();
      if (config.provider !== "paypal") return res.status(409).json({ message: "PayPal is not the active payment provider." });
      const token = await getPayPalAccessToken(config);
      const response = await tracedProviderFetch("paypal", "create-order", `${getPayPalApiBase(config.paypalEnvironment)}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": String(input.idempotencyKey || ""),
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: String(input.idempotencyKey || ""),
            custom_id: purpose,
            description: charge.description,
            amount: { currency_code: "USD", value: (charge.amountCents / 100).toFixed(2) },
          }],
          application_context: {
            brand_name: "The Quest",
            user_action: "PAY_NOW",
            return_url: String(input.returnUrl || ""),
            cancel_url: String(input.cancelUrl || ""),
          },
        }),
      });
      if (!response.ok) throw new Error(`PayPal order creation failed (${response.status}).`);
      const order = await response.json() as { id: string; links?: Array<{ rel: string; href: string }> };
      res.json({ orderId: order.id, approvalUrl: order.links?.find((link) => link.rel === "approve")?.href || null });
    } catch (error: any) {
      console.error("Provider PayPal order creation error:", error);
      res.status(error.status || 500).json({ message: error.message || "Unable to start PayPal checkout" });
    }
  });

  app.post("/api/guest/checkout/stripe-intent", async (req, res) => {
    try {
      const parsed = guestPaymentSetupSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid checkout data" });
      const charge = await resolveGuestVoteCharge(parsed.data);

      const config = await getBuyerPaymentConfig();
      if (config.provider !== "stripe") return res.status(409).json({ message: "Stripe is not the active payment provider." });
      if (charge.amountCents === 0) {
        return res.status(409).json({ message: "This purchase is fully discounted and does not need a Stripe payment intent." });
      }
      if (charge.amountCents < 50) {
        return res.status(400).json({ message: "The discounted total is below Stripe’s minimum card payment of $0.50." });
      }
      const stripe = await getStripeBuyerClient();
      const intent = await createQuestStripeIntent(stripe, {
        idempotencyKey: parsed.data.idempotencyKey,
        order: {
          ...parsed.data,
          purpose: "vote",
          ...(charge.promoCode ? { promoDiscountAmountCents: charge.discountAmountCents } : {}),
        },
        amountCents: charge.amountCents,
        email: parsed.data.email,
        billingAddress: req.body.billingAddress,
        ip: req.ip || "unknown",
        description: `${charge.totalVotes} votes for ${charge.comp.title}`,
      });
      void logError({
        errorType: "payment",
        severity: "info",
        message: "Payment intent created (vote)",
        endpoint: req.path,
        method: "POST",
        idempotencyKey: `payment-intent-created:${intent.id}`,
        context: createErrorContext({
          paymentIntentId: intent.id,
          amountCents: charge.amountCents,
          competitionId: parsed.data.competitionId,
          ip: req.ip,
        }),
      });
      res.json({ clientSecret: intent.client_secret, paymentIntentId: intent.id, provider: "stripe" });
    } catch (error: any) {
      console.error("Stripe intent creation error:", error);
      void logError({
        errorType: "payment",
        severity: "error",
        message: `Payment intent failed (vote): ${String(error?.message || "unknown").slice(0, 300)}`,
        stackTrace: error?.stack,
        endpoint: req.path,
        method: "POST",
        statusCode: error?.status || 500,
        context: createErrorContext({
          stripeType: error?.type,
          stripeCode: error?.code,
          ip: req.ip,
        }),
      });
      res.status(error.status || 500).json({ message: error.message || "Unable to start Stripe checkout" });
    }
  });

  app.post("/api/guest/checkout/validate-code", async (req, res) => {
    try {
      const parsed = guestCodeValidationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid code validation data" });
      }
      const quote = await validateCheckoutCode({ purpose: "vote", ...parsed.data });
      if (quote.valid && quote.kind === "discount" && quote.totalAmountCents > 0 && quote.totalAmountCents < 50) {
        return res.json({
          valid: false,
          message: "This discount leaves less than Stripe’s $0.50 minimum payment due for this vote package.",
        });
      }
      return res.json(quote);
    } catch (error: any) {
      console.error("Vote checkout code validation error:", error);
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: "Unable to validate this code right now." });
    }
  });

  app.post("/api/guest/checkout/paypal-order", async (req, res) => {
    try {
      const parsed = guestPaymentSetupSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid checkout data" });
      const charge = await resolveGuestVoteCharge(parsed.data);

      // ── Route through OC when integration token is configured ──────────────
      if (isOCAdapterConfigured()) {
        const ocPayment = await createOCPayment({
          provider: "paypal",
          amountCents: Math.round(charge.amountInDollars * 100),
          questOrderId: parsed.data.idempotencyKey,
          description: `${charge.totalVotes} votes for ${charge.comp.title}`,
          idempotencyKey: parsed.data.idempotencyKey,
        });
        return res.json({
          approvalUrl: ocPayment.approvalUrl,
          ocPaymentId: ocPayment.ocPaymentId,
          provider: "oc-paypal",
        });
      }

      const config = await getBuyerPaymentConfig();
      if (config.provider !== "paypal") return res.status(409).json({ message: "PayPal is not the active payment provider." });
      const token = await getPayPalAccessToken(config);
      const response = await tracedProviderFetch("paypal", "create-order", `${getPayPalApiBase(config.paypalEnvironment)}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": parsed.data.idempotencyKey,
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: parsed.data.idempotencyKey,
            custom_id: `${parsed.data.competitionId}:${parsed.data.contestantId}`,
            description: `${charge.totalVotes} votes for ${charge.comp.title}`,
            amount: { currency_code: "USD", value: charge.amountInDollars.toFixed(2) },
          }],
          application_context: {
            brand_name: "The Quest",
            user_action: "PAY_NOW",
            return_url: `${process.env.SITE_URL || ""}/checkout/${parsed.data.competitionId}/${parsed.data.contestantId}?paypalReturn=1`,
            cancel_url: `${process.env.SITE_URL || ""}/checkout/${parsed.data.competitionId}/${parsed.data.contestantId}?paypalCancel=1`,
          },
        }),
      });
      if (!response.ok) throw new Error(`PayPal order creation failed (${response.status}).`);
      const order = await response.json() as { id: string; links?: Array<{ rel: string; href: string }> };
      res.json({ orderId: order.id, approvalUrl: order.links?.find((link) => link.rel === "approve")?.href || null });
    } catch (error: any) {
      console.error("PayPal order creation error:", error);
      res.status(error.status || 500).json({ message: error.message || "Unable to start PayPal checkout" });
    }
  });

  // ── OC PayPal capture — called after buyer returns from PayPal approval ─────
  // The frontend stores ocPaymentId in sessionStorage before the redirect, then
  // calls this endpoint on return to capture the approved PayPal order.
  app.post("/api/oc/paypal-capture", async (req, res) => {
    try {
      if (!isOCAdapterConfigured()) {
        return res.status(503).json({ message: "OC integration is not configured." });
      }
      const { ocPaymentId } = req.body || {};
      if (!ocPaymentId || typeof ocPaymentId !== "string") {
        return res.status(400).json({ message: "ocPaymentId is required." });
      }
      const result = await captureOCPayPalPayment(ocPaymentId);
      res.json(result);
    } catch (error: any) {
      console.error("[oc/paypal-capture] error:", error.message);
      res.status(error.status || 500).json({ message: error.message || "Could not capture PayPal payment." });
    }
  });

  // ── OC payment refund — admin-initiated refund via OC ──────────────────────
  app.post("/api/oc/payments/:ocPaymentId/refund", firebaseAuth, requireAdmin, async (req: any, res: any) => {
    try {
      if (!isOCAdapterConfigured()) {
        return res.status(503).json({ message: "OC integration is not configured." });
      }
      const { ocPaymentId } = req.params;
      const { amountCents, reason } = req.body || {};
      const result = await refundOCPayment(ocPaymentId, { amountCents, reason });
      res.json(result);
    } catch (error: any) {
      console.error("[oc/refund] error:", error.message);
      res.status(error.status || 500).json({ message: error.message || "Could not process refund." });
    }
  });

  app.post("/api/guest/checkout", async (req, res) => {
    try {
      const parsed = guestCheckoutSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid data" });
      }

      const { name, email, competitionId, contestantId, stageId, packageId, packageIndex, individualVoteCount, createAccount, dataDescriptor, dataValue, stripePaymentIntentId, paypalOrderId, referralCode, promoCode, billingAddress } = parsed.data;
      const checkoutOcPaymentId = typeof req.body?.ocPaymentId === "string" ? req.body.ocPaymentId : undefined;

      let resolvedRefCode: string | null = referralCode || null;
      if (referralCode) {
        try {
          const resolved = await firestoreReferrals.resolveCode(referralCode);
          resolvedRefCode = resolved?.code || await resolveReferralTrackingCode(referralCode, competitionId) || referralCode;
        } catch (e) {
          console.error("Referral resolve error in checkout:", e);
        }
      }

      const providerConfig = await getBuyerPaymentConfig();
      const activeProvider = providerConfig.provider;
      if (promoCode && (checkoutOcPaymentId || activeProvider !== "stripe")) {
        return res.status(409).json({ message: "Stripe discount codes can only be used with direct Stripe checkout." });
      }
      let chargeData = await resolveGuestVoteCharge({
        competitionId,
        contestantId,
        stageId,
        packageId,
        packageIndex,
        individualVoteCount,
        source: parsed.data.source,
        // The setup endpoint checks the source before redirecting to an external
        // processor. Once payment is authorized, do not reject fulfillment if
        // the host toggled in-person-only while the buyer was completing checkout.
        enforceInPersonOnly: !(stripePaymentIntentId || paypalOrderId || checkoutOcPaymentId),
      });
      let { comp, stage, pkg, totalVotes, subtotalDollars, discountedSubtotalDollars, salesTaxPercent, taxAmount, amountInDollars } = chargeData;
      const useChargeData = (nextChargeData: typeof chargeData) => {
        chargeData = nextChargeData;
        ({ comp, stage, pkg, totalVotes, subtotalDollars, discountedSubtotalDollars, salesTaxPercent, taxAmount, amountInDollars } = chargeData);
      };
      const packageKey = `${packageId}:${packageIndex ?? ""}:${individualVoteCount ?? ""}:stage:${stageId || "overall"}`;

      let secured: any;
      // ── OC-routed payment verification ───────────────────────────────────────
      if (checkoutOcPaymentId && isOCAdapterConfigured()) {
        const ocPayment = await getOCPayment(checkoutOcPaymentId);
        const expectedCents = Math.round(amountInDollars * 100);
        if (ocPayment.status !== "paid" || (ocPayment.amountCents && ocPayment.amountCents !== expectedCents)) {
          return res.status(400).json({ message: "OC payment has not completed for this order." });
        }
        const transactionId = ocPayment.stripePaymentIntentId || `oc_${checkoutOcPaymentId}`;
        const reservation = await reservePayment({
          idempotencyKey: parsed.data.idempotencyKey,
          route: "/api/guest/checkout",
          amountCents: expectedCents,
          ownerKey: `email:${email.toLowerCase().trim()}`,
          packageKey,
          competitionId,
          contestantId,
          customerEmail: email,
          customerName: name,
        });
        if (reservation.state === "completed") return res.status(200).json({ ...(reservation.response as object), idempotentReplay: true });
        if (reservation.state !== "reserved") throw Object.assign(new Error("This payment request is already processing"), { status: 409 });
        await markPaymentCharged(reservation.paymentId, transactionId, { provider: "stripe", paymentIntentId: transactionId, ocPaymentId: checkoutOcPaymentId });
        secured = { replay: false, paymentId: reservation.paymentId, charge: { transactionId } };
      } else if (activeProvider === "stripe" && parsed.data.stripePaymentIntentId) {
        const stripe = await getStripeBuyerClient();
        const intent = await stripe.paymentIntents.retrieve(parsed.data.stripePaymentIntentId);
        const promoDiscountAmountCents = intent.metadata.promoDiscountAmountCents
          ? Number(intent.metadata.promoDiscountAmountCents)
          : 0;
        if (!Number.isSafeInteger(promoDiscountAmountCents) || promoDiscountAmountCents < 0) {
          throw Object.assign(new Error("Stripe payment has invalid promo discount metadata."), { status: 400 });
        }
        const normalizedPromoCode = promoCode?.trim().toUpperCase() || "";
        useChargeData(applyGuestVoteDiscount(chargeData, normalizedPromoCode
          ? { code: normalizedPromoCode, discountAmountCents: promoDiscountAmountCents }
          : null));
        assertQuestStripePayment(intent, {
          idempotencyKey: parsed.data.idempotencyKey,
          amountCents: chargeData.amountCents,
          order: {
            ...parsed.data,
            purpose: "vote",
            ...(normalizedPromoCode ? { promoDiscountAmountCents } : {}),
          },
        });
        const reservation = await reservePayment({
          idempotencyKey: parsed.data.idempotencyKey,
          route: "/api/guest/checkout",
          amountCents: chargeData.amountCents,
          ownerKey: `email:${email.toLowerCase().trim()}`,
          packageKey,
          competitionId,
          contestantId,
          customerEmail: email,
          customerName: name,
        });
        if (reservation.state === "completed") return res.status(200).json({ ...(reservation.response as object), idempotentReplay: true });
        if (reservation.state !== "reserved") throw Object.assign(new Error("This payment request is already processing"), { status: 409 });
        await markPaymentCharged(reservation.paymentId, intent.id, { provider: "stripe", paymentIntentId: intent.id });
        secured = { replay: false, paymentId: reservation.paymentId, charge: { transactionId: intent.id } };
      } else if (activeProvider === "stripe" && promoCode) {
        useChargeData(await resolveGuestVoteCharge({ ...parsed.data }));
        if (chargeData.amountCents !== 0) {
          return res.status(400).json({ message: "A Stripe payment intent is required for a purchase with an amount due." });
        }
        const reservation = await reservePayment({
          idempotencyKey: parsed.data.idempotencyKey,
          route: "/api/guest/checkout",
          amountCents: 0,
          ownerKey: `email:${email.toLowerCase().trim()}`,
          packageKey,
          competitionId,
          contestantId,
          customerEmail: email,
          customerName: name,
        });
        if (reservation.state === "completed") return res.status(200).json({ ...(reservation.response as object), idempotentReplay: true });
        if (reservation.state !== "reserved") throw Object.assign(new Error("This payment request is already processing"), { status: 409 });
        secured = {
          replay: false,
          paymentId: reservation.paymentId,
          charge: { transactionId: `discount_${reservation.paymentId}` },
        };
      } else if (activeProvider === "paypal" && parsed.data.paypalOrderId) {
        const token = await getPayPalAccessToken(providerConfig);
        const captureResponse = await tracedProviderFetch("paypal", "capture-order", `${getPayPalApiBase(providerConfig.paypalEnvironment)}/v2/checkout/orders/${encodeURIComponent(parsed.data.paypalOrderId)}/capture`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        });
        if (!captureResponse.ok) return res.status(400).json({ message: "PayPal could not complete this payment." });
        const capture = await captureResponse.json() as any;
        const captureUnit = capture.purchase_units?.[0];
        const capturedAmount = captureUnit?.payments?.captures?.[0]?.amount?.value;
          if (capture.status !== "COMPLETED" || Number(capturedAmount) !== amountInDollars) {
          return res.status(400).json({ message: "PayPal payment amount could not be verified." });
        }
        const reservation = await reservePayment({
          idempotencyKey: parsed.data.idempotencyKey,
          route: "/api/guest/checkout",
          amountCents: Math.round(amountInDollars * 100),
          ownerKey: `email:${email.toLowerCase().trim()}`,
          packageKey,
          competitionId,
          contestantId,
          customerEmail: email,
          customerName: name,
        });
        if (reservation.state === "completed") return res.status(200).json({ ...(reservation.response as object), idempotentReplay: true });
        if (reservation.state !== "reserved") throw Object.assign(new Error("This payment request is already processing"), { status: 409 });
        const transactionId = `paypal_${parsed.data.paypalOrderId}`;
        await markPaymentCharged(reservation.paymentId, transactionId, { provider: "paypal", orderId: parsed.data.paypalOrderId });
        secured = { replay: false, paymentId: reservation.paymentId, charge: { transactionId } };
      } else {
        if (!dataDescriptor || !dataValue) return res.status(400).json({ message: "Payment token is required" });
        secured = await secureAuthorizeCharge(req, {
          route: "/api/guest/checkout", amountDollars: amountInDollars,
          ownerKey: `email:${email.toLowerCase().trim()}`, packageKey,
          competitionId, contestantId, dataDescriptor, dataValue,
          stripePaymentIntentId, paypalOrderId,
          description: `${totalVotes} votes for ${comp.title}${stage ? ` — ${stage.name}` : ""}`, customerEmail: email, customerName: name,
          billingAddress,
        });
      }
      if (secured.replay) return res.status(200).json({ ...(secured.response as object), idempotentReplay: true });
      const paymentId = secured.paymentId;
      const chargeResult = secured.charge;

      let viewerId: string | null = null;
      if (createAccount) {
        const viewer = await firestoreViewerProfiles.getOrCreate(email, name);
        viewerId = viewer.id;
        await firestoreViewerProfiles.recordPurchase(viewer.id, totalVotes, chargeData.discountedSubtotalCents);
      }

      const purchase = await firestoreVotePurchases.create({
        userId: null,
        viewerId,
        guestEmail: email.toLowerCase().trim(),
        guestName: name.trim(),
        competitionId,
        contestantId,
        stageId: stageId || null,
        source: parsed.data.source || "online",
        voteCount: totalVotes,
        amount: Math.round(amountInDollars * 100),
        transactionId: chargeResult.transactionId,
        refCode: resolvedRefCode,
        promoCode: chargeData.promoCode,
        promoDiscountAmount: chargeData.discountAmountCents,
      });

      await storage.castBulkVotes({
        contestantId,
        competitionId,
        stageId: stageId || null,
        userId: viewerId || `guest_${purchase.id}`,
        purchaseId: purchase.id,
        voteCount: totalVotes,
        source: parsed.data.source || "online",
        refCode: resolvedRefCode,
      });
      invalidatePublicResponseCache("stats:total-votes");

      // Votes are recorded: close out the payment immediately so nothing after
      // this point (referrals, receipt email) can leave it stuck as "charged".
      const response = {
        success: true,
        purchase,
        transactionId: chargeResult.transactionId,
        votesAdded: totalVotes,
        accountCreated: createAccount,
        viewerId,
      };
      await completePayment(paymentId, response);

      try {
      if (resolvedRefCode) {
        try {
          await firestoreReferrals.trackReferralVote(resolvedRefCode, email, totalVotes);
        } catch (e) {
          console.error("Referral tracking error in checkout:", e);
        }

        // Track referral code redemption with Chronic Brands USA (non-blocking)
        trackChronicBrandsPromo({
          code: resolvedRefCode,
          orderNumber: chargeResult.transactionId,
          orderValue: String(amountInDollars),
          discountAmount: "0.00",
          customerName: name?.trim(),
          customerEmail: email?.toLowerCase().trim(),
          notes: `Vote package: ${pkg.name} (${totalVotes} votes) for ${comp.title}`,
        }).catch((err: any) => console.warn("[ChronicBrands] Checkout referral tracking failed (non-blocking):", err.message));
      }


      if (await isEmailConfigured() && email) {
        const contestant = (await storage.getContestantsByCompetition(competitionId))
          .find((entry) => entry.id === contestantId);
        const contestantName = contestant?.talentProfile?.displayName || undefined;
        sendPurchaseReceipt({
          to: email,
          buyerName: name,
          items: [
            { description: pkg.name, amount: `$${subtotalDollars.toFixed(2)}` },
            ...(chargeData.discountAmountCents > 0
              ? [{ description: `Promo discount (${chargeData.promoCode})`, amount: `−$${(chargeData.discountAmountCents / 100).toFixed(2)}` }]
              : []),
          ],
          total: `$${amountInDollars.toFixed(2)}`,
          tax: salesTaxPercent > 0 ? `$${taxAmount.toFixed(2)}` : undefined,
          transactionId: chargeResult.transactionId,
          competitionName: comp.title,
          contestantName,
        }).catch(err => console.error("Receipt email send failed:", err));
      }
      } catch (postError) {
        console.error("Post-purchase follow-up failed (votes already applied):", postError);
      }
      if (purchase.amount > 0) {
        void queueOCPurchase({
          eventId: `vote_${purchase.id}:paid:${chargeResult.transactionId}`,
          purchaseId: `vote_${purchase.id}`,
          orderId: chargeResult.transactionId,
          amountCents: purchase.amount,
          taxCents: chargeData.taxAmountCents,
          customer: { email: email.toLowerCase().trim(), name: name.trim() },
          items: [{
            sku: `vote-package-${packageId}`,
            name: pkg.name,
            quantity: 1,
            amountCents: chargeData.discountedSubtotalCents,
          }],
          paymentMethod: "card",
          occurredAt: new Date().toISOString(),
          externalReferences: {
            sourcePaymentId: paymentId,
            sourcePath: "/api/guest/checkout",
            competitionId: String(competitionId),
            contestantId: String(contestantId),
          },
        }).catch((error) => console.warn("[OCPurchaseFeed] Vote purchase enqueue failed:", error instanceof Error ? error.message : String(error)));
      }
      res.status(201).json(response);
    } catch (error: any) {
      console.error("Guest checkout error:", error);
      if (error.errorMessage) {
        return res.status(400).json({ message: `Payment failed: ${error.errorMessage}` });
      }
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: "Checkout failed. Please try again." });
    }
  });

  const guestLookupSchema = z.object({
    name: z.string().min(1, "Name is required"),
    email: z.string().email("Valid email is required"),
  });

  app.post("/api/guest/lookup", async (req, res) => {
    try {
      const parsed = guestLookupSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0]?.message || "Invalid data" });
      }

      const { name, email } = parsed.data;
      const viewer = await firestoreViewerProfiles.lookup(email, name);
      if (!viewer) {
        return res.status(404).json({ message: "No account found with that name and email. Make sure they match exactly what you used at checkout." });
      }

      const purchases = await firestoreVotePurchases.getByViewer(viewer.id);

      const purchaseDetails = [];
      for (const p of purchases) {
        const comp = await storage.getCompetition(p.competitionId);
        purchaseDetails.push({
          ...p,
          competitionTitle: comp?.title || "Unknown Competition",
          competitionCategory: comp?.category || "",
        });
      }

      res.json({
        viewer,
        purchases: purchaseDetails,
      });
    } catch (error: any) {
      console.error("Guest lookup error:", error);
      res.status(500).json({ message: "Lookup failed" });
    }
  });


  app.get("/api/platform-settings", async (_req, res) => {
    try {
      const db = getFirestore();
      const doc = await db.collection("platformSettings").doc("global").get();
      const defaults = {
          hostingPackages: [
            { name: "Starter", price: 49, maxContestants: 5, revenueSharePercent: 20, description: "Up to 5 competitors per event" },
            { name: "Pro", price: 149, maxContestants: 15, revenueSharePercent: 35, description: "Up to 15 competitors per event" },
            { name: "Premium", price: 399, maxContestants: 25, revenueSharePercent: 50, description: "25+ competitors with top revenue share" },
          ],
          votePackages: [
            { name: "Starter Pack", voteCount: 500, bonusVotes: 0, price: 10, description: "500 votes to support your favorite" },
            { name: "Fan Pack", voteCount: 1000, bonusVotes: 300, price: 15, description: "1,000 votes + 300 bonus votes" },
            { name: "Super Fan Pack", voteCount: 2000, bonusVotes: 600, price: 30, description: "2,000 votes + 600 bonus votes" },
          ],
          salesTaxPercent: 0,
          maxImagesPerContestant: 10,
          maxVideosPerContestant: 3,
          defaultVoteCost: 0,
          freeVotesPerDay: 5,
          freeVoteMultiplier: 60,
          votePricePerVote: 1,
          joinPrice: 0,
          hostPrice: 0,
        };
      if (!doc.exists) {
        res.json(defaults);
        return;
      }
      res.json({ ...defaults, ...doc.data() });
    } catch (error: any) {
      console.error("Platform settings error:", error);
      res.status(500).json({ message: "Failed to get platform settings" });
    }
  });

  app.put("/api/admin/platform-settings", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const fsDb = getFirestore();
      const settings = req.body;
      await fsDb.collection("platformSettings").doc("global").set(settings, { merge: true });

      if (settings.defaultVoteCost !== undefined && settings.defaultVoteCost > 0) {
        const minVoteCost = settings.defaultVoteCost;
        const allComps = await firestoreCompetitions.getAll();
        let enforced = 0;
        for (const comp of allComps) {
          if ((comp.voteCost ?? 0) < minVoteCost) {
            await firestoreCompetitions.update(comp.id, { voteCost: minVoteCost });
            enforced++;
          }
        }
        if (enforced > 0) {
          console.log(`[Settings] Enforced min vote cost $${minVoteCost} on ${enforced} competitions`);
        }
      }

      res.json({ message: "Settings saved", ...settings });
    } catch (error: any) {
      console.error("Save platform settings error:", error);
      res.status(500).json({ message: "Failed to save platform settings" });
    }
  });

  app.post("/api/home/contact", async (req, res) => {
    const { name, email, phone, message } = req.body;
    if (!name || !email || !message) return res.status(400).json({ message: "Name, email and message are required." });
    const sent = await sendContactEmail({ name, email, phone, message });
    res.json({ ok: true, sent });
  });

  async function nonprofitLiveryDefault(imageKey: string) {
    const textItem = nonprofitPageTextLiveryDefaults().find((item) => item.imageKey === imageKey);
    if (textItem) return textItem;

    const profiles = await storage.getAllTalentProfiles();
    const organizationNames = new Set<string>([
      ...FEATURED_NONPROFIT_ORGANIZATIONS.map((organization) => organization.name),
      ...collectPublicNonprofitOrganizations(profiles).map((organization) => organization.name),
    ]);
    const organization = [...organizationNames].find((name) => nonprofitLogoMediaKey(name) === imageKey);
    return organization ? nonprofitLogoLiveryDefault(organization) : null;
  }

  async function ensureAdminNonprofitLiverySlot(
    imageKey: string,
    itemType: "media" | "text",
  ) {
    const existing = await storage.getLiveryByKey(imageKey);
    if (existing) return existing;
    const fallback = await nonprofitLiveryDefault(imageKey);
    if (!fallback || fallback.itemType !== itemType) return null;
    return storage.upsertLivery(fallback);
  }

  app.get("/api/nonprofits/public", async (_req, res) => {
    try {
      const profiles = await storage.getAllTalentProfiles();
      res.setHeader("Cache-Control", "no-store");
      res.json(collectPublicNonprofitOrganizations(profiles));
    } catch (error: any) {
      console.error("Public nonprofit roster error:", error);
      res.status(500).json({ message: "Could not load the nonprofit roster" });
    }
  });

  app.get("/api/nonprofits/gallery", async (_req, res) => {
    try {
      const items = await storage.getAllLivery();
      const gallery = items
        .filter((item) => item.itemType === "gallery" && Boolean(item.imageUrl))
        .map((item) => ({
          id: item.imageKey,
          title: item.galleryTitle || item.label,
          caption: item.galleryCaption || null,
          organizationName: item.organizationName || null,
          mediaUrl: item.imageUrl!,
          mediaType: item.mediaType === "video" ? "video" as const : "image" as const,
          embedUrl: item.mediaType === "video" ? nonprofitGalleryEmbedUrl(item.imageUrl!) : null,
          createdAt: item.createdAt || "",
        }))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      setPublicCacheHeaders(res, 30);
      res.json(gallery);
    } catch (error: any) {
      console.error("Public nonprofit gallery error:", error);
      res.status(500).json({ message: "Could not load the nonprofit gallery" });
    }
  });

  app.get("/api/livery", async (_req, res) => {
    const items = await getCachedPublicResponse("livery", 5 * 60_000, async () => {
      const [savedItems, profiles] = await Promise.all([
        storage.getAllLivery(),
        storage.getAllTalentProfiles(),
      ]);
      const organizationNames = new Set<string>([
        ...FEATURED_NONPROFIT_ORGANIZATIONS.map((organization) => organization.name),
        ...collectPublicNonprofitOrganizations(profiles).map((organization) => organization.name),
      ]);
      const defaults = [
        ...nonprofitPageTextLiveryDefaults(),
        ...[...organizationNames].map(nonprofitLogoLiveryDefault),
      ];
      const byKey = new Map(defaults.map((item) => [item.imageKey, item]));
      for (const item of savedItems) byKey.set(item.imageKey, item);
      return [...byKey.values()].sort((left, right) => left.label.localeCompare(right.label));
    });
    setPublicCacheHeaders(res, 60);
    res.json(items);
  });

  app.post("/api/admin/nonprofits/gallery", firebaseAuth, requireAdmin, liveryUpload.single("image"), async (req, res) => {
    try {
      const title = typeof req.body.title === "string" ? req.body.title.trim().slice(0, 120) : "";
      const caption = typeof req.body.caption === "string" ? req.body.caption.trim().slice(0, 600) : "";
      const organizationName = typeof req.body.organizationName === "string"
        ? req.body.organizationName.trim().replace(/\s+/g, " ").slice(0, 180)
        : "";
      if (!title) return res.status(400).json({ message: "A gallery title is required." });

      const galleryId = `nonprofit_gallery_${randomUUID()}`;
      let mediaUrl = "";
      let mediaType: "image" | "video";

      if (req.file) {
        if (req.file.size > 35 * 1024 * 1024) {
          return res.status(413).json({ message: "Gallery uploads must be 35 MB or smaller." });
        }
        const ext = path.extname(req.file.originalname).toLowerCase();
        const video = isVideoFile(req.file.originalname);
        const allowedImages = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
        const allowedVideos = [".mp4", ".webm", ".mov"];
        if (video ? !allowedVideos.includes(ext) : !allowedImages.includes(ext)) {
          return res.status(415).json({ message: "Upload a JPG, PNG, GIF, WebP, MP4, WebM, or MOV file." });
        }
        if (video ? !req.file.mimetype.startsWith("video/") : !req.file.mimetype.startsWith("image/")) {
          return res.status(415).json({ message: "The uploaded file type does not match its contents." });
        }
        mediaType = video ? "video" : "image";
        const storagePath = `nonprofit-gallery/${randomUUID()}${ext}`;
        mediaUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);
      } else {
        const videoUrl = typeof req.body.videoUrl === "string" ? req.body.videoUrl.trim() : "";
        if (!videoUrl || videoUrl.length > 2048 || !nonprofitGalleryEmbedUrl(videoUrl)) {
          return res.status(400).json({ message: "Upload an image or video, or provide a valid Vimeo or YouTube video URL." });
        }
        mediaType = "video";
        mediaUrl = videoUrl;
      }

      const item = await storage.upsertLivery({
        imageKey: galleryId,
        label: title,
        imageUrl: mediaUrl,
        defaultUrl: "",
        mediaType,
        itemType: "gallery",
        galleryTitle: title,
        galleryCaption: caption || null,
        organizationName: organizationName || null,
        createdAt: new Date().toISOString(),
      });
      invalidatePublicResponseCache("livery");
      setPublicCacheHeaders(res, 0);
      res.status(201).json({
        id: item.imageKey,
        title: item.galleryTitle || item.label,
        caption: item.galleryCaption || null,
        organizationName: item.organizationName || null,
        mediaUrl: item.imageUrl,
        mediaType: item.mediaType,
        embedUrl: item.mediaType === "video" ? nonprofitGalleryEmbedUrl(item.imageUrl || "") : null,
        createdAt: item.createdAt || "",
      });
    } catch (error: any) {
      console.error("Admin nonprofit gallery upload error:", error);
      res.status(500).json({ message: "Could not add this item to the nonprofit gallery." });
    }
  });

  app.delete("/api/admin/nonprofits/gallery/:imageKey", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const imageKey = req.params.imageKey;
      const existing = await storage.getLiveryByKey(imageKey);
      if (!existing || existing.itemType !== "gallery") {
        return res.status(404).json({ message: "Gallery item not found." });
      }
      const storagePath = nonprofitGalleryStoragePath(existing.imageUrl || "");
      if (storagePath) await deleteFromFirebaseStorage(storagePath);
      await storage.deleteLiverySlot(imageKey);
      invalidatePublicResponseCache("livery");
      res.json({ success: true });
    } catch (error: any) {
      console.error("Admin nonprofit gallery delete error:", error);
      res.status(500).json({ message: "Could not remove this gallery item." });
    }
  });

  app.get("/dynamic-favicon", async (_req, res) => {
    try {
      const item = await storage.getLiveryByKey("site_favicon");
      const url = item?.imageUrl || null;
      if (url) {
        res.redirect(302, url);
      } else {
        res.redirect(302, "/cb-logo-favicon.png");
      }
    } catch {
      res.redirect(302, "/cb-logo-favicon.png");
    }
  });

  app.put("/api/admin/livery/:imageKey", firebaseAuth, requireAdmin, liveryUpload.single("image"), async (req, res) => {
    const { imageKey } = req.params;
    const existing = await storage.getLiveryByKey(imageKey) || await ensureAdminNonprofitLiverySlot(imageKey, "media");
    if (!existing || existing.itemType === "text" || existing.itemType === "gallery") {
      return res.status(404).json({ message: "Livery media item not found" });
    }

    let imageUrl: string | null = null;
    let mediaType: "image" | "video" = "image";

    if (req.file) {
      if (isVideoFile(req.file.originalname)) {
        mediaType = "video";
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      const storagePath = `livery/${imageKey}${ext}`;
      try {
        imageUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);
      } catch (err: any) {
        console.error("Firebase Storage livery upload error:", err);
        return res.status(500).json({ message: "Failed to upload to storage: " + err.message });
      }
    } else if (req.body.imageUrl !== undefined) {
      imageUrl = req.body.imageUrl || null;
      if (req.body.mediaType === "video") mediaType = "video";
    }

    const updated = await storage.updateLiveryImage(imageKey, imageUrl, mediaType);
    invalidatePublicResponseCache("livery");
    res.json(updated);
  });

  app.post("/api/admin/livery/:imageKey/vimeo-ticket", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { imageKey } = req.params;
      const { fileSize } = req.body;
      if (!fileSize) return res.status(400).json({ message: "fileSize is required" });
      const existing = await storage.getLiveryByKey(imageKey) || await ensureAdminNonprofitLiverySlot(imageKey, "media");
      if (!existing || existing.itemType === "text" || existing.itemType === "gallery") {
        return res.status(404).json({ message: "Livery media item not found" });
      }
      const label = (existing as any).label || imageKey;
      const ticket = await createAdminLiveryUploadTicket(label, fileSize);
      res.json(ticket);
    } catch (error: any) {
      console.error("Admin livery Vimeo ticket error:", error);
      res.status(500).json({ message: "Failed to create upload ticket: " + error.message });
    }
  });

  app.get("/api/admin/vimeo/video/:videoId/embed-url", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { videoId } = req.params;
      const video = await getVideoById(videoId);
      res.json({ playerEmbedUrl: video.player_embed_url || `https://player.vimeo.com/video/${videoId}` });
    } catch (error: any) {
      console.error("Get Vimeo embed URL error:", error);
      res.status(500).json({ message: "Failed to get video embed URL: " + error.message });
    }
  });

  app.put("/api/admin/livery/:imageKey/url", firebaseAuth, requireAdmin, async (req, res) => {
    const { imageKey } = req.params;
    const { url } = req.body;
    const existing = await storage.getLiveryByKey(imageKey) || await ensureAdminNonprofitLiverySlot(imageKey, "media");
    if (!existing || existing.itemType === "text" || existing.itemType === "gallery") {
      return res.status(404).json({ message: "Livery media item not found" });
    }
    if (imageKey === "hero_background" && url && !/(?:player\.)?vimeo\.com\/(?:video\/)?\d+/i.test(url)) {
      return res.status(400).json({ message: "The Quest hero requires a valid Vimeo URL" });
    }
    const mediaType = imageKey === "hero_background" && url ? "video" : "image";
    const updated = await storage.updateLiveryImage(imageKey, url || null, mediaType);
    invalidatePublicResponseCache("livery");
    res.json(updated);
  });

  app.put("/api/admin/livery/:imageKey/text", firebaseAuth, requireAdmin, async (req, res) => {
    const { imageKey } = req.params;
    const { textContent } = req.body;
    const existing = await storage.getLiveryByKey(imageKey) || await ensureAdminNonprofitLiverySlot(imageKey, "text");
    if (!existing || existing.itemType !== "text") {
      return res.status(404).json({ message: "Livery text item not found" });
    }
    const updated = await storage.updateLiveryText(imageKey, textContent ?? null);
    invalidatePublicResponseCache("livery");
    res.json(updated);
  });

  app.delete("/api/admin/livery/:imageKey", firebaseAuth, requireAdmin, async (req, res) => {
    const { imageKey } = req.params;
    const updated = await storage.updateLiveryImage(imageKey, null);
    if (!updated) return res.status(404).json({ message: "Livery item not found" });
    invalidatePublicResponseCache("livery");
    res.json(updated);
  });

  app.delete("/api/admin/livery/:imageKey/permanent", firebaseAuth, requireAdmin, async (req, res) => {
    const { imageKey } = req.params;
    const existing = await storage.getLiveryByKey(imageKey);
    if (!existing) return res.status(404).json({ message: "Livery item not found" });
    const relatedKeys = [imageKey, `${imageKey}_title`, `${imageKey}_desc`];
    for (const key of relatedKeys) {
      try { await storage.deleteLiverySlot(key); } catch {}
    }
    invalidatePublicResponseCache("livery");
    res.json({ success: true });
  });

  app.post("/api/drive/upload", firebaseAuth, talentImageUpload.single("image"), async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(400).json({ message: "Create a talent profile first" });

      if (!req.file) return res.status(400).json({ message: "No image file provided" });

      const { competitionId } = req.body;
      if (!competitionId) return res.status(400).json({ message: "competitionId is required" });

      const comp = await storage.getCompetition(parseInt(competitionId));
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const stageId = typeof req.body.stageId === "string" ? req.body.stageId : null;
      const stage = getCompetitionStage(comp, stageId);
      if (stageId) {
        const contestant = await storage.getContestant(comp.id, profile.id);
        if (!contestant || contestant.applicationStatus !== "approved") {
          return res.status(403).json({ message: "You must be an approved contestant to submit stage content." });
        }
        if (!stage) return res.status(404).json({ message: "Stage not found" });
        const [submissionStart, submissionEnd] = getStageWindow(stage, "submission");
        if (!isStageWindowOpen(submissionStart, submissionEnd)) {
          return res.status(409).json({ message: `${stage.name} submissions are not open right now.` });
        }
      }

      const settingsDoc = await getFirestore().collection("platformSettings").doc("global").get();
      const globalMaxImages = settingsDoc.exists ? (settingsDoc.data()?.maxImagesPerContestant ?? 10) : 10;
      const compMaxImages = comp.maxImagesPerContestant;
      const maxImages = compMaxImages != null ? Math.min(compMaxImages, globalMaxImages) : globalMaxImages;

      const currentUrls = profile.imageUrls || [];
      if (!stageId && currentUrls.length >= maxImages) {
        return res.status(400).json({ message: `Upload limit reached. Maximum ${maxImages} images allowed per contestant.` });
      }

      const talentName = (profile.stageName || profile.displayName).trim();
      const uniqueName = generateUniqueFilename(req.file.originalname);
      const storagePath = `talent-images/${comp.title}/${talentName}/${uniqueName}`;

      const firebaseUrl = await uploadToFirebaseStorage(
        storagePath,
        req.file.buffer,
        req.file.mimetype
      );

      let primaryUrl = firebaseUrl;
      let driveFileId: string | null = null;
      try {
        const result = await uploadImageToDrive(
          comp.title,
          talentName,
          req.file.originalname,
          req.file.mimetype,
          req.file.buffer
        );
        driveFileId = result.id;
        primaryUrl = getDriveImageUrl(result.id);
      } catch (driveErr: any) {
        console.log("Google Drive upload skipped, using Firebase Storage:", driveErr.message?.substring(0, 100));
      }

      const backupRef = getFirestore().collection("imageBackups").doc();
      await backupRef.set({
        talentProfileId: profile.id,
        userId: uid,
        primaryUrl,
        firebaseUrl,
        storagePath,
        driveFileId,
        competitionId: comp.id,
        createdAt: new Date().toISOString(),
      });

      const currentBackupUrls = (profile as any).imageBackupUrls || [];
      const currentCropPositions = Array.from(
        { length: currentUrls.length },
        (_, index) => (profile as any).imageCropPositions?.[index] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION },
      );
      await storage.updateTalentProfile(uid, {
        imageUrls: [...currentUrls, primaryUrl],
        imageBackupUrls: [...currentBackupUrls, firebaseUrl],
        imageCropPositions: [...currentCropPositions, { ...DEFAULT_TALENT_IMAGE_CROP_POSITION }],
      });

      if (stageId && stage) {
        const contestant = await storage.getContestant(comp.id, profile.id);
        if (contestant) {
          await firestoreStageSubmissions.upsert({
            competitionId: comp.id,
            stageId,
            contestantId: contestant.id,
            talentProfileId: profile.id,
            mediaType: "image",
            mediaUrl: primaryUrl,
            thumbnailUrl: primaryUrl,
            title: req.body.title || stage.name,
            description: req.body.description || null,
          });
        }
      }

      res.json({
        fileId: driveFileId || uniqueName,
        imageUrl: primaryUrl,
        thumbnailUrl: driveFileId ? getDriveThumbnailUrl(driveFileId) : firebaseUrl,
        fallbackUrl: firebaseUrl,
        driveSync: !!driveFileId,
      });
    } catch (error: any) {
      console.error("Upload error:", error);
      res.status(500).json({ message: "Failed to upload image" });
    }
  });

  app.get("/api/drive/images", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.json([]);

      const imageUrls = profile.imageUrls || [];
      const backupUrls = (profile as any).imageBackupUrls || [];

      res.json(imageUrls.map((url: string, idx: number) => ({
        id: `img-${idx}`,
        name: url.split("/").pop() || `image-${idx}`,
        imageUrl: url,
        thumbnailUrl: url,
        fallbackUrl: backupUrls[idx] || null,
        cropPosition: (profile as any).imageCropPositions?.[idx] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION },
      })));
    } catch (error: any) {
      console.error("Image list error:", error);
      res.status(500).json({ message: "Failed to list images" });
    }
  });

  app.delete("/api/drive/images/:fileId", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(400).json({ message: "Profile not found" });

      const { fileId } = req.params;
      const currentUrls = profile.imageUrls || [];
      const imageIndex = parseInt(fileId.replace("img-", ""));
      if (isNaN(imageIndex) || !currentUrls[imageIndex]) return res.status(404).json({ message: "Image not found" });

      const currentBackupUrls = (profile as any).imageBackupUrls || [];
      await storage.updateTalentProfile(uid, {
        imageUrls: currentUrls.filter((_: string, i: number) => i !== imageIndex),
        imageBackupUrls: currentBackupUrls.filter((_: string, i: number) => i !== imageIndex),
        imageCropPositions: ((profile as any).imageCropPositions || []).filter((_: unknown, i: number) => i !== imageIndex),
      });

      res.json({ message: "Image removed" });
    } catch (error: any) {
      console.error("Image remove error:", error);
      res.status(500).json({ message: "Failed to remove image" });
    }
  });

  app.get("/api/drive/proxy/:fileId", async (req, res) => {
    try {
      const { fileId } = req.params;
      const stream = await getFileStream(fileId);
      res.setHeader("Cache-Control", "public, max-age=86400");
      stream.pipe(res);
    } catch (error: any) {
      console.error("Drive proxy error:", error);
      res.status(404).json({ message: "File not found" });
    }
  });


  app.get("/api/vimeo/videos", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.json([]);

      const competitionId = req.query.competitionId ? parseInt(req.query.competitionId as string) : null;
      const talentName = (profile.stageName || profile.displayName).trim();
      const hiddenUris: string[] = (profile as any).hiddenVideoUris || [];

      if (competitionId) {
        const comp = await storage.getCompetition(competitionId);
        if (!comp) return res.json([]);
        const contestant = await storage.getContestant(comp.id, profile.id);
        if (!contestant || contestant.applicationStatus !== "approved") {
          return res.status(403).json({ message: "Only approved contestants can view videos for this competition." });
        }
        const videos = await getCompetitionScopedTalentVideos(profile, comp, talentName);
        res.json(videos
          .filter(v => !hiddenUris.includes(v.uri))
          .map(v => ({
            uri: v.uri,
            name: v.name,
            description: v.description,
            link: v.link,
            embedUrl: v.player_embed_url,
            duration: v.duration,
            status: v.status,
            thumbnail: getVideoThumbnail(v),
            createdTime: v.created_time,
          })));
      } else {
        const allVideos = await listAllTalentVideos(talentName);
        res.json(allVideos
          .filter(v => !hiddenUris.includes(v.uri))
          .map(v => ({
            uri: v.uri,
            name: v.name,
            description: v.description,
            link: v.link,
            embedUrl: v.player_embed_url,
            duration: v.duration,
            status: v.status,
            thumbnail: getVideoThumbnail(v),
            createdTime: v.created_time,
            competitionFolder: v.competitionFolder,
          })));
      }
    } catch (error: any) {
      console.error("Vimeo list error:", error);
      res.status(500).json({ message: "Failed to list videos" });
    }
  });

  app.post("/api/vimeo/upload-ticket", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(400).json({ message: "Create a talent profile first" });

       const { fileSize, competitionId } = req.body;
       if (!fileSize) {
         return res.status(400).json({ message: "fileSize is required" });
      }
      if (!competitionId) {
        return res.status(400).json({ message: "competitionId is required" });
      }
       const titleInput = readOptionalVideoTitle(req.body?.videoTitle);
       if (titleInput.error) return res.status(400).json({ message: titleInput.error });

      const comp = await storage.getCompetition(parseInt(competitionId));
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const stageId = typeof req.body.stageId === "string" ? req.body.stageId : null;
      const stage = getCompetitionStage(comp, stageId);
      const contestant = await storage.getContestant(comp.id, profile.id);
      if (!contestant || contestant.applicationStatus !== "approved") {
        return res.status(403).json({ message: "You must be an approved contestant to upload media for this competition." });
      }
      if (stageId) {
        if (!stage) return res.status(404).json({ message: "Stage not found" });
        const [submissionStart, submissionEnd] = getStageWindow(stage, "submission");
        if (!isStageWindowOpen(submissionStart, submissionEnd)) {
          return res.status(409).json({ message: `${stage.name} submissions are not open right now.` });
        }
      }

      const talentName = (profile.stageName || profile.displayName).trim();
      if (!stageId) {
        const existingForCompetition = await getCompetitionScopedTalentVideos(profile, comp, talentName);
        const currentUri = profile.competitionVideoUris?.[String(comp.id)];
        if ((currentUri || existingForCompetition.length > 0) && req.body?.replace !== true) {
          return res.status(409).json({ message: "This competition already has a video. Choose replace to upload a new one for this competition." });
        }
      }

       const chronicTVTicket = await createChronicTVUploadTicket(
         comp.title,
         talentName,
         talentName,
          titleInput.title,
         fileSize,
         comp.vimeoFolderUrl,
       );

      res.json({
        uploadLink: chronicTVTicket.uploadLink,
        videoUri: chronicTVTicket.videoUri,
        completeUri: chronicTVTicket.completeUri,
        chronicTV: null,
        customFolder: null,
      });
    } catch (error: any) {
      console.error("Vimeo upload ticket error:", error);
      let userMessage = "Failed to create upload ticket";
      if (error.message?.includes("scope")) {
        userMessage = "Vimeo API permissions need to be updated. The access token requires the 'upload', 'interact', and 'edit' scopes. Please contact the administrator.";
      } else if (error.message?.includes("403")) {
        userMessage = "Vimeo API access denied. Please contact the administrator to check API permissions.";
      } else if (error.message?.includes("quota") || error.message?.includes("limit")) {
        userMessage = "Vimeo storage quota reached. Please contact the administrator.";
      } else if (error.message?.toLowerCase().includes("folder")) {
        userMessage = error.message;
      }
      res.status(500).json({ message: userMessage });
    }
  });

  app.post("/api/vimeo/finalize-upload", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const { videoUri, competitionId, completeUri, stageId } = req.body;
      if (!videoUri || !competitionId) {
        return res.status(400).json({ message: "videoUri and competitionId are required" });
      }
      const comp = await storage.getCompetition(Number(competitionId));
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const stage = getCompetitionStage(comp, typeof stageId === "string" ? stageId : null);
      const profile = await storage.getTalentProfileByUserId(uid);
      const contestant = profile ? await storage.getContestant(comp.id, profile.id) : null;
      if (!profile) return res.status(400).json({ message: "Create a talent profile first." });
      if (!contestant || contestant.applicationStatus !== "approved") {
        return res.status(403).json({ message: "You must be an approved contestant to save media for this competition." });
      }
      if (stageId) {
        if (!stage) return res.status(404).json({ message: "Stage not found" });
        const [submissionStart, submissionEnd] = getStageWindow(stage, "submission");
        if (!isStageWindowOpen(submissionStart, submissionEnd)) {
          return res.status(409).json({ message: `${stage.name} submissions are not open right now.` });
        }
      }

      const callCompleteUri = async (uri: string | undefined) => {
        if (!uri) return;
        const response = await fetch(`https://api.vimeo.com${uri}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${process.env.VIMEO_ACCESS_TOKEN}`,
            Accept: "application/vnd.vimeo.*+json;version=3.4",
          },
        });

        if (!response.ok) {
          throw new Error(`Vimeo completion failed with status ${response.status}`);
        }
      };

      await callCompleteUri(completeUri);

      const existingUris: string[] = profile.videoUrls || [];
      const oldCompetitionUris = new Set<string>();
      if (!stageId) {
        const currentUri = profile.competitionVideoUris?.[String(comp.id)];
        if (currentUri && currentUri !== videoUri) {
          oldCompetitionUris.add(currentUri);
        } else if (!currentUri) {
          try {
            const legacyVideos = await listTalentVideos(
              comp.title,
              (profile.stageName || profile.displayName).trim(),
              comp.vimeoFolderUrl,
            );
            for (const oldVideo of legacyVideos) {
              if (oldVideo.uri && oldVideo.uri !== videoUri) oldCompetitionUris.add(oldVideo.uri);
            }
          } catch (legacyListError: any) {
            console.warn("Could not list legacy competition videos during replacement:", legacyListError.message);
          }
        }
      }
      const updatedCompetitionUris = { ...(profile.competitionVideoUris || {}) };
      if (!stageId) updatedCompetitionUris[String(comp.id)] = videoUri;
      await storage.updateTalentProfile(uid, {
        videoUrls: Array.from(new Set([...existingUris, videoUri])),
        ...(stageId ? {} : { competitionVideoUris: updatedCompetitionUris }),
      });

      if (stageId && stage && contestant) {
        await firestoreStageSubmissions.upsert({
          competitionId: comp.id,
          stageId,
          contestantId: contestant.id,
          talentProfileId: profile.id,
          mediaType: "video",
          mediaUrl: videoUri,
          thumbnailUrl: null,
          title: stage.name,
          description: null,
        });
      }

      if (oldCompetitionUris.size > 0) {
        const hiddenUris = new Set<string>((profile as any).hiddenVideoUris || []);
        try {
          for (const oldUri of oldCompetitionUris) {
            try {
              await deleteVideo(oldUri);
              invalidateVideoPlayCache(extractVimeoVideoId(oldUri) || oldUri.split("/").pop() || "");
            } catch (replaceCleanupError: any) {
              console.warn("Could not delete replaced Vimeo video; hiding old URI:", replaceCleanupError.message);
              hiddenUris.add(oldUri);
            }
          }
          await storage.updateTalentProfile(uid, {
            videoUrls: existingUris.filter((uri) => !oldCompetitionUris.has(uri)).concat(videoUri),
            hiddenVideoUris: Array.from(hiddenUris),
          });
        } catch (cleanupSaveError: any) {
          console.warn("Could not update replaced video cleanup metadata:", cleanupSaveError.message);
        }
      }

      // Pre-warm play URL cache for the newly uploaded video — first playback will be instant
      prewarmVideoPlayUrl(videoUri);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Finalize upload error:", error);
      res.status(500).json({ message: "Failed to finalize upload" });
    }
  });

  app.delete("/api/vimeo/videos/:videoId", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(400).json({ message: "Profile not found" });

      const { videoId } = req.params;
      const videoUri = `/videos/${videoId}`;
      const competitionId = Number(req.query.competitionId);
      if (!Number.isInteger(competitionId) || competitionId <= 0) {
        return res.status(400).json({ message: "competitionId is required to remove a competition video." });
      }
      const competition = await storage.getCompetition(competitionId);
      const contestant = await storage.getContestant(competitionId, profile.id);
      if (!competition || !contestant || contestant.applicationStatus !== "approved") {
        return res.status(403).json({ message: "You must be an approved contestant to edit this competition video." });
      }
      const talentName = (profile.stageName || profile.displayName).trim();
      const currentUri = profile.competitionVideoUris?.[String(competitionId)];
      const legacyVisibleVideos = currentUri ? [] : await getCompetitionScopedTalentVideos(profile, competition, talentName);
      if (currentUri ? currentUri !== videoUri : !legacyVisibleVideos.some((video) => video.uri === videoUri)) {
        return res.status(404).json({ message: "That video is not assigned to this competition." });
      }

      // Evict from play URL cache immediately so the deleted video can't be served
      invalidateVideoPlayCache(videoId);

      const updatedCompetitionUris = { ...(profile.competitionVideoUris || {}) };
      delete updatedCompetitionUris[String(competitionId)];
      try {
        await deleteVideo(videoUri);
        const storedUrls: string[] = (profile as any).videoUrls || [];
        await storage.updateTalentProfile(uid, {
          videoUrls: storedUrls.filter((uri: string) => uri !== videoUri),
          competitionVideoUris: updatedCompetitionUris,
        });
      } catch (vimeoErr: any) {
        console.warn("Vimeo delete failed, hiding locally instead:", vimeoErr.message);
        const current = (profile as any).hiddenVideoUris || [];
        await storage.updateTalentProfile(uid, {
          videoUrls: ((profile as any).videoUrls || []).filter((uri: string) => uri !== videoUri),
          competitionVideoUris: updatedCompetitionUris,
          hiddenVideoUris: Array.from(new Set([...current, videoUri])),
        });
      }

      res.json({ message: "Video removed from this competition." });
    } catch (error: any) {
      console.error("Vimeo delete error:", error);
      res.status(500).json({ message: "Failed to delete video" });
    }
  });

  app.patch("/api/vimeo/videos/:videoId", firebaseAuth, async (req, res) => {
    try {
      const { videoId } = req.params;
      const { name } = req.body;
      if (!name || typeof name !== "string") {
        return res.status(400).json({ message: "Name is required" });
      }
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      const competitionId = Number(req.body?.competitionId);
      if (!profile || !Number.isInteger(competitionId) || competitionId <= 0) {
        return res.status(400).json({ message: "A contestant profile and competitionId are required." });
      }
      const competition = await storage.getCompetition(competitionId);
      const contestant = await storage.getContestant(competitionId, profile.id);
      if (!competition || !contestant || contestant.applicationStatus !== "approved") {
        return res.status(403).json({ message: "You must be an approved contestant to edit this competition video." });
      }
      const videoUri = `/videos/${videoId}`;
      const currentUri = profile.competitionVideoUris?.[String(competitionId)];
      const legacyVisibleVideos = currentUri
        ? []
        : await getCompetitionScopedTalentVideos(profile, competition, (profile.stageName || profile.displayName).trim());
      if (currentUri ? currentUri !== videoUri : !legacyVisibleVideos.some((video) => video.uri === videoUri)) {
        return res.status(404).json({ message: "That video is not assigned to this competition." });
      }
      const updated = await renameVideo(videoUri, name.trim());
      res.json({
        uri: updated.uri,
        name: updated.name,
        link: updated.link,
      });
    } catch (error: any) {
      console.error("Vimeo rename error:", error);
      res.status(500).json({ message: "Failed to rename video" });
    }
  });

  app.post("/api/vimeo/backfill-folders", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const firestoreUser = await getFirestoreUser(uid);
      if (!firestoreUser || firestoreUser.level < 4) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const competitions = await storage.getCompetitions();
      const results: Array<{ competition: string; status: string; folderUri?: string }> = [];

      for (const comp of competitions) {
        try {
          const folder = await createCompetitionVimeoFolder(comp.title);
          results.push({ competition: comp.title, status: "ok", folderUri: folder.uri });
        } catch (err: any) {
          results.push({ competition: comp.title, status: `error: ${err.message}` });
        }
      }

      res.json({ message: `Processed ${results.length} competitions`, results });
    } catch (error: any) {
      console.error("Vimeo backfill error:", error);
      res.status(500).json({ message: "Failed to backfill folders" });
    }
  });


  app.patch("/api/auth/profile", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const { displayName, stageName, bio, category, location, socialLinks, billingAddress, email, password, nonprofitDeclaration } = req.body;

      const updateData: Record<string, any> = {};
      if (displayName !== undefined) updateData.displayName = displayName;
      if (stageName !== undefined) updateData.stageName = stageName;
      if (socialLinks !== undefined) updateData.socialLinks = socialLinks;
      if (billingAddress !== undefined) updateData.billingAddress = billingAddress;
      if (nonprofitDeclaration !== undefined) updateData.nonprofitDeclaration = normalizeNonprofitDeclaration(nonprofitDeclaration);
      if (email !== undefined) {
        return res.status(400).json({ message: "Login email changes must be confirmed through the verification email." });
      }

      if (password !== undefined || displayName !== undefined) {
        const firebaseUpdate: Record<string, string> = {};
        if (password !== undefined && String(password).length > 0) firebaseUpdate.password = String(password);
        if (displayName !== undefined) firebaseUpdate.displayName = String(displayName).trim();
        if (Object.keys(firebaseUpdate).length > 0) {
          await getFirebaseAuth().updateUser(uid, firebaseUpdate);
        }
      }

      if (Object.keys(updateData).length > 0) {
        await updateFirestoreUser(uid, updateData);
        if (["displayName", "stageName", "socialLinks", "email"].some((key) => updateData[key] !== undefined)) {
          queueOCSocialProfileSyncForUser(uid);
        }
      }

      const profileUpdate: Record<string, any> = {};
      if (displayName !== undefined) profileUpdate.displayName = String(displayName).trim();
      if (stageName !== undefined) profileUpdate.stageName = stageName;
      if (bio !== undefined) profileUpdate.bio = bio;
      if (category !== undefined) profileUpdate.category = category;
      if (location !== undefined) profileUpdate.location = location;
      if (socialLinks !== undefined) profileUpdate.socialLinks = typeof socialLinks === "string" ? socialLinks : JSON.stringify(socialLinks);
      if (nonprofitDeclaration !== undefined) profileUpdate.nonprofitDeclaration = normalizeNonprofitDeclaration(nonprofitDeclaration);
      if (Object.keys(profileUpdate).length > 0) {
        await storage.updateTalentProfile(uid, profileUpdate);
      }
      if (nonprofitDeclaration !== undefined) invalidatePublicResponseCache("livery");

      const firestoreUser = await getFirestoreUser(uid);
      const profile = await storage.getTalentProfileByUserId(uid);

      res.json({
        uid: firestoreUser?.uid,
        email: firestoreUser?.email,
        displayName: firestoreUser?.displayName,
        stageName: firestoreUser?.stageName || null,
        level: firestoreUser?.level,
        profileImageUrl: firestoreUser?.profileImageUrl || null,
        socialLinks: firestoreUser?.socialLinks || null,
        billingAddress: firestoreUser?.billingAddress || null,
        nonprofitDeclaration: firestoreUser?.nonprofitDeclaration || profile?.nonprofitDeclaration || null,
        hasProfile: !!profile,
        profileRole: profile?.role || null,
      });
    } catch (error: any) {
      console.error("Update profile error:", error);
      res.status(500).json({ message: "Failed to update profile" });
    }
  });

  app.post("/api/talent-profiles/me/image", firebaseAuth, talentImageUpload.single("image"), async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const profile = await storage.getTalentProfileByUserId(uid);
      if (!profile) return res.status(404).json({ message: "Profile not found" });
      if (!req.file) return res.status(400).json({ message: "No image uploaded" });

      const extension = path.extname(req.file.originalname).toLowerCase() || ".jpg";
      const storagePath = `talent-profiles/${uid}/profile-${Date.now()}${extension}`;
      const imageUrl = await uploadToFirebaseStorage(storagePath, req.file.buffer, req.file.mimetype);
      const currentImages = Array.isArray((profile as any).imageUrls) ? (profile as any).imageUrls : [];
      const currentPositions = (profile as any).imageCropPositions || [];
      const existingImageIndex = currentImages.indexOf(imageUrl);
      const nextImages = [imageUrl, ...currentImages.filter((url: string) => url !== imageUrl)];
      const nextPositions = [
        existingImageIndex >= 0
          ? currentPositions[existingImageIndex] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION }
          : { ...DEFAULT_TALENT_IMAGE_CROP_POSITION },
        ...currentImages
          .map((url: string, index: number) => ({ url, position: currentPositions[index] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION } }))
          .filter(({ url }: { url: string }) => url !== imageUrl)
          .map(({ position }: { position: { x: number; y: number } }) => position),
      ];
      await storage.updateTalentProfile(uid, { imageUrls: nextImages, imageCropPositions: nextPositions } as any);
      await updateFirestoreUser(uid, { profileImageUrl: imageUrl });
      res.json({ url: imageUrl });
    } catch (error: any) {
      console.error("Profile image upload error:", error);
      res.status(500).json({ message: error.message || "Image upload failed" });
    }
  });

  app.get("/api/vote-purchases", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const purchases = await storage.getVotePurchasesByUser(uid);
      res.json(purchases);
    } catch (error: any) {
      console.error("Get vote purchases error:", error);
      res.status(500).json({ message: "Failed to load vote support history" });
    }
  });

  app.post("/api/vote-purchases", firebaseAuth, async (req, res) => {
    try {
      const { uid } = req.firebaseUser!;
      const { competitionId, contestantId, voteCount, amount } = req.body;

      if (!competitionId || !contestantId || !voteCount) {
        return res.status(400).json({ message: "competitionId, contestantId, and voteCount are required" });
      }

      const purchase = await storage.createVotePurchase({
        userId: uid,
        competitionId,
        contestantId,
        voteCount,
        amount: amount || 0,
      });

      for (let i = 0; i < voteCount; i++) {
        await storage.castVote({
          contestantId,
          competitionId,
          voterIp: null,
          userId: uid,
          purchaseId: purchase.id,
        });
      }

      res.status(201).json(purchase);
    } catch (error: any) {
      console.error("Vote purchase error:", error);
      res.status(500).json({ message: "Failed to process vote contribution" });
    }
  });

  app.get("/api/resolve/competition/:categorySlug/:compSlug/videos", async (req, res) => {
    try {
      const { categorySlug, compSlug } = req.params;
      const media = await getCachedPublicResponse(
        `competition-videos:${categorySlug}:${compSlug}`,
        60_000,
        async () => {
          const competitions = await storage.getCompetitions();
          const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
          if (!comp) return null;

           const contestants = await storage.getContestantsByCompetition(comp.id);
            return Promise.all(contestants.map(async contestant => {
            const talentName = (contestant.talentProfile.stageName || contestant.talentProfile.displayName).trim();
            const talentVideos = await getCompetitionScopedTalentVideos(contestant.talentProfile, comp, talentName);
            const videos = talentVideos.map(v => ({
              uri: v.uri,
               name: formatVimeoDisplayName(v.name, comp.title, talentName) || `${talentName} performance`,
              link: v.link,
              embedUrl: v.player_embed_url,
              duration: v.duration,
              width: v.width,
              height: v.height,
              thumbnail: getVideoThumbnail(v),
            }));
            return { contestantId: contestant.id, videos };
           }));
        },
      );
      if (!media) return res.status(404).json({ message: "Competition not found" });
      setPublicCacheHeaders(res, 60);
      res.json(media);
    } catch (error: any) {
      console.error("Competition video resolution error:", error);
      res.status(500).json({ message: "Failed to load competition videos" });
    }
  });

  app.get("/api/resolve/competition/:categorySlug/:compSlug/tracking", async (req, res) => {
    try {
      const { categorySlug, compSlug } = req.params;
      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const [contestantsData, breakdown, voteSplit, platformSettings] = await Promise.all([
        storage.getContestantsByCompetition(comp.id),
        storage.getVoteBreakdownByCompetition(comp.id),
        firestoreVotes.getVoteSplitByCompetition(comp.id),
        getFirestore().collection("platformSettings").doc("global").get(),
      ]);
      const freeVoteMultiplier = Math.max(1, Number(platformSettings.get("freeVoteMultiplier")) || 60);
      const rankedEntries = contestantsData.map((contestant) => {
        const { free, paid } = voteSplit.get(contestant.id) ?? { free: 0, paid: 0 };
        return { contestant, free, paid, points: free * freeVoteMultiplier + paid };
      });
      const totalPoints = rankedEntries.reduce((sum, entry) => sum + entry.points, 0);
      const freeVotes = rankedEntries.reduce((sum, entry) => sum + entry.free, 0);
      const paidVotes = rankedEntries.reduce((sum, entry) => sum + entry.paid, 0);

      const contestants = await Promise.all(
        rankedEntries.map(async ({ contestant, free, paid, points }) => {
          const sourceBreakdown = await storage.getContestantVoteBreakdown(contestant.id, comp.id);
          return {
            contestantId: contestant.id,
            profileSlug: slugifyWithId(contestant.talentProfile.stageName || contestant.talentProfile.displayName, contestant.talentProfile.id),
            displayName: contestant.talentProfile.displayName,
            stageName: contestant.talentProfile.stageName || null,
            contestantDivision: getContestantDivisionLabel(comp, contestant.contestantDivision),
            voteCount: free + paid,
            freeVotes: free,
            paidVotes: paid,
            tournamentPoints: points,
            votePercentage: totalPoints > 0 ? Math.round((points / totalPoints) * 10000) / 100 : 0,
            online: sourceBreakdown.online,
            inPerson: sourceBreakdown.inPerson,
            imageUrl: contestant.talentProfile.imageUrls?.[0] || null,
          };
        }),
      );

      res.setHeader("Cache-Control", "no-store");
      res.json({
        competitionId: comp.id,
        totalVotes: freeVotes + paidVotes,
        freeVotes,
        paidVotes,
        freeVoteMultiplier,
        onlineVotes: breakdown.online,
        inPersonVotes: breakdown.inPerson,
        totalPoints,
        contestants,
        updatedAt: new Date().toISOString(),
      });
    } catch (error: any) {
      console.error("Competition tracking error:", error);
      res.status(500).json({ message: "Failed to load competition tracking" });
    }
  });

  app.get("/api/resolve/competition/:categorySlug/:compSlug", async (req, res) => {
    try {
      const { categorySlug, compSlug } = req.params;
      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const effectiveStatus = getEffectiveCompetitionStatus(comp);

      const [contestantsData, totalVotes, voteSplit] = await Promise.all([
        storage.getContestantsByCompetition(comp.id),
        storage.getTotalVotesByCompetition(comp.id),
        firestoreVotes.getVoteSplitByCompetition(comp.id),
      ]);
      const shareVideo = effectiveStatus === "draft"
        ? null
        : await getCompetitionShareVideo(comp, getPublicOrigin());

      const enrichedContestants = contestantsData.map((contestant) => ({
        ...contestant,
        freeVotes: voteSplit.get(contestant.id)?.free ?? 0,
        paidVotes: voteSplit.get(contestant.id)?.paid ?? 0,
        contestantDivision: getContestantDivisionLabel(comp, contestant.contestantDivision),
        voteCount: contestant.rawVoteCount,
        tournamentPoints: contestant.voteCount,
        videoThumbnail: null,
      }));

      let hostedBy: string | null = null;
      let hostedByProfileSlug: string | null = null;
      if (comp.createdBy) {
        const creatorProfile = await storage.getTalentProfileByUserId(comp.createdBy);
        if (creatorProfile?.role === "admin") {
          hostedBy = null;
        } else if (creatorProfile) {
          hostedBy = creatorProfile.stageName || creatorProfile.displayName;
          const hostProfile = (await storage.getHostProfiles())
            .find((profile) => profile.userId === comp.createdBy);
          if (hostProfile) {
            hostedByProfileSlug = slugifyWithId(
              hostProfile.stageName || hostProfile.displayName,
              hostProfile.id,
            );
          }
        }
      }

      res.json({
        ...comp,
        status: effectiveStatus,
        description: getCompetitionPublicDescription(comp),
        contestantDivisions: getContestantDivisionOptions(comp),
        contestants: enrichedContestants,
        totalVotes,
        hostedBy,
        hostedByProfileSlug,
        shareVideo,
      });
    } catch (error: any) {
      console.error("Competition slug resolution error:", error);
      res.status(500).json({ message: "Failed to resolve competition" });
    }
  });

  app.get("/api/resolve/host/:hostSlug", async (req, res) => {
    try {
      const { hostSlug } = req.params;
      const { baseSlug, id: hostId } = extractIdFromSlug(hostSlug);
      const hostProfiles = await storage.getHostProfiles();
      const host = hostId
        ? hostProfiles.find(p => p.id === hostId)
        : hostProfiles.find(p =>
            slugify(p.displayName) === hostSlug ||
            (p.stageName && slugify(p.stageName) === hostSlug)
          );
      if (!host) return res.status(404).json({ message: "Host not found" });

      const user = await storage.getUser(host.userId);
      const hostComps = (await storage.getCompetitionsByCreator(host.userId))
        .map((competition) => ({
          ...competition,
          status: getEffectiveCompetitionStatus(competition),
        }))
        .filter((competition) => competition.status !== "draft")
        .map((competition) => ({
          id: competition.id,
          title: competition.title,
          description: competition.description,
          category: competition.category,
          coverImage: competition.coverImage,
          status: competition.status,
          startDate: competition.startDate,
          endDate: competition.endDate,
        }));

      const hostSocialLinks = (host as any).socialLinks || user?.socialLinks;
      res.json({
        host: {
          id: host.id,
          displayName: host.displayName,
          stageName: host.stageName || null,
          bio: host.bio || null,
          category: host.category || null,
          location: host.location || null,
          imageUrls: host.imageUrls || [],
          socialLinks: parsePublicLinks(hostSocialLinks),
          customLinks: parseCustomPublicLinks(hostSocialLinks),
          profileImageUrl: user?.profileImageUrl || null,
        },
        competitions: hostComps,
      });
    } catch (error: any) {
      console.error("Host slug resolution error:", error);
      res.status(500).json({ message: "Failed to resolve host profile" });
    }
  });

  app.get("/api/resolve/:categorySlug/:compSlug/:talentSlug/videos", async (req, res) => {
    try {
      const { categorySlug, compSlug, talentSlug } = req.params;
      const media = await getCachedPublicResponse(
        `resolve-videos:library:${categorySlug}:${compSlug}:${talentSlug}`,
        10_000,
        async () => {
          const competitions = await storage.getCompetitions();
          const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
          if (!comp) return null;

          const contestants = await storage.getContestantsByCompetition(comp.id);
          const { id: talentId } = extractIdFromSlug(talentSlug);
          const contestant = talentId
            ? contestants.find(c => c.talentProfile.id === talentId)
            : contestants.find(c =>
                slugify(c.talentProfile.displayName) === talentSlug ||
                (c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug)
              );
          if (!contestant) return null;

          const talentName = (contestant.talentProfile.stageName || contestant.talentProfile.displayName).trim();
           const talentVideos = await getCompetitionScopedTalentVideos(contestant.talentProfile, comp, talentName);

          const videos = talentVideos.map((v: any) => ({
            uri: v.uri,
             name: formatVimeoDisplayName(v.name, comp.title, talentName),
            link: v.link,
            embedUrl: v.player_embed_url,
            duration: v.duration,
            width: v.width,
            height: v.height,
            thumbnail: getVideoThumbnail(v),
          }));
          return {
            videoThumbnail: videos[0]?.thumbnail || null,
            videos,
          };
        },
      );
      if (!media) return res.status(404).json({ message: "Contestant not found" });
      res.setHeader("Cache-Control", "no-store");
      res.json(media);
    } catch (error: any) {
      console.error("Contestant video resolution error:", error);
      res.status(500).json({ message: "Failed to load contestant videos" });
    }
  });

  // Bundle endpoint — returns contestant + media + competition list in one round-trip,
  // replacing the 3 sequential fetches contestant-share.tsx previously made.
  // Playback addresses for the native iPhone/Android apps. Returns the requested
  // contestant's videos (including other competitions) plus the next few
  // contestants, so the app can have streams ready before a viewer taps play.
  // Addresses come from the shared 23-hour Vimeo play-URL cache.
  app.get("/api/app/playback/:categorySlug/:compSlug/:talentSlug", async (req, res) => {
    try {
      const { categorySlug, compSlug, talentSlug } = req.params;
      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const contestants = await storage.getContestantsByCompetition(comp.id);
      const { id: talentId } = extractIdFromSlug(talentSlug);
      const index = talentId
        ? contestants.findIndex((c) => c.talentProfile.id === talentId)
        : contestants.findIndex((c) =>
            slugify(c.talentProfile.displayName) === talentSlug ||
            (!!c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug));
      if (index < 0) return res.status(404).json({ message: "Contestant not found in this competition" });

      const requested = Math.min(Math.max(Number(req.query.next) || 3, 0), 6);
      const targets: Array<{ contestantId: number; uris: string[] }> = [];
      const current = contestants[index];
      const hidden = new Set<string>(current.talentProfile.hiddenVideoUris || []);
      const currentUri = current.talentProfile.competitionVideoUris?.[String(comp.id)];
      const ownVideos = await getCompetitionScopedTalentVideos(
        current.talentProfile, comp, current.talentProfile.stageName || current.talentProfile.displayName,
      );
      const ownUris = [currentUri, ...ownVideos.map((video) => video.uri), ...Object.values(current.talentProfile.competitionVideoUris || {})]
        .filter((uri): uri is string => typeof uri === "string" && !!uri && !hidden.has(uri));
      targets.push({ contestantId: current.id, uris: Array.from(new Set(ownUris)) });
      for (let step = 1; step <= requested && step < contestants.length; step += 1) {
        const next = contestants[(index + step) % contestants.length];
        const nextHidden = new Set<string>(next.talentProfile.hiddenVideoUris || []);
        const uri = next.talentProfile.competitionVideoUris?.[String(comp.id)];
        if (typeof uri === "string" && uri && !nextHidden.has(uri)) {
          targets.push({ contestantId: next.id, uris: [uri] });
        }
      }

      const seen = new Set<string>();
      const items = (await Promise.all(targets.flatMap((target) => target.uris.map(async (uri) => {
        const videoId = extractVimeoVideoId(uri);
        if (!videoId || seen.has(videoId)) return null;
        seen.add(videoId);
        try {
          const urls = await getVideoPlayUrls(videoId);
          if (!urls.hls && urls.progressive.length === 0) return null;
          const mp4 = [...urls.progressive].filter((f) => f.height <= 720).pop() || urls.progressive[0] || null;
          return {
            contestantId: target.contestantId,
            videoId,
            hls: urls.hls,
            mp4: mp4?.link || null,
            poster: urls.thumbnailUrl,
            expiresAt: urls.expiresAt,
          };
        } catch {
          return null;
        }
      })))).filter((item): item is NonNullable<typeof item> => !!item);

      res.setHeader("Cache-Control", "private, max-age=300");
      res.json({ items });
    } catch (error) {
      console.error("App playback lookup failed:", error);
      res.status(500).json({ message: "Video playback could not be prepared" });
    }
  });

  app.get("/api/resolve/:categorySlug/:compSlug/:talentSlug/bundle", async (req, res) => {
    try {
      const { categorySlug, compSlug, talentSlug } = req.params;

      // 1. Resolve competition
      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      // 2. Resolve contestant
      const contestants = await storage.getContestantsByCompetition(comp.id);
      const { id: talentId } = extractIdFromSlug(talentSlug);
      const contestant = talentId
        ? contestants.find(c => c.talentProfile.id === talentId)
        : contestants.find(c =>
            slugify(c.talentProfile.displayName) === talentSlug ||
            (c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug)
          );
      if (!contestant) return res.status(404).json({ message: "Contestant not found in this competition" });

      // 3. Fetch all data in parallel — votes, media (cached), host profile
      const [totalVotes, media, hostedByProfile, otherCompetitionVideos] = await Promise.all([
        storage.getTotalVotesByCompetition(comp.id),
        getCachedPublicResponse(
          `resolve-videos:library:${categorySlug}:${compSlug}:${talentSlug}`,
          10_000,
          async () => {
            const talentName = (contestant.talentProfile.stageName || contestant.talentProfile.displayName).trim();
            const talentVideos = await getCompetitionScopedTalentVideos(contestant.talentProfile, comp, talentName);

            // Use resolveVideoThumbnail to hit the /pictures API when the embedded
            // thumbnail is missing or inactive — gets the best available still frame.
            const videos = await Promise.all(talentVideos.map(async (v: any) => ({
              uri: v.uri,
              name: formatVimeoDisplayName(v.name, comp.title, talentName),
              link: v.link,
              embedUrl: v.player_embed_url,
              duration: v.duration,
              width: v.width,
              height: v.height,
              thumbnail: await resolveVideoThumbnail(v).catch(() => getVideoThumbnail(v)),
            })));
            return {
              videoThumbnail: videos[0]?.thumbnail || null,
              videos,
              shareVideo: await getContestantShareVideo(comp, contestant.talentProfile, getPublicOrigin(), {
                getVideos: async () => talentVideos,
              }),
            };
          }
        ),
        (async () => {
          try {
            if (!comp.createdBy) return null;
            return await storage.getUser(comp.createdBy) || null;
          } catch { return null; }
        })(),
        getCachedPublicResponse(
          `resolve-profile-videos:${contestant.talentProfile.id}:${comp.id}`,
          60_000,
          async () => {
            const profile = contestant.talentProfile;
            const talentName = (profile.stageName || profile.displayName).trim();
            const otherEntries = (await storage.getContestantsByTalent(profile.id))
              .filter((entry) => entry.applicationStatus === "approved" && entry.competitionId !== comp.id);
            const videosByCompetition = await Promise.all(otherEntries.map(async (entry) => {
              const otherCompetition = await storage.getCompetition(entry.competitionId);
              if (!otherCompetition) return [];
              const scopedVideos = await getCompetitionScopedTalentVideos(profile, otherCompetition, talentName);
              return Promise.all(scopedVideos.map(async (video: any) => ({
                uri: video.uri,
                name: formatVimeoDisplayName(video.name, otherCompetition.title, talentName),
                embedUrl: video.player_embed_url,
                duration: video.duration,
                width: video.width,
                height: video.height,
                thumbnail: await resolveVideoThumbnail(video).catch(() => getVideoThumbnail(video)),
                competitionId: otherCompetition.id,
                competitionTitle: otherCompetition.title,
              })));
            }));
            return videosByCompetition.flat();
          },
        ),
      ]);

      res.setHeader("Cache-Control", "no-store");
      res.json({
        competition: {
          ...comp,
          description: getCompetitionPublicDescription(comp),
          contestantDivisions: getContestantDivisionOptions(comp),
        },
        contestant: {
          ...contestant,
          contestantDivision: getContestantDivisionLabel(comp, contestant.contestantDivision),
          voteCount: contestant.rawVoteCount,
          tournamentPoints: contestant.voteCount,
          videoThumbnail: media?.videoThumbnail ?? null,
          videos: media?.videos ?? [],
        },
        shareVideo: media?.shareVideo ?? null,
        totalVotes,
        contestants,
        hostedBy: hostedByProfile,
        otherCompetitionVideos,
      });
    } catch (error: any) {
      console.error("Bundle resolution error:", error);
      res.status(500).json({ message: "Failed to resolve profile bundle" });
    }
  });

  app.get("/api/resolve/:categorySlug/:compSlug/:talentSlug", async (req, res) => {
    try {
      const { categorySlug, compSlug, talentSlug } = req.params;
      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return res.status(404).json({ message: "Competition not found" });

      const contestants = await storage.getContestantsByCompetition(comp.id);
      const { baseSlug: talentBase, id: talentId } = extractIdFromSlug(talentSlug);
      let contestant = talentId
        ? contestants.find(c => c.talentProfile.id === talentId)
        : contestants.find(c =>
            slugify(c.talentProfile.displayName) === talentSlug ||
            (c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug)
          );
      if (!contestant) return res.status(404).json({ message: "Contestant not found in this competition" });

      const totalVotes = await storage.getTotalVotesByCompetition(comp.id);

      res.json({
        competition: {
          ...comp,
          description: getCompetitionPublicDescription(comp),
          contestantDivisions: getContestantDivisionOptions(comp),
        },
        contestant: {
          ...contestant,
          contestantDivision: getContestantDivisionLabel(comp, contestant.contestantDivision),
          voteCount: contestant.rawVoteCount,
          tournamentPoints: contestant.voteCount,
          videoThumbnail: null,
          videos: [],
        },
        totalVotes,
      });
    } catch (error: any) {
      console.error("Slug resolution error:", error);
      res.status(500).json({ message: "Failed to resolve profile" });
    }
  });

  const driveUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 500 * 1024 * 1024 },
  });

  app.post("/api/admin/drive/upload", driveUpload.single('file'), async (req: Request, res: Response): Promise<void> => {
    try {
      const { folderUrl } = req.body;
      const file = req.file;
      if (!file) { res.status(400).json({ message: "No file provided" }); return; }
      if (!folderUrl) { res.status(400).json({ message: "No folder URL provided" }); return; }

      const folderIdMatch = folderUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (!folderIdMatch) { res.status(400).json({ message: "Invalid Google Drive folder URL" }); return; }
      const folderId = folderIdMatch[1];

      const customFileName = req.body.customFileName;
      const finalFilename = customFileName || file.originalname;

      const result = await uploadFileToDriveFolder(folderId, finalFilename, file.mimetype, file.buffer);
      console.log(`File uploaded to Google Drive: ${result.name} (${result.id})`);
      res.json({
        message: "File uploaded successfully",
        file: { id: result.id, name: result.name, link: result.webViewLink, size: result.size },
      });
    } catch (error: any) {
      console.error("Google Drive upload error:", error);
      if (error.code === 403) {
        res.status(403).json({ message: "Permission denied. The service account may not have Editor access to this folder." });
      } else {
        res.status(500).json({ message: error.message || "Failed to upload file to Google Drive" });
      }
    }
  });

  app.get("/api/admin/drive/folder-files", async (req: Request, res: Response): Promise<void> => {
    try {
      const folderUrl = req.query.folderUrl as string;
      if (!folderUrl) { res.status(400).json({ message: "folderUrl query parameter required" }); return; }
      const folderIdMatch = folderUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (!folderIdMatch) { res.status(400).json({ message: "Invalid Google Drive folder URL" }); return; }
      const folderId = folderIdMatch[1];
      const files = await listFilesInFolder(folderId);
      res.json({ files });
    } catch (error: any) {
      console.error("List Drive folder files error:", error);
      res.status(500).json({ message: error.message || "Failed to list files" });
    }
  });

  app.delete("/api/admin/drive/file/:fileId", async (req: Request<ParamsFlatDictionary>, res: Response): Promise<void> => {
    try {
      const { fileId } = req.params;
      await deleteFile(fileId);
      console.log(`Deleted Drive file: ${fileId}`);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Delete Drive file error:", error);
      res.status(500).json({ message: error.message || "Failed to delete file" });
    }
  });

  app.get("/robots.txt", (_req, res) => {
    const baseUrl = getPublicOrigin();
    const disallowedPaths = [
      "/api/",
      "/admin",
      "/thequest/admin",
      "/thequest/checkout/",
      "/thequest/my-purchases",
      "/thequest/viewer",
      "/thequest/dashboard",
      "/thequest/login",
      "/thequest/register",
    ];
    const crawlerGroups = ["OAI-SearchBot", "Claude-SearchBot", "Claude-User", "ChatGPT-User", "*"]
      .map((agent) => [
        `User-agent: ${agent}`,
        "Allow: /",
        ...disallowedPaths.map((path) => `Disallow: ${path}`),
        "",
      ].join("\n"))
      .join("\n");
    res.set("Content-Type", "text/plain").send(
      `# Public pages are available to search and answer crawlers, including AI search crawlers.\n` +
      `${crawlerGroups}` +
      `Sitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get("/llms.txt", async (_req, res) => {
    try {
      const baseUrl = getPublicOrigin();
      const [competitions, hostProfiles] = await Promise.all([
        storage.getCompetitions(),
        storage.getHostProfiles(),
      ]);
      const markdownLabel = (value: string) => value.replace(/[\\[\]()]/g, "\\$&");
      const publicCompetitions = competitions
        .filter((competition) => competition.status !== "draft");
      const publicHosts = hostProfiles;
      const publicArtistsById = new Map<number, { id: number; name: string }>();
      for (const competition of publicCompetitions) {
        const contestants = await storage.getContestantsByCompetition(competition.id);
        for (const contestant of contestants) {
          const profile = contestant.talentProfile;
          const name = String(profile.stageName || profile.displayName || "").trim();
          if (String(profile.role || "").toLowerCase() === "talent" && profile.id && name) {
            publicArtistsById.set(profile.id, { id: profile.id, name });
          }
        }
      }
      const publicArtists = [...publicArtistsById.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 100);
      const lines = [
        "# The Quest",
        "",
        "> The Quest is CB Publishing's public talent competition and voting platform. Visitors can browse competitions, view competitor profiles, vote, nominate talent, and explore hosts.",
        "",
        `Canonical site: ${baseUrl}/thequest`,
        "",
        "## Start here",
        `- [The Quest](${baseUrl}/thequest)`,
        `- [Browse competitions](${baseUrl}/thequest/competitions)`,
        `- [Host a competition](${baseUrl}/thequest/host)`,
        `- [About The Quest](${baseUrl}/thequest/about)`,
        `- [Frequently asked questions](${baseUrl}/thequest/faq)`,
        `- [Nominate talent](${baseUrl}/thequest/nominate)`,
        `- [Nonprofit program](${baseUrl}/thequest/NonProfits)`,
        `- [XML sitemap](${baseUrl}/sitemap.xml)`,
        "",
        "## Public competitions",
        ...publicCompetitions.map((competition) =>
          `- [${markdownLabel(competition.title)} — ${markdownLabel(competition.category)}](${baseUrl}/thequest/${slugify(competition.category)}/${competitionSlugOf(competition)})`
        ),
        "",
        "## Public host profiles",
        ...publicHosts.map((profile) => {
          const name = profile.stageName || profile.displayName;
          return `- [${markdownLabel(name)}](${baseUrl}/thequest/host/${slugifyWithId(name, profile.id)})`;
        }),
        "",
        "## Public artist profiles",
        ...publicArtists.map((artist) =>
          `- [${markdownLabel(artist.name)}](${baseUrl}/thequest/${slugifyWithId(artist.name, artist.id)})`
        ),
        "",
        "The XML sitemap contains the complete set of current public competition and artist URLs.",
      ];
      res.type("text/plain; charset=utf-8").send(lines.join("\n"));
    } catch (error) {
      console.error("LLM guide generation error:", error);
      res.status(500).type("text/plain").send("Error generating LLM guide");
    }
  });

  // Lets https://cbpublishing.live/thequest/... links open the iPhone/Android apps.
  // Both files stay unavailable until the owner supplies the real signing details.
  app.get("/.well-known/apple-app-site-association", (_req, res) => {
    const teamId = (process.env.APPLE_TEAM_ID || "").trim();
    if (!teamId) return res.status(404).type("text/plain").send("Not configured");
    res.type("application/json").json({
      applinks: {
        details: [{
          appIDs: [`${teamId}.live.cbpublishing.thequest`],
          components: [
            { "/": "/thequest/checkout/*", exclude: true },
            { "/": "/thequest/*" },
          ],
        }],
      },
    });
  });

  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const fingerprints = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS || "")
      .split(",").map((value) => value.trim()).filter(Boolean);
    if (fingerprints.length === 0) return res.status(404).type("text/plain").send("Not configured");
    res.type("application/json").json([{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "live.cbpublishing.thequest",
        sha256_cert_fingerprints: fingerprints,
      },
    }]);
  });

  app.get("/sitemap.xml", async (_req, res) => {
    try {
      const baseUrl = getPublicOrigin();

      const [competitions, hostProfiles] = await Promise.all([
        storage.getCompetitions(),
        storage.getHostProfiles(),
      ]);

      const activeComps = competitions.filter(c => c.status !== "draft");
      const seen = new Set<string>();
      const entries: string[] = [];
      const toLastmod = (value: any): string | undefined => {
        const normalized = value && typeof value.toDate === "function" ? value.toDate() : value;
        if (!normalized) return undefined;
        const date = normalized instanceof Date ? normalized : new Date(normalized);
        return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
      };
      const addUrl = (loc: string, options: { lastmod?: string; image?: string | null; imageTitle?: string } = {}) => {
        if (seen.has(loc)) return;
        seen.add(loc);
        const lastmod = options.lastmod ? `<lastmod>${escapeXml(options.lastmod)}</lastmod>` : "";
        const imageUrl = safeExternalHttpUrl(options.image);
        const image = imageUrl
          ? `<image:image><image:loc>${escapeXml(imageUrl)}</image:loc>${options.imageTitle ? `<image:title>${escapeXml(options.imageTitle)}</image:title>` : ""}</image:image>`
          : "";
        entries.push(`<url><loc>${escapeXml(loc)}</loc>${lastmod}${image}</url>`);
      };

      [
        `${baseUrl}/`,
        `${baseUrl}/thequest`,
        `${baseUrl}/thequest/competitions`,
        `${baseUrl}/thequest/nominate`,
        `${baseUrl}/thequest/host`,
        `${baseUrl}/thequest/about`,
        `${baseUrl}/thequest/faq`,
        `${baseUrl}/thequest/NonProfits`,
      ].forEach((loc) => addUrl(loc));

      for (const profile of hostProfiles) {
        const name = String(profile.stageName || profile.displayName || "").trim();
        const hostSlug = slugifyWithId(name, profile.id);
        if (!hostSlug) continue;
        const hostUrl = `${baseUrl}/thequest/host/${hostSlug}`;
        const user = await storage.getUser(profile.userId);
        const image = (profile as any).profileImageUrl || user?.profileImageUrl || profile.imageUrls?.[0];
        addUrl(hostUrl, {
          lastmod: toLastmod((profile as any).updatedAt || (profile as any).createdAt),
          image,
          imageTitle: name,
        });
      }

      const publicArtistProfiles = new Map<number, any>();
      for (const comp of activeComps) {
        const categorySlug = slugify(comp.category);
        const compSlug = competitionSlugOf(comp);
        if (!categorySlug || !compSlug) continue;
        const compUrl = `${baseUrl}/thequest/${categorySlug}/${compSlug}`;
        addUrl(compUrl, {
          lastmod: toLastmod((comp as any).updatedAt || (comp as any).createdAt),
          image: comp.coverImage,
          imageTitle: comp.title,
        });

        const contestants = await storage.getContestantsByCompetition(comp.id);
        for (const contestant of contestants) {
          const profile = contestant.talentProfile;
          const name = profile.stageName || profile.displayName;
          const talentSlug = slugifyWithId(name, profile.id);
          if (!talentSlug) continue;
          if (String(profile.role || "").toLowerCase() === "talent") {
            publicArtistProfiles.set(profile.id, profile);
          }
          const talentUrl = `${compUrl}/${talentSlug}`;
          addUrl(talentUrl, {
            lastmod: toLastmod((profile as any).updatedAt || (contestant as any).updatedAt || (profile as any).createdAt),
            image: profile.imageUrls?.[0],
            imageTitle: name,
          });
        }
      }

      for (const profile of publicArtistProfiles.values()) {
        const name = String(profile.stageName || profile.displayName || "").trim();
        addUrl(`${baseUrl}/thequest/${slugifyWithId(name, profile.id)}`, {
          lastmod: toLastmod(profile.updatedAt || profile.createdAt),
          image: profile.imageUrls?.[0],
          imageTitle: name,
        });
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        `${entries.map((entry) => `  ${entry}`).join("\n")}\n</urlset>`;
      res.set("Content-Type", "application/xml").send(xml);
    } catch (err) {
      console.error("Sitemap error:", err);
      res.status(500).send("Error generating sitemap");
    }
  });

  // ── Vote Detail Routes (admin) ──────────────────────────────────
  app.get("/api/analytics/contestant/:contestantId/competition/:competitionId/votes", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const contestantId = parseInt(req.params.contestantId);
      const competitionId = parseInt(req.params.competitionId);
      const stageId = typeof req.query.stageId === "string" ? req.query.stageId : undefined;
      const votes = await firestoreVotes.getVotesByContestant(contestantId, competitionId, stageId);
      const purchases = await firestoreVotePurchases.getByCompetition(competitionId);
      const contestantPurchases = purchases.filter(p => p.contestantId === contestantId && (!stageId || p.stageId === stageId));
      const contributors = contestantPurchases.map(p => ({
        name: p.guestName || null,
        email: p.guestEmail || null,
        userId: p.userId || p.viewerId || null,
        voteCount: p.voteCount,
        amount: (p.amount || 0) / 100,
        date: p.purchasedAt,
      }));
      const onlineVotes = votes.filter(v => v.source === "online").length;
      const inPersonVotes = votes.filter(v => v.source === "in_person").length;
      const referralVotes = votes.filter(v => v.refCode).length;
      const freeVotes = votes.filter(v => !v.purchaseId).length;
      const purchasedVotes = votes.filter(v => v.purchaseId).length;
      res.json({
        total: votes.length,
        online: onlineVotes,
        inPerson: inPersonVotes,
        referral: referralVotes,
        free: freeVotes,
        purchased: purchasedVotes,
        contributors,
      });
    } catch (err: any) {
      console.error("Contestant vote detail error:", err);
      res.status(500).json({ message: "Failed to get vote details" });
    }
  });

  app.get("/api/analytics/competition/:competitionId/votes", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const competitionId = parseInt(req.params.competitionId);
      const stageId = typeof req.query.stageId === "string" ? req.query.stageId : undefined;
      const votes = await firestoreVotes.getVotesByCompetition(competitionId, stageId);
      const purchases = await firestoreVotePurchases.getByCompetition(competitionId);
      const contributors = purchases.filter(p => !stageId || p.stageId === stageId).map(p => ({
        name: p.guestName || null,
        email: p.guestEmail || null,
        userId: p.userId || p.viewerId || null,
        contestantId: p.contestantId,
        voteCount: p.voteCount,
        amount: (p.amount || 0) / 100,
        date: p.purchasedAt,
      }));
      const onlineVotes = votes.filter(v => v.source === "online").length;
      const inPersonVotes = votes.filter(v => v.source === "in_person").length;
      const referralVotes = votes.filter(v => v.refCode).length;
      const freeVotes = votes.filter(v => !v.purchaseId).length;
      const purchasedVotes = votes.filter(v => v.purchaseId).length;
      const byContestant: Record<number, number> = {};
      votes.forEach(v => { byContestant[v.contestantId] = (byContestant[v.contestantId] || 0) + 1; });
      const comp = await storage.getCompetition(competitionId);
      if (!comp) return res.status(404).json({ message: "Competition not found" });
      const [contestants, platform, voteSplit] = await Promise.all([
        storage.getContestantsByCompetition(competitionId),
        getFirestore().collection("platformSettings").doc("global").get(),
        stageId ? Promise.resolve(undefined) : firestoreVotes.getVoteSplitByCompetition(competitionId),
      ]);
      const freeVoteMultiplier = Math.max(1, Number(platform.get("freeVoteMultiplier")) || 60);
      const stageSplit = new Map<number, { free: number; paid: number }>();
      if (stageId) for (const vote of votes) {
        const split = stageSplit.get(vote.contestantId) ?? { free: 0, paid: 0 };
        if (vote.purchaseId) split.paid++; else split.free++;
        stageSplit.set(vote.contestantId, split);
      }
      const standings = contestants.map((contestant) => {
        const { free, paid } = (voteSplit ?? stageSplit).get(contestant.id) ?? { free: 0, paid: 0 };
        return {
          contestantId: contestant.id,
          name: contestant.talentProfile.displayName,
          free,
          paid,
          points: stageId ? free * freeVoteMultiplier + paid : contestant.voteCount,
        };
      }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name) || a.contestantId - b.contestantId);
      const stageBreakdown = !stageId && comp?.stages
        ? await Promise.all(comp.stages.map(async (stage) => {
          const stageVotes = await firestoreVotes.getVotesByCompetition(competitionId, stage.id);
          return {
            stageId: stage.id,
            stageName: stage.name,
            total: stageVotes.length,
            free: stageVotes.filter(v => !v.purchaseId).length,
            purchased: stageVotes.filter(v => !!v.purchaseId).length,
          };
        }))
        : undefined;
      res.json({
        total: votes.length,
        online: onlineVotes,
        inPerson: inPersonVotes,
        referral: referralVotes,
        free: freeVotes,
        purchased: purchasedVotes,
        byContestant,
        contributors,
        stageId: stageId || null,
        stageBreakdown,
        standings,
        freeVoteMultiplier,
      });
    } catch (err: any) {
      console.error("Competition vote detail error:", err);
      res.status(500).json({ message: "Failed to get vote details" });
    }
  });

  // ── Referral Code Routes ──────────────────────────────────────────
  app.post("/api/referral/create", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { name, email, customCode, competitionId, contestantId } = req.body;
      if (!name) return res.status(400).json({ message: "Name is required" });
      const customId = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      let result;
      if (customCode && customCode.trim()) {
        const codeStr = customCode.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, "");
        if (codeStr.length < 3 || codeStr.length > 20) {
          return res.status(400).json({ message: "Custom code must be 3-20 characters (letters, numbers, dashes, underscores)" });
        }
        const existing = await firestoreReferrals.getCodeByCode(codeStr);
        if (existing) {
          return res.status(400).json({ message: "This code is already taken" });
        }
        result = await firestoreReferrals.generateCode(
          customId,
          "custom",
          name,
          null,
          { ownerEmail: email || undefined, competitionId: competitionId || undefined, contestantId: contestantId || undefined, skipDuplicateCheck: true, customCode: codeStr }
        );
      } else {
        result = await firestoreReferrals.generateCode(
          customId,
          "custom",
          name,
          null,
          { ownerEmail: email || undefined, competitionId: competitionId || undefined, contestantId: contestantId || undefined, skipDuplicateCheck: true }
        );
      }
      res.json(result);
    } catch (err: any) {
      console.error("Create referral code error:", err);
      res.status(500).json({ message: err.message || "Failed to create referral code" });
    }
  });

  app.post("/api/referral/generate", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const fsUser = await getFirestoreUser(uid);
      if (!fsUser) return res.status(404).json({ message: "User not found" });

      let ownerType: "talent" | "host" | "admin" = "talent";
      if (fsUser.level >= 4) ownerType = "admin";
      else if (fsUser.level >= 3) ownerType = "host";

      const profile = await storage.getTalentProfileByUserId(uid);
      const ownerName = profile?.displayName || fsUser.email || uid;
      let competitionIds: number[] = [];
      if (profile) {
        const contests = await storage.getContestantsByTalent(profile.id);
        competitionIds = contests
          .filter(c => c.applicationStatus === "approved")
          .map(c => c.competitionId);
      }
      const code = await firestoreReferrals.generateCode(uid, ownerType, ownerName, profile?.id || null, {
        competitionId: competitionIds[0] || undefined,
        competitionIds,
      });
      res.json(code);
    } catch (err: any) {
      console.error("Generate referral code error:", err);
      res.status(500).json({ message: "Failed to generate referral code" });
    }
  });

  app.put("/api/referral/my-code", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const { newCode } = req.body;
      if (!newCode) return res.status(400).json({ message: "New code is required" });

      const cleaned = newCode.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, "");
      if (cleaned.length < 3 || cleaned.length > 20) {
        return res.status(400).json({ message: "Code must be 3-20 characters (letters, numbers, dashes, underscores)" });
      }

      const profile = await storage.getTalentProfileByUserId(uid);
      let competitionIds: number[] = [];
      if (profile) {
        const contests = await storage.getContestantsByTalent(profile.id);
        competitionIds = contests
          .filter(c => c.applicationStatus === "approved")
          .map(c => c.competitionId);
      }

      const existing = await firestoreReferrals.getCodeByOwner(uid);
      if (existing) {
        const updated = await firestoreReferrals.updateCode(existing.code, {
          newCode: cleaned,
          competitionIds,
          competitionId: competitionIds[0] || null,
        });
        res.json(updated);
      } else {
        const fsUser = await getFirestoreUser(uid);
        if (!fsUser) return res.status(404).json({ message: "User not found" });
        const userLevel = typeof fsUser.level === "number" ? fsUser.level : (fsUser.level === "admin" ? 4 : fsUser.level === "host" ? 3 : fsUser.level === "talent" ? 2 : 1);
        if (userLevel < 2) return res.status(403).json({ message: "Only talents, hosts, and admins can create promo codes" });
        let ownerType: "talent" | "host" | "admin" = "talent";
        if (userLevel >= 4) ownerType = "admin";
        else if (userLevel >= 3) ownerType = "host";
        const ownerName = profile?.displayName || fsUser.email || uid;
        const created = await firestoreReferrals.generateCode(uid, ownerType, ownerName, profile?.id || null, {
          customCode: cleaned,
          competitionId: competitionIds[0] || undefined,
          competitionIds,
        });
        res.json(created);
      }
    } catch (err: any) {
      console.error("Update own referral code error:", err);
      res.status(500).json({ message: err.message || "Failed to update referral code" });
    }
  });

  app.get("/api/referral/my-code", firebaseAuth, async (req, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      const code = await getOrCreateUserReferralCode(uid);
      res.json(code || null);
    } catch (err: any) {
      console.error("Get referral code error:", err);
      res.status(500).json({ message: "Failed to get referral code" });
    }
  });

  app.get("/api/referral/stats", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const stats = await firestoreReferrals.getAllStats();
      const codes = await firestoreReferrals.getAllCodes();
      res.json({ stats, codes });
    } catch (err: any) {
      console.error("Get referral stats error:", err);
      res.status(500).json({ message: "Failed to get referral stats" });
    }
  });

  app.put("/api/referral/:code", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { newCode, ownerName, ownerEmail, ownerType, competitionId, contestantId } = req.body;
      if (newCode) {
        const cleaned = newCode.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, "");
        if (cleaned.length < 3 || cleaned.length > 20) {
          return res.status(400).json({ message: "Code must be 3-20 characters (letters, numbers, dashes, underscores)" });
        }
      }
      const sanitizedCode = newCode ? newCode.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, "") : undefined;
      const updated = await firestoreReferrals.updateCode(req.params.code, {
        newCode: sanitizedCode || undefined,
        ownerName: ownerName || undefined,
        ownerEmail: ownerEmail !== undefined ? ownerEmail : undefined,
        ownerType: ownerType || undefined,
        competitionId: competitionId !== undefined ? competitionId : undefined,
        contestantId: contestantId !== undefined ? contestantId : undefined,
      });
      res.json(updated);
    } catch (err: any) {
      console.error("Update referral code error:", err);
      res.status(500).json({ message: err.message || "Failed to update referral code" });
    }
  });

  app.delete("/api/referral/:code", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      await firestoreReferrals.deleteCode(req.params.code);
      res.json({ success: true });
    } catch (err: any) {
      console.error("Delete referral code error:", err);
      res.status(500).json({ message: "Failed to delete referral code" });
    }
  });

  // ── Analytics Routes ─────────────────────────────────────────────
  app.get("/api/analytics/nominations", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const [allSubmissions, competitions] = await Promise.all([
        firestoreJoinSubmissions.getAll(),
        storage.getCompetitions(),
      ]);
      const compMap: Record<number, string> = {};
      for (const c of competitions) compMap[c.id] = c.title;

      const nominations = allSubmissions
        .filter(s => s.type === "nomination")
        .map(s => ({
          id: s.id,
          createdAt: s.createdAt,
          nomineeName: s.fullName,
          nomineeEmail: s.email,
          nominatorName: s.nominatorName || null,
          nominatorEmail: s.nominatorEmail || null,
          competitionId: s.competitionId || null,
          competitionTitle: s.competitionId ? (compMap[s.competitionId] || `Competition #${s.competitionId}`) : "No competition",
          amountPaid: s.amountPaid || 0,
          transactionId: s.transactionId || null,
          referralCode: (s as any).referralCode || null,
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      res.json({ nominations });
    } catch (err: any) {
      console.error("Nominations analytics error:", err);
      res.status(500).json({ message: "Failed to get nomination data" });
    }
  });

  app.get("/api/admin/payment-attempts", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const rawStatus = typeof req.query.status === "string" ? req.query.status : "";
      const status = rawStatus && ["processing", "charged", "completed", "failed"].includes(rawStatus)
        ? rawStatus as "processing" | "charged" | "completed" | "failed"
        : undefined;
      const route = typeof req.query.route === "string" && req.query.route.length <= 100
        ? req.query.route
        : undefined;
      const parseDate = (value: unknown, endOfDay = false) => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
        const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
        return Number.isNaN(date.getTime()) ? undefined : date;
      };
      const from = parseDate(req.query.from);
      const to = parseDate(req.query.to, true);
      const attempts = await getPaymentAttempts({ status, route, from, to, limit: 250 });

      // Self-heal: a charge whose votes were already recorded is complete.
      for (const attempt of attempts) {
        if (attempt.status !== "charged" || !attempt.transactionId) continue;
        try {
          const found = await getFirestore().collection("votePurchases")
            .where("transactionId", "==", attempt.transactionId).limit(1).get();
          if (found.empty) continue;
          const purchaseData = found.docs[0].data() as any;
          // Finish any votes the original request did not get to record (idempotent).
          await storage.castBulkVotes({
            contestantId: purchaseData.contestantId,
            competitionId: purchaseData.competitionId,
            stageId: purchaseData.stageId || null,
            userId: purchaseData.viewerId || `guest_${purchaseData.id}`,
            purchaseId: purchaseData.id,
            voteCount: purchaseData.voteCount,
            source: purchaseData.source || "online",
            refCode: purchaseData.refCode || null,
          });
          invalidatePublicResponseCache("stats:total-votes");
          await completePayment(attempt.id, { success: true, reconciled: true, purchaseId: purchaseData.id });
          attempt.status = "completed";
        } catch (healError) {
          console.error("Payment reconcile failed:", healError);
        }
      }
      const settingsSnap = await getFirestore().collection("platformSettings").doc("global").get();
      const configuredPackages: Array<{ name?: string }> = settingsSnap.data()?.votePackages || [
        { name: "Starter Pack" }, { name: "Fan Pack" }, { name: "Super Fan Pack" },
      ];
      const packageNameCache = new Map<string, string>();
      const resolvePackageName = async (key: unknown): Promise<string | null> => {
        if (typeof key !== "string" || !key) return null;
        const [id, index, count] = key.split(":");
        if (id === "individual" && count) return `${count} Individual Vote${count === "1" ? "" : "s"}`;
        if (index !== undefined && index !== "" && configuredPackages[Number(index)]?.name) return configuredPackages[Number(index)].name!;
        if (packageNameCache.has(id)) return packageNameCache.get(id) || null;
        let name = "";
        try { name = (await firestoreVotePackages.get(id))?.name || ""; } catch {}
        packageNameCache.set(id, name);
        return name || null;
      };
      const packageNames = new Map<string, string | null>();
      for (const attempt of attempts) {
        const k = attempt.packageKey as string;
        if (k && !packageNames.has(k)) packageNames.set(k, await resolvePackageName(k));
      }
      const compNames = new Map<number, string>();
      const contestantNames = new Map<string, string>();
      for (const attempt of attempts) {
        const cid = attempt.competitionId as number | null;
        if (cid == null || compNames.has(cid)) continue;
        try {
          compNames.set(cid, (await storage.getCompetition(cid))?.title || "");
          for (const c of await storage.getContestantsByCompetition(cid)) {
            contestantNames.set(`${cid}:${c.id}`, c.talentProfile?.displayName || "");
          }
        } catch { compNames.set(cid, ""); }
      }

      const toIso = (value: unknown): string | null => {
        if (!value) return null;
        if (typeof (value as any)?.toDate === "function") return (value as any).toDate().toISOString();
        if (typeof value === "string") return value;
        if (value instanceof Date) return value.toISOString();
        if (typeof value === "object" && typeof (value as any)?._seconds === "number") {
          return new Date((value as any)._seconds * 1000).toISOString();
        }
        return null;
      };

      const report = attempts.map((attempt) => ({
        id: attempt.id,
        route: attempt.route || null,
        status: attempt.status || "processing",
        amountCents: Number(attempt.amountCents || 0),
        packageKey: attempt.packageKey || null,
        competitionId: attempt.competitionId ?? null,
        contestantId: attempt.contestantId ?? null,
        packageName: packageNames.get(attempt.packageKey as string) || null,
        competitionName: compNames.get(attempt.competitionId as number) || null,
        contestantName: contestantNames.get(`${attempt.competitionId}:${attempt.contestantId}`) || null,
        customerEmail: attempt.customerEmail || null,
        customerName: attempt.customerName || null,
        transactionId: attempt.transactionId || null,
        attemptCount: Number(attempt.attemptCount || 0),
        failureMessage: attempt.failureMessage || null,
        latestWebhookEvent: attempt.latestWebhookEvent || null,
        createdAt: toIso(attempt.createdAt),
        updatedAt: toIso(attempt.updatedAt),
        chargedAt: toIso(attempt.chargedAt),
        completedAt: toIso(attempt.completedAt),
        failedAt: toIso(attempt.failedAt),
      }));

      const summary = report.reduce((result, attempt) => {
        const statusKey = attempt.status as keyof typeof result.byStatus;
        if (statusKey in result.byStatus) result.byStatus[statusKey]++;
        if (attempt.status === "charged" || attempt.status === "completed") {
          result.capturedCents += attempt.amountCents;
        }
        return result;
      }, {
        total: report.length,
        capturedCents: 0,
        byStatus: { processing: 0, charged: 0, completed: 0, failed: 0 },
      });

      res.json({ summary, attempts: report });
    } catch (err: any) {
      console.error("Payment attempts report error:", err);
      res.status(500).json({ message: "Failed to load payment tracking data" });
    }
  });

  app.get("/api/analytics/overview", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const [competitions, allContestants, allSubmissions] = await Promise.all([
        storage.getCompetitions(),
        storage.getAllContestants(),
        firestoreJoinSubmissions.getAll(),
      ]);

      // Index nomination fees by competitionId
      const nomByComp: Record<string | number, { revenue: number; count: number; paid: number }> = {};
      let totalNominationRevenue = 0;
      let totalNominationCount = 0;
      let totalPaidNominations = 0;
      for (const sub of allSubmissions) {
        if (sub.type !== "nomination") continue;
        const cid = sub.competitionId ?? "none";
        if (!nomByComp[cid]) nomByComp[cid] = { revenue: 0, count: 0, paid: 0 };
        nomByComp[cid].count++;
        totalNominationCount++;
        if (sub.amountPaid && sub.amountPaid > 0) {
          nomByComp[cid].revenue += sub.amountPaid;
          nomByComp[cid].paid++;
          totalNominationRevenue += sub.amountPaid;
          totalPaidNominations++;
        }
      }

      let totalVotes = 0;
      let totalOnline = 0;
      let totalInPerson = 0;
      let totalVoteRevenue = 0;

      const competitionStats = [];
      for (const comp of competitions) {
        const breakdown = await storage.getVoteBreakdownByCompetition(comp.id);
        totalVotes += breakdown.total;
        totalOnline += breakdown.online;
        totalInPerson += breakdown.inPerson;

        const purchases = await firestoreVotePurchases.getByCompetition(comp.id);
        const voteRevenue = purchases.reduce((sum, p) => sum + (p.amount || 0), 0);
        totalVoteRevenue += voteRevenue;

        const nomData = nomByComp[comp.id] || { revenue: 0, count: 0, paid: 0 };
        const contestants = allContestants.filter(c => c.competitionId === comp.id && c.applicationStatus === "approved");

        competitionStats.push({
          id: comp.id,
          title: comp.title,
          category: comp.category,
          status: comp.status,
          totalVotes: breakdown.total,
          onlineVotes: breakdown.online,
          inPersonVotes: breakdown.inPerson,
          contestantCount: contestants.length,
          voteRevenue: voteRevenue / 100,
          nominationRevenue: nomData.revenue / 100,
          nominationCount: nomData.count,
          paidNominations: nomData.paid,
          revenue: (voteRevenue + nomData.revenue) / 100,
        });
      }

      const topContestants = [];
      for (const c of allContestants.filter(ct => ct.applicationStatus === "approved")) {
        const voteBreakdown = await storage.getContestantVoteBreakdown(c.id, c.competitionId);
        topContestants.push({
          id: c.id,
          name: c.talentProfile?.displayName || "Unknown",
          competitionTitle: c.competitionTitle,
          competitionId: c.competitionId,
          totalVotes: voteBreakdown.total,
          onlineVotes: voteBreakdown.online,
          inPersonVotes: voteBreakdown.inPerson,
        });
      }
      topContestants.sort((a, b) => b.totalVotes - a.totalVotes);

      res.json({
        totalVotes,
        totalOnline,
        totalInPerson,
        voteRevenue: totalVoteRevenue / 100,
        nominationRevenue: totalNominationRevenue / 100,
        totalRevenue: (totalVoteRevenue + totalNominationRevenue) / 100,
        totalNominations: totalNominationCount,
        paidNominations: totalPaidNominations,
        totalCompetitions: competitions.length,
        activeCompetitions: competitions.filter(c => c.status === "active" || c.status === "voting").length,
        totalContestants: allContestants.filter(c => c.applicationStatus === "approved").length,
        competitionStats: competitionStats.sort((a, b) => b.totalVotes - a.totalVotes),
        topContestants,
      });
    } catch (err: any) {
      console.error("Analytics overview error:", err);
      res.status(500).json({ message: "Failed to get analytics" });
    }
  });

  // Public metadata is now generated by getShareMeta for every request.
  // Keep legacy route handlers below inert so crawlers and browsers receive
  // the same canonical metadata and page fallback content.
  const socialCrawlerPattern = /$^/;

  app.get(["/thequest/login", "/thequest/register"], async (req, res, next) => {
    try {
      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const inviteToken = typeof req.query.invite === "string" ? req.query.invite : "";
      const invitation = inviteToken
        ? await firestoreInvitations.getByToken(inviteToken)
        : null;
      const competition = invitation?.competitionId
        ? await storage.getCompetition(invitation.competitionId)
        : null;

      const livery = await storage.getAllLivery().catch(() => null);
      const fallbackImage = livery?.find?.((item: any) => item.imageKey === "site_favicon")?.imageUrl
        || "https://cbpublishing.live/cb-logo-favicon.png?v=cbp-20260905";
      const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const competitionTitle = competition?.title || invitation?.suggestedEventName || "The Quest";
      const ogTitle = competition
        ? `${competitionTitle} | The Quest`
        : "Log in to The Quest";
      const ogDescription = competition?.description?.trim()
        || `Log in to continue with ${competitionTitle} on The Quest.`;
      const ogImage = competition?.coverImage || fallbackImage;
      const forwardedProto = req.headers["x-forwarded-proto"];
      const protocol = typeof forwardedProto === "string" ? forwardedProto.split(",")[0] : req.protocol;
      const ogUrl = `${protocol}://${req.get("host")}${req.path}`;

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template
        .replace(/<title>[\s\S]*?<\/title>/i, "")
        .replace(/<meta\s+property=["']og:[^>]*>\s*/gi, "")
        .replace(/<meta\s+name=["']twitter:[^>]*>\s*/gi, "")
        .replace(/<meta\s+name=["']description["'][^>]*>\s*/gi, "")
        .replace("</head>", `${ogTags}\n</head>`);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("Invitation OG meta injection error:", error);
      next();
    }
  });

  app.get("/thequest", async (req, res, next) => {
    try {
      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const livery = await storage.getAllLivery().catch(() => null);
      const siteImage = livery?.find?.((i: any) => i.imageKey === "site_favicon")?.imageUrl
        || "https://cbpublishing.live/cb-logo-favicon.png?v=cbp-20260905";

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const ogTitle = "The Quest — Where Competitions Live | CB Publishing";
      const ogDescription = "Discover live talent competitions, vote for your favorites, nominate an artist, or host your own event. The Quest is CB Publishing's premier competition and voting platform.";
      const ogUrl = "https://cbpublishing.live/thequest";

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(siteImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest | CB Publishing" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(siteImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(/<title>.*?<\/title>/, ogTags);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("The Quest OG meta injection error:", error);
      next();
    }
  });

  app.get("/thequest/host/:hostSlug", async (req, res, next) => {
    try {
      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const { hostSlug } = req.params;
      const hostProfiles = await storage.getHostProfiles();
      const host = hostProfiles.find((p: any) =>
        slugify(p.displayName) === hostSlug || (p.stageName && slugify(p.stageName) === hostSlug)
      );
      if (!host) return next();

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const hostName = host.stageName || host.displayName;
      const ogTitle = `${hostName} | Host on The Quest — CB Publishing`;
      const ogDescription = host.bio
        ? host.bio.slice(0, 200)
        : `${hostName} hosts competitions on The Quest — CB Publishing's talent competition and voting platform. Browse their events and vote for your favorites.`;
      const ogImage = host.imageUrls?.[0]
        || "https://cbpublishing.live/cb-logo-favicon.png?v=cbp-20260905";
      const ogUrl = `https://cbpublishing.live/thequest/host/${hostSlug}`;

      const ogTags = `
    <meta property="og:type" content="profile" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest | CB Publishing" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(/<title>.*?<\/title>/, ogTags);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("Host OG meta injection error:", error);
      next();
    }
  });

  app.get("/competition/:slug", async (req, res, next) => {
    try {
      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const slug = req.params.slug;
      const { id: compId } = extractIdFromSlug(slug);
      const competitions = await storage.getCompetitions();
      const comp = compId
        ? competitions.find(c => c.id === compId)
        : competitions.find(c => competitionSlugOf(c) === slug);
      if (!comp) return next();

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const ogTitle = `${comp.title} - ${comp.category} Competition | The Quest`;
      const ogDescription = comp.description || `Vote in the ${comp.title} ${comp.category} competition on The Quest. Browse contestants, cast your vote, and help decide the winner!`;
      const ogImage = comp.coverImage || "https://storage.googleapis.com/thequest-2dc77.firebasestorage.app/livery%2Fcompetition_card_fallback.jpg";
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const ogUrl = `${protocol}://${req.get("host")}/competition/${slug}`;

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(/<title>.*?<\/title>/, ogTags);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("Competition OG meta injection error:", error);
      next();
    }
  });

  app.get("/thequest/:categorySlug/:compSlug/:talentSlug", async (req, res, next) => {
    try {
      const { categorySlug, compSlug, talentSlug } = req.params;
      if (categorySlug.startsWith("api") || categorySlug.startsWith("assets") || categorySlug.includes(".")) {
        return next();
      }

      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return next();

      const contestants = await storage.getContestantsByCompetition(comp.id);
      const contestant = contestants.find(c =>
        slugify(c.talentProfile.displayName) === talentSlug ||
        (c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug)
      );
      if (!contestant) return next();

      const profile = contestant.talentProfile;
      const displayName = profile.stageName || profile.displayName || "Contestant";
      const ogTitle = `Vote for ${displayName} - ${comp.title} | The Quest`;
      const ogDescription = `Hey, I need your vote to win! Vote for ${displayName} in ${comp.title} on The Quest!`;
      const ogImage = profile.imageUrls?.[0] || comp.coverImage || "https://storage.googleapis.com/thequest-2dc77.firebasestorage.app/livery%2Fcompetition_card_fallback.jpg";
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const canonicalCompSlug = competitionSlugOf(comp);
      const ogUrl = `${protocol}://${req.get("host")}/thequest/${slugify(comp.category)}/${canonicalCompSlug}/${talentSlug}`;

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(/<title>.*?<\/title>/, ogTags);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("3-segment OG meta injection error:", error);
      next();
    }
  });

  app.get("/thequest/:categorySlug/:compSlug", async (req, res, next) => {
    try {
      const { categorySlug, compSlug } = req.params;
      if (categorySlug.startsWith("api") || categorySlug.startsWith("assets") || categorySlug.includes(".")) {
        return next();
      }

      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) return next();

      const competitions = await storage.getCompetitions();
      const comp = findCompetitionByRouteSlug(competitions, categorySlug, compSlug);
      if (!comp) return next();

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const ogTitle = `${comp.title} - ${comp.category} Competition | The Quest`;
      const ogDescription = comp.description || `Vote in the ${comp.title} ${comp.category} competition on The Quest. Browse contestants, cast your vote, and help decide the winner!`;
      const ogImage = comp.coverImage || "https://storage.googleapis.com/thequest-2dc77.firebasestorage.app/livery%2Fcompetition_card_fallback.jpg";
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const ogUrl = `${protocol}://${req.get("host")}/thequest/${slugify(comp.category)}/${competitionSlugOf(comp)}`;

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(/<title>.*?<\/title>/, ogTags);
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("2-segment competition OG meta injection error:", error);
      next();
    }
  });

  app.get("/thequest/:compSlug/:talentSlug", async (req, res, next) => {
    try {
      const { compSlug, talentSlug } = req.params;
      if (compSlug.startsWith("api") || compSlug.startsWith("assets") || compSlug.includes(".")) {
        return next();
      }

      const ua = req.headers["user-agent"] || "";
      if (!socialCrawlerPattern.test(ua)) {
        return next();
      }

      const { baseSlug: _compBase, id: compId } = extractIdFromSlug(compSlug);
      const competitions = await storage.getCompetitions();
      const comp = compId
        ? competitions.find(c => c.id === compId)
        : competitions.find(c => competitionSlugOf(c) === compSlug);
      if (!comp) return next();

      const contestants = await storage.getContestantsByCompetition(comp.id);
      const { baseSlug: _talentBase, id: talentId } = extractIdFromSlug(talentSlug);
      const contestant = talentId
        ? contestants.find(c => c.talentProfile.id === talentId)
        : contestants.find(c =>
            slugify(c.talentProfile.displayName) === talentSlug ||
            (c.talentProfile.stageName && slugify(c.talentProfile.stageName) === talentSlug)
          );
      if (!contestant) return next();

      const profile = contestant.talentProfile;
      const displayName = profile.stageName || profile.displayName || "Contestant";
      const ogTitle = `Vote for ${displayName} - ${comp.title} | The Quest`;
      const ogDescription = `Hey, I need your vote to win! Vote for ${displayName} in ${comp.title} on The Quest!`;
      const ogImage = profile.imageUrls?.[0] || comp.coverImage || "";
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const ogUrl = `${protocol}://${req.get("host")}/thequest/${compSlug}/${talentSlug}`;

      const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escHtml(ogTitle)}" />
    <meta property="og:description" content="${escHtml(ogDescription)}" />
    <meta property="og:image" content="${escHtml(ogImage)}" />
    <meta property="og:url" content="${escHtml(ogUrl)}" />
    <meta property="og:site_name" content="The Quest" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escHtml(ogDescription)}" />
    <meta name="twitter:image" content="${escHtml(ogImage)}" />
    <meta name="description" content="${escHtml(ogDescription)}" />
    <title>${escHtml(ogTitle)}</title>`;

      const clientTemplate = path.resolve(process.cwd(), "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        /<title>.*?<\/title>/,
        ogTags
      );
      res.status(200).set({ "Content-Type": "text/html" }).end(template);
    } catch (error) {
      console.error("OG meta injection error:", error);
      next();
    }
  });

  app.get("/api/admin/ga4-analytics", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { getGA4Report } = await import('./services/ga4Analytics');
      const dateRange = (req.query.dateRange as string) || '30d';
      const data = await getGA4Report(dateRange);
      res.json({ success: true, data });
    } catch (error: any) {
      console.error('GA4 analytics error:', error.message);
      res.status(500).json({ success: false, message: error.message || 'Failed to fetch analytics data' });
    }
  });

  app.get("/api/admin/vimeo-analytics", firebaseAuth, requireAdmin, async (_req, res) => {
    try {
      const [talentProfiles, competitions, categories, livery] = await Promise.all([
        storage.getAllTalentProfiles(),
        storage.getCompetitions(),
        firestoreCategories.getAll(),
        storage.getAllLivery(),
      ]);
      const stageSubmissionGroups = await Promise.all(
        competitions.map((competition) => firestoreStageSubmissions.getByCompetition(competition.id)),
      );
      const videoUris = new Set<string>();
      const addQuestVideoUri = (value: unknown) => {
        if (typeof value === "string" && extractVimeoVideoId(value)) videoUris.add(value);
      };

      for (const profile of talentProfiles) {
        const hiddenIds = new Set((profile.hiddenVideoUris || [])
          .map((uri) => extractVimeoVideoId(uri))
          .filter((id): id is string => Boolean(id)));
        for (const uri of profile.videoUrls || []) {
          const id = extractVimeoVideoId(uri);
          if (id && !hiddenIds.has(id)) addQuestVideoUri(uri);
        }
      }

      competitions.forEach((competition) => addQuestVideoUri(competition.coverVideo));
      categories.forEach((category) => addQuestVideoUri(category.videoUrl));
      livery.forEach((item) => addQuestVideoUri(item.imageUrl));
      stageSubmissionGroups.flat()
        .filter((submission) => submission.mediaType === "video")
        .forEach((submission) => addQuestVideoUri(submission.mediaUrl));

      const data = await getQuestVimeoAnalytics([...videoUris]);
      res.json({ success: true, data });
    } catch (error: any) {
      console.error("Vimeo analytics error:", error.message);
      res.status(502).json({ success: false, message: error.message || "Failed to fetch Vimeo analytics" });
    }
  });

  app.get("/api/admin/error-logs", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const { getErrorLogs } = await import('./services/errorLogger');
      const { startDate, endDate, severity, errorType, userLevel, userUid, limit, offset } = req.query;
      const options: any = {};
      if (startDate) options.startDate = new Date(startDate as string);
      if (endDate) options.endDate = new Date(endDate as string);
      if (severity) options.severity = severity as string;
      if (errorType) options.errorType = errorType as string;
      if (userLevel) options.userLevel = parseInt(userLevel as string, 10);
      if (userUid) options.userUid = userUid as string;
      if (limit) options.limit = parseInt(limit as string);
      if (offset) options.offset = parseInt(offset as string);
      const result = await getErrorLogs(options);
      res.json(result);
    } catch (error) {
      console.error('Error fetching error logs:', error);
      res.status(500).json({ logs: [], total: 0 });
    }
  });

  // Admin: manual ChronicTV video backfill — links all existing uploaded videos into the ChronicTV Vimeo folder tree
  app.post("/api/admin/vimeo/sync-chronicTV", firebaseAuth, requireAdmin, async (req, res) => {
    try {
      const competitions = await storage.getCompetitions();
      const nonDraft = competitions.filter((c: any) => c.status !== "draft");
      const results: any[] = [];

      for (const comp of nonDraft) {
        const entry: any = { competition: comp.title, competitionFolder: null, videos: [] };
        try {
          const folder = await getChronicTVEventVimeoFolder(comp.title);
          entry.competitionFolder = folder.uri;
          const videos = await listCompetitionVideos(comp.title);
          for (const video of videos) {
            try {
              await syncVideoToChronicTV(video.uri, comp.title, "", "");
              entry.videos.push({ uri: video.uri, status: "synced" });
            } catch (e: any) {
              entry.videos.push({ uri: video.uri, status: "error", error: e.message });
            }
          }
          if (videos.length === 0) entry.videos.push({ status: "no_videos_found" });
        } catch (e: any) {
          entry.error = e.message;
        }

        results.push(entry);
      }

      res.json({ success: true, results });
    } catch (error: any) {
      console.error("ChronicTV backfill error:", error);
      res.status(500).json({ message: "Backfill failed", error: error.message });
    }
  });

  return httpServer;
}
