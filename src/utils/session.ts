import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { BeRealSession } from "../types.js";

/**
 * Session persistence. Tokens are written to a local JSON file
 * (default `.session.json`, gitignored). NEVER commit this file.
 *
 * The on-disk shape is exactly `BeRealSession`:
 * `{ accessToken, refreshToken, uid, accessTokenExpiresAt, deviceId, savedAt }`.
 * `parseSession` validates that shape so a corrupt or foreign file
 * never produces a half-valid session.
 */
export function parseSession(data: unknown): BeRealSession | null {
  if (typeof data !== "object" || data === null) return null;
  const s = data as Record<string, unknown>;
  if (
    typeof s.accessToken !== "string" ||
    !s.accessToken ||
    typeof s.refreshToken !== "string" ||
    !s.refreshToken ||
    typeof s.uid !== "string" ||
    !s.uid ||
    typeof s.accessTokenExpiresAt !== "number" ||
    typeof s.deviceId !== "string" ||
    !s.deviceId
  ) {
    return null;
  }
  return {
    accessToken: s.accessToken,
    refreshToken: s.refreshToken,
    uid: s.uid,
    accessTokenExpiresAt: s.accessTokenExpiresAt,
    deviceId: s.deviceId,
    savedAt: typeof s.savedAt === "number" ? s.savedAt : Date.now(),
  };
}

export async function saveSession(session: BeRealSession, path = ".session.json"): Promise<void> {
  await mkdir(dirname(path) === "." ? "." : dirname(path), { recursive: true }).catch(() => undefined);
  await writeFile(path, JSON.stringify({ ...session, savedAt: Date.now() }, null, 2), "utf-8");
}

export async function loadSession(path = ".session.json"): Promise<BeRealSession | null> {
  try {
    const raw = await readFile(path, "utf-8");
    return parseSession(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}
