const WOO = ["https://bowling-shop.de", "https://ml-bowling.de"];
const GAMBIO = ["https://www.bowling-shop-berlin24.eu", "https://www.balldealers.de"];
const GAP_MS = 600;
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" };
const SHOP_WORDS = new Set(["bowling", "bowlingball", "bowlingkugel", "kugel", "ball", "balls", "overseas", "international", "x", "blem", "reaktiv", "reactive", "html", "the", "und", "neu", "new", "lbs", "lb"]);

type Ball = { id: string; name: string; brand: string; group: string; core: string; released: string; usbc: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const words = (s: string) => decodeURIComponent(s).toLowerCase().replace(/&amp;|&/g, " and ").replace(/!q/g, "iq").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const isCore = (url: string) => /core|kern/i.test(decodeURIComponent(url.split("/").pop() ?? ""));

function sameBall(ball: Ball, title: string): boolean {
  const rest = words(title.split("|")[0]);
  for (const w of words(`${ball.brand} ${ball.name}`)) {
    const at = rest.indexOf(w);
    if (at < 0) return false;
    rest.splice(at, 1);
  }
  return rest.every((w) => SHOP_WORDS.has(w) || /^\d+$/.test(w));
}

async function text(url: string): Promise<string> {
  await sleep(GAP_MS);
  const res = await fetch(url, { headers: UA });
  return res.ok ? res.text() : "";
}

async function fromWoo(site: string, ball: Ball): Promise<string | null> {
  const body = await text(`${site}/wp-json/wc/store/v1/products?search=${encodeURIComponent(`${ball.brand} ${ball.name}`)}&per_page=8`);
  if (!body.startsWith("[")) return null;
  const products = JSON.parse(body) as { name: string; images: { src: string }[] }[];
  const product = products.find((p) => sameBall(ball, p.name));
  return product?.images.map((i) => i.src).find(isCore) ?? null;
}

async function fromGambio(site: string, ball: Ball): Promise<string | null> {
  const list = await text(`${site}/advanced_search_result.php?keywords=${encodeURIComponent(ball.name)}`);
  const links = [...new Set([...list.matchAll(/href="(https?:\/\/[^"]+\.html)"/g)].map((m) => m[1]))];
  const link = links.find((u) => sameBall(ball, u.split("/").pop()!.replace(/\.html$/, "")));
  if (!link) return null;
  const page = await text(link);
  const image = [...page.matchAll(/(?:href|src)="([^"]*images\/product_images\/original_images\/[^"]+)"/g)].map((m) => m[1]).find(isCore);
  return image ? new URL(image, site).href : null;
}

const dataDir = new URL("../data/", import.meta.url);
const { balls } = (await Bun.file(new URL("balls.json", dataDir)).json()) as { balls: Ball[] };
const outFile = Bun.file(new URL("cores.json", dataDir));
const found: Record<string, string> = await outFile.json();
const triedFile = Bun.file(new URL("../_코어_매장_조회기록.json", import.meta.url));
const tried = new Set<string>((await triedFile.exists()) ? await triedFile.json() : []);
const since = process.argv[2] ?? "2020";
const has = (b: Ball) => Boolean(found[`#${b.id}`] || (b.core && found[`${b.brand}|${b.core}`]));
const todo = balls
  .filter((b) => (b.group !== "기타 브랜드" || ["Lord Field", "Swag", "Lane Masters", "Legends"].includes(b.brand)) && (b.released || b.usbc || "") >= since)
  .sort((a, b) => (b.released || b.usbc).localeCompare(a.released || a.usbc));
if (process.argv.includes("--oldest")) todo.reverse();

let asked = 0, added = 0;
const bySite: Record<string, number> = {};
for (const ball of todo) {
  if (has(ball) || tried.has(ball.id)) continue;
  asked++;
  tried.add(ball.id);
  if (asked % 10 === 0) await Bun.write(triedFile, JSON.stringify([...tried]));
  let url: string | null = null;
  for (const site of WOO) { url = await fromWoo(site, ball).catch(() => null); if (url) { bySite[site] = (bySite[site] ?? 0) + 1; break; } }
  if (!url) for (const site of GAMBIO) { url = await fromGambio(site, ball).catch(() => null); if (url) { bySite[site] = (bySite[site] ?? 0) + 1; break; } }
  if (!url) continue;
  found[`#${ball.id}`] = url;
  if (ball.core && !found[`${ball.brand}|${ball.core}`]) found[`${ball.brand}|${ball.core}`] = url;
  added++;
  if (added % 10 === 0) await Bun.write(outFile, JSON.stringify(found));
}
await Bun.write(outFile, JSON.stringify(found));
await Bun.write(triedFile, JSON.stringify([...tried]));
console.log(`매장 조회 ${asked}개 공, 코어 그림 추가 ${added}개 ${JSON.stringify(bySite)}`);
