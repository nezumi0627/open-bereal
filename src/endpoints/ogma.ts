/**
 * ogma gRPC API — BeReal's chat/feed backend (ogma-l7.bereal.com).
 *
 * Verified live 2026-12-16 (Reqable HAR, 83 decrypted calls from the
 * official 4.145.0 app): ogma is NOT SSL-pinned, service/method names
 * below match the live traffic, and request shapes match the proto
 * definitions bundled in src/proto/ogma/ (stayreal/ogma, 55 files).
 * Wire format: application/grpc, gzip framing, BeReal iOS headers +
 * Bearer token (see src/utils/grpc.ts).
 *
 * READ-ONLY methods are verified live against the saved session in
 * docs/verification/ogma.md. SendMessage is implemented for
 * completeness but is WRITE — it is never called by verification code.
 */

import type protobuf from "protobufjs";
import type { BeRealClient } from "../client.js";
import type { CreatePostInput, UnifiedPostRealmojiInput } from "../types.js";
import { GrpcClient } from "../utils/grpc.js";
import { loadOgmaRoot, lookupType } from "../utils/proto-root.js";

/** Plain-object form of a decoded protobuf message (longs/enums as strings, bytes as base64). */
export type GrpcObject = Record<string, unknown>;

export class OgmaApi {
  private readonly grpc: GrpcClient;
  private rootPromise: Promise<protobuf.Root> | null = null;

  constructor(private readonly client: BeRealClient) {
    this.grpc = new GrpcClient("ogma-l7.bereal.com", () => client.ogmaHeaders());
  }

  private root(): Promise<protobuf.Root> {
    this.rootPromise ??= loadOgmaRoot();
    return this.rootPromise;
  }

  /** Generic unary call: encode `payload` as `reqType`, decode as `resType`. */
  async call(
    servicePath: string,
    reqTypeName: string,
    resTypeName: string,
    payload: Record<string, unknown> = {},
  ): Promise<GrpcObject> {
    const root = await this.root();
    const reqType = lookupType(root, reqTypeName);
    const resType = lookupType(root, resTypeName);
    const err = reqType.verify(payload);
    if (err) throw new Error(`ogma request verify failed (${reqTypeName}): ${err}`);
    const message = reqType.create(payload);
    const bytes = reqType.encode(message).finish();
    const resBytes = await this.grpc.call(servicePath, bytes);
    const decoded = resType.decode(resBytes);
    return resType.toObject(decoded, {
      longs: String,
      enums: String,
      bytes: String,
      arrays: true,
      objects: true,
    }) as GrpcObject;
  }

  // ---- Feed / home (public.home.v2) ----

  /** Home feed. Empty input returns the default feed; pass cursor/known_entities to page. */
  getHomeFeed(input: Record<string, unknown> = {}): Promise<GrpcObject> {
    return this.call(
      "public.home.v2.FeedService/GetHomeFeed",
      "public.home.v2.GetHomeFeedRequest",
      "public.home.v2.GetHomeFeedResponse",
      input,
    );
  }

  /** Own state (moment, relationships, known entities). */
  getMyState(input: Record<string, unknown> = { known_entities: {} }): Promise<GrpcObject> {
    return this.call(
      "public.home.v2.StateService/GetMyState",
      "public.home.v2.GetMyStateRequest",
      "public.home.v2.GetMyStateResponse",
      input,
    );
  }

  // ---- Posts / users (public.entity.v2) ----

  /** Fetch posts by id. */
  getPosts(postIds: string[], input: Record<string, unknown> = {}): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/GetPosts",
      "public.entity.v2.GetPostsRequest",
      "public.entity.v2.GetPostsResponse",
      { post_ids: postIds, hydration_size: 1 /* HYDRATION_SIZE_SMALL */, ...input },
    );
  }

  /** Public profile by user id. */
  getUserProfile(userId: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.UserService/GetUserProfile",
      "public.entity.v2.GetUserProfileRequest",
      "public.entity.v2.GetUserProfileResponse",
      { user_id: userId },
    );
  }

  /** Own interests. */
  getUserInterest(): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.UserService/GetUserInterest",
      "public.entity.v2.GetUserInterestRequest",
      "public.entity.v2.GetUserInterestResponse",
      {},
    );
  }

  /** Interest search (empty request = defaults). */
  searchInterest(input: Record<string, unknown> = {}): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.UserService/SearchInterest",
      "public.entity.v2.SearchInterestRequest",
      "public.entity.v2.SearchInterestResponse",
      input,
    );
  }

  // ---- Posts: creation (public.entity.v2) ----

  /**
   * Create a post. WRITE — publishes to the account.
   * Live-verified 2026-12-16 (black test post): primary/secondary are
   * the uploaded mp4 SignedMedia, primary/secondary_placeholder the
   * webp previews; type TYPE_REAL (2), visibility VISIBILITY_FRIENDS
   * (2), format FORMAT_DEFAULT (1), origin ORIGIN_OWN (1).
   * SignedMedia: {url (CDN url), width, height, type (1 image / 2
   * video), bucket, path, signature (X-Goog-Signature of the upload URL)}.
   * taken_at: {seconds, nanos}.
   */
  createPost(input: CreatePostInput): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/CreatePost",
      "public.entity.v2.CreatePostRequest",
      "public.entity.v2.CreatePostResponse",
      input,
    );
  }

  // ---- Activity (public.activity.v2) ----

  /** Activity feed (likes, comments, friend requests...). */
  getActivityFeed(input: Record<string, unknown> = {}): Promise<GrpcObject> {
    return this.call(
      "public.activity.v2.ActivityService/GetActivityFeed",
      "public.activity.v2.GetActivityFeedRequest",
      "public.activity.v2.GetActivityFeedResponse",
      input,
    );
  }

  // ---- Chat (chat.core.v1) — read-only methods verified live ----

  /** Conversations by id (with user profiles hydrated). */
  getConversationsById(conversationIds: string[]): Promise<GrpcObject> {
    return this.call(
      "chat.core.v1.ChatCoreService/GetConversationsById",
      "chat.core.v1.GetConversationsByIdRequest",
      "chat.core.v1.GetConversationsByIdResponse",
      { conversations_ids: conversationIds.map((id) => ({ id })), hydrate_user_profiles: true },
    );
  }

  /** Conversation feed (paged list). */
  getConversationFeed(pageSize = 30): Promise<GrpcObject> {
    return this.call(
      "chat.core.v1.ChatCoreService/GetConversationFeed",
      "chat.core.v1.GetConversationFeedRequest",
      "chat.core.v1.GetConversationFeedResponse",
      { page_size: pageSize },
    );
  }

  /** Messages of a conversation. latestSeqNum 0 starts from the newest. */
  getMessages(
    conversationId: string,
    opts: { latestSeqNum?: string | number; pageSize?: number; direction?: number } = {},
  ): Promise<GrpcObject> {
    return this.call(
      "chat.core.v1.ChatCoreService/GetMessages",
      "chat.core.v1.GetMessagesRequest",
      "chat.core.v1.GetMessagesResponse",
      {
        // uint64 fields must be JS numbers (not strings) for protobufjs verify.
        latest_seq_num: Number(opts.latestSeqNum ?? 0),
        page_size: Number(opts.pageSize ?? 100),
        direction: opts.direction ?? 1, // DIRECTION_FORWARDS
        conversation_id: { id: conversationId },
      },
    );
  }

  /**
   * Send a chat message. WRITE — changes the user's account state.
   * Implemented for completeness; never called by verification scripts.
   */
  async sendMessage(conversationId: string, text: string): Promise<GrpcObject> {
    const root = await this.root();
    const textType = lookupType(root, "chat.core.v1.TextContent");
    const contents = textType.encode(textType.create({ text })).finish();
    const session = this.client.auth.getSession();
    return this.call(
      "chat.core.v1.ChatCoreService/SendMessage",
      "chat.core.v1.SendMessageRequest",
      "chat.core.v1.SendMessageResponse",
      {
        envelope: {
          header: { conversation_id: { id: conversationId }, user_id: { id: session?.uid ?? "" } },
          body: { type: 1 /* BODY_TYPE_TEXT (numeric: protobufjs verify rejects string names) */, contents },
        },
        deduplication_info: { id: Math.floor(Math.random() * 2 ** 31), is_retry: false },
      },
    );
  }

  // ---- Relationships / content / memories / streaks ----

  /** Closest friends list. */
  getClosestFriends(): Promise<GrpcObject> {
    return this.call(
      "public.relationship.v2.ClosestFriendsService/GetClosestFriends",
      "public.relationship.v2.GetClosestFriendsRequest",
      "public.relationship.v2.GetClosestFriendsResponse",
      {},
    );
  }

  /**
   * Relationship edges for targets. GraphType numbers:
   * BLOCK=2, FRIENDS=13, FRIEND_REQUESTS=16.
   */
  getUserRelationships(targetIds: string[], graphTypes: number[]): Promise<GrpcObject> {
    return this.call(
      "public.relationship.v2.RelationshipService/GetUserRelationships",
      "public.relationship.v2.GetUserRelationshipsRequest",
      "public.relationship.v2.GetUserRelationshipsResponse",
      { target_ids: targetIds, graph_types: graphTypes },
    );
  }

  /** Create a relationship edge (e.g. BLOCK=2, FRIEND_REQUESTS=16). */
  createRelationship(targetId: string, graphType: number): Promise<GrpcObject> {
    return this.call(
      "public.relationship.v2.RelationshipService/CreateRelationship",
      "public.relationship.v2.CreateRelationshipRequest",
      "public.relationship.v2.CreateRelationshipResponse",
      { target_id: targetId, graph_type: graphType },
    );
  }

  /** Delete a relationship edge (FRIENDS=13 to unfriend, BLOCK=2 to unblock). */
  deleteRelationship(targetId: string, graphType: number): Promise<GrpcObject> {
    return this.call(
      "public.relationship.v2.RelationshipService/DeleteRelationship",
      "public.relationship.v2.DeleteRelationshipRequest",
      "public.relationship.v2.DeleteRelationshipResponse",
      { target_id: targetId, graph_type: graphType },
    );
  }

  /** Album by id. */
  getAlbum(albumId: string): Promise<GrpcObject> {
    return this.call(
      "public.content.v2.AlbumService/GetAlbum",
      "public.content.v2.GetAlbumRequest",
      "public.content.v2.GetAlbumResponse",
      { id: albumId },
    );
  }

  /** Pinned album of a user. */
  getPinsAlbum(userId: string): Promise<GrpcObject> {
    return this.call(
      "public.content.v2.AlbumService/GetPinsAlbum",
      "public.content.v2.GetPinsAlbumRequest",
      "public.content.v2.GetPinsAlbumResponse",
      { user_id: userId },
    );
  }

  /** Album feed (posts inside an album). */
  getAlbumFeed(albumId: string): Promise<GrpcObject> {
    return this.call(
      "public.content.v2.AlbumContentService/GetAlbumFeed",
      "public.content.v2.GetAlbumFeedRequest",
      "public.content.v2.GetAlbumFeedResponse",
      { album_id: albumId },
    );
  }

  /** Memories feed (own, when user_id is empty). */
  getMemoriesFeed(input: Record<string, unknown> = {}): Promise<GrpcObject> {
    return this.call(
      "public.memories.v2.MemoriesService/GetMemoriesFeed",
      "public.memories.v2.GetMemoriesFeedRequest",
      "public.memories.v2.GetMemoriesFeedResponse",
      input,
    );
  }

  /** Streak compensation days. */
  getCompensationDays(): Promise<GrpcObject> {
    return this.call(
      "public.streaks.v2.StreaksService/GetCompensationDays",
      "public.streaks.v2.GetCompensationDaysRequest",
      "public.streaks.v2.GetCompensationDaysResponse",
      {},
    );
  }

  // ---- Comments (public.entity.v2.PostService) ----
  // NOTE: there is NO comment-edit RPC anywhere in the ogma protos
  // (verified 2026-12-16: PostService + interaction.v2 CommentService
  // both have only Create/Delete/List). Comments can only be
  // created and deleted, never edited.

  /** Create a comment on a post. WRITE. */
  createComment(postId: string, content: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/CreatePostComment",
      "public.entity.v2.CreatePostCommentRequest",
      "public.entity.v2.CreatePostCommentResponse",
      { post_id: postId, content },
    );
  }

  /** Delete a comment. WRITE. */
  deleteComment(postId: string, commentId: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/DeletePostComment",
      "public.entity.v2.DeletePostCommentRequest",
      "public.entity.v2.DeletePostCommentResponse",
      { post_id: postId, comment_id: commentId },
    );
  }

  /** List comments on a post. */
  getPostComments(postId: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/GetPostComments",
      "public.entity.v2.GetPostCommentsRequest",
      "public.entity.v2.GetPostCommentsResponse",
      { post_id: postId },
    );
  }

  // ---- RealMojis (public.entity.v2.PostService) ----
  // Verified live 2026-12-16 (see docs/resolve-open-items.md).
  // CreatePostRealmoji takes {post_id, emoji, media?: SignedMedia};
  // media is required for a photo RealMoji, omitted for instant (emoji-only).

  /** Post a RealMoji on a post. WRITE. */
  createPostRealmoji(postId: string, emoji: string, media?: Record<string, unknown>): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/CreatePostRealmoji",
      "public.entity.v2.CreatePostRealmojiRequest",
      "public.entity.v2.CreatePostRealmojiResponse",
      media ? { post_id: postId, emoji, media } : { post_id: postId, emoji },
    );
  }

  /** Delete the own RealMoji on a post. WRITE. */
  deletePostRealmoji(postId: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/DeletePostRealmoji",
      "public.entity.v2.DeletePostRealmojiRequest",
      "public.entity.v2.DeletePostRealmojiResponse",
      { post_id: postId },
    );
  }

  /** List RealMojis on a post. */
  getPostRealmojis(postId: string): Promise<GrpcObject> {
    return this.call(
      "public.entity.v2.PostService/GetPostRealmojis",
      "public.entity.v2.GetPostRealmojisRequest",
      "public.entity.v2.GetPostRealmojisResponse",
      { post_id: postId },
    );
  }

  // ---- Unified RealMojis (entity.post.v1.UnifiedPostService) ----
  // The public v2 CreatePostRealmoji returns 2xx {} but stores nothing
  // (own post AND friend post, media + emoji-only, verified 2026-12-16).
  // The v1 UnifiedPostService is the current app path (RealmojiEntry with
  // Media {bucket, path, width, height, type} + Emoji {emoji, type}).

  /**
   * Post a RealMoji via the unified v1 service. WRITE.
   * Accepts either positional args or a single options object.
   */
  createUnifiedPostRealmoji(input: UnifiedPostRealmojiInput): Promise<GrpcObject>;
  createUnifiedPostRealmoji(
    postId: string,
    emoji: string,
    emojiType: number,
    media?: Record<string, unknown>,
  ): Promise<GrpcObject>;
  createUnifiedPostRealmoji(
    postIdOrInput: string | UnifiedPostRealmojiInput,
    emoji?: string,
    emojiType?: number,
    media?: Record<string, unknown>,
  ): Promise<GrpcObject> {
    const input: UnifiedPostRealmojiInput =
      typeof postIdOrInput === "string"
        ? { postId: postIdOrInput, emoji: emoji ?? "", emojiType: emojiType ?? 1, media }
        : postIdOrInput;
    const realmoji: Record<string, unknown> = { emoji: { emoji: input.emoji, type: input.emojiType } };
    if (input.media) realmoji.media = input.media;
    return this.call(
      "entity.post.v1.UnifiedPostService/CreateUnifiedPostRealmoji",
      "entity.post.v1.CreateUnifiedPostRealmojiRequest",
      "entity.post.v1.CreateUnifiedPostRealmojiResponse",
      { post_id: { id: input.postId }, realmoji },
    );
  }

  /** List RealMojis on a post via the unified v1 service. */
  getUnifiedPostRealmojis(postId: string): Promise<GrpcObject> {
    return this.call(
      "entity.post.v1.UnifiedPostService/GetUnifiedPostRealmojis",
      "entity.post.v1.GetUnifiedPostRealmojisRequest",
      "entity.post.v1.GetUnifiedPostRealmojisResponse",
      { post_id: { id: postId }, limit: 50 },
    );
  }

  /** Delete the own RealMoji on a post via the unified v1 service. WRITE. */
  deleteUnifiedPostRealmoji(postId: string, realmojiId: string): Promise<GrpcObject> {
    return this.call(
      "entity.post.v1.UnifiedPostService/DeleteUnifiedPostRealmoji",
      "entity.post.v1.DeleteUnifiedPostRealmojiRequest",
      "entity.post.v1.DeleteUnifiedPostRealmojiResponse",
      { post_id: { id: postId }, realmoji_id: { id: realmojiId } },
    );
  }

  // ---- Media upload URLs (media.upload.v1.MediaUploadService) ----

  /**
   * Obtain signed upload URLs. Type numbers:
   * 1 CHAT_POST, 2 CHAT_INSTANT_REALMOJI, 3 CHAT_CAMERA_ROLL,
   * 4 CHAT_CAMERA_ROLL_THUMBNAIL, 5 CHAT_IMAGE, 6 VOICE_NOTE, 7 CHAT_VIDEO.
   * Read-only in itself (only returns URLs; nothing is uploaded).
   */
  createUploadUrls(type: number, mimeType: string): Promise<GrpcObject> {
    return this.call(
      "media.upload.v1.MediaUploadService/CreateUploadUrls",
      "media.upload.v1.CreateUploadUrlsRequest",
      "media.upload.v1.CreateUploadUrlsResponse",
      { type, mime_type: mimeType },
    );
  }

  // ---- Realtime stream (realtime.core.v1.RealTimeStreamService) ----

  /**
   * Open the bidirectional realtime stream, send `initialRequests`
   * (StreamRequest payloads), listen for `listenMs`, and return the
   * decoded StreamResponse objects received. The stream is closed by
   * the client after listenMs. Verified live 2026-12-16 (see
   * docs/resolve-open-items.md).
   */
  async streamRealtime(
    initialRequests: Record<string, unknown>[],
    listenMs: number,
  ): Promise<{ received: GrpcObject[]; grpcStatus: number | null }> {
    const root = await this.root();
    const reqType = lookupType(root, "realtime.core.v1.StreamRequest");
    const resType = lookupType(root, "realtime.core.v1.StreamResponse");
    const frames: Uint8Array[] = initialRequests.map((p) => {
      const err = reqType.verify(p);
      if (err) throw new Error(`stream request verify failed: ${err}`);
      return reqType.encode(reqType.create(p)).finish();
    });
    const received: GrpcObject[] = [];
    const { grpcStatus } = await this.grpc.stream(
      "realtime.core.v1.RealTimeStreamService/Stream",
      frames,
      listenMs,
      (bytes) => {
        try {
          const decoded = resType.decode(bytes);
          received.push(
            resType.toObject(decoded, {
              longs: String,
              enums: String,
              bytes: String,
              arrays: true,
              objects: true,
            }) as GrpcObject,
          );
        } catch {
          /* undecodable frame — ignore */
        }
      },
    );
    return { received, grpcStatus };
  }
}
