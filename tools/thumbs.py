# 목록에 쓰는 작은 공 사진을 thumbs/<공 id>.webp로 만든다. 배경이 보이는 사진은 data/photos.json의 원대로 자른다.
# 다시 실행하면 새 사진과 주소나 원이 바뀐 사진만 만든다. ball_circles.py를 먼저 돌려야 한다.
import io
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ball_circles import OUT as CIRCLES, ROOT, STATE as PHOTOS, download

THUMBS = ROOT / "thumbs"
DONE = ROOT / "_축소본.json"
SIDE = 400
TILE = (29, 29, 31)


def shrink(raw, circle):
    image = Image.open(io.BytesIO(raw)).convert("RGBA")
    w, h = image.size
    if circle:
        x, y, r = circle[0] * w, circle[1] * w, circle[2] * w * 0.985
    else:
        x, y, r = w / 2, h / 2, min(w, h) / 2
    image = image.crop(tuple(round(v) for v in (x - r, y - r, x + r, y + r)))
    image.thumbnail((SIDE, SIDE), Image.LANCZOS)
    flat = Image.new("RGB", image.size, TILE)
    flat.paste(image, mask=image.getchannel("A"))
    out = io.BytesIO()
    flat.save(out, "WEBP", quality=78, method=5)
    return out.getvalue()


def main():
    photos = json.loads(PHOTOS.read_text(encoding="utf-8"))
    circles = json.loads(CIRCLES.read_text(encoding="utf-8"))
    done = json.loads(DONE.read_text(encoding="utf-8")) if DONE.exists() else {}
    THUMBS.mkdir(exist_ok=True)
    key = lambda i: [photos[i]["url"], circles.get(i)]
    jobs = [i for i in photos if done.get(i) != key(i) or not (THUMBS / f"{i}.webp").exists()]

    def work(i):
        try:
            (THUMBS / f"{i}.webp").write_bytes(shrink(download(photos[i]["url"]), circles.get(i)))
            return i, None
        except Exception as error:
            return i, repr(error)[:100]

    failed = {}
    with ThreadPoolExecutor(8) as pool:
        for i, error in pool.map(work, jobs):
            if error:
                failed[i] = error
            else:
                done[i] = key(i)
    for old in THUMBS.glob("*.webp"):
        if old.stem not in photos:
            old.unlink()
    DONE.write_text(json.dumps(done, ensure_ascii=False), encoding="utf-8")
    print(f"완료: 만든 것 {len(jobs) - len(failed)}, 실패 {len(failed)} {list(failed.items())[:5]}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
