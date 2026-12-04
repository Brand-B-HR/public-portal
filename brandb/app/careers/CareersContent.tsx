"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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

import { BusinessLogo, JobGridCard } from "@/components/jobs/JobCard";
import { JobsSkeleton } from "@/components/Loading";
import { Pager } from "@/components/jobs/Pager";
import {
  CAREERS_PARAM,
  CareersError,
  CareersPage,
  EMPTY_FILTERS,
  JobSort,
  ROLE_PARAM,
  SORT_OPTIONS,
  fetchCareersPage,
  parseSort,
} from "@/lib/careers";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The apply page for a role, built the same way the API builds the links it hands out. */
const applyHref = (slug: string) =>
  `${basePath}/apply/?${ROLE_PARAM}=${encodeURIComponent(slug)}`;

export const jobsHref = `${basePath}/jobs/`;

/** Below this many roles a search box is more clutter than help. */
const SEARCH_FROM = 4;

const MISSING_EMPLOYER = "This link is missing the employer it belongs to.";

/** How long typing settles before the page asks the server for a new page of roles. */
const TYPING_SETTLES_MS = 300;

type Result =
  | { key: string; page: CareersPage }
  | { key: string; error: string; kind: "notFound" | "network" };

/** What the visitor has asked this page for: the search, the chips, the order and the page. */
interface View {
  query: string;
  type: string;
  soonOnly: boolean;
  sort: JobSort;
  page: number;
}

/** A careers page opens on what is closing soonest, which is what a candidate needs to see first. */
const FIRST_SORT: JobSort = "closing";

/**
 * A business's careers page: its logo and name, its open roles, and how applying works. The
 * employer is the `c` query parameter (see page.tsx for why it is not a path), and what the
 * visitor asked for sits beside it (`q`, `type`, `soon`, `sort`, `page`) so that a filtered page
 * of roles is a link an employer can paste into a post and a candidate can send on.
 */
export default function CareersContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const careersSlug = searchParams.get(CAREERS_PARAM) ?? "";

  const view: View = {
    query: searchParams.get("q") ?? "",
    type: searchParams.get("type") ?? "",
    soonOnly: searchParams.get("soon") === "1",
    sort: parseSort(searchParams.get("sort"), FIRST_SORT),
    page: Math.max(1, Number(searchParams.get("page")) || 1),
  };

  /** Writes a view into the address bar; the employer stays, everything unasked for drops out. */
  const navigate = (next: View) => {
    const params = new URLSearchParams();
    params.set(CAREERS_PARAM, careersSlug);
    if (next.query) params.set("q", next.query);
    if (next.type) params.set("type", next.type);
    if (next.soonOnly) params.set("soon", "1");
    if (next.sort !== FIRST_SORT) params.set("sort", next.sort);
    if (next.page > 1) params.set("page", String(next.page));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Each load is keyed by the employer, what was asked for and the retry count, so "loading" is
  // simply "no result for this key yet" and nothing has to be reset synchronously when any change.
  const [attempt, setAttempt] = useState(0);

  // Typing changes the address bar on every keystroke; it changes what we ask the server for only
  // once the typing stops, so a search does not send one request per letter.
  const [typed, setTyped] = useState(view.query);
  useEffect(() => {
    if (typed === view.query) return;
    const timer = setTimeout(() => setTyped(view.query), TYPING_SETTLES_MS);
    return () => clearTimeout(timer);
  }, [view.query, typed]);

  const key = `${careersSlug}#${attempt}#${JSON.stringify({ ...view, query: typed })}`;
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!careersSlug) return;
    let active = true;

    setBusy(true);
    fetchCareersPage(careersSlug, {
      ...EMPTY_FILTERS,
      query: typed,
      employmentType: view.type,
      closingSoon: view.soonOnly,
      sort: view.sort,
      page: view.page,
    })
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
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [careersSlug, key]);

  // The last page that loaded stays on screen while the next one is fetched, so narrowing a search
  // dims the roles rather than blanking the page and throwing the scroll position away.
  const page = result && "page" in result ? result.page : null;

  useEffect(() => {
    if (page) document.title = `Careers at ${page.businessName} | Brand B HR`;
  }, [page]);

  if (!careersSlug) {
    return <CareersProblem kind="notFound" message={MISSING_EMPLOYER} />;
  }

  if (result?.key === key && "error" in result) {
    return (
      <CareersProblem
        kind={result.kind}
        message={result.error}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }

  if (!page) return <CareersLoading />;

  return <CareersBoard page={page} view={view} onView={navigate} busy={busy} />;
}

function CareersBoard({
  page,
  view,
  onView,
  busy,
}: {
  page: CareersPage;
  view: View;
  onView: (view: View) => void;
  busy: boolean;
}) {
  const rolesHeading = useRef<HTMLHeadingElement>(null);

  const openings = page.openings;
  // Everything this employer has open, whatever the search left: what the page is "about".
  const count = page.totalOpenCount;
  const matching = page.totalCount;

  const types = page.facets.employmentTypes.options;
  const anySoon = page.facets.closingSoonCount > 0;

  // Any change to what is being looked for starts again at page one: page three of one search is
  // not a page of the next one.
  const ask = (changed: Partial<View>) => onView({ ...view, page: 1, ...changed });

  const { query, type, soonOnly, sort } = view;
  const filtered = query.trim() !== "" || type !== "" || soonOnly;
  const clearFilters = () => ask({ query: "", type: "", soonOnly: false });

  const goToPage = (next: number) => {
    onView({ ...view, page: next });
    rolesHeading.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
                onChange={(e) => ask({ query: e.target.value })}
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
                  Open roles <span>· {filtered ? `${matching} of ${count}` : count}</span>
                </h2>
                {(types.length > 1 || anySoon || count > 1) && (
                  <div className="cp-tools">
                    {(types.length > 1 || anySoon) && (
                      <>
                        <button
                          type="button"
                          className="cp-chip"
                          aria-pressed={!type && !soonOnly}
                          onClick={() => ask({ type: "", soonOnly: false })}
                        >
                          All
                        </button>
                        {types.length > 1 &&
                          types.map((t) => (
                            <button
                              key={t.value}
                              type="button"
                              className="cp-chip"
                              aria-pressed={type === t.value}
                              onClick={() => ask({ type: type === t.value ? "" : t.value })}
                            >
                              {t.label}
                            </button>
                          ))}
                        {anySoon && (
                          <button
                            type="button"
                            className="cp-chip"
                            aria-pressed={soonOnly}
                            onClick={() => ask({ soonOnly: !soonOnly })}
                          >
                            Closing soon
                          </button>
                        )}
                      </>
                    )}
                    {count > 1 && (
                      <label className="cp-chip cp-sort">
                        Sort
                        <select value={sort} onChange={(e) => ask({ sort: e.target.value as JobSort })}>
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

              {openings.length === 0 ? (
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
                <>
                  <ul className="jb-grid" data-busy={busy}>
                    {openings.map((opening) => (
                      <JobGridCard key={opening.slug} job={opening} href={applyHref(opening.slug)} />
                    ))}
                  </ul>
                  <Pager
                    page={page.page}
                    totalPages={page.totalPages}
                    totalCount={matching}
                    pageSize={page.pageSize}
                    onGo={goToPage}
                    noun="role"
                  />
                </>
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
  const count = page.totalOpenCount;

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
