/**
 * Firebase Cloud Messaging Web Push Service Worker
 * (firebase-messaging-sw.js)
 *
 * - 通知許可済みのお客様へ、バックグラウンドで店舗からの新着通知を表示
 * - 通知タップ時に該当する商品・お知らせページへ自動遷移
 */
/* eslint-disable no-undef */
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDEgtFVzUglY_pf6iLVAUH7Qj6Y7dgAigE",
  authDomain: "goengirl-95ce6.firebaseapp.com",
  projectId: "goengirl-95ce6",
  storageBucket: "goengirl-95ce6.firebasestorage.app",
  messagingSenderId: "141281374991",
  appId: "1:141281374991:web:11fd07ebf2801a908b047a"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || payload?.data?.title || "のんのん屋";
  const body = payload?.notification?.body || payload?.data?.body || "新着情報があります！";
  const targetUrl = payload?.data?.url || payload?.fcmOptions?.link || "/store-app/?store=C007";
  const tag = payload?.data?.tag || `goen-store-${payload?.data?.storeId || "C007"}-${payload?.data?.notificationId || Date.now()}`;

  return self.registration.showNotification(title, {
    body,
    icon: payload?.notification?.icon || "/store-app/img/app-icon.svg",
    badge: "/store-app/img/app-icon.svg",
    tag,
    renotify: false,
    data: { url: targetUrl }
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url || "/store-app/?store=C007";
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin + "/store-app") && "focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
