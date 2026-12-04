"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

/*
 * The pager under a listing of roles. Shared by the jobs board and a business's careers page, and
 * styled by app/jobs/jobs.css (`jb-` classes), which both pages load.
 */

/**
 * Which page numbers to draw: the first, the last, and a short run around the one being read, with
 * a gap marked where numbers were left out. Returns -1 for a gap, which no page number can be.
 */
export const pageNumbers = (page: number, totalPages: number, around = 1): number[] => {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);

  const wanted = new Set<number>([1, totalPages]);
  for (let n = page - around; n <= page + around; n++) {
    if (n >= 1 && n <= totalPages) wanted.add(n);
  }

  const shown: number[] = [];
  let previous = 0;
  for (const n of [...wanted].sort((a, b) => a - b)) {
    if (previous && n - previous > 1) shown.push(-1);
    shown.push(n);
    previous = n;
  }

  return shown;
};

/**
 * Page back and forth through a listing. Draws nothing when everything already fits on one page: a
 * pager under four roles is furniture, not navigation.
 */
export function Pager({
  page,
  totalPages,
  totalCount,
  pageSize,
  onGo,
  noun = "role",
}: {
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  onGo: (page: number) => void;
  /** What is being paged through, for the "showing 1–20 of 34 roles" line. */
  noun?: string;
}) {
  if (totalPages <= 1) return null;

  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, totalCount);

  return (
    <nav className="jb-pager" aria-label={`${noun} pages`}>
      <p className="jb-pager-count" aria-live="polite">
        Showing <strong>{first}–{last}</strong> of {totalCount} {totalCount === 1 ? noun : `${noun}s`}
      </p>

      <div className="jb-pager-controls">
        <button
          type="button"
          className="jb-page jb-page--step"
          onClick={() => onGo(page - 1)}
          disabled={page <= 1}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          <span>Previous</span>
        </button>

        <ol className="jb-page-list">
          {pageNumbers(page, totalPages).map((n, i) =>
            n === -1 ? (
              <li key={`gap-${i}`} className="jb-page-gap" aria-hidden="true">
                …
              </li>
            ) : (
              <li key={n}>
                <button
                  type="button"
                  className="jb-page"
                  aria-current={n === page ? "page" : undefined}
                  aria-label={`Page ${n}${n === page ? ", current page" : ""}`}
                  onClick={() => onGo(n)}
                >
                  {n}
                </button>
              </li>
            ),
          )}
        </ol>

        <button
          type="button"
          className="jb-page jb-page--step"
          onClick={() => onGo(page + 1)}
          disabled={page >= totalPages}
        >
          <span>Next</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
