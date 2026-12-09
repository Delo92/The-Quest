import admin from "firebase-admin";
import crypto from "crypto";
import { getFirestore } from "./firebase-admin";
import type { CompetitionStage } from "../shared/schema";
import type { NominationHostShareRule } from "../shared/nomination-fee";
import { normalizeNominationPromoCodes } from "./nomination-promos";
import type { NominationPromoCode } from "../shared/nomination-promos";
import { nextReferralUsageCount } from "./referral-code-notification";
import { getCentralDayKey, hasReminderAttemptedToday } from "./reminder-schedule";

const COLLECTIONS = {
  USERS: "users",
  VIEWER_PROFILES: "viewerProfiles",
  CATEGORIES: "categories",
  COMPETITIONS: "competitions",
  TALENT_PROFILES: "talentProfiles",
  CONTESTANTS: "contestants",
  VOTES: "votes",
  VOTE_COUNTS: "voteCounts",
  STAGE_SUBMISSIONS: "stageSubmissions",
  VOTE_PURCHASES: "votePurchases",
  VOTE_PACKAGES: "votePackages",
  LIVERY: "livery",
  SETTINGS: "settings",
  COUNTERS: "counters",
  JOIN_SETTINGS: "joinSettings",
  JOIN_SUBMISSIONS: "joinSubmissions",
  EMAIL_ACTIVITY: "emailActivity",
  HOST_SETTINGS: "hostSettings",
  HOST_SUBMISSIONS: "hostSubmissions",
  INVITATIONS: "invitations",
  ARTIST_PROFILE_REMINDERS: "artistProfileReminders",
  REFERRAL_CODES: "referralCodes",
  REFERRAL_STATS: "referralStats",
  CHRONIC_BRANDS_TICKET_PURCHASES: "chronicBrandsTicketPurchases",
} as const;

function db() {
  return getFirestore();
}

function now() {
  return admin.firestore.Timestamp.now();
}

async function nextId(collection: string): Promise<number> {
  const ref = db().collection(COLLECTIONS.COUNTERS).doc("ids");
  const result = await db().runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const data = doc.data() || {};
    const current = data[collection] || 0;
    const next = current + 1;
    tx.set(ref, { ...data, [collection]: next });
    return next;
  });
  return result;
}

export interface FirestoreCategory {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  videoUrl: string | null;
  order: number;
  isActive: boolean;
  createdAt: admin.firestore.Timestamp;
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreCompetition {
  id: number;
  title: string;
  description: string | null;
  category: string;
  coverImage: string | null;
  coverVideo: string | null;
  /** Optional looping video behind the competition page title. */
  headerVideo?: string | null;
  /** Optional transparent logo shown in place of the competition title text. */
  titleLogo?: string | null;
  /** Optional public URL slug that overrides the title-derived slug. */
  slug?: string | null;
  /** Optional partner-attribution code shown with the competition share links. */
  partnerReferralCode?: string | null;
  partnerReferralName?: string | null;
  /** Optional looping video used on the competition card instead of the cover image. */
  cardVideo?: string | null;
  /** Extra marketing URL slugs that redirect to the canonical competition URL. */
  slugAliases?: string[] | null;
  promoVideos?: string[] | null;
  status: string;
  voteCost: number;
  nominationFee?: number | null;
  nominationHostShareRule?: NominationHostShareRule | null;
  maxVotesPerDay: number;
  maxImagesPerContestant: number | null;
  maxVideosPerContestant: number | null;
  startDate: string | null;
  endDate: string | null;
  startDateTbd: boolean;
  endDateTbd: boolean;
  votingStartDate: string | null;
  votingEndDate: string | null;
  expectedContestants: number | null;
  onlineVoteWeight: number;
  inPersonOnly: boolean;
  vimeoFolderUrl: string | null;
  chronicBrandsPromotionEnabled: boolean;
  chronicBrandsPromotionUrl?: string | null;
  contestantDivisions?: string[] | null;
  themeColor?: string | null;
  contestantImageCropPositions?: Record<string, Record<string, { x: number; y: number; zoom?: number }>>;
  stages?: CompetitionStage[];
  payrollRules?: {
    payoutModel: "winner_only" | "top_three" | "custom";
    placements: Array<{ place: number; percentage: number; label?: string }>;
    prizePoolCents: number;
    paymentInfoDeadline: "competition_final_day";
    missingPaymentPolicy: "forfeit" | "block";
    updatedAt?: admin.firestore.Timestamp;
  };
  createdAt: string | null;
  createdBy: string | null;
}

export interface FirestoreNonprofitDeclaration {
  publicName: string;
  legalName: string;
  legalStatus: "501c3" | "other" | "pending" | "not_verified";
  taxIdStatus: "not_provided" | "on_file_external" | "verified";
  taxIdLast4: string | null;
  mailingAddress: string;
  website: string | null;
  donationContactName: string;
  donationContactEmail: string;
  donationContactPhone: string | null;
  designation: string | null;
  contributionRate?: number | null;
  contributionRateAtAcknowledgment?: number | null;
  programAcknowledged?: boolean;
  programAcknowledgedAt?: string | null;
  consentToDonate: boolean;
  verificationStatus: "unverified" | "pending" | "verified" | "rejected";
  verifiedAt: string | null;
  updatedAt: string | null;
}

export interface FirestoreTalentProfile {
  id: number;
  userId: string;
  displayName: string;
  stageName: string | null;
  email?: string | null;
  showEmail?: boolean;
  bio: string | null;
  category: string | null;
  location: string | null;
  imageUrls: string[];
  imageBackupUrls?: string[];
  imageCropPositions?: Array<{ x: number; y: number; zoom?: number }>;
  videoUrls: string[];
  competitionVideoUris?: Record<string, string>;
  competitionVideoLibraryUris?: Record<string, string[]>;
  socialLinks: string | null;
  profileColor?: string | null;
  profileBgImage?: string | null;
  role: string;
  hiddenVideoUris?: string[];
  nonprofitDeclaration?: FirestoreNonprofitDeclaration | null;
  payoutInfo?: FirestorePayoutInfo | null;
}

export interface FirestorePayoutInfo {
  method: "ach" | "paypal" | "";
  // ACH direct deposit
  routingNumber: string;
  accountNumber: string;
  accountType: "checking" | "savings" | "";
  legalName: string;
  // PayPal fallback (used when no ACH info is on file)
  paypalEmail?: string;
  updatedAt: string;
}

export interface FirestoreContestant {
  id: number;
  competitionId: number;
  talentProfileId: number;
  contestantDivision?: string | null;
  applicationStatus: string;
  appliedAt: string | null;
  stageResults?: Record<string, "active" | "eliminated" | "finalist" | "winner">;
}

export interface FirestoreVote {
  id: number;
  contestantId: number;
  competitionId: number;
  stageId?: string | null;
  voterIp: string | null;
  userId: string | null;
  purchaseId: number | null;
  source: "online" | "in_person";
  refCode?: string | null;
  votedAt: string;
}

export interface FirestoreReferralCode {
  code: string;
  ownerId: string;
  ownerType: "talent" | "host" | "admin" | "custom";
  ownerName: string;
  ownerEmail?: string | null;
  talentProfileId?: number | null;
  competitionId?: number | null;
  competitionIds?: number[];
  contestantId?: number | null;
  createdAt: string;
  aliasFor?: string | null;
  previousCodes?: string[];
}

export interface FirestoreReferralStats {
  code: string;
  ownerId: string;
  ownerType: "talent" | "host" | "admin" | "custom";
  ownerName: string;
  totalVotesDriven: number;
  uniqueVoters: number;
  totalUses?: number;
  /** Successful talent nominations attributed to this code. */
  totalNominations?: number;
  voterIps: string[];
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreVoteCount {
  contestantId: number;
  competitionId: number;
  stageId?: string | null;
  onlineCount?: number;
  inPersonCount?: number;
  count: number;
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreViewerProfile {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  lastPurchaseAt: string | null;
  totalVotesPurchased: number;
  totalSpent: number;
}

export interface FirestoreVotePurchase {
  id: number;
  userId: string | null;
  viewerId: string | null;
  guestEmail: string | null;
  guestName: string | null;
  competitionId: number;
  contestantId: number;
  stageId?: string | null;
  source?: "online" | "in_person";
  voteCount: number;
  amount: number;
  transactionId: string | null;
  refCode?: string | null;
  promoCode?: string | null;
  promoDiscountAmount?: number;
  purchasedAt: string | null;
}

export interface FirestoreStageSubmission {
  id: string;
  competitionId: number;
  stageId: string;
  contestantId: number;
  talentProfileId: number;
  mediaType: "image" | "video";
  mediaUrl: string;
  thumbnailUrl?: string | null;
  title: string | null;
  description: string | null;
  submittedAt: string;
  updatedAt: string;
}

export interface FirestoreVotePackage {
  id: string;
  name: string;
  description: string;
  voteCount: number;
  bonusVotes: number;
  price: number;
  isActive: boolean;
  order: number;
  createdAt: admin.firestore.Timestamp;
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreLiveryItem {
  imageKey: string;
  label: string;
  imageUrl: string | null;
  defaultUrl: string;
  mediaType?: "image" | "video";
  textContent?: string | null;
  defaultText?: string | null;
  itemType?: "media" | "text" | "gallery";
  galleryTitle?: string;
  galleryCaption?: string | null;
  organizationName?: string | null;
  createdAt?: string;
}

export interface FirestoreSettings {
  siteName: string;
  siteDescription: string;
  contactEmail: string;
  defaultVoteCost: number;
  defaultMaxVotesPerDay: number;
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreJoinSettings {
  mode: "request" | "purchase";
  price: number;
  pageTitle: string;
  pageDescription: string;
  requiredFields: string[];
  isActive: boolean;
  nominationFee: number;
  nominationEnabled: boolean;
  nonprofitRequired: boolean;
  freeNominationPromoCode: string;
  nominationPromoCodes?: NominationPromoCode[];
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreJoinSubmission {
  accessEmailStatus?: "sent" | "failed";
  accessEmailLastAttemptAt?: string;
  id: string;
  competitionId: number | null;
  contestantDivision?: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  bio: string | null;
  category: string | null;
  socialLinks: string | null;
  mediaUrls: string[];
  imageCropPositions?: Array<{ x: number; y: number; zoom?: number }>;
  status: "pending" | "approved" | "rejected";
  transactionId: string | null;
  amountPaid: number;
  createdAt: string;
  type: "application" | "nomination";
  nominatorName: string | null;
  nominatorEmail: string | null;
  nominatorPhone: string | null;
  nominationStatus: "pending" | "joined" | "unsure" | "not_interested" | null;
  chosenNonprofit: string | null;
  suggestedNonprofit?: string | null;
  nonprofitPolicyAcknowledged?: boolean;
  nonprofitPolicyAcknowledgedAt?: string | null;
  nonprofitPlatformRecipientAtAcknowledgment?: string | null;
  nonprofitProceedsAcknowledged?: boolean;
  nonprofitProceedsAcknowledgedAt?: string | null;
  nominationFeeAcknowledged?: boolean;
  nominationFeeAcknowledgedAt?: string | null;
  marketingGuidelinesAcknowledged?: boolean;
  marketingGuidelinesAcknowledgedAt?: string | null;
  marketingGuidelinesAcknowledgedVersion?: string | null;
  votedArtistReminderAcknowledged?: boolean;
  votedArtistReminderAcknowledgedAt?: string | null;
  votedArtistReminderAcknowledgedVersion?: string | null;
  referralCode?: string | null;
  promoCode?: string | null;
  promoDiscountAmount?: number;
  hostShareCents?: number;
  platformShareCents?: number;
}

export interface FirestoreHostSettings {
  mode: "request" | "purchase";
  price: number;
  pageTitle: string;
  pageDescription: string;
  requiredFields: string[];
  isActive: boolean;
  updatedAt: admin.firestore.Timestamp;
}

export interface FirestoreHostSubmission {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  preferredNonprofit?: string | null;
  organization: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  eventName: string;
  eventDescription: string | null;
  eventCategory: string | null;
  eventDate: string | null;
  socialLinks: string | null;
  mediaUrls: string[];
  status: "pending" | "approved" | "rejected";
  transactionId: string | null;
  amountPaid: number;
  promoCode?: string | null;
  promoDiscountAmount?: number;
  referralCode?: string | null;
  selectedPackageName?: string | null;
  selectedPackagePrice?: number | null;
  createdAt: string;
}

export const firestoreCategories = {
  async getAll(): Promise<FirestoreCategory[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.CATEGORIES)
      .get();
    const categories = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FirestoreCategory));
    return categories.sort((a, b) => a.order - b.order);
  },

  async getActive(): Promise<FirestoreCategory[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.CATEGORIES)
      .where("isActive", "==", true)
      .get();
    const categories = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FirestoreCategory));
    return categories.sort((a, b) => a.order - b.order);
  },

  async get(id: string): Promise<FirestoreCategory | null> {
    const doc = await db().collection(COLLECTIONS.CATEGORIES).doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() } as FirestoreCategory;
  },

  async create(data: Omit<FirestoreCategory, "id" | "createdAt" | "updatedAt">): Promise<FirestoreCategory> {
    const timestamp = now();
    const docRef = db().collection(COLLECTIONS.CATEGORIES).doc();
    const category: FirestoreCategory = {
      ...data,
      id: docRef.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await docRef.set(category);
    return category;
  },

  async update(id: string, data: Partial<Omit<FirestoreCategory, "id" | "createdAt">>): Promise<FirestoreCategory | null> {
    const ref = db().collection(COLLECTIONS.CATEGORIES).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ ...data, updatedAt: now() });
    const updated = await ref.get();
    return { id: updated.id, ...updated.data() } as FirestoreCategory;
  },

  async delete(id: string): Promise<void> {
    await db().collection(COLLECTIONS.CATEGORIES).doc(id).delete();
  },
};

function normalizeCompetition(data: any): FirestoreCompetition {
  return {
    ...data,
    startDateTbd: data.startDateTbd ?? false,
    endDateTbd: data.endDateTbd ?? false,
    maxImagesPerContestant: data.maxImagesPerContestant ?? null,
    maxVideosPerContestant: data.maxVideosPerContestant ?? null,
    onlineVoteWeight: data.onlineVoteWeight ?? 100,
    inPersonOnly: data.inPersonOnly ?? false,
    vimeoFolderUrl: data.vimeoFolderUrl ?? null,
    chronicBrandsPromotionEnabled: data.chronicBrandsPromotionEnabled ?? true,
    chronicBrandsPromotionUrl: data.chronicBrandsPromotionUrl ?? null,
    themeColor: data.themeColor ?? null,
    stages: Array.isArray(data.stages) ? data.stages : [],
  } as FirestoreCompetition;
}

export const firestoreCompetitions = {
  async getAll(): Promise<FirestoreCompetition[]> {
    const snapshot = await db().collection(COLLECTIONS.COMPETITIONS).get();
    const comps = snapshot.docs.map(doc => normalizeCompetition(doc.data()));
    return comps.sort((a, b) => b.id - a.id);
  },

  async getByStatus(status: string): Promise<FirestoreCompetition[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.COMPETITIONS)
      .where("status", "==", status)
      .get();
    const comps = snapshot.docs.map(doc => normalizeCompetition(doc.data()));
    return comps.sort((a, b) => b.id - a.id);
  },

  async getByCategory(category: string): Promise<FirestoreCompetition[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.COMPETITIONS)
      .where("category", "==", category)
      .get();
    const comps = snapshot.docs.map(doc => normalizeCompetition(doc.data()));
    return comps.sort((a, b) => b.id - a.id);
  },

  async getByCategoryAndStatus(category: string, status: string): Promise<FirestoreCompetition[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.COMPETITIONS)
      .where("category", "==", category)
      .where("status", "==", status)
      .get();
    const comps = snapshot.docs.map(doc => normalizeCompetition(doc.data()));
    return comps.sort((a, b) => b.id - a.id);
  },

  async getByCreator(createdBy: string): Promise<FirestoreCompetition[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.COMPETITIONS)
      .where("createdBy", "==", createdBy)
      .get();
    return snapshot.docs.map(doc => normalizeCompetition(doc.data()));
  },

  async get(id: number): Promise<FirestoreCompetition | null> {
    const doc = await db().collection(COLLECTIONS.COMPETITIONS).doc(String(id)).get();
    if (!doc.exists) return null;
    return normalizeCompetition(doc.data());
  },

  async create(data: Omit<FirestoreCompetition, "id">): Promise<FirestoreCompetition> {
    const id = await nextId("competitions");
    const competition: FirestoreCompetition = { ...data, id };
    await db().collection(COLLECTIONS.COMPETITIONS).doc(String(id)).set(competition);
    return competition;
  },

  async update(id: number, data: Partial<Omit<FirestoreCompetition, "id">>): Promise<FirestoreCompetition | null> {
    const ref = db().collection(COLLECTIONS.COMPETITIONS).doc(String(id));
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update(data);
    const updated = await ref.get();
    return normalizeCompetition(updated.data());
  },

  async delete(id: number): Promise<void> {
    await db().collection(COLLECTIONS.COMPETITIONS).doc(String(id)).delete();
    const votesSnapshot = await db().collection(COLLECTIONS.VOTES).where("competitionId", "==", id).get();
    const batch1 = db().batch();
    votesSnapshot.docs.forEach(doc => batch1.delete(doc.ref));
    if (votesSnapshot.docs.length > 0) await batch1.commit();

    const contestantsSnapshot = await db().collection(COLLECTIONS.CONTESTANTS).where("competitionId", "==", id).get();
    const batch2 = db().batch();
    contestantsSnapshot.docs.forEach(doc => batch2.delete(doc.ref));
    if (contestantsSnapshot.docs.length > 0) await batch2.commit();

    const voteCountsSnapshot = await db().collection(COLLECTIONS.VOTE_COUNTS).where("competitionId", "==", id).get();
    const batch3 = db().batch();
    voteCountsSnapshot.docs.forEach(doc => batch3.delete(doc.ref));
    if (voteCountsSnapshot.docs.length > 0) await batch3.commit();
  },
};

export interface FirestoreChronicBrandsTicketPurchase {
  id: number;
  code: string;
  competitionId: number;
  contestantId: number;
  talentProfileId: number;
  orderNumber: string;
  ticketCount: number;
  orderValue: number;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  purchasedAt: string;
}

export const firestoreChronicBrandsTicketPurchases = {
  async getByContestant(contestantId: number): Promise<FirestoreChronicBrandsTicketPurchase[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.CHRONIC_BRANDS_TICKET_PURCHASES)
      .where("contestantId", "==", contestantId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreChronicBrandsTicketPurchase);
  },

  async getByOrderNumber(orderNumber: string): Promise<FirestoreChronicBrandsTicketPurchase | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.CHRONIC_BRANDS_TICKET_PURCHASES)
      .where("orderNumber", "==", orderNumber)
      .limit(1)
      .get();
    return snapshot.empty ? null : snapshot.docs[0].data() as FirestoreChronicBrandsTicketPurchase;
  },

  async create(data: Omit<FirestoreChronicBrandsTicketPurchase, "id">): Promise<FirestoreChronicBrandsTicketPurchase> {
    const id = await nextId("chronicBrandsTicketPurchases");
    const purchase: FirestoreChronicBrandsTicketPurchase = { ...data, id };
    await db().collection(COLLECTIONS.CHRONIC_BRANDS_TICKET_PURCHASES).doc(String(id)).set(purchase);
    return purchase;
  },
};

export const firestoreTalentProfiles = {
  async getAll(): Promise<FirestoreTalentProfile[]> {
    const snapshot = await db().collection(COLLECTIONS.TALENT_PROFILES).get();
    return snapshot.docs.map(doc => doc.data() as FirestoreTalentProfile);
  },

  async get(id: number): Promise<FirestoreTalentProfile | null> {
    const doc = await db().collection(COLLECTIONS.TALENT_PROFILES).doc(String(id)).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreTalentProfile;
  },

  async getByUserId(userId: string): Promise<FirestoreTalentProfile | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.TALENT_PROFILES)
      .where("userId", "==", userId)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as FirestoreTalentProfile;
  },

  async create(data: Omit<FirestoreTalentProfile, "id">): Promise<FirestoreTalentProfile> {
    const id = await nextId("talentProfiles");
    const profile: FirestoreTalentProfile = { ...data, id };
    await db().collection(COLLECTIONS.TALENT_PROFILES).doc(String(id)).set(profile);
    return profile;
  },

  async updateByUserId(userId: string, data: Partial<Omit<FirestoreTalentProfile, "id" | "userId">>): Promise<FirestoreTalentProfile | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.TALENT_PROFILES)
      .where("userId", "==", userId)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    const docRef = snapshot.docs[0].ref;
    await docRef.update(data);
    const updated = await docRef.get();
    return updated.data() as FirestoreTalentProfile;
  },

  async getByRole(role: string): Promise<FirestoreTalentProfile[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.TALENT_PROFILES)
      .where("role", "==", role)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreTalentProfile);
  },

  async deleteByUserId(userId: string): Promise<boolean> {
    const snapshot = await db()
      .collection(COLLECTIONS.TALENT_PROFILES)
      .where("userId", "==", userId)
      .get();
    if (snapshot.empty) return false;
    for (const doc of snapshot.docs) {
      await doc.ref.delete();
    }
    return true;
  },
};

export const firestoreContestants = {
  async getByCompetition(competitionId: number): Promise<FirestoreContestant[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.CONTESTANTS)
      .where("competitionId", "==", competitionId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreContestant);
  },

  async getByTalent(talentProfileId: number): Promise<FirestoreContestant[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.CONTESTANTS)
      .where("talentProfileId", "==", talentProfileId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreContestant);
  },

  async getAll(): Promise<FirestoreContestant[]> {
    const snapshot = await db().collection(COLLECTIONS.CONTESTANTS).get();
    return snapshot.docs.map(doc => doc.data() as FirestoreContestant);
  },

  async get(competitionId: number, talentProfileId: number): Promise<FirestoreContestant | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.CONTESTANTS)
      .where("competitionId", "==", competitionId)
      .where("talentProfileId", "==", talentProfileId)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as FirestoreContestant;
  },

  async getById(id: number): Promise<FirestoreContestant | null> {
    const doc = await db().collection(COLLECTIONS.CONTESTANTS).doc(String(id)).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreContestant;
  },

  async create(data: Omit<FirestoreContestant, "id">): Promise<FirestoreContestant> {
    const id = await nextId("contestants");
    const contestant: FirestoreContestant = { ...data, id };
    await db().collection(COLLECTIONS.CONTESTANTS).doc(String(id)).set(contestant);
    return contestant;
  },

  async updateStatus(id: number, status: string): Promise<FirestoreContestant | null> {
    const ref = db().collection(COLLECTIONS.CONTESTANTS).doc(String(id));
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ applicationStatus: status });
    const updated = await ref.get();
    return updated.data() as FirestoreContestant;
  },

  async update(id: number, data: Partial<FirestoreContestant>): Promise<FirestoreContestant | null> {
    const ref = db().collection(COLLECTIONS.CONTESTANTS).doc(String(id));
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update(data);
    const updated = await ref.get();
    return updated.data() as FirestoreContestant;
  },

  async delete(id: number): Promise<boolean> {
    const ref = db().collection(COLLECTIONS.CONTESTANTS).doc(String(id));
    const doc = await ref.get();
    if (!doc.exists) return false;
    const contestant = doc.data() as FirestoreContestant;
    const votesSnapshot = await db()
      .collection(COLLECTIONS.VOTES)
      .where("contestantId", "==", id)
      .get();
    if (!votesSnapshot.empty) {
      const batch = db().batch();
      votesSnapshot.docs.forEach(voteDoc => batch.delete(voteDoc.ref));
      await batch.commit();
    }
    const voteCountsSnapshot = await db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("contestantId", "==", id)
      .get();
    if (!voteCountsSnapshot.empty) {
      const batch2 = db().batch();
      voteCountsSnapshot.docs.forEach(vcDoc => batch2.delete(vcDoc.ref));
      await batch2.commit();
    }
    await ref.delete();
    return true;
  },
};

export const firestoreVotes = {
  async cast(data: Omit<FirestoreVote, "id" | "votedAt">): Promise<FirestoreVote> {
    const id = await nextId("votes");
    const vote: FirestoreVote = {
      ...data,
      source: data.source || "online",
      refCode: data.refCode || null,
      id,
      votedAt: new Date().toISOString(),
    };
    await db().collection(COLLECTIONS.VOTES).doc(String(id)).set(vote);

    // Keep legacy competition-wide count document IDs intact. Stage counts are
    // separate documents so stage votes never change the existing leaderboard.
    const countDocId = data.stageId
      ? `${data.competitionId}_${data.stageId}_${data.contestantId}`
      : `${data.competitionId}_${data.contestantId}`;
    const countRef = db().collection(COLLECTIONS.VOTE_COUNTS).doc(countDocId);
    const countDoc = await countRef.get();
    const paidVote = data.purchaseId !== null && data.purchaseId !== undefined;
    const sourceInc = vote.source === "in_person"
      ? { inPersonCount: admin.firestore.FieldValue.increment(1) }
      : { onlineCount: admin.firestore.FieldValue.increment(1) };
    const paymentInc = paidVote
      ? { paidCount: admin.firestore.FieldValue.increment(1) }
      : { freeCount: admin.firestore.FieldValue.increment(1) };
    if (countDoc.exists) {
      await countRef.update({
        count: admin.firestore.FieldValue.increment(1),
        ...sourceInc,
        ...paymentInc,
        updatedAt: now(),
      });
    } else {
      await countRef.set({
        contestantId: data.contestantId,
        competitionId: data.competitionId,
        count: 1,
        ...(data.stageId ? { stageId: data.stageId } : {}),
        onlineCount: vote.source === "online" ? 1 : 0,
        inPersonCount: vote.source === "in_person" ? 1 : 0,
        freeCount: paidVote ? 0 : 1,
        paidCount: paidVote ? 1 : 0,
        updatedAt: now(),
      });
    }

    return vote;
  },

  /**
   * Records a purchased vote pack in batches. Safe to re-run for the same purchase:
   * it counts the votes already stored for that purchase and only writes the rest,
   * so an interrupted request can be completed without double counting.
   */
  async castBulkForPurchase(data: Omit<FirestoreVote, "id" | "votedAt"> & { purchaseId: number }, voteCount: number): Promise<{ added: number; alreadyRecorded: number }> {
    const existingSnap = await db().collection(COLLECTIONS.VOTES)
      .where("purchaseId", "==", data.purchaseId)
      .where("contestantId", "==", data.contestantId)
      .where("competitionId", "==", data.competitionId)
      .count().get();
    const alreadyRecorded = existingSnap.data().count;
    const remaining = Math.max(0, voteCount - alreadyRecorded);
    if (remaining === 0) return { added: 0, alreadyRecorded };

    const idsRef = db().collection(COLLECTIONS.COUNTERS).doc("ids");
    const firstId = await db().runTransaction(async (tx) => {
      const doc = await tx.get(idsRef);
      const current = (doc.data() || {}).votes || 0;
      tx.set(idsRef, { votes: current + remaining }, { merge: true });
      return current + 1;
    });

    const countDocId = data.stageId
      ? `${data.competitionId}_${data.stageId}_${data.contestantId}`
      : `${data.competitionId}_${data.contestantId}`;
    const countRef = db().collection(COLLECTIONS.VOTE_COUNTS).doc(countDocId);
    const source = data.source || "online";
    const BATCH = 400;
    for (let offset = 0; offset < remaining; offset += BATCH) {
      const size = Math.min(BATCH, remaining - offset);
      const batch = db().batch();
      const votedAt = new Date().toISOString();
      for (let i = 0; i < size; i++) {
        const id = firstId + offset + i;
        batch.set(db().collection(COLLECTIONS.VOTES).doc(String(id)), {
          ...data, source, refCode: data.refCode || null, id, votedAt,
        });
      }
      batch.set(countRef, {
        contestantId: data.contestantId,
        competitionId: data.competitionId,
        ...(data.stageId ? { stageId: data.stageId } : {}),
        count: admin.firestore.FieldValue.increment(size),
        ...(source === "in_person"
          ? { inPersonCount: admin.firestore.FieldValue.increment(size) }
          : { onlineCount: admin.firestore.FieldValue.increment(size) }),
        paidCount: admin.firestore.FieldValue.increment(size),
        updatedAt: now(),
      }, { merge: true });
      await batch.commit();
    }
    return { added: remaining, alreadyRecorded };
  },

  async getVoteCount(contestantId: number): Promise<number> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("contestantId", "==", contestantId)
      .get();
    let total = 0;
    snapshot.docs.forEach(doc => {
      const data = doc.data() as FirestoreVoteCount;
      if (!data.stageId) total += data.count;
    });
    return total;
  },

  async getTotalByCompetition(competitionId: number): Promise<number> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("competitionId", "==", competitionId)
      .get();
    let total = 0;
    snapshot.docs.forEach(doc => {
      const data = doc.data() as FirestoreVoteCount;
      if (!data.stageId) total += data.count;
    });
    return total;
  },

  async getVotesTodayByIp(competitionId: number, voterIp: string, stageId?: string): Promise<number> {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStr = todayStart.toISOString();

    const snapshot = await db()
      .collection(COLLECTIONS.VOTES)
      .where("competitionId", "==", competitionId)
      .where("voterIp", "==", voterIp)
      .where("votedAt", ">=", todayStr)
      .get();
    return stageId ? snapshot.docs.filter(doc => doc.data()?.stageId === stageId).length : snapshot.docs.length;
  },

  async getFreeVotesTodayByIpForCategory(competitionIds: number[], voterIp: string): Promise<number> {
    if (competitionIds.length === 0) return 0;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStr = todayStart.toISOString();

    let total = 0;
    const batches = [];
    for (let i = 0; i < competitionIds.length; i += 10) {
      batches.push(competitionIds.slice(i, i + 10));
    }
    for (const batch of batches) {
      const snapshot = await db()
        .collection(COLLECTIONS.VOTES)
        .where("competitionId", "in", batch)
        .where("voterIp", "==", voterIp)
        .where("votedAt", ">=", todayStr)
        .get();
      total += snapshot.docs.filter(d => !d.data().purchaseId).length;
    }
    return total;
  },

  async syncVoteCount(contestantId: number, competitionId: number, totalCount: number, stageId?: string): Promise<void> {
    const docId = stageId ? `${competitionId}_${stageId}_${contestantId}` : `${competitionId}_${contestantId}`;
    await db().collection(COLLECTIONS.VOTE_COUNTS).doc(docId).set({
      contestantId,
      competitionId,
      ...(stageId ? { stageId } : {}),
      count: totalCount,
      updatedAt: now(),
    });
  },

  async getVoteCountForContestantInCompetition(contestantId: number, competitionId: number, stageId?: string): Promise<number> {
    const docId = stageId ? `${competitionId}_${stageId}_${contestantId}` : `${competitionId}_${contestantId}`;
    const doc = await db().collection(COLLECTIONS.VOTE_COUNTS).doc(docId).get();
    if (!doc.exists) return 0;
    return (doc.data() as FirestoreVoteCount).count;
  },

  async getTotalPlatformVotes(): Promise<number> {
    const snapshot = await db().collection(COLLECTIONS.VOTE_COUNTS).get();
    let total = 0;
    snapshot.docs.forEach(doc => {
      const data = doc.data() as FirestoreVoteCount;
      if (!data.stageId) total += data.count;
    });
    return total;
  },

  async getVoteBreakdownByCompetition(competitionId: number, stageId?: string): Promise<{ online: number; inPerson: number; total: number }> {
    let query = db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("competitionId", "==", competitionId);
    if (stageId) query = query.where("stageId", "==", stageId);
    const snapshot = await query.get();
    let online = 0;
    let inPerson = 0;
    let total = 0;
    snapshot.docs.forEach(doc => {
      const data = doc.data() as FirestoreVoteCount;
      if (!stageId && data.stageId) return;
      online += data.onlineCount || 0;
      inPerson += data.inPersonCount || 0;
      total += data.count;
    });
    return { online, inPerson, total };
  },

  async getContestantVoteBreakdown(contestantId: number, competitionId: number, stageId?: string): Promise<{ online: number; inPerson: number; total: number }> {
    const docId = stageId ? `${competitionId}_${stageId}_${contestantId}` : `${competitionId}_${contestantId}`;
    const doc = await db().collection(COLLECTIONS.VOTE_COUNTS).doc(docId).get();
    if (!doc.exists) return { online: 0, inPerson: 0, total: 0 };
    const data = doc.data() as FirestoreVoteCount;
    return {
      online: data.onlineCount || 0,
      inPerson: data.inPersonCount || 0,
      total: data.count,
    };
  },

  async getVotesByContestant(contestantId: number, competitionId: number, stageId?: string): Promise<FirestoreVote[]> {
    let query = db()
      .collection(COLLECTIONS.VOTES)
      .where("contestantId", "==", contestantId)
      .where("competitionId", "==", competitionId)
      ;
    if (stageId) query = query.where("stageId", "==", stageId);
    const snapshot = await query.get();
    return snapshot.docs.map(doc => doc.data() as FirestoreVote);
  },

  async getVotesByCompetition(competitionId: number, stageId?: string): Promise<FirestoreVote[]> {
    let query = db()
      .collection(COLLECTIONS.VOTES)
      .where("competitionId", "==", competitionId)
      ;
    if (stageId) query = query.where("stageId", "==", stageId);
    const snapshot = await query.get();
    return snapshot.docs.map(doc => doc.data() as FirestoreVote);
  },

  async getPointCountsByCompetition(competitionId: number, freeVoteMultiplier: number, stageId?: string): Promise<Map<number, number>> {
    let query = db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("competitionId", "==", competitionId);
    if (stageId) query = query.where("stageId", "==", stageId);
    const countSnapshot = await query.get();
    const aggregateIsComplete = countSnapshot.docs.every(doc => {
      const data = doc.data();
      if (!stageId && data.stageId) return true;
      return Number(data.freeCount || 0) + Number(data.paidCount || 0) === Number(data.count || 0);
    });
    if (aggregateIsComplete) {
      const points = new Map<number, number>();
      for (const doc of countSnapshot.docs) {
        const data = doc.data();
        if (!stageId && data.stageId) continue;
        points.set(Number(data.contestantId), Number(data.freeCount || 0) * freeVoteMultiplier + Number(data.paidCount || 0));
      }
      return points;
    }

    const votes = await this.getVotesByCompetition(competitionId, stageId);
    const points = new Map<number, number>();
    for (const vote of votes) {
      const pointValue = vote.purchaseId ? 1 : freeVoteMultiplier;
      points.set(vote.contestantId, (points.get(vote.contestantId) || 0) + pointValue);
    }
    return points;
  },

  /** Free vs paid vote counts per contestant (votes, not points). */
  async getVoteSplitByCompetition(competitionId: number): Promise<Map<number, { free: number; paid: number }>> {
    const countSnapshot = await db()
      .collection(COLLECTIONS.VOTE_COUNTS)
      .where("competitionId", "==", competitionId)
      .get();
    const complete = countSnapshot.docs.every(doc => {
      const data = doc.data();
      if (data.stageId) return true;
      return Number(data.freeCount || 0) + Number(data.paidCount || 0) === Number(data.count || 0);
    });
    const split = new Map<number, { free: number; paid: number }>();
    if (complete) {
      for (const doc of countSnapshot.docs) {
        const data = doc.data();
        if (data.stageId) continue;
        split.set(Number(data.contestantId), { free: Number(data.freeCount || 0), paid: Number(data.paidCount || 0) });
      }
      return split;
    }
    for (const vote of await this.getVotesByCompetition(competitionId)) {
      const entry = split.get(vote.contestantId) || { free: 0, paid: 0 };
      if (vote.purchaseId) entry.paid += 1; else entry.free += 1;
      split.set(vote.contestantId, entry);
    }
    return split;
  },
};

export const firestoreStageSubmissions = {
  async getByContestant(competitionId: number, contestantId: number): Promise<FirestoreStageSubmission[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.STAGE_SUBMISSIONS)
      .where("competitionId", "==", competitionId)
      .where("contestantId", "==", contestantId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreStageSubmission);
  },

  async getByCompetition(competitionId: number): Promise<FirestoreStageSubmission[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.STAGE_SUBMISSIONS)
      .where("competitionId", "==", competitionId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreStageSubmission);
  },

  async upsert(data: Omit<FirestoreStageSubmission, "id" | "submittedAt" | "updatedAt">): Promise<FirestoreStageSubmission> {
    const id = `${data.competitionId}_${data.stageId}_${data.contestantId}`;
    const ref = db().collection(COLLECTIONS.STAGE_SUBMISSIONS).doc(id);
    const existing = await ref.get();
    const timestamp = new Date().toISOString();
    const submission: FirestoreStageSubmission = {
      ...data,
      id,
      submittedAt: existing.exists ? String(existing.data()?.submittedAt || timestamp) : timestamp,
      updatedAt: timestamp,
    };
    await ref.set(submission);
    return submission;
  },

  async delete(competitionId: number, stageId: string, contestantId: number): Promise<void> {
    await db().collection(COLLECTIONS.STAGE_SUBMISSIONS)
      .doc(`${competitionId}_${stageId}_${contestantId}`)
      .delete();
  },
};

export const firestoreVotePurchases = {
  async create(data: Omit<FirestoreVotePurchase, "id" | "purchasedAt">): Promise<FirestoreVotePurchase> {
    const id = await nextId("votePurchases");
    const purchase: FirestoreVotePurchase = {
      ...data,
      id,
      purchasedAt: new Date().toISOString(),
    };
    await db().collection(COLLECTIONS.VOTE_PURCHASES).doc(String(id)).set(purchase);
    return purchase;
  },

  async getByUser(userId: string): Promise<FirestoreVotePurchase[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_PURCHASES)
      .where("userId", "==", userId)
      .get();
    const purchases = snapshot.docs.map(doc => doc.data() as FirestoreVotePurchase);
    return purchases.sort((a, b) => (b.purchasedAt || "").localeCompare(a.purchasedAt || ""));
  },

  async getByCompetition(competitionId: number): Promise<FirestoreVotePurchase[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_PURCHASES)
      .where("competitionId", "==", competitionId)
      .get();
    const purchases = snapshot.docs.map(doc => doc.data() as FirestoreVotePurchase);
    return purchases.sort((a, b) => (b.purchasedAt || "").localeCompare(a.purchasedAt || ""));
  },

  async getByViewer(viewerId: string): Promise<FirestoreVotePurchase[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_PURCHASES)
      .where("viewerId", "==", viewerId)
      .get();
    const purchases = snapshot.docs.map(doc => doc.data() as FirestoreVotePurchase);
    return purchases.sort((a, b) => (b.purchasedAt || "").localeCompare(a.purchasedAt || ""));
  },
};

export const firestoreViewerProfiles = {
  async getByEmail(email: string): Promise<FirestoreViewerProfile | null> {
    const normalizedEmail = email.toLowerCase().trim();
    const snapshot = await db()
      .collection(COLLECTIONS.VIEWER_PROFILES)
      .where("email", "==", normalizedEmail)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as FirestoreViewerProfile;
  },

  async get(id: string): Promise<FirestoreViewerProfile | null> {
    const doc = await db().collection(COLLECTIONS.VIEWER_PROFILES).doc(id).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreViewerProfile;
  },

  async create(data: { email: string; displayName: string }): Promise<FirestoreViewerProfile> {
    const docRef = db().collection(COLLECTIONS.VIEWER_PROFILES).doc();
    const profile: FirestoreViewerProfile = {
      id: docRef.id,
      email: data.email.toLowerCase().trim(),
      displayName: data.displayName.trim(),
      createdAt: new Date().toISOString(),
      lastPurchaseAt: null,
      totalVotesPurchased: 0,
      totalSpent: 0,
    };
    await docRef.set(profile);
    return profile;
  },

  async getOrCreate(email: string, displayName: string): Promise<FirestoreViewerProfile> {
    const existing = await this.getByEmail(email);
    if (existing) {
      if (existing.displayName !== displayName.trim()) {
        await db().collection(COLLECTIONS.VIEWER_PROFILES).doc(existing.id).update({
          displayName: displayName.trim(),
        });
        existing.displayName = displayName.trim();
      }
      return existing;
    }
    return this.create({ email, displayName });
  },

  async recordPurchase(id: string, voteCount: number, amount: number): Promise<void> {
    const ref = db().collection(COLLECTIONS.VIEWER_PROFILES).doc(id);
    await ref.update({
      lastPurchaseAt: new Date().toISOString(),
      totalVotesPurchased: admin.firestore.FieldValue.increment(voteCount),
      totalSpent: admin.firestore.FieldValue.increment(amount),
    });
  },

  async lookup(email: string, name: string): Promise<FirestoreViewerProfile | null> {
    const normalizedEmail = email.toLowerCase().trim();
    const snapshot = await db()
      .collection(COLLECTIONS.VIEWER_PROFILES)
      .where("email", "==", normalizedEmail)
      .limit(5)
      .get();
    if (snapshot.empty) return null;

    const inputWords = name.toLowerCase().trim().split(/\s+/).filter(Boolean);

    for (const doc of snapshot.docs) {
      const profile = doc.data() as FirestoreViewerProfile;
      const storedWords = profile.displayName.toLowerCase().trim().split(/\s+/).filter(Boolean);

      if (storedWords.join(" ") === inputWords.join(" ")) return profile;

      const inputFirst = inputWords[0];
      const inputLast = inputWords[inputWords.length - 1];
      const storedFirst = storedWords[0];
      const storedLast = storedWords[storedWords.length - 1];
      if (inputFirst === storedFirst && inputLast === storedLast) return profile;
    }

    return null;
  },
};

export const firestoreVotePackages = {
  async getAll(): Promise<FirestoreVotePackage[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_PACKAGES)
      .get();
    const packages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FirestoreVotePackage));
    return packages.sort((a, b) => a.order - b.order);
  },

  async getActive(): Promise<FirestoreVotePackage[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.VOTE_PACKAGES)
      .where("isActive", "==", true)
      .get();
    const packages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FirestoreVotePackage));
    return packages.sort((a, b) => a.order - b.order);
  },

  async get(id: string): Promise<FirestoreVotePackage | null> {
    const doc = await db().collection(COLLECTIONS.VOTE_PACKAGES).doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() } as FirestoreVotePackage;
  },

  async create(data: Omit<FirestoreVotePackage, "id" | "createdAt" | "updatedAt">): Promise<FirestoreVotePackage> {
    const timestamp = now();
    const docRef = db().collection(COLLECTIONS.VOTE_PACKAGES).doc();
    const pkg: FirestoreVotePackage = {
      ...data,
      id: docRef.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await docRef.set(pkg);
    return pkg;
  },

  async update(id: string, data: Partial<Omit<FirestoreVotePackage, "id" | "createdAt">>): Promise<FirestoreVotePackage | null> {
    const ref = db().collection(COLLECTIONS.VOTE_PACKAGES).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ ...data, updatedAt: now() });
    const updated = await ref.get();
    return { id: updated.id, ...updated.data() } as FirestoreVotePackage;
  },

  async delete(id: string): Promise<void> {
    await db().collection(COLLECTIONS.VOTE_PACKAGES).doc(id).delete();
  },
};

export const firestoreLivery = {
  async getAll(): Promise<FirestoreLiveryItem[]> {
    const snapshot = await db().collection(COLLECTIONS.LIVERY).get();
    const items = snapshot.docs.map(doc => doc.data() as FirestoreLiveryItem);
    return items.sort((a, b) => a.label.localeCompare(b.label));
  },

  async getByKey(imageKey: string): Promise<FirestoreLiveryItem | null> {
    const doc = await db().collection(COLLECTIONS.LIVERY).doc(imageKey).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreLiveryItem;
  },

  async upsert(item: FirestoreLiveryItem): Promise<FirestoreLiveryItem> {
    // merge: true ensures fields not included in `item` (e.g. imageUrl set by admin)
    // are never silently wiped by a partial upsert.
    await db().collection(COLLECTIONS.LIVERY).doc(item.imageKey).set(item, { merge: true });
    return item;
  },

  async updateImage(imageKey: string, imageUrl: string | null, mediaType?: "image" | "video"): Promise<FirestoreLiveryItem | null> {
    const ref = db().collection(COLLECTIONS.LIVERY).doc(imageKey);
    const doc = await ref.get();
    if (!doc.exists) return null;
    const updateData: any = { imageUrl };
    if (mediaType !== undefined) updateData.mediaType = mediaType;
    if (imageUrl === null) updateData.mediaType = "image";
    await ref.update(updateData);
    const updated = await ref.get();
    return updated.data() as FirestoreLiveryItem;
  },

  async updateText(imageKey: string, textContent: string | null): Promise<FirestoreLiveryItem | null> {
    const ref = db().collection(COLLECTIONS.LIVERY).doc(imageKey);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ textContent });
    const updated = await ref.get();
    return updated.data() as FirestoreLiveryItem;
  },

  async delete(imageKey: string): Promise<void> {
    await db().collection(COLLECTIONS.LIVERY).doc(imageKey).delete();
  },
};

export const firestoreSettings = {
  async get(): Promise<FirestoreSettings | null> {
    const doc = await db().collection(COLLECTIONS.SETTINGS).doc("global").get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreSettings;
  },

  async update(data: Partial<Omit<FirestoreSettings, "updatedAt">>): Promise<FirestoreSettings> {
    const ref = db().collection(COLLECTIONS.SETTINGS).doc("global");
    const doc = await ref.get();

    if (doc.exists) {
      await ref.update({ ...data, updatedAt: now() });
    } else {
      const defaults: FirestoreSettings = {
        siteName: "The Quest",
        siteDescription: "Competition & Voting Platform",
        contactEmail: "admin@thequest.com",
        defaultVoteCost: 0,
        defaultMaxVotesPerDay: 10,
        updatedAt: now(),
        ...data,
      };
      await ref.set(defaults);
      return defaults;
    }

    const updated = await ref.get();
    return updated.data() as FirestoreSettings;
  },
};

const JOIN_SETTINGS_DEFAULTS: Omit<FirestoreJoinSettings, "updatedAt"> = {
  mode: "request",
  price: 0,
  pageTitle: "NOMINATE NOW",
  pageDescription: "Ready to showcase your talent? Submit your application to join an upcoming competition. Fill out the form below with your details and we'll review your entry.",
  requiredFields: ["fullName", "email", "phone", "bio", "category"],
  isActive: true,
  nominationFee: 0,
  nominationEnabled: true,
  nonprofitRequired: true,
  freeNominationPromoCode: "",
  nominationPromoCodes: [],
};

export const firestoreJoinSettings = {
  async get(): Promise<FirestoreJoinSettings> {
    const doc = await db().collection(COLLECTIONS.JOIN_SETTINGS).doc("global").get();
    if (!doc.exists) {
      const settings = { ...JOIN_SETTINGS_DEFAULTS, updatedAt: now() };
      await db().collection(COLLECTIONS.JOIN_SETTINGS).doc("global").set(settings);
      return settings;
    }
    const stored = doc.data() || {};
    const {
      charityName: _legacyCharityName,
      charityPercentage: _legacyCharityPercentage,
      nonprofitContributionRates: _legacyContributionRates,
      platformMatchMode: _legacyMatchMode,
      ...currentSettings
    } = stored;
    const legacyPromoCode = typeof currentSettings.freeNominationPromoCode === "string"
      ? currentSettings.freeNominationPromoCode.trim()
      : "";
    const nominationPromoCodes = Array.isArray(currentSettings.nominationPromoCodes)
      ? normalizeNominationPromoCodes(currentSettings.nominationPromoCodes)
      : legacyPromoCode
        ? normalizeNominationPromoCodes([{
            id: `legacy-${legacyPromoCode.toUpperCase()}`,
            code: legacyPromoCode,
            discountType: "free",
            discountValue: 0,
            isActive: true,
          }])
        : [];
    return {
      ...JOIN_SETTINGS_DEFAULTS,
      ...currentSettings,
      nominationPromoCodes,
      nonprofitRequired: true,
    } as FirestoreJoinSettings;
  },

  async update(data: Partial<Omit<FirestoreJoinSettings, "updatedAt">>): Promise<FirestoreJoinSettings> {
    const ref = db().collection(COLLECTIONS.JOIN_SETTINGS).doc("global");
    const doc = await ref.get();
    const {
      charityName: _legacyCharityName,
      charityPercentage: _legacyCharityPercentage,
      nonprofitContributionRates: _legacyContributionRates,
      platformMatchMode: _legacyMatchMode,
      ...safeData
    } = data as Partial<Omit<FirestoreJoinSettings, "updatedAt">> & Record<string, unknown>;
    const update = {
      ...safeData,
      nonprofitRequired: true,
      updatedAt: now(),
    };
    if (doc.exists) {
      await ref.update(update);
    } else {
      await ref.set({ ...JOIN_SETTINGS_DEFAULTS, ...update });
    }
    return this.get();
  },
};

export const firestoreJoinSubmissions = {
  async recordAccessEmail(id: string, sent: boolean): Promise<void> {
    await db().collection(COLLECTIONS.JOIN_SUBMISSIONS).doc(id).update({
      accessEmailLastAttemptAt: new Date().toISOString(),
      accessEmailStatus: sent ? "sent" : "failed",
    });
  },
  async create(data: Omit<FirestoreJoinSubmission, "id" | "createdAt" | "status">): Promise<FirestoreJoinSubmission> {
    const docRef = db().collection(COLLECTIONS.JOIN_SUBMISSIONS).doc();
    const submission: FirestoreJoinSubmission = {
      ...data,
      id: docRef.id,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    await docRef.set(submission);
    return submission;
  },

  async getAll(): Promise<FirestoreJoinSubmission[]> {
    const snapshot = await db().collection(COLLECTIONS.JOIN_SUBMISSIONS).get();
    const items = snapshot.docs.map(doc => doc.data() as FirestoreJoinSubmission);
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async get(id: string): Promise<FirestoreJoinSubmission | null> {
    const doc = await db().collection(COLLECTIONS.JOIN_SUBMISSIONS).doc(id).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreJoinSubmission;
  },

  async updateStatus(id: string, status: "approved" | "rejected"): Promise<FirestoreJoinSubmission | null> {
    const ref = db().collection(COLLECTIONS.JOIN_SUBMISSIONS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ status });
    const updated = await ref.get();
    return updated.data() as FirestoreJoinSubmission;
  },

  async updateNominationStatus(id: string, nominationStatus: "pending" | "joined" | "unsure" | "not_interested"): Promise<FirestoreJoinSubmission | null> {
    const ref = db().collection(COLLECTIONS.JOIN_SUBMISSIONS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ nominationStatus });
    const updated = await ref.get();
    return updated.data() as FirestoreJoinSubmission;
  },
};

const HOST_SETTINGS_DEFAULTS: Omit<FirestoreHostSettings, "updatedAt"> = {
  mode: "request",
  price: 0,
  pageTitle: "HOST YOUR EVENT",
  pageDescription: "Want to run your own competition on HiFitComp? Whether you're an event coordinator, brand, or organization, we provide the platform. Submit your event details below and our team will get you set up.",
  requiredFields: ["fullName", "email", "phone", "eventName", "eventDescription", "eventCategory"],
  isActive: true,
};

export const firestoreHostSettings = {
  async get(): Promise<FirestoreHostSettings> {
    const doc = await db().collection(COLLECTIONS.HOST_SETTINGS).doc("global").get();
    if (!doc.exists) {
      const settings = { ...HOST_SETTINGS_DEFAULTS, updatedAt: now() };
      await db().collection(COLLECTIONS.HOST_SETTINGS).doc("global").set(settings);
      return settings;
    }
    return doc.data() as FirestoreHostSettings;
  },

  async update(data: Partial<Omit<FirestoreHostSettings, "updatedAt">>): Promise<FirestoreHostSettings> {
    const ref = db().collection(COLLECTIONS.HOST_SETTINGS).doc("global");
    const doc = await ref.get();
    if (doc.exists) {
      await ref.update({ ...data, updatedAt: now() });
    } else {
      await ref.set({ ...HOST_SETTINGS_DEFAULTS, ...data, updatedAt: now() });
    }
    const updated = await ref.get();
    return updated.data() as FirestoreHostSettings;
  },
};

export const firestoreHostSubmissions = {
  async create(data: Omit<FirestoreHostSubmission, "id" | "createdAt" | "status">): Promise<FirestoreHostSubmission> {
    const docRef = db().collection(COLLECTIONS.HOST_SUBMISSIONS).doc();
    const submission: FirestoreHostSubmission = {
      ...data,
      id: docRef.id,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    await docRef.set(submission);
    return submission;
  },

  async getAll(): Promise<FirestoreHostSubmission[]> {
    const snapshot = await db().collection(COLLECTIONS.HOST_SUBMISSIONS).get();
    const items = snapshot.docs.map(doc => doc.data() as FirestoreHostSubmission);
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async get(id: string): Promise<FirestoreHostSubmission | null> {
    const doc = await db().collection(COLLECTIONS.HOST_SUBMISSIONS).doc(id).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreHostSubmission;
  },

  async updateStatus(id: string, status: "approved" | "rejected"): Promise<FirestoreHostSubmission | null> {
    const ref = db().collection(COLLECTIONS.HOST_SUBMISSIONS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return null;
    await ref.update({ status });
    const updated = await ref.get();
    return updated.data() as FirestoreHostSubmission;
  },
};

export interface FirestoreEmailActivity {
  id: string;
  kind: "welcome";
  recipientEmail: string;
  recipientName: string;
  competitionName: string | null;
  status: "sending" | "provider_accepted" | "failed";
  attemptedAt: string;
  updatedAt: string;
  providerMessageId?: string | null;
  failureCode?: string | null;
}

export const firestoreEmailActivity = {
  async startWelcomeEmail(input: {
    recipientEmail: string;
    recipientName: string;
    competitionName?: string | null;
  }): Promise<string> {
    const ref = db().collection(COLLECTIONS.EMAIL_ACTIVITY).doc();
    const attemptedAt = new Date().toISOString();
    const record: FirestoreEmailActivity = {
      id: ref.id,
      kind: "welcome",
      recipientEmail: input.recipientEmail.trim().toLowerCase(),
      recipientName: input.recipientName,
      competitionName: input.competitionName || null,
      status: "sending",
      attemptedAt,
      updatedAt: attemptedAt,
    };
    await ref.set(record);
    return ref.id;
  },

  async finishWelcomeEmail(
    id: string,
    result: {
      status: "provider_accepted" | "failed";
      providerMessageId?: string | null;
      failureCode?: string | null;
    },
  ): Promise<void> {
    await db().collection(COLLECTIONS.EMAIL_ACTIVITY).doc(id).update({
      ...result,
      updatedAt: new Date().toISOString(),
    });
  },

  async getRecent(limit = 100): Promise<FirestoreEmailActivity[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const snapshot = await db()
      .collection(COLLECTIONS.EMAIL_ACTIVITY)
      .orderBy("attemptedAt", "desc")
      .limit(safeLimit)
      .get();
    return snapshot.docs.map((doc) => doc.data() as FirestoreEmailActivity);
  },
};

export interface FirestoreInvitation {
  id: string;
  token: string;
  invitedBy: string;
  invitedByEmail: string;
  invitedByName: string;
  invitedEmail: string;
  invitedName: string;
  invitedPhone?: string | null;
  targetLevel: number;
  message: string | null;
  suggestedCategory?: string | null;
  suggestedEventName?: string | null;
  competitionId?: number | null;
  mediaUrl?: string | null;
  status: "pending" | "accepted" | "expired";
  createdAt: string;
  acceptedAt: string | null;
  acceptedBy: string | null;
  remindersPausedAt?: string | null;
  remindersCompletedAt?: string | null;
  lastReminderAttemptAt?: string | null;
  lastReminderSentAt?: string | null;
  reminderSendCount?: number;
  lastReminderError?: string | null;
}

function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export const firestoreInvitations = {
  async create(data: {
    invitedBy: string;
    invitedByEmail: string;
    invitedByName: string;
    invitedEmail: string;
    invitedName: string;
    invitedPhone?: string;
    targetLevel: number;
    message?: string;
    suggestedCategory?: string;
    suggestedEventName?: string;
    competitionId?: number;
    mediaUrl?: string;
  }): Promise<FirestoreInvitation> {
    const docRef = db().collection(COLLECTIONS.INVITATIONS).doc();
    const invitation: FirestoreInvitation = {
      id: docRef.id,
      token: generateToken(),
      invitedBy: data.invitedBy,
      invitedByEmail: data.invitedByEmail,
      invitedByName: data.invitedByName,
      invitedEmail: data.invitedEmail,
      invitedName: data.invitedName,
      invitedPhone: data.invitedPhone || null,
      targetLevel: data.targetLevel,
      message: data.message || null,
      suggestedCategory: data.suggestedCategory || null,
      suggestedEventName: data.suggestedEventName || null,
      competitionId: data.competitionId ?? null,
      mediaUrl: data.mediaUrl || null,
      status: "pending",
      createdAt: new Date().toISOString(),
      acceptedAt: null,
      acceptedBy: null,
    };
    await docRef.set(invitation);
    return invitation;
  },

  async getByToken(token: string): Promise<FirestoreInvitation | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.INVITATIONS)
      .where("token", "==", token)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as FirestoreInvitation;
  },

  async getBySender(invitedBy: string): Promise<FirestoreInvitation[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.INVITATIONS)
      .where("invitedBy", "==", invitedBy)
      .get();
    const items = snapshot.docs.map(doc => doc.data() as FirestoreInvitation);
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async getAll(): Promise<FirestoreInvitation[]> {
    const snapshot = await db().collection(COLLECTIONS.INVITATIONS).get();
    const items = snapshot.docs.map(doc => doc.data() as FirestoreInvitation);
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async getByCompetition(competitionId: number): Promise<FirestoreInvitation[]> {
    const snapshot = await db()
      .collection(COLLECTIONS.INVITATIONS)
      .where("competitionId", "==", competitionId)
      .get();
    return snapshot.docs.map(doc => doc.data() as FirestoreInvitation);
  },

  async getById(id: string): Promise<FirestoreInvitation | null> {
    const snapshot = await db().collection(COLLECTIONS.INVITATIONS).doc(id).get();
    return snapshot.exists ? snapshot.data() as FirestoreInvitation : null;
  },

  async setRemindersPaused(id: string, paused: boolean): Promise<void> {
    await db().collection(COLLECTIONS.INVITATIONS).doc(id).update({
      remindersPausedAt: paused ? new Date().toISOString() : null,
    });
  },

  async claimDailyReminder(id: string, attemptedAt: string, minimumIntervalMs: number): Promise<boolean> {
    const ref = db().collection(COLLECTIONS.INVITATIONS).doc(id);
    return db().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return false;

      const invitation = snapshot.data() as FirestoreInvitation;
      if (
        invitation.targetLevel !== 2 ||
        invitation.status === "expired" ||
        invitation.remindersPausedAt ||
        invitation.remindersCompletedAt
      ) return false;

      const lastAttempt = invitation.lastReminderAttemptAt || invitation.createdAt;
      const lastAttemptTime = Date.parse(lastAttempt);
      const currentTime = Date.parse(attemptedAt);
      if (
        !Number.isFinite(lastAttemptTime) ||
        !Number.isFinite(currentTime) ||
        currentTime - lastAttemptTime < minimumIntervalMs
      ) return false;

      transaction.update(ref, {
        lastReminderAttemptAt: attemptedAt,
        lastReminderError: null,
      });
      return true;
    });
  },

  async recordReminderResult(id: string, sentAt: string, sent: boolean): Promise<void> {
    const ref = db().collection(COLLECTIONS.INVITATIONS).doc(id);
    await ref.update(sent
      ? {
          lastReminderSentAt: sentAt,
          lastReminderError: null,
          reminderSendCount: admin.firestore.FieldValue.increment(1),
        }
      : { lastReminderError: "Gmail did not accept the reminder send." });
  },

  async markRemindersCompleted(id: string, completedAt: string): Promise<void> {
    await db().collection(COLLECTIONS.INVITATIONS).doc(id).update({
      remindersCompletedAt: completedAt,
      lastReminderError: null,
    });
  },

  async markAccepted(token: string, acceptedByUid: string): Promise<FirestoreInvitation | null> {
    const snapshot = await db()
      .collection(COLLECTIONS.INVITATIONS)
      .where("token", "==", token)
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    const docRef = snapshot.docs[0].ref;
    await docRef.update({
      status: "accepted",
      acceptedAt: new Date().toISOString(),
      acceptedBy: acceptedByUid,
    });
    const updated = await docRef.get();
    return updated.data() as FirestoreInvitation;
  },

  async delete(id: string): Promise<void> {
    await db().collection(COLLECTIONS.INVITATIONS).doc(id).delete();
  },
};

interface FirestoreArtistProfileReminder {
  emailHash: string;
  stopToken: string;
  stoppedAt: string | null;
  lastAttemptAt: string | null;
  lastAttemptDay?: string | null;
  lastSentAt: string | null;
  lastSentDay?: string | null;
  sendCount: number;
}

function artistReminderEmailHash(email: string): string {
  return crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function artistReminderStateId(reminderKey: string): string {
  return crypto.createHash("sha256").update(reminderKey).digest("hex");
}

export const firestoreArtistProfileReminders = {
  async getOrCreate(email: string, reminderKey = email): Promise<FirestoreArtistProfileReminder & { id: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = artistReminderEmailHash(normalizedEmail);
    const collection = db().collection(COLLECTIONS.ARTIST_PROFILE_REMINDERS);
    const globalRef = collection.doc(emailHash);
    const stateId = artistReminderStateId(reminderKey);
    const stateRef = collection.doc(stateId);
    const proposedToken = crypto.randomBytes(32).toString("hex");
    return db().runTransaction(async (transaction) => {
      const [globalSnapshot, stateSnapshot] = await Promise.all([
        transaction.get(globalRef),
        transaction.get(stateRef),
      ]);
      let globalState: FirestoreArtistProfileReminder;
      if (globalSnapshot.exists) {
        globalState = globalSnapshot.data() as FirestoreArtistProfileReminder;
        if (!globalState.stopToken) {
          globalState = { ...globalState, stopToken: proposedToken };
          transaction.set(globalRef, globalState, { merge: true });
        }
      } else {
        globalState = {
          emailHash,
          stopToken: proposedToken,
          stoppedAt: null,
          lastAttemptAt: null,
          lastAttemptDay: null,
          lastSentAt: null,
          lastSentDay: null,
          sendCount: 0,
        };
        transaction.set(globalRef, globalState);
      }

      const state = stateSnapshot.exists
        ? stateSnapshot.data() as FirestoreArtistProfileReminder
        : {
            emailHash,
            stopToken: globalState.stopToken,
            stoppedAt: globalState.stoppedAt,
            lastAttemptAt: null,
            lastAttemptDay: null,
            lastSentAt: null,
            lastSentDay: null,
            sendCount: 0,
          };
      if (!stateSnapshot.exists) {
        transaction.set(stateRef, state);
      }
      return {
        ...state,
        emailHash,
        stopToken: globalState.stopToken,
        stoppedAt: globalState.stoppedAt,
        id: stateId,
      };
    });
  },

  async claimDaily(
    email: string,
    reminderKey: string,
    attemptedAt: string,
  ): Promise<boolean> {
    const attemptedDate = new Date(attemptedAt);
    if (!Number.isFinite(attemptedDate.getTime())) return false;
    const attemptedDay = getCentralDayKey(attemptedDate);
    const collection = db().collection(COLLECTIONS.ARTIST_PROFILE_REMINDERS);
    const globalRef = collection.doc(artistReminderEmailHash(email));
    const stateRef = collection.doc(artistReminderStateId(reminderKey));
    return db().runTransaction(async (transaction) => {
      const [globalSnapshot, stateSnapshot] = await Promise.all([
        transaction.get(globalRef),
        transaction.get(stateRef),
      ]);
      if (!globalSnapshot.exists || !stateSnapshot.exists) return false;
      const globalState = globalSnapshot.data() as FirestoreArtistProfileReminder;
      const reminder = stateSnapshot.data() as FirestoreArtistProfileReminder;
      if (globalState.stoppedAt) return false;

      if (hasReminderAttemptedToday(reminder.lastAttemptDay, reminder.lastAttemptAt, attemptedDate)) {
        return false;
      }

      transaction.update(stateRef, { lastAttemptAt: attemptedAt, lastAttemptDay: attemptedDay });
      return true;
    });
  },

  async recordResult(reminderKey: string, sentAt: string, sent: boolean): Promise<void> {
    const ref = db()
      .collection(COLLECTIONS.ARTIST_PROFILE_REMINDERS)
      .doc(artistReminderStateId(reminderKey));
    await ref.update(sent
      ? {
          lastSentAt: sentAt,
          lastSentDay: getCentralDayKey(new Date(sentAt)),
          lastError: null,
          sendCount: admin.firestore.FieldValue.increment(1),
        }
      : { lastError: "Mail provider did not accept the reminder send." });
  },

  async stopByToken(stopToken: string): Promise<boolean> {
    const snapshot = await db()
      .collection(COLLECTIONS.ARTIST_PROFILE_REMINDERS)
      .where("stopToken", "==", stopToken)
      .limit(1)
      .get();
    if (snapshot.empty) return false;
    const reminder = snapshot.docs[0].data() as FirestoreArtistProfileReminder;
    const globalRef = db()
      .collection(COLLECTIONS.ARTIST_PROFILE_REMINDERS)
      .doc(reminder.emailHash);
    const globalSnapshot = await globalRef.get();
    if (!globalSnapshot.exists) return false;
    await globalRef.update({ stoppedAt: new Date().toISOString() });
    return true;
  },
};

export const firestoreReferrals = {
  async generateCode(
    ownerId: string,
    ownerType: "talent" | "host" | "admin" | "custom",
    ownerName: string,
    talentProfileId?: number | null,
    opts?: { ownerEmail?: string; competitionId?: number; competitionIds?: number[]; contestantId?: number; skipDuplicateCheck?: boolean; customCode?: string }
  ): Promise<FirestoreReferralCode> {
    if (!opts?.skipDuplicateCheck) {
      const existing = await db().collection(COLLECTIONS.REFERRAL_CODES).where("ownerId", "==", ownerId).limit(1).get();
      if (!existing.empty) {
        return existing.docs[0].data() as FirestoreReferralCode;
      }
    }
    const code = opts?.customCode || crypto.randomBytes(4).toString("hex").toUpperCase();
    const referral: FirestoreReferralCode = {
      code,
      ownerId,
      ownerType,
      ownerName,
      ownerEmail: opts?.ownerEmail || null,
      talentProfileId: talentProfileId || null,
      competitionId: opts?.competitionId || null,
      competitionIds: opts?.competitionIds || [],
      contestantId: opts?.contestantId || null,
      createdAt: new Date().toISOString(),
    };
    await db().collection(COLLECTIONS.REFERRAL_CODES).doc(code).set(referral);
    await db().collection(COLLECTIONS.REFERRAL_STATS).doc(code).set({
      code,
      ownerId,
      ownerType,
      ownerName,
      totalVotesDriven: 0,
      uniqueVoters: 0,
      totalUses: 0,
      voterIps: [],
      updatedAt: now(),
    });
    return referral;
  },

  async getCodeByOwner(ownerId: string): Promise<FirestoreReferralCode | null> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_CODES).where("ownerId", "==", ownerId).get();
    if (snapshot.empty) return null;
    const codes = snapshot.docs.map(d => d.data() as FirestoreReferralCode);
    const active = codes.find(c => !c.aliasFor);
    return active || codes[0];
  },

  async getCodesByOwner(ownerId: string): Promise<FirestoreReferralCode[]> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_CODES).where("ownerId", "==", ownerId).get();
    return snapshot.docs.map(d => d.data() as FirestoreReferralCode);
  },

  async getCodesByContestant(contestantId: number): Promise<FirestoreReferralCode[]> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_CODES).where("contestantId", "==", contestantId).get();
    return snapshot.docs.map(d => d.data() as FirestoreReferralCode);
  },

  async resolveCode(code: string): Promise<FirestoreReferralCode | null> {
    const doc = await db().collection(COLLECTIONS.REFERRAL_CODES).doc(code).get();
    if (!doc.exists) return null;
    const data = doc.data() as FirestoreReferralCode;
    if (data.aliasFor) {
      const activeDoc = await db().collection(COLLECTIONS.REFERRAL_CODES).doc(data.aliasFor).get();
      if (activeDoc.exists) return activeDoc.data() as FirestoreReferralCode;
    }
    return data;
  },

  async getCodeByCode(code: string): Promise<FirestoreReferralCode | null> {
    const doc = await db().collection(COLLECTIONS.REFERRAL_CODES).doc(code).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreReferralCode;
  },

  async getAllCodes(): Promise<FirestoreReferralCode[]> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_CODES).get();
    return snapshot.docs.map(doc => doc.data() as FirestoreReferralCode);
  },

  async getAllStats(): Promise<FirestoreReferralStats[]> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_STATS).get();
    return snapshot.docs.map(doc => doc.data() as FirestoreReferralStats);
  },

  async getStatsByCode(code: string): Promise<FirestoreReferralStats | null> {
    const snapshot = await db().collection(COLLECTIONS.REFERRAL_STATS).doc(code).get();
    return snapshot.exists ? snapshot.data() as FirestoreReferralStats : null;
  },

  async trackReferralNomination(refCode: string, competitionId: number): Promise<number | null> {
    const referral = await this.resolveCode(refCode);
    if (!referral) return null;
    const competitionIds = [
      ...(referral.competitionId ? [referral.competitionId] : []),
      ...(referral.competitionIds || []),
    ];
    if (competitionIds.length && !competitionIds.includes(competitionId)) return null;

    const statsRef = db().collection(COLLECTIONS.REFERRAL_STATS).doc(referral.code);
    return db().runTransaction(async (transaction) => {
      const statsDoc = await transaction.get(statsRef);
      if (!statsDoc.exists) return null;
      const data = statsDoc.data() as FirestoreReferralStats;
      const totalNominations = Math.max(0, data.totalNominations || 0) + 1;
      transaction.update(statsRef, { totalNominations, updatedAt: now() });
      return totalNominations;
    });
  },

  async trackReferralCodeUse(refCode: string): Promise<number | null> {
    const referral = await this.resolveCode(refCode);
    if (!referral) return null;

    const statsRef = db().collection(COLLECTIONS.REFERRAL_STATS).doc(referral.code);
    return db().runTransaction(async (transaction) => {
      const statsDoc = await transaction.get(statsRef);
      if (!statsDoc.exists) return null;

      const data = statsDoc.data() as FirestoreReferralStats;
      const totalUses = nextReferralUsageCount(data.totalUses, data.uniqueVoters);

      transaction.update(statsRef, { totalUses, updatedAt: now() });
      return totalUses;
    });
  },

  async trackReferralVote(refCode: string, voterIp: string, voteCount: number = 1): Promise<number | null> {
    let activeCode = refCode;
    try {
      const resolved = await this.resolveCode(refCode);
      if (resolved) activeCode = resolved.code;
    } catch {}

    const statsRef = db().collection(COLLECTIONS.REFERRAL_STATS).doc(activeCode);
    return db().runTransaction(async (transaction) => {
      const statsDoc = await transaction.get(statsRef);
      if (!statsDoc.exists) return null;

      const data = statsDoc.data() as FirestoreReferralStats;
      const voterIps = Array.isArray(data.voterIps) ? data.voterIps : [];
      const isNewVoter = !voterIps.includes(voterIp);
      const totalUses = nextReferralUsageCount(data.totalUses, data.uniqueVoters);
      const updates: Record<string, any> = {
        totalVotesDriven: admin.firestore.FieldValue.increment(voteCount),
        totalUses,
        updatedAt: now(),
      };
      if (isNewVoter) {
        updates.uniqueVoters = admin.firestore.FieldValue.increment(1);
        updates.voterIps = admin.firestore.FieldValue.arrayUnion(voterIp);
      }
      transaction.update(statsRef, updates);
      return totalUses;
    });
  },

  async updateCode(
    oldCode: string,
    updates: { newCode?: string; ownerName?: string; ownerEmail?: string | null; ownerType?: "talent" | "host" | "admin" | "custom"; competitionId?: number | null; competitionIds?: number[]; contestantId?: number | null }
  ): Promise<FirestoreReferralCode> {
    const codeDoc = await db().collection(COLLECTIONS.REFERRAL_CODES).doc(oldCode).get();
    if (!codeDoc.exists) throw new Error("Referral code not found");
    const existing = codeDoc.data() as FirestoreReferralCode;

    const finalCode = updates.newCode?.toUpperCase().trim() || oldCode;
    const isCodeChanged = finalCode !== oldCode;

    if (isCodeChanged) {
      const dupCheck = await db().collection(COLLECTIONS.REFERRAL_CODES).doc(finalCode).get();
      if (dupCheck.exists) {
        const dupData = dupCheck.data() as FirestoreReferralCode;
        if (!dupData.aliasFor || dupData.ownerId !== existing.ownerId) {
          throw new Error("Code already exists");
        }
      }
    }

    const previousCodes = existing.previousCodes || [];

    const updated: FirestoreReferralCode = {
      ...existing,
      code: finalCode,
      ownerName: updates.ownerName ?? existing.ownerName,
      ownerEmail: updates.ownerEmail !== undefined ? updates.ownerEmail : existing.ownerEmail,
      ownerType: updates.ownerType ?? existing.ownerType,
      competitionId: updates.competitionId !== undefined ? updates.competitionId : existing.competitionId,
      competitionIds: updates.competitionIds !== undefined ? updates.competitionIds : (existing.competitionIds || []),
      contestantId: updates.contestantId !== undefined ? updates.contestantId : existing.contestantId,
      aliasFor: null,
      previousCodes: isCodeChanged ? [...previousCodes, oldCode] : previousCodes,
    };

    const statsUpdates: Record<string, any> = {
      ownerName: updated.ownerName,
      ownerType: updated.ownerType,
      updatedAt: now(),
    };

    if (isCodeChanged) {
      await db().collection(COLLECTIONS.REFERRAL_CODES).doc(oldCode).update({
        aliasFor: finalCode,
      });

      await db().collection(COLLECTIONS.REFERRAL_CODES).doc(finalCode).set(updated);

      const statsDoc = await db().collection(COLLECTIONS.REFERRAL_STATS).doc(oldCode).get();
      if (statsDoc.exists) {
        const statsData = { ...statsDoc.data()!, ...statsUpdates, code: finalCode };
        await db().collection(COLLECTIONS.REFERRAL_STATS).doc(finalCode).set(statsData);
      } else {
        await db().collection(COLLECTIONS.REFERRAL_STATS).doc(finalCode).set({
          code: finalCode,
          ownerId: updated.ownerId,
          ownerType: updated.ownerType,
          ownerName: updated.ownerName,
          totalVotesDriven: 0,
          uniqueVoters: 0,
          totalUses: 0,
          voterIps: [],
          updatedAt: now(),
        });
      }
    } else {
      await db().collection(COLLECTIONS.REFERRAL_CODES).doc(oldCode).update({
        ownerName: updated.ownerName,
        ownerEmail: updated.ownerEmail,
        ownerType: updated.ownerType,
        competitionId: updated.competitionId ?? null,
        competitionIds: updated.competitionIds || [],
        contestantId: updated.contestantId ?? null,
      });
      await db().collection(COLLECTIONS.REFERRAL_STATS).doc(oldCode).update(statsUpdates).catch(() => {});
    }

    return updated;
  },

  async deleteCode(code: string): Promise<void> {
    await db().collection(COLLECTIONS.REFERRAL_CODES).doc(code).delete();
    await db().collection(COLLECTIONS.REFERRAL_STATS).doc(code).delete();
  },
};
