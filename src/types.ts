/** Shared types for OpenBeReal. */

export interface BeRealSession {
  /** BeReal access token (JWT, ~1h). Sent as `Authorization: Bearer`. */
  accessToken: string;
  /** Opaque refresh token (long-lived). */
  refreshToken: string;
  /** UID of the signed-in user (from JWT `user_id`). */
  uid: string;
  /** Unix ms when accessToken expires (from JWT `exp`). */
  accessTokenExpiresAt: number;
  /** Device id used for `bereal-device-id` + signature. */
  deviceId: string;
  savedAt: number;
}

export interface UserProfile {
  id: string;
  username?: string;
  fullname?: string;
  profilePicture?: { url?: string; width?: number; height?: number };
  biography?: string;
  location?: string;
  creationDate?: string;
  isPrivate?: boolean;
  [key: string]: unknown;
}

export interface PostMedia {
  url: string;
  width?: number;
  height?: number;
  mediaType?: "image" | "video";
}

export interface RealMoji {
  id?: string;
  emoji: string;
  uid: string;
  username?: string;
  uri?: string;
  type?: string;
  isInstant?: boolean;
}

export interface PostComment {
  id: string;
  uid: string;
  username?: string;
  content: string;
  creationDate?: string;
}

export interface Post {
  id: string;
  userId?: string;
  username?: string;
  userName?: string;
  primary?: PostMedia;
  secondary?: PostMedia;
  caption?: string;
  location?: { latitude: number; longitude: number };
  creationDate?: string;
  takenAt?: string;
  retakeCounter?: number;
  isLate?: boolean;
  lateInSeconds?: number;
  isPublic?: boolean;
  realMojis?: RealMoji[];
  comments?: PostComment[];
  postType?: string;
  visibility?: string[];
  [key: string]: unknown;
}

export interface FriendFeed {
  userPosts?: Post | null;
  friendsPosts?: Post[];
  remainingPosts?: number;
  [key: string]: unknown;
}

export interface FriendRequest {
  id: string;
  username?: string;
  fullname?: string;
  status?: string;
  [key: string]: unknown;
}

export interface UploadUrlResponse {
  url: string;
  fields?: Record<string, string>;
  [key: string]: unknown;
}

export interface OtpSession {
  /** Vonage request id returned by request-code. */
  vonageRequestId: string;
  status: string;
  /** Phone number the code was sent to (E.164). */
  phoneNumber: string;
}

export interface TermsEntry {
  code: string;
  status: string;
  signedAt?: string;
  termUrl: string;
  version: string;
}

export interface ServerSettings {
  mandatoryVersions: { ios: string; android: string };
  recommendedVersions: { ios: string; android: string };
  storage: { bucket: string };
  featureFlags: Record<string, boolean>;
  [key: string]: unknown;
}

export interface MultiFormatUploadUrl {
  url: string;
  expireAt: string;
  bucket: string;
  path: string;
  headers: { "Cache-Control": string; "Content-Type": string; "x-goog-content-length-range": string };
}

/**
 * Minimal logger the client can write to. All methods are optional
 * and the default is silent — the library never logs on its own.
 * Pass e.g. `{ debug: console.debug, info: console.info, warn: console.warn, error: console.error }`
 * or a subset of it.
 */
export interface BeRealLogger {
  debug?: (message: string, ...args: unknown[]) => void;
  info?: (message: string, ...args: unknown[]) => void;
  warn?: (message: string, ...args: unknown[]) => void;
  error?: (message: string, ...args: unknown[]) => void;
}

/** Signed GCS media reference used by ogma CreatePost / RealMoji calls. */
export interface SignedMedia {
  /** CDN url, e.g. https://cdn-us1.bereal.network/<path>. */
  url: string;
  width: number;
  height: number;
  /** 1 = image, 2 = video. */
  type: number;
  bucket: string;
  path: string;
  /** X-Goog-Signature of the upload URL the bytes were PUT to. */
  signature: string;
  [key: string]: unknown;
}

/** Input for `ogma.createPost`. Extra proto fields pass through as-is. */
export interface CreatePostInput {
  primary: SignedMedia;
  secondary: SignedMedia;
  primary_placeholder?: SignedMedia;
  secondary_placeholder?: SignedMedia;
  /** `{ seconds, nanos }` — when the photo was taken. */
  taken_at?: { seconds: number; nanos: number };
  /** Numeric enum values: type 2 = TYPE_REAL, visibility 2 = FRIENDS, format 1 = DEFAULT, origin 1 = OWN. */
  type?: number;
  visibility?: number;
  format?: number;
  origin?: number;
  retake_counter?: number;
  caption?: string;
  location?: { latitude: number; longitude: number };
  [key: string]: unknown;
}

/** Options-object form of `ogma.createUnifiedPostRealmoji`. */
export interface UnifiedPostRealmojiInput {
  postId: string;
  emoji: string;
  /** Numeric emoji type (1 = standard). */
  emojiType: number;
  media?: Record<string, unknown>;
}
