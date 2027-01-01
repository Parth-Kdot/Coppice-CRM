import { emailDomainTypo, freeMailTypo } from "@/lib/duplicates";
import type { z } from "zod";
import { addContact, updateContact } from "@/lib/companies";
import { withTenant } from "@/lib/db";
import { notFoundMessage } from "@/lib/messages";
import { contactFieldsSchema, type mcpSaveContactSchema } from "@/lib/validation";
import { fail, formCheck, fromResult, ok, openCompany, openWorkspace, recordActivity, untrusted, type McpPrincipal, type ToolResult, type Untrusted } from "./shared";

// Group P, contacts: add or change a contact. Deleting one is left to the person, in the app: an agent
// reads text other people wrote, and a yes it sends for a delete can't be told from a real one. A
// contact lives under a company, so the tool checks the company first: it must be in the
// workspace and not archived (the app hides these controls on an archived company), and a contact
// must belong to the company the assistant named, which lib/companies.ts does not check itself.

export async function saveContactTool(principal: McpPrincipal, args: z.infer<typeof mcpSaveContactSchema>): Promise<ToolResult> {
  if (!args.contactId && args.name === undefined) return fail("Send the contact's name to add a contact.");
  const gate = await openWorkspace(principal, args.workspaceId, "action");
  if (gate.refused) return gate.refused;
  const { member } = gate;
  const found = await openCompany(member, args.companyId);
  if (found.refused) return found.refused;

  if (!args.contactId) {
    // The app's own form rules: trimmed, a valid address, an empty box is none.
    const fields = formCheck(contactFieldsSchema, { name: args.name, email: args.email ?? null, title: args.title ?? null });
    if (fields.refused) return fields.refused;
    const result = await addContact(member, args.companyId, fields.data);
    return fromResult(result, async (data) => {
      await recordActivity(principal, member, { tool: "save_contact", action: "added", companyId: args.companyId, targetId: data.contactId });
      return ok({ saved: true, contactId: data.contactId, ...typoWarning(fields.data.email, found.company.website) });
    });
  }

  const current = await withTenant(member, (tx) =>
    tx.contact.findFirst({ where: { id: args.contactId, companyId: args.companyId, workspaceId: member.workspaceId }, select: { name: true, email: true, title: true } }),
  );
  if (!current) return fail(notFoundMessage("Contact"));
  // A change keeps every field the assistant left out; an empty string clears email or title.
  const fields = formCheck(contactFieldsSchema, {
    name: args.name ?? current.name,
    email: args.email ?? current.email,
    title: args.title ?? current.title,
  });
  if (fields.refused) return fields.refused;
  if (fields.data.name === current.name && fields.data.email === current.email && fields.data.title === current.title) {
    return ok({ saved: true, changed: false, contactId: args.contactId });
  }
  // Only the fields the assistant sent are written, so a field someone else changed since the read
  // above keeps its value and its previous version.
  const result = await updateContact(
    member,
    args.contactId,
    {
      name: args.name !== undefined ? fields.data.name : undefined,
      email: args.email !== undefined ? fields.data.email : undefined,
      title: args.title !== undefined ? fields.data.title : undefined,
    },
    "ASSISTANT",
  );
  return fromResult(result, async () => {
    await recordActivity(principal, member, { tool: "save_contact", action: "updated", companyId: args.companyId, targetId: args.contactId });
    return ok({ saved: true, changed: true, contactId: args.contactId, ...typoWarning(fields.data.email, found.company.website) });
  });
}

// A warning, never a refusal: the email's domain is a letter or two off the company's website, or
// off a free-mail domain ("gmial.com", "gmail.con"). The website was typed by a member, so it is
// returned wrapped, never inside the warning's own words.
function typoWarning(email: string | null, website: string | null): { warning?: string; websiteDomain?: Untrusted; likelyDomain?: string } {
  const site = emailDomainTypo(email, website);
  if (site) return { warning: "The email's domain is close to the company's website (websiteDomain) but not the same. Check it isn't a typo.", websiteDomain: untrusted(site) };
  const likely = freeMailTypo(email);
  return likely ? { warning: `The email's domain looks like a typo of ${likely}. Check it with the person; it was saved as typed.`, likelyDomain: likely } : {};
}
