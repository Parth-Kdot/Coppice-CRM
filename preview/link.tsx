import type { ReactNode } from "react";

// A link that loads the whole page. Not next/link: some of these addresses are routes that send the
// reviewer on, and nothing here should be loaded ahead.
export function PageLink({ to, children, label }: { to: string; children: ReactNode; label?: string }) {
  return (
    <a href={to} aria-label={label}>
      {children}
    </a>
  );
}
