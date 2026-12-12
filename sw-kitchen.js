importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyChKUrLj3VWLGnJpX2FhmDAbdwTHIUyHSM",
  authDomain: "yaitaem.firebaseapp.com",
  databaseURL: "https://yaitaem-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "yaitaem",
  storageBucket: "yaitaem.firebasestorage.app",
  messagingSenderId: "684082092982",
  appId: "1:684082092982:web:696d55097f3f260490bf17",
  measurementId: "G-CPBEYNJ16N"
});

var messaging = firebase.messaging();
var lastKnownAppState = {
  isVisible: false,
  isSpeakingOrChiming: false,
  soundEnabled: false,
  updatedAt: 0
};

self.addEventListener("install", function(event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function(event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", function(event) {
  if (event.data && event.data.type === "KITCHEN_APP_STATE") {
    lastKnownAppState = {
      isVisible: Boolean(event.data.isVisible),
      isSpeakingOrChiming: Boolean(event.data.isSpeakingOrChiming),
      soundEnabled: Boolean(event.data.soundEnabled),
      updatedAt: Number(event.data.updatedAt) || Date.now()
    };
  }
});

messaging.onBackgroundMessage(function(payload) {
  var data = (payload && payload.data) ? payload.data : {};
  var title = data.title || "ออเดอร์ใหม่ - ร้านยายแต้ม";
  var body = data.body || "มีรายการสั่งอาหารใหม่เข้าครัว";

  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function(clientList) {
    var hasActiveForegroundPage = false;

    for (var i = 0; i < clientList.length; i++) {
      var client = clientList[i];
      var isFocusedOrVisible = (client.visibilityState === "visible") || Boolean(client.focused);
      if (isFocusedOrVisible) {
        hasActiveForegroundPage = true;
      }
      client.postMessage({
        type: "PLAY_KITCHEN_CHIME",
        customer: data.customer || "",
        totalQty: data.totalQty || ""
      });
    }

    var isRecentlyActiveState = (Date.now() - lastKnownAppState.updatedAt) < 12000 &&
      (lastKnownAppState.isVisible || lastKnownAppState.isSpeakingOrChiming);

    // ถ้าหน้าจอครัวเปิดค้างอยู่ หรือกำลังอ่านรายการ/เล่นกระดิ่งอยู่ ห้ามเด้งแบนเนอร์และเสียงซ้อนเด็ดขาด
    if (hasActiveForegroundPage || isRecentlyActiveState) {
      return Promise.resolve();
    }

    return self.registration.showNotification(title, {
      body: body,
      icon: "./images/kitchen-icon.png",
      badge: "./images/kitchen-icon.png",
      tag: "yaitaem-new-order",
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 150, 300, 150, 400],
      data: {
        url: "./kitchen.html?from_push=1"
      }
    });
  });
});

self.addEventListener("notificationclick", function(event) {
  event.notification.close();
  var targetUrl = (event.notification && event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : "./kitchen.html?from_push=1";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function(clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if (client.url.indexOf("kitchen.html") !== -1 && "focus" in client) {
          client.postMessage({ type: "PLAY_KITCHEN_CHIME" });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
