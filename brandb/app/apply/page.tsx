"use client";

import { Suspense } from "react";
import ApplyContent, { Shell } from "./ApplyContent";
import { ApplySkeleton } from "@/components/Loading";
import "../landing.css";
import "./apply.css";

/**
 * The application form for one role — the page every public channel points at.
 *
 * The role travels in the `role` query parameter rather than a path segment, for the same reason
 * the careers page uses `c`: this site is a static export, and a posting's slug does not exist when
 * the site is built. The API composes these links from deployment configuration, so this route and
 * that parameter name are a contract with it.
 *
 * The page's own styles live in apply.css and lean on the landing page's tokens, so a candidate
 * arriving from a business's careers page meets the same design rather than a second one.
 *
 * `useSearchParams` suspends while prerendering, so the form sits behind a boundary.
 */
export default function ApplyPage() {
  return (
    <Suspense fallback={<ApplyFallback />}>
      <ApplyContent />
    </Suspense>
  );
}

/**
 * The prerendered page, before the browser knows which role it is for.
 *
 * The same Shell and the same skeleton the client branch renders, so the handover from the
 * prerendered page to the live one changes nothing on screen. Written out separately once, it
 * drifted from the client's wording and lost its screen-reader announcement; sharing both leaves
 * nowhere for that to happen again.
 */
function ApplyFallback() {
  return (
    <Shell>
      <div className="ap-state">
        <ApplySkeleton />
      </div>
    </Shell>
  );
}
