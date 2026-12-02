"use client";

import { Suspense } from "react";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";

import PortalLink from "@/components/landing/PortalLink";
import { basePath } from "@/lib/portal";
import CareersContent, { CareersLoading, jobsHref } from "./CareersContent";
import "../landing.css";
import "../jobs/jobs.css";
import "./careers.css";

/**
 * A business's careers page.
 *
 * The employer is named by the `c` query parameter rather than a path segment, because this site is
 * a static export: the host can only serve paths that existed when the site was built, and a
 * business's careers slug is minted long afterwards. A path would 404 for every employer; a query
 * parameter costs nothing and the page reads it in the browser.
 *
 * `useSearchParams` suspends during prerendering, so the content sits behind a boundary. Without
 * it the export fails rather than producing a page that loads its own data. The fallback has the
 * page's shape, so the prerendered page is already branded before the openings load.
 *
 * Candidates usually arrive from a link the business shared, so the business is the subject: a
 * slim bar replaces the marketing nav, and Brand B HR appears only as "Hiring with" and in the footer.
 */
export default function CareersPage() {
  return (
    <div className="lp jb cp" id="top">
      <header className="cp-bar">
        <div className="lp-container">
          <a className="cp-back" href={jobsHref}>
            <ArrowLeft size={16} aria-hidden="true" />
            All jobs
          </a>
          <a className="cp-hiring" href={`${basePath}/`}>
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

      <Suspense fallback={<CareersLoading />}>
        <CareersContent />
      </Suspense>

      <footer className="cp-foot">
        <div className="lp-container">
          <p>
            Careers page powered by <strong>Brand B HR</strong>
          </p>
          <PortalLink>Hiring? List your roles for free</PortalLink>
        </div>
      </footer>
    </div>
  );
}
