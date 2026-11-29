"use client";

import { createContext, useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import DemoRequestForm from "./DemoRequestForm";

/** Opens the demo request popup. Null outside the provider, where the email link is all there is. */
export const DemoRequestContext = createContext<(() => void) | null>(null);

/** Holds the one popup every "Request a demo" on the page opens. */
export default function DemoRequestProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // Which form is showing: null until first asked for, then kept so a closed popup keeps what was typed.
  const [form, setForm] = useState<number | null>(null);
  const sent = useRef(false);

  const openDemoRequest = useCallback(() => {
    setForm((current) => {
      if (current === null) return 0;
      // A request already sent is finished with, so start a blank one.
      return sent.current ? current + 1 : current;
    });
    setOpen(true);
  }, []);

  // After rendering, so the dialog has its fields when it picks one to focus.
  useEffect(() => {
    if (!open) return;
    sent.current = false;
    dialog.current?.showModal();
  }, [open]);

  const close = () => dialog.current?.close();

  // The dialog has no padding, so a click that lands on it rather than a child is on the backdrop.
  const closeFromBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <DemoRequestContext.Provider value={openDemoRequest}>
      {children}
      <dialog
        ref={dialog}
        className="lp-modal"
        aria-label="Request a demo"
        onClick={closeFromBackdrop}
        onClose={() => setOpen(false)}
      >
        {form !== null && (
          <DemoRequestForm
            key={form}
            onClose={close}
            onSent={() => {
              sent.current = true;
            }}
          />
        )}
      </dialog>
    </DemoRequestContext.Provider>
  );
}
