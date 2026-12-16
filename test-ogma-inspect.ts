/** Inspect response shapes (keys only) for conversation feed + getPosts. */
import { BeRealClient } from "./src/index.js";
const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();

const feed = await client.ogma.getConversationFeed() as Record<string, unknown>;
const items = feed.feed_items as Record<string, unknown>[];
console.log("feed_items:", items.length, "has_more:", feed.has_more, "num_unread_invites:", feed.num_unread_invites);
if (items.length) {
  const it = items[0];
  console.log("item keys:", Object.keys(it).join(","));
  for (const [k, v] of Object.entries(it)) {
    if (v && typeof v === "object") console.log(`  ${k}: keys=[${Object.keys(v as Record<string, unknown>).join(",")}]`);
    else console.log(`  ${k}: ${JSON.stringify(v)?.slice(0, 80)}`);
  }
}
// find a conversation id from any item
function findConvId(o: unknown, depth = 0): string {
  if (!o || typeof o !== "object" || depth > 3) return "";
  const r = o as Record<string, unknown>;
  if (typeof r.id === "string" && r.id.length > 10) return r.id;
  for (const v of Object.values(r)) {
    const s = findConvId(v, depth + 1);
    if (s) return s;
  }
  return "";
}
const convId = items.length ? findConvId(items[0].conversation) : "";
console.log("extracted conversation id:", convId ? convId.slice(0, 12) + "…" : "(none)");
if (convId) {
  const convs = await client.ogma.getConversationsById([convId]) as Record<string, unknown>;
  console.log("getConversationsById keys:", Object.keys(convs).join(","), "conversations:", (convs.conversations as unknown[])?.length, "users:", (convs.users as unknown[])?.length);
  const msgs = await client.ogma.getMessages(convId) as Record<string, unknown>;
  console.log("getMessages keys:", Object.keys(msgs).join(","), "envelopes:", (msgs.envelopes as unknown[])?.length, "has_more:", msgs.has_more);
}

const home = await client.ogma.getHomeFeed() as Record<string, unknown>;
const entities = home.entities as Record<string, unknown>;
const posts = entities?.posts as Record<string, unknown>;
const ids = posts ? Object.keys(posts).slice(0, 2) : [];
console.log("home post ids:", ids.length);
if (ids.length) {
  const res = await client.ogma.getPosts(ids) as Record<string, unknown>;
  console.log("getPosts keys:", Object.keys(res).join(","));
  const ent = res.entities as Record<string, unknown> | undefined;
  console.log("  entities keys:", ent ? Object.keys(ent).join(",") : "(none)");
  if (ent?.posts) console.log("  entities.posts count:", Object.keys(ent.posts as Record<string, unknown>).length);
  console.log("  relationships:", (res.relationships as unknown[])?.length, "errors:", JSON.stringify(res.errors)?.slice(0, 200));
  // try FULL hydration
  const res2 = await client.ogma.getPosts(ids, { hydration_size: 2 }) as Record<string, unknown>;
  const ent2 = res2.entities as Record<string, unknown> | undefined;
  console.log("  FULL hydration entities.posts count:", ent2?.posts ? Object.keys(ent2.posts as Record<string, unknown>).length : 0);
}
console.log("done");
