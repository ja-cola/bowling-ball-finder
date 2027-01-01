// 미니 게임 "핀 달리기". 공이 레인을 계속 굴러가고, 좌우로 밀어 핀은 맞히고 빨간 막대는 피한다.
// 길이의 단위는 레인 폭(= 1). 가로 x는 왼쪽 0 ~ 오른쪽 1, y는 공에서 앞쪽으로의 거리다. 그려진 모양이 곧 맞는 범위다.

export const BALL_R = 0.07, PIN_R = 0.032, BAR_H = 0.06, VIEW = 2.1, ROW_GAP = 0.46;
const RACK = [[0, 0], [-0.5, 1], [0.5, 1], [-1, 2], [0, 2], [1, 2], [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3]], RACK_STEP = 0.075;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 한 판의 상태와 규칙. 화면 없이도 돌릴 수 있게 그리기와 나눠 둔다
export function makeRun(rand = Math.random) {
  const run = { t: 0, dist: 0, x: 0.5, score: 0, lives: 3, safe: 0, items: [], nextRow: 0.9, lastBar: false, over: false };
  // 처음에는 느리고 40초쯤 지나면 두 배가 된다. 화면에 보이는 앞쪽이 레인 폭의 1.2배쯤이라 더 빠르면 피할 틈이 없다
  run.speed = () => Math.min(1.8, 0.75 + 0.022 * run.t);
  const add = (kind, x, y, w = 0) => run.items.push({ kind, x, y, w, done: false });
  const spawn = (y) => {
    const r = rand();
    if (r < 0.24 && !run.lastBar && run.t > 2.5) {
      // 막대는 레인의 절반 이하만 막는다. 왼쪽, 오른쪽, 가운데 중 하나이고 언제나 공이 지나갈 틈이 남는다
      const w = 0.3 + rand() * 0.2, side = rand(), left = side < 0.4 ? 0 : side < 0.8 ? 1 - w : (1 - w) / 2;
      add("bar", left, y, w);
      run.lastBar = true;
      if (rand() < 0.65) add("pin", left > 0.3 ? left / 2 : left + w + (1 - left - w) / 2, y);
      return;
    }
    run.lastBar = false;
    if (r < 0.34 && run.t > 5) { add("rack", 0.2 + rand() * 0.6, y); return; }
    if (r > 0.92) return;
    const first = 0.1 + rand() * 0.8;
    add("pin", first, y);
    if (rand() < 0.35) add("pin", clamp(first + (rand() < 0.5 ? -1 : 1) * (0.2 + rand() * 0.25), 0.08, 0.92), y + 0.12);
  };
  const tick = (dt, wantX) => {
    if (run.over) return [];
    const events = [], move = run.speed() * dt;
    run.t += dt; run.dist += move; run.safe = Math.max(0, run.safe - dt);
    run.x = clamp(wantX, BALL_R, 1 - BALL_R);
    run.nextRow -= move;
    while (run.nextRow <= 0) { spawn(VIEW + run.nextRow); run.nextRow += ROW_GAP; }
    for (const it of run.items) {
      const was = it.y;
      it.y -= move;
      if (it.done) continue;
      if (it.kind === "pin") {
        if (Math.hypot(it.x - run.x, it.y) < BALL_R + PIN_R) { it.done = true; run.score += 1; events.push({ type: "pin", n: 1, x: it.x }); }
      } else if (it.kind === "rack") {
        // 맨 앞 핀이 공에 닿는 순간, 가운데에서 얼마나 벗어났는지로 넘어지는 수를 정한다. 정가운데면 열 개 모두
        if (was > BALL_R && it.y <= BALL_R) {
          const off = Math.abs(it.x - run.x), n = off < 0.04 ? 10 : off < 0.2 ? Math.max(1, 9 - Math.round((off - 0.04) / 0.16 * 8)) : 0;
          it.done = true; it.got = n;
          if (n) { run.score += n; events.push({ type: n === 10 ? "strike" : "pin", n, x: it.x }); }
        }
      } else if (it.y < BALL_R && it.y + BAR_H > -BALL_R) {
        // 막대는 양 끝이 둥글다. 가운데 선에서 가장 가까운 점까지의 거리로 겹침을 본다(그려진 모양과 같게)
        const half = BAR_H / 2, nearX = clamp(run.x, it.x + half, it.x + it.w - half);
        if (Math.hypot(run.x - nearX, it.y + half) < BALL_R + half) {
          it.done = true;
          if (!run.safe) { run.lives -= 1; run.safe = 0.9; events.push({ type: "bar" }); if (run.lives <= 0) { run.over = true; events.push({ type: "over" }); } }
        }
      }
    }
    run.items = run.items.filter((it) => it.y > -0.5);
    return events;
  };
  // 한 번에 멀리 가면(앞으로든 옆으로든) 그 사이에 스친 핀이나 막대를 놓친다. 레인 폭의 0.02씩 잘게 나눠 계산하고, 공도 그 사이를 고르게 옮긴다
  run.update = (dt, wantX) => {
    const from = run.x, events = [], steps = Math.max(1, Math.ceil(Math.max(run.speed() * dt, Math.abs(clamp(wantX, BALL_R, 1 - BALL_R) - from)) / 0.02));
    for (let i = 1; i <= steps; i += 1) events.push(...tick(dt / steps, from + (wantX - from) * (i / steps)));
    return events;
  };
  return run;
}

const BEST_KEY = "bowling-run-best", SOUND_KEY = "bowling-game-sound";

// 핀 소리는 실제 볼링장에서 녹음한 스트라이크 소리다(출처는 sounds/CREDITS.txt). 녹음의 0.27초에 핀이 터지기 시작한다
function makeSound(store) {
  const Ctx = window.AudioContext ?? window.webkitAudioContext, PIN_AT = 0.27;
  let ctx = null, out = null, pins = null, on = (() => { try { return store.getItem(SOUND_KEY) !== "off"; } catch { return true; } })();
  let loading = null;
  const load = () => fetch(new URL("sounds/strike.wav", document.baseURI)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((raw) => ctx?.decodeAudioData(raw)).then((buf) => { pins = buf ?? null; }).catch(() => {}).finally(() => { loading = null; });
  // 녹음을 못 받았으면 만든 소리로 대신하고, 다음에 쓸 수 있게 다시 받아 본다
  const noise = (long, loud) => {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * long), ctx.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), vol = ctx.createGain(), at = ctx.currentTime;
    src.buffer = buf; band.type = "bandpass"; band.frequency.value = 1800 + Math.random() * 1600;
    vol.gain.setValueAtTime(loud * 0.5, at); vol.gain.exponentialRampToValueAtTime(0.001, at + long);
    src.connect(band).connect(vol).connect(out); src.start(at); src.stop(at + long);
  };
  const play = (from, long, loud, rate) => {
    if (!on || !ctx) return;
    if (!pins) { loading ??= load(); noise(Math.min(long, 0.5), loud); return; }
    const src = ctx.createBufferSource(), vol = ctx.createGain(), at = ctx.currentTime;
    src.buffer = pins; src.playbackRate.value = rate;
    vol.gain.setValueAtTime(loud, at); vol.gain.setValueAtTime(loud, at + long * 0.6); vol.gain.exponentialRampToValueAtTime(0.001, at + long);
    src.connect(vol).connect(out); src.start(at, from); src.stop(at + long + 0.05);
  };
  return {
    get on() { return on; },
    // 끄면 이미 나고 있는 소리도 바로 안 들리게 전체 음량을 막는다
    toggle() { on = !on; if (out) out.gain.value = on ? 1 : 0; try { store.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* 저장이 막힌 브라우저 */ } return on; },
    wake() { if (!on || !Ctx) return; if (!ctx) { ctx = new Ctx(); out = ctx.createGain(); out.connect(ctx.destination); loading = load(); } ctx.resume?.(); },
    stop() { ctx?.close?.(); ctx = null; out = null; pins = null; },
    // 핀 하나는 녹음에서 핀이 터지는 부분만 짧게, 여러 개는 그만큼 길고 크게, 스트라이크는 녹음 그대로
    pins(n) { if (n >= 10) play(PIN_AT - 0.05, 1.25, 1, 1); else play(PIN_AT, 0.14 + 0.05 * n, 0.22 + 0.05 * n, 1.15 + Math.random() * 0.25); },
    bar() {
      if (!on || !ctx) return;
      const osc = ctx.createOscillator(), vol = ctx.createGain(), at = ctx.currentTime;
      osc.frequency.setValueAtTime(140, at); osc.frequency.exponentialRampToValueAtTime(55, at + 0.3);
      vol.gain.setValueAtTime(0.3, at); vol.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
      osc.connect(vol).connect(out); osc.start(at); osc.stop(at + 0.34);
    },
  };
}

export function mountGame(root, store = window.localStorage) {
  const best = () => { try { return Number(store.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  root.innerHTML = `
    <div class="run-top"><p><small>핀</small><b class="run-score">0</b></p><p class="run-lives" role="img" aria-label="남은 기회 3번"></p><p><small>최고</small><b class="run-best">0</b></p></div>
    <canvas class="game-lane" role="img" aria-label="볼링 레인. 화면을 좌우로 밀어 공을 움직여요"></canvas>
    <p class="game-say" aria-live="polite"></p>
    <div class="game-move"><button type="button" class="ghost" data-move="-1" aria-label="공을 왼쪽으로">←</button><button type="button" class="primary game-throw">시작</button><button type="button" class="ghost" data-move="1" aria-label="공을 오른쪽으로">→</button></div>
    <div class="game-foot"><p class="note">핀 +1, 삼각형 정가운데 +10</p><button type="button" class="text-btn game-sound"></button></div>
    <p class="note game-credit">핀 소리: <a href="https://commons.wikimedia.org/wiki/File:Perfect_Strike.wav" target="_blank" rel="noopener">Perfect Strike</a>, Neoheurist, CC BY-SA 3.0 (한쪽 채널로 줄여 씀)</p>`;
  const canvas = root.querySelector("canvas"), c = canvas.getContext("2d"), say = root.querySelector(".game-say"), mainBtn = root.querySelector(".game-throw");
  const g = { run: makeRun(), phase: "ready", want: 0.5, hold: 0, last: 0, pops: [], flash: 0 };
  const sound = makeSound(store), soundBtn = root.querySelector(".game-sound");
  const soundLabel = () => { soundBtn.textContent = sound.on ? "소리 끄기" : "소리 켜기"; soundBtn.setAttribute("aria-pressed", sound.on); };
  soundLabel();

  const size = () => {
    // 버튼까지 한 화면에 들어오게 레인 높이를 화면 높이에 맞춘다
    const w = Math.min(root.clientWidth || 320, 420), h = Math.round(Math.min(w * 1.45, window.innerHeight * 0.5, 600)), ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    // 레인을 칸 폭에 꽉 채워 공과 핀을 크게 보여 준다(폰에서 잘 보이게). 그만큼 앞은 덜 보인다
    const unit = w * 0.9;
    return { w, h, unit, left: (w - unit) / 2, ballY: h * 0.87 };
  };
  let box = size();
  const px = (x) => box.left + x * box.unit, py = (y) => box.ballY - y * box.unit;

  function hud() {
    const { run } = g;
    root.querySelector(".run-score").textContent = run.score;
    root.querySelector(".run-best").textContent = Math.max(best(), run.score);
    const lives = root.querySelector(".run-lives");
    lives.innerHTML = [0, 1, 2].map((i) => `<i class="${i < run.lives ? "" : "gone"}"></i>`).join("");
    lives.setAttribute("aria-label", `남은 기회 ${run.lives}번`);
  }

  function pin(x, y, r, alpha = 1) {
    c.globalAlpha = alpha; c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.strokeStyle = "#e5484d"; c.lineWidth = Math.max(1.5, r * 0.3); c.beginPath(); c.arc(x, y, r * 0.55, 0, 7); c.stroke(); c.globalAlpha = 1;
  }

  function draw(now) {
    const css = getComputedStyle(root), link = css.getPropertyValue("--link").trim() || "#2997ff", { run } = g, u = box.unit;
    c.clearRect(0, 0, box.w, box.h);
    c.fillStyle = "#3a3a3c"; c.fillRect(px(-0.05), 0, u * 1.1, box.h);
    c.fillStyle = "#d2a968"; c.fillRect(px(0), 0, u, box.h);
    c.strokeStyle = "rgba(0,0,0,0.14)"; c.lineWidth = 1;
    for (let i = 1; i < 8; i += 1) { c.beginPath(); c.moveTo(px(i / 8), 0); c.lineTo(px(i / 8), box.h); c.stroke(); }
    c.strokeStyle = "rgba(0,0,0,0.2)";
    for (let y = -(run.dist % 0.5) - 0.5; y < VIEW + 0.5; y += 0.5) { c.beginPath(); c.moveTo(px(0), py(y)); c.lineTo(px(1), py(y)); c.stroke(); }
    for (const it of run.items) {
      if (it.kind === "pin") { if (!it.done) pin(px(it.x), py(it.y), PIN_R * u); }
      else if (it.kind === "rack") RACK.forEach(([col, row], i) => { if (!it.done || i >= it.got) pin(px(it.x + col * RACK_STEP), py(it.y + row * RACK_STEP * 0.866), PIN_R * u * 0.9, it.done ? 0.45 : 1); });
      else if (!it.done) {
        const x = px(it.x), y = py(it.y + BAR_H), w = it.w * u, h = BAR_H * u;
        c.fillStyle = "#e5484d"; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill();
        c.fillStyle = "rgba(255,255,255,0.85)";
        for (let k = h; k < w - h * 0.5; k += h * 1.6) { c.beginPath(); c.moveTo(x + k, y + h * 0.2); c.lineTo(x + k + h * 0.5, y + h * 0.2); c.lineTo(x + k + h * 0.1, y + h * 0.8); c.lineTo(x + k - h * 0.4, y + h * 0.8); c.fill(); }
      }
    }
    const r = BALL_R * u, bx = px(run.x), by = py(0), blink = run.safe && Math.floor(now / 90) % 2;
    if (!blink) {
      c.fillStyle = link; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill();
      c.save(); c.beginPath(); c.arc(bx, by, r, 0, 7); c.clip();
      c.fillStyle = "rgba(255,255,255,0.22)"; c.beginPath(); c.arc(bx - r * 0.35, by - r * 0.4, r * 0.38, 0, 7); c.fill();
      c.fillStyle = "rgba(0,0,0,0.55)";
      for (const [dx, dy] of [[-0.25, -0.2], [0.2, -0.3], [0.05, 0.15]]) {
        const v = ((((dy - run.dist * 3) % 2) + 3) % 2) - 1;
        c.beginPath(); c.ellipse(bx + dx * r, by + v * r, r * 0.16, r * 0.16 * Math.sqrt(Math.max(0.05, 1 - v * v)), 0, 0, 7); c.fill();
      }
      c.restore();
    }
    g.pops = g.pops.filter((p) => now - p.at < p.life);
    c.textAlign = "center"; c.textBaseline = "middle";
    for (const p of g.pops) {
      const t = (now - p.at) / p.life;
      c.globalAlpha = 1 - t; c.font = `800 ${Math.round(u * p.size)}px ${css.fontFamily}`;
      c.lineWidth = 4; c.strokeStyle = "rgba(0,0,0,0.65)"; c.strokeText(p.text, px(p.x), py(p.y + t * 0.25));
      c.fillStyle = p.gold ? "#ffd60a" : "#fff"; c.fillText(p.text, px(p.x), py(p.y + t * 0.25));
    }
    c.globalAlpha = 1; c.textAlign = "start"; c.textBaseline = "alphabetic";
    if (now < g.flash) { c.fillStyle = `rgba(229,72,77,${0.35 * (g.flash - now) / 260})`; c.fillRect(0, 0, box.w, box.h); }
  }

  function ready(text) {
    g.run = makeRun(); g.want = 0.5; g.phase = "ready"; g.pops = [];
    say.textContent = text || "화면을 좌우로 밀어 핀을 맞히고, 빨간 막대는 피하세요.";
    mainBtn.textContent = "시작";
    hud();
  }

  function handle(events, now) {
    for (const e of events) {
      if (e.type === "pin") { sound.pins(e.n); g.pops.push({ text: `+${e.n}`, x: e.x, y: 0.2, at: now, life: 600, size: 0.09 }); navigator.vibrate?.(e.n > 1 ? 30 : 12); }
      else if (e.type === "strike") { sound.pins(10); g.pops.push({ text: "스트라이크! +10", x: 0.5, y: 1, at: now, life: 1300, size: 0.13, gold: true }); navigator.vibrate?.([40, 40, 40, 40, 120]); }
      else if (e.type === "bar") { sound.bar(); g.flash = now + 260; navigator.vibrate?.(90); }
      else if (e.type === "over") {
        const top = g.run.score > best();
        if (top) { try { store.setItem(BEST_KEY, String(g.run.score)); } catch { /* 저장이 막힌 브라우저 */ } }
        g.phase = "over";
        say.textContent = `끝! 핀 ${g.run.score}개${top ? ", 새 최고 기록이에요." : "."}`;
        mainBtn.textContent = "다시 하기";
      }
    }
    if (events.length) hud();
  }

  mainBtn.addEventListener("click", () => {
    sound.wake();
    if (g.phase === "run") { g.phase = "pause"; g.hold = 0; g.drag = false; mainBtn.textContent = "계속"; say.textContent = "잠깐 멈췄어요."; return; }
    if (g.phase === "over") ready("");
    g.phase = "run"; g.last = 0; mainBtn.textContent = "멈춤"; say.textContent = "";
  });
  // 꺼 둔 채 들어와서 켜면 그때 소리 장치를 켠다
  soundBtn.addEventListener("click", () => { if (sound.toggle()) sound.wake(); soundLabel(); });
  const place = (e) => { const r = canvas.getBoundingClientRect(); g.want = clamp((e.clientX - r.left - box.left) / box.unit, 0, 1); };
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture?.(e.pointerId); g.drag = true; place(e); });
  canvas.addEventListener("pointermove", (e) => { if (g.drag) place(e); });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { g.drag = false; });
  for (const btn of root.querySelectorAll("[data-move]")) {
    btn.addEventListener("pointerdown", () => { g.hold = Number(btn.dataset.move); });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) btn.addEventListener(type, () => { g.hold = 0; });
    // 한 번 누르기(키보드 포함)로도 조금 움직인다
    btn.addEventListener("click", () => { g.want = clamp(g.want + Number(btn.dataset.move) * 0.08, 0, 1); });
  }
  const onKey = (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { g.hold = e.type === "keydown" ? (e.key === "ArrowLeft" ? -1 : 1) : 0; if (g.phase === "run") e.preventDefault(); } };
  // 키를 누른 채 다른 창으로 가면 뗀 것을 알 수 없다. 창을 떠날 때 누르던 입력을 푼다
  const onBlur = () => { g.hold = 0; g.drag = false; };
  const onHide = () => { onBlur(); if (document.hidden && g.phase === "run") mainBtn.click(); };
  const onResize = () => { box = size(); };
  window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("resize", onResize); window.addEventListener("blur", onBlur); document.addEventListener("visibilitychange", onHide);

  const loop = (now) => {
    if (!root.isConnected) {
      window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("resize", onResize); window.removeEventListener("blur", onBlur); document.removeEventListener("visibilitychange", onHide);
      sound.stop();
      return;
    }
    // 화면이 잠깐 멈췄다 돌아와도 공이 한꺼번에 멀리 가지 않게 한 걸음의 길이를 막는다
    const dt = g.last ? Math.min(0.05, (now - g.last) / 1000) : 0;
    g.last = now;
    if (g.phase === "run") { g.want = clamp(g.want + g.hold * 1.5 * dt, 0, 1); handle(g.run.update(dt, g.want), now); }
    else if (g.phase === "ready") g.run.x = clamp(g.want, BALL_R, 1 - BALL_R);
    draw(now);
    requestAnimationFrame(loop);
  };
  ready("");
  requestAnimationFrame(loop);
  return g;
}
