"""Retrospectiva do ano da Brax (formato 'top clientes', 9:16). python3 video/retro/retro.py dados.json saida.mp4"""
import json, math, random, subprocess, sys, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ANTON = str(ROOT / "video/news_assets/Anton-Regular.ttf")
POP_B = str(ROOT / "video/engine/assets/fonts/Poppins-Bold.ttf")
POP_M = str(ROOT / "video/engine/assets/fonts/Poppins-Medium.ttf")
W, H, FPS = 1080, 1920, 30
RED, BLACK, GOLD, WHITE, PINK, CREAM = (227, 38, 46), (17, 17, 17), (255, 199, 44), (255, 255, 255), (255, 120, 170), (248, 240, 225)
_fc = {}
def F(path, size):
    k = (path, size)
    if k not in _fc: _fc[k] = ImageFont.truetype(path, size)
    return _fc[k]

def ease(t): t = max(0.0, min(1.0, t)); return 1 - (1 - t) ** 3
def back(t):
    t = max(0.0, min(1.0, t)); c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2

def text(d, xy, s, font, fill, anchor="mm", alpha=1.0, img=None):
    if alpha <= 0: return
    if alpha >= 1: d.text(xy, s, font=font, fill=fill, anchor=anchor); return
    layer = Image.new("RGBA", (W, H)); ImageDraw.Draw(layer).text(xy, s, font=font, fill=fill + (int(255 * alpha),), anchor=anchor)
    img.alpha_composite(layer)

def fit(s, path, size, maxw):
    while size > 20 and F(path, size).getlength(s) > maxw: size -= 4
    return F(path, size)

def blobs(img, t, cols, seed):
    """Formas grandes girando no fundo (o 'jeito retrospectiva')."""
    rnd = random.Random(seed); d = ImageDraw.Draw(img)
    for i, c in enumerate(cols):
        r = rnd.randint(380, 620); a = t * (0.35 + 0.15 * i) + i * 2.1
        cx = W / 2 + math.cos(a) * rnd.randint(250, 450); cy = H / 2 + math.sin(a * 1.3) * rnd.randint(500, 800)
        kind = i % 3
        if kind == 0: d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c)
        elif kind == 1:
            pts = [(cx + r * math.cos(a + k * 2 * math.pi / 3), cy + r * math.sin(a + k * 2 * math.pi / 3)) for k in range(3)]; d.polygon(pts, fill=c)
        else:
            pts = []
            for k in range(16):
                rr = r if k % 2 == 0 else r * 0.55; aa = a * 0.7 + k * math.pi / 8
                pts.append((cx + rr * math.cos(aa), cy + rr * math.sin(aa)))
            d.polygon(pts, fill=c)

def bg(t, base, cols, seed):
    img = Image.new("RGBA", (W, H), base + (255,)); blobs(img, t, cols, seed)
    return img

def num(n): return f"{int(round(n)):,}".replace(",", ".")

# ---------- cenas: (duração, função(t, dur) -> Image) ----------
def scenes(D):
    S = []
    year = D["year"]

    def intro(t, dur):
        img = bg(t, BLACK, [RED, GOLD], 1); d = ImageDraw.Draw(img)
        k = ease(t / 0.6)
        text(d, (W / 2, 600 - 80 * (1 - k)), "SUA", F(ANTON, 150), WHITE, alpha=k, img=img)
        text(d, (W / 2, 780 - 80 * (1 - ease((t - .15) / .6))), "RETRO", F(ANTON, 260), WHITE, alpha=ease((t - .15) / .6), img=img)
        text(d, (W / 2, 1020 - 80 * (1 - ease((t - .3) / .6))), "BRAX", F(ANTON, 260), GOLD, alpha=ease((t - .3) / .6), img=img)
        s = back((t - .7) / .5)
        if s > 0:
            lay = Image.new("RGBA", (W, H)); ld = ImageDraw.Draw(lay)
            ld.rounded_rectangle([W / 2 - 260, 1200, W / 2 + 260, 1400], 40, fill=WHITE)
            ld.text((W / 2, 1300), str(year), font=F(ANTON, 170), fill=RED, anchor="mm")
            lay = lay.rotate(-6 * s, center=(W / 2, 1300)); img.alpha_composite(lay)
        text(d, (W / 2, 1600), "os clientes que mais", F(POP_B, 54), WHITE, alpha=ease((t - 1.1) / .5), img=img)
        text(d, (W / 2, 1675), "colecionaram pins", F(POP_B, 54), WHITE, alpha=ease((t - 1.2) / .5), img=img)
        return img
    S.append((3.6, intro))

    def numbers(t, dur):
        img = bg(t, RED, [(200, 25, 35), (245, 70, 60)], 2); d = ImageDraw.Draw(img)
        text(d, (W / 2, 330), f"EM {year}, VOCÊS LEVARAM", fit(f"EM {year}, VOCÊS LEVARAM", ANTON, 90, 960), WHITE, alpha=ease(t / .4), img=img)
        p = D["pins"] * ease((t - .3) / 1.6)
        text(d, (W / 2, 720), num(p), F(ANTON, 330), GOLD, alpha=ease((t - .3) / .3), img=img)
        text(d, (W / 2, 950), "PINS", F(ANTON, 150), WHITE, alpha=ease((t - .5) / .4), img=img)
        rows = [(num(D["customers"]), "colecionadores"), (num(D["orders"]), "pedidos"), (f'{len(D.get("states", []) ) or 27}', "estados")]
        rows = rows[:2]
        for i, (a, b) in enumerate(rows):
            k = ease((t - 1.6 - i * .35) / .5)
            y = 1260 + i * 230
            text(d, (W / 2 - 40 + 60 * (1 - k), y), a, F(ANTON, 150), BLACK, anchor="rm", alpha=k, img=img)
            text(d, (W / 2 + 0 + 60 * (1 - k), y + 10), b, F(POP_B, 64), WHITE, anchor="lm", alpha=k, img=img)
        return img
    S.append((4.4, numbers))

    def toppin(t, dur):
        img = bg(t, GOLD, [(255, 215, 90), (240, 170, 20)], 3); d = ImageDraw.Draw(img)
        name, q = D["top_product"]
        text(d, (W / 2, 380), "O PIN DO ANO", F(ANTON, 140), BLACK, alpha=ease(t / .4), img=img)
        s = back((t - .4) / .6)
        if s > 0:
            lay = Image.new("RGBA", (W, H)); ld = ImageDraw.Draw(lay)
            ld.rounded_rectangle([90, 640, W - 90, 1180], 50, fill=BLACK)
            lines = name.upper().split("\n")
            for i, ln in enumerate(lines):
                ld.text((W / 2, 820 + i * 170 - (len(lines) - 1) * 60), ln, font=fit(ln, ANTON, 150, 820), fill=WHITE, anchor="mm")
            sc = 0.6 + 0.4 * s
            lay = lay.resize((int(W * sc), int(H * sc))); full = Image.new("RGBA", (W, H))
            full.paste(lay, (int((W - W * sc) / 2), int((910 - 910 * sc))), lay); full = full.rotate(3 * (1 - min(1, s)), center=(W / 2, 910)); img.alpha_composite(full)
        k = ease((t - 1.2) / .6)
        text(d, (W / 2, 1400), num(q * k), F(ANTON, 240), RED, alpha=k, img=img)
        text(d, (W / 2, 1580), "unidades vendidas", F(POP_B, 64), BLACK, alpha=k, img=img)
        return img
    S.append((4.0, toppin))

    def countdown(t, dur):
        img = bg(t, BLACK, [(40, 40, 40), (60, 20, 22)], 4); d = ImageDraw.Draw(img)
        text(d, (W / 2, 720), "AGORA O", F(ANTON, 130), WHITE, alpha=ease(t / .4), img=img)
        text(d, (W / 2, 960), "TOP 5", F(ANTON, 300), GOLD, alpha=ease((t - .3) / .4), img=img)
        text(d, (W / 2, 1200), "de quem mais comprou", F(POP_B, 60), WHITE, alpha=ease((t - .6) / .4), img=img)
        return img
    S.append((2.4, countdown))

    pal = {5: (PINK, BLACK), 4: ((60, 140, 255), WHITE), 3: (CREAM, RED), 2: (RED, WHITE), 1: (GOLD, BLACK)}
    for c in D["top"]:
        rank = c["rank"]; base, fg = pal[rank]; acc = RED if base in (GOLD, CREAM) else GOLD
        def card(t, dur, c=c, rank=rank, base=base, fg=fg, acc=acc):
            img = bg(t, base, [tuple(max(0, x - 25) for x in base), tuple(min(255, x + 25) for x in base)], 10 + rank); d = ImageDraw.Draw(img)
            if rank == 1 and t > 1.0:
                rnd = random.Random(7)
                for i in range(90):
                    x0 = rnd.uniform(0, W); sp = rnd.uniform(500, 900); y0 = -50 + (t - 1.0 - rnd.uniform(0, .8)) * sp
                    if 0 < y0 < H:
                        col = rnd.choice([RED, WHITE, BLACK, (60, 140, 255)]); a = t * rnd.uniform(3, 8)
                        w2, h2 = 14 * abs(math.cos(a)) + 4, 26
                        d.rectangle([x0 - w2, y0 - h2 / 2, x0 + w2, y0 + h2 / 2], fill=col)
            s = back(t / .5)
            lay = Image.new("RGBA", (W, H)); ld = ImageDraw.Draw(lay)
            ld.text((W / 2, 470), f"#{rank}", font=F(ANTON, 420), fill=acc if rank != 1 else RED, anchor="mm")
            sc = max(0.01, s); lay2 = lay.resize((max(1, int(W * sc)), max(1, int(H * sc))))
            full = Image.new("RGBA", (W, H)); full.paste(lay2, (int((W - W * sc) / 2), int(470 - 470 * sc)), lay2); img.alpha_composite(full)
            k = ease((t - .35) / .5)
            text(d, (W / 2 + 120 * (1 - k), 870), c["name"].upper(), fit(c["name"].upper(), ANTON, 190, 960), fg, alpha=k, img=img)
            text(d, (W / 2, 1010), c["place"], F(POP_M, 52), fg, alpha=ease((t - .55) / .5), img=img)
            k2 = ease((t - .9) / 1.0)
            y = 1230
            text(d, (W / 2, y), num(c["pins"] * k2), F(ANTON, 230), fg, alpha=ease((t - .9) / .3), img=img)
            text(d, (W / 2, y + 160), "pins" + (f" em {c['orders']} pedidos" if c["orders"] > 1 else " num pedido só"), F(POP_B, 56), fg, alpha=ease((t - 1.1) / .4), img=img)
            k3 = ease((t - 1.8) / .5)
            if k3 > 0:
                txt = "favorito: " + c["fav"]
                fnt = fit(txt, POP_B, 48, 900)
                wv = fnt.getlength(txt) + 70
                lay = Image.new("RGBA", (W, H)); ld = ImageDraw.Draw(lay)
                ld.rounded_rectangle([W / 2 - wv / 2, 1560, W / 2 + wv / 2, 1660], 50, fill=fg + (int(255 * k3),))
                ld.text((W / 2, 1610), txt, font=fnt, fill=base + (int(255 * k3),), anchor="mm"); img.alpha_composite(lay)
            return img
        S.append((3.8 if rank > 1 else 4.8, card))

    def final(t, dur):
        img = bg(t, RED, [(200, 25, 35), (245, 70, 60)], 30); d = ImageDraw.Draw(img)
        text(d, (W / 2, 300), "SEU TOP 5", F(ANTON, 150), WHITE, alpha=ease(t / .4), img=img)
        for i, c in enumerate(sorted(D["top"], key=lambda c: c["rank"])):
            k = ease((t - .3 - i * .15) / .45); y = 560 + i * 200
            lay = Image.new("RGBA", (W, H)); ld = ImageDraw.Draw(lay)
            ld.rounded_rectangle([90, y - 80, W - 90, y + 80], 36, fill=(BLACK if i else GOLD) + (int(255 * k),))
            ld.text((170, y), str(c["rank"]), font=F(ANTON, 110), fill=((GOLD if i else RED) + (int(255 * k),)), anchor="mm")
            ld.text((260, y - 4), c["name"].upper(), font=fit(c["name"].upper(), ANTON, 90, 470), fill=((WHITE if i else BLACK) + (int(255 * k),)), anchor="lm")
            ld.text((W - 130, y), c["place"].split(" · ")[-1], font=F(POP_B, 46), fill=((WHITE if i else BLACK) + (int(255 * k),)), anchor="rm")
            off = int(80 * (1 - k)); img.alpha_composite(lay, (off, 0))
        text(d, (W / 2, 1600), "OBRIGADO POR COLECIONAR", fit("OBRIGADO POR COLECIONAR", ANTON, 90, 960), WHITE, alpha=ease((t - 1.3) / .5), img=img)
        text(d, (W / 2, 1720), "com a gente! Será você em " + str(year + 1) + "?", F(POP_B, 52), GOLD, alpha=ease((t - 1.5) / .5), img=img)
        return img
    S.append((5.0, final))
    return S

def music(path, dur, bpm=118):
    sr = 44100; n = int(sr * dur); out = np.zeros(n); beat = 60 / bpm; t = np.arange(n) / sr
    def env(x, a, d): return np.exp(-x / d) * (1 - np.exp(-x / a))
    for b in range(int(dur / beat) + 1):
        s0 = int(b * beat * sr)
        L = min(n - s0, int(.35 * sr))
        if L <= 0: break
        x = np.arange(L) / sr
        out[s0:s0 + L] += .9 * np.sin(2 * np.pi * (50 + 90 * np.exp(-x * 30)) * x) * np.exp(-x * 9)  # bumbo
        if b % 2 == 1: out[s0:s0 + L] += .35 * np.random.uniform(-1, 1, L) * np.exp(-x * 22)  # palma
        h0 = s0 + int(beat / 2 * sr); Lh = min(n - h0, int(.05 * sr))
        if Lh > 0: out[h0:h0 + Lh] += .12 * np.random.uniform(-1, 1, Lh) * np.exp(-np.arange(Lh) / sr * 80)
    chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]
    bar = beat * 4
    for i in range(int(dur / bar) + 1):
        ch = chords[i % 4]
        for k in range(8):
            s0 = int((i * bar + k * beat / 2) * sr); L = min(n - s0, int(beat / 2 * sr))
            if L <= 0: continue
            x = np.arange(L) / sr; m = ch[(k * 2 + (k // 4)) % 3] + 12
            f = 440 * 2 ** ((m - 69) / 12)
            out[s0:s0 + L] += .16 * np.sign(np.sin(2 * np.pi * f * x)) * env(x, .005, .12)
        s0 = int(i * bar * sr); L = min(n - s0, int(bar * sr))
        if L > 0:
            x = np.arange(L) / sr; f = 440 * 2 ** ((ch[0] - 24 - 69) / 12)
            out[s0:s0 + L] += .3 * np.sin(2 * np.pi * f * x) * (0.6 + .4 * np.sign(np.sin(2 * np.pi * x / beat)))
    fade = np.minimum(1, (dur - t) / 1.5); out *= np.clip(fade, 0, 1)
    out = np.tanh(out * 1.2) * .7
    with wave.open(str(path), "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((out * 32767).astype(np.int16).tobytes())

def main():
    D = json.load(open(sys.argv[1])); outp = sys.argv[2]; preview = "--frames" in sys.argv
    S = scenes(D); total = sum(s[0] for s in S)
    tmp = Path(outp).with_suffix(""); tmp.mkdir(exist_ok=True)
    if preview:
        t0 = 0
        for i, (dur, fn) in enumerate(S):
            fn(dur * .85, dur).convert("RGB").resize((360, 640)).save(tmp / f"s{i}.png"); t0 += dur
        return
    music(tmp / "m.wav", total)
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-i", str(tmp / "m.wav"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "veryfast", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", outp], stdin=subprocess.PIPE)
    for dur, fn in S:
        for f in range(int(dur * FPS)):
            t = f / FPS; im = fn(t, dur)
            if t < .18:  # flash de entrada
                a = 1 - t / .18; im = Image.blend(im.convert("RGB"), Image.new("RGB", (W, H), WHITE), a * .6)
            ff.stdin.write(im.convert("RGB").tobytes())
    ff.stdin.close(); ff.wait()

if __name__ == "__main__":
    main()
