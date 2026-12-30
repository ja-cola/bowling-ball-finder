const SITES: Record<string, string> = {
  Brunswick: "https://brunswickbowling.com",
  Radical: "https://radicalbowling.com",
  DV8: "https://dv8bowling.com",
};
const GAP_MS = 400;
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" };

type Ball = { id: string; name: string; brand: string; core: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const squash = (s: string) => decodeURIComponent(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");

const dataDir = new URL("../data/", import.meta.url);
const { balls } = (await Bun.file(new URL("balls.json", dataDir)).json()) as { balls: Ball[] };
const outFile = Bun.file(new URL("cores.json", dataDir));
const found: Record<string, string> = await outFile.json();

let pages = 0, matched = 0, added = 0;
for (const [brand, site] of Object.entries(SITES)) {
  const mine = balls.filter((b) => b.brand === brand);
  const sitemap = await (await fetch(`${site}/sitemaps-1-section-bowlerProducts-1-sitemap.xml`, { headers: UA })).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+\/products\/balls\/[^/<]+\/[^/<]+)<\/loc>/g)].map((m) => m[1]);
  for (const url of urls) {
    const slug = squash(url.split("/").pop()!);
    const same = mine.filter((b) => squash(b.name) === slug);
    if (!same.length) continue;
    const open = same.filter((b) => !found[`#${b.id}`] && !(b.core && found[`${b.brand}|${b.core}`]));
    if (!open.length) continue;
    await sleep(GAP_MS);
    const res = await fetch(url, { headers: UA });
    pages++;
    if (!res.ok) continue;
    const images = [...(await res.text()).matchAll(/https:\/\/[^"'\s)]+\.(?:png|jpe?g|webp)/gi)].map((m) => m[0]);
    const core = images.find((u) => /[_-]core[_-]/i.test(u) && !/dynamicore/i.test(u));
    if (!core) continue;
    matched++;
    for (const ball of open) {
      found[`#${ball.id}`] = core;
      if (ball.core && !found[`${ball.brand}|${ball.core}`]) found[`${ball.brand}|${ball.core}`] = core;
      added++;
    }
  }
  await Bun.write(outFile, JSON.stringify(found));
}
console.log(`공식 페이지 ${pages}쪽 조회, 코어 그림 ${matched}쪽에서 찾음, 공 ${added}개에 추가`);
