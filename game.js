// 미니 게임. 볼링을 몰라도 할 수 있게: 공을 좌우로 끌어 놓고, 좌우로 움직이는 화살표가 원하는 쪽을 볼 때 던진다.
// 오일 패턴이나 공 스펙은 쓰지 않는다. 핀이 넘어지는 것은 실제 물리가 아니라 그럴듯하게 만든 규칙이다.

// 레인 위의 자리: x는 왼쪽 0 ~ 오른쪽 1, y는 파울 라인 0 ~ 핀 맨 뒷줄 근처 1
const ROW = 0.035, GAP = 0.11;
export const PINS = [[0.5, 0], [0.445, 1], [0.555, 1], [0.39, 2], [0.5, 2], [0.61, 2], [0.335, 3], [0.445, 3], [0.555, 3], [0.665, 3]].map(([x, row], i) => ({ n: i + 1, x, y: 0.86 + row * ROW }));
const CURVE_AT = 0.4;
// 핀이 뒤 핀을 이어 넘어뜨리는 정도. reach: 닿는 거리, gain: 세게 맞을수록 더 닿는 양, jitter: 운
export const CARRY = { reach: 0.03, gain: 0.02, jitter: 0.06, angle: 1 };
export const CURVES = [["0", "직구"], ["0.5", "살짝 휘게"], ["1.1", "많이 휘게"]];

// 던진 공이 지나가는 길. aim은 레인 끝까지 갔을 때 옆으로 가는 양, curve는 뒤쪽에서 왼쪽으로 휘는 세기
export function pathOf(x0, aim, curve) {
  const bend = (y) => (y > CURVE_AT ? curve * (y - CURVE_AT) ** 2 : 0);
  return { x: (y) => x0 + aim * y - bend(y), dir: (y) => aim - (y > CURVE_AT ? 2 * curve * (y - CURVE_AT) : 0) };
}

// 공이 핀 앞에 오기 전에 레인 밖으로 나가면 거터
export function gutterAt(path) {
  for (let y = 0; y <= 0.84; y += 0.01) if (path.x(y) < 0.02 || path.x(y) > 0.98) return y;
  return null;
}

// 서 있는 핀 중 넘어지는 핀 번호들. 공이 직접 맞힌 핀은 공에서 멀어지는 쪽으로 날아가 뒤의 핀을 친다
export function knock(standing, path, rand = Math.random) {
  const HIT = 0.083, fallen = new Set(), up = () => PINS.filter((p) => standing.has(p.n) && !fallen.has(p.n));
  const fall = (pin, side, power) => {
    fallen.add(pin.n);
    for (const q of up()) {
      const rows = Math.round((q.y - pin.y) / ROW);
      if (rows < 1 || rows > 2) continue;
      // 넘어진 핀이 날아가는 자리와 뒤 핀 사이의 거리
      const miss = q.x - (pin.x + side * rows * GAP * 0.5) + (rand() - 0.5) * CARRY.jitter;
      if (Math.abs(miss) < CARRY.reach + CARRY.gain * power) fall(q, clampSide(side * 0.7 + miss / 0.05), power * 0.82);
    }
    // 옆으로 세게 날아가면 같은 줄 옆 핀도 친다
    if (Math.abs(side) > 0.75 && power > 0.55) {
      const next = up().find((q) => Math.abs(q.y - pin.y) < 0.001 && Math.abs(q.x - (pin.x + Math.sign(side) * GAP)) < 0.01);
      if (next && rand() < 0.55 * power) fall(next, side * 0.8, power * 0.6);
    }
  };
  let push = 0;
  for (const pin of PINS) {
    if (!standing.has(pin.n) || fallen.has(pin.n)) continue;
    const off = pin.x - (path.x(pin.y) + push);
    if (Math.abs(off) >= HIT) continue;
    // 비스듬히 들어올수록 핀이 옆으로 퍼져 잘 넘어진다
    fall(pin, clampSide(off / HIT * 1.5 + path.dir(pin.y) * 0.6), Math.min(1.25, 0.8 + Math.abs(path.dir(pin.y)) * CARRY.angle));
    // 공도 핀에 맞고 반대쪽으로 조금 밀린다
    push -= Math.sign(off || 1) * (HIT - Math.abs(off)) * 0.5;
  }
  return fallen;
}
const clampSide = (v) => Math.max(-1.6, Math.min(1.6, v));

// 던진 핀 수들로 프레임별 표시와 누적 점수를 만든다. 아직 정해지지 않은 프레임의 점수는 null
export function scoreOf(rolls) {
  const frames = [];
  let i = 0;
  for (let f = 0; f < 10; f += 1) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2];
    if (a === undefined) { frames.push({ marks: [], score: null }); continue; }
    if (f === 9) {
      const marks = [a === 10 ? "X" : mark(a)];
      if (b !== undefined) marks.push(a === 10 ? (b === 10 ? "X" : mark(b)) : a + b === 10 ? "/" : mark(b));
      if (c !== undefined) marks.push(a === 10 && b !== 10 ? (b + c === 10 ? "/" : mark(c)) : c === 10 ? "X" : mark(c));
      const done = b !== undefined && (a === 10 || a + b === 10 ? c !== undefined : true);
      frames.push({ marks, score: done ? a + b + (c ?? 0) : null });
      i += 3;
    } else if (a === 10) {
      frames.push({ marks: ["X"], score: b !== undefined && c !== undefined ? 10 + b + c : null });
      i += 1;
    } else {
      const spare = b !== undefined && a + b === 10;
      frames.push({ marks: b === undefined ? [mark(a)] : [mark(a), spare ? "/" : mark(b)], score: b === undefined ? null : spare ? (c === undefined ? null : 10 + c) : a + b });
      i += 2;
    }
  }
  let total = 0, open = true;
  for (const frame of frames) { if (frame.score === null) open = false; frame.total = open ? (total += frame.score) : null; }
  return frames;
}
const mark = (n) => (n === 0 ? "-" : String(n));

// 지금 몇 번째 프레임의 몇 번째 공인지, 끝났는지
export function turnOf(rolls) {
  let i = 0;
  for (let f = 0; f < 9; f += 1) {
    if (rolls[i] === undefined) return { frame: f, ball: 0, over: false };
    if (rolls[i] === 10) { i += 1; continue; }
    if (rolls[i + 1] === undefined) return { frame: f, ball: 1, over: false };
    i += 2;
  }
  const [a, b, c] = rolls.slice(i);
  if (a === undefined) return { frame: 9, ball: 0, over: false };
  if (b === undefined) return { frame: 9, ball: 1, over: false };
  const bonus = a === 10 || a + b === 10;
  if (bonus && c === undefined) return { frame: 9, ball: 2, over: false };
  return { frame: 9, ball: bonus ? 3 : 2, over: true };
}

const BEST_KEY = "bowling-game-best";

export function mountGame(root, store = window.localStorage) {
  const read = () => { try { return Number(store.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  root.innerHTML = `
    <div class="game-board" role="table" aria-label="점수판"></div>
    <canvas class="game-lane" role="img" aria-label="볼링 레인. 공을 좌우로 끌어 놓을 수 있어요"></canvas>
    <p class="game-say" aria-live="polite"></p>
    <div class="hand game-curve" role="group" aria-label="공이 휘는 정도" style="grid-template-columns:repeat(3,1fr)">${CURVES.map(([v, t], i) => `<button type="button" data-curve="${v}" aria-pressed="${i === 1}">${t}</button>`).join("")}</div>
    <div class="game-move"><button type="button" class="ghost" data-move="-1" aria-label="공을 왼쪽으로">←</button><button type="button" class="primary game-throw">던지기</button><button type="button" class="ghost" data-move="1" aria-label="공을 오른쪽으로">→</button></div>
    <p class="note game-best"></p>`;
  const canvas = root.querySelector("canvas"), c = canvas.getContext("2d"), say = root.querySelector(".game-say"), throwBtn = root.querySelector(".game-throw");
  const g = { rolls: [], standing: new Set(PINS.map((p) => p.n)), x0: 0.5, curve: 0.5, phase: "aim", ball: null, down: new Map(), frameId: 0, started: performance.now(), drag: false };
  const AIM_MAX = 0.3, SWING_MS = 2100;
  const aimNow = (now) => AIM_MAX * Math.sin(((now - g.started) / SWING_MS) * Math.PI * 2);

  const size = () => {
    // 던지기 버튼까지 한 화면에 들어오게 레인 높이를 화면 높이에 맞춘다
    const h = Math.round(Math.min((root.clientWidth || 320) * 1.42, window.innerHeight * 0.4, 520)), w = Math.round(h / 1.42), ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { w, h, left: w * 0.14, wide: w * 0.72, bottom: h * 0.93, top: h * 0.04 };
  };
  let box = size();
  const px = (x) => box.left + x * box.wide, py = (y) => box.bottom - y * (box.bottom - box.top);

  function draw(now) {
    const css = getComputedStyle(root), ink = css.getPropertyValue("--ink").trim() || "#fff", link = css.getPropertyValue("--link").trim() || "#2997ff";
    c.clearRect(0, 0, box.w, box.h);
    c.fillStyle = "#3a3a3c"; c.fillRect(box.left - box.wide * 0.09, box.top, box.wide * 1.18, box.bottom - box.top);
    c.fillStyle = "#d2a968"; c.fillRect(box.left, box.top, box.wide, box.bottom - box.top);
    c.strokeStyle = "rgba(0,0,0,0.16)"; c.lineWidth = 1;
    for (let i = 1; i < 8; i += 1) { c.beginPath(); c.moveTo(px(i / 8), box.top); c.lineTo(px(i / 8), box.bottom); c.stroke(); }
    c.fillStyle = "rgba(0,0,0,0.45)";
    for (let i = 1; i <= 7; i += 1) { const x = px(i / 8), y = py(0.25 + (3.5 - Math.abs(i - 4)) * 0.012); c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x - 4, y + 4); c.lineTo(x + 4, y + 4); c.fill(); }
    for (const p of PINS) {
      const fell = g.down.get(p.n);
      if (!g.standing.has(p.n) && !fell) continue;
      const t = fell ? Math.max(0, Math.min(1, (now - fell.at) / 420)) : 0;
      c.globalAlpha = 1 - t;
      const x = px(p.x + (fell ? fell.side * 0.05 * t : 0)), y = py(p.y + 0.02 * t), r = box.wide * 0.03 * (1 + 0.35 * t);
      c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      c.strokeStyle = "#e5484d"; c.lineWidth = Math.max(1.5, r * 0.3); c.beginPath(); c.arc(x, y, r * 0.55, 0, 7); c.stroke();
      c.globalAlpha = 1;
    }
    const aim = aimNow(now);
    if (g.phase === "aim") {
      const path = pathOf(g.x0, aim, 0), real = pathOf(g.x0, aim, g.curve);
      // 지금 던지면 공이 갈 길을 흐리게 끝까지 보여 준다. 볼링을 몰라도 어디로 갈지 알 수 있게
      c.strokeStyle = link; c.globalAlpha = 0.45; c.lineWidth = 2; c.setLineDash([3, 7]); c.beginPath(); c.moveTo(px(g.x0), py(0.04));
      for (let y = 0.08; y <= 0.9; y += 0.04) c.lineTo(px(real.x(y)), py(y));
      c.stroke(); c.globalAlpha = 1;
      c.lineWidth = 3; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(px(g.x0), py(0.04));
      c.lineTo(px(path.x(0.34)), py(0.34)); c.stroke(); c.setLineDash([]);
      const ax = px(path.x(0.34)), ay = py(0.34), ang = Math.atan2(-(py(0.34) - py(0.04)), px(path.x(0.34)) - px(g.x0));
      c.fillStyle = link; c.beginPath(); c.moveTo(ax + 11 * Math.cos(ang), ay - 11 * Math.sin(ang)); c.lineTo(ax + 8 * Math.cos(ang + 2.5), ay - 8 * Math.sin(ang + 2.5)); c.lineTo(ax + 8 * Math.cos(ang - 2.5), ay - 8 * Math.sin(ang - 2.5)); c.fill();
    }
    const ball = g.ball ? g.ball.at(now) : { x: g.x0, y: 0.03, gone: false };
    if (!ball.gone) {
      const r = box.wide * 0.062;
      c.fillStyle = link; c.beginPath(); c.arc(px(ball.x), py(ball.y), r, 0, 7); c.fill();
      c.fillStyle = "rgba(0,0,0,0.5)";
      for (const [dx, dy] of [[-0.25, -0.2], [0.2, -0.3], [0.05, 0.15]]) { c.beginPath(); c.arc(px(ball.x) + dx * r, py(ball.y) + dy * r, r * 0.16, 0, 7); c.fill(); }
    }
    c.fillStyle = ink;
  }

  function board() {
    const frames = scoreOf(g.rolls), turn = turnOf(g.rolls);
    root.querySelector(".game-board").innerHTML = frames.map((f, i) => `<div role="cell" class="${!turn.over && turn.frame === i ? "now" : ""}"><small>${i + 1}</small><b>${f.marks.join(" ") || "&nbsp;"}</b><i>${f.total ?? "&nbsp;"}</i></div>`).join("");
    const total = frames.findLast((f) => f.total !== null)?.total ?? 0, best = read();
    root.querySelector(".game-best").textContent = best ? `내 최고 점수 ${best}점` : "10프레임을 다 치면 최고 점수가 남아요.";
    return { frames, turn, total };
  }

  function next(text) {
    const { turn, total } = board();
    if (turn.over) {
      const best = read(), top = total > best;
      if (top) { try { store.setItem(BEST_KEY, String(total)); } catch { /* 저장이 막힌 브라우저 */ } }
      g.phase = "over";
      say.textContent = `${text} 끝! ${total}점${top ? ", 새 최고 점수예요." : "."}`;
      throwBtn.textContent = "다시 하기";
      board();
      return;
    }
    // 새 프레임이거나, 10프레임에서 다 쓰러뜨렸으면 핀을 다시 세운다
    // fresh: 이번 공이 핀 열 개를 새로 세워 놓고 치는 공인지. 그래야 다 넘어뜨렸을 때 스트라이크인지 스페어인지 안다
    g.fresh = turn.ball === 0 || g.standing.size === 0;
    if (g.fresh) g.standing = new Set(PINS.map((p) => p.n));
    g.down.clear(); g.ball = null; g.phase = "aim"; g.started = performance.now();
    say.textContent = text || "공을 좌우로 끌어 놓고, 화살표가 원하는 쪽을 볼 때 던지기를 누르세요.";
    throwBtn.textContent = "던지기";
  }

  function roll() {
    const now = performance.now(), path = pathOf(g.x0, aimNow(now), g.curve), gutter = gutterAt(path), ROLL_MS = 1500, end = gutter ?? 1.04;
    const fallen = gutter === null ? knock(g.standing, path) : new Set();
    g.phase = "rolling";
    g.ball = { at: (t) => { const y = Math.min(end, ((t - now) / ROLL_MS) * 1.04); return { x: gutter !== null && y >= gutter ? (path.x(gutter) < 0.5 ? -0.05 : 1.05) : path.x(y), y, gone: y >= end && t - now > ROLL_MS * (end / 1.04) + 250 }; } };
    for (const p of PINS) if (fallen.has(p.n)) g.down.set(p.n, { at: now + ROLL_MS * (p.y / 1.04), side: Math.sign(p.x - path.x(p.y)) || 1 });
    setTimeout(() => {
      for (const n of fallen) g.standing.delete(n);
      g.rolls.push(fallen.size);
      const all = g.standing.size === 0;
      const text = gutter !== null ? "거터로 빠졌어요." : all && g.fresh ? "스트라이크!" : all ? "스페어!" : fallen.size === 0 ? "하나도 못 맞혔어요." : `${fallen.size}개 넘어졌어요.`;
      next(text);
    }, ROLL_MS + 650);
  }

  throwBtn.addEventListener("click", () => {
    if (g.phase === "over") { g.rolls = []; g.standing = new Set(PINS.map((p) => p.n)); next(""); return; }
    if (g.phase === "aim") roll();
  });
  root.addEventListener("click", (e) => {
    const curve = e.target.closest("[data-curve]"), move = e.target.closest("[data-move]");
    if (curve) { g.curve = Number(curve.dataset.curve); for (const b of root.querySelectorAll("[data-curve]")) b.setAttribute("aria-pressed", b === curve); }
    if (move && g.phase === "aim") g.x0 = Math.max(0.08, Math.min(0.92, g.x0 + Number(move.dataset.move) * 0.05));
  });
  const place = (e) => { if (g.phase !== "aim") return; const r = canvas.getBoundingClientRect(); g.x0 = Math.max(0.08, Math.min(0.92, (e.clientX - r.left - box.left) / box.wide)); };
  canvas.addEventListener("pointerdown", (e) => { g.drag = true; canvas.setPointerCapture?.(e.pointerId); place(e); });
  canvas.addEventListener("pointermove", (e) => { if (g.drag) place(e); });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { g.drag = false; });
  const onResize = () => { box = size(); };
  window.addEventListener("resize", onResize);

  const loop = (now) => {
    if (!root.isConnected) { window.removeEventListener("resize", onResize); return; }
    draw(now);
    g.frameId = requestAnimationFrame(loop);
  };
  next("");
  g.frameId = requestAnimationFrame(loop);
  return g;
}
