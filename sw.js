const CACHE = "ballog";
const WAIT_MS = 1200;
// 인터넷이 느린 것을 알면 잠시 동안은 기다리지 않고 저장해 둔 것을 바로 쓴다
let slowUntil = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const versionOf = (html) => html.match(/app\.js\?v=(\w+)/)?.[1];

// 새 화면은 그 화면이 쓰는 파일까지 받은 뒤에 저장한다. 인터넷이 끊겨도 화면과 파일의 짝이 맞는다
async function savePage(cache, key, res) {
  const version = versionOf(await res.clone().text());
  const files = ["app.js", "physics.js", "styles.css"].map((name) => new URL(`${name}?v=${version}`, key).href);
  await Promise.all(files.map(async (url) => { if (!(await cache.match(url))) await cache.add(url); }));
  await cache.put(key, res);
  for (const old of await cache.keys()) if (old.url.includes("?v=") && !old.url.endsWith(`?v=${version}`)) await cache.delete(old);
}

async function respond(e, url) {
  const cache = await caches.open(CACHE);
  if (url.searchParams.has("v")) {
    const hit = await cache.match(url.href);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok) e.waitUntil(cache.put(url.href, res.clone()));
    return res;
  }
  const key = url.origin + url.pathname, hit = await cache.match(key);
  const asked = Date.now();
  const fresh = fetch(e.request).then((res) => {
    if (Date.now() - asked < WAIT_MS) slowUntil = 0;
    const copy = res.clone();
    if (res.ok) e.waitUntil((e.request.mode === "navigate" ? savePage(cache, key, copy) : cache.put(key, copy)).catch(() => {}));
    return res;
  });
  if (!hit) return fresh;
  e.waitUntil(fresh.catch(() => {}));
  // 공 사진은 거의 안 바뀌므로 저장해 둔 것을 먼저 쓴다. 바뀐 사진은 다음에 열 때 보인다
  if (url.pathname.includes("/thumbs/") || url.pathname.includes("/photos/") || Date.now() < slowUntil) return hit;
  let timer = 0;
  const late = new Promise((done) => {
    timer = setTimeout(() => { slowUntil = Date.now() + 20000; done(hit); }, WAIT_MS);
  });
  // 제때 답이 오면 타이머를 꺼서 느린 인터넷으로 여기지 않게 한다
  return Promise.race([fresh.catch(() => hit).then((res) => { clearTimeout(timer); return res; }), late]);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && url.origin === location.origin) e.respondWith(respond(e, url));
});
