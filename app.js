const PAGE_SIZE = 60;
const BAG_KEY = "bowling-bag";
const LANE_KEY = "bowling-lane";
const PROFILE_KEY = "bowling-profile";
const PATTERN_KEY = "bowling-patterns";
const SEEN_KEY = "bowling-seen";
const SEEN_MAX = 20;
const NEW_DAYS = 90;
const LOGO_ON_DARK = new Set(["Columbia 300", "Brunswick", "Hammer", "900 Global", "Track", "Radical", "DV8", "Lord Field"]);
const BRAND_LOGO = {"Storm":"https://www.bowwwl.com/sites/default/files/brand-logo/storm-logo-teal.png","Columbia 300":"https://www.bowwwl.com/sites/default/files/brand-logo/columbia-300.png","Brunswick":"https://www.bowwwl.com/sites/default/files/brand-logo/brunswick-dark.png","Hammer":"https://www.bowwwl.com/sites/default/files/brand-logo/hammer-bowling.png","Ebonite":"https://www.bowwwl.com/sites/default/files/brand-logo/ebonite-logo-2020.png","Roto Grip":"https://www.bowwwl.com/sites/default/files/brand-logo/roto-grip-red.png","900 Global":"https://www.bowwwl.com/sites/default/files/brand-logo/900-global-logo.png","Motiv":"https://www.bowwwl.com/sites/default/files/brand-logo/motiv-orange.png","Track":"https://www.bowwwl.com/sites/default/files/brand-logo/track-bowling-logo-2020.png","Radical":"https://www.bowwwl.com/sites/default/files/brand-logo/radical-black.png","DV8":"https://www.bowwwl.com/sites/default/files/brand-logo/dv8-black.png","Lord Field":"https://www.bowwwl.com/sites/default/files/brand-logo/lord-field.jpg"};
const LANE_DEFAULT = { preset: "easy-street", length: 39, volume: 22.4, ratio: 12, speed: 26, rpm: 350, sale: true, ball: "" };
const PRESETS = [
  { k: "easy-street", name: "Kegel Easy Street V2", kind: "하우스형", level: "쉬움", length: 39, ratio: 12, volume: 22.4, featured: true },
  { k: "jinseung-c", name: "진승 C 타입", kind: "하우스형에 가까운 롱 패턴", level: "쉬움~중간", length: 43, ratio: 12.27, volume: 29.9, featured: true },
  { k: "jinseung-a", name: "진승 A 타입", kind: "롱 패턴", level: "중간", length: 45, ratio: 9, volume: 29.5, featured: true },
  { k: "jinseung-b", name: "진승 B 타입", kind: "롱 패턴", level: "중간~어려움", length: 44, ratio: 6.36, volume: 29.8, featured: true },
  { k: "plutonium", name: "Kegel Plutonium", kind: "스포츠형", level: "어려움", length: 39, ratio: 2.26, volume: 26.66, featured: true },
  { k: "syc", name: "SYC Planet Fun Finals", kind: "대회형", level: "중간~어려움", length: 43, ratio: 3.75, volume: 26.65, featured: true },
  { k: "pwba", name: "PWBA Tour Championship 2026", kind: "프로 대회형", level: "매우 어려움", length: 45, ratio: 2.09, volume: 30.43, featured: true },
  { k: "andong-4th", name: "안동컵 오픈부 본선 (제4회)", kind: "대회형", level: "어려움", length: 43, ratio: 3.83, volume: 30.55, featured: true },
  { k: "house", name: "일반 하우스 패턴", length: 40, ratio: 10, volume: "" },
  { k: "jinseung-4th", name: "제4회 진승 아마추어 챔피언십", length: 43, ratio: 10.91, volume: 27.5 },
  { k: "wolf", name: "PBA 울프", length: 32, ratio: 3, volume: "" },
  { k: "cheetah", name: "PBA 치타", length: 33, ratio: 3, volume: "" },
  { k: "viper", name: "PBA 바이퍼", length: 36, ratio: 3, volume: "" },
  { k: "chameleon", name: "PBA 카멜레온", length: 39, ratio: 3, volume: "" },
  { k: "bear", name: "PBA 베어", length: 41, ratio: 3, volume: "" },
  { k: "scorpion", name: "PBA 스콜피온", length: 42, ratio: 3, volume: "" },
  { k: "dragon", name: "PBA 드래곤", length: 45, ratio: 3, volume: "" },
  { k: "shark", name: "PBA 샤크", length: 48, ratio: 3, volume: "" },
];
const LOADS = {"easy-street":{"f":[[2,2,2,0,2.5],[10,10,4,2.5,12.7],[11,11,2,12.7,17.8],[13,13,4,17.8,28]],"r":[[14,14,2,33,27.9],[13,13,4,27.9,17.7],[12,12,4,17.7,9.8],[11,11,2,9.8,5.9]]},"jinseung-c":{"f":[[5,5,3,0,3],[8,7,4,3,13],[10,9,3,13,22],[12,12,3,22,31],[13,13,3,31,41]],"r":[[13,13,2,40,34],[10,10,3,34,25],[9,9,4,25,15],[7,7,2,15,11]]},"jinseung-a":{"f":[[4,4,3,0,4],[7,6,3,4,11],[9,8,4,11,22],[10,10,2,22,28],[12,11,2,28,35],[14,15,2,35,42]],"r":[[13,13,4,38,26],[11,11,3,26,16],[10,9,2,16,10],[9,8,2,10,5]]},"jinseung-b":{"f":[[2,2,3,0,3],[7,7,1,3,5],[9,9,1,5,7],[10,10,2,7,12],[11,12,3,12,18],[13,13,3,18,25],[14,15,2,25,30]],"r":[[14,13,2,35,30],[13,12,2,30,25],[11,11,3,25,17],[10,10,2,17,13],[9,9,1,13,11],[7,8,1,11,10],[5,5,2,10,6]]},"plutonium":{"f":[[2,2,5,0,7.9],[5,5,1,7.9,9.8],[6,6,1,9.8,11.7],[8,7,1,11.7,13.6],[10,9,2,13.6,17.5],[12,11,1,17.5,20],[13,12,1,20,22.5]],"r":[[13,12,1,30,26.9],[11,10,2,26.9,21.8],[9,9,1,21.8,19.3],[7,7,1,19.3,16.8],[2,2,2,16.8,12.9]]},"jinseung-4th":{"f":[[2,2,2,0,1.9],[8,8,3,1.9,7.8],[10,10,3,7.8,15.4],[10,10,3,15.4,23],[11,11,2,23,29.2]],"r":[[12,12,2,38,31.8],[11,11,2,31.8,25.6],[10,10,2,25.6,20.5],[9,9,2,20.5,16.6],[8,8,2,16.6,12.7],[7,7,1,12.7,10.8]]},"andong-4th":{"f":[[2,2,3,0,2.8],[6,6,3,2.8,10.4],[7,7,3,10.4,18],[8,8,3,18,25.6],[9,9,3,25.6,33.2],[12,12,1,33.2,36.3]],"r":[[13,13,1,35,31.4],[10,10,1,31.4,28.9],[9,9,1,28.9,26.4],[8,8,1,26.4,23.9],[7,7,1,23.9,21.4],[6,6,1,21.4,18.9],[5,5,1,18.9,17]]},"syc":{"f":[[2,2,4,0,8],[7,7,3,8,15],[10,10,3,15,23],[12,12,1,23,25]],"r":[[12,10,3,32,24],[11,9,4,24,14],[10,8,2,14,9],[2,2,1,9,7]]},"pwba":{"f":[[2,2,1,0,0.5],[5,5,2,0,5.04],[8,8,2,5.04,10.08],[2,2,4,10.08,20.16],[2,2,3,20.16,27.72],[11,11,1,27.72,30.24],[12,12,1,30.24,32.76],[13,13,1,32.76,35.28],[14,14,1,35.28,37.8]],"r":[[15,15,2,35,28.84],[14,14,2,28.84,22.68],[12,12,2,22.68,17.64],[7,7,2,17.64,12.6],[2,2,2,12.6,7.56]]}};
const COVER_BASE = { 솔리드: 6.5, 하이브리드: 6, 펄: 5.2, 기타: 5.5, 우레탄: 3, 폴리에스터: 1 };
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

const state = {
  balls: [], byId: new Map(), tab: "all", shown: PAGE_SIZE,
  bag: new Set(JSON.parse(localStorage.getItem(BAG_KEY) || "[]")),
  simSale: false, simOther: false,
  patterns: { hidden: [], added: [], mine: [], detail: false, ...JSON.parse(localStorage.getItem(PATTERN_KEY) || "{}") },
  patternMode: "",
  feed: "",
  seen: JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"),
  profile: JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}"),
  lane: { ...LANE_DEFAULT, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}"), ...JSON.parse(localStorage.getItem(LANE_KEY) || "{}") },
};

function surface(finish) {
  if (!finish) return null;
  const grits = (finish.match(/\d{3,4}/g) || []).map(Number).filter((n) => n >= 180 && n <= 6000);
  const polished = /polish|compound|ポリッシュ|コンパウンド/i.test(finish);
  if (polished) return 0.15;
  if (!grits.length) return null;
  return clamp((4000 - grits[grits.length - 1]) / 3500, 0, 1);
}

function hookIndex(b) {
  if (b.rg === null || b.diff === null) return null;
  let h = COVER_BASE[b.cover] ?? 5.5;
  h += (b.diff - 0.04) * 60;
  h += (2.52 - b.rg) * 8;
  if ((b.mb ?? 0) >= 0.012) h += 0.3;
  if (b.rough !== null) h += (b.rough - 0.4) * 1.2;
  const cap = b.cover === "폴리에스터" ? 2 : b.cover === "우레탄" ? 5.5 : 10;
  return clamp(h, 1, cap);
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
  const parts = [`RG ${signed(other.rg - base.rg, 3)}`, `디퍼렌셜 ${signed(other.diff - base.diff, 3)}`];
  parts.push(other.cover === base.cover ? `같은 ${other.cover}` : `외피 ${other.cover}`);
  return parts.join(", ");
}

function prepare(all, cores) {
  const raw = all.filter((b) => b.group !== "기타 브랜드" || b.brand === "Lord Field" || b.brand === "Swag");
  for (const b of raw) {
    b.year = (b.released || b.usbc || "").slice(0, 4);
    b.recent = Number(b.year) >= 2020;
    b.hasSpec = b.rg !== null && b.diff !== null;
    b.rough = surface(b.finish);
    b.hook = hookIndex(b);
    b.tierGuess = !b.grade;
    b.tier = b.grade === "로우" ? "엔트리" : b.grade || (b.cover === "폴리에스터" ? "스페어" : b.hook === null ? "" : b.hook >= 7 ? "하이" : b.hook >= 5 ? "미드" : "엔트리");
    b.key = `${b.name} ${b.ko} ${b.brand}`.toLowerCase();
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
  state.balls = raw;
  state.byId = new Map(raw.map((b) => [b.id, b]));
  state.byLabel = new Map(raw.filter((b) => b.hasSpec).map((b) => [b.label, b]));
  state.bag = new Set([...state.bag].filter((id) => state.byId.has(id)));
}

function fillSelect(el, values) {
  el.insertAdjacentHTML("beforeend", values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join(""));
}

const dayText = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE");

function filtered() {
  const words = $("#q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const brand = $("#f-brand").value, cover = $("#f-cover").value;
  const spec = $("#f-spec").checked, sale = $("#f-sale").checked, recent = $("#f-recent").checked;
  const inBag = state.tab === "bag";
  const power = $("#f-power").value, sort = $("#f-sort").value;
  const inPower = (b) => !power || b.tier === power;
  if (inBag) return state.balls.filter((b) => (state.shared || state.bag).has(b.id));
  const from = dayText(-NEW_DAYS), today = dayText(0);
  const inFeed = (b) => state.feed !== "new" || (b.released >= from && b.released <= today);
  const source = state.feed === "seen" ? state.seen.map((id) => state.byId.get(id)).filter(Boolean) : state.balls;
  const rows = source.filter((b) => inFeed(b) &&
    (!spec || b.hasSpec) && (!sale || b.status === "판매 중") && (!recent || b.recent || state.feed === "seen") &&
    (!brand || b.brand === brand) && (!cover || b.cover === cover) && inPower(b) && words.every((w) => b.key.includes(w)));
  if (state.feed === "seen" && !sort) return rows;
  const date = (b) => b.released || b.usbc || "";
  if (sort.includes("-")) {
    const [field, dir] = sort.split("-");
    const sign = dir === "asc" ? 1 : -1;
    return rows.sort((x, y) => (x[field] === null) - (y[field] === null) || (x[field] - y[field]) * sign || date(y).localeCompare(date(x)));
  }
  return rows.sort((x, y) => (sort === "old" ? (date(x) || "9").localeCompare(date(y) || "9") : date(y).localeCompare(date(x))));
}

const thumb = (b, cls = "") => b.photo
  ? `<img class="ball ${cls}" src="${esc(b.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : `<span class="ball none ${cls}" aria-hidden="true"></span>`;

const specLine = (b) => [b.cover, b.hasSpec ? `RG ${b.rg.toFixed(3)}` : "", b.hasSpec ? `DF ${b.diff.toFixed(3)}` : "스펙 자료 없음"].filter(Boolean).join(", ");

const hasProfile = () => Number(state.profile.speed) > 0 && Number(state.profile.rpm) > 0;
const profileNote = () => (hasProfile() ? "적어 뒀어요. 오일 패턴 화면이 이 값으로 시작해요. 그 화면에서 바꿔 볼 수도 있어요." : "둘 다 적어 두면 오일 패턴 화면이 이 값으로 시작해요.");

function filterChips() {
  const sort = $("#f-sort").value;
  const group = (title, chips) => `<div class="chip-group"><span>${title}</span><div>${chips}</div></div>`;
  const pick = (sel, value, label, on) => `<button type="button" class="chip" data-sel="${sel}" data-val="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
  const fromSelect = (sel, all) => [...$(sel).options].map((o) => pick(sel, o.value, o.value ? o.textContent : all, $(sel).value === o.value)).join("");
  const check = (id, label) => `<button type="button" class="chip" data-check="${id}" aria-pressed="${$(id).checked}">${label}</button>`;
  return group("나온 순서", pick("#f-sort", "", "최신순", sort === "" ) + pick("#f-sort", "old", "오래된순", sort === "old"))
    + group("RG, 디퍼렌셜 순", [["rg-asc", "RG 낮은 순"], ["rg-desc", "RG 높은 순"], ["diff-desc", "디퍼렌셜 높은 순"], ["diff-asc", "디퍼렌셜 낮은 순"]].map(([v, l]) => pick("#f-sort", v, l, sort === v)).join(""))
    + group("등급", fromSelect("#f-power", "전체"))
    + group("외피", fromSelect("#f-cover", "전체"))
    + (state.tab === "bag" ? "" : group("조건", check("#f-sale", "판매 중만") + check("#f-spec", "스펙 있는 공만") + check("#f-recent", "2020년 이후")));
}

const ROLES = [["하이", "오일이 많은 레인에서 쓰는 강한 공"], ["미드", "제일 자주 쓰는 중간 강도 공"], ["엔트리", "레인이 말랐을 때 꺼내는 약한 공"], ["스페어", "핀이 남았을 때 곧게 치는 공"]];

function bagGaps() {
  const owned = [...state.bag].map((id) => state.byId.get(id));
  if (!owned.length) return "";
  const unknown = owned.filter((b) => !b.tier).length;
  const rows = ROLES.map(([tier, use]) => {
    const mine = owned.filter((b) => b.tier === tier);
    if (mine.length) return `<div class="role"><h3>${tier} <b>${mine.length}개</b></h3><p class="note">${mine.map((b) => esc(b.name)).join(", ")}</p></div>`;
    const lines = new Set();
    const picks = state.balls.filter((b) => b.tier === tier && b.status === "판매 중" && (tier !== "미드" || b.cover !== "우레탄") && !lines.has(b.brand + b.line) && lines.add(b.brand + b.line)).slice(0, 3);
    return `<div class="role missing"><h3>${tier} <b>비어 있어요</b></h3><p class="note">${use}이에요. 지금 파는 공 중 최근 것이에요.</p>${grid(picks, null)}</div>`;
  }).join("");
  return `<section><h2>빈자리 찾기</h2>${rows}<p class="note">꼭 네 가지를 다 갖출 필요는 없어요. 등급이 안 적힌 공은 꺾임 정도로 나눈 거예요.${unknown ? ` 스펙 자료가 없는 ${unknown}개는 빼고 봤어요.` : ""}</p></section>`;
}

function surfaceGuide(b) {
  if (b.cover === "폴리에스터" || !b.cover || b.cover === "기타") return "";
  const polished = /polish|compound|ポリッシュ|コンパウンド/i.test(b.finish);
  const earlier = polished ? "광택을 걷어내고 3000방쯤으로 문지르기. 더 일찍 잡게 하려면 2000방" : b.rough === null ? "지금 표면보다 낮은 번호(거친) 패드로 문지르기" : b.rough >= 0.8 ? "이미 거친 표면이에요. 닳아서 매끈해졌으면 같은 번호로 다시 문지르기" : b.rough >= 0.55 ? "1000방처럼 번호가 더 낮은 패드로 문지르기" : "2000방이나 1000방처럼 번호가 낮은 패드로 문지르기";
  const longer = polished ? "이미 광택 표면이에요. 광택이 죽었으면 광택제로 다시 내기" : "4000방처럼 번호가 높은 패드로 문지르기. 더 길게 보내려면 광택 내기";
  const rows = [["출고 상태", b.finish || "자료 없음"], ["더 일찍 구르게", earlier], ["더 길게 보내기", longer]];
  return section("표면 손보기", `<dl class="traits">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`, "패드 번호가 낮을수록 표면이 거칠어져서 일찍 굴러요. 일반적인 방법이라 공마다 차이가 있어요. 대회에서는 경기 중에 표면을 바꾸는 걸 막는 경우가 있으니 규정을 확인하세요.");
}

function renderList() {
  const rows = filtered();
  const active = ["#f-cover", "#f-power", "#f-sort"].filter((id) => $(id).value).length + (state.tab === "bag" ? 0 : [["#f-sale", false], ["#f-spec", false], ["#f-recent", true]].filter(([id, base]) => $(id).checked !== base).length);
  $("#filter-label").innerHTML = active ? `필터 <b>${active}</b>` : "필터";
  $("#filter-chips").innerHTML = filterChips();
  $("#filter-toggle").classList.toggle("on", active > 0);
  $("#bagbar").innerHTML = state.tab !== "bag" ? ""
    : state.shared ? `<button type="button" class="primary" data-act="import">My Bowling Bag에 담기</button><a class="ghost" href="#bag">My Bowling Bag 보기</a>`
    : `<div class="profile"><label>내 구속 (km/h)<input id="me-speed" type="number" inputmode="decimal" min="15" max="36" step="0.5" value="${esc(state.profile.speed ?? "")}" placeholder="예: 26"></label><label>내 회전수 (RPM)<input id="me-rpm" type="number" inputmode="numeric" min="100" max="650" step="10" value="${esc(state.profile.rpm ?? "")}" placeholder="예: 350"></label><p class="note" id="me-note">${profileNote()}</p></div>${state.bag.size ? `<button type="button" class="ghost" data-act="share">링크로 내보내기</button><output id="share-out"></output>` : ""}`;
  $("#count").textContent = state.tab === "bag" && !state.shared && !state.bag.size
    ? "아직 담은 공이 없어요. 공을 열어 ‘My Bowling Bag에 담기’를 누르세요."
    : `${rows.length.toLocaleString("ko-KR")}개`;
  $("#list").innerHTML = rows.slice(0, state.shown).map((b) => `
    <li><a class="tile" href="#b=${b.id}">
      ${thumb(b, "lg")}
      <strong>${esc(b.name)}</strong>
      <span class="meta">${esc(b.brand)}${b.year ? ` <i>${esc(b.year)}</i>` : ""}${(state.tab !== "bag" || state.shared) && state.bag.has(b.id) ? '<b class="mine">담음</b>' : ""}</span>
      <span class="spec">${[b.cover, b.hook !== null ? `꺾임 ${b.hook.toFixed(1)}` : "", b.hasSpec ? `RG ${b.rg.toFixed(3)}` : "", b.hasSpec ? `DF ${b.diff.toFixed(3)}` : ""].filter(Boolean).map((t) => `<i>${esc(t)}</i>`).join("")}</span>
      ${b.status === "판매 중" ? '<em class="sale">판매 중</em>' : ""}
    </a></li>`).join("");
  $("#feeds").hidden = state.tab === "bag";
  for (const btn of $("#feeds").children) btn.setAttribute("aria-pressed", btn.dataset.feed === state.feed);
  if (state.tab !== "bag" && !rows.length) $("#count").textContent = state.feed === "seen" && !state.seen.length ? "아직 본 공이 없어요. 공을 열어 보면 여기에 모여요." : "조건에 맞는 공이 없어요.";
  $("#bag-gaps").innerHTML = state.tab === "bag" && !state.shared ? bagGaps() : "";
  $("#more").hidden = rows.length <= state.shown;
  $("#bag-count").textContent = state.bag.size;
}

function card(b, base, showHook = false) {
  const score = base && !showHook ? similarity(base, b) : null;
  const shift = showHook ? b.hook - base.hook : null;
  return `<a class="card" href="#b=${b.id}">
    ${thumb(b)}
    <span class="card-text">
      <strong>${esc(b.name)}</strong>
      <span>${esc([b.brand, b.year, b.status === "판매 중" ? "판매 중" : ""].filter(Boolean).join(", "))}</span>
      <span class="why">${esc(base && base.rg !== undefined ? reason(base, b) : specLine(b))}</span>
    </span>
    ${score === null ? "" : `<span class="score" title="스펙이 가까운 정도">${score}<small>%</small></span>`}
    ${shift === null ? "" : `<span class="score" title="꺾임 정도 차이 (10단계 기준)"><small>꺾임</small> ${signed(shift, 1)}</span>`}
  </a>`;
}

const section = (title, body, note = "") => body ? `<section><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ""}${body}</section>` : "";
const grid = (items, base, showHook = false) => items.length ? `<div class="grid">${items.map((b) => card(b, base, showHook)).join("")}</div>` : "";

function traits(b) {
  const out = [];
  const lane = { 솔리드: "오일이 많은 레인에서 일찍 레인을 잡는 커버", 펄: "앞에서 미끄러지고 뒤에서 반응하는 커버. 오일이 중간이거나 적은 레인", 하이브리드: "솔리드와 펄의 중간 성격", 우레탄: "일찍 구르고 완만하게 움직이는 커버. 짧은 패턴이나 컨트롤용", 폴리에스터: "거의 꺾이지 않는 커버. 스페어용" }[b.cover];
  if (lane) out.push(["외피", `${b.cover}. ${lane}`]);
  if (b.hasSpec) {
    out.push(["RG", `${b.rg.toFixed(3)}. ${b.rg < 2.5 ? "낮은 편이라 일찍 구르기 시작해요" : b.rg <= 2.55 ? "중간 정도예요" : "높은 편이라 길게 가다가 늦게 굴러요"}`]);
    out.push(["디퍼렌셜", `${b.diff.toFixed(3)}. ${b.diff < 0.035 ? "낮아서 움직임이 완만하고 예측하기 쉬워요" : b.diff <= 0.05 ? "중간 정도예요" : "높아서 꺾이는 폭이 커요"}`]);
  }
  if (b.coreType === "비대칭") out.push(["코어", `비대칭${b.mb !== null ? ` (매스바이어스 ${b.mb.toFixed(3)})` : ""}. 꺾이는 지점이 더 뚜렷한 편이에요`]);
  else if (b.coreType === "대칭") out.push(["코어", "대칭. 움직임이 고르고 다루기 쉬운 편이에요"]);
  if (b.lane) out.push(["제조사 권장 레인", b.lane]);
  return out;
}

function bagCompare(b) {
  const owned = [...state.bag].map((id) => state.byId.get(id)).filter((o) => o && o.id !== b.id && o.hasSpec);
  if (!owned.length || !b.hasSpec) return "";
  const ranked = owned.map((o) => ({ o, s: similarity(b, o) })).sort((x, y) => y.s - x.s);
  const top = ranked[0];
  const verdict = top.s >= 80 ? `가진 공 중 ${esc(top.o.name)}와 스펙이 거의 같아요. 역할이 겹칠 수 있어요.`
    : top.s >= 40 ? `가진 공 중 ${esc(top.o.name)}와 가장 가깝지만 차이가 있어요.`
    : "가진 공들과 스펙이 달라 다른 역할을 맡을 수 있어요.";
  return section("My Bowling Bag과 비교", `<p class="verdict">${verdict}</p>${grid(ranked.slice(0, 4).map((r) => r.o), b)}`);
}

function pool(b) {
  return state.balls.filter((o) => o.hasSpec && o.id !== b.id && (!state.simSale || o.status === "판매 중") && (!state.simOther || o.brand !== b.brand));
}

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
  const facts = [["커버스톡", b.coverstock], ["출고 마감", b.finish], ["코어", b.core], ["출시일", b.released], ["USBC 승인일", b.usbc], ["등급", b.tier ? `${b.tier}${b.tierGuess ? " (꺾임 정도로 추정)" : ""}` : ""]].filter(([, v]) => v);
  let body = "";
  if (b.hasSpec) {
    const candidates = pool(b);
    const similar = candidates.map((o) => ({ o, s: similarity(b, o) })).sort((x, y) => y.s - x.s).slice(0, 8).map((r) => r.o);
    const shifted = (dir) => candidates.filter((o) => { const d = (o.hook - b.hook) * dir; return d >= 0.6 && d <= 2.2; })
      .map((o) => ({ o, cost: Math.abs((o.hook - b.hook) * dir - 1.2) + (100 - similarity(b, o)) / 40 })).sort((x, y) => x.cost - y.cost).slice(0, 4).map((r) => r.o);
    const chips = `<div class="chips">
      <label><input type="checkbox" id="sim-sale"${state.simSale ? " checked" : ""}> 판매 중만</label>
      <label><input type="checkbox" id="sim-other"${state.simOther ? " checked" : ""}> 다른 브랜드만</label></div>`;
    body += bagCompare(b);
    body += `<section><h2>비슷한 공</h2><p class="note">스펙이 가까운 순서예요. 숫자는 얼마나 가까운지이고, 구질까지 같다는 뜻은 아니에요.</p>${chips}${grid(similar, b) || '<p class="note">조건에 맞는 공이 없어요.</p>'}</section>`;
    body += section("조금 덜 꺾이는 공", grid(shifted(-1), b, true), "한 단계쯤 덜 꺾이면서 나머지는 비슷한 공이에요.");
    body += section("조금 더 꺾이는 공", grid(shifted(1), b, true), "한 단계쯤 더 꺾이면서 나머지는 비슷한 공이에요.");
  } else {
    body += `<section><h2>비슷한 공</h2><p class="note">이 공은 RG와 디퍼렌셜 자료가 없어 비슷한 공을 계산할 수 없어요.</p></section>`;
  }
  const brandBalls = state.balls.filter((o) => o.brand === b.brand && o.id !== b.id);
  const line = brandBalls.filter((o) => (o.line === b.line || o.name.toLowerCase().startsWith(b.line + " ")) && b.line.length > 2).slice(0, 8);
  const lineIds = new Set(line.map((o) => o.id));
  body += section(`같은 계열 (${esc(b.lineName)})`, grid(line, null));
  body += section(`${esc(b.brand)}의 다른 공`, grid(brandBalls.filter((o) => !lineIds.has(o.id)).slice(0, 8), null), "최근에 나온 순서예요.");

  el.innerHTML = `
    <a class="back" href="#">목록으로</a>
    <header class="hero">
      <div class="anno">${thumb(b, "big")}<span class="dot d1" aria-hidden="true">1</span><span class="dot d2" aria-hidden="true">2</span></div>
      <div class="hero-text">
        <p class="brand">${esc([b.brand, b.year].filter(Boolean).join(", "))}</p>
        <h1>${esc(b.name)}</h1>
        ${b.ko ? `<p class="ko">${esc(b.ko)}</p>` : ""}
        <p class="status" data-status="${esc(b.status)}">${esc(b.status || "판매 상태 미확인")}</p>
        <ol class="callouts">
          <li><b>외피</b><strong>${esc(b.cover || "미확인")}</strong><span>${esc([b.coverstock, b.finish].filter(Boolean).join(", "))}</span></li>
          <li><b>코어</b><strong>${esc(b.core || (b.coreType && b.coreType !== "제조사 미표기" ? b.coreType : "이름 미확인"))}</strong><span>${esc(b.core && b.coreType && b.coreType !== "제조사 미표기" ? b.coreType : "")}</span>${b.coreImg ? `<img class="core-img" src="${esc(b.coreImg)}" alt="${esc(b.core)} 코어 모양" loading="lazy" referrerpolicy="no-referrer">` : `<a class="core-link" href="https://www.google.com/search?udm=2&q=${encodeURIComponent(`${b.brand} ${b.name} core`)}" target="_blank" rel="noopener">코어 그림이 아직 없어요. 구글에서 보기</a>`}</li>
        </ol>
        ${b.hasSpec ? `<dl class="specs">${[["RG", b.rg.toFixed(3)], ["디퍼렌셜", b.diff.toFixed(3)], ["매스바이어스", b.mb !== null ? b.mb.toFixed(3) : ""]].filter(([, v]) => v).map(([k, v]) => `<div><dd>${v}</dd><dt>${k}</dt></div>`).join("")}</dl>` : ""}
        <div class="actions">
          <button type="button" class="primary" id="bag-toggle" aria-pressed="${inBag}">${inBag ? "My Bowling Bag에서 빼기" : "My Bowling Bag에 담기"}</button>
          ${b.hasSpec ? `<a class="ghost" href="#vs=${b.id}">다른 공과 비교</a>` : ""}
          <a class="ghost" href="https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${b.ko || b.name} 볼링공`)}" target="_blank" rel="noopener">네이버 쇼핑에서 찾기</a>
          ${b.source ? `<a class="ghost" href="${esc(b.source)}" target="_blank" rel="noopener">원자료 보기</a>` : ""}
        </div>
      </div>
    </header>
    ${b.note ? `<p class="lead">${esc(b.note)}</p>` : ""}
    <section><h2>어떤 공이냐면</h2>
      ${b.hook === null ? "" : `<div class="meter" role="img" aria-label="꺾임 정도 10 중 ${b.hook.toFixed(1)}"><span>덜 꺾임</span><div class="track"><i style="inset-inline-start:${((b.hook - 1) / 9 * 100).toFixed(1)}%"></i></div><span>많이 꺾임</span></div><p class="note">외피, 디퍼렌셜, RG, 마감으로 어림한 값이에요. 구속이나 회전수, 지공에 따라 달라져요.</p>`}
      <dl class="traits">${traits(b).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${b.memo ? `<p class="note">${esc(b.memo)}</p>` : ""}
    </section>
    ${surfaceGuide(b)}
    ${body}
    <section><h2>스펙</h2><dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <p class="note">RG와 디퍼렌셜은 15파운드 기준이에요. 판매 상태는 자료 사이트 기준이라 실제 재고와 다를 수 있어요.</p></section>
    <details class="method"><summary>어떻게 계산하나요</summary>
      <p>두 공의 RG 차이(0.03을 한 단위로), 디퍼렌셜 차이(0.008), 매스바이어스 차이(0.008), 외피 종류, 코어의 대칭 여부, 표면 마감의 거칠기를 하나의 거리로 합쳐요. 거리가 0이면 100%이고 멀어질수록 낮아져요. 사람이 고른 추천이 아니라 같은 공식으로 계산한 결과예요.</p>
      <p>자료는 볼링공 도감(${esc(state.exported)} 기준, ${state.balls.length.toLocaleString("ko-KR")}개)에서 가져왔어요. 스펙이 없는 공은 계산에서 빠져요.</p></details>`;
  el.scrollTop = 0;
  if (state.shownId !== b.id) window.scrollTo(0, 0);
  state.shownId = b.id;
}

function lanePlan(input) {
  const length = clamp(Number(input.length) || 40, 30, 52);
  const volume = input.volume === "" ? null : clamp(Number(input.volume), 12, 35);
  const ratio = input.ratio === "" ? null : clamp(Number(input.ratio), 1, 15);
  const speed = clamp(Number(input.speed) || 26, 15, 36);
  const rpm = clamp(Number(input.rpm) || 300, 100, 650);
  const balance = (rpm / 350) / (speed / 26);
  const laneNeed = 0.9 * (length - 40) / 4 + (volume === null ? 0 : 0.5 * (volume - 24) / 4);
  const bowlerNeed = clamp(-3 * Math.log2(balance), -2.5, 2.5);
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

function parseLoads(text) {
  const row = /(\d+)\s*L\s*[–-]?\s*(\d+)\s*R\s+(\d+)\s([\s\S]*?)(\d+(?:\.\d+)?)\s*(?:→|->|~|–|-)\s*(\d+(?:\.\d+)?)/gi;
  return [...text.matchAll(row)].map((m) => [m[1], m[2], m[3], m[5], m[6]].map(Number))
    .filter(([l, r, , from, to]) => l + r <= 40 && from <= 60 && to <= 60);
}

function oilRows(plan) {
  const mine = state.patterns.mine.find((p) => p.k === state.lane.preset);
  const known = LOADS[state.lane.preset] ?? (mine?.loads ? { f: mine.loads, r: [] } : null);
  const len = plan.length;
  const flat = plan.ratio !== null && plan.ratio <= 5;
  const rows = known ? [...known.f, ...known.r] : flat
    ? [[2, 2, 2, 0, len * 0.3], [4, 4, 2, len * 0.3, len * 0.55], [7, 7, 2, len * 0.55, len * 0.75], [10, 10, 1, len * 0.75, len * 0.9], [9, 9, 1, len * 0.7, len * 0.3]]
    : [[2, 2, 1, 0, len * 0.15], [8, 8, 3, len * 0.15, len * 0.4], [10, 10, 3, len * 0.4, len * 0.65], [12, 12, 2, len * 0.65, len * 0.85], [13, 13, 2, len * 0.9, len * 0.5], [11, 11, 3, len * 0.5, len * 0.2]];
  return { rows, known: !!known };
}

const bagBalls = () => [...state.bag].map((id) => state.byId.get(id)).filter((b) => b && b.hasSpec);

function matchBalls(text, limit) {
  const query = text.trim().toLowerCase();
  if (!query) return [];
  const rank = (b) => (b.name.toLowerCase().startsWith(query) || b.ko.startsWith(query) ? 0 : 1);
  return state.balls.filter((b) => b.hasSpec && b.key.includes(query)).sort((x, y) => rank(x) - rank(y)).slice(0, limit);
}

function findBall(text) {
  return state.byLabel.get(text) ?? matchBalls(text, 1)[0] ?? null;
}

function suggestions(text, attr = "ball", skipId = "") {
  if (state.byLabel.has(text)) return "";
  const list = (text.trim() ? matchBalls(text, 7) : bagBalls()).filter((b) => b.id !== skipId).slice(0, 6);
  return list.map((b) => `<button type="button" data-${attr}="${esc(attr === "ball" ? b.label : b.id)}">${thumb(b)}<span><strong>${esc(b.name)}</strong><small>${esc([b.ko, b.brand, b.year].filter(Boolean).join(", "))}</small></span></button>`).join("");
}

function lineFor(plan, ball) {
  const half = (n) => Math.round(n * 2) / 2;
  const breakBoard = clamp(plan.board, 3, 18);
  const delta = ball ? ball.hook - plan.target : -plan.bowlerNeed;
  const arrow = half(breakBoard + 5 + 5 * Math.tanh(delta / 2.5));
  const lay = half(arrow + ((arrow - breakBoard) * 15) / (plan.length - 15));
  return { breakBoard, arrow, lay, stand: Math.min(half(lay + 7), 39), delta };
}

function laneDiagram(plan, line) {
  const W = 4, H = 6, top = 22;
  const { rows, known } = oilRows(plan);
  const steps = 120;
  const grid = Array.from({ length: 39 }, () => new Array(steps).fill(0));
  for (const [startL, stopR, loads, from, to] of rows) {
    const lo = Math.round(Math.min(from, to) * 2), hi = Math.round(Math.max(from, to) * 2);
    for (let board = startL; board <= 40 - stopR; board++) for (let s = lo; s < hi; s++) grid[board - 1][s] += loads;
  }
  const max = Math.max(1, ...grid.map((col) => Math.max(...col)));
  const yOf = (ft) => top + (60 - ft) * H;
  const xOf = (board) => 156 - (board - 0.5) * W;
  let cells = "";
  grid.forEach((col, i) => {
    let s = 0;
    while (s < steps) {
      let e = s;
      while (e < steps && col[e] === col[s]) e++;
      if (col[s] > 0) cells += `<rect x="${i * W}" y="${yOf(e / 2)}" width="${W}" height="${((e - s) / 2) * H}" opacity="${(0.25 + 0.75 * (col[s] / max)).toFixed(2)}"/>`;
      s = e;
    }
  });
  const point = (ft, board) => `${xOf(board).toFixed(1)} ${yOf(ft).toFixed(1)}`;
  const path = `M${point(0, line.lay)} L${point(15, line.arrow)} L${point(plan.length, line.breakBoard)} Q${point(plan.length + 6, line.breakBoard - 0.5)} ${point(60, 17.5)}`;
  return `<figure class="lane-fig"><svg class="lane-svg" data-key="${state.lane.preset}|${plan.length}|${plan.ratio}" viewBox="0 0 180 ${top + 360 + 14}" role="img" aria-label="레인을 위에서 본 오일 그림. 오일은 ${plan.length}피트까지. 진할수록 오일이 많음">
    <rect class="lane-wood" x="0" y="${top}" width="156" height="360"/>
    <rect class="lane-buff" x="${W}" y="${yOf(plan.length)}" width="${156 - 2 * W}" height="${plan.length * H}"/>
    <g class="lane-oil">${cells}</g>
    ${Array.from({ length: 38 }, (_, i) => i + 1).map((n) => `<line class="lane-board${n % 5 === 0 ? " five" : ""}" x1="${156 - n * W}" x2="${156 - n * W}" y1="${top}" y2="${top + 360}"/>`).join("")}
    ${[5, 10, 15, 20, 25, 30, 35].map((n) => `<text class="board-no" x="${xOf(n)}" y="${top + 369}" text-anchor="middle">${n}</text>`).join("")}
    ${Array.from({ length: 60 }, (_, i) => i + 1).map((ft) => { const major = ft % 5 === 0; return `${ft % 10 === 0 ? `<line class="lane-tick" x1="0" x2="156" y1="${yOf(ft)}" y2="${yOf(ft)}"/>` : ""}<line class="lane-rule" x1="156" x2="${major ? 162 : 159}" y1="${yOf(ft)}" y2="${yOf(ft)}"/>${major ? `<text x="165" y="${yOf(ft) + 3}">${ft}</text>` : ""}`; }).join("")}
    ${[5, 10, 15, 20, 25, 30, 35].map((board) => `<path class="lane-arrow" d="M${xOf(board) - 2.5} ${yOf(15 - Math.abs(20 - board) * 0.12) + 4} l2.5 -7 l2.5 7z"/>`).join("")}
    ${[0, 1, 2, 3].flatMap((row) => Array.from({ length: row + 1 }, (_, i) => `<circle class="lane-pin" cx="${78 - row * 9 + i * 18}" cy="${top - 2 - row * 5}" r="3"/>`)).join("")}
    <path class="lane-path" d="${path}"/>
    <circle class="lane-break" cx="${xOf(line.breakBoard)}" cy="${yOf(plan.length)}" r="3.5"/>
  </svg>
  <figcaption>${known ? "패턴 표의 구간별 로드 값으로 그렸어요." : "이 패턴은 표가 없어 길이와 비율로 추정한 모양이에요."} 진할수록 오일이 많아요. 세로 선 한 칸이 1보드이고 아래 숫자는 오른쪽부터 센 보드 번호, 오른쪽 숫자는 파울 라인부터의 거리(피트)예요. 흰 선은 추천 라인, 점은 공이 꺾이는 곳이에요.</figcaption></figure>`;
}

function laneResults() {
  const plan = lanePlan(state.lane);
  const candidates = state.balls.filter((b) => b.hasSpec && b.cover !== "폴리에스터" && (!state.lane.sale || b.status === "판매 중"));
  const sameBall = (b) => `${b.brand}|${b.rg}|${b.diff}|${b.cover}|${b.coverstock}`;
  const pick = (target, n, skip = new Set()) => {
    const ranked = candidates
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
  };
  const used = new Set();
  const main = pick(plan.target, 8, used);
  const lighter = pick(Math.max(1.5, plan.target - 1.4), 4, used);
  const style = plan.balance > 1.2 ? "구속에 비해 회전이 많은 편이에요. 공이 일찍 꺾이기 쉬워 한 단계 약한 공, RG가 높은 공을 우선했어요."
    : plan.balance < 0.85 ? "회전에 비해 구속이 빠른 편이에요. 공이 밀리기 쉬워 한 단계 강한 공, RG가 낮은 공을 우선했어요."
    : "구속과 회전이 균형에 가까워 투구 성향으로 더하거나 뺀 것이 거의 없어요.";
  const lane = plan.length <= 36 ? "짧은 패턴이라 공이 일찍 꺾여요. 약한 공이 맞아요."
    : plan.length >= 42 ? "긴 패턴이라 공이 늦게 꺾여요. 오일에서 일찍 구르는 강한 공이 맞아요."
    : "중간 길이 패턴이에요.";
  const flat = plan.control === 1 ? " 오일 비율이 낮은 스포츠 패턴이라 디퍼렌셜이 낮아 움직임이 완만한 공을 우선했어요." : plan.control === 0.5 ? " 오일 비율이 중간이라 디퍼렌셜이 아주 높은 공은 조금 뒤로 미뤘어요." : "";
  const ball = findBall(state.lane.ball);
  const unknown = !ball && state.lane.ball.trim() !== "";
  const line = lineFor(plan, ball);
  const fit = !ball ? "" : line.delta > 0.8 ? `이 레인에는 강한 공이에요(목표보다 꺾임 ${signed(line.delta, 1)}). 안쪽으로 들어가서 오일을 더 쓰는 라인을 잡았어요.`
    : line.delta < -0.8 ? `이 레인에는 약한 공이에요(목표보다 꺾임 ${signed(line.delta, 1)}). 바깥쪽에서 곧게 치는 라인을 잡았어요.`
    : `이 레인에 잘 맞는 강도예요(목표와 차이 ${signed(line.delta, 1)}).`;
  return `
    <div class="lane-view">${laneDiagram(plan, line)}<div class="lane-side">
    <h2>${ball ? esc(ball.name) + "로 칠 때" : "이 패턴의 기본 라인"}</h2>
    ${ball ? "" : `<p class="note">이 레인에 보통 맞는 강도의 공을 쓴다고 보고 잡은 라인이에요. 회전수가 많거나 구속이 느리면 공이 더 꺾여서 안쪽으로, 반대면 바깥쪽으로 옮겨요.</p>`}
    ${fit ? `<p class="verdict">${fit}</p><p class="note">이 공의 꺾임 정도는 ${ball.hook.toFixed(1)}, 이 레인에 맞는 정도는 ${plan.target.toFixed(1)}이에요(10이 가장 많이 꺾임). 꺾이는 곳은 패턴 길이로 정해져서 공을 바꿔도 같고, 서는 곳과 겨냥할 곳이 공에 따라 달라져요.</p>` : `<p class="note">${unknown ? `"${esc(state.lane.ball)}"라는 공을 못 찾았어요. 이름을 다시 확인해 주세요. 지금은 기본 라인이에요.` : "위에서 공을 고르면 그 공에 맞는 라인으로 바뀌어요."}</p>`}
    <dl class="specs line"><div><dd>${line.stand}</dd><dt>서는 곳(보드)</dt></div><div><dd>${line.arrow}</dd><dt>겨냥할 화살표 지점(보드)</dt></div><div><dd>${line.breakBoard}</dd><dt>꺾이는 곳(보드)</dt></div></dl>
    <p class="note">오른손 기준이에요. 보드는 오른쪽 거터부터 세고, 왼손이면 왼쪽부터 같은 번호예요. 계산으로 잡은 출발점이니 두세 번 던져 보고 옮기세요.</p>
    <div class="meter" role="img" aria-label="목표 꺾임 정도 10 중 ${plan.target.toFixed(1)}"><span>약한 공</span><div class="track"><i style="inset-inline-start:${((plan.target - 1) / 9 * 100).toFixed(1)}%"></i></div><span>강한 공</span></div>
    <dl class="traits">
      <div><dt>레인</dt><dd>${lane}${flat} 공이 오일을 벗어나는 지점은 ${plan.board}번 보드 근처예요(31의 법칙).</dd></div>
      <div><dt>투구</dt><dd>${style}</dd></div>
    </dl></div></div>
    <section><h2>이 레인에 맞는 공</h2><p class="note">이 레인에 맞는 강도에 가까운 순서예요. 숫자는 그 강도와의 차이예요.</p>${grid(main, { hook: plan.target }, true) || '<p class="note">조건에 맞는 공이 없어요.</p>'}</section>
    ${section("레인이 마르면 바꿀 공", grid(lighter, { hook: plan.target }, true), "몇 게임 치고 나면 오일이 줄어서 공이 일찍 꺾여요. 그때 꺼낼 한 단계 약한 공이에요.")}`;
}

const allPatterns = () => [...PRESETS, ...state.patterns.mine];
const isListed = (p) => !state.patterns.hidden.includes(p.k) && (p.featured || p.mine || state.patterns.added.includes(p.k));
const savePatterns = () => localStorage.setItem(PATTERN_KEY, JSON.stringify(state.patterns));

function patternBox() {
  const v = state.lane;
  const mode = state.patternMode;
  const detailed = state.patterns.detail;
  const listed = allPatterns().filter(isListed);
  const item = (p) => mode === "delete"
    ? `<button type="button" class="pattern-chip" data-pattern-remove="${esc(p.k)}" aria-label="${esc(p.name)} 삭제">${esc(p.name)} <b aria-hidden="true">×</b></button>`
    : detailed
      ? `<button type="button" class="pattern" data-preset="${esc(p.k)}" aria-pressed="${v.preset === p.k}"><strong>${esc(p.name)}</strong><span>${esc(p.kind || "")}</span><span class="pattern-foot"><b>${p.length}피트</b><i>${esc([p.level, p.volume && `${p.volume}mL`, p.ratio && `${p.ratio}:1`].filter(Boolean).join(", "))}</i></span></button>`
      : `<button type="button" class="pattern-chip pattern-pick" data-preset="${esc(p.k)}" aria-pressed="${v.preset === p.k}">${esc(p.name)} <i>${p.length}ft</i></button>`;
  const rest = allPatterns().filter((p) => !isListed(p));
  const add = mode !== "add" ? "" : `<div class="pattern-add">
      ${rest.length ? `<h3>목록에 넣을 패턴</h3><div class="pattern-chips">${rest.map((p) => `<button type="button" class="pattern-chip" data-pattern-add="${esc(p.k)}"><b aria-hidden="true">+</b> ${esc(p.name)}</button>`).join("")}</div>` : ""}
      <h3>내 패턴 만들기</h3>
      <label>패턴 이름<input id="np-name" type="text" maxlength="40" autocomplete="off" placeholder="예: 우리 볼링장 하우스"></label>
      <div class="three"><label>길이 (ft)<input id="np-length" type="number" inputmode="decimal" min="30" max="52" value="${esc(v.length)}"></label>
      <label>오일량 (mL)<input id="np-volume" type="number" inputmode="decimal" min="12" max="35" step="0.1" value="${esc(v.volume)}" placeholder="모름"></label>
      <label>비율 (:1)<input id="np-ratio" type="number" inputmode="decimal" min="1" max="15" step="0.1" value="${esc(v.ratio)}" placeholder="모름"></label></div>
      <label>로드 표 붙여 넣기 (없어도 돼요)<textarea id="np-loads" rows="5" spellcheck="false" placeholder="2L 2R 4 50 18 0 → 8
7L 7R 3 50 18 8 → 15"></textarea></label>
      <p class="note">Kegel, CarryDown, Pinlocity 같은 사이트의 Forward, Reverse 표를 복사해 넣으면 레인 그림이 실제 모양으로 나와요. 길이도 표에서 읽어요.</p>
      <p class="note" id="np-error" role="alert"></p>
      <button type="button" class="primary" data-act="pattern-save">내 패턴으로 저장</button></div>`;
  const tool = (name, label) => `<button type="button" data-pattern-mode="${name}" aria-pressed="${mode === name}">${mode === name ? "완료" : label}</button>`;
  return `<div class="pattern-tools"><div class="seg" role="group" aria-label="보기 방식"><button type="button" data-pattern-view="simple" aria-pressed="${!detailed}">간단히</button><button type="button" data-pattern-view="detail" aria-pressed="${detailed}">자세히</button></div>${tool("add", "추가")}${tool("delete", "삭제")}</div>
    ${add}<div class="${detailed && mode !== "delete" ? "patterns" : "pattern-chips"}">${listed.map(item).join("") || '<p class="note">목록이 비었어요. 추가를 눌러 넣어 주세요.</p>'}</div>
    <p class="note">${mode === "delete" ? "누르면 내 목록에서 빠져요. 기본 패턴은 추가에서 다시 넣을 수 있고, 직접 만든 패턴은 완전히 지워져요." : "목록은 이 브라우저에만 저장돼요. 다른 사람한테는 안 보여요."}</p>`;
}

function onPatternClick(t) {
  const { patternView, patternMode, patternAdd, patternRemove } = t.dataset;
  const p = state.patterns;
  if (patternView) p.detail = patternView === "detail";
  else if (patternMode) state.patternMode = state.patternMode === patternMode ? "" : patternMode;
  else if (patternAdd) {
    p.hidden = p.hidden.filter((k) => k !== patternAdd);
    if (!p.added.includes(patternAdd)) p.added.push(patternAdd);
  } else if (patternRemove) {
    if (p.mine.some((m) => m.k === patternRemove)) p.mine = p.mine.filter((m) => m.k !== patternRemove);
    else p.hidden.push(patternRemove);
    p.added = p.added.filter((k) => k !== patternRemove);
    if (state.lane.preset === patternRemove) state.lane.preset = "custom";
  } else {
    const name = $("#np-name").value.trim();
    const text = $("#np-loads").value.trim();
    const table = parseLoads(text);
    if (text && !table.some(([, , n]) => n > 0)) {
      $("#np-error").textContent = "로드 표를 못 읽었어요. 한 줄에 2L 2R 4 50 18 0 → 8처럼 시작 보드, 끝 보드, 횟수, 거리가 있어야 해요.";
      return;
    }
    const length = table.length ? Math.round(Math.max(...table.flatMap(([, , , from, to]) => [from, to]))) : Number($("#np-length").value);
    if (!name || !(length >= 30 && length <= 52)) {
      $("#np-error").textContent = name ? "길이는 30~52피트로 적어 주세요." : "패턴 이름을 적어 주세요.";
      return;
    }
    const k = `my-${Date.now()}`;
    const num = (id) => ($(id).value === "" ? "" : Number($(id).value));
    p.mine.push({ k, name, kind: "내 패턴", length, volume: num("#np-volume"), ratio: num("#np-ratio"), mine: true, ...(table.length && { loads: table.filter(([, , n]) => n > 0) }) });
    savePatterns();
    state.patternMode = "";
    applyPreset(k);
    return;
  }
  savePatterns();
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  $("#pattern-box").innerHTML = patternBox();
}

function renderLane() {
  const el = $("#detail");
  const v = state.lane;
  document.body.dataset.view = "detail";
  document.title = "오일 패턴, Ballog";
  const field = (id, label, hint, attrs) => `<label>${label}<input id="lane-${id}" inputmode="decimal" value="${esc(v[id])}" ${attrs}><small>${hint}</small></label>`;
  el.innerHTML = `
    <a class="back" href="#">목록으로</a>
    <header class="lane-head"><h1>오일 패턴</h1>
      <p class="lead">칠 패턴이랑 공을 고르고 구속, 회전수를 넣어 보세요. 어디 서서 어디를 보고 칠지 알려 드려요.</p></header>
    <form class="lane-form" id="lane-form">
      <div class="wide" id="pattern-box">${patternBox()}</div>
      <details class="wide lane-values"${v.preset === "custom" ? " open" : ""}><summary>패턴 값 직접 바꾸기</summary><div class="three">
      ${field("length", "길이 (ft)", "패턴 표의 Distance", 'type="number" min="30" max="52" step="1" required')}
      ${field("volume", "오일량 (mL)", "모르면 비워 두세요", 'type="number" min="12" max="35" step="0.1" placeholder="모름"')}
      ${field("ratio", "비율 (:1)", "10:1이면 10", 'type="number" min="1" max="15" step="0.1" placeholder="모름"')}
      </div></details>
      ${field("speed", "구속 (km/h)", "볼링장 전광판에 나오는 값", 'type="number" min="15" max="36" step="0.5" required')}
      ${field("rpm", "회전수 (RPM)", "모르면 스트로커 250, 트위너 350, 크랭커 450, 투핸드 500", 'type="number" min="100" max="650" step="10" required')}
      ${hasProfile() ? (Number(v.speed) === Number(state.profile.speed) && Number(v.rpm) === Number(state.profile.rpm) ? '<p class="note wide">구속과 회전수는 My Bowling Bag에 적어 둔 값이에요. 여기서 바꿔 봐도 돼요.</p>' : `<button type="button" class="ghost wide" data-act="use-profile">My Bowling Bag에 적어 둔 값으로 되돌리기 (구속 ${esc(state.profile.speed)}, 회전수 ${esc(state.profile.rpm)})</button>`) : '<p class="note wide">구속과 회전수를 My Bowling Bag에 적어 두면 여기에 자동으로 들어와요.</p>'}
      <div class="wide myball"><span class="myball-title">My Ball</span>
      ${bagBalls().length ? `<div class="bagpick">${bagBalls().map((b) => `<button type="button" data-ball="${esc(b.label)}" aria-pressed="${v.ball === b.label}">${esc(b.name)}</button>`).join("")}</div>` : '<p class="note">My Bowling Bag에 공을 담아 두면 여기에 먼저 떠요.</p>'}
      <input id="lane-ball" type="search" value="${esc(v.ball)}" placeholder="다른 공은 이름으로 찾기 (한글도 돼요)" autocomplete="off" spellcheck="false" aria-label="My Ball 이름으로 찾기">
      <div class="suggest" id="ball-suggest"></div>
      <small>고르면 그 공에 맞춰 서는 곳과 겨냥할 곳을 계산해요. 비워 두면 기본 라인만 보여 줘요.</small></div>
      <label class="check"><input type="checkbox" id="lane-sale"${v.sale ? " checked" : ""}> 판매 중인 공만</label>
    </form>
    <div id="lane-out">${laneResults()}</div>
    <details class="method"><summary>어떻게 계산하나요</summary>
      <p>목표 꺾임 정도는 기준값 6에서 출발해요. 패턴이 40피트보다 4피트 길어질 때마다 0.9, 오일량이 24mL보다 4mL 많을 때마다 0.5를 더해요. 구속 26km/h에 350RPM을 균형으로 보고, 회전이 그보다 많으면 빼고 적으면 더해요. 오일 비율이 낮으면 디퍼렌셜이 높은 공에 벌점을 줘요.</p>
      <p>볼링에서 널리 쓰는 경험 법칙을 숫자로 옮긴 것이고, 기준값과 가중치는 이 페이지가 정한 값이에요. 레인 바닥 재질, 축 회전과 틸트, 지공에 따라 실제는 달라져요. 출발점으로 쓰세요.</p></details>`;
}

function applyPreset(key) {
  const preset = allPatterns().find((p) => p.k === key);
  state.lane.preset = key;
  if (preset) Object.assign(state.lane, { length: preset.length, ratio: preset.ratio, volume: preset.volume });
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  const before = laneKey();
  renderLane();
  animateLane(before);
}

function onLaneInput(e) {
  const id = e.target.id.replace("lane-", "");
  if (!(id in LANE_DEFAULT)) return;
  state.lane[id] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
  if (id === "length" || id === "ratio" || id === "volume") {
    state.lane.preset = "custom";
    for (const btn of document.querySelectorAll("[data-preset]")) btn.setAttribute("aria-pressed", "false");
  }
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  const before = laneKey();
  $("#lane-out").innerHTML = laneResults();
  animateLane(before);
  if (id === "ball") {
    $("#ball-suggest").innerHTML = state.lane.ball.trim() ? suggestions(state.lane.ball) : "";
    for (const btn of document.querySelectorAll(".bagpick button")) btn.setAttribute("aria-pressed", btn.dataset.ball === state.lane.ball);
  }
}

function renderCompare(ids) {
  const el = $("#detail");
  const [a, b] = ids.map((id) => state.byId.get(id));
  document.body.dataset.view = "detail";
  document.title = "공 비교, Ballog";
  if (!a) { location.hash = ""; return; }
  const head = (x) => `<th scope="col"><a href="#b=${x.id}">${thumb(x, "lg")}<strong>${esc(x.name)}</strong><span>${esc([x.brand, x.year].filter(Boolean).join(", "))}</span></a></th>`;
  const num = (v, digits) => (v === null || v === undefined ? "" : v.toFixed(digits));
  const rows = !b ? "" : [
    ["꺾임 정도", num(a.hook, 1), num(b.hook, 1)], ["외피", a.cover, b.cover], ["커버스톡", a.coverstock, b.coverstock], ["출고 마감", a.finish, b.finish],
    ["코어", a.core, b.core], ["코어 형태", a.coreType, b.coreType], ["RG", num(a.rg, 3), num(b.rg, 3)], ["디퍼렌셜", num(a.diff, 3), num(b.diff, 3)],
    ["매스바이어스", num(a.mb, 3), num(b.mb, 3)], ["판매 상태", a.status, b.status],
  ].filter(([, x, y]) => x || y).map(([k, x, y]) => `<tr${x !== y ? ' class="diff"' : ""}><th scope="row">${k}</th><td>${esc(x || "자료 없음")}</td><td>${esc(y || "자료 없음")}</td></tr>`).join("");
  let verdict = "";
  if (b && a.hasSpec && b.hasSpec) {
    const gap = b.hook - a.hook;
    const score = Math.round(similarity(a, b));
    const hook = Math.abs(gap) < 0.4 ? "꺾이는 정도는 거의 같아요." : `${esc(gap > 0 ? b.name : a.name)}가 ${Math.abs(gap) >= 1.5 ? "꽤 많이" : "조금"} 더 꺾여요(차이 ${Math.abs(gap).toFixed(1)}).`;
    const roll = Math.abs(a.rg - b.rg) < 0.015 ? "구르기 시작하는 시점도 비슷해요." : `${esc(a.rg < b.rg ? a.name : b.name)}가 RG가 낮아서 더 일찍 구르기 시작해요.`;
    const role = score >= 80 ? "둘은 역할이 거의 겹쳐요. 둘 다 살 필요는 적어요." : score >= 40 ? "성격은 가깝지만 차이가 있어요." : "성격이 꽤 달라서 서로 다른 상황에 쓸 수 있어요.";
    verdict = `<p class="verdict">${role}</p><p class="note">${hook} ${roll} 스펙이 가까운 정도는 100점 중 ${score}점이에요.</p>`;
  }
  el.innerHTML = `
    <a class="back" href="#b=${a.id}">${esc(a.name)}로 돌아가기</a>
    <header class="lane-head"><h1>공 비교</h1></header>
    <div class="vs-pick"><label for="vs-pick">비교할 공</label><input id="vs-pick" type="search" value="${b ? esc(b.label) : ""}" placeholder="공 이름으로 찾기 (한글도 돼요)" autocomplete="off" spellcheck="false">
      <div class="suggest" id="vs-suggest">${b ? "" : suggestions("", "vs", a.id)}</div>
      <small>${!b && bagBalls().some((o) => o.id !== a.id) ? "My Bowling Bag의 공을 먼저 보여 드려요. " : ""}후보를 누르면 바로 비교해요. RG와 디퍼렌셜 자료가 있는 공만 나와요.</small></div>
    ${b ? `${verdict}<div class="vs-wrap"><table class="vs"><thead><tr><td></td>${head(a)}${head(b)}</tr></thead><tbody>${rows}</tbody></table></div><p class="note">서로 다른 칸은 밝게 표시했어요. RG와 디퍼렌셜은 15파운드 기준이에요.</p>` : ""}`;
}

function currentId() {
  return new URLSearchParams(location.hash.slice(1)).get("b") || "";
}

function render() {
  const hash = location.hash;
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("b")) state.shownId = "";
  const sharedIds = (params.get("bag") || "").split(",").filter((id) => state.byId.has(id));
  state.shared = sharedIds.length ? new Set(sharedIds) : null;
  state.tab = hash === "#bag" || state.shared ? "bag" : "all";
  for (const [id, on] of [["#nav-all", hash === "" || hash === "#"], ["#nav-lane", hash === "#lane"], ["#nav-bag", state.tab === "bag"]]) {
    if (on) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current");
  }
  for (const el of document.querySelectorAll(".brandbar, .filters")) el.hidden = state.tab === "bag";
  if (state.tab === "bag") $("#filter-panel").hidden = true;
  $("#filter-toggle").setAttribute("aria-expanded", String(!$("#filter-panel").hidden));
  $("#headline").innerHTML = state.shared ? `받은 볼링백. <span>공 ${state.shared.size}개예요. 담으면 My Bowling Bag에 더해져요.</span>` : state.tab === "bag" ? "My Bowling Bag. <span>가진 공을 담아 두세요. 다른 공을 볼 때 가진 공과 비슷한지 알려 드려요.</span>" : "Lookin' for?";
  renderList();
  if (hash === "#lane") { renderLane(); window.scrollTo(0, 0); } else if (params.has("vs")) { renderCompare(params.get("vs").split(",")); window.scrollTo(0, 0); } else renderDetail();
  if (document.body.dataset.view === "list") {
    const last = state.lastId && document.querySelector(`.tile[href="#b=${state.lastId}"] .ball`);
    if (last) last.style.viewTransitionName = "ball";
    window.scrollTo(0, hash === "" || hash === "#" ? state.listScroll || 0 : 0);
  }
}

const laneKey = () => document.querySelector(".lane-svg")?.dataset.key || "";

function animateLane(before) {
  const svg = document.querySelector(".lane-svg");
  if (!svg || !before || svg.dataset.key === before) return;
  const timing = { duration: 420, easing: "cubic-bezier(0.2, 0, 0, 1)" };
  svg.querySelector(".lane-oil").animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], timing);
  svg.querySelector(".lane-path").animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, delay: 120, fill: "backwards" });
}

async function load() {
  const el = $("#detail");
  document.body.dataset.view = "detail";
  el.innerHTML = '<div class="empty"><p>공 목록을 불러오고 있어요</p></div>';
  try {
    const res = await fetch("data/balls.json");
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    state.exported = data.exported;
    const cores = await fetch("data/cores.json").then((r) => (r.ok ? r.json() : {}), () => ({}));
    prepare(data.balls, cores);
  } catch {
    el.innerHTML = '<div class="empty"><h2>공 목록을 불러오지 못했어요</h2><p>연결을 확인한 뒤 다시 시도하세요.</p><button type="button" class="primary" id="retry">다시 시도</button></div>';
    $("#retry").addEventListener("click", load);
    return;
  }
  const tally = (key) => [...state.balls.reduce((m, b) => m.set(b[key], (m.get(b[key]) || 0) + 1), new Map())].filter(([v]) => v).sort((a, b) => b[1] - a[1]).map(([v]) => v);
  fillSelect($("#f-brand"), tally("brand"));
  fillSelect($("#f-cover"), tally("cover"));
  $("#brands").innerHTML = ["", ...tally("brand")].map((v) => `<button type="button" data-brand="${esc(v)}" aria-pressed="${v === ""}"><span>${esc(v || "전체")}</span></button>`).join("");
  for (const url of Object.values(BRAND_LOGO)) new Image().src = url;
  brandEdges();
  render();
}

$("#more").addEventListener("click", () => { state.shown += PAGE_SIZE; renderList(); });
for (const id of ["#q", "#f-brand", "#f-cover", "#f-power", "#f-sort", "#f-spec", "#f-sale", "#f-recent"]) {
  $(id).addEventListener("input", () => { state.shown = PAGE_SIZE; renderList(); });
}
$("#detail").addEventListener("click", (e) => {
  const patternTool = e.target.closest('[data-pattern-view], [data-pattern-mode], [data-pattern-add], [data-pattern-remove], [data-act="pattern-save"]');
  if (patternTool) { onPatternClick(patternTool); return; }
  const pattern = e.target.closest("[data-preset]");
  if (pattern) { applyPreset(pattern.dataset.preset); return; }
  if (e.target.closest('[data-act="use-profile"]')) {
    Object.assign(state.lane, { speed: state.profile.speed, rpm: state.profile.rpm });
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    renderLane();
    return;
  }
  const versus = e.target.closest("[data-vs]");
  if (versus) {
    location.hash = `vs=${new URLSearchParams(location.hash.slice(1)).get("vs").split(",")[0]},${versus.dataset.vs}`;
    return;
  }
  const picked = e.target.closest("[data-ball]");
  if (picked) {
    state.lane.ball = picked.dataset.ball;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
    renderLane();
    return;
  }
  if (e.target.classList.contains("core-img")) { e.target.classList.toggle("zoom"); return; }
  if (e.target.id !== "bag-toggle") return;
  const id = currentId();
  if (state.bag.has(id)) state.bag.delete(id); else state.bag.add(id);
  localStorage.setItem(BAG_KEY, JSON.stringify([...state.bag]));
  render();
  $("#bag-toggle").focus({ preventScroll: true });
});
$("#detail").addEventListener("input", (e) => {
  if (e.target.id === "vs-pick") {
    const base = new URLSearchParams(location.hash.slice(1)).get("vs").split(",")[0];
    $("#vs-suggest").innerHTML = suggestions(e.target.value, "vs", base);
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
  renderList();
});
$("#filter-chips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  if (chip.dataset.check) $(chip.dataset.check).checked = !$(chip.dataset.check).checked;
  else $(chip.dataset.sel).value = chip.getAttribute("aria-pressed") === "true" && chip.dataset.sel === "#f-sort" ? "" : chip.dataset.val;
  state.shown = PAGE_SIZE;
  renderList();
});
$("#filter-reset").addEventListener("click", () => {
  for (const id of ["#f-cover", "#f-power", "#f-sort"]) $(id).value = "";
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
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
  if (Number(e.target.value) > 0) {
    state.lane[key] = e.target.value;
    localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  }
  $("#me-note").textContent = profileNote();
});
$("#bagbar").addEventListener("click", async (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "import") {
    for (const id of state.shared) state.bag.add(id);
    localStorage.setItem(BAG_KEY, JSON.stringify([...state.bag]));
    location.hash = "bag";
  } else if (act === "share") {
    const url = `${location.origin}${location.pathname}#bag=${[...state.bag].join(",")}`;
    const copied = await navigator.clipboard?.writeText(url).then(() => true, () => false);
    $("#share-out").innerHTML = `${copied ? "링크를 복사했어요. 붙여 넣어 보내세요." : "아래 링크를 길게 눌러 복사하세요."}<input type="text" readonly value="${esc(url)}" aria-label="볼링백 링크">`;
  }
});
function flashLogo(btn) {
  const url = BRAND_LOGO[btn.dataset.brand];
  if (!url || btn.querySelector(".brand-flash")) return;
  const img = new Image();
  img.className = `brand-flash${LOGO_ON_DARK.has(btn.dataset.brand) ? " inv" : ""}`;
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.onload = () => {
    btn.append(img);
    btn.classList.add("flash");
    img.addEventListener("animationend", () => { img.remove(); btn.classList.remove("flash"); }, { once: true });
  };
  img.src = url;
}

const logo = document.querySelector(".logo");
let logoTimer = 0;
let logoBusy = false;
async function strike() {
  if (logoBusy) return;
  logoBusy = true;
  const ball = logo.querySelector("svg");
  const chars = [...logo.querySelectorAll(".ch")];
  const letters = [...logo.querySelectorAll(".l b")];
  const pins = [...logo.querySelectorAll(".pin")];
  const start = ball.getBoundingClientRect();
  const marks = chars.map((el) => el.getBoundingClientRect().left - start.right + 6);
  const end = logo.getBoundingClientRect().right - start.left + 70;
  const back = -86;
  const hold = { fill: "forwards" };
  for (const el of letters) el.animate({ opacity: 0 }, { duration: 220, ...hold });
  for (const el of pins) el.animate({ opacity: 1 }, { duration: 220, ...hold });
  await ball.animate([{ transform: "none" }, { transform: `translateX(${back}px) rotate(-250deg)` }], { duration: 380, easing: "cubic-bezier(0.3, 0, 0.2, 1)", ...hold }).finished;
  await ball.animate([{ transform: `translateX(${back}px) rotate(-250deg)` }, { transform: `translateX(${back - 10}px) rotate(-275deg)` }], { duration: 150, easing: "ease-out", ...hold }).finished;
  const knock = (el, i) => {
    const pin = el.classList.contains("l");
    const up = (pin ? 30 : 16) + (i % 2) * 10;
    const far = 26 + i * 7 + (pin ? 16 : 0);
    const spin = (pin ? 250 : 120) + i * 22;
    el.animate([
      { transform: "none" },
      { transform: `translate(${far * 0.45}px, -${up}px) rotate(${spin * 0.5}deg)`, offset: 0.32 },
      { transform: `translate(${far}px, 9px) rotate(${spin}deg)`, offset: 0.78 },
      { transform: `translate(${far + 5}px, 6px) rotate(${spin + 12}deg)` },
    ], { duration: 600, easing: "cubic-bezier(0.2, 0.6, 0.4, 1)", ...hold });
  };
  await new Promise((done) => {
    const from = back - 10;
    const span = 710;
    const t0 = performance.now();
    let next = 0;
    const frame = (now) => {
      const t = Math.min(1, (now - t0) / span);
      const x = from + (end - from) * t ** 2.6;
      ball.style.transform = `translateX(${x}px) rotate(${-275 + (x - from) * 3.2}deg)`;
      ball.style.opacity = t > 0.86 ? String(1 - (t - 0.86) / 0.14) : "1";
      while (next < chars.length && x >= marks[next]) knock(chars[next], next++);
      if (t < 1) requestAnimationFrame(frame); else done();
    };
    for (const a of ball.getAnimations()) a.cancel();
    requestAnimationFrame(frame);
  });
  await new Promise((done) => setTimeout(done, 900));
  await logo.querySelector(".word").animate({ opacity: 0 }, { duration: 200, ...hold }).finished;
  for (const el of [...chars, ...letters, ...pins, logo.querySelector(".word")]) for (const a of el.getAnimations()) a.cancel();
  ball.style.transform = "";
  ball.style.opacity = "";
  logo.querySelector(".word").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
  await ball.animate([{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(0.2, 1.4, 0.4, 1)" }).finished;
  logoBusy = false;
}
logo.addEventListener("pointerenter", (e) => {
  if (e.pointerType !== "mouse") return;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(strike, 1000);
});
logo.addEventListener("pointerleave", () => clearTimeout(logoTimer));

let glideFrame = 0;
function glide(el, to, ms = 420) {
  const from = el.scrollLeft;
  const target = clamp(to, 0, el.scrollWidth - el.clientWidth);
  const start = performance.now();
  cancelAnimationFrame(glideFrame);
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.scrollLeft = from + (target - from) * (1 - (1 - t) ** 3);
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
  $("#f-brand").value = btn.dataset.brand;
  flashLogo(btn);
  for (const el of $("#brands").children) el.setAttribute("aria-pressed", el === btn);
  state.shown = PAGE_SIZE;
  renderList();
});
$("#list").addEventListener("click", (e) => {
  const tile = e.target.closest(".tile");
  if (!tile) return;
  state.lastId = tile.getAttribute("href").slice(3);
  state.listScroll = window.scrollY;
  for (const el of document.querySelectorAll("#list .ball")) el.style.viewTransitionName = "";
  tile.querySelector(".ball").style.viewTransitionName = "ball";
});
window.addEventListener("hashchange", () => {
  if (document.startViewTransition) document.startViewTransition(render); else render();
});

load();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
