import { bestLine, frictionMap, rollBall as rollOnLane, strikeOdds } from "./physics.js?v=20261231z344";

// 화면 파일(index.html)과 이 파일의 버전이 다르면 서로 안 맞는 짝이다. 옛 화면에 새 프로그램이 붙으면 시작하다 멈춘다. 저장해 둔 것을 지우고 한 번만 새로 받는다
const APP_V = "20261231z344";
// 시작이 어디까지 갔는지 적어 둔다. 시작에 실패하면 index.html의 안내가 이 단계를 보여 준다
window.ballogStep = "프로그램 시작";
{
  const pageV = document.querySelector('script[src*="app.js?v="]')?.src.match(/v=(\w+)/)?.[1];
  // 새로 받은 주소(?fresh=)에서는 되풀이하지 않는다. 표식을 저장하지 못하는 브라우저에서도 한 번으로 끝난다
  let tried = /[?&]fresh=/.test(location.search);
  // 표시는 이번 한 번만 쓰고 주소에서 지운다. 남아 있으면 이 탭과 즐겨찾기에서는 다음 판이 나와도 새로 받지 않는다
  if (tried) history.replaceState(history.state, "", location.pathname + location.hash);
  // 이 파일 아래쪽에 같은 이름의 sessionStorage가 따로 정의돼 있어, 여기서는 브라우저의 것을 직접 쓴다
  try { tried ||= window.sessionStorage.getItem("ballog-heal") === APP_V; } catch { /* 저장을 못 읽어도 주소로 가린다 */ }
  if (pageV && pageV !== APP_V && !tried) {
    try { window.sessionStorage.setItem("ballog-heal", APP_V); } catch { /* 가득 찼거나 막혀 있어도 새로 받기는 한다 */ }
    const go = () => location.replace(`${location.pathname}?fresh=${Date.now()}${location.hash}`);
    // 같은 주소(github.io)를 쓰는 다른 사이트의 것은 건드리지 않고 Ballog의 저장소와 등록만 지운다
    const here = new URL("./", location.href).href;
    Promise.all([globalThis.caches?.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("ballog")).map((k) => caches.delete(k)))), navigator.serviceWorker?.getRegistrations().then((rs) => Promise.all(rs.filter((r) => r.scope === here).map((r) => r.unregister())))]).then(go, go);
    throw new Error("Ballog: 화면과 프로그램의 버전이 달라 새로 받습니다");
  }
}

const PAGE_SIZE = 60;
const LANE_CHECKED = 92;
const HOOK_MORE = "공이 휘는 세기를 1~10점으로 매긴 거예요. 회사가 발표한 값이 아니라 Diff, 매스바이어스, RG, 외피, 표면으로 계산하고, 등급이나 회사 권장 레인이 확인된 공은 그쪽으로 절반(많아야 1.5점) 당겼어요. 비중은 bowlingball.com의 훅 점수(Perfect Scale) 44개와 등급이 확인된 공 2,000여 개에 맞췄어요. 같은 솔리드라도 커버스톡 제품마다 다른 차이는 못 나눠요. 구속이나 회전수, 지공에 따라서도 달라져요.";
const HOOK_SHORT = "HOOK은 임의로 만든 점수라 정확하지 않아요.";
const BAG_KEY = "bowling-bag";
const LANE_KEY = "bowling-lane";
const PROFILE_KEY = "bowling-profile";
const LINES_KEY = "bowling-lines";
const WISH_KEY = "bowling-wish";
const INTRO_KEY = "bowling-intro";
const PICK_KEY = "bowling-pick";
// 저장소가 막힌 브라우저(시크릿 창, 쿠키 차단)에서도 앱은 떠야 한다. 그때는 이 창이 열려 있는 동안만 메모리에 둔다
let memoryOnly = false;
const openStore = (name) => {
  try { const s = window[name]; s.setItem("ballog-probe", "1"); s.removeItem("ballog-probe"); return s; } catch {
    if (name === "localStorage") memoryOnly = true;
    const kept = new Map();
    return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); }, clear: () => kept.clear() };
  }
};
const localStorage = openStore("localStorage"), sessionStorage = openStore("sessionStorage");
const VIEW_KEY = "bowling-view";
// 코드로 움직이는 것의 시간과 곡선. styles.css의 --t-tap, --t-slow, --ease와 같은 값이다
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)", T_TAP = 150, T_SLOW = 450;
// EASE와 같은 곡선을 코드로 만든 이동에 쓴다: 지난 시간의 비율(0~1)을 간 거리의 비율로 바꾼다
const easeAt = (p) => { const at = (u, a, b) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u ** 2 * b + u ** 3; let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (at(mid, 0.2, 0.2) < p) lo = mid; else hi = mid; } return at((lo + hi) / 2, 0.8, 1); };
const NOTE_KEY = "bowling-notes";
const PATTERN_KEY = "bowling-patterns";
const SEEN_KEY = "bowling-seen";
const SEEN_MAX = 20;
const SOLD_IN_KOREA = new Set(["Lord Field", "Swag", "Lane Masters", "Legends"]);
const BRAND_ORDER = ["Storm", "Roto Grip", "Hammer", "Brunswick", "Motiv", "900 Global", "Ebonite", "Track", "Radical", "DV8", "Columbia 300", "Swag", "Lord Field", "Legends", "Lane Masters"];
// 검은 바탕에서 보이게 다듬은 로고. 파일 이름은 브랜드 이름을 소문자와 -로 바꾼 것
// 흰 글자 로고는 화이트 모드에서 안 보인다. 그 여덟 개는 어두운 글자로 바꾼 그림(logos/light)을 쓴다
const LIGHT_LOGOS = new Set(["900-global", "brunswick", "ebonite", "legends", "lord-field", "radical", "track", "lane-masters"]);
const brandLogo = (brand) => {
  const slug = brand.toLowerCase().replaceAll(" ", "-");
  return `logos/${document.documentElement.dataset.theme === "light" && LIGHT_LOGOS.has(slug) ? "light/" : ""}${slug}.webp`;
};
const LANE_DEFAULT = { preset: "jinseung-c", length: 43, volume: 29.9, ratio: 12.27, speed: 26, rpm: 350, sale: true, ball: "" };
const COVER_BASE = { 솔리드: 6.5, 하이브리드: 6, 펄: 5.2, 기타: 5.5, 우레탄: 3, 폴리에스터: 1 };
// 리액티브 공의 HOOK 출발값. 외피 종류만으로 갈리는 차이는 작다(2027-01-01에 밖의 평가와 견줘 다시 맞춤. 아래 hookParts의 주석)
const HOOK_COVER = { 솔리드: 5.6, 하이브리드: 5.5, 펄: 5.3, 기타: 5.3 };
// 제조사·총판이 나눈 등급이 가리키는 세기. 등급이 확인된 공은 계산한 점수를 이쪽으로 절반 당긴다
const GRADE_HOOK = { 하이: 7.5, 미드: 5.5, 로우: 3.5, 엔트리: 3.5 };
const isReactive = (b) => !["우레탄", "폴리에스터"].includes(b.cover);
const COVER_GAP = {
  "솔리드|하이브리드": 0.6, "하이브리드|펄": 0.6, "솔리드|펄": 1.1,
  "솔리드|기타": 0.5, "하이브리드|기타": 0.4, "펄|기타": 0.5,
  "우레탄|솔리드": 2, "우레탄|하이브리드": 2, "우레탄|펄": 2, "우레탄|기타": 1.6,
  "폴리에스터|솔리드": 3, "폴리에스터|하이브리드": 3, "폴리에스터|펄": 3, "폴리에스터|기타": 2.6, "폴리에스터|우레탄": 2,
};

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const signed = (n, digits) => {
  const r = Number(n.toFixed(digits));
  return (r > 0 ? "+" : r < 0 ? "−" : "±") + Math.abs(r).toFixed(digits);
};

// 저장한 기록이 깨져 있으면 그 기록만 비우고 연다
// 내 패턴의 로드 줄이 계산할 수 있는 모양인지(보드 번호는 1 이상의 정수, 양쪽 합 40 이하, 로드 수·오일량·시작과 끝 거리가 모두 숫자). 저장값과 백업 링크에서 온 것을 거른다
const soundRows = (p) => {
  const ok = (x, need) => Array.isArray(x) && x.length >= need.length && Number.isInteger(x[0]) && Number.isInteger(x[1]) && x[0] >= 1 && x[1] >= 1 && x[0] + x[1] <= 40 && need.every((k) => Number.isFinite(x[k])) && x.every((v) => v === null || Number.isFinite(v));
  // f·r의 줄은 [왼쪽, 오른쪽, 로드 수, 오일량, 속도(없어도 됨), 시작, 끝], 옛 모양 loads의 줄은 [왼쪽, 오른쪽, 로드 수, 시작, 끝]
  // 로드 표가 있다고 해 놓고 줄이 하나도 없는 패턴도 거른다(오일 0으로 계산된다)
  if (Array.isArray(p.f) && !p.f.length && !(Array.isArray(p.r) && p.r.length)) return false;
  if (Array.isArray(p.loads) && !p.loads.length) return false;
  return [[p.f, [0, 1, 2, 3, 5, 6], 7], [p.r, [0, 1, 2, 3, 5, 6], 7], [p.loads, [0, 1, 2, 3, 4], 5]].every(([list, need, size]) => list === undefined || (Array.isArray(list) && list.every((x) => ok(x, need) && x.length >= size)));
};
const stored = (key, empty) => {
  // 읽히더라도 모양(목록인지 묶음인지)이 다르면 비운 것으로 본다. 그대로 쓰면 시작하다 멈추고, 새로 받아도 저장값은 남아 풀리지 않는다
  try { const got = JSON.parse(localStorage.getItem(key)) ?? empty; return typeof got === "object" && Array.isArray(got) === Array.isArray(empty) ? got : empty; } catch { return empty; }
};
// 다른 탭의 저장 때문에 새로 읽기 직전에 넘겨 둔 패턴 초안. 한 번 쓰고 지운다
function heldDraft() {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem("ballog-draft"));
    window.sessionStorage.removeItem("ballog-draft");
    if (!kept || typeof kept !== "object" || !Array.isArray(kept.f) || !Array.isArray(kept.r) || typeof kept.name !== "string" || !["photo", "rows", "file", "paste", "simple"].includes(kept.way)) return null;
    // 사진 미리 보기의 주소는 새로 읽으면 못 쓴다. 주소만 비우고, 못 읽어 어림으로 넣은 값의 목록 같은 확인용 정보는 남긴다
    if (kept.photo) kept.photo = { ...kept.photo, url: "" };
    return kept;
  } catch { return null; }
}
const state = {
  balls: [], byId: new Map(), tab: "all", shown: PAGE_SIZE,
  bag: new Set(stored(BAG_KEY, [])),
  wish: new Set(stored(WISH_KEY, [])),
  simSale: true, simOther: false, spare: new Set([10]), weights: {}, shops: null, leaving: false, leave: new Set(), open: {}, paths: null, carried: null,
  patterns: (({ hidden, added, mine, detail }) => ({ hidden: [hidden].flat().filter(Boolean), added: [added].flat().filter(Boolean), mine: [mine].flat().filter((p) => p && p.k).map((p) => (Array.isArray(p.f) !== Array.isArray(p.r) ? { ...p, f: p.f ?? [], r: p.r ?? [] } : p)).filter(soundRows), detail: detail === true }))(stored(PATTERN_KEY, {})),
  circles: {}, presets: [], patternMode: "", patternQuery: "", draft: heldDraft(),
  feed: "",
  seen: stored(SEEN_KEY, []),
  profile: stored(PROFILE_KEY, {}),
  // 라인에 딸린 점수도 모양이 맞는 것만 남긴다(점수 하나가 깨져 있으면 첫 화면의 최근 점수 계산에서 멈춘다)
  lines: mergeLines(stored(LINES_KEY, []).filter((x) => x && typeof x.key === "string" && x.calc && x.lane).map(({ games, ...x }) => { const kept = Array.isArray(games) ? games.filter((g) => g && typeof g.d === "string" && typeof g.s === "number") : []; return kept.length ? { ...x, games: kept } : x; }).map(fixKey)),
  notes: stored(NOTE_KEY, {}),
  pick: { step: "same", base: "", use: "main", oil: "mid", move: "any", brand: "", ...stored(PICK_KEY, {}) },
  // 라인 구분(초반·후반·붙여치기)은 그 자리에서만 쓴다. 다시 열었을 때까지 남으면 저장해 둔 기본 라인이 말없이 가려진다
  lane: (({ ball, ...rest }) => ({ ...rest, ball: typeof ball === "string" ? ball : "" }))({ ...LANE_DEFAULT, ...stored(PROFILE_KEY, {}), ...stored(LANE_KEY, {}), tag: "" }),
};

// 처음에는 한 줄만 보이고, 흐린 '자세히'를 누르면 나머지가 나온다. 문장이 아니라 제목이면 제목째 흐리게 둔다
const tip = (key, line, more) => `<details class="tip" data-keep="${key}"${state.open[key] ? " open" : ""}><summary>${line.endsWith(".") ? line : `<span>${line}</span>`} <i></i></summary><p>${more}</p></details>`;

// 회사가 밝힌 값이 아니라 어림한 값에 붙인다. 글자만 들어가는 자리에는 EST_TEXT를 쓴다
const EST_TEXT = " 추정", EST = '<small class="est">추정</small>';

// LSP는 모티브의 표기다(Laser Scan Polish. LSS는 문지른 표면)
// Rough Buff·Light Buff(Brunswick 계열의 컴파운드), Shine, Clean N' Sheen·Powerhouse Factory Finish(Ebonite 계열의 폴리시)도 문지른 뒤 광을 낸 표면이다.
// Storm의 '3000 Sheen'은 폴리시한 뒤 3000방으로 다시 문지른 표면이라 폴리시가 아니다(방수대로 읽는다)
const isPolished = (finish) => /polish|compound|gloss|power\s*edge|\bLSP\b|buff|clean\s*n.?\s*sheen|shine|factory\s*finish|ポリッシュ|コンパウンド/i.test(finish ?? "");

// 오일 위에서 공이 레인을 잡는 정도(방수별). 같은 공의 표면만 바꿔 던진 시범에 맞췄다: 폴리시 대비 꺾이는 곳이 1000방 2보드, 500방 3~4보드(5피트 일찍), 360방 5보드 안쪽
// (National Bowling Academy의 두 시범). 그 사이 방수는 로그 눈금으로 이었다. 1이 공을 고르지 않았을 때의 기준이다
const GRIT_POLISH = 5500, OIL_GRIP = [[5500, 0.75], [4000, 0.92], [3000, 1.07], [2000, 1.28], [1500, 1.44], [1000, 1.65], [500, 2.5], [360, 3.6]];
function oilGrip(grit) {
  const x = Math.log(clamp(grit, 360, GRIT_POLISH));
  for (let i = 1; i < OIL_GRIP.length; i++) {
    const [g0, v0] = OIL_GRIP[i - 1], [g1, v1] = OIL_GRIP[i];
    if (x >= Math.log(g1)) return v0 + (v1 - v0) * (Math.log(g0) - x) / (Math.log(g0) - Math.log(g1));
  }
  return OIL_GRIP.at(-1)[1];
}
// 같은 방수라도 솔리드가 오일을 조금 더 잘 잡는다(크기는 짐작)
const COVER_OIL = { 솔리드: 1.1, 하이브리드: 1.05, 펄: 1, 기타: 1.03 };
// 오일을 벗어난 뒤 반응하는 세기는 외피에 따라 다르다: 펄이 끝에서 가장 크게 꺾이고 솔리드가 가장 완만하다(주인의 경험. 크기를 잰 자료는 없다)
const COVER_DRY = { 펄: 1.05, 하이브리드: 1.025, 솔리드: 1, 기타: 1.02 };
// 폴리시한 공은 오일을 벗어난 뒤 더 세게 반응한다(시범의 코치 설명과 주인의 경험. 크기를 잰 자료는 없다). 이만큼 주면 4000방으로 문지른 공보다 조금 더 꺾인다
const POLISH_DRY = 1.08;
// 표면 표기에 적힌 방수들. '4K Fast'는 4000방, '4,000'처럼 쉼표를 넣은 것도 읽는다. 스피너 회전수('300 RPM')는 방수가 아니다
const gritsIn = (finish) => (finish.replace(/\d[\d,]*\s*rpm/gi, "").replace(/(?<!\d)(\d),(\d{3})(?!\d)/g, "$1$2").replace(/(\d)k\b/gi, "$1000").match(/\d{3,4}/g) || []).map(Number).filter((n) => n >= 180 && n <= 6000);
// 공이 어디서 도는지(1 일찍 ~ 10 뒤에서). 라인 계산에 쓰는 값으로 어림한다: 표면이 거칠고 솔리드일수록 오일에서 일찍 잡혀 일찍 돌고,
// 폴리시·펄이고 RG가 높을수록 길게 가다 뒤에서 돈다. 밖에서 잰 값과 견준 지표가 아니다. 표면을 모르는 공과 우레탄·플라스틱은 매기지 않는다
function lateOf(b) {
  if (b.rg === null || b.grit === null || !isReactive(b) || b.grade === "스페어") return null;
  const early = Math.log2(oilGrip(b.grit) * (COVER_OIL[b.cover] ?? 1));
  return clamp(5.5 - 3 * early + (b.rg - 2.5) * 20 + (b.polished ? 0.5 : 0) + ((COVER_DRY[b.cover] ?? 1) - 1) * 10, 1, 10);
}
const lateWord = (late) => (late < 4.5 ? "일찍 도는 공" : late <= 7 ? "가운데쯤에서 도는 공" : "뒤에서 도는 공");

// 공장 표면의 방수. 폴리시·컴파운드는 표의 가장 매끈한 끝(5500)으로 놓는다. 실제 방수를 뜻하는 값은 아니다.
// 폴리시인지는 방수로 판단하지 않는다(5000방으로 문지른 표면은 폴리시가 아니다). isPolished로 따로 본다
function gritOf(finish) {
  if (!finish) return null;
  if (isPolished(finish)) return GRIT_POLISH;
  // '4K Fast'는 4000방이다
  const grits = gritsIn(finish);
  return grits.length ? grits.at(-1) : null;
}

function surface(finish) {
  if (!finish) return null;
  const grits = gritsIn(finish);
  const polished = isPolished(finish);
  if (polished) return 0.15;
  if (!grits.length) return null;
  return clamp((4000 - grits[grits.length - 1]) / 3500, 0, 1);
}

// 리액티브 공의 비중은 두 가지 밖의 근거에 함께 맞췄다(2027-01-01): bowlingball.com의 Perfect Scale 훅 점수 44개, 등급(하이·미드·엔트리)이 확인된 공 2,041개.
// 예전 식(외피 종류와 표면에 큰 점수, 매스바이어스는 0.1점)은 Perfect Scale과의 순위 일치가 0.49였고 이 식은 0.86이다. 우레탄과 플라스틱은 견줄 자료가 없어 예전 비중 그대로 둔다
const LANE_LEVEL = { 드라이: 1, "미디엄 드라이": 2, 미디엄: 3, "미디엄 헤비": 4, 헤비: 5 };
// "미디엄~미디엄 헤비"처럼 적힌 권장 레인을 1(드라이)~5(헤비)로 바꾼다
function laneLevel(lane) {
  const levels = (lane || "").split("~").map((x) => LANE_LEVEL[x.trim()]);
  return levels.every(Boolean) ? levels.reduce((a, b) => a + b, 0) / levels.length : null;
}

// 회사가 밝힌 권장 레인과 등급이 가리키는 세기(우레탄과 플라스틱은 등급을 쓰지 않는다). 있으면 계산한 값을 그 평균 쪽으로 절반 당긴다
function hookMarks(b) {
  const want = laneLevel(b.lane), grade = isReactive(b) ? GRADE_HOOK[b.grade] : undefined;
  return [...(want === null ? [] : [[`회사 권장 레인 ${b.lane}`, 6.43 + 1.67 * (want - 3.26)]]), ...(grade === undefined ? [] : [[`등급 ${b.grade === "로우" ? "엔트리" : b.grade}`, grade]])];
}
const pullTo = (marks, now) => clamp((marks.reduce((sum, [, v]) => sum + v, 0) / marks.length - now) / 2, -1.5, 1.5);

// 라인 계산에서 공이 마른 레인을 잡는 정도: 외피, 매스바이어스, 등급. 표면은 오일 위에서 잡는 정도(oilGrip)로 따로 들어가고, Diff와 RG는 움직임 식에 따로 들어간다
// (HOOK에서 그 몫을 빼는 식으로 만들면, 등급 쪽으로 당기며 절반이 된 몫을 통째로 빼게 되어 Diff가 클수록 덜 잡는 것으로 뒤집힌다)
function grabOf(b) {
  if (b.rg === null || b.diff === null || !isReactive(b)) return null;
  // 외피 종류는 여기에 넣지 않는다(오일 위에서는 COVER_OIL, 끝에서 꺾이는 각은 COVER_DRY로 따로 들어간다). 5.45는 HOOK의 외피 출발값들의 가운데다
  const raw = 5.45 + Math.min(b.mb ?? 0, 0.03) * 60, marks = hookMarks(b);
  return marks.length ? raw + pullTo(marks, raw) : raw;
}

function hookParts(b) {
  const parts = isReactive(b) ? [
    [`외피 ${b.cover || "미확인"}`, HOOK_COVER[b.cover] ?? 5.3],
    [`Diff ${b.diff.toFixed(3)}`, (b.diff - 0.04) * 70],
    [`RG ${b.rg.toFixed(3)}`, (2.52 - b.rg) * 5.5],
    ...((b.mb ?? 0) > 0 ? [[`매스바이어스 ${b.mb.toFixed(3)}`, Math.min(b.mb, 0.03) * 60]] : []),
    ...(b.rough !== null ? [["표면 마감", b.rough - 0.4]] : []),
  ] : [
    [`외피 ${b.cover}`, COVER_BASE[b.cover]],
    [`Diff ${b.diff.toFixed(3)}`, (b.diff - 0.04) * 45],
    [`RG ${b.rg.toFixed(3)}`, (2.52 - b.rg) * 15],
    ...((b.mb ?? 0) >= 0.012 ? [[`매스바이어스 ${b.mb.toFixed(3)}`, 0.1]] : []),
    ...(b.rough !== null ? [["표면 마감", (b.rough - 0.4) * 2.4]] : []),
  ];
  const marks = hookMarks(b);
  if (!marks.length) return parts;
  return [...parts, [marks.map(([name]) => name).join(", "), pullTo(marks, parts.reduce((sum, [, v]) => sum + v, 0))]];
}

function hookIndex(b) {
  if (b.rg === null || b.diff === null) return null;
  const cap = b.cover === "폴리에스터" || b.grade === "스페어" ? 2 : b.cover === "우레탄" ? 5.5 : 10;
  return clamp(hookParts(b).reduce((s, [, v]) => s + v, 0), 1, cap);
}

// 더하기 과정을 한 줄씩 보여 준다. 첫 줄은 출발값이라 부호를 붙이지 않는다.
function sumTable(parts, label, result) {
  const raw = parts.reduce((s, [, v]) => s + v, 0);
  const capped = Math.abs(raw - result) > 0.05;
  const limited = capped ? `<div><dt>범위를 넘어 조정</dt><dd>${signed(result - raw, 1)}</dd></div>` : "";
  // 항목을 하나씩 반올림하면 보이는 숫자의 합이 합계와 0.1 어긋날 수 있다. 반올림에서 가장 많이 깎이거나 붙은 항목부터 0.1씩 옮겨 보이는 숫자끼리 맞춘다
  // 화면은 toFixed(1)로 적는다. 2.55 같은 값에서 Math.round(x * 10)과 어긋나지 않게 같은 방법으로 0.1 단위를 센다
  const tenth = (v) => Math.round(Number(v.toFixed(1)) * 10);
  const tenths = parts.map(([, v]) => tenth(v));
  let gap = tenth(result) - (capped ? tenth(result - raw) : 0) - tenths.reduce((a, b) => a + b, 0);
  const order = parts.map(([, v], i) => [i, v * 10 - tenths[i]]).sort((a, b) => (gap > 0 ? b[1] - a[1] : a[1] - b[1]));
  for (const [i] of order) { if (!gap) break; tenths[i] += Math.sign(gap); gap -= Math.sign(gap); }
  return `<dl class="sum">${parts.map(([k], i) => `<div><dt>${esc(k)}</dt><dd>${i ? signed(tenths[i] / 10, 1) : (tenths[i] / 10).toFixed(1)}</dd></div>`).join("")}${limited}<div class="total"><dt>${label}</dt><dd>${result.toFixed(1)}</dd></div></dl>`;
}

const PAPERS = [
  ["공이 휘는 식: Ji 외, AIP Advances (2025)", "https://doi.org/10.1063/5.0247761"],
  ["회전수, 구속, 회전 방향을 바꾼 투구 로봇 실험: USBC (2015)", "https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/Core/4.pdf"],
  ["하우스 패턴에서 잰 꺾임과 입사각: USBC (2015)", "https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/Core/8.pdf"],
  ["PBA 선수들이 말한 패턴별 치는 법: USBC (2012)", "https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/PBA_Exp_Pattern_Flyer.pdf"],
  ["입사각과 스트라이크 확률: USBC 공 움직임 연구 (2008)", "https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/BallMotionASQ.pdf"],
  ["평균 200점 볼러의 스트라이크 비율: Bowling This Month", "https://www.bowlingthismonth.com/bowling-tips/breaking-down-barriers-plotting-a-course-for-220/"],
  ["PBA 투어 스트라이크 비율(2024): BowlingLife", "https://bowlinglife.eu/odds-of-bowling-a-300-game"],
  ["같은 공의 표면만 바꿔 던진 시범: National Bowling Academy", "https://www.nationalbowlingacademy.com/video/ball-reaction-surface-adjustments-016738/"],
  ["굴리면 변하는 표면(레인 샤인) 측정: National Bowling Academy", "https://www.nationalbowlingacademy.com/video/lane-shine-important-017681/"],
  ["표면 측정기로 잰 게임별 표면 변화: Bowling This Month", "https://www.bowlingthismonth.com/bowling-tips/surface-management-whats-your-number/"],
];

function physicsMath(line, plan) {
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const launch = Math.atan2((line.lay - line.arrow) * 0.02703, 4.572) * 180 / Math.PI;
  return `<h3>추천 라인</h3>${tip("how-line", "어떻게 고르나요", "오일 양으로 보드마다 마찰을 정하고, 공이 미끄러지다 구르는 움직임을 계산해요. 공의 표면이 거칠수록 오일 위에서 일찍 잡히고, 폴리시한 공은 오일을 벗어난 뒤 더 세게 꺾이는 것으로 봐요. 에임스팟이 1보드쯤 빗나가도 스트라이크가 잘 나오는 라인을 골라요. 스트라이크 확률은 공이 핀에 닿는 자리와 각도로 USBC 핀 실험에서 찾은 값이에요.")}
    <dl class="sum">${row("파울 라인에서 공 놓는 곳", `${line.lay}번`)}${row(`15피트에서 에임스팟(출발각 ${launch.toFixed(1)}도)`, `${line.arrow}번`)}${row(`오일을 벗어나는 곳${plan.board >= 1 ? `(31의 법칙으로는 ${plan.board}번)` : ""}`, `${line.exit.toFixed(1)}번`)}${row(`가장 바깥으로 가는 곳, ${Math.round(line.breakFt)}피트`, `${line.breakBoard}번`)}${row("곧게 갔을 때보다 꺾인 양", `${line.hook.toFixed(1)}보드`)}${row(`핀에 맞는 곳(입사각 ${line.angle.toFixed(1)}도)`, `${line.hit.toFixed(1)}번`)}
      <div class="total"><dt>스탠스: 공 놓는 곳 ${line.lay} + 퍼스널 넘버 ${footGap()}${assumed(gapSet())}${(line.drift ?? walkDrift()) ? ` + 드리프트${line.drift === undefined ? assumed(walkSet()) : ""} ${line.lay - line.arrow}` : ""}${walkTag(line)}</dt><dd>${line.stand}번</dd></div></dl>
    ${tip("how-check", "얼마나 정확한가요", "실제로 잰 투구 60줄과 견주었어요(2027년 1월). 그 가운데 20줄은 값을 맞추는 데도 썼어요. 투구 로봇 39줄은 핀 앞에서 평균 2.4보드, 사람이 던진 21줄은 3.1보드 어긋났어요. 구속 23km/h보다 느린 공은 잰 자료가 없어 어림이에요. 지공과 RG 차이, 레인 재질은 계산에 넣지 못했으니 쳐 보면서 맞추세요.")}
    <ul class="papers">${PAPERS.map(([name, url]) => `<li><a href="${url}" target="_blank" rel="noopener">${name}</a></li>`).join("")}</ul>`;
}

// line은 계산한 라인, shown은 화면에 보이는 라인(내 기록으로 옮겼거나 저장한 라인일 수 있다)
function laneMath(plan, line, ball, shown = line) {
  const parts = [["기준값", 6], [`패턴 길이 ${plan.length}피트`, 0.9 * (plan.length - 40) / 4], ...(plan.volume === null ? [] : [[`오일량 ${plan.volume}mL`, 0.5 * (plan.volume - 24) / 4]]), [`내 투구 ${plan.speed}km/h, ${plan.rpm}RPM`, plan.bowlerNeed]];
  const moved = Math.abs(line.breakBoard - clamp(plan.board, 3, 18)) > 0.2;
  const aim = line.arrow - line.breakBoard - 5;
  return `<section class="method"><h2>어떻게 계산했나요</h2>
    <h3>이 레인에 맞는 공의 세기</h3>${sumTable(parts, "맞는 HOOK 점수", plan.target)}<p class="note">${HOOK_SHORT}</p>
    ${line.physics ? physicsMath(line, plan) : `<h3>추천 라인</h3><dl class="sum">
      <div><dt>브레이크 스팟: 길이 ${plan.length} − 31</dt><dd>${plan.board >= 1 ? `${plan.board}번` : "레인 밖"}</dd></div>
      ${clamp(plan.board, 3, 18) !== plan.board ? `<div><dt>3~18번 사이로 제한</dt><dd>${clamp(plan.board, 3, 18)}번</dd></div>` : ""}
      ${moved ? `<div><dt>오일 경계 ${line.wall}번 쪽으로 옮김</dt><dd>${line.breakBoard}번</dd></div>` : ""}
      <div><dt>에임스팟: 브레이크 스팟 + 5, ${ball ? "공의 세기" : "내 투구"}로 ${signed(aim, 1)}</dt><dd>${line.arrow}번</dd></div>
      <div class="total"><dt>스탠스: 파울 라인의 공 위치 ${line.lay} + 퍼스널 넘버 ${footGap()}${assumed(gapSet())}${(line.drift ?? walkDrift()) ? ` + 드리프트${line.drift === undefined ? assumed(walkSet()) : ""} ${line.lay - line.arrow}` : ""}${walkTag(line)}</dt><dd>${line.stand}번</dd></div></dl>
    <p class="note">${line.noPocket ? "이 구속과 회전수로는 계산에서 포켓에 들어가는 라인을 찾지 못해" : "로드 표가 없는 패턴이라"} 31의 법칙과 경험 법칙으로만 잡았어요. 실제와 다를 수 있으니 쳐 보면서 맞추세요.</p>`}${line.physics && ball ? weightMath(ball) : ""}${mineMath(line, shown)}</section>`;
}

// 내 무게가 15파운드가 아닐 때, 길을 어느 무게의 값으로 계산했는지
function weightMath(ball) {
  if (myWeight() === 15) return "";
  const spec = specAt(ball);
  return `<p class="note" id="weight-math">${spec.lb === 15 ? `이 공은 ${myWeight()}파운드 자료가 없어서 15파운드 값으로 계산했어요.` : `${spec.lb}파운드 값(RG ${spec.rg.toFixed(3)}, Diff ${spec.diff.toFixed(3)})으로 계산했어요. 15파운드는 RG ${ball.rg.toFixed(3)}, Diff ${ball.diff.toFixed(3)}예요.${spec.borrowed && isReactive(ball) ? " 매스바이어스는 이 무게 자료가 없어서 15파운드 값을 썼어요." : ""}`} HOOK 점수와 추천은 15파운드 기준이에요.</p>`;
}

// 위의 계산과 화면의 추천이 다른 까닭: 저장한 라인을 그대로 보여 주거나, 다른 패턴에서 저장한 기본 라인만큼 옮겼다
function mineMath(calc, shown) {
  if (shown.saved) {
    // 저장한 라인에서 더 옮겨 보는 중이면 지금 숫자도 같이 적는다(저장한 자리가 계산과 같아도)
    const tuned = shown.stand !== shown.saved.stand || shown.arrow !== shown.saved.arrow;
    if (!tuned && shown.saved.stand === calc.stand && shown.saved.arrow === calc.arrow) return "";
    return `<h3>내 기록</h3><p class="note">이 패턴과 공으로 저장한 라인(스탠스 ${shown.saved.stand}${walkTag(shown)}, 에임스팟 ${shown.saved.arrow})${tuned ? `에서 옮겨 보는 중이에요(지금 스탠스 ${shown.stand}, 에임스팟 ${shown.arrow})` : "을 보여 드려요"}. 위의 계산값: 스탠스 ${calc.stand}${walkTag(calc)}, 에임스팟 ${calc.arrow}.</p>`;
  }
  const moved = shown.moved;
  if (!moved || (!moved.stand && !moved.arrow)) return "";
  return `<h3>내 기록으로 옮김</h3><dl class="sum">
    <div><dt>위에서 계산한 스탠스${walkTag(calc, "(", ")")} / 에임스팟</dt><dd>${calc.stand} / ${calc.arrow}</dd></div>
    <div><dt>저장한 기본 라인 ${shown.count}개가 계산과 달랐던 만큼</dt><dd>${signed(moved.stand, 0)} / ${signed(moved.arrow, 0)}</dd></div>
    <div class="total"><dt>추천한 스탠스${walkTag(calc, "(", ")")} / 에임스팟</dt><dd>${calc.stand + moved.stand} / ${calc.arrow + moved.arrow}</dd></div></dl>
  <p class="note">다른 패턴에서 저장한 기본 라인이 계산보다 안쪽이나 바깥쪽이었으면, 여기서도 그만큼 옮겨서 추천해요. 라인이 적을 때는 조금만 옮기고, 많아도 6보드까지만 옮겨요.</p>`;
}

function coverGap(a, b) {
  if (a === b) return 0;
  return COVER_GAP[`${a}|${b}`] ?? COVER_GAP[`${b}|${a}`] ?? 1;
}

function coreGap(a, b) {
  const known = (t) => t === "대칭" || t === "비대칭";
  if (!known(a) || !known(b)) return 0.2;
  return a === b ? 0 : 0.5;
}

function similarity(a, b) {
  const rg = (a.rg - b.rg) / 0.03;
  const diff = (a.diff - b.diff) / 0.008;
  const mb = ((a.mb ?? 0) - (b.mb ?? 0)) / 0.008;
  const rough = a.rough === null || b.rough === null ? 0.3 : (a.rough - b.rough) / 0.5;
  const d2 = rg * rg + 1.2 * diff * diff + 0.6 * mb * mb + coverGap(a.cover, b.cover) ** 2 + coreGap(a.coreType, b.coreType) ** 2 + 0.5 * rough * rough;
  return Math.round(100 * Math.exp(-d2 / 3));
}

function reason(base, other) {
  const parts = [`RG ${signed(other.rg - base.rg, 3)}`, `Diff ${signed(other.diff - base.diff, 3)}`];
  parts.push(other.cover === base.cover ? `같은 ${other.cover}` : `외피 ${other.cover}`);
  return parts.join(", ");
}

// 자료마다 다르게 적힌 마감을 한 가지로 맞춘다. "4,000"을 그대로 두면 숫자로 읽지 못해 표면이 거칠게 계산된다
const tidy = (text) => text.replace(/[®™©]/g, "").replace(/\s+/g, " ").trim();
const tidyFinish = (finish) => finish && tidy(tidy(finish).replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(/siaa?ir/gi, "Siaair").replace(/micro[\s-]*pad/gi, "Micro Pad")
  .replace(/(\d)\s*-?\s*grit\b/gi, "$1").replace(/\b(polished|polish|compound|crown|factory|abralon)\b/gi, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
  .replace(/(\d)(?:\s*(?:,|&|\/|\band\b))+\s*(?=\d)/gi, "$1, ").replace(/(?<!\bw)\s*\/\s*/gi, ", ").replace(/\s*,\s*/g, ", "));
const tidyCover = (cover) => cover && tidy(cover).replace(/\b(Urethane|Particle)( \1\b)+/gi, "$1");

function prepare(all, cores) {
  const raw = all.filter((b) => b.group !== "기타 브랜드" || SOLD_IN_KOREA.has(b.brand));
  for (const b of raw) {
    b.finish = tidyFinish(b.finish);
    b.coverstock = tidyCover(b.coverstock);
    // 회사가 밝힌 값이 아닌 것: 공 이름으로 짐작한 외피, 같은 계열의 다른 공에서 가져온 RG와 Diff
    b.coverGuess = /외피는 공 이름으로 추정/.test(b.memo);
    b.specGuess = /RG·디퍼렌셜은 같은 계열/.test(b.memo);
    b.year = (b.released || b.usbc || "").slice(0, 4);
    b.recent = Number(b.year) >= 2020;
    b.hasSpec = b.rg !== null && b.diff !== null;
    b.rough = surface(b.finish);
    b.grit = gritOf(b.finish);
    b.polished = isPolished(b.finish);
    b.late = lateOf(b);
    b.hook = hookIndex(b);
    b.grab = grabOf(b);
    // 등급은 근거가 있는 것만 쓴다(제조사·총판의 분류, 같은 시리즈의 분류). HOOK 점수로 짐작하지 않는다
    b.tier = b.grade === "로우" ? "엔트리" : b.grade || (b.cover === "폴리에스터" ? "스페어" : "");
    b.key = [b.name, b.ko, b.brand, b.name, ...(BRAND_KO[b.brand] ?? "").split(" "), b.ko].map(compact).join(" ");
    b.label = `${b.name} (${b.brand})`;
    b.coreImg = cores[`#${b.id}`] || cores[`${b.brand}|${b.core}`] || "";
  }
  const words = (b, n) => b.name.split(/\s+/).slice(0, n).join(" ");
  const pairCount = new Map();
  for (const b of raw) {
    const pair = `${b.brand}|${words(b, 2).toLowerCase()}`;
    pairCount.set(pair, (pairCount.get(pair) || 0) + 1);
  }
  for (const b of raw) {
    const shared = b.name.split(/\s+/).length > 2 && pairCount.get(`${b.brand}|${words(b, 2).toLowerCase()}`) > 1;
    b.lineName = words(b, shared ? 2 : 1);
    b.line = b.lineName.toLowerCase();
  }
  raw.sort((x, y) => (y.released || y.usbc || "").localeCompare(x.released || x.usbc || "") || x.name.localeCompare(y.name));
  // 이름과 브랜드가 같은 다른 연식의 공(Mission 2.0, Code Black 등)은 가장 최근 것만 원래 이름표를 쓰고, 나머지는 연도를 붙여 구분한다
  const taken = new Set();
  for (const b of raw) {
    for (let n = 0; taken.has(b.label); n += 1) b.label = `${b.name} (${b.brand}, ${b.year || "옛 모델"}${n ? ` ${n + 1}` : ""})`;
    taken.add(b.label);
  }
  state.balls = raw;
  state.byId = new Map(raw.map((b) => [b.id, b]));
  state.byLabel = new Map(raw.filter((b) => b.hasSpec).map((b) => [b.label, b]));
  state.bag = new Set([...state.bag].filter((id) => state.byId.has(id)));
}

// 내 공 무게(13~16, 기본 15)와 그 무게의 스펙. 그 무게 자료가 없는 공은 15파운드 값을 쓰고 lb로 알린다
const myWeight = () => ([13, 14, 16].includes(Number(state.profile.weight)) ? Number(state.profile.weight) : 15);
// 그 무게의 매스바이어스 자료가 없으면 라인 계산에는 15파운드 값(mbCalc)을 쓴다(없는 것을 0으로 치면 비대칭 공을 대칭으로 계산하게 된다). 화면에 적는 제원(mb)에는 그 무게의 자료만 쓴다
const specAt = (b) => { const w = myWeight(), r = w === 15 ? null : state.weights?.[b.id]?.[w]; return r ? { rg: r[0], diff: r[1], mb: r[2] ?? null, mbCalc: r[2] ?? b.mb ?? null, lb: w, borrowed: r[2] == null && b.mb != null } : { rg: b.rg, diff: b.diff, mb: b.mb, lb: 15 }; };
// 공을 견줄 때는 같은 무게끼리만 견준다. 하나라도 그 무게 자료가 없으면 모두 15파운드 값을 쓴다
const sameSpecs = (balls) => { const all = balls.map(specAt); return all.every((s) => s.lb === myWeight()) ? all : balls.map((x) => ({ rg: x.rg, diff: x.diff, mb: x.mb, lb: 15 })); };
const weightNote = (specs) => (myWeight() === 15 ? "15파운드 기준이에요." : specs.every((s) => s && s.lb === myWeight()) ? `${myWeight()}파운드 기준이에요.` : `${myWeight()}파운드 자료가 ${specs.length > 2 ? "없는 공이 있어서 모두" : "한쪽에 없어서 둘 다"} 15파운드 값으로 견줬어요.`);
const rollSay = (a, b, sa, sb) => (Math.abs(sa.rg - sb.rg) < 0.015 ? "구르기 시작하는 시점도 비슷해요." : `${esc(sa.rg < sb.rg ? a.name : b.name)}가 RG가 낮아서 더 일찍 구르기 시작해요.`);
// 등급과 그 근거. 근거가 없으면 빈 글
const coverText = (b) => b.cover + (b.cover && b.coverGuess ? EST_TEXT : "");
const gradeText = (b) => (b.tier ? `${b.tier}${b.series ? `${EST_TEXT} (같은 시리즈 기준)` : b.gradeRaw ? ` (${b.gradeFrom ?? "판매처 bowling.com"} 분류 ${b.gradeRaw})` : ""}` : "");
// 가격과 본 곳. 품절일 때 본 값이면 그렇게 적는다
const priceText = (b) => { const item = state.shops?.balls?.[b.id]; return item ? `${item[2].toLocaleString("ko-KR")}원 (${state.shops.stores[item[0]]}${item[3] === "품절" ? ", 품절" : ""})` : ""; };
// 판매처에서 본 가격(원). 품절이었던 곳의 가격도 참고로 쓴다
const priceOf = (b) => state.shops?.balls?.[b.id]?.[2] ?? null;
// 등급과 외피는 여러 개를 같이 고를 수 있다. 고른 값들(없으면 전체)
const picked = (sel) => [...$(sel).selectedOptions].map((o) => o.value).filter(Boolean);
const MULTI = ["#f-cover", "#f-power"];
function setPicked(sel, values) { for (const o of $(sel).options) o.selected = o.value !== "" && values.includes(o.value); }

function fillSelect(el, values) {
  el.insertAdjacentHTML("beforeend", values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join(""));
}

const dayText = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE");

// 본 순서나 담은 순서 그대로 보여 주는 목록
const LISTS = { seen: () => state.seen, wish: () => [...state.wish].reverse() };

function filtered() {
  const typed = $("#q").value;
  const text = compact(typed) ? typed : "";
  const brands = picked("#f-brand"), covers = picked("#f-cover");
  const spec = $("#f-spec").checked, sale = $("#f-sale").checked, recent = $("#f-recent").checked;
  const inBag = state.tab === "bag";
  const powers = picked("#f-power"), sort = $("#f-sort").value, budget = Number($("#f-budget").value);
  // 예산을 고르면 가격을 아는 공 중에서만 고른다. 가격을 모르는 공을 싸다고 치지 않는다
  const inBudget = (b) => !budget || (priceOf(b) !== null && priceOf(b) <= budget);
  const inPower = (b) => !powers.length || powers.includes(b.tier);
  state.guess = false;
  // 가방은 칠 때 고르는 순서대로, 센 공부터
  if (inBag) return state.balls.filter((b) => (state.shared || state.bag).has(b.id)).sort((x, y) => (y.hook ?? -1) - (x.hook ?? -1));
  const source = LISTS[state.feed] ? LISTS[state.feed]().map((id) => state.byId.get(id)).filter(Boolean) : state.balls;
  const found = searchBalls(source, text);
  state.guess = found.guess;
  const rows = found.rows.filter((b) =>
    (!spec || b.hasSpec) && (!sale || b.status === "판매 중") && (!recent || b.recent || LISTS[state.feed] || text) &&
    (!brands.length || brands.includes(b.brand)) && (!covers.length || covers.includes(b.cover)) && inPower(b) && inBudget(b));
  if ((LISTS[state.feed] || found.guess) && !sort) return rows;
  const date = (b) => b.released || b.usbc || "";
  if (sort.includes("-")) {
    const [field, dir] = sort.split("-");
    const sign = dir === "asc" ? 1 : -1;
    // 가격은 판매처 자료에 있는 공만 있다. 없는 공은 뒤로
    const val = (b) => (field === "price" ? priceOf(b) : b[field]);
    return rows.sort((x, y) => (val(x) === null) - (val(y) === null) || (val(x) - val(y)) * sign || date(y).localeCompare(date(x)));
  }
  // 한국에 아직 없을 수 있는 공은 '최신순'에서만 앞에 둔다
  const later = (b) => !sort && !text && state.feed !== "new" && b.status === "출시 예정";
  return rows.sort((x, y) => later(x) - later(y) || (sort === "old" ? (date(x) || "9").localeCompare(date(y) || "9") : date(y).localeCompare(date(x))));
}

// 배경이 보이는 사진은 공의 원만 확대해 보여 준다. circle은 사진 너비를 1로 본 [x, y, r]이다.
// 목록에는 누끼까지 끝난 작은 사진(tools/thumbs.py)을, 공 화면에는 원본을 쓴다
const small = (b) => `thumbs/${b.id}.webp`;
const cutout = (b, cls, [x, y, r]) => {
  const inner = r * 0.985;
  const pct = (v) => `${(v / (inner * 2) * 100).toFixed(2)}%`;
  return `<span class="ball cut ${cls}" style="background:url(${small(b)}) center/cover"><img src="${esc(b.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width:${pct(1)};left:${pct(inner - x)};top:${pct(inner - y)}"></span>`;
};
const thumb = (b, cls = "") => {
  if (!b.photo) return `<span class="ball none ${cls}" aria-hidden="true"></span>`;
  if (cls !== "big") return `<img class="ball ${cls}" src="${small(b)}" data-full="${esc(b.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  return state.circles[b.id] ? cutout(b, cls, state.circles[b.id])
    : `<img class="ball ${cls}" src="${esc(b.photo)}" alt="" decoding="async" referrerpolicy="no-referrer" style="background:url(${small(b)}) center/cover">`;
};
// 작은 사진이 아직 없는 새 공은 원본으로 보여 준다
document.addEventListener("error", (e) => {
  const img = e.target, full = img.dataset?.full;
  // 다른 사진으로 다시 받는 동안에는 아래쪽의 '빈 동그라미로 바꾸기'가 끼어들지 않게 여기서 끝낸다
  if (full) { delete img.dataset.full; img.src = full; e.stopImmediatePropagation(); return; }
  // 공 화면의 큰 사진이 안 열리면(사진을 올려 둔 곳에서 지워진 경우) 깨진 그림 표시 대신 뒤에 깔린 작은 사진을 보여 준다
  if (img.tagName !== "IMG") return;
  if (img.closest(".ball.cut")) img.remove();
  else if (img.classList.contains("big") && !img.dataset.fell) { img.dataset.fell = "1"; img.src = img.style.backgroundImage.slice(5, -2); e.stopImmediatePropagation(); }
}, true);

// 판매 여부는 모르지만 어디에 나온 공인지는 아는 경우
const MARKET = { 한국: "한국 수입사가 소개한 공이에요. 지금 파는지는 몰라요", 일본: "일본에 나온 공이에요. 한국에서 파는지는 몰라요", "미국 밖": "미국에는 안 나온 공이에요. 한국에서 파는지는 몰라요" };
// 날짜가 1일이면 몇 월인지만 알려진 공이다
const saleText = (b) => {
  if (b.status !== "출시 예정") return b.status === "판매 중" ? "판매 중" : "";
  // 한국 출시일은 자료가 따로 없어서 어느 나라 날짜인지 함께 적는다
  const [, month, day] = b.released.split("-").map(Number);
  return `${/일본 총판/.test(b.memo) ? "일본" : "미국"} ${month}월${day > 1 ? ` ${day}일` : ""} 출시`;
};
// 도감의 자료 메모를 읽는 사람 말로 바꾼다
const MEMO_WORDS = [
  [/^USBC 승인일은 USBC 검색 API 값.*/, ""],
  [/^출시일·스펙 자료 없음 \(USBC 승인 목록에만 있음\)/, "USBC 승인 목록에만 나오는 공이라 출시일과 스펙을 아직 몰라요."],
  [/^외피는 공 이름으로 추정/, "외피는 제품명을 보고 짐작했어요."],
  [/^RG·디퍼렌셜 자료 없음\(스페어·폴리에스터\)/, "스페어용 플라스틱 공이라 RG와 Diff 자료가 없어요."],
  [/^로드필드 쇼핑몰 상품 자료, 품절 상품\. 출시일은 적혀 있지 않음\.?/, "로드필드 쇼핑몰에 나왔던 공이에요. 지금은 품절이고 출시일은 안 적혀 있어요."],
  [/제조사 표시가 없어 판매처인 로드필드로 적음\.?/, "제조사가 안 적혀 있어서 파는 곳인 로드필드로 적었어요."],
  [/디퍼렌셜 ([\d.]+)[은는] 상품 사진 표기 그대로이며 USBC 기준\(([\d.]+)\)을 넘음\.?/, "Diff는 상품 사진에 적힌 값($1)인데 USBC 기준($2)보다 높아요."],
  [/^(?:(Brunswick|Storm) )?일본 총판\([^)]*\) 자료, 15파운드\. 출시 월만 공개\(1일로 적음\)/, (_, maker) => `${maker ? `${maker} ` : ""}일본 총판 자료예요. 출시일은 몇 월인지만 나와 있어요.`],
  [/^(출시일 미확인\. )?색상 변형: 스펙은 "([^"]+)" 기준(?: \(USBC 승인 목록\))?/, (_, unknown, name) => `${name}${josa(name.replace(/\)$/, ""), "과", "와")} 색만 다른 공이라 스펙을 똑같이 적었어요.${unknown ? " 출시일은 아직 몰라요." : ""}`],
  [/^스펙은 로드필드 상품 사진 기준\(15파운드\)\.?/, "스펙은 로드필드 상품 사진에 적힌 15파운드 값이에요."],
  [/^13파운드 이하 전용/, "13파운드 이하로만 나와요."],
  [/^(?:(Brunswick|Storm) )?일본 총판\([^)]*\) 자료, 15파운드\. 페이지 공개 월 기준\(1일로 적음\)\.?( 일본 판매 색상)?/, (_, maker, japan) => `${maker ? `${maker} ` : ""}일본 총판 자료예요.${japan ? " 일본에서 파는 색이에요." : ""} 출시일은 몇 월인지만 나와 있어요.`],
  [/^출시일 미확인 \(USBC 승인일 기준 2020년 이후\)/, "출시일은 아직 몰라요. USBC 승인은 2020년 이후에 받았어요."],
  [/^국내 판매 공\(스톰 국내 수입사 진승 스토어, [^)]*\)\. 커버·코어·마감은 진승 제품 페이지\. RG·디퍼렌셜은 같은 계열 "([^"]+)" 값\..*/, "진승 스토어에서 파는 공이에요. RG와 Diff는 같은 계열인 $1 값을 적었고, 출시일은 정확하지 않을 수 있어요."],
  [/^국내 출시 공\(브런스윅 코리아, 수입사 라운드에이치\)\..*/, "브런스윅 코리아가 한국에 내놓은 공이에요. 출시일과 스펙은 수입사 공지에 적힌 15파운드 값이에요."],
  [/^해외 한정/, "해외에서만 파는 공이에요."],
  [/^(\d{4})년 (\d+)월 출시 예정.*/, "미국에서는 $1년 $2월에 나와요. 한국에는 먼저 들어왔을 수도 있어요."],
  [/커버스톡 자료 없음/, "커버스톡은 아직 몰라요."],
  [/스펙 자료 없음\.?/, "스펙 자료가 없어요."],
];
const memoText = (memo) => memo.split(" / ").map((part) => MEMO_WORDS.reduce((text, [from, to]) => text.replace(from, to), part)).filter(Boolean).join(" ");

const specLine = (b) => [coverText(b), b.hasSpec ? `RG ${b.rg.toFixed(3)}` : "", b.hasSpec ? `Diff ${b.diff.toFixed(3)}${b.specGuess ? EST_TEXT : ""}` : "스펙 자료 없음"].filter(Boolean).join(", ");

const hasProfile = () => Number(state.profile.speed) > 0 && Number(state.profile.rpm) > 0;
// 구속과 회전수의 균형. 추천과 라인 계산이 쓰는 값(lanePlan의 balance)을 그대로 보여 준다. 판정이 두 군데서 따로 놀면 안 된다
function balanceOf(speed, rpm) {
  if (!(Number(speed) > 0 && Number(rpm) > 0)) return null;
  const plan = lanePlan({ speed, rpm }), base = 8 * Math.log2(plan.speed / 26) + (rollAxis() === 20 ? 0.8 : 0);
  // balance가 0.85~1.2인 회전수 범위
  const at = (balance) => Math.round(350 * 2 ** ((base + 3 * Math.log2(balance)) / 2) / 10) * 10;
  return { kind: plan.balance > 1.2 ? "rev" : plan.balance < 0.85 ? "speed" : "even", low: at(0.85), high: at(1.2) };
}
const BALANCE_TEXT = { even: "구속과 회전이 균형 잡힌 편이에요.", rev: "구속에 비해 회전이 많은 편이에요. 공이 일찍 꺾이기 쉬워요.", speed: "회전에 비해 구속이 빠른 편이에요. 공이 밀리기 쉬워요." };
function balanceNote(speed, rpm) {
  const b = balanceOf(speed, rpm);
  if (!b) return "";
  // 입력할 수 있는 회전수(100~650) 안에 있는 범위만 말한다
  const range = b.low >= 100 && b.high <= 650 ? `구속 ${speed}km/h면 회전수 ${b.low}~${b.high} RPM쯤이 균형이에요. ` : "";
  return tip("balance", BALANCE_TEXT[b.kind], `${range}추천이 공을 고를 때 쓰는 계산과 같은 기준이에요. 같은 비율이면 구속이 회전수보다 꺾임을 훨씬 크게 바꿔서(USBC 투구 로봇 실험) 범위가 넓어요. 어림값이에요.`);
}
const profileNote = () => (rpmGuessed() ? guessNote() : hasProfile() ? "적어 뒀어요. 오일 패턴 화면이 이 값으로 시작해요." : "둘 다 적어 두면 오일 패턴 화면이 이 값으로 시작해요.");

// 목록 위에, 지금 걸려 있는 필터를 하나씩 뺄 수 있는 칩으로 보여 준다
const SORT_NAMES = { old: "오래된순", "rg-asc": "RG 낮은 순", "rg-desc": "RG 높은 순", "diff-asc": "Diff 낮은 순", "diff-desc": "Diff 높은 순", "hook-asc": "훅성 낮은 순", "hook-desc": "훅성 높은 순", "late-asc": "일찍 도는 순", "late-desc": "뒤에서 도는 순", "price-asc": "가격 낮은 순", "price-desc": "가격 높은 순" };
const CHECK_NAMES = [["#f-sale", false, "판매 중만"], ["#f-spec", false, "스펙 있는 공만"], ["#f-recent", true, "2020년 이전 포함"]];
function activeChips() {
  if (state.tab === "bag") return "";
  const chip = (drop, label) => `<button type="button" data-drop="${esc(drop)}">${esc(label)} <b aria-hidden="true">×</b><span class="sr">빼기</span></button>`;
  const out = [...picked("#f-brand").map((v) => chip(`#f-brand|${v}`, v)), ...MULTI.flatMap((sel) => picked(sel).map((v) => chip(`${sel}|${v}`, v)))];
  if ($("#f-sort").value) out.push(chip("#f-sort|", SORT_NAMES[$("#f-sort").value] ?? "정렬"));
  if ($("#f-budget").value) out.push(chip("#f-budget|", $("#f-budget").selectedOptions[0].textContent));
  for (const [id, base, label] of CHECK_NAMES) if ($(id).checked !== base) out.push(chip(`${id}|check`, label));
  return out.length > 1 ? out.join("") + '<button type="button" class="all" data-drop="all">모두 풀기</button>' : out.join("");
}
function dropFilter(drop) {
  if (drop === "all") {
    for (const sel of ["#f-brand", ...MULTI]) setPicked(sel, []);
    $("#f-sort").value = "";
    $("#f-budget").value = "";
    for (const [id, base] of CHECK_NAMES) $(id).checked = base;
    return;
  }
  const [sel, value] = drop.split("|");
  if (value === "check") $(sel).checked = CHECK_NAMES.find(([id]) => id === sel)[1];
  else if (sel === "#f-sort" || sel === "#f-budget") $(sel).value = "";
  else setPicked(sel, picked(sel).filter((v) => v !== value));
}

function filterChips() {
  const sort = $("#f-sort").value;
  const group = (title, chips, cls = "") => `<div class="chip-group ${cls}"><span>${title}</span><div>${chips}</div></div>`;
  const pick = (sel, value, label, on) => `<button type="button" class="chip" data-sel="${sel}" data-val="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
  const fromSelect = (sel, all) => [...$(sel).options].map((o) => pick(sel, o.value, o.value ? o.textContent : all, o.value ? picked(sel).includes(o.value) : !picked(sel).length)).join("");
  const check = (id, label) => `<button type="button" class="chip" data-check="${id}" aria-pressed="${$(id).checked}">${label}</button>`;
  return group("나온 순서", pick("#f-sort", "", "최신순", sort === "" ) + pick("#f-sort", "old", "오래된순", sort === "old"))
    + group("RG, Diff, 훅성 순", [["rg-asc", "RG 낮은 순"], ["rg-desc", "RG 높은 순"], ["diff-asc", "Diff 낮은 순"], ["diff-desc", "Diff 높은 순"], ["hook-asc", "훅성 낮은 순"], ["hook-desc", "훅성 높은 순"], ["late-asc", "일찍 도는 순"], ["late-desc", "뒤에서 도는 순"]].map(([v, l]) => pick("#f-sort", v, l, sort === v)).join(""), "pairs")
    + group("가격", pick("#f-sort", "price-asc", "가격 낮은 순", sort === "price-asc") + pick("#f-sort", "price-desc", "가격 높은 순", sort === "price-desc"))
    + group("예산 (가격을 아는 공만)", [...$("#f-budget").options].filter((o) => o.value).map((o) => pick("#f-budget", o.value, o.textContent, $("#f-budget").value === o.value)).join(""))
    + group("등급", fromSelect("#f-power", "전체"))
    + group("외피", fromSelect("#f-cover", "전체"))
    + (state.tab === "bag" ? "" : group("조건", check("#f-sale", "판매 중만") + check("#f-spec", "스펙 있는 공만") + check("#f-recent", "2020년 이후")));
}

const ROLES = [["하이", "오일이 많은 레인에서 쓰는 강한 공"], ["미드", "제일 자주 쓰는 중간 세기 공"], ["엔트리", "레인이 말랐을 때 꺼내는 약한 공"], ["스페어", "핀이 남았을 때 곧게 치는 공"]];

const ballsOf = (ids) => ids.map((id) => state.byId.get(id)).filter(Boolean);
const myPart = (id, title, body) => `<section class="my-part" id="${id}"><h2>${title}</h2>${body}</section>`;
const seg = (name, now, options, label) => `<div class="hand" role="group" aria-label="${label}" style="grid-template-columns:repeat(${options.length},1fr)">${options.map(([value, text]) => `<button type="button" data-me="${name}" data-value="${value}" aria-pressed="${now === value}">${text}</button>`).join("")}</div>`;

// 영상에서 센 바퀴 수와 걸린 시간으로 회전수를 구한다. 느린 영상이면 그만큼 시간을 줄인다
const rpmFrom = (turns, seconds, slow) => (turns > 0 && seconds > 0 ? Math.round(turns / (seconds / slow) * 60 / 10) * 10 : 0);
const rpmMeter = () => `<details class="rpm-meter" data-keep="rpm"${state.open.rpm ? " open" : ""}><summary>회전수를 모르면 영상으로 재 보세요</summary>
      <ol><li>공 놓는 모습을 뒤에서 찍으세요. 슬로모션이 좋아요.</li><li>안 보이면 흰 테이프를 붙이세요. 손바닥과 기름 띠 자리는 피하고, 대회 전에는 떼세요.</li><li>영상을 넣고 시작과 끝 장면에서 한 번씩 누르세요.</li><li>그사이 몇 바퀴 돌았는지 세서 적으세요.</li></ol>
      <figure class="rpm-figure"><img src="photos/rpm-tape-2.webp" width="1000" height="475" loading="lazy" decoding="async" alt="오른손 기준 테이프 자리. 덤리스 공은 손가락 구멍 위, 엄지 쓰는 공은 엄지 구멍 오른쪽 옆. 기름 띠는 구멍 왼쪽을 지나간다."><figcaption><span><b>덤리스</b>손가락 구멍 위</span><span><b>엄지 쓰는 공</b>엄지 구멍 옆</span></figcaption></figure>
      <figure class="rpm-figure"><img src="photos/rpm-roll-2.webp" width="480" height="556" loading="lazy" decoding="async" alt="테이프 붙인 공이 핀으로 굴러가며 세 바퀴 도는 모습"><figcaption>테이프가 제자리로 오면 한 바퀴예요. 왼손은 좌우를 반대로 보세요.</figcaption></figure>
      <div class="rpm-video"><label class="rv-pick">영상 넣기<input type="file" id="rv-file" accept="video/*"></label><p class="note">영상은 이 기기 안에서만 열고 어디에도 안 보내요.</p>
        <div id="rv-body" hidden><video id="rv-video" playsinline muted preload="auto"></video>
          <input type="range" id="rv-seek" min="0" max="1000" step="1" value="0" aria-label="영상 위치">
          <div class="rv-steps">${[[-10, "−10장면"], [-1, "−1장면"], [1, "+1장면"], [10, "+10장면"]].map(([n, text]) => `<button type="button" data-rv="${n}">${text}</button>`).join("")}</div>
          <div class="rv-marks"><button type="button" data-rv="start">여기가 시작</button><button type="button" data-rv="end">여기가 끝</button></div>
          <p class="note" id="rv-note" aria-live="polite"></p></div></div>
      <div class="profile"><label>바퀴 수<input id="rm-turns" type="number" inputmode="decimal" min="0.5" max="20" step="0.5" placeholder="예: 3"></label><label>걸린 시간 (초)<input id="rm-seconds" type="number" inputmode="decimal" min="0.1" max="60" step="0.01" placeholder="예: 0.5"></label></div>
      <label class="rm-slow">영상 빠르기<select id="rm-slow"><option value="1">보통 영상</option><option value="4">4배 느린 영상 (120fps)</option><option value="8">8배 느린 영상 (240fps)</option></select></label>
      <p class="note" id="rm-out" aria-live="polite">바퀴 수와 시간을 적으면 회전수가 나와요.</p><button type="button" class="primary" id="rm-use" hidden>이 회전수로 쓰기</button></details>`;

// My Bag 위쪽: 내 투구 정보와 모아 둔 것들의 개수
// 투구 스타일로 넣은 회전수에는 추정이라고 붙인다. 따로 안 주면 오일 화면의 값
const rpmText = (rpm = state.lane.rpm, guess = state.lane.rpmGuess) => `${rpm} RPM${guess ? EST_TEXT : ""}`;
const profileLine = () => (hasProfile() ? [`${state.profile.speed}km/h`, rpmText(state.profile.rpm, rpmGuessed()), isLeft() ? "왼손" : "오른손"].join(", ") : "");

function myProfile() {
  const counts = [["#my-balls", "내 볼링공", state.bag.size], ["#wish-sec", "찜", ballsOf([...state.wish]).length], ["#my-lines-sec", "내 라인", state.lines.length], ["#my-patterns-sec", "내 패턴", state.patterns.mine.length]];
  const open = !hasProfile() || state.open.me;
  return `<details class="my-card" data-keep="me"${open ? " open" : ""}><summary><h2>내 투구</h2><span id="me-sum">${esc(profileLine())}</span></summary>
      <div class="profile"><label>구속 (km/h)<input id="me-speed" type="number" inputmode="decimal" min="15" max="36" step="0.5" value="${esc(state.profile.speed ?? "")}" placeholder="예: 26"></label><label>회전수 (RPM)<input id="me-rpm" type="number" inputmode="numeric" min="100" max="650" step="10" value="${esc(state.profile.rpm ?? "")}" placeholder="예: 350"></label></div>
      ${seg("hand", isLeft() ? "left" : "right", [["right", "오른손"], ["left", "왼손"]], "던지는 손")}<span class="set-title">공 회전 방향</span>${seg("axis", rollAxis(), ROLLS, "공 회전 방향")}<span class="set-title">스텝</span>${seg("walk", walkDrift() ? "angle" : "straight", WALKS, "걸어 들어가는 방향")}${gapField()}<span class="set-title">내 공 무게 (파운드)</span>${seg("weight", String(myWeight()), [["13", "13"], ["14", "14"], ["15", "15"], ["16", "16"]], "내 공 무게")}<p class="note">공 화면의 스펙과 비교표가 이 무게 값으로 나와요. 오일 패턴의 라인도 그 무게의 값으로 계산해요(그 공에 그 무게 자료가 있을 때). HOOK 점수와 추천은 15파운드 기준 그대로예요.</p>
      <p class="note" id="me-note">${profileNote()}</p><div id="me-balance">${balanceNote(state.profile.speed, state.profile.rpm)}</div>${rpmMeter()}</details>
    <div class="my-counts">${counts.map(([to, name, n]) => `<button type="button" ${n || to === "#my-balls" ? "data-go" : "data-make"}="${to}"><b>${n}</b>${name}</button>`).join("")}</div>
    <div class="my-head"><h2 class="my-title" id="my-balls">내 볼링공</h2>${bagBalls().length > 1 ? `<a class="head-link" href="#vs=${[...bagBalls()].sort((a, b) => b.hook - a.hook).slice(0, VS_MAX).map((b) => b.id).join(",")}">내 공끼리 비교</a>` : ""}</div>`;
}

// 적어 둔 점수를 패턴별로 모아, 어느 공이 잘 맞았는지 평균 순으로 보여 준다. 게임이 적으면 그대로 밝힌다
function scoreTable() {
  const played = state.lines.map((x, i) => ({ x, i, n: x.games?.length ?? 0 })).filter((r) => r.n);
  if (!played.length) return "";
  const avg = (g) => g.reduce((s, v) => s + v.s, 0) / g.length;
  // 이름이 아니라 패턴 자체(손과 패턴 번호)로 묶는다. 이름이 같은 다른 패턴은 길이를 붙여 구분한다
  const groups = new Map();
  // 직접 넣은 값은 길이가 같아도 오일량·비율이 다르면 다른 패턴이다
  const groupOf = (x) => (x.lane?.preset === "custom" ? `${x.key}|${x.lane.volume}|${x.lane.ratio}` : x.key);
  for (const r of played) groups.set(groupOf(r.x), [...(groups.get(groupOf(r.x)) ?? []), r]);
  const names = [...groups.values()].map((rows) => rows[0].x.pattern), title = (x) => `${x.pattern}${names.filter((n) => n === x.pattern).length > 1 ? ` (${[!x.pattern.includes(`${x.lane.length}피트`) && `${x.lane.length}피트`, x.lane.volume && `${x.lane.volume}mL`, x.lane.ratio && `${x.lane.ratio}:1`, x.key[0] === "L" && "왼손"].filter(Boolean).join(", ")})` : ""}`;
  const body = [...groups].map(([, rows]) => `<h3>${esc(title(rows[0].x))}</h3><ul class="my-lines">${rows.sort((a, b) => avg(b.x.games) - avg(a.x.games)).map(({ x, i, n }) => `<li><button type="button" data-open-line="${i}"><strong>${esc((x.ballName || "공 안 고름") + (x.tag ? `, ${tagName(x)}` : ""))}</strong><span>평균 ${Math.round(avg(x.games))}, 최고 ${Math.max(...x.games.map((g) => g.s))}, ${n}게임${n < 3 ? " (게임이 적어요)" : ""}</span></button></li>`).join("")}</ul>`).join("");
  return myPart("my-scores-sec", "패턴별 성적", scoreChart() + body);
}

// 적어 둔 점수의 흐름. 최근 30게임을 오래된 것부터 꺾은선으로 그리고 평균을 점선으로 긋는다. 글자는 그림 밖에 둔다(그림은 폭에 따라 줄어든다)
function scoreChart() {
  const games = recentGames(state.lines).slice(0, 30).reverse();
  if (games.length < 3) return "";
  const scores = games.map((g) => g.s), mean = scores.reduce((a, b) => a + b, 0) / scores.length, W = 320, H = 110, PAD = 8;
  const lo = Math.max(0, Math.min(...scores) - 15), hi = Math.min(300, Math.max(...scores) + 15);
  const x = (i) => PAD + (i * (W - PAD * 2)) / (scores.length - 1), y = (s) => H - PAD - ((s - lo) / (hi - lo || 1)) * (H - PAD * 2);
  const day = (g) => (g.d ? dayOf(g.d) : "");
  return `<figure class="score-chart"><figcaption>최근 ${scores.length}게임 <b>평균 ${Math.round(mean)}</b> · 최고 ${Math.max(...scores)} · 최저 ${Math.min(...scores)}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${scores.length}게임 점수 그래프. 평균 ${Math.round(mean)}점"><line class="mean" x1="${PAD}" x2="${W - PAD}" y1="${y(mean).toFixed(1)}" y2="${y(mean).toFixed(1)}"/><polyline points="${scores.map((s, i) => `${x(i).toFixed(1)},${y(s).toFixed(1)}`).join(" ")}"/>${scores.map((s, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(s).toFixed(1)}" r="${i === scores.length - 1 ? 4 : 2.5}"/>`).join("")}</svg>
    <p><span>${day(games[0])}</span><span>${day(games.at(-1))} <b>${scores.at(-1)}</b></span></p></figure>`;
}

// 공이 도감에서 빠진 라인은 열 수 없다(그 공으로 계산할 수 없다). 목록에 남겨 두되 알아보게 하고 지울 수 있게 한다
const goneLine = (x) => Boolean(x.ball) && !state.byId.has(x.ball);

function myPage() {
  const lines = state.lines.map((x, i) => goneLine(x) ? `<li class="gone"><p><strong>${esc(x.pattern)}</strong><span>${esc([x.ballName || "이름 없는 공", `스탠스 ${x.stand}${walkTag({ drift: ownWalk(x) })}`, `에임스팟 ${x.arrow}`, scoreSum(x.games)].filter(Boolean).join(", "))}</span><small>이 공이 도감에서 빠져서 열 수 없어요.</small></p><button type="button" class="ghost" data-drop-line="${i}">지우기</button></li>` : `<li class="with-drop"><button type="button" data-open-line="${i}"><strong>${esc(x.pattern)}</strong><span>${esc([x.ballName || "공 안 고름", x.tag && tagName(x), `스탠스 ${x.stand}${walkTag({ drift: ownWalk(x) })}`, `에임스팟 ${x.arrow}`, scoreSum(x.games)].filter(Boolean).join(", "))}</span></button><button type="button" class="ghost" data-drop-line="${i}" aria-label="${esc(x.pattern)} 라인 지우기">지우기</button></li>`).join("");
  const patterns = state.patterns.mine.map((p) => `<li><button type="button" data-open-pattern="${esc(p.k)}"><strong>${esc(p.name)}</strong><span>${esc([`${p.length}피트`, p.volume && `${p.volume}mL`, p.ratio && `${p.ratio}:1`].filter(Boolean).join(", "))}</span></button></li>`).join("");
  const wish = ballsOf(LISTS.wish()), seen = ballsOf(state.seen).slice(0, 4);
  const empty = [["찜한 공", wish.length], ["맞았던 라인", lines], ["직접 만든 패턴", patterns]].filter(([, has]) => !has).map(([name]) => name);
  const wishSpec = wish.filter((b) => b.hasSpec);
  return (wish.length ? myPart("wish-sec", "찜한 공", (wishSpec.length > 1 ? `<a class="head-link wish-vs" href="#vs=${wishSpec.slice(0, VS_MAX).map((b) => b.id).join(",")}">찜한 공끼리 비교</a>` : "") + grid(wish, null)) : "")
    + `<div id="my-paths">${bagLanes()}</div>`
    + (lines ? myPart("my-lines-sec", "내 라인", `<ul class="my-lines">${lines}</ul>`) : "")
    + scoreTable()
    + (patterns ? myPart("my-patterns-sec", "내 패턴", `<ul class="my-lines">${patterns}</ul>`) : "")
    + (empty.length ? `<p class="note my-empty">${empty.join(", ")}은 저장하면 여기에 모여요.</p>` : "")
    + (seen.length ? myPart("my-seen", "최근 본 공", grid(seen, null)) : "")
    + bagGaps()
    + `<section class="my-part"><h2>백업하고 보내기</h2><p class="note">기록은 이 브라우저에만 있어요. 폰을 바꿀 땐 백업 링크를 쓰세요.</p>
      <div class="my-actions"><button type="button" class="primary" data-act="backup">내 기록 백업</button>${state.bag.size ? '<button type="button" class="ghost" data-act="share">My Bag 공 목록 보내기</button>' : ""}<button type="button" class="ghost" data-act="intro">사용법 다시 보기</button></div><output id="share-out"></output></section><p class="note app-ver">지금 보는 판 ${APP_V.slice(8)}</p>`;
}

// 세기를 견줄 때는 스페어 공을 뺀다(곧게 치는 공이라 겹침도 빈자리도 아니다). 센 공부터
const isSpare = (b) => b.tier === "스페어";
const strikeBag = () => bagBalls().filter((b) => !isSpare(b)).sort((x, y) => y.hook - x.hook);
// 거의 같다고 보는 차이. 리액티브 공의 HOOK과 '어디서 도는지' 점수가 퍼진 정도(표준편차 1.21, 1.91)의 3분의 1이다
const HOOK_NEAR = 0.4, LATE_NEAR = 0.6;
const nearHook = (a, b) => Math.abs(a.hook - b.hook) < HOOK_NEAR;
// 우레탄은 어디서 도는지 매기지 않으므로 우레탄끼리만 같은 모양으로 친다. 표면을 모르는 공은 모양을 견줄 수 없다
const nearShape = (a, b) => (a.late === null || b.late === null ? a.cover === "우레탄" && b.cover === "우레탄" : Math.abs(a.late - b.late) < LATE_NEAR);

// My Bag에서 겹치는 공과 가장 크게 비는 세기. 한 단계(HOOK_STEP) 센 공과 약한 공이 모두 들어갈 만큼 벌어져야 비었다고 한다
function bagSpread() {
  const balls = strikeBag();
  if (balls.length < 2) return "";
  const pairs = balls.flatMap((a, i) => balls.slice(i + 1).filter((b) => nearHook(a, b) && nearShape(a, b)).map((b) => [a, b])).sort(([a, b], [c, d]) => (a.hook - b.hook) - (c.hook - d.hook));
  const same = pairs.slice(0, 3).map(([a, b]) => `<p class="verdict">${esc(a.name)}${josa(a.ko || a.name, "과", "와")} ${esc(b.name)}${josa(b.ko || b.name, "은", "는")} ${a.late === null ? "세기가 거의 같은 우레탄이에요" : "세기도 도는 곳도 거의 같아요"}(HOOK ${a.hook.toFixed(1)}, ${b.hook.toFixed(1)}).</p>`).join("")
    + (pairs.length > 3 ? `<p class="note">이 밖에도 ${pairs.length - 3}쌍이 거의 같아요.</p>` : "");
  const [wide] = balls.slice(1).map((low, i) => ({ low, high: balls[i], gap: balls[i].hook - low.hook })).sort((x, y) => y.gap - x.gap);
  let empty = "";
  if (wide.gap >= HOOK_STEP * 2) {
    const mid = (wide.high.hook + wide.low.hook) / 2;
    const picks = distinct(wide.low, state.balls.filter((b) => b.status === "판매 중" && b.hasSpec && !isSpare(b) && Math.abs(b.hook - mid) <= HOOK_STEP / 2), 3);
    empty = `<p class="verdict">${esc(wide.low.name)}(HOOK ${wide.low.hook.toFixed(1)})${josa(wide.low.ko || wide.low.name, "과", "와")} ${esc(wide.high.name)}(${wide.high.hook.toFixed(1)}) 사이가 비어 있어요.</p>${picks.length ? `<p class="note">그 가운데쯤(HOOK ${mid.toFixed(1)})인 지금 파는 공이에요.</p>${grid(picks, null)}` : ""}`;
  }
  const noSpec = ballsOf([...state.bag]).filter((b) => !b.hasSpec && !isSpare(b)), names = (list) => esc(list.map((b) => b.name).join(", "));
  const even = same || empty ? "" : `<p class="verdict">${balls.some((b) => b.late === null && b.cover !== "우레탄") ? "크게 비는 세기는 없어요." : "거의 같은 공도, 크게 비는 세기도 없어요."}</p>`;
  return `<div class="bag-spread">${bagMap(balls)}${same}${empty}${even}${tip("spread", "HOOK과 도는 곳으로 견줬어요.", `HOOK 차이가 ${HOOK_NEAR}보다 작고 도는 곳도 비슷하면 거의 같다고 해요. 이웃한 두 공의 HOOK이 ${HOOK_STEP * 2} 넘게 벌어지면 비었다고 해요. 스페어 공은 빼고 봐요.${noSpec.length ? ` ${names(noSpec)}: 스펙 자료가 없어서 뺐어요.` : ""} ${HOOK_SHORT}`)}</div>`;
}

// 내 공을 어디서 도는지(가로)와 HOOK(세로)에 놓은 그림. 흐린 점은 지금 파는 공이다. 점은 한 줄의 path로 그려 가볍다
const MAP_X = (late) => 28 + (late - 1) / 9 * 280, MAP_Y = (hook) => 232 - (hook - 1) / 9 * 220;
let mapCloud = "";
function bagMap(all) {
  const balls = all.filter((b) => b.late !== null);
  if (!balls.length) return "";
  mapCloud ||= [...new Set(state.balls.filter((b) => b.status === "판매 중" && b.hasSpec && b.late !== null).map((b) => `M${Math.round(MAP_X(b.late))} ${Math.round(MAP_Y(b.hook))}h0`))].join("");
  // 번호가 겹치면 옆으로 비켜 놓고 제자리와 선으로 잇는다
  const spots = [[0, 0], ...[26, 52, 78].flatMap((r) => Array.from({ length: 12 }, (_, i) => [r * Math.cos(i * Math.PI / 6), r * Math.sin(i * Math.PI / 6)]))], put = [];
  for (const b of balls) {
    const x = MAP_X(b.late), y = MAP_Y(b.hook);
    const [at, to] = spots.map(([dx, dy]) => [x + dx, y + dy]).find(([cx, cy]) => cx >= 12 && cx <= 308 && cy >= 12 && cy <= 232 && put.every((o) => Math.hypot(o.at - cx, o.to - cy) >= 24)) ?? [x, y];
    put.push({ b, x, y, at, to });
  }
  const px = (v) => v.toFixed(1), item = (b, mark) => `<li><a href="#b=${b.id}"><b>${mark}</b><span>${esc(b.name)}&nbsp;<i>${b.hook.toFixed(1)}</i></span></a></li>`;
  // 어디서 도는지 매기지 않는 공은 그림에 자리가 없다. 빠진 줄 모르고 지나치지 않게 까닭과 함께 바로 아래에 적는다
  const off = (list, why) => (list.length ? `<div class="off"><ol>${list.map((b) => item(b, "")).join("")}</ol><small>${why} 그림에는 없어요.</small></div>` : ""), unseen = all.filter((b) => b.late === null);
  return `<figure class="bag-map"><svg viewBox="0 0 320 244" role="group" aria-label="내 공의 세기와 도는 곳">
    ${[2, 4, 6, 8, 10].map((n) => `<line x1="28" x2="308" y1="${px(MAP_Y(n))}" y2="${px(MAP_Y(n))}"/><text x="20" y="${px(MAP_Y(n) + 5)}" text-anchor="end">${n}</text>`).join("")}
    <path class="cloud" d="${mapCloud}"/><text x="32" y="26">많이 휨</text><text x="32" y="228">덜 휨</text>
    ${put.map(({ b, x, y, at, to }, i) => `<a href="#b=${b.id}" aria-label="${i + 1}. ${esc(b.name)}, HOOK ${b.hook.toFixed(1)}, ${lateWord(b.late)}">${at === x && to === y ? "" : `<path class="lead" d="M${px(x)} ${px(y)}L${px(at)} ${px(to)}"/><circle class="true" cx="${px(x)}" cy="${px(y)}" r="3"/>`}<circle class="hit" cx="${px(at)}" cy="${px(to)}" r="18"/><circle class="dot" cx="${px(at)}" cy="${px(to)}" r="11"/><text class="no" x="${px(at)}" y="${px(to + 5)}" text-anchor="middle">${i + 1}</text></a>`).join("")}</svg>
    <p><span>일찍 돎</span><span>뒤에서 돎</span></p>
    <ol>${put.map(({ b }, i) => item(b, i + 1)).join("")}</ol>${off(unseen.filter((b) => b.cover === "우레탄"), "우레탄이라")}${off(unseen.filter((b) => b.cover !== "우레탄"), "표면을 몰라서")}
    <figcaption>세로는 HOOK, 흐린 점은 지금 파는 공이에요.</figcaption></figure>`;
}

// 공 화면에서 이 공이 내 공들 사이 어디쯤인지 한 줄로
function bagPlace(b) {
  const balls = strikeBag().filter((o) => o.id !== b.id);
  if (b.hook === null || isSpare(b) || !balls.length) return "";
  const name = (o, end = "") => esc(o.name) + end, and = (o) => name(o, josa(o.ko || o.name, "과", "와"));
  const [near] = balls.filter((o) => nearHook(o, b)).sort((x, y) => nearShape(y, b) - nearShape(x, b) || Math.abs(x.hook - b.hook) - Math.abs(y.hook - b.hook));
  const above = balls.findLast((o) => o.hook > b.hook), below = balls.find((o) => o.hook < b.hook);
  const end = (word, o) => (state.bag.has(b.id) ? `제일 ${word} 공이에요` : `${balls.length > 1 ? `제일 ${word} ` : ""}${name(o)}보다 ${word === "센" ? "세요" : "약해요"}`);
  const said = near ? (nearShape(near, b) ? `${and(near)} 거의 같아요` : `${and(near)} 세기는 거의 ${near.late === null || b.late === null ? "같아요" : `같고 더 ${b.late > near.late ? "뒤에서" : "일찍"} 돌아요`}`)
    : above && below ? `${and(above)} ${name(below)} 사이 세기예요` : above ? end("약한", above) : end("센", below);
  return `<p class="note">My Bag 기준: ${said}.</p>`;
}

function bagGaps() {
  const owned = [...state.bag].map((id) => state.byId.get(id));
  if (!owned.length) return "";
  const unknown = owned.filter((b) => !b.tier).length;
  const rows = ROLES.map(([tier, use]) => {
    const mine = owned.filter((b) => b.tier === tier);
    if (mine.length) return `<div class="role"><h3>${tier} <b>${mine.length}개</b></h3><p class="note">${mine.map((b) => esc(b.name)).join(", ")}</p></div>`;
    const lines = new Set();
    const picks = state.balls.filter((b) => b.tier === tier && b.status === "판매 중" && (tier !== "미드" || b.cover !== "우레탄") && !lines.has(b.brand + b.line) && lines.add(b.brand + b.line)).slice(0, 3);
    return `<div class="role missing"><h3>${tier} <b>비어 있어요</b></h3><p class="note">${use}이에요.</p>${grid(picks, null)}</div>`;
  }).join("");
  return `<section class="bag-gaps"><h2>빈자리 찾기</h2>${bagSpread()}${rows}${tip("roles", "꼭 네 가지를 다 갖출 필요는 없어요.", `지금 파는 공 중 최근 것을 보여 드려요. 등급은 근거가 있는 것만 써요(제조사나 판매처의 분류, 같은 시리즈 기준).${unknown ? ` 등급을 못 찾은 ${unknown}개는 빼고 봤어요.` : ""}`)}</section>`;
}

const surfaceName = (s) => (s.polished ? "폴리시" : s.grit === null ? "표면 모름" : `${s.grit}방`);
// 표면을 바꾸면 지금 고른 레인에서 어떻게 달라지는지. 지금 표면의 추천 라인에서 그대로 던졌을 때를 계산한다
function surfaceMath(b) {
  if (!b.hasSpec || !isReactive(b)) return "";
  const { known, pattern } = oilRows();
  if (!known) return "";
  const plan = lanePlan(state.lane), base = physicsLine(plan, b);
  if (!base) return "";
  const now = surfaceNow(b), here = simulate(plan, b, base.lay, base.arrow);
  if (here.gutter) return "";
  const tryAt = (s) => { state.surfaceTry = { id: b.id, now: s }; try { return simulate(plan, b, base.lay, base.arrow); } finally { state.surfaceTry = null; } };
  const rows = [[1000, false], [2000, false], [3000, false], [4000, false], [GRIT_POLISH, true]].map(([grit, polished]) => ({ grit, polished })).filter((s) => surfaceName(s) !== surfaceName(now)).map((s) => {
    const r = tryAt(s), gap = r.gutter ? null : r.hit - here.hit;
    return `<div><dt>${surfaceName(s)}</dt><dd>${r.gutter ? "거터로 빠져요" : `${Math.round(r.breakFt)}피트에서 꺾이기 시작, 핀 앞에서 ${Math.abs(gap) < 0.25 ? "거의 같은 곳" : `${Math.abs(gap).toFixed(1)}보드 ${gap > 0 ? "더" : "덜"} 꺾여요`}`}</dd></div>`;
  }).join("");
  return `<h3>이 레인에서는</h3><p class="note">${esc(pattern.name)}, ${plan.speed}km/h, ${rpmText(plan.rpm)}. 공장 마감 ${esc(b.finish || "자료 없음")}. 지금 표면: ${surfaceWord(b)}. 이 표면의 추천 라인(스탠스 ${base.stand}${walkTag(base)}, 에임스팟 ${base.arrow})에서 그대로 던졌을 때예요. 지금은 ${Math.round(here.breakFt)}피트에서 꺾이기 시작해요. 아래는 그 방수로 막 손질했을 때예요.</p><dl class="traits">${rows}</dl><p class="note">계산으로 낸 값이라 실제와 다를 수 있어요. <a href="#lane">패턴 바꾸기</a></p>`;
}

function surfaceGuide(b) {
  if (b.cover === "폴리에스터" || !b.cover || b.cover === "기타") return "";
  const polished = isPolished(b.finish);
  const earlier = polished ? "광택을 걷어내고 3000방쯤으로 문지르기. 더 일찍 잡게 하려면 2000방" : b.rough === null ? "지금 표면보다 낮은 번호(거친) 패드로 문지르기" : b.rough >= 0.8 ? "이미 거친 표면이에요. 닳아서 매끈해졌으면 같은 번호로 다시 문지르기" : b.rough >= 0.55 ? "1000방처럼 번호가 더 낮은 패드로 문지르기" : "2000방이나 1000방처럼 번호가 낮은 패드로 문지르기";
  const longer = polished ? "이미 광택 표면이에요. 광택이 죽었으면 광택제로 다시 내기" : "4000방처럼 번호가 높은 패드로 문지르기. 더 길게 보내려면 광택 내기";
  const rows = [["출고 상태", b.finish || "자료 없음"], ["더 일찍 구르게", earlier], ["더 길게 보내기", longer]];
  return section("표면 손보기", `<dl class="traits">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><div id="surface-math"${state.open.surface ? "" : " data-wait"}>${state.open.surface ? surfaceMath(b) : ""}</div>`, "패드 번호가 낮을수록 표면이 거칠어져서 일찍 굴러요. 일반적인 방법이라 공마다 차이가 있어요. 대회에서는 경기 중에 표면을 바꾸는 걸 막는 경우가 있으니 규정을 확인하세요.");
}

const VIEW_IDS = ["q", "f-brand", "f-cover", "f-power", "f-sort", "f-spec", "f-sale", "f-recent", "f-budget"];
function keepView() {
  sessionStorage.setItem(VIEW_KEY, JSON.stringify({ feed: state.feed, set: VIEW_IDS.map((id) => { const el = $(`#${id}`); return el.type === "checkbox" ? el.checked : el.multiple ? picked(`#${id}`) : el.value; }) }));
}
// 폰이 탭을 정리했다가 다시 열어도 찾던 목록이 그대로 나온다
function bringView() {
  let old;
  try { old = JSON.parse(sessionStorage.getItem(VIEW_KEY)); } catch { return; }
  if (!old || typeof old.feed !== "string" || !Array.isArray(old.set) || old.set.length !== VIEW_IDS.length) return;
  state.feed = old.feed;
  VIEW_IDS.forEach((id, i) => { const el = $(`#${id}`); if (el.type === "checkbox") el.checked = old.set[i]; else if (el.multiple) setPicked(`#${id}`, [old.set[i]].flat().filter(Boolean)); else el.value = old.set[i]; });
}

// 첫 화면 위의 바로 가기: My Bag에 공이 있는 사람에게만, 마지막으로 저장한 라인과 치면서 맞추기를 보여 준다
function quickRow() {
  if (state.tab === "bag" || !state.bag.size) return "";
  // 새로 저장한 라인이 맨 앞이다. 누르면 그 패턴과 공으로 오일 패턴 화면을 연다
  const at = state.lines.findIndex((x) => !goneLine(x)), last = state.lines[at];
  return `${last ? `<button type="button" class="quick-line" data-open-line="${at}"><small>지난번 라인</small><b>${esc(`스탠스 ${last.stand}${walkTag({ drift: ownWalk(last) }, "(", ")", true)} / 에임스팟 ${last.arrow} · ${last.pattern}`)}</b></button>` : '<a class="quick-line" href="#lane"><small>오일 패턴</small><b>내 공으로 라인 보기</b></a>'}<button type="button" class="quick-play" data-quick-play>치면서 맞추기</button>${quickCare()}${quickScores()}`;
}

// 손질할 때가 된 공은 첫 화면에서 바로 알려 준다(공 화면까지 들어가야 보이면 놓친다). 많으면 둘까지만
function quickCare() {
  // 스펙이 없는 공도 손질은 해야 한다(bagBalls는 스펙 있는 공만 준다)
  return ballsOf([...state.bag]).map((b) => [b, careDue(b)]).filter(([, due]) => due.length).slice(0, 2).map(([b, due]) => `<a class="quick-line half due" href="#b=${b.id}"><small>${esc(due.join(" · "))} 할 때</small><b>${esc(b.name)}</b></a>`).join("");
}

// 적은 점수를 최근 것부터. 날짜가 같으면 시각이 있는 것이 먼저다(시각은 나중에 생긴 기능이라, 시각 없는 점수는 그보다 전에 적은 것이다).
// 시각끼리는 시각으로, 시각 없는 것끼리는 적은 순서의 뒤쪽을 최근으로 본다. 언제나 한 줄로 서는 순서여야 한다
function recentGames(lines) {
  const timeOf = (g) => g.t ?? (typeof g.c === "number" && g.c > 1 ? g.c : 0);
  return lines.flatMap((x) => x.games ?? []).map((g, n) => ({ g, n, at: timeOf(g) }))
    .sort((a, b) => (b.g.d ?? "").localeCompare(a.g.d ?? "") || (b.at > 0) - (a.at > 0) || b.at - a.at || b.n - a.n).map((r) => r.g);
}

const dayOf = (date) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
// 이 공으로 적어 둔 점수. 저장한 라인마다 흩어져 있는 것을 모은다. 올해가 아니면 해도 적는다
function ballScore(id) {
  const games = recentGames(state.lines.filter((x) => x.ball === id)), last = games[0]?.d;
  return scoreSum(games) + (last ? `, 마지막 ${last.slice(0, 4) === dayText(0).slice(0, 4) ? "" : `${last.slice(0, 4)}년 `}${dayOf(last)}` : "");
}

// 가장 최근에 적은 점수 셋(최근 것이 앞)
function quickScores() {
  const games = recentGames(state.lines).slice(0, 3);
  return games.length ? `<a class="quick-line half" href="#bag"><small>최근 점수</small><b>${games.map((g) => g.s).join(", ")}</b></a>` : "";
}

function renderList() {
  markBrand();
  $("#quick").innerHTML = quickRow();
  const rows = filtered();
  if (state.tab !== "bag") keepView();
  const active = MULTI.reduce((n, id) => n + picked(id).length, 0) + ($("#f-sort").value ? 1 : 0) + ($("#f-budget").value ? 1 : 0) + (state.tab === "bag" ? 0 : [["#f-sale", false], ["#f-spec", false], ["#f-recent", true]].filter(([id, base]) => $(id).checked !== base).length);
  $("#filter-label").innerHTML = active ? `필터 <b>${active}</b>` : "필터";
  $("#filter-chips").innerHTML = filterChips();
  $("#active-chips").innerHTML = activeChips();
  $("#filter-toggle").classList.toggle("on", active > 0);
  $("#bagbar").innerHTML = state.tab !== "bag" ? ""
    : state.shared ? `<button type="button" class="primary" data-act="import">My Bag에 담기</button><a class="ghost" href="#bag">My Bag 보기</a>`
    : myProfile();
  $("#count").textContent = state.tab === "bag" && !state.shared && !state.bag.size
    ? "아직 담은 공이 없어요. 공을 열어 ‘My Bag에 담기’를 누르세요."
    : `${rows.length.toLocaleString("ko-KR")}개${state.guess ? ". 똑같은 이름은 없어서 비슷한 이름을 보여 드려요." : ""}`;
  $("#filter-done").textContent = `${rows.length.toLocaleString("ko-KR")}개 보기`;
  $("#list").innerHTML = rows.slice(0, state.shown).map((b) => `
    <li><a class="tile" href="#b=${b.id}">
      ${b.tier ? `<b class="tier">${esc(b.tier)}${b.series ? EST : ""}</b>` : ""}
      ${thumb(b, "lg")}
      <strong>${esc(b.name)}</strong>
      <span class="meta">${esc(b.brand)}${b.year ? ` <i>${esc(b.year)}</i>` : ""}${(state.tab !== "bag" || state.shared) && state.bag.has(b.id) ? '<b class="mine">담음</b>' : ""}</span>
      ${priceOf(b) === null ? "" : `<span class="price">${priceOf(b).toLocaleString("ko-KR")}원${state.shops.balls[b.id][3] === "품절" ? "<i>품절</i>" : ""}</span>`}
      <span class="spec">${[coverText(b), b.hasSpec ? `RG ${b.rg.toFixed(3)}` : "", b.hasSpec ? `Diff ${b.diff.toFixed(3)}${b.specGuess ? EST_TEXT : ""}` : ""].filter(Boolean).map((t) => `<i>${esc(t)}</i>`).join("")}${b.hook === null ? "" : `<i>HOOK ${b.hook.toFixed(1)}${EST}</i>`}</span>
      ${state.tab === "bag" && !state.shared && state.notes[b.id]?.layout ? `<span class="layout">레이아웃 ${esc(state.notes[b.id].layout)}</span>` : ""}
      ${state.tab === "bag" && !state.shared && ballScore(b.id) ? `<span class="layout">내 점수 ${ballScore(b.id)}</span>` : ""}
      ${state.tab === "bag" && !state.shared && careDue(b).length ? `<span class="due">${careDue(b).join(", ")} 할 때</span>` : ""}
      ${saleText(b) ? `<em class="sale${b.status === "출시 예정" ? " soon" : ""}">${saleText(b)}</em>` : ""}
    </a></li>`).join("");
  $("#feeds").hidden = state.tab === "bag";
  for (const btn of $("#feeds").children) btn.setAttribute("aria-pressed", btn.dataset.feed === state.feed && !(state.feed === "new" && $("#f-sort").value));
  if (state.tab !== "bag" && !rows.length) $("#count").textContent = state.feed === "seen" && !state.seen.length ? "아직 본 공이 없어요. 공을 열어 보면 여기에 모여요." : state.feed === "wish" && !state.wish.size ? "아직 찜한 공이 없어요. 사고 싶은 공을 열어 ‘찜하기’를 누르세요." : (active && $("#q").value.trim() ? "필터에 걸려서 안 보일 수 있어요. 필터를 지우고 다시 찾아 보세요." : "조건에 맞는 공이 없어요.");
  $("#bag-gaps").innerHTML = state.tab === "bag" && !state.shared ? myPage() : "";
  $("#more").hidden = rows.length <= state.shown;
  $("#bag-count").textContent = state.bag.size;
  $("#bag-count").toggleAttribute("data-zero", !state.bag.size);
  $("#wish-count").textContent = state.wish.size;
}

function card(b, base, showHook = false) {
  const fit = base?.fits?.get(b.id).score ?? null;
  const score = base && !showHook && fit === null ? similarity(base, b) : null;
  const shift = showHook ? b.hook - base.hook : null;
  return `<a class="card" href="#b=${b.id}">
    ${thumb(b)}
    <span class="card-text">
      <strong>${esc(b.name)}</strong>
      <span>${esc([b.brand, b.year, saleText(b)].filter(Boolean).join(", "))}</span>
      <span class="why">${esc(base && base.rg !== undefined ? reason(base, b) : specLine(b))}</span>
    </span>
    ${score === null ? "" : `<span class="score" title="스펙이 비슷한 정도">${score}<small>%</small></span>`}
    ${fit === null ? "" : `<span class="score" title="조건에 맞는 정도">${fit}<small>점</small></span>`}
    ${shift === null ? "" : `<span class="score" title="HOOK 점수 차이"><small>HOOK</small> ${base.rg === undefined && Math.abs(shift) < 0.15 ? "딱 맞음" : signed(shift, 1)}</span>`}
  </a>`;
}

const section = (title, body, note = "") => body ? `<section><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ""}${body}</section>` : "";
const grid = (items, base, showHook = false) => items.length ? `<div class="grid">${items.map((b) => card(b, base, showHook)).join("")}</div>` : "";

// 공 화면의 성격 표. 지금 표면이 바뀌면(손질, 게임 수, 지금 표면 고르기) 이 표도 다시 그린다(refreshBallCalc)
const traitRows = (b) => traits(b).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
// 스페어 공을 뺀 도감의 RG와 Diff를 낮은 것부터 세운 것. 처음 쓸 때 한 번만 만든다(첫 목록이 늦게 뜨지 않게)
const ranks = () => state.ranks ??= Object.fromEntries(["rg", "diff"].map((key) => [key, state.balls.filter((b) => b.hasSpec && !isSpare(b)).map((b) => b[key]).sort((x, y) => x - y)]));
// 도감에서 어디쯤인지: 아래 4분의 1은 낮은 편, 위 4분의 1은 높은 편. 값이 같은 공이 많아서 같은 값끼리는 가운데 자리로 친다
function rankSay(key, value, low, high) {
  const all = ranks()[key], under = all.filter((v) => v < value).length, at = (under + all.filter((v) => v === value).length / 2) / all.length * 100;
  const where = `(${at <= 50 ? `하위 ${Math.max(1, Math.round(at))}` : `상위 ${Math.max(1, Math.round(100 - at))}`}%)`;
  return at <= 25 ? `도감에서 낮은 편${where}. ${low}` : at >= 75 ? `도감에서 높은 편${where}. ${high}` : `도감에서 중간쯤${where}`;
}
function traits(b) {
  const out = [];
  const lane = { 솔리드: "오일이 많아도 레인을 일찍 잡아요", 펄: "앞에서는 쭉 밀리다가 뒤에서 꺾여요. 오일이 보통이거나 적을 때 좋아요", 하이브리드: "솔리드와 펄의 중간이에요", 우레탄: "일찍 구르고 완만하게 휘어요. 짧은 패턴이나 컨트롤할 때 좋아요", 폴리에스터: "거의 안 꺾여요. 스페어 잡을 때 써요" }[b.cover];
  if (lane) out.push(["외피", `${b.cover}. ${lane}`]);
  // 제조사가 적은 공장 마감을 그대로 보여 주고, 계산에 쓰는 방수를 옆에 적는다. 방수를 못 읽는 공과 리액티브가 아닌 공은 원문만
  if (b.finish && !(b.grit !== null && isReactive(b))) out.push(["공장 표면", b.finish]);
  if (b.grit !== null && isReactive(b)) out.push(["공장 표면", `${b.finish ? `${b.finish} (${b.polished ? "폴리시로" : `${b.grit}방으로`} 읽어요)` : b.polished ? "폴리시" : `${b.grit}방`}. ${b.polished ? "오일에서는 미끄러지며 힘을 갖고 가다가, 뒤에서 크게 꺾여요" : b.grit <= 1500 ? "거칠어서 오일에서 일찍 잡혀요. 힘을 먼저 쓰고 뒤는 완만하게 들어와요" : b.grit <= 3000 ? "중간쯤에서 잡히기 시작해요" : "매끈해서 길게 가요. 폴리시만큼 뒤에서 세게 꺾이지는 않아요"}. 라인 계산에는 지금 표면을 써요: ${surfaceWord(b)}`]);
  if (b.hasSpec) {
    // 성격을 가르는 기준이 15파운드 값이라, 내 무게가 다르면 그렇다고 적는다
    const rank = (key, low, high) => `${b[key].toFixed(3)}${myWeight() === 15 ? "" : " (15파운드 값)"}${isSpare(b) ? "" : `. ${rankSay(key, b[key], low, high)}`}`;
    out.push(["RG", rank("rg", "RG만 보면 일찍 구르는 쪽이에요", "RG만 보면 길게 가는 쪽이에요")]);
    out.push(["Diff", rank("diff", "완만하게 휘고 다루기 쉬운 쪽이에요", "크게 꺾이는 쪽이에요")]);
  }
  if (b.coreType === "비대칭") out.push(["코어", `비대칭${b.mb !== null ? ` (매스바이어스 ${b.mb.toFixed(3)}${myWeight() === 15 ? "" : ", 15파운드 값"})` : ""}. 꺾일 때 확 꺾이는 편이에요`]);
  else if (b.coreType === "대칭") out.push(["코어", "대칭. 고르게 휘어서 다루기 쉬워요"]);
  if (b.lane) out.push(["제조사 권장 레인", b.lane]);
  return out;
}

function bagCompare(b) {
  const owned = [...state.bag].map((id) => state.byId.get(id)).filter((o) => o && o.id !== b.id && o.hasSpec);
  if (!owned.length || !b.hasSpec) return "";
  const ranked = owned.map((o) => ({ o, s: similarity(b, o) })).sort((x, y) => y.s - x.s);
  const top = ranked[0];
  const verdict = top.s >= 80 ? `내 볼링공 중 ${esc(top.o.name)}와 스펙이 거의 같아요. 쓰임새가 겹칠 수 있어요.`
    : top.s >= 40 ? `내 볼링공 중 ${esc(top.o.name)}와 가장 가깝지만 차이가 있어요.`
    : "내 볼링공들과 스펙이 달라서 쓰임새가 안 겹쳐요.";
  return section("My Bag과 비교", `<p class="verdict">${verdict}</p>${grid(ranked.slice(0, 4).map((r) => r.o), b)}`);
}

function pool(b) {
  return state.balls.filter((o) => o.hasSpec && o.id !== b.id && (!state.simSale || o.status === "판매 중") && (!state.simOther || o.brand !== b.brand));
}

const JUMP_NAMES = [[/^어떤 공/, "성격"], [/^표면/, "표면"], [/^비슷한/, "비슷한 공"], [/덜 꺾이는/, "덜 꺾이는 공"], [/더 꺾이는/, "더 꺾이는 공"], [/뒤에서 도는/, "뒤에서 도는 공"], [/일찍 도는/, "일찍 도는 공"], [/^같은 계열/, "같은 계열"], [/^같은 코어/, "같은 코어"], [/다른 공$/, "같은 회사"], [/^스펙/, "스펙"], [/^어떻게/, "계산"]];

// 긴 화면에서 원하는 곳으로 바로 가는 버튼 줄. 화면에 실제로 있는 제목으로 만든다.
function addJumps(el) {
  const heads = [...el.querySelectorAll("section > h2, section > .fold > summary > h2")];
  const items = heads.map((h, i) => [i, JUMP_NAMES.find(([re]) => re.test(h.textContent))?.[1]]).filter(([, name]) => name);
  const nav = document.createElement("nav");
  nav.className = "jump";
  nav.setAttribute("aria-label", "이 화면에서 바로 가기");
  nav.innerHTML = items.map(([i, name]) => `<button type="button" data-jump="${i}">${name}</button>`).join("");
  nav.addEventListener("click", (e) => {
    const { jump } = e.target.dataset;
    if (jump) glideTo(heads[Number(jump)]);
  });
  el.querySelector(".hero").after(nav);
}

// b와 색만 다른 공을 빼고, 나머지도 같은 공은 하나씩만 남긴다
const distinct = (b, balls, n) => { const seen = new Set([sameBall(b)]); return balls.filter((o) => !seen.has(sameBall(o)) && seen.add(sameBall(o))).slice(0, n); };
const similarTo = (b, balls) => balls.map((o) => ({ o, s: similarity(b, o) })).sort((x, y) => y.s - x.s).map((r) => r.o);
// 스펙은 비슷하면서 한 단계쯤 다른 공: 더(more) 또는 덜(less) 꺾이는 공, 더 뒤에서(late) 또는 더 일찍(early) 도는 공.
// 도는 곳 점수는 HOOK보다 1.6배쯤 넓게 퍼져 있어(표준편차 1.91과 1.21) 한 단계도 그만큼 크다. 도는 곳을 바꿀 때 세기는 한 단계 안에서 붙잡아 둔다
const HOOK_STEP = 1.2, STEPS = { more: ["hook", 1, 1], less: ["hook", -1, 1], late: ["late", 1, 1.6], early: ["late", -1, 1.6] };
const stepFrom = (b, balls, way) => {
  const [key, dir, wide] = STEPS[way], by = (o) => (o[key] - b[key]) * dir / wide;
  return balls.filter((o) => b[key] !== null && o[key] !== null && by(o) >= 0.6 && by(o) <= 2.2 && (key === "hook" || Math.abs(o.hook - b.hook) < 0.6))
    .map((o) => ({ o, cost: Math.abs(by(o) - HOOK_STEP) + (100 - similarity(b, o)) / 40 })).sort((x, y) => x.cost - y.cost).map((r) => r.o);
};

function renderDetail() {
  const el = $("#detail");
  const b = state.byId.get(currentId());
  document.body.dataset.view = b ? "detail" : "list";
  if (!b) {
    el.innerHTML = "";
    document.title = "Ballog";
    return;
  }
  document.title = `${b.name}, Ballog`;
  state.seen = [b.id, ...state.seen.filter((id) => id !== b.id)].slice(0, SEEN_MAX);
  localStorage.setItem(SEEN_KEY, JSON.stringify(state.seen));
  const inBag = state.bag.has(b.id);
  const facts = [["커버스톡", b.coverstock], ["출고 마감", b.finish], ["코어", b.core], ["출시일", b.released && b.kr ? `${b.released} (한국)` : releaseText(b)], ["USBC 승인일", b.usbc], ["등급", gradeText(b) || (b.cover === "폴리에스터" ? "" : "근거 있는 분류를 못 찾았어요")]].filter(([, v]) => v);
  let body = "";
  if (b.hasSpec) {
    const candidates = pool(b);
    const similar = distinct(b, similarTo(b, candidates), 6);
    const shifted = (way) => distinct(b, stepFrom(b, candidates, way), 4);
    const chips = `<div class="chips">
      <label><input type="checkbox" id="sim-sale"${state.simSale ? " checked" : ""}> 판매 중만</label>
      <label><input type="checkbox" id="sim-other"${state.simOther ? " checked" : ""}> 다른 브랜드만</label></div>`;
    body += bagCompare(b);
    body += `<section><h2>비슷한 공</h2><p class="note">숫자가 클수록 스펙이 비슷해요.</p>${chips}${grid(similar, b) || '<p class="note">조건에 맞는 공이 없어요.</p>'}</section>`;
    body += fold("less", section("조금 덜 꺾이는 공", grid(shifted("less"), b, true), "스펙은 비슷한데 한 단계쯤 덜 꺾이는 공이에요."));
    body += fold("more", section("조금 더 꺾이는 공", grid(shifted("more"), b, true), "스펙은 비슷한데 한 단계쯤 더 꺾이는 공이에요."));
    body += fold("late", section("조금 더 뒤에서 도는 공", grid(shifted("late"), b), "세기는 비슷한데 더 길게 가다 핀 앞에서 확 꺾이는 공이에요."));
    body += fold("early", section("조금 더 일찍 도는 공", grid(shifted("early"), b), "세기는 비슷한데 더 일찍 돌아서 부드럽게 들어가는 공이에요."));
  } else {
    body += `<section><h2>비슷한 공</h2><p class="note">이 공은 RG와 Diff 자료가 없어 비슷한 공을 계산할 수 없어요.</p></section>`;
  }
  const brandBalls = state.balls.filter((o) => o.brand === b.brand && o.id !== b.id);
  const line = brandBalls.filter((o) => (o.line === b.line || o.name.toLowerCase().startsWith(b.line + " ")) && b.line.length > 2).slice(0, 8);
  const lineIds = new Set(line.map((o) => o.id));
  body += fold("line", section(`같은 계열 (${esc(b.lineName)})`, grid(line, null)));
  // 코어 이름이 같은 같은 회사 공. '팬케이크'처럼 여러 코어를 뭉뚱그린 이름은 뺀다
  const sameCore = b.core && !/pancake|piece|^symmetric|^asymmetric|traditional|미확인/i.test(b.core) ? brandBalls.filter((o) => o.core === b.core).slice(0, 8) : [];
  body += fold("core", section(`같은 코어 (${esc(b.core || "")})`, grid(sameCore, null), "코어가 같아도 외피가 다르면 움직임이 달라요."));
  body += fold("brand", section(`${esc(b.brand)}의 다른 공`, grid(brandBalls.filter((o) => !lineIds.has(o.id)).slice(0, 8), null), "최근에 나온 순서예요."));

  el.innerHTML = `
    ${backLink("")}
    <header class="hero">
      <div class="anno">${thumb(b, "big")}<span class="dot d1" aria-hidden="true">1</span><span class="dot d2" aria-hidden="true">2</span></div>
      <div class="hero-text">
        <p class="brand">${esc([b.brand, b.year].filter(Boolean).join(", "))}${b.tier ? ` <b class="tier-chip">${esc(b.tier)}</b>${b.series ? EST : ""}` : ""}</p>
        <h1>${esc(b.name)}</h1>
        ${b.ko ? `<p class="ko">${esc(b.ko)}</p>` : ""}
        <p class="status" data-status="${esc(b.status)}">${esc(!b.status || b.status === "미확인" ? MARKET[b.market] ?? "판매 여부는 아직 몰라요" : saleText(b) || b.status)}</p>
        <ol class="callouts">
          <li><b>외피</b><strong>${esc(b.cover || "미확인")}${b.coverGuess ? EST : ""}</strong><span>${esc([b.coverstock, b.finish].filter(Boolean).join(", "))}</span></li>
          <li><b>코어</b><strong>${esc(b.core || (b.coreType && b.coreType !== "제조사 미표기" ? b.coreType : "이름 미확인"))}</strong><span>${esc(b.core && b.coreType && b.coreType !== "제조사 미표기" ? b.coreType : "")}</span>${b.coreImg ? `<img class="core-img" src="${esc(b.coreImg)}" alt="${esc(b.core)} 코어 모양" loading="lazy" referrerpolicy="no-referrer">` : `<a class="core-link" href="https://www.google.com/search?udm=2&q=${encodeURIComponent(`${b.brand} ${b.name} core`)}" target="_blank" rel="noopener">코어 그림이 아직 없어요. 구글에서 보기</a>`}</li>
        </ol>
        ${specBlock(b)}
        <div class="actions">
          <button type="button" class="primary" id="bag-toggle" aria-pressed="${inBag}">${inBag ? "My Bag에서 빼기" : "My Bag에 담기"}</button>
          <button type="button" class="ghost" id="wish-toggle" aria-pressed="${state.wish.has(b.id)}">${state.wish.has(b.id) ? "찜 빼기" : "찜하기"}</button>
          ${b.hasSpec ? `<a class="ghost" href="#vs=${b.id}">다른 공과 비교</a><button type="button" class="ghost" data-pick-lane="${esc(b.label)}">이 공으로 라인 보기</button>` : ""}
          <span class="shop-slot" data-id="${b.id}">${shopLink(b)}</span>
          <a class="ghost" href="https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${b.ko || b.name} 볼링공`)}" target="_blank" rel="noopener">네이버 쇼핑에서 찾기</a>
          ${b.source ? `<a class="ghost" href="${esc(b.source)}" target="_blank" rel="noopener">원자료 보기</a>` : ""}
        </div>
        <p class="note" id="wish-note" aria-live="polite"></p>
      </div>
    </header>
    ${ballScore(b.id) ? `<p class="ball-score"><b>내 점수</b>${ballScore(b.id)}</p>` : ""}
    ${inBag ? careCard(b) + noteCard(b.id) : ""}
    ${b.note ? `<p class="lead">${esc(b.note)}</p>` : ""}
    <section><h2>어떤 공이냐면</h2>
      ${b.hook === null ? "" : `<div class="meter" role="img" aria-label="HOOK 점수 10 중 ${b.hook.toFixed(1)}"><span>덜 휨</span><div class="track" style="--at:${((b.hook - 1) / 9 * 100).toFixed(1)}%"><i style="inset-inline-start:${((b.hook - 1) / 9 * 100).toFixed(1)}%"></i></div><span>많이 휨</span></div><p class="verdict">HOOK ${b.hook.toFixed(1)} / 10${EST}</p>${bagPlace(b)}${tip("hook", HOOK_SHORT, HOOK_MORE)}`}
      ${b.late === null ? "" : `<div class="meter shape" role="img" aria-label="${lateWord(b.late)}"><span>일찍 돎</span><div class="track"><i style="inset-inline-start:${((b.late - 1) / 9 * 100).toFixed(1)}%"></i></div><span>뒤에서 돎</span></div><p class="verdict">${lateWord(b.late)}${EST}</p>${tip("shape", "공장 표면, 외피, RG로 어림했어요.", "표면이 거칠고 솔리드일수록 오일에서 일찍 잡혀 힘을 먼저 쓰고, 폴리시·펄이고 RG가 높을수록 길게 가다 뒤에서 크게 꺾여요. HOOK은 전체로 얼마나 휘는지, 이건 어디서 도는지예요. 임의로 만든 어림이고 회사가 발표한 값이 아니에요. 표면을 바꾸거나 쓰다 보면 달라져요.")}`}
      <dl class="traits" id="ball-traits">${traitRows(b)}</dl>
      ${b.hasSpec && !isSpare(b) ? tip("rank", "RG와 Diff는 도감의 공들과 견줬어요.", `스페어 공을 뺀 ${ranks().rg.length.toLocaleString("ko-KR")}개의 15파운드 값을 낮은 것부터 세운 자리예요. 단종된 공도 들어 있어요. 높고 낮음이지 좋고 나쁨은 아니에요.`) : ""}
      ${b.memo ? `<p class="note">${esc(memoText(b.memo))}</p>` : ""}
    </section>
    <section id="ball-lane" hidden></section>
    ${body}
    ${fold("surface", surfaceGuide(b))}
    ${fold("facts", `<section><h2>스펙</h2><dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <p class="note" id="facts-note">${factsNote(b)}</p></section>`)}
    <section class="method"><h2>어떻게 계산했나요</h2>
      ${b.hook === null ? "" : `<h3>이 공의 HOOK 점수</h3>${tip("hook-fit", "얼마나 정확한가요", `회사가 권장 레인을 밝힌 공 ${LANE_CHECKED}개와 견주면 센 공과 약한 공의 순서가 꽤 비슷했어요(상관계수 0.73, 1이면 똑같아요). 맞힌 비율은 아니에요. 다르게 나오는 공도 있어서, 그 공들은 회사 말을 절반 반영했어요.`)}${sumTable(hookParts(b), "HOOK 점수", b.hook)}<h3>비슷한 공</h3>`}
      ${tip("sim-how", "어떻게 비교하나요", `두 공의 RG 차이(0.03을 한 단위로), Diff 차이(0.008), 매스바이어스 차이(0.008), 외피 종류, 코어의 대칭 여부, 표면 마감의 거칠기를 모두 합쳐서 얼마나 다른지 계산해요. 다른 점이 없으면 100%이고, 많이 다를수록 낮아져요. 사람이 고른 게 아니라 모든 공을 같은 공식으로 계산했어요. 자료는 볼링공 도감(${esc(state.exported)} 기준, ${state.balls.length.toLocaleString("ko-KR")}개)에서 가져왔어요. 스펙이 없는 공은 계산에서 빠져요.`)}</section>`;
  addJumps(el);
  if (state.shownId !== b.id) window.scrollTo(0, 0);
  state.shownId = b.id;
  // 라인을 찾는 계산이 화면을 여는 것을 늦추지 않게, 화면을 그린 뒤에 채운다
  requestAnimationFrame(() => setTimeout(fillBallLane, 0));
}

const isLeft = () => state.profile.hand === "left";
// 미끄러지는 발 안쪽과 공 가운데 사이의 보드 수
const footGap = () => clamp(Number(state.profile.gap) || 7, 2, 14);
const POCKET = 17.5;
// 어프로치(약 15피트)를 겨냥 쪽으로 걸어 들어가면 시작한 자리와 파울 라인의 자리가 다르다. 똑바로 걸으면 0
const WALKS = [["angle", "드리프트(다운)"], ["straight", "일자 스텝"]];
const gapNote = () => `공 놓을 때 ${isLeft() ? "오른발" : "왼발"} 안쪽부터 공까지의 보드 수. 보통 5~8이고 모르면 7이에요.`;
const gapField = () => `<label class="gap">퍼스널 넘버<input id="me-gap" type="number" inputmode="decimal" min="2" max="14" step="0.5" value="${footGap()}"><small>${gapNote()}</small></label>`;
const walkDrift = () => (state.profile.walk === "straight" ? 0 : 1);
// 내가 정하지 않아 기본값으로 계산하는 투구 값(퍼스널 넘버 7, 드리프트 스텝)에는 그렇다고 붙인다. 회전수를 스타일로 어림했을 때 알리는 것과 같은 뜻이다.
// 저장한 라인을 열면 그 라인의 퍼스널 넘버가 내 투구에 들어오므로, 그 뒤로는 정한 것으로 본다
const gapSet = () => Number(state.profile.gap) > 0, walkSet = () => WALKS.some(([k]) => k === state.profile.walk);
const assumed = (set) => (set ? "" : "(기본값)");
// 공을 놓을 때 디딤발이 와 있는 보드(슬라이드): 공 놓는 곳 + 퍼스널 넘버. 일자 스텝이면 스탠스와 같다
const slideBoard = (line) => Number((layOf(line.stand, line.arrow, line.drift) + footGap()).toFixed(2));
// 스탠스 숫자 아래에 작게 적는 것: 내 스텝과 다르게 센 라인이면 그 스텝, 드리프트로 센 라인이면 슬라이드 보드.
// 폭이 0인 칸에 가운데로 넘치게 적는다: 좁은 화면(320px)에서 글자 폭만큼 칸이 넓어져 옆 칸을 밀어내지 않게
const stanceHint = (line) => [walkTag(line, "", ""), slideBoard(line) === line.stand ? "" : `슬라이드 ${slideBoard(line)}`].filter(Boolean).map((t) => `<small style="width:0;display:flex;justify-content:center;white-space:nowrap;font-size:11px;font-weight:500;line-height:1.2;color:var(--ink-2)">${t}</small>`).join("");
// 둘째 단계를 켜고 끈다. 둘째 단계: 내 스텝으로 포켓 라인을 못 찾았을 때 일자 스텝으로, 에임스팟을 더 벌려 다시 찾는 것(physicsLine)과,
// 그래서 생긴 '라인마다 제 스텝': 저장한 라인을 저장할 때의 스텝으로 세고(walkOf), 그 라인을 열어도 내 스텝을 바꾸지 않는 것(setLine).
// false로 두면 라인을 못 찾았을 때도, 저장한 라인의 스텝도 이 값이 생기기 전과 똑같이 움직이고, 일자 스텝에 관한 새 문구는 어디에도 나오지 않는다
const SECOND_STAGE = true;
// drift: 걸어 들어가며 옮겨 가는 정도(드리프트 1, 일자 스텝 0). 보통은 내 스텝이고, 라인이 제 값을 갖고 있으면(line.drift) 그 값으로 센다
const standOf = (lay, arrow, drift = walkDrift()) => lay + footGap() + drift * (lay - arrow);
// 내 스텝은 드리프트인데 일자 스텝으로 센 라인인지
const straightOnly = (line) => line.drift === 0 && walkDrift() === 1;
// 라인의 스탠스를 센 스텝이 내 스텝과 다른지. 같은 숫자라도 공을 놓는 곳이 다르므로, 스탠스를 적는 곳마다 그 스텝을 붙인다
const otherWalk = (line) => line?.drift !== undefined && line.drift !== null && line.drift !== walkDrift();
const walkTag = (line, open = " (", close = ")", short = false) => (otherWalk(line) ? `${open}${line.drift ? "드리프트" : short ? "일자" : "일자 스텝"}${close}` : "");
const walkSay = (line) => (otherWalk(line) ? (line.drift ? " 드리프트로 센 자리예요." : " 일자 스텝으로 센 자리예요.") : "");
// 저장한 라인의 스탠스를 센 스텝: 저장할 때 적어 둔 것. 그것을 적기 전의 옛 기록은 지금 내 스텝으로 본다.
// 둘째 단계를 끈 동안에는 예전처럼 늘 지금 내 스텝으로 센다(저장한 라인을 열면 setLine이 내 스텝을 그 라인의 것으로 되돌린다)
const walkOf = (saved) => (!SECOND_STAGE ? walkDrift() : saved?.throw?.walk === "straight" ? 0 : saved?.throw?.walk === "angle" ? 1 : walkDrift());
// 저장한 라인을 라인처럼 다룰 때의 drift 값(내 스텝과 같으면 비워 둔다)
const ownWalk = (saved) => (walkOf(saved) === walkDrift() ? undefined : walkOf(saved));
// 축 회전: 공이 굴러가는 방향과 도는 방향의 각도. 작으면 전진 롤, 크면 사이드 롤
const ROLLS = [[20, "전진 롤"], [45, "중간"], [70, "사이드 롤"]];
// 화면에서 고를 수 있는 값만 쓴다. 저장된 값이 그 밖이면(손으로 만든 백업 링크) 중간으로 본다
const rollAxis = () => (ROLLS.some(([deg]) => deg === Number(state.profile.axis)) ? Number(state.profile.axis) : 45);
const layOf = (stand, arrow, drift = walkDrift()) => (stand - footGap() + drift * arrow) / (1 + drift);

const tuneKey = () => [lineKey(), lineTag(), state.lane.ball, state.lane.length, state.lane.speed, state.lane.rpm, footGap(), walkDrift(), rollAxis()].join("|");
const tuneNow = () => (state.tune?.key === tuneKey() ? state.tune : { key: tuneKey(), stand: 0, arrow: 0 });

// 서는 곳과 겨냥을 옮긴 만큼 꺾이는 곳과 핀 도착점이 얼마나 움직이는지. 꺾인 뒤 휘는 양은 같다고 본다
function tuneLine(line, plan, ball) {
  const { stand, arrow, feel = line.feel ?? 1, zero = 0, shift = 0 } = tuneNow();
  if (line.physics) {
    const at = (ds, da) => simulate(plan, ball, layOf(line.stand + ds, line.arrow + da, line.drift), line.arrow + da, rollAxis(), feel, shift);
    // '여기서 1보드 안쪽에 서면'은 지금 옮겨 놓은 자리에서 잰다
    const start = at(0, 0), per = (here, inside) => (here.gutter || inside.gutter ? null : inside.hit - here.hit);
    if (!stand && !arrow && !shift && feel === (line.feel ?? 1)) return { ...line, off: start.gutter ? 99 : start.hit - POCKET, perBoard: per(start, at(1, 0)), tuned: false };
    const now = at(stand, arrow);
    return { ...line, ...now, feel, shift, stand: line.stand + stand, arrow: line.arrow + arrow, lay: layOf(line.stand + stand, line.arrow + arrow, line.drift), off: now.gutter ? 99 : now.hit - POCKET, perBoard: per(now, at(stand + 1, arrow)), tuned: true };
  }
  const reach = (plan.length - 15) / 15, drift = line.drift ?? walkDrift();
  const lay = (stand + drift * arrow) / (1 + drift);
  // zero: 방금 맞은 걸 보고 옮긴 자리를 포켓으로 친다
  const off = arrow * (1 + reach) - lay * reach - zero;
  return { ...line, stand: line.stand + stand, lay: line.lay + lay, arrow: line.arrow + arrow, breakBoard: Math.round((line.breakBoard + off + zero) * 2) / 2, off, perBoard: -reach / (1 + drift), tuned: Boolean(stand || arrow) };
}

function wayBar(line) {
  if (!line.physics || !(line.ways?.length > 1)) return "";
  const now = tuneNow(), stand = line.stand - now.stand, arrow = line.arrow - now.arrow;
  return `<div class="ways" role="group" aria-label="포켓에 맞는 다른 라인" style="grid-template-columns:repeat(${line.ways.length},1fr)">${line.ways.map((x) => `<button type="button" data-way="${x.stand},${x.arrow}" aria-pressed="${x.stand === now.stand && x.arrow === now.arrow}">${x.name}<b>${stand + x.stand} / ${arrow + x.arrow}</b></button>`).join("")}</div>`;
}

// [맞은 모양, 포켓에서 벗어난 보드]. 두꺼우면 +
const HITS = { thin2: ["많이 얇게", -2.5], thin: ["얇게", -1], thick: ["두껍게", 1], thick2: ["많이 두껍게", 2.5], cornerThin: ["", -0.6], cornerThick: ["", 0.6] };

const FLIP = { 1: 1, 2: 3, 3: 2, 4: 6, 5: 5, 6: 4, 7: 10, 8: 9, 9: 8, 10: 7 };
const pinRack = (name, on) => `<div class="rack" role="group" aria-label="서 있는 핀">${[3, 2, 1, 0].map((row) => `<div>${Array.from({ length: row + 1 }, (_, i) => PIN_START[row] + i).map((n) => `<button type="button" data-${name}="${n}" aria-pressed="${on.has(n)}" aria-label="${n}번 핀">${n}</button>`).join("")}</div>`).join("")}</div>`;

// 남은 핀을 보고 얇게 맞았는지 두껍게 맞았는지 읽는다. 오른손 기준이고 왼손은 좌우를 뒤집는다.
// 자료: USBC "Looking for the Perfect Strike", Breakdown Bowling. 자료에 없는 모양은 모른다고 한다
function readLeave(pins) {
  const has = new Set([...pins].map((n) => (isLeft() ? FLIP[n] : n))), only = has.size === 1 ? [...has][0] : 0, side = isLeft() ? "오른쪽" : "왼쪽";
  if (has.has(1)) {
    if (has.has(2) !== has.has(3)) return has.has(2) ? ["thin2", "1번 핀을 거의 못 맞았어요. 많이 얇았어요."] : ["thick2", `공이 ${side}으로 너무 넘어갔어요.`];
    return [null, "1번 핀을 놓쳤어요. 에임스팟을 지나갔는지부터 보세요."];
  }
  if (only === 5) return [null, "자리는 좋았는데 공이 힘이 빠졌어요. 그대로 한 번 더 치거나 공을 바꿔 보세요."];
  if (only === 8) return [null, "잘 맞았는데 운이 없었어요. 그대로 한 번 더 치세요."];
  if (only === 10) return ["ask", `${isLeft() ? 4 : 6}번 핀은 어떻게 됐어요?`];
  if (only === 7) return ["cornerThin", "살짝 얇게 맞았거나 공이 힘이 빠졌어요."];
  if (only === 9) return ["cornerThick", "살짝 두껍게 맞았어요."];
  if (has.has(2) && has.has(3)) return [null, "이 모양만 봐서는 모르겠어요. 얇았는지 두꺼웠는지 직접 골라 주세요."];
  if (has.has(3)) return ["thick2", `공이 ${side}으로 많이 넘어갔어요. 많이 두꺼웠어요.`];
  if (has.has(2)) return ["thin", "1번 핀을 덜 맞았어요. 얇았어요."];
  if (has.has(4)) return [has.has(6) ? "thick2" : "thick", `1번 핀을 너무 정면으로 맞았어요. ${has.has(6) ? "많이 두꺼웠어요" : "두꺼웠어요"}.`];
  if (has.has(6)) return ["thick", "두껍게 맞았어요."];
  if (has.size === 2 && ((has.has(5) && has.has(7)) || (has.has(8) && has.has(10)))) return ["cornerThin", "공이 힘이 빠져서 밀렸어요."];
  return [null, "이 모양만 봐서는 모르겠어요. 얇았는지 두꺼웠는지 직접 골라 주세요."];
}

function leaveBox() {
  const pins = state.leave;
  if (!pins.size) return `${pinRack("leave", pins)}<p class="hit-say">서 있는 핀을 누르세요.</p>`;
  const { stand, arrow } = spareLine(pins), [kind, why] = readLeave(pins);
  return `${pinRack("leave", pins)}
    <p class="leave-spare"><span>이 스페어는</span>스탠스 <b>${stand}</b> 에임스팟 <b>${arrow}</b></p>
    <p class="hit-say">${why}</p>
    ${kind === "ask" ? '<div class="hit-row"><button type="button" data-hit="cornerThin">힘없이 거터로</button><button type="button" data-hit="cornerThick">뒤로 넘어갔어요</button></div>' : kind ? `<button type="button" class="hit-move" data-hit="${kind}">다음 스트라이크 자리로 옮기기</button>` : ""}
    ${tip("leave", "한 번 남은 걸로는 몰라요.", "두세 번 비슷하게 남을 때 옮기는 게 좋아요. 스페어는 스페어 공으로 곧게 칠 때 자리예요.")}`;
}

function hitBar(line) {
  if (line.noPocket) return "";
  const { said } = tuneNow();
  const button = (k) => `<button type="button" data-hit="${k}">${HITS[k][0]}</button>`;
  const board = (name, [a, b]) => (a === b ? `${name}은 ${b} 그대로` : `${name} ${a} → <b>${b}</b>`);
  if (state.leaving) return `<div class="hits"><p class="set-title">어떤 핀이 남았어요?</p>${leaveBox()}<button type="button" class="hit-corner" data-hit="leave">돌아가기</button></div>`;
  return `<div class="hits"><p class="set-title">방금 어떻게 맞았어요?</p><div class="hit-row">${["thin2", "thin", "thick", "thick2"].map(button).join("")}</div>
    <button type="button" class="hit-corner" data-hit="leave">남은 핀 고르기</button>
    <p class="hit-say" aria-live="polite">${said ? `${said.why} ${board("스탠스", said.stand)}, ${board("에임스팟", said.arrow)}. 맞으면 저장해 두세요.` : "1번 핀을 덜 맞으면 얇게, 정면으로 맞으면 두껍게예요."}</p></div>`;
}

// 맞은 모양을 보고 이 레인이 공을 얼마나 잡는지 다시 맞춘 다음, 포켓으로 돌아오는 가장 작은 이동을 찾는다.
// 옮기는 규칙은 USBC를 따른다: 빗나간 쪽으로 서고 에임은 그대로, 많이 옮길 때는 발 2보드에 에임 1보드
function moveFor(miss, plan, ball, line) {
  const dir = Math.sign(miss);
  if (!line.physics) return Math.abs(miss) > 2 ? { ds: dir * 2, da: dir } : { ds: dir, da: 0 };
  const run = (f, s, a) => simulate(plan, ball, layOf(s, a, line.drift), a, rollAxis(), f), real = feelFor(plan, ball, line.stand, line.arrow, POCKET + miss, line.drift), feel = real ?? line.feel ?? 1;
  const now = run(feel, line.stand, line.arrow), shift = real ? 0 : POCKET + miss - (now.gutter ? now.path.at(-1)[1] : now.hit);
  let move = null;
  for (let ds = 0; ds <= 6; ds += 0.5) for (let da = -1; da <= 6; da += 0.5) {
    const s = line.stand + dir * ds, a = line.arrow + dir * da;
    if ((!ds && !da) || s < 1 || s > 39 || a < 1 || a > 39) continue;
    const r = run(feel, s, a);
    if (r.gutter) continue;
    const off = Math.abs(r.hit + shift - POCKET), usual = ds && (!da || da === ds / 2);
    const cost = off + ds * 0.06 + (da ? 0.15 : 0) + (usual ? 0 : 0.3 + Math.abs(da) * 0.05) + (ds % 1 || da % 1 ? 0.15 : 0) + (r.angle < 3 ? 0.4 : 0);
    if (!move || cost < move.cost) move = { cost, off, ds: dir * ds, da: dir * da, feel, shift };
  }
  // 어디로 옮겨도 포켓에서 1보드 넘게 벗어나면 옮기지 않는다
  return move?.off <= 1 ? move : null;
}

const loadImage = (src) => new Promise((done, fail) => { const img = new Image(); img.onload = () => done(img); img.onerror = fail; img.src = src; });

// 화면의 레인 그림을 모양 그대로 이미지로 바꾼다. 스타일시트는 따라가지 않으므로 계산된 색과 굵기를 하나씩 적어 넣는다
// 내보내는 그림은 늘 검은 바탕이다. 색을 읽는 동안만 블랙 모드로 둔다(async 함수는 첫 await 전까지 한 번에 실행된다)
function laneImage(svg) {
  const root = document.documentElement, was = root.dataset.theme;
  delete root.dataset.theme;
  try { return laneImageDark(svg); } finally { if (was) root.dataset.theme = was; }
}

async function laneImageDark(svg) {
  const copy = svg.cloneNode(true), from = [...svg.querySelectorAll("*")], [, , w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
  [...copy.querySelectorAll("*")].forEach((el, i) => {
    const style = getComputedStyle(from[i]);
    for (const key of ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "paint-order", "opacity", "display", "visibility", "font-size", "font-weight", "text-anchor"]) el.style.setProperty(key, style.getPropertyValue(key));
    el.style.fontFamily = "sans-serif";
  });
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", w * 4);
  copy.setAttribute("height", h * 4);
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`);
  return { img, ratio: w / h };
}

async function drawCard() {
  const plan = lanePlan(state.lane), ball = findBall(state.lane.ball), line = tuneLine(lineToUse(plan, ball), plan, ball);
  const pattern = allPatterns().find((p) => p.k === state.lane.preset), font = getComputedStyle(document.body).fontFamily;
  const W2 = 1080, H2 = 1350, canvas = Object.assign(document.createElement("canvas"), { width: W2, height: H2 }), c = canvas.getContext("2d");
  c.fillStyle = "#000";
  c.fillRect(0, 0, W2, H2);
  const { img, ratio } = await laneImage($("#lane-out .lane-svg")), tall = 1190, wide = tall * ratio;
  c.drawImage(img, W2 - wide - 30, 80, wide, tall);
  const room = W2 - wide - 120;
  // 칸보다 긴 말은 줄을 나누고, 그래도 길면 글자를 줄인다
  const write = (text, y, size, color, weight = 700, lines = 1) => {
    c.fillStyle = color;
    let rows;
    for (; ; size -= 2) {
      c.font = `${weight} ${size}px ${font}`;
      rows = [""];
      for (const word of text.split(" ")) { const next = `${rows.at(-1)} ${word}`.trim(); if (c.measureText(next).width <= room || !rows.at(-1)) rows[rows.length - 1] = next; else rows.push(word); }
      if ((rows.length <= lines && rows.every((r) => c.measureText(r).width <= room)) || size <= 20) break;
    }
    rows.forEach((r, i) => c.fillText(r, 60, y + i * size * 1.2));
    return y + (rows.length - 1) * size * 1.2;
  };
  let y = write(pattern?.name ?? "직접 넣은 패턴", 130, 52, "#fff", 700, 3);
  y = write([`${plan.length}피트`, plan.ratio && `${plan.ratio}:1`].filter(Boolean).join(", "), y + 56, 32, "#a1a1a6", 500);
  if (ball) {
    const photo = await loadImage(small(ball)).catch(() => null);
    if (photo) { c.save(); c.beginPath(); c.arc(150, y + 150, 90, 0, 7); c.clip(); c.drawImage(photo, 60, y + 60, 180, 180); c.restore(); y += 250; }
    y = write(ball.name, y + 56, 42, "#fff", 700, 2);
  }
  for (const [label, value] of [["스탠스", line.stand], ["에임스팟", line.arrow], ["브레이크 스팟", line.breakBoard]]) {
    write(label, y + 82, 32, "#a1a1a6", 500);
    y = write(String(value), y + 168, 88, "#fff", 800);
  }
  // 같은 숫자로 다시 서려면 손, 회전 방향, 스텝, 퍼스널 넘버가 같아야 한다
  write([`${state.lane.speed}km/h`, rpmText(), isLeft() ? "왼손" : "오른손", ROLLS.find(([deg]) => deg === rollAxis())?.[1], WALKS.find(([k]) => (k === "straight") === !(line.drift ?? walkDrift()))[1], `퍼스널 ${footGap()}`].filter(Boolean).join(", "), 1196, 28, "#a1a1a6", 500, 2);
  c.fillStyle = "#fff";
  c.font = `700 36px ${font}`;
  c.fillText("Ballog", 60, 1310);
  c.fillStyle = "#a1a1a6";
  c.font = `500 26px ${font}`;
  c.fillText(`${location.host}${location.pathname.replace(/\/$/, "")}`, 195, 1309);
  return new Promise((done) => { canvas.toBlob(done, "image/png"); });
}

async function openCard() {
  const box = $("#card"), blob = await drawCard(), file = new File([blob], "ballog-line.png", { type: "image/png" }), url = URL.createObjectURL(blob), can = navigator.canShare?.({ files: [file] });
  box.innerHTML = `<img src="${url}" alt="지금 라인을 담은 그림">${can ? '<button type="button" class="primary" data-card="share">보내기</button>' : ""}<a class="${can ? "ghost" : "primary"}" href="${url}" download="ballog-line.png">사진으로 저장</a>${can ? "" : '<p class="note">저장이 안 되면 그림을 길게 눌러 저장하세요.</p>'}<button type="button" class="ghost" data-card="close">닫기</button>`;
  box.onclick = (e) => {
    const { card } = e.target.dataset;
    if (card === "share") navigator.share({ files: [file] }).catch((err) => { if (err.name !== "AbortError") toast("보내지 못했어요. 사진으로 저장해서 보내 주세요"); });
    if (card === "close" || e.target === box) box.close();
  };
  box.onclose = () => URL.revokeObjectURL(url);
  box.showModal();
}

// 치는 중에 쓰는 화면. 큰 숫자와 버튼만 한 화면에 모은다
function playBody() {
  const plan = lanePlan(state.lane), ball = findBall(state.lane.ball), line = tuneLine(lineToUse(plan, ball), plan, ball), pattern = allPatterns().find((p) => p.k === state.lane.preset)?.name ?? `${plan.length}피트 패턴`;
  $("#play").classList.toggle("leaving", state.leaving);
  return `<div class="play-top"><p><b>${esc(pattern)}</b>${ball ? `<span>${esc(ball.name)}</span>` : ""}</p><button type="button" data-play="close" aria-label="닫기">×</button></div>
    ${bagLines(plan, ball)}
    <div class="play-nums">${tuneStep("stand", `스탠스${walkTag(line, "(", ")", true)}`, line.stand)}${tuneStep("arrow", "에임스팟", line.arrow)}</div>
    <p class="play-text${(Math.abs(line.off) <= 1 || (line.differs && !line.tuned)) && !line.noPocket ? "" : " miss"}" aria-live="polite">${hitText(line)}</p>
    ${hitBar(line)}
    <div class="play-foot"><button type="button" class="ghost" data-tune="reset"${line.tuned ? "" : " disabled"}>처음으로</button><button type="button" class="primary" data-act="line-save"${line.tuned ? "" : " disabled"}>이 라인 저장</button></div>`;
}

function refreshPlay(pressed) {
  const box = $("#play");
  if (!box.open) return;
  const old = [...box.querySelectorAll(".play-nums b")].map((b) => b.textContent), at = box.querySelector(".bag-lines")?.scrollLeft;
  box.innerHTML = playBody();
  if (at) box.querySelector(".bag-lines").scrollLeft = at;
  if (!held && pressed) box.querySelector(pressed)?.focus({ preventScroll: true });
  box.querySelectorAll(".play-nums b").forEach((b, i) => { if (b.textContent !== old[i]) b.animate([{ transform: `translateY(${Number(b.textContent) > Number(old[i]) ? 40 : -40}%)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: T_TAP, easing: EASE }); });
}

// 치는 동안 폰 화면이 꺼지지 않게 잡아 둔다. 다른 앱에 다녀오면 풀리므로 다시 잡는다
let awake = null;
async function stayAwake() {
  if (!navigator.wakeLock || document.visibilityState !== "visible" || !$("#play").open) return;
  // 배터리가 적으면 폰이 거절한다. 그때는 평소처럼 꺼지게 둔다
  awake = await navigator.wakeLock.request("screen").catch(() => null);
}
document.addEventListener("visibilitychange", stayAwake);
$("#play").addEventListener("close", () => { awake?.release(); awake = null; });
$("#play").addEventListener("click", (e) => {
  // 컴퓨터에서 카드로 떠 있을 때 카드 바깥(어두운 여백)을 누르면 닫는다. 폰에서는 창이 화면을 다 덮어 바깥이 없다
  if (e.target === e.currentTarget) {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { e.currentTarget.close(); return; }
  }
  const { play, tune, hit, act, quick, leave } = e.target.closest("button")?.dataset ?? {};
  if (play) $("#play").close();
  else if (tune) onTune(tune);
  else if (hit) onHit(hit);
  else if (leave) {
    const n = Number(leave);
    if (!state.leave.delete(n)) state.leave.add(n);
    refreshPlay(`[data-leave="${n}"]`);
  } else if (act === "line-save") { onMyLine(act); refreshPlay(); }
  else if (quick) { [...document.querySelectorAll("#detail [data-quick]")].find((b) => b.dataset.quick === quick)?.click(); refreshPlay(); }
});

function openPlay() {
  state.leaving = false;
  $("#play").innerHTML = playBody();
  $("#play").showModal();
  stayAwake();
}

// 3D 보기: 위에서 본 그림과 같은 길을 공 뒤에서 본다. 3D 파일은 커서(3MB쯤) 이 버튼을 누를 때만 받는다
let view3d = null;
// 여는 차례. 파일을 받는 사이에 창을 닫았다 다시 열면 앞 차례의 요청이 뒤늦게 돌아오는데, 차례가 지난 것은 버린다(안 버리면 3D가 둘 만들어지고 하나는 치워지지 않는다)
let view3dTurn = 0;
async function openView3d() {
  const box = $("#view3d");
  if (box.open) return;
  const plan = lanePlan(state.lane), ball = findBall(state.lane.ball), line = tuneLine(lineToUse(plan, ball), plan, ball);
  const lay = line.lay ?? layOf(line.stand, line.arrow, line.drift);
  const roll = simulate(plan, ball, lay, line.arrow, rollAxis(), line.feel ?? 1, line.shift ?? 0);
  // 계산한 길이 없는 라인(저장한 라인, 포켓 라인을 못 찾았을 때의 기본 라인)은 레인 그림에 그린 바로 그 길을 보여 준다: 에임스팟까지 곧게, 브레이크 스팟까지 곧게, 거기서 핀 앞까지 휘어서
  if (!line.physics) {
    const drawn = [], end = POCKET + line.off, turn = plan.length, bend = (t, a, b, c) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c;
    for (let ft = 0; ft < 15; ft++) drawn.push([ft, lay + (line.arrow - lay) * ft / 15]);
    for (let ft = 15; ft < turn; ft++) drawn.push([ft, line.arrow + (line.breakBoard - line.arrow) * (ft - 15) / (turn - 15)]);
    for (let k = 0; k <= 20; k++) drawn.push([bend(k / 20, turn, turn + 6, 60), bend(k / 20, line.breakBoard, line.breakBoard - 0.5, end)]);
    const [[ft1, b1], [ft2, b2]] = drawn.slice(-2);
    roll.path = drawn;
    roll.angle = Math.atan2((b2 - b1) * 1.0641 / 12, ft2 - ft1) * 180 / Math.PI;
  }
  const wait = (text) => '<div class="v3d-wait"><p>' + text + '</p><button type="button" class="roll-btn" data-v3d-close>닫기</button></div>';
  const turn = ++view3dTurn, mine = () => turn === view3dTurn && box.open;
  // 받는 중의 닫기 버튼에 있던 키보드 초점이 사라지지 않게, 안내를 바꿀 때 새 닫기 버튼으로 옮긴다
  const tell = (text) => { const stage = box.querySelector(".v3d-stage"); stage.innerHTML = wait(text); stage.querySelector("button")?.focus({ preventScroll: true }); };
  // 공을 놓는 자리가 레인 밖이면 굴릴 길이 없다. 3D는 길이 없으면 에임 보드로 곧게 굴리므로, 멀쩡한 공처럼 보이지 않게 열지 않는다
  const offLane = lay < 0.5 || lay > 39.5;
  box.innerHTML = '<div class="v3d-stage">' + wait(offLane ? "이 스탠스와 에임으로는 공을 놓는 자리가 레인 밖이에요. 공이 바로 거터로 떨어져서 3D로 보여 줄 길이 없어요." : "3D 화면을 받는 중이에요. 처음 한 번만 3MB쯤 받아요.") + '</div><p class="v3d-note">' + (line.physics ? "공 길은 위 그림과 같은 계산이에요. 핀은 따로 돌린 물리 계산이라 적힌 확률과 다를 수 있어요." : "공 길은 위 그림에 그린 길 그대로예요(계산한 길이 아니에요). 핀은 따로 돌린 물리 계산이에요.") + '</p>';
  box.showModal();
  // 폰의 뒤로 가기가 3D만 닫게 방문 기록을 한 칸 만들고, 3D를 쓸어 넘길 때 뒤의 화면이 따라 스크롤되지 않게 잠근다
  history.pushState({ ...history.state, view3d: turn }, "");
  document.documentElement.classList.add("v3d-open");
  if (offLane) return;
  const stage = box.querySelector(".v3d-stage");
  let open3d;
  try { ({ open3d } = await import("./view3d.js?v=" + APP_V)); }
  catch {
    // 광고 차단 앱(유니콘 등)은 주소로 불러오는 스크립트를 막는다. 앱 본체처럼 파일을 글로 읽어 와 화면에 넣어 실행한다
    try { ({ open3d } = await inline3d()); }
    catch { if (mine()) tell(navigator.onLine ? "3D 파일을 받지 못했어요. 잠시 뒤에 다시 눌러 주세요." : "인터넷 연결이 끊겨 있어요. 연결한 뒤 다시 눌러 주세요."); return; }
  }
  if (!mine()) return;
  stage.textContent = "";
  try {
    const view = await open3d(stage, {
      trace: roll.path, hand: isLeft() ? "left" : "right", speedKmh: plan.speed, endSpeed: roll.end, endAngle: roll.angle, rpm: plan.rpm, axis: rollAxis(),
      stance: line.stand, aim: line.arrow, approach: { footGap: footGap(), drift: (line.drift ?? walkDrift()) * (line.arrow - lay) }, oilFt: plan.length, theme: document.documentElement.dataset.theme === "light" ? "light" : "dark", reducedMotion: calmMotion(),
      labels: { replay: "다시 보기", behind: "뒤에서", follow: "따라가기", pins: "핀 쪽", close: "닫기", slow: "천천히 보기" }, onClose: () => box.close(),
      // 넘어간 핀의 수를 창에 적어 둔다(화면에는 안 보인다. 검사에서 읽는다)
      onResult: (r) => { box.dataset.fallen = r.fallen.length; },
    });
    // 여는 사이에 창을 닫았거나 다시 열었으면 바로 치운다
    if (!mine()) { view.destroy(); return; }
    view3d = view;
    view.play();
    // 받는 중의 닫기 버튼이 사라졌으므로 키보드 초점을 3D의 버튼으로 옮긴다
    (stage.querySelector(".v3d-top button") ?? stage.querySelector("button") ?? box).focus({ preventScroll: true });
  } catch (e) { if (mine()) tell(esc(/3D/.test(e?.message) ? e.message : "3D 화면을 열지 못했어요.")); }
}
// 3D 파일 셋(우리 모듈과 라이브러리 둘)을 글로 읽어 하나의 스크립트로 묶는다. 라이브러리는 맨 끝의 export{a as B,…} 한 줄만 내보내므로 그 줄을 돌려주는 값으로 바꾼다
let inline3dJob = null;
function inline3d() {
  const lib = (text) => {
    const at = text.lastIndexOf("export{"), end = text.indexOf("}", at);
    if (at < 0 || end < 0) throw new Error("3D 라이브러리의 모양이 달라요");
    const give = text.slice(at + 7, end).split(",").map((pair) => { const [inner, outer = inner] = pair.trim().split(/\s+as\s+/); return JSON.stringify(outer) + ":" + inner; });
    return "(() => {\n" + text.slice(0, at) + "\nreturn {" + give.join(",") + "};\n})()";
  };
  const read = async (path) => { const res = await fetch(path); if (!res.ok) throw new Error(path + " " + res.status); return res.text(); };
  return inline3dJob ??= (async () => {
    const [view, three, rapier] = await Promise.all([read("./view3d.js?v=" + APP_V), read("./vendor/three-0.170.0/three.module.min.js"), read("./vendor/rapier3d-compat-0.19.3/rapier.js")]);
    const body = view.replace(/^import [^\n]*\n/gm, "").replace(/^export\s+/gm, "");
    const s = document.createElement("script");
    s.textContent = "window.ballog3d = (() => {\nconst THREE = " + lib(three) + ";\nconst RAPIER = " + lib(rapier) + ".default;\n" + body + "\nreturn { open3d, simulate };\n})();";
    document.head.appendChild(s);
    s.remove();
    if (!window.ballog3d?.open3d) throw new Error("3D를 화면에 넣어 실행하지 못했어요");
    return window.ballog3d;
  })().catch((e) => { inline3dJob = null; throw e; });
}
$("#view3d").addEventListener("click", (e) => { if (e.target.closest("[data-v3d-close]")) $("#view3d").close(); });
$("#view3d").addEventListener("close", () => {
  const turn = view3dTurn++;
  view3d?.destroy(); view3d = null; $("#view3d").textContent = "";
  document.documentElement.classList.remove("v3d-open");
  // 닫기 버튼이나 Esc로 닫았으면, 이번에 만들어 둔 방문 기록 한 칸을 되돌린다
  if (history.state?.view3d === turn) history.back();
});
window.addEventListener("popstate", () => {
  const box = $("#view3d");
  // 지금 차례의 칸을 벗어났으면 닫는다. 창 없이 남은 표시(닫은 뒤 '앞으로'로 온 칸)는 지운다. 남겨 두면 다시 열었을 때 뒤로 가기가 그 칸에서 멈춰 한 번에 닫히지 않는다
  if (box.open) { if (history.state?.view3d !== view3dTurn) box.close(); }
  // 창 없이 표시만 남은 칸(닫은 뒤 '앞으로'로 온 칸)에는 머물지 않고 물러난다. 표시만 지우면 그 칸이 방문 기록에 남아, 뒤로 가기가 같은 화면에서 한 번씩 헛돈다
  else if (history.state?.view3d) history.back();
});
// 3D를 연 채 새로 고친 경우(다른 창에서 기록이 바뀌어 새로 읽은 경우 포함): 3D의 칸에서 물러난다
if (history.state?.view3d) history.back();

function onHit(kind) {
  if (kind === "leave") { state.leaving = !state.leaving; state.leave.clear(); refreshPlay('[data-hit="leave"]'); return; }
  const plan = lanePlan(state.lane), ball = findBall(state.lane.ball), base = lineToUse(plan, ball), line = tuneLine(base, plan, ball), now = tuneNow();
  const [name, miss] = HITS[kind], move = moveFor(miss, plan, ball, line);
  if (!move || line.stand + move.ds < 1 || line.stand + move.ds > 39) { toast(`이 공으로는 옮길 자리가 없어요. 더 ${miss > 0 ? "약한" : "센"} 공으로 바꿔 보세요`); return; }
  const next = { ...now, stand: now.stand + move.ds, arrow: now.arrow + move.da, ...(move.feel && { feel: move.feel, shift: move.shift }) };
  next.said = { why: state.leaving ? `${[...state.leave].sort((a, b) => a - b).join("-")}번이 남았으면` : `${name} 맞았으면`, stand: [line.stand, line.stand + move.ds], arrow: [line.arrow, line.arrow + move.da] };
  state.leaving = false;
  state.tune = next;
  if (!move.feel) state.tune.zero = (now.zero ?? 0) + tuneLine(base, plan, ball).off;
  drawTune(`[data-hit="${kind}"]`);
}

const tuneStep = (field, label, value, by = 0.5, hint = "") => `<div class="tune-step"><button type="button" data-tune="${field},-${by}" aria-label="${label} ${by}보드 줄이기">−</button><span>${label}<b>${value}</b>${hint}</span><button type="button" data-tune="${field},${by}" aria-label="${label} ${by}보드 늘리기">+</button></div>`;

// 스탠스를 센 스텝이 내 스텝과 다른 라인과, 에임스팟을 많이 벌려야 하는 라인은 그렇다고 알린다.
// 드리프트로는 설 자리가 없어 일자 스텝으로 잡은 라인(physicsLine의 second)에는 그 까닭도 적는다
const STRAIGHT_WHY = "드리프트로는 설 자리가 어프로치 밖이어서 일자 스텝으로 잡았어요. 출발한 보드 그대로 걸어 들어가세요.", WIDE_AIM = "에임스팟을 많이 벌려 던지는 라인이에요.";
const walkNote = (line) => (line.noPocket ? "" : `${line.second && straightOnly(line) ? ` ${STRAIGHT_WHY}` : walkSay(line)}${line.second && line.physics && line.lay - line.arrow > 10 ? ` ${WIDE_AIM}` : ""}`);
// 둘째 단계에서 찾은 라인은 할 말이 길다(왜 일자 스텝인지, 에임을 많이 벌린다는 것, 확률을 적지 않는 까닭). 오일 패턴 화면에서는 한 줄만 보이고
// 나머지는 '자세히'를 눌러야 나온다(tip): 글이 길면 작은 화면에서 레인 그림이 첫 화면 밖으로 밀린다. 접을 말이 없으면 빈 글을 낸다
function secondNote(line) {
  const walk = straightOnly(line), wide = line.lay - line.arrow > 10;
  // 기록과 다르다고 이미 말한 저장 라인(옮겨 보기 전)에는 확률 이야기를 덧붙이지 않는다
  const more = [walk && STRAIGHT_WHY, walk && wide && WIDE_AIM, !(line.differs && !line.tuned) && "비슷한 라인을 재 본 자료가 없어서 스트라이크 확률은 적지 않았어요."].filter(Boolean).join(" ");
  // .tune p의 굵은 초록 글씨와 넓은 간격은 맞은 자리를 적는 글의 것이라, 펼친 글은 보통 설명 글(.tip) 모양으로 되돌리고 위아래 여백도 줄인다
  return more && `<div style="grid-column:1/-1;margin:-12px 0">${tip("second", walk ? "일자 스텝으로 잡은 라인이에요." : "에임스팟을 더 넓게 벌려 찾은 라인이에요.", `<span style="display:block;font-size:15px;font-weight:400;line-height:1.5;text-align:left;color:var(--ink-2)">${more}</span>`)}</div>`;
}

// 이 라인이 어디에 맞는지 한마디로
// brief: 둘째 단계 라인의 긴 설명을 부르는 쪽이 따로 접어 둘 때(tuneBar의 secondNote) 여기서는 뺀다
function hitText(line, brief = false) {
  const inner = isLeft() ? "오른쪽" : "왼쪽", { off } = line;
  const model = line.breakBoard < 1 || (line.physics && line.gutter) ? "거터로 빠져요."
    // 얇은 쪽 가장자리(17번보다 바깥)는 우리 확률표로 스트라이크가 40~80%라 따로 알린다
    : Math.abs(off) <= 1 ? (off < -0.5 ? "포켓 가장자리에 얇게 맞아요." : "포켓에 맞아요.")
    : `포켓보다 ${Math.abs(off).toFixed(1)}보드 ${off > 0 ? `${inner}, 두꺼워요.` : `${handSide()}, 얇아요.`}`;
  // 저장한 라인이 지금 계산과 다르면(lineToUse의 differs) 계산이 그 자리에서 무엇을 내는지 그대로 적는다.
  // 어느 쪽이 맞는지는 말하지 않는다: 쳐 보고 저장한 라인일 수도, 쳐 보기 전에 적어 둔 숫자일 수도 있다(포켓 라인이 없을 때의 출발점을 그대로 저장한 것도 그렇다)
  const differs = !line.differs ? "" : ` 지금 계산으로는 ${line.gutter || Math.abs(off) > 1 ? model : `포켓에는 맞지만 브레이크 스팟이 ${line.breakAt}번이에요.`} 계산은 어림이라 실제와 다를 수 있어요.`;
  // 계산한 길이 있는 라인(저장한 라인과 그것을 옮긴 자리)은 포켓 라인이 없는 조건에서도 그 자리에서 어디로 가는지를 적는다. 포켓 라인이 없다는 말은 wayOut이 덧붙인다
  const text = line.saved && !line.tuned ? `내가 저장한 라인이에요.${differs}` : line.noPocket && !line.physics ? "이 구속과 회전수로는 포켓 라인을 못 찾았어요." : model;
  return text + (brief ? "" : walkNote(line));
}

// 핀 실험표가 다루는 범위: 입사각 2~6도, 공 가운데가 헤드핀 가운데(20번)에서 0.5~5.5인치(보드 한 장 1.0641인치). 그 밖으로 들어가는 공에는 확률을 적지 않는다
const inChart = (hit, angle) => angle >= 2 && angle <= 6 && hit >= 20 - 5.5 / 1.0641 && hit <= 20 - 0.5 / 1.0641;
// 잰 투구 가운데 가장 느린 것의 전광판 구속(km/h, test.mjs가 내는 값이고 ACCURACY_TEXT에 적힌 것과 같다).
// 그보다 느린 공은 계산이 맞는지 견줘 본 자료가 없어, 확률도 높낮이 말도 적지 않는다(둘째 단계 라인과 같게). 에임 여유는 적는다
const SLOW_KMH = 23;
const unmeasured = (plan) => plan.speed < SLOW_KMH;

// 스트라이크가 나올 만한 정도. 에임스팟이 AIM_MISS보드쯤 빗나가는 것까지 넣은 값 하나만 적고, 말(높은 편·보통·낮은 편)을 숫자보다 먼저 적는다.
// 딱 그 자리로 들어갔을 때의 값은 적지 않는다: 실제로는 늘 조금씩 빗나가서 그 숫자는 너무 좋게 보인다.
// 에임 여유: 에임스팟이 안쪽·바깥쪽으로 얼마나 빗나가도 포켓(가운데에서 1보드 안)에 맞는지. strikeOdds가 평균할 때 굴려 보는 바로 그 자리들(¼보드씩, 2.5보드까지)에서 본다
function oddsText(line, plan, ball) {
  const mu = laneFriction(oilRows().pattern, plan.length), shot = { ...felt(shotOf(plan, ball, rollAxis()), line.feel ?? 1), lay: line.lay }, shift = line.shift ?? 0;
  const at = (off) => rollOnLane(mu, { ...shot, arrow: line.arrow + off }), miss = (r) => (r.gutter ? null : r.board + shift - POCKET);
  const here = at(0), off = miss(here);
  if (off === null) return "";
  // 포켓을 벗어나는 첫 자리와 그 앞자리 사이는 곧게 이어서 본다(¼보드보다 잘게 적으려고)
  const reach = (dir) => {
    for (let k = 1, last = off; k <= 10; k++) {
      const next = miss(at(dir * k * 0.25));
      if (next === null || Math.abs(next) > 1) return (k - 1 + (next === null ? 0 : (1 - Math.abs(last)) / (Math.abs(next) - Math.abs(last)))) * 0.25;
      last = next;
    }
    return 2.5;
  };
  const room = Math.abs(off) <= 1 ? `<small>에임 여유 안쪽 ${reach(1).toFixed(1)} · 바깥쪽 ${reach(-1).toFixed(1)}보드</small>` : "";
  if (unmeasured(plan)) return `<span class="odds">구속 ${SLOW_KMH}km/h보다 느린 공은 잰 자료가 없어서 확률은 적지 않았어요.${room}</span>`;
  if (!inChart(here.board + shift, here.angle)) return `<span class="odds">${here.angle < 2 || here.angle > 6 ? "핀 실험표는 입사각 2~6도만 다뤄서" : "핀 실험표가 다루는 자리 밖이라"} 확률은 적지 않았어요.${room}</span>`;
  const usual = Math.round(oddsAt(plan, ball, line.lay, line.arrow, line.feel, line.shift) * 100);
  // 추천 라인 240가지(패턴 60개, 투구 4가지)에서 4분의 1은 47%보다 낮고 4분의 1은 53%보다 높았다
  return `<span class="odds">스트라이크 <b>${usual >= 53 ? "높은 편" : usual >= 47 ? "보통" : "낮은 편"}</b> ${usual}%쯤${room}<small>USBC 핀 실험표, 에임 오차 ${AIM_MISS}보드로 어림</small></span>`;
}

// 포켓 라인을 못 찾았을 때: 던질 수 있는 라인 가운데 포켓에 가장 가까이 가는 것이 포켓 가운데에서 얼마나 어긋나는지(+ 두껍게, − 얇게). 레인에 남는 라인이 없으면 null.
// 던질 수 있는 라인은 라인 찾기(physicsLine)와 같게 잡는다: 내 스텝으로 설 수 있고 에임스팟이 공 놓는 곳에서 10보드 바깥까지, 둘째 단계가 켜져 있으면 일자 스텝으로 16보드 바깥까지
function closestMiss(plan, ball) {
  const mu = laneFriction(oilRows().pattern, plan.length), shot = shotOf(plan, ball, rollAxis());
  let best = null;
  for (let lay = 6; lay <= 38; lay++) for (let out = -2; out <= (SECOND_STAGE ? 16 : 10); out += 0.25) {
    const arrow = lay - out;
    if (arrow < 1 || !((out <= 10 && standOf(lay, arrow) <= 39) || (SECOND_STAGE && lay + footGap() <= 39))) continue;
    const r = rollOnLane(mu, { ...shot, lay, arrow });
    if (!r.gutter && r.low >= 2 && (best === null || Math.abs(r.board - POCKET) < Math.abs(best))) best = r.board - POCKET;
  }
  return best;
}

// 조건 하나를 바꿨을 때 화면에 나올 라인을 그대로 낸다: 그 조건에서 화면이 부르는 것(lanePlan, lineToUse, tuneLine)을 그대로 불러서,
// 저장한 내 라인들만큼 옮긴 것까지 같다. change: { lane, profile, surface } 가운데 바꿀 것. 잠깐 바꿔 놓고 끝나면 꼭 되돌린다.
// 옮겨 보던 숫자(state.tune)는 뺀다: 공·롤·구속을 바꾸면 화면도 그것을 버린다
function lineIf(change) {
  const was = { lane: state.lane, profile: state.profile, surfaceTry: state.surfaceTry, tune: state.tune };
  try {
    Object.assign(state, { lane: { ...state.lane, ...change.lane }, profile: { ...state.profile, ...change.profile }, surfaceTry: change.surface ?? state.surfaceTry, tune: null });
    const plan = lanePlan(state.lane), ball = findBall(state.lane.ball);
    return tuneLine(lineToUse(plan, ball), plan, ball);
  } finally { Object.assign(state, was); }
}

// 포켓 라인을 못 찾았을 때 차례로 바꿔 보는 것들: 가방의 다른 공, 폴리시 표면, 전진 롤, 구속 1~2km/h. 이 앱이 이미 계산할 수 있는 것만 본다.
// 저마다 [무엇을 바꿨는지, 그렇게 하면 포켓 라인이 있을 때 할 말을 돌려주는 함수]. 뒤의 셋은 덜 꺾이게 하는 것이라, 가장 가까운 라인이 얇게 맞을 때(miss < 0)는 해 보지 않는다.
// 권하는 것은 바꾼 뒤의 화면에 나올 라인(lineIf)이 포켓에 맞고 핀 실험표 안으로 들어갈 때뿐이고, 적는 숫자는 그 화면의 숫자다.
// 스페어 공(플라스틱이거나 스페어용으로 분류된 공: prepare가 매긴 tier)은 스트라이크 공으로 권하지 않는다
function wayTries(plan, ball, miss) {
  const less = miss === null || miss > 0;
  const fits = (x) => Boolean(x.physics && !x.noPocket && !x.gutter && inChart(x.hit, x.angle));
  // 권할 수 있으면 그 자리("스탠스 …, 에임스팟 …"), 아니면 null. 이 패턴과 공에 저장한 라인이 포켓에 안 맞으면 바꾼 뒤에도 화면에는 그 라인이 남는다.
  // 그때는 계산한 라인이 있어도 화면의 숫자와 다르므로 숫자 없이 권한다("")
  const good = (change) => { const x = lineIf(change); return x.differs ? (fits(x.calc) ? "" : null) : fits(x) && Math.abs(x.off) <= 1 ? `스탠스 ${x.stand}${walkTag(x)}, 에임스팟 ${x.arrow}` : null; }, tail = (at) => (at ? `: ${at}` : "");
  return [
    ...bagBalls().filter((b) => b !== ball && b.tier !== "스페어").slice(0, 8).map((b) => [ball ? "가방의 다른 공" : "가방의 공", () => { const at = good({ lane: { ball: b.label } }); return at === null ? null : `${ball ? "다른 공으로 바꾸면" : "가방의 공으로는"} 포켓 라인이 있어요: ${[esc(b.name), at].filter(Boolean).join(", ")}.`; }]),
    // 표면을 바꿔도 옮겨 보던 숫자는 화면에 남는다(같은 공, 같은 투구라서). 그래서 이 말에는 숫자를 적지 않는다
    ...(less && ball?.hasSpec && isReactive(ball) && !surfaceNow(ball).polished ? [["폴리시 표면", () => good({ surface: { id: ball.id, now: { grit: GRIT_POLISH, polished: true } } }) === null ? null : "표면을 폴리시로 바꾸면 포켓 라인이 있어요."]] : []),
    ...(less && rollAxis() !== ROLLS[0][0] ? [[ROLLS[0][1], () => { const at = good({ profile: { axis: ROLLS[0][0] } }); return at === null ? null : `${ROLLS[0][1]}로 던지면 포켓 라인이 있어요${tail(at)}.`; }]] : []),
    ...(less ? [1, 2] : []).filter((k) => plan.speed + k <= 36).map((k) => ["구속 +1~2km/h", () => { const at = good({ lane: { speed: plan.speed + k } }); return at === null ? null : `구속을 ${k}km/h 올리면(${plan.speed + k}km/h) 포켓 라인이 있어요${tail(at)}.`; }]),
  ];
}
// 포켓 라인이 없을 때 화면에 남는 스탠스와 에임스팟은 계산으로 찾은 라인이 아니다. 패턴 길이(31의 법칙)에 오일 경계와 오일량, 구속·회전수, 공 세기를 넣어 어림하고(lineFor, lanePlan),
// 저장한 내 라인이 있으면 그만큼 옮긴 것이다(lineToUse의 moved). 포켓에 맞는 라인처럼 보이지 않게 그렇다고 적는다(isGuess).
// 숫자를 직접 옮긴 뒤와 저장한 라인에는 적지 않는다: 그때는 어림한 출발점이 아니라 내가 고른 숫자다
const isGuess = (line) => Boolean(line.noPocket && !line.saved && !line.tuned);
const startNote = (line, ball) => { const shifted = line.moved?.stand || line.moved?.arrow; return isGuess(line) ? `위 숫자는 패턴 길이·오일·구속·회전수${ball ? "·공 세기" : ""}로 어림한 출발점이에요.${shifted ? " 저장해 둔 내 라인에 맞춰 옮겼어요." : ""} ` : ""; };
// 찾은 것을 적는다: 가장 가까운 라인이 어느 쪽으로 얼마나 어긋나는지(확률은 적지 않는다), 그리고 바꾸면 포켓 라인이 생기는 첫 번째 것(굵은 글씨).
// 바꿔 봐도 없을 때만 계산에 없는 방법을 한 줄 붙인다(로프트와 겨냥 거리는 이 계산에 없다). lead: 앞머리(wayOut이 지금 보이는 라인에 맞춰 넣는다)
function waySay(lead, miss, found, tried) {
  const side = miss > 0 ? "두껍게" : "얇게", far = Math.abs(miss ?? 0).toFixed(1);
  // 포켓(가운데에서 1보드 안)에 닿는 라인이 있어도 추천이 없을 수 있다: 라인 찾기(bestLine)는 포켓 가운데를 사이에 둔 두 겨냥이 있어야 라인으로 친다. 그때는 그 까닭을 적는다
  const close = miss === null ? "레인에 남는 라인이 없어요(모두 거터로 빠져요)." : Math.abs(miss) <= 1 ? `가장 가까운 라인이 포켓 가운데보다 ${far}보드 ${side} 맞는데, 그보다 ${miss > 0 ? "얇게" : "두껍게"} 가는 라인이 없어서 추천하지 않았어요.` : `가장 가까운 라인도 포켓보다 ${far}보드 ${side} 맞아요.`;
  const none = tried.length ? `바꿔 본 것(${[...new Set(tried)].join(", ")})으로도 권할 만한 포켓 라인이 없었어요.` : "";
  const advice = miss === null ? "" : miss > 0 ? "계산에 없는 방법: 공을 더 멀리 놓거나(로프트) 더 먼 곳을 겨냥하면 늦게 꺾여요." : "계산에 없는 방법: 더 가까운 곳을 겨냥하면 일찍 꺾여요.";
  const rest = [none, advice].filter(Boolean).join(" ");
  return `<small>${lead}${close}</small>${found ?? (rest && `<small>${rest}</small>`)}`;
}
// 찾아 둔 것(가장 가까운 라인이 어긋나는 만큼, 바꾸면 되는 것, 해 본 것)은 조건마다 남겨 둔다: 패턴 내용, 가방, 공 관리 기록, 저장한 라인(추천을 옮기므로)이 바뀌면 다시 찾는다.
// 아직 없으면 자리만 잡아 두고 화면을 그린 뒤에 채운다(fillWayOut).
// 앞머리는 그릴 때마다 지금 보이는 라인에 맞춘다: 어림한 출발점이면 그렇다는 말(startNote), 저장한 라인과 그것을 옮긴 자리면 이 조건에 포켓 라인이 없다는 말
// (그런 라인은 계산한 길이 있어서 hitText가 그 자리에서 어디로 가는지를 적는다)
const wayOuts = new Map();
const wayOutKey = (ball) => { const p = oilRows().pattern; return JSON.stringify([SECOND_STAGE, tuneKey(), p?.f, p?.r, ball?.id ?? "", [...state.bag], state.notes, state.lines.map((x) => [x.key, x.ball, x.tag, x.stand, x.arrow, x.calc, x.model])]); };
function wayOut(ball, line) {
  const got = wayOuts.get(wayOutKey(ball)), lead = line.physics ? "이 구속과 회전수로는 포켓 라인을 못 찾았어요. " : startNote(line, ball);
  return got ? `<span class="odds way-out">${waySay(lead, ...got)}</span>` : `<span class="odds way-out" data-way-out><small>${lead}가까운 라인과 바꿔 볼 것을 찾고 있어요.</small></span>`;
}
let wayTurn = 0;
function fillWayOut() {
  const turn = ++wayTurn;
  if (!document.querySelector("#lane-out [data-way-out]")) return;
  const plan = lanePlan(state.lane), ball = findBall(state.lane.ball), key = wayOutKey(ball);
  // 라인을 새로 찾는 일이라 하나씩 쉬어 가며 해 본다. 그사이 조건이 바뀌면(turn) 그만둔다
  const step = (miss, tries, i) => {
    if (turn !== wayTurn) return;
    const found = i < tries.length ? tries[i][1]() : null;
    if (i < tries.length && !found) { setTimeout(() => step(miss, tries, i + 1), 30); return; }
    wayOuts.set(key, [miss, found, tries.slice(0, i).map(([what]) => what)]);
    if (wayOuts.size > 60) wayOuts.delete(wayOuts.keys().next().value);
    const line = tuneLine(lineToUse(plan, ball), plan, ball);
    for (const slot of document.querySelectorAll("#lane-out [data-way-out]")) slot.outerHTML = wayOut(ball, line);
  };
  // 화면이 먼저 그려진 뒤에 시작한다
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { if (turn !== wayTurn) return; const miss = closestMiss(plan, ball); step(miss, wayTries(plan, ball, miss), 0); }, 60)));
}

// 저장한 라인에 적어 둔 '그때의 계산'(calc)이 지금 모델의 것이 아니면, 저장해 둔 입력(패턴, 구속, 회전수, 공, 퍼스널 넘버, 스텝, 회전 방향)으로
// 지금 모델의 계산을 다시 낸다. 입력이 모자라면(공이 도감에서 빠졌거나 투구 값이 없으면) null: 그런 라인은 lineToUse의 평균에서 빠진 채로 둔다.
// 공의 표면은 저장할 때의 것이 남아 있지 않아 지금 표면으로 본다.
// 그 라인의 조건으로 잠깐 바꿔 놓고 lineFor를 부른다(lineFor가 읽는 것이 state.lane과 state.profile이라서). 끝나면 꼭 되돌린다
function calcAgain(x) {
  const ball = x.ball ? state.byId.get(x.ball) : null, t = x.throw;
  if ((x.ball && !ball) || !t?.gap || !t.axis || !x.lane?.speed || !x.lane?.rpm) return null;
  const lane = state.lane, profile = state.profile;
  try {
    // 패턴의 길이·오일량·비율은 setLine처럼 그 패턴의 지금 값을 쓴다
    const now = allPatterns().find((p) => p.k === x.lane.preset);
    state.lane = { ...lane, ...x.lane, ...(now && { length: now.length, ratio: now.ratio, volume: now.volume }), ball: ball?.label ?? "", tag: "" };
    state.profile = { ...profile, hand: x.key[0] === "L" ? "left" : "right", gap: t.gap, axis: t.axis, ...(t.walk && { walk: t.walk }) };
    const calc = lineFor(lanePlan(state.lane), ball), theirs = calc.drift ?? walkDrift();
    // 다시 낸 계산이 저장한 라인과 다른 스텝으로 센 것이면 그렇다고 적어 둔다(lineToUse가 그런 라인은 평균에서 뺀다)
    return { stand: calc.stand, arrow: calc.arrow, ...(theirs !== walkOf(x) && { walk: theirs ? "angle" : "straight" }) };
  } finally { state.lane = lane; state.profile = profile; }
}
// 다시 낸 계산을 저장된 기록에 적는다. 이 탭이 기억하는 목록을 통째로 쓰지 않는다: 그러면 그사이 다른 탭이 저장한 라인이 지워지고, 지운 라인이 되살아난다.
// 저장된 목록을 그 자리에서 다시 읽어 그 라인 하나의 calc와 model(또는 tried)만 바꿔 적는다.
// 이 탭이 모르는 라인은 그대로 두고, 저장된 쪽에 없는 라인은 되살리지 않고, 읽은 뒤에 자리·조건·계산이 바뀐 라인은 건드리지 않는다(lineInputs).
// 점수처럼 계산과 상관없는 칸은 저장된 쪽 것을 남긴다. 적었으면 true
const lineInputs = (x) => JSON.stringify([x.stand, x.arrow, x.breakBoard, x.calc, x.lane, x.throw, x.model, x.tried]);
function upgradeWrite(x, patch) {
  let hit = false;
  const now = stored(LINES_KEY, []).map((raw) => {
    const y = raw && typeof raw.key === "string" && raw.calc && raw.lane ? fixKey(raw) : null;
    if (!y || !isLine(y, x.key, x.ball, x.tag ?? "") || lineInputs(y) !== lineInputs(x)) return raw;
    hit = true;
    return { ...raw, ...patch };
  });
  if (hit) localStorage.setItem(LINES_KEY, JSON.stringify(now));
  return hit;
}
// 새 모델로 저장한 라인의 계산을 다시 내면 눈앞의 추천 라인이 옮겨질 수 있다. 그때 까닭을 알린다. 브라우저마다 한 번만(알린 모델 번호를 MODEL_KEY에 적어 둔다)
const MODEL_KEY = "bowling-model";
function tellMoved() {
  if (localStorage.getItem(MODEL_KEY) === String(MODEL_V)) return;
  localStorage.setItem(MODEL_KEY, String(MODEL_V));
  toast("기록을 새로 계산해서 추천 라인이 바뀌었어요. 저장한 라인은 그대로예요.", null, 6000);
}
// 옛 모델 때 저장한 라인을 하나씩, 화면을 그린 뒤에 고쳐 적는다. 저장한 스탠스·에임스팟·브레이크 스팟은 건드리지 않는다.
// 다른 탭이 기록을 바꾼 것을 알면(staleRecords: storage 사건이 켠다) 더 하지 않는다. 이 탭이 기억하는 라인은 옛것이고, 곧 새로 읽은 뒤(reread) 남은 라인부터 다시 한다.
// 그 사건이 아직 오지 않았을 때도 남의 기록을 덮지 않게, 적는 일은 upgradeWrite가 저장된 목록을 다시 읽어서 한다.
// 다 고쳤고 달라진 것이 있으면 오일 패턴 화면의 추천 라인을 한 번 다시 그린다(저장한 라인들과의 평균이 바뀌므로). 그래서 보이던 숫자가 옮겨졌으면 까닭을 알린다(tellMoved)
let upgradeTurn = 0;
function upgradeLines() {
  const turn = ++upgradeTurn, skip = new Set(), old = () => state.lines.find((x) => x.model !== MODEL_V && x.tried !== MODEL_V && !skip.has(x));
  if (!old()) return;
  // 지금 조건의 추천 라인을, 이번에 고친 라인들을 빼고 낸 것과 넣고 낸 것. 그사이 공이나 구속을 바꾸거나 숫자를 옮겼어도 기록 때문에 옮겨진 것만 가려낸다
  const spot = (lines) => { const kept = state.lines; state.lines = lines; try { const l = lineToUse(lanePlan(state.lane), findBall(state.lane.ball)); return [l.stand, l.arrow].join(); } finally { state.lines = kept; } };
  const redone = new Set();
  const step = () => {
    if (turn !== upgradeTurn || staleRecords) return;
    const x = old();
    if (!x) {
      if (redone.size && $("#lane-out")) { refreshLaneKeep(); if (spot(state.lines.map((y) => (redone.has(y) ? { ...y, model: undefined } : y))) !== spot(state.lines)) tellMoved(); }
      return;
    }
    // 다시 내지 못한 라인에는 해 봤다는 표시만 남긴다(tried)
    const calc = calcAgain(x), patch = calc ? { calc, model: MODEL_V } : { tried: MODEL_V };
    // 저장된 쪽에 그 라인이 없거나 달라졌으면(다른 탭이 지웠거나 고쳤으면) 적지 않고 다음 라인으로 넘어간다
    if (upgradeWrite(x, patch)) { const fresh = { ...x, ...patch }; state.lines = state.lines.map((y) => (y === x ? fresh : y)); if (calc) redone.add(fresh); } else skip.add(x);
    setTimeout(step, 40);
  };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(step, 80)));
}

function tuneBar(line, plan, ball) {
  const { off } = line;
  const angle = line.physics && !line.gutter ? ` 입사각 ${line.angle.toFixed(1)}도.` : "";
  // 확률을 적지 않는 라인: 둘째 단계에서 찾은 라인(이렇게 넓게 벌린 에임은 잰 자료가 없다)과, 계산이 저장한 기록과 다른 라인(옮겨 보기 전까지)
  const quiet = line.second || (line.differs && !line.tuned);
  // 둘째 단계 라인의 긴 설명은 접어서 글 아래에 둔다(secondNote). 접었으면 글에서는 뺀다
  const more = line.second && line.physics && !line.noPocket ? secondNote(line) : "", text = hitText(line, Boolean(more));
  // 포켓 라인이 없는 조건이면 가장 가까운 라인과 바꿔 볼 것을 적는다(wayOut: 저장한 라인을 보고 있을 때도). 아니면 스트라이크가 나올 만한 정도를 적는다(oddsText)
  const odds = line.noPocket ? wayOut(ball, line) : line.physics && !quiet ? oddsText(line, plan, ball) : "";
  return `<div class="tune">${tuneStep("stand", "스탠스", line.stand, 0.5, stanceHint(line))}${tuneStep("arrow", "에임스팟", line.arrow)}<p aria-live="polite" class="${(Math.abs(off) <= 1 || (line.differs && !line.tuned)) && !line.noPocket ? "" : "miss"}">${text}${angle}${odds}${line.tuned ? ' <button type="button" data-tune="reset">처음으로</button><button type="button" data-act="line-save">이 라인 저장</button>' : ""}</p>${more}</div>`;
}

const ROLL_NOTES = {
  20: "일찍 구르고 완만하게 휘어요. 들어가는 각은 작지만 다루기 쉬워요.",
  45: "앞과 옆이 반반이에요. 보통 훅이 이쯤이에요.",
  70: "핀 앞에서 가파르게 꺾여요. 공이 빠르거나 오일이 많으면 이득이 거의 없어요.",
};

// USBC 투구 로봇 실험(2015). 회전축만 30도와 90도로 다를 때의 평균: [조건, 휜 보드 30도, 90도, 방향이 바뀐 각 30도, 90도]
const ROLL_LAB = [["400 RPM, 27km/h", 30, 33, 5.9, 9.8], ["400 RPM, 31km/h", 19, 19, 5.2, 5.9], ["150 RPM, 27km/h", 11, 14, 2.7, 4.7], ["150 RPM, 31km/h", 7, 5, 1.6, 2.2]];
const rollLab = () => `<details class="roll-lab" data-keep="rolllab"${state.open.rolllab ? " open" : ""}><summary>실험에서는 얼마나 달랐나요</summary>
    <p class="note">USBC가 로봇으로 회전 방향만 바꿔 던졌어요. 전진 롤 쪽(30도) → 사이드 롤(90도)이에요.</p>
    <table><thead><tr><th>회전수, 구속</th><th>휜 양</th><th>꺾인 각</th></tr></thead><tbody>${ROLL_LAB.map(([name, h1, h2, a1, a2]) => `<tr><th>${name}</th><td>${h1} → ${h2}보드</td><td>${a1} → ${a2}도</td></tr>`).join("")}</tbody></table>
    <p class="note"><b>느리면 사이드 롤의 각이 훨씬 크고, 빠르면 거의 같아요.</b> 밀리는 날은 손목을 더 돌리기보다 구속을 줄이세요.</p>
    <p class="note"><b>눕히고 세우는 것(틸트)은 달라요.</b> 많이 눕히면 더 밀리고 훅이 줄어요. 계산에는 안 들어가요.</p>
    <p class="note">자료: <a href="https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/Core/4.pdf" target="_blank" rel="noopener">USBC 실험 보고서</a>, <a href="http://www.bowlingin.co.kr/news/articleView.html?idxno=45371" target="_blank" rel="noopener">볼링인 김인섭 칼럼</a></p></details>`;

// 롤마다 맞는 자리는 계산이 길어서 화면을 먼저 보여 주고 채운다
let bestTimer = 0;
function fillBestSpots() {
  clearTimeout(bestTimer);
  const slot = document.querySelector("[data-best]:not([data-done])");
  if (!slot) return;
  bestTimer = setTimeout(() => {
    const best = physicsLine(lanePlan(state.lane), findBall(state.lane.ball), Number(slot.dataset.best));
    slot.textContent = best ? `스탠스 ${best.stand}${walkTag(best)}, 에임스팟 ${best.arrow}. 입사각 ${best.angle.toFixed(1)}도` : "이 조건에서는 포켓까지 가는 라인이 없어요";
    slot.dataset.done = "1";
    fillBestSpots();
  }, 40);
}

// 같은 자리에서 던졌을 때의 세 길과, 롤마다 맞는 자리
function rollCompare(plan, ball, line) {
  if (!oilRows().known) return "";
  const spot = ROLLS.map(([deg]) => simulate(plan, ball, line.lay, line.arrow, deg, line.feel, line.shift));
  const mine = spot[Math.max(0, ROLLS.findIndex(([deg]) => deg === rollAxis()))];
  const where = (r) => {
    if (r === mine) return "지금 고른 롤이에요.";
    if (r.gutter) return "거터로 빠져요.";
    if (mine.gutter) return "거터로 안 빠지고 핀까지 가요.";
    const gap = r.hit - mine.hit;
    return Math.abs(gap) < 0.5 ? "거의 같은 곳에 맞아요." : `${Math.abs(gap).toFixed(1)}보드 ${gap > 0 ? "안쪽(두껍게)" : "바깥쪽(얇게)"}에 맞아요.`;
  };
  const cell = (r, i) => `<div class="roll-card r${i}"><h3><i></i>${ROLLS[i][1]}</h3>
      <p class="note">${ROLL_NOTES[ROLLS[i][0]]}</p>
      <dl><div><dt>같은 자리에서 던지면</dt><dd>${where(r)}${r.gutter ? "" : ` 입사각 ${r.angle.toFixed(1)}도`}</dd></div>
      <div><dt>이 롤에 맞는 자리</dt><dd data-best="${ROLLS[i][0]}">찾고 있어요</dd></div></dl></div>`;
  return `<section class="roll-compare" id="roll-sec"><h2>전진 롤, 중간, 사이드 롤</h2><p class="note">회전 방향만 바꿔 똑같이 던진 그림이에요.</p>
    <div class="roll-grid"><svg class="roll-svg" viewBox="0 ${top - DECK} 180 ${LANE_LEN + 14 + DECK}" role="img" aria-label="세 가지 롤의 공 길 비교"><rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/><g class="lane-oil">${oilCells(oilRows().pattern)}</g>${laneBoards()}${laneArrows()}${lanePins()}${spot.map((r, i) => `<path class="roll-line r${i}" d="${pathOf(r.path)}"/>`).join("")}</svg>
    <div class="roll-cards">${spot.map(cell).join("")}</div></div>${rollLab()}</section>`;
}

// USBC 리그 실험(2017): 오른손 10명이 레인 한 쌍에서 3게임을 치는 동안 평균으로 옮긴 보드. 한 사람이 한 게임 칠 때마다로 나눠 쓴다
const WEAR = { ball: [9.4 / 30, 6.1 / 30], urethane: [2.5 / 30, 2.3 / 30] };
// 옮기는 비율(스탠스 : 에임스팟)이 잘 알려진 이동과 10% 안으로 같으면 그 이름을 붙인다
const moveName = (feet, aim) => { const named = [[2, "스탠스 2보드에 에임스팟 1보드꼴(2-1 이동)"], [1.5, "스탠스 3보드에 에임스팟 2보드꼴(3-2 이동)"], [1, "스탠스와 에임스팟을 같은 만큼(평행 이동)"]].find(([ratio]) => Math.abs(feet / aim - ratio) <= ratio * 0.1); return named ? `: ${named[1]}` : ""; };
function wearNote(line, ball) {
  if (line.noPocket) return "";
  const people = state.profile.mates || 3, [feet, aim] = ball && ["우레탄", "폴리에스터"].includes(ball.cover) ? WEAR.urethane : WEAR.ball;
  const row = (games) => {
    const shots = people * games, half = (v) => Math.round(v * 2) / 2, stand = half(line.stand + feet * shots), arrow = half(line.arrow + aim * shots);
    return `<div><dt>${games ? `${games}게임 뒤` : "지금"}</dt><dd>${shots > 30 || stand > 39 ? "많이 말라서 직접 맞춰 보세요" : `<b>${stand}</b> / <b>${arrow}</b>`}</dd></div>`;
  };
  return `<section id="wear-sec"><h2>게임이 지나면</h2><p class="note">오일이 줄면 공이 전보다 일찍 꺾이고 두껍게 맞기 시작해요. 그때가 안쪽으로 옮길 때예요${moveName(feet, aim)}. 아래는 스탠스${walkTag(line, "(", ")")} / 에임스팟이에요.</p>
    <div class="hand mates" role="group" aria-label="같은 레인에서 같은 손으로 치는 사람 수">${[1, 3, 5, 10].map((n) => `<button type="button" data-mates="${n}" aria-pressed="${n === people}">${n}명</button>`).join("")}</div>
    <p class="note">같은 레인에서 ${isLeft() ? "왼손" : "오른손"}으로 치는 사람 수예요.</p>
    <dl class="traits wear">${[0, 1, 3, 6].map(row).join("")}</dl>
    <p class="note"><a href="https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf" target="_blank" rel="noopener">USBC 리그 실험</a>에서 10명이 3게임 동안 옮긴 만큼을 사람 수와 게임 수로 나눈 어림값이에요. 레인마다 달라요.</p></section>`;
}

const stanceNote = (line) => `<section class="stance"><h2>스탠스 조절</h2><p class="note">−, +로 옮겨 보세요. 스탠스는 출발할 때 ${isLeft() ? "오른발" : "왼발"} 안쪽의 보드예요.${straightOnly(line) ? " 이 라인은 일자 스텝으로 세서, 공을 놓을 때도 같은 보드에 있어야 해요." : ""}${slideBoard(line) === line.stand ? "" : ` 공을 놓을 때는 그 발이 ${slideBoard(line)}번에 와요(숫자 아래의 슬라이드).`} 여기서 1보드 안쪽에 서면 ${line.perBoard === null ? "공이 거터로 갈 수 있어요" : Math.abs(line.perBoard) < 0.3 ? "핀 쪽에서는 거의 같은 곳으로 와요. 조금 빗나가도 괜찮은 자리예요" : `핀 쪽에서 ${Math.abs(line.perBoard).toFixed(1)}보드쯤 ${line.perBoard < 0 ? "바깥" : "안"}쪽으로 가요`}. 두껍게 맞으면 ${isLeft() ? "오른쪽" : "왼쪽"}으로, 얇게 맞으면 ${handSide()}으로 옮기세요.</p>
  <p class="note">${gapSet() && walkSet() ? "" : `아직 정하지 않아 기본값으로 계산했어요: ${[walkSet() ? "" : "스텝 드리프트", gapSet() ? "" : `퍼스널 넘버 ${footGap()}`].filter(Boolean).join(", ")}. `}스텝과 퍼스널 넘버는 맨 위 구속·회전수 줄의 "바꾸기"에서 바꿔요.</p></section>`;

function onTune(value) {
  if (value === "reset") state.tune = null;
  else {
    const [field, step] = value.split(","), now = tuneNow();
    const next = { ...now, said: null, [field]: now[field] + Number(step) };
    const base = lineToUse(lanePlan(state.lane), findBall(state.lane.ball));
    if (base[field] + next[field] < 1 || base[field] + next[field] > 39) return;
    state.tune = next;
  }
  drawTune(`[data-tune="${value}"]`);
}

// 바깥쪽, 추천, 안쪽 가운데 고른 라인으로 옮긴다
function onWay(value) {
  const [stand, arrow] = value.split(",").map(Number);
  const { feel, shift } = tuneNow();
  state.tune = stand || arrow || feel ? { key: tuneKey(), stand, arrow, ...(feel && { feel, shift }) } : null;
  drawTune(`[data-way="${value}"]`);
}

function drawTune(pressed) {
  const was = { stand: tuneShown("stand"), arrow: tuneShown("arrow"), x: shoeX() };
  // 공 사진이 깜빡이지 않게 달라진 칸만 바꾼다
  const box = $("#lane-out"), next = document.createElement("div");
  // 버튼을 누른 직후 다른 화면으로 넘어갔으면 그릴 곳이 없다
  if (!box) return;
  next.innerHTML = laneResults();
  const olds = [...box.children], news = [...next.children];
  if (olds.length === news.length) olds.forEach((el, i) => { if (!el.isEqualNode(news[i])) el.replaceWith(news[i]); });
  else box.replaceChildren(...next.childNodes);
  watchLane();
  refreshPlay(pressed);
  if (!held && !$("#play").open) document.querySelector(pressed)?.focus({ preventScroll: true });
  for (const field of ["stand", "arrow"]) rollNumber(field, was[field]);
  const mark = document.querySelector(".stance-mark");
  if (mark && was.x !== shoeX()) mark.animate([{ transform: `translateX(${was.x - shoeX()}px)` }, { transform: "none" }], { duration: T_TAP, easing: EASE });
}

// 화면 아래에 잠깐 뜨는 안내. 지운 것은 그동안 되돌릴 수 있다
let toastTimer = 0;
// 창(dialog)이 떠 있으면 그 위에는 아무것도 못 올라온다. 알림을 그 창 안으로 옮겨 보이게 한다.
// 창은 내용을 통째로 다시 그리므로 그때 알림도 같이 지워진다. 요소를 붙들고 있다가 지워지면 다시 붙인다
const toastEl = $("#toast");
// 창 위에 또 창이 뜨면(패턴 만들기 위의 사진 안내) 맨 나중에 뜬 창이 위에 있다. index.html에서 뒤에 적힌 창이 나중에 뜨는 창이다
const toastHome = () => [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
// 알림이 떠 있는 채 창이 열리거나 닫혀도 따라가게 한다
const toastKeeper = new MutationObserver(() => { if (!toastEl.hidden && toastEl.parentElement !== toastHome()) toastHome().append(toastEl); });
for (const box of document.querySelectorAll("dialog")) toastKeeper.observe(box, { childList: true, attributes: true, attributeFilter: ["open"] });

function toast(text, undo, ms = undo ? 7000 : 2600) {
  const el = toastEl;
  if (el.parentElement !== toastHome()) toastHome().append(el);
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">되돌리기</button>' : ""}`;
  el.hidden = false;
  // 알림이 닫히면, 되돌리기가 떠 있어 미뤄 둔 새로 읽기(다른 창이 기록을 바꿈)를 다시 본다
  const close = () => { el.hidden = true; setTimeout(rereadWhenFree, 0); };
  el.querySelector("button")?.addEventListener("click", () => { undo(); close(); });
  toastTimer = setTimeout(close, ms);
}

// 윈도우에서 애니메이션 효과를 꺼 둔 사람이 많다. 로고와 숫자처럼 작은 움직임은 그대로 보여 주고, 화면이 크게 움직이는 것만 줄인다
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const tuneNumber = (field) => document.querySelector(`[data-tune^="${field},"]`)?.parentElement.querySelector("b");
// 움직이는 동안에는 새 숫자와 옛 숫자가 함께 있으므로 앞의 새 숫자만 읽는다
const tuneShown = (field) => { const el = tuneNumber(field); return Number((el?.firstElementChild ?? el)?.textContent); };
const shoeX = () => Number(document.querySelector(".stance-stick")?.getAttribute("d").match(/M([\d.]+)/)[1]);

// 옛 숫자는 밀려 나가고 새 숫자가 뒤따라 들어온다. 늘면 위로, 줄면 아래로
function rollNumber(field, old) {
  const el = tuneNumber(field), now = tuneShown(field);
  if (old === now) return;
  const dir = now > old ? 1 : -1, timing = { duration: T_TAP, easing: EASE };
  const [fresh, gone] = [now, old].map((n) => Object.assign(document.createElement("i"), { textContent: n }));
  gone.setAttribute("aria-hidden", "true");
  gone.className = "gone";
  el.replaceChildren(fresh, gone);
  fresh.animate([{ transform: `translateY(${dir * 80}%)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], timing);
  gone.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${dir * -80}%)`, opacity: 0 }], timing).onfinish = () => { el.textContent = now; };
}
const handSide = () => (isLeft() ? "왼쪽" : "오른쪽");
// 직접 넣은 값은 길이, 오일량, 비율이 모두 같아야 같은 패턴이다
const lineKey = () => `${isLeft() ? "L" : "R"}|${state.lane.preset === "custom" ? `custom ${state.lane.length}|${state.lane.volume || ""}|${state.lane.ratio || ""}` : state.lane.preset}`;
// 전에는 길이만으로 구분했다. 그때 저장한 라인은 함께 저장된 오일량과 비율을 붙여 새 방식으로 옮긴다
// 같은 패턴·같은 공에 라인을 셋까지 따로 둔다. 레인이 마르기 전과 후의 라인이 다르기 때문이다
const LINE_TAGS = [["", "기본"], ["early", "초반"], ["late", "후반"], ["tight", "붙여치기"]];
const lineTag = () => (LINE_TAGS.some(([k]) => k === state.lane.tag) ? state.lane.tag : "");
const tagName = (x) => LINE_TAGS.find(([k]) => k === (x.tag ?? ""))?.[1] ?? "기본";
const isLine = (x, key, ballId, tag = lineTag()) => x.key === key && x.ball === ballId && (x.tag ?? "") === tag;
// 키를 옮기고 나면 같은 라인(패턴·공·구분)이 두 줄이 될 수 있다. 앞의 것을 남기고 점수는 날짜순으로 모두 합친다
// 두 쪽의 점수를 합친다. 같은 점수(날짜·점수·적은 시각이 같은 것)는 한 번만, 같은 것이 여러 번이면 많은 쪽 수만큼 남긴다
function joinGames(a = [], b = []) {
  const id = (g) => `${g.d}|${g.s}|${g.t ?? g.c ?? ""}`, count = (list) => list.reduce((m, g) => m.set(id(g), (m.get(id(g)) ?? 0) + 1), new Map());
  const had = count(a), more = count(b), out = [...a];
  for (const g of b) { const k = id(g); if ((more.get(k) ?? 0) > (had.get(k) ?? 0)) { out.push(g); more.set(k, more.get(k) - 1); } }
  return out.sort((x, y) => x.d.localeCompare(y.d) || (x.t ?? x.c ?? 0) - (y.t ?? y.c ?? 0)).slice(-60);
}
function mergeLines(list) {
  const out = [];
  for (const x of list) {
    const twin = out.findIndex((y) => y.key === x.key && y.ball === x.ball && (y.tag ?? "") === (x.tag ?? ""));
    if (twin < 0) { out.push(x); continue; }
    const games = [...(out[twin].games ?? []), ...(x.games ?? [])]// 같은 날이면 적은 시각 순(시각이 없는 옛 점수가 먼저). 마지막 점수 지우기가 가장 나중 것을 지우게
      .sort((a, b) => a.d.localeCompare(b.d) || (a.t ?? a.c ?? 0) - (b.t ?? b.c ?? 0)).slice(-60);
    out[twin] = { ...out[twin], ...(games.length && { games }) };
  }
  return out;
}
function fixKey(x) {
  // 비어 있는 값과 0은 같은 것으로 본다(기록을 옮기면 빈칸이 0이 되기도 했다)
  const m = /^([LR]\|custom [\d.]+)(\|.*)?$/.exec(x?.key ?? "");
  return m && x.lane ? { ...x, key: `${m[1]}|${x.lane.volume || ""}|${x.lane.ratio || ""}` } : x;
}

// 저장한 라인이 있으면 그대로 쓰고, 없으면 계산한 라인을 지금까지 저장한 라인과의 평균 차이만큼 옮긴다
// 그 자리에서 던졌을 때 공이 goal 보드로 들어가려면 레인이 계산보다 얼마나 더 잡아야 하는지. 못 맞추면 null
const feels = new Map();
function feelFor(plan, ball, stand, arrow, goal, drift = walkDrift()) {
  const oil = oilRows().pattern;
  // 내 무게를 바꾸면 라인 계산에 쓰는 스펙이 달라지므로 열쇠에 넣는다
  const key = JSON.stringify([tuneKey(), ball?.id, ball && specAt(ball), ball && surfaceNow(ball), stand, arrow, goal, oil?.f, oil?.r, footGap(), drift, rollAxis()]);
  if (feels.has(key)) return feels.get(key);
  // 거터로 빠지면 마지막으로 있던 보드를 본다
  const hit = (f) => { const r = simulate(plan, ball, layOf(stand, arrow, drift), arrow, rollAxis(), f); return r.gutter ? r.path.at(-1)[1] : r.hit; };
  let lo = 0.4, hi = 2;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (hit(mid) < goal) lo = mid; else hi = mid; }
  const feel = Math.abs(hit(lo) - goal) < 0.6 ? lo : null;
  feels.set(key, feel);
  return feel;
}

function lineToUse(plan, ball) {
  const calc = lineFor(plan, ball);
  const saved = state.lines.find((x) => isLine(x, lineKey(), ball?.id ?? ""));
  // 저장한 라인은 저장할 때의 스텝으로 센다(지금 계산한 라인의 스텝이 아니다). 그래야 같은 숫자가 저장할 때와 같은 공 놓는 곳을 뜻한다
  const drift = saved ? ownWalk(saved) : undefined;
  // 로드 표가 있는 패턴이면 저장한 자리에서 던진 길을 계산할 수 있다. 이 구속과 회전수의 추천 라인을 못 찾았을 때도 그렇다
  if (saved && oilRows().known) {
    const lay = layOf(saved.stand, saved.arrow, drift), now = simulate(plan, ball, lay, saved.arrow);
    // 계산으로도 포켓에 들어가는 라인이면 각도와 확률까지 보여 준다
    if (!now.gutter && Math.abs(now.hit - POCKET) <= 1 && Math.abs(now.breakBoard - saved.breakBoard) <= 1) {
      // 바깥쪽·안쪽 라인은 계산한 라인에서 잰 것이라, 같은 스텝으로 센 라인에만 옮겨 적을 수 있다
      const ways = calc.physics && calc.drift === drift ? calc.ways.map((x) => ({ ...x, stand: x.stand + calc.stand - saved.stand, arrow: x.arrow + calc.arrow - saved.arrow })) : [];
      return { ...calc, ...now, calc, saved, stand: saved.stand, arrow: saved.arrow, breakBoard: saved.breakBoard, lay, ways, drift, noPocket: false };
    }
    // 계산과 어긋나도 저장한 숫자를 그대로 보여 준다. 어느 쪽이 맞는지는 말하지 않는다. 그 자리에서 던진 계산의 길은 그대로 그리고 3D도 보여 준다(differs).
    // 계산이 어떻게 다른지는 hitText가 말하고, 확률은 적지 않는다. breakAt: 계산한 길이 꺾이는 보드(그림의 점). 숫자 칸의 브레이크 스팟은 저장한 그대로다
    return { ...calc, ...now, calc, saved, differs: true, stand: saved.stand, arrow: saved.arrow, breakBoard: saved.breakBoard, breakAt: now.breakBoard, lay, ways: [], drift };
  }
  // 로드 표가 없는 패턴에서는 길을 계산할 수 없어 저장한 숫자로만 그린다. 꺾이는 거리도 버린다(그림의 점이 저장한 라인의 꺾이는 곳에 찍히게)
  if (saved) return { ...calc, calc, saved, physics: false, stand: saved.stand, arrow: saved.arrow, breakBoard: saved.breakBoard, breakFt: undefined, lay: layOf(saved.stand, saved.arrow, drift), drift };
  // 같은 손으로 저장한 기본 라인만 본다. 반대 손의 기록이나, 레인이 마른 뒤·붙여 칠 때처럼 일부러 다르게 선 라인으로는 옮기지 않는다.
  // 저장한 라인과 그때의 계산을 서로 다른 스텝으로 센 기록(calc.walk)도 뺀다: 두 숫자의 차가 보드 수를 뜻하지 않는다
  // 옛 모델이 낸 계산과 견준 차이도 뺀다(x.model). 그런 라인은 upgradeLines가 지금 모델로 계산을 다시 내면 들어온다
  const mine = state.lines.filter((x) => x.key[0] === (isLeft() ? "L" : "R") && !x.tag && !x.calc.walk && x.model === MODEL_V), count = mine.length;
  if (!count) return { ...calc, calc };
  // 저장한 라인이 적을 때는 조금만 옮긴다
  // 반올림은 0에서 멀어지는 쪽으로 양쪽 같게 한다(Math.round는 −1.5를 −1로, 1.5를 2로 만들어 안쪽으로만 쏠린다)
  const shift = (field) => { const mean = mine.reduce((sum, x) => sum + x[field] - x.calc[field], 0) / (count + 1); return clamp(Math.sign(mean) * Math.round(Math.abs(mean)), -6, 6); };
  const stand = clamp(calc.stand + shift("stand"), 5, 39), arrow = clamp(calc.arrow + shift("arrow"), 2, 35);
  const lay = layOf(stand, arrow, calc.drift), moved = { stand: stand - calc.stand, arrow: arrow - calc.arrow };
  if (!calc.physics) return { ...calc, calc, count, stand, arrow, lay, moved };
  // 옮긴 자리가 이 사람에게는 포켓이므로, 레인이 공을 잡는 정도를 그 자리에서 포켓에 들어가도록 다시 맞춘다
  const feel = moved.stand || moved.arrow ? feelFor(plan, ball, stand, arrow, POCKET, calc.drift) : 1;
  // 옮긴 자리에서는 어떻게 해도 포켓에 안 들어가면 계산한 라인을 그대로 쓴다
  if (!feel) return { ...calc, calc };
  // 바깥쪽, 안쪽도 같은 만큼 옮기고, 그래도 포켓에 들어가는 것만 남긴다
  const ways = calc.ways.filter((x) => { const s = stand + x.stand, a = arrow + x.arrow, r = simulate(plan, ball, layOf(s, a, calc.drift), a, rollAxis(), feel); return s <= 39 && a >= 1 && !r.gutter && Math.abs(r.hit - POCKET) <= 1; });
  return { ...calc, ...simulate(plan, ball, lay, arrow, rollAxis(), feel), feel, calc, count, stand, arrow, lay, moved, ways };
}

// 저장한 라인에 적어 둔 게임 점수: [{ d: "2026-12-31", s: 213 }, ...] (오래된 것부터)
const scoreSum = (games) => (games?.length ? `평균 ${Math.round(games.reduce((s, g) => s + g.s, 0) / games.length)}, 최고 ${Math.max(...games.map((g) => g.s))} (${games.length}게임)` : "");
function scoreBox(saved) {
  const games = saved.games ?? [];
  return `<div class="scores"><h3>게임 점수</h3>
    <div class="score-add"><input id="my-score" type="number" inputmode="numeric" min="0" max="300" step="1" placeholder="예: 213" aria-label="이 라인으로 친 게임 점수"><button type="button" class="ghost" data-act="score-add">적기</button></div>
    ${saved.ball ? `<label class="check score-care"><input id="my-score-care" type="checkbox"${state.scoreCare === false ? "" : " checked"}> 이 공의 관리 게임 수에도 더하기</label>` : ""}
    <p class="note" id="score-sum">${games.length ? scoreSum(games) + (games.length > 8 ? ". 아래는 최근 8게임이에요." : "") : "이 라인으로 친 점수를 적어 두면 어떤 패턴에서 어떤 공이 잘 맞았는지 쌓여요."}</p>
    ${games.length ? `<ol class="score-list">${games.slice(-8).map((g) => `<li><b>${g.s}</b><small>${Number(g.d.slice(5, 7))}.${Number(g.d.slice(8))}</small></li>`).join("")}</ol><button type="button" class="text-btn" data-act="score-undo">마지막 점수 지우기</button>` : ""}</div>`;
}
function onScore(act) {
  const ball = findBall(state.lane.ball), saved = state.lines.find((x) => isLine(x, lineKey(), ball?.id ?? ""));
  if (!saved) return;
  const games = [...(saved.games ?? [])];
  // 관리 게임 수가 바뀌면 이 공의 표면(쓰던 만큼 매끈해진 것)도 바뀐다. 그러면 아래에서 라인을 다시 계산한다
  const surfaceWas = ball ? JSON.stringify(surfaceNow(ball)) : "";
  // 공 관리(닦기·샌딩·오일 빼기)까지의 게임 수를 같이 움직인다
  // since: 지우는 점수를 적은 시각. 그 뒤에 손질했으면 손질 뒤 게임 수는 그대로 둔다
  const care = (by, since = 0) => { const note = { ...state.notes[saved.ball] }; for (const key of ["games", "sand", "oil"]) {
    if (!(since && note[`${key}At`] > since)) note[key] = Math.max(0, (note[key] ?? 0) + by);
    // 되돌릴 때 쓸 값은 방금 한 손질이 아니라 그 앞 손질을 기준으로 지킨다
    if (`${key}Was` in note && !(since && (note[`${key}WasAt`] ?? 0) > since)) note[`${key}Was`] = Math.max(0, note[`${key}Was`] + by);
    // 0으로 돌아온 칸은 지운다(손질한 때가 적힌 칸은 0이 뜻이 있으므로 둔다). 점수를 적었다 지우면 적기 전과 똑같아야 한다
    if (!note[key] && !(`${key}At` in note)) delete note[key];
  } if (Object.keys(note).length) state.notes[saved.ball] = note; else delete state.notes[saved.ball]; localStorage.setItem(NOTE_KEY, JSON.stringify(state.notes)); };
  if (act === "score-undo") { const gone = games.pop(); if (gone?.c) care(-1, gone.c); }
  else {
    const raw = $("#my-score").value.trim(), score = Number(raw);
    if (raw === "" || !Number.isInteger(score) || score < 0 || score > 300) { $("#my-error").textContent = "점수는 0에서 300 사이로 적어 주세요."; return; }
    state.scoreCare = !saved.ball || !$("#my-score-care") ? state.scoreCare : $("#my-score-care").checked;
    const counted = Boolean(saved.ball && state.scoreCare !== false);
    if (counted) care(1);
    // t: 적은 시각. 같은 날 점수의 순서를 알 수 있게 모든 점수에 남긴다
    games.push({ d: new Date().toLocaleDateString("sv-SE"), s: score, t: Date.now(), ...(counted && { c: Date.now() }) });
  }
  const next = { ...saved, games: games.slice(-60) };
  // 화면 전체를 다시 그리면 고치던 스탠스·에임스팟 입력이 사라지므로 점수 칸만 바꾼다
  state.lines = state.lines.map((x) => (x === saved ? next : x));
  localStorage.setItem(LINES_KEY, JSON.stringify(state.lines));
  $("#my-error").textContent = "";
  if (ball && JSON.stringify(surfaceNow(ball)) !== surfaceWas) { refreshLaneKeep(); return; }
  $(".scores").outerHTML = scoreBox(next);
}

function myLineBox(line, ball) {
  const field = (id, label, value) => `<label>${label}<input id="my-${id}" type="number" inputmode="decimal" min="1" max="39" step="0.5" value="${value}"></label>`;
  // 공이 도감에서 빠진 라인은 여기서 열 수 없으므로 목록에 넣지 않는다(My Bag의 내 라인에서 지운다)
  const list = state.lines.map((x, i) => goneLine(x) ? "" : `<li><button type="button" data-line="${i}"><strong>${esc(x.pattern)}</strong><span>${esc([x.ballName || "공 안 고름", x.key[0] === "L" ? "왼손" : "오른손", ...(x.tag ? [tagName(x)] : []), `스탠스 ${x.stand}${walkTag({ drift: ownWalk(x) })}, 에임스팟 ${x.arrow}`].join(", "))}</span></button></li>`).join("");
  const moved = line.count && (line.moved.stand || line.moved.arrow) ? `저장한 라인 ${line.count}개에 맞춰 계산보다 스탠스를 ${signed(line.moved.stand, 1)}, 에임스팟을 ${signed(line.moved.arrow, 1)}보드 옮겼어요. ` : "";
  return `<section class="my-line"><h2>내 라인</h2>
    <div class="hand line-tags" role="group" aria-label="라인 구분" style="grid-template-columns:repeat(${LINE_TAGS.length},1fr)">${LINE_TAGS.map(([k, t]) => `<button type="button" data-line-tag="${k}" aria-pressed="${lineTag() === k}">${t}</button>`).join("")}</div>
    <p class="note">레인이 마르면 라인이 달라져요. 처음 맞은 라인은 초반, 나중 것은 후반, 안쪽으로 붙여 친 라인은 붙여치기에 따로 적어 두세요.</p>
    <p class="note">${moved}${line.saved ? `저장한 라인을 보고 있어요. 계산한 라인은 스탠스 ${line.calc.stand}${walkTag(line.calc)}, 에임스팟 ${line.calc.arrow}, 브레이크 스팟 ${line.calc.breakBoard}이에요.` : `맞았던 라인을 적어 두면 이 패턴${ball ? `, ${esc(ball.name)}` : ""}에서 먼저 보여 드려요.`}</p>
    <div class="my-fields">${field("stand", `스탠스${walkTag(line)}`, line.stand)}${field("arrow", "에임스팟", line.arrow)}${field("breakBoard", "브레이크 스팟", line.breakBoard)}</div>
    ${line.saved ? scoreBox(state.lines.find((x) => isLine(x, lineKey(), ball?.id ?? "")) ?? {}) : ""}
    <p class="error" id="my-error" role="alert"></p>
    <div class="my-actions"><button type="button" class="primary" data-act="line-save">${line.saved ? "고쳐서 저장" : "내 라인으로 저장"}</button>${line.saved ? '<button type="button" class="ghost" data-act="line-delete">지우기</button>' : ""}</div>
    ${list ? `<h3>저장한 라인 ${state.lines.filter((x) => !goneLine(x)).length}개</h3><ul class="my-lines">${list}</ul>` : ""}</section>`;
}

// 오일 화면의 구속·회전수가 My Bag에 적어 둔 값과 같은지 알려 주고, 다르면 되돌리는 버튼을 준다
// 오일 화면의 구속과 회전수를 My Bag에 적어 둔 값으로 되돌린다
function useProfileValues() {
  Object.assign(state.lane, { speed: state.profile.speed, rpm: state.profile.rpm });
  // 내 투구의 회전수가 스타일로 넣은 어림값이면 오일 화면의 값도 그렇다
  if (rpmGuessed()) state.lane.rpmGuess = true; else delete state.lane.rpmGuess;
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
}

function laneProfileNote() {
  return speedNote() + (gapSet() && walkSet() ? "" : `<p class="note wide">기본값으로 계산해요: ${[walkSet() ? "" : "스텝 드리프트", gapSet() ? "" : `퍼스널 넘버 ${footGap()}`].filter(Boolean).join(", ")}. 위에서 내 값으로 골라 주세요.</p>`);
}
function speedNote() {
  const v = state.lane;
  // 오일 화면의 회전수가 스타일로 넣은 값일 때(rpmGuess) 알린다. 지금 내 투구의 스타일이나 값과는 따로 본다(어림으로 저장한 라인을 열었을 때도 알린다)
  const guess = v.rpmGuess ? `<p class="note wide" id="guess-note">회전수 ${esc(v.rpm)} RPM은 투구 스타일로 넣은 어림값이에요. 같은 스타일이어도 사람마다 달라요. 재 보고 꼭 바꿔 주세요.</p>` : "";
  if (!hasProfile()) return guess || '<p class="note wide">My Bag에 적어 두면 자동으로 들어와요.</p>';
  // 어림값 안내가 있어도, 내 투구와 다르면 되돌리는 버튼은 함께 낸다
  return Number(v.speed) === Number(state.profile.speed) && Number(v.rpm) === Number(state.profile.rpm) ? guess || '<p class="note wide">My Bag에 적어 둔 값이에요.</p>' : guess + `<button type="button" class="ghost wide" data-act="use-profile">My Bag에 적어 둔 값으로 되돌리기 (구속 ${esc(state.profile.speed)}, 회전수 ${esc(state.profile.rpm)})</button>`;
}

function refreshLane() {
  if (!$("#lane-out")) return;
  const before = laneKey();
  $("#lane-out").innerHTML = laneResults();
  $("#setup-text").innerHTML = setupText();
  if ($("#lane-profile-note")) $("#lane-profile-note").innerHTML = laneProfileNote();
  watchLane();
  animateLane(before);
}

// 공의 표면이 바뀌어 라인을 다시 계산할 때 쓴다. 저장하지 않고 적어 둔 내 라인 칸의 값은 그대로 되돌려 놓는다
function refreshLaneKeep() {
  const typed = ["my-stand", "my-arrow", "my-breakBoard"].map((id) => [id, $(`#${id}`)?.value]);
  refreshLane();
  for (const [id, value] of typed) if (value !== undefined && $(`#${id}`)) $(`#${id}`).value = value;
  // 치면서 맞추기 창이 열려 있으면 그 창의 숫자도 같은 표면으로 다시 계산한다
  if ($("#play")?.open) refreshPlay();
}

function saveLines(lines) {
  state.lines = lines;
  localStorage.setItem(LINES_KEY, JSON.stringify(lines));
  refreshLane();
  // 다른 화면에서 되돌렸을 때 그 화면의 라인 목록도 새 순서로 다시 그린다(목록은 순서 번호로 라인을 연다)
  if (document.body.dataset.view === "list") renderList();
  // 치면서 맞추기 창이 열려 있으면 그 안의 숫자도 바뀐 기록으로 다시 계산한다
  if ($("#play").open) refreshPlay();
}

function onMyLine(act) {
  const ball = findBall(state.lane.ball), key = lineKey(), ballId = ball?.id ?? "";
  const rest = state.lines.filter((x) => !isLine(x, key, ballId));
  if (act === "line-delete") {
    const before = state.lines;
    saveLines(rest);
    toast("저장한 라인을 지웠어요", () => saveLines(before.filter((x) => !rest.includes(x)).reduce((now, gone) => putBack(now, before, gone, (x) => isLine(x, gone.key, gone.ball, gone.tag ?? "")), state.lines)));
    return;
  }
  const [stand, arrow, breakBoard] = ["stand", "arrow", "breakBoard"].map((id) => Number($(`#my-${id}`).value));
  if (![stand, arrow, breakBoard].every((n) => n >= 1 && n <= 39)) {
    const why = breakBoard < 1 ? "거터로 빠지는 라인은 저장할 수 없어요. 조금 안쪽으로 옮겨 주세요." : "세 칸 모두 1에서 39 사이 보드 번호로 적어 주세요.";
    $("#my-error").textContent = why;
    // 이 칸이 접혀 있거나 창에 가려 있을 수 있으니 알림으로도 보여 준다
    toast(why);
    return;
  }
  // 칸에 적힌 숫자는 화면에 보이던 라인의 스텝으로 센 것이다(내 스텝과 다를 수 있다: 일자 스텝으로 잡힌 라인, 다른 스텝으로 저장했던 라인)
  const shown = lineToUse(lanePlan(state.lane), ball), calc = shown.calc, walk = (d) => ((d ?? walkDrift()) ? "angle" : "straight");
  const pattern = allPatterns().find((p) => p.k === state.lane.preset)?.name ?? `직접 넣은 패턴 ${state.lane.length}피트`;
  state.tune = null;
  // 고쳐서 저장해도 적어 둔 점수는 남긴다
  const games = state.lines.find((x) => isLine(x, key, ballId))?.games;
  saveLines([{ key, ...(lineTag() && { tag: lineTag() }), ball: ballId, ballName: ball?.name ?? "", ballLabel: ball?.label ?? "", pattern, lane: { ...state.lane }, throw: { gap: footGap(), walk: walk(shown.drift), axis: rollAxis() }, stand, arrow, breakBoard, calc: { stand: calc.stand, arrow: calc.arrow, ...(walk(calc.drift) !== walk(shown.drift) && { walk: walk(calc.drift) }) }, model: MODEL_V, ...(games?.length && { games }) }, ...rest]);
  toast("이 라인을 저장했어요. My Bag에도 있어요");
}

function setLine(line) {
  // 저장한 라인을 여는 것이므로, 저장하지 않고 옮겨 보던 값은 버린다
  state.tune = null;
  state.unpicked = null;
  // 공은 저장해 둔 번호로 찾는다. 이름이 같은 다른 연식의 공이 있어 이름표는 바뀔 수 있다
  Object.assign(state.lane, line.lane, { ball: state.byId.get(line.ball)?.label ?? line.ballLabel, noBall: !line.ballLabel, tag: line.tag ?? "" });
  // 패턴의 길이·오일량·비율은 저장할 때의 것이 아니라 그 패턴의 지금 값을 쓴다(패턴을 고친 뒤에도 다시 열었을 때와 같게)
  const current = allPatterns().find((p) => p.k === state.lane.preset);
  if (current) Object.assign(state.lane, { length: current.length, ratio: current.ratio, volume: current.volume });
  // 회전수가 스타일로 넣은 어림값이었는지는 이 라인을 저장할 때의 것을 따른다(저장본에 없으면 지운다)
  if (!line.lane.rpmGuess) delete state.lane.rpmGuess;
  const THROW = ["hand", "gap", "walk", "axis"], was = Object.fromEntries(THROW.map((key) => [key, state.profile[key]])), shown = [isLeft(), footGap(), walkDrift(), rollAxis()].join();
  state.profile.hand = line.key[0] === "L" ? "left" : "right";
  // 저장할 때의 퍼스널 넘버와 회전 방향으로 되돌린다. 그래야 같은 스탠스가 같은 공 놓는 곳을 뜻한다.
  // 스텝은 되돌리지 않는다. 저장한 라인은 제 스텝으로 세고(walkOf), 내 스텝은 다른 패턴에서도 내가 정한 그대로여야 한다.
  // 둘째 단계를 끈 동안에는 예전처럼 스텝도 되돌린다(라인을 늘 내 스텝으로 세므로)
  if (line.throw) { const { walk, ...rest } = line.throw; Object.assign(state.profile, SECOND_STAGE ? rest : line.throw); }
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
  const set = Object.fromEntries(THROW.map((key) => [key, state.profile[key]]));
  // 내 투구가 실제로 달라졌으면 알리고, 원래대로 돌릴 수 있게 한다
  if ([isLeft(), footGap(), walkDrift(), rollAxis()].join() !== shown) toast("내 투구를 이 라인을 저장할 때 값으로 바꿨어요", () => {
    // 그 사이 직접 바꾼 값은 건드리지 않는다
    for (const key of THROW) { if (state.profile[key] !== set[key]) continue; if (was[key] === undefined) delete state.profile[key]; else state.profile[key] = was[key]; }
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    render();
    // 치면서 맞추기 창이 열려 있으면 그 안의 숫자도 되돌린 투구로 다시 계산한다
    if ($("#play").open) refreshPlay();
  });
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
}

function openLine(line) {
  if (!line || goneLine(line)) return;
  setLine(line);
  renderLane();
  $(".lane-view").scrollIntoView({ block: "start" });
}

function lanePlan(input) {
  const length = clamp(Number(input.length) || 40, 30, 55);
  // 길이만 넣은 패턴은 오일양과 비율이 없다
  const known = (v, lo, hi) => (Number(v) > 0 ? clamp(Number(v), lo, hi) : null);
  const volume = known(input.volume, 10, 40), ratio = known(input.ratio, 1, 50);
  const speed = clamp(Number(input.speed) || 26, 15, 36);
  // 안 적은 사람은 오일 패턴 화면의 처음 값과 같은 값으로 본다(추천에서 라인으로 넘어가도 같은 조건)
  const rpm = clamp(Number(input.rpm) || LANE_DEFAULT.rpm, 100, 650);
  // USBC 투구 로봇 실험(2015)에서 같은 비율로 바꾸면 구속이 회전수보다 4배 넘게 꺾임을 바꿨다. 전진 롤은 덜 꺾인다
  const need = 8 * Math.log2(speed / 26) - 2 * Math.log2(rpm / 350) + (rollAxis() === 20 ? 0.8 : 0);
  const balance = 2 ** (-need / 3);
  const laneNeed = 0.9 * (length - 40) / 4 + (volume === null ? 0 : 0.5 * (volume - 24) / 4);
  const bowlerNeed = clamp(need, -2.5, 2.5);
  const target = clamp(6 + laneNeed + bowlerNeed, 1.5, 9.5);
  const control = ratio === null ? 0 : ratio <= 4 ? 1 : ratio <= 8 ? 0.5 : 0;
  return { length, volume, ratio, speed, rpm, balance, laneNeed, bowlerNeed, target, control, board: Math.round(length - 31) };
}

function laneCost(b, plan, target) {
  let cost = Math.abs(b.hook - target);
  cost += plan.control * 0.5 * Math.max(0, (b.diff - 0.045) / 0.01);
  if (plan.balance < 0.85) cost += 0.4 * Math.max(0, (b.rg - 2.5) / 0.03);
  if (plan.balance > 1.2) cost += 0.4 * Math.max(0, (2.5 - b.rg) / 0.03);
  if (plan.length <= 35 && b.cover === "우레탄") cost -= 0.4;
  return cost;
}

// 로드 한 줄: [왼쪽 시작 보드, 오른쪽 끝 보드, 로드 수, 보드당 µL, 속도 IPS, 시작 ft, 끝 ft]
// 속도 1 IPS마다 로드 하나가 나아가는 거리(피트). 원래 표가 있는 패턴 51개(580줄)에 맞춘 값이고, 표처럼 줄마다 0.1피트로 반올림한다
const FT_PER_LOAD = 0.1408;
const tenth = (x) => Math.round(x * 10) / 10;
// 표에 적힌 끝 거리를 직접 적은 줄은 그 값을 쓴다
const endGiven = (x) => x.z !== "" && x.z !== null && x.z !== undefined && Number.isFinite(Number(x.z));
const NEW_ROW = { l: 2, r: 2, n: 2, s: 18, m: 50 };

function preparePatterns(presets) {
  state.presets = presets;
  for (const p of state.patterns.mine) if (p.loads) {
    p.f = p.loads.map(([l, r, n, from, to]) => [l, r, n, 50, null, from, to]);
    p.r = [];
    delete p.loads;
  }
  const current = allPatterns().find((p) => p.k === state.lane.preset);
  if (current) Object.assign(state.lane, { length: current.length, volume: current.volume, ratio: current.ratio });
  else state.lane.preset = "custom";
}

function parseLoads(text) {
  // 소수점을 쉼표로 적는 표(0,0–3,9)도 읽는다
  text = text.replace(/(\d),(\d)/g, "$1.$2");
  // 보드 번호는 0보다 큰 정수만 읽는다. 1.5L을 5L로, -1L을 1L로 읽지 않게, 숫자·점·빼기 부호 바로 뒤에서는 시작하지 않는다
  // 한 줄의 가운데 칸들은 다음 줄의 보드 번호(NL)를 넘어가지 않는다. 넘어가면 화살표가 빠진 줄이 다음 줄의 거리를 가져가고 그 줄은 사라진다
  const row = /(?<![\d.\-−])(\d+)\s*L\s*[–-]?\s*(?<![\d.])(\d+)\s*R\s+(\d+)\s((?:(?!\d\s*L\b)[\s\S])*?)(\d+(?:\.\d+)?)\s*(?:→|->|~|–|-|\bto\b)\s*(\d+(?:\.\d+)?)/gi;
  const rows = [...text.matchAll(row)].map((m) => {
    const [mics, speed] = (m[4].match(/\d+(?:\.\d+)?/g) || []).map(Number);
    return [Number(m[1]), Number(m[2]), Number(m[3]), mics || 50, speed || null, Number(m[5]), Number(m[6])];
  // 보드 번호는 1부터다. 0이 들어가면 오일 그림과 라인 계산이 없는 보드를 읽다 멈추고, 저장돼 버리면 오일 패턴 화면이 다시 열리지 않는다
  }).filter(([l, r, , , , from, to]) => l >= 1 && r >= 1 && l + r <= 40 && from <= 60 && to <= 60);
  if (!rows.some((x) => x[2] > 0)) return null;
  const oiled = rows.filter((x) => x[2] > 0);
  // 보드 두 개(NL NR)로 시작하는데 줄로 읽지 못한 것의 수. 말없이 빼고 저장하지 않게 부르는 쪽에 알린다
  const skipped = (text.match(/-?\d+(?:\.\d+)?\s*L\s*[–-]?\s*-?\d+(?:\.\d+)?\s*R(?![a-z])/gi) || []).length - rows.length;
  // 표 위에 패턴 길이가 적혀 있으면 그것을 쓴다. 줄의 가장 먼 거리만 보면 오일이 끝나는 곳보다 짧게 잡힌다. 숫자가 다음 줄에 있어도 읽는다
  // 분명한 표기(패턴 길이, Oil Pattern Distance)를 먼저 찾고, 없을 때만 '거리·길이'를 읽는다. 브러시가 내려오는 거리(Drop Brush Distance, 브러시 거리)와 줄의 보드 번호(20L)는 패턴 길이가 아니다
  const feet = "(?:\\s*\\(\\s*(?:feet|ft)\\s*\\))?\\D{0,14}(\\d{2}(?:\\.\\d+)?)(?![\\d.]|\\s*(?:µ|u?l\\b|ml|rpm|%|L\\b))";
  const sure = new RegExp("(?:oil\\s*pattern\\s*distance|oil\\s*distance|pattern\\s*(?:length|distance)|패턴\\s*(?:길이|거리)|오일\\s*(?:길이|거리))" + feet, "i");
  // 느슨한 표기는 그 낱말을 꾸미는 말에 브러시·드롭·버프가 없을 때만 읽는다. 꾸미는 말은 같은 줄에서 앞의 길이·거리 낱말이 끝난 곳부터다(그 낱말에 읽을 숫자가 붙었는지와 상관없다: '브러시 거리 9 길이 43'에서 43을 읽는다). 앞줄이 괄호 밖에 숫자가 없는 이름 줄이면('브러시(1차)' 줄바꿈 '거리 35') 앞줄까지 본다
  // 낱말과 숫자 사이에 다른 길이·거리 낱말이 끼면 그 숫자는 뒤 낱말의 것이다('브러시 거리' 줄바꿈 '길이 43')
  const loose = new RegExp("(?:distance|length|길이|거리)" + feet.replace("\\D{0,14}", "(?:(?!distance|length|길이|거리)\\D){0,14}"), "gi");
  const found = [...text.matchAll(loose)], words = [...text.matchAll(/distance|length|길이|거리/gi)];
  const plain = found.find((m) => {
    const line = text.lastIndexOf("\n", m.index) + 1, prev = words.findLast((w) => w.index < m.index), after = prev ? prev.index + prev[0].length : 0;
    // 이름 줄은 빈 줄을 건너 찾고, 전각 괄호（1차）도 괄호로 본다. 앞쪽 글의 끝 공백을 잘라 마지막 줄을 잡는다(반복문으로 거슬러 올라가면 빈 줄로 시작하는 글에서 끝나지 않는다)
    const head = text.slice(0, line).trimEnd(), above = head.lastIndexOf("\n") + 1;
    const label = !/\d/.test(head.slice(above).replace(/[(（][^)）]*[)）]/g, ""));
    return !/brush|drop|buff|브러시|브러쉬|드롭|버프/i.test(text.slice(Math.max(after, label ? above : line), m.index));
  });
  const stated = Number((text.match(sure) ?? plain)?.[1]);
  return { length: stated >= 20 && stated <= 60 ? stated : Math.round(Math.max(...rows.flatMap((x) => [x[5], x[6]]))), f: oiled.filter((x) => x[6] >= x[5]), r: oiled.filter((x) => x[6] < x[5]), skipped: Math.max(0, skipped) };
}

// 케겔 정비 기계 파일(.txt). KBA와 KPBA가 이 파일로 패턴을 공개한다. 15칸 배열이 차례로 놓인다.
function parseMachineFile(text) {
  const lines = text.split(/\r?\n/).map((s) => s.trim());
  const start = lines.findIndex((x, i) => i > 5 && x === "-1") + 1;
  const length = Number(lines[start]);
  const drop = Number(lines[start + 1]);
  if (!start || !(length >= 30 && length <= 55)) return null;
  let at = start + 2;
  const next = () => { const a = lines.slice(at, at + 15).filter(Boolean); at += 15; return a; };
  const [, , fLoads, fSpeed, , , rLoads, rSpeed, fEnd, fLeft, fRight, rLeft, rRight, rEnd] = Array.from({ length: 14 }, next);
  at += 32;
  const fMics = next(), rMics = next();
  const board = (s) => { const m = s.match(/^([\d.]+)([LR])$/); return !m ? NaN : m[2] === "L" ? Number(m[1]) : 40 - Number(m[1]); };
  const rows = (loads, left, right, mics, speed, ends, from) => loads.map((n, i) => {
    const row = [board(left[i]), 40 - board(right[i]), Number(n), Number(mics[i]), Number(speed[i]), from, Number(ends[i])];
    from = Number(ends[i]);
    return row;
  });
  const f = rows(fLoads, fLeft, fRight, fMics, fSpeed, fEnd, 0);
  const r = rows(rLoads, rLeft, rRight, rMics, rSpeed, rEnd, drop);
  if (![...f, ...r].flat().every(Number.isFinite)) return null;
  return { length, f: f.filter((x) => x[2] > 0), r: r.filter((x) => x[2] > 0) };
}

function oilTotals({ f, r }) {
  const boards = Array(41).fill(0);
  for (const [l, rr, n, m] of [...f, ...r]) for (let i = l; i <= 40 - rr; i++) boards[i] += n * m;
  const mean = (a, z) => boards.slice(a, z + 1).reduce((s, x) => s + x, 0) / (z - a + 1);
  const outside = Math.min(mean(3, 7), mean(33, 37));
  return { volume: Math.round(boards.reduce((s, x) => s + x, 0) / 10) / 100, ratio: outside ? Math.round(mean(18, 22) / outside * 100) / 100 : "" };
}

function draftPattern(d) {
  const ok = (x) => x.l >= 1 && x.r >= 1 && x.l + x.r <= 40 && x.n > 0 && x.m > 0 && x.s > 0;
  let at = 0, first = true;
  // 보드 번호는 정수, 거리는 레인 안(60피트)으로 맞춘다
  const rows = (list) => list.map((x) => ({ ...x, l: Math.round(x.l), r: Math.round(x.r) })).filter(ok);
  const f = rows(d.f).map((x) => {
    const to = endGiven(x) ? clamp(Number(x.z), at, 60) : Math.min(60, tenth(at + (x.n - (first ? 1 : 0)) * x.s * FT_PER_LOAD));
    first = false;
    const row = [x.l, x.r, x.n, x.m, x.s, at, to];
    at = to;
    return row;
  });
  // 숫자를 고치느라 칸을 비우면 0으로 본다
  at = clamp(Number(d.drop) || 0, 0, 60);
  const r = rows(d.r).map((x) => {
    const to = endGiven(x) ? clamp(Number(x.z), 0, at) : Math.max(0, tenth(at - x.n * x.s * FT_PER_LOAD));
    const row = [x.l, x.r, x.n, x.m, x.s, at, to];
    at = to;
    return row;
  });
  return { length: Number(d.length) || 0, f, r };
}

const weigh = (p) => [...p.f, ...p.r].map(([l, r, n, m, , from, to]) => [l, r, n * m, from, to]);

function oilRows() {
  const p = allPatterns().find((x) => x.k === state.lane.preset);
  return { pattern: p, known: !!p?.f, rows: p?.f ? weigh(p) : [] };
}

const bagBalls = () => [...state.bag].map((id) => state.byId.get(id)).filter((b) => b && b.hasSpec);

const BRAND_KO = { Storm: "스톰", "Roto Grip": "로토그립", "900 Global": "900글로벌 구백글로벌", Brunswick: "브런스윅 브런즈윅", Hammer: "해머 햄머", Ebonite: "에보나이트", Track: "트랙", "Columbia 300": "콜롬비아 컬럼비아", Radical: "래디컬 레디컬", DV8: "디비에잇", Motiv: "모티브", Swag: "스웩 스웨그", "Lord Field": "로드필드", "Lane Masters": "레인마스터", Legends: "레전드" };
// 소리가 같은 표기를 하나로 모은다: 컨샙과 컨셉(ㅐ, ㅔ), 콘셉트와 컨셉
// 소리가 비슷한 글자는 같은 글자로 본다. ㅐ=ㅔ, ㅒ=ㅖ, 된소리=예사소리
const PLAIN = { "\u1101": "\u1100", "\u1104": "\u1103", "\u1108": "\u1107", "\u110a": "\u1109", "\u110d": "\u110c", "\u1162": "\u1166", "\u1164": "\u1168" };
const sameSound = (s) => s.normalize("NFD").replace(/[\u1101\u1104\u1108\u110a\u110d\u1162\u1164]/g, (c) => PLAIN[c]).normalize("NFC").replaceAll("쉬", "시");
// 같은 말을 다르게 적는 이름. 한글끼리는 앞의 표기로, 영문이 있으면 영문으로 모은다
const SPELLINGS = ["맬리 밀리", "섀도우 쉐도우 새도우 쉐도", "파라곤 패러곤", "피봇 피벗", "씨어럼 시오럼 씨오렘", "신디시스 신서시스 신세시스", "컬리전 콜리전 컬리젼 콜리젼", "컨셉 콘셉트 컨셉트 콘셉", "발칸 벌컨 불칸", "알러트 얼러트 얼럿 알럿", "스트레이터지 스트래티지 스트레티지 스테레이터지", "서펀트 서펜트", "하이프드 하이프트", "하즈맷 해즈맷", "리코챗 리코셰 리코쉐", "크리테리온 크라이테리온", "인버스 인벌스", "앰프드 앰프트", "턴트 톤트", "토르피도 토피도 토페도", "다웃 다우트", "커스 컬스", "리미츠 리밋츠", "와일드 와이들", "벡스드 벡스트", "자칼 젝칼 제칼", "임펄스 인펄스", "쓰리디 3d", "오프셋 옵셋", "아이큐 iq", "엑스 x", "티샤크 t샤크", "엘티 lt", "레드홀릭 레드어홀릭", "컨 콘"].map((row) => row.split(" ").map(sameSound));
const compact = (s) => {
  let out = sameSound(s.toLowerCase().replaceAll("!q", "iq").replace(/(^|\s)q(?=\s|$)/g, "$1iq").replace(/[^a-z0-9가-힣]/g, ""));
  for (const [first, ...rest] of SPELLINGS) for (const other of rest) out = /[가-힣]/.test(other) ? out.replaceAll(other, first) : out.replaceAll(first, other);
  return out;
};

// 한글은 자모로 풀어서 두 글자씩 묶는다. '머시'와 '머씨'처럼 한 획 다른 이름도 가깝게 잡힌다.
function pairs(s) {
  const t = compact(s).normalize("NFD");
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
}

function nearness(query, name) {
  const target = pairs(name);
  if (!target.size) return 0;
  const shared = [...query].filter((p) => target.has(p)).length;
  return (shared / query.size) * 0.7 + (2 * shared / (query.size + target.size)) * 0.3;
}

// 띄어쓰기와 상관없이 찾고, 하나도 없으면 이름이 비슷한 공을 가까운 순서로 준다
function searchBalls(balls, text) {
  const words = text.split(/\s+/).map(compact).filter(Boolean);
  if (!words.length) return { rows: balls, guess: false };
  const whole = words.join("");
  // '젠'처럼 한 글자는 '마젠타'에도 걸리므로 낱말의 첫 글자만 본다
  const rows = /^[가-힣]$/.test(whole) ? balls.filter((b) => [...b.ko.split(/\s+/), ...(BRAND_KO[b.brand] ?? "").split(" ")].some((w) => compact(w).startsWith(whole)))
    : balls.filter((b) => b.key.includes(whole) || words.every((w) => b.key.includes(w)));
  // '페이즈 투'는 '페이즈 2'로 다시 찾는다
  const digits = text.trim().replace(/(투|쓰리)$/, (w) => (w === "투" ? "2" : "3"));
  if (!rows.length && digits !== text.trim()) { const again = searchBalls(balls, digits); if (!again.guess && again.rows.length) return again; }
  // '컨셉 오리지널'처럼 첫 모델을 뜻하는 말은 이름에 없으면 빼고 찾는다
  const plain = words.filter((w) => !/^(오리지널|오리지날|original)$/.test(w));
  if (!rows.length && plain.length && plain.length < words.length) return searchBalls(balls, plain.join(" "));
  if (rows.length || whole.length < 3) return { rows, guess: false };
  const query = pairs(whole);
  const near = balls.map((b) => ({ b, score: Math.max(nearness(query, b.name), nearness(query, b.ko)) })).filter((x) => x.score >= 0.6);
  return { rows: near.sort((x, y) => y.score - x.score).slice(0, 12).map((x) => x.b), guess: true };
}

function matchBalls(text, limit) {
  const query = compact(text);
  if (!query) return [];
  const rank = (b) => (compact(b.name).startsWith(query) || compact(b.ko).startsWith(query) ? 0 : 1);
  const { rows, guess } = searchBalls(state.balls.filter((b) => b.hasSpec), text);
  return (guess ? rows : [...rows].sort((x, y) => rank(x) - rank(y))).slice(0, limit);
}

function findBall(text) {
  return state.byLabel.get(text) ?? matchBalls(text, 1)[0] ?? null;
}

function suggestions(text, attr = "ball", skip = []) {
  if (state.byLabel.has(text)) return "";
  // 비교할 공을 고를 때는 가방의 공 다음에 찜한 공도 바로 보여 준다
  const mine = attr === "vs" ? [...bagBalls(), ...ballsOf(LISTS.wish()).filter((b) => b.hasSpec && !state.bag.has(b.id))] : bagBalls();
  const list = (text.trim() ? matchBalls(text, 7) : mine).filter((b) => !skip.includes(b.id)).slice(0, attr === "vs" ? 8 : 6);
  return list.map((b) => `<button type="button" data-${attr}="${esc(attr === "ball" ? b.label : b.id)}">${thumb(b)}<span><strong>${esc(b.name)}</strong><small>${esc([b.ko, b.brand, b.year].filter(Boolean).join(", "))}</small></span></button>`).join("");
}

// 오른쪽부터 센 보드마다 전진과 후진에 뿌린 양의 합. 0번은 비워 둔다.
function boardTotals(rows) {
  const totals = new Array(40).fill(0);
  for (const [l, r, amount] of rows) for (let n = r; n <= 40 - l; n++) totals[isLeft() ? 40 - n : n] += amount;
  return totals;
}

const meanOf = (list, from, to) => {
  const part = list.slice(Math.max(0, from), to + 1);
  return part.reduce((s, x) => s + x, 0) / part.length;
};

// 레인 기계는 오일을 버퍼 브러시에 올리고, 브러시는 가면서 조금씩 내려놓는다(Kegel: 브러시가 오일을 머금고 있다가 패턴을 길게 늘인다).
// 나갈 때는 패턴 끝 쪽으로, 돌아올 때는 파울 라인 쪽으로 묻고, 옆 보드로도 조금 번진다.
// 두 값은 로드 표와 레인 테이프가 함께 있는 두 레인(USBC가 잰 Stonehenge, Kegel이 잰 Turnpike)의 오일 모양에 맞췄다. 공의 움직임에 맞춘 값이 아니다
const FILM = {
  BRUSH_FT: 18,   // 브러시에 오른 오일이 빠져나가는 거리(피트, 1/e)
  SMEAR: 0.1,     // 반 피트 가는 동안 브러시 위의 오일이 옆 보드 하나로 옮겨 가는 몫
};

// 로드 표를 레인에 남는 오일로 바꾼다. 라인 계산(laneFriction)과 오일 그림(oilGrid)이 함께 쓴다.
// film[보드][반 피트]: 보드 하나, 1피트에 깔린 오일(µL). isLeft가 참이면 보드를 왼쪽 거터부터, 아니면 오른쪽 거터부터 센다. 합은 로드 표의 오일량과 같다
function oilFilm(pattern, isLeft = false, length = pattern.length, { BRUSH_FT, SMEAR } = FILM) {
  const end = Math.min(120, Math.round(length * 2)), give = 1 - Math.exp(-0.5 / BRUSH_FT);
  let applied = 0;
  const load = [pattern.f, pattern.r].map((rows) => {
    const put = Array.from({ length: 39 }, () => new Array(120).fill(0));
    for (const [left, right, loads, amount, , a, b] of rows) {
      const lo = Math.round(Math.min(a, b) * 2), hi = Math.min(120, Math.max(lo + 1, Math.round(Math.max(a, b) * 2)));
      const each = loads * amount / (hi - lo);
      const [from, to] = isLeft ? [left, 40 - right] : [right, 40 - left];
      for (let board = from; board <= to; board++) for (let s = lo; s < hi; s++) { put[board - 1][s] += each; applied += each; }
    }
    return put;
  });
  let brush = new Array(39).fill(0), film;
  // 기계는 레인을 잇달아 정비한다. 앞의 두 번은 브러시가 머금은 양을 그 상태로 맞추는 데만 쓰고, 세 번째에 남은 것이 레인의 오일이다
  for (let trip = 0; trip < 3; trip++) {
    film = Array.from({ length: 39 }, () => new Array(120).fill(0));
    // 전진 로드를 싣고 패턴 끝까지 갔다가, 후진 로드를 싣고 돌아온다
    for (let step = 0; step < 2 * end; step++) {
      const back = step >= end, s = back ? 2 * end - 1 - step : step, put = load[back ? 1 : 0];
      const next = brush.map((held, b) => held + put[b][s] + SMEAR * ((brush[b - 1] ?? held) + (brush[b + 1] ?? held) - 2 * held));
      for (let b = 0; b < 39; b++) { const off = next[b] * give; next[b] -= off; film[b][s] += off * 2; }
      brush = next;
    }
  }
  // 패턴 길이 너머에 적힌 로드는 적힌 자리에 그대로 둔다. 세 번째에 남은 양은 로드 표의 양과 천분의 몇 안쪽으로 같고, 정확히 같게 맞춘다
  let laid = 0;
  for (let b = 0; b < 39; b++) { for (const put of load) for (let s = end; s < 120; s++) film[b][s] += put[b][s] * 2; for (let s = 0; s < 120; s++) laid += film[b][s]; }
  if (laid > 0) { const scale = applied * 2 / laid; for (const row of film) for (let s = 0; s < 120; s++) row[s] *= scale; }
  return film;
}

// 보드는 던지는 손 쪽부터 센다
const frictionCache = new Map();
function laneFriction(pattern, length) {
  const key = `${isLeft()}|${JSON.stringify([pattern.f, pattern.r])}|${length}`;
  if (!frictionCache.has(key)) frictionCache.set(key, frictionMap(oilFilm(pattern, isLeft(), length), length));
  return frictionCache.get(key);
}

// 외피와 표면이 레인을 잡는 정도. RG와 디퍼렌셜은 움직임 식에 따로 들어간다
const gripOf = (b) => (b ? clamp(0.55 + 0.075 * (b.grab ?? ((COVER_BASE[b.cover] ?? 5.5) + (b.rough === null ? 0 : (b.rough - 0.4) * 2.4))), 0.55, 1.3) : 1);
// 전광판 구속은 레인 중간에서 재므로 놓는 순간은 조금 더 빠르다
// 공 메모에서 고른 지금 표면: ""(공장 표면 그대로), 방수, "polish". 예전에 글로 적어 둔 것도 읽는다
const SURFACES = [["", "공장 표면 그대로"], ["500", "500방"], ["1000", "1000방"], ["1500", "1500방"], ["2000", "2000방"], ["3000", "3000방"], ["4000", "4000방"], ["5000", "5000방"], ["polish", "폴리시"]];
function surfacePick(text) {
  if (!text || text === "factory") return "";
  if (/polish|폴리|광택/i.test(text)) return "polish";
  // '1,000방'처럼 쉼표를 넣어 적은 것도 읽는다
  const grit = Number(text.replaceAll(",", "").match(/\d{3,4}/)?.[0]);
  return grit ? SURFACES.slice(1, -1).map(([v]) => v).reduce((a, b) => (Math.abs(Math.log(b / grit)) < Math.abs(Math.log(a / grit)) ? b : a)) : "";
}
// 문지른 표면은 굴릴수록 매끈해진다(볼 리턴의 벨트와 바퀴가 닦는다). 표면 측정기로 잰 세 가지에 맞춘 어림 곡선이다:
// 708방 → 3게임 뒤 3221방, 4759방 → 3게임 뒤 5304방(Bowling This Month), 2500방 → 한 게임쯤 뒤 4300방(Creating the Difference).
// 공과 볼링장마다 다르므로 어림값이다. 폴리시한 표면이 닳는 것은 잰 자료가 없어 그대로 둔다
const WORN_GRIT = 5400, WORN_GAMES = 1.5;
// 손질했다는 기록이 없는 공은 새 공이 아니라 이만큼 친 공으로 본다(문지른 공장 표면은 몇 게임이면 매끈해진다). 폴리시한 공은 그대로 둔다
const USED_GAMES = 3;
// 표면이 굴러 온 게임 수. 손질했어요를 눌렀거나(sandAt) 지금 표면을 고른 공은 그때부터 적은 게임 수 그대로다(0게임이면 막 손질한 표면).
// 그런 기록이 없는 공은 쓰던 공으로 보고, 적은 게임 수는 그 위에 더한다. 그래야 첫 게임을 적었다고 표면이 도로 거칠어지지 않는다
const wearGames = (note, pick) => (pick || note?.sandAt ? note?.sand ?? 0 : USED_GAMES + (note?.sand ?? 0));
const wornGrit = (grit, games) => (grit >= WORN_GRIT || !(games > 0) ? grit : Math.exp(Math.log(WORN_GRIT) - Math.log(WORN_GRIT / grit) * Math.exp(-games / WORN_GAMES)));
// 지금 표면: 공 메모에서 고른 것이 있으면 그것, 없으면 공장 표면. 표면 손질 뒤(새 공이면 처음부터) 친 게임 수를 적어 둔 공은 그만큼 매끈해진 것으로 본다
function surfaceNow(b) {
  // 표면을 바꿔 보는 계산(표면 손보기의 '이 레인에서는')에서는 그 표면으로 본다
  if (state.surfaceTry?.id === b.id) return state.surfaceTry.now;
  const note = state.notes[b.id], pick = surfacePick(note?.surface);
  const base = pick === "polish" ? { grit: GRIT_POLISH, polished: true } : pick ? { grit: Number(pick), polished: false } : { grit: b.grit, polished: b.polished };
  return base.polished || base.grit === null ? base : { grit: Math.round(wornGrit(base.grit, wearGames(note, pick))), polished: false };
}
// 손질한 기록이 없어 쓰던 공으로 보고 있는 공인지(wearGames와 같은 조건)
const readAsUsed = (b) => { const note = state.notes[b.id]; return !b.polished && b.grit !== null && !note?.sandAt && !surfacePick(note?.surface); };
// 화면에 적는 지금 표면. 굴려서 매끈해진 만큼은 어림값이라 100방 단위로 말하고, 왜 그 값인지를 붙인다.
// 손질을 적지 않은 공에 '손질 뒤 몇 게임'이라고 하지 않는다: 쓰던 공으로 본 것과 기록한 게임 수를 따로 말한다
function surfaceWord(b) {
  const now = surfaceNow(b), note = state.notes[b.id], start = Number(surfacePick(note?.surface)) || b.grit, games = note?.sand ?? 0;
  if (now.polished || now.grit === null || now.grit === start) return surfaceName(now);
  return `약 ${Math.round(now.grit / 100) * 100}방(${readAsUsed(b) ? `쓰던 공 기준, 약 ${USED_GAMES}게임${games ? `에 기록한 ${games}게임을 더함` : ""}` : `손질 뒤 ${games}게임`})`;
}
// 라인 계산에 쓰는 공의 스펙: My Bag에 적은 내 무게의 자료가 그 공에 있으면 그 값(RG, Diff, 매스바이어스), 없으면 15파운드 값
function laneSpec(ball) {
  // 두 공을 견줄 때 한쪽에 내 무게 자료가 없으면 둘 다 15파운드 값으로 던진다(비교 표와 같은 규칙)
  const spec = state.only15 ? { lb: 15 } : specAt(ball);
  return spec.lb === 15 ? ball : { ...ball, rg: spec.rg, diff: spec.diff, mb: spec.mb, grab: grabOf({ ...ball, mb: spec.mbCalc ?? spec.mb }) };
}
function shotOf(plan, whole, axis) {
  const ball = whole && laneSpec(whole);
  const { grit, polished } = ball ? surfaceNow(ball) : { grit: null, polished: false }, grip = gripOf(ball) * (polished ? POLISH_DRY : 1) * (ball ? COVER_DRY[ball.cover] ?? 1 : 1);
  // 표면을 모르면 오일 위에서도 마른 데와 같은 정도로 잡는 것으로 본다
  return { speed: plan.speed * 1.05, rpm: plan.rpm, axis, rg: ball?.rg ?? 2.5, diff: ball?.diff ?? 0.045, grip, gripOil: grit === null ? grip : oilGrip(grit) * (COVER_OIL[ball.cover] ?? 1), length: plan.length };
}
// 이 레인이 계산보다 공을 더 잡는 정도(feel)는 오일 위와 마른 데에 똑같이 곱한다
const felt = (shot, feel) => ({ ...shot, grip: shot.grip * feel, gripOil: shot.gripOil * feel });

// 정한 자리와 겨냥으로 던졌을 때 공이 가는 길
// feel: 방금 맞은 걸 보고 알게 된, 이 레인이 계산보다 공을 더 잡는 정도
// shift: feel로 설명되지 않아 그대로 더해 두는, 핀에서 어긋난 보드
function simulate(plan, ball, lay, arrow, axis = rollAxis(), feel = 1, shift = 0) {
  const { pattern } = oilRows(), path = [];
  const shot = shotOf(plan, ball, axis);
  const r = rollOnLane(laneFriction(pattern, plan.length), { ...felt(shot, feel), lay, arrow }, path);
  return { physics: true, path: shift ? path.map(([ft, board]) => [ft, board + shift * (ft / 60) ** 2]) : path, gutter: Boolean(r.gutter), hit: r.board + shift, angle: r.angle, end: r.end, exit: r.exit, breakBoard: r.gutter ? 0 : Math.round(r.low), breakFt: r.lowFt, hook: r.gutter ? null : r.board + shift - (lay - (lay - arrow) * 4) };
}

// 에임이 0.6보드쯤 빗나간다고 보면 추천 라인 240가지의 가운데가 50%로, 평균 200점 볼러의 실제 스트라이크 비율(49.7%)과 맞는다
const AIM_MISS = 0.6;
const oddsAt = (plan, ball, lay, arrow, feel = 1, shift = 0) => {
  const shot = shotOf(plan, ball, rollAxis());
  return strikeOdds(laneFriction(oilRows().pattern, plan.length), { ...felt(shot, feel), lay, arrow }, AIM_MISS, shift);
};

// 라인 계산(오일, 마찰, 라인 찾기)이 바뀔 때 올린다. 저장한 라인에 '그때의 계산'(calc)을 어느 모델이 냈는지 적어 두어,
// 옛 모델의 계산과 지금 모델의 계산을 한데 섞어 셈하지 않는다(lineToUse의 평균, upgradeLines)
const MODEL_V = 2;
const lineCache = new Map();
// 내 패턴은 같은 이름으로 내용만 고칠 수 있다. 로드 전체를 키에 넣어, 고치면 다시 찾게 한다
const lineKeyOf = (pattern, shot) => JSON.stringify([isLeft(), pattern.k, pattern.f, pattern.r, shot, footGap(), walkDrift()]);
// 찾은 라인을 1보드 단위 스탠스와 에임스팟으로 바꾼다. 반올림한 자리에서 다시 던져 보고 제일 잘 맞는 것을 고르므로, 화면의 숫자와 확률이 같은 공을 말한다
function roundLine(plan, ball, line, axis, mu, shot, drift) {
  let best = null;
  // 겨냥을 1보드 단위로 맞추면 핀 앞에서는 2보드까지 어긋날 수 있어, 스탠스를 2보드까지 옮겨 보며 포켓 가운데로 들어가는 자리를 찾는다
  for (const da of [0, -1, 1]) for (const ds of [0, -1, 1, -2, 2, -0.5, 0.5, -1.5, 1.5]) {
    const arrow = line.arrow + da, stand = Math.round(standOf(line.lay, arrow, drift)) + ds, lay = layOf(stand, arrow, drift);
    if (stand < 1 || stand > 39 || arrow < 1) continue;
    const r = simulate(plan, ball, lay, arrow, axis), off = Math.abs(r.hit - POCKET);
    if (r.gutter || r.breakBoard < 2 || off > 1) continue;
    const score = strikeOdds(mu, { ...shot, lay, arrow }, AIM_MISS) - off * 0.2 - Math.abs(da) * 0.02 - Math.abs(ds) * 0.01 - (ds % 1 ? 0.15 : 0);
    if (!best || score > best.score) best = { score, stand, arrow, lay };
  }
  return best;
}

function physicsLine(plan, ball, axis = rollAxis()) {
  const { pattern, known } = oilRows();
  if (!known) return null;
  const mu = laneFriction(pattern, plan.length), shot = shotOf(plan, ball, axis);
  const key = lineKeyOf(pattern, shot);
  if (!lineCache.has(key)) {
    // 먼저 지금까지처럼 찾는다: 내 스텝으로 설 수 있고, 에임스팟이 공 놓는 곳에서 10보드 바깥까지인 라인.
    // 없으면 던질 수 있는 라인을 모두 본다(second): 일자 스텝으로 서고(공 놓을 때 디딤발만 어프로치 안이면 된다), 에임스팟은 16보드 바깥까지.
    // 드리프트로 걸으면 출발 자리가 어프로치 밖(39번 너머)이 되는 라인도 실제로는 던진다. 그런 라인에는 drift: 0을 붙여 스탠스를 일자 스텝으로 센다
    let best = null;
    for (const [drift, reach, second] of [[walkDrift(), 12, false], ...(SECOND_STAGE ? [[0, 18, true]] : [])]) {
      const found = bestLine(mu, shot, (lay, arrow) => standOf(lay, arrow, drift) <= 39, undefined, reach);
      // 고른 라인을 설 수 있는 자리로 맞추지 못하면 함께 찾아 둔 바깥쪽·안쪽 라인으로 다시 해 본다(차례로)
      const round = (x) => x && roundLine(plan, ball, x, axis, mu, shot, drift);
      // 추천으로 올린 바깥쪽·안쪽 라인은 그 버튼에서 뺀다(안 빼면 같은 라인이 두 버튼으로 나온다)
      const tries = found ? [[found, found.outside, found.inside], [found.outside, null, found.inside], [found.inside, found.outside, null]] : [];
      for (const [main, outside, inside] of tries) { const fit = round(main); if (fit) { best = { ...fit, drift, second, outside: round(outside), inside: round(inside) }; break; } }
      if (best) break;
    }
    lineCache.set(key, best);
  }
  const best = lineCache.get(key);
  if (!best) return null;
  const { lay, arrow } = best;
  // 추천 라인에서 얼마나 옮기면 되는지로 적어 둔다
  const ways = [["바깥쪽", best.outside], ["추천", best], ["안쪽", best.inside]].filter(([, x]) => x).map(([name, x]) => ({ name, stand: x.stand - best.stand, arrow: x.arrow - arrow }));
  return { ...simulate(plan, ball, lay, arrow, axis), lay, arrow, stand: best.stand, ways, ...(best.drift !== walkDrift() && { drift: best.drift }), ...(best.second && { second: true }) };
}

function lineFor(plan, ball) {
  const delta = ball ? ball.hook - plan.target : -plan.bowlerNeed;
  const { rows, known } = oilRows();
  let breakBoard = clamp(Math.round(plan.board), 3, 18);
  const totals = known ? boardTotals(rows) : null;
  const middle = known ? meanOf(totals, 18, 22) : 0;
  let wall = null;
  if (known) {
    // 바깥이 얇은 패턴일수록 31의 법칙보다 오일이 확 줄어드는 경계 가까이에서 꺾인다
    wall = 20;
    while (wall > 1 && totals[wall - 1] >= middle * 0.6) wall--;
    const steep = clamp((middle / Math.max(1, meanOf(totals, 3, 7)) - 2.5) / 7.5, 0, 1);
    breakBoard = clamp(Math.round(breakBoard + steep * (Math.min(breakBoard, wall) - breakBoard)), 3, 18);
  }
  const arrow = Math.round(breakBoard + 5 + 5 * Math.tanh(delta / 2.5));
  const lay = Math.round(arrow + ((arrow - breakBoard) * 15) / (plan.length - 15));
  const found = physicsLine(plan, ball);
  if (found) return { ...found, delta, wall };
  // 스탠스는 1보드 단위로 보여 준다(반 보드 퍼스널이면 반올림되고, 레인 끝 39에서 잘린다). 그렇게 바뀌면 공 놓는 곳도 그 스탠스에 맞춘다. 안 그러면 화면의 숫자끼리 안 맞는다
  const stand = Math.min(Math.round(standOf(lay, arrow)), 39);
  return { breakBoard, arrow, lay: standOf(lay, arrow) === stand ? lay : layOf(stand, arrow), stand, delta, wall, noPocket: known };
}

// 패턴표 아래쪽 막대그래프: 보드마다 전진과 후진에 뿌린 양의 합
function oilProfile() {
  const { pattern, known } = oilRows();
  if (!known) return "";
  const sum = (rows) => Array.from({ length: 39 }, (_, i) => rows.reduce((s, [l, r, n, m]) => s + (i + 1 >= l && i + 1 <= 40 - r ? n * m : 0), 0));
  const f = sum(pattern.f), r = sum(pattern.r);
  const top = Math.ceil(Math.max(...f.map((x, i) => x + r[i])) / 250) * 250;
  const y = (v) => 150 - (v / top) * 140;
  const bars = f.map((x, i) => `<rect class="fwd" x="${30 + i * 8}" y="${y(x)}" width="7" height="${150 - y(x)}"/><rect class="rev" x="${30 + i * 8}" y="${y(x + r[i])}" width="7" height="${y(x) - y(x + r[i])}"/>`).join("");
  const lines = [0, 0.25, 0.5, 0.75, 1].map((k) => `<line x1="28" x2="342" y1="${y(top * k)}" y2="${y(top * k)}"/>${k === 0.25 || k === 0.75 ? "" : `<text x="25" y="${y(top * k) + 4}" text-anchor="end">${top * k}</text>`}`).join("");
  const labels = [35, 30, 25, 20, 15, 10, 5].map((n) => `<text x="${33.5 + (39 - n) * 8}" y="166" text-anchor="middle">${n}</text>`).join("");
  return `<section id="oil-sec"><h2>보드별 오일량</h2><p class="note">가운데와 바깥 차이가 클수록 치기 쉬워요. 단위는 µL예요.</p><figure class="oil-profile"><svg viewBox="0 0 345 172" role="img" aria-label="보드별 오일량 막대그래프">${lines}${bars}${labels}</svg><figcaption><span class="key fwd"></span>전진 <span class="key rev"></span>후진. 아래 숫자는 오른쪽부터 센 보드예요.</figcaption></figure></section>`;
}

// 보드(왼쪽부터 0~38)와 0.5피트 칸마다 레인에 남은 오일. 라인 계산과 같은 오일이다
const FT_STEPS = 120;
const oilGrid = (pattern) => oilFilm(pattern, true);

// 같은 패턴은 한 번만 그린다(화면을 다시 그릴 때마다 오일을 새로 만들지 않는다)
const oilDrawn = new Map();
function oilCells(pattern) {
  if (!pattern?.f) return "";
  const key = JSON.stringify([pattern.f, pattern.r, pattern.length]);
  if (oilDrawn.has(key)) return oilDrawn.get(key);
  const steps = FT_STEPS;
  const grid = oilGrid(pattern);
  const max = Math.max(1, ...grid.map((col) => Math.max(...col)));
  // 칸마다 조금씩 다른 값을 그대로 그리면 사각형이 3천 개가 넘는다. 진하기를 20단계로 나눠 같은 단계끼리 묶는다
  const shade = (v) => Math.round(v / max * 20);
  let cells = "";
  grid.forEach((col, i) => {
    let s = 0;
    while (s < steps) {
      let e = s;
      while (e < steps && shade(col[e]) === shade(col[s])) e++;
      // 진하기는 오일 양에 그대로 비례한다. 얇은 오일은 옅게 그려져 바탕과 끊김 없이 이어진다(예전처럼 가장 옅은 칸을 25%부터 칠하면 가장자리에 턱이 생긴다)
      if (shade(col[s]) > 0) cells += `<rect x="${i * W}" y="${yOf(e / 2)}" width="${W}" height="${((e - s) / 2) * H}" opacity="${(shade(col[s]) / 20).toFixed(2)}"/>`;
      s = e;
    }
  });
  if (oilDrawn.size > 40) oilDrawn.clear();
  // 사각형 가장자리를 화소에 맞춘다. 안 맞추면 진하기가 바뀌는 자리마다 실금이 보인다
  oilDrawn.set(key, `<g shape-rendering="crispEdges">${cells}</g>`);
  return oilDrawn.get(key);
}

// 레인은 세로로 줄여 그리지만 핀 자리는 삼각형으로 보이게 따로 펼친다
const DECK = 66;
// 1피트를 그리는 높이. 레인 전체가 폰 한 화면에 들어오는 크기다
const FT_H = 4.5, LANE_LEN = 60 * FT_H;

const W = 4, H = FT_H, top = 22, BALL_R = 9;
const yOf = (ft) => top + (60 - ft) * H;
const xOf = (board) => (isLeft() ? (board - 0.5) * W : 156 - (board - 0.5) * W);
// 거터는 레인 양옆의 홈이다
const GUTTER = 11;
const laneGutters = () => [-GUTTER, 156].map((x) => `<rect class="lane-gutter" x="${x}" y="${top - DECK}" width="${GUTTER}" height="${LANE_LEN + DECK}"/><rect class="lane-groove" x="${x + 3}" y="${top - DECK}" width="${GUTTER - 6}" height="${LANE_LEN + DECK}"/>`).join("");
// 핀 사이는 12인치(11.28보드). row는 앞줄부터 0, i는 왼쪽부터 0
const PIN_X = (row, i) => 78 + (i * 2 - row) * 5.64 * W;
const PIN_START = [1, 2, 4, 7];
const FOUL_Y = top + LANE_LEN;
// 파울 라인 아래 보드 눈금. 5보드마다 길게 긋는다
const boardRule = () => Array.from({ length: 39 }, (_, i) => i + 1).map((n) => `<line class="lane-rule" x1="${xOf(n)}" x2="${xOf(n)}" y1="${FOUL_Y}" y2="${FOUL_Y + (n % 5 === 0 ? 6 : 3)}"/>`).join("");
// 위에서 본 볼링화 한 짝(오른발). 왼발은 좌우로 뒤집는다
// 위에서 본 오른쪽 볼링화(왼발은 좌우를 뒤집어 쓴다). 발끝이 위, 엄지 쪽이 왼쪽
const SHOE = `<path class="shoe-sole" d="M-.5-8.6C2.3-8.7 3.9-6.6 3.9-3.7C3.9-1.8 3.2-.6 3.2 1.1C3.2 2.6 3.6 3.6 3.5 5.1C3.4 7 2 7.9 0 7.9C-2 7.9-3.3 7-3.4 5.2C-3.5 3.7-2.9 2.7-2.9 1.2C-2.9-.6-3.3-1.9-3.3-4.1C-3.3-6.7-2.4-8.5-.5-8.6z"/><path class="shoe-body" d="M-.5-7.9C1.9-8 3.2-6.2 3.2-3.7C3.2-1.9 2.6-.7 2.6 1.1C2.6 2.6 2.9 3.6 2.8 5C2.7 6.5 1.6 7.2 0 7.2C-1.6 7.2-2.6 6.5-2.7 5.1C-2.8 3.7-2.3 2.7-2.3 1.2C-2.3-.6-2.6-1.9-2.6-4C-2.6-6.3-2-7.8-.5-7.9z"/><path class="shoe-toe" d="M-2.55-4.9C-1.6-5.7 2-5.7 3.1-4.7C2.9-6.7 1.8-8 -.5-7.9C-2-7.8-2.5-6.5-2.55-4.9z"/><path class="shoe-stripe" d="M2.45-3.6C2.5-2.3 2.1-1.2 2-.1"/><path class="shoe-tongue" d="M-1.1-4.3H1.5V.5C1.5 1.1 1 1.4.2 1.4C-.6 1.4-1.1 1.1-1.1.5z"/><path class="shoe-lace" d="M-1.3-3.4H1.7M-1.3-1.9H1.7M-1.25-.4H1.65"/><path class="shoe-in" d="M.1 2.1C1.3 2.1 1.9 3 1.9 4.1C1.9 5.4 1.2 6.2.1 6.2C-1 6.2-1.7 5.4-1.7 4.1C-1.7 3-1.1 2.1.1 2.1z"/>`;
// 나란히 붙인 두 발 사이에서 막대를 내밀어 서는 보드를 가리킨다
function stanceMark(stand, tag = "") {
  // 꼬리표가 붙으면 글자가 길어져 그림 밖으로 잘린다. 길어진 만큼 안쪽으로 당겨 적는다(한글 8, 나머지 4로 어림한 폭)
  const x = xOf(stand), y = FOUL_Y + 37.8, edge = 14 + Math.max(0, [...tag].reduce((n, ch) => n + (ch > "~" ? 8 : 4), 0) / 2 - 5.5);
  return `<g class="stance-mark"><path class="stance-stick" d="M${x} ${y - 8}V${FOUL_Y + 20}"/><path class="stance-tip" d="M${x - 2.4} ${FOUL_Y + 21.5}L${x} ${FOUL_Y + 17}L${x + 2.4} ${FOUL_Y + 21.5}z"/>
    <g class="shoe-left" transform="translate(${x - 4.55} ${y}) scale(-1.18 1.18)">${SHOE}</g><g class="shoe-right" transform="translate(${x + 4.55} ${y}) scale(1.18)">${SHOE}</g>
    <text x="${clamp(x, edge, 180 - edge)}" y="${y + 19.5}" text-anchor="middle">스탠스 ${stand}${tag}</text></g>`;
}
const laneBoards = () => Array.from({ length: 38 }, (_, i) => i + 1).map((n) => `<line class="lane-board${n % 5 === 0 ? " five" : ""}" x1="${156 - n * W}" x2="${156 - n * W}" y1="${top - DECK}" y2="${top + LANE_LEN}"/>`).join("") + [5, 10, 15, 20, 25, 30, 35].map((n) => `<text class="board-no" x="${xOf(n)}" y="${top + LANE_LEN + 14}" text-anchor="middle">${n}</text>`).join("") + boardRule();
const laneArrows = () => [5, 10, 15, 20, 25, 30, 35].map((board) => `<path class="lane-arrow" d="M${xOf(board) - 2.5} ${yOf(15 - Math.abs(20 - board) * 0.12) + 4} l2.5 -7 l2.5 7z"/>`).join("");
const lanePins = (standing) => [3, 2, 1, 0].flatMap((row) => Array.from({ length: row + 1 }, (_, i) => (standing && !standing.has(PIN_START[row] + i) ? "" : `<g class="lane-pin-set"><path class="lane-pin" transform="translate(${PIN_X(row, i)} ${top - row * 15})" d="M0-17c2.2 0 3 1.7 2.8 3.4C2.6-11.500 2-10.600 2.300-9.200 2.800-7.200 4.400-6.200 4.400-3.600 4.400-1.800 3.200 0 2.600 0H-2.600C-3.200 0-4.400-1.800-4.400-3.600-4.400-6.200-2.800-7.200-2.300-9.200-2-10.600-2.600-11.500-2.800-13.600-3-15.300-2.200-17 0-17z"/><path class="lane-pin-band" transform="translate(${PIN_X(row, i)} ${top - row * 15})" d="M-2.300-10.600H2.300M-2.300-9.200H2.300"/></g>`))).join("");
const ROLL_PARTS = `<path class="roll-trail" stroke-width="${(BALL_R * 1.5).toFixed(1)}"/><g class="roll-ball" hidden><circle class="roll-skin" r="${BALL_R}"/><path class="roll-streak"/><circle class="roll-mark"/><circle class="roll-hole"/><circle class="roll-hole"/><circle class="roll-hole"/></g><text class="roll-count" text-anchor="middle"></text>`;

const pathOf = (points) => `M${points.map(([ft, board]) => `${xOf(board).toFixed(1)} ${yOf(ft).toFixed(1)}`).join(" L")}`;

function laneDiagram(plan, line, ball) {
  const { rows, known, pattern } = oilRows();
  const cells = oilCells(pattern);
  const point = (ft, board) => `${xOf(board).toFixed(1)} ${yOf(ft).toFixed(1)}`;
  // 계산이 저장한 기록과 다른 라인(lineToUse의 differs)은 계산한 길을 그리므로, 점도 그 길이 꺾이는 보드에 찍는다
  const dot = line.differs && !line.tuned ? line.breakAt : line.breakBoard;
  const path = line.physics ? pathOf(line.path) : `M${point(0, line.lay)} L${point(15, line.arrow)} L${point(plan.length, line.breakBoard)} Q${point(plan.length + 6, line.breakBoard - 0.5)} ${point(60, POCKET + line.off)}`;
  return `<figure class="lane-fig">${tuneBar(line, plan, ball)}<svg class="lane-svg" data-miss="${line.breakBoard < 1 ? 99 : Math.abs(line.off)}" data-speed="${plan.speed}" data-rpm="${plan.rpm}" data-axis="${rollAxis()}" data-key="${esc(state.lane.preset)}|${plan.length}|${plan.ratio}" viewBox="${-GUTTER} ${top - DECK} ${180 + GUTTER * 2} ${LANE_LEN + 62 + DECK}" role="img" aria-label="레인을 위에서 본 오일 그림. 스탠스 ${line.stand}번 보드${walkTag(line)}, 오일은 ${plan.length}피트까지. 진할수록 오일이 많음">
    ${laneGutters()}
    <rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/>
    ${known ? `<rect class="lane-buff" x="0" y="${yOf(plan.length)}" width="156" height="${plan.length * H}"/>` : ""}
    <g class="lane-oil">${cells}</g>
    ${laneBoards()}
    ${Array.from({ length: 60 }, (_, i) => i + 1).map((ft) => { const major = ft % 5 === 0; return `${ft % 10 === 0 ? `<line class="lane-tick" x1="0" x2="156" y1="${yOf(ft)}" y2="${yOf(ft)}"/>` : ""}<line class="lane-rule" x1="${156 + GUTTER}" x2="${(major ? 162 : 159) + GUTTER}" y1="${yOf(ft)}" y2="${yOf(ft)}"/>${major ? `<text x="${165 + GUTTER}" y="${yOf(ft) + 3}">${ft}</text>` : ""}`; }).join("")}
    ${laneArrows()}${lanePins()}
    <path class="lane-path" d="${path}"/>
    ${dot < 1 ? "" : `<circle class="lane-break" cx="${xOf(dot)}" cy="${yOf(line.breakFt ?? plan.length)}" r="3.5"/>
    <text class="break-no" x="${xOf(dot)}" y="${yOf(line.breakFt ?? plan.length) - 8}" text-anchor="middle">${dot}</text>`}
    ${stanceMark(line.stand, isGuess(line) ? " (출발점)" : walkTag(line, " (", ")", true))}
    ${ROLL_PARTS}
  </svg>
  <div class="roll-row"><button type="button" class="roll-btn" data-act="roll">공 굴려 보기</button><button type="button" class="roll-btn" data-act="view3d">3D로 보기</button></div>${line.noPocket ? "" : `${line.saved ? "" : '<p class="note">첫 투구로 던져 보고, 맞은 자리를 보며 아래 치면서 맞추기에서 고치세요.</p>'}<button type="button" class="play-open" data-act="play">치면서 맞추기</button>`}${wayBar(line)}${line.noPocket ? "" : '<button type="button" class="card-open" data-act="card">이 라인 그림으로 보내기</button>'}
  <figcaption>${known ? "" : "<b>로드 표가 없어서 오일 모양은 안 그렸어요.</b>"}${tip("fig", "그림이랑 확률 보는 법", `${known ? `진할수록 오일이 많아요.${pattern.src ? ` 자료: <a href="${esc(pattern.src)}" target="_blank" rel="noopener">${esc(pattern.by)}</a>.` : ""} ` : ""}아래는 보드 번호, 오른쪽은 거리(피트), 점은 브레이크 스팟이에요. 스트라이크 확률은 USBC 핀 실험표(입사각 2~6도)에 에임스팟이 ${AIM_MISS}보드쯤 빗나가는 것을 넣은 어림값이에요. 53% 이상이면 높은 편, 47% 아래면 낮은 편이라고 적어요. 실제 기록은 200점 볼러가 50%, PBA 선수가 58%쯤이에요. 에임 여유는 에임스팟이 그만큼 빗나가도 포켓에 맞는 폭이에요.`)}</figcaption></figure>`;
}

const sameBall = (b) => `${b.brand}|${b.rg}|${b.diff}|${b.cover}|${b.coverstock}`;
// 맞는 HOOK 점수에 가까운 순서, 비슷하면 최근 공 먼저. 색만 다른 공은 하나만 남긴다
function rankBalls(balls, plan, target, n, skip) {
  const ranked = balls
    .map((b) => ({ b, step: Math.round(laneCost(b, plan, target) * 5), date: b.released || b.usbc || "" }))
    .sort((x, y) => x.step - y.step || y.date.localeCompare(x.date));
  const out = [];
  for (const { b } of ranked) {
    if (skip.has(sameBall(b))) continue;
    skip.add(sameBall(b));
    out.push(b);
    if (out.length === n) break;
  }
  return out;
}

const PICK_ASK = [
  ["use", "어떤 공이 필요하세요?", [["main", "제일 자주 쓸 공"], ["first", "처음 사는 공"], ["dry", "레인 말랐을 때"], ["control", "컨트롤용"], ["spare", "스페어"]]],
  ["oil", "자주 치는 레인은요?", [["mid", "보통이거나 몰라요"], ["low", "오일이 적어요"], ["high", "오일이 많아요"]]],
  ["move", "어떻게 꺾이면 좋겠어요?", [["any", "상관없어요"], ["smooth", "부드럽게"], ["sharp", "핀 앞에서 확"]]],
];
const PICK_LANE = { low: { length: 36, volume: 18 }, mid: { length: 40, volume: 24 }, high: { length: 44, volume: 29 } };
const PICK_COVER = { smooth: ["솔리드", "우레탄"], sharp: ["펄", "하이브리드"] };
// '부드럽게'와 '핀 앞에서 확'을 가르는 곳: 일찍 도는 공(4.5 미만)과 뒤에서 도는 공(7 초과)의 가운데
const LATE_MID = 5.75;
// 고른 모양에 드는 공인지. 어디서 도는지를 아는 공은 그것으로(문지른 펄은 부드럽게, 폴리시한 솔리드는 확), 모르는 공은 외피 종류로 가른다
const fitsMove = (b, move) => !(move in PICK_COVER) || (b.late === null ? PICK_COVER[move].includes(b.cover) : move === "smooth" ? b.late < LATE_MID : b.late >= LATE_MID);
const PICK_SHIFT = { main: 0, first: -1, dry: -1.7, control: -1.5 };
// 컨트롤용: 미드볼 가운데 우레탄이거나, 펄이 아니면서 Diff가 낮고 대칭인 공. Diff가 거의 없는 스페어용 우레탄은 뺀다
const isControl = (b) => b.hasSpec && b.tier === "미드" && (b.cover === "우레탄" ? b.diff >= 0.012 && b.diff <= 0.05 : ["솔리드", "하이브리드"].includes(b.cover) && b.diff <= 0.04 && !(b.mb >= 0.008) && b.coreType !== "비대칭");
const COVER_MOVE = { 솔리드: "일찍 잡혀서 부드럽게 꺾여요", 하이브리드: "솔리드와 펄의 중간이에요", 펄: "멀리 미끄러졌다가 핀 앞에서 꺾여요", 우레탄: "조금씩 완만하게 휘어서 다루기 쉬워요" };

const PICK_STEP = [["same", "비슷한 공"], ["more", "더 센 공"], ["less", "더 약한 공"], ["late", "더 뒤에서 도는 공"], ["early", "더 일찍 도는 공"], ["control", "컨트롤용"]];
const STEP_WORDS = { more: ["센", "HOOK이 한 단계쯤 높고 나머지 스펙은 비슷한 공이에요. 숫자는 내 공과의 HOOK 차이예요."], less: ["약한", "HOOK이 한 단계쯤 낮고 나머지 스펙은 비슷한 공이에요. 숫자는 내 공과의 HOOK 차이예요."],
  late: ["뒤에서 도는", "세기는 비슷한데 더 길게 가다 핀 앞에서 확 꺾이는 공이에요. 숫자는 스펙이 비슷한 정도예요."], early: ["일찍 도는", "세기는 비슷한데 더 일찍 돌아서 부드럽게 들어가는 공이에요. 숫자는 스펙이 비슷한 정도예요."] };
const pickMode = () => state.pick.mode ?? (bagBalls().length ? "ball" : "cond");
// 전에 고른 기준 공이 지금은 스펙이 없을 수 있다(자료를 바로잡으며 비운 공). 그때는 가방의 공이나 빈 상태로 돌아간다
const pickBase = () => {
  const saved = state.byId.get(state.pick.base);
  return saved?.hasSpec ? saved : bagBalls()[0] ?? null;
};

const controlFor = (base, pool) => pool.filter((b) => isControl(b) && b.hook <= base.hook - 0.4)
  .map((b) => ({ b, cost: Math.abs(base.hook - 1.5 - b.hook) + ({ 우레탄: 0, 솔리드: 1.2 }[b.cover] ?? 2) })).sort((x, y) => x.cost - y.cost).map((r) => r.b);

function pickFromBall() {
  const base = pickBase(), { step } = state.pick;
  if (!base) return '<p class="note">기준으로 삼을 공을 위에서 찾아 고르세요. My Bag에 담아 두면 여기에 바로 떠요.</p>';
  const pool = state.balls.filter((b) => b.status === "판매 중" && b.hasSpec && b.id !== base.id && !state.bag.has(b.id) && (b.cover === "폴리에스터") === (base.cover === "폴리에스터"));
  const list = distinct(base, step === "same" ? similarTo(base, pool) : step === "control" ? controlFor(base, pool) : stepFrom(base, pool, step), 5);
  const title = step === "same" ? `${esc(base.name)}${josa(base.ko || base.name, "과", "와")} 비슷한 공` : step === "control" ? `${esc(base.name)}${josa(base.ko || base.name, "과", "와")} 같이 쓸 컨트롤용 미드볼` : `${esc(base.name)}보다 ${STEP_WORDS[step][0]} 공`;
  const note = step === "same" ? "스펙이 가까운 순서예요." : step === "control" ? "내 공보다 약하면서 완만하게 휘는 미드볼이에요. 숫자는 내 공과의 HOOK 차이예요." : STEP_WORDS[step][1];
  const none = ["late", "early"].includes(step) && base.late === null ? "이 공은 어디서 도는지 몰라서 고를 수 없어요." : "지금 파는 공 중에는 맞는 공이 없어요.";
  return section(title, grid(list, base, !["same", "late", "early"].includes(step)) || `<p class="note">${none}</p>`, note) + '<p class="note">지금 파는 공만 나와요. ' + HOOK_SHORT + '</p>';
}

const COVER_SHAPE = { 우레탄: -1, 솔리드: -0.6, 하이브리드: 0, 펄: 0.7 };
const PICK_LEVEL = { low: 2, mid: 3, high: 4 };

// 조건에 맞는 정도를 항목별 0~1로 매겨 100점으로 합친다. 모르는 항목은 빼고 나눈다. 비중은 이 페이지가 정했다
function fitScore(b, plan, target, want, owned) {
  const like = want.use === "control" ? -0.9 : want.move === "smooth" ? -0.8 : want.move === "sharp" ? 0.8 : want.use === "first" || plan.balance > 1.2 ? -0.5 : 0;
  // 모양의 바탕: 어디서 도는지(표면·외피·RG로 본 late)를 알면 그것, 모르면 외피 종류. 거기에 코어가 셀수록 더 확 꺾이는 쪽으로 더한다
  const shape = clamp((b.late === null ? COVER_SHAPE[b.cover] ?? 0 : (b.late - LATE_MID) / 4) + (b.diff - 0.045) / 0.015 * 0.4 + ((b.mb ?? 0) >= 0.012 ? 0.2 : 0), -1, 1);
  const level = laneLevel(b.lane), years = (Date.now() - Date.parse(b.released || b.usbc || "2020-01-01")) / 31557600000;
  const gap = owned.length ? Math.min(...owned.map((o) => Math.abs(o.hook - b.hook))) : null;
  const parts = [
    ["공 세기", want.use === "control" ? 35 : 50, Math.exp(-(((b.hook - target) / 0.9) ** 2) / 2)],
    ["꺾이는 모양", want.use === "control" ? 40 : 25, b.late !== null || b.cover in COVER_SHAPE ? 1 - Math.min(1, Math.abs(shape - like) / 1.2) : 0.4],
    ["회사 권장 레인", 10, level === null ? null : clamp(1 - Math.abs(level - (PICK_LEVEL[want.oil] - (want.use === "dry" ? 1 : 0))) / 2, 0, 1)],
    ["My Bag 빈자리", 10, gap === null ? null : Math.min(1, gap / 1.2)],
    ["최근 나온 공", 5, clamp((5 - years) / 3, 0, 1)],
  ].filter(([, , v]) => v !== null);
  const total = parts.reduce((sum, [, w]) => sum + w, 0);
  return { score: Math.round(parts.reduce((sum, [, w, v]) => sum + w * v, 0) / total * 100), parts };
}

function pickResults() {
  if (pickMode() === "ball") return pickFromBall();
  const want = state.pick, plan = lanePlan({ ...PICK_LANE[want.oil], ratio: "", speed: state.profile.speed, rpm: state.profile.rpm });
  const owned = ballsOf([...state.bag]), spare = want.use === "spare";
  if (want.use === "first") plan.control = 1;
  const target = clamp(plan.target + (PICK_SHIFT[want.use] ?? 0), 1.5, 9.5);
  // 예산은 가격을 아는 공에만 걸 수 있다. 가격 자료가 아직 안 왔으면 걸지 않고, 오면 다시 추천한다
  const budget = state.shops ? Number(want.budget) || 0 : 0;
  // 예산을 골랐는데 가격 자료가 없으면(아직 안 왔거나 못 받음) 걸지 못했다고 보이는 곳에 알린다
  const noPrice = !state.shops && Number(want.budget) > 0 ? '<p class="note price-miss">가격 자료를 받지 못해 예산은 걸지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>' : "";
  const pool = state.balls.filter((b) => b.status === "판매 중" && !state.bag.has(b.id) && (!want.brand || b.brand === want.brand) && (!budget || (priceOf(b) !== null && priceOf(b) <= budget))
    && (spare ? b.cover === "폴리에스터" : b.hasSpec && b.cover !== "폴리에스터" && (want.use === "control" ? isControl(b) : fitsMove(b, want.move))));
  const fresh = pool.filter((b) => spare || !owned.some((o) => o.hasSpec && similarity(o, b) >= 95));
  const fits = new Map(spare ? [] : fresh.map((b) => [b.id, fitScore(b, plan, target, want, owned.filter((o) => o.hasSpec))]));
  const best = () => {
    const seen = new Set(), brands = new Map();
    return [...fresh].sort((x, y) => fits.get(y.id).score - fits.get(x.id).score || (y.released || y.usbc || "").localeCompare(x.released || x.usbc || "")).filter((b) => {
      const count = brands.get(b.brand) ?? 0;
      if (seen.has(sameBall(b)) || (!want.brand && count >= 2)) return false;
      seen.add(sameBall(b));
      return brands.set(b.brand, count + 1);
    }).slice(0, 6);
  };
  const list = spare ? fresh.filter((b, i) => fresh.findIndex((o) => o.brand === b.brand && o.line === b.line) === i).sort((x, y) => (y.released || y.usbc || "").localeCompare(x.released || x.usbc || "")).slice(0, 6) : best();
  if (!list.length) return `${noPrice}<p class="note">조건에 맞는 공이 없어요. ${budget ? "예산을 올리거나 " : ""}브랜드나 꺾이는 모양을 바꿔 보세요.</p>`;
  const [top, ...rest] = list, gap = top.hook - target;
  const why = spare ? ["플라스틱이라 거의 안 꺾여서, 남은 핀을 곧게 노리기 좋아요."] : [
    `HOOK ${top.hook.toFixed(1)}. 고르신 조건에 맞는 점수 ${target.toFixed(1)}${Math.abs(gap) < 0.25 ? `${josa(target.toFixed(1), "과", "와")} 거의 같아요.` : `보다 조금 ${gap > 0 ? "강해요" : "약해요"}.`}`,
    top.late === null ? `${top.cover}: ${COVER_MOVE[top.cover] ?? "외피 종류가 따로 정해지지 않은 공이에요"}.` : `${top.cover}, 공장 표면 ${top.polished ? "폴리시" : `${top.grit}방`}: ${top.late < 4.5 ? "오일에서 일찍 잡혀서 부드럽게 꺾여요" : top.late <= 7 ? "가운데쯤에서 돌기 시작해요" : "멀리 미끄러졌다가 핀 앞에서 꺾여요"}.`,
    ...(plan.balance > 1.2 ? ["구속에 비해 회전이 많으셔서 한 단계 약한 쪽으로 골랐어요."] : plan.balance < 0.85 ? ["회전에 비해 구속이 빠르셔서 한 단계 강한 쪽으로 골랐어요."] : []),
    ...(want.use === "first" ? ["처음 쓰기 쉽게 덜 꺾이고 완만하게 휘는 공을 먼저 골랐어요."] : want.use === "dry" ? ["오일이 줄어도 너무 일찍 꺾이지 않게 약한 공으로 골랐어요."] : want.use === "control" ? ["확 꺾이지 않고 완만하게 휘어서, 보낼 곳을 맞추기 쉬운 미드볼이에요. 대신 스트라이크 힘은 센 공보다 약해요."] : []),
  ];
  const skipped = pool.length - fresh.length;
  return `${noPrice}<section class="pick-top"><h2>제일 먼저 볼 공</h2>${grid([top], spare ? null : { fits })}<ul>${why.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      ${spare ? "" : `<dl class="fit">${fits.get(top.id).parts.map(([name, , v]) => `<div><dt>${name}</dt><dd><i style="width:${Math.round(v * 100)}%"></i></dd></div>`).join("")}</dl>`}
      ${top.hasSpec ? `<button type="button" class="ghost" data-pick-lane="${esc(top.label)}">이 공으로 라인 보기</button>` : '<p class="note">스펙 자료가 없는 공이라 라인 계산은 못 해요.</p>'}</section>
    ${section("이 공들도 맞아요", grid(rest, spare ? null : { fits }), spare ? "최근에 나온 순서예요." : "조건에 맞는 정도를 100점으로 매긴 순서예요.")}
    ${tip("pick-why", "사기 전에 프로샵에 한 번 물어보세요.", `지금 파는 공만 골랐어요.${budget ? ` 가격을 아는 공 가운데 ${budget / 10000}만 원 이하만 봤어요.` : ""}${owned.length ? " My Bag에 있는 공은 뺐어요." : ""}${skipped ? ` 내 볼링공과 스펙이 거의 같은 ${skipped}개도 뺐어요.` : ""}${spare ? "" : ` ${HOOK_SHORT}`} ${spare ? "" : `추천 점수 비율(${want.use === "control" ? "세기 35, 모양 40" : "세기 50, 모양 25"}, 나머지 25)도 임의로 정했어요. 회사 권장 레인을 모르는 공과 My Bag이 비어 있을 때는 그 항목을 빼고 다시 나눠요. `}`)}`;
}

// 받침이 있으면 앞의 조사. 숫자는 읽는 소리(영일이삼…)로 본다
const josa = (word, withFinal, without) => {
  const last = word.at(-1);
  return (/\d/.test(last) ? "013678".includes(last) : (last.charCodeAt(0) - 0xac00) % 28 > 0) ? withFinal : without;
};

function renderPick() {
  document.body.dataset.view = "detail";
  document.title = "볼링공 추천, Ballog";
  const mode = pickMode(), base = pickBase();
  const chips = (name, options, now) => options.map(([value, text]) => `<button type="button" class="chip" data-pick="${name}" data-value="${value}" aria-pressed="${now === value}">${esc(text)}</button>`).join("");
  const ask = ([name, title, options]) => `<div class="chip-group" data-ask="${name}"><span>${title}</span><div>${chips(name, options, state.pick[name])}</div></div>`;
  const mine = bagBalls().map((b) => [b.id, b.name]);
  if (base && !state.bag.has(base.id)) mine.unshift([base.id, base.name]);
  const brands = [...new Set(state.balls.filter((b) => b.status === "판매 중").map((b) => b.brand))].sort((a, b) => a.localeCompare(b));
  const form = mode === "ball"
    ? `<div class="chip-group"><span>기준으로 볼 공</span>${mine.length ? `<div>${chips("base", mine, base?.id)}</div>` : ""}
        <input id="pick-search" class="pick-search" type="search" placeholder="다른 제품명으로 찾기" autocomplete="off" spellcheck="false" aria-label="기준으로 볼 공 찾기"><div class="suggest" id="pick-suggest"></div></div>
      ${ask(["step", "어떤 공을 찾으세요?", PICK_STEP])}`
    : `${PICK_ASK.map(ask).join("")}
      <details class="setup pick-more" data-keep="pick"${state.open.pick ? " open" : ""}><summary><span>구속, 회전수, 브랜드, 예산</span><b>바꾸기</b></summary><div>
      <div class="profile"><label>구속 (km/h)<input data-pick-num="speed" type="number" inputmode="decimal" min="15" max="36" step="0.5" value="${esc(state.profile.speed ?? "")}" placeholder="예: 26"></label><label>회전수 (RPM)<input data-pick-num="rpm" type="number" inputmode="numeric" min="100" max="650" step="10" value="${esc(state.profile.rpm ?? "")}" placeholder="예: 300"></label><p class="note">모르면 비워 두세요. ${LANE_DEFAULT.speed}km/h, ${LANE_DEFAULT.rpm} RPM으로 볼게요.</p><div id="pick-balance">${balanceNote(state.profile.speed, state.profile.rpm)}</div></div>
      <label class="pick-brand">브랜드<select data-pick-brand><option value="">전체</option>${brands.map((b) => `<option${b === state.pick.brand ? " selected" : ""}>${esc(b)}</option>`).join("")}</select></label>
      <label class="pick-brand">예산<select data-pick-budget><option value="">상관없음</option>${[15, 20, 25, 30].map((n) => `<option value="${n * 10000}"${Number(state.pick.budget) === n * 10000 ? " selected" : ""}>${n}만 원 이하</option>`).join("")}</select></label></div></details>`;
  $("#detail").innerHTML = `
    <header class="lane-head"><h1>볼링공 추천</h1></header>
    <div class="hand pick-mode" role="group" aria-label="추천 방법">${[["ball", "내 공 기준"], ["cond", "조건으로 찾기"]].map(([value, text]) => `<button type="button" data-pick="mode" data-value="${value}" aria-pressed="${mode === value}">${text}</button>`).join("")}</div>
    <div class="pick-form">${form}</div>
    <div id="pick-out" aria-live="polite">${pickResults()}</div>`;
  if (mode === "cond") markPick();
}

function markPick() {
  // 기준 공은 저장된 값이 아니라 실제로 쓰는 공으로 표시한다(저장한 공에 스펙이 없으면 가방의 공을 대신 쓴다)
  const now = { ...state.pick, base: pickBase()?.id ?? "" };
  for (const btn of document.querySelectorAll(".pick-form [data-pick]")) if (btn.dataset.pick in now) btn.setAttribute("aria-pressed", now[btn.dataset.pick] === btn.dataset.value);
  for (const el of document.querySelectorAll('[data-ask="oil"], [data-ask="move"], .pick-more .profile')) el.hidden = state.pick.use === "spare" || (state.pick.use === "control" && el.dataset.ask === "move");
}

function setPick(change) {
  Object.assign(state.pick, change);
  localStorage.setItem(PICK_KEY, JSON.stringify(state.pick));
  if ("mode" in change || "base" in change) { renderPick(); return; }
  markPick();
  $("#pick-out").innerHTML = pickResults();
}

$("#detail").addEventListener("input", (e) => {
  const { pickNum } = e.target.dataset;
  if (pickNum) {
    state.profile[pickNum] = e.target.value;
    // 회전수를 직접 적으면 스타일로 넣은 어림값이 아니다
    if (pickNum === "rpm") { delete state.profile.guess; delete state.lane.rpmGuess; }
    if ($("#pick-balance")) $("#pick-balance").innerHTML = balanceNote(state.profile.speed, state.profile.rpm);
    state.lane[pickNum] = e.target.value || LANE_DEFAULT[pickNum];
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    setPick({});
  } else if (e.target.id === "pick-search") $("#pick-suggest").innerHTML = e.target.value.trim() ? suggestions(e.target.value, "pick-base") : "";
  else if (e.target.matches("[data-pick-brand]")) setPick({ brand: e.target.value });
  else if (e.target.matches("[data-pick-budget]")) setPick({ budget: e.target.value });
});

// 제목만 남기고 접어 둔다. 바로 가기로 오면 glideTo가 펼친다
const fold = (key, html) => html.replace(/<section([^>]*)><h2>(.*?)<\/h2>/, `<section$1><details class="fold" data-keep="${key}"${state.open[key] ? " open" : ""}><summary><h2>$2</h2></summary>`).replace(/<\/section>\s*$/, "</details></section>");

// 가방의 공마다 이 레인에서 어디 서고 어디 보는지. 누르면 그 공으로 바꾼다
// 대회 준비: 내 공을 이 패턴에서 스트라이크 확률이 높은 순서로, 공마다 라인과 함께. 공마다 여러 번 던져 보는 계산이라 펼쳤을 때만 한다
// 되돌리기는 뺀 것 하나만 원래 자리에 다시 넣는다. 목록 전체를 되돌리면 그 사이 바꾼 것이 사라진다
const putBack = (list, was, item, same = (x) => x === item) => (list.some(same) ? list : list.toSpliced(Math.min(Math.max(was.findIndex(same), 0), list.length), 0, item));

// 대회에 안 가져가는 공. 이 폰에만 남긴다
const PREP_KEY = "bowling-prep-skip";
function prepSkip() {
  if (!state.prepSkip) { try { state.prepSkip = new Set(JSON.parse(localStorage.getItem(PREP_KEY)) ?? []); } catch { state.prepSkip = new Set(); } }
  return state.prepSkip;
}

function prepBox(plan, ball) {
  const head = '<section id="prep-sec"><h2>대회 준비</h2>';
  if (!state.open.prep) return `${head}</section>`;
  const all = bagBalls(), skip = prepSkip();
  // 공이 하나뿐이면 고를 것이 없다. 전에 꺼 둔 것이 남아 있어도 그 공을 보여 준다
  const picked = all.length > 1 ? all.filter((b) => !skip.has(b.id)) : all, mine = picked.slice(0, 8);
  // 한 장에 8개까지만 계산한다. 넘게 켜면 어떤 공이 빠졌는지 알린다(안 알리면 켠 공이 말없이 사라진다)
  const over = picked.length > 8 ? `<p class="note" id="prep-over">한 번에 8개까지만 보여 드려요. ${esc(picked.slice(8).map((b) => b.name).join(", "))}는 빠졌어요. 보려면 다른 공을 꺼 주세요.</p>` : "";
  // 가방에 공이 둘 이상이면 가져갈 공만 켜 둘 수 있다
  const picker = all.length > 1 ? `<div class="prep-pick" role="group" aria-label="가져갈 공"><span class="set-title">가져갈 공</span><div class="bagpick">${all.map((b) => `<button type="button" data-prep-toggle="${b.id}" aria-pressed="${!skip.has(b.id)}">${esc(b.name)}</button>`).join("")}</div>${over}</div>` : "";
  if (all.length && !mine.length) return `${head}${picker}<p class="note">가져갈 공을 하나 이상 켜 주세요.</p></section>`;
  if (!mine.length) return `${head}<p class="note">My Bag에 공을 담으면 이 패턴에서 어떤 공부터 칠지 순서를 보여 드려요. <a href="#bag">My Bag으로</a></p></section>`;
  const rows = mine.map((b) => {
    // 지금 고른 공은 레인 그림과 같은 자리(옮겨 본 것까지)를 보여 준다
    const l = b === ball ? tuneLine(lineToUse(plan, b), plan, b) : lineToUse(plan, b);
    const odds = l.noPocket || !l.physics || l.second || (l.differs && !l.tuned) || l.gutter || !inChart(l.hit, l.angle) || unmeasured(plan) ? null : Math.round(oddsAt(plan, b, l.lay, l.arrow, l.feel, l.shift) * 100);
    return { b, l, odds };
  }).sort((x, y) => (y.odds ?? -1) - (x.odds ?? -1));
  // 확률을 계산하지 못한 패턴(로드 표가 없는 것)에서는 순서를 매기지 않는다
  const ranked = rows.some((x) => x.odds !== null);
  const pattern = allPatterns().find((p) => p.k === state.lane.preset);
  const facts = [pattern?.name ?? `${plan.length}피트 패턴`, `${plan.length}피트`, plan.volume && `${plan.volume}mL`, plan.ratio && `${plan.ratio}:1`, `${plan.speed}km/h`, rpmText(plan.rpm)].filter(Boolean).join(", ");
  return `${head}${picker}<p class="note">${esc(facts)}. ${ranked ? "스트라이크가 잘 나오는 순서예요." : !oilRows().known ? "이 패턴은 로드 표가 없어서 확률을 계산하지 못했어요. 순서 없이 공마다 라인만 보여 드려요." : (unmeasured(plan) ? `구속 ${plan.speed}km/h는 잰 자료가 없어서 확률은 적지 않았어요. 순서 없이 공마다 라인만 보여 드려요.` : SECOND_STAGE ? "확률을 어림할 수 있는 공이 없어요. 포켓 라인을 못 찾았거나, 저장해 둔 라인이 계산과 다르거나, 비슷한 라인을 재 본 자료가 없어서예요. 순서 없이 공마다 라인만 보여 드려요." : "확률을 계산할 수 있는 공이 없어요. 포켓 라인을 못 찾았거나, 저장해 둔 라인이 계산과 달라서예요. 순서 없이 공마다 라인만 보여 드려요.")} 누르면 그 공의 레인 그림으로 바뀌어요.</p>
    <ol class="prep-list">${rows.map(({ b, l, odds }, i) => `<li><button type="button" data-quick="${esc(b.label)}" aria-pressed="${b === ball}"><i>${ranked && odds !== null ? i + 1 : ""}</i>${thumb(b)}<span><strong>${esc(b.name)}</strong><small>${l.noPocket ? "이 구속과 회전수로는 포켓 라인을 못 찾았어요" : `스탠스 ${l.stand}${walkTag(l)}, 에임스팟 ${l.arrow}, 브레이크 스팟 ${l.breakBoard}${l.tuned ? " (옮긴 자리)" : ""}`}</small></span>${odds === null ? "" : `<b>${odds}%</b>`}</button></li>`).join("")}</ol>
    ${ranked ? '<p class="note">확률은 에임스팟이 조금씩 빗나가는 것까지 넣은 계산값이에요. 실제 레인은 치면서 맞추세요.</p>' : ""}</section>`;
}

function bagLines(plan, ball) {
  // 다른 화면에서 가져온 공은 줄의 맨 앞에 둔다(가방에 없는 공이어도 보이게). 줄 안에서 공을 눌러 바꿀 때는 자리를 옮기지 않는다
  const all = bagBalls(), carried = state.carried && state.byId.get(state.carried);
  const mine = (carried?.hasSpec ? [carried, ...all.filter((b) => b !== carried)] : all).slice(0, 8);
  if (!mine.length) return "";
  // 다른 공의 라인은 찾는 데 오래 걸린다(공마다 한 번, 느린 공은 두 번 찾는다). 아직 찾지 않은 공은 자리만 잡아 두고,
  // 화면을 먼저 보여 준 뒤 fillBagLines가 하나씩 채운다. 이미 찾아 둔 공과 지금 고른 공은 바로 적는다
  const { known, pattern } = oilRows(), ready = (b) => b === ball || !known || lineCache.has(lineKeyOf(pattern, shotOf(plan, b, rollAxis())));
  return `<div class="bag-lines" role="group" aria-label="내 볼링공별 라인">${mine.map((b) => `<button type="button" data-quick="${esc(b.label)}" aria-pressed="${b === ball}">${thumb(b)}<span><strong>${esc(b.name)}</strong>${ready(b) ? `<small>${bagLineText(plan, ball, b)}</small>` : `<small data-bag-wait="${b.id}">찾고 있어요</small>`}</span></button>`).join("")}</div>`;
}
// 공 줄에 적는 그 공의 라인. 지금 고른 공은 옮겨 본 자리를 보여 준다(레인 그림과 같게)
function bagLineText(plan, ball, b) {
  const l = b === ball ? tuneLine(lineToUse(plan, b), plan, b) : lineToUse(plan, b);
  return l.noPocket ? "맞는 라인 없음" : `스탠스 ${l.stand}${walkTag(l)}, 에임스팟 ${l.arrow}`;
}

// 자리만 잡아 둔 공의 라인을 화면이 그려진 뒤에 하나씩 찾아 채운다(찾은 라인은 lineCache에 남는다).
// 줄을 다시 그리지 않고 그 공의 칸에 글만 적는다: 줄을 통째로 바꾸면 옆으로 밀어 보던 자리가 처음으로 돌아간다
let bagTurn = 0;
function fillBagLines(first = true) {
  // 화면을 다시 그릴 때마다 새로 시작한다. 앞서 시작한 차례는 제 번호가 지나갔으면 그만둔다(두 차례가 함께 돌지 않게)
  const turn = ++bagTurn;
  if (!document.querySelector("#lane-out [data-bag-wait]")) return;
  const step = () => {
    const slot = turn === bagTurn && document.querySelector("#lane-out [data-bag-wait]");
    if (!slot) return;
    const id = slot.dataset.bagWait, b = state.byId.get(id), text = b ? bagLineText(lanePlan(state.lane), findBall(state.lane.ball), b) : "";
    // 공을 못 찾았으면 글은 두고 그 자리를 그만 기다린다(같은 자리가 남아 끝없이 돌지 않게)
    for (const el of document.querySelectorAll("#lane-out [data-bag-wait]")) if (el.dataset.bagWait === id) { if (b) el.textContent = text; el.removeAttribute("data-bag-wait"); }
    fillBagLines(false);
  };
  // 처음에는 화면이 두 번 그려진 뒤에 시작한다(추천 라인이 먼저 보이게). 그다음부터는 공 하나마다 쉬어 가며 화면이 멈추지 않게 한다
  if (first) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(step, 60)));
  else setTimeout(step, 40);
}

function laneResults() {
  const plan = lanePlan(state.lane);
  const candidates = state.balls.filter((b) => b.hasSpec && b.cover !== "폴리에스터" && (!state.lane.sale || b.status === "판매 중"));
  const pick = (target, n, skip) => rankBalls(candidates, plan, target, n, skip);
  const used = new Set();
  const main = pick(plan.target, 4, used);
  // 맞는 세기가 이미 가장 약한 쪽이면 더 약한 공이 모자라 센 공이 섞인다. 맞는 세기보다 약한 공만 남긴다
  const lighter = pick(Math.max(1.5, plan.target - 1.4), 3, used).filter((b) => b.hook < plan.target);
  const style = plan.balance > 1.2 ? "구속에 비해 회전이 많은 편이에요. 공이 일찍 꺾이기 쉬워 한 단계 약한 공, RG가 높은 공을 먼저 골랐어요."
    : plan.balance < 0.85 ? "회전에 비해 구속이 빠른 편이에요. 공이 밀리기 쉬워 한 단계 강한 공, RG가 낮은 공을 먼저 골랐어요."
    : "구속과 회전이 잘 맞아요.";
  const lane = plan.length <= LENGTH_SHORT ? "짧은 패턴이라 공이 일찍 꺾여요. 약한 공이 맞아요."
    : plan.length >= LENGTH_LONG ? "긴 패턴이라 공이 늦게 꺾여요. 오일에서 일찍 구르는 강한 공이 맞아요."
    : "중간 길이 패턴이에요.";
  const flat = plan.control === 1 ? " 오일 비율이 낮은 스포츠 패턴이라 완만하게 휘는 공을 먼저 골랐어요." : plan.control === 0.5 ? " 오일 비율이 중간이라 Diff가 아주 높은 공은 조금 뒤로 미뤘어요." : "";
  const ball = findBall(state.lane.ball);
  const unknown = !ball && state.lane.ball.trim() !== "";
  const line = tuneLine(lineToUse(plan, ball), plan, ball);
  // 화면에 보이는 두 숫자(공의 HOOK과 맞는 HOOK, 소수 한 자리)의 차로 적는다. 반올림 전의 값으로 적으면 7.4와 7.4인데 −0.1이 나온다
  const shownGap = ball ? (Math.round(Number(ball.hook.toFixed(1)) * 10) - Math.round(Number(plan.target.toFixed(1)) * 10)) / 10 : 0;
  const fitOnly = !ball ? "" : line.delta > 0.8 ? `이 레인에서 치기엔 센 공이에요(맞는 점수보다 HOOK ${signed(shownGap, 1)}).`
    : line.delta < -0.8 ? `이 레인에서 치기엔 약한 공이에요(맞는 점수보다 HOOK ${signed(shownGap, 1)}).`
    : `이 레인에 잘 맞는 세기예요(맞는 점수와 차이 ${signed(shownGap, 1)}).`;
  // 어디서 도는 공인지도 한마디(공장 표면 기준의 어림)
  const fit = !ball || ball.late === null ? fitOnly : `${fitOnly} ${ball.late < 4.5 ? "일찍 도는 공이에요. 오일에서 먼저 잡혀서 완만하게 들어가요" : ball.late <= 7 ? "가운데쯤에서 도는 공이에요" : "뒤에서 도는 공이에요. 길게 미끄러졌다가 핀 앞에서 꺾여요"}(공장 표면 기준).`;
  return `
    ${bagLines(plan, ball)}
    <div class="lane-view">${laneDiagram(plan, line, ball)}<div class="lane-side">
    <h2>${ball ? esc(ball.name) + "로 칠 때" : "이 패턴의 기본 라인"}</h2>
    ${ball ? "" : `<p class="note">공을 안 골라서, 보통 세기의 공(RG 2.50, Diff 0.045)으로 계산했어요.</p>`}
    ${fit ? `<p class="verdict">${fit}</p>` : `<p class="note">${unknown ? `"${esc(state.lane.ball)}"라는 공을 못 찾았어요. 이름을 다시 확인해 주세요. 지금은 기본 라인이에요.` : "위에서 공을 고르면 그 공에 맞는 라인으로 바뀌어요."}</p>`}
    <details class="tip why" data-keep="why"${state.open.why ?? matchMedia("(min-width: 901px)").matches ? " open" : ""}><summary><span>이 레인</span> <i></i></summary>
    <p class="note">${isLeft() ? "왼손" : "오른손"} 기준이에요. 보드는 ${handSide()} 거터부터 세요. ${line.saved ? "직접 저장한 라인이에요." : "계산한 값이니 쳐 보고 조금씩 옮기세요."}</p>
    <div class="meter" role="img" aria-label="맞는 HOOK 점수 10 중 ${plan.target.toFixed(1)}"><span>약한 공</span><div class="track" style="--at:${((plan.target - 1) / 9 * 100).toFixed(1)}%"><i style="inset-inline-start:${((plan.target - 1) / 9 * 100).toFixed(1)}%"></i></div><span>강한 공</span></div>
    <dl class="traits">
      <div><dt>레인</dt><dd>${lane}${flat}${plan.board >= 1 ? ` 길이로만 보면 ${plan.board}번 보드 근처에서 오일을 벗어나요(31의 법칙).` : ""}</dd></div>
      ${line.physics && !line.gutter ? `<div><dt>입사각</dt><dd>${line.angle.toFixed(1)}도로 들어가요. ${line.angle < 3 ? "작은 편이라 정확히 맞아야 스트라이크가 나요." : line.angle < 4.5 ? "무난한 각이에요." : "큰 편이라 조금 빗나가도 스트라이크가 잘 나요."} 포켓에 제대로 맞을 때는 6도에 가까울수록 좋아요.</dd></div>` : ""}${line.noPocket ? '<div><dt>주의</dt><dd>지금 구속과 회전수로는 포켓에 잘 들어가는 라인을 못 찾았어요. 더 약한 공을 쓰거나 구속을 올려 보세요.' + (isGuess(line) ? " 보이는 스탠스와 에임스팟은 어림한 출발점이고, 포켓에 맞는 라인이 아니에요." : "") + '</dd></div>' : ""}
      ${line.wall === null ? "" : `<div><dt>오일 경계</dt><dd>${line.wall > 3 ? `${handSide()} ${line.wall}번 보드예요. 그 바깥은 오일이 적어요.` : "뚜렷한 경계가 없어요. 바깥까지 오일이 고르게 깔려 있어요."}</dd></div>`}
      <div><dt>투구</dt><dd>${style}</dd></div>
    </dl></details></div></div>
    <nav class="jump" aria-label="이 화면에서 바로 가기">${LANE_JUMPS.map(([to, name]) => `<button type="button" data-go="${to}">${name}</button>`).join("")}<a href="#spare">스페어</a></nav>
    ${fold("wear", wearNote(line, ball))}
    ${fold("stance", stanceNote(line))}
    ${fold("rolls", rollCompare(plan, ball, line))}
    ${fold("prep", prepBox(plan, ball))}
    ${fold("lines", myLineBox(line, ball))}
    ${fold("oil", oilProfile())}
    ${fold("likes", patternLikes())}
    <section id="fit-sec"><h2>이 레인에 맞는 공</h2><p class="note">맞는 세기(HOOK ${plan.target.toFixed(1)})에 가까운 공부터예요. 비슷하면 최근에 나온 공이 먼저예요.</p>${grid(main, { hook: plan.target }, true) || '<p class="note">조건에 맞는 공이 없어요.</p>'}</section>
    ${section("레인이 마르면 바꿀 공", grid(lighter, { hook: plan.target }, true), "한 단계 약한 공이에요.")}
    ${laneMath(plan, line.calc, ball, line)}
    <button type="button" class="line-bar" data-act="to-line" aria-label="추천 라인 그림으로 가기"><span>스탠스${walkTag(line, "(", ")", true)}<b>${line.stand}</b></span><span>에임스팟<b>${line.arrow}</b></span><span>브레이크 스팟<b>${line.breakBoard}</b></span>${line.physics && !line.gutter ? `<span>입사각<b>${line.angle.toFixed(1)}°</b></span>` : `<span>공 세기<b>${plan.target.toFixed(1)}</b></span>`}</button>`;
}

const allPatterns = () => [...state.presets, ...state.patterns.mine];
const isListed = (p) => !state.patterns.hidden.includes(p.k) && (p.listed || p.mine || state.patterns.added.includes(p.k));
const savePatterns = () => localStorage.setItem(PATTERN_KEY, JSON.stringify(state.patterns));

// USBC의 구분: 오일 비율 4:1까지 스포츠, 8:1까지 챌린지, 그 위는 하우스
const ratioKind = (p) => (!p.ratio ? "" : p.ratio <= 4 ? "스포츠 패턴" : p.ratio <= 8 ? "챌린지 패턴" : "하우스형");
const kindOf = (p) => p.kind || ratioKind(p);
// 길이 구분. 36피트까지 짧고 42피트부터 길다(USBC 안내의 세 묶음과 같다)
const LENGTH_SHORT = 36, LENGTH_LONG = 42;
const patternClass = (p) => `${p.length <= LENGTH_SHORT ? "짧은" : p.length >= LENGTH_LONG ? "긴" : "중간 길이"} ${ratioKind(p) || "패턴"}`;
// 윗줄에 적으면 폰에서 한 줄이 늘어 레인 그림이 밀린다. 그래서 접힌 칸의 제목에 적는다(접혀 있어도 보인다)
// 얼마나 다른 패턴인지. 앱의 60개가 퍼진 정도(길이 2.8피트, 오일 2.0mL, 비율은 1.6배)를 1로 센다. 비율은 곱으로 견준다(2와 4의 차이는 4와 8의 차이와 같다)
const patternGap = (a, b) => Math.hypot((a.length - b.length) / 2.8, (a.volume - b.volume) / 2, Math.log2(a.ratio / b.ratio) / Math.log2(1.6));
function patternLikes() {
  const p = oilRows().pattern ?? state.lane, gap = (diff, unit, digits, more, less) => (Math.abs(diff) < 0.5 / 10 ** digits ? "같음" : `${Math.abs(diff).toFixed(digits)}${unit} ${diff > 0 ? more : less}`);
  const near = !(p.volume && p.ratio) ? [] : allPatterns().filter((o) => o.k !== p.k && o.volume && o.ratio).map((o) => ({ o, d: patternGap(p, o) })).filter((x) => x.d < 1).sort((x, y) => x.d - y.d).slice(0, 3);
  const rows = near.map(({ o }) => `<li><button type="button" data-preset="${esc(o.k)}"><strong>${esc(o.name)}</strong><span>길이 ${gap(o.length - p.length, "피트", 0, "김", "짧음")}, 오일 ${gap(o.volume - p.volume, "mL", 1, "많음", "적음")}, 비율 ${o.ratio}:1</span></button></li>`).join("");
  const none = p.volume && p.ratio ? "비슷한 패턴이 앱에 없어요." : "오일량과 비율을 알아야 비슷한 패턴을 찾아요.";
  return `<section id="like-sec"><h2>패턴 종류: ${patternClass(p)}</h2>${tip("pattern-class", "USBC 기준으로 나눴어요.", `가운데와 바깥의 오일 비율이 4:1까지면 스포츠, 8:1까지면 챌린지, 그보다 크면 하우스형이에요. 비율이 낮을수록 어려워요. 길이는 ${LENGTH_SHORT}피트까지 짧은 패턴, ${LENGTH_LONG}피트부터 긴 패턴으로 봐요. 비슷한 패턴은 길이, 오일량, 비율로 찾아요. 오일을 놓은 모양까지 같다는 뜻은 아니에요.`)}<h3>비슷한 패턴</h3>${rows ? `<ul class="my-lines">${rows}</ul>` : `<p class="note">${none}</p>`}</section>`;
}
const levelOf = (p) => p.level || (!p.ratio ? "" : p.ratio <= 4 ? "어려움" : p.ratio <= 8 ? "중간" : "쉬움");
const patternFacts = (p) => [`${p.length}피트`, p.volume && `${p.volume}mL`, p.ratio && `${p.ratio}:1`].filter(Boolean).join(", ");

function patternFinder() {
  const words = state.patternQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = allPatterns().filter((p) => !p.mine && words.every((w) => `${p.name} ${p.alias || ""} ${p.group} ${p.length} ${p.length}피트`.toLowerCase().includes(w)));
  const groups = [...new Set(state.presets.map((p) => p.group))];
  return groups.map((g) => {
    const rows = hits.filter((p) => p.group === g);
    return rows.length ? `<details class="finder-group"${words.length || g === "국내 대회" ? " open" : ""}><summary>${esc(g)} <i>${rows.length}</i></summary>${rows.map((p) => `<button type="button" class="finder-row" data-pattern-add="${esc(p.k)}"><span><strong>${esc(p.name)}</strong><small>${esc([patternFacts(p), levelOf(p)].filter(Boolean).join(", "))}</small></span><b>${isListed(p) ? "있음" : "추가"}</b></button>`).join("")}</details>` : "";
  }).join("") || '<p class="note">찾는 패턴이 없어요. "내 패턴 직접 넣기"로 만들 수 있어요.</p>';
}

const MAKE_WAYS = [["photo", "사진"], ["rows", "한 줄씩"], ["file", "파일"], ["paste", "붙여 넣기"], ["simple", "길이만"]];
const ROW_FIELDS = [["l", "왼쪽 시작 보드", 1, 39, 1], ["r", "오른쪽 끝 보드", 1, 39, 1], ["n", "로드 수", 1, 20, 1], ["s", "기계 속도", 10, 30, 4], ["m", "보드당 오일량 (µL)", 5, 100, 1], ["z", "끝 거리 (피트)", 0, 60, 0.1]];
// 줄마다 끝 거리. 적어 둔 값이 없으면 계산한 값이다
function draftEnds(dir) {
  return state.draft[dir].map((x, i) => draftPattern({ ...state.draft, [dir]: state.draft[dir].slice(0, i + 1) })[dir].at(-1)?.[6] ?? "");
}
const TOP_FIELDS = { length: ["패턴 길이 (피트)", 30, 55, 1], drop: ["후진 시작 (피트)", 10, 55, 1], volume: ["총 오일량 (mL)", 10, 40, 0.1], ratio: ["비율 (:1)", 1, 50, 0.1] };

function draftResult() {
  const p = draftPattern(state.draft);
  const t = oilTotals(p);
  return `<svg viewBox="0 ${top} 156 ${LANE_LEN}" role="img" aria-label="지금 넣은 값으로 그린 오일 모양"><rect class="lane-wood" y="${top}" width="156" height="${LANE_LEN}"/><g class="lane-oil">${oilCells(p)}</g><line class="lane-end" x1="0" x2="156" y1="${yOf(p.length)}" y2="${yOf(p.length)}"/></svg>
    <dl><div><dt>총 오일량</dt><dd>${t.volume}mL</dd></div><div><dt>비율</dt><dd>${t.ratio ? `${t.ratio}:1` : "-"}</dd></div><div><dt>전진 오일</dt><dd>${(p.f.at(-1)?.[6] ?? 0).toFixed(1)}피트까지</dd></div><div><dt>후진 오일</dt><dd>${p.r.length ? `${p.r[0][5].toFixed(1)} → ${p.r.at(-1)[6].toFixed(1)}피트` : "-"}</dd></div></dl>`;
}

function stepper(path, label, value, min, max, step) {
  return `<div class="step"><label for="d-${path}">${label}</label><button type="button" data-step="${path}" data-by="-${step}" aria-label="${label} 줄이기">−</button><input id="d-${path}" type="number" inputmode="decimal" min="${min}" max="${max}" step="any" data-draft="${path}" value="${esc(value)}"><button type="button" data-step="${path}" data-by="${step}" aria-label="${label} 늘리기">+</button></div>`;
}
const topStep = (key) => stepper(key, TOP_FIELDS[key][0], state.draft[key], ...TOP_FIELDS[key].slice(1));

function draftRows(dir, title) {
  const ends = draftEnds(dir);
  const rows = state.draft[dir].map((x, i) => {
    const id = `${dir}.${i}`;
    const open = state.draft.open === id;
    return `<div class="load${open ? " open" : ""}"><button type="button" class="load-head" data-draft-open="${id}" aria-expanded="${open}"><b>${i + 1}</b> ${x.l}L–${x.r}R <span>${x.n}로드, 속도 ${x.s}, ${x.m}µL</span>${x.check ? "<em>확인</em>" : ""}</button>${open ? `<div class="load-body">${ROW_FIELDS.map(([k, label, ...lim]) => stepper(`${id}.${k}`, label, k === "z" ? (endGiven(x) ? x.z : ends[i]) : x[k], ...lim)).join("")}<p class="note">끝 거리는 로드 수와 속도로 계산한 값이에요. 표와 다르면 표의 값으로 고치세요.</p><button type="button" class="ghost danger" data-draft-del="${id}">이 줄 지우기</button></div>` : ""}</div>`;
  }).join("");
  return `<section class="loads"><h3>${title}</h3>${rows}<button type="button" class="ghost" data-draft-add="${dir}">+ ${title} 줄 추가</button></section>`;
}

// 사진에서 읽은 뒤: 표의 총량과 계산값을 나란히 보여 주고, 헷갈린 줄을 알려 준다
function photoCheck() {
  const { photo } = state.draft;
  if (!photo) return "";
  const { volume } = oilTotals(draftPattern(state.draft));
  const left = [...state.draft.f, ...state.draft.r].filter((x) => x.check).length;
  const same = photo.volume && Math.abs(photo.volume - volume) < 0.06;
  const total = !photo.volume ? `계산한 총 오일량은 <b>${volume}mL</b>예요. 표에 적힌 값과 같은지 봐 주세요.` : same && photo.swapped ? "<b>총 오일량이 안 맞아서 한 줄을 바꿔 읽었어요.</b> 모든 줄을 사진과 비교해 주세요." : same ? `총 오일량이 표와 같아요(<b>${volume}mL</b>).` : `<b>표는 ${photo.volume}mL인데 계산은 ${volume}mL예요.</b> 잘못 읽은 줄이 있어요.`;
  return `<div class="photo-check${same && !photo.swapped ? " good" : ""}" id="photo-check"><p>${total} ${left && !photo.swapped ? `<b>"확인"이 붙은 ${left}줄</b>을 사진과 비교해 주세요.` : ""}</p>${photo.url ? `<details><summary>사진 보기</summary><img src="${photo.url}" alt="올린 패턴표"></details>` : ""}</div>`;
}

// 필요할 때만 받는 프로그램 파일. 광고 차단 앱이 주소로 불러오는 것을 막으면, 내용을 읽어 와 화면에 넣어 실행한다
function loadModule(path, names) {
  return import(new URL(path, document.baseURI).href).catch(async () => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(String(res.status));
    const key = `m${Date.now()}`;
    const done = new Promise((yes, no) => { (window.ballogMods ??= {})[key] = yes; setTimeout(() => no(new Error("실행 안 됨")), 8000); });
    const tag = document.createElement("script");
    tag.type = "module";
    tag.textContent = `${(await res.text()).replace(/^export\s+/gm, "")}\nwindow.ballogMods.${key}({ ${names.join(", ")} });`;
    document.head.append(tag);
    return done;
  });
}

async function readPhoto(file) {
  const say = (text) => { if ($("#photo-step")) $("#photo-step").textContent = text; };
  try {
    const { readPatternPhoto } = await loadModule("photo.js?v=20261231z344", ["readPatternPhoto"]);
    const { header, f, r, readable, swapped } = await readPatternPhoto(file, say);
    if (!readable) {
      say("");
      if ($("#maker").open) $("#photo-alert").showModal();
      return;
    }
    const length = header.length ?? 43;
    Object.assign(state.draft, { f, r, length, drop: header.drop ?? length - 5, way: "rows", open: "", photo: { url: URL.createObjectURL(file), volume: header.volume, swapped, guessed: [!header.length && "패턴 길이", !header.drop && "후진 시작"].filter(Boolean) } });
    $("#maker").innerHTML = makerBody();
    $("#maker").scrollTop = 0;
    if (state.draft.photo.guessed.length) $("#np-error").textContent = `사진에서 못 읽은 값이 있어요: ${state.draft.photo.guessed.join(", ")}. 표를 보고 맞춰 주세요.`;
  } catch {
    say(navigator.onLine ? "사진을 읽지 못했어요. 광고 차단 앱을 쓰면 글자 읽는 프로그램이 막힐 수 있어요. 이 사이트에서 차단을 끄고 다시 해 보세요." : "인터넷 연결이 끊겨 있어요. 연결한 뒤 다시 해 보세요.");
  }
}

function makerBody() {
  const d = state.draft;
  const way = {
    photo: () => '<p class="photo-rule"><b>화질이 높은 사진만 돼요.</b> 표의 작은 숫자까지 또렷하게 보여야 해요. 흐리거나 작은 사진은 읽지 못해요.</p><p class="note">사진은 어디에도 보내지 않고 이 기기 안에서만 읽어요.</p><label class="photo-pick">패턴표 사진 고르기<input id="np-photo" type="file" accept="image/*"></label><p id="photo-step" class="note" aria-live="polite"></p>',
    rows: () => `${photoCheck()}<p class="note">패턴표를 보고 그대로 맞추세요. 2L–2R이면 왼쪽 2, 오른쪽 2예요. 거리는 로드와 속도로 자동 계산돼요.</p>${topStep("length")}${topStep("drop")}${draftRows("f", "전진")}${draftRows("r", "후진")}<div class="draft-result" id="draft-result">${draftResult()}</div>`,
    file: () => '<p class="note">대한볼링협회나 프로볼링협회 게시판에서 받은 txt 파일을 그대로 올리면 돼요.</p><input id="np-file" type="file" accept=".txt,text/plain" aria-label="정비 기계 파일">',
    paste: () => '<p class="note">Kegel, CarryDown, Pinlocity의 전진·후진 표를 복사해 넣으세요. 표 위의 패턴 길이(Oil Pattern Distance 43)도 같이 넣으세요. 없으면 오일이 가장 멀리 간 곳을 길이로 봐요.</p><textarea id="np-loads" rows="9" spellcheck="false" aria-label="로드 표" placeholder="2L 2R 4 50 18 0 → 8\n7L 7R 3 50 18 8 → 15"></textarea>',
    simple: () => `<p class="note">로드 표가 없을 때만 쓰세요. 추천은 나오지만 오일 모양은 안 그려져요.</p>${topStep("length")}${topStep("volume")}${topStep("ratio")}`,
  }[d.way]();
  return `<div class="maker-top"><h2>${d.editing ? "내 패턴 고치기" : "내 패턴 만들기"}</h2><button type="button" data-act="maker-close" aria-label="닫기">×</button></div>
    <label class="maker-name">패턴 이름<input id="np-name" type="text" maxlength="40" autocomplete="off" value="${esc(d.name)}" placeholder="예: 우리 볼링장 하우스"></label>
    <div class="seg" role="group" aria-label="넣는 방법">${MAKE_WAYS.map(([k, label]) => `<button type="button" data-way="${k}" aria-pressed="${d.way === k}">${label}</button>`).join("")}</div>
    ${way}<div class="maker-foot"><p id="np-error" role="alert"></p>${["file", "photo"].includes(d.way) ? "" : '<button type="button" class="primary" data-act="maker-save">저장하고 이 패턴 쓰기</button>'}</div>`;
}

// 만들기 창은 줄이 끊김 없이 이어진다고 보고 거리를 계산한다. 파일이나 붙여 넣기로 넣은 패턴 가운데 줄 사이에 빈 구간이 있는 것은 고치면 그 구간이 사라지므로 고치기에서 뺀다
const editable = (p) => p.mine && p.f && [...p.f, ...p.r].every((x) => x[4] > 0)
  && p.f.every((x, i) => x[5] === (i ? p.f[i - 1][6] : 0)) && p.r.every((x, i) => !i || x[5] === p.r[i - 1][6]);

// 저장한 내 패턴을 만들기 창으로 다시 연다. 계산과 다른 끝 거리(직접 적었던 값)만 z로 남긴다
function editMine(k) {
  const p = state.patterns.mine.find((x) => x.k === k);
  if (!p || !editable(p)) return;
  const rows = (list) => list.map(([l, r, n, m, s]) => ({ l, r, n, m, s }));
  const d = { name: p.name, way: "rows", open: "", length: p.length, drop: p.r[0]?.[5] ?? p.length - 5, volume: "", ratio: "", f: rows(p.f), r: rows(p.r), editing: k };
  for (const dir of ["f", "r"]) p[dir].forEach((saved, i) => { const now = draftPattern(d)[dir][i]; if (now && now[6] !== saved[6]) d[dir][i].z = saved[6]; });
  state.draft = d;
  state.patternMode = "";
  openMaker();
}

function openMaker() {
  state.draft ??= { name: "", way: "photo", open: "f.0", length: 43, drop: 35, volume: "", ratio: "", f: [{ ...NEW_ROW }], r: [{ ...NEW_ROW, l: 10, r: 10 }] };
  $("#maker").innerHTML = makerBody();
  $("#maker").showModal();
}

function setDraft(path, value) {
  const [dir, i, key] = path.split(".");
  if (key) {
    const row = state.draft[dir][Number(i)];
    Object.assign(row, { [key]: value, check: false });
    // 로드 수나 속도를 바꾸면 적어 둔 끝 거리는 맞지 않으니 버리고 다시 계산한다
    if (key === "n" || key === "s") delete row.z;
  } else {
    state.draft[dir] = value;
    const { photo } = state.draft;
    if (photo) photo.guessed = photo.guessed.filter((name) => name !== { length: "패턴 길이", drop: "후진 시작" }[dir]);
  }
  // 열려 있는 줄의 끝 거리 칸: 직접 적은 값이 아니면 지금 계산한 값으로 맞춘다(후진 시작이나 앞 줄을 바꿨을 때도)
  const [openDir, openAt] = (state.draft.open || "").split("."), endBox = openDir && document.getElementById(`d-${openDir}.${openAt}.z`);
  if (endBox && key !== "z" && !endGiven(state.draft[openDir][Number(openAt)])) endBox.value = draftEnds(openDir)[Number(openAt)];
  if ($("#draft-result")) $("#draft-result").innerHTML = draftResult();
  if ($("#photo-check")) $("#photo-check > p").innerHTML = photoCheck().match(/<p>(.*?)<\/p>/s)[1];
  if (key) $(`[data-draft-open="${dir}.${i}"]`).innerHTML = (({ l, r, n, s, m }) => `<b>${Number(i) + 1}</b> ${l}L–${r}R <span>${n}로드, 속도 ${s}, ${m}µL</span>`)(state.draft[dir][Number(i)]);
}

function onMakerClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  const d = state.draft;
  const { step, by, way, draftOpen, draftAdd, draftDel, act } = t.dataset;
  if (step) {
    const input = $(`[data-draft="${step}"]`);
    const next = Math.round((Number(input.value || input.min) + Number(by)) * 10) / 10;
    input.value = clamp(next, Number(input.min), Number(input.max));
    setDraft(step, Number(input.value));
    return;
  }
  if (act === "maker-close") { $("#maker").close(); return; }
  if (act === "maker-save") {
    if (d.way === "rows" && d.photo?.guessed.length) {
      const values = d.photo.guessed.map((name) => `${name} ${name === "패턴 길이" ? d.length : d.drop}피트`);
      $("#np-error").textContent = `${values.join(", ")}: 사진에서 못 읽어 임시로 넣은 값이에요. 표와 같으면 한 번 더 눌러 저장하세요.`;
      d.photo.guessed = [];
      return;
    }
    if (d.way === "rows") saveMine(draftPattern(d));
    else if (d.way === "paste") saveMine(parseLoads($("#np-loads").value));
    else saveMine({ length: d.length, volume: d.volume, ratio: d.ratio });
    return;
  }
  if (way) d.way = way;
  else if (draftOpen) {
    const [dir, i] = draftOpen.split(".");
    if (d.open === draftOpen) d[dir][Number(i)].check = false;
    d.open = d.open === draftOpen ? "" : draftOpen;
  }
  else if (draftAdd) {
    // 새 줄은 앞 줄의 보드와 속도만 물려받는다. 앞 줄에 적어 둔 끝 거리까지 가져오면 길이가 0인 줄이 된다
    const { z, check, ...last } = d[draftAdd].at(-1) ?? NEW_ROW;
    d[draftAdd].push(last);
    d.open = `${draftAdd}.${d[draftAdd].length - 1}`;
  } else if (draftDel) {
    const [dir, i] = draftDel.split(".");
    d[dir].splice(Number(i), 1);
    d.open = "";
  }
  const y = $("#maker").scrollTop;
  $("#maker").innerHTML = makerBody();
  $("#maker").scrollTop = y;
}

function onMakerInput({ target: el }) {
  if (el.id === "np-name") state.draft.name = el.value;
  else if (el.id === "np-photo") { if (el.files[0]) readPhoto(el.files[0]); }
  else if (el.id === "np-file") el.files[0]?.text().then((text) => saveMine(parseMachineFile(text)));
  else if (el.dataset.draft) setDraft(el.dataset.draft, el.value === "" ? "" : Number(el.value));
}

function currentPattern() {
  const v = state.lane;
  const p = allPatterns().find((x) => x.k === v.preset);
  const facts = [`${v.length}피트`, v.volume && `${v.volume}mL`, v.ratio && `${v.ratio}:1`, levelOf(p ?? v)].filter(Boolean);
  return `<button type="button" class="picked" data-act="patterns-open" aria-live="polite"><span>지금 고른 패턴</span><strong>${esc(p?.name ?? "직접 넣은 값")}</strong><small>${facts.map(esc).join(" · ")}</small><b class="picked-go">바꾸기</b></button>`;
}

function patternBox() {
  const v = state.lane;
  const mode = state.patternMode;
  const detailed = state.patterns.detail;
  const listed = allPatterns().filter(isListed);
  const canEdit = editable;
  const item = (p) => mode === "edit" && canEdit(p)
    ? `<button type="button" class="pattern-chip" data-pattern-edit="${esc(p.k)}">${esc(p.name)} <b aria-hidden="true">고치기</b></button>`
    : mode === "delete"
    ? `<button type="button" class="pattern-chip" data-pattern-remove="${esc(p.k)}" aria-label="${esc(p.name)} 삭제">${esc(p.name)} <b aria-hidden="true">×</b></button>`
    : detailed
      ? `<button type="button" class="pattern" data-preset="${esc(p.k)}" aria-pressed="${v.preset === p.k}"><strong>${esc(p.name)}</strong><span>${esc(kindOf(p))}</span><span class="pattern-foot"><b>${p.length}피트</b><i>${esc([levelOf(p), p.volume && `${p.volume}mL`, p.ratio && `${p.ratio}:1`].filter(Boolean).join(", "))}</i></span></button>`
      : `<button type="button" class="pattern-chip pattern-pick" data-preset="${esc(p.k)}" aria-pressed="${v.preset === p.k}">${esc(p.name)} <i>${p.length}피트</i></button>`;
  const tool = (name, label) => `<button type="button" data-pattern-mode="${name}" aria-pressed="${mode === name}">${mode === name ? "완료" : label}</button>`;
  const find = mode !== "add" ? "" : `<div class="pattern-add"><input id="pattern-q" type="search" value="${esc(state.patternQuery)}" placeholder="대회나 패턴 이름, 피트 (예: 스톰컵, 울프, 41)" autocomplete="off" spellcheck="false" aria-label="패턴 찾기"><div id="pattern-finder">${patternFinder()}</div>
      <p class="note">목록에 없으면 "내 패턴 직접 넣기"로 만드세요.</p></div>`;
  const group = (list) => `<div class="${detailed && mode !== "delete" ? "patterns" : "pattern-chips"}">${list.map(item).join("")}</div>`;
  const mine = listed.filter((p) => p.mine), rest = listed.filter((p) => !p.mine);
  const chips = !listed.length ? '<p class="note">목록이 비었어요. 추가를 눌러 넣어 주세요.</p>'
    : `${mine.length ? `<p class="set-title">내 패턴</p>${group(mine)}` : ""}${rest.length ? `<p class="set-title">다른 패턴</p>${group(rest)}` : ""}`;
  return `${currentPattern()}<details class="pattern-more" data-keep="patterns"${state.open.patterns ? " open" : ""}><summary>내 패턴, 목록</summary><button type="button" class="make-open" data-act="maker-open">내 패턴 직접 넣기</button>${chips}
    <div class="pattern-tools"><div class="seg" role="group" aria-label="보기 방식"><button type="button" data-pattern-view="simple" aria-pressed="${!detailed}">간단히</button><button type="button" data-pattern-view="detail" aria-pressed="${detailed}">자세히</button></div>${tool("add", "추가")}${listed.some(canEdit) ? tool("edit", "고치기") : ""}${tool("delete", "삭제")}</div>
    ${find}
    <p class="note">${mode === "delete" ? "위 목록에서 누르면 빠져요. 직접 만든 패턴은 완전히 지워져요." : "내 목록은 이 브라우저에만 저장돼요."}</p></details>`;
}

function saveMine(p) {
  // 파일 읽기가 끝나며 저절로 불리는 경우처럼 누름을 거치지 않는 저장도, 다른 탭이 기록을 바꾼 뒤라면 하지 않고 먼저 새로 읽는다
  if (staleRecords) { reread(true); return; }
  const name = state.draft.name.trim();
  const fail = !p ? "읽을 수 있는 로드가 없어요. 파일이나 표를 다시 확인해 주세요." : p.skipped ? `표에서 ${p.skipped}줄을 읽지 못했어요. 보드 번호가 1 이상의 정수인지, 거리가 "0 → 8"처럼 적혀 있는지 보고 그 줄을 고치거나 빼 주세요.` : !name ? "패턴 이름을 적어 주세요." : !(p.length >= 30 && p.length <= 55) ? (["paste", "file"].includes(state.draft.way) ? `표에서 읽은 패턴 길이가 ${p.length}피트예요. 30~55피트여야 해요. 표 위에 "Distance 43"처럼 패턴 길이를 한 줄 적어 주세요.` : "패턴 길이는 30~55피트로 적어 주세요.") : p.f && !p.f.length && !p.r.length ? "로드를 한 줄 이상 넣어 주세요." : p.f && [...p.f, ...p.r].some((x) => Math.max(x[5], x[6]) > p.length) ? "오일이 패턴 길이보다 멀리 가요. 로드 수나 속도, 후진 시작을 확인해 주세요." : "";
  // 파일로 넣는 칸에는 저장 버튼이 없다. 같은 파일을 다시 고를 수 있게 비워 둔다
  if (fail) { $("#np-error").textContent = $("#np-file") ? `${fail} 그다음 파일을 다시 골라 주세요.` : fail; if ($("#np-file")) $("#np-file").value = ""; return; }
  // 고치던 패턴이면 같은 자리에 덮어쓴다
  const old = state.patterns.mine.findIndex((x) => x.k === state.draft.editing), k = old < 0 ? `my-${Date.now()}` : state.draft.editing;
  const made = { k, name, kind: "내 패턴", ...p, ...(p.f && oilTotals(p)), mine: true };
  if (old < 0) state.patterns.mine.push(made); else state.patterns.mine[old] = made;
  savePatterns();
  state.patternMode = "";
  state.draft = null;
  // 패턴 내용이 바뀌었으니, 옛 패턴에서 손으로 맞춘 보정(두껍게·얇게, 옮긴 자리)은 버린다
  state.tune = null;
  $("#maker").close();
  applyPreset(k);
}

function onPatternClick(t) {
  const { patternView, patternMode, patternAdd, patternRemove, act } = t.dataset;
  const p = state.patterns;
  if (t.dataset.patternEdit) { editMine(t.dataset.patternEdit); return; }
  if (act === "maker-open") { if (state.draft?.editing) state.draft = null; openMaker(); return; }
  if (patternView) p.detail = patternView === "detail";
  else if (patternMode) state.patternMode = state.patternMode === patternMode ? "" : patternMode;
  else if (patternAdd) {
    p.hidden = p.hidden.filter((k) => k !== patternAdd);
    if (!p.added.includes(patternAdd)) p.added.push(patternAdd);
    savePatterns();
    applyPreset(patternAdd);
    return;
  } else if (patternRemove) {
    const before = structuredClone(p), preset = state.lane.preset, mark = {}, { name } = allPatterns().find((x) => x.k === patternRemove);
    toast(`${name} 패턴을 뺐어요`, () => {
      // 지운 항목 하나만 되살린다. 목록 전체를 되돌리면 그 사이 새로 저장한 내 패턴이 사라진다
      const now = state.patterns, was = before.mine.find((m) => m.k === patternRemove);
      if (was && !now.mine.some((m) => m.k === patternRemove)) now.mine.splice(Math.min(before.mine.indexOf(was), now.mine.length), 0, was);
      now.hidden = now.hidden.filter((k) => k !== patternRemove);
      if (before.added.includes(patternRemove) && !now.added.includes(patternRemove)) now.added.push(patternRemove);
      // 지운 패턴을 고르고 있었고 그 뒤 다른 패턴을 고르지 않았을 때만 다시 고른다. 길이·오일량·비율도 그 패턴의 값으로 맞춘다
      if (preset === patternRemove && state.unpicked === mark) setPattern(preset);
      savePatterns();
      localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
      if ($("#pattern-box")) { $("#pattern-box").innerHTML = patternBox(); refreshLane(); }
      // 다른 화면(My Bag의 내 패턴)에서 되돌렸으면 그 화면을 다시 그린다
      else render();
    });
    if (p.mine.some((m) => m.k === patternRemove)) p.mine = p.mine.filter((m) => m.k !== patternRemove);
    else p.hidden.push(patternRemove);
    p.added = p.added.filter((k) => k !== patternRemove);
    if (state.lane.preset === patternRemove) state.lane.preset = "custom";
    // 지운 뒤 다른 패턴이나 저장한 라인을 고르면 이 표시가 지워진다. 되돌리기는 표시가 남아 있을 때만 지운 패턴을 다시 고른다
    state.unpicked = mark;
  }
  savePatterns();
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  $("#pattern-box").innerHTML = patternBox();
  // 고르고 있던 패턴을 지웠으면 아래 그림과 확률도 지금 값으로 다시 그린다
  refreshLane();
}

function onPatternInput(el) {
  if (el.id !== "pattern-q") return false;
  state.patternQuery = el.value;
  $("#pattern-finder").innerHTML = patternFinder();
  return true;
}

const LANE_JUMPS = [[".lane-view", "레인"], ["#wear-sec", "게임 뒤"], [".stance", "스탠스"], ["#roll-sec", "롤 비교"], ["#prep-sec", "대회 준비"], [".my-line", "내 라인"], ["#fit-sec", "맞는 공"], ["#oil-sec", "오일량"], ["#like-sec", "비슷한 패턴"], [".method", "계산"]];
const setupText = () => esc([`${state.lane.speed}km/h`, rpmText(), isLeft() ? "왼손" : "오른손", ROLLS.find(([deg]) => deg === rollAxis())?.[1] ?? "중간", findBall(state.lane.ball)?.name].filter(Boolean).join(", "));

// 레인 그림이 보이는 동안에는 같은 숫자가 있는 아래쪽 막대를 숨긴다
const laneWatch = new IntersectionObserver(([entry]) => document.body.classList.toggle("lane-seen", entry.isIntersecting), { threshold: 0.3 });
function watchLane() {
  for (const btn of document.querySelectorAll(".jump [data-go]")) if (!document.querySelector(btn.dataset.go)) btn.remove();
  laneWatch.disconnect();
  const svg = $("#lane-out .lane-svg");
  if (svg) laneWatch.observe(svg);
  fillBestSpots();
  fillBagLines();
  fillWayOut();
}

function renderLane() {
  const el = $("#detail");
  // 공을 일부러 비운 것이 아니면 가방의 첫 공으로 시작한다
  if (!state.lane.ball && !state.lane.noBall && bagBalls().length) state.lane.ball = bagBalls()[0].label;
  const v = state.lane;
  document.body.dataset.view = "detail";
  document.title = "오일 패턴, Ballog";
  const field = (id, label, hint, attrs) => `<label>${label}<input id="lane-${id}" inputmode="decimal" value="${esc(v[id])}" ${attrs}><small>${hint}</small></label>`;
  el.innerHTML = `
    ${backLink("")}
    <header class="lane-head"><h1>오일 패턴</h1><a class="head-link" href="#spare">스페어 치는 법</a>
      <p class="lead">패턴을 고르면 어디 서서 어디를 볼지 나와요.</p></header>
    <form class="lane-form" id="lane-form">
      <div class="wide" id="pattern-box">${patternBox()}</div>
      <details class="wide setup" data-keep="setup"${state.open.setup ? " open" : ""}><summary><span id="setup-text">${setupText()}</span><b>바꾸기</b></summary><div class="setup-body">
      ${field("speed", "구속 (km/h)", "볼링장 전광판에 나오는 값", 'type="number" min="15" max="36" step="0.5" required')}
      ${field("rpm", "회전수 (RPM)", "스트로커 250, 트위너 350, 크랭커 450, 투핸드 500쯤이에요", 'type="number" min="100" max="650" step="10" required')}
      <div class="wide hand" role="group" aria-label="던지는 손">${[["right", "오른손"], ["left", "왼손"]].map(([k, t]) => `<button type="button" data-hand="${k}" aria-pressed="${isLeft() === (k === "left")}">${t}</button>`).join("")}</div>
      <div class="wide"><span class="set-title">공 회전 방향</span><div class="hand rolls" role="group" aria-label="공 회전 방향">${ROLLS.map(([deg, name]) => `<button type="button" data-roll="${deg}" aria-pressed="${rollAxis() === deg}">${name}</button>`).join("")}</div><small>손이 공 뒤면 전진 롤, 공 옆을 감싸면 사이드 롤이에요. 모르면 중간으로 두세요.</small></div>
      <div class="wide"><span class="set-title">스텝</span><div class="hand walk" role="group" aria-label="걸어 들어가는 방향">${WALKS.map(([k, t]) => `<button type="button" data-walk="${k}" aria-pressed="${(k === "straight") === !walkDrift()}">${t}</button>`).join("")}</div><small>비스듬히 걸으면 드리프트, 출발한 보드에 그대로 멈추면 일자 스텝이에요.</small></div>
      <div class="wide">${gapField()}</div>
      <div class="wide" id="lane-profile-note">${laneProfileNote()}</div>
      <div class="wide myball"><span class="myball-title">My Ball</span>
      ${bagBalls().length ? `<div class="bagpick">${bagBalls().map((b) => `<button type="button" data-ball="${esc(b.label)}" aria-pressed="${v.ball === b.label}">${esc(b.name)}</button>`).join("")}</div>` : '<p class="note">My Bag에 공을 담아 두면 여기에 먼저 떠요.</p>'}
      <input id="lane-ball" type="search" value="${esc(v.ball)}" placeholder="다른 공은 제품명으로 찾기 (한글도 돼요)" autocomplete="off" spellcheck="false" aria-label="My Ball 이름으로 찾기">
      <div class="suggest" id="ball-suggest"></div>
      <small>고르면 그 공에 맞춰 계산해요.</small></div>
      <label class="check"><input type="checkbox" id="lane-sale"${v.sale ? " checked" : ""}> 판매 중인 공만</label></div></details>
    </form>
    <div id="lane-out">${laneResults()}</div>`;
  watchLane();
}

function setPattern(key) {
  state.unpicked = null;
  const preset = allPatterns().find((p) => p.k === key);
  state.lane.preset = key;
  // 다른 패턴을 고르면 기본 라인부터 본다
  state.lane.tag = "";
  if (preset) Object.assign(state.lane, { length: preset.length, ratio: preset.ratio, volume: preset.volume });
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
}

function applyPreset(key) {
  setPattern(key);
  state.open.patterns = false;
  const before = laneKey();
  renderLane();
  animateLane(before);
}

// 화면을 다시 그려도 펼친 칸은 그대로 둔다
document.addEventListener("toggle", (e) => {
  // 표면 손보기의 '이 레인에서는'은 여러 번 굴려 보는 계산이라 그 칸을 펼칠 때 한다
  const wait = e.target.open && e.target.querySelector?.("#surface-math[data-wait]");
  if (wait) { wait.innerHTML = surfaceMath(state.byId.get(state.shownId)); wait.removeAttribute("data-wait"); }
  if (e.target.dataset?.keep) state.open[e.target.dataset.keep] = e.target.open;
  // 대회 준비는 펼칠 때 계산한다
  if (e.target.dataset?.keep === "prep" && e.target.open && !e.target.querySelector(".prep-list, .note")) refreshLane();
}, true);

// 구속과 회전수는 다 적은 뒤에 계산에 쓰는 범위로 맞춰 보여 준다. 화면의 숫자와 계산이 달라지지 않게
const RANGE = { speed: [15, 36], rpm: [100, 650] };
document.addEventListener("change", (e) => {
  // 추천 화면의 칸은 id 대신 data-pick-num으로 구분한다
  const [, where, id] = /^(lane|me)-(speed|rpm)$/.exec(e.target.id ?? "") ?? (e.target.dataset?.pickNum in RANGE ? [, "pick", e.target.dataset.pickNum] : []);
  if (!id) return;
  const typed = e.target.value.trim(), fixed = typed === "" ? (where === "lane" ? String(LANE_DEFAULT[id]) : "") : String(clamp(Number(typed) || LANE_DEFAULT[id], ...RANGE[id]));
  if (fixed === typed) return;
  e.target.value = fixed;
  e.target.dispatchEvent(new Event("input", { bubbles: true }));
});

// 숫자를 다 적은 뒤에 반영한다
document.addEventListener("change", (e) => {
  if (e.target.id !== "me-gap") return;
  state.profile.gap = clamp(Number(e.target.value) || 7, 2, 14);
  // 범위를 벗어난 값이나 빈칸은 실제로 쓰는 값으로 바꿔 보여 준다
  e.target.value = state.profile.gap;
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
  refreshLane();
  refreshBagPaths();
});

function onLaneInput(e) {
  const id = e.target.id.replace("lane-", "");
  if (!(id in LANE_DEFAULT)) return;
  state.lane[id] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
  if (id === "rpm") delete state.lane.rpmGuess;
  if (id === "ball") state.lane.noBall = !e.target.value.trim();
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  refreshLane();
  if (id === "ball") {
    $("#ball-suggest").innerHTML = state.lane.ball.trim() ? suggestions(state.lane.ball) : "";
    for (const btn of document.querySelectorAll(".bagpick button")) btn.setAttribute("aria-pressed", btn.dataset.ball === state.lane.ball);
  }
}

const pinRow = (n) => PIN_START.findLastIndex((s) => n >= s);
const pinBoard = (n) => {
  const row = pinRow(n), fromLeft = 20 + ((n - PIN_START[row]) * 2 - row) * 5.64;
  return isLeft() ? fromLeft : 40 - fromLeft;
};
const pinFt = (n) => 60 + pinRow(n) * 0.866;
// 공 반지름과 핀 반지름을 더한 거리(보드). 공 가운데가 이 안으로 지나가면 핀에 바로 맞는다
const HIT = 6.2;

// 곧게 치는 스페어 공 기준. 남은 핀의 반대쪽에 서서 대각선으로 던진다
function spareLine(pins) {
  const list = [...pins].sort((a, b) => a - b), boards = list.map(pinBoard);
  const front = list[0], lo = Math.min(...boards), hi = Math.max(...boards);
  let target = (lo + hi) / 2, tip = list.length === 1 ? `${front}번 핀 한가운데를 노려요.` : "공 하나로 남은 핀을 다 맞히는 라인이에요.";
  // 공이 가는 자리 가까이에 핀이 하나도 없이 양옆에만 있는 경우(나란한 두 핀): 공이 양쪽을 스친다. 가운데에 핀이 있으면(1-2-3번) 그 핀을 정면으로 맞히는 것이므로 해당하지 않는다. 그림은 공과 핀을 실제의 절반쯤으로 그려서 비켜 가는 것처럼 보이므로 글로 알린다
  if (list.length > 1 && (hi - lo) / 2 <= HIT && boards.every((b) => Math.abs(b - (lo + hi) / 2) >= 4)) tip = "남은 핀 사이로 넣어 양쪽을 스치게 맞히는 라인이에요. 그림은 공과 핀이 실제보다 작아서 비켜 가는 것처럼 보여요.";
  if ((hi - lo) / 2 > HIT) {
    if (front === 1) {
      const lean = boards.reduce((s, b) => s + b, 0) / boards.length - 20;
      target = Math.abs(lean) > 2 ? 20 + Math.sign(lean) * 3 : 17.5;
      tip = Math.abs(lean) > 2 ? "1번 핀을 정면보다 남은 핀이 많은 쪽으로 살짝 비켜 맞혀서 뒤쪽 핀까지 같이 넘겨요." : "스트라이크를 칠 때처럼 1번 핀 옆 포켓을 노려요.";
    } else {
      target = pinBoard(front);
      tip = `핀 사이가 넓어서 공 하나로 다 닿지 않아요. ${front}번 핀을 확실히 잡는 라인이에요.`;
    }
  }
  const usual = target <= 14.5 ? 20 : 15, k = 15 / pinFt(front), room = clamp(HIT - (hi - lo) / 2, 0.2, 1.6);
  // 그 에임으로 target에 닿으려면 설 자리. 설 수 있는 1보드 단위로 맞추고 실제로 닿는 곳을 다시 잰다
  const from = (arrow) => {
    const stand = clamp(Math.round(standOf((arrow - target * k) / (1 - k), arrow)), 1, 39), lay = layOf(stand, arrow);
    return { stand, arrow, lay, reach: lay + (arrow - lay) / k };
  };
  let line = from(usual);
  if (Math.abs(line.reach - target) > room) for (let arrow = 1; arrow <= 39; arrow += 0.5) {
    const x = from(arrow), cost = (o) => Math.abs(o.reach - target) + Math.abs(o.arrow - usual) * 0.02;
    if (x.lay >= 1 && x.lay <= 39 && cost(x) < cost(line)) line = x;
  }
  return { front, ...line, target: line.reach, tip };
}

function spareResult() {
  if (!state.spare.size) return '<p class="note">서 있는 핀을 눌러 주세요.</p>';
  const line = spareLine(state.spare);
  const row = pinRow(line.front);
  const path = `M${xOf(line.lay).toFixed(1)} ${yOf(0)} L${xOf(line.arrow).toFixed(1)} ${yOf(15)} L${xOf(line.target).toFixed(1)} ${top - row * 15 - 4}`;
  const speed = Number(state.profile.speed) || 26, rpm = Number(state.profile.rpm) || 300;
  return `<dl class="specs line"><div><dd>${line.stand}</dd><dt>스탠스(보드)</dt></div><div><dd>${line.arrow}</dd><dt>에임스팟(보드)</dt></div><div><dd>${line.target.toFixed(1)}</dd><dt>핀 쪽 도착(보드)</dt></div></dl>
    <p class="verdict">${line.tip}</p>
    ${tip("spare-how", `${isLeft() ? "왼손" : "오른손"}, 스페어 공으로 곧게 칠 때예요.`, `보드는 ${handSide()}부터 세요. 훅이 걸리면 그만큼 더 옮기세요.`)}
    <figure class="lane-fig"><button type="button" class="roll-btn" data-act="roll">레인을 누르면 공이 굴러가요</button><svg class="lane-svg" data-speed="${speed}" data-rpm="${rpm}" viewBox="${-GUTTER} ${top - DECK} ${156 + GUTTER * 2} ${LANE_LEN + 18 + DECK}" role="img" aria-label="남은 핀 ${[...state.spare].join(", ")}번을 잡는 길">
      ${laneGutters()}<rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/>${laneBoards()}${laneArrows()}${lanePins(state.spare)}<path class="lane-path" d="${path}"/>${ROLL_PARTS}</svg></figure>`;
}

const SPARES = [[10], [7], [6, 10], [4, 7], [3, 6, 10], [2, 4, 5], [5], [7, 10]];

function renderSpare() {
  document.body.dataset.view = "detail";
  document.title = "스페어 잡는 법, Ballog";
  $("#detail").innerHTML = `
    ${backLink("#lane")}
    <header class="lane-head"><h1>스페어</h1><p class="lead">남은 핀을 누르면 어디 서서 어디를 보고 칠지 알려 드려요.</p></header>
    ${pinRack("pin", state.spare)}
    <div class="spare-picks">${SPARES.map((s) => `<button type="button" data-spare="${s.join()}">${s.join("-")}</button>`).join("")}<button type="button" data-spare="">지우기</button></div>
    <div id="spare-out" aria-live="polite">${spareResult()}</div>`;
}

function onSpare(t) {
  if (t.dataset.pin) {
    const n = Number(t.dataset.pin);
    if (state.spare.has(n)) state.spare.delete(n); else state.spare.add(n);
  } else state.spare = new Set(t.dataset.spare.split(",").filter(Boolean).map(Number));
  for (const btn of document.querySelectorAll("[data-pin]")) btn.setAttribute("aria-pressed", state.spare.has(Number(btn.dataset.pin)));
  $("#spare-out").innerHTML = spareResult();
}

// 두 공을 같은 자리에서 던졌을 때의 길을 한 레인에 겹쳐 그린다. 자리는 첫 공의 추천 라인이다
// 여러 공의 길을 한 레인에 그릴 때 공마다 쓰는 색(어두운 화면과 밝은 화면 모두에서 오일의 파랑과 구분되는 색)
const PATH_COLORS = ["#ff9f0a", "#30d158", "#ff375f", "#bf5af2", "#ffd60a", "#64d2ff"];

// My Bag의 공들을 같은 자리에서 던졌을 때의 길. 지금 고른 오일 패턴과 내 투구로 그린다
function bagLanes() {
  const balls = bagBalls().filter(isReactive).sort((x, y) => y.hook - x.hook).slice(0, PATH_COLORS.length), { rows, known, pattern } = oilRows();
  if (balls.length < 2 || !known) return "";
  // 이 그림에 넣지 않는 공이 가방에 있으면 알린다. 안 그러면 '모두 던진 그림'이라는 말과 어긋난다
  const skipped = bagBalls().filter((b) => !isReactive(b)), tooMany = bagBalls().filter(isReactive).length > balls.length;
  // bagBalls는 스펙이 없는 공을 이미 뺀 목록이라, 그런 공은 가방에서 따로 찾는다
  const noSpec = [...state.bag].map((id) => state.byId.get(id)).filter((b) => b && !b.hasSpec);
  const names = (list) => esc(list.map((b) => b.name).join(", "));
  const left = (skipped.length ? ` 우레탄·스페어 공(${names(skipped)})은 그리지 않아요.` : "") + (noSpec.length ? ` 스펙 자료가 없는 공(${names(noSpec)})도 그리지 않아요.` : "") + (tooMany ? ` 센 순서로 ${balls.length}개까지만 그려요.` : "");
  // 길이 겹쳐 보이지 않게 고른 공만 그린다. 처음에는 가장 센 공 하나만 켜고, 켜 둔 공이 가방에서 빠지면 처음으로 돌아간다
  if (!state.paths || ![...state.paths].every((id) => balls.some((b) => b.id === id))) state.paths = new Set([balls[0].id]);
  const plan = lanePlan(state.lane);
  // 가운데 세기의 공이 포켓에 들어가는 자리에서 모두 던진다. 그 공이 못 찾으면 찾는 공으로
  const order = [balls[Math.floor(balls.length / 2)], ...balls], ref = order.find((b) => physicsLine(plan, b));
  if (!ref) return "";
  const base = physicsLine(plan, ref);
  const shots = balls.map((b, i) => ({ b, color: PATH_COLORS[i], on: state.paths.has(b.id), r: simulate(plan, b, base.lay, base.arrow) }));
  const say = ({ r }) => (r.gutter ? "거터" : `핀 앞 ${r.hit.toFixed(1)}번, 입사각 ${r.angle.toFixed(1)}도`);
  // 이 그림은 오일 패턴 화면의 구속과 회전수로 그린다. My Bag에 적어 둔 값과 다르면 모르고 지나치기 쉬우므로 알리고 바로 바꿀 수 있게 한다
  const off = hasProfile() && (Number(state.lane.speed) !== Number(state.profile.speed) || Number(state.lane.rpm) !== Number(state.profile.rpm));
  const warn = off ? `<div class="path-warn"><p>오일 패턴 화면의 값(${esc(state.lane.speed)}km/h, ${esc(rpmText())})으로 그렸어요. My Bag에는 ${esc(state.profile.speed)}km/h, ${esc(rpmText(state.profile.rpm, rpmGuessed()))}으로 적혀 있어요.</p><button type="button" class="ghost" data-paths-profile>My Bag 값으로 바꾸기</button></div>` : "";
  return myPart("my-paths-sec", "내 공들의 길", `<p class="note">${esc(pattern.name)}, ${plan.speed}km/h, ${rpmText(plan.rpm)}. ${esc(ref.name)}의 추천 라인(스탠스 ${base.stand}${walkTag(base)}, 에임스팟 ${base.arrow})에서 모두 던진 그림이에요.${left} <a href="#lane">패턴 바꾸기</a></p>${warn}
    <div class="vs-lane-body"><figure class="lane-fig"><svg class="lane-svg" viewBox="${-GUTTER} ${top - DECK} ${156 + GUTTER * 2} ${LANE_LEN + DECK}" role="img" aria-label="${esc(shots.some((s) => s.on) ? `내 공 ${balls.length}개 중 ${shots.filter((s) => s.on).map((s) => s.b.name).join(", ")}의 길` : `내 공 ${balls.length}개 중 고른 공이 없어요`)}">
      ${laneGutters()}<rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/><rect class="lane-buff" x="0" y="${yOf(plan.length)}" width="156" height="${plan.length * H}"/>
      <g class="lane-oil">${oilCells(pattern)}</g>${laneBoards()}${laneArrows()}${lanePins()}
      ${shots.filter((s) => s.on).map(({ color, r }) => `<path class="lane-path" style="stroke:${color}" d="${pathOf(r.path)}"/>`).join("")}</svg></figure>
    <div class="vs-lane-text"><ul class="vs-key paths">${shots.map((s) => `<li><button type="button" data-path="${s.b.id}" aria-pressed="${s.on}"><i style="background:${s.color}"></i><b>${esc(s.b.name)}</b><small>${say(s)}</small></button></li>`).join("")}</ul>
      <p class="note">공 이름을 누르면 그 공의 길이 켜지고 꺼져요. 같은 자리에서 던지면 공마다 얼마나 다르게 가는지 보는 그림이에요. 공 메모의 지금 표면과 게임 수도 반영해요. 계산으로 낸 길이라 실제와 다를 수 있어요.</p></div></div>`);
}

// 내 투구가 바뀌면 My Bag의 길 그림도 다시 그린다
function refreshBagPaths() {
  if ($("#my-paths")) $("#my-paths").innerHTML = bagLanes();
}

function fillBallLane() {
  const b = state.byId.get(state.shownId), box = $("#ball-lane");
  if (!b || !box || document.body.dataset.view !== "detail") return;
  const html = ballLane(b);
  box.innerHTML = html;
  box.hidden = !html;
}
// 계산에 들어가는 값(공 메모의 지금 표면, 손질 뒤 게임 수, 무게 자료)이 바뀌면 공 화면의 두 계산을 다시 한다. 표면 비교는 이미 펼쳐서 계산해 둔 때만
function refreshBallCalc() {
  fillBallLane();
  const shown = state.byId.get(state.shownId);
  if ($("#ball-traits") && shown && document.body.dataset.view === "detail") $("#ball-traits").innerHTML = traitRows(shown);
  const math = $("#surface-math:not([data-wait])"), b = state.byId.get(state.shownId);
  if (math && b && document.body.dataset.view === "detail") math.innerHTML = surfaceMath(b);
}

// 공 화면의 '내 레인에서는': 지금 고른 오일 패턴과 내 투구에서 이 공의 라인과 길. 오일 패턴 화면이 보여 주는 라인(저장한 라인, 내 기록으로 옮긴 자리 포함)과 같은 것을 쓴다
function ballLane(b) {
  const { rows, known, pattern } = oilRows();
  if (!b.hasSpec || !known) return "";
  // 오일 패턴 화면에서 고른 공이 이 공이면, 거기서 저장하지 않고 옮겨 본 자리까지 같게 보여 준다
  const plan = lanePlan(state.lane), used = lineToUse(plan, b), same = findBall(state.lane.ball)?.id === b.id, line = same ? tuneLine(used, plan, b) : used;
  if (!line.physics || !line.path || line.noPocket) return "";
  const now = surfaceNow(b);
  const facts = [["스탠스", line.stand], ["에임스팟", line.arrow], ["브레이크 스팟", line.breakBoard], ...(Number.isFinite(line.breakFt) ? [["꺾이기 시작", `${Math.round(line.breakFt)}피트`]] : []), ...(Number.isFinite(line.angle) ? [["입사각", `${line.angle.toFixed(1)}도`]] : [])];
  return `<h2>내 레인에서는</h2><p class="note">${esc(pattern.name)}, ${plan.speed}km/h, ${rpmText(plan.rpm)}. 공장 마감 ${esc(b.finish || "자료 없음")}${now.polished || now.grit !== null ? `, 지금 표면 ${surfaceWord(b)}` : ""}.${line.tuned ? " 오일 패턴 화면에서 옮겨 본 자리예요." : line.saved ? " 저장해 둔 내 라인이에요." : ""}${walkSay(line)} <a href="#lane">패턴 바꾸기</a></p>
    <div class="ball-lane-body"><figure class="lane-fig"><svg class="lane-svg" viewBox="${-GUTTER} ${top - DECK} ${156 + GUTTER * 2} ${LANE_LEN + DECK}" role="img" aria-label="${esc(b.name)}의 길">
      ${laneGutters()}<rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/><rect class="lane-buff" x="0" y="${yOf(plan.length)}" width="156" height="${plan.length * H}"/>
      <g class="lane-oil">${oilCells(pattern)}</g>${laneBoards()}${laneArrows()}${lanePins()}<path class="lane-path" style="stroke:${PATH_COLORS[0]}" d="${pathOf(line.path)}"/></svg></figure>
    <div><dl class="traits">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl><button type="button" class="ghost" data-pick-lane="${esc(b.label)}">이 라인 자세히 보기</button><p class="note">계산으로 낸 길이라 실제와 다를 수 있어요.</p></div></div>`;
}

// 견주는 공 가운데 스펙이 있는 공들. 첫 공의 추천 라인에서 모두 던진다
function compareLane(balls) {
  const thrown = balls.filter((b) => b.hasSpec);
  if (thrown.length < 2) return "";
  state.only15 = myWeight() !== 15 && sameSpecs(thrown)[0].lb === 15;
  try { return compareLaneAt(thrown); } finally { state.only15 = false; }
}
function compareLaneAt([a, ...others]) {
  const plan = lanePlan(state.lane), { rows, known, pattern } = oilRows();
  if (!known) return "";
  const base = physicsLine(plan, a);
  if (!base) return `<section class="vs-lane"><h2>같은 레인에서 던지면</h2><p class="note">${esc(pattern.name)}에서는 ${esc(a.name)}의 포켓 라인을 찾지 못했어요. 오일 패턴 화면에서 패턴이나 구속을 바꿔 보세요.</p></section>`;
  const inner = isLeft() ? "오른쪽" : "왼쪽", all = others.length > 1 ? "모두" : "둘 다";
  const shots = others.map((b) => ({ b, shot: simulate(plan, b, base.lay, base.arrow), own: physicsLine(plan, b) }));
  const said = ({ b, shot }) => {
    const gap = shot.gutter ? null : shot.hit - base.hit;
    return shot.gutter ? `${esc(b.name)}${josa(b.ko || b.name, "은", "는")} 같은 자리에서 던지면 거터로 빠져요.`
      : Math.abs(gap) < 0.5 ? `같은 자리에서 던지면 ${others.length > 1 ? `${esc(a.name)}${josa(a.ko || a.name, "과", "와")} ${esc(b.name)}${josa(b.ko || b.name, "이", "가")}` : "두 공이"} 핀 앞에서 거의 같은 곳에 와요.`
      : `같은 자리에서 던지면 ${esc(b.name)}${josa(b.ko || b.name, "이", "가")} 핀 앞에서 ${Math.abs(gap).toFixed(1)}보드 ${gap > 0 ? `더 꺾여요(${inner}으로 더 감)` : "덜 꺾여요"}.`;
  };
  const ownText = ({ b, own }) => (own ? `${esc(b.name)}의 포켓 라인은 스탠스 ${own.stand}${walkTag(own)} / 에임스팟 ${own.arrow}.` : `${esc(b.name)}${josa(b.ko || b.name, "은", "는")} 이 패턴에서 포켓 라인을 찾지 못했어요.`);
  return `<section class="vs-lane"><h2>같은 레인에서 던지면</h2>
    <p class="note">${esc(pattern.name)}, ${plan.speed}km/h, ${rpmText(plan.rpm)}. ${esc(a.name)}의 추천 라인(스탠스 ${base.stand}${walkTag(base)}, 에임스팟 ${base.arrow})에서 ${all} 던진 그림이에요.${state.only15 ? ` ${myWeight()}파운드 자료가 ${others.length > 1 ? "없는 공이 있어서" : "한쪽에 없어서"} ${all} 15파운드 값으로 던졌어요.` : ""} <a href="#lane">패턴 바꾸기</a></p>
    <div class="vs-lane-body"><figure class="lane-fig"><svg class="lane-svg" viewBox="${-GUTTER} ${top - DECK} ${156 + GUTTER * 2} ${LANE_LEN + DECK}" role="img" aria-label="${esc([a, ...others].map((b) => b.name).join(", "))}의 길">
      ${laneGutters()}<rect class="lane-wood" x="0" y="${top - DECK}" width="156" height="${LANE_LEN + DECK}"/><rect class="lane-buff" x="0" y="${yOf(plan.length)}" width="156" height="${plan.length * H}"/>
      <g class="lane-oil">${oilCells(pattern)}</g>${laneBoards()}${laneArrows()}${lanePins()}
      ${shots.map(({ shot }, i) => `<path class="lane-path" style="stroke:${PATH_COLORS[i + 1]}" d="${pathOf(shot.path)}"/>`).join("")}<path class="lane-path" style="stroke:${PATH_COLORS[0]}" d="${pathOf(base.path)}"/></svg></figure>
    <div class="vs-lane-text"><ul class="vs-key">${[a, ...others].map((b, i) => `<li><i style="background:${PATH_COLORS[i]}"></i>${esc(b.name)}</li>`).join("")}</ul>
      ${shots.map((s) => `<p class="verdict">${said(s)}</p>`).join("")}<p class="note">${shots.map(ownText).join(" ")} 계산으로 낸 길이라 실제와 다를 수 있어요.</p></div></div></section>`;
}

// 한 번에 견주는 공의 수
const VS_MAX = 4;
function compareRows(balls) {
  const specs = sameSpecs(balls), num = (v, digits) => (v === null || v === undefined ? "" : v.toFixed(digits));
  const spec = (key) => (b, i) => num(specs[i][key], 3) && num(specs[i][key], 3) + (b.specGuess ? EST_TEXT : "");
  return [["HOOK (임의로 만든 점수)", (b) => num(b.hook, 1)], ["외피", coverText], ["커버스톡", (b) => b.coverstock], ["출고 마감", (b) => b.finish], ["코어", (b) => b.core], ["코어 형태", (b) => b.coreType],
    ["RG", spec("rg")], ["Diff", spec("diff")], ["매스바이어스", spec("mb")], ["등급", gradeText], ["판매 상태", (b) => b.status], ["가격", priceText]]
    .map(([name, of]) => [name, balls.map(of)]).filter(([, cells]) => cells.some(Boolean))
    .map(([name, cells]) => `<tr${cells.some((x) => x !== cells[0]) ? ' class="diff"' : ""}><th scope="row">${name}</th>${cells.map((x) => `<td>${esc(x || "자료 없음")}</td>`).join("")}</tr>`).join("");
}
const compareNote = (balls) => `다른 칸은 밝게 표시했어요. ${weightNote(sameSpecs(balls))}${myWeight() === 15 ? "" : " HOOK과 비슷한 정도는 15파운드 값으로 계산해요."}`;

function renderCompare(ids) {
  const el = $("#detail");
  const balls = ballsOf([...new Set(ids)]).slice(0, VS_MAX), [a, b] = balls, many = balls.length > 2;
  document.body.dataset.view = "detail";
  document.title = "공 비교, Ballog";
  if (!a) { location.hash = ""; return; }
  // 화면이 바뀌는 중에 눌러도 눈에 보이는 공으로 친다
  state.comparing = balls.map((x) => x.id);
  const head = (x) => `<th scope="col"><a href="#b=${x.id}">${thumb(x, "lg")}<strong>${esc(x.name)}</strong><span>${esc([x.brand, x.year].filter(Boolean).join(", "))}</span></a></th>`;
  const byHook = balls.filter((x) => x.hook !== null && !isSpare(x)).sort((x, y) => y.hook - x.hook);
  let verdict = many && byHook.length > 1 ? `<p class="verdict">센 순서: ${byHook.map((x) => `${esc(x.name)} ${x.hook.toFixed(1)}`).join(", ")}</p>` : "";
  if (balls.length === 2 && a.hasSpec && b.hasSpec) {
    const [sa, sb] = sameSpecs(balls);
    const gap = b.hook - a.hook;
    const score = Math.round(similarity(a, b));
    const hook = Math.abs(gap) < HOOK_NEAR ? "휘는 정도는 거의 같아요." : `${esc(gap > 0 ? b.name : a.name)}가 ${Math.abs(gap) >= 1.5 ? "훨씬 크게" : "조금 더"} 휘어요(HOOK 차이 ${(Math.abs(Math.round(b.hook * 10) - Math.round(a.hook * 10)) / 10).toFixed(1)}).`;
    // 표에 보이는 무게의 RG로 말한다. 무게 자료가 늦게 오면 이 문장만 다시 쓴다
    const roll = `<span id="vs-roll">${rollSay(a, b, sa, sb)}</span>`;
    const role = score >= 80 ? "둘은 쓰임새가 거의 같아요. 둘 다 살 필요는 없어 보여요." : score >= 40 ? "비슷하지만 조금 달라요." : "꽤 다른 공이라 상황에 따라 나눠 쓰기 좋아요.";
    verdict = `<p class="verdict">${role}</p><p class="note">${hook} ${roll}${score >= 40 ? ` 스펙은 ${score}%쯤 비슷해요.` : ""}</p>`;
  }
  el.innerHTML = `
    ${backLink(`#b=${a.id}`)}
    <header class="lane-head"><h1>공 비교</h1></header>
    ${b ? `<div class="vs-balls">${balls.map((x) => `<a class="chip" href="#vs=${state.comparing.filter((id) => id !== x.id).join(",")}" aria-label="${esc(x.name)} 빼기">${esc(x.name)} <b aria-hidden="true">×</b></a>`).join("")}</div>` : ""}
    ${balls.length === VS_MAX ? "" : `${b ? `<details class="vs-more"><summary>공 더하기 <i>${VS_MAX}개까지</i></summary>` : ""}<div class="vs-pick"><label for="vs-pick">비교할 공</label><input id="vs-pick" type="search" placeholder="제품명으로 찾기 (한글도 돼요)" autocomplete="off" spellcheck="false">
      <div class="suggest" id="vs-suggest">${suggestions("", "vs", state.comparing)}</div>
      <small>${bagBalls().length || state.wish.size ? "My Bag과 찜한 공을 먼저 보여 드려요. " : ""}후보를 누르면 바로 비교해요.</small></div>${b ? "</details>" : ""}`}
    ${b ? `${verdict}<div class="vs-wrap"${many ? ' tabindex="0" role="region" aria-label="공 비교표"' : ""}><table class="vs${many ? " many" : ""}" style="--n:${balls.length}"><thead><tr><td></td>${balls.map(head).join("")}</tr></thead><tbody>${compareRows(balls)}</tbody></table></div><p class="note" id="vs-note">${compareNote(balls)}</p>${compareLane(balls)}` : ""}`;
}

// 큰 숫자는 15파운드 값이다. 다른 무게 자료가 있으면 숫자에 마우스를 올리거나 누를 때 표가 커지며 나온다
function specBlock(b) {
  if (!b.hasSpec) return "";
  const cell = (v) => (v === null || v === undefined ? "" : v.toFixed(3));
  const s = specAt(b);
  const dl = `<dl class="specs">${[["RG", cell(s.rg)], ["Diff", cell(s.diff)], ["매스바이어스", cell(s.mb)]].filter(([, v]) => v).map(([k, v]) => `<div><dd>${v}</dd><dt>${k}${b.specGuess ? EST : ""}</dt></div>`).join("")}</dl>`;
  const more = state.weights[b.id];
  if (!more) return `<div class="spec-box">${dl}${myWeight() === 15 ? "" : `<span class="spec-more">15파운드 값 <i>${myWeight()}파운드 자료 없음</i></span>`}</div>`;
  const rows = [["16", more[16]], ["15", [b.rg, b.diff, b.mb]], ["14", more[14]], ["13", more[13]]].filter(([, r]) => r);
  const mb = rows.some(([, r]) => r[2] !== null && r[2] !== undefined);
  return `<div class="spec-box by-weight" role="button" tabindex="0" aria-expanded="false" aria-label="무게별 스펙 보기">${dl}<span class="spec-more">${s.lb}파운드${s.lb === myWeight() ? "" : ` 값 (${myWeight()}파운드 자료 없음)`} <i>다른 무게</i></span>
    <table class="weights"><thead><tr><th scope="col">무게</th><th scope="col">RG</th><th scope="col">Diff</th>${mb ? '<th scope="col"><span class="wide">매스바이어스</span><abbr class="narrow" title="매스바이어스">MB</abbr></th>' : ""}</tr></thead><tbody>${rows.map(([lb, r]) => `<tr${lb === String(s.lb) ? ' class="now"' : ""}><th scope="row">${lb}파운드</th><td>${cell(r[0])}</td><td>${cell(r[1])}</td>${mb ? `<td>${cell(r[2]) || "-"}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}

// 열려 있는 무게별 표를 닫는다. keep은 그대로 둔다
function closeSpecs(keep) {
  for (const el of document.querySelectorAll(".spec-box.open")) if (el !== keep) { el.classList.remove("open"); el.setAttribute("aria-expanded", "false"); }
}

const factsNote = (b) => `RG와 Diff는 ${specAt(b).lb}파운드 기준이에요.${specAt(b).lb === myWeight() ? "" : ` ${myWeight()}파운드 자료는 없어요.`}${state.weights[b.id] ? " 위쪽 숫자를 누르면 다른 무게도 나와요." : ""} 판매 상태는 자료 사이트 기준이라 실제 재고와 다를 수 있어요.`;

// 몇 월인지만 공개된 공은 1일로 적어 두었다. 화면에는 월까지만 보여 준다
const releaseText = (b) => (b.released && /출시 월만 공개|공개 월 기준/.test(b.memo ?? "") && b.released.endsWith("-01") ? `${b.released.slice(0, 4)}년 ${Number(b.released.slice(5, 7))}월` : b.released);

// 국내 공식 판매처 세 곳(진승, 로드필드, 브런스윅 코리아)에 올라와 있는 공은 그 페이지와 가격을 보여 준다. 가격과 품절 여부는 stores.json을 만든 날 본 것이다
function shopLink(b) {
  const item = state.shops?.balls?.[b?.id];
  if (!item) return "";
  const [store, url, price, note] = item, { stores, seen } = state.shops;
  const when = `${Number(seen.slice(5, 7))}월 ${Number(seen.slice(8))}일`;
  return `<a class="ghost buy" href="${esc(url)}" target="_blank" rel="noopener">${esc(stores[store])} <b>${price.toLocaleString("ko-KR")}원</b><small>${note === "품절" ? `${when}에 품절이었어요` : note ? `${esc(note)}, ${when}에 봄` : `${when}에 본 가격`}</small></a>`;
}

function currentId() {
  return new URLSearchParams(location.hash.slice(1)).get("b") || "";
}

// 지나온 화면. 뒤로 가는 버튼은 첫 화면이 아니라 온 곳으로 돌아가고, 보던 자리도 되돌린다
const trail = { list: [location.hash.replace(/^#$/, "")], scroll: new Map(), back: false };
function noteMove(oldURL) {
  const from = new URL(oldURL).hash.replace(/^#$/, ""), to = location.hash.replace(/^#$/, ""), t = trail.list;
  trail.scroll.set(from, window.scrollY);
  if (t.at(-2) === to) { t.pop(); trail.back = true; return; }
  trail.back = false;
  // 비교 화면 안에서 공을 고르거나 바꾸는 것은 같은 화면으로 친다
  if (from.startsWith("#vs=") && to.startsWith("#vs=") && t.at(-1) === from) t[t.length - 1] = to;
  else if (t.at(-1) !== to) t.push(to);
  if (t.length > 40) t.shift();
}
function placeName(hash) {
  if (hash === "") return "목록으로";
  const known = { "#bag": "My Bag으로", "#pick": "추천으로", "#lane": "오일 패턴으로", "#spare": "스페어로" }[hash];
  if (known) return known;
  if (hash.startsWith("#vs=")) return "공 비교로";
  if (hash.startsWith("#bag=")) return "받은 My Bag으로";
  const ball = hash.startsWith("#b=") && state.byId.get(new URLSearchParams(hash.slice(1)).get("b"));
  return ball ? `${ball.name} 화면으로` : null;
}
// fallback: 링크로 바로 들어와서 온 곳이 없을 때 갈 곳
function backLink(fallback) {
  const prev = trail.list.at(-2), to = prev !== undefined && placeName(prev) ? prev : fallback;
  return `<a class="back" href="${esc(to || "#")}">${esc(placeName(to))}</a>`;
}

function render() {
  // 자료를 받는 동안 메뉴를 누르면 여기서 멈추고, 다 받은 뒤 그 화면을 그린다
  // 불러오는 중에 메뉴를 누르면 윗줄 버튼도 그 화면에 맞춘다
  if (!state.byLabel) { const box = $(".empty.loading"); if (box) box.dataset.for = loadingFor(); return; }
  const hash = location.hash;
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("b")) state.shownId = "";
  // 패턴 목록의 삭제·추가 모드는 오일 패턴 화면을 떠나면 푼다. 남아 있으면 나중에 패턴을 고르려고 누른 것이 지우기가 된다
  if (hash !== "#lane") state.patternMode = "";
  const sharedIds = (params.get("bag") || "").split(",").filter((id) => state.byId.has(id));
  state.shared = sharedIds.length ? new Set(sharedIds) : null;
  state.tab = hash === "#bag" || state.shared ? "bag" : "all";
  for (const [id, on] of [["#nav-all", hash === "" || hash === "#"], ["#nav-lane", hash === "#lane" || hash === "#spare"], ["#nav-pick", hash === "#pick"], ["#nav-bag", state.tab === "bag"]]) {
    if (on) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current");
  }
  for (const el of document.querySelectorAll(".brandbar, .filters")) el.hidden = state.tab === "bag";
  if (state.tab === "bag") $("#filter-panel").hidden = true;
  $("#filter-toggle").setAttribute("aria-expanded", String(!$("#filter-panel").hidden));
  $("#headline").innerHTML = state.shared ? `받은 My Bag. <span>공 ${state.shared.size}개예요. 담으면 My Bag에 더해져요.</span>` : state.tab === "bag" ? "My Bag." : "Lookin' for?";
  renderList();
  upgradeLines();
  // 가져온 공을 공 줄의 맨 앞에 두는 것은 그 공을 보고 있는 동안만이다. 다른 공으로 바꾼 뒤 다시 들어오면 가방 순서로 돌아간다
  if (hash === "#lane" && state.carried && findBall(state.lane.ball)?.id !== state.carried) state.carried = null;
  if (hash === "#lane") { renderLane(); window.scrollTo(0, 0); } else if (hash === "#pick") { renderPick(); window.scrollTo(0, 0); } else if (hash === "#spare") { renderSpare(); window.scrollTo(0, 0); } else if (params.has("save")) { renderRestore(params.get("save")); window.scrollTo(0, 0); } else if (params.has("vs")) { renderCompare(params.get("vs").split(",")); window.scrollTo(0, 0); } else renderDetail();
  if (document.body.dataset.view === "list") {
    const last = state.lastId && document.querySelector(`.tile[href="#b=${state.lastId}"] .ball`);
    if (last) last.style.viewTransitionName = "ball";
    window.scrollTo(0, hash === "" || hash === "#" ? state.listScroll || 0 : 0);
  }
  // 뒤로 돌아온 화면은 보던 자리로
  if (trail.back) {
    trail.back = false;
    const y = trail.scroll.get(hash.replace(/^#$/, ""));
    if (y !== undefined) window.scrollTo(0, y);
  }
}

const laneKey = () => document.querySelector(".lane-svg")?.dataset.key || "";

const LANE_M = 18.29;

// 파울 라인에서 핀까지 걸리는 시간(초)과 그동안 도는 횟수. 구속과 회전수는 끝까지 같다고 본다
const rollFacts = (speed, rpm) => {
  const seconds = LANE_M / (speed / 3.6);
  return { seconds, turns: (rpm / 60) * seconds };
};

// 단위 구 위의 점을 수평축 (ax, ay)로 angle만큼 돌린다
function spinPoint([x, y, z], ax, ay, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), k = (ax * x + ay * y) * (1 - c);
  return [x * c + ay * z * s + ax * k, y * c - ax * z * s + ay * k, z * c + (ax * y - ay * x) * s];
}

function rollBall(svg) {
  // 공 비교의 레인 그림처럼 굴릴 공이 없는 그림은 그냥 둔다
  if (!svg?.querySelector(".roll-ball") || svg.dataset.rolling) return;
  svg.dataset.rolling = "1";
  const { seconds, turns } = rollFacts(Number(svg.dataset.speed), Number(svg.dataset.rpm));
  const path = svg.querySelector(".lane-path"), ball = svg.querySelector(".roll-ball"), count = svg.querySelector(".roll-count");
  const pins = [...svg.querySelectorAll(".lane-pin-set")];
  const total = path.getTotalLength();
  const line = Array.from({ length: 241 }, (_, i) => path.getPointAtLength((total * i) / 240));
  const start = line[0], end = line.at(-1), before = line.at(-12);
  const slope = (end.x - before.x) / (before.y - end.y);
  // 레인을 벗어나는 자리. 거기서 거터로 떨어져 사라진다
  const out = line.find((p) => p.x > 155.8 || p.x < 0.2), dir = out && out.x > 78 ? 1 : -1, groove = dir > 0 ? 156 + GUTTER / 2 : -GUTTER / 2;
  const far = out ? start.y - top : start.y - end.y;
  const at = (t) => {
    const y = start.y - far * t;
    if (out && y <= out.y) {
      const drop = Math.min(1, (out.y - y) / 24), ease = 1 - (1 - drop) ** 3;
      return { x: out.x + (groove - out.x) * ease + Math.sin(drop * Math.PI * 3) * (1 - drop) * 1.6 * dir, y, size: 1 - 0.38 * ease, fade: clamp(1 - (out.y - y - 14) / 22, 0, 1) };
    }
    if (t >= 1) return { x: end.x + (end.y - y) * slope, y };
    const i = Math.max(1, line.findIndex((p) => p.y <= y)), a = line[i - 1], b = line[i];
    return { x: a.x + ((b.x - a.x) * (a.y - y)) / (a.y - b.y || 1), y };
  };
  const dots = [...ball.querySelectorAll(".roll-hole, .roll-mark")];
  // 눈에 보이는 차이: 공 뒤의 꼬리는 구속만큼, 빨간 점의 자국은 회전수만큼 길어진다(둘 다 같은 시간 동안 지나간 만큼)
  const trail = svg.querySelector(".roll-trail"), streak = ball.querySelector(".roll-streak"), tail = [];
  const TAIL_MS = 170, SMEAR_S = 0.05;
  let points = [[0, -0.35, -0.94], [-0.2, 0.35, 0.91], [0.2, 0.35, 0.91], [0, -0.1, 0.99]];
  const from = performance.now();
  let last = 0, hit = false;
  const side = isLeft() ? -1 : 1, miss = Number(svg.dataset.miss) || 0;
  ball.removeAttribute("hidden");
  const frame = (now) => {
    if (!svg.isConnected) return;
    const t = Math.max(0, (now - from) / 1000 / seconds);
    const { x, y, size = 1, fade = 1 } = at(t);
    // 처음엔 옆으로 비스듬히 돌다가 핀에 가까워질수록 앞으로 구른다
    const tilt = (Number(svg.dataset.axis || 45) * Math.PI / 180) * (1 - Math.min(1, t)) ** 0.7;
    points = points.map((p) => spinPoint(p, -Math.cos(tilt), -Math.sin(tilt) * side, (t - last) * turns * 2 * Math.PI));
    last = t;
    ball.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${size.toFixed(3)})`);
    ball.setAttribute("opacity", fade.toFixed(2));
    tail.push([x, y, now]);
    while (tail.length > 2 && now - tail[0][2] > TAIL_MS) tail.shift();
    trail.setAttribute("d", t < 1 && size === 1 ? `M${tail.map(([tx, ty]) => `${tx.toFixed(1)} ${ty.toFixed(1)}`).join(" L")}` : "");
    const smear = turns * 2 * Math.PI * (SMEAR_S / seconds), marks = Array.from({ length: 9 }, (_, k) => spinPoint(points[0], -Math.cos(tilt), -Math.sin(tilt) * side, (-smear * k) / 8)).filter((p) => p[2] > 0.05);
    streak.setAttribute("d", marks.length > 1 ? `M${marks.map(([px, py]) => `${(px * BALL_R * 0.92).toFixed(2)} ${(-py * BALL_R * 0.92).toFixed(2)}`).join(" L")}` : "");
    dots.forEach((dot, i) => {
      const [px, py, pz] = points[i];
      dot.setAttribute("cx", (px * BALL_R * 0.92).toFixed(2));
      dot.setAttribute("cy", (-py * BALL_R * 0.92).toFixed(2));
      dot.setAttribute("r", pz > 0 ? ((i ? 1.5 : 2.2) * (0.35 + 0.65 * pz)).toFixed(2) : 0);
    });
    count.setAttribute("x", Math.min(126, Math.max(30, x + (x > 78 ? -34 : 34))));
    count.setAttribute("y", Math.max(end.y + 26, y + 4));
    count.textContent = size < 1 ? "거터" : `${(Math.min(1, t) * turns).toFixed(1)}바퀴`;
    if (t >= 0.985 && !hit) { hit = true; knock(out || miss > 90 ? [] : miss > 3 ? pins.filter((p) => { const b = p.getBBox(); return Math.abs(b.x + b.width / 2 - x) < 32; }) : pins, x); }
    if (t < 1.3 && fade > 0) return requestAnimationFrame(frame);
    ball.setAttribute("hidden", "");
    trail.setAttribute("d", "");
    count.setAttribute("x", 78);
    count.textContent = out ? "거터로 빠졌어요" : `${turns.toFixed(1)}바퀴, ${seconds.toFixed(1)}초`;
    setTimeout(() => {
      for (const pin of pins) for (const a of pin.getAnimations()) a.reverse();
      count.textContent = "";
      delete svg.dataset.rolling;
    }, 2200);
  };
  requestAnimationFrame(frame);
}

function knock(pins, x) {
  for (const pin of pins) {
    const box = pin.getBBox(), cx = box.x + box.width / 2, back = (22 - box.y - box.height) / 15;
    const side = cx < x ? -1 : 1, far = 10 + Math.abs(cx - x) * 0.25;
    pin.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${side * far}px, -14px) rotate(${side * 110}deg)`, opacity: 0 }], { duration: 480, delay: back * 70, easing: "cubic-bezier(0.1, 0.6, 0.4, 1)", fill: "both" });
  }
}

function animateLane(before) {
  const svg = document.querySelector(".lane-svg");
  if (!svg || !before || svg.dataset.key === before) return;
  const timing = { duration: T_SLOW, easing: EASE };
  svg.querySelector(".lane-oil").animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], timing);
  svg.querySelector(".lane-path").animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, delay: 120, fill: "backwards" });
}

// 정해진 시간이 지나면 요청을 그만두게 하는 신호. AbortSignal.timeout이 없는 브라우저에서도 같게 돈다
function timeLimit(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const stop = new AbortController();
  setTimeout(() => stop.abort(new DOMException("시간 초과", "TimeoutError")), ms);
  return stop.signal;
}

// 불러오는 동안 윗줄 버튼을 맞출 화면 종류. 목록과 My Bag(받은 My Bag 포함)은 목록 화면으로 끝난다
const loadingFor = () => (location.hash.length <= 1 || location.hash === "#bag" || new URLSearchParams(location.hash.slice(1)).has("bag") ? "list" : "page");

async function load() {
  const el = $("#detail");
  document.body.dataset.view = "detail";
  // 불러오는 동안 윗줄 버튼은 곧 열릴 화면에 맞춘다. 목록과 My Bag(받은 My Bag 포함)은 목록 화면으로 끝난다. 그러지 않으면 화면이 뜰 때 버튼이 바뀐다
  el.innerHTML = `<div class="empty loading" data-for="${loadingFor()}"><p>공 목록을 불러오고 있어요</p><div class="skel" aria-hidden="true">${"<i></i>".repeat(8)}</div></div>`;
  try {
    // 자료 다섯 개를 한꺼번에 받는다. index.html이 미리 받기 시작한다
    // 응답이 끝내 안 오는 연결에서는 25초 뒤에 그만두고 이유를 보여 준다(다시 시도한 뒤에도 마찬가지)
    const wait = timeLimit(25000);
    const side = Promise.all(["data/cores.json", "data/patterns.json", "data/photos.json", "data/fixes.json"].map((url) => fetch(url, { signal: wait }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    window.ballogStep = "공 자료 받는 중";
    const res = await fetch("data/list.json", { signal: wait });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    state.exported = data.exported;
    window.ballogStep = "나머지 자료 받는 중";
    const [cores, presets, circles, fixes] = await side;
    window.ballogStep = "자료 정리 중";
    state.circles = circles ?? {};
    // 노션 도감에 아직 옮기지 못한 권장 레인, 외피, 판매 상태
    for (const b of data.balls) {
      // 원본 사진 주소가 올 때까지는 목록의 작은 사진을 쓴다
      b.photo = b.bare ? "" : small(b);
      b.source = "";
      Object.assign(b, fixes?.[b.id]);
      if (b.released > dayText(0)) b.status = "출시 예정";
    }
    fetch("data/stores.json").then((r) => (r.ok ? r.json() : null)).catch(() => null).then((shops) => {
      state.shops = shops;
      if (shops && state.pick.budget && $("#pick-out") && pickMode() === "cond") $("#pick-out").innerHTML = pickResults();
    if (shops && document.body.dataset.view === "list") renderList();
      // 비교 화면을 먼저 열었으면 가격 줄이 빠져 있다. 다시 그린다
      // 화면을 다시 그리면 적던 검색어와 보던 자리가 사라지므로 표의 줄만 다시 쓴다
      const body = location.hash.startsWith("#vs=") && $("table.vs tbody");
      if (shops && body) body.innerHTML = compareRows(ballsOf(state.comparing));
      const slot = $(".shop-slot");
      if (slot) slot.innerHTML = shopLink(state.byId?.get(slot.dataset.id));
    });
    // 13~16파운드 스펙. 받으면 열려 있는 공 화면의 스펙 칸에 표를 붙인다
    fetch("data/weights.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((weights) => {
      state.weights = weights;
      // 내 무게가 15파운드가 아니면 라인 계산이 이 자료를 쓴다. 먼저 그려 둔 라인과 길 그림을 그 무게의 값으로 다시 계산한다
      if (myWeight() !== 15) { if (document.body.dataset.view !== "list" && $("#lane-out")) refreshLaneKeep(); refreshBagPaths(); }
      // 비교 화면을 먼저 열었으면 15파운드 값이 적혀 있다. 내 무게 값으로 그 칸만 바꾼다
      const vsBody = location.hash.startsWith("#vs=") && $("table.vs tbody");
      if (vsBody && myWeight() !== 15) {
        const balls = ballsOf(state.comparing);
        vsBody.innerHTML = compareRows(balls);
        if ($("#vs-roll")) $("#vs-roll").innerHTML = rollSay(...balls, ...sameSpecs(balls));
        // 같은 레인에서 던진 길과 추천 라인도 그 무게의 값으로 다시 계산한다
        if ($(".vs-lane")) $(".vs-lane").outerHTML = compareLane(balls);
        $("#vs-note").textContent = compareNote(balls);
      }
      const box = $(".hero .spec-box"), ball = state.byId?.get(state.shownId);
      if (box && ball) box.outerHTML = specBlock(ball);
      if (myWeight() !== 15) refreshBallCalc();
      if (ball && $("#facts-note")) $("#facts-note").textContent = factsNote(ball);
    });
    // 보조 자료는 요청이 실패하든 본문을 읽다 끊기든 빈 것으로 치고 넘어간다
    const fill = fetch("data/rest.json", { signal: wait }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((rest) => {
      for (const b of data.balls) {
        const [photo, source] = rest[b.id] ?? [];
        if (photo && !fixes?.[b.id]?.photo) b.photo = photo;
        if (source) b.source = source;
      }
      // 이미 그린 목록 사진에도 원본 주소를 적어 둔다. 그래야 나중에 같은 칸으로 보고 다시 그리지 않는다
      for (const img of document.querySelectorAll("img[data-full]")) {
        const ball = state.byId.get(img.getAttribute("src").match(/^thumbs\/(\w+)\.webp/)?.[1]);
        if (ball) img.dataset.full = ball.photo;
      }
    });
    // 공 화면이나 비교 화면으로 바로 들어왔으면 원본 주소까지 기다린다
    if (/[#&](b|vs)=/.test(location.hash)) await fill;
    else fill.then(() => { if (/[#&](b|vs)=/.test(location.hash)) render(); });
    prepare(data.balls, cores ?? {});
    preparePatterns(presets ?? []);
  } catch (err) {
    window.ballogStep += ` 실패: ${err?.name === "TimeoutError" ? "응답이 25초 넘게 안 왔어요" : String(err?.message ?? err).slice(0, 80)}`;
    window.ballogUp = true;
    // 먼저 떠 있던 '시작 실패' 안내는 치운다. 진짜 이유는 아래에 적는다
    document.getElementById("boot-fail")?.remove();
    el.innerHTML = '<div class="empty"><h2>공 목록을 불러오지 못했어요</h2><p>연결을 확인한 뒤 다시 시도하세요.</p><button type="button" class="primary" id="retry">다시 시도</button><p class="note" id="load-why"></p></div>';
    $("#load-why").textContent = window.ballogStep;
    $("#retry").addEventListener("click", load);
    return;
  }
  const tally = (key) => [...state.balls.reduce((m, b) => m.set(b[key], (m.get(b[key]) || 0) + 1), new Map())].filter(([v]) => v).sort((a, b) => b[1] - a[1]).map(([v]) => v);
  window.ballogStep = "첫 화면 그리는 중";
  fillSelect($("#f-brand"), tally("brand"));
  fillSelect($("#f-cover"), tally("cover"));
  const brandRank = (v) => (BRAND_ORDER.indexOf(v) + 1) || BRAND_ORDER.length + 1;
$("#brands").innerHTML = ["", ...tally("brand").sort((a, b) => brandRank(a) - brandRank(b))].map((v) => `<button type="button" data-brand="${esc(v)}" aria-pressed="${v === ""}"><span>${esc(v || "전체")}</span></button>`).join("");
  // 로고는 첫 화면이 다 뜬 뒤에 받는다
  setTimeout(() => { for (const v of tally("brand")) new Image().src = brandLogo(v); }, 2500);
  brandEdges();
  bringView();
  render();
  showIntro();
  // 시작이 끝났다. index.html의 안내(시작 실패)가 떠 있었다면 치운다
  window.ballogUp = true;
  document.getElementById("boot-fail")?.remove();
  // 화면에 넣어 실행해야 열리는 폰(광고 차단 앱)인지 적어 둔다. 다음에는 index.html이 프로그램 읽기를 미리 시작한다
  if (window.ballogInline) localStorage.setItem("ballog-inline", "1"); else localStorage.removeItem("ballog-inline");
  // 저장이 막힌 브라우저에서는 담아 둔 것이 창을 닫으면 사라진다. 저장했다고 믿지 않게 먼저 알린다
  if (memoryOnly) {
    const tell = () => toast("이 브라우저는 저장이 막혀 있어요. 창을 닫으면 담아 둔 것이 사라져요.");
    // 사용법 창이 떠 있으면 가려지니 닫은 뒤에 알린다
    if ($("#intro").open) $("#intro").addEventListener("close", tell, { once: true }); else tell();
  }
}

$("#more").addEventListener("click", () => { state.shown += PAGE_SIZE; renderList(); });
for (const id of ["#q", "#f-brand", "#f-cover", "#f-power", "#f-sort", "#f-spec", "#f-sale", "#f-recent"]) {
  $(id).addEventListener("input", () => { state.shown = PAGE_SIZE; renderList(); });
}
$("#detail").addEventListener("click", (e) => {
  const choice = e.target.closest("[data-pick]");
  if (choice) { setPick({ [choice.dataset.pick]: choice.dataset.value }); return; }
  const baseBall = e.target.closest("[data-pick-base]");
  if (baseBall) { setPick({ base: baseBall.dataset.pickBase }); return; }
  const lineTagBtn = e.target.closest("[data-line-tag]");
  if (lineTagBtn) {
    state.lane.tag = lineTagBtn.dataset.lineTag;
    // 다른 구분의 라인을 보는 것이므로 옮겨 보던 값은 버린다
    state.tune = null;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    // 그 구분으로 저장해 둔 라인이 있으면 저장할 때의 스텝·퍼스널·회전 방향도 함께 되돌린다(My Bag에서 여는 것과 같게)
    const kept = state.lines.find((x) => isLine(x, lineKey(), findBall(state.lane.ball)?.id ?? ""));
    if (kept) { setLine(kept); renderLane(); } else refreshLane();
    return;
  }
  const prepToggle = e.target.closest("[data-prep-toggle]");
  if (prepToggle) {
    const skip = prepSkip(), id = prepToggle.dataset.prepToggle;
    if (skip.has(id)) skip.delete(id); else skip.add(id);
    localStorage.setItem(PREP_KEY, JSON.stringify([...skip]));
    refreshLane();
    return;
  }
  const tryLane = e.target.closest("[data-pick-lane]");
  if (tryLane) {
    // 이미 그 공이 골라져 있으면 이름을 다시 써넣지 않는다. 옮겨 본 자리는 적혀 있는 이름에 묶여 있어, 이름표가 바뀌면 풀린다
    if (findBall(state.lane.ball)?.id !== findBall(tryLane.dataset.pickLane)?.id) state.lane.ball = tryLane.dataset.pickLane;
    state.carried = findBall(tryLane.dataset.pickLane)?.id ?? null;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    location.hash = "lane";
    return;
  }
  const quick = e.target.closest("[data-quick]");
  if (quick) {
    const row = quick.parentElement.scrollLeft;
    $("#lane-ball").value = quick.dataset.quick;
    $("#lane-ball").dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".bag-lines").scrollLeft = row;
    return;
  }
  if (e.target.closest('[data-act="patterns-open"]')) { const list = $(".pattern-more"); list.open = !list.open; return; }
  if (e.target.closest('[data-act="card"]')) { openCard(); return; }
  if (e.target.closest('[data-act="play"]')) { openPlay(); return; }
  if (e.target.closest('[data-act="view3d"]')) { openView3d(); return; }
  const mates = e.target.closest("[data-mates]");
  if (mates) {
    state.profile.mates = Number(mates.dataset.mates);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    drawTune(`[data-mates="${mates.dataset.mates}"]`);
    return;
  }
  const way = e.target.closest("[data-way]");
  if (way) { onWay(way.dataset.way); return; }
  const tune = e.target.closest("[data-tune]");
  if (tune) { onTune(tune.dataset.tune); return; }
  const spare = e.target.closest("[data-pin], [data-spare]");
  if (spare) { onSpare(spare); return; }
  const score = e.target.closest('[data-act="score-add"], [data-act="score-undo"]');
  if (score) { onScore(score.dataset.act); return; }
  const mine = e.target.closest('[data-act="line-save"], [data-act="line-delete"]');
  if (mine) { onMyLine(mine.dataset.act); return; }
  const savedLine = e.target.closest("[data-line]");
  if (savedLine) { openLine(state.lines[Number(savedLine.dataset.line)]); return; }
  const roll = e.target.closest("[data-roll]");
  if (roll) {
    state.profile.axis = Number(roll.dataset.roll);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    for (const btn of document.querySelectorAll(".rolls [data-roll]")) btn.setAttribute("aria-pressed", Number(btn.dataset.roll) === state.profile.axis);
    refreshLane();
    return;
  }
  const walk = e.target.closest("[data-walk]");
  if (walk) {
    state.profile.walk = walk.dataset.walk;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    for (const btn of document.querySelectorAll("[data-walk]")) btn.setAttribute("aria-pressed", (btn.dataset.walk === "straight") === !walkDrift());
    refreshLane();
    return;
  }
  const hand = e.target.closest("[data-hand]");
  if (hand) {
    state.profile.hand = hand.dataset.hand;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    for (const btn of hand.parentElement.children) btn.setAttribute("aria-pressed", btn === hand);
    // 퍼스널 넘버 설명의 발도 손에 맞춘다
    for (const note of document.querySelectorAll("label.gap small")) note.textContent = gapNote();
    refreshLane();
    return;
  }
  if (e.target.closest('.lane-svg, [data-act="roll"]')) { rollBall($(".lane-svg")); return; }
  const go = e.target.closest("[data-go]");
  if (go) { glideTo($(go.dataset.go)); return; }
  if (e.target.closest('[data-act="to-line"]')) { glideTo($(".lane-view")); return; }
  const patternTool = e.target.closest('[data-pattern-view], [data-pattern-mode], [data-pattern-add], [data-pattern-remove], [data-pattern-edit], [data-act="maker-open"]');
  if (patternTool) { onPatternClick(patternTool); return; }
  const pattern = e.target.closest("[data-preset]");
  if (pattern) { applyPreset(pattern.dataset.preset); return; }
  if (e.target.closest('[data-act="use-profile"]')) {
    useProfileValues();
    renderLane();
    return;
  }
  const versus = e.target.closest("[data-vs]");
  if (versus) {
    location.hash = `vs=${[...state.comparing, versus.dataset.vs].join(",")}`;
    return;
  }
  const picked = e.target.closest("[data-ball]");
  if (picked) {
    state.lane.ball = picked.dataset.ball;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    renderLane();
    return;
  }
  const spec = e.target.closest(".spec-box.by-weight");
  closeSpecs(spec);
  if (spec) { spec.setAttribute("aria-expanded", String(spec.classList.toggle("open"))); return; }
  if (e.target.classList.contains("core-img")) { e.target.classList.toggle("zoom"); return; }
  if (e.target.id === "wish-toggle") {
    const id = state.shownId, on = !state.wish.has(id), before = [...state.wish];
    if (on) state.wish.add(id); else state.wish.delete(id);
    localStorage.setItem(WISH_KEY, JSON.stringify([...state.wish]));
    e.target.setAttribute("aria-pressed", on);
    e.target.textContent = on ? "찜 빼기" : "찜하기";
    $("#wish-note").innerHTML = on ? 'My Bag의 ‘찜한 공’에 담았어요. <a href="#bag">보러 가기</a>' : "";
    renderList();
    if (!on) toast("찜에서 뺐어요", () => { state.wish = new Set(putBack([...state.wish], before, id)); localStorage.setItem(WISH_KEY, JSON.stringify([...state.wish])); render(); });
    return;
  }
  const care = e.target.closest("[data-games], [data-care]");
  if (care) { onCare(care.dataset); return; }
  if (e.target.id !== "bag-toggle") return;
  // 화면이 바뀌는 중에 눌러도 눈에 보이는 공으로 친다
  const id = state.shownId;
  const before = [...state.bag], had = state.bag.has(id), { name, ko } = state.byId.get(id);
  if (had) state.bag.delete(id); else state.bag.add(id);
  const keep = () => { localStorage.setItem(BAG_KEY, JSON.stringify([...state.bag])); render(); };
  keep();
  $("#bag-toggle")?.focus({ preventScroll: true });
  const what = `${name}${josa(ko || name, "을", "를")}`;
  if (had) toast(`${what} My Bag에서 뺐어요`, () => { state.bag = new Set(putBack([...state.bag], before, id)); keep(); }); else toast(`${what} My Bag에 담았어요`);
});
$("#maker").addEventListener("click", onMakerClick);
$("#photo-alert").addEventListener("click", (e) => {
  const { act } = e.target.dataset;
  if (!act) return;
  $("#photo-alert").close();
  if (act === "photo-manual") {
    state.draft.way = "rows";
    $("#maker").innerHTML = makerBody();
  } else {
    $("#np-photo").value = "";
    $("#np-photo").click();
  }
});
$("#maker").addEventListener("input", onMakerInput);
$("#detail").addEventListener("input", (e) => {
  if (onPatternInput(e.target)) return;
  if (e.target.dataset.note) { onNote(); return; }
  if (e.target.id === "vs-pick") {
    $("#vs-suggest").innerHTML = suggestions(e.target.value, "vs", state.comparing);
    return;
  }
  if (e.target.id.startsWith("lane-")) onLaneInput(e);
});
$("#detail").addEventListener("submit", (e) => e.preventDefault());
$("#detail").addEventListener("change", (e) => {
  if (e.target.id === "sim-sale") state.simSale = e.target.checked;
  else if (e.target.id === "sim-other") state.simOther = e.target.checked;
  else return;
  renderDetail();
});
document.addEventListener("error", (e) => {
  if (e.target instanceof HTMLImageElement && e.target.classList.contains("core-img")) { e.target.remove(); return; }
  if (e.target instanceof HTMLImageElement && e.target.classList.contains("ball")) {
    const blank = document.createElement("span");
    blank.className = e.target.className + " none";
    blank.setAttribute("aria-hidden", "true");
    e.target.replaceWith(blank);
  }
}, true);
$("#filter-toggle").addEventListener("click", () => {
  const open = $("#filter-panel").hidden;
  $("#filter-panel").hidden = !open;
  $("#filter-toggle").setAttribute("aria-expanded", String(open));
});
$("#feeds").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  state.feed = btn.dataset.feed;
  state.shown = PAGE_SIZE;
  // 최신순을 누르면 필터에서 고른 다른 정렬(가격순 등)은 푼다. 안 그러면 눌러도 순서가 안 바뀐다
  if (btn.dataset.feed === "new" && $("#f-sort").value) { $("#f-sort").value = ""; $("#f-sort").dispatchEvent(new Event("input", { bubbles: true })); $("#f-sort").dispatchEvent(new Event("change", { bubbles: true })); }
  renderList();
});
$("#filter-chips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  if (chip.dataset.check) $(chip.dataset.check).checked = !$(chip.dataset.check).checked;
  else if (MULTI.includes(chip.dataset.sel)) {
    // 전체를 누르면 다 풀고, 나머지는 누를 때마다 넣었다 뺀다
    const now = picked(chip.dataset.sel), value = chip.dataset.val;
    setPicked(chip.dataset.sel, !value ? [] : now.includes(value) ? now.filter((v) => v !== value) : [...now, value]);
  } else $(chip.dataset.sel).value = chip.getAttribute("aria-pressed") === "true" && ["#f-sort", "#f-budget"].includes(chip.dataset.sel) ? "" : chip.dataset.val;
  state.shown = PAGE_SIZE;
  renderList();
});
$("#active-chips").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-drop]");
  if (!chip) return;
  dropFilter(chip.dataset.drop);
  state.shown = PAGE_SIZE;
  renderList();
});
// 목록을 많이 내렸을 때만 보이는 맨 위로 버튼
window.addEventListener("scroll", () => { $("#to-top").hidden = !(document.body.dataset.view === "list" && window.scrollY > 1400); }, { passive: true });
$("#to-top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: calmMotion() ? "auto" : "smooth" }));
$("#filter-done").addEventListener("click", () => {
  $("#filter-toggle").click();
  $("#count").scrollIntoView({ block: "start" });
});
$("#filter-reset").addEventListener("click", () => {
  for (const id of MULTI) setPicked(id, []);
  $("#f-sort").value = "";
  $("#f-budget").value = "";
  $("#f-sale").checked = false;
  $("#f-spec").checked = false;
  $("#f-recent").checked = true;
  state.shown = PAGE_SIZE;
  renderList();
});
$("#bagbar").addEventListener("input", (e) => {
  const key = { "me-speed": "speed", "me-rpm": "rpm" }[e.target.id];
  if (!key) return;
  state.profile[key] = e.target.value;
  // 회전수를 직접 적으면 스타일로 넣은 어림값이 아니다
  if (key === "rpm") delete state.profile.guess;
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
  if (Number(e.target.value) > 0) {
    state.lane[key] = e.target.value;
    if (key === "rpm") delete state.lane.rpmGuess;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  }
  $("#me-note").textContent = profileNote();
  refreshBagPaths();
  $("#me-balance").innerHTML = balanceNote(state.profile.speed, state.profile.rpm);
  $("#me-sum").textContent = profileLine();
});
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// 공마다 적는 지공 메모. 지공은 라인 계산에 쓰지 않는다(USBC 시험에서 핀-PAP 3 3/8인치와 5인치가 거의 같게 굴렀다)
const NOTE_FIELDS = [["pap", "PAP", "예: 옆 5 1/4, 위 3/8", 40], ["layout", "레이아웃", "예: 5 x 4 x 2", 40], ["surface", "지금 표면", "", 40], ["memo", "메모", "지공한 날처럼 남길 것", 200]];

// 표면 손질은 스톰 60~80게임, 모티브 50게임쯤, 기름 빼기는 30~50게임마다가 권장이라 가장 이른 때에 알린다
const CARE = [["sand", "표면 손질", "손질했어요"], ["oil", "기름 빼기", "기름 뺐어요"]];
const careEvery = (b, key) => (b.cover === "폴리에스터" ? 0 : key === "sand" ? (b.brand === "Motiv" ? 50 : 60) : b.cover === "우레탄" ? 0 : 30);
const careDue = (b) => CARE.filter(([key]) => careEvery(b, key) && (state.notes[b.id]?.[key] ?? 0) >= careEvery(b, key)).map(([, name]) => name);

function careCard(b) {
  const note = state.notes[b.id] ?? {}, rows = CARE.filter(([key]) => careEvery(b, key));
  if (!rows.length) return "";
  return `<div class="care" id="care"><div class="care-top"><h2>공 관리</h2><span>모두 <b>${note.games ?? 0}</b>게임</span></div>
    <div class="care-add"><button type="button" data-games="-1" aria-label="1게임 빼기">−1</button><button type="button" data-games="1">+1게임</button><button type="button" data-games="3">+3게임</button></div>
    ${rows.map(([key, name, done]) => { const n = note[key] ?? 0, every = careEvery(b, key), due = n >= every; const at = note[`${key}At`] ? new Date(note[`${key}At`]) : null; return `<div class="care-row${due ? " due" : ""}"><p>${name}<b>${due ? "할 때예요" : `${every - n}게임 남음`}</b>${at ? `<small>마지막 ${at.getMonth() + 1}월 ${at.getDate()}일</small>` : ""}</p><progress max="${every}" value="${Math.min(n, every)}"></progress><button type="button" data-care="${key}">${done}</button></div>`; }).join("")}
    ${tip("care", "친 게임 수를 넣으면 때를 알려 드려요.", `${b.brand === "Motiv" ? '<a href="https://www.motivbowling.com/resources/ball-maintenance.html" target="_blank" rel="noopener">모티브</a>는 50게임쯤' : '<a href="https://www.stormbowling.com/storm-bowling-ball-care-and-maintenance-guide" target="_blank" rel="noopener">스톰</a>은 60~80게임'}마다 표면을 손질하라고 해요. 기름은 보통 30~50게임마다 빼고, 칠 때마다 닦아 주는 게 먼저예요.`)}</div>`;
}

function onCare({ games, care }) {
  const id = state.shownId, before = state.notes[id], note = { ...before };
  // Was: 손질하지 않았다면 지금 몇 게임인지. 되돌릴 때 쓴다
  if (care) { note[`${care}Was`] = note[care] ?? 0; note[`${care}WasAt`] = note[`${care}At`] ?? 0; note[care] = 0; note[`${care}At`] = Date.now(); }
  // 0으로 돌아온 칸은 지운다(손질한 때가 적힌 칸은 0이 뜻이 있으므로 둔다). +1 했다가 −1 하면 누르기 전과 똑같아야 한다
  else for (const key of ["games", "sand", "oil"]) { note[key] = Math.max(0, (note[key] ?? 0) + Number(games)); if (`${key}Was` in note) note[`${key}Was`] = Math.max(0, note[`${key}Was`] + Number(games)); if (!note[key] && !(`${key}At` in note)) delete note[key]; }
  const keep = (value) => {
    if (value) state.notes[id] = value; else delete state.notes[id];
    localStorage.setItem(NOTE_KEY, JSON.stringify(state.notes));
    // 그 사이 다른 공 화면으로 갔으면 그 화면의 관리 칸은 건드리지 않는다
    if ($("#care") && state.shownId === id) $("#care").outerHTML = careCard(state.byId.get(id));
    if ($("#worn-note") && state.shownId === id) $("#worn-note").textContent = wornNote(id);
    if (state.shownId === id) refreshBallCalc();
    // 손질을 오일 패턴 화면에서 되돌리면 그 화면의 라인도 이 표면으로 다시 계산한다
    if (document.body.dataset.view !== "list" && $("#lane-out")) refreshLaneKeep();
    // 첫 화면의 손질 알림과 My Bag 카드의 손질 표시도 같은 기록을 본다
    if (document.body.dataset.view === "list") renderList(); else $("#quick").innerHTML = quickRow();
  };
  keep(Object.keys(note).length ? note : undefined);
  // 되돌릴 때는 그 손질만 무른다. 그 사이 더한 게임 수와 적은 메모는 그대로 둔다
  if (care) toast(`${CARE.find(([key]) => key === care)[1]} 기록했어요. 0게임부터 다시 셀게요`, () => {
    // 손질 뒤 더하거나 뺀 게임 수는 전체 게임 수의 변화로 센다(손질한 칸은 0에서 더 내려가지 못해 뺀 것이 안 남는다)
    const now = { ...state.notes[id] }, at = before?.[`${care}At`];
    now[care] = now[`${care}Was`] ?? before?.[care] ?? 0;
    delete now[`${care}Was`];
    delete now[`${care}WasAt`];
    if (at) now[`${care}At`] = at; else delete now[`${care}At`];
    // 손질 전에 없던 칸은 0으로 남기지 않고 다시 없앤다
    if (!now[care] && !at) delete now[care];
    keep(Object.keys(now).length ? now : undefined);
  });
}

// 표면 손질 뒤 친 게임 수 때문에 라인 계산이 다른 방수를 쓰고 있으면 그렇다고 알린다
function wornNote(id) {
  const b = state.byId.get(id), note = state.notes[id], games = note?.sand ?? 0, now = b && surfaceNow(b);
  if (!b || !now || now.polished || now.grit === null) return "";
  const pick = surfacePick(note?.surface), start = Number(pick) || b.grit, about = Math.round(now.grit / 100) * 100;
  if (now.grit === start) return "";
  // 손질한 기록이 없는 공은 쓰던 공으로 본다(wearGames). 새 공이면 어떻게 알리는지 함께 적는다
  return readAsUsed(b)
    ? `손질한 기록이 없는 공은 쓰던 공으로 봐요(${USED_GAMES}게임쯤 친 표면${games ? `에 기록한 ${games}게임을 더해요` : ""}). 라인은 ${start}방이 아니라 약 ${about}방으로 계산해요. 새 공이거나 막 손질했으면 위의 지금 표면에서 방수를 고르거나, 공 관리에서 손질했어요를 눌러 주세요.`
    : `표면 손질 뒤 ${games}게임을 쳐서, 라인은 ${start}방이 아니라 약 ${about}방으로 계산해요. 굴리면 표면이 매끈해지기 때문이에요(어림값).`;
}

function noteCard(id) {
  const note = state.notes[id];
  // PAP는 손에서 나오는 값이라 보통 공마다 같다. 다른 공에 적었으면 가져온다
  const pap = note && "pap" in note ? "" : Object.values(state.notes).find((x) => x.pap)?.pap ?? "";
  const field = ([key, label, hint, max]) => {
    if (key === "surface") return `<label>${label}<select data-note="surface">${SURFACES.map(([v, t]) => `<option value="${v}"${v === surfacePick(note?.surface) ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
    const value = esc(note?.[key] ?? (key === "pap" ? pap : "")), common = `data-note="${key}" maxlength="${max}" placeholder="${hint}" autocomplete="off" spellcheck="false"`;
    return `<label>${label}${key === "memo" ? `<textarea rows="2" ${common}>${value}</textarea>` : `<input type="text" ${common} value="${value}">`}</label>`;
  };
  return `<div class="drill"><h2>지공 메모</h2>${NOTE_FIELDS.map(field).join("")}<p class="note" id="worn-note">${wornNote(id)}</p><p class="note" id="drill-note" aria-live="polite">${pap ? "PAP는 다른 공에 적은 걸 가져왔어요." : "적으면 바로 저장돼요. 지금 표면은 마지막으로 문지른 방수를 고르세요. 그 뒤 친 게임 수는 위의 공 관리에서 세요."}</p></div>`;
}

function onNote() {
  const id = state.shownId, note = Object.fromEntries([...document.querySelectorAll("[data-note]")].map((el) => [el.dataset.note, el.value.trim()]));
  // 지금 표면을 글로 적어 둔 예전 메모는, 고르기를 건드리지 않았으면 적은 그대로 둔다
  const wrote = state.notes[id]?.surface;
  if (wrote && note.surface === surfacePick(wrote)) note.surface = wrote;
  // 다른 표면을 골랐다가 공장 표면으로 되돌린 것은 값으로 남긴다. 빈칸이면 기록을 되살릴 때 '고른 적 없음'과 구분되지 않아 옛 값이 남는다
  else if (wrote && note.surface === "") note.surface = "factory";
  // 메모 칸이 아닌 값(게임 수, 손질한 시각)은 그대로 둔다
  const kept = Object.fromEntries(Object.entries(state.notes[id] ?? {}).filter(([key]) => !NOTE_FIELDS.some(([field]) => field === key))), all = { ...kept, ...note };
  if (Object.values(all).some(Boolean)) state.notes[id] = all; else delete state.notes[id];
  localStorage.setItem(NOTE_KEY, JSON.stringify(state.notes));
  $("#drill-note").textContent = "저장했어요.";
  $("#worn-note").textContent = wornNote(id);
  refreshBallCalc();
}

// 기록 전부를 압축해 링크에 담는다. 서버에는 아무것도 보내지 않는다
async function packRecords() {
  const { hidden, added, mine } = state.patterns;
  const data = { bag: [...state.bag], wish: [...state.wish], lines: state.lines, notes: state.notes, profile: state.profile, patterns: { hidden, added, mine } };
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream("deflate"));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

const numIn = (v, lo, hi) => (Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
const textIn = (v) => (typeof v === "string" ? v.slice(0, 80) : "");

// 링크는 누구나 만들 수 있으므로 아는 값만, 맞는 범위일 때만 받는다
async function unpackRecords(code) {
  const raw = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const data = JSON.parse(new TextDecoder().decode(await pipe(raw, new DecompressionStream("deflate"))));
  const balls = (list) => (list ?? []).filter((id) => state.byId.has(id));
  const mine = (data.patterns?.mine ?? []).map((p) => {
    // 모자라거나 깨진 줄을 여기서 지우지 않는다. 지우면 남은 줄만으로 검사를 통과해, 오일이 빠진 패턴이 말없이 들어온다. soundRows가 그런 패턴을 통째로 거른다
    // 전진이나 후진 가운데 하나라도 적혀 있으면 로드 표가 있는 패턴이다(f가 false·0이라고 표를 통째로 빼면 길이만 넣은 패턴으로 둔갑한다)
    // 목록이 아예 없으면 빈 목록, 목록이 아닌 모양이면 그대로 넘겨 soundRows가 거르게 한다(빈 목록으로 바꾸면 그쪽 오일이 사라진 채 들어온다)
    const rows = (list) => (list === undefined || list === null ? [] : !Array.isArray(list) ? list : list.map((row) => (Array.isArray(row) ? row.map((v) => (v === null ? null : Number(v))) : row)));
    const optional = (v, lo, hi) => (v === "" || v === null || v === undefined ? "" : numIn(v, lo, hi) ?? "");
    return { k: /^my-\d{1,16}$/.test(p.k) ? p.k : "", name: textIn(p.name), kind: textIn(p.kind), ...(p.level && { level: textIn(p.level) }), mine: true, length: numIn(p.length, 20, 60), volume: optional(p.volume, 0, 60), ratio: optional(p.ratio, 0, 100), ...((p.f != null || p.r != null) && { f: rows(p.f), r: rows(p.r) }) };
  }).filter((p) => p.k && p.name && p.length && soundRows(p));
  const known = new Set([...state.presets, ...mine].map((p) => p.k));
  // 도감에 없는 공의 라인은 받지 않는다. 공 번호를 비워 받으면 같은 패턴의 그런 라인들이 '공 안 고름' 한 줄로 합쳐져 숫자가 사라진다
  const gone = (id) => typeof id === "string" && id !== "" && !state.byId.has(id);
  const lines = (data.lines ?? []).filter((x) => x && !gone(x.ball)).map((x) => {
    const ball = state.byId.get(x.ball), board = (v) => numIn(v, 1, 39);
    const games = (Array.isArray(x.games) ? x.games : []).filter((g) => typeof g?.s === "number").map((g) => ({ d: textIn(g.d), s: g.s, ...(Number.isFinite(g.c) && g.c > 0 && { c: g.c }), ...(Number.isFinite(g.t) && g.t > 0 && { t: g.t }) })).filter((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.d) && Number.isInteger(g.s) && g.s >= 0 && g.s <= 300).slice(-60);
    const lane = { preset: /^[\w-]{1,40}$/.test(x.lane?.preset ?? "") ? x.lane.preset : "custom", length: numIn(x.lane?.length, 20, 60), volume: (x.lane?.volume || "") && (numIn(x.lane.volume, 0, 60) ?? ""), ratio: (x.lane?.ratio || "") && (numIn(x.lane.ratio, 0, 100) ?? ""), speed: clamp(Number(x.lane?.speed) || LANE_DEFAULT.speed, 15, 36), rpm: clamp(Number(x.lane?.rpm) || LANE_DEFAULT.rpm, 100, 650), sale: x.lane?.sale !== false, ball: ball?.label ?? "", ...(x.lane?.rpmGuess === true && { rpmGuess: true }) };
    // 저장할 때의 퍼스널 넘버·스텝·회전 방향도 아는 값만 받는다
    const t = x.throw ?? {}, thrown = { ...(numIn(t.gap, 2, 14) && { gap: numIn(t.gap, 2, 14) }), ...((t.walk === "angle" || t.walk === "straight") && { walk: t.walk }), ...(ROLLS.some(([deg]) => deg === Number(t.axis)) && { axis: Number(t.axis) }) };
    const tag = LINE_TAGS.some(([k]) => k && k === x.tag) ? x.tag : "";
    return { key: textIn(x.key), ...(tag && { tag }), ball: ball?.id ?? "", ballName: ball?.name ?? "", ballLabel: ball?.label ?? "", pattern: textIn(x.pattern), lane, ...(Object.keys(thrown).length && { throw: thrown }), stand: board(x.stand), arrow: board(x.arrow), breakBoard: board(x.breakBoard), calc: { stand: board(x.calc?.stand), arrow: board(x.calc?.arrow), ...((x.calc?.walk === "angle" || x.calc?.walk === "straight") && { walk: x.calc.walk }) }, ...(x.model === MODEL_V && { model: MODEL_V }), ...(x.tried === MODEL_V && { tried: MODEL_V }), ...(games.length && { games }) };
  }).filter((x) => /^[LR]\|/.test(x.key) && x.stand && x.arrow && x.breakBoard && x.calc.stand && x.calc.arrow && x.lane.length && x.lane.speed && x.lane.rpm).map(fixKey);
  const merged = mergeLines(lines);
  const p = data.profile ?? {}, profile = {};
  for (const [key, lo, hi] of [["speed", 15, 36], ["rpm", 100, 650], ["gap", 2, 14], ["axis", 20, 70], ["weight", 13, 16]]) if (numIn(p[key], lo, hi)) profile[key] = numIn(p[key], lo, hi);
  // 회전 방향은 화면에서 고를 수 있는 값만 받는다. 다른 값이면 롤 비교가 엉뚱한 롤을 고른 것으로 본다
  if (!ROLLS.some(([deg]) => deg === profile.axis)) delete profile.axis;
  if (p.hand === "left" || p.hand === "right") profile.hand = p.hand;
  if (p.walk === "angle" || p.walk === "straight") profile.walk = p.walk;
  // 같은 레인에서 같은 손으로 치는 사람 수(게임이 지나면 옮길 자리의 계산에 쓴다)
  if ([1, 3, 5, 10].includes(p.mates)) profile.mates = p.mates;
  // 회전수가 스타일로 넣은 어림값이면 그 표시도 함께 옮긴다(그 스타일의 값과 같을 때만)
  const style = STYLES.find(([key]) => key === p.style);
  if (style && p.guess === true && profile.rpm === style[2]) { profile.style = p.style; profile.guess = true; }
  const keys = (list) => (list ?? []).filter((k) => known.has(k));
  const notes = Object.fromEntries(balls(Object.keys(data.notes ?? {})).map((id) => [id, Object.fromEntries(NOTE_FIELDS.map(([key, , , max]) => { const v = data.notes[id]?.[key]; return [key, typeof v === "string" ? v.slice(0, max) : ""]; }).concat(["games", "sand", "oil"].flatMap((key) => { const v = numIn(data.notes[id]?.[key], 0, 9999); return v === null ? [] : [[key, v]]; })).concat(["sandAt", "oilAt"].flatMap((key) => { const v = numIn(data.notes[id]?.[key], 1, 4e12); return v === null ? [] : [[key, v]]; })))]));
  const count = (list) => (list ?? []).filter(gone).length;
  const lost = { balls: new Set([...(data.bag ?? []), ...(data.wish ?? [])].filter(gone)).size, lines: (data.lines ?? []).filter((x) => x && gone(x.ball)).length, notes: count(Object.keys(data.notes ?? {})) };
  return { bag: balls(data.bag), wish: balls(data.wish), lines: merged, notes, profile, lost, patterns: { mine, hidden: keys(data.patterns?.hidden), added: keys(data.patterns?.added) } };
}

async function renderRestore(code) {
  document.body.dataset.view = "detail";
  document.title = "기록 불러오기, Ballog";
  const el = $("#detail");
  const got = await unpackRecords(code).catch(() => null);
  // 푸는 사이 다른 화면으로 옮겼으면 그 화면을 덮지 않는다(그 사이 다른 화면으로 옮겼으면 이 결과는 버린다)
  if (new URLSearchParams(location.hash.slice(1)).get("save") !== code) return;
  if (!got) {
    el.innerHTML = '<header class="lane-head"><h1>기록 불러오기</h1><p class="lead">링크가 잘렸거나 잘못됐어요. 백업한 링크를 끝까지 복사했는지 확인해 주세요.</p></header><a class="ghost" href="#bag">My Bag으로</a>';
    return;
  }
  const facts = [["My Bag", `${got.bag.length}개`], ["찜", `${got.wish.length}개`], ["내 라인", `${got.lines.length}개`], ["지공 메모", `${Object.keys(got.notes).length}개`], ["직접 만든 패턴", `${got.patterns.mine.length}개`], ["구속, 회전수", got.profile.speed && got.profile.rpm ? `${got.profile.speed}km/h, ${rpmText(got.profile.rpm, got.profile.guess)}` : "없음"]];
  el.innerHTML = `<header class="lane-head"><h1>기록 불러오기</h1><p class="lead">이 링크에 들어 있는 기록이에요. 이 기기에만 있는 기록은 그대로 둬요.</p></header>
    <dl class="traits">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${got.lost.balls + got.lost.lines + got.lost.notes ? `<p class="note" id="restore-lost">지금 도감에 없는 공이라 가져오지 못하는 것이 있어요: ${[got.lost.balls && `공 ${got.lost.balls}개`, got.lost.lines && `라인 ${got.lost.lines}개`, got.lost.notes && `공 메모 ${got.lost.notes}개`].filter(Boolean).join(", ")}.</p>` : ""}
    <p class="note">같은 라인이 양쪽에 있으면 스탠스 숫자는 링크의 것으로 바뀌고, 점수는 합쳐요. 공 관리 게임 수는 더 큰 쪽(손질은 더 나중 쪽)을 남겨요. 공 메모의 글과 내 투구(구속, 회전수, 손, 퍼스널 넘버), 그리고 양쪽에 다 있는 내 패턴은 링크에 적힌 것으로 바뀌어요.</p>
    <div class="actions"><button type="button" class="primary" id="restore">이 기기에 넣기</button></div>`;
  $("#restore").addEventListener("click", () => {
    const join = (a, b) => [...new Set([...a, ...b])];
    state.bag = new Set(join(state.bag, got.bag));
    state.wish = new Set(join(state.wish, got.wish));
    // 같은 라인은 링크의 숫자를 쓰되 점수는 양쪽 것을 합친다. 예전 백업을 다시 넣어도 그 뒤에 적은 점수가 남는다
    state.lines = mergeLines([...got.lines.map((y) => { const mine = state.lines.find((x) => isLine(x, y.key, y.ball, y.tag ?? "")); const games = joinGames(y.games, mine?.games); return { ...y, ...(games.length && { games }) }; }), ...state.lines.filter((x) => !got.lines.some((y) => isLine(y, x.key, x.ball, x.tag ?? "")))]);
    // 공 메모: 글은 링크에 적힌 것이 있으면 그것을, 게임 수와 손질한 때는 더 큰(나중) 쪽을 남긴다
    for (const [id, theirs] of Object.entries(got.notes)) {
      const mine = state.notes[id] ?? {}, next = { ...mine };
      for (const [key, value] of Object.entries(theirs)) next[key] = typeof value === "number" ? Math.max(value, typeof mine[key] === "number" ? mine[key] : 0) : value || mine[key] || "";
      // 손질 뒤 게임 수는 더 나중에 손질한 쪽의 값이 맞다. 손질한 때가 같거나 둘 다 없을 때만 큰 쪽
      for (const key of ["sand", "oil"]) {
        const mineAt = mine[`${key}At`] ?? 0, theirAt = theirs[`${key}At`] ?? 0;
        if (mineAt > theirAt && typeof mine[key] === "number") next[key] = mine[key];
        else if (theirAt > mineAt && typeof theirs[key] === "number") next[key] = theirs[key];
      }
      state.notes[id] = next;
    }
    // 받은 회전수가 직접 적은 값이면, 이 기기에 남아 있던 '스타일로 넣은 어림값' 표시를 지운다
    if ("rpm" in got.profile && !got.profile.guess) delete state.profile.guess;
    Object.assign(state.profile, got.profile);
    Object.assign(state.lane, got.profile.speed && { speed: got.profile.speed }, got.profile.rpm && { rpm: got.profile.rpm });
    if (got.profile.rpm) { if (got.profile.guess) state.lane.rpmGuess = true; else delete state.lane.rpmGuess; }
    const p = state.patterns;
    p.mine = [...got.patterns.mine, ...p.mine.filter((m) => !got.patterns.mine.some((n) => n.k === m.k))];
    p.added = join(p.added, got.patterns.added);
    p.hidden = join(p.hidden, got.patterns.hidden);
    // 지금 고른 패턴이 링크의 것으로 바뀌었으면 레인의 길이·오일량·비율도 그 값으로 맞춘다(안 맞추면 새로 고치기 전까지 옛 숫자로 계산한다)
    const current = allPatterns().find((x) => x.k === state.lane.preset);
    if (current) Object.assign(state.lane, { length: current.length, volume: current.volume, ratio: current.ratio });
    for (const [key, value] of [[BAG_KEY, [...state.bag]], [WISH_KEY, [...state.wish]], [LINES_KEY, state.lines], [NOTE_KEY, state.notes], [PROFILE_KEY, state.profile], [LANE_KEY, state.lane]]) localStorage.setItem(key, JSON.stringify(value));
    savePatterns();
    location.hash = "bag";
  });
}

async function showLink(url, done) {
  const copied = await navigator.clipboard?.writeText(url).then(() => true, () => false);
  const out = $("#share-out");
  // 링크를 만드는 사이 다른 화면으로 넘어갔으면 복사됐다는 것만 알린다
  if (!out) { if (copied) toast("링크를 복사했어요"); return; }
  out.innerHTML = `${copied ? done : "아래 링크를 길게 눌러 복사하세요."}<input type="text" readonly value="${esc(url)}" aria-label="복사할 링크">`;
}

// 화면 색: 기기 설정 따라가기(auto), 화이트(light), 블랙(dark). 고르지 않았으면 폰은 기기 설정을 따라가고 컴퓨터는 블랙이다
const THEME_KEY = "bowling-theme";
const lightPref = matchMedia("(prefers-color-scheme: light)");
// 기본값은 처음 열 때 한 번만 정한다. 창 폭을 바꿔도 화면 색과 고른 표시가 어긋나지 않는다
// index.html이 첫 칠을 할 때 정한 값을 그대로 쓴다(그 사이 창 폭이 바뀌어도 화면 색과 선택 표시가 같다)
const THEME_DEFAULT = document.documentElement.dataset.themeDefault || (matchMedia("(max-width: 640px), (pointer: coarse)").matches ? "auto" : "dark");
const themeMode = () => localStorage.getItem(THEME_KEY) || THEME_DEFAULT;
function applyTheme() {
  const mode = themeMode(), light = mode === "light" || (mode === "auto" && lightPref.matches);
  if (light) document.documentElement.dataset.theme = "light"; else delete document.documentElement.dataset.theme;
  $('meta[name="theme-color"]').content = light ? "#ffffff" : "#000000";
  $(".theme-switch")?.setAttribute("aria-checked", String(!light));
  // 로고가 떠 있거나 받는 중인 브랜드는 이 색에 맞는 그림으로 다시 받는다
  for (const btn of document.querySelectorAll("#brands button[data-logo]")) showLogo(btn);
}
// 색을 바꿀 때 옛 화면과 새 화면을 겹쳐서 넘긴다. 그 기능이 없는 브라우저나 움직임을 줄인 기기에서는 바로 바꾼다
function swapTheme() {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) { applyTheme(); return; }
  const root = document.documentElement;
  root.classList.add("theme-swap");
  // 넘어가는 중에 또 바꾸면 앞 전환이 취소되며 끝난다. 가장 나중 전환이 끝났을 때만 표시를 지운다
  const move = swapTheme.last = document.startViewTransition(applyTheme), done = () => { if (swapTheme.last === move) root.classList.remove("theme-swap"); };
  // 탭이 가려져 있으면 브라우저가 전환을 취소한다. 색은 이미 바뀌었으니 그 실패는 조용히 넘긴다
  move.ready.catch(() => {});
  move.finished.then(done, done);
}
lightPref.addEventListener("change", swapTheme);
// 맨 위의 스위치: 지금 보이는 색의 반대로 바꾼다. 기기 설정을 따르던 것은 여기서 고른 색으로 고정된다
$(".theme-switch")?.addEventListener("click", () => {
  // 화면이 아니라 저장된 값으로 지금 색을 판단한다. 넘어가는 중에 또 눌러도 한 번도 안 씹힌다
  const mode = themeMode(), light = mode === "light" || (mode === "auto" && lightPref.matches);
  localStorage.setItem(THEME_KEY, light ? "dark" : "light");
  swapTheme();
});
// 첫 칠 뒤 앱이 뜨기 전에 기기 설정이 바뀌었을 수 있으니 한 번 맞춘다
applyTheme();

document.addEventListener("click", (e) => {
  if (e.target.closest("#my-paths [data-paths-profile]")) {
    useProfileValues();
    refreshBagPaths();
    return;
  }
  const pathKey = e.target.closest("#my-paths [data-path]");
  if (pathKey) {
    const id = pathKey.dataset.path;
    if (!state.paths.delete(id)) state.paths.add(id);
    refreshBagPaths();
    // 다시 그리면 누른 버튼이 새로 만들어지므로 초점을 돌려준다(키보드로 이어서 고를 수 있게)
    $(`#my-paths [data-path="${id}"]`)?.focus({ preventScroll: true });
    return;
  }
  const quick = e.target.closest(".quick [data-open-line]");
  if (quick) { setLine(state.lines[Number(quick.dataset.openLine)]); location.hash = "lane"; return; }
  if (!e.target.closest("[data-quick-play]")) return;
  location.hash = "lane";
  // 오일 패턴 화면이 그려진 다음에 연다
  const open = (left) => { const btn = $(".play-open"); if (btn) btn.click(); else if (left) setTimeout(open, 120, left - 1); };
  setTimeout(open, 200, 20);
});

document.querySelector(".top-tools").addEventListener("click", (e) => {
  const act = e.target.closest("[data-top]")?.dataset.top;
  if (act === "help") openIntro();
  else if (act === "wish") {
    const show = () => glideTo($("#wish-sec"));
    if (location.hash === "#bag") show();
    else { location.hash = "bag"; setTimeout(show, 350); }
  } else if (act === "search") {
    location.hash = "";
    // 다른 화면에서 넘어오면 목록이 그려진 뒤에야 커서를 둘 수 있다. 그려지는 동안 커서를 뺏길 수 있어 몇 번 다시 둔다
    const go = (left) => {
      // 그사이 다른 화면으로 넘어갔으면 그만둔다
      if (location.hash.length > 1) return;
      if (document.body.dataset.view === "list" && document.activeElement !== $("#q")) { window.scrollTo(0, 0); $("#q").focus({ preventScroll: true }); }
      if (left) setTimeout(go, 250, left - 1);
    };
    setTimeout(go, 150, 5);
  }
});

// 열거나 새로 고칠 때마다 사용법을 띄운다. '오늘 하루 안 보기'를 누른 날에만 안 나온다. 받은 링크로 들어왔을 때는 그 내용을 먼저 보여 준다
// 투구 스타일로 넣는 회전수의 시작값(RPM). 잰 통계가 아니라 어림이다: 아대는 스트로커(200~300)와 비슷하거나 낮다는 주인의 말로,
// 덤리스와 투핸드는 유형별 안내 범위(크랭커 400~600+, 투핸드 500~700+)의 아래쪽으로 잡았다. 같은 스타일이어도 사람마다 다르다
const STYLES = [["wrist", "아대", 230], ["thumbless", "덤리스", 430], ["two", "투핸드", 520]];
const styleOf = () => STYLES.find(([key]) => key === state.profile.style);
// 회전수가 스타일로 넣은 어림값 그대로인지(직접 적거나 재면 아니다)
const rpmGuessed = () => Boolean(state.profile.guess && styleOf() && Number(state.profile.rpm) === styleOf()[2]);
const guessNote = () => `회전수 ${styleOf()[2]} RPM은 투구 스타일(${styleOf()[1]})로 넣은 어림값이에요. 같은 스타일이어도 사람마다 달라요. 재 보고 꼭 바꿔 주세요.`;
// 안내 창의 스타일 칸: 회전수를 직접 적어 둔 사람에게는 묻지 않는다
function introStyle() {
  if (Number(state.profile.rpm) > 0 && !rpmGuessed()) return "";
  const picked = rpmGuessed() ? state.profile.style : state.profile.style === "none" ? "none" : "";
  return `<h3>어떻게 던지세요?</h3><div class="intro-styles" role="group" aria-label="투구 스타일">${[...STYLES, ["none", "잘 모르겠어요"]].map(([key, name]) => `<button type="button" data-style="${key}" aria-pressed="${picked === key}">${name}</button>`).join("")}</div>
    ${rpmGuessed() ? `<p class="note">${guessNote()}</p><a class="ghost intro-fix" href="#bag" data-intro="close">My Bag에서 내 구속·회전수 적기</a>` : '<p class="note">고르면 회전수를 어림으로 넣어 둬요. 구속은 스타일로 알 수 없어서 그대로 둬요.</p>'}`;
}
function openIntro() {
  $("#intro-style").innerHTML = introStyle();
  $("#intro").showModal();
}
function pickStyle(key) {
  // 스타일을 바꾸기 전에, 지금 회전수가 스타일로 넣은 어림값인지 봐 둔다
  const style = STYLES.find(([k]) => k === key), guessed = rpmGuessed();
  state.profile.style = key;
  if (style) {
    state.profile.rpm = String(style[2]);
    state.profile.guess = true;
    state.lane.rpm = String(style[2]);
    state.lane.rpmGuess = true;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  } else if (guessed) {
    // 잘 모르겠어요: 어림으로 넣었던 값을 뺀다
    delete state.profile.rpm;
    delete state.profile.guess;
    state.lane.rpm = String(LANE_DEFAULT.rpm);
    delete state.lane.rpmGuess;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  }
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
  $("#intro-style").innerHTML = introStyle();
  if ($("#me-rpm")) { $("#me-rpm").value = state.profile.rpm ?? ""; $("#me-note").textContent = profileNote(); $("#me-sum").textContent = profileLine(); }
  if ($("#lane-rpm")) $("#lane-rpm").value = state.lane.rpm;
  if ($("#me-balance")) $("#me-balance").innerHTML = balanceNote(state.profile.speed, state.profile.rpm);
  refreshLane();
  refreshBagPaths();
  // 회전수를 쓰는 다른 화면이 열려 있으면 새 값으로 다시 그린다(안내 창은 그 위에 떠 있다)
  if (location.hash === "#pick") renderPick();
  else if (location.hash.startsWith("#vs=")) render();
  else refreshBallCalc();
}
// 처음 온 사람에게 저절로 띄운 안내인지. 이 안내는 앱이 스스로 주소를 바꿀 때(없는 공의 비교 링크 등) 닫히면 안 된다
let introFirst = false;
function showIntro() {
  if (/^#(save|bag)=/.test(location.hash) || localStorage.getItem(INTRO_KEY) === dayText(0)) return;
  introFirst = true;
  openIntro();
}
$("#intro").addEventListener("close", () => { introFirst = false; });
$("#intro").addEventListener("click", (e) => {
  const style = e.target.closest("[data-style]");
  if (style) { pickStyle(style.dataset.style); return; }
  const act = e.target === e.currentTarget ? "close" : e.target.dataset.intro;
  if (act === "today") localStorage.setItem(INTRO_KEY, dayText(0));
  if (act) $("#intro").close();
});

function readRpm() {
  const value = (id) => Number($(id).value);
  return rpmFrom(value("#rm-turns"), value("#rm-seconds"), value("#rm-slow"));
}
$("#bagbar").addEventListener("input", (e) => {
  if (!e.target.closest(".rpm-meter")) return;
  const rpm = readRpm(), fits = rpm >= 100 && rpm <= 650;
  $("#rm-out").innerHTML = !rpm ? "바퀴 수와 시간을 적으면 회전수가 나와요." : fits ? `<b>${rpm} RPM</b>쯤이에요. 서너 번 재서 비슷하게 나오는 값을 쓰세요.` : `${rpm} RPM이 나왔어요. 보통 100~650 사이라 바퀴 수, 시간, 영상 빠르기를 다시 봐 주세요.`;
  $("#rm-use").hidden = !fits;
});

// 영상에서 시작과 끝 장면을 골라 걸린 시간을 잰다. 한 장면은 1/30초로 본다
const FRAME = 1 / 30;
const clip = { url: "", start: null, end: null };
function clipNote() {
  const at = (t) => `${t.toFixed(2)}초`;
  if (clip.start === null) return "테이프가 잘 보이는 장면을 찾아서 ‘여기가 시작’을 누르세요.";
  if (clip.end === null) return `시작 ${at(clip.start)}. 몇 바퀴 돌고 같은 자리에 온 장면에서 ‘여기가 끝’을 누르세요.`;
  if (clip.end <= clip.start) return "끝이 시작보다 앞이에요. 끝 장면을 다시 골라 주세요.";
  return `시작 ${at(clip.start)}, 끝 ${at(clip.end)}. 그사이 몇 바퀴 돌았는지 아래에 적으세요. 느린 영상이면 영상 빠르기도 골라 주세요.`;
}
function moveClip(time) {
  const video = $("#rv-video");
  if (!Number.isFinite(video.duration)) return;
  video.currentTime = clamp(time, 0, Math.max(0, video.duration - FRAME / 2));
}
$("#bagbar").addEventListener("change", (e) => {
  if (e.target.id !== "rv-file" || !e.target.files[0]) return;
  if (clip.url) URL.revokeObjectURL(clip.url);
  Object.assign(clip, { url: URL.createObjectURL(e.target.files[0]), start: null, end: null });
  const video = $("#rv-video");
  video.onloadedmetadata = () => { $("#rv-body").hidden = false; $("#rv-note").textContent = clipNote(); moveClip(FRAME / 2); };
  video.ontimeupdate = () => { $("#rv-seek").value = Math.round(video.currentTime / video.duration * 1000); };
  video.onerror = () => { $("#rv-body").hidden = false; $("#rv-note").textContent = "이 영상은 열 수 없어요. 폰 사진첩에 있는 다른 영상으로 해 보세요."; };
  video.src = clip.url;
});
$("#bagbar").addEventListener("input", (e) => { if (e.target.id === "rv-seek") moveClip(e.target.value / 1000 * $("#rv-video").duration); });
$("#bagbar").addEventListener("click", (e) => {
  const { rv } = e.target.dataset, video = $("#rv-video");
  if (!rv) return;
  if (rv !== "start" && rv !== "end") { moveClip(video.currentTime + rv * FRAME); return; }
  clip[rv] = video.currentTime;
  if (rv === "start") clip.end = null;
  $("#rv-note").textContent = clipNote();
  const took = $("#rm-seconds");
  took.value = clip.end > clip.start && clip.end !== null ? (clip.end - clip.start).toFixed(2) : "";
  took.dispatchEvent(new Event("input", { bubbles: true }));
});

async function onMyPage(e) {
  const drop = e.target.closest("[data-drop-line]");
  if (drop) {
    const before = state.lines, gone = before[Number(drop.dataset.dropLine)];
    if (!gone) return;
    saveLines(before.filter((x) => x !== gone));
    toast("라인을 지웠어요", () => saveLines(putBack(state.lines, before, gone)));
    return;
  }
  if (e.target.id === "rm-use") {
    // 칸이 비어 있거나 범위 밖이면 적어 둔 회전수를 덮어쓰지 않는다
    const rpm = readRpm();
    if (!(rpm >= 100 && rpm <= 650)) return;
    $("#me-rpm").value = rpm;
    $("#me-rpm").dispatchEvent(new Event("input", { bubbles: true }));
    $("#rm-out").textContent = "내 회전수에 넣었어요.";
    e.target.hidden = true;
    return;
  }
  if (e.target.closest('[data-act="intro"]')) { openIntro(); return; }
  // 아직 0개면 만드는 곳으로 보낸다
  const make = e.target.closest("[data-make]")?.dataset.make;
  if (make) {
    location.hash = make === "#wish-sec" ? "" : "lane";
    // 화면이 바뀌면서 열려 있던 창을 닫으므로, 바뀐 뒤에 연다
    if (make === "#my-patterns-sec") window.addEventListener("hashchange", () => setTimeout(openMaker, 0), { once: true });
    return;
  }
  const go = e.target.closest("[data-go]"), me = e.target.closest("[data-me]");
  if (go) { glideTo($(go.dataset.go)); return; }
  if (me) {
    state.profile[me.dataset.me] = ["axis", "weight"].includes(me.dataset.me) ? Number(me.dataset.value) : me.dataset.value;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    $("#me-sum").textContent = profileLine();
    refreshBagPaths();
    // 회전 방향도 균형 계산에 들어간다
    if ($("#me-balance")) $("#me-balance").innerHTML = balanceNote(state.profile.speed, state.profile.rpm);
    for (const btn of me.parentElement.children) btn.setAttribute("aria-pressed", btn === me);
    // 손을 바꾸면 퍼스널 넘버 설명의 발도 맞춘다
    if (me.dataset.me === "hand") for (const note of document.querySelectorAll("label.gap small")) note.textContent = gapNote();
    return;
  }
  const line = e.target.closest("[data-open-line]"), pattern = e.target.closest("[data-open-pattern]");
  if (line || pattern) {
    const picked = line && state.lines[Number(line.dataset.openLine)];
    // 성적 표에서도 라인을 연다. 공이 도감에서 빠진 라인은 다른 공의 계산이 열리므로 열지 않는다
    if (picked && goneLine(picked)) { toast("이 공이 도감에서 빠져서 열 수 없어요. 내 라인에서 지울 수 있어요"); return; }
    if (line) setLine(picked);
    else setPattern(pattern.dataset.openPattern);
    location.hash = "lane";
    return;
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "import") {
    for (const id of state.shared) state.bag.add(id);
    localStorage.setItem(BAG_KEY, JSON.stringify([...state.bag]));
    location.hash = "bag";
  } else if (act === "share") {
    await showLink(`${location.origin}${location.pathname}#bag=${[...state.bag].join(",")}`, "링크를 복사했어요. 붙여 넣어 보내세요.");
  } else if (act === "backup") {
    await showLink(`${location.origin}${location.pathname}#save=${await packRecords()}`, "백업 링크를 복사했어요. 카톡 나에게 보내기나 메모에 붙여 넣어 두세요. 그 링크를 열면 기록이 돌아와요.");
  }
}
$("#bagbar").addEventListener("click", onMyPage);
$("#bag-gaps").addEventListener("click", onMyPage);
function markBrand() {
  const on = picked("#f-brand");
  for (const el of $("#brands").children) el.setAttribute("aria-pressed", el.dataset.brand ? on.includes(el.dataset.brand) : !on.length);
}
// 브랜드 이름 자리에 로고를 보여 준다. 마우스를 올린 동안 보이고, 누르면 커졌다 작아진 다음 이름으로 돌아온다
function showLogo(btn) {
  if (!btn?.dataset.brand) return;
  if (!btn.querySelector(".brand-flash")) btn.append(Object.assign(new Image(), { className: "brand-flash", alt: "" }));
  // 화면 색을 바꾼 뒤에는 그 색에 맞는 그림으로 바꾼다
  const img = btn.querySelector(".brand-flash"), src = brandLogo(btn.dataset.brand);
  if (img.getAttribute("src") !== src) img.src = src;
  btn.dataset.logo = "1";
  // 그림이 준비된 다음에 이름과 바꾼다. 가장 최근에 고른 그림만 보여 주고, 그 그림을 못 받으면 이름으로 되돌린다
  const turn = btn.logoTurn = (btn.logoTurn ?? 0) + 1;
  return btn.logoReady = img.decode().then(() => { if (btn.dataset.logo && btn.logoTurn === turn) btn.classList.add("flash"); }, () => { if (btn.logoTurn === turn) hideLogo(btn); });
}
function hideLogo(btn) {
  delete btn.dataset.logo;
  btn.classList.remove("flash");
}
$("#brands").addEventListener("pointerover", (e) => {
  const btn = e.target.closest("button");
  if (btn && e.pointerType === "mouse" && !btn.contains(e.relatedTarget)) showLogo(btn);
});
$("#brands").addEventListener("pointerout", (e) => {
  const btn = e.target.closest("button");
  if (btn && e.pointerType === "mouse" && !btn.contains(e.relatedTarget) && !btn.popping) hideLogo(btn);
});

// 누르면 로고가 살짝 커졌다가, 작아지는 끝자락에서 이름과 겹치며 돌아온다. 마우스를 떼도 끝까지 보여 준다
const POP_MS = 1100, BACK_AT = 700;
async function popLogo(btn) {
  if (!btn.dataset.brand) return;
  const turn = btn.popping = {};
  clearTimeout(btn.backTimer);
  showLogo(btn);
  // 기다리는 사이 화면 색이 바뀌어 그림을 다시 받게 되면, 가장 나중 그림이 준비될 때까지 기다린다
  let ready;
  do { ready = btn.logoReady; await ready; } while (btn.logoReady !== ready);
  // 그림을 기다리는 사이 다시 눌렀으면 나중 것만 움직인다
  if (btn.popping !== turn) return;
  const img = btn.querySelector(".brand-flash"), from = new DOMMatrix(getComputedStyle(img).transform).a - 1;
  btn.move?.cancel();
  // 움직이는 중에 다시 눌러도 지금 크기에서 이어진다
  btn.move = img.animate(track(44, (t) => ({ transform: `translate(-50%, -50%) scale(${1 + 0.1 * Math.sin(Math.PI * t ** 0.75) ** 2 + from * (1 - t) ** 3})` })), { duration: POP_MS });
  btn.backTimer = setTimeout(() => { btn.popping = null; hideLogo(btn); }, BACK_AT);
}

const logo = document.querySelector(".logo");
let logoTimer = 0;
let logoBusy = false;
const BACK_MS = 907, ROLL_MS = 1361, FALL_MS = 998, REST_MS = 544, RETURN_MS = 816;

// 움직임을 촘촘한 키프레임으로 미리 계산해 브라우저가 이어서 재생하게 한다
const track = (steps, at) => Array.from({ length: steps + 1 }, (_, i) => at(i / steps));

async function strike() {
  if (logoBusy) return;
  logoBusy = true;
  const ball = logo.querySelector("svg");
  const chars = [...logo.querySelectorAll(".ch")];
  const letters = [...logo.querySelectorAll(".l b")];
  const pins = [...logo.querySelectorAll(".pin")];
  const box = ball.getBoundingClientRect();
  const back = -72;
  const end = logo.getBoundingClientRect().right - box.left + 90;
  const total = BACK_MS + ROLL_MS;
  const ballX = (ms) => ms <= BACK_MS
    ? back * (1 - Math.cos(Math.PI * ms / BACK_MS)) / 2
    : back + (end - back) * ((ms - BACK_MS) / ROLL_MS) ** 2.2;
  const roll = (x) => `translateX(${x.toFixed(2)}px) rotate(${(x / (box.width * Math.PI) * 360).toFixed(1)}deg)`;
  const hold = { fill: "both", easing: "linear" };
  const fade = (els, from, to, opts) => els.map((el) => el.animate({ opacity: [from, to] }, { ...hold, easing: "ease-in-out", ...opts }));

  fade(letters, 1, 0, { duration: 453, delay: 136 });
  fade(pins, 0, 1, { duration: 453, delay: 136 });
  ball.animate(track(100, (t) => ({ transform: roll(ballX(t * total)), opacity: t > 0.94 ? (1 - t) / 0.06 : 1 })), { duration: total, ...hold });
  const falls = chars.map((el, i) => {
    const pin = el.classList.contains("l");
    const mark = el.getBoundingClientRect().left - box.right + 4;
    let hit = BACK_MS;
    while (ballX(hit) < mark) hit += 4;
    const far = 30 + i * 9 + (pin ? 18 : 0), up = (pin ? 34 : 20) + (i % 2) * 8, spin = (pin ? 300 : 150) + i * 14;
    const lean = `translate(${far}px, 7px) rotate(${spin}deg)`;
    const anim = el.animate(track(40, (t) => {
      const out = 1 - (1 - t) ** 2;
      const y = t < 0.72 ? -4 * up * (t / 0.72) * (1 - t / 0.72) + 7 * t / 0.72 : 7 - 5 * Math.sin(Math.PI * (t - 0.72) / 0.28);
      return { transform: `translate(${(far * out).toFixed(2)}px, ${y.toFixed(2)}px) rotate(${(spin * out).toFixed(1)}deg)` };
    }), { duration: FALL_MS, delay: hit, ...hold });
    return { el, anim, lean, turn: spin > 180 ? 360 : 0 };
  });
  await Promise.all(falls.map((f) => f.anim.finished));
  const back2 = { duration: RETURN_MS, delay: REST_MS, fill: "both", easing: "cubic-bezier(0.45, 0, 0.2, 1)" };
  const returns = falls.map(({ el, lean, turn }) => el.animate({ transform: [lean, `translate(0px, 0px) rotate(${turn}deg)`] }, back2));
  fade(letters, 0, 1, { duration: 409, delay: REST_MS + RETURN_MS - 272 });
  fade(pins, 1, 0, { duration: 409, delay: REST_MS + RETURN_MS - 272 });
  const home = ball.animate(track(60, (t) => ({ transform: roll(-90 * (1 - t) ** 3), opacity: Math.min(1, t * 3) })), { duration: 1089, delay: REST_MS + 181, ...hold });
  await Promise.all([...returns, home].map((a) => a.finished));
  for (const el of [ball, ...chars, ...letters, ...pins]) for (const a of el.getAnimations()) a.cancel();
  logoBusy = false;
}
logo.addEventListener("pointerenter", (e) => {
  if (e.pointerType !== "mouse") return;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(strike, 1000);
});
logo.addEventListener("pointerleave", () => clearTimeout(logoTimer));
// 로고를 누르면 찾던 조건까지 지우고 첫 화면을 새로 연다
logo.addEventListener("click", (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  sessionStorage.removeItem(VIEW_KEY);
  if (location.hash) location.assign(location.pathname); else location.reload();
});
// 마우스가 없는 폰에서는 20초마다 한 번 굴린다. 로고가 안 보이거나 창이 떠 있으면 건너뛴다
if (matchMedia("(hover: none), (max-width: 640px)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  setInterval(() => {
    if (document.visibilityState === "visible" && logo.getBoundingClientRect().bottom > 0 && !document.querySelector("dialog[open]")) strike();
  }, 20000);
}

let pageFrame = 0;
// 화면을 el이 맨 위에 오는 곳까지 부드럽게 내린다. 가는 동안 사진이 떠서 길이가 바뀌어도 맞게 도착한다
function glideTo(el) {
  // 찜이 하나도 없을 때처럼 갈 칸이 없으면 그대로 둔다
  if (!el) return;
  (el.querySelector(":scope > details.fold") ?? el.closest("details.fold"))?.setAttribute("open", "");
  cancelAnimationFrame(pageFrame);
  // 위에 붙어 있는 바로가기 줄이 두 줄이면 그 높이만큼 더 띄운다
  const bar = document.querySelector(".jump"), stuck = bar && getComputedStyle(bar).position === "sticky" ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight + 10 : 0;
  const from = window.scrollY, gap = Math.max(parseFloat(getComputedStyle(el).scrollMarginTop) || 0, stuck);
  const target = () => clamp(window.scrollY + el.getBoundingClientRect().top - gap, 0, document.documentElement.scrollHeight - window.innerHeight);
  const ms = clamp(420 + Math.abs(target() - from) * 0.12, 420, 1000);
  const start = performance.now();
  const step = (now) => {
    const t = clamp((now - start) / ms, 0, 1);
    const ease = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    window.scrollTo(0, from + (target() - from) * ease);
    if (t < 1) pageFrame = requestAnimationFrame(step);
  };
  pageFrame = requestAnimationFrame(step);
}
// 키보드로 다른 곳으로 넘어가면 표를 닫는다
$("#detail").addEventListener("focusout", (e) => { if (e.target.matches?.(".spec-box.by-weight")) closeSpecs(); });
$("#detail").addEventListener("pointerout", (e) => {
  const box = e.target.closest?.(".spec-box.shut");
  if (box && !box.contains(e.relatedTarget)) box.classList.remove("shut");
});
$("#detail").addEventListener("keydown", (e) => {
  if (!e.target.matches(".spec-box.by-weight")) return;
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.target.click(); }
  // 마우스를 올려 둔 채로 닫으면, 마우스가 나갈 때까지는 다시 띄우지 않는다
  if (e.key === "Escape") { closeSpecs(); if (e.target.matches(":hover")) e.target.classList.add("shut"); }
});
// 직접 스크롤하면 자동 이동을 멈춘다
for (const type of ["wheel", "touchstart"]) window.addEventListener(type, () => cancelAnimationFrame(pageFrame), { passive: true });

let glideFrame = 0;
function glide(el, to, ms = T_SLOW) {
  const from = el.scrollLeft;
  const target = clamp(to, 0, el.scrollWidth - el.clientWidth);
  const start = performance.now();
  cancelAnimationFrame(glideFrame);
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.scrollLeft = from + (target - from) * easeAt(t);
    if (t < 1) glideFrame = requestAnimationFrame(step);
  };
  glideFrame = requestAnimationFrame(step);
}

const brandEdges = () => {
  const el = $("#brands");
  const [prev, next] = document.querySelectorAll(".brand-nav");
  prev.disabled = el.scrollLeft <= 2;
  next.disabled = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
};
for (const btn of document.querySelectorAll(".brand-nav")) btn.addEventListener("click", () => glide($("#brands"), $("#brands").scrollLeft + Number(btn.dataset.dir) * $("#brands").clientWidth * 0.7));
$("#brands").addEventListener("scroll", brandEdges, { passive: true });

// 지금 보고 있는 메뉴를 다시 누르면 맨 위로 간다
document.querySelector(".nav").addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link || link.hash !== location.hash) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: calmMotion() ? "auto" : "smooth" });
});

// −, + 버튼을 꾹 누르면 뗄 때까지 되풀이한다
const HOLD = '[data-tune]:not([data-tune="reset"]), [data-step], [data-rv]:not([data-rv="start"]):not([data-rv="end"])';
let holdTimer = 0, held = false;
const stopHold = () => clearTimeout(holdTimer);
document.addEventListener("pointerdown", (e) => {
  stopHold();
  held = false;
  const btn = e.target.closest(HOLD);
  if (!btn || e.button) return;
  // 누를 때마다 화면을 다시 그려 버튼이 바뀌므로 같은 버튼을 다시 찾고, 누르는 손은 안 바뀌는 바깥 칸이 붙잡는다
  const same = [...btn.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}="${a.value}"]`).join("");
  const root = btn.closest("dialog, #detail, #bagbar");
  let count = 0;
  const again = () => {
    const now = root.querySelector(same);
    if (!now) return;
    now.click();
    // 처음엔 천천히, 오래 누를수록 빨라진다
    holdTimer = setTimeout(again, Math.max(70, 170 - count++ * 14));
  };
  holdTimer = setTimeout(() => {
    held = true;
    root.setPointerCapture(e.pointerId);
    again();
  }, 380);
});
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, stopHold);
// 꾹 누른 뒤 손을 떼면서 생기는 누름은 한 번 더 세지 않는다
window.addEventListener("click", (e) => {
  if (!held || !e.isTrusted) return;
  held = false;
  e.stopPropagation();
}, true);
document.addEventListener("click", (e) => {
  const step = e.target.closest("[data-step]"), input = step && document.getElementById(`d-${step.dataset.step}`);
  if (input) input.animate([{ transform: `translateY(${Math.sign(step.dataset.by) * 5}px)`, opacity: 0.5 }, { transform: "none", opacity: 1 }], { duration: T_TAP, easing: EASE });
});
window.addEventListener("contextmenu", (e) => { if (e.target.closest?.(HOLD)) e.preventDefault(); });

// 폰 아래 메뉴는 내릴 때 숨고, 조금 올리거나 맨 위·맨 아래에 닿으면 나온다
let turnY = 0;
window.addEventListener("scroll", () => {
  const end = document.documentElement.scrollHeight - window.innerHeight, y = clamp(window.scrollY, 0, end);
  const away = document.body.classList.contains("nav-away");
  // 가던 방향으로 계속 가면 기준점을 끌고 가서, 방향을 바꾼 뒤 움직인 거리만 잰다
  turnY = away ? Math.max(turnY, y) : Math.min(turnY, y);
  if (y < 80 || y > end - 60) document.body.classList.remove("nav-away");
  else if (!away && y - turnY > 24) document.body.classList.add("nav-away");
  else if (away && turnY - y > 12) document.body.classList.remove("nav-away");
  else return;
  turnY = y;
}, { passive: true });
new ResizeObserver(brandEdges).observe($("#brands"));
$("#brands").addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  e.preventDefault();
  cancelAnimationFrame(glideFrame);
  $("#brands").scrollLeft += e.deltaY;
}, { passive: false });
let brandDrag = null;
$("#brands").addEventListener("pointerdown", (e) => {
  cancelAnimationFrame(glideFrame);
  if (e.pointerType === "mouse") brandDrag = { x: e.clientX, left: $("#brands").scrollLeft, moved: false };
});
window.addEventListener("pointermove", (e) => {
  if (!brandDrag) return;
  const dx = e.clientX - brandDrag.x;
  if (Math.abs(dx) > 5) brandDrag.moved = true;
  $("#brands").scrollLeft = brandDrag.left - dx;
});
window.addEventListener("pointerup", () => {
  if (brandDrag?.moved) $("#brands").addEventListener("click", (e) => e.stopPropagation(), { capture: true, once: true });
  brandDrag = null;
});
$("#brands").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  // 브랜드도 여러 개를 같이 고를 수 있다. 전체를 누르면 다 풀린다
  const now = picked("#f-brand"), value = btn.dataset.brand;
  setPicked("#f-brand", !value ? [] : now.includes(value) ? now.filter((v) => v !== value) : [...now, value]);
  popLogo(btn);
  state.shown = PAGE_SIZE;
  renderList();
});
$("#list").addEventListener("click", (e) => {
  const tile = e.target.closest(".tile");
  if (!tile) return;
  state.lastId = tile.getAttribute("href").slice(3);
  // My Bag에서 내린 만큼이 목록 화면에 옮겨 붙지 않게, 목록에서만 기억한다
  if (state.tab === "all") state.listScroll = window.scrollY;
  for (const el of document.querySelectorAll("#list .ball")) el.style.viewTransitionName = "";
  tile.querySelector(".ball").style.viewTransitionName = "ball";
});
// 다른 탭이나 창에서 기록을 바꾸면, 이 탭은 기억하고 있는 옛 기록을 통째로 다시 써서 그쪽 것을 지운다. 바뀐 것을 알면 새로 읽는다(안 보이는 탭은 다시 보일 때)
let staleRecords = false;
window.addEventListener("storage", (e) => {
  if (e.storageArea !== window.localStorage || (e.key !== null && ![BAG_KEY, WISH_KEY, LINES_KEY, NOTE_KEY, PROFILE_KEY, LANE_KEY, PATTERN_KEY].includes(e.key))) return;
  staleRecords = true;
  rereadWhenFree();
});
// 창이 열려 있으면 닫힐 때까지 미룬다. 저장하기 전인 패턴 초안은 새로 읽기 너머로 넘긴다(reread)
// 되돌리기가 떠 있는 동안에도 미룬다. 새로 읽으면 되돌릴 기회가 사라진다
const rereadWhenFree = () => { if (staleRecords && !document.hidden && !document.querySelector("dialog[open]") && (toastEl.hidden || !toastEl.querySelector("button"))) reread(); };
document.addEventListener("visibilitychange", rereadWhenFree);
// 새로 읽기를 미루는 동안(창이 열려 있음, 유예 중) 누르거나 적으면, 그 동작은 버리고 바로 새로 읽는다. 옛 화면의 버튼으로 저장하면 다른 탭의 기록을 덮거나 엉뚱한 줄을 건드린다
function rereadFirst(e) {
  // 되돌리기는 막지 않는다. 방금 지운 것을 되살릴 기회는 그 알림이 떠 있는 동안뿐이다(되돌린 뒤 알림이 닫히면 새로 읽는다)
  if (!staleRecords || e.target.closest?.("#toast")) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  reread(true);
}
for (const type of ["click", "input", "change"]) document.addEventListener(type, rereadFirst, true);
// close는 위로 올라오지 않는 사건이라 내려가는 길에서 듣는다
document.addEventListener("close", () => setTimeout(rereadWhenFree, 0), true);
// 새로 읽은 직후에는 다시 새로 읽지 않는다. 두 창이 시작하면서 쓴 값으로 서로를 끝없이 새로 읽게 되는 일을 막는다
// 적던 패턴 초안은 새로 읽은 뒤 이어 쓰게 넘긴다. 못 넘기면(너무 크거나 저장이 막힘) 초안을 지키려고 새로 읽지 않는다
function holdDraft() {
  if (!state.draft) return true;
  try { window.sessionStorage.setItem("ballog-draft", JSON.stringify(state.draft)); return true; } catch { return false; }
}
function reread(byUser = false) {
  let last = 0;
  try { last = Number(window.sessionStorage.getItem("ballog-reread")) || 0; } catch { /* 못 읽으면 처음으로 본다 */ }
  // 유예에 걸리면 남은 시간 뒤에 다시 본다. 안 그러면 다른 사건이 없는 한 옛 기록을 든 채로 남는다
  if (!byUser && Date.now() - last < 4000) { setTimeout(rereadWhenFree, 4100 - (Date.now() - last)); return; }
  // 저절로 새로 읽을 때는 초안을 못 넘기면 미룬다. 누르거나 적어서 읽을 때는 저장된 기록을 지키는 것이 먼저라 초안을 못 넘겨도 읽는다
  if (!holdDraft() && !byUser) return;
  if (byUser) { try { window.sessionStorage.setItem("ballog-reread-note", "1"); } catch { /* 알림은 없어도 된다 */ } }
  try { window.sessionStorage.setItem("ballog-reread", String(Date.now())); } catch { /* 저장을 못 해도 한 번은 새로 읽는다 */ }
  location.reload();
}
window.addEventListener("hashchange", (e) => {
  // 창이 열려 있을 때는 화면의 링크를 누를 수 없으므로, 이때 화면이 바뀌는 것은 뒤로 가기다. 창을 닫지 않으면 밑의 화면이 사라진 채 버튼만 남는다
  for (const box of document.querySelectorAll("dialog[open]")) if (!(box.id === "intro" && introFirst)) box.close();
  noteMove(e.oldURL);
  if (!document.startViewTransition) { render(); return; }
  // 화면을 빨리 두 번 옮기면 앞의 움직임은 건너뛴다
  const move = document.startViewTransition(render);
  for (const done of [move.ready, move.finished]) done.catch((err) => { if (err.name !== "AbortError") throw err; });
});

window.ballogStep = "화면 준비 끝";
load();
try {
  if (window.sessionStorage.getItem("ballog-reread-note")) {
    window.sessionStorage.removeItem("ballog-reread-note");
    setTimeout(() => toast("다른 창에서 기록이 바뀌어 새로 읽었어요. 하던 것을 다시 해 주세요"), 1500);
  }
} catch { /* 알림은 없어도 된다 */ }

// 저장 담당은 있으면 좋은 것이다. 등록이 막히거나 실패해도(광고 차단 앱, 개인정보 보호 탭) 화면은 그대로 쓴다
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
