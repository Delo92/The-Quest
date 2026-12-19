import {
  firestoreCompetitions,
  firestoreTalentProfiles,
  firestoreContestants,
  firestoreVotes,
  firestoreVotePurchases,
  firestoreLivery,
  type FirestoreCompetition,
  type FirestoreTalentProfile,
  type FirestoreContestant,
  type FirestoreVote,
  type FirestoreVotePurchase,
  type FirestoreLiveryItem,
} from "./firestore-collections";
import { getFirestore, getFirestoreUser, createFirestoreUser, updateFirestoreUser, type FirestoreUser } from "./firebase-admin";
import { recordVoterReminderVote } from "./voter-reminder-job";
import {
  queueOCSocialProfileSyncForTalentProfile,
  queueOCSocialProfileSyncForUser,
  removeOCSocialProfileForDeletedTalentProfile,
} from "./services/ocSocialProfileSync";

export interface IStorage {
  getUser(id: string): Promise<FirestoreUser | null>;
  createUser(data: { uid: string; email: string; displayName: string; level: number; profileImageUrl?: string; stageName?: string; socialLinks?: Record<string, string>; billingAddress?: any }): Promise<FirestoreUser>;
  updateUser(id: string, data: Partial<any>): Promise<FirestoreUser | null>;

  getTalentProfile(id: number): Promise<FirestoreTalentProfile | null>;
  getTalentProfileByUserId(userId: string): Promise<FirestoreTalentProfile | null>;
  createTalentProfile(profile: Omit<FirestoreTalentProfile, "id">): Promise<FirestoreTalentProfile>;
  updateTalentProfile(userId: string, data: Partial<Omit<FirestoreTalentProfile, "id" | "userId">>): Promise<FirestoreTalentProfile | null>;
  getAllTalentProfiles(): Promise<FirestoreTalentProfile[]>;
  getAdminProfiles(): Promise<FirestoreTalentProfile[]>;
  getHostProfiles(): Promise<FirestoreTalentProfile[]>;

  deleteTalentProfileByUserId(userId: string): Promise<boolean>;

  getCompetitions(): Promise<FirestoreCompetition[]>;
  getCompetitionsByStatus(status: string): Promise<FirestoreCompetition[]>;
  getCompetitionsByCategory(category: string): Promise<FirestoreCompetition[]>;
  getCompetitionsByCategoryAndStatus(category: string, status: string): Promise<FirestoreCompetition[]>;
  getCompetitionsByCreator(createdBy: string): Promise<FirestoreCompetition[]>;
  getCompetition(id: number): Promise<FirestoreCompetition | null>;
  createCompetition(comp: Omit<FirestoreCompetition, "id">): Promise<FirestoreCompetition>;
  updateCompetition(id: number, data: Partial<Omit<FirestoreCompetition, "id">>): Promise<FirestoreCompetition | null>;
  deleteCompetition(id: number): Promise<void>;

  getContestantsByCompetition(competitionId: number): Promise<(FirestoreContestant & { talentProfile: FirestoreTalentProfile; voteCount: number; rawVoteCount: number })[]>;
  getContestantsByTalent(talentProfileId: number): Promise<(FirestoreContestant & { competitionTitle: string })[]>;
  createContestant(contestant: Omit<FirestoreContestant, "id">): Promise<FirestoreContestant>;
  updateContestantStatus(id: number, status: string): Promise<FirestoreContestant | null>;
  getContestant(competitionId: number, talentProfileId: number): Promise<FirestoreContestant | null>;
  deleteContestant(id: number): Promise<boolean>;
  getAllContestants(): Promise<(FirestoreContestant & { talentProfile: FirestoreTalentProfile; competitionTitle: string })[]>;

  castVote(vote: { contestantId: number; competitionId: number; voterIp: string | null; userId?: string | null; purchaseId?: number | null; source?: "online" | "in_person"; refCode?: string | null }): Promise<FirestoreVote>;
  getVoteCount(contestantId: number): Promise<number>;
  getTotalVotesByCompetition(competitionId: number): Promise<number>;
  getVoteBreakdownByCompetition(competitionId: number): Promise<{ online: number; inPerson: number; total: number }>;
  getContestantVoteBreakdown(contestantId: number, competitionId: number): Promise<{ online: number; inPerson: number; total: number }>;
  getVotesTodayByIp(competitionId: number, voterIp: string): Promise<number>;

  castBulkVotes(data: { contestantId: number; competitionId: number; userId: string; purchaseId: number; voteCount: number; source?: "online" | "in_person"; refCode?: string | null }): Promise<void>;
  getVoteCountForContestantInCompetition(contestantId: number, competitionId: number): Promise<number>;

  createVotePurchase(purchase: {
    userId: string;
    competitionId: number;
    contestantId: number;
    voteCount: number;
    amount: number;
    transactionId?: string | null;
    viewerId?: string | null;
    guestEmail?: string | null;
    guestName?: string | null;
    refCode?: string | null;
  }): Promise<FirestoreVotePurchase>;
  getVotePurchasesByUser(userId: string): Promise<FirestoreVotePurchase[]>;
  getVotePurchasesByCompetition(competitionId: number): Promise<FirestoreVotePurchase[]>;

  getAllLivery(): Promise<FirestoreLiveryItem[]>;
  getLiveryByKey(imageKey: string): Promise<FirestoreLiveryItem | null>;
  upsertLivery(item: FirestoreLiveryItem): Promise<FirestoreLiveryItem>;
  updateLiveryImage(imageKey: string, imageUrl: string | null, mediaType?: "image" | "video"): Promise<FirestoreLiveryItem | null>;
  updateLiveryText(imageKey: string, textContent: string | null): Promise<FirestoreLiveryItem | null>;
  deleteLiverySlot(imageKey: string): Promise<void>;
}

export class FirestoreStorage implements IStorage {
  async getUser(id: string): Promise<FirestoreUser | null> {
    return getFirestoreUser(id);
  }

  async createUser(data: { uid: string; email: string; displayName: string; level: number; profileImageUrl?: string; stageName?: string; socialLinks?: Record<string, string>; billingAddress?: any }): Promise<FirestoreUser> {
    return createFirestoreUser(data);
  }

  async updateUser(id: string, data: Partial<any>): Promise<FirestoreUser | null> {
    const updated = await updateFirestoreUser(id, data);
    if (updated && ["email", "displayName", "socialLinks"].some((key) => data[key] !== undefined)) {
      queueOCSocialProfileSyncForUser(id);
    }
    return updated;
  }

  async getTalentProfile(id: number): Promise<FirestoreTalentProfile | null> {
    return firestoreTalentProfiles.get(id);
  }

  async getTalentProfileByUserId(userId: string): Promise<FirestoreTalentProfile | null> {
    return firestoreTalentProfiles.getByUserId(userId);
  }

  async createTalentProfile(profile: Omit<FirestoreTalentProfile, "id">): Promise<FirestoreTalentProfile> {
    const created = await firestoreTalentProfiles.create(profile);
    if (created.role.toLowerCase() === "host") {
      queueOCSocialProfileSyncForUser(created.userId);
    }
    return created;
  }

  async updateTalentProfile(userId: string, data: Partial<Omit<FirestoreTalentProfile, "id" | "userId">>): Promise<FirestoreTalentProfile | null> {
    const updated = await firestoreTalentProfiles.updateByUserId(userId, data);
    if (
      updated &&
      ["displayName", "stageName", "email", "socialLinks", "role"].some((key) => (data as any)[key] !== undefined)
    ) {
      queueOCSocialProfileSyncForUser(userId);
    }
    return updated;
  }

  async getAllTalentProfiles(): Promise<FirestoreTalentProfile[]> {
    return firestoreTalentProfiles.getAll();
  }

  async getAdminProfiles(): Promise<FirestoreTalentProfile[]> {
    return firestoreTalentProfiles.getByRole("admin");
  }

  async getHostProfiles(): Promise<FirestoreTalentProfile[]> {
    return firestoreTalentProfiles.getByRole("host");
  }

  async deleteTalentProfileByUserId(userId: string): Promise<boolean> {
    const existing = await firestoreTalentProfiles.getByUserId(userId);
    const deleted = await firestoreTalentProfiles.deleteByUserId(userId);
    if (deleted && existing) {
      void removeOCSocialProfileForDeletedTalentProfile(existing);
    }
    return deleted;
  }

  async getCompetitions(): Promise<FirestoreCompetition[]> {
    return firestoreCompetitions.getAll();
  }

  async getCompetitionsByStatus(status: string): Promise<FirestoreCompetition[]> {
    return firestoreCompetitions.getByStatus(status);
  }

  async getCompetitionsByCategory(category: string): Promise<FirestoreCompetition[]> {
    return firestoreCompetitions.getByCategory(category);
  }

  async getCompetitionsByCategoryAndStatus(category: string, status: string): Promise<FirestoreCompetition[]> {
    return firestoreCompetitions.getByCategoryAndStatus(category, status);
  }

  async getCompetitionsByCreator(createdBy: string): Promise<FirestoreCompetition[]> {
    return firestoreCompetitions.getByCreator(createdBy);
  }

  async getCompetition(id: number): Promise<FirestoreCompetition | null> {
    return firestoreCompetitions.get(id);
  }

  async createCompetition(comp: Omit<FirestoreCompetition, "id">): Promise<FirestoreCompetition> {
    return firestoreCompetitions.create(comp);
  }

  async updateCompetition(id: number, data: Partial<Omit<FirestoreCompetition, "id">>): Promise<FirestoreCompetition | null> {
    return firestoreCompetitions.update(id, data);
  }

  async deleteCompetition(id: number): Promise<void> {
    return firestoreCompetitions.delete(id);
  }

  async getContestantsByCompetition(competitionId: number): Promise<(FirestoreContestant & { talentProfile: FirestoreTalentProfile; voteCount: number; rawVoteCount: number })[]> {
    const [allContestants, settingsDoc] = await Promise.all([
      firestoreContestants.getByCompetition(competitionId),
      getFirestore().collection("platformSettings").doc("global").get(),
    ]);
    const approved = allContestants.filter(c => c.applicationStatus === "approved");
    const freeVoteMultiplier = Math.max(1, Number(settingsDoc.data()?.freeVoteMultiplier) || 60);
    const [pointCounts, results] = await Promise.all([
      firestoreVotes.getPointCountsByCompetition(competitionId, freeVoteMultiplier),
      Promise.all(approved.map(async (contestant) => {
        const [profile, rawVoteCount] = await Promise.all([
          firestoreTalentProfiles.get(contestant.talentProfileId),
          firestoreVotes.getVoteCountForContestantInCompetition(contestant.id, competitionId),
        ]);
        if (!profile) return null;
        return {
          ...contestant,
          talentProfile: profile,
          voteCount: 0,
          rawVoteCount,
        };
      })),
    ]);

    return results
      .filter((result): result is FirestoreContestant & { talentProfile: FirestoreTalentProfile; voteCount: number; rawVoteCount: number } => result !== null)
      .map((result) => ({
        ...result,
        voteCount: pointCounts.get(result.id) || 0,
      }));
  }

  async getContestantsByTalent(talentProfileId: number): Promise<(FirestoreContestant & { competitionTitle: string })[]> {
    const contestantEntries = await firestoreContestants.getByTalent(talentProfileId);
    const results: (FirestoreContestant & { competitionTitle: string })[] = [];
    for (const contestant of contestantEntries) {
      const comp = await firestoreCompetitions.get(contestant.competitionId);
      results.push({
        ...contestant,
        competitionTitle: comp?.title || "Unknown Competition",
      });
    }
    return results;
  }

  async createContestant(contestant: Omit<FirestoreContestant, "id">): Promise<FirestoreContestant> {
    const created = await firestoreContestants.create(contestant);
    queueOCSocialProfileSyncForTalentProfile(created.talentProfileId);
    return created;
  }

  async updateContestantStatus(id: number, status: string): Promise<FirestoreContestant | null> {
    const updated = await firestoreContestants.updateStatus(id, status);
    if (updated) queueOCSocialProfileSyncForTalentProfile(updated.talentProfileId);
    return updated;
  }

  async updateContestant(id: number, data: Partial<FirestoreContestant>): Promise<FirestoreContestant | null> {
    const updated = await firestoreContestants.update(id, data);
    if (updated && (data.applicationStatus !== undefined || data.competitionId !== undefined)) {
      queueOCSocialProfileSyncForTalentProfile(updated.talentProfileId);
    }
    return updated;
  }

  async getContestant(competitionId: number, talentProfileId: number): Promise<FirestoreContestant | null> {
    return firestoreContestants.get(competitionId, talentProfileId);
  }

  async deleteContestant(id: number): Promise<boolean> {
    const existing = await firestoreContestants.getById(id);
    const deleted = await firestoreContestants.delete(id);
    if (deleted && existing) queueOCSocialProfileSyncForTalentProfile(existing.talentProfileId);
    return deleted;
  }

  async getAllContestants(): Promise<(FirestoreContestant & { talentProfile: FirestoreTalentProfile; competitionTitle: string })[]> {
    const allContestants = await firestoreContestants.getAll();
    const results: (FirestoreContestant & { talentProfile: FirestoreTalentProfile; competitionTitle: string })[] = [];
    for (const contestant of allContestants) {
      const profile = await firestoreTalentProfiles.get(contestant.talentProfileId);
      if (!profile) continue;
      const comp = await firestoreCompetitions.get(contestant.competitionId);
      results.push({
        ...contestant,
        talentProfile: profile,
        competitionTitle: comp?.title || "Unknown Competition",
      });
    }
    return results;
  }

  async castVote(vote: { contestantId: number; competitionId: number; stageId?: string | null; voterIp: string | null; userId?: string | null; purchaseId?: number | null; source?: "online" | "in_person"; refCode?: string | null }): Promise<FirestoreVote> {
    return firestoreVotes.cast({
      contestantId: vote.contestantId,
      competitionId: vote.competitionId,
      stageId: vote.stageId || null,
      voterIp: vote.voterIp,
      userId: vote.userId || null,
      purchaseId: vote.purchaseId || null,
      source: vote.source || "online",
      refCode: vote.refCode || null,
    });
  }

  async getVoteCount(contestantId: number): Promise<number> {
    return firestoreVotes.getVoteCount(contestantId);
  }

  async getTotalVotesByCompetition(competitionId: number): Promise<number> {
    return firestoreVotes.getTotalByCompetition(competitionId);
  }

  async getVoteBreakdownByCompetition(competitionId: number, stageId?: string): Promise<{ online: number; inPerson: number; total: number }> {
    return firestoreVotes.getVoteBreakdownByCompetition(competitionId, stageId);
  }

  async getContestantVoteBreakdown(contestantId: number, competitionId: number, stageId?: string): Promise<{ online: number; inPerson: number; total: number }> {
    return firestoreVotes.getContestantVoteBreakdown(contestantId, competitionId, stageId);
  }

  async getVotesTodayByIp(competitionId: number, voterIp: string, stageId?: string): Promise<number> {
    return firestoreVotes.getVotesTodayByIp(competitionId, voterIp, stageId);
  }

  async castBulkVotes(data: { contestantId: number; competitionId: number; stageId?: string | null; userId: string; purchaseId: number; voteCount: number; source?: "online" | "in_person"; refCode?: string | null }): Promise<void> {
    const result = await firestoreVotes.castBulkForPurchase({
      contestantId: data.contestantId,
      competitionId: data.competitionId,
      stageId: data.stageId || null,
      voterIp: null,
      userId: data.userId,
      purchaseId: data.purchaseId,
      source: data.source || "online",
      refCode: data.refCode || null,
    }, data.voteCount);
    if (result.added > 0 && data.userId && data.source !== "in_person") {
      try {
        await recordVoterReminderVote({ uid: data.userId, competitionId: data.competitionId, contestantId: data.contestantId, stageId: data.stageId });
      } catch {
        console.error("[voter-reminders] Could not record reminder eligibility for a completed vote purchase.");
      }
    }
  }

  async getVoteCountForContestantInCompetition(contestantId: number, competitionId: number): Promise<number> {
    return firestoreVotes.getVoteCountForContestantInCompetition(contestantId, competitionId);
  }

  async createVotePurchase(purchase: {
    userId: string;
    competitionId: number;
    contestantId: number;
    voteCount: number;
    amount: number;
    transactionId?: string | null;
    viewerId?: string | null;
    guestEmail?: string | null;
    guestName?: string | null;
    refCode?: string | null;
  }): Promise<FirestoreVotePurchase> {
    return firestoreVotePurchases.create({
      userId: purchase.userId,
      viewerId: purchase.viewerId ?? null,
      guestEmail: purchase.guestEmail ?? null,
      guestName: purchase.guestName ?? null,
      competitionId: purchase.competitionId,
      contestantId: purchase.contestantId,
      voteCount: purchase.voteCount,
      amount: purchase.amount,
      transactionId: purchase.transactionId ?? null,
      refCode: purchase.refCode ?? null,
    });
  }

  async getVotePurchasesByUser(userId: string): Promise<FirestoreVotePurchase[]> {
    return firestoreVotePurchases.getByUser(userId);
  }

  async getVotePurchasesByCompetition(competitionId: number): Promise<FirestoreVotePurchase[]> {
    return firestoreVotePurchases.getByCompetition(competitionId);
  }

  async getAllLivery(): Promise<FirestoreLiveryItem[]> {
    return firestoreLivery.getAll();
  }

  async getLiveryByKey(imageKey: string): Promise<FirestoreLiveryItem | null> {
    return firestoreLivery.getByKey(imageKey);
  }

  async upsertLivery(item: FirestoreLiveryItem): Promise<FirestoreLiveryItem> {
    return firestoreLivery.upsert(item);
  }

  async updateLiveryImage(imageKey: string, imageUrl: string | null, mediaType?: "image" | "video"): Promise<FirestoreLiveryItem | null> {
    return firestoreLivery.updateImage(imageKey, imageUrl, mediaType);
  }

  async updateLiveryText(imageKey: string, textContent: string | null): Promise<FirestoreLiveryItem | null> {
    return firestoreLivery.updateText(imageKey, textContent);
  }

  async deleteLiverySlot(imageKey: string): Promise<void> {
    return firestoreLivery.delete(imageKey);
  }
}

export const storage = new FirestoreStorage();
