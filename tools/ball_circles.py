# 공 사진마다 공의 원(중심, 반지름)을 찾고, 배경이 보이는 사진만 data/photos.json에 저장한다.
# 사이트는 그 원만 보여 주므로 배경과 그림자가 사라진다. 사진 파일은 바꾸지 않는다.
# 값은 사진 너비를 1로 본 [x, y, r]. 다시 실행하면 새 사진과 주소가 바뀐 사진만 처리한다.
import io
import json
import math
import sys
import urllib.parse
import urllib.request
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "photos.json"
STATE = ROOT / "_공사진_원.json"
SIZE = 320
MIN_COVER = 0.55
AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"


def download(url):
    safe = urllib.parse.quote(url, safe=":/?&=%#+,;@~!$'()*")
    with urllib.request.urlopen(urllib.request.Request(safe, headers={"User-Agent": AGENT}), timeout=20) as res:
        return res.read()


def edge_points(pixels):
    """배경이 아닌 부분의 바깥 테두리 점. 투명 배경이면 투명도로, 아니면 가장자리 색으로 배경을 정한다."""
    h, w = pixels.shape[:2]
    alpha, rgb = pixels[..., 3], pixels[..., :3]
    if (alpha < 40).mean() > 0.05:
        mask = alpha > 225
    else:
        rim = np.concatenate([rgb[:3].reshape(-1, 3), rgb[-3:].reshape(-1, 3), rgb[:, :3].reshape(-1, 3), rgb[:, -3:].reshape(-1, 3)])
        mask = np.abs(rgb - np.median(rim, axis=0)).max(axis=2) > 22
    points = []
    for y in range(h):
        xs = np.flatnonzero(mask[y])
        if len(xs) > 4:
            points += [(xs[0], y), (xs[-1], y)]
    for x in range(w):
        ys = np.flatnonzero(mask[:, x])
        if len(ys) > 4:
            points += [(x, ys[0]), (x, ys[-1])]
    return np.array(points, np.float32).reshape(-1, 2)


def cover(points, x, y, r, tolerance):
    """원 둘레 72칸 가운데 테두리 점이 있는 칸의 비율"""
    near = np.abs(np.hypot(points[:, 0] - x, points[:, 1] - y) - r) < tolerance
    angle = np.arctan2(points[near, 1] - y, points[near, 0] - x) + math.pi
    return len(np.unique((angle / (2 * math.pi) * 72).astype(int) % 72)) / 72, near


def find_circle(pixels):
    h, w = pixels.shape[:2]
    points = edge_points(pixels)
    if len(points) < 60:
        return None
    # 점 세 개로 만든 원 가운데 테두리를 가장 많이 덮는 것. 코어 그림과 그림자는 원에 안 맞아 무시된다.
    picks = points[np.random.default_rng(1).integers(0, len(points), (3000, 3))]
    a, b, c = picks[:, 0], picks[:, 1], picks[:, 2]
    d = 2 * (a[:, 0] * (b[:, 1] - c[:, 1]) + b[:, 0] * (c[:, 1] - a[:, 1]) + c[:, 0] * (a[:, 1] - b[:, 1]))
    ok = np.abs(d) > 200
    a, b, c, d = a[ok], b[ok], c[ok], d[ok]
    a2, b2, c2 = (a ** 2).sum(1), (b ** 2).sum(1), (c ** 2).sum(1)
    x = (a2 * (b[:, 1] - c[:, 1]) + b2 * (c[:, 1] - a[:, 1]) + c2 * (a[:, 1] - b[:, 1])) / d
    y = (a2 * (c[:, 0] - b[:, 0]) + b2 * (a[:, 0] - c[:, 0]) + c2 * (b[:, 0] - a[:, 0])) / d
    r = np.hypot(a[:, 0] - x, a[:, 1] - y)
    short = min(w, h)
    good = (r > short * 0.18) & (r < short * 0.56) & (x > 0) & (x < w) & (y > 0) & (y < h)
    x, y, r = x[good][:900], y[good][:900], r[good][:900]
    if not len(r):
        return None
    best = int(np.argmax([cover(points, *circle, 1.6)[0] for circle in zip(x, y, r)]))
    cx, cy, cr = x[best], y[best], r[best]
    for _ in range(3):
        near = points[cover(points, cx, cy, cr, 2.0)[1]]
        cx, cy, k = np.linalg.lstsq(np.c_[2 * near, np.ones(len(near))], (near ** 2).sum(1), rcond=None)[0]
        cr = math.sqrt(max(1, k + cx * cx + cy * cy))
    return cx, cy, cr, cover(points, cx, cy, cr, 1.6)[0]


def find_by_rim(pixels):
    """배경 색이 고르지 않은 사진용. 원의 바로 안쪽과 바깥쪽 색이 둘레 전체에서 가장 크게 달라지는 원을 찾는다."""
    h, w = pixels.shape[:2]
    padded = np.pad(pixels[..., :3], ((1, 1), (1, 1), (0, 0)), mode="edge")
    soft = sum(padded[1 + dy:1 + dy + h, 1 + dx:1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
    angles = np.linspace(0, 2 * math.pi, 120, endpoint=False)
    short = min(w, h)

    def ring(cx, cy, r):
        x, y = cx[:, None] + r[:, None] * np.cos(angles), cy[:, None] + r[:, None] * np.sin(angles)
        inside = (x >= 0) & (x < w - 0.5) & (y >= 0) & (y < h - 0.5)
        return soft[np.clip(np.rint(y), 0, h - 1).astype(int), np.clip(np.rint(x), 0, w - 1).astype(int)], inside

    def search(xs, ys, rs):
        best = (-1, None, 0)
        grid = np.stack(np.meshgrid(xs, ys, rs, indexing="ij"), -1).reshape(-1, 3)
        for part in np.array_split(grid, max(1, len(grid) // 4000)):
            cx, cy, r = part.T
            (inner, _), (outer, inside) = ring(cx, cy, r - 2.5), ring(cx, cy, r + 2.5)
            step = np.abs(inner - outer).max(axis=2) * inside
            # 로고 속의 작은 원보다 공의 큰 원을 고르도록 크기를 조금 반영한다
            score = np.minimum(step, 45).mean(axis=1) * r ** 0.4
            i = int(np.argmax(score))
            if score[i] > best[0]:
                best = (score[i], part[i], (step[i] > 9).mean())
        return best

    reach = np.linspace(-short * 0.16, short * 0.16, 17)
    _, (x, y, r), _ = search(w / 2 + reach, h / 2 + reach, np.arange(short * 0.26, short * 0.53, 2))
    near = np.arange(-3, 3.1, 1)
    _, (x, y, r), covered = search(x + near, y + near, r + np.arange(-3, 3.1, 0.5))
    return x, y, r, covered


def work(job):
    ball_id, url = job
    try:
        image = Image.open(io.BytesIO(download(url))).convert("RGBA")
        scale = SIZE / max(image.size)
        small = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.LANCZOS)
        pixels = np.asarray(small).astype(np.float32)
        found = find_circle(pixels)
        if not found or found[3] < MIN_COVER:
            found = find_by_rim(pixels)
            if found[3] < 0.9:
                return ball_id, {"url": url, "error": "원을 찾지 못함"}
        x, y, r, covered = (float(v) for v in found)
        return ball_id, {"url": url, "circle": [round(v / small.width, 4) for v in (x, y, r)], "ratio": round(small.height / small.width, 4), "cover": round(covered, 2)}
    except Exception as error:
        return ball_id, {"url": url, "error": repr(error)[:120]}


def background_shows(entry):
    """사이트는 사진 한가운데를 동그랗게 자른다. 공이 그 원을 채우지 못하면 배경이 보인다."""
    x, y, r = entry["circle"]
    half = min(1, entry["ratio"]) / 2
    return r < half * 0.985 or math.hypot(x - 0.5, y - entry["ratio"] / 2) > half * 0.015


def save(state):
    STATE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    OUT.write_text(json.dumps({k: v["circle"] for k, v in state.items() if v.get("cover", 0) >= MIN_COVER and background_shows(v)}, separators=(",", ":")), encoding="utf-8")


def main():
    balls = json.loads((ROOT / "data" / "balls.json").read_text(encoding="utf-8"))["balls"]
    balls = [b for b in balls if b.get("photo") and (b["group"] != "기타 브랜드" or b["brand"] in ("Lord Field", "Swag", "Lane Masters", "Legends"))]
    balls.sort(key=lambda b: b.get("released") or b.get("usbc") or "", reverse=True)
    old = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    state = {b["id"]: old[b["id"]] for b in balls if old.get(b["id"], {}).get("url") == b["photo"] and old[b["id"]].get("cover", 0) >= MIN_COVER}
    jobs = [(b["id"], b["photo"]) for b in balls if b["id"] not in state]
    print(f"처리할 사진 {len(jobs)}장, 이미 있는 것 {len(state)}장", flush=True)
    with Pool(8) as pool:
        for i, (ball_id, result) in enumerate(pool.imap_unordered(work, jobs), 1):
            state[ball_id] = result
            if i % 400 == 0 or i == len(jobs):
                save(state)
                print(f"진행 {i}/{len(jobs)}", flush=True)
    save(state)
    weak = [v for v in state.values() if v.get("cover", 0) < MIN_COVER]
    fixed = json.loads(OUT.read_text(encoding="utf-8"))
    print(f"완료: 원 찾음 {len(state) - len(weak)}, 그중 배경이 보여 고친 것 {len(fixed)}, 못 찾음 {len(weak)}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
