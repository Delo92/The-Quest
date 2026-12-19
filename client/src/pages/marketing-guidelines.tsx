import { MARKETING_GUIDELINES_ACKNOWLEDGMENT_TEXT } from "@shared/weekly-consent";

export default function MarketingGuidelinesPage() {
  return (
    <main className="min-h-screen bg-[#141414] px-4 py-10 text-white sm:px-8 sm:py-16">
      <article className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-3 border-b border-white/15 pb-6">
          <p className="text-sm font-semibold text-orange-300">The Quest · CB Publishing</p>
          <h1 className="text-3xl font-semibold sm:text-4xl">Marketing Guidelines agreement</h1>
          <p className="text-zinc-300">Contestants and hosts acknowledge these guidelines each calendar week, Monday through Sunday in Central Time.</p>
        </header>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Weekly acknowledgment</h2>
          <p className="rounded-md border border-orange-400/30 bg-orange-400/5 p-4 leading-relaxed text-zinc-200">{MARKETING_GUIDELINES_ACKNOWLEDGMENT_TEXT}</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">What contestants need to complete</h2>
          <ul className="list-disc space-y-3 pl-5 leading-relaxed text-zinc-200">
            <li>Upload a competition promo video that introduces the competition and invites your fans, followers, family, and friends to support your entry.</li>
            <li>Add at least one profile image and one active social media or brand link.</li>
            <li>Share your entry at least four times per week in total across your linked social media channels. Keep dated links, screenshots, or other records to verify your shares if requested.</li>
            <li>Complete required tax documents in your contestant dashboard. Do not send tax documents by email.</li>
          </ul>
        </section>
        <section className="space-y-3 border-t border-white/15 pt-6">
          <h2 className="text-xl font-semibold">Competition closeout</h2>
          <p className="leading-relaxed text-zinc-200">If required items were incomplete or cannot be verified at the competition close, some or all prizes, winnings, or earnings may be forfeited under the competition terms. An optional Original Concepts account is not required to meet these guidelines.</p>
        </section>
        <a href="/thequest/about" className="inline-flex min-h-11 items-center font-semibold text-orange-200 underline underline-offset-4 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">Read The Quest’s Terms and Conditions</a>
      </article>
    </main>
  );
}
