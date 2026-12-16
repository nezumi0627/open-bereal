# OpenBeReal — 検証状態一覧

最終更新: 2026-12-16 12:57 JST。今日 1 日の全作業の結論を 1 つの表にまとめたもの。
**まずここを見ること。** 詳細な証拠は各行の「証拠」欄のファイルにある。

凡例: ✅ ライブ検証済み (2026-12-16、実アカウント) / ❌ ライブで失敗を確認 /
⚠️ 呼べるが効果なし (2xx を返すが何も保存されない) / 🕰️ 未呼出 /
🚧 未実装 (proto にある/ない)。

対象: auth-l7 5 件 + Firebase 交換 1 件 + mobile-l7 REST 46 件 + モデレーション 3 件 + ogma 39 件 = 94 件。
README.md と docs/RESEARCH.md の主張はすべてこの表と一致する。

## 認証 (auth-l7 + Firebase) — 6 件、すべて ✅

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `POST /api/vonage/data-exchange` | ✅ | docs/RESEARCH.md §3 | captcha チャレンジ取得 |
| `POST /api/vonage/request-code` | ✅ | docs/RESEARCH.md §3 | `tokens: []` で SMS 送信可 (Arkose 不要、2026-12 時点) |
| `POST /api/vonage/check-code` | ✅ | docs/RESEARCH.md §3 | Firebase カスタムトークン取得 |
| `POST /token` (grant_type=firebase) | ✅ | docs/RESEARCH.md §3 | **Firebase ID トークン必須** (カスタムトークン直送は 400) |
| `POST /token` (grant_type=refresh_token) | ✅ | docs/RESEARCH.md §3 | セッション更新 |
| `POST accounts:signInWithCustomToken` (Firebase) | ✅ | docs/RESEARCH.md §3 | **バンドル ID ヘッダー必須** (`X-Ios-Bundle-Identifier: AlexisBarreyat.BeReal`、無しだと 403) |

## REST フィード・推薦 (mobile-l7) — 11 件

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `GET feeds/friends-v1` | ✅ | verification/rest.md | 友達フィードはこちらの経路 |
| `GET feeds/friends` | ❌ 401 | verification/rest.md, resolve-open-items.md §4 | 廃止ルート (§9)。friends-v1 を使うこと |
| `GET feeds/discovery` | ❌ 401 | 同上 | 廃止ルート。ogma `officialaccounts.discovery.v1` が正規 |
| `GET feeds/memories` | ✅ | verification/rest.md | |
| `GET feeds/memories-v1` | ✅ | verification/rest.md | |
| `GET feeds/memories/video` | ✅ | verification/rest.md | `{status, url}` |
| `GET feeds/people` | ❌ 401 | verification/rest.md, RESOLVE-OPEN-ITEMS.md §4 | 廃止ルート |
| `GET feeds/friends-of-friends` | ✅ | verification/rest.md | |
| `GET feeds/user-stats` | ✅ | verification/rest.md | |
| `GET recommendations/contacts` | ✅ | verification/rest.md | |
| `GET recommendations/friends-and-reverse` | 🕰️ | verification/rest.md | 入力 (ハッシュ化電話番号) が無く未呼出 |

## REST 人物・設定 (mobile-l7) — 9 件

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `GET person/me` | ✅ | verification/rest.md | ログイン時にも検証済み |
| `GET terms` | ✅ | verification/rest.md | |
| `GET settings` | ✅ | verification/rest.md | mandatoryVersions, storage, CDN, featureFlags |
| `GET settings/notification-push` | ✅ | verification/rest.md | |
| `GET person/profile` | ❌ 404 | verification/rest.md | `getMe` を使うこと |
| `PATCH person/profile` | ✅ | verification/write-tests.md | 名前 (fullname) の設定・復元とも確認 |
| `PATCH person/me/username` | 🕰️ | — | 書き込みのため未呼出 |
| `PUT person/me/profile-picture` | ✅ | resolve-open-items.md §2, docs/RESEARCH.md §8 | multipart/form-data、フィールド `file`、webp/jpeg、最大 **1000px/辺** (1000x1000 通過、1001x1001 失敗)。復元はバイト比較で確認 |
| `GET person/realmojis/upload-url` | ✅ | IPA 静的解析の記録（ローカルのみ）, verification/write-tests.md | 2026-12-17、単数形 `mimeType=image/webp` で 200。`/content/` 側と同じ |

## REST コンテンツ・投稿 (mobile-l7) — 16 件

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `GET content/posts/multi-format-upload-url` | ✅ | verification/rest.md, verification/post-test.md | `mimeTypes` (キャメル、繰り返し) のみ可。`video/mp4` のみ受付。2 値で 4 URL |
| `GET content/posts/upload-url` | ❌ 400 | verification/rest.md | "Legacy endpoint does not support video, use multi-format-upload-url" |
| `POST content/posts` | 🕰️ | verification/rest.md | レガシー形状で未呼出。現行は ogma `CreatePost` (✅) |
| `GET content/posts/me` | ❌ 404 | verification/rest.md | ogma GetHomeFeed/GetMyState を使うこと |
| `POST content/posts/caption` | 🕰️ | verification/rest.md | 未呼出。キャプションは ogma `UpdatePost` で検証済み (✅) |
| `GET content/posts/visibility` | ❌ 400 | verification/rest.md | postId/post_id 両方で失敗、形状不明。可視性は ogma `UpdatePost` で検証済み (✅) |
| `GET content/comments` | ❌ 404 | verification/rest.md | コメントは ogma entities に移行 |
| `POST content/comments` | 🕰️ | verification/rest.md | レガシー。現行は ogma `CreatePostComment` (✅) |
| `GET content/realmojis` | ❌ 404 | verification/rest.md, IPA 静的解析の記録（ローカルのみ） §8 | T1 (2026-12-17 07:26): `?postId&postUserId` 付きでも 404 — 取得経路自体がサーバー側で死んでいる |
| `POST content/realmojis` | ❌ 404 | verification/write-tests.md, IPA 静的解析の記録（ローカルのみ） §8 | T3 (2026-12-17 07:26): `{postId, postUserId, emoji, media}` フルボディでも 404 — ルート自体が無い |
| `GET content/realmojis/upload-url` | ✅ | IPA 静的解析の記録（ローカルのみ）, verification/write-tests.md | 2026-12-17、単数形 `mimeType=image/webp` のみ 200。`Photos/<uid>/realmoji/<id>.webp` の署名 URL。`getRealMojiUploadUrl()` として実装済み |
| `PUT content/realmojis/instant` | ❌ 400 | verification/write-tests.md, IPA 静的解析の記録（ローカルのみ） §8 | T2/T4 (2026-12-17 07:26): 両識別子 + メディア入りボディでも 400 (`/content/`・`/person/` 両方の upload-url 経由)。アップロード先の違いは無関係 |
| `PUT content/realmojis?postId=&postUserId=` | ❌ 400 | verification/write-tests.md | 友達の投稿でも 400 |
| `POST content/screenshots` | 🕰️ | verification/rest.md | 書き込みのため未呼出 |
| `GET content/screenshots/me` | ❌ 404 | verification/rest.md | |
| `GET content/unblurs` | ✅ | verification/rest.md | |

## REST 関係 (mobile-l7) — 7 件

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `GET relationships/friends` | ✅ | verification/rest.md | |
| `GET relationships/friend-requests/sent` | ✅ | verification/rest.md | |
| `GET relationships/friend-requests/received` | ✅ | verification/rest.md | |
| `POST relationships/friend-requests` | ✅ | verification/write-tests.md, RELATIONSHIP-TESTS.md | 既に友達なら `accepted`、友達でなければ `sent` |
| `POST relationships/contacts` | 🕰️ | — | 書き込みのため未呼出 |
| `GET relationships/suggestions` | ❌ 401 | verification/rest.md, RESOLVE-OPEN-ITEMS.md §4 | 廃止ルート |
| `PATCH relationships/friend-requests/{userId}` (取消) | 🕰️ | — | 書き込みのため未呼出 (BeFake#37) |

## REST モデレーション — 3 件、すべて ✅

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `POST moderation/block-users {blockedUserId}` | ✅ | verification/relationship-tests.md | 2026-12-16 12:50–12:51 にライブ検証。ブロックすると保留中の送信済み友達申請は消える |
| `DELETE moderation/block-users/{id}` | ✅ | 同上 | 空ボディ (null) を返す。解除で一覧から消える |
| `GET moderation/block-users` | ✅ | 同上 | ブロック状態の正 (authoritative)。一覧は `{data: [{userId, blockedAt, user}]}` |

## REST その他 (mobile-l7) — 3 件

| API | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `GET search/profile` | ❌ 401 | verification/rest.md, RESOLVE-OPEN-ITEMS.md §4 | 廃止ルート。ogma `UserService/SearchInterest` に移行 (✅) |
| `GET music/spotify/login` | ✅ | verification/rest.md | Spotify の HTML を返す |
| `POST parental-consent-request` | 🕰️ | — | 書き込みのため未呼出 |

## ogma gRPC — 読み取り (21 件)

| メソッド | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `FeedService/GetHomeFeed` | ✅ | verification/ogma.md | 11 authors、カーソルあり |
| `PostService/GetPosts` | ✅ | verification/ogma.md | 2/2 返却。投稿の有無確認にも使う |
| `StateService/GetMyState` | ✅ | verification/ogma.md | moment あり |
| `ActivityService/GetActivityFeed` | ✅ | verification/ogma.md | activities, current_moments, media_objects, cool_down |
| `ChatCoreService/GetConversationsById` | ✅ | verification/ogma.md | 1 会話、2 ユーザー |
| `ChatCoreService/GetConversationFeed` | ✅ | verification/ogma.md | 15 件 |
| `ChatCoreService/GetMessages` | ✅ | verification/ogma.md | 100 envelopes、両方向。FORWARDS from 現在 seq は 0 件 |
| `UserService/GetUserProfile` | ✅ | verification/ogma.md | relationships, user, counter, common_friends |
| `UserService/GetUserInterest` | ✅ | verification/ogma.md | |
| `UserService/SearchInterest` | ✅ | verification/ogma.md | search/profile の代替 |
| `ClosestFriendsService/GetClosestFriends` | ✅ | verification/ogma.md | |
| `AlbumService/GetPinsAlbum` | ✅ | verification/ogma.md | |
| `MemoriesService/GetMemoriesFeed` | ✅ | verification/ogma.md | |
| `StreaksService/GetCompensationDays` | ✅ | verification/ogma.md | |
| `PostService/GetPostComments` | ✅ | verification/write-tests.md | コメントの確認用 |
| `PostService/GetPostRealmojis` | ✅ | verification/write-tests.md | RealMoji の読み取りは動作する (書き込みは ⚠️) |
| `RelationshipService/GetUserRelationships` | ✅ | verification/relationship-tests.md | 友達・ブロック・申請状態の確認用。1 回だけ古い値を返すことがあるので要再確認 |
| `UnifiedPostService/GetUnifiedPostRealmojis` (v1) | ⚠️ | verification/write-tests.md | 呼べるが、既存の RealMoji が 1 件ある投稿でも 0 を返す (v1 は v2 と同じデータを見ていない) |
| `AlbumService/GetAlbum` | 🕰️ | — | 実装済み・未呼出 |
| `AlbumContentService/GetAlbumFeed` | 🕰️ | — | 実装済み・未呼出 |
| `officialaccounts.feed.v1.FeedService/GetOAFanFeed` | 🚧 | — | 未実装 |

## ogma gRPC — 書き込み (18 件)

| メソッド | 状態 | 証拠 | 備考 |
|---|---|---|---|
| `ChatCoreService/SendMessage` | ✅ | verification/write-tests.md | `envelope.body.type` は数値 `1` が必須 |
| `ChatCoreService/UpdateMessage` (delete, for_everyone) | ✅ | verification/write-tests.md, test-flow.md | メッセージ取り消し。対象は `BODY_TYPE_DELETED` になる |
| `ChatCoreService/CreateConversation` | ✅ | verification/write-tests.md | 会話 ID は `conversation.conversation_id.id` |
| `PostService/CreatePost` | ✅ | verification/post-test.md | 真っ黒テスト投稿 1 件で検証。SignedMedia primary/secondary + placeholders |
| `PostService/UpdatePost` | ✅ | verification/write-tests.md | キャプション・可視性・オーディエンス・音楽の設定・復元。汎用 `ogma.call()` 経由 (型付きラッパーなし) |
| `PostService/CreatePostTags` | ✅ | verification/write-tests.md, test-flow.md | タグ付け。削除は `tags_to_remove`。汎用 `ogma.call()` 経由 |
| `PostService/CreatePostComment` | ✅ | verification/write-tests.md | コメント作成 |
| `PostService/DeletePostComment` | ✅ | verification/write-tests.md | コメント削除 (0 件を確認) |
| `PostService/CreatePostRealmoji` | ❌ 死んだ RPC (H3 確定) | verification/write-tests.md, IPA 静的解析の記録（ローカルのみ） §6 | 2xx `{}` を返すが何も保存されない。IPA 静的解析でアプリの Swift コードはこの RPC を一切呼ばないことが確定。書き込み経路は REST |
| `PostService/DeletePostRealmoji` | ❌ 死んだ RPC (H3 確定) | 同上 | アプリのコードからの参照なし (IPA)。削除対象もなし |
| `UnifiedPostService/CreateUnifiedPostRealmoji` (v1) | ❌ 死んだ RPC (H3 確定) | verification/write-tests.md, IPA 静的解析の記録（ローカルのみ） §6 | 2xx `{}` を返すが何も保存されない。アプリのコードからの参照なし (IPA) |
| `UnifiedPostService/DeleteUnifiedPostRealmoji` (v1) | ❌ 死んだ RPC (H3 確定) | verification/write-tests.md, IPA 静的解析の記録（ローカルのみ） §6 | アプリのコードからの参照なし (IPA)。削除対象なし |
| `MediaUploadService/CreateUploadUrls` | ✅ | resolve-open-items.md §5 | type 1/2/5/7。`GoogleUploadUrl` に `path` は無く `url` から導出 |
| `RealTimeStreamService/Stream` | ✅ | resolve-open-items.md §5 | 双方向ストリーム。接続直後に `DATA_TYPE_CHAT_EVENT_TYPE_CONFIG` が 1 件届く |
| `RelationshipService/DeleteRelationship` | ✅ | verification/relationship-tests.md | graph_type 13 = FRIENDS で友達解除。`{}` を返す |
| `RelationshipService/CreateRelationship` | ❌ | verification/relationship-tests.md | graph_type 2 = BLOCK は gRPC status 12 UNIMPLEMENTED。ブロックは REST モデレーション API を使うこと |
| `EventPostService/DeletePost` | ❌ | verification/write-tests.md | proto がロード対象外 (`no such type`)。投稿削除は REST DELETE を使うこと |
| `ActivityService/MarkActivitiesAsSeen` | 🚧 | — | proto にあるが未呼出・未実装 |

## コメント編集 — 存在しない (確定)

コメント編集はどの経路にも存在しない。証拠:
`PostService` に Update RPC なし、`interaction.v2 CommentService` は
Create/CreateLike/Delete/DeleteLike/List のみ、`UpdatePost` にコメント欄なし、
REST PUT/PATCH `content/comments/{id}` は 404。詳細は
resolve-open-items.md §1。`test-all.ts` では
SKIP として記録される。

## 検証済みの数字 (2026-12-16、Secret 注入モデルは 2026-12-17 に再検証)

- Secret 注入モデルへの移行 (2026-12-17): 値を `src/` から除去し、
  `BeRealSecrets` 型 + ローダーに置き換え。`secrets.local.json` から
  注入した値でトークン更新 (`/token`、client_secret) と `getMe`
  (HMAC 署名) を実アカウントで再検証済み
  (`scripts/verify-secrets-refactor.ts`)。単体テスト **74 pass / 0 fail**。
- `test-all.ts` 初回 12:19–12:21: **66 OK / 3 SKIP / 1 FAIL、復元漏れなし**
  (結果: `local/test-flow-run/2026-12-16T03-19-22-955Z/results.json`)
- `test-all.ts` 第2回 12:33: **73 OK / 1 SKIP / 0 FAIL、復元漏れなし**
  (結果: `local/test-flow-run/2026-12-16T03-33-08-866Z/results.json`)
- ブロックサイクル 12:50–12:51: 24 ステップ全 OK、開始状態に完全復元
  (結果: `実行ログ（ローカルのみ）`)
- 関係サイクル 12:24–12:25: 友達解除 ✅、ブロック ❌ (status 12)、再申請 `sent`
  (結果: `実行ログ（ローカルのみ）`)
- プロフィール画像の上限: **1000px/辺** (1000x1000 通過、1001x1001 失敗、
  webp/jpeg 同じ、縦長・横長 1500 辺も失敗)
  (結果: `実行ログ（ローカルのみ）`)
- RealMoji positive path 12:50–12:57: 4 ラウンド、全経路で失敗
  (結果: `local/write-tests/run-2026-12-16-realmoji-*/results.json`)
- RealMoji webp round 18:44: WEBP でも同じ結果。type 2 は `image/webp` を
  受け付ける (PUT 200) が、v2 / v1 unified とも 2xx `{}` で保存されず。
  画像形式は原因ではない
  (結果: `実行ログ（ローカルのみ）`)
- RealMoji size round 21:43: 512x512 webp、1000x1000 webp、1080x1080 png、
  720x1280 webp の 4 サイズを試行。全サイズでアップロードは PUT 200 だが
  ogma v2 は 2xx `{}` で保存されず。画像サイズも原因ではない
  (結果: `実行ログ（ローカルのみ）`)
- RealMoji IPA 静的解析 2026-12-17 (ライブ呼び出しなし): H3 **確定**
  (ogma RealMoji 書き込み RPC はアプリのコードから一切呼ばれない)。
  REST 面は正確に 5 パス。`postId` + `postUserId` がアプリの REST コード内
  のキーであることが判明。`/me/realmojis` は参照なしの文字列定数
  (結果: `IPA 静的解析の記録（ローカルのみ）`)
- RealMoji T1–T6 ライブテスト 2026-12-17 07:26 JST: `postId`+`postUserId`
  を入れた T1 GET → 404、T2 PUT instant → 400、T3 POST → 404、T4
  `/person/` upload-url 経由の PUT instant → 400、T5 DELETE は削除対象
  なし (プローブ 400)。**REST RealMoji 面はサーバー側で死んでいることが
  確定**。残るのは T6 (実アプリの Reqable HAR) のみ — **T6 は保留中
  (2026-12-17 07:40 ユーザー指示「T6は置いておいて」)。再開はユーザーが
  言ったときだけ。**
  (結果: `実行ログ（ローカルのみ）`)

## まだ未解決のもの

1. **RealMoji の書き込み** — 既知の経路は存在しない。形式・サイズとも原因で
   はないことが確定済み。静的調査 2026-12-17 01:22 で仮説 H1–H10 をランク付け
   し、2026-12-17 01:50 の H1/H2 ライブテストで H1・H2 とも否定された
   (H1: 専用アップロード先は見つかり PUT 200 まで到達したが送信は保存されず;
   H2: 保存済み参照でも保存されず)。**IPA 静的解析 2026-12-17 で H3 が確定**
   (ogma RealMoji 書き込み RPC はアプリのコードから一切呼ばれない。書き込み
   経路は REST)。さらに `postId` + `postUserId` がアプリの REST コード内の
   キーであることが判明 — 2026-12-17 07:26 の T1–T5 ライブテストで両識別子
   入りでも GET/POST は 404、PUT/DELETE は 400 のままだったため、**REST
   RealMoji 面はサーバー側で死んでいることが確定**。残るのは T6 のみ:
   決め手は実アプリのリクエストを Reqable HAR で取得すること
   (`traffic-capture-guide.md`)。**T6 は保留中 (2026-12-17
   07:40 ユーザー指示)。** 詳細は
   `IPA 静的解析の記録（ローカルのみ）` §8
   と `resolve-open-items.md` §3。
2. **`ActivityService/MarkActivitiesAsSeen`** — proto にあるが未呼出。
3. **`GET recommendations/friends-and-reverse`** — ハッシュ化電話番号が必要。
4. **`Lqm1/bereal-api の参照コピー（ローカルのみ）.git/` の削除判断** — ユーザーの判断待ち。
   `Lqm1/bereal-api の参照コピー（ローカルのみ）` 内では git / パッケージ管理コマンドを実行しないこと。
5. **nozomi_2011 との友達申請** — 送信済み (`status: "sent"`) の保留中。
   相手の承認待ち。見張りの cron はユーザーの指示で 2026-12-16 12:47 に削除済み。

## 復元のルール (全テスト共通)

テストで作ったもの・変えたものは、最後に必ず元に戻す (try/finally)。
投稿・コメント・メッセージは削除/取り消し、プロフィールはバックアップ値に
復元 (画像はバイト比較で確認)。友達申請は送らないのが原則
(`test-all.ts` は関係サイクルを含まない)。テスト素材は真っ黒画像/動画のみ。
