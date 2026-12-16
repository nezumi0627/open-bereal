/**
 * BeRealClient — the main entry point.
 *
 * Current base (confirmed live, Sep–Dec 2026 measurements + Lqm1 client):
 *   https://mobile-l7.bereal.com/api
 * Legacy `https://mobile.bereal.com/api` is kept as a fallback option only.
 * Auth: `Authorization: Bearer <access_token>` + `bereal-user-id` +
 * full iOS header set with a fresh per-request `bereal-signature`.
 *
 * Behaviour notes:
 * - The access token is refreshed automatically when it is about to
 *   expire (`auth.getValidAccessToken`), and once more on a 401
 *   response — a 401 after that refresh fails cleanly, it is never
 *   retried in a loop.
 * - The client is silent by default. Pass `logger` in the config to
 *   receive debug/info/warn/error lines (e.g. the console methods).
 */

import { type AuthConfig, BeRealAuth } from "./auth/auth.js";
import { buildIosHeaders } from "./auth/headers.js";
import { ContentApi } from "./endpoints/content.js";
import { FeedsApi } from "./endpoints/feeds.js";
import { MiscApi } from "./endpoints/misc.js";
import { OgmaApi } from "./endpoints/ogma.js";
import { PersonApi } from "./endpoints/person.js";
import { RelationshipsApi } from "./endpoints/relationships.js";
import { BeRealError, BeRealNotLoggedInError } from "./errors.js";
import type { BeRealLogger } from "./types.js";
import { buildQueryString, http } from "./utils/http.js";

export const API_BASE = "https://mobile-l7.bereal.com/api";
export const API_BASE_LEGACY = "https://mobile.bereal.com/api";

export interface ClientConfig extends AuthConfig {
  apiBase?: string;
  /** Optional logger. Silent by default; see `BeRealLogger`. */
  logger?: BeRealLogger;
}

const noopLogger: Required<BeRealLogger> = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

export class BeRealClient {
  readonly auth: BeRealAuth;
  readonly feeds: FeedsApi;
  readonly person: PersonApi;
  readonly relationships: RelationshipsApi;
  readonly content: ContentApi;
  readonly misc: MiscApi;
  readonly ogma: OgmaApi;
  private readonly apiBase: string;
  private readonly timezone?: string;
  private readonly appVersion?: string;
  private readonly appVersionCode?: string;
  private readonly osVersion?: string;
  private readonly logger: Required<BeRealLogger>;

  constructor(cfg: ClientConfig = {}) {
    this.auth = new BeRealAuth(cfg);
    this.apiBase = (cfg.apiBase ?? API_BASE).replace(/\/$/, "");
    this.timezone = cfg.timezone;
    this.appVersion = cfg.appVersion;
    this.appVersionCode = cfg.appVersionCode;
    this.osVersion = cfg.osVersion;
    this.logger = { ...noopLogger, ...cfg.logger };
    this.feeds = new FeedsApi(this);
    this.person = new PersonApi(this);
    this.relationships = new RelationshipsApi(this);
    this.content = new ContentApi(this);
    this.misc = new MiscApi(this);
    this.ogma = new OgmaApi(this);
  }

  /** iOS headers for ogma gRPC calls (fresh signature + valid access token). */
  async ogmaHeaders(): Promise<Record<string, string>> {
    const session = this.auth.getSession();
    if (!session) throw new BeRealNotLoggedInError();
    const accessToken = await this.auth.getValidAccessToken();
    return buildIosHeaders({
      deviceId: this.auth.deviceId,
      timezone: this.timezone,
      appVersion: this.appVersion,
      appVersionCode: this.appVersionCode,
      osVersion: this.osVersion,
      accessToken,
      userId: session.uid,
      secrets: this.auth.getSecrets(),
    });
  }

  /** Raw authenticated request against the BeReal REST API. */
  async request<T>(
    method: string,
    path: string,
    opts: { json?: unknown; query?: Record<string, string | number | string[]> } = {},
  ): Promise<T> {
    const session = this.auth.getSession();
    if (!session) throw new BeRealNotLoggedInError();
    let url = `${this.apiBase}/${path.replace(/^\//, "")}`;
    if (opts.query) {
      const s = buildQueryString(opts.query);
      if (s) url += `?${s}`;
    }
    const doRequest = async (): Promise<T> => {
      const accessToken = await this.auth.getValidAccessToken();
      return http<T>(url, {
        method,
        headers: buildIosHeaders({
          deviceId: this.auth.deviceId,
          timezone: this.timezone,
          appVersion: this.appVersion,
          appVersionCode: this.appVersionCode,
          osVersion: this.osVersion,
          accessToken,
          userId: this.auth.getSession()?.uid,
          secrets: this.auth.getSecrets(),
        }),
        json: opts.json,
      });
    };
    try {
      this.logger.debug(`[open-bereal] ${method} ${path}`);
      return await doRequest();
    } catch (err) {
      // One refresh-and-retry on 401 (e.g. the token died between the
      // expiry check and the request). A second 401 fails cleanly.
      if (err instanceof BeRealError && err.status === 401) {
        this.logger.info("[open-bereal] 401 — refreshing access token and retrying once");
        await this.auth.refresh();
        return doRequest();
      }
      throw err;
    }
  }

  get<T>(path: string, query?: Record<string, string | number | string[]>): Promise<T> {
    return this.request<T>("GET", path, { query });
  }

  post<T>(path: string, json?: unknown): Promise<T> {
    return this.request<T>("POST", path, { json });
  }

  patch<T>(path: string, json?: unknown): Promise<T> {
    return this.request<T>("PATCH", path, { json });
  }

  put<T>(path: string, json?: unknown): Promise<T> {
    return this.request<T>("PUT", path, { json });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }
}
