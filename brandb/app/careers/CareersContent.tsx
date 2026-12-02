"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Check,
  Link2,
  RefreshCw,
  Search,
  SearchX,
  TriangleAlert,
} from "lucide-react";

import { BusinessLogo, JobCard, JobsSkeleton } from "@/components/jobs/JobCard";
import {
  CAREERS_PARAM,
  CareersError,
  CareersPage,
  JobSort,
  ROLE_PARAM,
  SORT_OPTIONS,
  fetchCareersPage,
  isClosingSoon,
  sortJobs,
} from "@/lib/careers";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The apply page for a role, built the same way the API builds the links it hands out. */
const applyHref = (slug: string) =>
  `${basePath}/apply/?${ROLE_PARAM}=${encodeURIComponent(slug)}`;

export const jobsHref = `${basePath}/jobs/`;

/** Below this many roles a search box is more clutter than help. */
const SEARCH_FROM = 4;

const MISSING_EMPLOYER = "This link is missing the employer it belongs to.";

type Result =
  | { key: string; page: CareersPage }
  | { key: string; error: string; kind: "notFound" | "network" };

/**
 * A business's careers page: its logo and name, its open roles, and how applying works. The
 * employer is the `c` query parameter (see page.tsx for why it is not a path).
 */
export default function CareersContent() {
  const searchParams = useSearchParams();
  const careersSlug = searchParams.get(CAREERS_PARAM) ?? "";

  // Each load is keyed by the employer and the retry count, so "loading" is simply "no result for
  // this key yet" and nothing has to be reset synchronously when either changes.
  const [attempt, setAttempt] = useState(0);
  const key = `${careersSlug}#${attempt}`;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!careersSlug) return;
    let active = true;

    fetchCareersPage(careersSlug)
      .then((page) => {
        // A candidate following a second link replaces this request; its answer must not land.
        if (active) setResult({ key, page });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const known = err instanceof CareersError;
        setResult({
          key,
          error: known ? err.message : "We couldn't load these job openings.",
          kind: known && err.kind === "notFound" ? "notFound" : "network",
        });
      });

    return () => {
      active = false;
    };
  }, [careersSlug, key]);

  const page = result?.key === key && "page" in result ? result.page : null;

  useEffect(() => {
    if (page) document.title = `Careers at ${page.businessName} | Brand B HR`;
  }, [page]);

  if (!careersSlug) {
    return <CareersProblem kind="notFound" message={MISSING_EMPLOYER} />;
  }

  if (!result || result.key !== key) return <CareersLoading />;

  if ("error" in result) {
    return (
      <CareersProblem
        kind={result.kind}
        message={result.error}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }

  return <CareersBoard page={result.page} />;
}

function CareersBoard({ page }: { page: CareersPage }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [soonOnly, setSoonOnly] = useState(false);
  const [sort, setSort] = useState<JobSort>("newest");
  const rolesHeading = useRef<HTMLHeadingElement>(null);

  const openings = page.openings;
  const count = openings.length;

  const types = useMemo(
    () => [...new Set(openings.map((o) => o.employmentType).filter(Boolean))].sort(),
    [openings],
  );
  const anySoon = openings.some((o) => isClosingSoon(o.closesAt));

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = openings.filter(
      (o) =>
        (!q || `${o.jobTitle} ${o.summary ?? ""}`.toLowerCase().includes(q)) &&
        (!type || o.employmentType === type) &&
        (!soonOnly || isClosingSoon(o.closesAt)),
    );
    return sortJobs(matching, sort);
  }, [openings, query, type, soonOnly, sort]);

  const filtered = query.trim() !== "" || type !== "" || soonOnly;
  const clearFilters = () => {
    setQuery("");
    setType("");
    setSoonOnly(false);
  };

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    rolesHeading.current?.focus();
  };

  return (
    <main>
      <CareersHero page={page} compact={count < SEARCH_FROM} />

      {count >= SEARCH_FROM && (
        <div className="lp-container jb-search-wrap">
          <form className="jb-search cp-search" role="search" onSubmit={onSearch}>
            <label className="jb-field jb-field--text">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">Search roles at {page.businessName}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search roles at this company"
              />
            </label>
            <button type="submit" className="jb-btn jb-btn--primary">
              Search
            </button>
          </form>
        </div>
      )}

      <div className="lp-container cp-body">
        <section className="cp-roles" aria-labelledby="cp-roles-title">
          {count === 0 ? (
            <div className="jb-state">
              <span className="jb-state-icon">
                <Briefcase size={28} aria-hidden="true" />
              </span>
              <h2 id="cp-roles-title">No open roles right now</h2>
              <p>
                {`${page.businessName} isn’t hiring at the moment. This page updates as soon as a new role opens.`}
              </p>
              <div className="jb-state-actions">
                <a href={jobsHref} className="jb-btn jb-btn--primary jb-btn--sm">
                  Browse other jobs
                </a>
              </div>
            </div>
          ) : (
            <>
              <div className="cp-roles-head">
                <h2 id="cp-roles-title" ref={rolesHeading} tabIndex={-1}>
                  Open roles <span>· {filtered ? `${shown.length} of ${count}` : count}</span>
                </h2>
                {(types.length > 1 || anySoon || count > 1) && (
                  <div className="cp-tools">
                    {(types.length > 1 || anySoon) && (
                      <>
                        <button
                          type="button"
                          className="cp-chip"
                          aria-pressed={!type && !soonOnly}
                          onClick={() => {
                            setType("");
                            setSoonOnly(false);
                          }}
                        >
                          All
                        </button>
                        {types.length > 1 &&
                          types.map((t) => (
                            <button
                              key={t}
                              type="button"
                              className="cp-chip"
                              aria-pressed={type === t}
                              onClick={() => setType(type === t ? "" : t)}
                            >
                              {t}
                            </button>
                          ))}
                        {anySoon && (
                          <button
                            type="button"
                            className="cp-chip"
                            aria-pressed={soonOnly}
                            onClick={() => setSoonOnly(!soonOnly)}
                          >
                            Closing soon
                          </button>
                        )}
                      </>
                    )}
                    {count > 1 && (
                      <label className="cp-chip cp-sort">
                        Sort
                        <select value={sort} onChange={(e) => setSort(e.target.value as JobSort)}>
                          {SORT_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {shown.length === 0 ? (
                <div className="jb-state">
                  <span className="jb-state-icon">
                    <SearchX size={28} aria-hidden="true" />
                  </span>
                  <h2>No roles match</h2>
                  <p>Try a different search, or see every role {page.businessName} has open.</p>
                  <div className="jb-state-actions">
                    <button type="button" className="jb-btn jb-btn--navy jb-btn--sm" onClick={clearFilters}>
                      Show all roles
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="cp-list">
                  {shown.map((opening) => (
                    <JobCard key={opening.slug} job={opening} href={applyHref(opening.slug)} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {count > 0 && (
          <aside className="cp-side" aria-label="About applying">
            <div className="cp-card">
              <h2>How applying works</h2>
              <ol className="cp-steps">
                <li>
                  <div>
                    <strong>Pick a role</strong>
                    <p>Read the full description and what the team is looking for.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>Send a short application</strong>
                    <p>Your name, email and CV. No account or password.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>Hear back from the team</strong>
                    <p>The hiring team reviews it and contacts you directly.</p>
                  </div>
                </li>
              </ol>
            </div>
            <div className="cp-card cp-elsewhere">
              <div>
                <p>Not the right fit?</p>
                <p>See roles at other growing businesses.</p>
              </div>
              <a href={jobsHref}>
                All jobs
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}

function CareersHero({ page, compact }: { page: CareersPage; compact: boolean }) {
  const count = page.openings.length;

  return (
    <section className="cp-hero" data-compact={compact}>
      <div className="lp-container">
        <BusinessLogo
          className="cp-logo"
          name={page.businessName}
          slug={page.careersSlug}
          url={page.businessLogoUrl}
        />
        <div className="cp-hero-text">
          <h1>
            <span className="cp-kicker">Careers at</span> {page.businessName}
          </h1>
          <div className="cp-hero-meta">
            <span className="cp-count" data-none={count === 0}>
              {count === 0 ? "No open roles right now" : `${count} open ${count === 1 ? "role" : "roles"}`}
            </span>
            {count > 0 && <span className="cp-note">Apply in minutes. No account needed.</span>}
          </div>
        </div>
        <CopyLinkButton />
      </div>
    </section>
  );
}

/** Businesses share this page, and so do candidates: one click puts the link on the clipboard. */
function CopyLinkButton() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  const label = state === "copied" ? "Link copied" : state === "failed" ? "Couldn't copy" : "Copy link";

  return (
    <button type="button" className="cp-copy" onClick={copy}>
      {state === "copied" ? <Check size={18} aria-hidden="true" /> : <Link2 size={18} aria-hidden="true" />}
      <span className="cp-copy-text" aria-live="polite">
        {label}
      </span>
    </button>
  );
}

/** The page while it loads: the hero's shape and placeholder cards, never a bare screen. */
export function CareersLoading() {
  return (
    <main aria-busy="true">
      <section className="cp-hero" data-compact="true">
        <div className="lp-container">
          <span className="jb-logo cp-logo" aria-hidden="true" style={{ background: "rgba(255,255,255,0.14)" }} />
          <div className="cp-hero-skel" aria-hidden="true">
            <i style={{ width: 90, height: 12 }} />
            <i style={{ width: "min(520px, 80%)", height: 30 }} />
            <i style={{ width: 130, height: 26, borderRadius: 999 }} />
          </div>
        </div>
      </section>
      <div className="lp-container cp-body">
        <div className="cp-roles">
          <JobsSkeleton label="Loading open roles…" />
        </div>
      </div>
    </main>
  );
}

function CareersProblem({
  kind,
  message,
  onRetry,
}: {
  kind: "notFound" | "network";
  message: string;
  onRetry?: () => void;
}) {
  const notFound = kind === "notFound";

  return (
    <main>
      <div className="lp-container cp-body">
        <div className="cp-state-wrap">
          <div className="jb-state" role={notFound ? undefined : "alert"}>
            <span className="jb-state-icon" data-tone={notFound ? undefined : "warn"}>
              {notFound ? <SearchX size={28} aria-hidden="true" /> : <TriangleAlert size={28} aria-hidden="true" />}
            </span>
            <h1 className="cp-state-title">
              {notFound ? "We couldn’t find this careers page" : "We couldn’t load the open roles"}
            </h1>
            <p>{message}</p>
            <div className="jb-state-actions">
              {!notFound && onRetry && (
                <button type="button" className="jb-btn jb-btn--primary jb-btn--sm" onClick={onRetry}>
                  <RefreshCw size={16} aria-hidden="true" />
                  Try again
                </button>
              )}
              <a href={jobsHref} className={`jb-btn jb-btn--sm ${notFound ? "jb-btn--primary" : "jb-btn--line"}`}>
                Browse all jobs
                {notFound && <ArrowRight size={16} aria-hidden="true" />}
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
