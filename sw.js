const CACHE = "ballog";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  // 공 사진은 거의 안 바뀌므로 저장해 둔 것을 먼저 쓴다. 바뀐 사진은 다음에 열 때 보인다
  if (url.pathname.includes("/thumbs/")) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(key);
      const fresh = fetch(e.request).then((res) => {
        if (res.ok) c.put(key, res.clone());
        return res;
      });
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }));
    return;
  }
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(key)) ?? Response.error()));
});
