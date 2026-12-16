# 全APIテストの流れ (test-all.ts)

正式な全APIテストフロー。`bun test-all.ts` で実行する。
実行結果は `local/test-flow-run/<timestamp>/results.json` に保存される。
**原則：テストで作ったものは最後に必ず元に戻す**（try/finally で復元）。

## 前提

- ログイン済みセッション (`.session.json`) があること。なければ先に
  `bun examples/login.ts` でログインする（電話番号＋SMS）。
- `test-assets/black.mp4` / `black.webp`（真っ黒テスト素材）
  があること。投稿テストはこの素材だけを使う（実写真は使わない）。
- メッセージ文面は `test-assets/message-to-nozomi.txt`（現在は「？」）。
  対象ユーザーは `TARGET_USERNAME`（既定 `nozomi_2011`）。

## 実行順序

| # | フェーズ | 書き込むもの | 戻し方 |
|---|---|---|---|
| 0 | セッション | —（読むだけ。期限切れなら refresh） | — |
| 1 | バックアップ | —（読むだけ） | `local/test-flow-run/<ts>/backup.json`＋プロフィール画像を保存 |
| 2 | 読み取りスイープ | —（読むだけ） | — |
| 3 | 投稿作成 | 真っ黒ポスト1件（FRIENDS、可視性は友達のみ） | 8で REST DELETE し、GetPosts で消えたことを確認 |
| 4 | コメント | テストコメント1件 | DeletePostComment し、0件になったことを確認。編集は API が存在しないため対象外 |
| 5 | 投稿編集 | キャプション→PUBLIC→FRIENDS→オーディエンス→タグ→音楽 | 各項目を直後に元の値へ戻す（キャプションは clear、タグは tags_to_remove、音楽は clear） |
| 6 | 友達申請 | 対象が友達でなければ申請1件 | 保留中なら cancelFriendRequest。既に友達なら送らない |
| 7 | メッセージ | 文面ファイルの内容を1件送信 | UpdateMessage(delete, for_everyone) で取り消す |
| 8 | プロフィール変更 | 名前を「元の名前＋テスト」に変更。アイコンは multipart（フィールド `file`、webp、512x512）で変更 | 名前をバックアップ値へ戻す。アイコンは同じ multipart 経路で元画像に戻し、**バイト比較**で確認する（URL は再アップロードで変わるため） |
| 9 | 復元（finally） | — | 7→6→4→3→8の逆順で復元し、最後にプロフィールがバックアップと一致することを確認。復元できなかったものは終了時に明記し、exit code 2 |

## 環境変数

- `TARGET_USERNAME`（既定 `nozomi_2011`）
- `MESSAGE_FILE`（既定 `test-assets/message-to-nozomi.txt`）
- `SKIP_MESSAGE=1` / `SKIP_PROFILE=1` / `SKIP_FRIEND=1` — 該当パートを飛ばす
- `DRY_WRITES=1` — 読み取りスイープのみ。書き込みは一切しない

## ライブ検証済みの事実（2026-12-16 のバッチより）

- コメント作成・削除 ✅／コメント編集 ❌（API なし）
- キャプション設定・クリア ✅／可視性 PUBLIC↔FRIENDS ✅／オーディエンス ✅
- タグ：`UpdatePost tag_mentions` は gRPC status 3 で失敗。正式な経路は
  `CreatePostTags`（本フローで使用）。結果は実行時に記録する
- 音楽：`UpdatePost music` ✅（ISRC のカタログ検証なし。クリアも ✅）
- 友達申請：REST `POST relationships/friend-requests` は既に友達の場合
  `status: "accepted"` を返す。送信済み一覧は空になる
- メッセージ：`CreateConversation` の会話 ID は
  `conversation.conversation_id.id` にある（`conversation.id` ではない）。
  `sendMessage` は `envelope.body.type` に数値 `1` が必須
  （文字列 `"BODY_TYPE_TEXT"` は protobufjs verify で弾かれる）。
  送信後の確認は GetMessages FORWARDS（BACKWARDS from seq 0 は 0 件になる）
- プロフィール名：`PATCH person/profile` ✅（設定・復元とも確認済み）
- アイコン：✅ 2026-12-16 解決。`PUT /person/me/profile-picture` は
  multipart/form-data（フィールド `file`、webp/jpeg、最大 **1000px/辺**）で
  512x512 webp が 200。正確な境界は 2026-12-16 12:50 に二分探索で確定：
  1000x1000 は通り、1001x1001 は 400 `bad-image-resolution`。jpeg も同じ
  1000px 制限。縦長 1000x1500・横長 1500x1000 も失敗するため上限は辺ごと
  （幅だけではない）。raw bytes → 400 `file-not-found`、PNG → 400
  `bad-mimetype`、1080 → 400 `bad-image-resolution`。復元はバイト比較で確認
- 投稿削除：REST `DELETE content/posts/{id}` ✅（ogma の
  `EventPostService/DeletePost` は proto がロード対象外で呼べない）
- 関係サイクル（別スクリプト `実行スクリプト（ローカルのみ）`）：
  `DeleteRelationship` (FRIENDS=13) で友達解除 ✅、`GetUserRelationships`
  で状態確認 ✅。ただし `CreateRelationship` (BLOCK=2) は gRPC status 12
  UNIMPLEMENTED でブロック不可 ❌。再申請は `status: "sent"` で保留中に
  なるため、サイクル後に友達に戻すには相手の承認が必要。**このフロー
  (`test-all.ts`) は友達申請を送らない前提のため、関係サイクルは本フロー
  に含めないこと**

## 既知の未検証項目

- `feeds.getRecommendationsFriendsAndReverse`（ハッシュ化電話番号が必要）
- RealMoji の書き込み — **2026-12-16 12:50–12:57 に positive path
  （友達の投稿へのリアクション）を試行済みが全経路で失敗**：ogma v2
  `CreatePostRealmoji`（メディア付き・絵文字のみ）は 2xx `{}` を返すが
  何も残らない、ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji`
  （メディア付き・絵文字のみ）も 2xx `{}` で何も残らない、REST
  `POST content/realmojis` は 404、`PUT content/realmojis/instant` と
  `PUT content/realmojis?postId=&postUserId=` は友達の投稿でも 400。
  「自分の投稿だけ無視される」という仮説は否定された。2026-12-16 18:44
  の webp ラウンドと 21:43 のサイズラウンド（512x512 webp、1000x1000
  webp、1080x1080 png、720x1280 webp）でも同じ結果で、**画像形式も
  画像サイズも原因ではない**ことが確定。2026-12-17 01:50 の H1/H2
  ライブテストでも否定された：H1 の専用アップロード先は見つかり
  （`GET content/realmojis/upload-url?mimeType=image/webp` → 200、
  `Photos/<uid>/realmoji/<id>.webp` の署名 URL。PUT は全返却ヘッダー付き
  かつ 1024 バイト以上が必要 — 528 バイトは `EntityTooSmall` で 400、
  1528 バイトのノイズ入り真っ黒 webp は PUT 200）、ogma v2・v1 どちらで
  送っても保存されず。H2（保存済み 😲 のメディア参照で v2・v1・絵文字のみ）
  も保存されず。既知の書き込み経路は存在しない。H3（v2 create は死んだ
  RPC）は **2026-12-17 の IPA 静的解析で確定**（アプリの Swift コードは
  ogma RealMoji 書き込み RPC を一切呼ばず、書き込み経路は REST）。
  2026-12-17 07:26 の T1–T6 ライブテストでは `postId`+`postUserId` 入り
  でも T1 GET → 404、T2 PUT instant → 400、T3 POST → 404、T4 → 400、
  T5 は削除対象なしとなり、**REST RealMoji 面はサーバー側で死んでいる
  ことが確定**。残るのは T6（実アプリの Reqable HAR）のみ。詳細は
  [write-tests/WRITE-TESTS.md](verification/write-tests.md)
  （"RealMoji T1–T6 live tests" 節）と [resolve-open-items/RESOLVE-OPEN-ITEMS.md](resolve-open-items.md)。
  読み取り（`GetPostRealmojis`）は動作確認済み
- `ActivityService/MarkActivitiesAsSeen` — proto にあり、未呼出
- プロフィール画像の最大解像度：✅ **2026-12-16 12:50 に解決 — 1000px/辺**
  （1000x1000 通過、1001x1001 失敗。jpeg も同じ。縦長 1000x1500・横長
  1500x1000 も失敗）。詳細は
  [resolve-open-items/RESOLVE-OPEN-ITEMS.md §2](resolve-open-items.md)
  と `実行ログ（ローカルのみ）`

## 2026-12-16 12:26–12:34 に解決済み（詳細は resolve-open-items.md）

- **コメント編集は存在しない（確定）** — `PostService`・`interaction.v2
  CommentService` とも Update RPC なし、`UpdatePost` にコメント欄なし、
  REST PUT/PATCH `content/comments/{id}` は 404
- **プロフィール画像の正しい経路** — multipart/form-data、フィールド
  `file`、webp/jpeg、最大 **1000px/辺**（512x512 webp で 200）。正確な境界は
  2026-12-16 12:50 に二分探索で確定（1000x1000 通過、1001x1001 は 400
  `bad-image-resolution`、jpeg も同じ、縦長 1000x1500・横長 1500x1000 も
  失敗）。raw bytes → 400 `file-not-found`、PNG → 400 `bad-mimetype`、
  1080 → 400 `bad-image-resolution`、JSON `{url}`/`{bucket,path}` → 400。復元は
  バイト比較で確認すること（再アップロードで CDN URL が変わるため）
- **RealMoji** — ogma `CreatePostRealmoji` は 2xx `{}` を返すが自分の投稿
  には何も残らない（リスト 0 件）。REST instant は 400 で死んでいる。
  **2026-12-16 12:50–12:57 に友達の投稿への positive path を試行済み
  が全経路で失敗**：ogma v2（メディア付き・絵文字のみ）、ogma v1
  unified（メディア付き・絵文字のみ）は 2xx `{}` で何も残らず、REST
  POST は 404、PUT instant / PUT photo は友達の投稿でも 400。既知の
  書き込み経路は存在しない。詳細は
  [write-tests/WRITE-TESTS.md](verification/write-tests.md)
- **401 グループの原因は確定：廃止ルート** — 追加ヘッダーでも 401 のまま
  で、レスポンスは GCS の XML エラー（`AuthenticationRequired`）。
  レガシーホスト `mobile.bereal.com` は ECONNRESET。ogma 側が正規の経路
  （discovery は `officialaccounts.discovery.v1`、search は `SearchInterest`）
- **`MediaUploadService/CreateUploadUrls`** ✅（type 1/2/5/7）と
  **`RealTimeStreamService/Stream`** ✅（接続直後に
  `DATA_TYPE_CHAT_EVENT_TYPE_CONFIG` が 1 件届く）— 両方実装・検証済み
  （`src/utils/grpc.ts` の `stream()`、`ogma.streamRealtime()`）
- **ブロックの正しい経路** — REST `POST moderation/block-users
  {blockedUserId}` / `DELETE moderation/block-users/{id}` /
  `GET moderation/block-users`。**2026-12-16 12:50–12:51 にライブで
  エンドツーエンド検証済み**（`実行スクリプト（ローカルのみ）`、
  対象 nozomi_2011）：ブロックで一覧 3→4 件・ogma 辺が
  `GRAPH_TYPE_BLOCK` に、解除で一覧 3 件に戻り辺が消え、再申請は
  `status: "sent"` で開始状態（友達でない・送信済み保留中）に完全復元。
  副次効果としてブロックは保留中の送信済み友達申請を消す。ogma の
  `CreateRelationship` (BLOCK) は status 12 UNIMPLEMENTED。詳細は
  [write-tests/RELATIONSHIP-TESTS.md](verification/relationship-tests.md#block-cycle--live-verified-end-to-end-2026-12-16-12501251-jst)。
  なお ogma の関係辺の読み取りは遅延することがあり（直後の再読で
  `GRAPH_TYPE_BLOCK` が残像として出た）、ブロック状態の正は REST の
  `GET moderation/block-users` 一覧で確認すること

## 過去の実行

- 2026-12-17 07:26 JST：**RealMoji T1–T6 ライブテスト（ユーザー指示）**。
  IPA 静的解析で判明した `postId`+`postUserId` を入れて REST 面を再試行。
  対象は友達の投稿（`fxxkbxxzk`、`q_kAJOunMsJYQldulTXza`、ベースライン
  ogma 2 件、own 0）。T1 GET `?postId&postUserId` → 404、T2 PUT instant
  （両識別子＋メディア入り）→ 400、T3 POST フルボディ → 404、T4
  `/person/` upload-url 経由のメディアで PUT instant → 400、T5 DELETE は
  削除対象なし（プローブ 400）。**REST RealMoji 面はサーバー側で死んでいる
  ことが確定**。残るのは T6（実アプリの Reqable HAR）のみ。テスト投稿 1 件は
  作成・削除済み、復元漏れなし。スクリプトは
  `実行スクリプト（ローカルのみ）`、結果は
  `run-2026-12-17-realmoji-t1t6/results.json`（9 OK、5 INFO、12 FAIL、
  1 SKIP）。Secret は docs-only モデル（`loadLocalSecrets()` 経由）で読み込み。
- 2026-12-17 01:50 JST：**RealMoji H1/H2 ライブテスト（ユーザー指示）**。
  対象は友達の投稿（`fxxkbxxzk`、`q_kAJOunMsJYQldulTXza`、ベースライン
  2 件、own 0）。H1：専用アップロード先を 22 バリアントのプローブで発見
  （単数形 `mimeType=image/webp` のみ 200、他は 400/404）。PUT の注意点
  2 つも判明：ファイルは 1024 バイト以上が必要（528 バイトの真っ黒 webp
  は GCS `EntityTooSmall` で 400。1528 バイトのノイズ入り真っ黒 500×500
  webp は PUT 200）、`cache-control` は署名ヘッダーなので省略すると
  `MalformedSecurityHeader` で 400。PUT 200 まで到達したうえで ogma v2・
  v1 どちらで送っても 2xx `{}` で保存されず — **H1 は否定された**。H2：
  保存済み 😲 のメディア参照で v2・v1、絵文字のみの 3 バリアントとも
  2xx `{}` で保存されず — **H2 は否定された**。テスト投稿 2 件は作成・
  削除済み、復元漏れなし。スクリプトは
  `実行スクリプト（ローカルのみ）` /
  `test-realmoji-h1-put.ts` / `test-realmoji-h1-send.ts`、結果は
  `run-2026-12-17-realmoji-h1h2/results.json`（15 OK、19 INFO、11 FAIL、
  1 SKIP）。副産物：専用アップロード先の使い方が確定し、
  `getRealMojiUploadUrl(mimeType)` としてライブラリに実装済み。
- 2026-12-16 12:50–12:57 JST：**RealMoji positive path 試行（4ラウンド、
  全経路で失敗）**。友達の投稿（`ayuto_0514`）を対象に、ogma v2
  `CreatePostRealmoji`（メディア付き・絵文字のみ）、ogma v1
  `UnifiedPostService/CreateUnifiedPostRealmoji`（メディア付き・絵文字のみ）、
  REST `POST content/realmojis`（404）、REST `PUT content/realmojis/instant`
  と `PUT content/realmojis?postId=&postUserId=`（400）を試行。いずれも
  RealMoji は保存されず（v2 リストの own 件数は 0 のまま）。各ラウンドで
  真っ黒テスト投稿を1件ずつ作成・削除し、復元漏れなし。スクリプトは
  `local/write-tests/test-realmoji-{positive,unified,rest,instant}.ts`、
  結果は同ディレクトリの `run-2026-12-16-realmoji-*/results.json`。
  詳細は [write-tests/WRITE-TESTS.md](verification/write-tests.md)。
- 2026-12-16 18:44 JST：**RealMoji webp ラウンド**。同じ positive path
  を真っ黒 WEBP（1080x1440）で再試行。対象は友達の投稿（`chris0917`）。
  新判明：`CreateUploadUrls` type 2 は `image/webp` を受け付ける
  （`instant_realmoji[]` が返り `Content-Type: image/webp`、PUT 200）。
  それでも ogma v2 / v1 unified は 2xx `{}` で何も残らず（own 0 のまま）。
  **画像形式は原因ではない**。テスト投稿は作成・削除済み、復元漏れなし。
  スクリプトは `実行スクリプト（ローカルのみ）`、結果は
  `run-2026-12-16-realmoji-webp/results.json`。
- 2026-12-16 21:43 JST：**RealMoji サイズラウンド**。形式が原因ではないと
  分かったので、メディアのサイズを変えて再試行（512x512 webp、1000x1000
  webp、1080x1080 png、720x1280 webp）。対象は友達の投稿（`fxxkbxxzk`、
  ベースライン 0 件）。全サイズでアップロードは PUT 200、ogma v2
  `CreatePostRealmoji` は 2xx `{}` だがリストは 0 のまま、自分の分も 0。
  **画像サイズも原因ではない**。テスト投稿は作成・削除済み、復元漏れなし。
  スクリプトは `実行スクリプト（ローカルのみ）`、結果は
  `run-2026-12-16-realmoji-size/results.json`（21 OK、10 INFO、4 FAIL、
  1 SKIP）。
- 2026-12-16 12:12–12:20 JST：手動バッチ（`test-writes.ts` /
  `test-writes-resume.ts`）。詳細は
  [write-tests/WRITE-TESTS.md](verification/write-tests.md)。
  投稿は削除済み、プロフィールは復元済み、メッセージ「？」1件は
  nozomi_2011 との会話に残っている（バッチ時点では取り消し API が
  未確認だったため）。
- 2026-12-16 12:33 JST：**`test-all.ts` 第2回実行（73 OK、1 SKIP、0 FAIL、
  復元漏れなし）**。`SKIP_FRIEND=1`（nozomi_2011 への申請が保留中のため）。
  結果は `local/test-flow-run/2026-12-16T03-33-08-866Z/results.json`。
  新規検証：MediaUploadService（type 1/2/5/7）、Stream（config メッセージ
  受信）、RealMoji プローブ（自分の投稿では 0 件のまま）、プロフィール画像
  multipart 512x512 での変更＋バイト一致での復元確認。
- 2026-12-16 12:19–12:21 JST：**`test-all.ts` 初回実行（66 OK、4 FAIL/SKIP）**。
  結果は `local/test-flow-run/2026-12-16T03-19-22-955Z/results.json`。
  新たに判明したこと：
  - タグ付けは `CreatePostTags` で成功（`tag_id` 返却）。`UpdatePost
    tag_mentions` は status 3 で失敗する。削除は `tags_to_remove` で成功
  - メッセージの取り消しは `UpdateMessage(delete, for_everyone)` で成功。
    対象メッセージは `BODY_TYPE_DELETED` になり、システムメッセージ
    （`BODY_TYPE_SYSTEM_DELETED_MESSAGE`）が追加される。バッチの「？」
    （seq 3）は意図通り残っている
  - 投稿削除は REST DELETE で成功（GetPosts で消滅を確認）。復元ロジックの
    バグ（空ボディ＝null を失敗と誤認）を修正済み
  - プロフィール画像の PUT は再び 400 `file-not-found`。未解決のまま
  - 復元漏れ：なし（投稿・コメント・メッセージ・プロフィールすべて復元済み）
- 2026-12-16 12:50 JST：**プロフィール画像の最大解像度スイープ**
  （`実行スクリプト（ローカルのみ）`）。
  二分探索で **1000px/辺** を確定（1000x1000 webp/jpeg 通過、1001x1001
  失敗、縦長 1000x1500・横長 1500x1000 も失敗）。元画像へ復元しバイト一致
  を確認、最終プロフィールもバックアップと一致。復元漏れなし。
  結果は `実行ログ（ローカルのみ）`。
- 2026-12-16 12:24–12:25 JST：**関係サイクルテスト**（`実行スクリプト（ローカルのみ）`）。
  詳細は [write-tests/RELATIONSHIP-TESTS.md](verification/relationship-tests.md)。
  友達解除 ✅、ブロック ❌（status 12 UNIMPLEMENTED）、解除は空成功
  （ブロック自体が無かったため未検証）、再申請は `status: "sent"` で
  保留中の送信済み申請となり、終了時点では友達に戻っていない
  （相手の承認待ち）。「？」メッセージは触っていない。
- 2026-12-16 12:50–12:51 JST：**ブロックサイクルテスト**（`実行スクリプト（ローカルのみ）`）。
  詳細は [write-tests/RELATIONSHIP-TESTS.md](verification/relationship-tests.md#block-cycle--live-verified-end-to-end-2026-12-16-12501251-jst)。
  開始状態は保留中の送信済み申請。REST `POST moderation/block-users`
  でブロック ✅（一覧 3→4 件、ogma 辺 `GRAPH_TYPE_BLOCK`、保留中の
  申請は消滅）、`DELETE moderation/block-users/{id}` で解除 ✅（一覧
  3 件に戻る、辺消滅）、再申請 `status: "sent"` ✅ で開始状態に完全
  復元（友達でない・送信済み保留中・辺は `GRAPH_TYPE_FRIEND_REQUESTS`
  のみ、ブロック一覧は既存 3 件のみ）。独立スクリプトでの再読で一度
  `GRAPH_TYPE_BLOCK` の残像が出たが、20 秒後の再読では消えていた
  （ogma 辺の読み取り遅延。ブロック状態の正は REST 一覧で確認）。
  「？」メッセージは触っていない。
