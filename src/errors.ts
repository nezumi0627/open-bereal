/**
 * Error types for OpenBeReal.
 *
 * Every failure surfaced by the library is a `BeRealError` (or a
 * subclass of it) with a stable machine-readable `code`, the HTTP
 * `status` when one exists, and the raw server `body` attached for
 * debugging. Callers should switch on `code`, not on message text.
 */
export type BeRealErrorCode =
  | "AUTHENTICATION_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "RATE_LIMITED"
  | "SERVER_ERROR"
  | "TIMEOUT"
  | "NETWORK"
  | "NOT_LOGGED_IN"
  | "ARKOSE_REQUIRED";

export class BeRealError extends Error {
  readonly status?: number;
  readonly code?: BeRealErrorCode | string;
  readonly body?: unknown;
  constructor(
    message: string,
    opts?: { status?: number; code?: BeRealErrorCode | string; body?: unknown; cause?: unknown },
  ) {
    super(message);
    this.name = "BeRealError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.body = opts?.body;
    if (opts?.cause !== undefined) (this as { cause?: unknown }).cause = opts.cause;
  }
}

/** Map an HTTP status to the stable error code for it. */
export function errorCodeForStatus(status: number): BeRealErrorCode {
  if (status === 401) return "AUTHENTICATION_REQUIRED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 400 && status < 500) return "VALIDATION";
  if (status >= 500) return "SERVER_ERROR";
  return "SERVER_ERROR";
}

export class BeRealAuthError extends BeRealError {
  constructor(message: string, opts?: { status?: number; code?: BeRealErrorCode | string; body?: unknown }) {
    super(message, opts);
    this.name = "BeRealAuthError";
  }
}

/** Arkose captcha token required / rejected — login cannot proceed headlessly. */
export class BeRealCaptchaError extends BeRealAuthError {
  constructor(
    message = "BeReal requires an Arkose captcha token (rid/sup) that only the native Arkose SDK can generate. Solve it in the official app flow or a WebView and pass the token.",
  ) {
    super(message, { code: "ARKOSE_REQUIRED" });
    this.name = "BeRealCaptchaError";
  }
}

export class BeRealNotLoggedInError extends BeRealError {
  constructor() {
    super("Not logged in. Call auth.sendOtp() / auth.verifyOtp() first, or load a saved session.", {
      code: "NOT_LOGGED_IN",
    });
    this.name = "BeRealNotLoggedInError";
  }
}
