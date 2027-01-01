import { notFound } from "next/navigation";

// Where proxy.ts sends an address that leads nowhere: the app's own not-found page, outside every
// loading state, so the answer carries a 404 status.
export default function Missing(): never {
  notFound();
}
