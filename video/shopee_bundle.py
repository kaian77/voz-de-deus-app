"""Vídeo 9:16 da Oferta Combinada da Shopee ("leve 5, ganhe 10%"): 5 pins caem no carrinho, a barra enche
e o desconto entra. Sem preços na tela (variam por anúncio). Reaproveita o visual de promo_tutorial.py.

    python3 video/shopee_bundle.py saida.mp4 [escuro|claro]
"""
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from promo_tutorial import (GOLD, PRODUCTS, RED, SR, THEMES, back, background, card, ease, font, load, rays, txt)  # noqa: E402

W, H, FPS = 1080, 1920, 30
ORANGE = (238, 77, 45)
T_HOOK, T_CART, T_INFO, T_CTA = 2.6, 7.0, 3.4, 3.4
TOTAL = T_HOOK + T_CART + T_INFO + T_CTA
DROPS = [0.5 + k * 1.0 for k in range(5)]  # quando cada pin cai no carrinho (dentro da cena do carrinho)


def check(d, cx, cy, r, color, width=10):
    d.line((cx - r * 0.55, cy, cx - r * 0.15, cy + r * 0.4, cx + r * 0.6, cy - r * 0.45), fill=color, width=width, joint="curve")


class Video:
    def __init__(self, theme):
        self.th = THEMES[theme]
        self.bg = background(self.th).convert("RGBA")
        self.rays = rays(self.th)
        imgs = {}
        self.cards = []
        for name, box in [PRODUCTS[i] for i in (0, 4, 7, 9, 11, 2)]:
            imgs.setdefault(name, load(name))
            self.cards.append(card(imgs[name], box, 400))

    def scaled(self, im, s, ang=0.0, alpha=1.0):
        out = im.resize((max(1, int(im.size[0] * s)), max(1, int(im.size[1] * s))), Image.BILINEAR)
        if ang:
            out = out.rotate(ang, Image.BICUBIC, expand=True)
        if alpha < 1:
            out.putalpha(out.split()[3].point(lambda v: int(v * max(0, alpha))))
        return out

    def paste_c(self, im, layer, cx, cy):
        im.alpha_composite(layer, (int(cx - layer.size[0] / 2), int(cy - layer.size[1] / 2)))

    def pill(self, text, size, bg, fg, pad=50, h=None):
        f = font("anton", size)
        tw = ImageDraw.Draw(Image.new("L", (1, 1))).textlength(text, font=f)
        h = h or int(size * 1.45)
        p = Image.new("RGBA", (int(tw + 2 * pad), h), (0, 0, 0, 0))
        d = ImageDraw.Draw(p)
        d.rounded_rectangle((0, 0, p.size[0] - 1, h - 1), h // 2, fill=bg + (255,))
        d.text((pad, (h - size * 1.2) / 2), text, font=f, fill=fg)
        return p

    # ---- cena 1: gancho
    def hook(self, t):
        im = self.bg.copy()
        th = self.th
        im.alpha_composite(self.rays.rotate(t * 16, Image.BILINEAR), (W // 2 - 750, 820 - 750))
        a = back((t - 0.05) / 0.45)
        if a > 0:
            p = self.pill("SHOPEE", 64, ORANGE, (255, 255, 255))
            self.paste_c(im, self.scaled(p, max(0.05, a)), W / 2, 260)
        for i, (line, col, size, y) in enumerate([("LEVE 5 PINS", th["text"], 170, 470), ("GANHE", th["text"], 120, 660)]):
            a = back((t - 0.25 - i * 0.18) / 0.4)
            if a > 0:
                f = font("anton", size)
                tw = ImageDraw.Draw(im).textlength(line, font=f)
                lay = Image.new("RGBA", (int(tw + 40), int(size * 1.4)), (0, 0, 0, 0))
                ImageDraw.Draw(lay).text((20, 0), line, font=f, fill=col)
                self.paste_c(im, self.scaled(lay, max(0.05, 1.3 - 0.3 * min(1, a))), W / 2, y)
        a = back((t - 0.75) / 0.45)
        if a > 0:
            p = self.pill("10% OFF", 230, GOLD, (17, 17, 17), pad=70)
            self.paste_c(im, self.scaled(p, max(0.05, a) * (1 + 0.03 * math.sin(t * 7)), -3), W / 2, 900)
        # pins girando em volta
        for k in range(5):
            a = back((t - 1.1 - k * 0.08) / 0.4)
            if a <= 0:
                continue
            ang = 2 * math.pi * k / 5 + t * 0.6
            cx, cy = W / 2 + 380 * math.cos(ang), 1380 + 230 * math.sin(ang)
            self.paste_c(im, self.scaled(self.cards[k], 0.5 * max(0.05, a), 8 * math.sin(ang)), cx, cy)
        txt(im, W / 2, 1720, "Na Oferta Combinada da Brax", font("SemiBold", 46), th["sub"], ease((t - 1.6) / 0.3))
        return im

    # ---- cena 2: carrinho enchendo
    def cart(self, t):
        im = self.bg.copy()
        th = self.th
        d = ImageDraw.Draw(im)
        n = sum(1 for x in DROPS if t >= x + 0.45)
        done = t >= DROPS[-1] + 0.45
        txt(im, W / 2, 140, "MONTE SEU CARRINHO", font("anton", 96), th["text"], ease(t / 0.3))
        txt(im, W / 2, 270, "pode misturar os modelos", font("SemiBold", 46), th["sub"], ease((t - 0.2) / 0.3))
        # carrinho (cartão branco) com 5 vagas
        x0, y0, x1, y1 = 70, 380, W - 70, 1500
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 16, x1, y1 + 16), 48, fill=(0, 0, 0, 70))
        im.alpha_composite(sh)
        d.rounded_rectangle((x0, y0, x1, y1), 48, fill=(255, 255, 255), outline=ORANGE if done else (225, 225, 225), width=6)
        d.text((x0 + 50, y0 + 36), "Carrinho", font=font("ExtraBold", 54), fill=(17, 17, 17))
        cnt = f"{n}/5 pins"
        f = font("ExtraBold", 48)
        d.text((x1 - 50 - d.textlength(cnt, font=f), y0 + 40), cnt, font=f, fill=ORANGE)
        slots = [(x0 + 160 + (k % 3) * 310, y0 + 330 + (k // 3) * 380) for k in range(5)]
        slots[3] = (x0 + 315, slots[3][1])
        slots[4] = (x0 + 625, slots[4][1])
        for k, (sx, sy) in enumerate(slots):
            ImageDraw.Draw(im).rounded_rectangle((sx - 125, sy - 125, sx + 125, sy + 125), 30, outline=(230, 230, 230), width=4)
            lt = t - DROPS[k]
            if lt < 0:
                continue
            e = ease(lt / 0.45)
            cy = -250 + (sy + 250) * e
            bounce = math.sin(min(1, max(0, (lt - 0.45) / 0.25)) * math.pi) * 18
            self.paste_c(im, self.scaled(self.cards[k], 0.62, (1 - e) * 25 * (1 if k % 2 else -1)), sx, cy - bounce)
        # barra de progresso
        bx0, bx1, by = x0 + 50, x1 - 50, y1 - 120
        prog = min(1.0, max(0.0, sum(ease((t - x - 0.45) / 0.3) for x in DROPS) / 5))
        ImageDraw.Draw(im).rounded_rectangle((bx0, by, bx1, by + 34), 17, fill=(238, 238, 238))
        if prog > 0:
            ImageDraw.Draw(im).rounded_rectangle((bx0, by, bx0 + (bx1 - bx0) * prog, by + 34), 17, fill=ORANGE)
        msg = "Desconto de 10% liberado!" if done else f"Faltam {5 - n} para o desconto"
        f2 = font("Bold", 40)
        ImageDraw.Draw(im).text((W / 2 - ImageDraw.Draw(im).textlength(msg, font=f2) / 2, by + 50), msg, font=f2, fill=ORANGE if done else (110, 110, 110))
        # carimbo de -10% e brilho
        lt = t - (DROPS[-1] + 0.55)
        if lt > 0:
            fl = 1 - lt / 0.2
            if fl > 0:
                im.alpha_composite(Image.new("RGBA", (W, H), (255, 255, 255, int(130 * fl))))
            s = back(lt / 0.35)
            stamp = self.pill("-10%", 200, RED, (255, 255, 255), pad=60)
            self.paste_c(im, self.scaled(stamp, max(0.05, (2.2 - 1.2 * min(1, s))) * (1 + 0.03 * math.sin(t * 8)), -10), W / 2, 1640)
        return im

    # ---- cena 3: como funciona
    def info(self, t):
        im = self.bg.copy()
        th = self.th
        im.alpha_composite(self.rays.rotate(-t * 12, Image.BILINEAR), (W // 2 - 750, 700 - 750))
        txt(im, W / 2, 200, "COMO FUNCIONA", font("anton", 110), th["text"], ease(t / 0.3))
        items = ["Escolha 5 pins da Brax", "Pode misturar os modelos", "Os 10% saem no carrinho", "Kits ficam de fora"]
        for i, line in enumerate(items):
            a = back((t - 0.3 - i * 0.35) / 0.4)
            if a <= 0:
                continue
            row = Image.new("RGBA", (900, 150), (0, 0, 0, 0))
            d = ImageDraw.Draw(row)
            d.rounded_rectangle((0, 0, 899, 149), 40, fill=th["chip"] + (255,))
            d.ellipse((24, 24, 126, 126), fill=ORANGE if i < 3 else (150, 150, 150))
            if i < 3:
                check(d, 75, 75, 40, (255, 255, 255))
            else:
                d.line((50, 50, 100, 100), fill=(255, 255, 255), width=10)
                d.line((100, 50, 50, 100), fill=(255, 255, 255), width=10)
            d.text((156, 42), line, font=font("ExtraBold", 54), fill=th["chip_text"])
            self.paste_c(im, self.scaled(row, max(0.05, a)), W / 2, 520 + i * 200)
        # pins passando embaixo
        for k in range(6):
            x = ((k * 330 + t * 240) % (6 * 330)) - 330
            a = ease((t - 0.3) / 0.4)
            if a > 0:
                im.alpha_composite(self.scaled(self.cards[k], 0.62, [-6, 4, -3, 6, -5, 3][k], a), (int(x), 1360))
        return im

    # ---- cena 4: chamada
    def cta(self, t):
        im = self.bg.copy()
        th = self.th
        im.alpha_composite(self.rays.rotate(t * 16, Image.BILINEAR), (W // 2 - 750, 760 - 750))
        txt(im, W / 2, 230, "LEVE 5, GANHE 10%", font("anton", 120), th["text"], ease(t / 0.3))
        a = back((t - 0.2) / 0.45)
        if a > 0:
            self.paste_c(im, self.scaled(self.pill("SÓ NA SHOPEE", 110, ORANGE, (255, 255, 255), pad=60), max(0.05, a), -2), W / 2, 480)
        for k in range(3):
            a = back((t - 0.4 - k * 0.12) / 0.45)
            if a > 0:
                self.paste_c(im, self.scaled(self.cards[k], 0.85 * max(0.05, a), [-10, 0, 10][k]), W / 2 + (k - 1) * 290, 850 + (40 if k == 1 else 0))
        txt(im, W / 2, 1180, "Procure Brax Pins Mania na Shopee", font("SemiBold", 48), th["text"], ease((t - 0.7) / 0.3))
        txt(im, W / 2, 1250, "Oferta por tempo limitado", font("SemiBold", 42), th["sub"], ease((t - 0.8) / 0.3))
        a = back((t - 1.0) / 0.4)
        if a > 0:
            btn = self.pill("APROVEITE  >", 96, RED, (255, 255, 255), pad=70)
            self.paste_c(im, self.scaled(btn, max(0.05, a) * (1 + 0.05 * math.sin(t * 7))), W / 2, 1500)
        return im

    def frame(self, t):
        bounds = [(0, T_HOOK, self.hook), (T_HOOK, T_HOOK + T_CART, self.cart),
                  (T_HOOK + T_CART, T_HOOK + T_CART + T_INFO, self.info), (T_HOOK + T_CART + T_INFO, TOTAL, self.cta)]
        for i, (a, b, fn) in enumerate(bounds):
            if t < b or i == len(bounds) - 1:
                cur = fn(t - a)
                X = 0.35
                if i + 1 < len(bounds) and t > b - X:
                    nxt = bounds[i + 1][2](0)
                    return Image.blend(cur, nxt, ease((t - (b - X)) / X))
                return cur
        return bounds[-1][2](t - bounds[-1][0])

    def audio(self):
        n = int(TOTAL * SR)
        t = np.arange(n) / SR
        out = np.zeros(n, np.float32)
        prog = [(220.0, 277.18, 329.63, 415.30), (185.0, 233.08, 277.18, 329.63), (146.83, 185.0, 220.0, 277.18), (164.81, 207.65, 246.94, 311.13)]
        beat = 60 / 104
        bar = beat * 4
        for i in range(int(TOTAL / bar) + 2):
            a = int(i * bar * SR)
            if a >= n:
                break
            b = min(n, a + int((bar + 0.6) * SR))
            tt = t[: b - a]
            env = np.minimum(1, tt / 0.04) * np.exp(-tt * 0.9)
            for f in prog[i % 4]:
                out[a:b] += np.sin(2 * np.pi * f * tt + 0.8 * np.exp(-tt * 3) * np.sin(2 * np.pi * f * 2 * tt)) * env * 0.05
            out[a:b] += np.sin(2 * np.pi * prog[i % 4][0] / 2 * tt) * np.minimum(1, tt / 0.02) * np.exp(-tt * 1.2) * 0.12
        kt = np.arange(int(0.35 * SR)) / SR
        kick = np.sin(2 * np.pi * (50 + 70 * np.exp(-kt * 25)) * kt) * np.exp(-kt * 9) * 0.32
        ht = np.arange(int(0.05 * SR)) / SR
        hat = np.diff(np.random.default_rng(5).standard_normal(len(ht)) * np.exp(-ht * 90) * 0.035, prepend=0)
        for k in range(int(TOTAL / (beat / 2)) + 1):
            a = int(k * beat / 2 * SR)
            if a >= n:
                break
            if k % 4 == 0:
                out[a:a + len(kick)] += kick[: n - a]
            if k % 2 == 1:
                out[a:a + len(hat)] += hat[: n - a]
        out = out / (np.abs(out).max() + 1e-9) * 0.7
        # o mesmo "pop" discreto quando cada pin cai, e um acorde curto quando o desconto entra
        ct = np.arange(int(0.05 * SR)) / SR
        pop = (np.sin(2 * np.pi * (500 + 700 * np.exp(-ct * 60)) * ct) * np.exp(-ct * 70) * 0.35).astype(np.float32)
        for x in DROPS:
            a = int((T_HOOK + x + 0.45) * SR)
            out[a:a + len(pop)] += pop[: n - a]
        dt = np.arange(int(0.8 * SR)) / SR
        ding = sum(np.sin(2 * np.pi * f * dt) for f in (880, 1108.73, 1318.51)) * np.exp(-dt * 4) * 0.12
        a = int((T_HOOK + DROPS[-1] + 0.55) * SR)
        out[a:a + len(ding)] += ding[: n - a].astype(np.float32)
        fade = int(0.9 * SR)
        out[-fade:] *= np.linspace(1, 0, fade)
        return np.clip(out, -1, 1)


def render(dst, theme="dark"):
    v = Video(theme)
    raw = dst + ".raw"
    v.audio().astype(np.float32).tofile(raw)
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", raw, "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p",
           "-af", "loudnorm=I=-15:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", dst]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in range(int(TOTAL * FPS)):
        p.stdin.write(v.frame(f / FPS).convert("RGB").tobytes())
    p.stdin.close()
    p.wait()
    os.remove(raw)


if __name__ == "__main__":
    out = sys.argv[1]
    theme = "light" if len(sys.argv) > 2 and sys.argv[2].startswith("cl") else "dark"
    if os.environ.get("STILLS"):
        v = Video(theme)
        for tt in [float(x) for x in os.environ["STILLS"].split(",")]:
            v.frame(tt).convert("RGB").save(f"{out}_{tt}.jpg", quality=85)
        sys.exit()
    render(out, theme)
