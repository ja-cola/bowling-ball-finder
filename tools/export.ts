const SITE = "https://polyester-niece-2a4.notion.site/api/v3/";
const SPACE = "087b9dd6-abd0-81da-b976-0003fd94e643";
const COLLECTION = "444b9dd6-abd0-80f0-a7eb-000be325cb91";
const VIEW = "444b9dd6-abd0-80b3-92af-000c95b38c24";
const PAGE = "560b9dd6-abd0-83c1-aa54-0142ad16138e";
const GAP_MS = 700;

type Rec = { id: string; alive?: boolean; properties?: Record<string, unknown[][]> };
type Schema = Record<string, { name: string; type: string }>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unwrap = <T>(v: { value?: { value?: T } | T } | undefined): T | undefined =>
  (v?.value as { value?: T })?.value ?? (v?.value as T | undefined);

async function post(endpoint: string, body: unknown): Promise<any> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(SITE + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status < 500) throw new Error(`${endpoint} ${res.status}`);
    await sleep(15_000 * (attempt + 1));
  }
  throw new Error(`${endpoint}: 요청 제한이 풀리지 않음`);
}

const chunk = await post("loadPageChunk", {
  pageId: PAGE, limit: 100, cursor: { stack: [] }, chunkNumber: 0, verticalColumns: false,
});
const schema = unwrap<{ schema: Schema }>(chunk.recordMap.collection[COLLECTION])!.schema;
const pid = (name: string) => {
  const hit = Object.entries(schema).find(([, s]) => s.name === name);
  if (!hit) throw new Error(`도감에 '${name}' 칸이 없음`);
  return hit[0];
};

await sleep(GAP_MS);
const query = await post("queryCollection", {
  collection: { id: COLLECTION, spaceId: SPACE },
  collectionView: { id: VIEW, spaceId: SPACE },
  loader: { type: "reducer", reducers: { r: { type: "results", limit: 10000 } }, searchQuery: "", userTimeZone: "Asia/Seoul" },
});
const ids: string[] = query.result.reducerResults.r.blockIds;
const records = new Map<string, Rec>();
for (const id of ids) {
  const rec = unwrap<Rec>(query.recordMap.block?.[id]);
  if (rec) records.set(id, rec);
}
const missing = ids.filter((id) => !records.has(id));
for (let i = 0; i < missing.length; i += 90) {
  await sleep(GAP_MS);
  const part = missing.slice(i, i + 90);
  const synced = await post("syncRecordValuesMain", {
    requests: part.map((id) => ({ pointer: { table: "block", id }, version: -1 })),
  });
  for (const id of part) {
    const rec = unwrap<Rec>(synced.recordMap.block?.[id]);
    if (rec) records.set(id, rec);
  }
}

const text = (rec: Rec, name: string): string => {
  const value = rec.properties?.[name === "이름" ? "title" : pid(name)];
  if (!value) return "";
  const mark = (value[0]?.[1] as unknown[][] | undefined)?.[0] as [string, { start_date?: string }] | undefined;
  if (mark && mark[0] === "d") return mark[1].start_date ?? "";
  return value.map((seg) => seg[0]).join("");
};
const num = (rec: Rec, name: string): number | null => {
  const raw = text(rec, name);
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};
const splitName = (title: string) => {
  const at = title.lastIndexOf(" (");
  return at > 0 && title.endsWith(")") && /[가-힣]/.test(title.slice(at))
    ? { en: title.slice(0, at), ko: title.slice(at + 2, -1) }
    : { en: title, ko: "" };
};

const balls = ids
  .map((id) => records.get(id))
  .filter((rec): rec is Rec => !!rec && rec.alive !== false)
  .map((rec) => {
    const { en, ko } = splitName(text(rec, "이름"));
    return {
      id: rec.id.replace(/-/g, ""),
      name: en,
      ko,
      brand: text(rec, "브랜드"),
      group: text(rec, "계열사"),
      released: text(rec, "출시일"),
      usbc: text(rec, "USBC 승인일"),
      cover: text(rec, "외피"),
      coverstock: text(rec, "커버스톡"),
      finish: text(rec, "출고 마감"),
      core: text(rec, "코어 이름"),
      coreType: text(rec, "코어 형태"),
      rg: num(rec, "RG"),
      diff: num(rec, "디퍼렌셜"),
      mb: num(rec, "매스바이어스"),
      grade: text(rec, "등급"),
      status: text(rec, "판매 상태"),
      lane: text(rec, "제조사 권장 레인"),
      pick: text(rec, "추천 픽"),
      note: text(rec, "한줄평"),
      memo: text(rec, "메모"),
      photo: (rec.properties?.[pid("사진")]?.[0]?.[0] as string | undefined) ?? "",
      source: text(rec, "출처"),
    };
  });

if (balls.length !== ids.length) throw new Error(`읽은 공 ${balls.length}개가 도감 ${ids.length}개와 다름`);

const out = new URL("../data/balls.json", import.meta.url);
await Bun.write(out, JSON.stringify({ exported: new Date().toISOString().slice(0, 10), count: balls.length, balls }));
const withSpec = balls.filter((b) => b.rg !== null && b.diff !== null).length;
console.log(`공 ${balls.length}개 (RG·디퍼렌셜 있는 공 ${withSpec}개) -> data/balls.json`);
