"use client";

import { useContext, type MouseEvent } from "react";
import { CalendarCheck } from "lucide-react";
import { canRequestDemo } from "@/lib/demo-request";
import { demoRequestUrl } from "@/lib/landing-content";
import { DemoRequestContext } from "./DemoRequestProvider";

interface DemoLinkProps {
  className: string;
  /** Hide the icon where space is tight, such as the header. */
  showIcon?: boolean;
  onClick?: () => void;
}

/**
 * The single "Request a demo" entry point, so the label and destination change in one place.
 * It opens the contact form; without an API, or before the page's script runs, it is an email link.
 */
export default function DemoLink({ className, showIcon = true, onClick }: DemoLinkProps) {
  const openForm = useContext(DemoRequestContext);
  const usesForm = openForm !== null && canRequestDemo();

  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.();
    if (!usesForm) return;
    event.preventDefault();
    openForm();
  };

  return (
    <a className={className} href={demoRequestUrl} aria-haspopup={usesForm ? "dialog" : undefined} onClick={click}>
      {showIcon && <CalendarCheck size={20} />}
      Request a demo
    </a>
  );
}
