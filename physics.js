// 공이 레인에서 미끄러지고 구르는 움직임을 시간 순서대로 계산한다.
// 식: Ji 외, AIP Advances 15, 045222 (2025).
// 마찰 값(MU_DRY, MU_OIL, FLARE)은 USBC 투구 로봇 실험(2015)에 맞춘 것 그대로다. 오일이 얼마나 깔리면 덜 걸리는지(OIL_HALF)만 2027-01에 다시 맞췄다:
// 로드 표가 있는 레인에서 잰 투구 21줄(투구 로봇 8줄, 사람 13줄).
// 견준 결과(2027-01, 핀 앞 자리를 실제로 잰 투구 60줄): 투구 로봇 39줄은 핀 앞에서 평균 2.4보드, 사람이 던진 21줄은 3.1보드 어긋났다. 이 60줄 가운데 20줄은 OIL_HALF를 맞추는 데도 쓴 것이다. 레인 테이프의 1단위는 0.57µL로 봤다.
// 모르는 것: 릴리스 15mph(엔터 구속 23km/h)보다 느린 공은 잰 자료가 없다. 지공(레이아웃)은 넣지 않았다. RG는 잰 것만큼 차이를 내지 못한다.
// 스트라이크 확률: USBC 핀 캐리 연구(입사각 2, 4, 6도).
const G = 9.81, R = 0.1085, FT = 0.3048, BOARD = 0.02703, INCH = 0.0254;
const MU_OIL = 0.004, MU_DRY = 0.145, FLARE = 2, OIL_HALF = 2.3, OIL_POW = 0.5;
// 플레어가 충분해지면 Diff가 더 커도 더 휘지 않는 것으로 본다. 근거는 USBC 볼러 시험 하나다(볼러 한 명, 하우스 패턴: 0.030과 0.060은 평균 1.3보드·0.4도 차이,
// 0.060과 0.080은 거의 같음). 모든 공과 투구에서 0.06이 한계라는 것은 확인된 사실이 아니라 이 계산의 가정이다
const FLARE_FULL = 0.06;
export const CENTER = 20;

const STRIKE = {
  2: [19, 11, 15, 53, 66, 79, 92, 95, 96, 97, 83, 73, 72, 76, 42, 28, 23, 28, 43, 28, 9],
  4: [3, 8, 48, 62, 77, 87, 95, 89, 98, 97, 91, 78, 62, 36, 50, 67, 65, 56, 38, 13, 4],
  6: [19, 58, 56, 87, 94, 93, 97, 99, 100, 99, 95, 83, 79, 47, 40, 67, 78, 59, 27, 7, 8],
};

// board: 핀에 닿을 때 공 가운데(던지는 손 쪽에서 센 보드), angle: 입사각(도)
export function strikeChance(board, angle) {
  const slot = ((CENTER - board) * BOARD / INCH - 0.5) / 0.25;
  if (slot < 0 || slot > 20 || angle < 0) return 0;
  const i = Math.min(19, Math.floor(slot)), t = slot - i;
  const at = (deg) => STRIKE[deg][i] * (1 - t) + STRIKE[deg][i + 1] * t;
  const a = Math.min(6, Math.max(2, angle));
  const value = a <= 4 ? at(2) + (at(4) - at(2)) * (a - 2) / 2 : at(4) + (at(6) - at(4)) * (a - 4) / 2;
  return value / 100 * Math.min(1, 0.6 + angle * 0.2);
}

// film[보드][반 피트]: 보드 하나, 1피트에 깔린 오일(µL). 보드는 던지는 손 쪽부터 1
// 오일이 두꺼울수록 덜 걸린다. 버핑으로 얇게 묻은 오일은 부르는 쪽이 film에 넣어 준다(예전에는 로드가 없는 칸을 여기서 0.9만큼 덮인 것으로 쳤다).
// 덮인 정도는 1 - exp(-sqrt(오일 / OIL_HALF)): 2µL이면 60%, 10µL이면 87%, 40µL이면 98%가 덮인다
export function frictionMap(film, length, { half = OIL_HALF, pow = OIL_POW } = {}) {
  return film.map((row) => row.map((oil, s) => {
    const cover = s / 2 < length ? 1 - Math.exp(-((oil / half) ** pow)) : 0;
    return MU_DRY - (MU_DRY - MU_OIL) * cover;
  }));
}

// lay: 파울 라인의 공 위치, arrow: 15피트의 위치(보드). 안쪽으로 꺾이는 쪽이 보드가 커지는 쪽
// grip: 마른 데서 공이 레인을 잡는 정도, gripOil: 오일 위에서 잡는 정도(표면이 거칠수록 크다). 둘이 같으면 어디서나 같은 정도로 잡는다
export function rollBall(mu, { lay, arrow, speed, rpm, axis, rg, diff, grip, gripOil = grip, length = 0 }, trace) {
  const v0 = speed / 3.6, w = rpm * Math.PI / 30, a = axis * Math.PI / 180, k2 = (rg * INCH) ** 2;
  const launch = Math.atan2((lay - arrow) * BOARD, 15 * FT), dt = 0.004, flare = 1 + FLARE * (Math.min(diff, FLARE_FULL) - 0.035);
  let x = lay * BOARD, y = 0, vx = -v0 * Math.sin(launch), vy = v0 * Math.cos(launch), wx = -w * Math.cos(a - launch), wy = w * Math.sin(a - launch);
  let low = lay, lowFt = 0, exit = lay;
  // 가장 느린 구속(15km/h)에 거친 공이면 핀까지 4.8초가 넘게 걸린다. 그 전에 끊으면 레인 안에 있는 공이 거터로 처리된다
  for (let i = 0; i < 2400; i++) {
    const board = x / BOARD, ft = y / FT;
    if (ft >= 60) {
      // 한 걸음이 60피트를 조금 지나친다. 그 걸음의 방향을 따라 정확히 60피트인 자리로 되돌린다(지나친 자리를 그대로 쓰면 핀 앞 위치가 평균 0.03보드, 크게는 0.18보드 어긋난다)
      const at = (x - vx * (y - 60 * FT) / vy) / BOARD;
      // 거터인지도 되돌린 자리로 본다. 지나친 걸음의 자리로 보면 60피트에서는 레인 안인 공이 거터가 된다
      // 가장 바깥으로 간 곳도 되돌린 자리로 본다(지나친 자리는 길에도, 이 값에도 쓰지 않는다)
      if (at < low) { low = at; lowFt = 60; }
      if (at < 0.5 || at > 39.5) { if (trace) trace.push([60, at]); return { gutter: true, low, lowFt, ft: 60 }; }
      if (trace) trace.push([60, at]);
      return { board: at, angle: Math.atan2(vx, vy) * 180 / Math.PI, low, lowFt, exit, rolled: Math.hypot(vx - R * wy, vy + R * wx) < 0.1, end: Math.hypot(vx, vy) };
    }
    if (trace && i % 8 === 0) trace.push([ft, board]);
    if (ft <= length) exit = board;
    if (board < low) { low = board; lowFt = ft; }
    if (board < 0.5 || board > 39.5) {
      if (trace) trace.push([ft, board]);
      return { gutter: true, low, lowFt, ft };
    }
    const row = mu[Math.min(38, Math.max(0, Math.round(board) - 1))];
    const sx = vx - R * wy, sy = vy + R * wx, s = Math.hypot(sx, sy);
    // 그 자리에 오일이 덮인 만큼(0 마름 ~ 1 오일) 두 정도를 섞는다
    const here = row[Math.min(row.length - 1, Math.floor(ft * 2))], oily = (MU_DRY - here) / (MU_DRY - MU_OIL);
    const f = here * (grip + (gripOil - grip) * oily) * flare * G * Math.min(1, s / 0.08) / Math.max(s, 1e-9);
    const ax = -f * sx, ay = -f * sy;
    wx += R * ay / k2 * dt; wy -= R * ax / k2 * dt; vx += ax * dt; vy += ay * dt; x += vx * dt; y += vy * dt;
  }
  return { gutter: true, low, lowFt, ft: y / FT };
}

// 정한 자리에서 던질 때 스트라이크가 나올 확률. 겨냥이 miss보드쯤 빗나가는 것까지 평균한다
export function strikeOdds(mu, shot, miss = 0.9, shift = 0) {
  let sum = 0, total = 0;
  for (let off = -2.5; off <= 2.5; off += 0.25) {
    const r = rollBall(mu, { ...shot, arrow: shot.arrow + off }), weight = Math.exp(-((off / miss) ** 2) / 2);
    total += weight;
    if (!r.gutter) sum += weight * strikeChance(r.board + shift, r.angle);
  }
  return sum / total;
}

// 겨냥이 조금씩 빗나가는 것까지 넣어 스트라이크가 가장 잘 나오는 라인을 찾는다
// fits(놓는 보드, 에임): 그 라인대로 설 수 있는지. reach: 에임을 놓는 곳의 2보드 안쪽부터 몇 보드 폭으로 찾을지(12면 10보드 바깥까지)
export function bestLine(mu, shot, fits = () => true, miss = 0.9, reach = 12) {
  // 점수가 비슷한 라인이 많아서, 실전 경험칙인 31의 법칙(오일을 벗어나는 보드 = 길이 - 31)에 가까운 쪽을 고른다
  const near = (exit) => Math.exp(-(((exit - (shot.length - 31)) / 3) ** 2) / 2);
  const step = 0.25, n = reach / step + 1, pad = 10;
  const weights = Array.from({ length: 21 }, (_, i) => Math.exp(-(((i - 10) * step / miss) ** 2) / 2)), total = weights.reduce((x, y) => x + y, 0);
  const found = [];
  for (let lay = 6; lay <= 38; lay++) {
    // 겨냥이 빗나가는 범위(앞뒤로 pad칸)까지 굴려 둔다
    const hits = Array.from({ length: n + 2 * pad }, (_, k) => { const r = rollBall(mu, { ...shot, lay, arrow: lay + 2 - (k - pad) * step }); return r.gutter || r.low < 2 ? { p: 0, exit: 0, board: null } : { p: strikeChance(r.board, r.angle), exit: r.exit, board: r.board }; });
    const scoreAt = (i) => weights.reduce((sum, wt, j) => sum + wt * hits[i + j].p, 0) / total;
    // 이 자리에서 포켓 한가운데(17.5번)로 들어가는 겨냥을 굴려 둔 값 사이에서 찾는다. 1보드 단위의 겨냥 가운데 포켓에 드는 것만 고르면, 구속이 조금만 달라도 드는 겨냥이 통째로 바뀌어 추천이 몇 보드씩 튄다
    for (let i = 0; i < n - 1; i++) {
      const a = hits[i + pad], b = hits[i + pad + 1];
      if (a.board === null || b.board === null || (a.board - 17.5) * (b.board - 17.5) > 0) continue;
      const t = a.board === b.board ? 0 : (17.5 - a.board) / (b.board - a.board), aim = lay + 2 - (i + t) * step;
      if (!fits(lay, aim)) continue;
      const score = scoreAt(i) * (1 - t) + scoreAt(i + 1) * t, worth = score * near(a.exit * (1 - t) + b.exit * t);
      if (worth > 0) found.push({ lay, aim, score, worth });
    }
  }
  // 놓는 자리마다 가장 좋은 겨냥 하나만 남기고, 겨냥은 1보드 단위로 맞춘다(스탠스는 부르는 쪽이 다시 맞춘다)
  const per = new Map();
  for (const x of found) if (!per.has(x.lay) || x.worth > per.get(x.lay).worth) per.set(x.lay, x);
  const lines = [...per.values()].map((x) => ({ lay: x.lay, arrow: Math.round(x.aim), score: x.score, worth: x.worth }));
  if (!lines.length) return null;
  // 비슷하게 좋은 라인이 여럿이면 하나를 우연히 고르지 않고 그 가운데를 고른다. 구속이 조금 달라도 추천이 튀지 않는다
  const top = Math.max(...lines.map((x) => x.worth));
  let sum = 0, middle = 0;
  for (const x of lines) { const w = (x.worth / top) ** 4; sum += w; middle += w * x.lay; }
  middle /= sum;
  const closest = Math.min(...lines.map((x) => Math.abs(x.lay - middle)));
  const best = lines.filter((x) => Math.abs(x.lay - middle) < closest + 0.01).reduce((a, b) => (b.worth > a.worth ? b : a));
  // 추천에서 4~9보드 떨어진 곳에도 거의 그만큼 좋은 라인이 있으면 바깥쪽과 안쪽에서 하나씩 함께 알려 준다
  const beside = (dir) => lines.filter((x) => (x.lay - best.lay) * dir >= 4 && (x.lay - best.lay) * dir <= 9 && x.score >= best.score * 0.75).sort((a, b) => b.score - a.score)[0] ?? null;
  return { ...best, outside: beside(-1), inside: beside(1) };
}
