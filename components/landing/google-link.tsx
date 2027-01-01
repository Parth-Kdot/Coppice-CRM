"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// "Sign in with Google" in the hero and the closing call. It goes straight to Google, with the terms
// line beside it, so nobody meets a second page with the same button. It is still a link to /signin:
// without script, in a new tab, or when Google can't be started (offline, or the sign-in limit on a
// shared network), the visitor lands there, where the button tries again and says what went wrong.
// Better Auth checks the way back, and a sign-in that fails partway comes back to /signin as before.
export function GoogleLink({ className }: { className?: string }) {
  const router = useRouter();
  const [going, setGoing] = useState(false);

  // Back from Google's page, the browser can restore this one as it was left.
  useEffect(() => {
    const onShow = () => setGoing(false);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <Link
      href="/signin"
      prefetch={false}
      className={className}
      aria-disabled={going || undefined}
      onClick={async (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (going) return;
        setGoing(true);
        try {
          // Loaded on the click, so the auth client stays out of the landing page's first load.
          const { authClient } = await import("@/lib/auth-client");
          const result = await authClient.signIn.social({ provider: "google", callbackURL: "/workspaces" });
          // On success the browser is already on its way to Google.
          if (!result?.error) return;
        } catch {
          // Falls through to the sign-in page.
        }
        setGoing(false);
        router.push("/signin");
      }}
    >
      {going ? "Opening Google..." : "Sign in with Google"}
    </Link>
  );
}

// What signing in agrees to, beside each button that goes straight to Google.
export function SignInTerms() {
  return (
    <>
      By signing in you agree to the{" "}
      <Link href="/terms" className="lg-link">
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" className="lg-link">
        Privacy
      </Link>{" "}
      pages.
    </>
  );
}
