import { createHash } from "node:crypto";
import { getCompetitionEndTimestamp } from "./competition-lifecycle";
import { isEmailConfigured, sendCompetitionCloseoutEmail } from "./email";
import { getFirestore, getFirestoreUser } from "./firebase-admin";
import { firestoreCompetitions, firestoreContestants, firestoreTalentProfiles, type FirestoreCompetition } from "./firestore-collections";

const CLOSEOUT_WINDOW_MS = 48 * 60 * 60 * 1000;

export function shouldSendCompetitionCloseout(
  competition: Pick<FirestoreCompetition, "status" | "endDate" | "votingEndDate">,
  now: number,
): boolean {
  if (!["active", "voting", "completed"].includes(competition.status)) return false;
  const end = getCompetitionEndTimestamp(competition);
  return end !== null && end <= now && now - end < CLOSEOUT_WINDOW_MS;
}

type CloseoutRecipient = { email: string; name: string; role: "host" | "contestant" };

async function getRecipients(event: FirestoreCompetition): Promise<CloseoutRecipient[]> {
  const recipients = new Map<string, CloseoutRecipient>();
  const add = (email: string | undefined, name: string, role: CloseoutRecipient["role"]) => {
    const address = email?.trim().toLowerCase();
    if (address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) && !recipients.has(address)) {
      recipients.set(address, { email: address, name, role });
    }
  };
  if (event.createdBy) {
    const host = await getFirestoreUser(event.createdBy);
    add(host?.email, host?.displayName || "", "host");
  }
  const entries = await firestoreContestants.getByCompetition(event.id);
  for (const entry of entries) {
    if (entry.applicationStatus !== "approved") continue;
    const profile = await firestoreTalentProfiles.get(entry.talentProfileId);
    if (!profile) continue;
    const account = profile.userId ? await getFirestoreUser(profile.userId) : null;
    add(account?.email || profile.email || undefined, profile.stageName || profile.displayName, "contestant");
  }
  return [...recipients.values()];
}

export function startCompetitionCloseoutJob(): void {
  if (process.env.NODE_ENV !== "production") return;
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      if (!(await isEmailConfigured())) return;
      const db = getFirestore();
      for (const event of await firestoreCompetitions.getAll()) {
        if (!shouldSendCompetitionCloseout(event, Date.now())) continue;
        try {
          const eventRef = db.collection("competitionCloseoutNotifications").doc(String(event.id));
          if ((await eventRef.get()).get("processed") === true) continue;
          const recipients = await getRecipients(event);
          const current = await firestoreCompetitions.get(event.id);
          if (!current || !shouldSendCompetitionCloseout(current, Date.now())) continue;
          for (const recipient of recipients) {
            const key = createHash("sha256").update(recipient.email).digest("hex");
            const receipt = eventRef.collection("recipients").doc(key);
            const claimed = await db.runTransaction(async (tx) => {
              if ((await tx.get(receipt)).exists) return false;
              tx.create(receipt, { state: "attempted", role: recipient.role, attemptedAt: new Date().toISOString() });
              return true;
            });
            if (!claimed) continue;
            try {
              const accepted = await sendCompetitionCloseoutEmail({ to: recipient.email, name: recipient.name, role: recipient.role, competitionName: current.title });
              await receipt.update({ state: accepted ? "accepted" : "not_accepted" });
            } catch {
              // The provider may have accepted the message before the connection failed.
              // Keep the claim to prevent an automatic duplicate.
              console.error("[competition-closeout] A message could not be confirmed.");
            }
          }
          if (recipients.length) await eventRef.set({ processed: true, processedAt: new Date().toISOString() }, { merge: true });
        } catch {
          console.error("[competition-closeout] Could not finish processing a competition.");
        }
      }
    } catch {
      console.error("[competition-closeout] Could not scan competitions.");
    } finally {
      running = false;
    }
  };
  setInterval(() => void run(), 15 * 60 * 1000).unref();
  void run();
}
