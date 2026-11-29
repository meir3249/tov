/// make the service worker up-to-date
self.addEventListener("install", (_event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
///

self.addEventListener("push", function (event) {
  // extract server's "push text message"
  console.log("sw event", event);
  const text = event.data ? event.data.text() : "התראה חדשה!";

  event.waitUntil(
    self.registration.showNotification("נקודה טובה", {
      body: text,
      dir: "rtl",
      lang: "he",
      // icon: "/icons/icon-192.png", // todo: add icon - PNG only!
      // badge: "/icons/badge-72.png"  // todo: add monochromatic badge for android
    }),
  );
});
