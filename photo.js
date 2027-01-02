// 패턴표 사진에서 로드 표를 읽는다. 서버로 보내지 않고 브라우저 안에서만 처리한다.
// 순서: 글자만 남기기 -> 숫자 줄만 오려 새 그림 만들기 -> 글자 인식 -> 줄 합계와 맞는 값으로 해석
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";
const WIDTH = 2600;
const SPEEDS = [10, 14, 18, 22, 26, 30];

function grayOf(px) {
  const gray = new Uint8Array(px.length / 4);
  for (let i = 0; i < gray.length; i++) gray[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
  return gray;
}

function localMean(gray, w, h, R) {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) {
    s += gray[y * w + x];
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s;
  }
  return (x, y) => {
    const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R);
    return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
}

// 글자 줄과 표 선이 수평일 때 어두운 점이 가로줄마다 가장 뚜렷하게 몰린다. 그 각도를 찾는다.
function tiltOf(img) {
  const w = 900, h = Math.round(img.height * w / img.width);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const gray = grayOf(ctx.getImageData(0, 0, w, h).data);
  const mean = localMean(gray, w, h, 10);
  const dots = [];
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) if (gray[y * w + x] < mean(x, y) * 0.8) dots.push([x - w / 2, y - h / 2]);
  const sharpness = (deg) => {
    const sin = Math.sin(deg * Math.PI / 180), cos = Math.cos(deg * Math.PI / 180), rows = new Uint32Array(w + h);
    for (const [x, y] of dots) rows[Math.round(y * cos - x * sin + (w + h) / 2)]++;
    return rows.reduce((s, n) => s + n * n, 0);
  };
  const search = (mid, span, step) => {
    let best = { deg: mid, score: -1 };
    for (let deg = mid - span; deg <= mid + span; deg += step) {
      const score = sharpness(deg);
      if (score > best.score) best = { deg, score };
    }
    return best.deg;
  };
  const deg = search(search(0, 12, 0.5), 0.5, 0.1);
  return Math.abs(deg) < 0.15 ? 0 : deg;
}

function loadGray(img) {
  const w = WIDTH, h = Math.round(img.height * WIDTH / img.width);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-tiltOf(img) * Math.PI / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.resetTransform();
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const gray = grayOf(px);
  const paper = localMean(gray, w, h, 60);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = (gray[i] / (paper(x, y) + 1) - 0.3) * 390;
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, w, h, gray };
}

// 주변 평균보다 어두운 점을 글자로 보고, 긴 선(표의 칸)은 지운다
function inkOf({ w, h, gray }) {
  const mean = localMean(gray, w, h, 22);
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = gray[y * w + x] < mean(x, y) * 0.82 ? 1 : 0;
  const wipe = (outer, inner, at, long) => {
    for (let o = 0; o < outer; o++) for (let i = 0, run = 0; i <= inner; i++) {
      if (i < inner && ink[at(o, i)]) { run++; continue; }
      if (run > long) for (let k = i - run; k < i; k++) ink[at(o, k)] = 0;
      run = 0;
    }
  };
  wipe(h, w, (y, x) => y * w + x, 90);
  wipe(w, h, (x, y) => y * w + x, 52);
  return ink;
}

function blobs(ink, w, h) {
  const stack = new Int32Array(w * h);
  const out = [];
  for (let s = 0; s < ink.length; s++) {
    if (ink[s] !== 1) continue;
    let top = 0, n = 0, a = w, b = 0, e = h, f = 0;
    stack[top++] = s;
    ink[s] = 2;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      n++;
      a = Math.min(a, x); b = Math.max(b, x); e = Math.min(e, y); f = Math.max(f, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
        const j = ny * w + nx;
        if (ink[j] === 1) { ink[j] = 2; stack[top++] = j; }
      }
    }
    out.push({ a, b, e, f, n, H: f - e + 1, W: b - a + 1 });
  }
  return out;
}

function tableRows(parts) {
  const glyphs = parts.filter((p) => p.H >= 11 && p.H <= 64 && p.W <= 60 && p.W > 3 && p.n > p.H * 1.5 && !(p.W > p.H * 0.45 && p.n > p.W * p.H * 0.85)).sort((u, v) => u.e + u.f - v.e - v.f);
  const lines = [];
  for (const p of glyphs) {
    const mid = (p.e + p.f) / 2;
    const line = lines.findLast((l) => Math.abs(l.mid - mid) < 11);
    if (!line) { lines.push({ mid, parts: [p] }); continue; }
    line.parts.push(p);
    line.mid += (mid - line.mid) / line.parts.length;
  }
  return lines.map((line) => {
    const heights = line.parts.map((p) => p.H).sort((u, v) => u - v);
    const size = heights[heights.length >> 1];
    const words = [];
    for (const p of line.parts.filter((q) => q.H > size * 0.7 && q.H < size * 1.4).sort((u, v) => u.a - v.a)) {
      const last = words.at(-1);
      if (last && p.a - last.b < size * 0.62) Object.assign(last, { b: Math.max(last.b, p.b), e: Math.min(last.e, p.e), f: Math.max(last.f, p.f) });
      else words.push({ a: p.a, b: p.b, e: p.e, f: p.f });
    }
    const far = words.findIndex((q, i) => i >= 7 && q.a - words[i - 1].b > 230);
    return { mid: line.mid, size, words: far < 0 ? words : words.slice(0, far) };
  }).filter((r) => r.words.length >= 6 && r.words.length <= 17 && r.words.filter((q) => q.b - q.a < r.size * 4).length >= r.words.length * 0.8).sort((u, v) => u.mid - v.mid);
}

// 숫자 줄만 일정한 크기와 간격으로 다시 늘어놓은 그림
function sheetOf(canvas, rows) {
  const T = 46, STEP = 96;
  const sheet = Object.assign(document.createElement("canvas"), { width: 2400, height: rows.length * STEP + 40 });
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.imageSmoothingQuality = "high";
  rows.forEach((row, i) => {
    const k = T / row.size;
    row.top = 30 + i * STEP - 22;
    let x = 30;
    for (const q of row.words) {
      const sw = q.b - q.a + 7, sh = q.f - q.e + 9;
      ctx.drawImage(canvas, q.a - 3, q.e - 4, sw, sh, x, 30 + i * STEP + (T - sh * k) / 2, sw * k, sh * k);
      q.from = x - 29;
      x += sw * k + 58;
      q.to = x - 29;
    }
  });
  return sheet;
}

// 읽은 글자를 오려 붙인 위치로 나눠 원래 낱말로 되돌린다
function wordsOf(symbols, rows) {
  return rows.map((row) => row.words.map((q) => symbols.filter(({ bbox }) => {
    const x = (bbox.x0 + bbox.x1) / 2, y = (bbox.y0 + bbox.y1) / 2;
    return x >= q.from && x < q.to && y >= row.top && y < row.top + 96;
  }).sort((u, v) => u.bbox.x0 - v.bbox.x0).map((s) => s.text).join("")));
}

const LOOKS = { "R8": 1, "R0": 1, "RB": 1, "L1": 1, "L0": 1, "41": 1, "64": 1, "46": 1, "80": 1, "08": 1, "86": 1, "68": 1, "38": 1, "83": 1, "56": 1, "65": 1, "17": 1, "71": 1 };

// 읽은 글자와 기대한 글자의 거리(0이면 같음). 자주 헷갈리는 글자는 싸게 친다.
function distance(want, got) {
  let row = Array.from({ length: got.length + 1 }, (_, j) => j);
  for (let i = 1; i <= want.length; i++) {
    const next = [i];
    for (let j = 1; j <= got.length; j++) {
      const a = want[i - 1], b = got[j - 1];
      next[j] = Math.min(row[j - 1] + (a === b ? 0 : LOOKS[a + b] ? 0.45 : 1), row[j] + (a === "L" || a === "R" ? 0.5 : 0.9), next[j - 1] + 0.9);
    }
    row = next;
  }
  return row[got.length] / Math.max(want.length, got.length);
}

// 한 줄의 낱말마다 거리를 한 번만 계산해 둔다
function costTable(tokens) {
  const seen = new Map();
  return (want) => {
    let list = seen.get(want);
    if (!list) seen.set(want, list = tokens.map((t) => (t === "?" ? 0.45 : distance(want, t))));
    return list;
  };
}

// 기대한 칸들을 읽은 낱말에 순서대로 맞춘다. null은 무슨 값이든 되는 칸.
function align(want, weight, count, costs) {
  let row = Array.from({ length: count + 1 }, (_, j) => j * 0.7);
  for (const [c, cell] of want.entries()) {
    const list = cell === null ? null : costs(cell);
    const next = [row[0] + 0.8];
    for (let j = 1; j <= count; j++) next[j] = Math.min(row[j - 1] + (list ? list[j - 1] * weight[c] : 0.05), row[j] + (list ? 0.8 * weight[c] : 0.3), next[j - 1] + 0.7);
    row = next;
  }
  return row[count] / want.length;
}

// 케겔 표의 세 가지 칸 순서
const LAYOUTS = [
  { cells: (v, i) => [i, `${v.l}L`, `${v.r}R`, `${v.n}`, `${v.m}`, `${v.s}`, null, null, `${v.oil}`], weight: [0.3, 1, 1, 1, 0.6, 1, 0, 0, 3] },
  { cells: (v, i) => [i, `${v.l}L`, `${v.r}R`, `${v.n}`, `${v.s}`, `${v.crossed}`, null, null, null, `${v.oil}`], weight: [0.3, 1, 1, 1, 1, 2, 0, 0, 0, 3] },
  { cells: (v, i) => [i, `${v.l}L`, `${v.r}R`, `${v.n}`, `${v.m}`, `${v.s}`, null, null, `${v.crossed}`, null, null, null, `${v.oil}`], weight: [0.3, 1, 1, 1, 0.8, 1, 0, 0, 2, 0, 0, 0, 3] },
];

function readRow(tokens, layout, mics) {
  const costs = costTable(tokens);
  const near = (values, form, from, to, keep) => values.map((x) => [x, Math.min(...costs(form(x)).slice(from, to))]).sort((u, v) => u[1] - v[1]).slice(0, keep).map(([x]) => x);
  const loads = near([0, 1, 2, 3, 4, 5, 6, 7, 8], String, 2, 5, 4), speeds = near(SPEEDS, String, 3, 7, 3);
  const index = tokens[0];
  const seen = new Map();
  for (let l = 1; l <= 18; l++) for (let r = Math.max(1, l - 2); r <= Math.min(18, l + 2); r++) for (const n of loads) for (const m of mics) for (const s of speeds) {
    const crossed = (41 - l - r) * n;
    const v = { l, r, n, m, s, crossed, oil: crossed * m };
    const score = align(layout.cells(v, index), layout.weight, tokens.length, costs) + Math.min(3, Math.abs(l - r)) * 0.02;
    const id = `${l}/${r}/${n}/${m}`;
    if (!(seen.get(id)?.score <= score)) seen.set(id, { ...v, score });
  }
  const ranked = [...seen.values()].sort((u, v) => u.score - v.score).slice(0, 8);
  return { ...ranked[0], sure: tokens.slice(3, 7).includes(String(ranked[0].s)), others: ranked.slice(1) };
}

export function readRows(lines, mics) {
  const tokens = lines.map((l, at) => ({ at, t: l.map((w) => w.replace(/[,\s]/g, "").replace(/(?<=\d{2})\.(?=\d{3}$)|(?<=^\d)\.(?=\d{3}$)/, "").replace(/-/g, " ").trim() || "?").join(" ").split(/\s+/) })).filter(({ t }) => t.filter((x) => x !== "?").length >= 5);
  const tries = LAYOUTS.map((layout) => {
    const rows = tokens.map(({ t, at }) => ({ ...readRow(t, layout, mics), first: t[0], at, t, tail: layout === LAYOUTS[0] ? 2 : 3, speedAt: layout === LAYOUTS[1] ? 4 : 5 })).filter((r) => r.score < 0.36);
    return { rows, value: rows.reduce((s, r) => s + 0.36 - r.score, 0) };
  });
  return inOrder(tries.sort((u, v) => v.value - u.value)[0].rows);
}

// 표 아래의 다른 글이 줄로 잡히기도 한다. 줄 번호가 이어지지 않으면서 잘 안 맞는 줄은 버린다
function inOrder(rows) {
  let next = 1;
  return rows.filter((x, i) => {
    const number = Number(x.first);
    if (i > 0 && number === 1 && next > 2) next = 1;
    if (number !== next && x.score > 0.24) return false;
    next++;
    return true;
  });
}

// 속도 숫자가 흐리면 앞뒤 줄로 정한다. 기계는 전진할수록 빨라지고 후진할수록 느려진다
function settleSpeeds(rows, back) {
  const list = back ? [...rows].reverse() : rows;
  for (const [i, x] of list.entries()) {
    if (x.sure) continue;
    const low = list.slice(0, i).findLast((q) => q.sure || q.guessed)?.s ?? SPEEDS[0], high = list.slice(i + 1).find((q) => q.sure)?.s ?? SPEEDS.at(-1);
    const cost = (s) => distance(String(s), x.t[x.speedAt] ?? "") + Math.abs(s - low) / 1000;
    const fits = SPEEDS.filter((s) => s >= low && s <= high);
    if (fits.length) x.s = fits.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    x.guessed = true;
  }
  return rows;
}

// 줄 합이 표의 총량과 다르면, 가장 그럴듯한 다른 해석으로 한두 줄을 바꾸거나 잘못 잡힌 줄을 뺀다
function reconcile(rows, volume) {
  const gap = rows.reduce((s, x) => s + x.oil, 0) - Math.round(volume * 1000);
  if (Math.abs(gap) < 30) return rows;
  const swaps = rows.flatMap((x, i) => [...x.others.map((o) => ({ i, to: { ...x, ...o }, diff: o.oil - x.oil, price: o.score - x.score })), ...(x.oil ? [{ i, to: null, diff: -x.oil, price: 0.42 - x.score }] : [])]);
  let best = null;
  const offer = (list) => {
    const price = list.reduce((s, w) => s + w.price, 0);
    if (Math.abs(gap + list.reduce((s, w) => s + w.diff, 0)) < 30 && (!best || price < best.price)) best = { list, price };
  };
  for (const [k, a] of swaps.entries()) {
    offer([a]);
    for (const b of swaps.slice(k + 1)) if (a.i !== b.i) offer([a, b]);
  }
  if (!best) return rows;
  const change = new Map(best.list.map((w) => [w.i, w.to]));
  return rows.map((x, i) => (change.has(i) ? change.get(i) && { ...change.get(i), fixed: true } : x)).filter(Boolean);
}

// 후진 줄의 시작 거리: 시작 - 끝이 로드 x 속도 x 0.14피트와 맞는 이웃한 두 숫자를 찾는다
function startOf(row) {
  if (!row) return null;
  const move = row.n * row.s * 0.14;
  const values = row.t.map((x) => Number(x.replace(/[^\d.]/g, "") || NaN)).map((v) => (v > 55 ? v / 10 : v));
  let best = null;
  for (let i = 3; i + 1 < values.length; i++) {
    const miss = Math.abs(values[i] - values[i + 1] - move);
    if (values[i] >= 15 && miss < 1.1 && (!best || miss < best.miss)) best = { miss, at: values[i] };
  }
  return best?.at ?? null;
}

// 표에 적힌 줄마다의 끝 거리. 표에는 시작 거리와 끝 거리가 나란히 적혀 있으므로,
// 앞 줄의 끝과 같은 시작 거리 바로 뒤에 있고 계산한 끝 거리(로드 x 속도 x 0.1408피트)에서 0.3피트 안인 숫자만 받는다.
// 글자 인식이 소수점을 자주 놓쳐 "104"(10.4)나 "7 6"(7.6)처럼 읽히므로 그렇게도 읽어 본다
export function sheetEnds(rows, back, start) {
  let at = start;
  // 한 줄에서 거리로 읽을 수 있는 숫자들: [값, 첫 칸, 끝 칸, 소수점이 있었는지]
  const numbers = (x) => {
    const after = x.t.slice(x.speedAt + 1), found = [];
    after.forEach((token, k) => {
      const digits = token.replace(/[^\d.]/g, "");
      if (!digits || !Number.isFinite(Number(digits))) return;
      if (digits.includes(".")) found.push([Number(digits), k, k, true]);
      else {
        found.push([Number(digits), k, k, false]);
        if (digits.length >= 2) found.push([Number(digits) / 10, k, k, true]);
      }
      if (/^\d{1,2}$/.test(token) && /^\d$/.test(after[k + 1] ?? "")) found.push([Number(`${token}.${after[k + 1]}`), k, k + 1, true]);
    });
    return found;
  };
  const tenth = (v) => Math.round(v * 10) / 10, way = back ? -1 : 1;
  let before = start;
  rows.forEach((x, i) => {
    const mine = at, loads = x.n - (!back && i === 0 ? 1 : 0);
    const want = at + way * loads * x.s * 0.1408;
    const found = numbers(x);
    // 속도가 또렷이 읽힌 줄에 '시작, 끝'이 나란히 적혀 있고 그 차이가 이 줄의 로드 수와 속도로 설명되면, 앞에서 이어 온 계산과 달라도 이 줄을 믿는다.
    // 앞 줄이 통째로 빠져 채운 줄이었다면 그 줄의 끝은 이 줄의 시작이고, 그 거리와 맞는 속도가 하나뿐이면 그 속도다
    if (x.sure && x.t.length && loads > 0) {
      const exact = found.filter((c) => c[3]);
      // 표에는 시작, 끝, 그 사이 거리가 차례로 적혀 있다. 셋이 모두 읽히고 서로 맞을 때만 받는다('끝, 사이 거리'를 '시작, 끝'으로 착각하지 않게)
      const pairs = exact.flatMap((s) => exact.filter((e) => e[1] === s[2] + 1).map((e) => [s[0], e[0], e[2]])).filter(([s, e, last]) => Math.abs(way * (e - s) - loads * x.s * 0.1408) <= 0.15 && exact.some((gap) => gap[1] === last + 1 && Math.abs(gap[0] - Math.abs(e - s)) <= 0.15));
      if (pairs.length === 1 && Math.abs(pairs[0][0] - at) > 0.3) {
        const prev = rows[i - 1];
        if (prev && !prev.t.length) {
          prev.z = tenth(pairs[0][0]);
          const fits = SPEEDS.filter((s) => Math.abs(way * (prev.z - before) - prev.n * s * 0.1408) <= 0.15);
          if (fits.length === 1) prev.s = fits[0];
        }
        x.z = tenth(pairs[0][1]);
        before = tenth(pairs[0][0]);
        at = x.z;
        return;
      }
    }
    before = mine;
    const starts = found.filter(([v]) => Math.abs(v - at) <= 0.3);
    // 끝 거리는 소수점까지 읽힌 값만 받는다. 피트를 정수로만 적는 표의 값은 계산보다 거칠다
    // 시작 거리도 소수점까지 읽힌 것이어야 한다. 정수 표의 '끝 2, 피트 2'를 2.2로 붙여 읽지 않게
    const ends = found.filter(([v, from, , exact]) => exact && v >= 0 && v <= 60 && starts.some((s) => s[3] && s[2] + 1 === from));
    const nearest = (target) => ends.map((c) => [Math.abs(c[0] - target), c[0]]).sort((a, b) => a[0] - b[0])[0];
    const best = nearest(want);
    if (best && best[0] <= 0.3) x.z = Math.round(best[1] * 10) / 10;
    else {
      // 속도가 흐리게 읽힌 줄에서, 지금 속도로는 맞는 끝 거리가 없는데 다른 속도 하나만 표의 거리와 맞으면 속도를 잘못 읽은 것이다
      // 속도를 바꾸는 것은 '시작, 끝, 사이 거리' 세 숫자가 모두 읽히고 서로 맞는 끝 거리가 있을 때만 한다
      const all = found.filter((c) => c[3]), sure3 = ends.filter((c) => all.some((gap) => gap[1] === c[2] + 1 && Math.abs(gap[0] - Math.abs(c[0] - at)) <= 0.3));
      const near3 = (target) => sure3.map((c) => [Math.abs(c[0] - target), c[0]]).sort((a, b) => a[0] - b[0])[0];
      const fits = x.sure ? [] : SPEEDS.filter((s) => s !== x.s).map((s) => [s, near3(at + (back ? -1 : 1) * loads * s * 0.1408)]).filter(([, hit]) => hit && hit[0] <= 0.15);
      if (loads > 0 && fits.length === 1) { x.s = fits[0][0]; x.z = Math.round(fits[0][1][1] * 10) / 10; x.guessed = true; }
    }
    at = x.z ?? Math.round(want * 10) / 10;
  });
  return rows;
}

function headerOf(text) {
  const t = text.replace(/,/g, ".").replace(/[ \t]+/g, " ").replace(/([\dAO]{2})\s*FEET/gi, (m) => m.replace(/A/g, "4").replace(/O/g, "0"));
  // 소수점을 놓치면 299처럼 읽힌다
  const pick = (re, lo, hi) => {
    const m = t.match(re);
    let v = m ? Number(m[1]) : NaN;
    while (v > hi && !m[1].includes(".")) v /= 10;
    return v >= lo && v <= hi ? v : null;
  };
  const found = {
    length: pick(/distance[^\d\n]{0,12}(\d{2})/i, 30, 55),
    drop: pick(/(?:drop brush|brush drop)[^\d\n]{0,12}(\d{2})/i, 10, 55),
    volume: pick(/volume[^\d\n]{0,14}(\d{2,4}(?:\.\d+)?)/i, 10, 45),
    forward: pick(/forward(?: oil total)?[^\d\n]{0,12}(\d{1,2}(?:\.\d+)?)\s*m/i, 1, 40),
    reverse: pick(/reverse(?: oil total)?[^\d\n]{0,12}(\d{1,2}(?:\.\d+)?)\s*m/i, 1, 40),
  };
  if (!found.volume && found.forward && found.reverse) found.volume = Math.round((found.forward + found.reverse) * 100) / 100;
  return found;
}

let ready = null;
// 한 번 못 받았다고 그 실패를 붙들고 있으면 연결이 돌아와도 새로 고치기 전에는 계속 실패한다
const engine = () => ready ??= import(TESSERACT).then((m) => (m.default ?? m).createWorker("eng")).catch((err) => { ready = null; throw err; });

export async function readPatternPhoto(file, onStep = () => {}) {
  onStep("사진에서 표를 찾는 중이에요.");
  const img = await createImageBitmap(file);
  const page = loadGray(img);
  const rows = tableRows(blobs(inkOf(page), page.w, page.h));
  if (!rows.length) return { header: {}, f: [], r: [], readable: false };
  onStep("글자를 읽는 중이에요. 처음에는 조금 걸려요.");
  const worker = await engine();
  await worker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1", tessedit_char_whitelist: "0123456789LR.,- " });
  const lines = wordsOf((await worker.recognize(sheetOf(page.canvas, rows))).data.symbols, rows);
  await worker.setParameters({ tessedit_char_whitelist: "" });
  const firstRow = readRows(lines, [50])[0];
  const below = firstRow ? rows[firstRow.at].mid - 40 : page.h * 0.4;
  const above = Math.max(0, below - page.w * 0.48);
  const header = {};
  for (const width of [1800, 1300, 2600]) {
    const top = Object.assign(document.createElement("canvas"), { width, height: Math.round((below - above) * width / page.w) });
    const ctx = top.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(page.canvas, 0, above, page.w, below - above, 0, 0, top.width, top.height);
    const found = headerOf((await worker.recognize(top)).data.text);
    for (const key of Object.keys(found)) header[key] ??= found[key];
    if (header.volume) break;
  }
  const total = (list) => list.reduce((s, x) => s + x.oil, 0) / 1000;
  // 보드당 오일량은 대개 한 값이다. 합이 안 맞으면 줄마다 다른 표로 본다.
  let list = readRows(lines, [50]);
  if (!header.volume || Math.abs(total(list) - header.volume) > 0.06) {
    const mixed = readRows(lines, [50, 35, 40, 45, 55, 60]);
    if (header.volume ? Math.abs(total(mixed) - header.volume) < Math.abs(total(list) - header.volume) : mixed.length > list.length) list = mixed;
  }
  // 번호가 다시 1로 돌아가는 곳부터 후진. 전진과 후진 합계가 따로 적혀 있으면 따로 맞춘다
  const turnOf = (rows) => rows.findIndex((x, i) => i > 0 && Number(x.first) === 1);
  const split = turnOf(list), parts = header.volume && header.forward && header.reverse && Math.abs(header.forward + header.reverse - header.volume) < 0.06;
  if (parts && split > 0) list = [...reconcile(list.slice(0, split), header.forward), ...reconcile(list.slice(split), header.reverse)];
  else if (header.volume) list = reconcile(list, header.volume);
  const feet = (row, back) => {
    let v = Number((row?.t.at(-back) ?? "").replace(/[^\d.]/g, ""));
    if (v > 55) v /= 10;
    return v >= 10 && v <= 55 ? Math.round(v) : null;
  };
  // 한 줄이 통째로 안 읽힐 때가 있다. 줄 번호가 딱 한 곳에서 하나 건너뛰고, 전진·후진 합계에서 모자란 오일량이
  // 이웃한 두 줄 사이의 보드(좌우 같은 보드) 한 줄로만 설명되면 그 줄을 채우고 확인 표시를 한다. 속도는 앞 줄의 것을 쓴다
  const fillGap = (part, target) => {
    const short = Math.round(target * 1000) - part.reduce((s, x) => s + x.oil, 0);
    const gaps = part.map((x, i) => i).filter((i) => i + 1 < part.length && Number(part[i + 1].first) - Number(part[i].first) === 2);
    if (short < 100 || gaps.length !== 1) return part;
    const a = part[gaps[0]], b = part[gaps[0] + 1], fits = [];
    for (let board = Math.min(a.l, b.l); board <= Math.max(a.l, b.l); board++) for (let n = 1; n <= 4; n++) if (Math.abs(n * a.m * (41 - 2 * board) - short) < 30) fits.push({ board, n });
    if (fits.length !== 1) return part;
    const row = { l: fits[0].board, r: fits[0].board, n: fits[0].n, m: a.m, s: a.s, oil: short, score: 0.3, guessed: true, sure: true, first: String(Number(a.first) + 1), t: [], speedAt: a.speedAt, others: [] };
    return [...part.slice(0, gaps[0] + 1), row, ...part.slice(gaps[0] + 1)];
  };
  const cut = turnOf(list);
  if (parts && cut > 0) list = [...fillGap(list.slice(0, cut), header.forward), ...fillGap(list.slice(cut), header.reverse)];
  const turn = turnOf(list);
  settleSpeeds(turn < 0 ? list : list.slice(0, turn), false);
  if (turn > 0) settleSpeeds(list.slice(turn), true);
  const forward = turn < 0 ? list : list.slice(0, turn);
  header.length ??= feet(forward.at(-1), forward.at(-1)?.tail) >= 30 ? feet(forward.at(-1), forward.at(-1).tail) : null;
  let moved = 0;
  header.drop = null;
  for (const x of turn < 0 ? [] : list.slice(turn).filter((q) => q.n > 0)) {
    const start = startOf(x);
    if (start) { header.drop = Math.round(start + moved); break; }
    moved += x.n * x.s * 0.14;
  }
  if (header.length && header.drop > header.length) header.drop = null;
  sheetEnds((turn < 0 ? list : list.slice(0, turn)).filter((x) => x.n > 0), false, 0);
  if (turn > 0 && header.drop) sheetEnds(list.slice(turn).filter((x) => x.n > 0), true, header.drop);
  const swapped = list.filter((x) => x.fixed).length;
  const settled = header.volume && Math.abs(total(list) - header.volume) < 0.06;
  const clean = (part) => part.filter((x) => x.n > 0).map(({ l, r, n, m, s, z, score, guessed }) => ({ l, r, n, m, s, ...(z !== undefined && { z }), check: Boolean(guessed) || swapped > 0 || l !== r || score > (settled ? 0.22 : 0.12) }));
  const f = clean(turn < 0 ? list : list.slice(0, turn)), r = clean(turn < 0 ? [] : list.slice(turn));
  // 시험한 사진에서 잘 읽힌 것은 평균 점수가 0.162 이하, 크게 틀린 것은 0.181 이상이었다.
  // 총 오일량을 못 읽으면 틀린 줄이 있어도 점수로는 가려낼 수 없어 받지 않는다.
  const doubt = list.reduce((s, x) => s + x.score, 0) / list.length;
  const readable = f.length + r.length > 1 && doubt < 0.17 && swapped < 2 && Math.abs(total(list) - header.volume) < 0.06;
  return { header, f, r, readable, swapped };
}
