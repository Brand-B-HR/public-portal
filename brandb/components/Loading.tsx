/**
 * Every "we are fetching this" moment in the portal, in one place.
 *
 * The pages here are a static export: the first thing a visitor sees is a prerendered shell, and
 * the content arrives after the browser has read the query string and called the API. That wait is
 * the page's first paint rather than an action over a screen that already has something on it,
 * which is why none of this is an overlay. A placeholder shaped like the content that is coming
 * tells a candidate what to expect and leaves the layout where it lands, and a spinner over an
 * empty page does neither.
 *
 * Each skeleton is drawn from the same bars so the three pages wait alike, and each goes through
 * `LoadingRegion`, which is the only thing that has to remember the accessibility of a wait.
 */

import type { ReactNode } from "react";

/**
 * One waiting state, announced once.
 *
 * The placeholder itself is hidden from assistive technology — a screen reader has nothing to say
 * about grey bars — and the label is read in its place. `role="status"` announces politely, so it
 * waits for a pause rather than interrupting.
 */
export function LoadingRegion(
  { label, className, children }: { label: string; className?: string; children: ReactNode },
) {
  // The class lands on the region itself, not on the bars inside it: this element is the one a
  // page's layout sees, and a centring flex row gives a child no width of its own.
  return (
    <div className={className} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** A list of roles on their way: the jobs board and a careers page both land in this shape. */
export function JobsSkeleton({ label = "Loading jobs…" }: { label?: string }) {
  return (
    <LoadingRegion label={label}>
      <div className="ld-stack">
        {[0, 1, 2].map((n) => (
          <div key={n} className="ld-card">
            <i className="ld-bar" style={{ width: "40%" }} />
            <i className="ld-bar ld-bar--lg" style={{ width: "65%" }} />
            <i className="ld-bar" style={{ width: "90%" }} />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/**
 * One role's application page on its way.
 *
 * Two cards, because that is what arrives: the role above, the form below. The field bars come in
 * pairs — a short label over a full-width input — so the page does not jump when the real form
 * replaces them.
 */
export function ApplySkeleton({ label = "Loading this role…" }: { label?: string }) {
  return (
    <LoadingRegion label={label} className="ld-region--wide">
      <div className="ld-stack ld-stack--apply">
        <div className="ld-card">
          <i className="ld-bar ld-bar--xl" style={{ width: "55%" }} />
          <i className="ld-bar" style={{ width: "35%" }} />
          <i className="ld-bar" style={{ width: "80%" }} />
        </div>

        <div className="ld-card">
          {[0, 1, 2].map((n) => (
            <div key={n} className="ld-field">
              <i className="ld-bar ld-bar--sm" style={{ width: "28%" }} />
              <i className="ld-bar ld-bar--lg" />
            </div>
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}
