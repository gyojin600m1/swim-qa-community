window.SWIM_QA_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAk8YPjnS3WYkIiYyzwZ8x22wJMRnhjRgs",
  authDomain: "swim-qa-japan.firebaseapp.com",
  projectId: "swim-qa-japan",
  appId: "1:95717334284:web:0633cb4e32a3d323bcbd29",
  messagingSenderId: "95717334284",
  storageBucket: "swim-qa-japan.firebasestorage.app"
};

window.SWIM_QA_OPTIONS = {
  appName: "swim-qa-live",
  // reportThreshold はFirestoreルール側の数値(3)と一致必須。
  // threadLimit / postLimit はルール上限(120 / 200)以下にすること。
  reportThreshold: 3,
  threadLimit: 30,
  postLimit: 80,
  bootstrapSeedOnEmpty: false,
  // App Check(ロボット対策)。reCAPTCHA v3のサイトキーを入れると有効になる。空のままなら無効。
  appCheckSiteKey: ""
};
