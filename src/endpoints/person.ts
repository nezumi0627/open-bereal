/**
 * Person / profile API.
 * getMe: confirmed-2025 (Lqm1, typed response). Others: historical
 * (userbradley docs) unless noted.
 */
import type { BeRealClient } from "../client.js";
import type { TermsEntry, UploadUrlResponse, UserProfile } from "../types.js";

export class PersonApi {
  constructor(private readonly client: BeRealClient) {}

  /** Own profile. confirmed-2025. */
  getMe(): Promise<UserProfile> {
    return this.client.get<UserProfile>("person/me");
  }

  /** Terms list. confirmed-2025. */
  getTerms(): Promise<{ data: TermsEntry[] }> {
    return this.client.get<{ data: TermsEntry[] }>("terms");
  }

  /** Read profile. DEAD 2026-12-16: GET person/profile 404s.
   * Use getMe() instead. */
  getProfile(): Promise<UserProfile> {
    return this.client.get<UserProfile>("person/profile");
  }

  updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    return this.client.patch<UserProfile>("person/profile", patch);
  }

  /** Change username. historical. */
  setUsername(username: string): Promise<unknown> {
    return this.client.patch("person/me/username", { username });
  }

  /** GCS signed URL for RealMoji upload. VERIFIED 2026-12-17: GET with
   * SINGULAR `mimeType` (e.g. `image/webp`) returns 200; `mimeTypes`
   * (plural) and the other variants 400. See `ContentApi.getRealMojiUploadUrl`
   * for the PUT rules (all returned headers; file >= 1024 bytes). */
  getRealMojiUploadUrl(mimeType = "image/webp"): Promise<UploadUrlResponse> {
    return this.client.get<UploadUrlResponse>("person/realmojis/upload-url", { mimeType });
  }
}
