import type { Metadata } from "next";
import { notFound } from "next/navigation";

// The tab says what happened, like every other missing page, instead of the workspace's name
// that the layout would otherwise give it.
export const metadata: Metadata = { title: { absolute: "Page not found | Coppice" } };

// Any other address inside a workspace (a mistyped or old link): the workspace's own 404, drawn in
// its frame with the spine and search still there, instead of the bare global one. The layout's
// membership check runs first, so a stranger still gets the global 404.
export default function MissingInWorkspace(): never {
  notFound();
}
