/** Retry the ogma calls that timed out, with a longer timeout, one at a time. */
import { BeRealClient } from "./src/index.js";

const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();
console.log("session expires at:", new Date(client.auth.getSession()!.accessTokenExpiresAt).toISOString());

async function tryCall(name: string, fn: () => Promise<unknown>): Promise<unknown> {
  const t0 = Date.now();
  try {
    const r = await fn();
    console.log(`[OK] ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    return r;
  } catch (e) {
    console.log(`[FAIL] ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s): ${e instanceof Error ? e.message.split(" — ")[0] : e}`);
    return null;
  }
}

// getPosts enum fix check (uses post ids from the previous home-feed run? re-fetch feed first)
const home = await tryCall("getHomeFeed", () => client.ogma.getHomeFeed()) as Record<string, unknown> | null;
let postIds: string[] = [];
if (home) {
  const entities = home.entities as Record<string, unknown> | undefined;
  const posts = entities?.posts as Record<string, unknown> | undefined;
  postIds = posts ? Object.keys(posts).slice(0, 2) : [];
  console.log("  post ids:", postIds.length);
}
if (postIds.length) {
  const posts = await tryCall("getPosts", () => client.ogma.getPosts(postIds)) as Record<string, unknown> | null;
  if (posts) {
    const entities = posts.entities as Record<string, unknown> | undefined;
    console.log("  getPosts entities.posts:", Object.keys((entities?.posts as Record<string, unknown>) ?? {}).length);
  }
}

const state = await tryCall("getMyState", () => client.ogma.getMyState()) as Record<string, unknown> | null;
if (state) console.log("  moment present:", !!state.moment, "relationships:", Array.isArray(state.relationships) ? state.relationships.length : "?");
const act = await tryCall("getActivityFeed", () => client.ogma.getActivityFeed()) as Record<string, unknown> | null;
if (act) console.log("  activity keys:", Object.keys(act).join(","));
const convFeed = await tryCall("getConversationFeed", () => client.ogma.getConversationFeed()) as Record<string, unknown> | null;
let firstConvId = "";
if (convFeed && Array.isArray(convFeed.feed_items)) {
  console.log("  feed_items:", convFeed.feed_items.length);
  const first = convFeed.feed_items[0] as Record<string, unknown> | undefined;
  const conv = first?.conversation as Record<string, unknown> | undefined;
  const idObj = conv?.id as Record<string, unknown> | undefined;
  firstConvId = String(idObj?.id ?? conv?.id ?? "");
}
await tryCall("getClosestFriends", () => client.ogma.getClosestFriends());
await tryCall("getCompensationDays", () => client.ogma.getCompensationDays());
if (firstConvId) {
  const convs = await tryCall("getConversationsById", () => client.ogma.getConversationsById([firstConvId])) as Record<string, unknown> | null;
  if (convs) console.log("  conversations:", Array.isArray(convs.conversations) ? convs.conversations.length : "?", "users:", Array.isArray(convs.users) ? convs.users.length : "?");
  const msgs = await tryCall("getMessages", () => client.ogma.getMessages(firstConvId)) as Record<string, unknown> | null;
  if (msgs) console.log("  envelopes:", Array.isArray(msgs.envelopes) ? msgs.envelopes.length : "?", "has_more:", msgs.has_more);
}
console.log("done");
