/**
 * Batch write tests (explicit user order, 2026-12-16).
 * Order: profile backup -> comment -> post edits (caption/visibility/
 * audience/tags/music) -> friend request to nozomi_2011 -> message "？"
 * -> profile change + restore -> DELETE test post LAST.
 * Results logged to local/write-tests/results.json (IDs/statuses only,
 * no tokens, no phone numbers, no birthdates).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";

const POST_ID = "F_KH2fwO1Cu023EPnUp4l";
const TARGET_USERNAME = "nozomi_2011";
const MESSAGE_TEXT = (await readFile("test-assets/message-to-nozomi.txt", "utf-8")).trim();
const OUT_DIR = "local/write-tests";
const BACKUP_DIR = "local/profile-backup";

const results: { step: string; status: string; detail: string }[] = [];
function log(step: string, status: string, detail = "") {
  results.push({ step, status, detail });
  console.log(`[${status}] ${step} ${detail}`);
}
async function tryCall<T>(step: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    const v = await fn();
    log(step, "OK", typeof v === "string" ? v : JSON.stringify(v)?.slice(0, 200) ?? "");
    return v;
  } catch (e) {
    log(step, "FAIL", e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300));
    return null;
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();
let session = client.auth.getSession();
if (!session) throw new Error("no saved session");
if (session.accessTokenExpiresAt < Date.now() + 60_000) {
  await client.auth.refresh();
  session = client.auth.getSession()!;
  log("session.refresh", "OK", "new expiry " + new Date(session.accessTokenExpiresAt).toISOString());
}
const UID = session.uid;
log("session", "OK", "uid prefix " + UID.slice(0, 8));

// ---------- helpers ----------
async function getPost(): Promise<Record<string, unknown> | null> {
  const res = (await client.ogma.getPosts([POST_ID])) as Record<string, unknown>;
  const posts = ((res.entities as Record<string, unknown> | undefined)?.posts as Record<string, unknown>[] | undefined) ?? [];
  return posts.find((p) => p.id === POST_ID) ?? null;
}
async function getComments(): Promise<Record<string, unknown>[]> {
  const res = await client.ogma.call(
    "public.entity.v2.PostService/GetPostComments",
    "public.entity.v2.GetPostCommentsRequest",
    "public.entity.v2.GetPostCommentsResponse",
    { post_id: POST_ID },
  );
  return (res.comments as Record<string, unknown>[] | undefined) ?? [];
}
async function updatePost(update: Record<string, unknown>): Promise<void> {
  await client.ogma.call(
    "public.entity.v2.PostService/UpdatePost",
    "public.entity.v2.UpdatePostRequest",
    "public.entity.v2.UpdatePostResponse",
    { post_id: POST_ID, update },
  );
}

// ---------- 1. PROFILE BACKUP ----------
await mkdir(BACKUP_DIR, { recursive: true });
const me = await client.person.getMe();
const backup = {
  username: me.username,
  fullname: me.fullname,
  profilePictureUrl: (me.profilePicture as { url?: string } | undefined)?.url ?? null,
};
await writeFile(`${BACKUP_DIR}/backup.json`, JSON.stringify(backup, null, 2));
log("backup.profile", "OK", `username=${backup.username} fullname=${backup.fullname}`);
let picRestored: string | null = null;
if (backup.profilePictureUrl) {
  const pic = await fetch(backup.profilePictureUrl);
  const buf = Buffer.from(await pic.arrayBuffer());
  const ext = backup.profilePictureUrl.includes(".webp") ? "webp" : "jpg";
  await writeFile(`${BACKUP_DIR}/profile-picture.${ext}`, buf);
  log("backup.picture", "OK", `${buf.length} bytes saved as profile-picture.${ext}`);
}
const ogmaProfile = await tryCall("backup.ogma-profile", () => client.ogma.getUserProfile(UID));

// ---------- 2. COMMENT ----------
const comment = await tryCall("comment.create", async () => {
  const res = await client.ogma.call(
    "public.entity.v2.PostService/CreatePostComment",
    "public.entity.v2.CreatePostCommentRequest",
    "public.entity.v2.CreatePostCommentResponse",
    { post_id: POST_ID, content: "テストコメント" },
  );
  return `comment_id=${(res as Record<string, unknown>).comment_id}`;
});
let commentId: string | null = null;
if (comment) {
  await sleep(1500);
  const list = await getComments();
  const mine = list.find((c) => c.user_id === UID);
  commentId = (mine?.id as string | undefined) ?? null;
  log("comment.verify", mine ? "OK" : "FAIL", mine ? `found id=${commentId} text=${String(mine.text).slice(0, 20)}` : `comments on post: ${list.length}`);
}
log("comment.edit", "SKIP", "no UpdatePostComment RPC exists in ogma protos (only Create/Delete) — edit unsupported");
if (commentId) {
  await tryCall("comment.delete", () =>
    client.ogma.call(
      "public.entity.v2.PostService/DeletePostComment",
      "public.entity.v2.DeletePostCommentRequest",
      "public.entity.v2.DeletePostCommentResponse",
      { post_id: POST_ID, comment_id: commentId },
    ),
  );
  await sleep(1500);
  const list2 = await getComments();
  log("comment.delete-verify", list2.some((c) => c.id === commentId) ? "FAIL" : "OK", `comments remaining: ${list2.length}`);
}

// ---------- 3. POST EDITS ----------
const post0 = await getPost();
const origAudience = post0?.audience as string | undefined;
const origCaption = (post0?.caption as string | undefined) ?? "";
log("post.read-baseline", post0 ? "OK" : "FAIL", `caption=${JSON.stringify(origCaption)} audience=${origAudience} vis=${JSON.stringify(post0?.visibilities)}`);

// 3a. caption
await tryCall("post.caption.set", () => updatePost({ caption: "テストキャプション" }));
await sleep(1200);
let p = await getPost();
log("post.caption.verify", p?.caption === "テストキャプション" ? "OK" : "FAIL", `caption=${JSON.stringify(p?.caption)}`);
await tryCall("post.caption.clear", () =>
  client.ogma.call(
    "public.entity.v2.PostService/UpdatePost",
    "public.entity.v2.UpdatePostRequest",
    "public.entity.v2.UpdatePostResponse",
    { post_id: POST_ID, clear: { caption: true } },
  ),
);
await sleep(1200);
p = await getPost();
log("post.caption.clear-verify", !p?.caption ? "OK" : "FAIL", `caption=${JSON.stringify(p?.caption)}`);

// 3b. visibility PUBLIC then back to FRIENDS
await tryCall("post.visibility.public", () => updatePost({ visibility: 1 }));
await sleep(1200);
p = await getPost();
log("post.visibility.public-verify", JSON.stringify(p?.visibilities)?.includes("PUBLIC") ? "OK" : "FAIL", `vis=${JSON.stringify(p?.visibilities)}`);
await tryCall("post.visibility.friends-restore", () => updatePost({ visibility: 2 }));
await sleep(1200);
p = await getPost();
log("post.visibility.friends-verify", JSON.stringify(p?.visibilities)?.includes("FRIENDS") ? "OK" : "FAIL", `vis=${JSON.stringify(p?.visibilities)}`);

// 3c. audience EVERYONE then restore
await tryCall("post.audience.everyone", () => updatePost({ audience: 2 }));
await sleep(1200);
p = await getPost();
log("post.audience.verify", String(p?.audience) === "AUDIENCE_EVERYONE" ? "OK" : "FAIL", `audience=${p?.audience}`);
if (origAudience === "AUDIENCE_FANS") {
  await tryCall("post.audience.restore-fans", () => updatePost({ audience: 1 }));
} else {
  await tryCall("post.audience.restore-unspecified", () => updatePost({ audience: 0 }));
}
await sleep(1200);
p = await getPost();
log("post.audience.restore-verify", String(p?.audience) === String(origAudience) ? "OK" : "FAIL", `audience=${p?.audience} orig=${origAudience}`);

// 3d. tag a friend (mention)
const friends = await tryCall("tag.find-friend", () => client.relationships.getFriends());
const friendList = (Array.isArray(friends) ? friends : ((friends as unknown as { data?: { id: string; username: string }[] })?.data ?? [])) as { id: string; username: string }[];
const tagTarget = friendList[0];
if (tagTarget) {
  await tryCall("post.tag.mention", () =>
    updatePost({ tag_mentions: [{ targeted_user_id: tagTarget.id, type: 1 }] }),
  );
  await sleep(1200);
  p = await getPost();
  const tags = (p?.tags as unknown[] | undefined) ?? (p?.tag_mentions as unknown[] | undefined) ?? [];
  log("post.tag.verify", tags.length > 0 ? "OK" : "FAIL", `tags=${JSON.stringify(tags).slice(0, 200)}`);
  await tryCall("post.tag.clear", () =>
    client.ogma.call(
      "public.entity.v2.PostService/UpdatePost",
      "public.entity.v2.UpdatePostRequest",
      "public.entity.v2.UpdatePostResponse",
      { post_id: POST_ID, clear: { tag_mentions: true } },
    ),
  );
  await sleep(1200);
  p = await getPost();
  const tags2 = (p?.tags as unknown[] | undefined) ?? (p?.tag_mentions as unknown[] | undefined) ?? [];
  log("post.tag.clear-verify", tags2.length === 0 ? "OK" : "FAIL", `tags=${JSON.stringify(tags2).slice(0, 200)}`);
} else {
  log("post.tag.mention", "SKIP", "no friends returned to tag");
}

// 3e. music — reuse a real track from the home feed if present, else one fabricated attempt
let musicTrack: Record<string, unknown> | null = null;
try {
  const home = (await client.ogma.getHomeFeed()) as Record<string, unknown>;
  const posts = ((home.entities as Record<string, unknown> | undefined)?.posts as Record<string, unknown>[] | undefined) ?? [];
  for (const hp of posts) {
    if (hp.music) { musicTrack = hp.music as Record<string, unknown>; break; }
  }
} catch { /* ignore */ }
if (musicTrack) {
  log("music.source", "OK", "reusing a real track from home feed");
} else {
  musicTrack = { isrc: "USRC17607839", track: "Shake It Off", artist: "Taylor Swift", provider: 1, audio_type: 2, visibility: 1 };
  log("music.source", "SKIP", "no music in home feed; one fabricated-track attempt");
}
await tryCall("post.music.set", () => updatePost({ music: musicTrack }));
await sleep(1200);
p = await getPost();
log("post.music.verify", p?.music ? "OK" : "FAIL", `music=${JSON.stringify(p?.music ?? null).slice(0, 200)}`);
await tryCall("post.music.clear", () =>
  client.ogma.call(
    "public.entity.v2.PostService/UpdatePost",
    "public.entity.v2.UpdatePostRequest",
    "public.entity.v2.UpdatePostResponse",
    { post_id: POST_ID, clear: { music: true } },
  ),
);
await sleep(1200);
p = await getPost();
log("post.music.clear-verify", !p?.music ? "OK" : "FAIL", `music=${JSON.stringify(p?.music ?? null).slice(0, 200)}`);

// ---------- 4. FRIEND REQUEST + MESSAGE to nozomi_2011 ----------
let targetId: string | null = null;
// search friends list, conversation feed, activity feed for the username
const fl = friendList;
const inFriends = fl.find((f) => f.username === TARGET_USERNAME);
if (inFriends) targetId = inFriends.id;
if (!targetId) {
  const convs = await tryCall("nozomi.find-conversations", () => client.ogma.getConversationFeed(30));
  const items = ((convs as unknown as Record<string, unknown> | null)?.feed as Record<string, unknown>[] | undefined) ?? [];
  for (const it of items) {
    const users = (it.users as Record<string, unknown>[] | undefined) ?? [];
    const hit = users.find((u) => u.username === TARGET_USERNAME);
    if (hit) { targetId = hit.id as string; break; }
  }
}
if (!targetId) {
  const act = await tryCall("nozomi.find-activity", () => client.ogma.getActivityFeed());
  const acts = ((act as unknown as Record<string, unknown> | null)?.activities as Record<string, unknown>[] | undefined) ?? [];
  for (const a of acts) {
    const u = (a.user ?? a.actor) as Record<string, unknown> | undefined;
    if (u?.username === TARGET_USERNAME) { targetId = u.id as string; break; }
  }
}
log("nozomi.find", targetId ? "OK" : "FAIL", targetId ? `user_id=${targetId.slice(0, 8)}…` : "username not in friends/conversations/activity; no username-search API exists (REST search/profile is 401)");

let conversationId: string | null = null;
if (targetId) {
  const sent = await tryCall("friend-request.rest", () => client.relationships.sendFriendRequest(targetId!));
  if (!sent) {
    await tryCall("friend-request.ogma", () =>
      client.ogma.call(
        "public.relationship.v2.RelationshipService/CreateRelationship",
        "public.relationship.v2.CreateRelationshipRequest",
        "public.relationship.v2.CreateRelationshipResponse",
        { target_id: targetId, graph_type: 16 },
      ),
    );
  }
  await sleep(1200);
  const sentList = await tryCall("friend-request.verify-sent", () => client.relationships.getSentRequests());
  const listArr = (sentList as { userId?: string; user_id?: string }[] | null) ?? [];
  log("friend-request.verify", listArr.some((r) => r.userId === targetId || r.user_id === targetId) ? "OK" : "FAIL", `sent requests: ${listArr.length}`);

  // find or create a DM conversation, then send "？"
  const convs2 = (await client.ogma.getConversationFeed(30)) as Record<string, unknown>;
  const items2 = (convs2.feed as Record<string, unknown>[] | undefined) ?? [];
  for (const it of items2) {
    const users = (it.users as Record<string, unknown>[] | undefined) ?? [];
    const conv = (it.conversation as Record<string, unknown> | undefined) ?? it;
    if (users.some((u) => u.id === targetId)) { conversationId = (conv.id as string | undefined) ?? null; break; }
  }
  if (!conversationId) {
    const created = await tryCall("message.create-conversation", () =>
      client.ogma.call(
        "chat.core.v1.ChatCoreService/CreateConversation",
        "chat.core.v1.CreateConversationRequest",
        "chat.core.v1.CreateConversationResponse",
        { type: 1, participants: [{ id: targetId }] },
      ),
    );
    const conv = (created as unknown as Record<string, unknown> | null)?.conversation as Record<string, unknown> | undefined;
    conversationId = (conv?.id as string | undefined) ?? null;
  }
  if (conversationId) {
    await tryCall("message.send", () => client.ogma.sendMessage(conversationId!, MESSAGE_TEXT));
    await sleep(1500);
    const msgs = await tryCall("message.verify", () => client.ogma.getMessages(conversationId!, { direction: 2, pageSize: 5 }));
    const envs = ((msgs as unknown as Record<string, unknown> | null)?.envelopes as Record<string, unknown>[] | undefined) ?? [];
    log("message.verify", envs.length > 0 ? "OK" : "FAIL", `recent envelopes: ${envs.length}`);
  } else {
    log("message.send", "SKIP", "no conversation could be created/found");
  }
} else {
  log("friend-request", "SKIP", "target user id unknown");
  log("message.send", "SKIP", "target user id unknown");
}

// ---------- 5. PROFILE CHANGE + RESTORE ----------
const testFullname = `${backup.fullname}テスト`;
const changed = await tryCall("profile.fullname.set", () => client.person.updateProfile({ fullname: testFullname } as never));
if (changed) {
  await sleep(1200);
  const me2 = await client.person.getMe();
  log("profile.fullname.verify", me2.fullname === testFullname ? "OK" : "FAIL", `fullname=${me2.fullname}`);
  await tryCall("profile.fullname.restore", () => client.person.updateProfile({ fullname: backup.fullname } as never));
  await sleep(1200);
  const me3 = await client.person.getMe();
  log("profile.fullname.restore-verify", me3.fullname === backup.fullname ? "OK" : "FAIL", `fullname=${me3.fullname}`);
} else {
  // fallback: username change
  const testUsername = `${backup.username}_test`;
  const changedU = await tryCall("profile.username.set", () => client.person.setUsername(testUsername));
  if (changedU) {
    await sleep(1200);
    const me2 = await client.person.getMe();
    log("profile.username.verify", me2.username === testUsername ? "OK" : "FAIL", `username=${me2.username}`);
    await tryCall("profile.username.restore", () => client.person.setUsername(backup.username));
    await sleep(1200);
    const me3 = await client.person.getMe();
    log("profile.username.restore-verify", me3.username === backup.username ? "OK" : "FAIL", `username=${me3.username}`);
  } else {
    log("profile.change", "FAIL", "neither PATCH person/profile (fullname) nor PATCH person/me/username worked");
  }
}
// icon: PUT /person/me/profile-picture with black PNG
const blackPng = await readFile("test-assets/black.png");
const picChanged = await tryCall("profile.picture.put", async () => {
  const url = "https://mobile-l7.bereal.com/api/person/me/profile-picture";
  const res = await fetch(url, {
    method: "PUT",
    headers: { ...(await client.ogmaHeaders()), "Content-Type": "image/png" },
    body: blackPng as unknown as BodyInit,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return `HTTP ${res.status}`;
});
if (picChanged) {
  await sleep(1500);
  const me4 = await client.person.getMe();
  const newUrl = (me4.profilePicture as { url?: string } | undefined)?.url ?? null;
  log("profile.picture.verify", newUrl && newUrl !== backup.profilePictureUrl ? "OK" : "FAIL", `url changed: ${newUrl !== backup.profilePictureUrl}`);
  // restore original bytes
  const origPic = await readFile(`${BACKUP_DIR}/profile-picture.${backup.profilePictureUrl?.includes(".webp") ? "webp" : "jpg"}`);
  await tryCall("profile.picture.restore", async () => {
    const url = "https://mobile-l7.bereal.com/api/person/me/profile-picture";
    const res = await fetch(url, {
      method: "PUT",
      headers: { ...(await client.ogmaHeaders()), "Content-Type": "image/png" },
      body: origPic as unknown as BodyInit,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return `HTTP ${res.status}`;
  });
  await sleep(1500);
  const me5 = await client.person.getMe();
  const backUrl = (me5.profilePicture as { url?: string } | undefined)?.url ?? null;
  log("profile.picture.restore-verify", backUrl === backup.profilePictureUrl ? "OK" : "FAIL", `url matches backup: ${backUrl === backup.profilePictureUrl}`);
} else {
  log("profile.picture", "FAIL", "PUT /person/me/profile-picture did not accept the upload (path may need a different method/body)");
}

// ---------- 6. DELETE POST (LAST) ----------
const del = await tryCall("post.delete.ogma-event", () =>
  client.ogma.call(
    "event.frontend.v1.EventPostService/DeletePost",
    "event.frontend.v1.DeletePostRequest",
    "event.frontend.v1.DeletePostResponse",
    { post_id: { id: POST_ID } },
  ),
);
if (!del) {
  await tryCall("post.delete.rest", () => client.delete(`content/posts/${POST_ID}`));
}
await sleep(2000);
const gone = await getPost();
log("post.delete-verify", gone === null ? "OK" : "FAIL", gone ? "post still returned by GetPosts" : "GetPosts no longer returns the post");

// ---------- final profile check ----------
const meFinal = await client.person.getMe();
log(
  "final.profile-match",
  meFinal.username === backup.username && meFinal.fullname === backup.fullname ? "OK" : "FAIL",
  `username=${meFinal.username} fullname=${meFinal.fullname}`,
);

await mkdir(OUT_DIR, { recursive: true });
await writeFile(`${OUT_DIR}/results.json`, JSON.stringify({ postId: POST_ID, ranAt: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => r.status === "FAIL" || r.status === "SKIP");
console.log(`DONE. ${results.filter((r) => r.status === "OK").length} OK, ${failed.length} FAIL/SKIP.`);
