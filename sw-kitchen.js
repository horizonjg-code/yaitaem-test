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

const messaging = firebase.messaging();

// รับแจ้งเตือนเบื้องหลังเมื่อปิดหน้าจอหรือพับแอปอยู่ (ไม่เด้งซ้อนถ้าเปิดหน้าจอครัวค้างไว้)
messaging.onBackgroundMessage(function(payload) {
  return clients.matchAll({ type: "window", includeUncontrolled: true }).then(function(clientList) {
    for (let i = 0; i < clientList.length; i++) {
      const c = clientList[i];
      if (c.url.indexOf("kitchen.html") !== -1 && (c.visibilityState === "visible" || c.focused)) {
        return;
      }
    }

    const notifTitle = (payload && payload.notification && payload.notification.title) || "ออเดอร์ใหม่ - ร้านยายแต้ม";
    const notifBody = (payload && payload.notification && payload.notification.body) || "มีรายการอาหารเข้าครัว แตะเพื่อเปิดดู";
    const targetUrl = (payload && payload.data && payload.data.url) || "./kitchen.html";

    return self.registration.showNotification(notifTitle, {
      body: notifBody,
      icon: "images/kitchen-icon.png",
      badge: "images/kitchen-icon.png",
      tag: "yaitaem-kitchen-order",
      renotify: true,
      vibrate: [300, 150, 300, 150, 300],
      data: { url: targetUrl }
    });
  });
});

// เมื่อแตะที่แบนเนอร์แจ้งเตือน ให้เด้งเปิดหน้าแอปจอครัวและเล่นเสียงกระดิ่งเอกลักษณ์ทันที
self.addEventListener("notificationclick", function(event) {
  event.notification.close();
  const baseUrl = (event.notification && event.notification.data && event.notification.data.url) || "./kitchen.html";
  const targetUrl = baseUrl + (baseUrl.indexOf("?") === -1 ? "?from_push=1" : "&from_push=1");

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function(clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url.indexOf("kitchen.html") !== -1 && "focus" in client) {
          client.postMessage({ type: "PLAY_KITCHEN_CHIME" });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
