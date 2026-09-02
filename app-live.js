(() => {
  "use strict";

  const categories = ["すべて", "移籍・進路", "クラブ選び", "コーチ・指導", "スランプ", "親同士", "現役選手", "指導者", "その他"];
  const postCategories = categories.filter((category) => category !== "すべて");
  // 強ブロック語: 含まれていたら投稿できない。本人にその場で訂正をお願いする。
  // (攻撃・脅し / 個人特定 / 連絡先交換 に限定し、普通の相談は止めない)
  const blockWords = [
    "死ね", "消えろ", "殺す", "殺せ", "ぶっ殺", "晒", "犯人",
    "実名", "本名", "フルネーム", "住所", "電話番号", "メアド", "メールアドレス",
    "LINE教え", "LINE交換", "ライン教え", "ライン交換",
    "インスタ教え", "インスタ交換", "DM教え", "DM交換"
  ];
  // 電話番号・メールアドレスらしき並びは、語に関係なくブロック
  const blockPatterns = [
    { re: /0\d{9,10}(?!\d)/, label: "電話番号とみられる数字" },
    { re: /0\d{1,4}[-‐ー－]\d{1,4}[-‐ー－]\d{3,4}/, label: "電話番号とみられる数字" },
    { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, label: "メールアドレスとみられる文字列" }
  ];
  // やわらか警告語: 投稿はできるが「個人攻撃・特定にならないか」の見直しを促す
  const softWords = [
    "イトマン", "コナミ", "JSS", "ルネサンス", "セントラル",
    "LINE", "インスタ", "DM",
    "バカ", "馬鹿", "アホ", "クズ", "無能", "キモい", "きもい", "ウザ", "うざ",
    "パワハラ", "セクハラ", "虐待"
  ];
  const promoText = "水泳クラブの移籍、コーチの指導、親同士の付き合い。誰にも言えずに抱え込んでいる悩みを、匿名で相談できる場所を作りました。プロフィール欄のリンクから見られます。#水泳 #スイミング #ジュニアスイマー #匿名相談";
  const storyAssets = Array.isArray(window.SWIM_QA_STORY_ASSETS) && window.SWIM_QA_STORY_ASSETS.length
    ? window.SWIM_QA_STORY_ASSETS
    : [
        ["story-1.webp", "告知メイン"],
        ["story-2.webp", "保護者向け"],
        ["story-3.webp", "選手・コーチ向け"],
        ["story-4.webp", "安全設計"],
        ["story-5.webp", "プロフィール誘導"]
      ];
  const reportThreshold = Math.max(2, Number(window.SWIM_QA_OPTIONS?.reportThreshold || 3));
  const threadLimit = Math.max(10, Number(window.SWIM_QA_OPTIONS?.threadLimit || 30));
  const postLimit = Math.max(20, Number(window.SWIM_QA_OPTIONS?.postLimit || 80));
  const bootstrapSeedOnEmpty = Boolean(window.SWIM_QA_OPTIONS?.bootstrapSeedOnEmpty);
  const firebaseAppName = window.SWIM_QA_OPTIONS?.appName || "swim-qa-live";

  // 「外部の相談にAI下書き回答」機能(管理画面限定)。
  // Threadsなどからの相談は運営が手作業で貼り付ける前提で、AIは回答の下書きだけを作る。
  // 公開はこの機能でも他の投稿と同じ経路(threads/posts)を通り、同じFirestoreルールで検証される。
  const draftAskerStances = ["保護者", "現役選手", "元選手", "指導者", "その他"];
  const draftAnswerStances = ["運営", "保護者", "現役選手", "元選手", "指導者", "その他"];
  const draftModels = [
    { value: "claude-sonnet-5", label: "Claude Sonnet 5(高品質・おすすめ)" },
    { value: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5(高速・低コスト)" }
  ];
  const draftKeyStorageKey = "swimQaAdminClaudeKey";
  const draftSystemPrompt = [
    "あなたは「スイムQ&A」という、日本のジュニア競泳の選手・保護者・指導者向け匿名相談コミュニティの運営者を手伝うアシスタントです。",
    "運営者が他のSNSで見かけた相談文を貼り付けたときに、その相談への回答の下書きを1つ作成してください。",
    "この下書きは運営者が読んで手直しできるものであり、あなたの出力がそのまま確認なしに公開されることはありません。",
    "必ず守ること:",
    "・出力は回答本文のみ。前置き、見出し、「以下が回答です」等は書かない",
    "・日本語で150〜320文字程度。長くしすぎない",
    "・まず相談者の気持ちを受け止め、否定や説教から入らない",
    "・医療、診断、法律、退部や移籍の可否についての断定的な助言はしない。「〜かもしれません」「〜という方法もあります」のように言い切らない表現を使う",
    "・実在するクラブ名、地域名、個人名、SNSアカウント名は書かない。相談文にそれらが含まれていても、回答では固有名詞をぼかす",
    "・上から目線や説教にならないよう、対等な立場から書く",
    "・深刻な暴力、虐待、自傷、いじめが疑われる内容では、気持ちを受け止めた上で、コーチや保護者以外の相談窓口(学校や自治体の窓口など)に触れる一文を添える"
  ].join("\n");

  const seedThreads = [
    {
      category: "移籍・進路",
      title: "選手コースを移籍したい。前のクラブとの関係が不安です",
      author: "匿名保護者",
      stance: "保護者",
      createdAt: "2026-07-09 08:12",
      views: 184,
      posts: [
        {
          author: "匿名保護者",
          stance: "保護者",
          body: "小学生の子どもが選手コースにいます。今のクラブで伸び悩み、別の環境も考えています。ただ、大会で顔を合わせることも多く、移籍後の空気が不安です。経験した方は、どんな伝え方をしましたか？",
          createdAt: "2026-07-09 08:12",
          likeCount: 19,
          reportCount: 0,
          isQuestion: true
        },
        {
          author: "移籍経験あり",
          stance: "保護者",
          body: "わが家は理由を責める形にしないようにしました。送迎、学校生活、本人の目標の変化など、相手を否定しない言い方にすると後を引きにくかったです。子ども本人には、前のクラブへの感謝を言葉にすることも伝えました。",
          createdAt: "2026-07-09 09:03",
          likeCount: 31,
          reportCount: 0,
          isQuestion: false
        }
      ]
    },
    {
      category: "コーチ・指導",
      title: "厳しい指導と怖い指導の境目がわかりません",
      author: "匿名ママ",
      stance: "保護者",
      createdAt: "2026-07-08 21:48",
      views: 276,
      posts: [
        {
          author: "匿名ママ",
          stance: "保護者",
          body: "子どもは速くなりたいと言っています。でも練習後に表情が暗くなる日が増えました。厳しい練習は必要だと思いますが、家庭でどう受け止めればいいのか悩んでいます。",
          createdAt: "2026-07-08 21:48",
          likeCount: 27,
          reportCount: 0,
          isQuestion: true
        },
        {
          author: "元選手",
          stance: "元選手",
          body: "厳しさそのものより、説明とフォローがあるかを見ていました。何のための注意なのか、練習後に次の行動が見えるか。そこがあると選手側も受け止めやすいです。",
          createdAt: "2026-07-08 22:11",
          likeCount: 40,
          reportCount: 0,
          isQuestion: false
        }
      ]
    },
    {
      category: "スランプ",
      title: "中学生になってからベストが出ず、練習に行くのがつらい",
      author: "匿名選手",
      stance: "現役選手",
      createdAt: "2026-07-08 18:20",
      views: 331,
      posts: [
        {
          author: "匿名選手",
          stance: "現役選手",
          body: "周りはベストを出しているのに、自分だけ止まっています。泳ぐのは好きだったはずなのに、最近はレース前が怖いです。同じ経験をした人はいますか？",
          createdAt: "2026-07-08 18:20",
          likeCount: 36,
          reportCount: 0,
          isQuestion: true
        },
        {
          author: "大学生OB",
          stance: "元選手",
          body: "あります。成長期で泳ぎの感覚が変わる時期は、本当に別人みたいになります。タイムだけを見続けると苦しいので、1つだけ技術テーマを決める期間にすると戻りやすかったです。",
          createdAt: "2026-07-08 19:02",
          likeCount: 52,
          reportCount: 0,
          isQuestion: false
        }
      ]
    },
    {
      category: "親同士",
      title: "保護者グループの距離感がしんどいです",
      author: "匿名パパ",
      stance: "保護者",
      createdAt: "2026-07-07 20:05",
      views: 228,
      posts: [
        {
          author: "匿名パパ",
          stance: "保護者",
          body: "送迎や大会で顔を合わせる保護者同士の空気に疲れています。情報は欲しいけれど、距離が近すぎるのもつらいです。うまく線引きする方法はありますか？",
          createdAt: "2026-07-07 20:05",
          likeCount: 24,
          reportCount: 0,
          isQuestion: true
        }
      ]
    },
    {
      category: "指導者",
      title: "コーチ側から見た、保護者との信頼関係の作り方",
      author: "匿名コーチ",
      stance: "指導者",
      createdAt: "2026-07-07 16:40",
      views: 198,
      posts: [
        {
          author: "匿名コーチ",
          stance: "指導者",
          body: "選手に必要な厳しさと、保護者に伝えるべき説明のバランスに悩みます。保護者側から見て、信頼できるコーチの共通点があれば知りたいです。",
          createdAt: "2026-07-07 16:40",
          likeCount: 22,
          reportCount: 0,
          isQuestion: true
        }
      ]
    }
  ];

  const state = {
    threads: [],
    posts: [],
    postsLoading: false,
    activeCategory: "すべて",
    activeThreadId: null,
    firebaseConfigured: false,
    firebaseReady: false,
    threadsLoaded: false,
    authReady: false,
    authUid: null,
    authEmail: "",
    adminChecking: false,
    isAdmin: false,
    banned: false,
    bannedUserIds: new Set(),
    threadsUnsub: null,
    postsUnsub: null,
    postsThreadId: null,
    likedKeys: new Set(),
    reportedKeys: new Set(),
    actionLocks: new Set(),
    seedAttempted: false,
    adminScan: {
      loaded: false,
      loading: false,
      error: "",
      posts: []
    },
    draftGenerating: false
  };

  let db = null;
  let auth = null;
  let draftDom = null;
  let authGeneration = 0;
  // アプリ内ブラウザ等で購読がそもそも始まらない事故を検知するための初回読み込み監視。
  // 一覧が「0件」のまま固まって見えると相談者数がゼロだと誤解されるため、時間がかかったらエラー表示に切り替える。
  let initialLoadTimer = null;
  let initialLoadSettled = false;

  // 一覧・投稿の購読が一時的な通信エラーで切れたときの自動再接続用。
  // 以前はエラー時にログイン状態ごと破棄していたため、管理者が「未ログイン」に見える事故が起きていた。
  const streamRetries = { threads: 0, posts: 0 };
  const retryTimers = { threads: null, posts: null };

  const dom = {
    shell: document.getElementById("app-shell"),
    statusBar: document.getElementById("status-bar"),
    threadList: document.getElementById("thread-list"),
    threadCount: document.getElementById("thread-count"),
    chips: document.getElementById("category-chips"),
    search: document.getElementById("search-input"),
    emptyDetail: document.getElementById("empty-detail"),
    activeDetail: document.getElementById("active-detail"),
    activeCategory: document.getElementById("active-category"),
    activeDate: document.getElementById("active-date"),
    activeTitle: document.getElementById("active-title"),
    posts: document.getElementById("posts"),
    replyForm: document.getElementById("reply-form"),
    replyRisk: document.getElementById("reply-risk"),
    askForm: document.getElementById("ask-form"),
    askRisk: document.getElementById("ask-risk"),
    modal: document.getElementById("ask-modal"),
    modalForm: document.getElementById("modal-ask-form"),
    modalRisk: document.getElementById("modal-risk"),
    adminGate: document.getElementById("admin-gate"),
    adminPanel: document.getElementById("admin-panel"),
    adminLoginForm: document.getElementById("admin-login-form"),
    adminEmail: document.getElementById("admin-email"),
    adminPassword: document.getElementById("admin-password"),
    adminAuthState: document.getElementById("admin-auth-state"),
    adminLogout: document.getElementById("admin-logout"),
    adminThreadCount: document.getElementById("admin-thread-count"),
    adminThreadList: document.getElementById("admin-thread-list"),
    adminScanLoad: document.getElementById("admin-scan-load"),
    adminScanFilter: document.getElementById("admin-scan-filter"),
    adminScanSearch: document.getElementById("admin-scan-search"),
    adminScanState: document.getElementById("admin-scan-state"),
    adminScanList: document.getElementById("admin-scan-list"),
    adminDraftKeyStatus: document.getElementById("admin-draft-key-status"),
    adminDraftPanel: document.getElementById("admin-draft-panel"),
    toast: document.getElementById("toast"),
    storyGrid: document.getElementById("story-grid"),
    openAskButtons: Array.from(document.querySelectorAll("[data-open-ask]")),
    inAppBanner: document.getElementById("inapp-browser-banner"),
    inAppCopyLink: document.getElementById("inapp-copy-link")
  };

  init();

  function init() {
    // 後続の処理でエラーが起きても案内バナーだけは出るよう、真っ先に実行する
    warnIfInAppBrowser();
    renderCategoryControls();
    renderSelectOptions();
    renderStories();
    renderThreads();
    renderDetail();
    bindEvents();
    setPostingState(false);
    renderAdminState();
    syncHashRoute();
    void connectFirebase();
  }

  // Instagram/Facebookのアプリ内ブラウザはIndexedDBやWebSocket系の接続を制限することがあり、
  // Firestoreのリアルタイム購読が始まらず一覧が0件のまま固まって見える事故が起きる。
  // 通常ブラウザで開き直すよう案内するだけでも回避できるため、UA文字列で検知して案内する。
  function warnIfInAppBrowser() {
    if (!dom.inAppBanner) return;
    const ua = navigator.userAgent || "";
    const isInApp = /Instagram|FBAN|FBAV|Line\//i.test(ua);
    if (!isInApp) return;
    dom.inAppBanner.style.display = "flex";
  }

  function bindEvents() {
    dom.search.addEventListener("input", renderThreads);
    document.getElementById("back-to-list").addEventListener("click", () => {
      dom.shell.classList.remove("detail-open");
    });

    dom.openAskButtons.forEach((button) => {
      button.addEventListener("click", () => {
        if (!canPost()) {
          showToast("Firebase接続後に投稿できます");
          return;
        }
        openAskModal();
      });
    });

    document.querySelectorAll("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", closeAskModal);
    });

    dom.modal.addEventListener("click", (event) => {
      if (event.target === dom.modal) closeAskModal();
    });

    document.querySelectorAll("[data-tab], [data-tab-jump]").forEach((button) => {
      button.addEventListener("click", () => setTab(button.dataset.tab || button.dataset.tabJump));
    });
    window.addEventListener("hashchange", syncHashRoute);

    ["ask-content", "reply-content", "modal-content", "ask-title", "modal-title-input"].forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;
      input.addEventListener("input", () => updateRiskFor(input));
    });

    dom.replyForm.addEventListener("submit", handleReplySubmit);
    dom.adminLoginForm?.addEventListener("submit", (event) => {
      void handleAdminLogin(event);
    });
    dom.adminLogout?.addEventListener("click", () => {
      void handleAdminLogout();
    });
    dom.adminScanLoad?.addEventListener("click", () => {
      void handleAdminScanLoad();
    });
    dom.adminScanFilter?.addEventListener("change", renderAdminScan);
    dom.adminScanSearch?.addEventListener("input", renderAdminScan);
    dom.askForm.addEventListener("submit", (event) => {
      void handleAskSubmit(event, {
        category: document.getElementById("ask-category"),
        title: document.getElementById("ask-title"),
        body: document.getElementById("ask-content"),
        name: document.getElementById("ask-name"),
        stance: document.getElementById("ask-stance"),
        risk: dom.askRisk,
        after: () => setTab("read")
      });
    });
    dom.modalForm.addEventListener("submit", (event) => {
      void handleAskSubmit(event, {
        category: document.getElementById("modal-category"),
        title: document.getElementById("modal-title-input"),
        body: document.getElementById("modal-content"),
        name: null,
        stance: null,
        risk: dom.modalRisk,
        after: closeAskModal
      });
    });

    document.getElementById("copy-promo").addEventListener("click", async () => {
      await copyText(promoText);
      showToast("紹介文をコピーしました");
    });

    dom.inAppCopyLink?.addEventListener("click", async () => {
      await copyText(window.location.href);
      showToast("リンクをコピーしました。ブラウザアプリに貼り付けて開いてください");
    });
  }

  async function connectFirebase() {
    const config = getFirebaseConfig();
    if (!config) {
      setStatus("warn", "Firebase未設定です。全国共通DBへつながっていないため、投稿と回答は停止中です。");
      return;
    }

    if (!window.firebase || !firebase.initializeApp) {
      setStatus("error", "Firebase SDKの読み込みに失敗しました。通信環境を確認してください。");
      return;
    }

    try {
      const existingApp = (firebase.apps || []).find((item) => item.name === firebaseAppName);
      const app = existingApp || firebase.initializeApp(config, firebaseAppName);
      const appCheckSiteKey = String(window.SWIM_QA_OPTIONS?.appCheckSiteKey || "").trim();
      if (!existingApp && appCheckSiteKey && firebase.appCheck) {
        firebase.appCheck(app).activate(appCheckSiteKey, true);
      }
      db = firebase.firestore(app);
      auth = firebase.auth(app);
      state.firebaseConfigured = true;
      state.firebaseReady = true;
      setStatus("warn", "全国共通DBへ接続しています...");
      subscribeThreads();
      clearTimeout(initialLoadTimer);
      initialLoadTimer = setTimeout(() => {
        if (initialLoadSettled) return;
        setStatus("error", "相談の読み込みに時間がかかっています。Instagram等のアプリ内ブラウザの場合は、右上の「…」または「⋮」メニューから外部ブラウザで開き直してください。改善しない場合は再読み込みをお試しください。");
      }, 7000);

      auth.onAuthStateChanged((user) => {
        void handleAuthState(user);
      });
      if (!auth.currentUser) await auth.signInAnonymously();
      if (bootstrapSeedOnEmpty) {
        await maybeBootstrapSeedIfEmpty();
      }
    } catch (error) {
      handleConnectionError(error, "Firebase接続に失敗しました。Authの匿名ログイン、Firestore、設定値を確認してください。");
    }
  }

  function subscribeThreads() {
    if (!db) return;
    state.threadsUnsub?.();
    let query = db.collection("threads");
    query = state.isAdmin
      ? query.orderBy("updatedAtMs", "desc")
      : query.where("status", "==", "visible");

    state.threadsUnsub = query.limit(threadLimit)
      .onSnapshot((snapshot) => {
        if (!initialLoadSettled) {
          initialLoadSettled = true;
          clearTimeout(initialLoadTimer);
        }
        state.threadsLoaded = true;
        if (streamRetries.threads > 0) {
          streamRetries.threads = 0;
          if (state.authReady) setStatusConnected();
        }
        state.threads = snapshot.docs
          .map((doc) => normalizeThread(doc))
          .sort((a, b) => Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0));
        const selectableThreads = state.threads.filter((thread) => state.isAdmin || thread.status !== "hidden");

        if (!state.activeThreadId || !selectableThreads.some((thread) => thread.id === state.activeThreadId)) {
          state.activeThreadId = selectableThreads[0]?.id || null;
        }

        renderThreads();
        renderAdminThreads();
        syncPostsSubscription();
        renderDetail();
      }, (error) => {
        console.error(error);
        // 一時的な通信エラーではログイン状態を消さず、自動で再接続を試す
        if (isRetryableStreamError(error) && scheduleStreamRetry("threads", subscribeThreads)) {
          setStatus("warn", "通信が不安定なため、スレッド一覧を自動で再接続しています...(ログイン状態は保持されています)");
          return;
        }
        setStatus("error", indexAwareErrorMessage(error, "スレッド一覧の取得に失敗しました。Firestore Rules と有効化状態を確認してください。"));
        state.threadsLoaded = true;
        renderThreads();
      });
  }

  function syncPostsSubscription() {
    if (!state.activeThreadId) {
      state.postsUnsub?.();
      state.postsUnsub = null;
      state.postsThreadId = null;
      state.posts = [];
      state.postsLoading = false;
      return;
    }
    if (state.postsThreadId === state.activeThreadId) return;
    subscribePosts(state.activeThreadId);
  }

  function subscribePosts(threadId) {
    if (!db) return;
    state.postsUnsub?.();
    state.postsThreadId = threadId;
    state.postsLoading = true;
    renderDetail();

    let query = db.collection("threads")
      .doc(threadId)
      .collection("posts");
    query = state.isAdmin
      ? query.orderBy("createdAtMs", "asc")
      : query.where("status", "==", "visible");

    state.postsUnsub = query.limit(postLimit)
      .onSnapshot((snapshot) => {
        if (streamRetries.posts > 0) {
          streamRetries.posts = 0;
          if (state.authReady) setStatusConnected();
        }
        state.postsLoading = false;
        state.posts = snapshot.docs
          .map((doc) => normalizePost(doc))
          .sort((a, b) => Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0));
        renderDetail();
      }, (error) => {
        state.postsLoading = false;
        console.error(error);
        // 一時的な通信エラーではログイン状態を消さず、自動で再接続を試す
        if (isRetryableStreamError(error) && scheduleStreamRetry("posts", () => {
          if (state.activeThreadId) subscribePosts(state.activeThreadId);
        })) {
          setStatus("warn", "通信が不安定なため、投稿本文を自動で再接続しています...(ログイン状態は保持されています)");
          renderDetail();
          return;
        }
        setStatus("error", indexAwareErrorMessage(error, "投稿本文の取得に失敗しました。Firestore Rules を確認してください。"));
        renderDetail();
      });
  }

  function renderCategoryControls() {
    dom.chips.replaceChildren();
    categories.forEach((category) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `chip${category === state.activeCategory ? " active" : ""}`;
      button.textContent = category;
      button.addEventListener("click", () => {
        state.activeCategory = category;
        renderCategoryControls();
        renderThreads();
      });
      dom.chips.append(button);
    });
  }

  function renderSelectOptions() {
    const selects = [document.getElementById("ask-category"), document.getElementById("modal-category")];
    selects.forEach((select) => {
      select.replaceChildren();
      postCategories.forEach((category) => {
        const option = document.createElement("option");
        option.value = category;
        option.textContent = category;
        select.append(option);
      });
    });
  }

  function renderStories() {
    dom.storyGrid.replaceChildren();
    storyAssets.forEach(([src, label]) => {
      const card = document.createElement("article");
      card.className = "story-card";
      const image = document.createElement("img");
      image.src = `assets/${src}`;
      image.alt = label;
      image.loading = "lazy";
      const foot = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = label;
      const button = document.createElement("button");
      button.className = "small-action";
      button.type = "button";
      button.textContent = "文面コピー";
      button.addEventListener("click", async () => {
        await copyText(promoText);
        showToast("紹介文をコピーしました");
      });
      foot.append(strong, button);
      card.append(image, foot);
      dom.storyGrid.append(card);
    });
  }

  function renderThreads() {
    const query = normalize(dom.search.value);
    const filtered = state.threads
      .filter((thread) => state.isAdmin || thread.status !== "hidden")
      .filter((thread) => state.activeCategory === "すべて" || thread.category === state.activeCategory)
      .filter((thread) => {
        if (!query) return true;
        return normalize(`${thread.title} ${thread.category} ${thread.author} ${thread.excerpt || ""}`).includes(query);
      });

    dom.threadCount.textContent = state.threadsLoaded ? `${filtered.length}件` : "読込中";
    dom.threadList.replaceChildren();

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "safe-card";
      const title = document.createElement("h3");
      const copy = document.createElement("p");

      if (!state.firebaseConfigured) {
        title.textContent = "本番DBがまだ未設定です";
        copy.textContent = "firebase-config.js を設定すると、全国共通の相談一覧がここに表示されます。";
      } else if (!state.threadsLoaded) {
        title.textContent = "読み込み中です";
        copy.textContent = "少し待っても変わらない場合は、右上の「…」または「⋮」メニューから外部ブラウザで開き直してください。";
      } else if (!state.firebaseReady) {
        title.textContent = "接続を確認しています";
        copy.textContent = "Firebase接続エラーが解消すると、ここに相談一覧が表示されます。";
      } else if (query) {
        title.textContent = "一致する相談がありません";
        copy.textContent = "検索語を変えるか、新しい相談を投稿してください。";
      } else {
        title.textContent = "まだ相談がありません";
        copy.textContent = "最初の相談を投稿すると、ここに全国共通で表示されます。";
      }

      empty.append(title, copy);
      dom.threadList.append(empty);
      renderAdminThreads();
      return;
    }

    filtered.forEach((thread) => dom.threadList.append(createThreadCard(thread)));
    renderAdminThreads();
  }

  function createThreadCard(thread) {
    const card = document.createElement("article");
    card.className = `thread-card${thread.id === state.activeThreadId ? " active" : ""}`;
    card.tabIndex = 0;
    card.setAttribute("role", "button");

    const openThread = () => {
      state.activeThreadId = thread.id;
      renderThreads();
      syncPostsSubscription();
      renderDetail();
      dom.shell.classList.add("detail-open");
    };

    card.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      openThread();
    });
    card.addEventListener("keydown", (event) => {
      if (event.target.closest("button")) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openThread();
    });

    const meta = document.createElement("div");
    meta.className = "thread-meta";
    const badge = document.createElement("span");
    badge.className = badgeClass(thread.category);
    badge.textContent = thread.category;
    const date = document.createElement("span");
    date.textContent = shortDate(thread.createdAtText);
    meta.append(badge, date);

    const title = document.createElement("h3");
    title.className = "thread-title";
    title.textContent = thread.title;

    const excerpt = document.createElement("p");
    excerpt.className = "thread-excerpt";
    excerpt.textContent = thread.excerpt || "";

    const foot = document.createElement("div");
    foot.className = "thread-foot";
    const replies = document.createElement("span");
    replies.textContent = `回答 ${Number(thread.replyCount || 0)}件`;
    foot.append(replies);

    if (state.isAdmin && thread.status === "hidden") {
      const hidden = document.createElement("span");
      hidden.className = "badge coral";
      hidden.textContent = "非表示";
      foot.append(hidden);
    }

    card.append(meta, title, excerpt, foot);
    if (state.isAdmin) card.append(createThreadAdminActions(thread));
    return card;
  }

  function createThreadAdminActions(thread, options = {}) {
    const actions = document.createElement("div");
    actions.className = "admin-actions";
    actions.addEventListener("click", (event) => event.stopPropagation());

    if (options.includeOpen) {
      const open = document.createElement("button");
      open.className = "ghost-btn";
      open.type = "button";
      open.textContent = "詳細を開く";
      open.addEventListener("click", () => {
        state.activeThreadId = thread.id;
        setTab("read");
        syncPostsSubscription();
        renderThreads();
        renderDetail();
      });
      actions.append(open);
    }

    const hide = document.createElement("button");
    hide.className = "danger-btn";
    hide.type = "button";
    hide.textContent = thread.status === "hidden" ? "スレッドを再表示" : "スレッド非表示";
    hide.disabled = state.actionLocks.has(`hide-thread:${thread.id}`)
      || state.actionLocks.has(`restore-thread:${thread.id}`);
    hide.addEventListener("click", () => {
      if (thread.status === "hidden") {
        void handleAdminRestoreThread(thread);
      } else {
        void handleAdminHideThread(thread);
      }
    });

    const ban = document.createElement("button");
    ban.className = "danger-btn";
    ban.type = "button";
    ban.textContent = "投稿者をBAN";
    ban.disabled = !thread.createdBy
      || state.bannedUserIds.has(thread.createdBy)
      || state.actionLocks.has(`ban:${thread.createdBy}`);
    ban.addEventListener("click", () => {
      void handleAdminBanUser(thread.createdBy);
    });

    const unban = document.createElement("button");
    unban.className = "ghost-btn";
    unban.type = "button";
    unban.textContent = "BAN解除";
    unban.disabled = !thread.createdBy
      || !state.bannedUserIds.has(thread.createdBy)
      || state.actionLocks.has(`unban:${thread.createdBy}`);
    unban.addEventListener("click", () => {
      void handleAdminUnbanUser(thread.createdBy);
    });

    actions.append(hide, ban, unban);
    return actions;
  }

  function renderDetail() {
    const thread = state.threads.find((item) => item.id === state.activeThreadId);
    if (!thread) {
      dom.emptyDetail.hidden = false;
      dom.activeDetail.hidden = true;
      return;
    }

    dom.emptyDetail.hidden = true;
    dom.activeDetail.hidden = false;
    dom.activeCategory.className = badgeClass(thread.category);
    dom.activeCategory.textContent = thread.category;
    dom.activeDate.textContent = thread.createdAtText || "";
    dom.activeTitle.textContent = thread.title;
    dom.posts.replaceChildren();

    if (state.postsLoading) {
      dom.posts.append(createInfoCard("投稿を読み込み中です", "接続できていれば数秒で表示されます。"));
      return;
    }

    const visiblePosts = state.posts.filter((post) => state.isAdmin || post.status !== "hidden");
    if (visiblePosts.length === 0) {
      dom.posts.append(createInfoCard("まだ本文がありません", "スレッド作成直後や接続エラー時はここが空になることがあります。"));
      return;
    }

    visiblePosts.forEach((post, index) => dom.posts.append(createPost(thread, post, index === 0)));
  }

  function createPost(thread, post, isFirstPost) {
    const article = document.createElement("article");
    // 通報がしきい値に達した投稿は status が review になり、公開側の取得条件から外れる(=管理者確認まで非公開)。
    const flagged = post.status === "review" || Number(post.reportCount || 0) >= reportThreshold;
    article.className = `post${post.isQuestion || isFirstPost ? " question" : ""}`;

    const top = document.createElement("div");
    top.className = "post-top";
    const author = document.createElement("div");
    author.className = "post-author";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = post.isQuestion || isFirstPost ? "Q" : "A";
    const authorName = document.createElement("span");
    authorName.textContent = `${post.author || "匿名"}・${post.stance || "匿名"}`;
    author.append(avatar, authorName);
    if (state.isAdmin && post.createdBy) {
      const uid = document.createElement("span");
      uid.className = "badge";
      uid.textContent = `投稿者ID ${shortUserId(post.createdBy)}`;
      author.append(uid);
      if (state.bannedUserIds.has(post.createdBy)) {
        const banned = document.createElement("span");
        banned.className = "badge coral";
        banned.textContent = "BAN済み";
        author.append(banned);
      }
    }
    const date = document.createElement("span");
    date.textContent = post.createdAtText || "";
    top.append(author, date);

    if (state.isAdmin && flagged && post.status !== "hidden") {
      const flag = document.createElement("span");
      flag.className = "badge coral";
      flag.textContent = "通報確認待ち";
      top.append(flag);
    }

    const body = document.createElement("p");
    body.textContent = post.body;

    const actions = document.createElement("div");
    actions.className = "post-actions";

    const report = document.createElement("button");
    report.type = "button";
    report.className = `small-action${state.reportedKeys.has(keyFor(thread.id, post.id)) ? " reported" : ""}`;
    report.textContent = `通報 ${Number(post.reportCount || 0)}`;
    report.disabled = !canPost() || state.actionLocks.has(`report:${keyFor(thread.id, post.id)}`);
    report.addEventListener("click", () => {
      void handleReport(thread, post);
    });

    const like = document.createElement("button");
    like.type = "button";
    like.className = `small-action${state.likedKeys.has(keyFor(thread.id, post.id)) ? " liked" : ""}`;
    like.textContent = `共感 ${Number(post.likeCount || 0)}`;
    like.disabled = !canPost() || state.actionLocks.has(`like:${keyFor(thread.id, post.id)}`);
    like.addEventListener("click", () => {
      void handleLike(thread, post);
    });

    if (state.isAdmin) {
      const hide = document.createElement("button");
      hide.type = "button";
      hide.className = "danger-btn";
      hide.textContent = post.status === "hidden" ? "投稿を再表示" : "投稿を非表示";
      hide.disabled = state.actionLocks.has(`hide-post:${keyFor(thread.id, post.id)}`)
        || state.actionLocks.has(`restore-post:${keyFor(thread.id, post.id)}`);
      hide.addEventListener("click", () => {
        if (post.status === "hidden") {
          void handleAdminRestorePostByIds(thread.id, post.id);
        } else {
          void handleAdminHidePost(thread, post);
        }
      });

      const ban = document.createElement("button");
      ban.type = "button";
      ban.className = "danger-btn";
      ban.textContent = "投稿者をBAN";
      ban.disabled = !post.createdBy
        || state.bannedUserIds.has(post.createdBy)
        || state.actionLocks.has(`ban:${post.createdBy}`);
      ban.addEventListener("click", () => {
        void handleAdminBanUser(post.createdBy);
      });

      const unban = document.createElement("button");
      unban.type = "button";
      unban.className = "ghost-btn";
      unban.textContent = "BAN解除";
      unban.disabled = !post.createdBy
        || !state.bannedUserIds.has(post.createdBy)
        || state.actionLocks.has(`unban:${post.createdBy}`);
      unban.addEventListener("click", () => {
        void handleAdminUnbanUser(post.createdBy);
      });

      actions.append(hide, ban, unban);
    }

    actions.append(report, like);
    article.append(top, body, actions);
    return article;
  }

  async function handleReplySubmit(event) {
    event.preventDefault();
    if (!ensurePostingReady()) return;

    const thread = state.threads.find((item) => item.id === state.activeThreadId);
    if (!thread) return;

    const content = document.getElementById("reply-content").value.trim();
    const name = document.getElementById("reply-name").value.trim() || "匿名スイマー";
    const stance = document.getElementById("reply-stance").value;
    const risk = riskMessage(`${content}\n${name}`);
    if (risk.block) {
      showRisk(dom.replyRisk, risk.message, true);
      return;
    }

    if (content.length < 10) {
      showRisk(dom.replyRisk, "回答は10文字以上で書いてください。", true);
      return;
    }

    const lockKey = `reply:${thread.id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      const now = nowValues();
      const threadRef = db.collection("threads").doc(thread.id);
      const postRef = threadRef.collection("posts").doc();
      await db.runTransaction(async (transaction) => {
        const threadSnap = await transaction.get(threadRef);
        if (!threadSnap.exists) throw new Error("thread-missing");

        transaction.set(postRef, {
          author: name,
          stance,
          body: content,
          createdAtMs: now.ms,
          createdAtText: now.text,
          createdBy: state.authUid,
          isQuestion: false,
          status: "visible",
          likeCount: 0,
          reportCount: 0
        });
        transaction.set(postRef.collection("replyEvents").doc("reply"), {
          postId: postRef.id,
          createdAtMs: now.ms,
          createdAtText: now.text,
          createdBy: state.authUid
        });
        transaction.update(threadRef, {
          updatedAtMs: now.ms,
          updatedAtText: now.text,
          replyCount: firebase.firestore.FieldValue.increment(1)
        });
      });

      dom.replyForm.reset();
      document.getElementById("reply-name").value = "匿名スイマー";
      hideRisk(dom.replyRisk);
      showToast("回答を投稿しました");
    } catch (error) {
      handleActionError(error, "回答の投稿に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
    }
  }

  async function handleAskSubmit(event, refs) {
    event.preventDefault();
    if (!ensurePostingReady()) return;

    const title = refs.title.value.trim();
    const body = refs.body.value.trim();
    const author = refs.name?.value.trim() || "匿名相談者";
    const stance = refs.stance?.value || "保護者";
    const risk = riskMessage(`${title}\n${body}\n${author}`);
    if (risk.block) {
      showRisk(refs.risk, risk.message, true);
      return;
    }

    if (title.length < 4) {
      showRisk(refs.risk, "タイトルは4文字以上で書いてください。", true);
      return;
    }
    if (body.length < 20) {
      showRisk(refs.risk, "相談内容は20文字以上で書いてください。", true);
      return;
    }

    const lockKey = `thread-create:${event.target.id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      const now = nowValues();
      const threadRef = db.collection("threads").doc();
      const postRef = threadRef.collection("posts").doc();
      const threadData = {
        category: refs.category.value,
        title,
        author,
        stance,
        excerpt: body.slice(0, 140),
        createdAtMs: now.ms,
        createdAtText: now.text,
        updatedAtMs: now.ms,
        updatedAtText: now.text,
        createdBy: state.authUid,
        replyCount: 0,
        viewCount: 0,
        reportCount: 0,
        status: "visible"
      };
      const postData = {
        author,
        stance,
        body,
        createdAtMs: now.ms,
        createdAtText: now.text,
        createdBy: state.authUid,
        isQuestion: true,
        status: "visible",
        likeCount: 0,
        reportCount: 0
      };

      const batch = db.batch();
      batch.set(threadRef, threadData);
      batch.set(postRef, postData);
      await batch.commit();

      state.activeThreadId = threadRef.id;
      event.target.reset();
      hideRisk(refs.risk);
      refs.after?.();
      dom.shell.classList.add("detail-open");
      showToast("相談を投稿しました");
    } catch (error) {
      handleActionError(error, "相談の投稿に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
    }
  }

  async function handleLike(thread, post) {
    if (!ensurePostingReady()) return;

    const id = keyFor(thread.id, post.id);
    const lockKey = `like:${id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);
    renderDetail();

    try {
      const now = nowValues();
      const postRef = db.collection("threads").doc(thread.id).collection("posts").doc(post.id);
      const likeRef = postRef.collection("likes").doc(state.authUid);

      await db.runTransaction(async (transaction) => {
        const postSnap = await transaction.get(postRef);
        const likeSnap = await transaction.get(likeRef);
        if (!postSnap.exists) throw new Error("post-missing");
        if (likeSnap.exists) throw new Error("already-liked");

        transaction.set(likeRef, {
          createdAtMs: now.ms,
          createdAtText: now.text,
          createdBy: state.authUid
        });
        transaction.update(postRef, {
          likeCount: firebase.firestore.FieldValue.increment(1)
        });
      });

      state.likedKeys.add(id);
      showToast("共感を送信しました");
    } catch (error) {
      if (String(error.message) === "already-liked") {
        state.likedKeys.add(id);
        showToast("この投稿にはすでに共感済みです");
      } else {
        handleActionError(error, "共感の送信に失敗しました。");
      }
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
    }
  }

  async function handleReport(thread, post) {
    if (!ensurePostingReady()) return;

    const id = keyFor(thread.id, post.id);
    const lockKey = `report:${id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);
    renderDetail();

    try {
      const now = nowValues();
      const threadRef = db.collection("threads").doc(thread.id);
      const postRef = threadRef.collection("posts").doc(post.id);
      const reportRef = postRef.collection("reports").doc(state.authUid);

      await db.runTransaction(async (transaction) => {
        const postSnap = await transaction.get(postRef);
        const reportSnap = await transaction.get(reportRef);
        if (!postSnap.exists) throw new Error("post-missing");
        if (reportSnap.exists) throw new Error("already-reported");

        const currentReportCount = Number(postSnap.data().reportCount || 0);
        const nextReportCount = currentReportCount + 1;

        transaction.set(reportRef, {
          createdAtMs: now.ms,
          createdAtText: now.text,
          createdBy: state.authUid,
          reason: "user-report"
        });
        transaction.set(postRef.collection("reportEvents").doc(state.authUid), {
          postId: postRef.id,
          createdAtMs: now.ms,
          createdAtText: now.text,
          createdBy: state.authUid
        });
        transaction.update(postRef, {
          reportCount: firebase.firestore.FieldValue.increment(1),
          status: nextReportCount >= reportThreshold ? "review" : "visible"
        });
        transaction.update(threadRef, {
          updatedAtMs: now.ms,
          updatedAtText: now.text,
          reportCount: firebase.firestore.FieldValue.increment(1)
        });
      });

      state.reportedKeys.add(id);
      showToast("通報を受け付けました");
    } catch (error) {
      if (String(error.message) === "already-reported") {
        state.reportedKeys.add(id);
        showToast("この投稿はすでに通報済みです");
      } else {
        handleActionError(error, "通報の送信に失敗しました。");
      }
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
    }
  }

  function clearLoadedContent() {
    clearStreamRetries();
    state.threadsUnsub?.();
    state.postsUnsub?.();
    state.threadsUnsub = null;
    state.postsUnsub = null;
    state.postsThreadId = null;
    state.threads = [];
    state.posts = [];
    state.postsLoading = false;
    state.activeThreadId = null;
    state.likedKeys.clear();
    state.reportedKeys.clear();
    state.bannedUserIds.clear();
    state.adminScan.loaded = false;
    state.adminScan.loading = false;
    state.adminScan.error = "";
    state.adminScan.posts = [];
    renderThreads();
    renderDetail();
    renderAdminThreads();
    renderAdminScan();
  }

  async function handleAuthState(user) {
    const generation = ++authGeneration;
    state.authReady = Boolean(user);
    state.authUid = user?.uid || null;
    state.authEmail = user?.email || "";
    state.adminChecking = Boolean(user);
    state.isAdmin = false;
    state.banned = false;
    state.bannedUserIds.clear();
    clearLoadedContent();
    state.adminScan.loaded = false;
    state.adminScan.loading = false;
    state.adminScan.error = "";
    state.adminScan.posts = [];
    renderAdminState();

    if (!user) {
      state.adminChecking = false;
      setPostingState(false);
      renderAdminState();
      return;
    }

    let nextIsAdmin = false;
    let nextBanned = false;
    let nextBannedUserIds = new Set();

    try {
      const [adminSnap, bannedSnap] = await Promise.all([
        db.collection("adminUsers").doc(user.uid).get().catch(() => null),
        db.collection("bannedUsers").doc(user.uid).get().catch(() => null)
      ]);
      nextIsAdmin = Boolean(adminSnap?.exists);
      nextBanned = Boolean(bannedSnap?.exists);
      if (nextIsAdmin) {
        nextBannedUserIds = await loadBannedUserIds();
      }
    } catch (error) {
      console.error(error);
    }

    if (generation !== authGeneration || auth.currentUser?.uid !== user.uid) return;

    state.isAdmin = nextIsAdmin;
    state.banned = nextBanned;
    state.bannedUserIds = nextBannedUserIds;
    state.adminChecking = false;
    setPostingState(!state.banned);
    setStatusConnected();
    renderAdminState();
    subscribeThreads();
    renderThreads();
    renderDetail();
  }

  async function handleAdminLogin(event) {
    event.preventDefault();
    if (!auth) return;
    const email = dom.adminEmail.value.trim();
    const password = dom.adminPassword.value;
    if (!email || !password) return;

    try {
      await auth.signInWithEmailAndPassword(email, password);
      dom.adminPassword.value = "";
      showToast("管理者ログインを確認しています");
    } catch (error) {
      handleActionError(error, "管理者ログインに失敗しました。");
    }
  }

  async function handleAdminLogout() {
    if (!auth) return;
    try {
      await auth.signOut();
      await auth.signInAnonymously();
      showToast("管理者ログアウトしました");
    } catch (error) {
      handleActionError(error, "ログアウトに失敗しました。");
    }
  }

  async function handleAdminHideThread(thread) {
    if (!ensureAdminReady()) return;
    const lockKey = `hide-thread:${thread.id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      await db.collection("threads").doc(thread.id).update({
        status: "hidden",
        updatedAtMs: Date.now(),
        updatedAtText: formatDate(new Date())
      });
      showToast("スレッドを非表示にしました");
    } catch (error) {
      handleActionError(error, "スレッドの非表示に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
    }
  }

  async function handleAdminRestoreThread(thread) {
    if (!ensureAdminReady()) return;
    const lockKey = `restore-thread:${thread.id}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      const now = nowValues();
      await db.collection("threads").doc(thread.id).update({
        status: "visible",
        updatedAtMs: now.ms,
        updatedAtText: now.text
      });
      showToast("スレッドを再表示しました");
    } catch (error) {
      handleActionError(error, "スレッドの再表示に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
    }
  }

  async function handleAdminHidePost(thread, post) {
    await handleAdminHidePostByIds(thread.id, post.id);
  }

  async function handleAdminHidePostByIds(threadId, postId) {
    if (!ensureAdminReady()) return;
    const lockKey = `hide-post:${keyFor(threadId, postId)}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      const now = nowValues();
      await db.runTransaction(async (transaction) => {
        const threadRef = db.collection("threads").doc(threadId);
        const postRef = threadRef.collection("posts").doc(postId);
        transaction.update(postRef, { status: "hidden" });
        transaction.update(threadRef, {
          updatedAtMs: now.ms,
          updatedAtText: now.text
        });
      });
      const scanPost = state.adminScan.posts.find((item) => item.threadId === threadId && item.id === postId);
      if (scanPost) scanPost.status = "hidden";
      showToast("投稿を非表示にしました");
    } catch (error) {
      handleActionError(error, "投稿の非表示に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
      renderAdminScan();
    }
  }

  async function handleAdminRestorePostByIds(threadId, postId) {
    if (!ensureAdminReady()) return;
    const lockKey = `restore-post:${keyFor(threadId, postId)}`;
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);

    try {
      const now = nowValues();
      await db.runTransaction(async (transaction) => {
        const threadRef = db.collection("threads").doc(threadId);
        const postRef = threadRef.collection("posts").doc(postId);
        transaction.update(postRef, { status: "visible" });
        transaction.update(threadRef, {
          updatedAtMs: now.ms,
          updatedAtText: now.text
        });
      });
      const scanPost = state.adminScan.posts.find((item) => item.threadId === threadId && item.id === postId);
      if (scanPost) scanPost.status = "visible";
      showToast("投稿を再表示しました");
    } catch (error) {
      handleActionError(error, "投稿の再表示に失敗しました。");
    } finally {
      state.actionLocks.delete(lockKey);
      renderAdminScan();
    }
  }

  async function handleAdminBanUser(userId) {
    if (!ensureAdminReady() || !userId) return;
    const lockKey = `ban:${userId}`;
    if (state.actionLocks.has(lockKey)) return;

    // window.confirm はアプリ内モーダルに置き換え。
    // (Instagramのアプリ内ブラウザ等ではOSダイアログが無視・強制キャンセルされたり、
    //  ダイアログ中にJS全体が止まってFirebase接続が切れることがあるため)
    const ok = await confirmDialog(
      "この投稿者UIDをBANします。同じブラウザ/端末からの投稿を止めます。実行しますか？",
      "BANを実行"
    );
    if (!ok) {
      showToast("BANをキャンセルしました");
      return;
    }
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);
    renderDetail();
    renderAdminScan();
    showToast("BANを保存しています...");

    const banRef = db.collection("bannedUsers").doc(userId);
    try {
      const now = nowValues();
      await banRef.set({
        createdAtMs: now.ms,
        createdAtText: now.text,
        bannedBy: state.authUid,
        reason: "admin-ban"
      }, { merge: true });
      // 保存後にサーバーから読み戻して、本当に保存されたかを必ず確認する
      const saved = await banRef.get({ source: "server" });
      if (!saved.exists) throw new Error("ban-verify-failed");
      const hiddenCounts = await hideExistingContentByUser(userId, now);
      state.bannedUserIds.add(userId);
      showToast(`BANしました。既存投稿も非表示にしました(スレッド${hiddenCounts.threads}件・投稿${hiddenCounts.posts}件)`);
    } catch (error) {
      console.error(error);
      // 途中で通信が切れても、成功/失敗を読み戻しで確定させる
      const check = await banRef.get({ source: "server" }).catch(() => null);
      if (check && check.exists) {
        state.bannedUserIds.add(userId);
        showToast("通信エラーが出ましたが、BANはサーバーに保存済みです");
      } else {
        showToast("BANは保存されていません。通信を確認して、もう一度実行してください");
      }
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
      renderAdminScan();
    }
  }

  async function hideExistingContentByUser(userId, now) {
    const [threadSnap, postSnap] = await Promise.all([
      db.collection("threads").where("createdBy", "==", userId).limit(450).get(),
      db.collectionGroup("posts").where("createdBy", "==", userId).limit(450).get()
    ]);

    const writes = [];
    threadSnap.docs.forEach((doc) => {
      writes.push({
        ref: doc.ref,
        data: {
          status: "hidden",
          updatedAtMs: now.ms,
          updatedAtText: now.text
        }
      });
    });
    postSnap.docs.forEach((doc) => {
      writes.push({
        ref: doc.ref,
        data: { status: "hidden" }
      });
    });

    for (let index = 0; index < writes.length; index += 450) {
      const batch = db.batch();
      writes.slice(index, index + 450).forEach((write) => {
        batch.update(write.ref, write.data);
      });
      await batch.commit();
    }

    state.threads.forEach((thread) => {
      if (thread.createdBy === userId) {
        thread.status = "hidden";
        thread.updatedAtMs = now.ms;
        thread.updatedAtText = now.text;
      }
    });
    state.posts.forEach((post) => {
      if (post.createdBy === userId) post.status = "hidden";
    });
    state.adminScan.posts.forEach((post) => {
      if (post.createdBy === userId) post.status = "hidden";
    });

    renderThreads();
    renderAdminThreads();
    return { threads: threadSnap.size, posts: postSnap.size };
  }

  async function handleAdminUnbanUser(userId) {
    if (!ensureAdminReady() || !userId) return;
    const lockKey = `unban:${userId}`;
    if (state.actionLocks.has(lockKey)) return;

    const ok = await confirmDialog("この投稿者UIDのBANを解除します。実行しますか？", "BAN解除を実行");
    if (!ok) {
      showToast("BAN解除をキャンセルしました");
      return;
    }
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);
    renderDetail();
    renderAdminScan();

    const banRef = db.collection("bannedUsers").doc(userId);
    try {
      await banRef.delete();
      // 削除後にサーバーから読み戻して、本当に消えたかを必ず確認する
      const saved = await banRef.get({ source: "server" });
      if (saved.exists) throw new Error("unban-verify-failed");
      state.bannedUserIds.delete(userId);
      showToast("BANを解除しました(サーバー反映を確認済み)");
    } catch (error) {
      console.error(error);
      const check = await banRef.get({ source: "server" }).catch(() => null);
      if (check && !check.exists) {
        state.bannedUserIds.delete(userId);
        showToast("通信エラーが出ましたが、BAN解除はサーバーに反映済みです");
      } else {
        showToast("BAN解除は反映されていません。通信を確認して、もう一度実行してください");
      }
    } finally {
      state.actionLocks.delete(lockKey);
      renderDetail();
      renderAdminScan();
    }
  }

  async function refreshBannedUsers() {
    if (!state.isAdmin || !db) return;
    try {
      state.bannedUserIds = await loadBannedUserIds();
    } catch (error) {
      console.error(error);
    }
  }

  async function loadBannedUserIds() {
    if (!db) return new Set();
    const snapshot = await db.collection("bannedUsers").limit(500).get();
    return new Set(snapshot.docs.map((doc) => doc.id));
  }

  function renderAdminState() {
    if (!dom.adminGate || !dom.adminPanel) return;
    dom.adminGate.hidden = state.isAdmin || state.adminChecking;
    dom.adminPanel.hidden = !state.isAdmin;
    dom.adminLogout.hidden = !state.isAdmin;
    dom.adminGate.setAttribute("aria-hidden", String(state.isAdmin || state.adminChecking));
    dom.adminPanel.setAttribute("aria-hidden", String(!state.isAdmin));
    dom.adminLogout.setAttribute("aria-hidden", String(!state.isAdmin));
    if (state.adminChecking) {
      dom.adminAuthState.textContent = "管理者権限を確認しています...";
    } else if (state.isAdmin) {
      dom.adminAuthState.textContent = `管理者として接続中です。UID: ${state.authUid}`;
    } else if (state.authEmail) {
      dom.adminAuthState.textContent = `メールログイン済みですが、管理者権限が見つかりません。Firestore の /adminUsers/${state.authUid} を確認してください。`;
    } else if (state.authUid) {
      dom.adminAuthState.textContent = `管理者ログインが必要です。現在のUID: ${state.authUid}`;
    } else {
      dom.adminAuthState.textContent = "Firebase接続待ちです";
    }
    renderAdminThreads();
    renderAdminScan();
    buildDraftTool();
    updateDraftKeyStatus();
  }

  function renderAdminThreads() {
    if (!dom.adminThreadList || !state.isAdmin) return;
    dom.adminThreadCount.textContent = `${state.threads.length}件`;
    dom.adminThreadList.replaceChildren();

    if (state.threads.length === 0) {
      dom.adminThreadList.append(createInfoCard("管理対象の相談がありません", "投稿が入るとここに表示されます。"));
      return;
    }

    state.threads.forEach((thread) => {
      const card = document.createElement("article");
      card.className = "safe-card admin-card";

      const top = document.createElement("div");
      top.className = "thread-meta";
      const badge = document.createElement("span");
      badge.className = badgeClass(thread.category);
      badge.textContent = thread.category;
      const status = document.createElement("span");
      status.textContent = thread.status === "hidden" ? "非表示" : `通報 ${Number(thread.reportCount || 0)}`;
      top.append(badge, status);

      const title = document.createElement("h3");
      title.textContent = thread.title;
      const excerpt = document.createElement("p");
      excerpt.textContent = thread.excerpt || "";

      const actions = createThreadAdminActions(thread, { includeOpen: true });
      card.append(top, title, excerpt, actions);
      dom.adminThreadList.append(card);
    });
  }

  async function handleAdminScanLoad() {
    if (!ensureAdminReady()) return;
    state.adminScan.loading = true;
    state.adminScan.error = "";
    renderAdminScan();

    try {
      const snapshot = await loadAdminScanSnapshot();
      state.adminScan.posts = snapshot.docs.map((doc) => {
        const post = normalizePost(doc);
        const threadId = doc.ref.parent.parent?.id || "";
        const hits = collectHits(`${post.author}
${post.body}`);
        return { ...post, threadId, blockHits: hits.blockHits, softHits: hits.softHits };
      }).sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      state.adminScan.loaded = true;
    } catch (error) {
      console.error(error);
      state.adminScan.error = scanErrorMessage(error);
    } finally {
      state.adminScan.loading = false;
      renderAdminScan();
    }
  }

  async function loadAdminScanSnapshot() {
    try {
      return await db.collectionGroup("posts").orderBy("createdAtMs", "desc").limit(400).get();
    } catch (error) {
      const code = String(error?.code || "");
      if (!code.includes("failed-precondition")) throw error;
      return db.collectionGroup("posts").limit(400).get();
    }
  }

  function scanErrorMessage(error) {
    const code = String(error?.code || "");
    const raw = String(error?.message || error || "");
    if (code.includes("permission-denied")) {
      return "権限エラーです。Firestoreルールに管理者用の横断読み取り(match /{path=**}/posts)を追加してから、もう一度読み込んでください。";
    }
    if (code.includes("failed-precondition")) {
      const link = raw.match(/https?:\/\/[^\s)]+/)?.[0] || "";
      return `検索用インデックスが未作成です。リンクを開いて「作成」を押し、数分待ってから再読み込みしてください。 ${link}`;
    }
    return `読み込みに失敗しました: ${raw}`;
  }

  function setScanState(message) {
    if (!dom.adminScanState) return;
    dom.adminScanState.replaceChildren();
    const link = String(message).match(/https?:\/\/[^\s]+/)?.[0];
    if (link) {
      dom.adminScanState.append(document.createTextNode(message.split(link)[0]));
      const anchor = document.createElement("a");
      anchor.href = link;
      anchor.target = "_blank";
      anchor.rel = "noopener";
      anchor.textContent = "インデックス作成リンクを開く";
      dom.adminScanState.append(anchor);
    } else {
      dom.adminScanState.textContent = message;
    }
  }

  function renderAdminScan() {
    if (!dom.adminScanList) return;
    dom.adminScanList.replaceChildren();
    if (!state.isAdmin) return;

    if (state.adminScan.loading) {
      setScanState("最新の投稿を読み込んでいます...");
      return;
    }
    if (state.adminScan.error) {
      setScanState(state.adminScan.error);
      return;
    }
    if (!state.adminScan.loaded) {
      setScanState("「最新の投稿を読み込む」を押すと、直近400件をまとめてチェックできます。");
      return;
    }

    const filter = dom.adminScanFilter?.value || "ng";
    const query = normalize(dom.adminScanSearch?.value);
    const rows = state.adminScan.posts.filter((post) => {
      if (filter === "ng" && post.blockHits.length === 0 && post.softHits.length === 0) return false;
      if (filter === "block" && post.blockHits.length === 0) return false;
      if (filter === "reported" && Number(post.reportCount || 0) === 0 && post.status === "visible") return false;
      if (query && !normalize(`${post.body} ${post.author} ${post.stance}`).includes(query)) return false;
      return true;
    });

    setScanState(`${rows.length}件が該当（直近${state.adminScan.posts.length}件を検査済み）`);

    if (rows.length === 0) {
      dom.adminScanList.append(createInfoCard("該当する投稿はありません", "条件を変えるか、もう一度読み込んでください。"));
      return;
    }

    rows.forEach((post) => dom.adminScanList.append(createScanCard(post)));
  }

  function createScanCard(post) {
    const card = document.createElement("article");
    card.className = "safe-card admin-card";

    const top = document.createElement("div");
    top.className = "thread-meta";
    const from = document.createElement("span");
    from.textContent = `${shortDate(post.createdAtText)}・${post.author}・${post.stance}`;
    const status = document.createElement("span");
    status.textContent = post.status === "hidden"
      ? "非表示済み"
      : post.status === "review"
        ? "確認待ち"
        : `通報 ${Number(post.reportCount || 0)}`;
    top.append(from, status);

    const title = document.createElement("h3");
    const thread = state.threads.find((item) => item.id === post.threadId);
    title.textContent = thread ? thread.title : "(一覧外のスレッド)";

    const hitRow = document.createElement("div");
    hitRow.className = "scan-hits";
    post.blockHits.forEach((word) => {
      const chip = document.createElement("span");
      chip.className = "badge coral";
      chip.textContent = word;
      hitRow.append(chip);
    });
    post.softHits.forEach((word) => {
      const chip = document.createElement("span");
      chip.className = "badge";
      chip.textContent = word;
      hitRow.append(chip);
    });
    if (post.createdBy) {
      const uid = document.createElement("span");
      uid.className = "badge";
      uid.textContent = `投稿者ID ${shortUserId(post.createdBy)}`;
      hitRow.append(uid);
      if (state.bannedUserIds.has(post.createdBy)) {
        const banned = document.createElement("span");
        banned.className = "badge coral";
        banned.textContent = "BAN済み";
        hitRow.append(banned);
      }
    }

    const body = document.createElement("p");
    body.className = "scan-body";
    body.textContent = post.body.length > 300 ? `${post.body.slice(0, 300)}…` : post.body;

    const actions = document.createElement("div");
    actions.className = "admin-actions";
    const open = document.createElement("button");
    open.className = "ghost-btn";
    open.type = "button";
    open.textContent = "スレッドを開く";
    open.addEventListener("click", () => {
      state.activeThreadId = post.threadId;
      setTab("read");
      syncPostsSubscription();
      renderThreads();
      renderDetail();
      dom.shell.classList.add("detail-open");
    });
    const hide = document.createElement("button");
    hide.className = "danger-btn";
    hide.type = "button";
    hide.textContent = post.status === "hidden" ? "投稿を再表示" : "投稿を非表示";
    hide.disabled = state.actionLocks.has(`hide-post:${keyFor(post.threadId, post.id)}`)
      || state.actionLocks.has(`restore-post:${keyFor(post.threadId, post.id)}`);
    hide.addEventListener("click", () => {
      if (post.status === "hidden") {
        void handleAdminRestorePostByIds(post.threadId, post.id);
      } else {
        void handleAdminHidePostByIds(post.threadId, post.id);
      }
    });
    const ban = document.createElement("button");
    ban.className = "danger-btn";
    ban.type = "button";
    ban.textContent = "投稿者をBAN";
    ban.disabled = !post.createdBy
      || state.bannedUserIds.has(post.createdBy)
      || state.actionLocks.has(`ban:${post.createdBy}`);
    ban.addEventListener("click", () => {
      void handleAdminBanUser(post.createdBy);
    });
    const unban = document.createElement("button");
    unban.className = "ghost-btn";
    unban.type = "button";
    unban.textContent = "BAN解除";
    unban.disabled = !post.createdBy
      || !state.bannedUserIds.has(post.createdBy)
      || state.actionLocks.has(`unban:${post.createdBy}`);
    unban.addEventListener("click", () => {
      void handleAdminUnbanUser(post.createdBy);
    });
    actions.append(open, hide, ban, unban);

    card.append(top, title, hitRow, body, actions);
    return card;
  }

  // ---- 外部の相談にAI下書き回答(管理画面限定) ----
  //
  // フォーム自体をここで組み立てるのは、admin-gate のログインフォームと同じ理由。
  // type="password" の入力欄を静的HTMLに置くと、SNS(Meta)のリンク検査でフィッシングと
  // 同じ特徴とみなされて警告ページが出ることがあるため、JSで生成する。
  function buildDraftTool() {
    if (!dom.adminDraftPanel || dom.adminDraftPanel.dataset.built) return;
    dom.adminDraftPanel.dataset.built = "1";

    const form = document.createElement("form");
    form.className = "ask-form";
    form.id = "admin-draft-form";

    function field(labelText, inputEl) {
      const wrap = document.createElement("div");
      wrap.className = "field";
      const label = document.createElement("label");
      label.textContent = labelText;
      if (inputEl.id) label.setAttribute("for", inputEl.id);
      wrap.append(label, inputEl);
      return wrap;
    }

    function select(id, options, defaultValue) {
      const el = document.createElement("select");
      el.id = id;
      options.forEach((item) => {
        const option = document.createElement("option");
        if (typeof item === "string") {
          option.value = item;
          option.textContent = item;
        } else {
          option.value = item.value;
          option.textContent = item.label;
        }
        el.append(option);
      });
      if (defaultValue) el.value = defaultValue;
      return el;
    }

    // Claude APIキー(この端末のブラウザだけに保存。コードやFirestoreには保存しない)
    const keyInput = document.createElement("input");
    keyInput.id = "admin-draft-key";
    keyInput.type = "password";
    keyInput.autocomplete = "off";
    keyInput.placeholder = "sk-ant-...";
    keyInput.value = loadDraftKey();
    const keyHint = document.createElement("p");
    keyHint.style.cssText = "margin:4px 0 0;font-size:11px;line-height:1.6;color:#64748b;font-weight:700;";
    keyHint.textContent = "このブラウザだけに保存され、生成のたびにAnthropic社のAPIへ直接送られます。共有端末では使用後に削除してください。";
    const keyButtons = document.createElement("div");
    keyButtons.style.cssText = "display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;";
    const keySaveBtn = document.createElement("button");
    keySaveBtn.type = "button";
    keySaveBtn.className = "ghost-btn";
    keySaveBtn.textContent = "キーを保存";
    const keyClearBtn = document.createElement("button");
    keyClearBtn.type = "button";
    keyClearBtn.className = "ghost-btn";
    keyClearBtn.textContent = "キーを削除";
    keyButtons.append(keySaveBtn, keyClearBtn);
    const keyField = field("Claude APIキー", keyInput);
    keyField.append(keyHint, keyButtons);

    const modelSelect = select("admin-draft-model", draftModels, draftModels[0].value);
    const categorySelect = select("admin-draft-category", postCategories);

    const titleInput = document.createElement("input");
    titleInput.id = "admin-draft-title";
    titleInput.type = "text";
    titleInput.maxLength = 60;
    titleInput.placeholder = "例: 移籍後、前のクラブの子と気まずいです";

    const askerRow = document.createElement("div");
    askerRow.className = "form-row";
    const askerNameInput = document.createElement("input");
    askerNameInput.id = "admin-draft-asker-name";
    askerNameInput.type = "text";
    askerNameInput.maxLength = 18;
    askerNameInput.placeholder = "匿名相談者";
    const askerStanceSelect = select("admin-draft-asker-stance", draftAskerStances);
    askerRow.append(field("相談者の表示名", askerNameInput), field("相談者の立場", askerStanceSelect));

    const questionArea = document.createElement("textarea");
    questionArea.id = "admin-draft-question";
    questionArea.maxLength = 1200;
    questionArea.placeholder = "Threadsなどの相談文を貼り付けてください。特定される情報は先に伏せ字にしてください。";
    const questionField = field("相談内容", questionArea);
    const questionRisk = document.createElement("div");
    questionRisk.className = "risk-box";
    questionRisk.id = "admin-draft-question-risk";

    const generateBtn = document.createElement("button");
    generateBtn.type = "button";
    generateBtn.className = "ghost-btn";
    generateBtn.textContent = "AIで下書きを作る";
    const generateState = document.createElement("div");
    generateState.className = "admin-state";
    generateState.id = "admin-draft-generate-state";
    generateState.textContent = "相談内容を貼り付けてから押してください。";

    const answererRow = document.createElement("div");
    answererRow.className = "form-row";
    const answererNameInput = document.createElement("input");
    answererNameInput.id = "admin-draft-answerer-name";
    answererNameInput.type = "text";
    answererNameInput.maxLength = 18;
    answererNameInput.value = "運営";
    const answererStanceSelect = select("admin-draft-answerer-stance", draftAnswerStances);
    answererRow.append(field("回答者の表示名", answererNameInput), field("回答者の立場", answererStanceSelect));

    const answerArea = document.createElement("textarea");
    answerArea.id = "admin-draft-answer";
    answerArea.maxLength = 1200;
    answerArea.placeholder = "「AIで下書きを作る」を押すとここに案が入ります。直接書いてもかまいません。";
    const answerField = field("回答の下書き(そのまま公開、または手直ししてから公開できます)", answerArea);
    const answerRisk = document.createElement("div");
    answerRisk.className = "risk-box";
    answerRisk.id = "admin-draft-answer-risk";

    const publishBtn = document.createElement("button");
    publishBtn.type = "button";
    publishBtn.className = "primary-btn";
    publishBtn.textContent = "相談と回答を公開する";

    form.append(
      keyField, field("モデル", modelSelect),
      field("カテゴリ", categorySelect), field("相談タイトル", titleInput), askerRow,
      questionField, questionRisk,
      generateBtn, generateState,
      answererRow, answerField, answerRisk,
      publishBtn
    );
    dom.adminDraftPanel.append(form);

    draftDom = {
      key: keyInput,
      model: modelSelect,
      category: categorySelect,
      title: titleInput,
      askerName: askerNameInput,
      askerStance: askerStanceSelect,
      question: questionArea,
      questionRisk,
      generateBtn,
      generateState,
      answererName: answererNameInput,
      answererStance: answererStanceSelect,
      answer: answerArea,
      answerRisk,
      publishBtn
    };

    wireDraftRisk(questionArea, questionRisk);
    wireDraftRisk(answerArea, answerRisk);
    keySaveBtn.addEventListener("click", () => {
      saveDraftKey(keyInput.value.trim());
      showToast("Claude APIキーを保存しました");
      updateDraftKeyStatus();
    });
    keyClearBtn.addEventListener("click", () => {
      keyInput.value = "";
      saveDraftKey("");
      showToast("Claude APIキーを削除しました");
      updateDraftKeyStatus();
    });
    generateBtn.addEventListener("click", () => {
      void handleDraftGenerate();
    });
    publishBtn.addEventListener("click", () => {
      void handleDraftPublish();
    });
  }

  function wireDraftRisk(target, riskBox) {
    target.addEventListener("input", () => {
      const risk = riskMessage(target.value || "");
      if (risk.warn) showRisk(riskBox, risk.message, risk.block);
      else hideRisk(riskBox);
    });
  }

  function loadDraftKey() {
    try {
      return localStorage.getItem(draftKeyStorageKey) || "";
    } catch (error) {
      return "";
    }
  }

  function saveDraftKey(value) {
    try {
      if (value) localStorage.setItem(draftKeyStorageKey, value);
      else localStorage.removeItem(draftKeyStorageKey);
    } catch (error) {
      console.error(error);
    }
  }

  function updateDraftKeyStatus() {
    if (!dom.adminDraftKeyStatus) return;
    const hasKey = Boolean(loadDraftKey());
    dom.adminDraftKeyStatus.textContent = hasKey ? "APIキー設定済み" : "APIキー未設定";
    dom.adminDraftKeyStatus.className = hasKey ? "badge green" : "badge";
  }

  async function handleDraftGenerate() {
    if (!draftDom || !ensureAdminReady()) return;

    const apiKey = draftDom.key.value.trim();
    if (!apiKey) {
      showToast("先にClaude APIキーを保存してください");
      return;
    }

    const question = draftDom.question.value.trim();
    if (question.length < 20) {
      showRisk(draftDom.questionRisk, "相談内容は20文字以上で貼り付けてください。", true);
      return;
    }
    const questionRisk = riskMessage(question);
    if (questionRisk.warn) showRisk(draftDom.questionRisk, questionRisk.message, questionRisk.block);
    else hideRisk(draftDom.questionRisk);
    if (questionRisk.block) return;

    if (state.draftGenerating) return;
    state.draftGenerating = true;
    draftDom.generateBtn.disabled = true;
    draftDom.generateState.textContent = "AIが下書きを作成しています...";

    try {
      const answer = await requestDraftAnswer({
        apiKey,
        model: draftDom.model.value,
        category: draftDom.category.value,
        askerStance: draftDom.askerStance.value,
        answererStance: draftDom.answererStance.value,
        question
      });
      draftDom.answer.value = answer;
      const answerRisk = riskMessage(answer);
      if (answerRisk.warn) showRisk(draftDom.answerRisk, answerRisk.message, answerRisk.block);
      else hideRisk(draftDom.answerRisk);
      draftDom.generateState.textContent = "下書きができました。内容を確認し、必要なら手直ししてから公開してください。";
    } catch (error) {
      console.error(error);
      draftDom.generateState.textContent = draftErrorMessage(error);
    } finally {
      state.draftGenerating = false;
      draftDom.generateBtn.disabled = false;
    }
  }

  async function requestDraftAnswer({ apiKey, model, category, askerStance, answererStance, question }) {
    const userPrompt = [
      `カテゴリ: ${category}`,
      `相談者の立場: ${askerStance}`,
      `回答者の立場(この立場から回答してください): ${answererStance}`,
      "相談内容:",
      question
    ].join("\n");

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        temperature: 0.7,
        system: draftSystemPrompt,
        messages: [{ role: "user", content: userPrompt }]
      })
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const error = new Error("draft-api-error");
      error.status = response.status;
      error.detail = detail.slice(0, 300);
      throw error;
    }

    const data = await response.json();
    const text = Array.isArray(data.content)
      ? data.content.map((block) => block?.text || "").join("").trim()
      : "";
    if (!text) throw new Error("draft-empty-response");
    return text;
  }

  function draftErrorMessage(error) {
    const status = error?.status;
    if (status === 401) return "APIキーが正しくありません。Claude Consoleで確認してください。";
    if (status === 429) return "リクエストが混み合っています。少し待って、もう一度試してください。";
    if (status) return `生成に失敗しました(エラー${status})。時間を置いて再試行してください。`;
    return "生成に失敗しました。通信環境や拡張機能の影響も考えられます。もう一度試してください。";
  }

  async function handleDraftPublish() {
    if (!draftDom || !ensureAdminReady()) return;

    const title = draftDom.title.value.trim();
    const askerName = draftDom.askerName.value.trim() || "匿名相談者";
    const askerStance = draftDom.askerStance.value;
    const question = draftDom.question.value.trim();
    const answererName = draftDom.answererName.value.trim() || "運営";
    const answererStance = draftDom.answererStance.value;
    const answer = draftDom.answer.value.trim();
    const category = draftDom.category.value;

    if (title.length < 4) {
      showRisk(draftDom.questionRisk, "相談タイトルは4文字以上で入力してください。", true);
      return;
    }
    if (question.length < 20) {
      showRisk(draftDom.questionRisk, "相談内容は20文字以上で入力してください。", true);
      return;
    }
    if (answer.length < 10) {
      showRisk(draftDom.answerRisk, "回答は10文字以上で入力してください。", true);
      return;
    }

    const questionRisk = riskMessage(`${title}\n${question}\n${askerName}`);
    if (questionRisk.warn) showRisk(draftDom.questionRisk, questionRisk.message, questionRisk.block);
    else hideRisk(draftDom.questionRisk);
    if (questionRisk.block) return;

    const answerRisk = riskMessage(`${answer}\n${answererName}`);
    if (answerRisk.warn) showRisk(draftDom.answerRisk, answerRisk.message, answerRisk.block);
    else hideRisk(draftDom.answerRisk);
    if (answerRisk.block) return;

    const ok = await confirmDialog(
      "この相談と回答を全国共通DBに公開します。実行しますか？",
      "公開する"
    );
    if (!ok) {
      showToast("公開をキャンセルしました");
      return;
    }

    const lockKey = "draft-publish";
    if (state.actionLocks.has(lockKey)) return;
    state.actionLocks.add(lockKey);
    draftDom.publishBtn.disabled = true;

    try {
      // 1回目: スレッド本体+相談(質問)投稿。この2つは同じバッチで作る必要がある
      // (Firestoreルール側が「スレッド新規作成と同じバッチのときだけ isQuestion=true を許可」しているため)。
      const threadNow = nowValues();
      const threadRef = db.collection("threads").doc();
      const questionPostRef = threadRef.collection("posts").doc();
      const createBatch = db.batch();
      createBatch.set(threadRef, {
        category,
        title,
        author: askerName,
        stance: askerStance,
        excerpt: question.slice(0, 140),
        createdAtMs: threadNow.ms,
        createdAtText: threadNow.text,
        updatedAtMs: threadNow.ms,
        updatedAtText: threadNow.text,
        createdBy: state.authUid,
        replyCount: 0,
        viewCount: 0,
        reportCount: 0,
        status: "visible"
      });
      createBatch.set(questionPostRef, {
        author: askerName,
        stance: askerStance,
        body: question,
        createdAtMs: threadNow.ms,
        createdAtText: threadNow.text,
        createdBy: state.authUid,
        isQuestion: true,
        status: "visible",
        likeCount: 0,
        reportCount: 0
      });
      await createBatch.commit();

      // 2回目: 回答投稿。handleReplySubmit と同じトランザクション形にする
      // (replyEvents の作成とスレッドの replyCount 加算を、投稿と同時に検証するルールのため)。
      const replyNow = nowValues();
      const answerPostRef = threadRef.collection("posts").doc();
      await db.runTransaction(async (transaction) => {
        const threadSnap = await transaction.get(threadRef);
        if (!threadSnap.exists) throw new Error("thread-missing");

        transaction.set(answerPostRef, {
          author: answererName,
          stance: answererStance,
          body: answer,
          createdAtMs: replyNow.ms,
          createdAtText: replyNow.text,
          createdBy: state.authUid,
          isQuestion: false,
          status: "visible",
          likeCount: 0,
          reportCount: 0
        });
        transaction.set(answerPostRef.collection("replyEvents").doc("reply"), {
          postId: answerPostRef.id,
          createdAtMs: replyNow.ms,
          createdAtText: replyNow.text,
          createdBy: state.authUid
        });
        transaction.update(threadRef, {
          updatedAtMs: replyNow.ms,
          updatedAtText: replyNow.text,
          replyCount: firebase.firestore.FieldValue.increment(1)
        });
      });

      resetDraftForm();
      showToast("相談と回答を公開しました");
    } catch (error) {
      handleActionError(error, "公開に失敗しました。相談は投稿済みの可能性があります。管理一覧を確認してください。");
    } finally {
      state.actionLocks.delete(lockKey);
      draftDom.publishBtn.disabled = false;
    }
  }

  function resetDraftForm() {
    if (!draftDom) return;
    draftDom.title.value = "";
    draftDom.question.value = "";
    draftDom.answer.value = "";
    draftDom.answererName.value = "運営";
    hideRisk(draftDom.questionRisk);
    hideRisk(draftDom.answerRisk);
    draftDom.generateState.textContent = "相談内容を貼り付けてから押してください。";
  }

  async function maybeBootstrapSeedIfEmpty() {
    if (!db || !bootstrapSeedOnEmpty || state.seedAttempted) return;
    state.seedAttempted = true;

    try {
      const snapshot = await db.collection("threads").limit(1).get();
      if (!snapshot.empty) return;

      const batch = db.batch();
      seedThreads.forEach((thread) => {
        const threadRef = db.collection("threads").doc();
        const createdAt = seedDateValues(thread.createdAt);
        batch.set(threadRef, {
          category: thread.category,
          title: thread.title,
          author: thread.author,
          stance: thread.stance,
          excerpt: thread.posts[0]?.body.slice(0, 140) || "",
          createdAtMs: createdAt.ms,
          createdAtText: createdAt.text,
          updatedAtMs: createdAt.ms,
          updatedAtText: createdAt.text,
          createdBy: state.authUid,
          replyCount: Math.max(0, thread.posts.length - 1),
          viewCount: Number(thread.views || 0),
          reportCount: thread.posts.reduce((sum, post) => sum + Number(post.reportCount || 0), 0),
          status: "visible"
        });

        thread.posts.forEach((post) => {
          const postRef = threadRef.collection("posts").doc();
          const postCreatedAt = seedDateValues(post.createdAt);
          batch.set(postRef, {
            author: post.author,
            stance: post.stance,
            body: post.body,
            createdAtMs: postCreatedAt.ms,
            createdAtText: postCreatedAt.text,
            createdBy: state.authUid,
            isQuestion: Boolean(post.isQuestion),
            status: "visible",
            likeCount: Number(post.likeCount || 0),
            reportCount: Number(post.reportCount || 0)
          });
        });
      });

      await batch.commit();
      showToast("初期スレッドを投入しました");
    } catch (error) {
      handleActionError(error, "初期スレッドの投入に失敗しました。");
    }
  }

  function updateRiskFor(input) {
    const target = input.id.startsWith("reply")
      ? dom.replyRisk
      : input.id.startsWith("modal")
        ? dom.modalRisk
        : dom.askRisk;
    const value = input.value || "";
    const risk = riskMessage(value);
    if (risk.warn) showRisk(target, risk.message, risk.block);
    else hideRisk(target);
  }

  function matchedWords(text, words) {
    const target = String(text || "").normalize("NFKC").toUpperCase();
    return words.filter((word) => target.includes(word.normalize("NFKC").toUpperCase()));
  }

  function collectHits(text) {
    const compact = String(text || "").normalize("NFKC");
    const blockHits = matchedWords(compact, blockWords);
    blockPatterns.forEach(({ re, label }) => {
      if (re.test(compact) && !blockHits.includes(label)) blockHits.push(label);
    });
    const softHits = matchedWords(compact, softWords)
      .filter((word) => !blockHits.some((strong) => strong.includes(word)));
    return { blockHits, softHits };
  }

  function riskMessage(text) {
    const hits = collectHits(text);
    if (hits.blockHits.length) {
      return {
        warn: true,
        block: true,
        message: `【投稿前のお願い】「${hits.blockHits.join("、")}」が含まれています。個人の特定・攻撃・連絡先の交換につながるおそれがあるため、この部分を書き直すと投稿できます。`
      };
    }
    if (hits.softHits.length) {
      return {
        warn: true,
        block: false,
        message: `「${hits.softHits.join("、")}」という言葉が含まれています。そのまま投稿できますが、特定の個人やクラブへの攻撃・特定につながらない表現か、送信前にもう一度見直してください。`
      };
    }
    if (text.length > 0 && text.length < 18) {
      return {
        warn: true,
        block: false,
        message: "内容が短いと誤解されやすくなります。状況と相談したいことを少し補足すると回答が集まりやすくなります。"
      };
    }
    return { warn: false, block: false, message: "" };
  }

  function showRisk(target, message, isBlock) {
    target.textContent = message;
    target.classList.add("show");
    target.classList.toggle("block", Boolean(isBlock));
  }

  function hideRisk(target) {
    target.textContent = "";
    target.classList.remove("show", "block");
  }

  function setTab(name) {
    document.querySelectorAll(".section").forEach((section) => section.classList.remove("active"));
    document.getElementById(`section-${name}`)?.classList.add("active");
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.classList.toggle("active", button.dataset.tab === name);
    });
    if (name !== "read") dom.shell.classList.remove("detail-open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function syncHashRoute() {
    if (window.location.hash === "#admin") setTab("admin");
  }

  function openAskModal() {
    dom.modal.classList.add("show");
    dom.modal.setAttribute("aria-hidden", "false");
    setTimeout(() => document.getElementById("modal-title-input").focus(), 50);
  }

  function closeAskModal() {
    dom.modal.classList.remove("show");
    dom.modal.setAttribute("aria-hidden", "true");
  }

  // window.confirm の代わりに使う、アプリ内の確認モーダル。
  // JSを止めないので、表示中もFirebaseの接続は維持される。
  function confirmDialog(message, confirmLabel) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "modal show";

      const card = document.createElement("div");
      card.className = "modal-card";
      card.setAttribute("role", "alertdialog");
      card.setAttribute("aria-modal", "true");

      const head = document.createElement("div");
      head.className = "modal-head";
      const title = document.createElement("h2");
      title.textContent = "確認";
      head.append(title);

      const body = document.createElement("div");
      body.style.padding = "16px";
      body.style.display = "grid";
      body.style.gap = "14px";

      const text = document.createElement("p");
      text.style.margin = "0";
      text.style.fontSize = "14px";
      text.style.lineHeight = "1.7";
      text.style.fontWeight = "700";
      text.textContent = message;

      const buttons = document.createElement("div");
      buttons.style.display = "flex";
      buttons.style.gap = "8px";
      buttons.style.justifyContent = "flex-end";
      buttons.style.flexWrap = "wrap";

      const cancel = document.createElement("button");
      cancel.className = "ghost-btn";
      cancel.type = "button";
      cancel.textContent = "キャンセル";

      const okBtn = document.createElement("button");
      okBtn.className = "danger-btn";
      okBtn.type = "button";
      okBtn.textContent = confirmLabel || "実行する";

      function done(result) {
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        resolve(result);
      }

      function onKey(event) {
        if (event.key === "Escape") done(false);
      }

      cancel.addEventListener("click", () => done(false));
      okBtn.addEventListener("click", () => done(true));
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) done(false);
      });
      document.addEventListener("keydown", onKey);

      buttons.append(cancel, okBtn);
      body.append(text, buttons);
      card.append(head, body);
      overlay.append(card);
      document.body.append(overlay);
      setTimeout(() => okBtn.focus(), 30);
    });
  }

  function setPostingState(enabled) {
    [dom.replyForm, dom.askForm, dom.modalForm].forEach((form) => {
      Array.from(form.querySelectorAll("input, textarea, select, button")).forEach((field) => {
        field.disabled = !enabled;
      });
    });
    dom.openAskButtons.forEach((button) => {
      button.disabled = !enabled;
    });
  }

  function setStatus(type, message) {
    dom.statusBar.className = `status-bar ${type}`;
    dom.statusBar.textContent = message;
  }

  function setStatusConnected() {
    if (state.banned) {
      setStatus("error", "この端末の投稿権限は停止されています。閲覧のみ可能です。");
      return;
    }
    setStatus("ok", state.isAdmin
      ? "管理者として接続しました。投稿の非表示とBANを実行できます。"
      : "全国共通DBに接続しました。投稿・回答・共感・通報は全員に共有されます。");
  }

  // 権限エラーとインデックス未作成は再試行しても直らないので、それ以外だけ自動再接続する
  function isRetryableStreamError(error) {
    const code = String(error?.code || "");
    return !code.includes("permission-denied") && !code.includes("failed-precondition");
  }

  function scheduleStreamRetry(kind, resubscribe) {
    if (streamRetries[kind] >= 5) return false;
    streamRetries[kind] += 1;
    clearTimeout(retryTimers[kind]);
    retryTimers[kind] = setTimeout(() => {
      retryTimers[kind] = null;
      if (!db || !state.firebaseReady) return;
      resubscribe();
    }, Math.min(20000, 4000 * streamRetries[kind]));
    return true;
  }

  function clearStreamRetries() {
    clearTimeout(retryTimers.threads);
    clearTimeout(retryTimers.posts);
    retryTimers.threads = null;
    retryTimers.posts = null;
    streamRetries.threads = 0;
    streamRetries.posts = 0;
  }

  function canPost() {
    return Boolean(state.firebaseReady && state.authReady && db && auth && state.authUid && !state.banned);
  }

  function ensurePostingReady() {
    if (canPost()) return true;
    showToast("Firebase接続が整うまで投稿できません");
    return false;
  }

  function ensureAdminReady() {
    if (state.isAdmin && db && auth && state.authUid) return true;
    showToast("管理者ログインが必要です");
    return false;
  }

  function createInfoCard(titleText, copyTextValue) {
    const card = document.createElement("div");
    card.className = "safe-card";
    const title = document.createElement("h3");
    title.textContent = titleText;
    const copy = document.createElement("p");
    copy.textContent = copyTextValue;
    card.append(title, copy);
    return card;
  }

  function badgeClass(category) {
    if (category === "コーチ・指導" || category === "親同士") return "badge coral";
    if (category === "現役選手" || category === "指導者") return "badge navy";
    if (category === "スランプ") return "badge green";
    return "badge";
  }

  function normalize(text) {
    return String(text || "").toLowerCase().normalize("NFKC").replace(/\s+/g, "");
  }

  function shortDate(value) {
    return String(value || "").replace(/^2026-/, "");
  }

  function nowValues() {
    const date = new Date();
    return {
      ms: date.getTime(),
      text: formatDate(date)
    };
  }

  function seedDateValues(text) {
    const normalized = String(text).replace(" ", "T") + ":00";
    const parsed = new Date(normalized);
    return {
      ms: Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime(),
      text
    };
  }

  function formatDate(date) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function normalizeThread(doc) {
    const data = doc.data() || {};
    return {
      id: doc.id,
      category: String(data.category || ""),
      title: String(data.title || ""),
      author: String(data.author || "匿名"),
      stance: String(data.stance || "匿名"),
      excerpt: String(data.excerpt || ""),
      createdAtMs: Number(data.createdAtMs || 0),
      createdAtText: String(data.createdAtText || ""),
      updatedAtMs: Number(data.updatedAtMs || data.createdAtMs || 0),
      updatedAtText: String(data.updatedAtText || data.createdAtText || ""),
      replyCount: Number(data.replyCount || 0),
      viewCount: Number(data.viewCount || 0),
      reportCount: Number(data.reportCount || 0),
      status: String(data.status || "visible"),
      createdBy: String(data.createdBy || "")
    };
  }

  function normalizePost(doc) {
    const data = doc.data() || {};
    return {
      id: doc.id,
      author: String(data.author || "匿名"),
      stance: String(data.stance || "匿名"),
      body: String(data.body || ""),
      createdAtMs: Number(data.createdAtMs || 0),
      createdAtText: String(data.createdAtText || ""),
      likeCount: Number(data.likeCount || 0),
      reportCount: Number(data.reportCount || 0),
      isQuestion: Boolean(data.isQuestion),
      status: String(data.status || "visible"),
      createdBy: String(data.createdBy || "")
    };
  }

  function getFirebaseConfig() {
    const config = window.SWIM_QA_FIREBASE_CONFIG;
    if (!config || typeof config !== "object") return null;
    const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];
    for (const key of requiredKeys) {
      const value = String(config[key] || "").trim();
      if (!value || value.includes("YOUR_")) return null;
    }
    return config;
  }

  function keyFor(threadId, postId) {
    return `${threadId}:${postId}`;
  }

  function shortUserId(userId) {
    const text = String(userId || "");
    if (text.length <= 12) return text || "不明";
    return `${text.slice(0, 6)}...${text.slice(-4)}`;
  }

  function indexAwareErrorMessage(error, fallback) {
    if (String(error?.code || "").includes("failed-precondition")) {
      return "検索用インデックスが未作成です。開発者ツールのコンソールに出るリンクを開いて「作成」を押し、数分待ってから再読み込みしてください。";
    }
    return fallback;
  }

  function handleConnectionError(error, message) {
    console.error(error);
    state.firebaseReady = false;
    state.authReady = false;
    state.authUid = null;
    setPostingState(false);
    setStatus("error", message);
  }

  function handleActionError(error, message) {
    console.error(error);
    showToast(message);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => dom.toast.classList.remove("show"), 2400);
  }
})();
