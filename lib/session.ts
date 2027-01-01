import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "@/lib/auth";

// Who is signed in, read once per request (React cache). The 404 page is rendered along with every
// page, so without this each page looked the session up twice. Server actions and route handlers are
// not inside a render, so they read afresh.
export const currentSession = cache(async () => auth.api.getSession({ headers: await headers() }));
