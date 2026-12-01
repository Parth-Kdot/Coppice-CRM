import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/landing/legal-page";
import { WORKSPACE_REQUEST_EMAIL } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Terms",
  description: "The short, plain terms for using Coppice during its free student pilot.",
  alternates: { canonical: "/terms" },
};

// Short, plain terms for the pilot. No legalese on purpose: the people reading this are club officers.
export default function TermsPage() {
  return (
    <LegalPage
      current="terms"
      title="Terms"
      intro={
        <p>
          Coppice is a free student project, run as a pilot with a few clubs. By signing in you agree to these short terms. They are
          written to be read, so please do.
        </p>
      }
    >
      <LegalSection title="A pilot, offered as is">
        <p>
          Coppice is built and run by one student. It is offered as is, with no guarantee that it will always be available, bug free or
          right for your needs. Features can change, and the pilot can end. If it ends, workspace owners will hear about it first whenever
          possible.
        </p>
        <p>
          Coppice is an independent student project and is not an official Purdue University product.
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
          Each workspace owner decides who is in their workspace and can remove a member at any time. The person running Coppice can also
          remove access to an account or a workspace that breaks these terms or puts other teams at risk.
        </p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>
          Write to <a href={`mailto:${WORKSPACE_REQUEST_EMAIL}`}>{WORKSPACE_REQUEST_EMAIL}</a>. If these terms change, the date at the top
          changes with them.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
