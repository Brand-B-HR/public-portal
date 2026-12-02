"use client";

import { Suspense } from "react";
import DemoRequestProvider from "@/components/landing/DemoRequestProvider";
import SiteFooter from "@/components/landing/SiteFooter";
import SiteNav from "@/components/landing/SiteNav";
import { JobsSkeleton } from "@/components/jobs/JobCard";
import JobsContent, { JobsHero } from "./JobsContent";
import "../landing.css";
import "./jobs.css";

/**
 * The all-businesses jobs board, inside the same nav and footer as the landing page.
 * `useSearchParams` needs a Suspense boundary for the static export; the fallback keeps the hero
 * so the prerendered page is already branded before the board loads.
 */
export default function JobsPage() {
  return (
    <div className="lp jb" id="top">
      <DemoRequestProvider>
        <SiteNav current="jobs" />
        <Suspense
          fallback={
            <main>
              <JobsHero />
              <div className="lp-container jb-body">
                <JobsSkeleton />
              </div>
            </main>
          }
        >
          <JobsContent />
        </Suspense>
        <SiteFooter onHome={false} />
      </DemoRequestProvider>
    </div>
  );
}
