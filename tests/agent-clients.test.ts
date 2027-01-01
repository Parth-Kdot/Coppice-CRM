import { describe, expect, it } from "vitest";
import { agentClients, cursorLink } from "@/lib/agent/clients";

const ADDRESS = "https://coppicecrm.com/api/mcp";

describe("how to connect each agent", () => {
  it("gives every client the exact address to paste", () => {
    for (const client of agentClients(ADDRESS)) expect(client.copy.value, client.name).toContain(ADDRESS);
  });

  it("gives Cursor a settings file it reads and an install link that carries the same address", () => {
    const cursor = agentClients(ADDRESS).find((c) => c.key === "cursor")!;
    expect(JSON.parse(cursor.code!)).toEqual({ mcpServers: { coppice: { url: ADDRESS } } });
    const link = new URL(cursorLink(ADDRESS));
    expect(link.protocol).toBe("cursor:");
    expect(link.searchParams.get("name")).toBe("coppice");
    expect(JSON.parse(atob(link.searchParams.get("config")!))).toEqual({ url: ADDRESS });
  });
});
