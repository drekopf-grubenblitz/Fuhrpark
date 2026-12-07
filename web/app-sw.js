"use strict";

// Keep private pages and authenticated records out of the service worker cache.
self.addEventListener("install",event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event => {
  if (event.request.mode === "navigate" && new URL(event.request.url).origin === self.location.origin) {
    event.respondWith(fetch(event.request).catch(() => new Response(
      "Die Fuhrpark-App benötigt eine Internetverbindung.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}}
    )));
  }
});
