"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Briefcase,
  Clock,
  RefreshCw,
  Search,
  SearchX,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";

import DemoLink from "@/components/landing/DemoLink";
import PortalLink from "@/components/landing/PortalLink";
import { JobGridCard } from "@/components/jobs/JobCard";
import { JobsSkeleton } from "@/components/Loading";
import { Pager } from "@/components/jobs/Pager";
import {
  CAREERS_PARAM,
  CLOSING_SOON_DAYS,
  CareersError,
  EMPTY_FILTERS,
  JobFilters,
  JobQuery,
  JobSort,
  JobsPage,
  ListingFacetGroup,
  ROLE_PARAM,
  SORT_OPTIONS,
  SOURCE_PARAM,
  experienceLabel,
  fetchJobs,
  parseSort,
} from "@/lib/careers";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Apply link tagged so the application is recorded as coming from this portal's jobs board. */
const applyHref = (slug: string) =>
  `${basePath}/apply/?${ROLE_PARAM}=${encodeURIComponent(slug)}&${SOURCE_PARAM}=portal`;

const careersHref = (careersSlug: string) =>
  `${basePath}/careers/?${CAREERS_PARAM}=${encodeURIComponent(careersSlug)}`;

type StringFilter = "query" | "experience" | "employmentType" | "business";

/** How long typing settles before the board asks the server for a page. */
const TYPING_SETTLES_MS = 300;

/**
 * The all-businesses jobs board. Filters, sort and page number live in the query string (`q`,
 * `exp`, `type`, `b`, `soon`, `sort`, `page`) so a filtered view can be shared, and they travel to
 * the server with every request: the board holds one page of roles, so searching, filtering,
 * ordering and counting are the server's to do.
 */
export default function JobsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters: JobFilters = {
    query: searchParams.get("q") ?? "",
    experience: searchParams.get("exp") ?? "",
    employmentType: searchParams.get("type") ?? "",
    business: searchParams.get("b") ?? "",
    closingSoon: searchParams.get("soon") === "1",
  };
  const sort = parseSort(searchParams.get("sort"));
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  // Typing changes the address bar on every keystroke; it changes what we ask the server for only
  // once the typing stops, so a slow search does not send a request per letter.
  const [typed, setTyped] = useState(filters.query);
  useEffect(() => {
    if (typed === filters.query) return;
    const timer = setTimeout(() => setTyped(filters.query), TYPING_SETTLES_MS);
    return () => clearTimeout(timer);
  }, [filters.query, typed]);

  const [data, setData] = useState<JobsPage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const results = useRef<HTMLElement>(null);

  // What this render would ask the server for, and a key that changes only when the asking does.
  const query: JobQuery = { ...filters, query: typed, sort, page };
  const asked = useRef(query);
  asked.current = query;
  const request = JSON.stringify([query, attempt]);

  useEffect(() => {
    let active = true;

    setBusy(true);
    fetchJobs(asked.current)
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof CareersError ? err.message : "We could not load the job listings.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [request]);

  const navigate = (next: JobFilters, nextSort: JobSort = sort, nextPage = 1) => {
    const params = new URLSearchParams();
    if (next.query) params.set("q", next.query);
    if (next.experience) params.set("exp", next.experience);
    if (next.employmentType) params.set("type", next.employmentType);
    if (next.business) params.set("b", next.business);
    if (next.closingSoon) params.set("soon", "1");
    if (nextSort !== "newest") params.set("sort", nextSort);
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Changing what is being looked for starts again at page one: page four of one search is not a
  // page of the next one.
  const setFilter = (key: StringFilter, value: string) => navigate({ ...filters, [key]: value });
  const clearFilters = () => navigate(EMPTY_FILTERS);

  const goToPage = (next: number) => {
    navigate(filters, sort, next);
    results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const jobs = data?.jobs ?? [];
  const total = data?.totalCount ?? 0;
  const facets = data?.facets;
  const nothingOpenAtAll = (data?.totalOpenCount ?? 0) === 0;

  const businessName = (slug: string) =>
    facets?.businesses.options.find((b) => b.value === slug)?.label ?? slug;

  const chips: { key: string; label: string; remove: () => void }[] = [];
  if (filters.query) chips.push({ key: "q", label: `“${filters.query}”`, remove: () => setFilter("query", "") });
  if (filters.employmentType)
    chips.push({ key: "type", label: filters.employmentType, remove: () => setFilter("employmentType", "") });
  if (filters.experience)
    chips.push({
      key: "exp",
      label: experienceLabel(filters.experience) ?? filters.experience,
      remove: () => setFilter("experience", ""),
    });
  if (filters.business)
    chips.push({ key: "b", label: businessName(filters.business), remove: () => setFilter("business", "") });
  if (filters.closingSoon)
    chips.push({ key: "soon", label: "Closing soon", remove: () => navigate({ ...filters, closingSoon: false }) });
  const panelFilterCount = chips.filter((c) => c.key !== "q").length;

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setFiltersOpen(false);
    results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // The skeleton is for the first load only. Later requests keep the page that is on screen and
  // dim it, so changing a filter does not blank the board and throw the scroll position away.
  const firstLoad = busy && !data && !error;

  return (
    <main>
      <JobsHero />

      <div className="lp-container jb-search-wrap">
        <form role="search" aria-label="Search jobs" className="jb-search" onSubmit={submitSearch}>
          <label className="jb-field jb-field--text">
            <Search size={20} aria-hidden="true" />
            <span className="sr-only">Search jobs</span>
            <input
              type="search"
              placeholder="Job title or company"
              value={filters.query}
              onChange={(e) => setFilter("query", e.target.value)}
            />
          </label>
          <label className="jb-field jb-field--select">
            <BarChart3 size={18} aria-hidden="true" />
            <span className="sr-only">Experience</span>
            <select value={filters.experience} onChange={(e) => setFilter("experience", e.target.value)}>
              <option value="">Any experience</option>
              {(facets?.experienceLevels.options ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {experienceLabel(o.value) ?? o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="jb-field jb-field--select">
            <Briefcase size={18} aria-hidden="true" />
            <span className="sr-only">Job type</span>
            <select value={filters.employmentType} onChange={(e) => setFilter("employmentType", e.target.value)}>
              <option value="">Any job type</option>
              {(facets?.employmentTypes.options ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="jb-btn jb-btn--line jb-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="jb-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filters &amp; sort
            {panelFilterCount > 0 && <span className="jb-count-badge">{panelFilterCount}</span>}
          </button>
          <button type="submit" className="jb-btn jb-btn--primary">
            <Search size={18} aria-hidden="true" />
            Search jobs
          </button>
        </form>
      </div>

      <div className="lp-container jb-body">
        {firstLoad && <JobsSkeleton />}

        {!firstLoad && error && (
          <div className="jb-state" role="alert">
            <span className="jb-state-icon" data-tone="warn">
              <TriangleAlert size={30} aria-hidden="true" />
            </span>
            <h2>We couldn’t load the jobs</h2>
            <p>{error}</p>
            <div className="jb-state-actions">
              <button
                type="button"
                className="jb-btn jb-btn--navy jb-btn--sm"
                onClick={() => {
                  setError("");
                  setAttempt((n) => n + 1);
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {!firstLoad && !error && data && (
          <div className="jb-layout">
            <aside id="jb-filters" className="jb-filters" aria-label="Filters & sort" data-open={filtersOpen}>
              <div className="jb-filters-head">
                <strong>
                  <SlidersHorizontal size={18} aria-hidden="true" />
                  Filters &amp; sort
                </strong>
                {panelFilterCount > 0 && (
                  <button
                    type="button"
                    className="jb-link"
                    onClick={() => navigate({ ...EMPTY_FILTERS, query: filters.query })}
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Order sits with the filters rather than over the grid: both change what the
                  server is asked for, and on a phone that puts every such control in one place. */}
              {data.totalOpenCount > 1 && (
                <label className="jb-sort">
                  <span>Sort by</span>
                  <select value={sort} onChange={(e) => navigate(filters, parseSort(e.target.value))}>
                    {SORT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <FilterGroup
                legend="Job type"
                name="type"
                value={filters.employmentType}
                onChange={(v) => setFilter("employmentType", v)}
                allLabel="All types"
                group={data.facets.employmentTypes}
              />
              <FilterGroup
                legend="Experience"
                name="exp"
                value={filters.experience}
                onChange={(v) => setFilter("experience", v)}
                allLabel="Any level"
                group={data.facets.experienceLevels}
                label={(value, fallback) => experienceLabel(value) ?? fallback}
              />
              <FilterGroup
                legend="Business"
                name="biz"
                value={filters.business}
                onChange={(v) => setFilter("business", v)}
                allLabel="All businesses"
                group={data.facets.businesses}
              />

              <label className="jb-soon-toggle">
                <input
                  type="checkbox"
                  checked={filters.closingSoon}
                  onChange={(e) => navigate({ ...filters, closingSoon: e.target.checked })}
                />
                <span>Closing within {CLOSING_SOON_DAYS} days</span>
                <Clock size={18} aria-hidden="true" />
              </label>

              <button
                type="button"
                className="jb-btn jb-btn--primary jb-btn--sm jb-filters-done"
                onClick={() => {
                  setFiltersOpen(false);
                  results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                Show {total} {total === 1 ? "role" : "roles"}
              </button>
            </aside>

            <section ref={results} className="jb-results" aria-label="Results" aria-busy={busy}>
              {/* The pager below the grid gives the count in print; this is the same sentence
                  for a screen reader, which otherwise hears nothing when a filter changes. */}
              <p className="sr-only" aria-live="polite">
                {total} open {total === 1 ? "role" : "roles"}
                {total > 0 &&
                  ` at ${data.businessCount} ${data.businessCount === 1 ? "business" : "businesses"}`}
              </p>

              {/* Only drawn when something is filtered: an empty row would leave a gap above the
                  grid, since the results column spaces its children apart. */}
              {chips.length > 0 && (
                <div className="jb-chips">
                  {chips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      className="jb-chip"
                      aria-label={`Remove filter: ${chip.label}`}
                      onClick={chip.remove}
                    >
                      <span>{chip.label}</span>
                      <X size={14} aria-hidden="true" />
                    </button>
                  ))}
                  {chips.length > 1 && (
                    <button type="button" className="jb-clear" onClick={clearFilters}>
                      Clear all
                    </button>
                  )}
                </div>
              )}

              {total === 0 ? (
                <div className="jb-state">
                  <span className="jb-state-icon">
                    <SearchX size={30} aria-hidden="true" />
                  </span>
                  {nothingOpenAtAll ? (
                    <>
                      <h2>No open roles right now</h2>
                      <p>New roles are added as businesses on Brand B HR start hiring. Check back soon.</p>
                    </>
                  ) : (
                    <>
                      <h2>No roles match these filters</h2>
                      <p>Try removing a filter or searching for a broader job title.</p>
                      <div className="jb-state-actions">
                        <button type="button" className="jb-btn jb-btn--primary jb-btn--sm" onClick={clearFilters}>
                          Clear all filters
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <ul className="jb-grid" data-busy={busy}>
                    {jobs.map((job) => (
                      <JobGridCard
                        key={job.slug}
                        job={job}
                        href={applyHref(job.slug)}
                        business={{
                          name: job.businessName,
                          slug: job.careersSlug,
                          logoUrl: job.businessLogoUrl,
                          careersHref: careersHref(job.careersSlug),
                        }}
                      />
                    ))}
                  </ul>
                  <Pager
                    page={data.page}
                    totalPages={data.totalPages}
                    totalCount={total}
                    pageSize={data.pageSize}
                    onGo={goToPage}
                    noun="role"
                  />
                </>
              )}
            </section>
          </div>
        )}

        <section className="jb-cta" aria-labelledby="jb-cta-title">
          <div>
            <p className="lp-eyebrow">For employers</p>
            <h2 id="jb-cta-title">Hiring? List your roles here for free.</h2>
            <p>Every role you publish in Brand B HR Recruitment shows up on this board and on your own careers page.</p>
          </div>
          <div className="lp-actions">
            <PortalLink className="lp-btn jb-btn--primary">Get started free</PortalLink>
            <DemoLink className="lp-btn lp-btn--outline" showIcon={false} />
          </div>
        </section>
      </div>
    </main>
  );
}

/** The navy header band. Also the Suspense fallback's top half, so the page never flashes bare. */
export function JobsHero() {
  return (
    <section className="jb-hero">
      <div className="lp-container">
        <h1>
          Find your next role at a <em>growing business</em>
        </h1>
        <p>Apply in minutes. No account needed.</p>
      </div>
    </section>
  );
}

function FilterGroup({
  legend,
  name,
  value,
  onChange,
  allLabel,
  group,
  label = (_value, fallback) => fallback,
}: {
  legend: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  group: ListingFacetGroup;
  label?: (value: string, fallback: string) => string;
}) {
  // An option nothing matches is still offered when it is the one chosen, so it can be seen and undone.
  const shown = group.options.filter((o) => o.count > 0 || o.value === value);
  if (shown.length === 0) return null;

  return (
    <fieldset className="jb-group">
      <legend>{legend}</legend>
      {[{ value: "", label: allLabel, count: group.allCount }, ...shown].map((o) => (
        <label key={o.value || "all"} className="jb-opt" data-empty={o.count === 0}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.value ? label(o.value, o.label) : o.label}</span>
          <span className="jb-num">{o.count}</span>
        </label>
      ))}
    </fieldset>
  );
}
