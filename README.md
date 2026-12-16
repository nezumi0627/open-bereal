# OpenBeReal

BeReal 非公式 API クライアントライブラリ (TypeScript, Bun/Node 対応)。
BeFake / StayReal の API が古くてログインできなくなった問題を直すために、
現行 (2026-12) の `mobile-l7` / `auth-l7` フローと ogma gRPC を実装した。

> ⚠️ **非公式・BeReal 社とは無関係**。研究・教育目的のリバースエンジニアリング
> 成果物です。BeReal に公式 API はありません。非公式クライアントの利用は
> アカウント BAN のリスクを伴います — 使うのは自己責任で。
>
> 🔑 **Secret の値はこのリポジトリに同梱しません** (2026-12-17〜)。
> `client_secret`・Firebase キー・HMAC 鍵など公式アプリの共有定数 34 件は、
> 値そのものではなく**入手方法だけ**をドキュメント化しています
> ([docs/EXTRACT-SECRETS.md](docs/EXTRACT-SECRETS.md))。使う人が自分の
> IPA から自分で抜いて、自分の `secrets.local.json` (git 管理外) に入れる
> 形です。理由は下記の「なぜ値を同梱しないのか」を参照。
>
> ✅ **ログインは実アカウントで検証済み (2026-12-16)**。`data-exchange` →
> `request-code` (トークン空っぽで SMS 送信) → `check-code` → Firebase 交換 →
> BeReal `/token` → `getMe` までライブで通った。iOS 4.146.0 のビルド番号は **23097**
> (復号 IPA から三重確認)。`client_secret`・Firebase キー・HMAC キーは 2025-05 と同一
> であることを脱難読化で検証済み (ローテーションなし)。
> 2つの罠に注意: Firebase 交換には `X-Ios-Bundle-Identifier` ヘッダーが必須
> (無しだと 403)、`/token` には生のカスタムトークンではなく **Firebase ID トークン**
> が必須 (直送だと 400)。詳細は [docs/RESEARCH.md](docs/RESEARCH.md)。
>
> ✅ **書き込み系もほぼライブ検証済み (2026-12-16)**。投稿・コメント・キャプション・
> 可視性・オーディエンス・音楽・タグ・メッセージ・友達申請・ブロック・プロフィール変更
> まで動く。**RealMoji だけは既知の書き込み経路が存在しない** (全経路で試行済み)。
> IPA 静的解析 (2026-12-17) で H3 が確定 — ogma RealMoji 書き込み RPC はアプリの
> コードから一切呼ばれず、書き込み経路は REST。`postId` + `postUserId` がアプリの
> REST コード内のキーであることも判明し、2026-12-17 07:26 の T1–T5 ライブテストで
> 両識別子入りでも GET/POST は 404、PUT/DELETE は 400 のままだったため、**REST
> RealMoji 面はサーバー側で死んでいることが確定**。残るのは T6 (実アプリの
> Reqable HAR) のみ。正式フロー `test-all.ts` の最新実行は **73 OK / 1 SKIP / 0 FAIL、復元漏れなし**。
>
> ✅ **Secret 注入モデルはライブで再検証済み (2026-12-17)**。値を外出しした
> 後も、`secrets.local.json` から読み込んだ注入値でトークン更新 (`/token`) と
> `getMe` (HMAC 署名付き) が通ることを実アカウントで確認済み。単体テストは
> **74 pass / 0 fail**。
>
> 📋 **状態の一覧表は [docs/STATUS.md](docs/STATUS.md)**。全 API の
> 検証状態・証拠ファイル・日付を 1 つの表にまとめてある。まずここを見ること。

## なぜ値を同梱しないのか

BeReal は非公式クライアントに **cease and desist (警告書)** を送る実績がある。
BeUnblurred (投稿せずに友達の投稿を見られる Web クライアント) は警告書を受け、
作者は従ってリポジトリをアーカイブした — 内容は「知的財産権の侵害と利用規約違反」
([marco.win/work/beunblurred](https://www.marco.win/work/beunblurred)、
リポジトリ [macedonga/beunblurred](https://github.com/macedonga/beunblurred) は
警告文のみが残る)。作者本人が書いている通り、**署名キーはリポジトリに絶対に
入れなかった** — それが線引きだった。

このライブラリも同じ線を引く:

- 値 (署名キー・`client_secret`・Firebase キー・SDK キー類) は配布しない。
  フィールド名 34 件 (`BeRealSecrets` 型) と入手方法だけを置く。
- ホスト型サービスにしない。各自の手元で動くライブラリだけを配る。
- BeReal のロゴ・画像などの資産は使わない。名前も「非公式」と明記する。

DMCA が来たときの手順も知っておくこと: GitHub に DMCA 通知が来るとリポジトリは
無効化されるが、異議申立て (counter-notice) を出せば、相手が訴訟を起こさない限り
10〜14 日で復旧する。手元のバックアップは残しておくこと。

## 使い方

ライブラリとして使う場合のドキュメント。開発用の対話ログインは
`bun examples/login.ts` (電話番号と SMS コードを聞かれるだけ)。

### インストール

```sh
bun add @nezumi0627/open-bereal
# または
npm install @nezumi0627/open-bereal
```

ESM 専用パッケージ。Node >= 20 / Bun >= 1 が必要。`dist/` には
ogma の `.proto` ファイルも同梱されており、proto の読み込みは
実行時にディスクから行われる。

### Secret の用意 (最初に一度だけ)

このライブラリは Secret の値を同梱しない。使う前に、次のいずれかで用意する
(詳細は [docs/EXTRACT-SECRETS.md](docs/EXTRACT-SECRETS.md)):

```sh
# A. 自分の IPA から抜く (推奨): テンプレートをコピーして値を入れる
cp secrets.example.json secrets.local.json
# 値を入れる方法は docs/EXTRACT-SECRETS.md (iPad での IPA 復号 + 脱難読化)
```

```ts
// B. コンストラクタに直接渡す
import { BeRealClient } from "@nezumi0627/open-bereal";

const client = new BeRealClient({
  timezone: "Asia/Tokyo",
  secrets: {
    clientSecret: "<your client_secret>",
    firebaseKey: "<your Firebase API key>",
    hmacKeyHex: "<your HMAC key, hex>",
  },
});
```

```sh
# C. 環境変数 (Bun は .env を自動で読む)
BEREAL_CLIENT_SECRET=<your client_secret>
BEREAL_FIREBASE_KEY=<your Firebase API key>
BEREAL_HMAC_KEY_HEX=<your HMAC key, hex>
```

ログインに必須なのは `clientSecret`・`firebaseKey`・`hmacKeyHex` の 3 件
(サンドボックス環境なら `clientSecretSandbox`・`firebaseKeySandbox`)。
それ以外は任意。値が足りないと、ログイン時に足りない名前を列挙した
エラーで失敗する (`assertLoginSecrets`)。

### クイックスタート

```ts
import { BeRealClient, loadLocalSecrets } from "@nezumi0627/open-bereal";

// secrets.local.json (なければ環境変数) から読む。見つからなければ
// 取得方法を案内するエラーになる。
const secrets = await loadLocalSecrets();
const client = new BeRealClient({ timezone: "Asia/Tokyo", secrets });

// ログイン: SMS を送信し、届いた 6 桁コードを検証してセッションを作る。
// 電話番号は E.164 形式。セッションは .session.json に自動保存される。
await client.auth.loginWithOtp("+819012345678", "123456");

const me = await client.person.getMe();
console.log(me.username);
```

`loginWithOtp` は `request-code` (2026-12 時点ではトークン不要の
`tokens: []` で SMS 送信) → `check-code` → Firebase 交換 →
BeReal `/token` までを 1 回で行う。対話的に SMS を読んでから検証する
段階的な流れは [examples/login.ts](examples/login.ts) がそのままの
参考実装。なお Firebase 交換には `X-Ios-Bundle-Identifier` ヘッダーが
必須で、`/token` には生のカスタムトークンではなく Firebase ID トークンが
必須 (詳細は [docs/RESEARCH.md](docs/RESEARCH.md))。

### セッションの復元

```ts
import { BeRealClient, loadLocalSecrets, parseSession } from "@nezumi0627/open-bereal";

const secrets = await loadLocalSecrets();
const client = new BeRealClient({ secrets });

// 既定の .session.json から復元 (なければ null)
const restored = await client.auth.loadSavedSession();
if (!restored) {
  // ログインが必要
}

// 自分のストレージに保存している場合: parseSession で検証してから渡す
const stored = parseSession(JSON.parse(await myStore.read("bereal-session")));
if (stored) client.auth.setSession(stored);

// 明示的な更新 (通常は不要。下記の自動更新を参照)
await client.auth.refresh();
```

トークンの更新は自動。リクエスト前に有効期限をチェックして
切れそうなら更新し、401 を受けた場合も 1 回だけ更新してリトライする
(2 回目の 401 はそのままエラーになる)。`auth.saveSession(path)` で
任意のパスに保存できる。なおトークン更新には `clientSecret` が要る
ため、復元のみの運用でも Secret は必要。

### 読み取り

```ts
// 友達フィード (REST)
const friendsFeed = await client.feeds.getFriendsV1();

// ホームフィード (ogma gRPC)。{} で既定のフィード、cursor でページング
const home = await client.ogma.getHomeFeed();

// 投稿を ID で取得
const posts = await client.ogma.getPosts(["<post-id>"]);
```

他にも `client.ogma.getMyState()`、`getActivityFeed()`、
`getUserProfile(userId)`、`searchInterest()` などがある。
全エンドポイントの検証状態は [docs/STATUS.md](docs/STATUS.md) を参照。

### 投稿 (書き込み)

⚠️ **書き込みは実際のアカウントに投稿される。** テストする場合は
真っ黒の動画のみを使い、投稿後に削除すること。

投稿は動画ベース (2026-12 時点)。`video/mp4` 以外の mime は
アップロード URL の取得時に 400 になる。

```ts
import { readFile } from "node:fs/promises";

// 1. 署名付きアップロード URL を取得 (前後カメラ分で 2 値 → 4 URL:
//    mp4 + webp プレースホルダ × 2 カメラ)
const { data: urls } = await client.content.getMultiFormatUploadUrl([
  "video/mp4",
  "video/mp4",
]);

// 2. 各 URL にバイトを PUT する (レスポンスの headers をそのまま送る。
//    Content-Type が video/mp4 の URL には mp4、image/webp には webp を送る)
const video = await readFile("post.mp4");
const thumb = await readFile("placeholder.webp");
for (const u of urls) {
  const body = u.headers["Content-Type"] === "video/mp4" ? video : thumb;
  await fetch(u.url, { method: "PUT", headers: u.headers, body });
}

// 3. ogma CreatePost で確定する
const toSignedMedia = (u: (typeof urls)[number], type: number) => ({
  url: `https://cdn-us1.bereal.network/${u.path}`,
  width: 720,
  height: 1280,
  type, // 2 = video, 1 = image
  bucket: u.bucket,
  path: u.path,
  signature: new URL(u.url).searchParams.get("X-Goog-Signature") ?? "",
});

const [primary, primaryPlaceholder, secondary, secondaryPlaceholder] = urls;
await client.ogma.createPost({
  primary: toSignedMedia(primary, 2),
  secondary: toSignedMedia(secondary, 2),
  primary_placeholder: toSignedMedia(primaryPlaceholder, 1),
  secondary_placeholder: toSignedMedia(secondaryPlaceholder, 1),
  taken_at: { seconds: Math.floor(Date.now() / 1000), nanos: 0 },
  type: 2, // TYPE_REAL
  visibility: 2, // VISIBILITY_FRIENDS
  format: 1, // FORMAT_DEFAULT
  retake_counter: 0,
  origin: 1, // ORIGIN_OWN
});
```

`SignedMedia` と `CreatePostInput` の型はパッケージから export されている。
詳細な検証記録は [docs/verification/post-test.md](docs/verification/post-test.md)。

### エラー処理

失敗はすべて `BeRealError` (またはそのサブクラス) として投げられる。
メッセージ文字列ではなく `code` で分岐すること。

```ts
import { BeRealClient, BeRealError } from "@nezumi0627/open-bereal";

try {
  const me = await client.person.getMe();
} catch (err) {
  if (err instanceof BeRealError) {
    switch (err.code) {
      case "AUTHENTICATION_REQUIRED": // 401 — 再ログインが必要
      case "RATE_LIMITED": // 429 — 間隔を空けてリトライ
      case "NOT_FOUND": // 404
      case "VALIDATION": // 400 系 (形状違いなど)
        break;
      default:
        break;
    }
    console.error(err.status, err.code, err.body);
  }
  throw err;
}
```

主な `code`: `AUTHENTICATION_REQUIRED` (401)、`FORBIDDEN` (403)、
`NOT_FOUND` (404)、`VALIDATION` (400 系)、`RATE_LIMITED` (429)、
`SERVER_ERROR` (5xx)、`TIMEOUT`、`NETWORK`、`NOT_LOGGED_IN`、
`ARKOSE_REQUIRED`。HTTP ステータスからの変換は `errorCodeForStatus(status)`
で行える。サブクラス: `BeRealAuthError`、`BeRealCaptchaError`、
`BeRealNotLoggedInError`。gRPC 側の失敗は `GrpcError`。

### ロガー

既定では無音。デバッグ出力が要る場合は設定で渡す。

```ts
const client = new BeRealClient({
  logger: {
    debug: console.debug,
    info: console.info,
    warn: console.warn,
    error: console.error,
  },
});
```

`BeRealLogger` の各メソッドは任意で、一部だけ渡すこともできる。

### 公開 API

`@nezumi0627/open-bereal` のトップレベルから export されるもの:
`BeRealClient`、`BeRealAuth`、`BeRealError` (+ サブクラス)、
`createBeRealSignature`、`buildIosHeaders`、`generateDeviceId`、
`BeRealSecrets` 型、`loadLocalSecrets` / `loadSecretsFile` /
`loadSecretsFromEnv` / `resolveSecrets` / `assertLoginSecrets`、
`saveSession` / `loadSession` / `parseSession`、`GrpcError`、`OgmaApi`、
`errorCodeForStatus`、および `src/types.ts` の型
(`BeRealSession`、`BeRealLogger`、`SignedMedia`、`CreatePostInput`、
`UnifiedPostRealmojiInput` など)。
`@nezumi0627/open-bereal/internal` (生の HTTP / gRPC トランスポートや
Secret の型・ローダー) は上級者向けの別エントリで、通常は使わないこと。
Secret の値はどこにも入っていない — 34 件のフィールド名は
`BeRealSecrets` 型にあり、一覧は [SECURITY.md](SECURITY.md) と
[docs/EXTRACT-SECRETS.md](docs/EXTRACT-SECRETS.md) を参照。
これらは全ユーザー共通の公式アプリの定数で、個人の認証情報ではない。
自分の `.session.json` / トークン / `secrets.local.json` は絶対に
コミットしないこと (いずれも gitignore 済み)。

### 検証済み (2026-12-16、Secret 注入モデルは 2026-12-17 に再検証)

ログイン、ogma 読み取り、投稿を含む書き込みフローは 2026-12-16 に
実アカウントでライブ検証済み。正式フロー `test-all.ts` の最新実行は
**73 OK / 1 SKIP / 0 FAIL、復元漏れなし**。単体テストは **74 pass / 0 fail**。
全 API の検証状態は [docs/STATUS.md](docs/STATUS.md)。セッションの扱い
(保存場所・コミット禁止・失効) は [SECURITY.md](SECURITY.md) を参照。

## ログインの流れ (auth-l7 + Vonage)

1. `POST auth-l7.bereal.com/api/vonage/data-exchange` — captcha チャレンジ取得
2. `POST /api/vonage/request-code` (`tokens: []`) — SMS (6桁) 送信。2026-12 時点では Arkose トークン不要。Antibot は Prelude (主) + reCAPTCHA (フォールバック)、Arkose は 4.146.0 には存在しない
3. `POST /api/vonage/check-code` — Firebase カスタムトークン取得
4. `POST identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken` — Firebase ID トークンに交換。**`X-Ios-Bundle-Identifier: AlexisBarreyat.BeReal` ヘッダーが必須** (無しだと 403)
5. `POST auth-l7.bereal.com/token` (`client_id: "ios"`、**ID トークン**を送る) — BeReal アクセストークン (JWT) + リフレッシュトークン。生のカスタムトークン直送は 400
6. 更新は同じ `/token` に `grant_type: "refresh_token"`

全リクエストに iOS ヘッダー + リクエスト毎の HMAC 署名 (`bereal-signature`) を付ける。
署名の実装は独立再計算と一致することを確認済み。HMAC 鍵は脱難読化で 2025-05 の値と
同一と検証済み (ローテーションなし)。

## API 網羅表

凡例: ✅=ライブ検証済み (2026-12-16、実アカウント) / ❌=ライブで失敗を確認 /
⚠️=呼べるが効果なし (2xx を返すが何も保存されない) / 🕰️=未呼出 /
🚧=未実装。網羅表の完全版は [docs/STATUS.md](docs/STATUS.md)。

### 認証 (auth-l7)

| エンドポイント | 状態 |
|---|---|
| `POST /api/vonage/data-exchange`, `request-code`, `check-code`, Firebase 交換, `POST /token` (firebase / refresh_token) | ✅ ライブ検証済み |

### フィード・推薦 (REST)

| エンドポイント | 状態 |
|---|---|
| `GET feeds/friends-v1`, `memories`, `memories-v1`, `memories/video`, `friends-of-friends`, `user-stats` | ✅ ライブ検証済み |
| `GET feeds/friends`, `discovery`, `people` | ❌ 401 (廃止ルート。ogma 側が正規) |
| `GET recommendations/contacts` | ✅ ライブ検証済み |
| `GET recommendations/friends-and-reverse` | 🕰️ 入力 (ハッシュ化電話番号) が無く未呼出 |

### 人物・設定 (REST)

| エンドポイント | 状態 |
|---|---|
| `GET person/me`, `GET terms`, `GET settings`, `GET settings/notification-push` | ✅ ライブ検証済み |
| `GET person/profile` | ❌ 404 (`getMe` を使うこと) |
| `PATCH person/profile` (fullname) | ✅ ライブ検証済み (設定・復元とも確認)。`PATCH person/me/username` は未呼出 |
| `PUT person/me/profile-picture` | ✅ ライブ検証済み (2026-12-16)。multipart/form-data、フィールド `file`、webp/jpeg、最大 **1000px/辺** (1000x1000 webp/jpeg で 200、1001x1001 → 400 `bad-image-resolution`、縦長 1000x1500・横長 1500x1000 も失敗。二分探索で確定)。raw bytes → 400 `file-not-found`、PNG → 400 `bad-mimetype`。復元はバイト比較で確認すること (再アップロードで CDN URL が変わるため) |
| `GET person/realmojis/upload-url` | ✅ 200 (2026-12-17、単数形 `mimeType=image/webp` のみ。`/content/` 側と同じ。`getRealMojiUploadUrl()` として実装済み) |

### 投稿・コメント (REST + ogma)

| エンドポイント | 状態 |
|---|---|
| `GET content/posts/multi-format-upload-url` | ✅ ライブ検証済み (`mimeTypes=video/mp4` のみ可。画像系は全て 400。詳細は下記) |
| `GET content/posts/upload-url` | ❌ 400 "Legacy endpoint does not support video, use multi-format-upload-url" |
| `GET content/posts/me` | ❌ 404 (ogma GetHomeFeed/GetMyState を使うこと) |
| `POST content/posts` | 🕰️ レガシー形状で未呼出。現行は ogma `PostService/CreatePost` (✅ ライブ検証済み) |
| ogma `PostService/CreatePost` | ✅ ライブ検証済み (2026-12-16、真っ黒テスト投稿 1 件。詳細は下記) |
| `POST content/posts/caption`, `GET content/posts/visibility` | 🕰️ / ❌ visibility は 400 (形状不明)。キャプション・可視性は ogma `UpdatePost` で検証済み (✅) |
| `GET content/comments` | ❌ 404 (コメントは ogma entities に移行) |
| `POST content/comments` | 🕰️ レガシー。現行は ogma `CreatePostComment` ✅ / `DeletePostComment` ✅ ライブ検証済み。**編集 API は存在しない** (確定: 両 proto に Update RPC なし、`UpdatePost` にコメント欄なし、REST PUT/PATCH は 404) |
| ogma `PostService/UpdatePost` (キャプション・可視性・オーディエンス・音楽) | ✅ ライブ検証済み (設定・復元とも確認) |
| ogma `PostService/CreatePostTags` (タグ付け) | ✅ ライブ検証済み。`UpdatePost tag_mentions` は gRPC status 3 で失敗するので使わないこと |
| `DELETE content/posts/{id}` (REST) | ✅ ライブ検証済み。ogma `EventPostService/DeletePost` は proto がロード対象外で呼べない |

### RealMoji

| エンドポイント | 状態 |
|---|---|
| `GET content/realmojis` | ❌ 404 (T1、2026-12-17 07:26: `?postId&postUserId` 付きでも 404 — 取得経路自体がサーバー側で死んでいる) |
| `GET content/realmojis/upload-url` | ✅ 200 (2026-12-17、単数形 `mimeType=image/webp` のみ。`Photos/<uid>/realmoji/<id>.webp` の署名 URL。`getRealMojiUploadUrl()` として実装済み) |
| `PUT content/realmojis/instant`, `PUT content/realmojis?postId=&postUserId=` | ❌ 400 (T2/T4、2026-12-17 07:26: 両識別子 + メディア入りボディでも 400。`/content/`・`/person/` 両方の upload-url 経由で同じ) |
| `POST content/realmojis` | ❌ 404 (T3、2026-12-17 07:26: フルボディでも 404 — ルート自体が無い) |
| ogma `PostService/CreatePostRealmoji` / `DeletePostRealmoji`, ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji` | ❌ 死んだ RPC (H3 確定 — IPA 静的解析 2026-12-17: アプリの Swift コードはこれらの RPC を一切呼ばず、書き込み経路は REST)。2xx `{}` を返すが何も保存されない。**自分の投稿でも友達の投稿でも同じ** (2026-12-16 12:50–12:57 に全経路で試行済み)。T1–T5 (2026-12-17 07:26) も全滅し、残るのは T6 (実アプリのリクエストの Reqable HAR) のみ。詳細は IPA 静的解析の記録（ローカルのみ） |

### 関係・モデレーション

| エンドポイント | 状態 |
|---|---|
| `GET relationships/friends`, `.../friend-requests/sent`, `.../received` | ✅ ライブ検証済み |
| `GET relationships/suggestions` | ❌ 401 (廃止ルート) |
| `POST relationships/friend-requests` | ✅ ライブ検証済み (既に友達の場合は `status: "accepted"`、友達でない場合は `status: "sent"` を返す) |
| `POST relationships/contacts`, `PATCH relationships/friend-requests/{userId}` | 🕰️ 書き込みのため未呼出 |
| ogma `RelationshipService/DeleteRelationship` (graph_type 13 = FRIENDS) | ✅ ライブ検証済み (友達解除。`{}` を返す) |
| ogma `RelationshipService/GetUserRelationships` | ✅ ライブ検証済み (友達・ブロック・申請状態の確認用。1回だけ古い値を返すことがあるので要再確認) |
| ogma `RelationshipService/CreateRelationship` (graph_type 2 = BLOCK) | ❌ gRPC status 12 UNIMPLEMENTED。正しい経路は REST モデレーション API (下記) |
| `POST moderation/block-users {blockedUserId}` / `DELETE moderation/block-users/{id}` / `GET moderation/block-users` | ✅ ライブ検証済み (ブロック→解除→再申請のサイクル全体を 2026-12-16 12:50–12:51 にライブ検証済み、開始状態に完全復元)。ブロックすると保留中の送信済み友達申請は消える。詳細は [docs/verification/relationship-tests.md](docs/verification/relationship-tests.md) |

### その他 (REST)

| エンドポイント | 状態 |
|---|---|
| `GET content/unblurs` | ✅ ライブ検証済み |
| `GET content/screenshots/me` | ❌ 404 |
| `POST content/screenshots` | 🕰️ 書き込みのため未呼出 |
| `GET search/profile` | ❌ 401 (ogma `UserService/SearchInterest` に移行、ライブ検証済み) |
| `GET music/spotify/login` | ✅ ライブ検証済み (Spotify の HTML を返す) |
| `POST parental-consent-request` | 🕰️ 書き込みのため未呼出 |

### ogma gRPC (読み取り 14 メソッド + 書き込み)

| メソッド | 状態 |
|---|---|
| `FeedService/GetHomeFeed`, `PostService/GetPosts`, `StateService/GetMyState`, `ActivityService/GetActivityFeed`, `ChatCoreService/GetConversationsById\|GetConversationFeed\|GetMessages`, `UserService/GetUserProfile\|GetUserInterest\|SearchInterest`, `ClosestFriendsService/GetClosestFriends`, `AlbumService/GetPinsAlbum`, `MemoriesService/GetMemoriesFeed`, `StreaksService/GetCompensationDays` | ✅ ライブ検証済み (14 メソッド)。`client.ogma` で呼べる |
| `ChatCoreService/SendMessage` | ✅ ライブ検証済み (送信・確認とも)。`envelope.body.type` は数値 `1` が必須 (文字列は protobufjs verify で弾かれる) |
| `ChatCoreService/UpdateMessage` (delete, for_everyone) | ✅ ライブ検証済み (メッセージ取り消し。対象は `BODY_TYPE_DELETED` になる) |
| `ChatCoreService/CreateConversation` | ✅ ライブ検証済み。会話 ID は `conversation.conversation_id.id` にある |
| `MediaUploadService/CreateUploadUrls` (type 1/2/5/7) | ✅ ライブ検証済み (2026-12-16)。`GoogleUploadUrl` に `path` は無く `url` から導出すること |
| `RealTimeStreamService/Stream` (双方向ストリーム) | ✅ ライブ検証済み (2026-12-16)。接続直後に `DATA_TYPE_CHAT_EVENT_TYPE_CONFIG` が 1 件届く。`client.ogma.streamRealtime()` |
| `ActivityService/MarkActivitiesAsSeen` | 🚧 proto にあるが未呼出 (未実装) |
| `AlbumService/GetAlbum`, `AlbumContentService/GetAlbumFeed` | 🕰️ 実装済み・未呼出 |
| `officialaccounts.feed.v1.FeedService/GetOAFanFeed` | 🚧 未実装 |

詳細は [docs/verification/ogma.md](docs/verification/ogma.md) と
[docs/verification/rest.md](docs/verification/rest.md)。関係サイクル
(友達解除→ブロック→解除→再申請) の記録は
[docs/verification/relationship-tests.md](docs/verification/relationship-tests.md)。
**注意: 2026-12-16 のサイクル後、nozomi_2011 は友達ではなく送信済み申請
(`status: "sent"`) の状態。相手がアプリで承認するまで友達に戻らない。**

### 投稿アップロード (2026-12 時点の現行フロー)

投稿は動画ベース。`GET content/posts/multi-format-upload-url?mimeTypes=video/mp4&mimeTypes=video/mp4` で署名付き GCS URL を 4 つ取得 (mp4 + webp プレースホルダ × 前後カメラ)。`mime_types` (スネークケース) やカンマ結合は 400。画像系 mime (`image/jpeg` 等) は全て 400 "unsupported mime type"。取得した URL に PUT した後、確定は ogma `PostService/CreatePost` (SignedMedia primary/secondary + placeholders)。REST の `POST content/posts` はレガシー形状で未検証。

**✅ 投稿作成はライブ検証済み (2026-12-16、真っ黒テスト投稿 1 件)**。手順: 4 つの署名付き URL へ PUT (レスポンスの `headers` にある `Content-Type` / `Cache-Control` / `x-goog-content-length-range` をそのまま送る)。`SignedMedia` は `{url: https://cdn-us1.bereal.network/<path>, width, height, type (2=video / 1=image), bucket, path, signature (アップロード URL の X-Goog-Signature)}`。`CreatePost` は `{primary, primary_placeholder, secondary, secondary_placeholder, taken_at, type: 2 (TYPE_REAL), visibility: 2 (VISIBILITY_FRIENDS), format: 1 (FORMAT_DEFAULT), retake_counter: 0, origin: 1 (ORIGIN_OWN)}`、キャプションなし。サーバーは投稿を `MEDIA_TYPE_VIDEO` の mp4 として保存し、`moment_id` を自動で付与 (モーメント外の投稿は `late_by` が付く)。検証は `GetPosts` で投稿が返ることを確認。詳細は [docs/verification/post-test.md](docs/verification/post-test.md)。

## プロジェクト構成

```
src/
  client.ts            BeRealClient (mobile-l7 ベース、認証つき request)
  auth/
    auth.ts            ログイン (Vonage OTP → トークン交換 → 更新)
    headers.ts         iOS ヘッダー (正確なセット + ピン留め値)
    signature.ts       bereal-signature HMAC
    secrets.ts         BeRealSecrets 型 + ローダー (値なし)
  endpoints/
    feeds.ts person.ts relationships.ts content.ts misc.ts ogma.ts
  proto/               ogma proto 55 件 + google/protobuf スタブ (protobufjs 用)
  types.ts errors.ts
  utils/ http.ts session.ts grpc.ts proto-root.ts
examples/login.ts      対話ログイン
secrets.example.json   Secret のテンプレート (名前のみ、値は空)
docs/RESEARCH.md       調査ノート (出典・確認/未確認の区別つき)
docs/EXTRACT-SECRETS.md  Secret の入手方法 (iPad での IPA 復号 + 脱難読化)
docs/STATUS.md     全 API の検証状態一覧 (まずここを見ること)
docs/verification/     検証記録 (ogma / rest / 投稿 / 書き込み / 関係サイクル)
docs/test-flow.md      全 API テストフロー
docs/resolve-open-items.md  未解決項目の解決記録
docs/traffic-capture-guide.md  Reqable HAR キャプチャ手順
```

## 開発

```sh
bun install
bun run typecheck   # tsc --noEmit
bun run test        # 単体テスト (フェイクトークンのみ、localhost のみ)
bun run build       # dist/ を生成
bun run lint        # Biome
```

## 全APIテストフロー (`test-all.ts`)

書き込み系を含む全 API を、作ったものを最後に必ず元に戻しながら
一通りテストする正式フロー。`bun test-all.ts` で実行する。
実行には `secrets.local.json` (または環境変数) が必要。

- 読み取りスイープ (ogma 14 メソッド + REST GET 群 + MediaUploadService +
  RealTimeStream) → 真っ黒テスト投稿の作成 →
  コメント・RealMoji プローブ・キャプション・可視性・オーディエンス・タグ・音楽の編集 →
  友達申請・メッセージ送信 → プロフィール変更 (画像は multipart 512x512) → 復元 (try/finally)。
- 復元内容：メッセージ取り消し、コメント削除、投稿削除、プロフィール復元
  (画像はバイト比較で確認)。復元できなかったものは終了時に明記し、exit code 2 になる。
- 環境変数：`TARGET_USERNAME` (既定 `nozomi_2011`)、`MESSAGE_FILE`
  (既定 `test-assets/message-to-nozomi.txt`)、`SKIP_MESSAGE=1` /
  `SKIP_PROFILE=1` / `SKIP_FRIEND=1`、`DRY_WRITES=1` (読み取りのみ)。
- 実行履歴：初回 2026-12-16 12:19–12:21 は **66 OK / 3 SKIP / 1 FAIL**
  (FAIL はプロフィール画像 PUT 400 のみ)。第2回 2026-12-16 12:33 は
  **73 OK、1 SKIP、0 FAIL、復元漏れなし** (`SKIP_FRIEND=1`)。詳細は
  [docs/test-flow.md](docs/test-flow.md) と
  `local/test-flow-run/<timestamp>/results.json`。
  手動バッチの記録は [docs/verification/write-tests.md](docs/verification/write-tests.md)。
  未解決項目の解決記録は [docs/resolve-open-items.md](docs/resolve-open-items.md)。

## 復元のルール (全テスト共通)

テストで作ったもの・変えたものは、最後に必ず元に戻す (try/finally)。
投稿・コメント・メッセージは削除/取り消し、プロフィールはバックアップ値に
復元 (画像はバイト比較で確認)。友達申請は送らないのが原則
(`test-all.ts` は関係サイクルを含まない。関係サイクルは専用スクリプト
ローカルの実行スクリプト (`test-relationships.ts` / `test-block-cycle.ts`) で、
開始状態への完全復元まで行う)。復元できなかったものがあれば終了時に
明記すること。テスト素材は真っ黒画像/動画のみ (実写真は使わない)。

## まだ必要なもの

1. **RealMoji の書き込み** — 友達の投稿への positive path を含め
   2026-12-16 12:50–12:57 に全経路で試行済みが失敗（ogma v2 / ogma v1
   unified は 2xx `{}` で何も残らない、REST POST は 404、PUT instant /
   PUT photo は 400）。2026-12-16 18:44 に WEBP 版も再試行：type 2 は
   `image/webp` を受け付ける（PUT 200）が、やはり何も残らない。画像形式は
   原因ではない。2026-12-16 21:43 にサイズ版も再試行（512x512 webp、
   1000x1000 webp、1080x1080 png、720x1280 webp）：全サイズでアップロードは
   PUT 200 だが保存されず、画像サイズも原因ではない。既知の書き込み経路は
   存在しない。静的調査 2026-12-17 01:22 で仮説 H1–H10 をランク付けし、
   2026-12-17 01:50 に H1/H2 のライブテストも実施済み。H1 の専用アップロード
   先は見つかった（`GET content/realmojis/upload-url?mimeType=image/webp`
   → 200、`Photos/<uid>/realmoji/<id>.webp` の署名 URL。PUT は全返却ヘッダー
   付きで、ファイルは 1024 バイト以上が必要 — 528 バイトの真っ黒 webp は
   `EntityTooSmall` で 400。1528 バイトのノイズ入り真っ黒 webp は PUT 200）
   が、ogma v2 / v1 どちらで送っても 2xx `{}` で保存されず、H1 は否定された。
   H2（保存済み instant RealMoji の参照 — v2・v1・絵文字のみ）も保存されず
   否定。**IPA 静的解析 2026-12-17 で H3（v2 create は死んだ RPC）が確定**
   — アプリの Swift コードは ogma RealMoji 書き込み RPC を一切呼ばず、
   書き込み経路は REST。さらに `postId` + `postUserId` がアプリの REST
   コード内のキーであることが判明 — 過去の PUT/GET 試行は両識別子を
   送っていなかった。2026-12-17 07:26 の T1–T5 ライブテストで両識別子入りでも
   GET/POST は 404、PUT/DELETE は 400 のままだったため、**REST RealMoji 面は
   サーバー側で死んでいることが確定**。残るのは T6 (実アプリのリクエストの
   Reqable HAR) のみだが、**T6 は保留中 (2026-12-17 07:40 ユーザー指示)**。
   なお `getRealMojiUploadUrl()` は `mimeType` 引数付きで上記の verified な形を実装済み。
2. **`ActivityService/MarkActivitiesAsSeen`** — proto にあり、未呼出。
3. **参照コピー (Lqm1/bereal-api) の `.git/` の削除判断** — フック付きの `.git`
   がローカルに残っている。参照コピー内では git / パッケージ管理
   コマンドを実行しないこと。削除はユーザーの判断待ち。
4. 電話番号 + SMS コード (実アカウントでの再ログイン時)。SMS の連打は
   ロックアウトの恐れがあるため、試行は間隔を空けること。

## 注意

- BeReal に公式 API はない。非公式クライアントは Arkose / 署名 / バージョン強制で壊れる歴史がある。
- `.session.json` (トークン) と `secrets.local.json` (Secret の値) は gitignore 済み。コミットしないこと。
- 旧クライアントの末路: BeFake・beunblurred は C&D で終了、StayReal は 2025-07 以来更新なし。
