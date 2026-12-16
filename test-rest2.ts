/** Follow-up: retest the fixable REST endpoints (read-only GETs only). */
import { BeRealClient } from "./src/index.js";
const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion: "4.146.0", appVersionCode: "23097", osVersion: "17.0" });
await client.auth.loadSavedSession();

async function raw(name: string, fn: () => Promise<unknown>) {
  try {
    const r = await fn();
    console.log(`[OK] ${name}:`, JSON.stringify(r).slice(0, 300));
  } catch (e) {
    console.log(`[FAIL] ${name}:`, e instanceof Error ? e.message.split(" — ")[0] : e);
  }
}

const home = await client.ogma.getHomeFeed();
const posts = (home.entities as unknown as { posts: { id: string }[] }).posts;
const postId = posts[0].id;
console.log("postId:", postId.slice(0, 8) + "…");

await raw("multi-format-upload-url (mimeTypes fix)", () =>
  client.content.getMultiFormatUploadUrl(["image/jpeg", "image/jpeg"]));
await raw("legacy upload-url + mimeTypes=image/jpeg", () =>
  client.get("content/posts/upload-url", { mimeTypes: "image/jpeg" }));
await raw("legacy upload-url + mime_types=image/jpeg", () =>
  client.get("content/posts/upload-url", { mime_types: "image/jpeg" }));
await raw("visibility post_id=", () =>
  client.get("content/posts/visibility", { post_id: postId }));
await raw("visibility postId= (repeat)", () =>
  client.content.getVisibility(postId));
await raw("comments post_id=", () =>
  client.get("content/comments", { post_id: postId }));
await raw("realmojis upload-url + mimeTypes", () =>
  client.get("content/realmojis/upload-url", { mimeTypes: "image/jpeg" }));
await raw("person realmojis upload-url + mimeTypes", () =>
  client.get("person/realmojis/upload-url", { mimeTypes: "image/jpeg" }));
await raw("realmojis upload-url + mime_types", () =>
  client.get("content/realmojis/upload-url", { mime_types: "image/jpeg" }));
console.log("done");
