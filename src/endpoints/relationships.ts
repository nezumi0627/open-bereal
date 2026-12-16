/**
 * Relationships / friends API. Paths from userbradley/BeReal (historical).
 */
import type { BeRealClient } from "../client.js";
import type { FriendRequest, UserProfile } from "../types.js";

export class RelationshipsApi {
  constructor(private readonly client: BeRealClient) {}

  /** Friend list. */
  getFriends(): Promise<UserProfile[]> {
    return this.client.get<UserProfile[]>("relationships/friends");
  }

  /** Send a friend request. historical. */
  sendFriendRequest(userId: string): Promise<unknown> {
    return this.client.post("relationships/friend-requests", { userId });
  }

  /** Cancel / remove a friend request. historical (BeFake#37). */
  cancelFriendRequest(userId: string): Promise<unknown> {
    return this.client.patch(`relationships/friend-requests/${userId}`, {});
  }

  getSentRequests(): Promise<FriendRequest[]> {
    return this.client.get<FriendRequest[]>("relationships/friend-requests/sent");
  }

  getReceivedRequests(): Promise<FriendRequest[]> {
    return this.client.get<FriendRequest[]>("relationships/friend-requests/received");
  }

  /** Friend suggestions. BROKEN 2026-12-16: 401 Unauthorized.
   * Suggestions now come from feeds recommendations / ogma. */
  getSuggestions(): Promise<UserProfile[]> {
    return this.client.get<UserProfile[]>("relationships/suggestions");
  }

  /**
   * Contact matching with hashed phone numbers.
   * TODO(verify): exact request shape (hash algorithm/field names).
   */
  matchContacts(hashedNumbers: string[]): Promise<unknown> {
    return this.client.post("relationships/contacts", { contacts: hashedNumbers });
  }
}
