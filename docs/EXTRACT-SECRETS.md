# Secret の入手方法 (docs-only モデル)

このライブラリは Secret の値を同梱しない。使う人が自分の IPA から
自分で抜いて、自分の `secrets.local.json` に入れる。このドキュメントは
その手順を端から端まで書いたもの。値そのものはここには書かない。

必要なのはログイン用の 3 件だけ (`clientSecret`・`firebaseKey`・
`hmacKeyHex`)。残りの 31 件は任意 (SDK キー類は参照用で、ライブラリは
それらを呼ばない)。全 34 件のフィールド名は `BeRealSecrets` 型
(`src/auth/secrets.ts`) と `secrets.example.json` を参照。

## 0. 全体像

```
App Store の BeReal (暗号化 IPA)
  → 復号 (このドキュメント §1: iPad での方法)
  → 脱難読化 (§2: 既存スクリプトで 34 件を回収)
  → secrets.local.json に入れる (§3)
  → 動作確認 (§4: トークン更新 + getMe)
```

すでに復号済みの 4.146.0 IPA が手元にある場合 (§1 は不要)、§2 から
始められる。BeReal が更新されて値が変わった場合だけ、§1〜§2 を
新しいバージョンでやり直す。

## 1. iPad で IPA を入手・復号する (iPadn)

### 使うもの: iPadn

**iPadn** ([mengangs/ipadn](https://github.com/mengangs/ipadn), Swift, GPL-2.0) は、iPhone / iPad 上で動く App Store IPA ダウンローダー兼インストーラー。自分の Apple ID で購入済みのアプリを検索・ダウンロードでき、旧バージョンや配信終了したアプリにも対応する。ダウンロードした IPA の FairPlay 復号にも対応し、アプリ内に「Decrypted」状態と「Decryption History」(復号記録) がある。

- 対応: iOS / iPadOS 16 以降
- 公開リポジトリは v2.3.5 でアーカイブ済み。v2.3.6 以降のビルドとソースは Afdian と Telegram (`@ipadn_official` / `@ipadn_bot`) 経由
- 入手は公式チャネルのみ。**`ipadn.cn` は作者と無関係の偽サイト**で、ここから落としたものに Apple ID を入れてはいけない (作者の警告文による)

### 手順

1. 公式リリースから iPadn の未署名 IPA (`iPadn-<version>-unsigned.ipa`) を落とし、SHA-256 を確認する。
2. AltStore / SideStore / Feather などの署名ツールで自分の証明書で署名してインストールする。
3. iPadn を開き、自分の Apple ID でサインインする (2FA あり)。
4. BeReal を検索し、バージョンを選んでダウンロードする。旧バージョンも選べる。
5. ダウンロードした IPA を iPadn 内で復号する (「Decrypted」状態になる)。復号済み IPA を Wi-Fi 転送や Files 経由でコンピュータに移す。

出典: [iPadn README (英語)](https://github.com/mengangs/ipadn/blob/main/README_EN.md) および v2.3.5 の更新内容 (FairPlay 関連の修正、Decrypted / Decryption History)。

### 前提知識 (正直な話)

App Store から配られるアプリは FairPlay DRM で暗号化されている。
暗号化されたバイナリは、実行時にデバイス上でだけ復号される。
iPadn はダウンロードと復号をデバイス上で行う。素の iPad でも
iPadn 自体はサイドロードで動くが、署名には自分の Apple ID と
署名ツールが要る。

### 代替ルート: TrollDecrypt + TrollStore (脱獄不要)

条件: **iOS / iPadOS 14.0〜17.0** のデバイス。17.0.1 以降は
TrollStore 自体が未対応のため、このルートは使えない。

1. TrollStore をインストールする (対応ファームウェアであること)。
2. TrollDecrypt (`.tipa`) を TrollStore 経由でインストールする。
   入手元は Havoc リポジトリ、または開発者の GitHub リポジトリ
   (`donato-fiore/TrollDecrypt`, 最新版 1.2.4)。
   AltStore / Sideloadly / Scarlet / Esign では動かない
   (TrollStore の権限が必要なため)。
3. 設定 → プライバシーとセキュリティ → デベロッパモードをオンにして
   再起動する。
4. TrollDecrypt を開き、インストール済みアプリ一覧から BeReal を選んで
   復号する。出力は復号済み IPA になる。
5. 出来上がった IPA を Files / AirDrop などでコンピュータに移す。

出典: TrollStore の対応範囲と TrollDecrypt の手順は
[pcnmobile.com の解説](https://pcnmobile.com/trolldecrypt-for-trollstore-what-it-does-how-to-use-it-and-whether-it-still-works-in-2026/)
および [MobHunt の iOS 復号ドキュメント](https://github.com/ivrodriguezca/mobhunt/blob/HEAD/docs/ios-decryption.md)
による。TrollDecrypt は TrollStore なしでは動かないこと、17.0.1 以降
は非対応であることも同出典による。

### 代替ルート: 脱獄 + frida-ios-dump / bagbak / CrackerXI+

条件: 脱獄済みのデバイス。脱獄ツールは iOS バージョンとチップで
変わる (palera1n、Dopamine、checkra1n、unc0ver など)。

1. デバイスを脱獄し、OpenSSH と frida-server を入れて起動する。
2. ホスト (PC/Mac) に `frida-tools` と `frida-ios-dump` を入れる。
3. 実行する:
   ```sh
   python3 dump.py -H <デバイスの IP> -u mobile -P <パスワード> AlexisBarreyat.BeReal
   ```
   または `bagbak AlexisBarreyat.BeReal` (arm64・拡張機能に強い後継)。
   オンデバイス GUI なら CrackerXI+ でもよい。
4. 出来上がった復号済み IPA をホストに移す。

出典: [bakerst221b の iOS チートシート](https://bakerst221b.com/docs/attacks/applications/mobile/ios-btfm-rtfm/)、
[HaiND の Lesson 12.3](https://haind03.github.io/posts/re-12-3-reversing-ios-app-from-ipa-file/)、
[kostia.dev の攻撃チェーン解説](https://kostia.dev/post/ios-app-reverse-engineering-attack-chain)。
Clutch (2.0.4, 2016 年で停止) は新しい iOS では動かないことが多く、
現行の方法ではない。

### 1.4 できない場合

- **iPadn が使えない場合**: 上の TrollStore / 脱獄ルートか、すでにある
  復号済み IPA を使う。BeReal が Secret をローテーションしない限り、新しいバー
  ジョンの IPA は要らない (2026-12-16 時点でログイン関連の値は
  2025-05 と同一と検証済み)。
- **Apple Configurator / ipatool などで IPA をダウンロードしても、
  それは暗号化されたまま**の IPA なので、復号ステップは別途要る。
  iPadn はダウンロードと復号を同じアプリで行うのが利点。

### 1.5 復号できたかの確認

```sh
unzip BeReal_*.ipa -d extracted
otool -l extracted/Payload/BeReal.app/BeReal | grep -A4 LC_ENCRYPTION_INFO
# cryptid 0 なら復号済み。cryptid 1 ならまだ暗号化されている。
```

## 2. 脱難読化して 34 件を回収する

復号済み IPA が手元にあれば、値の回収は既存スクリプトで行う。
方法の詳細 (繰り返し XOR、44 バイト salt、タグ→秘密の対応表) は
`脱難読化の記録（ローカルのみ）` にある。

### 2.1 手順

```sh
# 1. IPA を展開し、Config フレームワークを確認する
unzip BeReal_4.146.0_decrypted.ipa -d extracted
ls extracted/Payload/BeReal.app/Frameworks/ | grep -i config

# 2. 脱難読化スクリプトを実行する (venv は .venv-deobf を使用)
#    ローカルの脱難読化スクリプト置き場で実行する。
#    入力: Config フレームワークの Mach-O バイナリ
#    出力: 復号済みプレーンテキスト一覧 (33 エントリ E00..E32)
python3 decrypt_all.py

# 3. 対応表で検証する (タグ→秘密の割り当てを確認)
python3 verify_mapping.py
```

スクリプトは値を画面に表示しない (形状だけを出す)。出力される
プレーンテキスト一覧自体は値を含むため、**コミット・配布・貼り付けを
しないこと**。ローカルの調査記録内に置き、配布用 zip には含めない。

### 2.2 仕組み (要点のみ)

- `Secrets` enum の 33 エントリは `__data` に XOR 暗号化されて入っている。
- salt は実行時に 3 つの ObjC クラス名から作られる 44 バイト文字列。
  `String(describing: NSObject) + String(describing: NSString) +
  String(describing: NSURLAuthenticationChallenge)`。
- 平文 = salt を繰り返して XOR するだけ。詳細と対応表は
  `DEOBFUSCATION.md` を参照。
- 34 件目は salt そのもの (保存エントリではなく実行時計算)。
- HMAC 鍵 (`berealSignatureHeaderSeed`) の平文は ASCII 文字列で、
  ライブラリが使うのはその hex エンコード。変換は:
  ```sh
  python3 -c "import sys; print(sys.argv[1].encode().hex())" "<seed の平文>"
  ```

### 2.3 `secrets.local.json` を作る

```sh
# テンプレートをコピーし、生成スクリプトで値を入れる
cp secrets.example.json secrets.local.json
python3 scripts/generate-local-secrets.py <プレーンテキスト一覧のパス>
# → "wrote secrets.local.json with 34 fields (values not shown)"
```

生成スクリプトはプレーンテキスト一覧 (E00..E32 の順) を
`BeRealSecrets` のフィールド名に割り当て、HMAC 鍵は hex に変換して
`secrets.local.json` を書く。値は画面に出さない。
`secrets.local.json` は gitignore 済み (`*.local.json`) で、
**絶対にコミットしないこと**。

## 3. ライブラリに値を渡す (3 通り)

優先順位: コンストラクタ > ローカルファイル > 環境変数。

```ts
// A. ローカルファイル (スクリプト・例で使う方法)
import { BeRealClient, loadLocalSecrets } from "@nezumi0627/open-bereal";
const secrets = await loadLocalSecrets(); // ./secrets.local.json を読む
const client = new BeRealClient({ secrets });
```

```ts
// B. コンストラクタに直接渡す (npm 利用者向け)
const client = new BeRealClient({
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

全 34 件の環境変数名は `src/auth/secrets.ts` の `ENV_NAMES` を参照。
ファイル読み込みは `loadSecretsFile(path)`、環境変数のみは
`loadSecretsFromEnv()`、3 者マージは `resolveSecrets(input, file, env)`。

## 4. 動作確認

```sh
# トークン更新 (client_secret) + getMe (HMAC 署名) を試す
bun scripts/verify-secrets-refactor.ts
# 成功例:
#   secrets loaded: fields present = 3 / 3
#   saved session restored: yes
#   refresh OK: new access token expires at ...
#   getMe OK: username = ...
```

セッションがない場合は先に `bun examples/login.ts` でログインする
(SMS が要る。連打はロックアウトの恐れがあるため間隔を空けること)。

よくある失敗:

- `Missing BeReal secrets for production login: clientSecret, ...` —
  値が足りない。`secrets.local.json` の中身とファイル名・置き場所を確認。
- `HMAC signing key is missing` — `hmacKeyHex` がない。hex 変換済みの
  値を入れているか確認 (ASCII のまま入れると署名が合わない)。
- Firebase 交換で 403 — `X-Ios-Bundle-Identifier` ヘッダーはライブラリが
  送る。キーが間違っているか、サンドボックスと本番を取り違えていないか確認。
- `/token` で 400 — 生のカスタムトークンではなく Firebase **ID トークン**
  を送ること (ライブラリはその順序で実装済み)。

## 5. 守ること

- `secrets.local.json` と `.session.json` は**絶対にコミットしない**。
  どちらも gitignore 済み。配布用 zip にも含めない。
- 値を Issue・チャット・ログ・スクリーンショットに貼らない。
  検証は「件数」「長さ」「先頭数文字の形式」で行い、値そのものは出さない。
- ローカルの調査記録には復号済み IPA とプレーンテキスト一覧
  (値を含む) が残っている。研究用の証拠として置いてあるもので、
  公開物ではない。GitHub に上げる前に `research/` を含めていないか確認する。
- 値が漏れたと思ったら、その値自体はローテーションできない (公式アプリの
  共通定数のため)。漏れた経路 (リポジトリ・zip・スクショ) を止め、
  以後はこのドキュメントの手順で扱うこと。
