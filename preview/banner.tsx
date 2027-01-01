import { PageLink } from "./link";
import "./preview.css";

// The landing page's strip in review mode. Under the fixed nav, in the page's own flow.
export function ReviewBanner() {
  return (
    <p className="rv-banner" data-rv-own="">
      <strong>Review copy.</strong> Changes are outlined in red. <PageLink to="/preview-start">Open a club</PageLink> <PageLink to="/changes">List of every change</PageLink>
    </p>
  );
}
