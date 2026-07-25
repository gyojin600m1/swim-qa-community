# スイムQ&A 本番接続手順

## 1. Firebase プロジェクトを作る

1. Firebase コンソールで新規プロジェクトを作成
2. Web アプリを追加
3. 表示された設定値を `firebase-config.js` に貼る

## 2. ログイン方式を有効にする

1. Firebase コンソール
2. Authentication
3. Sign-in method
4. `匿名` を有効化
5. `メール/パスワード` も有効化

匿名ログインは一般投稿用、メール/パスワードは管理者ログイン用です。
これをやらないと、画面上部が緑にならず投稿も管理もできません。

## 3. Firestore を作る

1. Firestore Database を作成
2. Native mode を選ぶ
3. リージョンを決める
4. `firebase-security-rules.example.txt` を Rules に貼る

## 3.5 検索用インデックスを作る（重要・アップロード前に）

公開側の一覧を「新しい順」で取得するため、複合インデックスが2つ必要です。
作らないまま新しいファイルをアップロードすると、一覧が読み込みエラーになります。

Firestore Database → インデックス → 複合 → 「インデックスを作成」で以下の2つ:

1. コレクションID `threads` / フィールド: `status` 昇順 + `updatedAtMs` 降順 / スコープ: コレクション
2. コレクションID `posts` / フィールド: `status` 昇順 + `createdAtMs` 昇順 / スコープ: コレクション

作成後、ステータスが「有効」になるまで数分待ちます。
作り忘れた場合も、開発者ツールのコンソールにエラーリンクが出るので、そこから1クリックで作れます。
（管理者の「要注意投稿の検索」用インデックスは、従来どおり初回エラー時のリンクから作成）

## 4. `firebase-config.js` を埋める

最低限ここを埋めます。

```js
window.SWIM_QA_FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  appId: "...",
  messagingSenderId: "...",
  storageBucket: "..."
};
```

## 5. 初期データは空で始める

- `bootstrapSeedOnEmpty: false` のままにします
- 注意: 現在のセキュリティルールでは `true` にしても初期スレッド一括投入は動きません
  （初期データの日付やカウンタがルールの条件に合わず、全部拒否されます）
- 相談例をどうしても置きたい場合は、Firebaseコンソールから手動で作り、
  「運営からのサンプルです」と分かる形にしてください

```js
window.SWIM_QA_OPTIONS = {
  appName: "swim-qa-live",
  reportThreshold: 3,   // ルール側の 3 と一致必須
  threadLimit: 30,      // ルール上限 120 以下
  postLimit: 80,        // ルール上限 200 以下
  bootstrapSeedOnEmpty: false,
  appCheckSiteKey: ""   // 手順11でreCAPTCHA v3のサイトキーを入れる
};
```

## 6. Cloudflare Pages に上げる

アップロードするのは `public-light/` フォルダです。今回の修正版では `_headers` も含めてください。

含まれていることを確認するファイル:

- `index.html`
- `app-live.js`
- `firebase-config.js`
- `_headers`
- `assets/`

重要:
- `firebase-security-rules.example.txt` の最新内容と、最新の `app-live.js` はセットです
- 回答・通報を対応するイベント記録と同時に検証するため、旧版アプリのままでは回答・通報が一時的に失敗します
- 実施順は「①検索用インデックス作成(手順3.5)が有効になるのを待つ」→「②Rulesを最新内容に貼って公開」→「③新しい `public-light/` をアップロード」→「④公開URLで投稿・回答・通報を確認」です。②と③は続けて行うこと

## 7. 公開後に必ずやる確認

1. 公開URLを開く
2. 画面上部のステータスが緑になる
3. 1件相談を投稿する
4. 別端末から同じ相談が見える
5. 1件回答する
6. 別端末で共感する
7. 通報を3回入れて公開側から本文が見えなくなることを確認する
8. 管理者でログインして、投稿非表示とBANができることを確認する

## 8. 管理者を作る

1. Firebase Authentication で管理用メール/パスワードのユーザーを作る
2. 作成されたユーザーの UID をコピーする
3. Firestore の `adminUsers` コレクションに、UID と同じIDのドキュメントを作る
4. ドキュメントには最低限 `role: "owner"` を入れる
5. 公開URLの末尾に `#admin` を付けて開く
6. 管理者メール/パスワードでログインする

管理画面URL:

```text
https://公開URL/#admin
```

管理画面でできること:

- スレッド非表示
- 投稿単位の非表示
- スレッド・投稿の再表示
- 投稿者UIDのBAN
- 投稿者UIDのBAN解除

注意:

- BANは Firebase 匿名認証の UID 単位です
- 端末やブラウザを変えられると完全防止ではありません
- それでも同じ端末からの連投・荒らし対策として必須です

## 9. 最初の運用方針

- 通報を見る人を決める
- 問い合わせ先メールを決める
- 個人特定、誹謗中傷、DM誘導の削除基準を先に決める
- Instagram で広げる前に、自分で数日監視する

## 10. 無料枠の考え方

- 立ち上げ初期の小規模運用なら無料枠で始めやすい構成です
- ただし、投稿数と閲覧数が増えると読み書き回数はすぐ増えるので、Firebase コンソールの使用量監視は必須です
- 目安: 今の設定(一覧120件+投稿200件)だと、1日およそ150人の訪問で無料枠の読み取り上限(5万回/日)に達します
- 人が増えてきたら `threadLimit` を30程度に下げる(ルール側の120はそのままでOK。ルールは「120以下」の意味なので)

## 11. App Check（ロボット対策）を有効にする — Instagram告知の前に

機械的な大量投稿スパムを防ぐ機能です。無料で使えます。

1. https://www.google.com/recaptcha/admin/create を開く（Googleアカウントでログイン）
2. reCAPTCHA v3 を選び、ドメインに公開URLのドメイン
   （例: patient-mud-0b11.swim-qa-japan.workers.dev）を登録
3. 「サイトキー」と「シークレットキー」が発行される
4. Firebase コンソール → App Check → アプリ → 対象のWebアプリ → reCAPTCHA v3 を選び、
   シークレットキーを登録
5. `firebase-config.js` の `appCheckSiteKey: ""` にサイトキーを貼ってアップロード
6. 数日待って、App Check の指標で「確認済み」リクエストが大半になっているのを確認する
7. 最後に App Check → API → Cloud Firestore の「強制」をONにする

注意:
- 手順7の「強制」を先にONにすると全員がサイトを使えなくなります。必ず 5 → 6 → 7 の順で
- 強制ON後に不具合が出たら、まず「強制」をOFFに戻せば元通り動きます
