/**
 * Resume of the batch write tests after test-writes.ts crashed at the
 * music clear-verify log line (JSON.stringify(undefined).slice()).
 * Already done in run 1: backup, comment create/verify/delete, caption
 * set/clear, visibility PUBLIC->FRIENDS, audience EVERYONE->restore,
 * music set+verified, music clear CALLED (verify crashed before logging).
 * Remaining: music-clear verify, tag test, friend request + message "？",
 * profile change + restore, DELETE post LAST.
 */
import { readFile, writeFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";

const POST_ID = "F_KH2fwO1Cu023EPnUp4l";
const TARGET_USERNAME = "nozomi_2011";
const MESSAGE_TEXT = (await readFile("test-assets/message-to-nozomi.txt", "utf-8")).trim();
const BACKUP_DIR = "local/profile-backup";
const OUT = "local/write-tests/results-resume.json";

const results: { step: string; status: string; detail: string }[] = [];
function log(step: string, status: string, detail = "") {
  results.push({ step, status, detail });
  console.log(`[${status}] ${step} ${detail}`);
}
async function tryCall<T>(step: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    const v = await fn();
    log(step, "OK", typeof v === "string" ? v : (JSON.stringify(v) ?? "").slice(0, 200));
    return v;
  } catch (e) {
    log(step, "FAIL", e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300));
    return null;
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const s = (v: unknown) => (JSON.stringify(v ?? null) ?? "").slice(0, 200);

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
const backup = JSON.parse(await readFile(`${BACKUP_DIR}/backup.json`, "utf-8")) as { username: string; fullname: string; profilePictureUrl: string | null };

async function getPost(): Promise<Record<string, unknown> | null> {
  const res = (await client.ogma.getPosts([POST_ID])) as Record<string, unknown>;
  const posts = ((res.entities as Record<string, unknown> | undefined)?.posts as Record<string, unknown>[] | undefined) ?? [];
  return posts.find((p) => p.id === POST_ID) ?? null;
}
async function updatePost(update: Record<string, unknown>): Promise<void> {
  await client.ogma.call("public.entity.v2.PostService/UpdatePost", "public.entity.v2.UpdatePostRequest", "public.entity.v2.UpdatePostResponse", { post_id: POST_ID, update });
}
async function clearPost(clear: Record<string, unknown>): Promise<void> {
  await client.ogma.call("public.entity.v2.PostService/UpdatePost", "public.entity.v2.UpdatePostRequest", "public.entity.v2.UpdatePostResponse", { post_id: POST_ID, clear });
}

// ---------- music clear verify (clear was already called in run 1) ----------
let p = await getPost();
log("post.music.clear-verify", !p?.music ? "OK" : "FAIL", `music=${s(p?.music)}`);
if (p?.music) {
  await tryCall("post.music.clear-retry", () => clearPost({ music: true }));
  await sleep(1500);
  p = await getPost();
  log("post.music.clear-retry-verify", !p?.music ? "OK" : "FAIL", `music=${s(p?.music)}`);
}

// ---------- tag test ----------
const friendsRaw = await tryCall("tag.find-friend", () => client.relationships.getFriends());
const friendList = (Array.isArray(friendsRaw) ? friendsRaw : ((friendsRaw as unknown as { data?: { id: string; username: string }[] })?.data ?? [])) as { id: string; username: string }[];
log("tag.friends-count", "OK", `${friendList.length} friends`);
const tagTarget = friendList[0];
if (tagTarget) {
  await tryCall("post.tag.mention", () => updatePost({ tag_mentions: [{ targeted_user_id: tagTarget.id, type: 1 }] }));
  await sleep(1500);
  p = await getPost();
  const tags = (p?.tags as unknown[] | undefined) ?? (p?.tag_mentions as unknown[] | undefined) ?? [];
  log("post.tag.verify", tags.length > 0 ? "OK" : "FAIL", `tags=${s(tags)} target=${tagTarget.username}`);
  await tryCall("post.tag.clear", () => clearPost({ tag_mentions: true }));
  await sleep(1500);
  p = await getPost();
  const tags2 = (p?.tags as unknown[] | undefined) ?? (p?.tag_mentions as unknown[] | undefined) ?? [];
  log("post.tag.clear-verify", tags2.length === 0 ? "OK" : "FAIL", `tags=${s(tags2)}`);
} else {
  log("post.tag.mention", "SKIP", "no friends returned to tag");
}

// ---------- friend request + message ----------
let targetId: string | null = null;
const inFriends = friendList.find((f) => f.username === TARGET_USERNAME);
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
log("nozomi.find", targetId ? "OK" : "FAIL", targetId ? `user_id prefix=${targetId.slice(0, 8)}` : "not in friends/conversations/activity; no username-search API (REST search/profile is 401)");

let conversationId: string | null = null;
if (targetId) {
  const sent = await tryCall("friend-request.rest", () => client.relationships.sendFriendRequest(targetId!));
  if (!sent) {
    await tryCall("friend-request.ogma", () =>
      client.ogma.call("public.relationship.v2.RelationshipService/CreateRelationship", "public.relationship.v2.CreateRelationshipRequest", "public.relationship.v2.CreateRelationshipResponse", { target_id: targetId, graph_type: 16 }),
    );
  }
  await sleep(1500);
  const sentList = await tryCall("friend-request.verify-sent", () => client.relationships.getSentRequests());
  const listArr = (Array.isArray(sentList) ? sentList : ((sentList as unknown as { data?: unknown[] })?.data ?? [])) as { userId?: string; user_id?: string; id?: string }[];
  log("friend-request.verify", listArr.some((r) => r.userId === targetId || r.user_id === targetId || r.id === targetId) ? "OK" : "FAIL", `sent requests: ${listArr.length}`);

  const convs2 = (await client.ogma.getConversationFeed(30)) as Record<string, unknown>;
  const items2 = (convs2.feed as Record<string, unknown>[] | undefined) ?? [];
  for (const it of items2) {
    const users = (it.users as Record<string, unknown>[] | undefined) ?? [];
    const conv = (it.conversation as Record<string, unknown> | undefined) ?? it;
    if (users.some((u) => u.id === targetId)) { conversationId = (conv.id as string | undefined) ?? null; break; }
  }
  if (!conversationId) {
    const created = await tryCall("message.create-conversation", () =>
      client.ogma.call("chat.core.v1.ChatCoreService/CreateConversation", "chat.core.v1.CreateConversationRequest", "chat.core.v1.CreateConversationResponse", { type: 1, participants: [{ id: targetId }] }),
    );
    const conv = (created as unknown as Record<string, unknown> | null)?.conversation as Record<string, unknown> | undefined;
    conversationId = (conv?.id as string | undefined) ?? null;
    log("message.create-conversation", conversationId ? "OK" : "FAIL", conversationId ? `conv=${conversationId.slice(0, 8)}…` : "no conversation id returned");
  }
  if (conversationId) {
    await tryCall("message.send", () => client.ogma.sendMessage(conversationId!, MESSAGE_TEXT));
    await sleep(2000);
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

// ---------- profile change + restore ----------
const testFullname = `${backup.fullname}テスト`;
const changed = await tryCall("profile.fullname.set", () => client.person.updateProfile({ fullname: testFullname } as never));
if (changed) {
  await sleep(1500);
  const me2 = await client.person.getMe();
  log("profile.fullname.verify", me2.fullname === testFullname ? "OK" : "FAIL", `fullname=${me2.fullname}`);
  await tryCall("profile.fullname.restore", () => client.person.updateProfile({ fullname: backup.fullname } as never));
  await sleep(1500);
  const me3 = await client.person.getMe();
  log("profile.fullname.restore-verify", me3.fullname === backup.fullname ? "OK" : "FAIL", `fullname=${me3.fullname}`);
} else {
  const testUsername = `${backup.username}_test`;
  const changedU = await tryCall("profile.username.set", () => client.person.setUsername(testUsername));
  if (changedU) {
    await sleep(1500);
    const me2 = await client.person.getMe();
    log("profile.username.verify", me2.username === testUsername ? "OK" : "FAIL", `username=${me2.username}`);
    await tryCall("profile.username.restore", () => client.person.setUsername(backup.username));
    await sleep(1500);
    const me3 = await client.person.getMe();
    log("profile.username.restore-verify", me3.username === backup.username ? "OK" : "FAIL", `username=${me3.username}`);
  } else {
    log("profile.change", "FAIL", "neither PATCH person/profile (fullname) nor PATCH person/me/username worked");
  }
}
const blackPng = await readFile("test-assets/black.png");
const picChanged = await tryCall("profile.picture.put", async () => {
  const res = await fetch("https://mobile-l7.bereal.com/api/person/me/profile-picture", {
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
  const ext = backup.profilePictureUrl?.includes(".webp") ? "webp" : "jpg";
  const origPic = await readFile(`${BACKUP_DIR}/profile-picture.${ext}`);
  await tryCall("profile.picture.restore", async () => {
    const res = await fetch("https://mobile-l7.bereal.com/api/person/me/profile-picture", {
      method: "PUT",
      headers: { ...(await client.ogmaHeaders()), "Content-Type": ext === "webp" ? "image/webp" : "image/jpeg" },
      body: origPic as unknown as BodyInit,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return `HTTP ${res.status}`;
  });
  await sleep(1500);
  const me5 = await client.person.getMe();
  const backUrl = (me5.profilePicture as { url?: string } | undefined)?.url ?? null;
  log("profile.picture.restore-verify", backUrl === backup.profilePictureUrl ? "OK" : "FAIL", `url matches backup: ${backUrl === backup.profilePictureUrl}`);
}

// ---------- DELETE POST (LAST) ----------
const del = await tryCall("post.delete.ogma-event", () =>
  client.ogma.call("event.frontend.v1.EventPostService/DeletePost", "event.frontend.v1.DeletePostRequest", "event.frontend.v1.DeletePostResponse", { post_id: { id: POST_ID } }),
);
if (!del) {
  await tryCall("post.delete.rest", () => client.delete(`content/posts/${POST_ID}`));
}
await sleep(2000);
const gone = await getPost();
log("post.delete-verify", gone === null ? "OK" : "FAIL", gone ? "post still returned by GetPosts" : "GetPosts no longer returns the post");

const meFinal = await client.person.getMe();
log("final.profile-match", meFinal.username === backup.username && meFinal.fullname === backup.fullname ? "OK" : "FAIL", `username=${meFinal.username} fullname=${meFinal.fullname}`);

await writeFile(OUT, JSON.stringify({ postId: POST_ID, ranAt: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => r.status !== "OK");
console.log(`DONE. ${results.filter((r) => r.status === "OK").length} OK, ${failed.length} FAIL/SKIP.`);
