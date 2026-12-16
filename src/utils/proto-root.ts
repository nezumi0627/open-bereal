/** Shared protobufjs root for the ogma protos bundled under src/proto/. */

import path from "node:path";
import { fileURLToPath } from "node:url";
import protobuf from "protobufjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** src/proto/ — contains ogma/ (55 files) + google/protobuf/ stubs. */
export const PROTO_DIR = path.resolve(HERE, "..", "proto");
const OGMA_DIR = path.join(PROTO_DIR, "ogma");

let cached: protobuf.Root | null = null;

/** Load the ogma protos (cached). Imports in the ogma repo are root-relative,
 * so resolvePath tries: relative to the importing file, then ogma/, then proto/. */
export async function loadOgmaRoot(): Promise<protobuf.Root> {
  if (cached) return cached;
  const root = new protobuf.Root();
  const fs = await import("node:fs");
  root.resolvePath = (origin: string, target: string): string => {
    const candidates = [
      path.resolve(path.dirname(origin), target),
      path.join(OGMA_DIR, target),
      path.join(PROTO_DIR, target),
    ];
    for (const c of candidates) if (fs.existsSync(c)) return c;
    return candidates[0];
  };
  await root.load(
    [
      "public/home/v2.proto",
      "public/entity/v2.proto",
      "public/activity/v2.proto",
      "chat/core/v1.proto",
      "public/relationship/v2.proto",
      "public/content/v2.proto",
      "public/memories/v2.proto",
      "public/streaks/v2.proto",
      "public/shared/v2.proto",
      "public/ad/v2.proto",
      // Added 2026-12-16 (open-items resolution): CommentService
      // (comment edit probe), entity/post/v1 UnifiedPostService,
      // MediaUploadService (upload URLs), RealTimeStreamService (Stream).
      "public/interaction/v2.proto",
      "entity/post/v1.proto",
      "media/upload/v1.proto",
      "realtime/core/v1.proto",
    ].map((f) => path.join(OGMA_DIR, f)),
    { keepCase: true },
  );
  cached = root;
  return root;
}

export function lookupType(root: protobuf.Root, name: string): protobuf.Type {
  const t = root.lookupType(name);
  if (!t) throw new Error(`proto type not found: ${name}`);
  return t;
}
