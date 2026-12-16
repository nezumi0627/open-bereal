/**
 * Feeds + recommendations API.
 * "confirmed-2025" = implemented in Lqm1/bereal-api (May 2025, read from
 * source). "historical" = 2022-era userbradley docs only, path not
 * re-verified on mobile-l7.
 */
import type { BeRealClient } from "../client.js";
import type { FriendFeed, Post } from "../types.js";

export interface ContactRecommendation {
  userId: string;
  username: string;
  fullname: string;
  hashedPhoneNumber: string;
  profilePicture?: { url: string; width: number; height: number };
  explanation: string[];
  mutualFriends: unknown[];
}

export class FeedsApi {
  constructor(private readonly client: BeRealClient) {}

  /** Friends feed (current path). confirmed-2025. */
  getFriendsV1(): Promise<FriendFeed> {
    return this.client.get<FriendFeed>("feeds/friends-v1");
  }

  /** Friends feed (legacy path, superseded by friends-v1).
   * BROKEN 2026-12-16: 401 Unauthorized (same token works for friends-v1). */
  getFriends(): Promise<FriendFeed> {
    return this.client.get<FriendFeed>("feeds/friends");
  }

  /** Public/discovery feed. BROKEN 2026-12-16: 401 Unauthorized.
   * Discovery now lives in ogma (public/discovery/v2.proto). */
  getDiscovery(limit = 20): Promise<Post[]> {
    return this.client.get<Post[]>("feeds/discovery", { limit });
  }

  /** Own memories. historical. */
  getMemories(limit = 30): Promise<unknown> {
    return this.client.get("feeds/memories", { limit });
  }

  /** Memories v1. historical. */
  getMemoriesV1(limit = 30): Promise<unknown> {
    return this.client.get("feeds/memories-v1", { limit });
  }

  /** Video memories (year recap). historical. */
  getMemoriesVideo(): Promise<unknown> {
    return this.client.get("feeds/memories/video");
  }

  /** People feed. BROKEN 2026-12-16: 401 Unauthorized. */
  getPeople(): Promise<unknown> {
    return this.client.get("feeds/people");
  }

  /** Friends-of-friends feed. historical. */
  getFriendsOfFriends(): Promise<unknown> {
    return this.client.get("feeds/friends-of-friends");
  }

  /** User stats feed. historical. */
  getUserStats(): Promise<unknown> {
    return this.client.get("feeds/user-stats");
  }

  /** Contact-based friend suggestions. confirmed-2025. */
  getRecommendationsContacts(): Promise<{ recommendations: ContactRecommendation[]; totalRecommendations: number }> {
    return this.client.get("recommendations/contacts");
  }

  /** Friend-of-friend suggestions with mutuals. confirmed-2025. */
  getRecommendationsFriendsAndReverse(
    hashedPhoneNumber: string,
    limit = 50,
  ): Promise<{ recommendations: unknown[]; totalRecommendations: number }> {
    return this.client.get("recommendations/friends-and-reverse", {
      hashed_phone_number: hashedPhoneNumber,
      limit,
    });
  }
}
