import { notFound } from "next/navigation";

// Any other address inside a workspace (a mistyped or old link): the workspace's own 404, drawn in
// its frame with the spine and search still there, instead of the bare global one. The layout's
// membership check runs first, so a stranger still gets the global 404.
export default function MissingInWorkspace(): never {
  notFound();
}
