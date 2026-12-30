const PAGE_SIZE = 60;
const BAG_KEY = "bowling-bag";
const LANE_KEY = "bowling-lane";
const LANE_DEFAULT = { preset: "house", length: 40, volume: "", ratio: 10, speed: 26, rpm: 350, sale: true };
const PRESETS = [
  ["house", "하우스 패턴 (일반 볼링장)", 40, 10],
  ["easy-street", "Kegel 이지 스트리트 7938 · 39피트", 39, 12, 22.4],
  ["plutonium", "Kegel 플루토늄 2239 (스포츠) · 39피트", 39, 2.26, 26.66],
  ["jinseung-a", "2026 진승 A 타입 · 45피트", 45, 9, 29.5],
  ["jinseung-b", "2026 진승 B 타입 · 44피트", 44, 6.36, 29.8],
  ["jinseung-c", "2026 진승 C 타입 · 43피트", 43, 12.27, 29.9],
  ["jinseung-4th", "제4회 진승 아마추어 챔피언십 · 43피트", 43, 10.91, 27.5],
  ["andong-4th", "제4회 안동컵 오픈부 본선 · 43피트", 43, 3.83, 30.55],
  ["wolf", "PBA 울프 32피트", 32, 3],
  ["cheetah", "PBA 치타 33피트", 33, 3],
  ["viper", "PBA 바이퍼 36피트", 36, 3],
  ["chameleon", "PBA 카멜레온 39피트", 39, 3],
  ["bear", "PBA 베어 41피트", 41, 3],
  ["scorpion", "PBA 스콜피온 42피트", 42, 3],
  ["dragon", "PBA 드래곤 45피트", 45, 3],
  ["shark", "PBA 샤크 48피트", 48, 3],
  ["custom", "직접 입력", null, null],
];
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
  lane: { ...LANE_DEFAULT, ...JSON.parse(localStorage.getItem(LANE_KEY) || "{}") },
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
  return parts.join(" · ");
}

function prepare(raw) {
  for (const b of raw) {
    b.year = (b.released || b.usbc || "").slice(0, 4);
    b.recent = Number(b.year) >= 2020;
    b.hasSpec = b.rg !== null && b.diff !== null;
    b.rough = surface(b.finish);
    b.hook = hookIndex(b);
    b.key = `${b.name} ${b.ko} ${b.brand}`.toLowerCase();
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
  state.bag = new Set([...state.bag].filter((id) => state.byId.has(id)));
}

function fillSelect(el, values) {
  el.insertAdjacentHTML("beforeend", values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join(""));
}

function filtered() {
  const words = $("#q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const brand = $("#f-brand").value, cover = $("#f-cover").value;
  const spec = $("#f-spec").checked, sale = $("#f-sale").checked, recent = $("#f-recent").checked;
  const inBag = state.tab === "bag";
  return state.balls.filter((b) =>
    (inBag ? state.bag.has(b.id) : (!spec || b.hasSpec) && (!sale || b.status === "판매 중") && (!recent || b.recent)) &&
    (!brand || b.brand === brand) && (!cover || b.cover === cover) && words.every((w) => b.key.includes(w)));
}

const thumb = (b, cls = "") => b.photo
  ? `<img class="ball ${cls}" src="${esc(b.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : `<span class="ball none ${cls}" aria-hidden="true"></span>`;

const specLine = (b) => [b.cover, b.hasSpec ? `RG ${b.rg.toFixed(3)}` : "", b.hasSpec ? `DF ${b.diff.toFixed(3)}` : "스펙 자료 없음"].filter(Boolean).join(" · ");

function renderList() {
  const rows = filtered();
  const current = currentId();
  $("#count").textContent = state.tab === "bag" && !state.bag.size
    ? "아직 담은 공이 없습니다. 공을 열어 ‘내 볼링백에 담기’를 누르세요."
    : `${rows.length.toLocaleString("ko-KR")}개`;
  $("#list").innerHTML = rows.slice(0, state.shown).map((b) => `
    <li><a class="row" href="#b=${b.id}"${b.id === current ? ' aria-current="true"' : ""}>
      ${thumb(b)}
      <span class="row-text"><strong>${esc(b.name)}</strong>
      <span>${esc([b.brand, b.year, b.cover].filter(Boolean).join(" · "))}</span></span>
    </a></li>`).join("");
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
      <span>${esc([b.brand, b.year, b.status === "판매 중" ? "판매 중" : ""].filter(Boolean).join(" · "))}</span>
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
    out.push(["RG", `${b.rg.toFixed(3)}. ${b.rg < 2.5 ? "낮은 편이라 일찍 구르기 시작합니다" : b.rg <= 2.55 ? "중간 정도입니다" : "높은 편이라 길게 가다가 늦게 구릅니다"}`]);
    out.push(["디퍼렌셜", `${b.diff.toFixed(3)}. ${b.diff < 0.035 ? "낮아서 움직임이 완만하고 예측하기 쉽습니다" : b.diff <= 0.05 ? "중간 정도입니다" : "높아서 꺾이는 폭이 큽니다"}`]);
  }
  if (b.coreType === "비대칭") out.push(["코어", `비대칭${b.mb !== null ? ` (매스바이어스 ${b.mb.toFixed(3)})` : ""}. 꺾이는 지점이 더 뚜렷한 편입니다`]);
  else if (b.coreType === "대칭") out.push(["코어", "대칭. 움직임이 고르고 다루기 쉬운 편입니다"]);
  if (b.lane) out.push(["제조사 권장 레인", b.lane]);
  return out;
}

function bagCompare(b) {
  const owned = [...state.bag].map((id) => state.byId.get(id)).filter((o) => o && o.id !== b.id && o.hasSpec);
  if (!owned.length || !b.hasSpec) return "";
  const ranked = owned.map((o) => ({ o, s: similarity(b, o) })).sort((x, y) => y.s - x.s);
  const top = ranked[0];
  const verdict = top.s >= 80 ? `가진 공 중 ${esc(top.o.name)}와 스펙이 거의 같습니다. 역할이 겹칠 수 있습니다.`
    : top.s >= 40 ? `가진 공 중 ${esc(top.o.name)}와 가장 가깝지만 차이가 있습니다.`
    : "가진 공들과 스펙이 달라 다른 역할을 맡을 수 있습니다.";
  return section("내 볼링백과 비교", `<p class="verdict">${verdict}</p>${grid(ranked.slice(0, 4).map((r) => r.o), b)}`);
}

function pool(b) {
  return state.balls.filter((o) => o.hasSpec && o.id !== b.id && (!state.simSale || o.status === "판매 중") && (!state.simOther || o.brand !== b.brand));
}

function renderDetail() {
  const el = $("#detail");
  const b = state.byId.get(currentId());
  document.body.dataset.view = b ? "detail" : "list";
  if (!b) {
    const picks = state.balls.filter((x) => x.hasSpec && x.status === "판매 중" && x.photo).slice(0, 6);
    el.innerHTML = `<div class="empty"><h2>공을 고르면 스펙이 가까운 공을 찾아 줍니다</h2>
      <p>왼쪽에서 공을 검색해 고르세요. 가진 공을 ‘내 볼링백’에 담아 두면 새 공이 가진 공과 겹치는지도 알려 줍니다.</p>
      <p><a class="ghost" href="#lane">오일 패턴과 투구로 추천받기</a></p>
      ${grid(picks, null)}</div>`;
    document.title = "볼링공 찾기";
    return;
  }
  document.title = `${b.name} · 볼링공 찾기`;
  const inBag = state.bag.has(b.id);
  const facts = [["커버스톡", b.coverstock], ["출고 마감", b.finish], ["코어", b.core], ["출시일", b.released], ["USBC 승인일", b.usbc], ["등급", b.grade]].filter(([, v]) => v);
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
    body += `<section><h2>비슷한 공</h2><p class="note">RG, 디퍼렌셜, 매스바이어스, 외피, 코어, 마감이 가까운 순서입니다. 숫자는 스펙이 가까운 정도이고, 실제 구질이 같다는 뜻은 아닙니다.</p>${chips}${grid(similar, b) || '<p class="note">조건에 맞는 공이 없습니다.</p>'}</section>`;
    body += section("조금 덜 꺾이는 공", grid(shifted(-1), b, true), "꺾임 정도가 한 단계쯤 낮은 공 중에서 나머지 스펙이 가까운 공입니다.");
    body += section("조금 더 꺾이는 공", grid(shifted(1), b, true), "꺾임 정도가 한 단계쯤 높은 공 중에서 나머지 스펙이 가까운 공입니다.");
  } else {
    body += `<section><h2>비슷한 공</h2><p class="note">이 공은 RG와 디퍼렌셜 자료가 없어 비슷한 공을 계산할 수 없습니다.</p></section>`;
  }
  const brandBalls = state.balls.filter((o) => o.brand === b.brand && o.id !== b.id);
  const line = brandBalls.filter((o) => (o.line === b.line || o.name.toLowerCase().startsWith(b.line + " ")) && b.line.length > 2).slice(0, 8);
  const lineIds = new Set(line.map((o) => o.id));
  body += section(`같은 계열 (${esc(b.lineName)})`, grid(line, null));
  body += section(`${esc(b.brand)}의 다른 공`, grid(brandBalls.filter((o) => !lineIds.has(o.id)).slice(0, 8), null), "최근에 나온 순서입니다.");

  el.innerHTML = `
    <a class="back" href="#">목록으로</a>
    <header class="hero">
      ${thumb(b, "big")}
      <div class="hero-text">
        <p class="brand">${esc([b.brand, b.year].filter(Boolean).join(" · "))}</p>
        <h1>${esc(b.name)}</h1>
        ${b.ko ? `<p class="ko">${esc(b.ko)}</p>` : ""}
        <p class="status" data-status="${esc(b.status)}">${esc(b.status || "판매 상태 미확인")}</p>
        <div class="actions">
          <button type="button" class="primary" id="bag-toggle" aria-pressed="${inBag}">${inBag ? "내 볼링백에서 빼기" : "내 볼링백에 담기"}</button>
          ${b.source ? `<a class="ghost" href="${esc(b.source)}" target="_blank" rel="noopener">원자료 보기</a>` : ""}
        </div>
      </div>
    </header>
    ${b.note ? `<p class="lead">${esc(b.note)}</p>` : ""}
    <section><h2>이 공의 성격</h2>
      ${b.hook === null ? "" : `<div class="meter" role="img" aria-label="꺾임 정도 10 중 ${b.hook.toFixed(1)}"><span>덜 꺾임</span><div class="track"><i style="inset-inline-start:${((b.hook - 1) / 9 * 100).toFixed(1)}%"></i></div><span>많이 꺾임</span></div><p class="note">꺾임 정도는 외피, 디퍼렌셜, RG, 마감으로 추정한 값입니다. 구속과 회전수, 지공에 따라 달라집니다.</p>`}
      <dl class="traits">${traits(b).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${b.memo ? `<p class="note">${esc(b.memo)}</p>` : ""}
    </section>
    ${body}
    <section><h2>스펙</h2><dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <p class="note">RG와 디퍼렌셜은 15파운드 기준입니다. 판매 상태는 자료 사이트 기준이라 실제 재고와 다를 수 있습니다.</p></section>
    <details class="method"><summary>어떻게 계산하나요</summary>
      <p>두 공의 RG 차이(0.03을 한 단위로), 디퍼렌셜 차이(0.008), 매스바이어스 차이(0.008), 외피 종류, 코어의 대칭 여부, 표면 마감의 거칠기를 하나의 거리로 합칩니다. 거리가 0이면 100%이고 멀어질수록 낮아집니다. 사람이 고른 추천이 아니라 같은 공식으로 계산한 결과입니다.</p>
      <p>자료는 볼링공 도감(${esc(state.exported)} 기준, ${state.balls.length.toLocaleString("ko-KR")}개)에서 가져왔습니다. 스펙이 없는 공은 계산에서 빠집니다.</p></details>`;
  el.scrollTop = 0;
  window.scrollTo(0, 0);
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
  const style = plan.balance > 1.2 ? "구속에 비해 회전이 많은 편입니다. 공이 일찍 꺾이기 쉬워 한 단계 약한 공, RG가 높은 공을 우선했습니다."
    : plan.balance < 0.85 ? "회전에 비해 구속이 빠른 편입니다. 공이 밀리기 쉬워 한 단계 강한 공, RG가 낮은 공을 우선했습니다."
    : "구속과 회전이 균형에 가까워 투구 성향으로 더하거나 뺀 것이 거의 없습니다.";
  const lane = plan.length <= 36 ? "짧은 패턴이라 공이 일찍 꺾입니다. 약한 공이 맞습니다."
    : plan.length >= 42 ? "긴 패턴이라 공이 늦게 꺾입니다. 오일에서 일찍 구르는 강한 공이 맞습니다."
    : "중간 길이 패턴입니다.";
  const flat = plan.control === 1 ? " 오일 비율이 낮은 스포츠 패턴이라 디퍼렌셜이 낮아 움직임이 완만한 공을 우선했습니다." : plan.control === 0.5 ? " 오일 비율이 중간이라 디퍼렌셜이 아주 높은 공은 조금 뒤로 미뤘습니다." : "";
  return `
    <div class="meter" role="img" aria-label="목표 꺾임 정도 10 중 ${plan.target.toFixed(1)}"><span>약한 공</span><div class="track"><i style="inset-inline-start:${((plan.target - 1) / 9 * 100).toFixed(1)}%"></i></div><span>강한 공</span></div>
    <dl class="traits">
      <div><dt>레인</dt><dd>${lane}${flat} 공이 오일을 벗어나는 지점은 ${plan.board}번 보드 근처입니다(31의 법칙).</dd></div>
      <div><dt>투구</dt><dd>${style}</dd></div>
    </dl>
    <section><h2>이 레인에 맞는 공</h2><p class="note">목표 꺾임 정도에 가까운 순서입니다. 숫자는 목표와의 차이입니다.</p>${grid(main, { hook: plan.target }, true) || '<p class="note">조건에 맞는 공이 없습니다.</p>'}</section>
    ${section("레인이 마르면 바꿀 공", grid(lighter, { hook: plan.target }, true), "게임이 진행되어 오일이 줄면 공이 일찍 꺾입니다. 한 단계 약한 공입니다.")}`;
}

function renderLane() {
  const el = $("#detail");
  const v = state.lane;
  document.body.dataset.view = "detail";
  document.title = "레인으로 찾기 · 볼링공 찾기";
  const field = (id, label, hint, attrs) => `<label>${label}<input id="lane-${id}" inputmode="decimal" value="${esc(v[id])}" ${attrs}><small>${hint}</small></label>`;
  el.innerHTML = `
    <a class="back" href="#">목록으로</a>
    <header class="lane-head"><h1>레인과 투구로 찾기</h1>
      <p class="lead">오일 패턴 표의 값과 내 구속, 회전수를 넣으면 맞는 강도의 공을 계산합니다.</p></header>
    <form class="lane-form" id="lane-form">
      <label class="wide">패턴<select id="lane-preset">${PRESETS.map(([k, name]) => `<option value="${k}"${v.preset === k ? " selected" : ""}>${name}</option>`).join("")}</select><small>패턴을 고르면 길이, 오일량, 비율이 채워집니다. 다른 패턴은 표의 값을 아래에 직접 넣으세요.</small></label>
      ${field("length", "패턴 길이 (피트)", "패턴 표의 Oil Pattern Distance", 'type="number" min="30" max="52" step="1" required')}
      ${field("volume", "총 오일량 (mL)", "모르면 비워 두세요", 'type="number" min="12" max="35" step="0.1" placeholder="모름"')}
      ${field("ratio", "오일 비율 (안쪽 : 바깥)", "10:1이면 10. 모르면 비워 두세요", 'type="number" min="1" max="15" step="0.1" placeholder="모름"')}
      ${field("speed", "구속 (km/h)", "볼링장 전광판에 나오는 값", 'type="number" min="15" max="36" step="0.5" required')}
      ${field("rpm", "회전수 (RPM)", "모르면 스트로커 250, 트위너 350, 크랭커 450, 투핸드 500", 'type="number" min="100" max="650" step="10" required')}
      <label class="check"><input type="checkbox" id="lane-sale"${v.sale ? " checked" : ""}> 판매 중인 공만</label>
    </form>
    <div id="lane-out">${laneResults()}</div>
    <details class="method"><summary>어떻게 계산하나요</summary>
      <p>목표 꺾임 정도는 기준값 6에서 출발합니다. 패턴이 40피트보다 4피트 길어질 때마다 0.9, 오일량이 24mL보다 4mL 많을 때마다 0.5를 더합니다. 구속 26km/h에 350RPM을 균형으로 보고, 회전이 그보다 많으면 빼고 적으면 더합니다. 오일 비율이 낮으면 디퍼렌셜이 높은 공에 벌점을 줍니다.</p>
      <p>볼링에서 널리 쓰는 경험 법칙을 숫자로 옮긴 것이고, 기준값과 가중치는 이 페이지가 정한 값입니다. 레인 바닥 재질, 축 회전과 틸트, 지공에 따라 실제는 달라집니다. 출발점으로 쓰세요.</p></details>`;
  window.scrollTo(0, 0);
}

function onLaneInput(e) {
  const id = e.target.id.replace("lane-", "");
  if (!(id in LANE_DEFAULT)) return;
  if (id === "preset") {
    const [, , length, ratio, volume = ""] = PRESETS.find(([k]) => k === e.target.value);
    state.lane.preset = e.target.value;
    if (length !== null) {
      Object.assign(state.lane, { length, ratio, volume });
      $("#lane-length").value = length;
      $("#lane-ratio").value = ratio;
      $("#lane-volume").value = volume;
    }
  } else {
    state.lane[id] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (id === "length" || id === "ratio" || id === "volume") { state.lane.preset = "custom"; $("#lane-preset").value = "custom"; }
  }
  localStorage.setItem(LANE_KEY, JSON.stringify(state.lane));
  $("#lane-out").innerHTML = laneResults();
}

function currentId() {
  return new URLSearchParams(location.hash.slice(1)).get("b") || "";
}

function render() {
  renderList();
  if (location.hash === "#lane") renderLane(); else renderDetail();
}

async function load() {
  const el = $("#detail");
  el.innerHTML = '<div class="empty"><p>공 목록을 불러오고 있습니다</p></div>';
  try {
    const res = await fetch("data/balls.json");
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    state.exported = data.exported;
    prepare(data.balls);
  } catch {
    el.innerHTML = '<div class="empty"><h2>공 목록을 불러오지 못했습니다</h2><p>연결을 확인한 뒤 다시 시도하세요.</p><button type="button" class="primary" id="retry">다시 시도</button></div>';
    $("#retry").addEventListener("click", load);
    return;
  }
  const tally = (key) => [...state.balls.reduce((m, b) => m.set(b[key], (m.get(b[key]) || 0) + 1), new Map())].filter(([v]) => v).sort((a, b) => b[1] - a[1]).map(([v]) => v);
  fillSelect($("#f-brand"), tally("brand"));
  fillSelect($("#f-cover"), tally("cover"));
  render();
}

function setTab(tab) {
  state.tab = tab;
  state.shown = PAGE_SIZE;
  $("#tab-all").setAttribute("aria-selected", tab === "all");
  $("#tab-bag").setAttribute("aria-selected", tab === "bag");
  document.querySelector(".toggles").hidden = tab === "bag";
  renderList();
}

$("#tab-all").addEventListener("click", () => setTab("all"));
$("#tab-bag").addEventListener("click", () => setTab("bag"));
$("#more").addEventListener("click", () => { state.shown += PAGE_SIZE; renderList(); });
for (const id of ["#q", "#f-brand", "#f-cover", "#f-spec", "#f-sale", "#f-recent"]) {
  $(id).addEventListener("input", () => { state.shown = PAGE_SIZE; renderList(); });
}
$("#detail").addEventListener("click", (e) => {
  if (e.target.id !== "bag-toggle") return;
  const id = currentId();
  if (state.bag.has(id)) state.bag.delete(id); else state.bag.add(id);
  localStorage.setItem(BAG_KEY, JSON.stringify([...state.bag]));
  render();
});
$("#detail").addEventListener("input", (e) => {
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
  if (e.target instanceof HTMLImageElement && e.target.classList.contains("ball")) {
    const blank = document.createElement("span");
    blank.className = e.target.className + " none";
    blank.setAttribute("aria-hidden", "true");
    e.target.replaceWith(blank);
  }
}, true);
window.addEventListener("hashchange", render);

load();
