/**
 * "Request a demo": the visitor's contact details go to the API, which stores them and emails the
 * demonstrators. Who those are is configured on the API, so no address of theirs reaches this site.
 */

export interface DemoRequest {
  fullName: string;
  email: string;
  phoneNumber: string;
  /** A preferred date or time, or anything else the visitor wants to say. */
  message: string;
  /** The hidden field a person never fills in. */
  website: string;
}

const apiBaseUrl = (): string =>
  (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");

/** Without an API there is nowhere to send the form, and "Request a demo" stays an email link. */
export const canRequestDemo = (): boolean => apiBaseUrl().length > 0;

/** The same rule the API applies: 7 to 15 digits, optionally a leading + and the usual separators. */
export const isPhoneNumber = (value: string): boolean => {
  const digits = value.replace(/\D/g, "").length;
  return /^\+?[0-9()\-. ]+$/.test(value.trim()) && digits >= 7 && digits <= 15;
};

export class DemoRequestError extends Error {
  constructor(readonly status: number) {
    super(`The demo request failed with status ${status}.`);
    this.name = "DemoRequestError";
  }
}

export const submitDemoRequest = async (request: DemoRequest): Promise<void> => {
  const response = await fetch(`${apiBaseUrl()}/api/public/demo-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!response.ok) throw new DemoRequestError(response.status);
};
