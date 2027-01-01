import type { Metadata } from "next";
import { TRUST } from "@/components/landing/copy";
import { LegalPage, LegalSection } from "@/components/landing/legal-page";
import { CONTACT_EMAIL, GOVERNING_STATE, MINIMUM_AGE, OPERATOR_NAME, deletionRequestHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Coppice stores, where it lives, what its optional AI sends to Google and Groq, and how to have your data deleted.",
  alternates: { canonical: "/privacy" },
};

// One full note is a long paragraph. Printed a sentence to a line it can be read and checked.
// A sentence ends at a full stop that is followed by a space and a capital letter or an opening quote.
const sentences = (body: string): string[] => body.split(/(?<=[.?!])\s+(?=[A-Z\u201C"])/);

// Plain-language privacy page. Kept in step with the landing page's privacy notes
// (components/landing/copy.ts) and the "What is sent to Google and Groq" panel in Settings.
export default function PrivacyPage() {
  return (
    <LegalPage
      current="privacy"
      title="Privacy"
      intro={
        <p>
          This page says in plain words what Coppice keeps, who else sees it, and how to have it deleted.
        </p>
      }
    >
      <LegalSection title="Who is responsible">
        <p>
          Coppice is operated by {OPERATOR_NAME}, an individual in {GOVERNING_STATE}, United States, who is responsible for the data
          described on this page.
        </p>
        <p>
          Coppice is for people who are {MINIMUM_AGE} or older and is not meant for younger children. If you believe a child under{" "}
          {MINIMUM_AGE} has an account, write to the address at the bottom of this page and it will be deleted.
        </p>
      </LegalSection>

      <LegalSection title="What Coppice keeps">
        <ul>
          <li>
            <strong>From Google sign-in:</strong> your name, your email address and your profile picture link, plus the sign-in details
            Google returns so you stay signed in. Coppice never sees your Google password and does not read your Gmail, contacts or
            calendar.
          </li>
          <li>
            <strong>Your workspace:</strong> what your team puts in. That is companies, their contacts (names, emails, job titles),
            notes, the outreach log, claims, follow-up dates, templates, sponsorship packets and the facts taken from them, plus the list
            of members and invitations.
          </li>
          <li>
            <strong>Sign-in cookies only</strong>, to keep you signed in. There are no ad cookies and no tracking scripts.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Where it lives">
        <p>
          Workspace data is stored in a Postgres database hosted by Supabase, and the app runs on Vercel. Both keep ordinary server logs,
          like IP addresses and request times, to keep the service secure and working.
        </p>
        <p>
          Every workspace is kept apart inside the database with row-level security, so one team cannot see another team&apos;s
          companies, notes or members. Inside a workspace, officers don&apos;t see other members&apos; email addresses; only owners do.
          Company contacts never log in and never receive anything from Coppice.
        </p>
      </LegalSection>

      <LegalSection title="AI is off until an owner turns it on">
        <p>
          AI is off by default for every workspace. The workspace owner decides whether to turn it on and how many AI credits the team may
          make in 30 days. With AI off, nothing is sent to an AI provider.
        </p>
        <p>
          When it is on, Coppice uses two providers. It is built so that the text most likely to hold people&apos;s names goes to Groq,
          and Gemini drafts use placeholders for names:
        </p>
        <ul>
          <li>
            <strong>Google Gemini</strong> writes drafts and reads public pages. It gets your verified facts, the company&apos;s name,
            industry, website and stage, the contact&apos;s job title, the text of a packet you upload, any note you add to a draft request,
            the dates and channels of recent outreach, and the public text of web pages an owner approved for research. Contact names, your
            name and your club&apos;s name are written as placeholders and filled in after the draft comes back, and email addresses and
            phone numbers are masked. Gemini&apos;s free tier may use what it receives to improve Google&apos;s products.
          </li>
          <li>
            <strong>Groq</strong> handles the text most likely to include names: the Time Capsule and Ask the Archive (company names and
            notes), free-text cells in a smart CSV import, questions you ask Ask Coppice, and the weekly counts in the Monday brief. Email
            addresses and phone numbers are masked first. Groq says it doesn&apos;t keep what it&apos;s sent, apart from logs it may hold for
            up to 30 days to look into errors or abuse. When Gemini&apos;s free daily quota runs out, the shorter Gemini features go to
            Groq instead, with the same text.
          </li>
        </ul>
        <p>
          Masking can&apos;t catch a name you type yourself. A name written into a packet, a note on a draft request, a template or a draft
          you edit and check again can reach Gemini, so leave names out of those. The full, detailed list is at the end of this page, under{" "}
          <a href="#every-detail-by-feature">Every detail, by feature</a>. Owners also find it in Settings under AI features, in &ldquo;What is sent to
          Google and Groq&rdquo;.
        </p>
        <p>
          An AI assistant a member connects to Coppice is separate, with its own switch in Settings that is also off by default. Whatever
          that assistant reads goes to the company behind it.
        </p>
      </LegalSection>

      <LegalSection title="What Coppice never does">
        <ul>
          <li>It never sells your data or shares it with advertisers.</li>
          <li>It shows no ads.</li>
          <li>
            It never sends email. Drafts open in your own Gmail, Outlook or mail app, and you press Send from your own address.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Old values and backups">
        <p>
          When someone edits a company or contact, Coppice keeps the value it replaced for one hour so it can be put back, then deletes it.
          Database backups can keep copies for their usual retention period.
        </p>
      </LegalSection>

      <LegalSection title="Taking your data with you">
        <p>
          A workspace owner can download its companies, contacts and outreach log as CSV files at any time, in Settings under Export your
          data.
        </p>
      </LegalSection>

      <LegalSection title="Deleting your data and questions">
        <p>
          You can delete your account yourself, in Settings under Your account or at the bottom of your workspace list. Your name, email
          address, picture, sign-ins, agent connections and Ask Coppice conversations are deleted, and you leave every workspace. What you
          logged for a club, such as outreach entries and notes, stays with that club under the name &ldquo;Former member&rdquo;. If you
          are the only owner of a workspace, make someone else Owner or delete the workspace first.
        </p>
        <p>
          An owner can delete a whole workspace in Settings under Workspace, and can remove a member at any time. Nobody can open a deleted
          workspace, and an owner can restore it for seven days. After that it and everything in it is removed from the live database;
          backups age out on their own schedule.
        </p>
        <p>
          If you can&apos;t sign in, or your name or address is in a club&apos;s contacts and you want it removed, email{" "}
          <a href={deletionRequestHref()}>{CONTACT_EMAIL}</a>. Questions about this page go to the same address.
        </p>
      </LegalSection>

      <LegalSection title="Every detail, by feature">
        <p>
          The sections above are the summary. These are the full notes, one subject at a time, for anyone who wants to check exactly what
          is kept or sent. Open a subject to read it.
        </p>
        {TRUST.privacy.map((item) => (
          <details key={item.title} className="group border-t border-[var(--rule)] pt-3">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold text-ink">
              <h3>{item.title}</h3>
              <span aria-hidden="true" className="text-ink-2 group-open:hidden">
                Open
              </span>
              <span aria-hidden="true" className="hidden text-ink-2 group-open:inline">
                Close
              </span>
            </summary>
            <ul>
              {sentences(item.body).map((sentence) => (
                <li key={sentence}>{sentence}</li>
              ))}
            </ul>
          </details>
        ))}
      </LegalSection>

      <LegalSection title="Changes">
        <p>If this page changes, the date at the top changes with it.</p>
      </LegalSection>
    </LegalPage>
  );
}
