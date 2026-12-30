const API = "https://www.bowlersmart.com/wp-json/wc/store/v1/products";
const GAP_MS = 500;
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", Accept: "application/json" };
const SHOP_WORDS = new Set(["bowling", "bowing", "ball", "balls", "overseas", "x", "blem", "xblem", "international", "nib", "new", "prodrilled", "undrilled"]);

type Ball = { id: string; name: string; brand: string; group: string; core: string; released: string; usbc: string };
type Product = { name: string; images: { src: string; name?: string; alt?: string }[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const words = (s: string) => s.toLowerCase().replace(/&amp;|&/g, " and ").replace(/!q/g, "iq").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

function sameBall(ball: Ball, product: Product): boolean {
  const want = words(`${ball.brand} ${ball.name}`);
  const got = words(product.name);
  const rest = [...got];
  for (const w of want) {
    const at = rest.indexOf(w);
    if (at < 0) return false;
    rest.splice(at, 1);
  }
  return rest.every((w) => SHOP_WORDS.has(w));
}

const dataDir = new URL("../data/", import.meta.url);
const { balls } = (await Bun.file(new URL("balls.json", dataDir)).json()) as { balls: Ball[] };
const outFile = Bun.file(new URL("cores.json", dataDir));
const found: Record<string, string> = await outFile.json();

const since = process.argv[2] ?? "2020";
const has = (b: Ball) => Boolean(found[`#${b.id}`] || (b.core && found[`${b.brand}|${b.core}`]));
const todo = balls
  .filter((b) => (b.group !== "기타 브랜드" || ["Lord Field", "Swag", "Lane Masters", "Legends"].includes(b.brand)) && (b.released || b.usbc || "") >= since)
  .sort((a, b) => (b.released || b.usbc).localeCompare(a.released || a.usbc));

let asked = 0, matched = 0, added = 0, failed = 0;
for (const ball of todo) {
  if (has(ball)) continue;
  await sleep(GAP_MS);
  asked++;
  const res = await fetch(`${API}?search=${encodeURIComponent(`${ball.brand} ${ball.name}`)}&per_page=8`, { headers: UA });
  if (!res.ok) {
    failed++;
    if (res.status === 429 || res.status === 403) { await sleep(20_000); }
    continue;
  }
  const product = ((await res.json()) as Product[]).find((p) => sameBall(ball, p));
  if (!product) continue;
  matched++;
  const core = product.images.find((img) => /core|weight.?block/i.test(`${img.src.split("/").pop()} ${img.name ?? ""} ${img.alt ?? ""}`));
  if (!core) continue;
  found[`#${ball.id}`] = core.src;
  if (ball.core && !found[`${ball.brand}|${ball.core}`]) found[`${ball.brand}|${ball.core}`] = core.src;
  added++;
  if (added % 20 === 0) await Bun.write(outFile, JSON.stringify(found));
}
await Bun.write(outFile, JSON.stringify(found));
console.log(`BowlersMart 조회 ${asked}건, 같은 공 ${matched}건, 코어 그림 추가 ${added}건, 실패 ${failed}건`);
