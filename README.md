# スイムQ&A 成果物

## 主要ファイル

- `index.html`: 本番接続の有無を正直に出す公開用UI
- `app-live.js`: Firestore と匿名ログインで動く本体ロジック
- `firebase-config.js`: Firebase Web App 設定の差し込み場所
- `firebase-security-rules.example.txt`: Firestore Rules のたたき台
- `firebase-live-setup.md`: Firebase と Cloudflare Pages の実運用手順
- `admin-setup.md`: 管理者ログイン、非表示、BAN の設定手順
- `launch-checklist.md`: 公開前の確認項目
- `ai-draft-setup.md`: 「外部の相談にAI下書き回答」機能(任意)の設定・使い方

## いまの動作

- `firebase-config.js` がプレースホルダーのままなら、画面上部に未設定警告を出し、投稿・回答は停止します
- Firebase を設定すると、投稿・回答・共感・通報は Firestore の全国共通DBへ入ります
- `#admin` を付けて開くと、管理者ログイン画面を表示します
- 管理者は投稿非表示、スレッド非表示、投稿者UIDのBAN・BAN解除ができます
- 管理者は誤判定やテスト用の非表示を「再表示」できます。BAN解除とは別の操作です
- 公開側は `visible` の相談と投稿だけを取得し、審査中本文や親スレッドが非表示の子投稿は取得しません
- 回答・共感・通報は、対応するイベント記録とカウンター更新を同じ処理で行う前提です
- `bootstrapSeedOnEmpty` を `true` にすると、DBが空の時だけ初期スレッドを投入できます
- 管理画面に「外部の相談にAI下書き回答」という任意機能があります。問い合わせが少ない時期に、
  Threadsなどで見かけた相談を運営が貼り付けるとClaudeが回答の下書きを作りますが、
  公開は必ず内容を確認して手動で行います。詳しくは `ai-draft-setup.md`

## このフォルダの用途

- Cloudflare Pages にそのままアップロードする軽量版です
- 画像は `.webp` 化してあり、Instagram から来たスマホでも開きやすくしてあります

## 注意

- `bootstrapSeedOnEmpty` で入る初期スレッドは運営投入データです。実ユーザー投稿として見せる運用は避けてください
- `firebase-security-rules.example.txt` と `app-live.js` は同じ修正版を使ってください。Rules公開後はすぐにアプリも更新してください
- BANは Firebase 匿名認証の UID 単位です。端末やブラウザを変えられると完全防止ではありません
- Instagramで告知する前に、管理者ログイン、投稿非表示、BANの動作確認を済ませてください
