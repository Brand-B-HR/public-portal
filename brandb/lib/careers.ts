/**
 * The careers and apply pages talk to one API, anonymously, from the browser.
 *
 * This site is a static export, so there is no server here to proxy through: every request below
 * is made by the visitor's own browser against the HR API, which is why those endpoints are
 * CORS-enabled and rate-limited per IP on the API side rather than trusting anything sent from
 * here. Nothing in this file holds a secret, and nothing it sends is privileged.
 */

/** The query parameters the API's generated links use. Spelled once, read in both pages. */
export const ROLE_PARAM = "role";
export const CAREERS_PARAM = "c";
export const REFERRER_PARAM = "ref";
/** Which channel the candidate arrived through (portal, share, ...). Sent with the application. */
export const SOURCE_PARAM = "src";

export interface CareersOpening {
  slug: string;
  jobTitle: string;
  employmentType: string;
  experienceLevel: string | null;
  summary: string | null;
  closesAt: string | null;
  publishedAt: string | null;
}

export interface CareersPage {
  businessName: string;
  businessLogoUrl: string | null;
  careersSlug: string;
  /** One page of this employer's open roles. */
  openings: CareersOpening[];
  /** Roles matching the search and filters, across every page. */
  totalCount: number;
  /** Roles this employer has open in total, whatever was filtered out. */
  totalOpenCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: ListingFacets;
}

export interface PublicPosting {
  slug: string;
  jobTitle: string;
  businessName: string;
  businessLogoUrl: string | null;
  description: string | null;
  employmentType: string;
  experienceLevel: string | null;
  minEducationLevel: string | null;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  closesAt: string | null;

  /**
   * A signed token issued with this form, sent back untouched when the application is submitted.
   * It names the role and the moment the form was served, so the server can refuse a submission
   * for a different role or one faster than a person could type. Carries no secret.
   */
  formToken: string | null;

  /** Cloudflare's site key when a challenge is configured; null — the usual case — means none. */
  captchaSiteKey: string | null;
}

export interface SubmitResult {
  reference: string;
  message: string;
}

/**
 * Why a request did not return what was asked for, in a form the pages can act on.
 *
 * "gone" is kept apart from "notFound" deliberately. A candidate who followed a real link to a
 * filled role has not made a mistake and should not be told the page does not exist — they should
 * be told the role closed.
 */
export type FailureKind = "notFound" | "gone" | "duplicate" | "invalid" | "network";

export class CareersError extends Error {
  constructor(
    readonly kind: FailureKind,
    message: string,
  ) {
    super(message);
    this.name = "CareersError";
  }
}

// Read per call rather than captured at import. The value is injected at build time for the
// deployed site, but reading it lazily also lets a test set it before exercising the client
// instead of the module freezing an empty string the moment it is first imported.
const apiBaseUrl = (): string =>
  (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");

/** Whether the site has been given an API to talk to at all. */
export const isConfigured = (): boolean => apiBaseUrl().length > 0;

/**
 * Reads the message the API sent, falling back to a given default.
 *
 * The API writes these for the candidate to read — "That email address doesn't look right", "You
 * have already applied for this role" — so showing its words is better than inventing our own.
 */
const messageFrom = async (response: Response, fallback: string): Promise<string> => {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body?.message === "string" && body.message.length > 0 ? body.message : fallback;
  } catch {
    return fallback;
  }
};

const failureFor = async (response: Response): Promise<CareersError> => {
  if (response.status === 404) {
    return new CareersError("notFound", await messageFrom(response, "We couldn't find that."));
  }

  if (response.status === 410) {
    return new CareersError(
      "gone",
      await messageFrom(response, "This role is no longer accepting applications."),
    );
  }

  if (response.status === 409) {
    return new CareersError(
      "duplicate",
      await messageFrom(response, "You have already applied for this role."),
    );
  }

  if (response.status === 400) {
    return new CareersError("invalid", await messageFrom(response, "Please check the form and try again."));
  }

  // Includes 429 from the API's rate limiter, which from a candidate's point of view is the same
  // kind of problem as a network failure: nothing they filled in is wrong, and trying again works.
  return new CareersError(
    "network",
    "Something went wrong at our end. Please try again in a moment.",
  );
};

const unconfigured = () =>
  new CareersError("network", "This careers site is not finished being set up yet.");

/**
 * One page of a business's careers page, by the slug in the link. Like the jobs board, the search,
 * the filters and the order are the server's to apply, so they travel with the request.
 */
export const fetchCareersPage = async (careersSlug: string, query: JobQuery): Promise<CareersPage> => {
  if (!isConfigured()) throw unconfigured();

  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl()}/api/public/careers/${encodeURIComponent(careersSlug)}?${listingParams(query)}`,
    );
  } catch {
    throw new CareersError("network", "We couldn't reach the job listings. Please try again.");
  }

  if (!response.ok) throw await failureFor(response);

  const body = (await response.json()) as Partial<CareersPage>;
  const openings = Array.isArray(body.openings) ? body.openings : [];

  return {
    businessName: body.businessName ?? "",
    businessLogoUrl: body.businessLogoUrl ?? null,
    careersSlug: body.careersSlug ?? careersSlug,
    openings,
    ...pagingFrom(body, openings.length),
    totalOpenCount:
      typeof body.totalOpenCount === "number" ? body.totalOpenCount : openings.length,
    facets: facetsFrom(body.facets),
  };
};

/** One role, by the slug in an apply link. */
export const fetchPosting = async (slug: string): Promise<PublicPosting> => {
  if (!isConfigured()) throw unconfigured();

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/public/postings/${encodeURIComponent(slug)}`);
  } catch {
    throw new CareersError("network", "We couldn't reach this job opening. Please try again.");
  }

  if (!response.ok) throw await failureFor(response);

  return (await response.json()) as PublicPosting;
};

export interface ApplicationInput {
  fullName: string;
  email: string;
  phone: string;
  cv: File;
  consentGiven: boolean;
  /** From the link, when the candidate arrived through a referral. */
  referredByEmployeeId: string | null;

  /** The channel from the link's `src` parameter, when there was one. */
  source?: string | null;

  /** The token the form was served with, passed back exactly as it was given. */
  formToken: string | null;

  /**
   * The hidden field. Always empty for a person — it is not shown on the page — so anything in it
   * means something filled in every input it could find in the markup.
   */
  honeypot: string;

  /** The challenge response, when one is configured. */
  captchaResponse: string | null;
}

/** Sends an application. Multipart, because of the CV. */
export const submitApplication = async (
  slug: string,
  input: ApplicationInput,
): Promise<SubmitResult> => {
  if (!isConfigured()) throw unconfigured();

  const form = new FormData();
  form.append("fullName", input.fullName);
  form.append("email", input.email);
  if (input.phone) form.append("phone", input.phone);
  form.append("cv", input.cv, input.cv.name);
  form.append("consentGiven", String(input.consentGiven));
  if (input.referredByEmployeeId) {
    form.append("referredByEmployeeId", input.referredByEmployeeId);
  }
  if (input.source) form.append("source", input.source);
  if (input.formToken) form.append("formToken", input.formToken);
  // Always sent, empty for a person. Sending it only when filled would tell a script which field
  // to leave alone.
  form.append("website", input.honeypot);
  if (input.captchaResponse) form.append("captchaResponse", input.captchaResponse);

  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl()}/api/public/postings/${encodeURIComponent(slug)}/applications`,
      { method: "POST", body: form },
    );
  } catch {
    // The upload may have reached the server before the connection failed, so this deliberately
    // does not say the application was not received — only that we cannot confirm that it was.
    throw new CareersError(
      "network",
      "We couldn't confirm your application was sent. Please check your connection and try again.",
    );
  }

  if (!response.ok) throw await failureFor(response);

  return (await response.json()) as SubmitResult;
};

/** The experience bands as the API spells them, in words a candidate reads. */
const EXPERIENCE_LABELS: Record<string, string> = {
  FRESHER: "No experience needed",
  "0_1": "Up to 1 year",
  "1_3": "1–3 years",
  "3_5": "3–5 years",
  "5_10": "5–10 years",
  "10_PLUS": "10+ years",
};

export const experienceLabel = (level: string | null): string | null =>
  level ? (EXPERIENCE_LABELS[level] ?? level) : null;

/**
 * Whole calendar days from today to a date: 0 today, 1 tomorrow, -1 yesterday. Null when missing
 * or unreadable.
 *
 * Compared as calendar days, not as elapsed hours. Rounding elapsed time up would call a role
 * that closes in five hours "tomorrow" — telling a candidate they have another day when what
 * they have is an afternoon.
 */
export const daysFromToday = (iso: string | null, now: Date = new Date()): number | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
};

/** How long ago a role was published, in the words a job board uses. */
export const postedLabel = (publishedAt: string | null): string | null => {
  const days = daysFromToday(publishedAt);
  if (days === null) return null;
  const ago = -days;
  if (ago <= 0) return "Posted today";
  if (ago === 1) return "Posted yesterday";
  if (ago < 7) return `Posted ${ago} days ago`;
  if (ago < 14) return "Posted 1 week ago";
  if (ago < 31) return `Posted ${Math.floor(ago / 7)} weeks ago`;
  return `Posted ${new Date(publishedAt as string).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
};

/** Roles closing within this many days are flagged, and are what the "closing soon" filter keeps. */
export const CLOSING_SOON_DAYS = 14;

/** Roles published within this many days get a "New" badge. */
export const NEW_ROLE_DAYS = 3;

/** Still open, and closing within {@link CLOSING_SOON_DAYS}. */
export const isClosingSoon = (closesAt: string | null): boolean => {
  const days = daysFromToday(closesAt);
  return days !== null && days >= 0 && days <= CLOSING_SOON_DAYS;
};

export const isNewRole = (publishedAt: string | null): boolean => {
  const days = daysFromToday(publishedAt);
  return days !== null && days <= 0 && -days <= NEW_ROLE_DAYS;
};

/**
 * A closing date as a candidate needs it: the date, and how long is left.
 *
 * The urgency matters more than the format. "Closes in 3 days" moves someone who has been meaning
 * to apply all week; "31 December 2026" does not.
 */
export const closingLabel = (closesAt: string | null): string | null => {
  if (!closesAt) return null;

  const closes = new Date(closesAt);
  if (Number.isNaN(closes.getTime())) return null;

  const date = closes.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const days = daysFromToday(closesAt) as number;

  if (days < 0) return `Closed ${date}`;
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days <= 14) return `Closes in ${days} days`;

  return `Closes ${date}`;
};

/**
 * Set by the widget loader when the apply page is framed on a business's own website. It changes
 * the page's chrome only — the form, the checks and what is sent are identical either way.
 */
export const EMBED_PARAM = "embed";

/** One open role on the all-businesses jobs board, with the business it belongs to. */
export interface JobListing extends CareersOpening {
  businessName: string;
  businessLogoUrl: string | null;
  careersSlug: string;
}

/** One filter option as the server counted it: what to send back, what to call it, what it shows. */
export interface ListingFacet {
  value: string;
  label: string;
  count: number;
}

/** One group of filter options, with what choosing none of them would leave. */
export interface ListingFacetGroup {
  allCount: number;
  options: ListingFacet[];
}

/**
 * What a listing's filters should offer. Counted by the server, because the browser holds one page
 * of roles and could only ever count that page.
 */
export interface ListingFacets {
  employmentTypes: ListingFacetGroup;
  experienceLevels: ListingFacetGroup;
  /** No options on a careers page, which is one employer by definition. */
  businesses: ListingFacetGroup;
  closingSoonCount: number;
  /** What clearing the type, experience and employer filters would leave. */
  unfilteredCount: number;
}

const EMPTY_GROUP: ListingFacetGroup = { allCount: 0, options: [] };

export const EMPTY_FACETS: ListingFacets = {
  employmentTypes: EMPTY_GROUP,
  experienceLevels: EMPTY_GROUP,
  businesses: EMPTY_GROUP,
  closingSoonCount: 0,
  unfilteredCount: 0,
};

/**
 * Roles per page. The server decides; this is what we ask for and what we assume it used. Nine
 * fills the card grid exactly three rows deep at every width it lays out at.
 */
export const DEFAULT_PAGE_SIZE = 9;

/** Everything a listing request carries: what to match, how to order it, and which page. */
export interface JobQuery extends JobFilters {
  sort: JobSort;
  page: number;
}

export const firstPage = (filters: JobFilters, sort: JobSort): JobQuery => ({ ...filters, sort, page: 1 });

/** One page of roles, with the counts needed to draw the filters and the pager. */
export interface JobsPage {
  jobs: JobListing[];
  /** Roles matching the search and filters, across every page. */
  totalCount: number;
  /** Roles open anywhere, whatever was filtered out. */
  totalOpenCount: number;
  businessCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: ListingFacets;
}

/** The query string for a listing request. Empty filters are left out rather than sent empty. */
const listingParams = (query: JobQuery): string => {
  const params = new URLSearchParams();

  if (query.query.trim()) params.set("q", query.query.trim());
  if (query.experience) params.set("experience", query.experience);
  if (query.employmentType) params.set("employmentType", query.employmentType);
  if (query.business) params.set("business", query.business);
  if (query.closingSoon) params.set("closingSoon", "true");
  params.set("sort", query.sort);
  params.set("page", String(Math.max(1, Math.trunc(query.page) || 1)));
  params.set("pageSize", String(DEFAULT_PAGE_SIZE));

  return params.toString();
};

const facetsFrom = (value: unknown): ListingFacets => {
  const raw = (value ?? {}) as Partial<ListingFacets>;
  const group = (v: ListingFacetGroup | undefined): ListingFacetGroup => ({
    allCount: v?.allCount ?? 0,
    options: Array.isArray(v?.options) ? v.options : [],
  });

  return {
    employmentTypes: group(raw.employmentTypes),
    experienceLevels: group(raw.experienceLevels),
    businesses: group(raw.businesses),
    closingSoonCount: raw.closingSoonCount ?? 0,
    unfilteredCount: raw.unfilteredCount ?? 0,
  };
};

/**
 * Paging as the server reported it. An API that has not learned to page yet answers with the whole
 * list and no counts, so the page it did send is treated as the only page rather than as page one
 * of an unknown number — a listing is never left offering a "next" that does not exist.
 */
const pagingFrom = (
  body: Partial<Pick<JobsPage, "totalCount" | "page" | "pageSize" | "totalPages">>,
  received: number,
) => {
  const pageSize = body.pageSize && body.pageSize > 0 ? body.pageSize : DEFAULT_PAGE_SIZE;
  const totalCount = typeof body.totalCount === "number" ? body.totalCount : received;

  return {
    totalCount,
    page: body.page && body.page > 0 ? body.page : 1,
    pageSize,
    totalPages:
      typeof body.totalPages === "number" ? body.totalPages : Math.max(1, Math.ceil(totalCount / pageSize)),
  };
};

/**
 * One page of the all-businesses jobs board.
 *
 * Expects `GET /api/public/jobs` to answer `{ jobs, totalCount, page, pageSize, totalPages, facets }`.
 * The search, the filters and the order go to the server with the request: a page filtered in the
 * browser would be filtered against the twenty roles it happens to hold, not against every role open.
 */
export const fetchJobs = async (query: JobQuery): Promise<JobsPage> => {
  if (!isConfigured()) throw unconfigured();

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/public/jobs?${listingParams(query)}`);
  } catch {
    throw new CareersError("network", "We could not reach the job listings. Please try again.");
  }

  if (!response.ok) throw await failureFor(response);

  const body = (await response.json()) as Partial<JobsPage>;
  const jobs = Array.isArray(body.jobs) ? body.jobs : [];
  const paging = pagingFrom(body, jobs.length);

  return {
    jobs,
    ...paging,
    totalOpenCount: typeof body.totalOpenCount === "number" ? body.totalOpenCount : paging.totalCount,
    businessCount:
      typeof body.businessCount === "number"
        ? body.businessCount
        : new Set(jobs.map((j) => j.careersSlug)).size,
    facets: facetsFrom(body.facets),
  };
};

export interface JobFilters {
  query: string;
  experience: string;
  employmentType: string;
  business: string;
  /** Only roles closing within {@link CLOSING_SOON_DAYS}. */
  closingSoon: boolean;
}

export const EMPTY_FILTERS: JobFilters = {
  query: "",
  experience: "",
  employmentType: "",
  business: "",
  closingSoon: false,
};

export type JobSort = "newest" | "closing" | "title";

export const SORT_OPTIONS: { value: JobSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "closing", label: "Closing soon" },
  { value: "title", label: "Job title A–Z" },
];

/**
 * The order a `sort` parameter asks for, or `fallback` when it asks for nothing we offer. The two
 * listings start from different orders — the board newest first, a careers page closing soonest —
 * so the default is the caller's to give.
 */
export const parseSort = (value: string | null, fallback: JobSort = "newest"): JobSort =>
  SORT_OPTIONS.some((o) => o.value === value) ? (value as JobSort) : fallback;

