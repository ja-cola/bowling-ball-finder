// Ballog 3D lane view.
// Shows a ball path the app has already computed as a bowling-game style 3D scene: the walk to the foul line as footprints,
// the swing, the roll, and a rigid-body engine to knock the pins down. Loaded only when the 3D button is pressed.
//
// The app loads this file either as a module or, where script URLs are blocked, as text that it turns into an inline classic
// script: it drops the two import lines below, strips the word "export" from the start of lines and wraps the rest in a function
// that is handed THREE and RAPIER. So these two lines stay exactly as they are, there is no other import of any kind, every export
// is `export function` or `export async function` at the start of a line, and nothing here needs a module to run in (no
// import.meta, no top-level await, no top-level this). tools/inline.mjs builds that script and checks these rules.
//
// World frame (metres): x to the bowler's right, y up, z = -distance down the lane.
// The foul line is z = 0 and the head pin stands at z = -60 ft.
import * as THREE from "./vendor/three-0.170.0/three.module.min.js";
import RAPIER from "./vendor/rapier3d-compat-0.19.3/rapier.js";

// ---------------------------------------------------------------- measurements
const IN = 0.0254, FT = 0.3048, LB = 0.45359237;
const BOARD = 41.5 * IN / 39, LANE_W = 39 * BOARD, HALF = LANE_W / 2;
const LANE_LEN = 60 * FT, DECK_END = LANE_LEN + 34.1875 * IN;        // pin deck ends 34 3/16 in behind the head pin
const GUTTER_W = 9.25 * IN, GUTTER_D = 1.875 * IN, FLAT_D = 3.5 * IN, WALL_X = HALF + GUTTER_W;
const GUTTER_R = (GUTTER_W * GUTTER_W / 4 + GUTTER_D * GUTTER_D) / (2 * GUTTER_D);                  // the gutter is an arc of this radius: 9.25 in across, 1 7/8 in deep
const PITCH = 62 * BOARD;                                            // lane centre to lane centre (a whole number of boards, so every lane's boards line up)
const KICK_Z = -(LANE_LEN - 15 * IN);                                // kickbacks and flat gutters start here
const PIT_LEN = 0.8, PIT_DEPTH = 0.25, PIT_Z = -(DECK_END + PIT_LEN);
const BAY_H = 1.0, MASK_Z = -(LANE_LEN - 0.55), MASK_TOP = 2.9, CAP_H = 0.03;
const SIDE_LANES = 1, HALL_X = (SIDE_LANES + 0.5) * PITCH + 0.6, APPROACH = 5.2;
const BALL_R = 4.25 * IN, BALL_MASS = 15 * LB, BALL_RG = 2.49 * IN;
const PIN_H = 15 * IN, PIN_MASS = 3.375 * LB, PIN_COM = 5.8 * IN, PIN_GAP = 12 * IN, PIN_ROW = PIN_GAP * Math.sqrt(3) / 2;
const HANDOFF_FT = 59.25;      // the ball touches the head pin at about 59.45 ft, so physics takes over just before
// A gutter ball is moved by hand the whole way instead. It has to be in the middle of the gutter before CORNER_FT, the first point from which a ball
// could reach the 7 or 10 pin, and it is let go one radius past the end of the gutter, over the pit.
const CORNER_FT = (LANE_LEN + 3 * PIN_ROW - BALL_R - 2.383 * IN) / FT, GUTTER_END_FT = (DECK_END + BALL_R) / FT;
const STEP = 1 / 240, TILE_FT = 12, SHADOW_Z = -(LANE_LEN - 3);
// pin n (1..10) -> [steps of 6 in to the bowler's right, row behind the head pin]
const PIN_SPOTS = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]];
const VIEWS = ["behind", "follow", "pins"];
// The approach. No bowler is drawn, only shoe prints and the ball, but both move as a bowler's would: a shoulder walks from the stance to the
// foul line and the ball hangs from it on an arm. Seconds from the first move: when each foot lands (`land`) and when the ball is let go
// (`release`). As fractions of the way to the foul line: where each foot lands (`feet`; the last one then slides the rest of the way) and
// where the shoulder is at that moment (`body`). The cadence quickens, as it does in a real approach, which takes 2.2 to 3 seconds.
const WALK = {
  4: { land: [0.8, 1.5, 2.08, 2.5], release: 2.8, feet: [0.155, 0.385, 0.645, 0.895], body: [0.09, 0.32, 0.6, 0.835] },
  5: { land: [0.55, 1.28, 1.93, 2.48, 2.88], release: 3.18, feet: [0.075, 0.235, 0.44, 0.67, 0.9], body: [0.05, 0.16, 0.37, 0.62, 0.845] },
};
const ARM = 0.76, CARRY = 0.42;          // shoulder to ball centre with the arm straight, and with the ball held at the waist
const DOWNSWING = 0.5, LOFT = 0.012;     // seconds from the top of the backswing to the release; how far above the lane the ball is let go
const SHOE = { toe: 0.158, heel: 0.122, half: 0.052, apart: 0.16, stop: 3 * IN };   // the shoe print, the feet's spacing, and how far short of the foul line the slide ends
const PAUSE = 0.6;                        // seconds the stance is held before the first step
const SLOW_PACE = 0.5, IMPACT_PACE = 0.35, IMPACT_FT = 3.5;   // the "watch slowly" pace; the pace around the hit, and how far before the first pin it starts to set in
const RESULT_HOLD = 1;                    // seconds the settled pins are left alone after the result before a replay may clear them
const FLOOR_Z = 16;                       // the approach floor is drawn this far back (APPROACH is only where the engine's floor ends)

// ---------------------------------------------------------------- design tokens
// Copied from the app's styles.css so the overlay and the hall match both themes.
const THEME = {
  dark: {
    bg: "#000000", ink: "#f5f5f7", action: "#1d63f5",
    pill: "rgba(44, 44, 49, 0.95)", pillInk: "rgba(255, 255, 255, 0.86)",
    pillEdge: "inset 0 0 0 0.5px rgba(255, 255, 255, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 6px 20px rgba(0, 0, 0, 0.5)",
    on: "#ffffff", onInk: "#111113", onEdge: "0 6px 22px rgba(0, 0, 0, 0.55)",
    gutter: "#2b2c31", groove: "#17181b", cap: "#1d1d1f", wall: "#272729", kick: "#272729", pit: "#0c0c0e", curtain: "#050506", mask: "#1d1d1f", shoe: "#f5f5f7",
    sky: 0xdfe8ff, ground: 0x6f5232, hemi: 0.7, key: 2.0, deck: 1.8, env: 0.6, room: 0.012, strips: 13, exposure: 1.0, fogNear: 0.62, fogFar: 2.3, hallGain: 0.32, woodShine: 0.35,
  },
  light: {
    bg: "#ffffff", ink: "#1d1d1f", action: "#1d63f5",
    pill: "rgba(255, 255, 255, 0.96)", pillInk: "rgba(0, 0, 0, 0.82)",
    pillEdge: "inset 0 0 0 0.5px rgba(0, 0, 0, 0.1), 0 6px 20px rgba(0, 0, 0, 0.16)",
    on: "#1d1d1f", onInk: "#ffffff", onEdge: "0 6px 22px rgba(0, 0, 0, 0.3)",
    gutter: "#dcdce1", groove: "#b4b4bc", cap: "#e8e8ed", wall: "#d1d1d6", kick: "#48484a", pit: "#48484a", curtain: "#1d1d1f", mask: "#f5f5f7", shoe: "#1d1d1f",
    sky: 0xffffff, ground: 0xcdb08a, hemi: 1.3, key: 2.0, deck: 1.2, env: 0.8, room: 0.5, strips: 9, exposure: 1.0, fogNear: 0.62, fogFar: 2.5, hallGain: 0.8, woodShine: 0.4,
  },
};
// The lane's own colours, from the app's lane diagram (wood, arrows, pins, the white path) plus what only the 3D scene needs.
const LANE = { wood: "#c8a56e", inlay: "#1d1d1f", pin: "#f5f5f7", band: "#d70015", ring: "#c7c7cc", path: "#ffffff", warm: "#fff3e2", hole: "#050506", ballDeep: "#0b1a4a", ballMid: "#1d63f5", ballVein: "#9dbcff" };
const MIRROR_PIN = 0.63, MIRROR_BALL = 0.26;      // how bright the mirror images under the lane are drawn
const LABELS = { replay: "다시 보기", behind: "뒤에서", follow: "따라가기", pins: "핀 쪽", close: "닫기", slow: "천천히 보기", unsupported: "이 기기에서는 3D를 그릴 수 없어요" };

const CSS = `
.v3d{position:relative;width:100%;height:100%;min-height:240px;overflow:hidden;isolation:isolate;background:var(--v3d-bg);color:var(--v3d-ink);font:inherit;letter-spacing:-0.01em;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:manipulation;
--v3d-action:${THEME.dark.action};--v3d-ease:cubic-bezier(0.2,0.8,0.2,1);--v3d-fast:0.2s;--v3d-s0:2px;--v3d-s1:4px;--v3d-s2:8px;--v3d-s3:12px;--v3d-s4:14px;--v3d-inset:3px;--v3d-text:15px;--v3d-icon:18px;--v3d-hit:44px;--v3d-pill-h:50px;--v3d-round:25px}
${Object.entries(THEME).map(([name, t]) => `.v3d[data-theme="${name}"]{--v3d-bg:${t.bg};--v3d-ink:${t.ink};--v3d-pill:${t.pill};--v3d-pill-ink:${t.pillInk};--v3d-pill-edge:${t.pillEdge};--v3d-on:${t.on};--v3d-on-ink:${t.onInk};--v3d-on-edge:${t.onEdge}}`).join("\n")}
.v3d-canvas{display:block;width:100%;height:100%;outline:none}
.v3d-top,.v3d-pace,.v3d-bar{position:absolute;display:flex;align-items:center;gap:var(--v3d-s2);pointer-events:none}
.v3d-top{top:calc(var(--v3d-s3) + env(safe-area-inset-top,0px));right:calc(var(--v3d-s3) + env(safe-area-inset-right,0px))}
.v3d-pace{top:calc(var(--v3d-s3) + env(safe-area-inset-top,0px));left:calc(var(--v3d-s3) + env(safe-area-inset-left,0px))}
.v3d-bar{left:calc(var(--v3d-s3) + env(safe-area-inset-left,0px));right:calc(var(--v3d-s3) + env(safe-area-inset-right,0px));bottom:calc(var(--v3d-s3) + env(safe-area-inset-bottom,0px));justify-content:center;flex-wrap:wrap}
.v3d button{pointer-events:auto;margin:0;border:0;font:inherit;font-size:var(--v3d-text);font-weight:600;letter-spacing:inherit;line-height:1;white-space:nowrap;cursor:pointer;color:var(--v3d-pill-ink);transition:transform var(--v3d-fast) var(--v3d-ease),background-color var(--v3d-fast) var(--v3d-ease),color var(--v3d-fast) var(--v3d-ease)}
.v3d button:focus-visible{outline:var(--v3d-inset) solid var(--v3d-action);outline-offset:var(--v3d-s0)}
.v3d button:active{transform:scale(0.94)}
.v3d-pill{display:inline-flex;align-items:center;justify-content:center;gap:var(--v3d-s2);min-width:var(--v3d-pill-h);min-height:var(--v3d-pill-h);padding:0 var(--v3d-s4);border-radius:var(--v3d-round);background:var(--v3d-pill);box-shadow:var(--v3d-pill-edge)}
.v3d-narrow .v3d-replay{padding:0}
.v3d-narrow .v3d-replay span{display:none}
.v3d-pill[aria-pressed="true"]{background:var(--v3d-on);color:var(--v3d-on-ink);box-shadow:var(--v3d-on-edge)}
.v3d-pill svg{width:var(--v3d-icon);height:var(--v3d-icon);flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.v3d-seg{pointer-events:auto;display:inline-flex;gap:var(--v3d-s1);padding:var(--v3d-inset);border-radius:var(--v3d-round);background:var(--v3d-pill);box-shadow:var(--v3d-pill-edge)}
.v3d-seg button{min-width:var(--v3d-hit);min-height:var(--v3d-hit);padding:0 var(--v3d-s3);border-radius:calc(var(--v3d-round) - var(--v3d-inset));background:none}
.v3d-seg button[aria-pressed="true"]{background:var(--v3d-on);color:var(--v3d-on-ink);font-weight:700;box-shadow:var(--v3d-on-edge)}
@media (prefers-reduced-motion:reduce){.v3d button{transition:none}}
`;

// ---------------------------------------------------------------- small helpers
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const num = (v, fallback) => (Number.isFinite(+v) && v !== null && v !== "" ? +v : fallback);
const RAD = Math.PI / 180;
// A smooth curve through the points (T[i], V[i]): cubic Hermite, each point's slope taken from its neighbours unless `slopes` gives one.
function curve(T, V, slopes) {
  const n = T.length, M = new Float64Array(n);
  for (let i = 0; i < n; i++) M[i] = slopes && Number.isFinite(slopes[i]) ? slopes[i] : i === 0 ? (V[1] - V[0]) / (T[1] - T[0]) : i === n - 1 ? (V[i] - V[i - 1]) / (T[i] - T[i - 1]) : (V[i + 1] - V[i - 1]) / (T[i + 1] - T[i - 1]);
  const locate = (t) => { let lo = 0, hi = n - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; } return lo; };
  return {
    at(t) {
      const i = locate(t), w = T[i + 1] - T[i], u = clamp((t - T[i]) / w, 0, 1), u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * V[i] + (u3 - 2 * u2 + u) * w * M[i] + (-2 * u3 + 3 * u2) * V[i + 1] + (u3 - u2) * w * M[i + 1];
    },
    slope(t) {
      const i = locate(t), w = T[i + 1] - T[i], u = clamp((t - T[i]) / w, 0, 1), u2 = u * u;
      return ((6 * u2 - 6 * u) * V[i] + (3 * u2 - 4 * u + 1) * w * M[i] + (-6 * u2 + 6 * u) * V[i + 1] + (3 * u2 - 2 * u) * w * M[i + 1]) / w;
    },
  };
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- pin shape
// USBC pin drawing: [height, radius] in inches. Above 13.5 in the head is rounded off to the 15 in top.
const STATIONS = [[0, 2.031], [0.75, 2.828], [2.25, 3.906], [3.375, 4.51], [4.5, 4.766], [5.875, 4.563], [7.25, 3.703], [8.625, 2.472], [9.375, 1.965], [10, 1.797], [10.875, 1.87], [11.75, 2.094], [12.625, 2.406], [13.5, 2.547]].map(([h, d]) => [h, d / 2]);
function pinRadius(h) {
  if (h >= 13.5) return 1.2735 * Math.sqrt(Math.max(0, 1 - ((h - 13.5) / 1.5) ** 2));
  let i = 0;
  while (i < STATIONS.length - 2 && h > STATIONS[i + 1][0]) i++;
  const slope = (j) => j === 0 ? (STATIONS[1][1] - STATIONS[0][1]) / (STATIONS[1][0] - STATIONS[0][0]) : j === STATIONS.length - 1 ? 0 : (STATIONS[j + 1][1] - STATIONS[j - 1][1]) / (STATIONS[j + 1][0] - STATIONS[j - 1][0]);
  const [h0, r0] = STATIONS[i], [h1, r1] = STATIONS[i + 1], w = h1 - h0, u = (h - h0) / w, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * r0 + (u3 - 2 * u2 + u) * w * slope(i) + (-2 * u3 + 3 * u2) * r1 + (u3 - u2) * w * slope(i + 1);
}
// Moments of inertia of that shape at uniform density, scaled to the real mass (the shape's own centre of mass comes out at 5.78 in).
const PIN_INERTIA = (() => {
  const n = 1500, dh = 15 / n;
  let vol = 0, axial = 0, cross = 0;
  for (let i = 0; i < n; i++) vol += Math.PI * pinRadius((i + 0.5) * dh) ** 2 * dh;
  const density = PIN_MASS / (vol * IN ** 3);
  for (let i = 0; i < n; i++) {
    const h = (i + 0.5) * dh * IN, r = pinRadius((i + 0.5) * dh) * IN, dm = density * Math.PI * r * r * dh * IN;
    axial += dm * r * r / 2; cross += dm * (r * r / 4 + (h - PIN_COM) ** 2);
  }
  return { axial, cross };
})();
// Collision shape: four convex pieces (belly, shoulder, neck, head), 16-sided.
const PIN_HULLS = [[0, 0.75, 2.25, 3.375, 4.5, 5.875, 7.25], [7.25, 10], [10, 11.75], [11.75, 12.625, 13.5, 14.25, 14.75, 15]].map((heights) => {
  const out = [];
  for (const h of heights) {
    const r = pinRadius(h) * IN;
    if (r < 1e-4) { out.push(0, h * IN, 0); continue; }
    for (let k = 0; k < 16; k++) out.push(r * Math.cos(k * Math.PI / 8), h * IN, r * Math.sin(k * Math.PI / 8));
  }
  return new Float32Array(out);
});
const PIN_PROFILE = [0.08, 0.3, 0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.2, 5.875, 6.6, 7.25, 7.9, 8.625, 9.375, 10, 10.875, 11.75, 12.625, 13.1, 13.5, 13.9, 14.25, 14.55, 14.8, 14.94, 15];
const pinSpot = (n) => ({ x: PIN_SPOTS[n - 1][0] * 6 * IN, z: -(LANE_LEN + PIN_SPOTS[n - 1][1] * PIN_ROW) });

// ---------------------------------------------------------------- the shot: trace -> motion over time
// How the ball sits as it leaves the hand: finger holes up and back, about a third of a turn away from the spin axis, so the rotation is easy to read.
const GRIP = (() => {
  const g = new THREE.Vector3(0, 0.75, 0.66).normalize(), up = new THREE.Vector3(0, 0.35, -1), side = new THREE.Vector3().crossVectors(g, up).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(g, new THREE.Vector3().crossVectors(side, g).normalize(), side));
})();
// How high the ball's centre is when it rests `e` metres past the lane edge: on the edge itself while it tips over, then in the
// rounded gutter or, beside the pin deck (`flat`), on the flat gutter floor.
function gutterRest(e, flat) {
  const edge = e < BALL_R ? Math.sqrt(BALL_R * BALL_R - e * e) : 0;
  if (flat) return Math.max(edge, BALL_R - FLAT_D);
  if (e < BALL_R * GUTTER_W / 2 / GUTTER_R) return edge;             // the ball touches the gutter itself only from here on
  return GUTTER_R - GUTTER_D - Math.sqrt((GUTTER_R - BALL_R) ** 2 - (GUTTER_W / 2 - e) ** 2);
}

// Returns everything both the view and the headless run need: where the ball is at time t,
// how it spins, and the state in which it is handed to the physics engine.
function buildShot(opts) {
  const sign = opts.hand === "left" ? -1 : 1;
  const boardX = (b) => sign * (20 - b) * BOARD;
  const onLane = (b) => b >= 0.5 && b <= 39.5;

  // 1. clean the trace: finite, sorted by ft, cut at the first point off the lane
  let pts = [];
  if (Array.isArray(opts.trace)) for (const p of opts.trace) {
    const ft = +(p?.[0]), b = +(p?.[1]);
    if (Number.isFinite(ft) && Number.isFinite(b) && ft >= 0 && ft <= 60.5) pts.push([ft, b]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  const kept = [];
  for (const p of pts) {
    if (kept.length && p[0] - kept[kept.length - 1][0] < 1e-3) continue;
    kept.push(p);
    if (!onLane(p[1])) break;
  }
  pts = kept;
  let synthetic = false;
  if (pts.length < 2) {                                   // no usable path: a straight ball down the aim board
    const b = clamp(num(opts.aim, 17.5), 1, 39);
    pts = [[0, b], [60, b]]; synthetic = true;
  }
  if (pts[0][0] > 0.01) {                                 // path starts late: run it back to the foul line
    const k = (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]);
    pts.unshift([0, clamp(pts[0][1] - k * pts[0][0], 1, 39)]);
  }
  let last = pts[pts.length - 1];
  if (onLane(last[1]) && last[0] < 59.9) {                // path stops early on the lane: carry on straight
    const prev = pts[pts.length - 2], k = (last[1] - prev[1]) / (last[0] - prev[0]);
    const at60 = last[1] + k * (60 - last[0]);
    if (onLane(at60)) pts.push([60, at60]);
    else { const edge = k < 0 ? 0.45 : 39.55; pts.push([last[0] + (edge - last[1]) / k, edge]); }
    last = pts[pts.length - 1];
  }
  const gutter = !onLane(last[1]), endFt = gutter ? GUTTER_END_FT : Math.min(HANDOFF_FT, last[0]);
  const vAvg = clamp(num(opts.speedKmh, 26), 6, 50) / 3.6;

  // 2. smooth curve through the points: x as a function of ft (cubic Hermite)
  const n = pts.length, F = new Float64Array(n), X = new Float64Array(n);
  for (let i = 0; i < n; i++) { F[i] = pts[i][0]; X[i] = boardX(pts[i][1]); }
  const path = curve(F, X), onTrace = path.at, traceSlope = path.slope;       // x in metres, and dx/dft in metres per foot
  // A gutter ball leaves that curve where its centre crosses the lane edge (`offFt`; no other ball ever gets there). From there it is carried into
  // the middle of the gutter over `dropFt` feet, starting in the direction it arrived (`lean`, metres per foot) and easing in: 0.3 s for a ball
  // that drifts off the edge, less for one that arrives steeply, and in any case done before it could be beside the 7 or 10 pin.
  let offFt = Infinity, side = 0, lean = 0, dropFt = 1;
  if (gutter) {
    side = Math.sign(X[n - 1]);
    let lo = F[n - 2], hi = F[n - 1];
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (side * onTrace(mid) < HALF) lo = mid; else hi = mid; }
    offFt = hi; lean = Math.max(0, side * traceSlope(hi));
    dropFt = Math.max(0.2, Math.min(0.3 * vAvg / FT, 1.5 * GUTTER_W / Math.max(lean, 1e-9), CORNER_FT - offFt));
    lean = Math.min(lean, 1.5 * GUTTER_W / dropFt);
  }
  const xAt = (ft) => {
    if (ft <= offFt) return onTrace(ft);
    const u = Math.min(1, (ft - offFt) / dropFt), u2 = u * u, u3 = u2 * u;
    return side * (HALF + GUTTER_W / 2 * (3 * u2 - 2 * u3) + lean * dropFt * (u3 - 2 * u2 + u));
  };
  const slopeAt = (ft) => {
    if (ft <= offFt) return traceSlope(ft);
    const u = (ft - offFt) / dropFt;
    return u < 1 ? side * (3 * GUTTER_W * u * (1 - u) / dropFt + lean * (3 * u * u - 4 * u + 1)) : 0;
  };

  // 3. distance along the curve, then time: the speed falls from the launch speed to the end speed
  //    as v1 + (v0 - v1)(1 - t/T)^p, with p chosen so the average is the speed the user entered
  const K = Math.max(8, Math.ceil(endFt * 4)), S = new Float64Array(K + 1);
  for (let i = 1, px = xAt(0); i <= K; i++) { const x = xAt(endFt * i / K); S[i] = S[i - 1] + Math.hypot(x - px, endFt / K * FT); px = x; }
  const v1 = clamp(num(opts.endSpeed, vAvg * 0.88), vAvg * 0.5, vAvg * 0.995);
  const p = clamp((vAvg * 1.05 - v1) / (vAvg - v1) - 1, 0.25, 6), v0 = v1 + (vAvg - v1) * (p + 1);
  const T = S[K] / vAvg;
  const at = (t, out = {}) => {
    const tau = clamp(t / T, 0, 1), s = v1 * T * tau + (v0 - v1) * T / (p + 1) * (1 - Math.pow(1 - tau, p + 1));
    let lo = 0, hi = K;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
    const ft = endFt * (lo + (S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0)) / K;
    const k = slopeAt(ft), len = Math.hypot(k, FT), speed = v1 + (v0 - v1) * Math.pow(1 - tau, p);
    out.ft = ft; out.x = xAt(ft); out.z = -ft * FT; out.dx = k / len; out.dz = -FT / len; out.speed = speed;
    return out;
  };

  // 4. spin. Sliding friction changes the spin in step with the velocity (w = w0 - R/k^2 n x (v - v0)),
  //    so the ball starts with the entered rev rate and axis rotation and ends up rolling.
  const w0 = clamp(num(opts.rpm, 300), 0, 900) * Math.PI / 30, axis = clamp(num(opts.axis, 45), 0, 90) * Math.PI / 180, c = BALL_R / (BALL_RG * BALL_RG);
  const a0 = at(0), v0x = a0.dx * a0.speed, v0z = a0.dz * a0.speed;
  const w0x = w0 * (Math.cos(axis) * a0.dz - sign * Math.sin(axis) * a0.dx), w0z = w0 * (-Math.cos(axis) * a0.dx - sign * Math.sin(axis) * a0.dz);
  const slip0x = v0x + BALL_R * w0z, slip0z = v0z - BALL_R * w0x, slip0 = Math.hypot(slip0x, slip0z);
  const N = Math.max(2, Math.ceil(T * 120)), spins = new Float32Array((N + 1) * 2), heights = new Float64Array(N + 1).fill(BALL_R), tmp = {};
  let lockAt = Infinity, offAt = Infinity, sink = 0;
  for (let i = 0; i <= N; i++) {
    const t = T * i / N, st = at(t, tmp), vx = st.dx * st.speed, vz = st.dz * st.speed;
    const wx = w0x - c * (vz - v0z), wz = w0z + c * (vx - v0x);            // spin carried by friction so far
    const sx = vx + BALL_R * wz, sz = vz - BALL_R * wx;                     // how fast the contact point still slides
    if (lockAt === Infinity && (Math.hypot(sx, sz) < 0.06 * slip0 + 0.05 || sx * slip0x + sz * slip0z <= 0)) lockAt = t;
    let roll = lockAt === Infinity ? 0 : smooth(lockAt - 0.12, lockAt + 0.06, t);
    if (st.ft > offFt) {
      // Off the lane the ball simply rolls. It rests on whatever is under it, and cannot drop faster than it would fall.
      offAt = Math.min(offAt, t); roll = Math.max(roll, smooth(offAt, offAt + 0.25, t));
      const dt = T / N, rest = gutterRest(Math.abs(st.x) - HALF, st.z < KICK_Z);
      sink -= 9.81 * dt;
      heights[i] = Math.max(rest, heights[i - 1] + sink * dt);
      sink = (heights[i] - heights[i - 1]) / dt;
    }
    spins[i * 2] = lerp(wx, vz / BALL_R, roll); spins[i * 2 + 1] = lerp(wz, -vx / BALL_R, roll);
  }
  const spinAt = (t, out) => {
    const f = clamp(t / T, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), u = f - i;
    return out.set(lerp(spins[i * 2], spins[i * 2 + 2], u), 0, lerp(spins[i * 2 + 1], spins[i * 2 + 3], u));
  };
  const heightAt = (t) => { const f = clamp(t / T, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)); return lerp(heights[i], heights[i + 1], f - i); };

  // 5. how far the ball has turned by each 1/60 s of the roll, starting from the grip it leaves the hand with. The engine is handed the last
  //    of these, so what the pins do depends neither on how the frames happened to fall nor on the pace the run is watched at. (It used
  //    to be added up frame by frame; this is the same sum at a steady 60 frames a second, so a shot ends as it did on such a screen.)
  const TICK = 1 / 60, turns = [GRIP.x, GRIP.y, GRIP.z, GRIP.w], turned = GRIP.clone(), dq = new THREE.Quaternion(), w = new THREE.Vector3();
  for (let t = 0; t < T;) {
    t += TICK;
    const turn = spinAt(Math.min(t, T), w).length() * TICK;
    if (turn > 1e-6) turned.premultiply(dq.setFromAxisAngle(w.normalize(), turn));
    turns.push(turned.x, turned.y, turned.z, turned.w);
  }
  const turnAt = (t, out) => {
    const f = clamp(t, 0, T) / TICK, i = Math.min(turns.length / 4 - 2, Math.floor(f));
    return out.fromArray(turns, i * 4).slerp(dq.fromArray(turns, i * 4 + 4), clamp(f - i, 0, 1));
  };

  // 6. pins to set, and the state at the handoff
  const pins = opts.standing == null ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [...new Set((Array.isArray(opts.standing) ? opts.standing : []).map(Number).filter((v) => Number.isInteger(v) && v >= 1 && v <= 10))].sort((a, b) => a - b);
  const endAngle = num(opts.endAngle, NaN);
  const release = () => {
    const st = at(T);
    spinAt(T, w);
    if (gutter) {                                          // past the end of the gutter, over the pit, rolling straight on
      return { x: st.x, y: heights[N], z: st.z, vx: 0, vy: sink, vz: -v1, wx: -v1 / BALL_R, wz: 0 };
    }
    let dx = st.dx, dz = st.dz;
    if (!synthetic && Number.isFinite(endAngle)) { const a = clamp(endAngle, -30, 30) * Math.PI / 180; dx = -sign * Math.sin(a); dz = -Math.cos(a); }
    return { x: st.x, z: st.z, vx: dx * v1, vz: dz * v1, wx: w.x, wz: w.z };
  };
  // `lay` is the board the ball is laid down on and `launch` how it sets off from there: what the approach has to deliver
  return { sign, boardX, xAt, slopeAt, at, turnAt, turn: { x: turned.x, y: turned.y, z: turned.z, w: turned.w }, heightAt, release, T, endFt, laneFt: Math.min(offFt, endFt), endSpeed: v1, gutter, synthetic, pins,
    lay: pts[0][1], launch: { x: a0.x, vx: v0x, vz: v0z } };
}

// ---------------------------------------------------------------- the approach: footsteps and the swing, up to the release
// Returns null when opts.approach is false. Otherwise: how long the approach takes (T), where each shoe print lies and when it is made, and
// where the ball is at any moment. The ball arrives at the start of the shot's path at the shot's own speed and in its direction, so nothing
// jumps when the roll takes over.
// opts.approach: steps (4 or 5), startFt (where the stance is, feet behind the foul line), footGap (boards from the inside edge of the sliding
// foot to the ball), drift (boards walked sideways, + toward higher boards). opts.stance is the board under that inside edge at the stance; when
// it is absent the stance is put where the walk ends footGap boards from the ball.
function buildApproach(opts, shot) {
  if (opts.approach === false) return null;
  const o = opts.approach && typeof opts.approach === "object" ? opts.approach : {};
  const count = +o.steps === 5 ? 5 : 4, plan = WALK[count], T = plan.release, sign = shot.sign, launch = shot.launch;
  const startZ = clamp(num(o.startFt, 15), 8, 17) * FT, stopZ = SHOE.toe + SHOE.stop;
  const gap = clamp(num(o.footGap, 7), 0, 15), drift = clamp(num(o.drift, 0), -15, 15);
  const stance = clamp(num(opts.stance, shot.lay + gap - drift), -8, 48);

  // the shoulder: how far along it is at any moment. It leaves the stance from rest and is still moving when the ball goes.
  const speed = -launch.vz, bodySpeed = Math.min(0.44 * startZ, 0.4 * speed);
  const along = curve([0, ...plan.land, T], [0, ...plan.body, 1], [0, ...plan.land.map(() => NaN), bodySpeed / startZ]);
  // the arm. With five steps the first is taken with the ball still held, and the swing belongs to the last four: pushed away on the first of
  // them, down and back on the second, at the top of the backswing on the third, and down again to be let go as the slide ends.
  const late = count - 4, held = late ? [0, plan.land[0]] : [0], from = held[late], still = held.map(() => 0), hold = (v) => held.map(() => v);
  const [k1, k2, k3, plant] = plan.land.slice(late), top = T - DOWNSWING;
  // The ball has to leave at the shot's own speed, so the faster the shot, the higher the backswing it comes down from: shoulder height at 28 km/h.
  const turnRate = (speed - bodySpeed) / ARM, peak = clamp(turnRate * DOWNSWING / 2.6, 25 * RAD, 100 * RAD), power = turnRate * DOWNSWING / peak;
  const swing = curve([...held, k1, k2, k3, top], [...hold(35 * RAD), 40 * RAD, -0.25 * peak, -0.94 * peak, -peak], [...still, NaN, NaN, NaN, 0]);
  const reach = curve([...held, k1, k2, T], [...hold(CARRY), 0.74, ARM, ARM], [...still, NaN, 0, 0]);
  const height = curve([...held, k1, k2, k3, plant, T], [...hold(1.4), 1.38, 1.27, 1.2, 1.04, ARM + BALL_R + LOFT], [...still, NaN, NaN, NaN, NaN, 0]);
  // Where the ball is `t` seconds after the first move: out.x, y, z, with the arm's angle (out.swing, forward of straight down) and the shoulder (out.bodyZ).
  const ball = (t, out = {}) => {
    t = clamp(t, 0, T);
    const done = along.at(t), a = t <= top ? swing.at(t) : -peak * (1 - Math.pow((t - top) / DOWNSWING, power)), r = reach.at(t);
    out.bodyZ = startZ * (1 - done); out.swing = a;
    out.z = out.bodyZ - r * Math.sin(a); out.y = height.at(t) - r * Math.cos(a);
    // sideways it is carried beside the bowler at first; from the top of the backswing on it moves in the plane of the launch
    out.x = lerp(shot.boardX(stance + drift * done - gap), launch.x + launch.vx / launch.vz * out.z, smoother((t - from) / (top - from)));
    return out;
  };
  // shoe prints: the stance (both feet), then one for each step. The feet walk a straight line from the stance board to stance + drift, and
  // the last step is always the sliding foot, the one opposite the ball, so four steps start on the ball's side and five on the other.
  const lineX = (f) => shot.boardX(stance + drift * f);                                  // the inside edge of the sliding foot, f of the way along the walk
  const shoe = (f, sliding, at) => ({ sliding, at, x: lineX(f) + sign * (sliding ? -SHOE.half : SHOE.apart - SHOE.half), z: startZ - f * (startZ - stopZ) });
  const prints = [shoe(0, true, -1), shoe(0, false, -1), ...plan.feet.map((f, k) => shoe(f, (count - 1 - k) % 2 === 0, plan.land[k]))];
  // `stop` is where the slide ends, and `bar` the line drawn from the sliding foot's inside edge to the ball's line: the gap between foot and ball
  return { T, count, prints, plant, stop: shoe(1, true, T), bar: { x0: lineX(1), x1: launch.x, z: stopZ - 0.05 }, ball, heelZ: startZ + SHOE.heel, startZ };
}

// ---------------------------------------------------------------- physics
// Chosen with tools/scan.mjs and tools/tune.mjs: the hit board scanned in 0.05-board steps at 2, 4 and 6 degrees against the USBC
// pin-carry table in the app's physics.js, and flat hits on the nose of the head pin checked for what they leave.
// Pin on pin: friction 0.22, bounce 0.4. Ball on pin: friction 0.1, bounce about 0.58. Pin on deck: friction about 0.29, bounce 0.3.
const TUNE = { pinFriction: 0.22, pinBounce: 0.4, ballFriction: 0.1, ballBounce: 0.75, floorGrip: 1.3, floorBounce: 0.3, wallBounce: 0.45, pitBounce: 0.04, pinLinDamp: 0.05, pinAngDamp: 0.8, iterations: 8 };

let rapierReady = null;
function ready() {
  return rapierReady ??= (async () => {
    // Rapier's own loader calls its WASM glue the old way and the glue warns about it on every page; hide that one line.
    const warn = console.warn;
    console.warn = (...a) => { if (!String(a[0]).includes("deprecated parameters for the initialization function")) warn.apply(console, a); };
    try { await RAPIER.init(); } finally { console.warn = warn; }
    // One throwaway pocket hit, so the browser has the engine's collision code compiled before the first real ball arrives.
    // Without it the first impact costs two to three times the script time of a replay, right when the pins fly.
    const warm = new Sim({ pins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    warm.launch({ x: 2.5 * BOARD, z: -(LANE_LEN - 0.25), vx: -0.6, vz: -7, wx: -7 / BALL_R, wz: 0 });
    for (let i = 0; i < 90; i++) warm.step();
    warm.free();
  })();
}

class Sim {
  constructor({ pins: setPins, gutter }, tune = TUNE) {
    const R = RAPIER, world = this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = STEP;
    world.numSolverIterations = tune.iterations;
    // Fixed surfaces multiply the friction of whatever touches them and cap its bounce.
    const slab = (xa, xb, y0, y1, z0, z1, grip, bounce) => world.createCollider(R.ColliderDesc.cuboid(Math.abs(xb - xa) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
      .setTranslation((xa + xb) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      .setFriction(grip).setFrictionCombineRule(R.CoefficientCombineRule.Multiply).setRestitution(bounce).setRestitutionCombineRule(R.CoefficientCombineRule.Min));
    // A sloping face from (xa, ya) to (xb, yb) in cross-section. Two of them make a V-shaped channel that keeps a ball centred the way a rounded gutter does.
    // Only the ball feels them (collision groups); pins lie on the gutter floors underneath.
    const BALL = 1, GUIDE = 2, PIN = 4, groups = (member, meets) => ((member << 16) | meets) >>> 0;
    const ramp = (xa, ya, xb, yb, z0, z1) => {
      const len = Math.hypot(xb - xa, yb - ya), turn = Math.atan2(yb - ya, xb - xa), thick = 0.08;
      let nx = -Math.sin(turn), ny = Math.cos(turn);
      if (ny < 0) { nx = -nx; ny = -ny; }
      world.createCollider(R.ColliderDesc.cuboid(len / 2, thick / 2, (z1 - z0) / 2).setTranslation((xa + xb) / 2 - nx * thick / 2, (ya + yb) / 2 - ny * thick / 2, (z0 + z1) / 2)
        .setRotation({ x: 0, y: 0, z: Math.sin(turn / 2), w: Math.cos(turn / 2) }).setCollisionGroups(groups(GUIDE, BALL))
        .setFriction(1).setFrictionCombineRule(R.CoefficientCombineRule.Multiply).setRestitution(0.2).setRestitutionCombineRule(R.CoefficientCombineRule.Min));
    };
    slab(-HALF, HALF, -0.5, 0, -DECK_END, APPROACH, tune.floorGrip, tune.floorBounce);                 // lane and pin deck
    for (const s of [-1, 1]) {
      // gutters: the slopes are chosen so a ball rests exactly as deep as in the drawn gutter (27.7 deg) and on the flat gutter floor (55.5 deg).
      // Only the stretch beside the pin deck is ever rolled on, by a ball that has come off the deck: a gutter ball is moved by hand until it is over
      // the pit. The long stretch stays although nothing can reach it now, because the engine's results depend slightly on which colliders exist:
      // without it a few of the bench shots end differently (17 strikes in 40 became 15 in one case) and the measured rates no longer reproduce.
      for (const [z0, z1, slope] of [[KICK_Z, 0, 27.7], [-DECK_END, KICK_Z, 55.5]]) {
        const mid = s * (HALF + GUTTER_W / 2), deep = GUTTER_W / 2 * Math.tan(slope * Math.PI / 180);
        ramp(s * HALF, 0, mid, -deep, z0, z1); ramp(mid, -deep, s * WALL_X, 0, z0, z1);
      }
      slab(s * HALF, s * WALL_X, -0.5, -GUTTER_D, KICK_Z, 0, 1, 0.2);                                    // gutter floor
      slab(s * HALF, s * WALL_X, -0.5, -FLAT_D, -DECK_END, KICK_Z, 1, 0.2);                              // flat gutter floor beside the deck
      slab(s * WALL_X, s * (WALL_X + 3), -0.5, CAP_H, KICK_Z, APPROACH, 1, 0.3);                          // capping and what lies beyond
      slab(s * WALL_X, s * (WALL_X + 0.3), -0.5, 1.6, PIT_Z - 0.3, KICK_Z, 1, tune.wallBounce);           // kickback
    }
    slab(-WALL_X, WALL_X, -0.6, -PIT_DEPTH, PIT_Z, -DECK_END, 3, tune.pitBounce);                        // pit
    slab(-WALL_X - 0.3, WALL_X + 0.3, -0.6, 1.6, PIT_Z - 0.3, PIT_Z, 3, tune.pitBounce);                  // cushion behind the pit
    slab(-WALL_X, WALL_X, BAY_H, BAY_H + 0.3, PIT_Z, MASK_Z, 1, 0.2);                                    // underside of the pinsetter

    const unit = { x: 0, y: 0, z: 0, w: 1 };
    this.pins = setPins.map((n) => {
      const at = pinSpot(n);
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, 0, at.z).setLinearDamping(tune.pinLinDamp).setAngularDamping(tune.pinAngDamp)
        .setAdditionalMassProperties(PIN_MASS, { x: 0, y: PIN_COM, z: 0 }, { x: PIN_INERTIA.cross, y: PIN_INERTIA.axial, z: PIN_INERTIA.cross }, unit).setSleeping(true));
      for (const hull of PIN_HULLS) world.createCollider(R.ColliderDesc.convexHull(hull).setDensity(0).setCollisionGroups(groups(PIN, 0xffff & ~GUIDE)).setFriction(tune.pinFriction).setRestitution(tune.pinBounce), body);
      return { n, body };
    });
    const spin = BALL_MASS * BALL_RG * BALL_RG;
    this.ball = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, BALL_R, 0).setCcdEnabled(true).setAngularDamping(0.02)
      .setAdditionalMassProperties(BALL_MASS, { x: 0, y: 0, z: 0 }, { x: spin, y: spin, z: spin }, unit));
    // ball against pin uses the ball's own (lower) friction; against the lane it is still multiplied by the floor's grip.
    // A gutter ball meets everything but the pins: whatever becomes of it, it cannot touch one.
    world.createCollider(R.ColliderDesc.ball(BALL_R).setDensity(0).setCollisionGroups(groups(BALL, gutter ? 0xffff & ~PIN : 0xffff)).setFriction(tune.ballFriction).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(tune.ballBounce), this.ball);
    this.t = 0; this.impact = -1; this.quiet = 0; this.tick = 0; this.result = null;
  }
  // The ball stops being moved by hand and becomes a free 15 lb body.
  launch(s, q = { x: 0, y: 0, z: 0, w: 1 }) {
    const b = this.ball;
    b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.setTranslation({ x: s.x, y: s.y ?? BALL_R, z: s.z }, true); b.setRotation(q, true);
    b.setLinvel({ x: s.vx, y: s.vy ?? 0, z: s.vz }, true); b.setAngvel({ x: s.wx, y: 0, z: s.wz }, true);
    this.t = 0;
  }
  // One fixed step. Returns the result the first time the pins have settled (or the time limit passes), otherwise null.
  step() {
    this.world.step();
    this.t += STEP;
    if (this.impact < 0) for (const p of this.pins) if (!p.body.isSleeping()) { this.impact = this.t; break; }
    if (this.result || ++this.tick % 12) return null;
    const bp = this.ball.translation(), bv = this.ball.linvel();
    const ballDone = bp.z < -DECK_END || Math.hypot(bv.x, bv.y, bv.z) < 0.05;
    let pinsQuiet = true;
    for (const p of this.pins) {
      if (p.body.isSleeping()) continue;
      const v = p.body.linvel(), w = p.body.angvel();
      if (Math.hypot(v.x, v.y, v.z) > 0.04 || Math.hypot(w.x, w.y, w.z) > 0.5) { pinsQuiet = false; break; }
    }
    this.quiet = pinsQuiet && ballDone ? this.quiet + 12 * STEP : 0;
    const since = this.impact < 0 ? -1 : this.t - this.impact;
    if ((this.quiet >= 0.3 && (since < 0 || since > 0.5)) || since >= 5 || this.t >= 9) { this.result = this.score(); return this.result; }
    return null;
  }
  // A pin is down when it leans more than 45 degrees or its centre of mass has left the deck.
  score() {
    const fallen = [], standing = [];
    for (const p of this.pins) {
      const t = p.body.translation(), q = p.body.rotation();
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z), cx = t.x + 2 * (q.x * q.y - q.w * q.z) * PIN_COM, cz = t.z + 2 * (q.y * q.z + q.w * q.x) * PIN_COM;
      (upY < Math.SQRT1_2 || Math.abs(cx) > HALF || cz < -DECK_END || t.y < -0.03 ? fallen : standing).push(p.n);
    }
    return { fallen, standing, strike: this.pins.length === 10 && fallen.length === 10 };
  }
  get asleep() {
    const v = this.ball.linvel();
    if (!this.ball.isSleeping() && Math.hypot(v.x, v.y, v.z) > 0.03) return false;
    return this.pins.every((p) => p.body.isSleeping());
  }
  free() { this.world.free(); this.world = null; }
}

// Runs one shot with no drawing at all and returns { fallen, standing, strike, touched }: the first three as onResult gets them,
// `touched` true if any pin was so much as nudged. Same path and same physics as the view.
// For the bench tools: `tune` overrides physics settings; `watch(seconds, position)` follows the ball every 1/240 s, the seconds
// counted from the moment the engine takes the ball (so they are negative while it is still being moved along its path).
export async function simulate(opts = {}, { tune, watch } = {}) {
  await ready();
  const shot = buildShot(opts), sim = new Sim(shot, { ...TUNE, ...tune });
  if (watch) for (let t = 0, st = {}; t < shot.T; t += STEP) { shot.at(t, st); watch(t - shot.T, { x: st.x, y: shot.heightAt(t), z: st.z }); }
  sim.launch(shot.release());
  let result = null;
  for (let i = 0; i < 12 / STEP && !result; i++) {
    result = sim.step();
    if (watch) watch(sim.t, sim.ball.translation());
  }
  result ??= sim.score();
  const touched = sim.impact >= 0;
  sim.free();
  return { ...result, touched };
}

// ---------------------------------------------------------------- textures
function sheet(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

// Maple boards: 39 boards across, 12 ft long, repeats. Seams between boards are drawn in the shader so they stay crisp.
function woodSheet(rand) {
  const W = 512, H = 1024, c = sheet(W, H), g = c.getContext("2d"), bw = W / 39;
  const base = new THREE.Color(LANE.wood).getHSL({}, THREE.SRGBColorSpace);
  const tone = () => `hsl(${(base.h * 360 + (rand() - 0.5) * 7).toFixed(1)}, ${(base.s * 100 + (rand() - 0.5) * 10).toFixed(1)}%, ${(base.l * 100 + (rand() - 0.5) * 9).toFixed(1)}%)`;
  const grain = (dark, a) => dark ? `hsla(${(base.h * 360 - 8).toFixed(1)}, ${(base.s * 100 + 16).toFixed(1)}%, ${(base.l * 36).toFixed(1)}%, ${a})` : `hsla(${(base.h * 360).toFixed(1)}, 100%, 90%, ${a})`;
  for (let i = 0; i < 39; i++) {
    const cuts = rand() < 0.6 ? [rand()] : [rand() * 0.5, 0.5 + rand() * 0.5], first = tone();
    g.fillStyle = first; g.fillRect(i * bw - 0.5, 0, bw + 1, H);                      // the piece that wraps round the ends
    for (let k = 0; k + 1 < cuts.length; k++) { g.fillStyle = tone(); g.fillRect(i * bw - 0.5, cuts[k] * H, bw + 1, (cuts[k + 1] - cuts[k]) * H); }
    g.fillStyle = grain(true, 0.34);
    for (const y of cuts) g.fillRect(i * bw, y * H, bw, 1.4);                         // end joints
  }
  for (let k = 0; k < 1700; k++) {                                                   // grain running down the lane
    const x = rand() * W, w = 0.5 + rand() * 1.3, dark = rand() < 0.62, a = 0.025 + rand() * 0.06;
    g.fillStyle = grain(dark, dark ? a : a * 0.8);
    if (rand() < 0.45) g.fillRect(x, 0, w, H);
    else { const y = rand() * H, len = H * (0.15 + rand() * 0.5); g.fillRect(x, y, w, len); g.fillRect(x, y - H, w, len); }
  }
  for (let k = 0; k < 26; k++) {                                                     // broad soft figure
    const x = rand() * W, y = rand() * H, rx = 10 + rand() * 26, ry = 120 + rand() * 260, a = 0.05 + rand() * 0.06, dark = rand() < 0.5;
    for (const oy of [-H, 0, H]) {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, grain(dark, a)); grad.addColorStop(1, grain(dark, 0));
      g.save(); g.translate(x, y + oy); g.scale(rx, ry); g.fillStyle = grad; g.fillRect(-1, -1, 2, 2); g.restore();
    }
  }
  return c;
}

// White pin with the two red neck stripes and a grey base ring; v runs up the pin.
function pinSheet() {
  const H = 256, c = sheet(8, H), g = c.getContext("2d"), y = (inch) => (1 - inch / 15) * H;
  g.fillStyle = LANE.pin; g.fillRect(0, 0, 8, H);
  g.fillStyle = LANE.band;
  for (const [a, b] of [[9.3, 9.8], [10.2, 10.7]]) g.fillRect(0, y(b), 8, y(a) - y(b));
  g.fillStyle = LANE.ring; g.fillRect(0, y(0.3), 8, H - y(0.3));
  return c;
}

// Two-tone reactive-resin swirl (domain-warped noise on the sphere, so no seam), finger holes and two markings.
function ballSheet(rand) {
  const w = 256, h = 128, small = sheet(w, h), g = small.getContext("2d"), img = g.createImageData(w, h), perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const cell = (x, y, z) => perm[perm[perm[x & 255] + (y & 255)] + (z & 255)] / 255;
  const noise = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), s = zf * zf * (3 - 2 * zf);
    const x00 = lerp(cell(xi, yi, zi), cell(xi + 1, yi, zi), u), x10 = lerp(cell(xi, yi + 1, zi), cell(xi + 1, yi + 1, zi), u);
    const x01 = lerp(cell(xi, yi, zi + 1), cell(xi + 1, yi, zi + 1), u), x11 = lerp(cell(xi, yi + 1, zi + 1), cell(xi + 1, yi + 1, zi + 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), s);
  };
  const fbm = (x, y, z, oct) => { let sum = 0, amp = 0.5, f = 1, norm = 0; for (let o = 0; o < oct; o++) { sum += amp * noise(x * f, y * f, z * f); norm += amp; amp *= 0.5; f *= 2.03; } return sum / norm; };
  const deep = new THREE.Color(LANE.ballDeep), mid = new THREE.Color(LANE.ballMid), vein = new THREE.Color(LANE.ballVein), col = new THREE.Color();
  for (let py = 0; py < h; py++) {
    const lat = (0.5 - (py + 0.5) / h) * Math.PI, y = Math.sin(lat), cr = Math.cos(lat);
    for (let px = 0; px < w; px++) {
      const lon = (px + 0.5) / w * Math.PI * 2, x = -Math.cos(lon) * cr, z = Math.sin(lon) * cr;
      const qx = fbm(x * 1.6 + 3.1, y * 1.6 + 1.3, z * 1.6 + 7.7, 2), qy = fbm(x * 1.6 + 9.2, y * 1.6 + 4.8, z * 1.6 + 2.5, 2), qz = fbm(x * 1.6 + 5.4, y * 1.6 + 8.1, z * 1.6 + 0.6, 2);
      const v = fbm(x * 1.25 + 2.6 * qx, y * 1.25 + 2.6 * qy, z * 1.25 + 2.6 * qz, 3);
      col.copy(deep).lerp(mid, smooth(0.44, 0.58, v)).lerp(vein, 0.3 * Math.exp(-(((v - 0.51) / 0.02) ** 2))).convertLinearToSRGB();
      const i = (py * w + px) * 4;
      img.data[i] = Math.round(col.r * 255); img.data[i + 1] = Math.round(col.g * 255); img.data[i + 2] = Math.round(col.b * 255); img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const W = 512, H = 256, c = sheet(W, H), o = c.getContext("2d"), inch = W / (2 * Math.PI) / 4.25;   // pixels per inch of ball surface at the equator
  o.imageSmoothingQuality = "high"; o.drawImage(small, 0, 0, W, H);
  const hole = (dx, dy, d) => {                                                     // inches from the grip centre, which is the middle of the sheet
    const cx = W / 2 + dx * inch, cy = H / 2 - dy * inch, r = d / 2 * inch, wide = 1 / Math.cos(dy / 4.25);
    const grad = o.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r);
    grad.addColorStop(0, LANE.hole); grad.addColorStop(1, LANE.inlay);
    o.fillStyle = grad; o.beginPath(); o.ellipse(cx, cy, r * wide, r, 0, 0, Math.PI * 2); o.fill();
    o.globalAlpha = 0.22; o.strokeStyle = LANE.pin; o.lineWidth = 1; o.beginPath(); o.ellipse(cx, cy, r * wide, r, 0, Math.PI * 0.1, Math.PI * 0.9); o.stroke(); o.globalAlpha = 1;
  };
  hole(-0.62, 2.1, 0.95); hole(0.62, 2.1, 0.95); hole(0, -2.3, 1.2);
  o.fillStyle = LANE.pin; o.beginPath(); o.arc(W / 2 + 4.1 * inch, H / 2 - 0.7 * inch, 0.32 * inch, 0, Math.PI * 2); o.fill();            // pin dot
  o.globalAlpha = 0.6; o.strokeStyle = LANE.pin; o.lineWidth = 1.6; o.beginPath(); o.arc(W / 4, H / 2, 0.8 * inch, 0, Math.PI * 2); o.stroke();  // logo ring on the far side
  return c;
}

function blobSheet() {
  const c = sheet(64, 64), g = c.getContext("2d"), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(0,0,0,0.62)"); grad.addColorStop(0.45, "rgba(0,0,0,0.34)"); grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return c;
}

// ---------------------------------------------------------------- shader patches
// Fog here is sideways distance from our lane, so the neighbouring lanes fade into the hall colour.
const FOG_VERT = `#ifdef USE_FOG
  vec4 v3dWorld = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    v3dWorld = instanceMatrix * v3dWorld;
  #endif
  vFogDepth = ( modelMatrix * v3dWorld ).x;
#endif`;
const FOG_FRAG = `#ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, abs( vFogDepth ) ) );
#endif`;
// Board seams, and a glossier oiled stretch from the foul line to the end of the pattern.
const SEAM = `{
  float v3dBoard = vMapUv.x * 39.0;
  float v3dGap = 0.5 - abs( fract( v3dBoard ) - 0.5 );
  float v3dPx = max( fwidth( v3dBoard ), 1e-5 );
  float v3dLine = clamp( ( uV3dSeam.x + 0.5 * v3dPx - v3dGap ) / v3dPx, 0.0, 1.0 ) * min( 1.0, 2.0 * uV3dSeam.x / v3dPx + 0.12 );
  diffuseColor.rgb *= 1.0 - uV3dSeam.y * v3dLine;
}`;
const OIL = `{
  float v3dFt = vMapUv.y * uV3dOil.z;
  float v3dWet = step( 0.0, v3dFt ) * ( 1.0 - smoothstep( uV3dOil.y - 5.0, uV3dOil.y + 1.0, v3dFt ) );
  roughnessFactor = mix( roughnessFactor, uV3dOil.x, v3dWet );
}`;
// Mirror images under the lane fade out with depth, so the finish reads as glossy rather than as a mirror.
const MIRROR_VERT = `{
  vec4 v3dUnder = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    v3dUnder = instanceMatrix * v3dUnder;
  #endif
  vV3dY = ( modelMatrix * v3dUnder ).y;
}`;
const MIRROR_FRAG = `gl_FragColor.rgb = mix( uV3dUnder, gl_FragColor.rgb, clamp( exp( vV3dY * uV3dFade ), 0.0, 1.0 ) );`;

function patch(material, { wood = null, fog = true, mirror = null } = {}) {
  material.fog = fog;            // without the sideways version the stock fog goes by depth and blacks out everything past a few metres
  material.onBeforeCompile = (shader) => {
    if (fog) {
      shader.vertexShader = shader.vertexShader.replace("#include <fog_vertex>", FOG_VERT);
      shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", FOG_FRAG);
    }
    if (wood) {
      Object.assign(shader.uniforms, wood);
      shader.fragmentShader = "uniform vec2 uV3dSeam;\nuniform vec3 uV3dOil;\n" + shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n" + SEAM).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + OIL);
    }
    if (mirror) {
      Object.assign(shader.uniforms, mirror);
      shader.vertexShader = "varying float vV3dY;\n" + shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + MIRROR_VERT);
      shader.fragmentShader = "varying float vV3dY;\nuniform vec3 uV3dUnder;\nuniform float uV3dFade;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n" + MIRROR_FRAG);
    }
  };
  material.customProgramCacheKey = () => `v3d-${fog ? 1 : 0}${wood ? 1 : 0}${mirror ? 1 : 0}`;
  return material;
}

// ---------------------------------------------------------------- static geometry
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), TOWARD = V(0, 0, 1), _e1 = V(0, 0, 0), _e2 = V(0, 0, 0), _n = V(0, 0, 0);

// Collects flat-shaded triangles with colours; uv is laid out in world space so every wood surface lines up board for board.
class Bag {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  tri(a, b, c, ca, cb, cc, face, normals) {
    _n.crossVectors(_e1.subVectors(b, a), _e2.subVectors(c, a)).normalize();
    if (_n.dot(face) < 0) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; if (normals) normals = [normals[0], normals[2], normals[1]]; _n.negate(); }
    [[a, ca], [b, cb], [c, cc]].forEach(([p, k], i) => {
      const nn = normals ? normals[i] : _n;
      this.pos.push(p.x, p.y, p.z); this.nor.push(nn.x, nn.y, nn.z); this.uv.push(p.x / LANE_W + 0.5, -p.z / (TILE_FT * FT)); this.col.push(k.r, k.g, k.b);
    });
  }
  quad(a, b, c, d, col, face, cols, normals) {
    const k = cols || [col, col, col, col];
    this.tri(a, b, c, k[0], k[1], k[2], face, normals && [normals[0], normals[1], normals[2]]);
    this.tri(a, c, d, k[0], k[2], k[3], face, normals && [normals[0], normals[2], normals[3]]);
  }
  flat(x0, x1, z0, z1, y, col) { this.quad(V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1), col, UP); }
  disc(x, z, r, y, col, sides = 12) { for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2; this.tri(V(x, y, z), V(x + r * Math.cos(a), y, z + r * Math.sin(a)), V(x + r * Math.cos(b), y, z + r * Math.sin(b)), col, col, col, UP); } }
  get empty() { return this.pos.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

// `cut` holds the walls on the bowler's hand side of our pin deck and `side` the neighbouring lanes; both are hidden for the side-on view.
function buildHall(t, sign) {
  const wood = new Bag(), dark = new Bag(), marks = new Bag(), glow = new Bag(), cut = new Bag(), mask = new Bag(), white = new THREE.Color(1, 1, 1);
  const side = { wood: new Bag(), dark: new Bag(), marks: new Bag() };
  // hallGain darkens the lit surfaces so that, once the lights are on them, they come out near the app's own colours
  const c = Object.fromEntries(["gutter", "groove", "cap", "wall", "kick", "pit", "curtain"].map((k) => [k, new THREE.Color(t[k]).multiplyScalar(t.hallGain)]));
  const inlay = new THREE.Color(LANE.inlay), spot = new THREE.Color(LANE.wood).multiplyScalar(0.7);
  const arcHalf = Math.asin(GUTTER_W / 2 / GUTTER_R), SEG = 10;

  wood.flat(-HALL_X, HALL_X, 0, FLOOR_Z, 0, white);                                                    // one approach floor for every lane
  for (let k = -SIDE_LANES; k <= SIDE_LANES; k++) {
    const x0 = k * PITCH, channel = k ? side.dark : dark, inlays = k ? side.marks : marks;
    if (k) side.wood.flat(x0 - HALF, x0 + HALF, -DECK_END, 0, 0, white);                                 // our own lane top is a separate see-through mesh
    for (const s of [-1, 1]) {
      const mid = x0 + s * (HALF + GUTTER_W / 2);
      for (let i = 0; i < SEG; i++) {                                                                   // rounded gutter from the foul line to the kickbacks
        const a0 = -arcHalf + 2 * arcHalf * i / SEG, a1 = -arcHalf + 2 * arcHalf * (i + 1) / SEG;
        const p = (a, z) => V(mid + GUTTER_R * Math.sin(a), GUTTER_R - GUTTER_D - GUTTER_R * Math.cos(a), z), nrm = (a) => V(-Math.sin(a), Math.cos(a), 0);
        const shade = (a) => c.groove.clone().lerp(c.gutter, Math.abs(a) / arcHalf);
        channel.quad(p(a0, 0), p(a1, 0), p(a1, KICK_Z), p(a0, KICK_Z), null, UP, [shade(a0), shade(a1), shade(a1), shade(a0)], [nrm(a0), nrm(a1), nrm(a1), nrm(a0)]);
      }
      const xi = x0 + s * HALF, xo = x0 + s * WALL_X, facing = V(-s, 0, 0);
      channel.flat(Math.min(xi, xo), Math.max(xi, xo), -DECK_END, KICK_Z, -FLAT_D, c.groove);            // flat gutter beside the deck
      // side of the deck. On our own lane it runs the whole length and deep, so nothing drawn under the see-through lane top shows from the side
      if (k) channel.quad(V(xi, 0, KICK_Z), V(xi, 0, -DECK_END), V(xi, -FLAT_D, -DECK_END), V(xi, -FLAT_D, KICK_Z), c.gutter, V(s, 0, 0));
      else dark.quad(V(xi, 0, 0), V(xi, 0, -DECK_END), V(xi, -1.7, -DECK_END), V(xi, -1.7, 0), c.gutter, V(s, 0, 0));
      (k === 0 && s === sign ? cut : channel).quad(V(xo, -PIT_DEPTH, KICK_Z), V(xo, -PIT_DEPTH, PIT_Z), V(xo, BAY_H, PIT_Z), V(xo, BAY_H, KICK_Z), c.kick, facing);   // kickback, seen from inside only
      channel.quad(V(xo, 0, 0), V(xo, 0, KICK_Z), V(xo, CAP_H, KICK_Z), V(xo, CAP_H, 0), c.cap, facing);                             // edge of the capping
      const xn = x0 + s * (PITCH - WALL_X), lo = Math.min(xo, xn), hi = Math.max(xo, xn);
      if (s > 0 || k === -SIDE_LANES) {                                                                 // the strip between two lanes, once per gap
        dark.flat(lo, hi, KICK_Z, 0, CAP_H, c.cap);
        dark.quad(V(lo, 0, 0), V(hi, 0, 0), V(hi, CAP_H, 0), V(lo, CAP_H, 0), c.cap, TOWARD);
        const block = s > 0 && k === (sign > 0 ? 0 : -1) ? cut : dark;                                   // the wall between two pin decks: front and top
        block.quad(V(lo, CAP_H, KICK_Z), V(hi, CAP_H, KICK_Z), V(hi, BAY_H, KICK_Z), V(lo, BAY_H, KICK_Z), c.wall, TOWARD);
        block.flat(lo, hi, MASK_Z, KICK_Z, BAY_H, c.wall);
      }
    }
    if (!k) dark.quad(V(-HALF, 0, -DECK_END), V(HALF, 0, -DECK_END), V(HALF, -1.7, -DECK_END), V(-HALF, -1.7, -DECK_END), c.gutter, V(0, 0, -1));   // back of the deck
    channel.flat(x0 - WALL_X, x0 + WALL_X, PIT_Z, -DECK_END, -PIT_DEPTH, c.pit);                         // pit
    channel.quad(V(x0 - WALL_X, -PIT_DEPTH, PIT_Z), V(x0 + WALL_X, -PIT_DEPTH, PIT_Z), V(x0 + WALL_X, BAY_H, PIT_Z), V(x0 - WALL_X, BAY_H, PIT_Z), c.curtain, TOWARD);
    channel.quad(V(x0 - WALL_X, BAY_H, MASK_Z), V(x0 + WALL_X, BAY_H, MASK_Z), V(x0 + WALL_X, BAY_H, PIT_Z), V(x0 - WALL_X, BAY_H, PIT_Z), c.curtain, V(0, -1, 0));

    // inlays: foul line, approach dots, lane dots, arrows, pin spots
    inlays.flat(x0 - WALL_X, x0 + WALL_X, 0, 0.022, 0.0006, inlay);
    for (let b = 5; b <= 35; b += 5) {
      const x = x0 + (20 - b) * BOARD, zc = -15 * FT;
      for (const z of [0.13, 12 * FT, 15 * FT]) inlays.disc(x, z, 0.4 * IN, 0.0006, inlay);
      inlays.tri(V(x, 0.0006, zc - 3.2 * IN), V(x - 0.62 * IN, 0.0006, zc + 3.2 * IN), V(x + 0.62 * IN, 0.0006, zc + 3.2 * IN), inlay, inlay, inlay, UP);
    }
    for (const b of [3, 5, 8, 11, 14, 26, 29, 32, 35, 37]) inlays.disc(x0 + (20 - b) * BOARD, -7 * FT, 0.38 * IN, 0.0006, inlay);
    for (let n = 1; n <= 10; n++) { const at = pinSpot(n); inlays.disc(x0 + at.x, at.z, 1.125 * IN, 0.0006, spot, 16); }
  }
  // masking unit across the hall: the app's surface colour at the bottom edge, fading up into the hall, with a light strip under it
  const hallColor = new THREE.Color(t.bg), face = hallColor.clone().lerp(new THREE.Color(t.mask), 0.6), soft = hallColor.clone().lerp(face, 0.3), lit = BAY_H + 0.5;
  mask.quad(V(-HALL_X, BAY_H, MASK_Z), V(HALL_X, BAY_H, MASK_Z), V(HALL_X, lit, MASK_Z), V(-HALL_X, lit, MASK_Z), null, TOWARD, [face, face, soft, soft]);
  mask.quad(V(-HALL_X, lit, MASK_Z), V(HALL_X, lit, MASK_Z), V(HALL_X, MASK_TOP, MASK_Z), V(-HALL_X, MASK_TOP, MASK_Z), null, TOWARD, [soft, soft, hallColor, hallColor]);
  mask.quad(V(-HALL_X, BAY_H, MASK_Z), V(HALL_X, BAY_H, MASK_Z), V(HALL_X, BAY_H, MASK_Z - 0.14), V(-HALL_X, BAY_H, MASK_Z - 0.14), face, V(0, -1, 0));
  glow.quad(V(-HALL_X, BAY_H, MASK_Z + 0.003), V(HALL_X, BAY_H, MASK_Z + 0.003), V(HALL_X, BAY_H + 0.022, MASK_Z + 0.003), V(-HALL_X, BAY_H + 0.022, MASK_Z + 0.003), white, TOWARD);
  return { wood: wood.build(), dark: dark.build(), marks: marks.build(), glow: glow.build(), cut: cut.build(), mask: mask.build(), sideWood: side.wood.build(), sideDark: side.dark.build(), sideMarks: side.marks.build() };
}

function pinGeometry(detail) {
  const heights = detail > 16 ? PIN_PROFILE : PIN_PROFILE.filter((_, i) => i % 2 === 0 || i === PIN_PROFILE.length - 1);
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(pinRadius(0) * 0.9 * IN, 0), ...heights.map((h) => new THREE.Vector2(Math.max(0, pinRadius(h)) * IN, h * IN))];
  const g = new THREE.LatheGeometry(pts, detail), uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / PIN_H);
  return g;
}

// A shoe print: forefoot and heel, toes pointing down the lane.
function footGeometry(sign) {
  const fore = new THREE.Shape();
  fore.moveTo(-0.034, -0.025); fore.bezierCurveTo(-0.052, 0.04, -0.05, 0.125, -0.012, 0.142); fore.bezierCurveTo(0.03, 0.158, 0.054, 0.105, 0.046, 0.045); fore.bezierCurveTo(0.041, 0.008, 0.035, -0.012, 0.032, -0.025); fore.closePath();
  const heel = new THREE.Shape();
  heel.absellipse(0, -0.082, 0.031, 0.04, 0, Math.PI * 2);
  const g = new THREE.ShapeGeometry([fore, heel], 10);
  g.scale(sign, 1, 1); g.rotateX(-Math.PI / 2);
  if (sign < 0) g.index.array.reverse();
  return g;
}

// Every mark of the approach in one mesh: the shoe prints, the streak the slide leaves, and the bar from the sliding foot to the ball's line.
// Each corner carries its own opacity (the fourth colour component), which is what the view changes as the steps are taken.
// `prints`, `streak` and `bar` give the corners that belong to each mark as [first, end].
function approachGeometry(ap, sign) {
  const pos = [], index = [], soles = [footGeometry(sign), footGeometry(-sign)], Y = 0.0012, ROWS = 6;      // the sliding foot's shoe, and the other one
  const part = (build) => { const first = pos.length / 3; build(first); return [first, pos.length / 3]; };
  const rect = (x0, x1, z0, z1) => part((i) => { pos.push(x0, Y, z0, x1, Y, z0, x1, Y, z1, x0, Y, z1); index.push(i, i + 1, i + 2, i, i + 2, i + 3); });
  const prints = ap.prints.map((p) => part((i) => {
    const g = soles[p.sliding ? 0 : 1], at = g.attributes.position.array;
    for (let k = 0; k < at.length; k += 3) pos.push(at[k] + p.x, Y, at[k + 2] + p.z);
    for (const k of g.index.array) index.push(i + k);
  }));
  // the streak: a ribbon from where the sliding foot came down to where it stops, in pieces, so that it can grow behind the shoe
  const last = ap.prints[ap.prints.length - 1], half = 0.03;
  const streak = part((i) => {
    for (let r = 0; r <= ROWS; r++) {
      const f = r / ROWS, x = lerp(last.x, ap.stop.x, f), z = lerp(last.z, ap.stop.z, f) + SHOE.heel * 0.6;
      pos.push(x - half, Y, z, x + half, Y, z);
      if (r < ROWS) index.push(i + 2 * r, i + 2 * r + 1, i + 2 * r + 2, i + 2 * r + 1, i + 2 * r + 3, i + 2 * r + 2);
    }
  });
  // the bar, with a tick at either end
  const lo = Math.min(ap.bar.x0, ap.bar.x1), hi = Math.max(ap.bar.x0, ap.bar.x1), z = ap.bar.z, thin = 0.006, tick = 0.04;
  const bar = [rect(lo, hi, z - thin, z + thin), rect(lo - thin, lo + thin, z - tick, z + tick), rect(hi - thin, hi + thin, z - tick, z + tick)];
  for (const g of soles) g.dispose();
  const geometry = new THREE.BufferGeometry(), color = new Float32Array(pos.length / 3 * 4).fill(1);
  for (let i = 3; i < color.length; i += 4) color[i] = 0;
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); geometry.setAttribute("color", new THREE.BufferAttribute(color, 4)); geometry.setIndex(index);
  return { geometry, prints, streak, bar: [bar[0][0], bar[2][1]], rows: ROWS };
}

// A small studio to reflect in the ball, the pins and the lane: long ceiling strips and a glow at the pin end.
function makeEnvironment(renderer, t) {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), mats = [];
  const add = (w, h, d, x, y, z, r, g, b, side = THREE.FrontSide) => {
    const m = new THREE.MeshBasicMaterial({ side, toneMapped: false }); m.color.setRGB(r, g, b); mats.push(m);
    const o = new THREE.Mesh(box, m); o.scale.set(w, h, d); o.position.set(x, y, z); scene.add(o);
  };
  add(60, 26, 90, 0, 8, -10, t.room, t.room, t.room * 1.05, THREE.BackSide);
  for (const x of [-6, 0, 6]) add(1.5, 0.1, 50, x, 8, -12, t.strips, t.strips * 0.95, t.strips * 0.86);
  add(16, 3.5, 0.1, 0, 2.4, -40, t.strips * 0.5, t.strips * 0.46, t.strips * 0.4);
  add(40, 12, 0.1, 0, 6, 30, t.room * 6 + 0.25, t.room * 6 + 0.25, t.room * 6 + 0.27);
  const gen = new THREE.PMREMGenerator(renderer), target = gen.fromScene(scene, 0.03, 0.1, 200);
  gen.dispose(); box.dispose(); mats.forEach((m) => m.dispose());
  return target;
}

// ---------------------------------------------------------------- the view
/**
 * Opens the 3D view inside `container` (which must have a size) and resolves to its controller.
 * Rejects with a Korean message when the device cannot draw WebGL.
 * opts: trace, hand, speedKmh, endSpeed, endAngle, rpm, axis, standing, stance, aim, theme, reducedMotion, labels, onResult.
 * approach: { steps (4 or 5), startFt (15), footGap (7), drift (0) }: the walk to the foul line, shown as shoe prints and the swing of the ball
 * before the roll; false leaves it out. slow: true starts in "watch slowly" (half speed, and slower still around the hit); labels.slow names its button.
 * Extra, optional: oilFt (length of the oil pattern, for the sheen; 40 if absent), trail (false hides the faint line behind the ball),
 * onClose() (called after the close button or the Escape key has destroyed the view), labels.unsupported (the message for a device without WebGL).
 * The controller is { play(), replay(), setView("behind" | "follow" | "pins"), setSlow(on), resize(), destroy() }; setCamera is setView under
 * another name. Nothing moves until play() is called, and replay() starts again from the stance.
 */
export async function open3d(container, opts = {}) {
  if (!container || typeof container.appendChild !== "function") throw new TypeError("open3d: container must be an element");
  const labels = { ...LABELS, ...(opts.labels || {}) };
  const canvas = document.createElement("canvas");
  let gl = null;
  try { gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: true, stencil: false }); } catch { gl = null; }
  if (!gl) throw new Error(labels.unsupported);
  await ready();
  try { return createView(container, canvas, gl, opts, labels); }
  catch (cause) {
    canvas.closest(".v3d")?.remove();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    throw new Error(labels.unsupported, { cause });
  }
}

function createView(container, canvas, gl, opts, labels) {
  const themeName = opts.theme === "light" ? "light" : "dark", t = THEME[themeName], reduced = !!opts.reducedMotion;
  const shot = buildShot(opts), approach = buildApproach(opts, shot), sign = shot.sign, rand = rng(20261231);
  const owned = new Set(), own = (x) => { owned.add(x); return x; }, cleanups = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); cleanups.push(() => target.removeEventListener(type, fn, options)); };

  // ---- page elements
  const root = document.createElement("div");
  root.className = "v3d"; root.dataset.theme = themeName;
  const style = document.createElement("style"); style.textContent = CSS;
  canvas.className = "v3d-canvas"; canvas.setAttribute("aria-hidden", "true");
  const top = document.createElement("div"), bar = document.createElement("div"), seg = document.createElement("div");
  top.className = "v3d-top"; bar.className = "v3d-bar"; seg.className = "v3d-seg"; seg.setAttribute("role", "group");
  const button = (cls, label, onClick) => { const b = document.createElement("button"); b.type = "button"; if (cls) b.className = cls; b.textContent = label; listen(b, "click", onClick); return b; };
  const viewButtons = Object.fromEntries(VIEWS.map((name) => [name, button("", labels[name], () => setView(name))]));
  seg.append(...Object.values(viewButtons));
  const replayButton = button("v3d-pill", "", () => replay());
  replayButton.classList.add("v3d-replay"); replayButton.setAttribute("aria-label", labels.replay);
  replayButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4.500V9h4.500"/></svg>';
  replayButton.append(Object.assign(document.createElement("span"), { textContent: labels.replay }));
  top.append(button("v3d-pill", labels.close, () => { destroy(); opts.onClose?.(); }));
  // "watch slowly": pressed, the show runs at the slow pace with the hit slowed further; not pressed, in real time
  const paceBox = document.createElement("div"), slowButton = button("v3d-pill", "", () => setSlow(!slow));
  paceBox.className = "v3d-pace";
  slowButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 1 0 18"/><path d="M12 21a9 9 0 0 1 0-18" stroke-dasharray="0.01 4.03"/><path d="M10.2 8.6v6.8l5.3-3.4z"/></svg>';
  slowButton.append(Object.assign(document.createElement("span"), { textContent: labels.slow }));
  paceBox.append(slowButton);
  bar.append(seg, replayButton);
  root.append(style, canvas, top, paceBox, bar);
  container.appendChild(root);
  listen(root, "keydown", (e) => { if (e.key === "Escape") { destroy(); opts.onClose?.(); } });

  // ---- scene and renderer. The renderer is made here, and made afresh when a lost graphics context comes back.
  const scene = new THREE.Scene(), bg = new THREE.Color(t.bg);
  scene.background = bg; scene.fog = new THREE.Fog(bg, t.fogNear, t.fogFar);
  scene.environmentIntensity = t.env;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 90), loser = gl.getExtension("WEBGL_lose_context");
  let renderer = null, envTarget = null;
  function makeRenderer() {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
    renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = t.exposure;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.localClippingEnabled = true;
    envTarget = makeEnvironment(renderer, t);
    scene.environment = envTarget.texture;
  }
  makeRenderer();

  // ---- lights: one shadow-casting key light over the pin deck, a fill, and the deck light under the masking unit
  scene.add(new THREE.HemisphereLight(t.sky, t.ground, t.hemi));
  const key = new THREE.DirectionalLight(LANE.warm, t.key);
  key.position.set(-1.5, 5, -(LANE_LEN - 2.9)); key.target.position.set(0, 0, -(LANE_LEN - 0.7));
  key.castShadow = true; key.shadow.mapSize.set(1024, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 3, bottom: -3, near: 1, far: 10 });
  key.shadow.camera.up.set(0, 0, -1); key.shadow.camera.updateProjectionMatrix();
  const deckLight = new THREE.SpotLight(LANE.warm, t.deck, 6, 1.05, 1, 1.4);
  deckLight.position.set(0, BAY_H - 0.03, MASK_Z - 0.08); deckLight.target.position.set(0, 0, -(LANE_LEN + 0.55));
  scene.add(key, key.target, deckLight, deckLight.target);

  // ---- textures and materials
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (sheetCanvas, repeat) => { const x = own(new THREE.CanvasTexture(sheetCanvas)); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = aniso; if (repeat) x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; };
  const woodMap = tex(woodSheet(rand), true), pinMap = tex(pinSheet()), ballMap = tex(ballSheet(rand)), blobMap = tex(blobSheet());
  const woodUniforms = { uV3dSeam: { value: new THREE.Vector2(0.024, 0.5) }, uV3dOil: { value: new THREE.Vector3(0.14, clamp(num(opts.oilFt, 40), 0, 60), TILE_FT) } };
  const under = new THREE.Color(LANE.wood).multiplyScalar(0.5);
  const mirrorUniforms = { uV3dUnder: { value: under }, uV3dFade: { value: 5.5 } };
  const clips = [new THREE.Plane(V(1, 0, 0), HALF), new THREE.Plane(V(-1, 0, 0), HALF), new THREE.Plane(V(0, 0, 1), DECK_END)];
  const woodMat = patch(own(new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.34, metalness: 0 })), { wood: woodUniforms });
  const laneMat = patch(own(new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.34, metalness: 0, transparent: true, opacity: 0.84, depthWrite: true })), { wood: woodUniforms });
  const darkMat = patch(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 })));
  const markMat = patch(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  const glowMat = patch(own(new THREE.MeshBasicMaterial({ color: LANE.warm, toneMapped: false })));
  const maskMat = patch(own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  const pinMat = patch(own(new THREE.MeshStandardMaterial({ map: pinMap, roughness: 0.24, metalness: 0 })));
  // the mirror images are drawn unlit: a real mirror image would be lit from the other side, which the lights here cannot do
  const pinMirrorMat = patch(own(new THREE.MeshBasicMaterial({ map: pinMap, color: new THREE.Color().setScalar(MIRROR_PIN), clippingPlanes: clips })), { fog: false, mirror: mirrorUniforms });
  const ballMat = own(new THREE.MeshPhysicalMaterial({ map: ballMap, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, fog: false }));
  const ballMirrorMat = patch(own(new THREE.MeshBasicMaterial({ map: ballMap, color: new THREE.Color().setScalar(MIRROR_BALL), clippingPlanes: clips })), { fog: false, mirror: mirrorUniforms });
  const underMat = own(new THREE.MeshBasicMaterial({ color: under, side: THREE.BackSide, fog: false }));
  const blobMat = own(new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  // The wood takes its reflections at a fraction of the strength the pins and the ball get: at full strength the ceiling strips wash the boards out.
  const dullWood = () => { for (const m of [woodMat, laneMat, markMat]) { m.envMap = envTarget.texture; m.envMapIntensity = t.env * t.woodShine; } };
  dullWood();
  const flatMarker = (color, opacity, more) => own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...more }));

  // ---- hall, lane and inlays
  const hall = buildHall(t, sign);
  const neighbours = new THREE.Group();                           // everything that belongs to the lanes either side of ours
  const mesh = (geometry, material, { order = 0, receive = false, parent = scene } = {}) => { const m = new THREE.Mesh(own(geometry), material); m.renderOrder = order; m.receiveShadow = receive; m.matrixAutoUpdate = false; parent.add(m); return m; };
  mesh(hall.wood, woodMat, { receive: true });
  mesh(hall.dark, darkMat, { receive: true });
  mesh(hall.sideWood, woodMat, { parent: neighbours });
  mesh(hall.sideDark, darkMat, { parent: neighbours });
  mesh(hall.sideMarks, markMat, { order: 2, parent: neighbours });
  const cutaway = mesh(hall.cut, darkMat, { receive: true });
  mesh(hall.mask, maskMat);
  mesh(hall.glow, glowMat);
  mesh(hall.marks, markMat, { order: 2, receive: true });
  const laneTop = new Bag(); laneTop.flat(-HALF, HALF, -DECK_END, 0, 0, new THREE.Color(1, 1, 1));
  mesh(laneTop.build(), laneMat, { order: 1, receive: true });
  const underBox = mesh(new THREE.BoxGeometry(LANE_W, 1.6, DECK_END), underMat);                       // what shows through the lane where nothing is mirrored
  underBox.position.set(0, -0.8005, -DECK_END / 2); underBox.updateMatrix();

  // ---- aim and stance markers
  const aim = num(opts.aim, NaN), stance = num(opts.stance, NaN);
  if (Number.isFinite(aim)) {
    const g = new Bag(), x = shot.boardX(clamp(aim, 1, 39)), zc = -15 * FT, white = new THREE.Color(1, 1, 1);
    g.tri(V(x, 0.0012, zc - 4.6 * IN), V(x - 0.9 * IN, 0.0012, zc + 4.2 * IN), V(x + 0.9 * IN, 0.0012, zc + 4.2 * IN), white, white, white, UP);
    mesh(g.build(), flatMarker(t.action, 1), { order: 3 });
  }
  // The approach on the floor: shoe prints that come up as the steps are taken, the slide, and the gap between the sliding foot and the ball.
  // Without an approach (opts.approach === false) the stance is one shoe print behind the foul line, as it used to be.
  let showMarks = () => {}, readMarks = () => null;
  if (approach) {
    const g = approachGeometry(approach, sign), alpha = g.geometry.attributes.color, at = g.geometry.attributes.position, home = at.array.slice();
    mesh(g.geometry, flatMarker(t.shoe, 1, { vertexColors: true, side: THREE.DoubleSide }), { order: 3 });
    const FRESH = 0.94, OLD = 0.5, made = approach.prints, slide = g.prints[made.length - 1], from = made[made.length - 1];
    const fill = ([first, end], a) => { for (let i = first; i < end; i++) alpha.array[i * 4 + 3] = a; };
    let shown = NaN, slid = 0;
    // `time` is seconds since the first move; Infinity draws the approach as it is left when all is done
    showMarks = (time) => {
      if (time > approach.T + 1) time = Infinity;
      if (time === shown) return;
      shown = time;
      made.forEach((p, i) => {                                       // a print comes up as its foot lands and turns faint once the next foot is down
        const next = i < 2 ? made[2].at : i + 1 < made.length ? made[i + 1].at : Infinity;
        fill(g.prints[i], smooth(p.at, p.at + 0.07, time) * lerp(FRESH, OLD, next < Infinity ? smooth(next, next + 0.5, time) : 0));
      });
      slid = 1 - (1 - clamp((time - approach.plant) / (approach.T - approach.plant), 0, 1)) ** 2;       // the slide: quick at first, stopped as the ball goes
      const dx = (approach.stop.x - from.x) * slid, dz = (approach.stop.z - from.z) * slid;
      for (let i = slide[0]; i < slide[1]; i++) { at.array[i * 3] = home[i * 3] + dx; at.array[i * 3 + 2] = home[i * 3 + 2] + dz; }
      for (let r = 0; r <= g.rows; r++) {
        const f = r / g.rows, i = (g.streak[0] + 2 * r) * 4 + 3;
        alpha.array[i] = alpha.array[i + 4] = 0.55 * f * clamp((slid - f) * g.rows + 1, 0, 1);
      }
      fill(g.bar, 0.8 * smooth(approach.T - 0.05, approach.T + 0.3, time));
      alpha.needsUpdate = at.needsUpdate = true;
    };
    readMarks = () => ({
      prints: made.map((p, i) => { const k = i === made.length - 1 ? slid : 0; return { sliding: p.sliding, at: p.at, x: p.x + (approach.stop.x - from.x) * k, z: p.z + (approach.stop.z - from.z) * k, alpha: alpha.array[g.prints[i][0] * 4 + 3] }; }),
      streak: alpha.array[(g.streak[1] - 1) * 4 + 3], bar: alpha.array[g.bar[0] * 4 + 3], gap: [approach.bar.x0, approach.bar.x1],
    });
  } else if (Number.isFinite(stance)) {
    const foot = mesh(footGeometry(sign), flatMarker(t.shoe, 0.94), { order: 3 });
    foot.position.set(shot.boardX(clamp(stance, -8, 48)), 0.0012, 0.36); foot.updateMatrix();
  }

  // ---- the line the ball has rolled so far: the white path of the app's lane diagram, kept faint (opts.trail === false turns it off)
  let trail = null, trailSteps = 0;
  if (opts.trail !== false) {
    trailSteps = Math.max(2, Math.ceil(shot.laneFt * 2));
    const pos = new Float32Array((trailSteps + 1) * 6), index = [], g = new THREE.BufferGeometry();
    for (let i = 0; i <= trailSteps; i++) {
      const ft = shot.laneFt * i / trailSteps, x = shot.xAt(ft), k = shot.slopeAt(ft), len = Math.hypot(k, FT), px = FT / len * 0.008, pz = k / len * 0.008;
      pos.set([x - px, 0.0012, -ft * FT - pz, x + px, 0.0012, -ft * FT + pz], i * 6);
      if (i < trailSteps) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(index);
    trail = mesh(g, flatMarker(LANE.path, 0.24), { order: 3 });
    trail.material.side = THREE.DoubleSide;
  }
  const drawTrail = (ft) => trail?.geometry.setDrawRange(0, 6 * Math.floor(clamp(ft / shot.laneFt, 0, 1) * trailSteps));

  // ---- pins (one draw call), their mirror image, and the racks on the neighbouring lanes
  const pinGeo = own(pinGeometry(24)), farGeo = own(pinGeometry(12)), count = shot.pins.length;
  const pins = new THREE.InstancedMesh(pinGeo, pinMat, Math.max(1, count));
  pins.count = count; pins.castShadow = true; pins.receiveShadow = true; pins.frustumCulled = false; pins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pinMirror = new THREE.InstancedMesh(pinGeo, pinMirrorMat, Math.max(1, count));
  pinMirror.count = count; pinMirror.frustumCulled = false; pinMirror.instanceMatrix = pins.instanceMatrix;
  const farPins = new THREE.InstancedMesh(farGeo, pinMat, SIDE_LANES * 20), _m = new THREE.Matrix4();
  for (let k = -SIDE_LANES, i = 0; k <= SIDE_LANES; k++) if (k) for (let n = 1; n <= 10; n++) { const at = pinSpot(n); farPins.setMatrixAt(i++, _m.makeTranslation(k * PITCH + at.x, 0, at.z)); }
  farPins.frustumCulled = false; neighbours.add(farPins);
  const mirror = new THREE.Group(); mirror.scale.set(1, -1, 1);

  // ---- ball, its mirror image and a soft contact shadow for the stretch the shadow map does not cover
  const ballGeo = own(new THREE.SphereGeometry(BALL_R, 40, 28));
  const ball = new THREE.Mesh(ballGeo, ballMat), ballMirror = new THREE.Mesh(ballGeo, ballMirrorMat);
  ball.castShadow = true; ball.receiveShadow = true;
  ball.frustumCulled = false;                                     // so its shadow shader is built with the first frame, not at the moment it reaches the pins
  const blob = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1)), blobMat);
  blob.rotation.x = -Math.PI / 2; blob.renderOrder = 4; blob.scale.setScalar(BALL_R * 3.3);
  mirror.add(pinMirror, ballMirror);
  scene.add(neighbours, pins, mirror, ball, blob);

  // ---- state
  let sim = new Sim(shot), phase = "idle", view = "behind", destroyed = false, lost = false, paused = false, visible = true;
  // `clock` is the show's own time: seconds since the first move, with the ball let go at `lead`. Against the wall clock it runs at `pace`: 1, or
  // SLOW_PACE while `slow` is on, and then slower still around the hit (`slowing` says how far that has set in, 0 to 1; it starts IMPACT_FT before
  // the first pin and lasts until the pins have settled). `hold` is what is left of the moment the settled pins are left alone after the result; a
  // replay asked for during it (`again`) starts when it is over.
  const walk = !!approach && !reduced, lead = walk ? approach.T : 0;
  const slowFt = shot.gutter || !count ? Infinity : -Math.max(...shot.pins.map((n) => pinSpot(n).z)) / FT - IMPACT_FT;
  let raf = 0, lastNow = 0, wait = 0, clock = 0, acc = 0, result = null, restT = 0, dirty = true, shadowDirty = true;
  let slow = !!opts.slow, pace = slow ? SLOW_PACE : 1, slowing = 0, hold = 0, again = false;
  const RIGHT = V(1, 0, 0);
  const bodies = count + 1, prev = new Float32Array(bodies * 7), curr = new Float32Array(bodies * 7);
  const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _p = V(0, 0, 0), _s = V(1, 1, 1), st = {};
  const frames = { gap: new Float32Array(240), cpu: new Float32Array(240), n: 0 };

  function readBodies() {
    prev.set(curr);
    const put = (i, body) => { const p = body.translation(), q = body.rotation(), o = i * 7; curr[o] = p.x; curr[o + 1] = p.y; curr[o + 2] = p.z; curr[o + 3] = q.x; curr[o + 4] = q.y; curr[o + 5] = q.z; curr[o + 6] = q.w; };
    for (let i = 0; i < count; i++) put(i, sim.pins[i].body);
    put(count, sim.ball);
  }
  function blend(i, a, pos, quat) {
    const o = i * 7;
    pos.set(lerp(prev[o], curr[o], a), lerp(prev[o + 1], curr[o + 1], a), lerp(prev[o + 2], curr[o + 2], a));
    _qa.set(prev[o + 3], prev[o + 4], prev[o + 5], prev[o + 6]); _qb.set(curr[o + 3], curr[o + 4], curr[o + 5], curr[o + 6]);
    quat.copy(_qa).slerp(_qb, a);
  }
  function placePins(a) {
    for (let i = 0; i < count; i++) { blend(i, a, _p, _q); pins.setMatrixAt(i, _m.compose(_p, _q, _s)); }
    pins.instanceMatrix.needsUpdate = true;
  }
  function placeBall() {
    ballMirror.position.copy(ball.position); ballMirror.quaternion.copy(ball.quaternion);
    const p = ball.position, lift = p.y - BALL_R, onWood = p.z > -DECK_END ? 1 - smooth(HALF, HALF + 0.06, Math.abs(p.x)) : 0;      // fades as the ball goes over the edge
    // Over the approach the shadow stays under the ball however high it is carried, wider and fainter the higher it is.
    const carried = p.z > 0, strength = carried ? clamp(1 - lift / 2.4, 0.35, 1) : onWood * clamp(1 - lift / 0.2, 0, 1) * smooth(SHADOW_Z, SHADOW_Z + 0.7, p.z);
    blob.visible = strength > 0.01; blobMat.opacity = strength; blob.scale.setScalar(BALL_R * 3.3 * (carried ? 1 + lift * 0.8 : 1));
    blob.position.set(p.x + 0.035, 0.0016, p.z - 0.03);
    if (p.z < SHADOW_Z + 0.8) shadowDirty = true;
  }
  // The ball in the hand, `t` seconds into the approach. It turns with the arm, and sits as it will be let go once the arm hangs straight down.
  function swingTo(t) {
    approach.ball(t, st);
    ball.position.set(st.x, st.y, st.z);
    ball.quaternion.setFromAxisAngle(RIGHT, st.swing).multiply(GRIP);
    placeBall(); showMarks(t);
  }
  // Back to the start: the ball held at the stance, or, when the approach is not played, on the foul line with the approach already walked.
  function reset() {
    if (sim.world) sim.free();
    sim = new Sim(shot);
    result = null; acc = 0; clock = 0; restT = 0; slowing = 0; hold = 0; again = false;
    if (walk) swingTo(0);
    else { shot.at(0, st); ball.position.set(st.x, BALL_R, st.z); ball.quaternion.copy(GRIP); showMarks(Infinity); }
    readBodies(); readBodies();
    for (const buf of [prev, curr]) ball.position.toArray(buf, count * 7);
    placePins(1); placeBall(); drawTrail(0);
    rig.trigger = -1; rig.deck = !walk; shadowDirty = true; dirty = true;
  }

  // ---- cameras. `focus` is the middle of the pins that were set, so a spare on one side is still in the picture.
  const focus = { x: 0, z: -(LANE_LEN + 0.5) };
  if (count) { focus.x = shot.pins.reduce((s, n) => s + pinSpot(n).x, 0) / count; focus.z = shot.pins.reduce((s, n) => s + pinSpot(n).z, 0) / count; }
  const fovFor = (aspect) => lerp(clamp(2 * Math.atan(Math.tan(19 * Math.PI / 180) / aspect) * 180 / Math.PI, 40, 76), 34, smooth(0.62, 1.45, aspect));
  // metres behind the foul line that the lane-only framing takes in; how many feet the ball has rolled when "pins" goes to the deck
  const HEEL = 0.5, DECK_FT = 35;
  // Where the "behind" camera stands to take in everything from `heel` metres behind the foul line to the pins, for any shape of container: back and
  // tilted just far enough that the heel clears the buttons (`reserve` is their share of the height) and the pins sit a quarter of the way down.
  function frameStart(aspect, reserve, heel) {
    const phi = fovFor(aspect) * Math.PI / 360, h = lerp(2.4, 2.0, smooth(0.62, 1.45, aspect)), far = LANE_LEN + 0.2;
    const up = Math.atan(0.5 * Math.tan(phi)), span = up + Math.atan(clamp(1 - 2 * reserve, 0.5, 0.92) * Math.tan(phi));
    let lo = heel + 0.7, hi = heel + 8.5;
    for (let i = 0; i < 24; i++) { const z = (lo + hi) / 2; if (Math.atan(h / (z - heel)) - Math.atan((h - 0.19) / (z + far)) > span) lo = z; else hi = z; }
    const z = (lo + hi) / 2;
    return { y: h, z, tz: z - h / Math.tan(Math.atan((h - 0.19) / (z + far)) + up) };
  }
  const rig = {
    // `start` takes in the lane from just behind the foul line, `back` the approach as well. `deck` says the "pins" view has gone to the pin deck.
    start: frameStart(0.46, 0.1, HEEL), back: frameStart(0.46, 0.1, approach ? approach.heelZ + 0.1 : HEEL),
    pos: V(0, 2, 3), tgt: V(0, 0, -5), fov: 50, from: null, mix: 1, trigger: -1, deck: !walk, chase: V(0, 0, 0), chaseWant: V(0, 0, 0), chaseSet: false,
    glide: clamp(1.12 * 20 * FT / shot.endSpeed, 0.7, 1.6),   // seconds for the move in toward the pins: a little longer than the ball needs from 40 ft
    want: { pos: V(0, 0, 0), tgt: V(0, 0, 0), fov: 50 },
    // where the chosen view wants the camera right now
    aim(aspect, dt) {
      const w = this.want, wide = smooth(0.62, 1.45, aspect), b = ball.position;
      w.fov = fovFor(aspect);
      if (view === "behind" || (view === "pins" && !this.deck)) {
        // Behind the stance while the steps are taken, then forward to where this view always started, as the ball comes down to be let go. From
        // there it is as it always was: still until the ball passes 40 ft, then a glide in that arrives as the ball does. The glide is timed on the
        // show's clock, so it keeps to the ball at either pace. (With reduced motion there are two cuts instead: to the foul line as the ball sets
        // off, and to the pins at 46 ft.) "pins" shows the same until the ball is well on its way, and does not go after it.
        const s = this.start, k = this.back, come = walk ? smoother((clock - lead + 0.9) / 1.3) : +(phase !== "idle" && phase !== "wait");
        const e = view === "pins" || this.trigger < 0 ? 0 : reduced ? 1 : smoother(this.trigger / this.glide);
        w.pos.set(0, lerp(lerp(k.y, s.y, come), lerp(0.98, 0.9, wide), e), lerp(lerp(k.z, s.z, come), -(LANE_LEN - lerp(1.75, 2.2, wide)), e));
        w.tgt.set(focus.x * 0.5 * e, lerp(0, 0.1, e), lerp(lerp(k.tz, s.tz, come), focus.z, e));
      } else if (view === "follow") {
        // Behind the bowler for the approach (it is the shoulder that is followed, not the ball as it swings back and forth), then down behind the rolling ball.
        const stop = -(LANE_LEN - 2.4), low = walk ? smoother((clock - lead) / 0.7) : approach && (phase === "idle" || phase === "wait") ? 0 : 1;
        if (reduced) { const behind = [2.2, -3.4, -8.4, -13.2, stop].filter((z) => z >= b.z + 1.3); this.chase.set(0, 0, !low ? approach.startZ + 3.3 : behind.length ? behind[behind.length - 1] : stop); }   // fixed stations, cut from one to the next
        else {
          const want = this.chaseWant.set(b.x * 0.6, 0, Math.max((clock < lead ? st.bodyZ : b.z) + lerp(3.3, 1.75, low), stop));
          if (!this.chaseSet) { this.chase.copy(want); this.chaseSet = true; } else this.chase.lerp(want, 1 - Math.exp(-dt / 0.09));
        }
        const near = smooth(stop + 2.5, stop, this.chase.z);
        w.pos.set(this.chase.x, lerp(lerp(1.4, 0.78, low), 0.95, near), this.chase.z);
        w.tgt.set(lerp(this.chase.x * 1.25, focus.x * 0.5, near), lerp(lerp(0.5, 0.02, low), 0.1, near), lerp(this.chase.z - lerp(6.5, 5.2, low), focus.z, near));
      } else {
        w.tgt.set(focus.x * 0.8 - sign * lerp(0.1, 0, wide), lerp(0.17, 0.15, wide), focus.z + 0.05);
        w.pos.set(w.tgt.x + sign * lerp(1.25, 1.9, wide), lerp(0.52, 0.48, wide), w.tgt.z + lerp(1.35, 0.32, wide));
      }
    },
    cut() { this.mix = 1; this.from = null; },
    go() { if (reduced) return this.cut(); this.from = { pos: this.pos.clone(), tgt: this.tgt.clone(), fov: this.fov }; this.mix = 0; },
    // `dt` is the show's time, which the camera's moves after the ball go by; a change of view takes its half second on the wall clock
    update(aspect, dt, wall = dt) {
      if (this.trigger >= 0) this.trigger += dt;
      else if (ball.position.z < -(reduced ? 46 : 40) * FT) this.trigger = 0;
      if (!this.deck && ball.position.z < -DECK_FT * FT) { this.deck = true; if (view === "pins") this.cut(); }
      this.aim(aspect, dt);
      if (this.mix < 1) this.mix = Math.min(1, this.mix + wall / 0.55);
      const k = this.from && this.mix < 1 ? smoother(this.mix) : 1, w = this.want;
      if (k < 1) { this.pos.lerpVectors(this.from.pos, w.pos, k); this.tgt.lerpVectors(this.from.tgt, w.tgt, k); this.fov = lerp(this.from.fov, w.fov, k); }
      else { this.pos.copy(w.pos); this.tgt.copy(w.tgt); this.fov = w.fov; this.from = null; }
      camera.position.copy(this.pos); camera.lookAt(this.tgt);
      if (Math.abs(camera.fov - this.fov) > 1e-3) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
      neighbours.visible = cutaway.visible = !(view === "pins" && this.deck);
    },
    get moving() { return this.mix < 1 || (this.trigger >= 0 && this.trigger < this.glide + 0.1) || (view === "follow" && !reduced && this.chase.distanceToSquared(this.chaseWant) > 1.6e-5); },
  };

  // ---- one tick of the show
  function handoff() {
    sim.launch(shot.release(), shot.turn);
    readBodies(); readBodies(); drawTrail(shot.laneFt); showMarks(Infinity);
    phase = "pins"; acc = 0;
  }
  function stepPhysics(dt) {
    acc += dt;
    let n = Math.floor(acc / STEP);
    if (n > 14) { n = 14; acc = n * STEP; }                       // a slow device falls behind rather than freezing
    for (let i = 0; i < n; i++) {
      if (i && i === n - 1) readBodies();                           // keep the last two steps, to draw the moment in between
      const r = sim.step();
      if (r && !result) { result = r; phase = "rest"; restT = 0; hold = RESULT_HOLD; try { opts.onResult?.({ fallen: [...r.fallen], standing: [...r.standing], strike: r.strike }); } catch (err) { setTimeout(() => { throw err; }); } }
      if (destroyed) return;                                        // onResult closed the view: the engine is gone
    }
    if (n) readBodies();
    acc -= n * STEP;
    const a = clamp(acc / STEP, 0, 1);
    placePins(a);
    blend(count, a, ball.position, ball.quaternion);
    placeBall(); shadowDirty = true;
    if (phase === "rest") { restT += dt; if (sim.asleep || restT > 4) phase = "done"; }
  }
  // `dt` seconds of the show have passed, and `wall` seconds on the clock (the pause at the stance is counted on the clock).
  function update(dt, wall = dt) {
    if (destroyed) return;
    if (hold > 0 && (hold -= wall) <= 0 && again) replay();
    if (phase === "wait") { wait -= wall; if (wait <= 0) phase = walk ? "approach" : "roll"; }
    else if (phase === "approach" || phase === "roll") {
      clock += dt;
      if (clock < lead) swingTo(clock);
      else {
        phase = "roll";
        // The ball leaves the hand a finger's width above the lane and drops onto it within the first foot or two; along the lane it is on its path from the start.
        const tt = Math.min(clock - lead, shot.T);
        shot.at(tt, st); ball.position.set(st.x, shot.heightAt(tt) + (walk ? Math.max(0, LOFT - 4.905 * tt * tt) : 0), st.z); drawTrail(st.ft);
        shot.turnAt(tt, ball.quaternion); placeBall(); showMarks(walk ? clock : Infinity);
        if (clock - lead >= shot.T) { handoff(); stepPhysics(clock - lead - shot.T); }
      }
    } else if (phase === "pins" || phase === "rest") stepPhysics(dt);
    rig.update(camera.aspect, dt, wall);
  }
  // How fast the show runs against the wall clock right now: real time or the slow pace (the change from one to the other takes a moment to set
  // in, so the picture never lurches), and while slow, eased down to the hit's own pace from a few feet before the pins until they have settled.
  function rate(wall) {
    const want = slow && slowFt < Infinity && !result && (phase === "roll" || phase === "pins") ? smooth(slowFt, slowFt + 2, -ball.position.z / FT) : 0, to = slow ? SLOW_PACE : 1;
    slowing = Math.abs(want - slowing) < 0.004 ? want : slowing + (want - slowing) * (1 - Math.exp(-wall / (want > slowing ? 0.05 : 0.2)));
    pace = Math.abs(to - pace) < 0.004 ? to : pace + (to - pace) * (1 - Math.exp(-wall / 0.08));
    return lerp(pace, IMPACT_PACE, slowing);
  }
  function draw() {
    if (destroyed || lost || !canvas.width || !canvas.height) return;
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    renderer.render(scene, camera);
    dirty = false;
  }
  const busy = () => phase === "wait" || phase === "approach" || phase === "roll" || phase === "pins" || phase === "rest" || rig.moving || slowing > 0 || hold > 0 || pace !== (slow ? SLOW_PACE : 1) || dirty;
  function frame(now) {
    raf = 0;
    if (destroyed || paused || !visible || lost) return;
    const gap = lastNow ? now - lastNow : 16.7, t0 = performance.now();
    lastNow = now;
    const wall = Math.min(gap / 1000, 0.05);
    update(wall * rate(wall), wall);
    if (destroyed) return;
    draw();
    frames.gap[frames.n % 240] = gap; frames.cpu[frames.n % 240] = performance.now() - t0; frames.n++;
    if (!busy()) lastNow = 0;
    else if (!raf) raf = requestAnimationFrame(frame);             // a replay started from inside this frame has asked for the next one already
  }
  function wake() { if (!raf && !destroyed && !paused && visible && !lost) { raf = requestAnimationFrame(frame); } }

  // ---- public controls
  function start(delay) { reset(); phase = "wait"; wait = delay; wake(); }
  function play() { if (destroyed) return; if (phase === "idle") { phase = "wait"; wait = approach ? PAUSE : 0.12; wake(); } else replay(); }
  function replay() {
    if (destroyed) return;
    if (hold > 0) { again = true; return; }                        // not before the settled pins have been left alone for a moment
    const far = rig.pos.z < -6 && view !== "pins";                 // give the camera time to come back before the ball goes
    start(approach ? PAUSE : reduced || !far ? 0.15 : 0.5);
    rig.chaseSet = false; rig.go();
  }
  function setView(name) {
    if (destroyed || !VIEWS.includes(name) || name === view) return;
    view = name;
    for (const v of VIEWS) viewButtons[v].setAttribute("aria-pressed", String(v === name));
    rig.chaseSet = false; rig.go(); dirty = true; wake();
  }
  // "Watch slowly" can be turned on and off at any moment, and stays as it is over a replay. What the pins do is the same either way: the engine
  // takes the same steps, spread over more or fewer frames.
  function setSlow(on) {
    if (destroyed) return;
    slow = !!on; slowButton.setAttribute("aria-pressed", String(slow));
    if (!raf) pace = slow ? SLOW_PACE : 1;                           // nothing is moving: no need to ease into it
  }
  function resize() {
    if (destroyed) return;
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    root.classList.toggle("v3d-narrow", w < 380);
    const reserve = (bar.offsetHeight + 36) / h;
    rig.start = frameStart(w / h, reserve, HEEL); rig.back = approach ? frameStart(w / h, reserve, approach.heelZ + 0.1) : rig.start;
    dirty = true; wake();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (raf) cancelAnimationFrame(raf);
    for (const off of cleanups) off();
    observer.disconnect(); watcher?.disconnect();
    if (sim.world) sim.free();
    if (!lost) release();                                           // a lost context has taken it all already
    scene.environment = null; scene.clear();
    if (!gl.isContextLost()) loser?.loseContext();
    root.remove();
  }
  // Lets go of everything held on the GPU. The scene itself stays as it is, and a renderer made afterwards uploads it again.
  function release() {
    pins.dispose(); pinMirror.dispose(); farPins.dispose();
    for (const x of owned) x.dispose();
    envTarget.dispose(); key.shadow.dispose(); deckLight.shadow?.dispose?.();
    renderer.dispose();
  }

  // ---- keep in step with the page: size, visibility, tab in the background, lost graphics context
  for (const v of VIEWS) viewButtons[v].setAttribute("aria-pressed", String(v === view));
  slowButton.setAttribute("aria-pressed", String(slow));
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  const watcher = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting && !document.hidden; lastNow = 0; if (visible) { dirty = true; wake(); } }) : null;
  watcher?.observe(root);
  listen(document, "visibilitychange", () => { visible = !document.hidden; lastNow = 0; if (visible) { dirty = true; wake(); } });
  // A lost context takes everything on the GPU with it. All of it is let go at once, while deleting is a silent no-op: whatever was kept would be
  // deleted into the restored context later, and the browser logs each such delete as an error. three.js's own handlers print to the console,
  // so they are kept from running; the renderer is thrown away here and made afresh when the context is back.
  listen(canvas, "webglcontextlost", (e) => { e.preventDefault(); e.stopImmediatePropagation(); lost = true; release(); }, true);
  listen(canvas, "webglcontextrestored", () => { lost = false; makeRenderer(); dullWood(); shadowDirty = dirty = true; lastNow = 0; resize(); wake(); });

  reset(); rig.cut(); resize(); rig.update(camera.aspect, 0);
  wake();

  return {
    play, replay, setView, setCamera: setView, setSlow, resize, destroy,
    // For tests and screenshots only: freeze the clock, move it forward by hand, and read what is going on.
    debug: {
      scene, camera, get renderer() { return renderer; },
      pause(on = true) { paused = on; lastNow = 0; if (!on) wake(); },
      // (`show` false leaves the picture as it is: for loops that only read the state, which would otherwise draw thousands of frames nobody sees)
      advance(seconds, show = true) { for (let left = seconds; left > 1e-9; left -= 1 / 120) update(Math.min(1 / 120, left)); if (show) draw(); },
      // the same on the wall clock, 60 frames to the second, so the show moves at its pace as it does on screen
      run(seconds, show = true) { for (let left = seconds; left > 1e-9; left -= 1 / 60) { const wall = Math.min(1 / 60, left); update(wall * rate(wall), wall); } if (show) draw(); },
      marks: () => readMarks(),
      state() {
        const n = Math.min(frames.n, 240), gaps = Array.from(frames.gap.slice(0, n)), cpu = Array.from(frames.cpu.slice(0, n));
        return { phase, view, ft: -ball.position.z / FT, ball: ball.position.toArray(), touched: sim.impact >= 0, rollSeconds: shot.T, clock, lead, steps: approach ? approach.count : 0,
          slow, rate: lerp(pace, IMPACT_PACE, slowing), hold, turn: ball.quaternion.toArray(), handoffFt: shot.endFt, gutter: shot.gutter, synthetic: shot.synthetic, result, lost, visible, running: !!raf,
          frames: frames.n, gaps, cpu, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
          size: [canvas.width, canvas.height], camera: [...camera.position.toArray(), camera.fov] };
      },
      loseContext() { loser?.loseContext(); }, restoreContext() { loser?.restoreContext(); },
    },
  };
}
