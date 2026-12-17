# OpenBeReal

BeReal 非公式 API クライアントライブラリ (TypeScript, Bun/Node 対応)。BeFake / StayReal の API が
古くてログインできなくなった問題を直すため、現行 (2026-12) の `mobile-l7` / `auth-l7` フローと ogma gRPC を実装した。

> ⚠️ **非公式・BeReal 社とは無関係**。研究・教育目的のリバースエンジニアリング成果物です。
> BeReal に公式 API はありません。非公式クライアントの利用はアカウント BAN のリスクを伴います — 使うのは自己責任で。
>
> 🔑 **Secret の値はこのリポジトリに同梱しません** (2026-12-17〜)。`client_secret`・Firebase キー・
> HMAC 鍵など公式アプリの共有定数 34 件は、値ではなく**入手方法だけ**をドキュメント化しています
> ([docs/EXTRACT-SECRETS.md](docs/EXTRACT-SECRETS.md))。自分の IPA から自分で抜いて、
> `secrets.local.json` (git 管理外) に入れる形です。
>
> 📋 **全 API の検証状態一覧は [docs/STATUS.md](docs/STATUS.md)**。まずここを見ること。

## なぜ値を同梱しないのか

BeReal は非公式クライアントに **cease and desist (警告書)** を送る実績がある。BeUnblurred
(投稿せずに友達の投稿を見られる Web クライアント) は警告書を受け、作者は従ってリポジトリを
アーカイブした — 内容は「知的財産権の侵害と利用規約違反」
([marco.win/work/beunblurred](https://www.marco.win/work/beunblurred))。
作者本人が書いている通り、**署名キーはリポジトリに絶対に入れなかった** — それが線引きだった。

このライブラリも同じ線を引く: 値 (署名キー・`client_secret`・Firebase キー・SDK キー類) は配布せず、
フィールド名 34 件 (`BeRealSecrets` 型) と入手方法だけを置く。ホスト型サービスにはしない。
BeReal のロゴ・画像などの資産は使わない。DMCA 通知が来た場合、異議申立て (counter-notice) を
出せば、相手が訴訟を起こさない限り 10〜14 日で復旧する。手元のバックアップは残しておくこと。

## 使い方

### インストール

```sh
bun add @nezumi0627/open-bereal # または npm install @nezumi0627/open-bereal
```

ESM 専用。Node >= 20 / Bun >= 1 が必要。`dist/` には ogma の `.proto` も同梱されており、proto の
読み込みは実行時にディスクから行われる。

### Secret の用意 (最初に一度だけ)

Secret の値は同梱しない。次のいずれかで用意する (詳細は [docs/EXTRACT-SECRETS.md](docs/EXTRACT-SECRETS.md)):

```sh
# A. 自分の IPA から抜く (推奨): テンプレートをコピーして値を入れる
cp secrets.example.json secrets.local.json
# B. 環境変数 (Bun は .env を自動で読む)
BEREAL_CLIENT_SECRET=<your client_secret>
BEREAL_FIREBASE_KEY=<your Firebase API key>
BEREAL_HMAC_KEY_HEX=<your HMAC key, hex>
```

C. コンストラクタに直接渡す: `new BeRealClient({ secrets: { clientSecret, firebaseKey, hmacKeyHex } })`

ログインに必須なのは `clientSecret`・`firebaseKey`・`hmacKeyHex` の 3 件 (サンドボックスなら
`clientSecretSandbox`・`firebaseKeySandbox`)。値が足りないと、足りない名前を列挙したエラーで
失敗する (`assertLoginSecrets`)。

### クイックスタート

```ts
import { BeRealClient, loadLocalSecrets } from "@nezumi0627/open-bereal";

const secrets = await loadLocalSecrets(); // secrets.local.json (なければ環境変数)
const client = new BeRealClient({ timezone: "Asia/Tokyo", secrets });

// ログイン: SMS を送信し、届いた 6 桁コードで検証する。電話番号は E.164 形式。セッションは .session.json に自動保存される。
await client.auth.loginWithOtp("+819012345678", "123456");
console.log((await client.person.getMe()).username);
```

`loginWithOtp` は `request-code` (2026-12 時点では `tokens: []` で SMS 送信可、Arkose 不要)
→ `check-code` → Firebase 交換 → BeReal `/token` までを 1 回で行う。対話的な段階ログインの
参考実装は [examples/login.ts](examples/login.ts)。

2つの罠: Firebase 交換には `X-Ios-Bundle-Identifier: AlexisBarreyat.BeReal` ヘッダーが必須
(無しだと 403)、`/token` には生のカスタムトークンではなく **Firebase ID トークン** が必須
(直送だと 400)。詳細は [docs/RESEARCH.md](docs/RESEARCH.md)。

### セッションの復元

```ts
const restored = await client.auth.loadSavedSession(); // 既定の .session.json。なければ null → ログインが必要
```

トークンの更新は自動 (期限が近ければ更新し、401 を受けたら 1 回だけ更新してリトライする)。
トークン更新にも `clientSecret` が要るため、復元のみの運用でも Secret は必要。セッションの扱い
(保存場所・コミット禁止・失効) は [SECURITY.md](SECURITY.md) を参照。

### 読み取り

```ts
const friendsFeed = await client.feeds.getFriendsV1(); // 友達フィード (REST)
const home = await client.ogma.getHomeFeed(); // ホームフィード (ogma gRPC)
const posts = await client.ogma.getPosts(["<post-id>"]); // 投稿を ID で取得
// 他にも getMyState()、getActivityFeed()、getUserProfile(userId)、searchInterest() などがある。
```

### 投稿 (書き込み)

⚠️ **書き込みは実際のアカウントに投稿される。** テストする場合は真っ黒の動画のみを使い、投稿後に
削除すること。投稿は動画ベース (2026-12 時点) で、`video/mp4` 以外の mime はアップロード URL の
取得時に 400 になる。

```ts
import { readFile } from "node:fs/promises";
// 署名付きアップロード URL を取得 (前後カメラ × mp4 + webp プレースホルダ = 4 URL)
const { data: urls } = await client.content.getMultiFormatUploadUrl(["video/mp4", "video/mp4"]);
// 各 URL にバイトを PUT する (レスポンスの headers をそのまま送る)
const video = await readFile("post.mp4"), thumb = await readFile("placeholder.webp");
for (const u of urls) await fetch(u.url, { method: "PUT", headers: u.headers,
  body: u.headers["Content-Type"] === "video/mp4" ? video : thumb });
// ogma CreatePost で確定する (type 2 = REAL, visibility 2 = FRIENDS, format 1 = DEFAULT)
const toSignedMedia = (u: (typeof urls)[number], type: number) => ({
  url: `https://cdn-us1.bereal.network/${u.path}`, width: 720, height: 1280, type, // 2 = video, 1 = image
  bucket: u.bucket, path: u.path, signature: new URL(u.url).searchParams.get("X-Goog-Signature") ?? "",
});
const [primary, primaryPlaceholder, secondary, secondaryPlaceholder] = urls;
await client.ogma.createPost({
  primary: toSignedMedia(primary, 2), secondary: toSignedMedia(secondary, 2),
  primary_placeholder: toSignedMedia(primaryPlaceholder, 1), secondary_placeholder: toSignedMedia(secondaryPlaceholder, 1),
  taken_at: { seconds: Math.floor(Date.now() / 1000), nanos: 0 },
  type: 2, visibility: 2, format: 1, retake_counter: 0, origin: 1,
});
```

`SignedMedia` と `CreatePostInput` の型はパッケージから export されている。詳細な検証記録は
[docs/verification/post-test.md](docs/verification/post-test.md)。

### エラー処理

失敗はすべて `BeRealError` (またはそのサブクラス) として投げられる。メッセージ文字列ではなく
`code` で分岐すること。主な `code`: `AUTHENTICATION_REQUIRED` (401)、`FORBIDDEN` (403)、
`NOT_FOUND` (404)、`VALIDATION` (400 系)、`RATE_LIMITED` (429)、`SERVER_ERROR` (5xx)、
`TIMEOUT`、`NETWORK`、`NOT_LOGGED_IN`、`ARKOSE_REQUIRED`。HTTP ステータスからの変換は
`errorCodeForStatus(status)`。サブクラス: `BeRealAuthError`、`BeRealCaptchaError`、
`BeRealNotLoggedInError`。gRPC 側は `GrpcError`。

## 検証済み

- **ログインは実アカウントで検証済み (2026-12-16)**。`data-exchange` → `request-code` →
  `check-code` → Firebase 交換 → BeReal `/token` → `getMe` までライブで通った。iOS 4.146.0 の
  ビルド番号は **23097** (復号 IPA から三重確認)。`client_secret`・Firebase キー・HMAC キーは
  2025-05 と同一 (ローテーションなし)。
- **書き込み系もほぼライブ検証済み (2026-12-16)**。投稿・コメント・キャプション・可視性・
  オーディエンス・音楽・タグ・メッセージ・友達申請・ブロック・プロフィール変更まで動く。
- **RealMoji だけは既知の書き込み経路が存在しない**。IPA 静的解析 (2026-12-17) で確定 — ogma
  RealMoji 書き込み RPC はアプリのコードから一切呼ばれず、書き込み経路は REST。2026-12-17 07:26
  の T1–T5 ライブテストでも、両識別子 (`postId` + `postUserId`) 入りで GET/POST は 404、
  PUT/DELETE は 400 のまま。残る T6 (実アプリの Reqable HAR) は**保留中**。
- **Secret 注入モデルはライブで再検証済み (2026-12-17)**。`secrets.local.json` の注入値でトークン
  更新 (`/token`) と `getMe` (HMAC 署名付き) が通ることを実アカウントで確認済み。
- 正式フロー `test-all.ts` の最新実行は **73 OK / 1 SKIP / 0 FAIL、復元漏れなし**。単体テストは
  **74 pass / 0 fail**。

## API 網羅

全 94 件 (auth-l7 5 + Firebase 交換 1 + REST 46 + モデレーション 3 + ogma 39) の検証状態は
**[docs/STATUS.md](docs/STATUS.md)** に集約してある。概要:

| 分野 | 状態 |
|---|---|
| 認証 (auth-l7 + Firebase) 6 件 | ✅ すべてライブ検証済み |
| ogma gRPC 読み取り 14 メソッド | ✅ ライブ検証済み (`client.ogma` で呼べる) |
| REST 46 件 | ✅ 17 件、❌ 12 件 (廃止ルート — ogma 側が正規)、残りは未呼出 |
| 関係・モデレーション | ✅ 友達申請・ブロック・解除のサイクル全体をライブ検証済み |
| RealMoji | ❌ 書き込み経路なし (T1–T5 全滅、T6 保留中) |

知っておくと良い検証済みの細部: プロフィール画像は multipart (`file` フィールド、webp/jpeg、
最大 **1000px/辺**)。コメントに編集 API は存在しない (作成 + 削除のみ)。`UpdatePost tag_mentions`
は gRPC status 3 で失敗するのでタグ付けは `CreatePostTags` を使うこと。ogma 関係エッジの読み取りは
1 回だけ古い値を返すことがあるので要再確認。

## プロジェクト構成

```
src/
  client.ts            BeRealClient (mobile-l7 ベース、認証つき request)
  auth/                ログイン、iOS ヘッダー、bereal-signature HMAC、BeRealSecrets 型 + ローダー (値なし)
  endpoints/           feeds.ts person.ts relationships.ts content.ts misc.ts ogma.ts
  proto/               ogma proto 55 件 + google/protobuf スタブ (protobufjs 用)
  types.ts errors.ts   utils/ http.ts session.ts grpc.ts proto-root.ts
examples/login.ts      対話ログイン
secrets.example.json   Secret のテンプレート (名前のみ、値は空)
docs/RESEARCH.md       調査ノート (出典・確認/未確認の区別つき)
docs/EXTRACT-SECRETS.md  Secret の入手方法 (iPad での IPA 復号 + 脱難読化)
docs/STATUS.md         全 API の検証状態一覧 (まずここを見ること)
docs/verification/     検証記録 (ogma / rest / 投稿 / 書き込み / 関係サイクル / T6 手順)
docs/test-flow.md / docs/resolve-open-items.md / docs/traffic-capture-guide.md
                       全 API テストフロー / 未解決項目の解決記録 / Reqable HAR キャプチャ手順
```

## 開発

```sh
bun install
bun run typecheck   # tsc --noEmit
bun run test        # 単体テスト (フェイクトークンのみ、localhost のみ)
bun run build       # dist/ を生成
bun run lint        # Biome
```

### 全 API テストフロー (`test-all.ts`)

書き込み系を含む全 API を、作ったものを最後に必ず元に戻しながら一通りテストする正式フロー。
`bun test-all.ts` で実行する。実行には `secrets.local.json` (または環境変数) が必要。
読み取りスイープ → 真っ黒テスト投稿の作成 → コメント・RealMoji プローブ・キャプション・可視性・
オーディエンス・タグ・音楽の編集 → 友達申請・メッセージ送信 → プロフィール変更 → 復元 (try/finally)。
復元内容: メッセージ取り消し、コメント削除、投稿削除、プロフィール復元 (画像はバイト比較で確認)。
復元できなかったものは終了時に明記し、exit code 2 になる。環境変数: `TARGET_USERNAME` (既定
`nozomi_2011`)、`MESSAGE_FILE`、`SKIP_MESSAGE=1` / `SKIP_PROFILE=1` / `SKIP_FRIEND=1`、
`DRY_WRITES=1` (読み取りのみ)。実行履歴: 初回 2026-12-16 12:19–12:21 は **66 OK / 3 SKIP /
1 FAIL** (FAIL はプロフィール画像 PUT 400 のみ)。第2回 2026-12-16 12:33 は **73 OK、1 SKIP、
0 FAIL、復元漏れなし** (`SKIP_FRIEND=1`)。詳細は [docs/test-flow.md](docs/test-flow.md)、
手動バッチの記録は [docs/verification/write-tests.md](docs/verification/write-tests.md)、
未解決項目の解決記録は [docs/resolve-open-items.md](docs/resolve-open-items.md)。

**復元のルール (全テスト共通)**: テストで作ったもの・変えたものは、最後に必ず元に戻す
(try/finally)。投稿・コメント・メッセージは削除/取り消し、プロフィールはバックアップ値に復元
(画像はバイト比較で確認)。友達申請は送らないのが原則。テスト素材は真っ黒画像/動画のみ
(実写真は使わない)。

## まだ必要なもの

1. **RealMoji の書き込み** — 既知の経路は存在しない。形式・サイズとも原因ではないことが確定済み。
   残るのは T6 (実アプリの Reqable HAR) のみで、**T6 は保留中 (2026-12-17 07:40 ユーザー指示)**。
2. **`ActivityService/MarkActivitiesAsSeen`** — proto にあり、未呼出・未実装。
3. **`AlbumService/GetAlbum` / `AlbumContentService/GetAlbumFeed`** — 実装済み・未呼出。
4. **`officialaccounts.feed.v1.FeedService/GetOAFanFeed`** — 未実装。
5. **`GET recommendations/friends-and-reverse`** — ハッシュ化電話番号の入力がなく未呼出。
6. **参照コピー (Lqm1/bereal-api) の `.git/` の削除判断** — フック付きの `.git` がローカルに残っている。
   参照コピー内では git / パッケージ管理コマンドを実行しないこと。削除はユーザーの判断待ち。

## 注意

- BeReal に公式 API はない。非公式クライアントは Arkose / 署名 / バージョン強制で壊れる歴史がある。
- `.session.json` (トークン) と `secrets.local.json` (Secret の値) は gitignore 済み。コミットしないこと。
- 旧クライアントの末路: BeFake・beunblurred は C&D で終了、StayReal は 2025-07 以来更新なし。
