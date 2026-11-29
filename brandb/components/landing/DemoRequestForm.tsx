"use client";

import { useState, type FormEvent } from "react";
import { CircleCheck, X } from "lucide-react";
import { DemoRequestError, isPhoneNumber, submitDemoRequest } from "@/lib/demo-request";
import { contactDetails, demoRequestUrl } from "@/lib/landing-content";

interface DemoRequestFormProps {
  onClose: () => void;
  /** Called once the API has the request, so the next opening can start afresh. */
  onSent: () => void;
}

type Status = "editing" | "sending" | "sent";

export default function DemoRequestForm({ onClose, onSent }: DemoRequestFormProps) {
  const [status, setStatus] = useState<Status>("editing");
  const [problem, setProblem] = useState<"name" | "phone" | "busy" | "failed" | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const request = {
      fullName: field("fullName"),
      email: field("email"),
      phoneNumber: field("phoneNumber"),
      message: field("message"),
      website: field("website"),
    };

    // The browser enforces "required" and the email shape; these two it cannot.
    if (!request.fullName) return setProblem("name");
    if (!isPhoneNumber(request.phoneNumber)) return setProblem("phone");

    setProblem(null);
    setStatus("sending");
    try {
      await submitDemoRequest(request);
      setStatus("sent");
      onSent();
    } catch (error) {
      setProblem(error instanceof DemoRequestError && error.status === 429 ? "busy" : "failed");
      setStatus("editing");
    }
  };

  return (
    <div className="lp-config">
      <div className="lp-config-head">
        <strong>Request a demo</strong>
        <button type="button" className="lp-config-close" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      {status === "sent" ? (
        <div className="lp-demo-done" role="status">
          <CircleCheck size={40} />
          <strong>Thanks, your request is in</strong>
          <p>Our team will contact you to arrange your demo.</p>
          <button type="button" className="lp-btn lp-btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="lp-demo-form" onSubmit={submit}>
          <p>Leave your contact details and our team will arrange a time with you.</p>

          <label>
            Full name
            <input
              name="fullName"
              autoComplete="name"
              required
              maxLength={150}
              aria-invalid={problem === "name"}
            />
          </label>
          <label>
            Work email
            <input name="email" type="email" autoComplete="email" required maxLength={255} />
          </label>
          <label>
            Phone number
            <input
              name="phoneNumber"
              type="tel"
              autoComplete="tel"
              required
              maxLength={30}
              aria-invalid={problem === "phone"}
            />
          </label>
          <label>
            <span>
              Preferred date/time or message <em>(optional)</em>
            </span>
            <textarea name="message" rows={3} maxLength={1000} />
          </label>

          {/* Off screen and out of the tab order: only a script fills this in. */}
          <div className="lp-demo-trap" aria-hidden="true">
            <input name="website" tabIndex={-1} autoComplete="off" />
          </div>

          {problem && (
            <p className="lp-demo-error" role="alert">
              {problem === "name" && "Enter your full name."}
              {problem === "phone" && "Enter a valid phone number, for example +94 77 123 4567."}
              {problem === "busy" && "Too many attempts. Please wait a minute and try again."}
              {problem === "failed" && (
                <>
                  We couldn&apos;t send your request. Please try again, or email us at{" "}
                  <a href={demoRequestUrl}>{contactDetails.email}</a>.
                </>
              )}
            </p>
          )}

          <button type="submit" className="lp-btn lp-btn--primary" disabled={status === "sending"}>
            {status === "sending" ? "Sending…" : "Send request"}
          </button>
          <small>We use these details only to arrange your demo.</small>
        </form>
      )}
    </div>
  );
}
