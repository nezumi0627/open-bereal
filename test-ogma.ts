/** Live read-only verification of the ogma gRPC client (saved session only). */
import { BeRealClient } from "./src/index.js";

const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();
const uid = client.auth.getSession()?.uid ?? "";
console.log("session uid:", uid.slice(0, 8) + "…");

const results: Record<string, string> = {};
async function tryCall(name: string, fn: () => Promise<unknown>): Promise<unknown> {
  try {
    const r = await fn();
    results[name] = "OK";
    console.log(`[OK] ${name}`);
    return r;
  } catch (e) {
    results[name] = `FAIL: ${e instanceof Error ? e.message.split(" — ")[0] : e}`;
    console.log(`[FAIL] ${name}: ${results[name]}`);
    return null;
  }
}

const state = await tryCall("getMyState", () => client.ogma.getMyState()) as Record<string, unknown> | null;
if (state) console.log("  moment:", JSON.stringify(state.moment ?? null).slice(0, 120), "relationships:", Array.isArray(state.relationships) ? state.relationships.length : "?");

await tryCall("getActivityFeed", () => client.ogma.getActivityFeed());
const convFeed = await tryCall("getConversationFeed", () => client.ogma.getConversationFeed()) as Record<string, unknown> | null;
let firstConvId = "";
if (convFeed && Array.isArray(convFeed.feed_items)) {
  console.log("  feed_items:", convFeed.feed_items.length, "has_more:", convFeed.has_more);
  const first = convFeed.feed_items[0] as Record<string, unknown> | undefined;
  // feed items carry conversation_id: {id} at top level (not .conversation.id)
  const convIdObj = first?.conversation_id as Record<string, unknown> | undefined;
  firstConvId = String(convIdObj?.id ?? "");
  console.log("  first conversation id:", firstConvId ? firstConvId.slice(0, 12) + "…" : "(none)");
}
await tryCall("getClosestFriends", () => client.ogma.getClosestFriends());
await tryCall("getCompensationDays", () => client.ogma.getCompensationDays());
await tryCall("getUserInterest", () => client.ogma.getUserInterest());
await tryCall("searchInterest", () => client.ogma.searchInterest());

const home = await tryCall("getHomeFeed", () => client.ogma.getHomeFeed()) as Record<string, unknown> | null;
let postIds: string[] = [];
if (home) {
  const entities = home.entities as Record<string, unknown> | undefined;
  // entities.posts is a repeated field (array), NOT a map — ids live in post.id
  const posts = entities?.posts as { id: string }[] | undefined;
  postIds = posts ? posts.slice(0, 3).map((p) => p.id) : [];
  console.log("  entities.posts:", postIds.length, "author_count:", home.author_count, "cursor:", home.cursor ? "(present)" : "(absent)");
}
if (postIds.length) {
  const posts = await tryCall("getPosts", () => client.ogma.getPosts(postIds)) as Record<string, unknown> | null;
  if (posts) console.log("  getPosts entities keys:", Object.keys((posts.entities as Record<string, unknown>) ?? {}).join(","));
}
const me = await tryCall("getUserProfile(own)", () => client.ogma.getUserProfile(uid)) as Record<string, unknown> | null;
if (me) console.log("  profile keys:", Object.keys(me).join(","));
await tryCall("getMemoriesFeed", () => client.ogma.getMemoriesFeed());
await tryCall("getPinsAlbum(own)", () => client.ogma.getPinsAlbum(uid));
if (firstConvId) {
  const convs = await tryCall("getConversationsById", () => client.ogma.getConversationsById([firstConvId])) as Record<string, unknown> | null;
  if (convs) console.log("  conversations:", Array.isArray(convs.conversations) ? convs.conversations.length : "?", "users:", Array.isArray(convs.users) ? convs.users.length : "?");
  const msgs = await tryCall("getMessages", () => client.ogma.getMessages(firstConvId)) as Record<string, unknown> | null;
  if (msgs) console.log("  envelopes:", Array.isArray(msgs.envelopes) ? msgs.envelopes.length : "?", "has_more:", msgs.has_more);
}
console.log("\nSUMMARY:", JSON.stringify(results, null, 2));
