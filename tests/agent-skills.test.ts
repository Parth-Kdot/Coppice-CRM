import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_SKILLS, agentCatalog, agentCatalogText } from "@/lib/agent/catalog";

// The downloadable agent skills in public/skills/ must only name tools the MCP server really has,
// and the list in lib/agent/catalog.ts must match the folders.
const dir = path.join(process.cwd(), "public", "skills");
const folders = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const toolNames = new Set(agentCatalog().groups.flatMap((g) => g.tools.map((t) => t.name)));

describe("agent skills", () => {
  it("lists every skill folder in the catalog and llms.txt", () => {
    expect(AGENT_SKILLS.map((s) => s.name).sort()).toEqual(folders);
    const text = agentCatalogText();
    for (const name of folders) expect(text).toContain(`/skills/${name}/SKILL.md`);
  });

  it.each(folders)("%s has front matter that matches its folder", (name) => {
    const body = readFileSync(path.join(dir, name, "SKILL.md"), "utf8");
    const front = body.match(/^---\nname: ([a-z-]+)\ndescription: (.+)\n---\n/);
    expect(front?.[1]).toBe(name);
    expect(front?.[2].length).toBeGreaterThan(20);
  });

  it.each(folders)("%s names only real MCP tools", (name) => {
    const body = readFileSync(path.join(dir, name, "SKILL.md"), "utf8");
    const named = [...body.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(3);
    expect(named.filter((n) => !toolNames.has(n))).toEqual([]);
  });

  it.each(folders)("%s never tells the agent to send email", (name) => {
    const body = readFileSync(path.join(dir, name, "SKILL.md"), "utf8");
    expect(body).not.toMatch(/send_email|sendEmail/);
    expect(body).toMatch(/[Cc]laim|confirm/);
  });
});
