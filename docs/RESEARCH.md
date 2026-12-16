# OpenBeReal — 調査ノート

調査日: 2026-12-16。BeReal に公式 API はない。以下はすべて非公式リバースエンジニアリング。
凡例: **確認済み** = ソースを直接読んだ/複数独立ソースで一致/ライブで検証済み。
**歴史的** = 2022–2023年資料のみ。**未確認** = 推測・未検証。
全 API の検証状態一覧は [STATUS.md](STATUS.md)
(まずここを見ること)。

## 0. 現状まとめ (2026-12-16 12:57 時点)

- **ログインは実アカウントで検証済み** (2026-12-16 11:55)。フロー: `data-exchange` → `request-code` (`tokens: []`、Arkose 不要) → `check-code` → Firebase `signInWithCustomToken` → BeReal `/token` → `getMe`。セッションは `.session.json` に保存 (アクセストークン 1 時間 + リフレッシュトークン)。
- **2つの罠** (どちらもライブで特定): (1) Firebase 交換には `X-Ios-Bundle-Identifier: AlexisBarreyat.BeReal` が必須 (無しだと 403)。(2) `/token` には生のカスタムトークンではなく **Firebase ID トークン**が必須 (直送だと 400)。
- **秘密値はローテーションされていない**。脱難読化 (SecretsObfuscator = 繰り返し XOR、44 バイト salt) で 34 件を回収し、`client_secret`・本番 Firebase キー・HMAC 鍵・reCAPTCHA キーは 2025-05 と同一と確定。サンドボックス用の一式 (プロジェクト `[redacted]` / [redacted]) も回収済み。詳細は `脱難読化の記録（ローカルのみ）`。
- **Secret の値は 2026-12-17 からライブラリに同梱しない** (docs-only モデル)。値は `BeRealSecrets` 型のフィールド名と入手方法 (`docs/EXTRACT-SECRETS.md`) だけを置き、使う人が自分の IPA から自分で抜く。理由は BeUnblurred の C&D の教訓 (README.md 参照)。回収済みの値は `復号済みプレーンテキスト一覧（ローカルのみ）` (研究用の証拠、配布物ではない) と、メンテナの手元の `secrets.local.json` (git 管理外) にのみある。注入モデルへの移行後も、注入値でのトークン更新 + `getMe` を 2026-12-17 にライブで再検証済み。
- **iOS 4.146.0 のビルド番号は 23097** (IPA から三重確認)。ユーザーの実機は 4.145.0 / 23091。
- **ogma-l7 は本物で、ピンニングもされていない**。Reqable HAR (2 件) で 83 件の gRPC 呼び出しを復号し、Feed/Chat/User/Album/Memories 等のサービス名を確認。`bereal-signature` の形式はクライアント実装と完全一致。ただし `auth-l7` / `mobile-l7` はピンニングされており Reqable では中身が見えない。詳細は `HAR 解析の記録（ローカルのみ）`。
- **ogma gRPC クライアントは実装・ライブ検証済み** (2026-12-16)。読み取り 14 メソッドが実データを返した。詳細は `verification/ogma.md`。
- **REST もライブ検証済み** (2026-12-16)。46 の mobile-l7 パス + 5 の auth-l7 エンドポイント + 3 のモデレーション API を網羅。動作 17 件、400/401/404 で失敗 13 件、書き込み系は大半をライブ検証済み (下記 §6)。投稿アップロードは `video/mp4` のみ可、確定は ogma `PostService/CreatePost`。詳細は `verification/rest.md`。
- **投稿作成はライブ検証済み** (2026-12-16 12:12、ユーザーの指示で真っ黒テスト投稿 1 件を公開)。`multi-format-upload-url` で 4 つの署名付き GCS URL を取得 → PUT → ogma `PostService/CreatePost` (SignedMedia、type 2 / visibility 2 / format 1 / origin 1、キャプションなし)。投稿は `MEDIA_TYPE_VIDEO` の mp4 として保存され、`GetPosts` で確認済み。詳細は `verification/post-test.md`。
- **書き込み系もライブ検証済み** (2026-12-16 12:12–12:57、手動バッチ＋正式フロー `test-all.ts`)。コメント作成・削除 ✅（編集 API なし — 存在しないことが確定）、キャプション・可視性・オーディエンス・音楽の設定と復元 ✅、タグ付けは `CreatePostTags` ✅（`UpdatePost tag_mentions` は status 3 で失敗）、友達申請 ✅（既に友達なら `accepted`）、メッセージ送信 ✅（`envelope.body.type` は数値 `1` が必須）と取り消し ✅（`UpdateMessage` delete で `BODY_TYPE_DELETED` に）、プロフィール名変更・復元 ✅（`PATCH person/profile`）、プロフィール画像 ✅（multipart、最大 **1000px/辺**、二分探索で確定）、投稿削除は REST DELETE ✅。ブロックは REST モデレーション API ✅（ブロック→解除→再申請のサイクル全体をライブ検証済み、開始状態に完全復元）。正式フロー第2回実行 2026-12-16 12:33 は **73 OK、1 SKIP、0 FAIL、復元漏れなし**。詳細は §6・§10、`test-flow.md`。
- **RealMoji の書き込みは既知の経路が存在しない** (2026-12-16 12:50–12:57、友達の投稿への positive path を含め全経路で試行済み。18:44 に WEBP 版、21:43 にサイズ版も再試行したが同じ結果)。ogma v2 / v1 unified は 2xx `{}` を返すが何も残らず、REST POST は 404、PUT instant / PUT photo は 400。type 2 は `image/webp` を受け付ける (PUT 200) が、それでも保存されない — 画像形式は原因ではない。512/720/1000/1080 の各サイズでも同じ — 画像サイズも原因ではない。**IPA 静的解析 (2026-12-17) で H3 が確定**: アプリの Swift コードは ogma RealMoji 書き込み RPC を一切呼ばず、書き込み経路は REST。さらに `postId` + `postUserId` がアプリの RealMoji REST コード内のキーであることが判明 — 過去の PUT/GET 試行は両識別子を送っていなかった。2026-12-17 07:26 の T1–T5 ライブテストで両識別子入りでも GET/POST は 404、PUT/DELETE は 400 のままだったため、REST RealMoji 面はサーバー側で死んでいることが確定。残るのは T6 (実アプリの Reqable HAR) のみだが、**T6 は保留中 (2026-12-17 07:40 ユーザー指示)**。詳細は §7。
- **401 グループの原因は確定：廃止ルート** (2026-12-16)。追加ヘッダーでも 401、レスポンスは GCS の XML エラー、レガシーホスト `mobile.bereal.com` は ECONNRESET。ogma 側が正規の経路。詳細は §9。
- **現在の nozomi_2011 との状態**: 友達ではなく、送信済み友達申請 (`status: "sent"`) の保留中。相手がアプリで承認するまで友達に戻らない。2026-12-16 12:24 の関係サイクル (友達解除→再申請) と 12:50 のブロックサイクル (ブロック→解除→再申請) の結果。メッセージ「？」(seq 3) は会話に残っている。

## 1. 最新バージョン (2026-12-16 調査)

| プラットフォーム | 最新版 | リリース日 | 備考 |
|---|---|---|---|
| iOS | **4.146.0** | 2026-12-14 | Bundle `AlexisBarreyat.BeReal`, iOS 17.0+, 302.6 MB |
| Android | **3.103.1** (code 3608771) | 2026-12-10 | パッケージ `com.bereal.ft` (`.ftw` ではない) |

- App Store: https://apps.apple.com/us/app/bereal-photos-friends-daily/id1459645446
- AppInsider: https://appinsider.io/apps/bereal-photos-friends-daily-1459645446
- APKMirror (リンクのみ、未ダウンロード): https://www.APKMirror.com/uploads/?appcategory=bereal-your-friends-for-real
- APKPure (SHA-256 `78799847aa09267e89346ecd15d2db7697fab933801815d068969efc696cfbe6`): https://apkpure.net/bereal-your-friends-for-real/com.bereal.ft/download
- iOS 4.146.0 のビルド番号: **23097** — 2026-12-16 にユーザーが用意した decrypted IPA から抽出して解決。Info.plist の CFBundleVersion、iTunesMetadata.plist の bundleVersion、バイナリの `PROGRAM:BeReal PROJECT:BeReal-23097` の 3 つが一致。詳細は `IPA 抽出の記録（ローカルのみ）`。なお IPA ファイル自体は末尾 ~56KB が欠けた truncated な zip だったが、Assets.car 以外は 1907/1908 エントリ回収済み。

## 2. ホスト

| ホスト | 役割 | 状態 |
|---|---|---|
| `https://mobile-l7.bereal.com/api` | モバイル API (全データ呼出) | **確認済み** (Lqm1 ソース + 2026-09-24 EUI 計測 + 2026-12-06 DNS スキャンで解決) |
| `https://auth-l7.bereal.com` | サインイン/トークン交換 | **確認済み** (同上) |
| `https://mobile.bereal.com/api` | 旧モバイル API | **死んでいる** — 2026-12-16 に ECONNRESET を確認。現行クライアントは `-l7` を使用 |
| `https://api.bereal.com` | 旧メイン API | 2026-12-06 スキャンで DNS なし。**死んでいる可能性高** |
| `https://ogma.bereal.team` | チャット (gRPC/Connect) | **確認済み (文書上)** — userbradley messaging docs。サービス: `chat.core.v1.ChatCoreService`, `media.upload.v1.MediaUploadService`, `realtime.core.v1.RealTimeStreamService`, `officialaccounts.feed.v1.FeedService`。現行アプリがこのホストを呼ぶかは未確認 (ogma-l7 が実ホスト) |
| `ogma-l7.bereal.com` | チャット (gRPC) | **確認済み — ライブで使用**。4.146.0 IPA の Config フレームワークとメインバイナリの両方で文字列として確認し、2026-12-16 に実際に gRPC を呼んで実データを返した。Reqable HAR ではピンニングされておらず 83 件の呼び出しを復号済み |
| `https://observability-l7.bereal.com/events`, `https://tools-l7.bereal.team` | 観測/ツール | **確認済み** — 4.146.0 IPA の Config フレームワークに記載 |
| `https://securetoken.googleapis.com` | Firebase トークン更新 (旧経路) | **確認済み (旧経路)** |
| `storage.bere.al` / GCS, CDN `cdn.bereal.network` 系 | メディア | **確認済み** |

## 3. ログイン (現行 auth-l7 + Vonage フロー)

出典: Lqm1/bereal-api `src/auth-l7.ts` / `src/constants.ts` / `src/utils.ts` を直接読んだ (2025-05-19 時点のコード)。参照コピーを `Lqm1/bereal-api の参照コピー（ローカルのみ）` に置いた。

**検証済みのフロー (2026-12-16 11:55、実アカウントで成功)**:

1. `POST https://auth-l7.bereal.com/api/vonage/data-exchange` `{phoneNumber}` → `{dataExchange}` (captcha チャレンジ blob)
2. `POST /api/vonage/request-code` `{deviceId, tokens: [], phoneNumber}` → `{vonageRequestId, status}` (6桁 SMS)。**2026-12 時点では Arkose トークンは不要** — iOS ヘッダー付きで `tokens: []` (空配列) だけで通り、SMS が送信された (5 回の試行で確認)。Antibot は Prelude (主) + reCAPTCHA (フォールバック) で、Arkose 公開鍵は 4.146.0 の `Secrets` enum に存在しない
3. `POST /api/vonage/check-code` `{code, vonageRequestId}` → `{status, token: <Firebase カスタムトークン>, uid}`
4. `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken` (+ `X-Ios-Bundle-Identifier: AlexisBarreyat.BeReal` ヘッダー + `X-Firebase-Client`) → Firebase ID トークン。**バンドル ID ヘッダー無しだと 403** (API キーがバンドル制限されているため)
5. `POST https://auth-l7.bereal.com/token` `{client_id:"ios", client_secret:"[redacted]", grant_type:"firebase", token: <ID トークン>}` → `{token_type:"Bearer", access_token: <JWT>, expires_in, scope, refresh_token}`。**生のカスタムトークン直送は 400**
6. 更新: 同じ `/token` に `grant_type:"refresh_token"`。

- アクセストークンは JWT。`user_id` クレームが `bereal-user-id` ヘッダーになる。`expires_in` は 3600 相当。
- 旧経路: Firebase 直ログイン (`securetoken.googleapis.com` + API キー)。**2026-12 時点で有効か未確認**。
- SMS 事業者は Vonage (エンドポイント名) vs Prelude/Ding (EUI Lab, 2026-09-24) で食い違いあり。**未解決**。
- ログインが壊れる最大要因は Arkose (StayReal は 2025-03〜07 に 5 回以上修正、beunblurred はドメインブロック + C&D で終了)。ただし 2026-12 時点の iOS フローでは Arkose トークンは要求されない。

**失敗から成功までの記録 (2026-12-16、実アカウント)**:
- 09:06–09:10: `data-exchange` OK → `request-code` (tokens 空) OK → `check-code` OK (2 回) → BeReal `/token` で **HTTP 400**、Firebase 交換で **HTTP 403**。初回のカスタムトークンは交換失敗時に保存していなかったため失われた (教訓: 交換前に必ずファイル保存する)。
- 09:29–10:15: 4.146.0/23097 で再試行も同じ 400/403 — バージョン強制ではない。
- 11:54–11:55: サンドボックスのキーでも同じ 403/400 — サンドボックス説も否定。
- **11:55: 成功**。原因は2つ: (a) Firebase API キーのバンドル制限 (`X-Ios-Bundle-Identifier` が必須 — これが 403 の原因)。(b) `/token` は Firebase ID トークンを要求する (これが 400 の原因)。カスタムトークンの JWT クレームも確認済み (`iss: prod-backend-fasterstore@[redacted].iam.gserviceaccount.com`、本番プロジェクト)。フロー全体が通り、`getMe` まで OK、セッションは `.session.json` に保存。

## 4. iOS ヘッダー (正確なセット)

出典: Lqm1 `constants.ts` の `BEREAL_DEFAULT_HEADERS`。ピン留め値はアプリ 4.22.1 / build 20404 / iOS 16.6 (2025-05)。本ライブラリは 4.146.0 / 23097 / iOS 17.0 を使う。

| ヘッダー | 値 |
|---|---|
| `bereal-signature` | リクエスト毎に生成 (下記) |
| `user-agent` | `BeReal/4.22.1 (AlexisBarreyat.BeReal; build:20404; iOS 16.6.0)` (2025-05 時点。現行は 4.146.0 / 23097 / 17.0) |
| `bereal-app-language` | `en-US` |
| `bereal-os-version` | `16.6` (現行は `17.0`) |
| `bereal-app-version` | `4.22.1` (現行は `4.146.0`) |
| `bereal-timezone` | デバイスの IANA TZ (例 `Asia/Tokyo`) |
| `bereal-platform` | `iOS` |
| `bereal-app-version-code` | `20404` (現行は `23097`) |
| `bereal-device-language` | `en` |
| `accept-language` | `en-US` |
| `bereal-device-id` | インストール毎に生成する UUID (永続) |
| `bereal-stable-device-id` | アプリの stable id (`bereal-device-id` と併用。4.146.0 で確認) |
| `authorization` | `Bearer <access_token>` (モバイル API のみ) |
| `bereal-user-id` | JWT の `user_id` (モバイル API のみ) |
| `Content-Type` | `application/json` |

- `x-ios-bundle-id` ヘッダーは存在しない。バンドル ID は User-Agent 内のみ。`x-app-version` も存在しない。`bereal-timezone` / `bereal-platform` / `bereal-user-id` は iOS バイナリに文字列として存在しない (Android 由来の可能性)。
- **署名**: `base64("1:<unix_ts>:" || HMAC-SHA256(key, base64(deviceId + timezone + ts)))`、鍵は hex `[redacted]` (ASCII `[redacted]`)。本ライブラリの実装は独立再計算と一致することを確認済み (固定ベクトルで照合)。鍵は脱難読化で 2025-05 の値とバイト単位で同一と検証済み (**ローテーションなし**)。署名の形式は Reqable HAR の実リクエストとも完全一致。
- **陳腐化の警告**: ピン留め 4.22.1 は 19 か月古い。サーバーは `GET /settings` の `mandatoryVersions` でバージョン強制をする。4.22.1 再送は最低バージョン未満で却下される可能性が高い。本ライブラリは 4.146.0 を使用する。

## 5. エンドポイント網羅

ベース: `https://mobile-l7.bereal.com/api` + パス。完全な状態表は
[STATUS.md](STATUS.md)。以下は要点のみ。

### 認証 (auth-l7) — すべてライブ検証済み
| メソッド/パス | 状態 |
|---|---|
| POST `/api/vonage/data-exchange` | ✅ ライブ検証済み |
| POST `/api/vonage/request-code` | ✅ ライブ検証済み (`tokens: []` で可) |
| POST `/api/vonage/check-code` | ✅ ライブ検証済み |
| POST `/token` (firebase / refresh_token) | ✅ ライブ検証済み |

### フィード
ライブ検証 2026-12-16 (実アカウント、保存セッション)。✅=動作、❌=失敗を確認、🕰️=書き込み系のため未呼出。

| メソッド/パス | 状態 |
|---|---|
| GET `feeds/friends-v1` | ✅ ライブ検証済み |
| GET `feeds/friends` | ❌ 401 (廃止ルート。friends-v1 を使うこと) |
| GET `feeds/discovery` | ❌ 401 (廃止ルート。ogma `officialaccounts.discovery.v1` が正規) |
| GET `feeds/memories` / `feeds/memories-v1` / `feeds/memories/video` | ✅ ライブ検証済み |
| GET `feeds/people` | ❌ 401 (廃止ルート) |
| GET `feeds/friends-of-friends` / `feeds/user-stats` | ✅ ライブ検証済み |
| GET `recommendations/contacts` | ✅ ライブ検証済み |
| GET `recommendations/friends-and-reverse?hashed_phone_number=&limit=` | 🕰️ 入力 (ハッシュ化電話番号) が無く未呼出 |

### 人物/設定
| メソッド/パス | 状態 |
|---|---|
| GET `person/me` | ✅ ライブ検証済み (型つき) |
| GET `terms` | ✅ ライブ検証済み |
| GET `settings` | ✅ ライブ検証済み (型つき: mandatoryVersions, storage, CDN, featureFlags) |
| GET `person/profile` | ❌ 404 (`getMe` を使うこと) |
| PATCH `person/profile` | ✅ ライブ検証済み (fullname の設定・復元とも確認) |
| PATCH `person/me/username` | 🕰️ 書き込みのため未呼出 |
| PUT `person/me/profile-picture` | ✅ ライブ検証済み (2026-12-16)。multipart/form-data、フィールド `file`、webp/jpeg、最大 **1000px/辺** (1000x1000 webp/jpeg で 200、1001x1001 → 400 `bad-image-resolution`、縦長 1000x1500・横長 1500x1000 も失敗。境界は二分探索で確定)。raw bytes → 400 `file-not-found`、PNG → 400 `bad-mimetype`。復元はバイト比較で確認。詳細は §8 |
| GET `person/realmojis/upload-url` | ✅ 200 (2026-12-17、単数形 `mimeType=image/webp` のみ。`/content/` 側と同じ。`getRealMojiUploadUrl()` として実装済み — 詳細は §7) |
| GET `settings/notification-push` | ✅ ライブ検証済み |

### コンテンツ/投稿
| メソッド/パス | 状態 |
|---|---|
| GET `content/posts/multi-format-upload-url?mimeTypes=` | ✅ ライブ検証済み。`mimeTypes` (キャメル、繰り返し) のみ可。`video/mp4` のみ受付 (画像系は全て 400)。2 値で 4 URL (mp4 + webp プレースホルダ × 前後カメラ)。詳細は `verification/rest.md` |
| GET `content/posts/upload-url` | ❌ 400 "Legacy endpoint does not support video, use multi-format-upload-url" |
| POST `content/posts` (確定) | 🕰️ レガシー形状で未呼出。現行の確定は ogma `PostService/CreatePost` — ✅ ライブ検証済み (2026-12-16、真っ黒テスト投稿 1 件。`verification/post-test.md`) |
| GET `content/posts/me` | ❌ 404 (ogma GetHomeFeed/GetMyState を使うこと) |
| POST `content/posts/caption` | 🕰️ 書き込みのため未呼出 (現行は ogma `UpdatePost` の caption フィールド — ✅ ライブ検証済み) |
| GET `content/posts/visibility` | ❌ 400 (postId/post_id 両方で失敗、形状不明。可視性は ogma `UpdatePost` で検証済み) |
| GET `content/comments` | ❌ 404 (コメントは ogma entities に移行) |
| POST `content/comments` | 🕰️ 書き込みのため未呼出 (現行は ogma `CreatePostComment` — ✅ ライブ検証済み) |
| GET `content/realmojis` | ❌ 404 (パラメータ無しで試行。IPA 解析でアプリは `postId` + `postUserId` を送ることが判明 — `?postId&postUserId` 付きの再試行が未済。詳細は §7) |
| POST `content/realmojis` | ❌ 404 (2026-12-16 12:50–12:57、絵文字のみ・メディア付きとも。ボディに `postId`/`postUserId` を含んでいなかった — 再試行が未済。詳細は §7) |
| GET `content/realmojis/upload-url` | ✅ 200 (2026-12-17、単数形 `mimeType=image/webp` のみ。`Photos/<uid>/realmoji/<id>.webp` の署名 URL。`getRealMojiUploadUrl()` として実装済み) |
| PUT `content/realmojis/instant`, PUT `content/realmojis?postId=&postUserId=` | ❌ 400 (ボディに `postId`/`postUserId` を含んでいなかった。IPA 解析で両キーがアプリのコード内に確認済み — 両識別子入りボディでの再試行が未済)。詳細は §7 |
| POST `content/screenshots` | 🕰️ 書き込みのため未呼出 |
| GET `content/screenshots/me` | ❌ 404 |
| GET `content/unblurs` | ✅ ライブ検証済み |

### 関係/検索/その他
| メソッド/パス | 状態 |
|---|---|
| GET `relationships/friends`, GET `.../friend-requests/sent` / `.../received` | ✅ ライブ検証済み |
| POST `relationships/friend-requests` | ✅ ライブ検証済み (既に友達なら `status: "accepted"`、友達でなければ `"sent"`) |
| POST `relationships/contacts` | 🕰️ 書き込みのため未呼出 |
| GET `relationships/suggestions` | ❌ 401 (廃止ルート) |
| PATCH `relationships/friend-requests/{userId}` (取消) | 🕰️ 書き込みのため未呼出 (BeFake#37) |
| ogma `RelationshipService/DeleteRelationship` (graph_type 13 = FRIENDS) | ✅ ライブ検証済み (友達解除、2026-12-16) |
| ogma `RelationshipService/GetUserRelationships` | ✅ ライブ検証済み (友達・ブロック・申請状態の確認用。1回だけ古い値を返すことがあるので要再確認) |
| ogma `RelationshipService/CreateRelationship` (graph_type 2 = BLOCK) | ❌ gRPC status 12 UNIMPLEMENTED。正しい経路は REST モデレーション API (下記) |
| POST `moderation/block-users {blockedUserId}` / DELETE `moderation/block-users/{id}` / GET `moderation/block-users` | ✅ ライブ検証済み (ブロック→解除→再申請のサイクル全体を 2026-12-16 12:50–12:51 にライブ検証済み、開始状態に完全復元。詳細は §6) |
| GET `search/profile` | ❌ 401 (ogma `UserService/SearchInterest` に移行、ライブ検証済み) |
| GET `music/spotify/login` (+ `/music/spotify/*`) | ✅ ライブ検証済み (Spotify の HTML を返す) |
| POST `parental-consent-request` | 🕰️ 書き込みのため未呼出 |
| POST `us-central1-[redacted].cloudfunctions.net/getUserNames` 等 | 歴史的 (2022)、未検証 |

### チャット (ogma gRPC) — 実装・ライブ検証済み (2026-12-16)

実装: `src/endpoints/ogma.ts` + `src/utils/grpc.ts` (node:http2 + gzip フレーミング、protobufjs)。proto 55 件を `src/proto/ogma/` に同梱 (stayreal/ogma のクローンはローカルのみ)。ホスト `ogma-l7.bereal.com`。検証記録は `verification/ogma.md`。

ライブで実データを返した 14 メソッド: `FeedService/GetHomeFeed`, `PostService/GetPosts`, `StateService/GetMyState`, `ActivityService/GetActivityFeed`, `ChatCoreService/GetConversationsById|GetConversationFeed|GetMessages`, `UserService/GetUserProfile|GetUserInterest|SearchInterest`, `ClosestFriendsService/GetClosestFriends`, `AlbumService/GetPinsAlbum`, `MemoriesService/GetMemoriesFeed`, `StreaksService/GetCompensationDays` (+ `AlbumService/GetAlbum`, `AlbumContentService/GetAlbumFeed` は実装済み・未呼出)。

書き込み系もライブ検証済み (2026-12-16 12:12–12:57、詳細は §6): `ChatCoreService/SendMessage` ✅（`envelope.body.type` は数値 `1` が必須）、`UpdateMessage` (delete, for_everyone) ✅、`CreateConversation` ✅（会話 ID は `conversation.conversation_id.id`）、`PostService/CreatePostComment` ✅／`DeletePostComment` ✅（編集 API なし）、`UpdatePost`（キャプション・可視性・オーディエンス・音楽）✅、`CreatePostTags` ✅（`UpdatePost tag_mentions` は status 3 で失敗）、`PostService/CreatePost` ✅、`MediaUploadService/CreateUploadUrls` ✅ (type 1/2/5/7)、`RealTimeStreamService/Stream` ✅ (双方向ストリーム、接続直後に `DATA_TYPE_CHAT_EVENT_TYPE_CONFIG` が 1 件届く)、REST `DELETE content/posts/{id}` ✅、`POST relationships/friend-requests` ✅、`PATCH person/profile` ✅、REST モデレーション API (ブロック) ✅。

未検証のまま: `ActivityService/MarkActivitiesAsSeen` (proto にあるが未呼出・未実装)、`officialaccounts.feed.v1.FeedService/GetOAFanFeed` (未実装)。RealMoji の書き込みは positive path を含め全経路で失敗し、既知の経路は存在しない (詳細は §7)。`UpdatePost` / `CreatePostTags` / `UpdateMessage` / `CreateConversation` は型付きラッパーがなく、汎用 `ogma.call()` 経由で検証済み。

**投稿作成はライブ検証済み (2026-12-16 12:12)**: `PostService/CreatePost` で真っ黒テスト投稿 1 件を公開し、`GetPosts` で確認。`ogma.ts` の `createPost()` を参照。詳細は `verification/post-test.md`。

### 未回収のギャップ
- userbradley の Person / Relationships / Search / Analytics / Moderation / Helps ページは 2026-12-16 にテキスト抽出失敗。元リポジトリ https://github.com/userbradley/BeReal (2026-07-20 更新)。
- 401 グループの原因は**確定：廃止ルート** (2026-12-16 12:26–12:34。追加ヘッダーでも 401、レスポンスは GCS の XML エラー、レガシーホスト `mobile.bereal.com` は ECONNRESET。ogma 側が正規の経路)。詳細は §9。

## 6. 書き込み系のライブ検証 (2026-12-16)

すべてユーザーの明示的な指示で、実アカウントで実施。テスト素材は真っ黒画像/動画のみ
(実写真は不使用)。**原則：作ったものは最後に必ず元に戻す** (try/finally)。
詳細な記録は `verification/write-tests.md`、
`verification/relationship-tests.md`、
`resolve-open-items.md`、`test-flow.md`。

### 投稿・コメント・編集 (12:12–12:21、対象は真っ黒テスト投稿 `F_KH2fwO1Cu023EPnUp4l`)

| 項目 | 結果 |
|---|---|
| 投稿作成 (ogma `CreatePost`) | ✅ 真っ黒 mp4 ×2 + webp プレースホルダ ×2 で公開、`GetPosts` で確認。詳細は `verification/post-test.md` |
| コメント作成・削除 | ✅ `CreatePostComment` → 作成、`GetPostComments` で確認、`DeletePostComment` → 0 件を確認 |
| コメント編集 | ❌ **存在しないことが確定**。両 proto に Update RPC なし、`UpdatePost` にコメント欄なし、REST PUT/PATCH は 404 |
| キャプション設定・クリア | ✅ `UpdatePost` (汎用 `ogma.call()` 経由)。設定→確認、clear で空に戻して確認 |
| 可視性 PUBLIC → FRIENDS | ✅ `UpdatePost`。PUBLIC (1) にして確認、FRIENDS (2) に戻して確認 |
| オーディエンス変更・復元 | ✅ `UpdatePost`。EVERYONE にして確認、元の値に戻して確認 |
| 音楽設定・クリア | ✅ `UpdatePost` music (Spotify トラック、ISRC)。設定→確認、クリア→ null を確認。カタログ検証は観測されず |
| タグ付け | ✅ `CreatePostTags` (tag_id 返却)。`UpdatePost tag_mentions` は gRPC status 3 で失敗するので使わないこと。削除は `tags_to_remove` で成功 |
| 投稿削除 | ✅ REST `DELETE content/posts/{id}`。`GetPosts` で消滅を確認。ogma `EventPostService/DeletePost` は proto がロード対象外で呼べない |

### メッセージ (12:12–12:21)

| 項目 | 結果 |
|---|---|
| 会話作成 | ✅ `CreateConversation`。会話 ID は `conversation.conversation_id.id` にある (`conversation.id` ではない) |
| メッセージ送信 | ✅ `SendMessage`。`envelope.body.type` は数値 `1` が必須 (文字列は protobufjs verify で弾かれる)。nozomi_2011 との会話 `8moxn7H4AjcCK_49QyPNL` に「？」を送信、seq 3 として確認 (会話に残っている) |
| メッセージ取り消し | ✅ `UpdateMessage` (delete, for_everyone)。対象は `BODY_TYPE_DELETED` になり、システムメッセージ (`BODY_TYPE_SYSTEM_DELETED_MESSAGE`) が追加される |

### 友達申請・関係サイクル (12:24–12:25、対象 nozomi_2011)

| 項目 | 結果 |
|---|---|
| 友達解除 | ✅ ogma `DeleteRelationship {graph_type: 13 (FRIENDS)}`。`{}` を返し、友達リストと ogma 辺から消えることを確認 |
| ブロック (ogma) | ❌ `CreateRelationship {graph_type: 2 (BLOCK)}` は gRPC status 12 UNIMPLEMENTED。サーバー側が未実装 |
| ブロック解除 (ogma) | ⚠️ 空成功を返したがブロック自体が無かったため未検証 |
| 再申請 | ✅ REST `POST relationships/friend-requests` → `status: "sent"`。友達には戻らず、相手の承認待ち |

終了状態: 友達ではなく送信済み申請 (`status: "sent"`) の保留中。「？」メッセージは
触っていない。詳細は `verification/relationship-tests.md`。
ogma の関係辺の読み取りは遅延することがある (直後の再読で古い辺が残像として
出たことが 2 回ある)。状態の確認は 1 回の読み取りだけに頼らず再確認すること。

### ブロックサイクル (12:50–12:51、対象 nozomi_2011、正しい経路で再検証)

| 項目 | 結果 |
|---|---|
| ブロック | ✅ REST `POST moderation/block-users {blockedUserId}` → `{}`。ブロック一覧 3→4 件、ogma 辺が `GRAPH_TYPE_BLOCK` に。副次効果: 保留中の送信済み友達申請は消える |
| 解除 | ✅ REST `DELETE moderation/block-users/{id}` → null (空ボディ)。一覧 3 件に戻り、辺も消える |
| 再申請 | ✅ REST `POST relationships/friend-requests` → `status: "sent"` |
| 最終状態 | ✅ 開始状態に完全復元 (友達でない・送信済み保留中・辺は `GRAPH_TYPE_FRIEND_REQUESTS` のみ・ブロック一覧は既存 3 件のみ)。独立スクリプトでの fresh read で確認 |

ブロック状態の正は REST の `GET moderation/block-users` 一覧で確認すること
(ogma 辺の読み取りは遅延する)。詳細は
`verification/relationship-tests.md` の "Block cycle" 節と
`実行ログ（ローカルのみ）` (24 ステップ)。

### プロフィール (12:12–12:21、12:26–12:34、12:50)

| 項目 | 結果 |
|---|---|
| 名前変更・復元 | ✅ `PATCH person/profile`。変更→確認、バックアップ値へ復元→確認 |
| 画像変更・復元 | ✅ `PUT person/me/profile-picture` は multipart/form-data、フィールド `file`、webp/jpeg、最大 **1000px/辺**。復元はバイト比較で確認 (再アップロードで CDN URL が変わるため)。詳細は §8 |

## 7. RealMoji の書き込み — 既知の経路は存在しない (2026-12-16 12:50–12:57、webp 再試行 18:44、サイズ再試行 21:43)

自分の投稿への試行 (12:26–12:34) では ogma `CreatePostRealmoji` が 2xx `{}` を
返すが何も残らず、REST instant は 400 だった。「自分の投稿だけ無視される」
という仮説があったが、友達の投稿への positive path を 2026-12-16 12:50–12:57
に 4 ラウンド試行した結果、**友達の投稿も全く同じように無視される**ことが分かり、
仮説は否定された。対象は友達 `ayuto_0514` の投稿 (GetHomeFeed の先頭、既に他人の
RealMoji が 1 件付いており、読み取り経路が動作することは証明済み)。各ラウンドで
真っ黒テスト投稿を 1 件ずつ作成・削除し、復元漏れなし。

| # | 試行した経路 | 結果 |
|---|---|---|
| 1 | ogma v2 `CreatePostRealmoji`、メディア付き (黒 png 1080x1440 を `CreateUploadUrls` type 2 でアップロード、PUT 200) | 2xx `{}` (realmoji_id なし)。リストは 1 件のまま、自分の分は 0 |
| 2 | ogma v2 `CreatePostRealmoji`、絵文字のみ (👍) | 2xx `{}`。自分の分は 0 のまま |
| 3 | ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji`、メディア付き | 2xx `{}`。unified リストは 0 のまま。なお v1 のリストはベースラインでも 0 (v2 は既存の 1 件を見せる) — v1 は同じデータを見ていない |
| 4 | ogma v1 unified、絵文字のみ | 2xx `{}`。自分の分は 0 のまま |
| 5 | REST `POST content/realmojis` (絵文字のみ・メディア付き) | ❌ HTTP 404 |
| 6 | REST `PUT content/realmojis/instant` (👍、ユーザーは保存済み instant RealMoji を持っている) | ❌ HTTP 400。友達の投稿でも 400 なので、以前の 400 が自分の投稿だけの拒否ではないことが確定 |
| 7 | REST `PUT content/realmojis?postId=&postUserId=` (メディア付き) | ❌ HTTP 400 |

**Webp 再試行 (2026-12-16 18:44、ユーザーの指示):** 同じ positive path を
真っ黒 WEBP (1080x1440) で再試行。対象は友達 `chris0917` の投稿。
新判明: `CreateUploadUrls` type 2 は `image/webp` を受け付ける
(`instant_realmoji[]` が返り、返却ヘッダーは `Content-Type: image/webp`、
PUT 200)。それでも ogma v2 / v1 unified は 2xx `{}` で何も残らない
(own 0 のまま)。**画像形式は原因ではない。** テスト投稿は作成・削除済み、
復元漏れなし。詳細は `verification/write-tests.md` の
"RealMoji webp round" 節。

**サイズ再試行 (2026-12-16 21:43、ユーザーの指示):** 形式が原因ではないと
分かったので、次にメディアのサイズを変えて再試行。512x512 webp、
1000x1000 webp、1080x1080 png、720x1280 webp の 4 サイズ。対象は友達
`fxxkbxxzk` の投稿 (ベースライン 0 件)。全サイズでアップロードは PUT 200、
ogma v2 `CreatePostRealmoji` は 2xx `{}` だがリストは 0 のまま、自分の分も 0。
PNG サイズでは、要求した `image/png` にかかわらず返却ヘッダーが
`Content-Type: image/webp` だった (type 2 は webp ヘッダーを返す) が、
PNG バイトでも PUT 200。**画像サイズも原因ではない。** テスト投稿は
作成・削除済み、復元漏れなし。詳細は `verification/write-tests.md`
の "RealMoji size round" 節、結果は
`実行ログ（ローカルのみ）`
(21 OK、10 INFO、4 FAIL、1 SKIP)。

結論: **既知の書き込み経路は存在しない**。4.146.0 バイナリには `CreatePostRealmoji`
シンボルは無く、REST パス `/content/realmojis` + `/content/realmojis/instant` と
DTO (`AddRealMojiDto` / `AddInstantRealMojiDto` / `PostRealmojiDto`) は存在する
のに、こっちからは 404/400 になる。2026-12-17 07:26 の T1–T5 ライブテストで
`postId`+`postUserId` 入りの正しいはずの形状でも GET/POST は 404、PUT/DELETE は
400 のままだったため、**REST RealMoji 面はサーバー側で死んでいる** (アプリの
呼び出しサイトは残っているが、サーバーがそのルートを出していない — 死んだ 401
レガシールートと同じ構図)。残る可能性は (a) 4.146.0 以降にサーバーがルートを
廃止したか、(b) アプリが再現できていない別のもの (ヘッダー/認証/ボディ形状)
を送っているか — 区別できるのは実アプリの Reqable HAR (T6) のみ。

**他の原因の静的調査 (2026-12-17 01:22、ライブ呼び出しなし):** 形式・サイズ
が両方否定されたので、残る説明を静的証拠だけで洗い、H1–H10 にランク付けした。
最有力は **H1 アップロード経路が違う** — 本物の保存メディアは
`Photos/<uid>/realmoji/<id>.webp` (500×500 webp) なのに、こっちの ogma
type 2 アップロードは chat-media バケットの `<uid>/<uuid>.webp` に着地する。
バイナリには `/content/realmojis/upload-url` + `/person/realmojis/upload-url`
と `UploadInstantRealmojiUseCase` があり、専用のアップロード手順を再現できて
いない。次点は **H2 保存済み instant RealMoji の参照が必要**
(getMe の `realmojis[]` + `SendInstantRealmojiReactionUseCase` — アプリは保存
済みのセルフィーを選んで送る)、**H3 v2 create は死んだ RPC**
(シンボル無し、応答に `realmoji_id` 無し)。絵文字/タイプ不一致・投稿の適格性・
ogma ヘッダー不足・Prelude ゲートはいずれも否定済み。proto 監査では、v2 要求に
ある `post_id`/`emoji`/`media` は全部送っており、欠けた必須項目は無い。
HAR には RealMoji の実リクエスト自体が無く (テレメトリのみ)、新鮮なキャプチャ
が依然として決め手になる。詳細は `verification/write-tests.md` の
"Other RealMoji causes" 節と `resolve-open-items.md`
§3。

**IPA 静的解析 (2026-12-17、ユーザーの指示、ライブ呼び出しなし):** 4.146.0
IPA から RealMoji 書き込み経路を静的に追った。詳細は
`IPA 静的解析の記録（ローカルのみ）`。結果:
- **H3 確定。** メインバイナリに `CreatePostRealmoji` / `DeletePostRealmoji` /
  `CreateUnifiedPostRealmoji` / `DeleteUnifiedPostRealmoji` /
  `GetUnifiedPostRealmojis` / `AddUserRealmoji` / `InsertUserRealmoji` /
  `GetUserRealmojis` / `UserRealmojiExists` / `DisableUserRealmoji` の
  参照は 0 件。アプリの Swift コードが参照する ogma RealMoji は読み取りの
  `getPostRealmojis` のみ。書き込み RPC は `Protobufs.framework` 内の生成
  コードにしか存在しない。**アプリの書き込み経路は REST。** ogma 書き込みの
  試行はもう不要。
- **REST 面は正確に 5 パス** (各パスはコードから 1 箇所だけ参照、共有
  executor `0x1008d9d80` 経由): `/content/realmojis` (2 箇所)、
  `/content/realmojis/instant` (1 箇所)、`/content/realmojis/upload-url`、
  `/person/realmojis/upload-url`、`/moderation/reports/realmoji`。
  `/me/realmojis` は文字列定数として存在するが**コードからの参照なし** —
  「保存だけ」のステップは存在せず、保存と送信は同じ instant 呼び出し。
- **`postId` + `postUserId` はアプリの RealMoji REST コード内のキー**
  (3 つの REST 関数すべてに小文字列リテラルとして存在)。過去の PUT
  `/content/realmojis/instant` は `{emoji}` / `{emoji, media}` しか送って
  おらず、GET `/content/realmojis` はパラメータ無しだった — 400/404 の
  原因は識別子不足の可能性が高い。
- 呼び出しチェーン: ピッカー → `SendReactionUseCase(realmojiID, emoji,
  from: TargetModel)` → `ReactionRepository` → REST。写真 RealMoji は
  `UploadRealMojiUseCase` (upload-url → PUT) を経由、instant は
  `SendInstantRealmojiReactionUseCase`。チャットの RealMoji 反応は別系統
  (`FeatureChatDomain`)。
- 各 REST 呼び出しの HTTP メソッドは静的には確定できず (メソッドは呼び出し側
  が作る Call オブジェクト内にある)。最有力の推定は GET 取得 / PUT instant /
  POST 送信 / DELETE 削除。
- **ライブテスト T1–T6** (T1–T5 は 2026-12-17 07:26 に実行済み。全滅。T6 は保留中):
  T1 GET `/content/realmojis?postId&postUserId`、T2 PUT instant に
  `postId`+`postUserId` を入れたボディ、T3 POST フルボディ、T4 `/person/`
  upload-url 経由のメディアで PUT instant、T5 DELETE、T6 Reqable
  HAR (決め手)。
  → **2026-12-17 07:26 JST に T1–T5 を実行済み (ユーザー指示)。全滅 —
  詳細は次の「T1–T6 ライブテスト」段落。**

**H1/H2 ライブテスト (2026-12-17 01:50 JST、ユーザー指示):** H1 の専用
アップロード先は見つかった — `GET content/realmojis/upload-url` は単数形
`mimeType=image/webp` でのみ 200 を返し (`mimeTypes` 複数形・`type`・
`fileType`・`format`・`mediaType`・POST は全滅)、応答は
`{url, expireAt, path, bucket, headers}` で署名 URL は
`Photos/<uid>/realmoji/<id>.webp`。PUT の注意点が 2 つ判明：
`x-goog-content-length-range` は `1024,1048576` でファイルは 1024 バイト
以上が必要 (528 バイトの真っ黒 webp は GCS `EntityTooSmall` で 400。
1528 バイトのノイズ入り真っ黒 webp は PUT 200)、`cache-control` は署名
ヘッダーなので省略すると `MalformedSecurityHeader` で 400。PUT 200 まで
到達したうえで ogma v2・v1 どちらで送っても 2xx `{}` で保存されず、**H1 は
否定された**。H2 (保存済み 😲 のメディア参照で v2・v1、絵文字のみ) も
保存されず **H2 は否定された**。**H3 は IPA 静的解析 (2026-12-17) で確定**
— アプリの Swift コードは ogma RealMoji 書き込み RPC を一切呼ばない。
残るのは REST のボディ/メソッド形状だったが、2026-12-17 07:26 の T1–T5 ライブテストで全滅。決め手は実アプリのリクエストを Reqable HAR で取得すること (T6、手順は `traffic-capture-guide.md`) だが、**T6 は保留中 (2026-12-17 07:40 ユーザー指示)**。副産物として専用
アップロード先の使い方は確定し、`getRealMojiUploadUrl(mimeType)` として
ライブラリに実装済み。

**T1–T6 ライブテスト (2026-12-17 07:26 JST、ユーザー指示):** 対象は友達
`fxxkbxxzk` の投稿 (`q_kAJOunMsJYQldulTXza`、ベースライン ogma 2 件、
own 0)。T1 GET `/content/realmojis?postId&postUserId` → **404** (両識別子
付きでも取得経路自体が死んでいる)、T2 PUT `/content/realmojis/instant`
`{postId, postUserId, emoji, media}` (メディアは `/content/` upload-url
経由、PUT 200) → **400**、T3 POST `/content/realmojis` フルボディ →
**404**、T4 PUT instant (`/person/` upload-url 経由のメディア) →
**400**、T5 DELETE は削除対象が無く未検証 (プローブは 400)。テスト投稿は
作成・削除済み、復元漏れなし。スクリプトは
`実行スクリプト（ローカルのみ）`、結果は
`実行ログ（ローカルのみ）`
(9 OK、5 INFO、12 FAIL、1 SKIP)。**結論: REST RealMoji 面はサーバー側で
死んでいる** — アプリのコードに `postId`+`postUserId` があるのに、送っても
GET/POST は 404、PUT/DELETE は 400。残るのは T6 (実アプリの Reqable HAR)
のみで、これが決め手になる (手順は `traffic-capture-guide.md`)。
これ以上の形状推測はしない。

## 8. プロフィール画像の上限 — 正確に 1000px/辺 (2026-12-16 12:50 に確定)

`PUT /person/me/profile-picture` は **multipart/form-data、フィールド `file`**。
raw bytes → 400 `file-not-found`、PNG → 400 `bad-mimetype`、JSON `{url}` /
`{bucket,path}` → 400、フィールド名 `image` → 400。webp/jpeg のみ可。

二分探索 (512 通過 / 1080 失敗の間を探索、真っ黒 webp 正方形、スクリプト
`実行スクリプト（ローカルのみ）`、ログ
`実行ログ（ローカルのみ）`):

| サイズ | 結果 |
|---|---|
| 796x796、938x938、973x973、991x991 | ✅ HTTP 200 |
| **1000x1000** | ✅ HTTP 200 (サーバーが `profilePicture` 1000x1000 を返す) |
| 1001x1001、1002x1002、1004x1004、1009x1009 | ❌ 400 `bad-image-resolution` |
| jpeg 1000x1000 | ✅ HTTP 200 (webp と同じ 1000px 制限) |
| webp 縦長 1000x1500、横長 1500x1000 | ❌ 400 `bad-image-resolution` |

**結論: 幅・高さとも ≤1000px**。正方形でなくても、どちらかの辺が 1000 を
超えなければ通る (1000x1000 通過 + 1500 辺の両プローブ失敗と整合)。
復元は元の画像を同じ multipart 経路で再アップロードし、**バイト比較**で
確認すること (34,700 B、SHA-256 一致。再アップロードで CDN URL が変わるため
URL 比較は誤判定になる)。詳細は
`resolve-open-items.md` §2。

## 9. 401 グループの原因 — 廃止ルート (2026-12-16 に確定)

対象 5 件: `feeds/friends`, `feeds/discovery`, `feeds/people`,
`relationships/suggestions`, `search/profile`。同じトークンが他の全てで
通るのに、この 5 件だけ 401 になる。

| プローブ | 結果 |
|---|---|
| ベースライン再試行 (5 件) | 全て 401 |
| 実アプリと同一の追加ヘッダー (`bereal-user-country-code: JP`、`bereal-device: iPhone17,5 27.0.1`) | 依然 401。レスポンス本体は GCS の XML エラー (`<Error><Code>AuthenticationRequired</Code>…`) — リクエストは BeReal の認証ではなくストレージの縁に着地している |
| レガシーホスト `mobile.bereal.com/api/feeds/friends` | ECONNRESET — ホスト自体が死んでいる |
| ogma 側の代替 | discovery → `officialaccounts.discovery.v1.DiscoveryService` が proto に存在。search/profile → `UserService/SearchInterest` ✅ ライブ検証済み。suggestions → ogma の関係サービス |

結論: これらの REST ルートはサーバー側で廃止・除去されており、401 は認証スコープの
問題ではなく縁/ストレージ層の拒否。ogma の代替を使うこと。これ以上の調査は不要。
詳細は `verification/rest.md` と
`resolve-open-items.md` §4。

## 10. 全APIテストフロー (`test-all.ts`)

書き込み系を含む全 API を、作ったものを最後に必ず元に戻しながら一通りテストする
正式フロー。`bun test-all.ts` で実行する。結果は
`local/test-flow-run/<timestamp>/results.json` に保存される。
詳細な流れ・環境変数・実行順序は `test-flow.md`。

- フェーズ: セッション確認 → プロフィールバックアップ → 読み取りスイープ
  (ogma 14 メソッド + REST GET 群 + MediaUploadService + RealTimeStream) →
  真っ黒テスト投稿の作成 → コメント・RealMoji プローブ・キャプション・可視性・
  オーディエンス・タグ・音楽の編集 → 友達申請・メッセージ送信 →
  プロフィール変更 (画像は multipart 512x512) → 復元 (try/finally)。
- 復元内容: メッセージ取り消し、コメント削除、投稿削除、プロフィール復元
  (画像はバイト比較で確認)。復元できなかったものは終了時に明記し、exit code 2。
- 環境変数: `TARGET_USERNAME` (既定 `nozomi_2011`)、`MESSAGE_FILE`
  (既定 `test-assets/message-to-nozomi.txt`)、`SKIP_MESSAGE=1` /
  `SKIP_PROFILE=1` / `SKIP_FRIEND=1`、`DRY_WRITES=1` (読み取りのみ)。
- `test-all.ts` は関係サイクル (友達解除・ブロック) を含まない。関係サイクルは
  専用スクリプト (`実行スクリプト（ローカルのみ）` /
  `test-block-cycle.ts`) で、開始状態への完全復元まで行う。

**実行履歴**:
- 初回 2026-12-16 12:19–12:21: **66 OK / 3 SKIP / 1 FAIL、復元漏れなし**
  (FAIL はプロフィール画像 PUT 400 のみ — 当時は正しい経路が未判明)。
  新たに判明したこと: タグ付けは `CreatePostTags` で成功
  (`UpdatePost tag_mentions` は status 3 で失敗)、メッセージ取り消しは
  `UpdateMessage(delete, for_everyone)` で成功、投稿削除は REST DELETE で成功。
- 第2回 2026-12-16 12:33: **73 OK / 1 SKIP / 0 FAIL、復元漏れなし**
  (`SKIP_FRIEND=1`、nozomi_2011 への申請が保留中のため)。新規検証:
  MediaUploadService (type 1/2/5/7)、Stream (config メッセージ受信)、
  RealMoji プローブ (自分の投稿では 0 件のまま)、プロフィール画像
  multipart 512x512 での変更＋バイト一致での復元確認。
- 2026-12-16 12:50–12:57: RealMoji positive path 試行 (4 ラウンド、全経路で失敗)。
  詳細は §7。
- 2026-12-16 12:50: プロフィール画像の最大解像度スイープ (1000px/辺を確定)。
  詳細は §8。
- 2026-12-16 12:50–12:51: ブロックサイクルテスト (開始状態に完全復元)。詳細は §6。

**`getMe` の扱い**: 結果 JSON に `getMe` のレスポンス全体を記録すると生年月日
などの個人情報が混入する (2026-12-16 に 2 回発生し、除去済み)。
`test-all.ts` の `tryCall` は `redactDetail()` で birthdate / phone / email を
`[redacted]` に置換してから記録する。結果 JSON を読むときは個人情報が
残っていないか確認すること。

## 11. IPA 4.146.0 / APK 3.103.1 からの抽出 (2026-12-16)

詳細は `IPA 抽出の記録（ローカルのみ）` (主) と
`APK 抽出の記録（ローカルのみ）`。

- **iOS ビルド番号は 23097** (上記 §1)。APK は 3.103.1 / 3608771 /
  `com.bereal.ft` を再確認 (apk20 経由でダウンロード、SHA-1 が
  ソースのメタデータと一致)。
- **秘密値はどちらからも平文では取れなかった**。IPA の 84 個の
  Mach-O、APK の 11 個の dex + ネイティブ lib を strings で全検索
  しても、client_secret、Firebase API キー、Arkose 公開鍵、reCAPTCHA キー、
  HMAC キー (hex/ASCII/生バイトの 3 形態すべて) はどこにもない。断片もない。
- 原因は iOS 側で特定済み: Config フレームワークに
  **`SecretsObfuscator` / `SecretsObfuscatorImpl`** があり、秘密値は
  `[String: [UInt8]]` のバイト配列として難読化されて格納され、
  実行時に復号される。署名も `berealSignatureHeaderKey` /
  `berealSignatureHeaderVersion` / `berealSignatureHeaderSeed` という
  難読化された鍵・バージョン・シードで構成される。Android 側も
  同様に難読化されている (DexGuard 相当)。
- **脱難読化で解決 (2026-12-16)**: SecretsObfuscator を逆コンパイルし、
  34 件の秘密値を全て復号した (詳細は
  `脱難読化の記録（ローカルのみ）`)。結果、**client_secret・
  本番 Firebase API キー・HMAC 鍵・本番 reCAPTCHA キーは 2025-05 時点
  の値とバイト単位で同一** — ローテーションされていない。よって
  `/token` 400 と Firebase 403 の原因は秘密値のローテーションでは
  ない。Arkose 公開鍵は Config の `Secrets` enum に存在しない
  (4.146.0 は Prelude + reCAPTCHA を使うため)。サンドボックス用
  Firebase プロジェクト (`[redacted]`、[redacted]) の一式も
  回復済み。本番プロジェクトは `[redacted]` /
  [redacted] (Reqable HAR と一致)。`headers.ts` に検証済みとして
  反映済み。
- **確認できた新事実**:
  - ホスト `ogma-l7.bereal.com` は現行アプリに存在する (§2 参照)。
  - 新ヘッダー `bereal-stable-device-id` (`bereal-device-id` と併用)。
    逆に `bereal-timezone` / `bereal-platform` / `bereal-user-id` は
    iOS バイナリに文字列として存在しない (Android 由来の可能性)。
  - Antibot は **Prelude (主) + reCAPTCHA (フォールバック)**。
    `AntibotImpl`、`preludeSignalDispatcher`、`[Antibot] Prelude token
    failed` 等がバイナリにあり、Prelude SDK
    (`PreludeCore` / `PreludeKit`) がバンドルされている。APK にも
    Prelude SDK (`so/prelude/android/sdk` + `libprelude.so`) がある。
    `/vonage/request-code`・`/vonage/check-code` のパス名は現行でも
    そのまま。
  - `/token` の JSON フィールド名 (`client_id`、`client_secret`、
    `grant_type`、`firebase`、`refresh_token`) と認証モジュール
    (`CoreAuthenticationData`: TokenSupplier/TokenCreator/
    PhoneVerificationRemoteImpl/SMSVerificationRepositoryImpl/
    TrustedDeviceKeyRepositoryImpl) は現行バイナリに存在する。
  - Firebase フォールバックの仕組みも残っている
    (`disable-firebase-auth-fallback` 等)。

## 12. 他クライアントの現状 (2026-12-16)

| プロジェクト | 状態 |
|---|---|
| BeFake (notmarek) | C&D で削除済み。フォークも 2024-04 で停止 |
| beunblurred | C&D + Arkose ドメインブロックで終了 (2026-11-29 回顧録) |
| StayReal / Universal (Tauri) | 最も完全だが v0.7.1 (2025-07-25) 以来リリースなし。ログインは Arkose 変更のたびに壊れる |
| @lami/bereal-api (Lqm1) | **唯一 2026 年も動いている** (2026-11 頃に `getFeedsFriendsV1` 追加)。本ライブラリの主要出典。21 コミット・0 スターの個人作 |
| chemokita13/beReal-api, bereal.go, BeReal-Fetcher | 2024 年以前で停止/アーカイブ |

## 13. 2025–2026 の API 変化

- ホストが `-l7` (Google L7 LB) に移行。`api.bereal.com` は DNS なし。
- リクエスト毎 HMAC 署名が必須に。未署名は 403。
- ログイン時に Arkose (reCAPTCHA フォールバックあり) — ただし 2026-12 時点の iOS フローでは Arkose トークンは要求されない (Prelude + reCAPTCHA)。
- SSL ピンニング導入で MITM 取得が困難に (auth-l7 / mobile-l7 はピンニング、ogma-l7 はされていない)。
- 投稿ゲート: その日に投稿していないとフィードが空を返す。
- バージョン強制 (`/settings` の mandatoryVersions)。iOS 17+ 必須。
- 投稿は動画ベースに移行 (静止画のアップロードは 2026-12 時点で全拒否)。

## 14. ソース一覧 (アクセス 2026-12-16)

- Lqm1/bereal-api: https://github.com/Lqm1/bereal-api (JSR https://jsr.io/@lami/bereal-api)
- StayRealHQ/Universal: https://github.com/StayRealHQ/Universal
- userbradley/BeReal docs: https://userbradley.github.io/BeReal/api-endpoints/ (+ feeds/content/messaging)
- BeUnblurred 回顧録: https://www.marco.win/work/beunblurred
- Berkankutuk: https://blog.berkankutuk.dk/00_bereal_reveng
- EUI Lab: https://alternativeinfrastructures.eui.eu/landscape/bereal/
- C99 スキャン: https://subdomainfinder.c99.nl/scans/2026-12-06/bereal.com
- RealMoji gist: https://gist.github.com/Lukas1h/ce7d74009ef74a0a226b4e0f1fad93bf
