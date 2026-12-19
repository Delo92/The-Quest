import { randomUUID } from "node:crypto";
import { getFirestore } from "./firebase-admin";
import { firestoreCompetitions, firestoreContestants, firestoreTalentProfiles } from "./firestore-collections";
import { isEmailConfigured, sendVoterReminderEmail } from "./email";
import { competitionSlug, slugify, slugifyWithId } from "../shared/slugify";
import { VOTED_ARTIST_REMINDER_ACKNOWLEDGMENT_VERSION } from "../shared/weekly-consent";

const collection = () => getFirestore().collection("voterReminderSubscriptions");
const publicOrigin = "https://cbpublishing.live";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const hourFormat = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" });
const optedIn = (account: FirebaseFirestore.DocumentSnapshot) =>
  account.get("votedArtistReminderAcknowledgedVersion") === VOTED_ARTIST_REMINDER_ACKNOWLEDGMENT_VERSION &&
  typeof account.get("votedArtistReminderAcknowledgedAt") === "string" &&
  typeof account.get("email") === "string" && account.get("email").includes("@");

export async function recordVoterReminderVote(input: {
  uid: string; competitionId: number; contestantId: number; stageId?: string | null;
}): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const db = getFirestore();
  const ref = collection().doc(input.uid);
  await db.runTransaction(async (tx) => {
    const [account, prior] = await Promise.all([tx.get(db.collection("users").doc(input.uid)), tx.get(ref)]);
    if (!optedIn(account) || prior.get("unsubscribed") === true) return;
    tx.set(ref, {
      competitionId: input.competitionId,
      contestantId: input.contestantId,
      stageId: input.stageId ?? null,
      lastVoteDay: dayFormat.format(new Date()),
      email: account.get("email"),
      token: prior.get("token") ?? randomUUID(),
      active: true,
    }, { merge: true });
  });
}

export async function unsubscribeVoterReminder(token: string): Promise<void> {
  if (!/^[a-f0-9-]{36}$/i.test(token)) return;
  const match = await collection().where("token", "==", token).limit(1).get();
  if (match.docs[0]) await match.docs[0].ref.update({ active: false, unsubscribed: true });
}

export function isReminderVotingWindowOpen(start: string | null, end: string | null, now: Date): boolean {
  const localDay = dayFormat.format(now);
  const dayOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  return !!end &&
    (!start || (dayOnly(start) ? localDay >= start : now.getTime() >= Date.parse(start))) &&
    (dayOnly(end) ? localDay <= end : now.getTime() <= Date.parse(end));
}

export function startVoterReminderJob(): void {
  if (process.env.NODE_ENV !== "production") return;
  let running = false;
  const run = async () => {
    const now = new Date();
    const hour = Number(hourFormat.format(now));
    if (running || hour < 10 || hour >= 18) return;
    running = true;
    try {
      if (!(await isEmailConfigured())) return;
      const today = dayFormat.format(now);
      const db = getFirestore();
      const competitions = new Map((await firestoreCompetitions.getAll()).map((event) => [event.id, event]));
      const subscriptions = collection().where("active", "==", true).stream() as AsyncIterable<FirebaseFirestore.QueryDocumentSnapshot>;
      for await (const snapshot of subscriptions) {
        try {
          const saved = snapshot.data();
          if (saved.lastVoteDay === today || saved.lastAttemptDay === today) continue;
          const event = competitions.get(saved.competitionId);
          if (!event || !["active", "voting"].includes(event.status) || event.inPersonOnly ||
            !isReminderVotingWindowOpen(event.votingStartDate, event.votingEndDate || event.endDate, new Date())) continue;
          if (saved.stageId) {
            const stage = event.stages?.find((item) => item.id === saved.stageId);
            if (!stage || !isReminderVotingWindowOpen(stage.votingStartDate || stage.startDate, stage.votingEndDate || stage.endDate, new Date())) continue;
          }
          const entry = await firestoreContestants.getById(saved.contestantId);
          if (!entry || entry.competitionId !== event.id || entry.applicationStatus !== "approved") continue;
          const profile = await firestoreTalentProfiles.get(entry.talentProfileId);
          if (!profile) continue;
          const name = (profile.stageName || profile.displayName).trim();
          if (!name) continue;
          // Reserve an attempt before SMTP so overlapping workers and ambiguous
          // provider responses cannot send twice on the same day.
          const recipient = await db.runTransaction(async (tx) => {
            const [current, account] = await Promise.all([tx.get(snapshot.ref), tx.get(db.collection("users").doc(snapshot.id))]);
            if (!current.get("active") || current.get("lastAttemptDay") === today || current.get("lastVoteDay") === today ||
              current.get("contestantId") !== saved.contestantId || current.get("competitionId") !== saved.competitionId ||
              current.get("stageId") !== saved.stageId || !optedIn(account) || account.get("email") !== current.get("email")) return;
            tx.update(snapshot.ref, { lastAttemptDay: today });
            return { email: account.get("email") as string, firstName: String(account.get("displayName") || "").trim().split(/\s+/)[0] };
          });
          if (!recipient) continue;
          const talentSlug = slugifyWithId(name, profile.id);
          const voteUrl = new URL(`/thequest/${slugify(event.category)}/${competitionSlug(event)}/${talentSlug}`, publicOrigin);
          voteUrl.searchParams.set("ref", talentSlug);
          const nonprofit = profile.nonprofitDeclaration;
          const result = await sendVoterReminderEmail({
            to: recipient.email,
            voterFirstName: recipient.firstName,
            contestantName: name,
            competitionName: event.title,
            prize: competitionSlug(event) === "chronic-cuties-of-hawaii" ? "a 5-day, 4-night trip to the 2027 Hawaiʻi Cannabis Expo" : undefined,
            nonprofit: nonprofit?.verificationStatus === "verified" && nonprofit.consentToDonate ? nonprofit.publicName : undefined,
            dailyVoteAllowance: Math.max(1, Number(event.maxVotesPerDay) || 1),
            voteUrl: voteUrl.href,
            unsubscribeUrl: `${publicOrigin}/api/voter-reminders/unsubscribe/${saved.token}`,
          });
          if (!result.accepted) console.warn("[voter-reminders] A reminder was not accepted by the mail provider.");
        } catch {
          console.error("[voter-reminders] A reminder attempt failed; continuing the scan.");
        }
      }
    } catch {
      console.error("[voter-reminders] The reminder scan failed.");
    } finally {
      running = false;
    }
  };
  setInterval(() => void run(), 15 * 60 * 1000).unref();
  void run();
}
