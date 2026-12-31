// 미니 게임. 볼링을 몰라도 할 수 있게: 공을 좌우로 끌어 놓고, 좌우로 움직이는 화살표가 원하는 쪽을 볼 때 던진다.
// 오일 패턴이나 공 스펙은 쓰지 않는다. 공과 핀은 위에서 본 원으로 놓고 실제로 부딪히게 계산한다(그려진 원이 곧 맞는 범위다).

export const FRAMES = 5;
export const CURVES = [["0", "직구"], ["0.6", "살짝 휘게"], ["1.3", "많이 휘게"]];

// 길이의 단위는 레인 폭(= 1). 가로 x는 왼쪽 0 ~ 오른쪽 1, 세로는 파울 라인 0 ~ LONG
export const LONG = 1.75, BALL_R = 0.06, PIN_R = 0.034;
// 핀 사이 간격은 실제 비율대로 공 지름보다 조금 넓다(공이 두 핀 사이를 그냥 지나가지 못한다)
const SPACE = 0.17, HEAD_Y = 0.72 * LONG, CURVE_AT = 0.4, SPEED = 0.78;
export const PINS = [[0, 0], [-0.5, 1], [0.5, 1], [-1, 2], [0, 2], [1, 2], [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3]].map(([col, row], i) => ({ n: i + 1, x: 0.5 + col * SPACE, y: HEAD_Y + row * SPACE * 0.866 }));
// 충돌 계산에 쓰는 값. 공은 핀보다 4배쯤 무겁다(실제 7kg과 1.6kg). lying: 넘어진 핀은 누워서 구르므로 더 넓게 친다
export const TUNE = { ballMass: 4.4, bounce: 0.72, pinBounce: 0.8, lying: 1.75, slide: 1.9, wall: 0.45 };

// 던진 공이 핀에 닿기 전까지 가는 길. u는 파울 라인 0 ~ 레인 끝 1. aim은 끝까지 갔을 때 옆으로 가는 양, curve는 뒤쪽에서 왼쪽으로 휘는 세기
export function pathOf(x0, aim, curve) {
  return { x: (u) => x0 + aim * u - (u > CURVE_AT ? curve * (u - CURVE_AT) ** 2 : 0), dir: (u) => aim - (u > CURVE_AT ? 2 * curve * (u - CURVE_AT) : 0) };
}

// 공을 굴려 핀이 다 멈출 때까지 계산한다. 1/60초마다의 자리를 frames에 남겨 그대로 그린다
export function simulate(standing, x0, aim, curve, rand = Math.random) {
  const path = pathOf(x0, aim, curve), STEP = 1 / 240, frames = [];
  const ball = { x: x0, y: 0, vx: 0, vy: 0, free: false, u: 0.02, gone: false };
  const pins = PINS.filter((p) => standing.has(p.n)).map((p) => ({ n: p.n, x: p.x + (rand() - 0.5) * 0.016, y: p.y + (rand() - 0.5) * 0.016, vx: 0, vy: 0, hit: false, turn: 0, gone: false }));
  let gutter = false, hitAt = null, t = 0;
  const bump = (a, b, ma, mb, e, reach) => {
    const dx = b.x - a.x, dy = b.y - a.y, gap = Math.hypot(dx, dy);
    if (gap >= reach || gap === 0) return false;
    const nx = dx / gap, ny = dy / gap, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    a.x -= nx * (reach - gap) * (mb / (ma + mb)); a.y -= ny * (reach - gap) * (mb / (ma + mb));
    b.x += nx * (reach - gap) * (ma / (ma + mb)); b.y += ny * (reach - gap) * (ma / (ma + mb));
    if (closing <= 0) return true;
    const push = ((1 + e) * closing) / (1 / ma + 1 / mb);
    a.vx -= (push / ma) * nx; a.vy -= (push / ma) * ny; b.vx += (push / mb) * nx; b.vy += (push / mb) * ny;
    return true;
  };
  for (let step = 0; step < 240 * 6; step += 1) {
    t = step * STEP;
    if (!ball.free && !ball.gone) {
      ball.u += SPEED * STEP;
      ball.x = path.x(ball.u); ball.y = ball.u * LONG; ball.vx = path.dir(ball.u) * SPEED; ball.vy = SPEED * LONG;
      // 핀에 닿기 전에 레인 밖으로 나가면 거터로 빠져 핀을 못 맞힌다. 가장 바깥 핀도 레인 가장자리의 공에는 닿지 않으므로 핀 옆을 지날 때도 같다
      // 레인 끝을 넘는 걸음에서는 끝 지점의 자리로 본다(마지막 한 걸음 사이에 밖으로 나가는 공을 놓치지 않게)
      const edge = path.x(Math.min(ball.u, 1));
      if (!gutter && ball.u - SPEED * STEP <= 1 && (edge < BALL_R * 0.4 || edge > 1 - BALL_R * 0.4)) { gutter = true; hitAt = t; }
      if (gutter) { ball.x = ball.x < 0.5 ? -0.05 : 1.05; ball.free = true; ball.vx = 0; }
    } else if (!ball.gone) {
      ball.x += ball.vx * STEP; ball.y += ball.vy * STEP;
      if (!gutter && (ball.x < -0.02 || ball.x > 1.02)) { ball.x = ball.x < 0.5 ? -0.05 : 1.05; ball.vx = 0; gutter = hitAt === null; }
    }
    if (ball.y > LONG * 1.1) ball.gone = true;
    for (const p of pins) {
      if (p.gone) continue;
      p.x += p.vx * STEP; p.y += p.vy * STEP;
      const slow = Math.exp(-TUNE.slide * STEP);
      p.vx *= slow; p.vy *= slow;
      if (p.hit) p.turn += Math.hypot(p.vx, p.vy) * STEP * 9;
      // 옆 벽에 맞으면 튕겨 돌아와 다른 핀을 칠 수 있다
      for (const [edge, sign] of [[-0.09, 1], [1.09, -1]]) if ((p.x - edge) * sign < PIN_R && p.vx * sign < 0) { p.x = edge + sign * PIN_R; p.vx = -p.vx * TUNE.wall; }
      if (p.y > LONG * 1.12) p.gone = true;
    }
    const off = ball.gone || (gutter && ball.x !== path.x(ball.u) && Math.abs(ball.x - 0.5) > 0.5);
    if (!off) for (const p of pins) {
      if (p.gone || !bump(ball, p, TUNE.ballMass, 1, TUNE.bounce, BALL_R + PIN_R * (p.hit ? 1.2 : 1))) continue;
      ball.free = true; p.hit = true; hitAt ??= t;
    }
    for (let i = 0; i < pins.length; i += 1) for (let j = i + 1; j < pins.length; j += 1) {
      const a = pins[i], b = pins[j];
      if (a.gone || b.gone || (!a.hit && !b.hit)) continue;
      if (bump(a, b, 1, 1, TUNE.pinBounce, PIN_R * ((a.hit ? TUNE.lying : 1) + (b.hit ? TUNE.lying : 1)))) { a.hit = true; b.hit = true; }
    }
    if (step % 4 === 0) frames.push({ ball: ball.gone ? null : [ball.x, ball.y], pins: pins.filter((p) => !p.gone).map((p) => [p.n, p.x, p.y, p.hit ? 1 : 0, p.turn]) });
    const still = pins.every((p) => p.gone || Math.hypot(p.vx, p.vy) < 0.03);
    if ((ball.gone || (ball.free && ball.y > LONG)) && still && t > (hitAt ?? 0) + 0.5) break;
    if (hitAt === null && ball.y > LONG) hitAt = t;
  }
  return { frames, fallen: new Set(pins.filter((p) => p.hit).map((p) => p.n)), gutter, hitAt: hitAt ?? t, duration: t };
}

// 던진 핀 수들로 프레임별 표시와 누적 점수를 만든다. 아직 정해지지 않은 프레임의 점수는 null
export function scoreOf(rolls) {
  const frames = [];
  let i = 0;
  for (let f = 0; f < FRAMES; f += 1) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2];
    if (a === undefined) { frames.push({ marks: [], score: null }); continue; }
    if (f === FRAMES - 1) {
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

export function turnOf(rolls) {
  let i = 0;
  for (let f = 0; f < FRAMES - 1; f += 1) {
    if (rolls[i] === undefined) return { frame: f, ball: 0, over: false };
    if (rolls[i] === 10) { i += 1; continue; }
    if (rolls[i + 1] === undefined) return { frame: f, ball: 1, over: false };
    i += 2;
  }
  const [a, b, c] = rolls.slice(i);
  if (a === undefined) return { frame: FRAMES - 1, ball: 0, over: false };
  if (b === undefined) return { frame: FRAMES - 1, ball: 1, over: false };
  const bonus = a === 10 || a + b === 10;
  if (bonus && c === undefined) return { frame: FRAMES - 1, ball: 2, over: false };
  return { frame: FRAMES - 1, ball: bonus ? 3 : 2, over: true };
}

// 넘어뜨린 개수에 따라 말, 화면에 크게 뜨는 글자, 진동을 다르게 한다. level이 클수록 크게 축하한다
export function cheer(n, { all, fresh, gutter }) {
  if (gutter) return { text: "거터로 빠졌어요.", big: "거터", level: 0, buzz: [70] };
  if (all && fresh) return { text: "스트라이크!", big: "스트라이크!", level: 4, buzz: [40, 40, 40, 40, 140] };
  if (all) return { text: "스페어! 남은 핀을 다 잡았어요.", big: "스페어!", level: 3, buzz: [40, 40, 90] };
  if (n >= 7) return { text: `${n}개! 거의 다 넘어졌어요.`, big: `${n}개!`, level: 2, buzz: [50] };
  if (n >= 4) return { text: `${n}개 넘어졌어요.`, big: `${n}개`, level: 1, buzz: [30] };
  if (n >= 1) return { text: `${n}개. 살짝 스쳤어요.`, big: `${n}개`, level: 1, buzz: [20] };
  return { text: "하나도 못 맞혔어요.", big: "0개", level: 0, buzz: [] };
}

const BEST_KEY = "bowling-game-best5", SOUND_KEY = "bowling-game-sound";

// 효과음은 파일 없이 브라우저에서 바로 만든다. 처음 던질 때(사용자가 누른 뒤) 소리 장치를 켠다
function makeSound(store) {
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  let ctx = null, out = null, pins = null, on = (() => { try { return store.getItem(SOUND_KEY) !== "off"; } catch { return true; } })();
  // 핀 소리는 실제 볼링장에서 녹음한 스트라이크 소리다(출처는 sounds/CREDITS.txt). 녹음의 0.27초에 핀이 터지기 시작한다
  const PIN_AT = 0.27;
  let loading = null;
  const load = () => fetch(new URL("sounds/strike.wav", document.baseURI)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((raw) => ctx?.decodeAudioData(raw)).then((buf) => { pins = buf ?? null; }).catch(() => {});
  const burst = (at, dur, freq, gain, type) => {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), vol = ctx.createGain();
    src.buffer = buf; filter.type = type; filter.frequency.value = freq;
    vol.gain.setValueAtTime(gain, at); vol.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(filter).connect(vol).connect(out); src.start(at); src.stop(at + dur);
  };
  const tone = (at, from, to, dur, gain) => {
    const osc = ctx.createOscillator(), vol = ctx.createGain();
    osc.frequency.setValueAtTime(from, at); osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    vol.gain.setValueAtTime(gain, at); vol.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(vol).connect(out); osc.start(at); osc.stop(at + dur);
  };
  return {
    get on() { return on; },
    // 끄면 이미 예약해 둔 소리도 바로 안 들리게 전체 음량을 막는다
    toggle() { on = !on; if (out) out.gain.value = on ? 1 : 0; try { store.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* 저장이 막힌 브라우저 */ } return on; },
    wake() { if (!on || !Ctx) return; if (!ctx) { ctx = new Ctx(); out = ctx.createGain(); out.connect(ctx.destination); loading = load(); } ctx.resume?.(); },
    // 게임 화면을 나가면 예약해 둔 소리까지 끈다
    stop() { ctx?.close?.(); ctx = null; out = null; pins = null; },
    roll(sec) { if (on && ctx) burst(ctx.currentTime, sec, 170, 0.22, "lowpass"); },
    // 핀이 터지는 순간을 공이 닿는 때에 맞춘다. 넘어진 핀이 적으면 작고 짧게, 열 개면 녹음 그대로 튼다
    hit(afterSec, n, gutter) {
      if (!on || !ctx) return;
      const at = ctx.currentTime + afterSec;
      if (gutter) { tone(at, 130, 60, 0.35, 0.2); return; }
      if (!n) return;
      let played = false;
      const crash = () => {
        if (!ctx || played) return;
        played = true;
        if (pins) {
          const src = ctx.createBufferSource(), vol = ctx.createGain(), loud = 0.3 + 0.07 * n, long = 0.3 + 0.11 * n;
          const start = Math.max(ctx.currentTime, at - PIN_AT), skip = Math.max(0, PIN_AT - (at - start));
          src.buffer = pins;
          vol.gain.setValueAtTime(loud, start); vol.gain.setValueAtTime(loud, at + long * 0.6); vol.gain.exponentialRampToValueAtTime(0.001, at + long);
          src.connect(vol).connect(out); src.start(start, skip); src.stop(at + long + 0.05);
          return;
        }
        // 녹음을 끝내 못 받았으면 만든 소리로 대신한다
        const from = Math.max(ctx.currentTime, at);
        for (let i = 0; i < n; i += 1) burst(from + i * 0.03 + Math.random() * 0.02, 0.08 + 0.012 * n, 1700 + Math.random() * 1900, 0.1 + 0.025 * n, "bandpass");
      };
      // 녹음을 받는 중이면 다 받은 뒤에 튼다. 공이 핀에 닿을 때까지 안 오면 그때 만든 소리를 낸다(소리가 빠지지 않게)
      if (pins || !loading) crash(); else { loading.then(crash); setTimeout(crash, Math.max(0, afterSec * 1000 - 40)); }
    },
  };
}

export function mountGame(root, store = window.localStorage) {
  const read = () => { try { return Number(store.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  root.innerHTML = `
    <div class="game-board" role="table" aria-label="점수판"></div>
    <canvas class="game-lane" role="img" aria-label="볼링 레인. 공을 좌우로 끌어 놓을 수 있어요"></canvas>
    <p class="game-say" aria-live="polite"></p>
    <div class="hand game-curve" role="group" aria-label="공이 휘는 정도" style="grid-template-columns:repeat(3,1fr)">${CURVES.map(([v, t], i) => `<button type="button" data-curve="${v}" aria-pressed="${i === 0}">${t}</button>`).join("")}</div>
    <div class="game-move"><button type="button" class="ghost" data-move="-1" aria-label="공을 왼쪽으로">←</button><button type="button" class="primary game-throw">던지기</button><button type="button" class="ghost" data-move="1" aria-label="공을 오른쪽으로">→</button></div>
    <div class="game-foot"><p class="note game-best"></p><button type="button" class="text-btn game-sound"></button></div>
    <p class="note game-credit">핀 소리: <a href="https://commons.wikimedia.org/wiki/File:Perfect_Strike.wav" target="_blank" rel="noopener">Perfect Strike</a>, Neoheurist, CC BY-SA 3.0 (한쪽 채널로 줄여 씀)</p>`;
  const canvas = root.querySelector("canvas"), c = canvas.getContext("2d"), say = root.querySelector(".game-say"), throwBtn = root.querySelector(".game-throw");
  const g = { rolls: [], standing: new Set(PINS.map((p) => p.n)), x0: 0.5, curve: 0, phase: "aim", play: null, pop: null, fresh: true, started: performance.now(), drag: false };
  const sound = makeSound(store), soundBtn = root.querySelector(".game-sound");
  const soundLabel = () => { soundBtn.textContent = sound.on ? "소리 끄기" : "소리 켜기"; soundBtn.setAttribute("aria-pressed", sound.on); };
  soundLabel();
  soundBtn.addEventListener("click", () => { sound.toggle(); soundLabel(); });
  // 게임을 처음 건드릴 때 소리 장치를 켜고 녹음을 미리 받아 둔다
  root.addEventListener("pointerdown", () => sound.wake(), { once: true });
  const AIM_MAX = 0.26, SWING_MS = 2400;
  // 화살표는 좌우로 같은 빠르기로 오간다(끝에서 오래 머물면 초보는 자꾸 빗나간다)
  const aimNow = (now) => { const k = (((now - g.started) / SWING_MS) % 1 + 1) % 1; return AIM_MAX * (k < 0.5 ? 4 * k - 1 : 3 - 4 * k); };

  const size = () => {
    // 던지기 버튼까지 한 화면에 들어오게 레인 높이를 화면 높이에 맞춘다
    const h = Math.round(Math.min((root.clientWidth || 320) * 1.42, window.innerHeight * 0.4, 520)), w = Math.round(h / 1.42), ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    // 가로와 세로를 같은 비율로 그려야 원이 원으로 보이고 그려진 대로 부딪힌다
    const unit = (h * 0.92) / (LONG * 1.06), wide = unit;
    return { w, h, unit, wide, left: (w - wide) / 2, bottom: h * 0.955 };
  };
  let box = size();
  const px = (x) => box.left + x * box.unit, py = (y) => box.bottom - y * box.unit;

  function drawPin(x, y, hit, turn, alpha) {
    const r = PIN_R * box.unit;
    c.globalAlpha = alpha;
    c.save(); c.translate(px(x), py(y)); c.rotate(turn);
    c.fillStyle = "#fff"; c.beginPath(); c.ellipse(0, 0, r * (hit ? 1.7 : 1), r * (hit ? 0.8 : 1), 0, 0, 7); c.fill();
    c.strokeStyle = "#e5484d"; c.lineWidth = Math.max(1.5, r * 0.3);
    c.beginPath(); if (hit) { c.moveTo(r * 0.5, -r * 0.7); c.lineTo(r * 0.5, r * 0.7); } else c.arc(0, 0, r * 0.55, 0, 7);
    c.stroke(); c.restore(); c.globalAlpha = 1;
  }

  function draw(now) {
    const css = getComputedStyle(root), ink = css.getPropertyValue("--ink").trim() || "#fff", link = css.getPropertyValue("--link").trim() || "#2997ff";
    c.clearRect(0, 0, box.w, box.h);
    c.fillStyle = "#3a3a3c"; c.fillRect(px(-0.1), py(LONG * 1.06), box.unit * 1.2, box.unit * LONG * 1.06);
    c.fillStyle = "#d2a968"; c.fillRect(px(0), py(LONG * 1.06), box.unit, box.unit * LONG * 1.06);
    c.strokeStyle = "rgba(0,0,0,0.16)"; c.lineWidth = 1;
    for (let i = 1; i < 8; i += 1) { c.beginPath(); c.moveTo(px(i / 8), py(LONG * 1.06)); c.lineTo(px(i / 8), py(0)); c.stroke(); }
    c.fillStyle = "rgba(0,0,0,0.45)";
    for (let i = 1; i <= 7; i += 1) { const x = px(i / 8), y = py(LONG * (0.25 + (3.5 - Math.abs(i - 4)) * 0.012)); c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x - 3.5, y + 3.5); c.lineTo(x + 3.5, y + 3.5); c.fill(); }
    const sec = g.play ? (now - g.play.at) / 1000 : 0, frame = g.play ? g.play.sim.frames[Math.min(g.play.sim.frames.length - 1, Math.max(0, Math.floor(sec * 60)))] : null;
    if (frame) {
      const fade = Math.max(0, Math.min(1, (g.play.sim.duration + 0.5 - sec) / 0.4));
      for (const [, x, y, hit, turn] of frame.pins) drawPin(x, y, hit === 1, turn, hit === 1 ? fade : 1);
    } else for (const p of PINS) if (g.standing.has(p.n)) drawPin(p.x, p.y, false, 0, 1);
    if (g.phase === "aim") {
      const aim = aimNow(now), real = pathOf(g.x0, aim, g.curve), straight = pathOf(g.x0, aim, 0);
      c.strokeStyle = link; c.globalAlpha = 0.45; c.lineWidth = 2; c.setLineDash([3, 7]); c.beginPath(); c.moveTo(px(g.x0), py(0.03 * LONG));
      for (let u = 0.06; u <= 0.7; u += 0.04) c.lineTo(px(real.x(u)), py(u * LONG));
      c.stroke(); c.globalAlpha = 1;
      c.lineWidth = 3; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(px(g.x0), py(0.03 * LONG)); c.lineTo(px(straight.x(0.3)), py(0.3 * LONG)); c.stroke(); c.setLineDash([]);
      const ax = px(straight.x(0.3)), ay = py(0.3 * LONG), ang = Math.atan2(py(0.03 * LONG) - ay, ax - px(g.x0));
      c.fillStyle = link; c.beginPath(); c.moveTo(ax + 11 * Math.cos(ang), ay - 11 * Math.sin(ang)); c.lineTo(ax + 8 * Math.cos(ang + 2.5), ay - 8 * Math.sin(ang + 2.5)); c.lineTo(ax + 8 * Math.cos(ang - 2.5), ay - 8 * Math.sin(ang - 2.5)); c.fill();
    }
    const at = frame ? frame.ball : [g.x0, 0.03 * LONG];
    if (at) {
      const r = BALL_R * box.unit, bx = px(at[0]), by = py(at[1]), turn = frame ? at[1] * 5 : 0;
      c.fillStyle = link; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill();
      c.save(); c.beginPath(); c.arc(bx, by, r, 0, 7); c.clip();
      c.fillStyle = "rgba(255,255,255,0.22)"; c.beginPath(); c.arc(bx - r * 0.35, by - r * 0.4, r * 0.38, 0, 7); c.fill();
      c.fillStyle = "rgba(0,0,0,0.55)";
      for (const [dx, dy] of [[-0.25, -0.2], [0.2, -0.3], [0.05, 0.15]]) {
        const v = ((((dy - turn * 2) % 2) + 3) % 2) - 1, u = dx + (frame ? Math.sin(turn * 3) * 0.12 * g.curve : 0);
        c.beginPath(); c.ellipse(bx + u * r, by + v * r, r * 0.16, r * 0.16 * Math.sqrt(Math.max(0.05, 1 - v * v)), 0, 0, 7); c.fill();
      }
      c.restore();
    }
    if (g.pop && now >= g.pop.at) {
      const t = (now - g.pop.at) / 1000, life = 0.9 + g.pop.level * 0.15;
      if (t < life) {
        const grow = Math.min(1, t / 0.18), fade = t > life - 0.25 ? (life - t) / 0.25 : 1, cx = box.w / 2, cy = py(LONG * 0.5);
        if (g.pop.level >= 3) { c.strokeStyle = g.pop.level === 4 ? "#ffd60a" : link; c.lineWidth = 4; for (const k of [0, 0.18]) { const rr = Math.max(0, (t - k) * box.w * 0.9); c.globalAlpha = Math.max(0, fade * (1 - (t - k) / life)); c.beginPath(); c.arc(cx, cy, rr, 0, 7); c.stroke(); } }
        c.globalAlpha = fade; c.textAlign = "center"; c.textBaseline = "middle";
        c.font = `800 ${Math.round(box.w * (0.1 + 0.022 * g.pop.level) * (0.6 + 0.4 * grow))}px ${css.fontFamily}`;
        c.lineWidth = 5; c.strokeStyle = "rgba(0,0,0,0.7)"; c.strokeText(g.pop.big, cx, cy);
        c.fillStyle = g.pop.level === 4 ? "#ffd60a" : g.pop.level === 0 ? "#d1d1d6" : "#fff"; c.fillText(g.pop.big, cx, cy);
        c.globalAlpha = 1; c.textAlign = "start"; c.textBaseline = "alphabetic";
      }
    }
    c.fillStyle = ink;
  }

  function board() {
    const frames = scoreOf(g.rolls), turn = turnOf(g.rolls);
    root.querySelector(".game-board").innerHTML = frames.map((f, i) => `<div role="cell" class="${!turn.over && turn.frame === i ? "now" : ""}"><small>${i + 1}</small><b>${f.marks.join(" ") || "&nbsp;"}</b><i>${f.total ?? "&nbsp;"}</i></div>`).join("");
    const total = frames.findLast((f) => f.total !== null)?.total ?? 0, best = read();
    root.querySelector(".game-best").textContent = best ? `내 최고 점수 ${best}점` : `${FRAMES}프레임을 다 치면 최고 점수가 남아요.`;
    return { turn, total };
  }

  function next(text) {
    const { turn, total } = board();
    g.play = null; g.pop = null;
    if (turn.over) {
      const best = read(), top = total > best;
      if (top) { try { store.setItem(BEST_KEY, String(total)); } catch { /* 저장이 막힌 브라우저 */ } }
      g.phase = "over";
      say.textContent = `${text} 끝! ${total}점${top ? ", 새 최고 점수예요." : "."}`;
      throwBtn.textContent = "다시 하기";
      board();
      return;
    }
    // fresh: 이번 공이 핀 열 개를 새로 세워 놓고 치는 공인지. 그래야 다 넘어뜨렸을 때 스트라이크인지 스페어인지 안다
    g.fresh = turn.ball === 0 || g.standing.size === 0;
    if (g.fresh) g.standing = new Set(PINS.map((p) => p.n));
    g.phase = "aim"; g.started = performance.now();
    say.textContent = text || "공을 좌우로 끌어 놓고, 화살표가 원하는 쪽을 볼 때 던지기를 누르세요.";
    throwBtn.textContent = "던지기";
  }

  function roll() {
    const now = performance.now(), sim = simulate(g.standing, g.x0, aimNow(now), g.curve);
    const left = new Set([...g.standing].filter((n) => !sim.fallen.has(n))), won = cheer(sim.fallen.size, { all: left.size === 0, fresh: g.fresh, gutter: sim.gutter });
    g.phase = "rolling";
    g.play = { sim, at: now };
    g.pop = { ...won, at: now + sim.hitAt * 1000 + 250 };
    sound.wake(); sound.roll(sim.hitAt); sound.hit(sim.hitAt, sim.fallen.size, sim.gutter);
    setTimeout(() => { if (root.isConnected && won.buzz.length) navigator.vibrate?.(won.buzz); }, sim.hitAt * 1000);
    setTimeout(() => {
      g.standing = left;
      g.rolls.push(sim.fallen.size);
      next(won.text);
    }, Math.max(sim.duration * 1000 + 900, sim.hitAt * 1000 + 1400 + won.level * 150));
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
  const place = (e) => { if (g.phase !== "aim") return; const r = canvas.getBoundingClientRect(); g.x0 = Math.max(0.08, Math.min(0.92, (e.clientX - r.left - box.left) / box.unit)); };
  canvas.addEventListener("pointerdown", (e) => { g.drag = true; canvas.setPointerCapture?.(e.pointerId); place(e); });
  canvas.addEventListener("pointermove", (e) => { if (g.drag) place(e); });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { g.drag = false; });
  const onResize = () => { box = size(); };
  window.addEventListener("resize", onResize);

  const loop = (now) => {
    if (!root.isConnected) { window.removeEventListener("resize", onResize); sound.stop(); return; }
    draw(now);
    requestAnimationFrame(loop);
  };
  next("");
  requestAnimationFrame(loop);
  return g;
}
