"use client";

import { useState } from "react";
import { ArrowRight, BarChart3, Briefcase, CalendarDays, Clock } from "lucide-react";

import {
  CareersOpening,
  closingLabel,
  experienceLabel,
  isClosingSoon,
  isNewRole,
  postedLabel,
} from "@/lib/careers";

/*
 * Pieces shared by the jobs board (app/jobs) and a business's careers page (app/careers), so a
 * role looks the same wherever a candidate meets it. Styled by app/jobs/jobs.css (`jb-` classes),
 * which both pages load.
 */

/** One role: title, badges, type, experience, closing date, summary and the apply button. */
export function JobCard({ job, href }: { job: CareersOpening; href: string }) {
  const experience = experienceLabel(job.experienceLevel);
  const closing = closingLabel(job.closesAt);
  const posted = postedLabel(job.publishedAt);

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

/**
 * The business's logo, or its initials when it has none or the image fails to load. Decorative:
 * the business is always named in text right beside it.
 */
export function BusinessLogo({
  name,
  slug,
  url,
  className = "",
}: {
  name: string;
  slug: string;
  url: string | null;
  className?: string;
}) {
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
    <span className={`jb-logo ${className}`.trim()} data-tone={tone} aria-hidden="true">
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

/** Grey placeholder cards shown while roles load. */
export function JobsSkeleton({ label = "Loading jobs…" }: { label?: string }) {
  return (
    <div className="jb-skeletons" role="status">
      <span className="sr-only">{label}</span>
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
