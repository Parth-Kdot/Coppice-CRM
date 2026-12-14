import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/landing/legal-page";
import { CONTACT_EMAIL, GOVERNING_STATE, MINIMUM_AGE, OPERATOR_NAME } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Terms",
  description: "The short, plain terms for using Coppice.",
  alternates: { canonical: "/terms" },
};

// Short, plain terms. No legalese on purpose: the people reading this are club officers.
export default function TermsPage() {
  return (
    <LegalPage
      current="terms"
      title="Terms"
      intro={
        <p>
          By signing in you agree to these terms. They are short.
        </p>
      }
    >
      <LegalSection title="Who runs Coppice and who can use it">
        <p>
          Coppice is operated by {OPERATOR_NAME}, an individual in {GOVERNING_STATE}, United States. These terms are an agreement
          between you and him.
        </p>
        <p>
          You must be at least {MINIMUM_AGE} years old to use Coppice. If you are under 18, use it only with the OK of a parent, a
          guardian or your club&apos;s advisor.
        </p>
      </LegalSection>

      <LegalSection title="Offered as is">
        <p>
          Coppice is free, and it is offered as is, with no guarantee that it will always be available, bug free or right for your
          needs. Features can change. If the service ever closes, workspace owners will hear about it first whenever possible.
        </p>
        <p>
          Coppice is independent and is not affiliated with or endorsed by any university.
        </p>
      </LegalSection>

      <LegalSection title="Your team's data stays yours">
        <p>
          What your team puts into Coppice belongs to your team. You let Coppice store and process it only to run the app for you,
          including sending it to the AI providers described on the <Link href="/privacy">Privacy page</Link> when your owner turns AI on.
        </p>
      </LegalSection>

      <LegalSection title="Using it fairly">
        <ul>
          <li>Use Coppice for your club&apos;s real outreach to companies and sponsors.</li>
          <li>
            Only add contact details you got in a fair way, and follow your school&apos;s rules and anti-spam laws when you reach out.
            Coppice never sends email for you, so what you send is up to you.
          </li>
          <li>
            Don&apos;t try to get into a workspace you weren&apos;t invited to, test the security without permission, or overload the app.
          </li>
          <li>Don&apos;t upload anything you don&apos;t have the right to share, or anything harmful or illegal.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Check what the AI writes">
        <p>
          AI drafts and facts can be wrong. Read every draft before you send it from your own inbox. A fact is used in drafts only after
          an owner verifies it, but you are still the one sending.
        </p>
      </LegalSection>

      <LegalSection title="Who can remove access">
        <p>
          Each workspace owner decides who is in their workspace and can remove a member at any time. Coppice can also
          remove access to an account or a workspace that breaks these terms or puts other teams at risk.
        </p>
      </LegalSection>

      <LegalSection title="Which law applies">
        <p>
          These terms are governed by the laws of the State of {GOVERNING_STATE}, and any dispute about them or about Coppice is
          handled in the courts located in {GOVERNING_STATE}.
        </p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>
          Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. If these terms change, the date at the top
          changes with them.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
