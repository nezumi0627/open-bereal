import { describe, expect, test } from "bun:test";
import {
  BeRealAuthError,
  BeRealCaptchaError,
  BeRealError,
  BeRealNotLoggedInError,
  errorCodeForStatus,
} from "../src/index.js";

describe("errorCodeForStatus", () => {
  const cases = [
    [400, "VALIDATION"],
    [401, "AUTHENTICATION_REQUIRED"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [409, "VALIDATION"],
    [422, "VALIDATION"],
    [429, "RATE_LIMITED"],
    [500, "SERVER_ERROR"],
    [502, "SERVER_ERROR"],
    [503, "SERVER_ERROR"],
  ] as const;
  for (const [status, code] of cases) {
    test(`maps ${status} to ${code}`, () => {
      expect(errorCodeForStatus(status)).toBe(code);
    });
  }
});

describe("BeRealError", () => {
  test("carries status, code, body and cause", () => {
    const cause = new Error("fake underlying failure");
    const body = { error: { message: "fake server error" } };
    const err = new BeRealError("HTTP 404 Not Found", {
      status: 404,
      code: "NOT_FOUND",
      body,
      cause,
    });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("BeRealError");
    expect(err.message).toBe("HTTP 404 Not Found");
    expect(err.status).toBe(404);
    expect(err.code).toBe("NOT_FOUND");
    expect(err.body).toBe(body);
    expect(err.cause).toBe(cause);
  });

  test("fields are optional", () => {
    const err = new BeRealError("something went wrong");
    expect(err.status).toBeUndefined();
    expect(err.code).toBeUndefined();
    expect(err.body).toBeUndefined();
  });
});

describe("error subclasses", () => {
  test("BeRealAuthError keeps the BeRealError name chain", () => {
    const err = new BeRealAuthError("fake auth failure", { status: 401, code: "AUTHENTICATION_REQUIRED" });
    expect(err).toBeInstanceOf(BeRealError);
    expect(err.name).toBe("BeRealAuthError");
    expect(err.status).toBe(401);
    expect(err.code).toBe("AUTHENTICATION_REQUIRED");
  });

  test("BeRealNotLoggedInError has code NOT_LOGGED_IN and no status", () => {
    const err = new BeRealNotLoggedInError();
    expect(err).toBeInstanceOf(BeRealError);
    expect(err.name).toBe("BeRealNotLoggedInError");
    expect(err.code).toBe("NOT_LOGGED_IN");
    expect(err.status).toBeUndefined();
    expect(err.message).toMatch(/Not logged in/);
  });

  test("BeRealCaptchaError is an auth error with code ARKOSE_REQUIRED", () => {
    const err = new BeRealCaptchaError();
    expect(err).toBeInstanceOf(BeRealAuthError);
    expect(err).toBeInstanceOf(BeRealError);
    expect(err.name).toBe("BeRealCaptchaError");
    expect(err.code).toBe("ARKOSE_REQUIRED");
  });
});
