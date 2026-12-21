// Kill switch for the old Upptime (Sapper) service worker that was registered at <baseUrl>/service-worker.js.
// Browsers that visited the stock site pick this file up on their next update check, drop its caches,
// unregister it, and reload open tabs so they get the new page. Safe to keep; it does nothing for new visitors.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
    })(),
  );
});
