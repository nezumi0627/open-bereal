/**
 * Misc API — settings, search, Spotify, parental consent.
 * getSettings: confirmed-2025 (Lqm1, typed response — includes
 * mandatoryVersions/recommendedVersions, storage bucket, CDN weights,
 * feature flags). Others: historical (userbradley docs).
 *
 * Chat (RealChat) is NOT REST — it goes over the ogma gRPC service
 * (ogma-l7.bereal.com: ChatCoreService etc.). Implemented in
 * src/endpoints/ogma.ts, verified live 2026-12-16; see
 * docs/verification/ogma.md.
 */
import type { BeRealClient } from "../client.js";
import type { ServerSettings, UserProfile } from "../types.js";

export class MiscApi {
  constructor(private readonly client: BeRealClient) {}

  /** Server config incl. mandatory/recommended app versions. confirmed-2025. */
  getSettings(): Promise<ServerSettings> {
    return this.client.get<ServerSettings>("settings");
  }

  /** Push notification preferences. historical. */
  getNotificationPushSettings(): Promise<unknown> {
    return this.client.get("settings/notification-push");
  }

  /** Search profiles by name. BROKEN 2026-12-16: 401 Unauthorized.
   * Superseded by ogma UserService/SearchInterest (verified live). */
  searchProfile(query: string): Promise<UserProfile[]> {
    return this.client.get<UserProfile[]>("search/profile", { query });
  }

  /** Parental consent request (<13, EEA). historical. */
  requestParentalConsent(): Promise<unknown> {
    return this.client.post("parental-consent-request", {});
  }

  /** Spotify integration entry. historical; exact sub-paths unverified. */
  spotifyLogin(): Promise<unknown> {
    return this.client.get("music/spotify/login");
  }
}
