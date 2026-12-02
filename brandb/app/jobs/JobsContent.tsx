"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CalendarDays,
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
import {
  CAREERS_PARAM,
  CLOSING_SOON_DAYS,
  CareersError,
  EMPTY_FILTERS,
  EXPERIENCE_OPTIONS,
  JobFilters,
  JobListing,
  JobSort,
  ROLE_PARAM,
  SORT_OPTIONS,
  SOURCE_PARAM,
  closingLabel,
  experienceLabel,
  fetchJobs,
  filterJobs,
  groupByBusiness,
  isClosingSoon,
  isNewRole,
  parseSort,
  postedLabel,
  sortJobs,
} from "@/lib/careers";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Apply link tagged so the application is recorded as coming from this portal's jobs board. */
const applyHref = (slug: string) =>
  `${basePath}/apply/?${ROLE_PARAM}=${encodeURIComponent(slug)}&${SOURCE_PARAM}=portal`;

const careersHref = (careersSlug: string) =>
  `${basePath}/careers/?${CAREERS_PARAM}=${encodeURIComponent(careersSlug)}`;

type StringFilter = "query" | "experience" | "employmentType" | "business";

/**
 * The all-businesses jobs board. Filters and sort live in the query string (`q`, `exp`, `type`,
 * `b`, `soon`, `sort`) so a filtered view can be shared.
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

  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const results = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;

    fetchJobs()
      .then((result) => {
        if (active) setJobs(result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof CareersError ? err.message : "We could not load the job listings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  const navigate = (next: JobFilters, nextSort: JobSort = sort) => {
    const params = new URLSearchParams();
    if (next.query) params.set("q", next.query);
    if (next.experience) params.set("exp", next.experience);
    if (next.employmentType) params.set("type", next.employmentType);
    if (next.business) params.set("b", next.business);
    if (next.closingSoon) params.set("soon", "1");
    if (nextSort !== "newest") params.set("sort", nextSort);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const setFilter = (key: StringFilter, value: string) => navigate({ ...filters, [key]: value });
  const clearFilters = () => navigate(EMPTY_FILTERS);

  const businesses = useMemo(() => groupByBusiness(jobs), [jobs]);
  const employmentTypes = useMemo(
    () => [...new Set(jobs.map((j) => j.employmentType))].sort(),
    [jobs],
  );

  /** How many roles a filter option would show, given every other filter as it is now. */
  const countWith = (key: StringFilter, value: string) =>
    filterJobs(jobs, { ...filters, [key]: value }).length;

  const groups = groupByBusiness(filterJobs(jobs, filters)).map((g) => ({
    ...g,
    jobs: sortJobs(g.jobs, sort),
  }));
  const total = groups.reduce((n, g) => n + g.jobs.length, 0);

  const businessName = (slug: string) =>
    businesses.find((b) => b.careersSlug === slug)?.businessName ?? slug;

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
              {EXPERIENCE_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {experienceLabel(o)}
                </option>
              ))}
            </select>
          </label>
          <label className="jb-field jb-field--select">
            <Briefcase size={18} aria-hidden="true" />
            <span className="sr-only">Job type</span>
            <select value={filters.employmentType} onChange={(e) => setFilter("employmentType", e.target.value)}>
              <option value="">Any job type</option>
              {employmentTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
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
            Filters
            {panelFilterCount > 0 && <span className="jb-count-badge">{panelFilterCount}</span>}
          </button>
          <button type="submit" className="jb-btn jb-btn--primary">
            <Search size={18} aria-hidden="true" />
            Search jobs
          </button>
        </form>
      </div>

      <div className="lp-container jb-body">
        {loading && <JobsSkeleton />}

        {!loading && error && (
          <div className="jb-state" role="alert">
            <span className="jb-state-icon" data-tone="warn">
              <TriangleAlert size={30} aria-hidden="true" />
            </span>
            <h2>We couldn’t load the jobs</h2>
            <p>{error}</p>
            <div className="jb-state-actions">
              <button type="button" className="jb-btn jb-btn--navy jb-btn--sm" onClick={() => {
                  setError("");
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}>
                <RefreshCw size={16} aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {!loading && !error && (
          <div className="jb-layout">
            <aside id="jb-filters" className="jb-filters" aria-label="Filters" data-open={filtersOpen}>
              <div className="jb-filters-head">
                <strong>
                  <SlidersHorizontal size={18} aria-hidden="true" />
                  Filters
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

              <FilterGroup
                legend="Job type"
                name="type"
                value={filters.employmentType}
                onChange={(v) => setFilter("employmentType", v)}
                allLabel="All types"
                allCount={countWith("employmentType", "")}
                options={employmentTypes.map((t) => ({ value: t, label: t, count: countWith("employmentType", t) }))}
              />
              <FilterGroup
                legend="Experience"
                name="exp"
                value={filters.experience}
                onChange={(v) => setFilter("experience", v)}
                allLabel="Any level"
                allCount={countWith("experience", "")}
                options={EXPERIENCE_OPTIONS.map((o) => ({
                  value: o,
                  label: experienceLabel(o) ?? o,
                  count: countWith("experience", o),
                }))}
              />
              <FilterGroup
                legend="Business"
                name="biz"
                value={filters.business}
                onChange={(v) => setFilter("business", v)}
                allLabel="All businesses"
                allCount={countWith("business", "")}
                options={businesses.map((b) => ({
                  value: b.careersSlug,
                  label: b.businessName,
                  count: countWith("business", b.careersSlug),
                }))}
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

            <section ref={results} className="jb-results" aria-label="Results">
              <div className="jb-results-head">
                <p className="jb-total" aria-live="polite">
                  <strong>
                    {total} open {total === 1 ? "role" : "roles"}
                  </strong>
                  {total > 0 && ` at ${groups.length} ${groups.length === 1 ? "business" : "businesses"}`}
                </p>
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
                {total > 1 && (
                  <label className="jb-sort">
                    Sort by
                    <select value={sort} onChange={(e) => navigate(filters, parseSort(e.target.value))}>
                      {SORT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {total === 0 ? (
                <div className="jb-state">
                  <span className="jb-state-icon">
                    <SearchX size={30} aria-hidden="true" />
                  </span>
                  {jobs.length === 0 ? (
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
                groups.map((group) => (
                  <article key={group.careersSlug} className="jb-biz" aria-labelledby={`biz-${group.careersSlug}`}>
                    <header className="jb-biz-head">
                      <BusinessLogo name={group.businessName} slug={group.careersSlug} url={group.businessLogoUrl} />
                      <div>
                        <h2 id={`biz-${group.careersSlug}`}>{group.businessName}</h2>
                        <p>
                          {group.jobs.length} open {group.jobs.length === 1 ? "role" : "roles"}
                        </p>
                      </div>
                      <a className="jb-biz-link" href={careersHref(group.careersSlug)}>
                        Careers page<span className="sr-only"> for {group.businessName}</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </a>
                    </header>
                    <ul className="jb-jobs">
                      {group.jobs.map((job) => (
                        <JobCard key={job.slug} job={job} />
                      ))}
                    </ul>
                  </article>
                ))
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
        <span className="lp-pill">
          <i aria-hidden="true" />
          Careers on Brand B HR
        </span>
        <h1>
          Find your next role at a <em>growing business</em>
        </h1>
        <p>Open roles from companies that run their HR on Brand B HR. Pick one and apply in minutes, no account needed.</p>
      </div>
    </section>
  );
}

export function JobsSkeleton() {
  return (
    <div className="jb-skeletons" role="status">
      <span className="sr-only">Loading jobs…</span>
      {[0, 1, 2].map((n) => (
        <div key={n} className="jb-skel" aria-hidden="true">
          <i style={{ width: "40%" }} />
          <i style={{ width: "65%", height: 16 }} />
          <i style={{ width: "90%" }} />
        </div>
      ))}
    </div>
  );
}

function JobCard({ job }: { job: JobListing }) {
  const experience = experienceLabel(job.experienceLevel);
  const closing = closingLabel(job.closesAt);
  const posted = postedLabel(job.publishedAt);
  const href = applyHref(job.slug);

  return (
    <li className="jb-job">
      <div className="jb-job-main">
        <div className="jb-job-title">
          <h3>
            <a href={href}>{job.jobTitle}</a>
          </h3>
          {isClosingSoon(job.closesAt) && (
            <span className="jb-badge jb-badge--soon">
              <Clock size={12} aria-hidden="true" />
              Closing soon
            </span>
          )}
          {isNewRole(job.publishedAt) && <span className="jb-badge jb-badge--new">New</span>}
        </div>
        <div className="jb-meta">
          <span>
            <Briefcase size={15} aria-hidden="true" />
            {job.employmentType}
          </span>
          {experience && (
            <span>
              <BarChart3 size={15} aria-hidden="true" />
              {experience}
            </span>
          )}
          {closing && (
            <span>
              <CalendarDays size={15} aria-hidden="true" />
              {closing}
            </span>
          )}
        </div>
        {job.summary && <p className="jb-summary">{job.summary}</p>}
      </div>
      <div className="jb-job-side">
        <a href={href} className="jb-btn jb-btn--primary">
          View &amp; apply<span className="sr-only">: {job.jobTitle}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </a>
        {posted && <span className="jb-posted">{posted}</span>}
      </div>
    </li>
  );
}

/** The business's logo, or its initials when it has none or the image fails to load. */
function BusinessLogo({ name, slug, url }: { name: string; slug: string; url: string | null }) {
  const [failed, setFailed] = useState(false);
  const tone = [...slug].reduce((n, c) => n + c.charCodeAt(0), 0) % 3;
  const initials =
    name
      .split(/\s+/)
      .filter((w) => /^[A-Za-z0-9]/.test(w))
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?";

  return (
    <span className="jb-logo" data-tone={tone} aria-hidden="true">
      {url && !failed ? (
        // Plain img: logo hosts are unknown at build time and optimisation is off.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" onError={() => setFailed(true)} />
      ) : (
        initials
      )}
    </span>
  );
}

function FilterGroup({
  legend,
  name,
  value,
  onChange,
  allLabel,
  allCount,
  options,
}: {
  legend: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  allCount: number;
  options: { value: string; label: string; count: number }[];
}) {
  // An option nothing matches is still offered when it is the one chosen, so it can be seen and undone.
  const shown = options.filter((o) => o.count > 0 || o.value === value);

  return (
    <fieldset className="jb-group">
      <legend>{legend}</legend>
      {[{ value: "", label: allLabel, count: allCount }, ...shown].map((o) => (
        <label key={o.value || "all"} className="jb-opt" data-empty={o.count === 0}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
          <span className="jb-num">{o.count}</span>
        </label>
      ))}
    </fieldset>
  );
}
