import { describe, expect, test } from "bun:test";
import { loadOgmaRoot, lookupType } from "../src/utils/proto-root.js";

describe("loadOgmaRoot", () => {
  test("loads the bundled protos offline", async () => {
    const root = await loadOgmaRoot();
    expect(root).toBeDefined();
    // Loading twice returns the cached root.
    expect(await loadOgmaRoot()).toBe(root);
  });

  test("known types resolve", async () => {
    const root = await loadOgmaRoot();
    const createPost = lookupType(root, "public.entity.v2.CreatePostRequest");
    expect(createPost.name).toBe("CreatePostRequest");
    expect(createPost.fields.primary).toBeDefined();
    expect(createPost.fields.secondary).toBeDefined();
    expect(createPost.fields.caption).toBeDefined();

    const homeFeed = lookupType(root, "public.home.v2.GetHomeFeedResponse");
    expect(homeFeed.name).toBe("GetHomeFeedResponse");
    expect(homeFeed.fields.cursor).toBeDefined();
    expect(homeFeed.fields.operations).toBeDefined();
  });

  test("unknown type throws", async () => {
    const root = await loadOgmaRoot();
    // protobufjs throws "no such type: <name>" before lookupType's own
    // null check is reached; either way a missing type is an error.
    expect(() => lookupType(root, "public.entity.v2.NoSuchMessage")).toThrow(
      /no such type: public\.entity\.v2\.NoSuchMessage/,
    );
    expect(() => lookupType(root, "definitely.not.a.Type")).toThrow(/no such type: definitely\.not\.a\.Type/);
  });
});
