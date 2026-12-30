const SITE = "https://www.bowwwl.com";
const GAP_MS = 350;
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" };

type Ball = { name: string; brand: string; group: string; core: string; released: string; usbc: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[.'’!()²]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

async function isImage(url: string): Promise<boolean> {
  const res = await fetch(url, { method: "HEAD", headers: UA });
  return res.ok && (res.headers.get("content-type") ?? "").startsWith("image/");
}

async function fromBallPage(ball: Ball): Promise<string | null> {
  const res = await fetch(`${SITE}/bowling-ball-database/${slug(ball.brand)}/${slug(ball.name)}`, { headers: UA });
  if (!res.ok) return null;
  const hit = (await res.text()).match(/\/sites\/default\/files\/styles\/[a-z_]+\/public\/(cores\/[^"?]+)/);
  return hit ? `${SITE}/sites/default/files/${hit[1]}` : null;
}

const dataDir = new URL("../data/", import.meta.url);
const { balls } = (await Bun.file(new URL("balls.json", dataDir)).json()) as { balls: Ball[] };
const outFile = Bun.file(new URL("cores.json", dataDir));
const found: Record<string, string> = (await outFile.exists()) ? await outFile.json() : {};

const inScope = balls.filter((b) => b.core && (b.group !== "기타 브랜드" || ["Lord Field", "Swag", "Lane Masters", "Legends"].includes(b.brand)));
const byCore = new Map<string, Ball[]>();
for (const ball of inScope) {
  const key = `${ball.brand}|${ball.core}`;
  byCore.set(key, [...(byCore.get(key) ?? []), ball]);
}
const retry = process.argv.includes("--retry");
const newestFirst = (a: Ball, b: Ball) => (b.released || b.usbc).localeCompare(a.released || a.usbc);
const todo = [...byCore].filter(([key]) => (retry ? found[key] === "" : !(key in found)))
  .sort((a, b) => newestFirst([...a[1]].sort(newestFirst)[0], [...b[1]].sort(newestFirst)[0]));
const pageBudget = Number(process.argv[2] ?? 400);
let pagesUsed = 0;

for (const [key, group] of todo) {
  const [brand, core] = key.split("|");
  const base = slug(core).replace(/-(core|weight-block)$/, "");
  let url: string | null = null;
  if (retry) {
    const names = new Set<string>();
    for (const ball of [...group].sort(newestFirst).slice(1)) {
      if (names.size === 3 || pagesUsed >= pageBudget) break;
      if (names.has(ball.name)) continue;
      names.add(ball.name);
      pagesUsed++;
      await sleep(GAP_MS);
      url = await fromBallPage(ball);
      if (url) break;
    }
    found[key] = url ?? "";
    continue;
  }
  for (const guess of [`${slug(brand)}-${base}-core`, `${slug(brand)}-${base}`, `${base}-core`]) {
    const candidate = `${SITE}/sites/default/files/cores/${guess}.png`;
    await sleep(GAP_MS);
    if (await isImage(candidate)) { url = candidate; break; }
  }
  if (!url && pagesUsed < pageBudget) {
    const newest = [...group].sort(newestFirst)[0];
    pagesUsed++;
    await sleep(GAP_MS);
    url = await fromBallPage(newest);
  }
  found[key] = url ?? "";
  if (Object.keys(found).length % 25 === 0) await Bun.write(outFile, JSON.stringify(found));
}

await Bun.write(outFile, JSON.stringify(found));
const hit = Object.values(found).filter(Boolean).length;
const ballsCovered = inScope.filter((b) => found[`${b.brand}|${b.core}`]).length;
console.log(`코어 ${Object.keys(found).length}종 중 그림 ${hit}종, 공 ${inScope.length}개 중 ${ballsCovered}개에 그림 있음 (공 페이지 조회 ${pagesUsed}회)`);
