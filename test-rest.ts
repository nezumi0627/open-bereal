/** Live read-only verification of historical REST endpoints (saved session only).
 *  No POST/PUT/PATCH/DELETE is called here except where noted as read-only GET.
 *  Write methods (createPost, setCaption, addComment, putRealMoji, reportScreenshot,
 *  sendFriendRequest, matchContacts, updateProfile, setUsername, parental consent)
 *  are NOT called. */
import { BeRealClient } from "./src/index.js";

const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();

const results: Record<string, string> = {};
async function tryCall(name: string, fn: () => Promise<unknown>): Promise<unknown> {
  try {
    const r = await fn();
    const summary = summarize(r);
    results[name] = `OK ${summary}`;
    console.log(`[OK] ${name} ${summary}`);
    return r;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const m = msg.match(/HTTP (\d+)/);
    results[name] = `FAIL HTTP ${m ? m[1] : "?"} ${msg.slice(0, 120)}`;
    console.log(`[FAIL] ${name}: ${results[name]}`);
    return null;
  }
}
function summarize(r: unknown): string {
  if (r === null || r === undefined) return "(empty)";
  if (Array.isArray(r)) return `array[${r.length}]`;
  if (typeof r === "object") {
    const o = r as Record<string, unknown>;
    const keys = Object.keys(o);
    const preview = keys.slice(0, 6).join(",");
    return `{${preview}${keys.length > 6 ? ",…" : ""}}`;
  }
  return String(r).slice(0, 80);
}

// A real post id (own/latest from ogma home feed) for post-scoped GETs.
const home = (await tryCall("ogma.getHomeFeed (for post id)", () => client.ogma.getHomeFeed())) as Record<string, unknown> | null;
const posts = (home?.entities as Record<string, unknown> | undefined)?.posts as { id: string; user_id: string }[] | undefined;
const postId = posts?.[0]?.id ?? "";
const postUserId = posts?.[0]?.user_id ?? "";
console.log("using postId:", postId ? postId.slice(0, 8) + "…" : "(none)");

console.log("\n--- content (posts) ---");
await tryCall("content.getMultiFormatUploadUrl", () => client.content.getMultiFormatUploadUrl(["image/jpeg"]));
await tryCall("content.getPostUploadUrl", () => client.content.getPostUploadUrl());
await tryCall("content.getMyPost", () => client.content.getMyPost());
if (postId) {
  await tryCall("content.getVisibility", () => client.content.getVisibility(postId));
  await tryCall("content.getComments", () => client.content.getComments(postId));
}
await tryCall("content.getRealMojis", () => client.content.getRealMojis());
await tryCall("content.getRealMojiUploadUrl", () => client.content.getRealMojiUploadUrl());
await tryCall("content.getMyScreenshots", () => client.content.getMyScreenshots());
await tryCall("content.getUnblurs", () => client.content.getUnblurs());

console.log("\n--- feeds ---");
await tryCall("feeds.getFriendsV1", () => client.feeds.getFriendsV1());
await tryCall("feeds.getFriends (known broken?)", () => client.feeds.getFriends());
await tryCall("feeds.getDiscovery", () => client.feeds.getDiscovery());
await tryCall("feeds.getMemories", () => client.feeds.getMemories());
await tryCall("feeds.getMemoriesV1", () => client.feeds.getMemoriesV1());
await tryCall("feeds.getMemoriesVideo", () => client.feeds.getMemoriesVideo());
await tryCall("feeds.getPeople", () => client.feeds.getPeople());
await tryCall("feeds.getFriendsOfFriends", () => client.feeds.getFriendsOfFriends());
await tryCall("feeds.getUserStats", () => client.feeds.getUserStats());
await tryCall("feeds.getRecommendationsContacts", () => client.feeds.getRecommendationsContacts());

console.log("\n--- relationships ---");
await tryCall("relationships.getFriends", () => client.relationships.getFriends());
await tryCall("relationships.getSentRequests", () => client.relationships.getSentRequests());
await tryCall("relationships.getReceivedRequests", () => client.relationships.getReceivedRequests());
await tryCall("relationships.getSuggestions", () => client.relationships.getSuggestions());

console.log("\n--- person ---");
await tryCall("person.getMe", () => client.person.getMe());
await tryCall("person.getTerms", () => client.person.getTerms());
await tryCall("person.getProfile", () => client.person.getProfile());
await tryCall("person.getRealMojiUploadUrl", () => client.person.getRealMojiUploadUrl());

console.log("\n--- misc ---");
await tryCall("misc.getSettings", () => client.misc.getSettings());
await tryCall("misc.getNotificationPushSettings", () => client.misc.getNotificationPushSettings());
await tryCall("misc.searchProfile", () => client.misc.searchProfile("test"));
await tryCall("misc.spotifyLogin", () => client.misc.spotifyLogin());

console.log("\nSUMMARY:");
for (const [k, v] of Object.entries(results)) console.log(`  ${k}: ${v}`);
