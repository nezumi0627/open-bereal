/**
 * Formal all-API test flow (2026-12-16).
 *
 * Covers: ogma read-only 14 methods + REST verified GETs + MediaUploadService
 * + RealTimeStreamService (config message), then writes
 * (black test post create, comment, caption, visibility, audience, tags,
 * music, realmoji probe, friend request, message, profile change incl.
 * profile picture via verified multipart 512x512 path) — and ALWAYS restores
 * afterwards (try/finally): test message unsent, comment deleted, post
 * deleted, profile restored. Anything not restored is listed at the end.
 * Profile-picture restore is verified by BYTE comparison, not URL equality
 * (the server issues a new CDN path on re-upload — verified 2026-12-16).
 *
 * Run:  bun test-all.ts
 * Env:  TARGET_USERNAME (default nozomi_2011)
 *       MESSAGE_FILE (default test-assets/message-to-nozomi.txt)
 *       SKIP_MESSAGE=1 / SKIP_PROFILE=1 / SKIP_FRIEND=1 to skip parts.
 *       DRY_WRITES=1 to run the read sweep only (no writes at all).
 *
 * Results: local/test-flow-run/<timestamp>/results.json
 * Backup:  local/test-flow-run/<timestamp>/backup.json + profile picture.
 * Docs:    docs/test-flow.md
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { BeRealClient, loadLocalSecrets } from "./src/index.js";

// Secrets are NOT bundled with this library: they come from your own
// secrets.local.json (see docs/EXTRACT-SECRETS.md), environment
// variables, or the { secrets } constructor option. The flow needs
// them for token refresh (client_secret) and request signing
// (HMAC key), so it fails fast here instead of mid-run.
const secrets = await loadLocalSecrets();

const TARGET_USERNAME = process.env.TARGET_USERNAME ?? "nozomi_2011";
const MESSAGE_FILE = process.env.MESSAGE_FILE ?? "test-assets/message-to-nozomi.txt";
const SKIP_MESSAGE = process.env.SKIP_MESSAGE === "1";
const SKIP_PROFILE = process.env.SKIP_PROFILE === "1";
const SKIP_FRIEND = process.env.SKIP_FRIEND === "1";
const DRY_WRITES = process.env.DRY_WRITES === "1";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const RUN_DIR = `local/test-flow-run/${stamp}`;
await mkdir(RUN_DIR, { recursive: true });

interface Step { step: string; status: string; detail: string }
const results: Step[] = [];
function log(step: string, status: string, detail = "") {
  results.push({ step, status, detail });
  console.log(`[${status}] ${step} ${detail}`);
}
// Never let private profile fields (birthdate, phone, email) leak into
// results.json / logs: getMe once dumped a raw birthdate into the detail
// (2026-12-16, redacted after the fact). Redact before logging.
const SENSITIVE_KEYS = ["birthdate", "dateofbirth", "phonenumber", "phone", "email"];
function redactDetail(detail: string): string {
  let out = detail;
  for (const k of SENSITIVE_KEYS) {
    out = out.replace(new RegExp(`("${k}"\\s*:\\s*")[^"]*(")`, "gi"), `$1[redacted]$2`);
    out = out.replace(new RegExp(`(${k}\\s*[:=]\\s*)\\S+`, "gi"), `$1[redacted]`);
  }
  return out;
}
async function tryCall<T>(step: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    const v = await fn();
    log(step, "OK", redactDetail(typeof v === "string" ? v : (JSON.stringify(v) ?? "").slice(0, 200)));
    return v;
  } catch (e) {
    log(step, "FAIL", e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300));
    return null;
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const s = (v: unknown) => (JSON.stringify(v ?? null) ?? "").slice(0, 200);

// created-state tracker — everything here MUST be undone in cleanup()
const created: {
  postId: string | null; commentId: string | null;
  conversationId: string | null; messageSeq: number | null;
  friendRequestSent: boolean; targetId: string | null;
  profileChanged: boolean; pictureChanged: boolean;
} = { postId: null, commentId: null, conversationId: null, messageSeq: null, friendRequestSent: false, targetId: null, profileChanged: false, pictureChanged: false };
let backup: { username: string; fullname: string; profilePictureUrl: string | null } | null = null;

const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0", secrets });

async function getPost(postId: string): Promise<Record<string, unknown> | null> {
  const res = (await client.ogma.getPosts([postId])) as Record<string, unknown>;
  const posts = ((res.entities as Record<string, unknown> | undefined)?.posts as Record<string, unknown>[] | undefined) ?? [];
  return posts.find((p) => p.id === postId) ?? null;
}
async function getComments(postId: string): Promise<Record<string, unknown>[]> {
  const res = await client.ogma.call("public.entity.v2.PostService/GetPostComments", "public.entity.v2.GetPostCommentsRequest", "public.entity.v2.GetPostCommentsResponse", { post_id: postId });
  return (res.comments as Record<string, unknown>[] | undefined) ?? [];
}

async function cleanup(): Promise<string[]> {
  const unrestored: string[] = [];
  const uid = client.auth.getSession()?.uid ?? "";
  // 1. unsend the test message (UpdateMessage delete for_everyone)
  if (created.messageSeq !== null && created.conversationId) {
    const r = await tryCall("restore.message-unsend", () =>
      client.ogma.call("chat.core.v1.ChatCoreService/UpdateMessage", "chat.core.v1.UpdateMessageRequest", "chat.core.v1.UpdateMessageResponse",
        { conversation_id: { id: created.conversationId }, seq_num: created.messageSeq, delete: { for_everyone: true } }),
    );
    if (!r) unrestored.push("test message could not be unsent");
  }
  // 2. cancel a newly-sent friend request if still pending
  if (created.friendRequestSent && created.targetId) {
    const sent = await tryCall("restore.friend-request-cancel", () => client.relationships.cancelFriendRequest(created.targetId!));
    if (!sent) unrestored.push("friend request could not be cancelled (may already be accepted)");
  }
  // 3. delete the test comment if still present
  if (created.commentId && created.postId) {
    const list = await getComments(created.postId).catch(() => []);
    if (list.some((c) => c.id === created.commentId)) {
      const r = await tryCall("restore.comment-delete", () =>
        client.ogma.call("public.entity.v2.PostService/DeletePostComment", "public.entity.v2.DeletePostCommentRequest", "public.entity.v2.DeletePostCommentResponse",
          { post_id: created.postId, comment_id: created.commentId }),
      );
      if (!r) unrestored.push("test comment could not be deleted");
    }
  }
  // 4. delete the test post (NOTE: REST DELETE returns an empty body,
  // so a null result means success, not failure — verify via GetPosts.)
  if (created.postId) {
    try {
      await client.delete(`content/posts/${created.postId}`);
      log("restore.post-delete", "OK", "DELETE returned (empty body = success)");
    } catch (e) {
      log("restore.post-delete", "FAIL", e instanceof Error ? e.message.slice(0, 200) : String(e));
      unrestored.push("test post DELETE threw");
    }
    await sleep(1500);
    const gone = await getPost(created.postId);
    if (gone) unrestored.push("test post still returned by GetPosts after DELETE");
    else log("restore.post-delete-verify", "OK", "post gone");
  }
  // 5. restore profile (fullname, then picture if it was changed)
  if (backup) {
    if (created.profileChanged) {
      const r = await tryCall("restore.profile-fullname", () => client.person.updateProfile({ fullname: backup!.fullname } as never));
      if (r) {
        await sleep(1200);
        const me = await client.person.getMe();
        if (me.fullname !== backup.fullname) unrestored.push("fullname restore mismatch");
        else log("restore.profile-fullname-verify", "OK", `fullname=${me.fullname}`);
      } else unrestored.push("fullname restore call failed");
    }
    if (created.pictureChanged) {
      // Restore via the same verified multipart path. NOTE: the server
      // issues a NEW CDN path on re-upload, so the URL will differ from
      // the backup — verify by BYTE comparison, not URL equality.
      const ext = backup.profilePictureUrl?.includes(".webp") ? "webp" : "jpg";
      try {
        const orig = await readFile(`${RUN_DIR}/profile-picture.${ext}`);
        const fd = new FormData();
        fd.append("file", new File([orig as unknown as BlobPart], `profile.${ext}`, { type: ext === "webp" ? "image/webp" : "image/jpeg" }));
        const res = await fetch("https://mobile-l7.bereal.com/api/person/me/profile-picture", {
          method: "PUT",
          headers: { ...(await client.ogmaHeaders()) },
          body: fd,
        });
        if (!res.ok) unrestored.push(`profile picture restore PUT failed: HTTP ${res.status}`);
        else {
          await sleep(1500);
          const meNow = await client.person.getMe();
          const urlNow = (meNow.profilePicture as { url?: string } | undefined)?.url ?? null;
          if (urlNow) {
            const cur = Buffer.from(await (await fetch(urlNow)).arrayBuffer());
            if (cur.equals(orig)) log("restore.profile-picture", "OK", "restored bytes identical to backup (URL differs — new CDN path on re-upload)");
            else unrestored.push("profile picture bytes differ from backup after restore");
          } else unrestored.push("profile picture missing after restore");
        }
      } catch (e) {
        unrestored.push(`profile picture restore error: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const me = await client.person.getMe();
    const picUrl = (me.profilePicture as { url?: string } | undefined)?.url ?? null;
    let picMatch = picUrl === backup.profilePictureUrl;
    if (created.pictureChanged && picUrl) {
      // URL changes on re-upload; compare bytes against the saved backup.
      const ext = backup.profilePictureUrl?.includes(".webp") ? "webp" : "jpg";
      const orig = await readFile(`${RUN_DIR}/profile-picture.${ext}`).catch(() => null);
      if (orig) {
        const cur = Buffer.from(await (await fetch(picUrl)).arrayBuffer());
        picMatch = cur.equals(orig);
      } else picMatch = false;
    }
    if (me.username !== backup.username || me.fullname !== backup.fullname || !picMatch) {
      unrestored.push("final profile does not match backup");
    } else {
      log("restore.final-profile-match", "OK", "username/fullname/picture match backup");
    }
  }
  void uid;
  return unrestored;
}

let unrestored: string[] = [];
try {
  // ---------- 0. session ----------
  await client.auth.loadSavedSession();
  let session = client.auth.getSession();
  if (!session) throw new Error("no saved session — log in first (bun examples/login.ts)");
  if (session.accessTokenExpiresAt < Date.now() + 60_000) {
    await client.auth.refresh();
    session = client.auth.getSession()!;
  }
  const UID = session.uid;
  log("setup.session", "OK", "uid prefix " + UID.slice(0, 8));

  // ---------- 1. backup ----------
  const me = await client.person.getMe();
  backup = {
    username: me.username,
    fullname: me.fullname,
    profilePictureUrl: (me.profilePicture as { url?: string } | undefined)?.url ?? null,
  };
  await writeFile(`${RUN_DIR}/backup.json`, JSON.stringify(backup, null, 2));
  if (backup.profilePictureUrl) {
    const pic = await fetch(backup.profilePictureUrl);
    const ext = backup.profilePictureUrl.includes(".webp") ? "webp" : "jpg";
    await writeFile(`${RUN_DIR}/profile-picture.${ext}`, Buffer.from(await pic.arrayBuffer()));
    log("backup.picture", "OK", `saved profile-picture.${ext}`);
  }
  log("backup.profile", "OK", `username=${backup.username} fullname=${backup.fullname}`);

  // ---------- 2. read sweep ----------
  const reads: [string, () => Promise<unknown>][] = [
    ["read.ogma.getHomeFeed", () => client.ogma.getHomeFeed()],
    ["read.ogma.getMyState", () => client.ogma.getMyState()],
    ["read.ogma.getUserInterest", () => client.ogma.getUserInterest()],
    ["read.ogma.searchInterest", () => client.ogma.searchInterest()],
    ["read.ogma.getActivityFeed", () => client.ogma.getActivityFeed()],
    ["read.ogma.getConversationFeed", () => client.ogma.getConversationFeed(5)],
    ["read.ogma.getClosestFriends", () => client.ogma.getClosestFriends()],
    ["read.ogma.getPinsAlbum", () => client.ogma.getPinsAlbum(UID)],
    ["read.ogma.getMemoriesFeed", () => client.ogma.getMemoriesFeed()],
    ["read.ogma.getCompensationDays", () => client.ogma.getCompensationDays()],
    ["read.rest.getMe", () => client.person.getMe()],
    ["read.rest.getTerms", () => client.person.getTerms()],
    ["read.rest.getSettings", () => client.misc.getSettings()],
    ["read.rest.getNotificationPushSettings", () => client.misc.getNotificationPushSettings()],
    ["read.rest.getFriendsV1", () => client.feeds.getFriendsV1()],
    ["read.rest.getMemories", () => client.feeds.getMemories()],
    ["read.rest.getFriendsOfFriends", () => client.feeds.getFriendsOfFriends()],
    ["read.rest.getUserStats", () => client.feeds.getUserStats()],
    ["read.rest.getRecommendationsContacts", () => client.feeds.getRecommendationsContacts()],
    ["read.rest.getFriends", () => client.relationships.getFriends()],
    ["read.rest.getSentRequests", () => client.relationships.getSentRequests()],
    ["read.rest.getReceivedRequests", () => client.relationships.getReceivedRequests()],
    ["read.rest.getUnblurs", () => client.content.getUnblurs()],
    ["read.ogma.mediaUploadUrls.chat-post", () => client.ogma.createUploadUrls(1, "video/mp4")],
    ["read.ogma.mediaUploadUrls.instant-realmoji", () => client.ogma.createUploadUrls(2, "image/png")],
    ["read.ogma.mediaUploadUrls.chat-image", () => client.ogma.createUploadUrls(5, "image/png")],
    ["read.ogma.mediaUploadUrls.chat-video", () => client.ogma.createUploadUrls(7, "video/mp4")],
    ["read.ogma.stream.config", async () => {
      const r = await client.ogma.streamRealtime([], 5_000);
      return `received=${r.received.length} types=${r.received.map((m) => String(m.type)).join(",")}`;
    }],
  ];
  for (const [name, fn] of reads) await tryCall(name, fn);
  // GetPosts/GetUserProfile/GetMessages need ids — cover via the post + a conversation below.
  await tryCall("read.ogma.getUserProfile", () => client.ogma.getUserProfile(UID));

  if (DRY_WRITES) {
    log("flow", "OK", "DRY_WRITES=1 — read sweep only, no writes performed, nothing to restore");
  } else {
    // ---------- 3. create black test post ----------
    const mp4 = await readFile("test-assets/black.mp4");
    const webp = await readFile("test-assets/black.webp");
    const { data: urls } = await client.content.getMultiFormatUploadUrl(["video/mp4", "video/mp4"]);
    if (urls.length !== 4) throw new Error(`expected 4 upload URLs, got ${urls.length}`);
    const files = [mp4, webp, mp4, webp];
    for (let i = 0; i < 4; i++) {
      const u = urls[i];
      const res = await fetch(u.url, {
        method: "PUT",
        headers: { "Content-Type": u.headers["Content-Type"], "Cache-Control": u.headers["Cache-Control"], "x-goog-content-length-range": u.headers["x-goog-content-length-range"] },
        body: files[i] as unknown as BodyInit,
      });
      if (!res.ok) throw new Error(`upload[${i}] failed: HTTP ${res.status}`);
    }
    log("post.upload", "OK", "4 signed-URL uploads, HTTP 200");
    const sig = (u: { url: string; bucket: string; path: string }, type: number) => ({
      url: `https://cdn-us1.bereal.network/${u.path}`, width: 1080, height: 1440, type, bucket: u.bucket, path: u.path,
      signature: new URL(u.url).searchParams.get("X-Goog-Signature") ?? "",
    });
    const now = Date.now();
    const created2 = await client.ogma.createPost({
      primary: sig(urls[0], 2), primary_placeholder: sig(urls[1], 1),
      secondary: sig(urls[2], 2), secondary_placeholder: sig(urls[3], 1),
      taken_at: { seconds: Math.floor(now / 1000), nanos: (now % 1000) * 1_000_000 },
      type: 2, visibility: 2, format: 1, retake_counter: 0, origin: 1,
    }) as Record<string, unknown>;
    const post = created2.post as Record<string, unknown> | undefined;
    created.postId = (post?.id as string | undefined) ?? null;
    if (!created.postId) throw new Error("CreatePost returned no post id");
    log("post.create", "OK", `postId=${created.postId}`);
    await tryCall("read.ogma.getPosts", () => client.ogma.getPosts([created.postId!]));

    const postId = created.postId;
    const updatePost = (update: Record<string, unknown>) =>
      client.ogma.call("public.entity.v2.PostService/UpdatePost", "public.entity.v2.UpdatePostRequest", "public.entity.v2.UpdatePostResponse", { post_id: postId, update });
    const clearPost = (clear: Record<string, unknown>) =>
      client.ogma.call("public.entity.v2.PostService/UpdatePost", "public.entity.v2.UpdatePostRequest", "public.entity.v2.UpdatePostResponse", { post_id: postId, clear });

    // ---------- 4. comment ----------
    const c = await tryCall("write.comment.create", async () => {
      const r = await client.ogma.call("public.entity.v2.PostService/CreatePostComment", "public.entity.v2.CreatePostCommentRequest", "public.entity.v2.CreatePostCommentResponse", { post_id: postId, content: "テストコメント" });
      return `comment_id=${(r as Record<string, unknown>).comment_id}`;
    });
    if (c) {
      await sleep(1500);
      const list = await getComments(postId);
      const mine = list.find((x) => x.user_id === UID);
      created.commentId = (mine?.id as string | undefined) ?? null;
      log("write.comment.verify", mine ? "OK" : "FAIL", mine ? `id=${created.commentId}` : `${list.length} comments`);
    }
    log("write.comment.edit", "SKIP", "DEFINITIVE 2026-12-16: no comment-edit path exists — no Update RPC in PostService nor interaction.v2 CommentService (Create/Delete/List only), UpdatePost has no comment field, REST PUT/PATCH content/comments/{id} → 404");

    // ---------- 4b. realmoji probe (own post) ----------
    // ogma CreatePostRealmoji returns 2xx {} on the own post but stores
    // nothing (GetPostRealmojis stays 0, GetPosts hydration realmojis []).
    // The friend-post positive path was ATTEMPTED 2026-12-16 12:50–12:57
    // (local/write-tests/test-realmoji-{positive,unified,rest,instant}.ts)
    // and failed on EVERY path: ogma v2 create (media + emoji-only),
    // ogma v1 UnifiedPostService create (media + emoji-only), REST POST
    // content/realmojis (404), REST PUT instant/photo (400 on the friend
    // post too). No known RealMoji write path works; the "own-post only"
    // hypothesis is dead. This probe documents the own-post expectation.
    // REST PUT content/realmojis/instant is dead (HTTP 400).
    const rm = await tryCall("write.realmoji.ogma.emoji-only", () => client.ogma.createPostRealmoji(postId, "👍"));
    if (rm) {
      await sleep(1200);
      const rl = await client.ogma.getPostRealmojis(postId);
      const n = ((rl?.realmojis as unknown[]) ?? []).length;
      log("write.realmoji.own-post.verify", n === 0 ? "OK" : "FAIL", `own-post realmoji count=${n} (expected 0 — server ignores own-post reactions)`);
      await tryCall("write.realmoji.delete", () => client.ogma.deletePostRealmoji(postId));
    }

    // ---------- 5. post edits ----------
    await tryCall("write.post.caption.set", () => updatePost({ caption: "テストキャプション" }));
    await sleep(1200);
    let p = await getPost(postId);
    log("write.post.caption.verify", p?.caption === "テストキャプション" ? "OK" : "FAIL", `caption=${s(p?.caption)}`);
    await tryCall("write.post.caption.clear", () => clearPost({ caption: true }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.caption.clear-verify", !p?.caption ? "OK" : "FAIL", `caption=${s(p?.caption)}`);

    await tryCall("write.post.visibility.public", () => updatePost({ visibility: 1 }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.visibility.public-verify", s(p?.visibilities).includes("PUBLIC") ? "OK" : "FAIL", `vis=${s(p?.visibilities)}`);
    await tryCall("write.post.visibility.friends-restore", () => updatePost({ visibility: 2 }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.visibility.friends-verify", s(p?.visibilities).includes("FRIENDS") ? "OK" : "FAIL", `vis=${s(p?.visibilities)}`);

    await tryCall("write.post.audience.everyone", () => updatePost({ audience: 2 }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.audience.verify", String(p?.audience) === "AUDIENCE_EVERYONE" ? "OK" : "FAIL", `audience=${p?.audience}`);
    await tryCall("write.post.audience.restore", () => updatePost({ audience: 0 }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.audience.restore-verify", !p?.audience || String(p?.audience) === "AUDIENCE_UNSPECIFIED" ? "OK" : "FAIL", `audience=${p?.audience}`);

    // tags: CreatePostTags (proper path) with full Tag fields; fallback UpdatePost tag_mentions
    const friendsRaw = await tryCall("write.tag.find-friend", () => client.relationships.getFriends());
    const friendList = (Array.isArray(friendsRaw) ? friendsRaw : ((friendsRaw as unknown as { data?: { id: string; username: string }[] })?.data ?? [])) as { id: string; username: string }[];
    const tagTarget = friendList[0];
    if (tagTarget) {
      const tag = { targeted_user_id: tagTarget.id, type: 1, replace_text: `@${tagTarget.username}`, search_text: tagTarget.username, end_index: tagTarget.username.length + 1 };
      const tagged = await tryCall("write.post.tag.create", () =>
        client.ogma.call("public.entity.v2.PostService/CreatePostTags", "public.entity.v2.CreatePostTagsRequest", "public.entity.v2.CreatePostTagsResponse", { post_id: postId, tags: [tag] }),
      );
      if (!tagged) {
        await tryCall("write.post.tag.updatepost-fallback", () => updatePost({ tag_mentions: [{ targeted_user_id: tagTarget.id, type: 1 }] }));
      }
      await sleep(1500);
      p = await getPost(postId);
      const tags = (p?.tags as unknown[] | undefined) ?? [];
      log("write.post.tag.verify", tags.length > 0 ? "OK" : "FAIL", `tags=${s(tags)}`);
      await tryCall("write.post.tag.remove", () =>
        client.ogma.call("public.entity.v2.PostService/CreatePostTags", "public.entity.v2.CreatePostTagsRequest", "public.entity.v2.CreatePostTagsResponse",
          { post_id: postId, tags_to_remove: [{ targeted_user_id: tagTarget.id, type: 1 }] }),
      );
      await sleep(1200);
      p = await getPost(postId);
      const tags2 = (p?.tags as unknown[] | undefined) ?? [];
      log("write.post.tag.remove-verify", tags2.length === 0 ? "OK" : "FAIL", `tags=${s(tags2)}`);
    } else {
      log("write.post.tag", "SKIP", "no friends to tag");
    }

    // music (fabricated track accepted live 2026-12-16; no catalog validation observed)
    const music = { isrc: "USRC17607839", track: "Shake It Off", artist: "Taylor Swift", provider: 1, audio_type: 2, visibility: 1 };
    await tryCall("write.post.music.set", () => updatePost({ music }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.music.verify", p?.music ? "OK" : "FAIL", `music=${s(p?.music)}`);
    await tryCall("write.post.music.clear", () => clearPost({ music: true }));
    await sleep(1200);
    p = await getPost(postId);
    log("write.post.music.clear-verify", !p?.music ? "OK" : "FAIL", `music=${s(p?.music)}`);

    // ---------- 6. friend request + message ----------
    if (!SKIP_FRIEND) {
      let targetId: string | null = friendList.find((f) => f.username === TARGET_USERNAME)?.id ?? null;
      if (!targetId) {
        const convs = await tryCall("write.friend.find-conversations", () => client.ogma.getConversationFeed(30));
        const items = ((convs as unknown as Record<string, unknown> | null)?.feed as Record<string, unknown>[] | undefined) ?? [];
        for (const it of items) {
          const users = (it.users as Record<string, unknown>[] | undefined) ?? [];
          const hit = users.find((u) => u.username === TARGET_USERNAME);
          if (hit) { targetId = hit.id as string; break; }
        }
      }
      if (targetId) {
        created.targetId = targetId;
        const alreadyFriend = friendList.some((f) => f.id === targetId);
        if (alreadyFriend) {
          log("write.friend-request", "SKIP", `${TARGET_USERNAME} is already a friend — no request sent`);
        } else {
          const sent = await tryCall("write.friend-request.rest", () => client.relationships.sendFriendRequest(targetId!));
          if (sent) created.friendRequestSent = true;
          else {
            const og = await tryCall("write.friend-request.ogma", () =>
              client.ogma.call("public.relationship.v2.RelationshipService/CreateRelationship", "public.relationship.v2.CreateRelationshipRequest", "public.relationship.v2.CreateRelationshipResponse", { target_id: targetId, graph_type: 16 }),
            );
            if (og) created.friendRequestSent = true;
          }
        }
      } else {
        log("write.friend-request", "SKIP", `${TARGET_USERNAME} user id not resolvable (no username-search API)`);
      }
    }
    if (!SKIP_MESSAGE && created.targetId) {
      const messageText = (await readFile(MESSAGE_FILE, "utf-8")).trim();
      const convs2 = (await client.ogma.getConversationFeed(30)) as Record<string, unknown>;
      const items2 = (convs2.feed as Record<string, unknown>[] | undefined) ?? [];
      for (const it of items2) {
        const users = (it.users as Record<string, unknown>[] | undefined) ?? [];
        const conv = (it.conversation as Record<string, unknown> | undefined) ?? it;
        const cid = ((conv.conversation_id as Record<string, unknown> | undefined)?.id as string | undefined) ?? (conv.id as string | undefined);
        if (users.some((u) => u.id === created.targetId)) { created.conversationId = cid ?? null; break; }
      }
      if (!created.conversationId) {
        const made = await tryCall("write.message.create-conversation", () =>
          client.ogma.call("chat.core.v1.ChatCoreService/CreateConversation", "chat.core.v1.CreateConversationRequest", "chat.core.v1.CreateConversationResponse", { type: 1, participants: [{ id: created.targetId }] }),
        );
        const conv = (made as unknown as Record<string, unknown> | null)?.conversation as Record<string, unknown> | undefined;
        created.conversationId = ((conv?.conversation_id as Record<string, unknown> | undefined)?.id as string | undefined) ?? (conv?.id as string | undefined) ?? null;
      }
      if (created.conversationId) {
        const sentMsg = await tryCall("write.message.send", () => client.ogma.sendMessage(created.conversationId!, messageText));
        if (sentMsg) {
          created.messageSeq = Number((sentMsg as Record<string, unknown>).created_seq_num);
          await sleep(1500);
          const msgs = await tryCall("write.message.verify", () => client.ogma.getMessages(created.conversationId!, { direction: 1, pageSize: 10 }));
          const envs = ((msgs as unknown as Record<string, unknown> | null)?.envelopes as Record<string, unknown>[] | undefined) ?? [];
          log("write.message.verify-seq", envs.some((e) => Number(e.seq_num) === created.messageSeq) ? "OK" : "FAIL", `envelopes=${envs.length} seq=${created.messageSeq}`);
        }
      } else {
        log("write.message.send", "SKIP", "no conversation available");
      }
    }

    // ---------- 7. profile change ----------
    if (!SKIP_PROFILE && backup) {
      const testName = `${backup.fullname}テスト`;
      const ch = await tryCall("write.profile.fullname.set", () => client.person.updateProfile({ fullname: testName } as never));
      if (ch) {
        created.profileChanged = true;
        await sleep(1200);
        const me2 = await client.person.getMe();
        log("write.profile.fullname.verify", me2.fullname === testName ? "OK" : "FAIL", `fullname=${me2.fullname}`);
      }
      // VERIFIED 2026-12-16: PUT /person/me/profile-picture takes
      // multipart/form-data, field "file", webp/jpeg, max 1000px per side
      // (boundary found 2026-12-16 12:50 by binary search: 1000x1000 → 200,
      // 1001x1001 → 400 bad-image-resolution; jpeg same; tall 1000x1500 and
      // wide 1500x1000 also fail). Raw bytes → 400 file-not-found; PNG
      // multipart → 400 bad-mimetype; 512x512 webp → 200 (still used here).
      const blackSquare = await readFile("test-assets/black-square-512.webp");
      const pic = await tryCall("write.profile.picture.multipart", async () => {
        const fd = new FormData();
        fd.append("file", new File([blackSquare as unknown as BlobPart], "black-square-512.webp", { type: "image/webp" }));
        const res = await fetch("https://mobile-l7.bereal.com/api/person/me/profile-picture", {
          method: "PUT",
          headers: { ...(await client.ogmaHeaders()) },
          body: fd,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
        return `HTTP ${res.status}`;
      });
      if (pic) {
        created.pictureChanged = true;
        await sleep(1200);
        const me3 = await client.person.getMe();
        const url3 = (me3.profilePicture as { url?: string } | undefined)?.url ?? null;
        log("write.profile.picture.verify", url3 !== backup.profilePictureUrl ? "OK" : "FAIL", `changed=${url3 !== backup.profilePictureUrl}`);
      } else {
        log("write.profile.picture", "SKIP", "multipart 512x512 webp PUT failed — nothing changed, nothing to restore");
      }
    }
  }
} finally {
  // ---------- 8. restore (always, even on failure) ----------
  log("cleanup.start", "OK", "restoring all test writes…");
  unrestored = await cleanup();
  await writeFile(`${RUN_DIR}/results.json`, JSON.stringify({ ranAt: stamp, target: TARGET_USERNAME, results, unrestored }, null, 2));
  const ok = results.filter((r) => r.status === "OK").length;
  const bad = results.filter((r) => r.status !== "OK").length;
  console.log(`DONE. ${ok} OK, ${bad} FAIL/SKIP. Unrestored: ${unrestored.length ? unrestored.join(" | ") : "none"}. Results: ${RUN_DIR}/results.json`);
  if (unrestored.length > 0) process.exitCode = 2;
}
