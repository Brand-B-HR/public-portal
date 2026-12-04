"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FileText,
  Link2,
  Lock,
  RotateCcw,
  Upload,
} from "lucide-react";

import { basePath } from "@/lib/portal";
import {
  CareersError,
  PublicPosting,
  REFERRER_PARAM,
  SOURCE_PARAM,
  EMBED_PARAM,
  ROLE_PARAM,
  closingLabel,
  experienceLabel,
  fetchPosting,
  submitApplication,
} from "@/lib/careers";

/** Matches the API's limit, so an oversized file is refused here instead of after the upload. */
const MAX_BYTES = 10 * 1024 * 1024;

const ACCEPTED = [".pdf", ".doc", ".docx"];

/**
 * Where "all jobs" goes. A posting does not carry its business's careers slug, so the board is the
 * honest destination: it is the one page that is certain to exist for every employer.
 */
const jobsHref = `${basePath}/jobs/`;

/**
 * "missing" and "unavailable" are kept apart for the same reason "gone" is kept apart from
 * "notFound" in the client: a candidate who followed a real link off a poster, and met a server
 * having a bad minute, must not be told the job does not exist. One is the end of the road; the
 * other is worth trying again in a moment.
 */
type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; posting: PublicPosting }
  | { kind: "closed"; message: string }
  | { kind: "missing"; message: string }
  | { kind: "unavailable"; message: string };

export default function ApplyContent() {
  const searchParams = useSearchParams();
  const slug = searchParams.get(ROLE_PARAM) ?? "";

  // Taken from the link and passed through untouched. It is a claim about who referred the
  // candidate, never proof of one, and it grants nothing — the API treats it the same way.
  const referrer = searchParams.get(REFERRER_PARAM);
  const source = searchParams.get(SOURCE_PARAM);

  // Set by the widget loader, which frames this page on a business's own website. It changes only
  // the chrome: the form, the checks and what is sent are identical either way.
  const embedded = searchParams.get(EMBED_PARAM) === "1";

  useReportHeight(embedded);

  const [state, setState] = useState<LoadState>({ kind: "loading" });

  // Bumped by the retry button. The load effect depends on it, so asking again is a re-run of the
  // same code path rather than a second, slightly different one.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!slug) {
      setState({ kind: "missing", message: "This link is missing the role it belongs to." });
      return;
    }

    let active = true;
    setState({ kind: "loading" });

    fetchPosting(slug)
      .then((posting) => {
        if (active) setState({ kind: "ready", posting });
      })
      .catch((err: unknown) => {
        if (!active) return;

        if (err instanceof CareersError && err.kind === "gone") {
          // A real link to a filled role. The candidate did nothing wrong, and this is a different
          // thing to tell them than "this page does not exist".
          setState({ kind: "closed", message: err.message });
          return;
        }

        // Only the API actually saying it does not know this slug means the link is dead. A 500,
        // a rate limit, an unreachable host or a site that has not been pointed at an API yet are
        // all our problem, not the candidate's, and none of them is evidence about the role.
        if (err instanceof CareersError && err.kind === "notFound") {
          setState({ kind: "missing", message: err.message });
          return;
        }

        setState({
          kind: "unavailable",
          message:
            err instanceof CareersError ? err.message : "We couldn't load this job opening.",
        });
      });

    return () => {
      active = false;
    };
  }, [slug, attempt]);

  // One provider around every branch, because each of them renders a Shell and the Shell is the
  // only thing embedding changes.
  return (
    <EmbedContext.Provider value={embedded}>
      {state.kind === "loading" && (
        <Shell>
          <div className="ap-state" aria-busy="true">
            <LoadingCard />
          </div>
        </Shell>
      )}

      {state.kind === "closed" && (
        <Shell>
          <div className="ap-state">
            <Notice title="This role has closed" tone="wait" icon={<Clock size={28} aria-hidden="true" />}>
              {state.message} Thank you for your interest — do look at the employer&apos;s other
              openings.
              <a className="ap-btn" href={jobsHref}>
                Browse other roles
                <ArrowRight size={17} aria-hidden="true" />
              </a>
            </Notice>
          </div>
        </Shell>
      )}

      {state.kind === "missing" && (
        <Shell>
          <div className="ap-state">
            <Notice title="We couldn&apos;t find that role">{state.message}</Notice>
          </div>
        </Shell>
      )}

      {state.kind === "unavailable" && (
        <Shell>
          <div className="ap-state">
            <Notice title="We couldn&apos;t load this role" icon={<RotateCcw size={27} aria-hidden="true" />}>
              {state.message}
              <button type="button" className="ap-btn" onClick={() => setAttempt((n) => n + 1)}>
                <RotateCcw size={17} aria-hidden="true" />
                Try again
              </button>
            </Notice>
          </div>
        </Shell>
      )}

      {state.kind === "ready" && <ApplyForm posting={state.posting} referrer={referrer} source={source} />}
    </EmbedContext.Provider>
  );
}

function ApplyForm({
  posting,
  referrer,
  source,
}: {
  posting: PublicPosting;
  referrer: string | null;
  source: string | null;
}) {
  const embedded = useContext(EmbedContext);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cv, setCv] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  // Never shown and never filled by a person. If it arrives with anything in it, whatever sent
  // the form read the markup and filled in every input it found.
  const [honeypot, setHoneypot] = useState("");

  const [fileError, setFileError] = useState("");
  const [sendError, setSendError] = useState("");
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

  const experience = experienceLabel(posting.experienceLevel);
  const closing = closingLabel(posting.closesAt);

  const emailLooksRight = email.trim().length > 2 && email.includes("@") && !email.includes(" ");
  const canSend =
    fullName.trim().length > 0 && emailLooksRight && !!cv && !fileError && consent && !sending;

  const pickFile = (file: File | null) => {
    setFileError("");
    setCv(null);

    if (!file) return;

    if (file.size === 0) {
      setFileError("That file is empty.");
      return;
    }

    if (file.size > MAX_BYTES) {
      setFileError("That file is larger than 10 MB. Please attach a smaller one.");
      return;
    }

    // Checked for the candidate's benefit, not as a safeguard. The API identifies the file from
    // its bytes, which is the check that decides.
    const name = file.name.toLowerCase();
    if (!ACCEPTED.some((ext) => name.endsWith(ext))) {
      setFileError("Please attach your CV as a PDF or a Word document.");
      return;
    }

    setCv(file);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSend || !cv) return;

    setSending(true);
    setSendError("");

    try {
      const result = await submitApplication(posting.slug, {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        cv,
        consentGiven: consent,
        referredByEmployeeId: referrer,
        source,
        formToken: posting.formToken,
        honeypot,
        // No challenge is configured in the usual case, so there is nothing to collect.
        captchaResponse: null,
      });

      setReference(result.reference);
    } catch (err: unknown) {
      setSendError(
        err instanceof CareersError ? err.message : "Something went wrong. Please try again.",
      );
    } finally {
      setSending(false);
    }
  };

  if (reference) {
    return (
      <Shell>
        <div className="ap-state">
          <Notice
            title="Application received"
            tone="good"
            icon={<Check size={30} aria-hidden="true" />}
          >
            Thank you. {posting.businessName} will be in touch if you are shortlisted.
            <span className="ap-ref">
              <span>Your reference</span>
              <strong>{reference}</strong>
            </span>
            {/* No status page and no sign-in exist, so this says what the reference is for and
                stops short of inviting a candidate to chase an application they cannot track. The
                address is named because that email is the only copy that outlives this tab. */}
            <span className="ap-ref-note">
              A copy is on its way to {email.trim()} — keep it for your records. There is nothing to
              sign in to and no status to check.
            </span>
          </Notice>
        </div>
      </Shell>
    );
  }

  const form = (
    <form onSubmit={send} className="ap-form" noValidate>
      <h2>Apply for this role</h2>
      <p className="ap-form-note">
        No account needed. Your details go straight to {posting.businessName}.
      </p>

      <div className="ap-fields">
        <Field label="Your name" htmlFor="fullName">
          <input
            id="fullName"
            name="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={200}
            autoComplete="name"
            className="ap-input"
          />
        </Field>

        <div className="ap-pair">
          <Field label="Email" htmlFor="email" hint="How the employer will reach you.">
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={255}
              autoComplete="email"
              className="ap-input"
            />
          </Field>

          <Field label="Phone (optional)" htmlFor="phone">
            <input
              id="phone"
              name="phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={50}
              autoComplete="tel"
              className="ap-input"
            />
          </Field>
        </div>

        {/* No hint here: the panel below already carries the accepted formats and the size limit. */}
        <Field label="Your CV" htmlFor="cv" error={fileError}>
          {/*
            The input is the labelled control and keeps its own accessible name, so it is still
            reached and filled exactly as a bare file input would be; the panel beside it is the
            part a candidate sees and clicks.
          */}
          <input
            id="cv"
            name="cv"
            type="file"
            aria-label="Your CV"
            accept={ACCEPTED.join(",")}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            className="ap-file"
          />
          <label htmlFor="cv" className="ap-drop" data-filled={cv ? "true" : "false"}>
            <span className="ap-drop-icon">
              {cv ? <FileText size={20} aria-hidden="true" /> : <Upload size={20} aria-hidden="true" />}
            </span>
            <span className="ap-drop-text">
              <strong>{cv ? cv.name : "Choose a file, or drop it here"}</strong>
              <span>
                {cv
                  ? `${Math.max(1, Math.round(cv.size / 1024))} KB · attached`
                  : "PDF or Word document, up to 10 MB."}
              </span>
            </span>
            <span className="ap-drop-action">{cv ? "Replace" : "Browse"}</span>
          </label>
        </Field>

        {/*
          A hidden field, for catching anything that fills in every input it finds. It is taken
          out of the tab order and hidden from assistive technology as well as from sight, so a
          person using a screen reader or a keyboard never meets it either.
        */}
        <div aria-hidden="true" className="ap-honeypot">
          <label htmlFor="website">Website</label>
          <input
            id="website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        <label className="ap-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            I agree to my details and CV being shared with {posting.businessName} so they can
            consider me for this role.
          </span>
        </label>

        {sendError && <div className="ap-alert">{sendError}</div>}

        <div className="ap-actions">
          <button type="submit" disabled={!canSend} className="ap-btn">
            {sending ? "Sending…" : "Send application"}
            {!sending && <ArrowRight size={18} aria-hidden="true" />}
          </button>
          <span className="ap-secure">
            <Lock size={15} aria-hidden="true" />
            Sent over a secure connection
          </span>
        </div>
      </div>
    </form>
  );

  // Embedded, the hero and the side column belong to the host page's design, not ours: the panel
  // is the form, with one line naming the role it belongs to.
  if (embedded) {
    return (
      <Shell>
        <div className="ap-body lp-container">
          <div className="ap-cols">
            <div className="ap-col">
              <p className="ap-embed-head">
                {posting.jobTitle}
                {closing ? ` · ${closing}` : ""}
              </p>
              {form}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <section className="ap-hero">
        <div className="lp-container">
          <span className="ap-logo">
            {posting.businessLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={posting.businessLogoUrl} alt="" />
            ) : (
              initials(posting.businessName)
            )}
          </span>

          <div className="ap-hero-text">
            <span className="ap-kicker">{posting.businessName}</span>
            <h1>{posting.jobTitle}</h1>

            <div className="ap-hero-meta">
              {closing && <span className="ap-chip ap-chip--date">{closing}</span>}
              <span className="ap-chip">{posting.employmentType}</span>
              {experience && <span className="ap-chip">{experience}</span>}
              {posting.minEducationLevel && (
                <span className="ap-chip">{posting.minEducationLevel} or above</span>
              )}
            </div>
          </div>

          <CopyLinkButton />
        </div>
      </section>

      <div className="ap-body lp-container">
        <div className="ap-cols">
          <div className="ap-col">
            {posting.description && (
              <section className="ap-card">
                <h2>About the role</h2>
                {/*
                  Rendered as text, never as markup. The description is authored in a rich-text
                  editor on the business side, and putting that fragment into this page as HTML
                  would hand whoever wrote it control of a page served to the public.
                */}
                <p className="ap-prose">{posting.description}</p>
              </section>
            )}

            {(posting.requiredSkills.length > 0 || posting.niceToHaveSkills.length > 0) && (
              <section className="ap-card">
                {posting.requiredSkills.length > 0 && (
                  <>
                    <h2>What the role asks for</h2>
                    <div className="ap-skills">
                      {posting.requiredSkills.map((skill) => (
                        <span key={skill} className="ap-skill">
                          <Check size={14} aria-hidden="true" />
                          {skill}
                        </span>
                      ))}
                    </div>
                  </>
                )}

                {posting.niceToHaveSkills.length > 0 && (
                  <>
                    <h3>Nice to have</h3>
                    <div className="ap-skills">
                      {posting.niceToHaveSkills.map((skill) => (
                        <span key={skill} className="ap-skill ap-skill--soft">
                          {skill}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}

            {form}
          </div>

          <aside className="ap-side" aria-label="About applying">
            <div className="ap-card">
              <h2>How applying works</h2>
              <ol className="ap-steps">
                <li>
                  <div>
                    <strong>Send your CV</strong>
                    <p>One form, no sign-up and no password.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>See it arrived</strong>
                    <p>A reference appears on screen, and by email, the moment it is received.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>The employer reviews it</strong>
                    <p>They contact you directly if you are shortlisted.</p>
                  </div>
                </li>
              </ol>
            </div>

            <div className="ap-card">
              <h2>Your details</h2>
              <p className="ap-side-note">
                Your CV goes to {posting.businessName} only. Brand B HR hosts the form and does not
                share it with other businesses.
              </p>
            </div>

            <a className="ap-elsewhere" href={jobsHref}>
              <div>
                <strong>Not quite right?</strong>
                <span>Browse other open roles</span>
              </div>
              <ArrowRight size={18} aria-hidden="true" />
            </a>
          </aside>
        </div>
      </div>
    </Shell>
  );
}

/** A business with no logo still gets a mark rather than an empty tile. */
function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter((word) => /[a-z0-9]/i.test(word))
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** Businesses share this link, and so do candidates: one click puts it on the clipboard. */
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
    <button type="button" className="ap-copy" onClick={copy}>
      {state === "copied" ? <Check size={18} aria-hidden="true" /> : <Link2 size={18} aria-hidden="true" />}
      <span className="ap-copy-text" aria-live="polite">
        {label}
      </span>
    </button>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="ap-label">
        {label}
      </label>
      {children}
      {error ? (
        <p className="ap-hint ap-hint--error">{error}</p>
      ) : (
        hint && <p className="ap-hint">{hint}</p>
      )}
    </div>
  );
}

function Notice({
  title,
  children,
  tone,
  icon,
}: {
  title: string;
  children: React.ReactNode;
  tone?: "good" | "wait";
  icon?: React.ReactNode;
}) {
  const toneClass = tone ? ` ap-notice-icon--${tone}` : "";

  return (
    <div className="ap-notice">
      <span className={`ap-notice-icon${toneClass}`}>
        {icon ?? <Clock size={28} aria-hidden="true" />}
      </span>
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  );
}

/** While the role loads: the shape of the page that is coming, rather than a bare screen. */
function LoadingCard() {
  return (
    <div className="ap-notice">
      <h1>Loading this role…</h1>
      <p>One moment while we fetch the job details.</p>
    </div>
  );
}

/**
 * Whether this page is inside the embeddable widget rather than standing on its own.
 *
 * Read from a React context rather than passed down, because every branch of this page renders a
 * Shell and threading a flag through all of them would be noise. Defaults to false, which is the
 * normal case: someone who followed a link.
 */
const EmbedContext = createContext(false);

function Shell({ children }: { children: React.ReactNode }) {
  const embedded = useContext(EmbedContext);

  // Embedded, the page is a panel on somebody else's site: no bar, no footer, no page background,
  // because the host page already provides all of that. Standing alone it is the whole page and
  // wants the careers page's chrome, so a candidate arriving from there meets no seam.
  if (embedded) {
    return (
      <div className="lp ap ap--embed">
        <main className="ap-main">{children}</main>
      </div>
    );
  }

  return (
    <div className="lp ap">
      <header className="ap-bar">
        <div className="lp-container">
          <a className="ap-back" href={jobsHref}>
            <ArrowLeft size={16} aria-hidden="true" />
            All jobs
          </a>
          <a className="ap-hiring" href={`${basePath}/`}>
            <span>Hiring with</span>
            <strong>
              <span className="lp-logo">
                <Image src={`${basePath}/logo.png`} alt="" width={24} height={24} />
              </span>
              Brand B HR
            </strong>
          </a>
        </div>
      </header>

      <main className="ap-main">{children}</main>

      <footer className="ap-foot">
        <div className="lp-container">
          <p>
            Application form powered by <strong>Brand B HR</strong>
          </p>
          <a href={`${basePath}/`}>Hiring? List your roles for free</a>
        </div>
      </footer>
    </div>
  );
}

/**
 * Tells the embedding page how tall this form is.
 *
 * A cross-origin iframe cannot size itself, so the parent is sent a height and resizes the frame.
 * Without it the widget is a fixed box with a scrollbar inside it, which is what makes embedded
 * forms feel bolted on. Posted on every change — the form grows when an error appears and shrinks
 * to an acknowledgement when it is sent — and measured with a ResizeObserver rather than on a
 * timer, so it keeps up without polling.
 *
 * The target origin is "*" because the host page's origin is not knowable from here; the message
 * carries no data about the candidate, only a number, and the loader checks it came from us.
 */
function useReportHeight(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || window.parent === window) return;

    const post = () => {
      const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
      window.parent.postMessage({ type: "brandb:height", height }, "*");
    };

    post();

    const observer = new ResizeObserver(post);
    observer.observe(document.documentElement);

    return () => observer.disconnect();
  }, [enabled]);
}
