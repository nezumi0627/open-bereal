# Relationship-cycle test — nozomi_2011 — 2026-12-16 12:24–12:25 JST

Explicit user order. Target: `nozomi_2011` only.
Script: `test-relationships.ts` (run once). Full step log:
relationship-results.json (`relationship-results.json`、ローカルのみ).
Client methods added for this test: `ogma.getUserRelationships` /
`ogma.createRelationship` / `ogma.deleteRelationship` (`src/endpoints/ogma.ts`).

## Cycle

| # | Step | Call | Result |
|---|---|---|---|
| 0 | Starting state | REST `GET relationships/friends` + ogma `GetUserRelationships([id], [13, 2, 16])` | ✅ Friends. `isFriend=true`, ogma edge `GRAPH_TYPE_FRIENDS`, sent/received request lists empty |
| 1 | REMOVE friend | ogma `RelationshipService/DeleteRelationship {target_id, graph_type: 13 (FRIENDS)}` | ✅ Returned `{}`. Verified: not in friends list, ogma edges `[]` |
| 2 | BLOCK | ogma `RelationshipService/CreateRelationship {target_id, graph_type: 2 (BLOCK)}` | ❌ **gRPC status 12 UNIMPLEMENTED** — the server does not implement CreateRelationship for BLOCK. Verified: no BLOCK edge, still not a friend |
| 3 | UNBLOCK | ogma `RelationshipService/DeleteRelationship {target_id, graph_type: 2 (BLOCK)}` | ⚠️ Returned `{}` (empty success) — but there was no block to remove (step 2 failed), so this only proves the call does not error on a non-existent edge. **Not proof that unblocking works.** Note: the immediately following `GetUserRelationships` read transiently showed `GRAPH_TYPE_FRIENDS` once; the later fresh reads (step 4 + re-verification below) consistently show no FRIENDS edge, so that single read is treated as stale/phantom, not a restored friendship |
| 4 | ADD again | REST `POST relationships/friend-requests {userId}` | ✅ Returned `status: "sent"` (mutualFriends 1). Verified: NOT in friends list, ogma edge `GRAPH_TYPE_FRIEND_REQUESTS`, sent-requests list contains nozomi_2011 with `status: "sent"` |

## Final state (re-verified by a fresh read after the run)

- **NOT friends.** `nozomi_2011` is a **pending outgoing friend request**
  (`status: "sent"`). The friendship is restored only when nozomi_2011
  accepts it in the app. No further action was forced (per task instruction).
- Block/unblock could not be verified end-to-end in *this* run because the
  ogma block call itself is unimplemented server-side (status 12). The
  correct block path was then found and **live-verified end-to-end in the
  block-cycle test below (2026-12-16 12:50–12:51)**: REST
  `POST moderation/block-users` / `DELETE moderation/block-users/{id}` /
  `GET moderation/block-users`, with full restore to the starting state.
- The earlier "？" message (seq 3) was not touched (not edited, not deleted).
- No other user, post, message, or profile field was touched. No SMS/login
  flow was used (saved session only).

## Block path — RESOLVED (investigation only, 2026-12-16 12:26 JST; LIVE VERIFIED end-to-end 12:50–12:51 — see "Block cycle" section below)

No live block/unblock was executed in *this* investigation step (current state with nozomi_2011 is a pending outgoing friend request; per task instruction this stays investigation + record only). The path was then live-verified end-to-end in the block-cycle test below (block → verify in list → unblock → verify gone → re-send friend request → final state matches starting state).

**Correct path (primary candidate, strong evidence): REST moderation API**

| Action | Call |
|---|---|
| Block | `POST moderation/block-users` with JSON body `{ "blockedUserId": "<userId>" }` |
| Unblock | `DELETE moderation/block-users/{id}` |
| List / verify | `GET moderation/block-users` → `{ data: [{ userId, blockedAt, user: { id, username, fullname } }] }` |

**Evidence**
- iOS 4.146.0 binary strings: path templates `/moderation/block-users`
  and `moderation/block-users/{id}` under `ModerationBlockDomain`
  (`BRApiKit21ModerationBlockDomain`); Swift symbols
  `blockUser(id:) async throws` / `unblockUser(id:) async throws`
  (`9blockUser2idySS_tYaKF` / `1unblockUser2idySS_tYaKF`).
- Android 3.103.1 dex strings: same two path templates
  (`moderation/block-users/{blockedUserId}`), `RequestBlockUser` model
  (moderation remote model), `blockUserUseCase` / `unblockUserUseCase`,
  `RemoteGetBlockedUsers` model, `SettingsBlockedUsersDestination`
  (blocked-users list screen). The request-body field name is
  `blockedUserId`.
- **Live verification (read-only GET only): `GET moderation/block-users`
  returned HTTP 200 with the account's existing blocked users (3 entries,
  blocked 2024-07–2026-05 via the app)** — the collection path is live
  server-side. Probe script: `probe-block-path.ts`. No usernames are
  recorded here (private data); only the count and the response shape.
- The ogma route is NOT the block path: `RelationshipService/
  CreateRelationship {graph_type: 2 (BLOCK)}` → gRPC status 12
  UNIMPLEMENTED (step 2 above), and no `Block` RPC exists in any bundled
  ogma proto (`GRAPH_TYPE_BLOCK = 2` is only an enum value).
- Secondary, untested candidate: the low-level
  `relationship.graph.v1.RelationshipService` (`AddEdgeAndInverse` /
  `RemoveEdgeAndInverse` / `SetEdgeState`) — a raw graph API, not the
  public path; do not use without verification.

**Why the two path templates:** `POST` to the collection
(`/moderation/block-users`) creates the block; `DELETE` on the item
(`/moderation/block-users/{id}`) removes it — the standard REST shape
matching the iOS `blockUser(id:)` / `unblockUser(id:)` pair. (The Android
`{blockedUserId}` template is the same item path; which verb the Android
client pairs with it is not visible in strings, but DELETE-for-unblock
is the consistent reading.)
**Future live test:** `GET moderation/block-users` before/after gives a
clean verification (entry appears after block, disappears after unblock)
without touching any other state.

## Block cycle — LIVE VERIFIED end-to-end (2026-12-16 12:50–12:51 JST)

Explicit user order. Target: `nozomi_2011` only. Script:
`test-block-cycle.ts` (run once). Full step log:
block-cycle-results.json (`block-cycle-results.json`、ローカルのみ).
No client code changes were needed (generic REST `client.post` /
`client.delete` + existing `relationships` / ogma methods).

Starting state was the pending outgoing friend request left by the
12:24–12:25 relationship test (not friends, `status: "sent"`).

| # | Step | Call | Result |
|---|---|---|---|
| 0 | Starting state | REST `GET relationships/friends` + `GET relationships/friend-requests/sent` + ogma `GetUserRelationships([id], [13, 2, 16])` + `GET moderation/block-users` | ✅ Not friends, sent request `status: "sent"`, ogma edge `GRAPH_TYPE_FRIEND_REQUESTS`, blocked list 3 entries (pre-existing, none is the target) |
| 1 | BLOCK | REST `POST moderation/block-users {blockedUserId}` | ✅ Returned `{}`. Verified: blocked list grew 3 → 4, entry for nozomi_2011 with `blockedAt` 2026-12-16T03:50:18Z; ogma edge became `GRAPH_TYPE_BLOCK`. Side effect: the pending outgoing friend request disappeared (sent-requests no longer contains the target) |
| 2 | UNBLOCK | REST `DELETE moderation/block-users/{id}` (id = the blocked user's id; empty body) | ✅ Returned null (empty body, same as other REST DELETEs). Verified: blocked list back to 3, target gone; ogma edges `[]` |
| 3 | RE-SEND friend request | REST `POST relationships/friend-requests {userId}` | ✅ Returned `status: "sent"` (mutualFriends 1). Verified: NOT in friends list, sent-requests contains the target with `status: "sent"`, ogma edge `GRAPH_TYPE_FRIEND_REQUESTS` |
| 4 | Final state (fresh read, independent script `verify-rel-state.ts`) | same reads as step 0 | ✅ **Matches starting state exactly**: not friends, outgoing request `sent`, ogma edge only `GRAPH_TYPE_FRIEND_REQUESTS`, blocked list 3 pre-existing entries only |

**Stale-read note:** the first independent re-verification (immediately
after the run) transiently showed BOTH `GRAPH_TYPE_BLOCK` and
`GRAPH_TYPE_FRIEND_REQUESTS`, even though the REST blocked list already
excluded the target. A second fresh read ~20 s later showed only
`GRAPH_TYPE_FRIEND_REQUESTS`. Same phantom-edge pattern as the 12:25
run (a single `GRAPH_TYPE_FRIENDS` read). ogma relationship reads can
lag; the REST `GET moderation/block-users` list is the authoritative
source for block state — always confirm with a second fresh read when
the result matters.

**Verified call shapes (new)**
- `POST moderation/block-users {blockedUserId}` → `{}` (empty success).
  Blocking cancels any pending outgoing friend request to that user.
- `DELETE moderation/block-users/{blockedUserId}` → null (empty body).
- `GET moderation/block-users` → `{data: [{userId, blockedAt, user: {id, username, fullname}}]}` — authoritative for block state.

The earlier "？" message (seq 3) was not touched. No other user, post,
message, or profile field was touched. No SMS/login flow was used
(saved session + refresh only).

## Verified call shapes (new)

- `ogma RelationshipService/DeleteRelationship {target_id, graph_type}`
  works for FRIENDS=13 (unfriend). Response `{}` (empty).
- `ogma RelationshipService/GetUserRelationships {target_ids, graph_types}`
  returns edges with `graph_type` as string enum name; usable to verify
  friend / block / request state. Note: a single read can be stale — verify
  with a fresh read when the result matters.
- REST `POST relationships/friend-requests` on a non-friend returns
  `status: "sent"` (vs `"accepted"` when already friends).
