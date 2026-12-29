#!/usr/bin/env python3
"""vitrine.py — vídeo de produto para Reels/TikTok (9:16, 14 s) com o pin sempre inteiro e nítido.

  python vitrine.py roteiro.json video.mp4            # renderiza
  python vitrine.py roteiro.json x --stills pasta     # quadros soltos para revisar

Regras: a foto da loja aparece como ela é (sem escurecer, sem tinta por cima, sem grão) e nunca é ampliada a ponto de
borrar (UP_MAX). A foto de fundo branco vira um recorte limpo do pin, que flutua num fundo na cor do tema com um brilho
passando. Mesmo roteiro (JSON) do cinema.py; o cinema.py continua só para os vídeos de suspense (teaser).
"""
import json
import math
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import audio as A  # noqa: E402
from cinema import ANTON, POPPINS, ease, ease_out, font, hex_rgb, words_of  # noqa: E402
from common import ffmpeg_bin  # noqa: E402

W, H, FPS = 1080, 1920, 30
UP_MAX = 1.55  # ampliação máxima da foto original
BPM = 120
BEAT = 60 / BPM


def lum(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def mix(a, b, k):
    return tuple(int(x + (y - x) * k) for x, y in zip(a, b))


# ------------------------------------------------------------------ fotos
def is_white(im):
    """Foto de catálogo: a moldura inteira é praticamente branca."""
    s = np.asarray(im.resize((200, 200)), np.float32)
    edge = np.concatenate([s[:8].reshape(-1, 3), s[-8:].reshape(-1, 3), s[:, :8].reshape(-1, 3), s[:, -8:].reshape(-1, 3)])
    return bool((edge.min(1) > 238).mean() > 0.97)


def cut_white(im):
    """Recorte do pin da foto de fundo branco: tira só o branco ligado à borda da foto (o esmalte branco fica)."""
    lo = np.asarray(im, np.int16).min(2)
    hi = np.asarray(im, np.int16).max(2)
    back = ((lo > 222) & (hi - lo < 14)).astype(np.uint8) * 255
    m = ImageOps.expand(Image.fromarray(back), 2, 255)
    ImageDraw.floodfill(m, (0, 0), 128)
    solid = m.point(lambda v: 0 if v == 128 else 255).crop((2, 2, im.width + 2, im.height + 2))
    # Vão fechado no meio do pin (galho, alça): branco puro e liso, igual ao fundo; o esmalte branco tem sombra e brilho
    hole = Image.fromarray(((lo >= 251) & (np.asarray(solid) > 0)).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(7))
    if hole.getbbox():
        lum_bg = float(lo[:6].mean())
        px, n = hole.load(), 0
        for y in range(3, im.height, 6):
            for x in range(3, im.width, 6):
                if px[x, y] != 255 or n > 60:
                    continue
                n += 1
                ImageDraw.floodfill(hole, (x, y), 120)
                reg = np.asarray(hole) == 120
                flat = float(lo[reg].std()) < 1.2 and abs(float(lo[reg].mean()) - lum_bg) < 2.5
                ImageDraw.floodfill(hole, (x, y), 200 if flat and reg.sum() > 250 else 60)
        gap = hole.point(lambda v: 255 if v == 200 else 0).filter(ImageFilter.MaxFilter(9))
        # cresce só por cima do que é claro como o fundo
        gap = ImageChops.darker(gap, Image.fromarray(back))
        solid = ImageChops.subtract(solid, gap)
    solid = solid.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MinFilter(3))
    box = solid.getbbox()
    cover = (np.asarray(solid) > 0).mean()
    if not box or not 0.01 < cover < 0.8:
        return None
    p = 4
    box = (max(0, box[0] - p), max(0, box[1] - p), min(im.width, box[2] + p), min(im.height, box[3] + p))
    out = im.convert("RGBA")
    out.putalpha(solid.filter(ImageFilter.GaussianBlur(1.0)))
    return out.crop(box)


def full_frame(im):
    """Foto quadrada na tela em pé: a foto inteira na largura e o próprio fundo dela continuando (desfocado) em
    cima e embaixo, sem emenda. Foto já em pé só preenche a tela."""
    if im.height / im.width > 1.25:
        k = max(W / im.width, H / im.height)
        im = im.resize((math.ceil(im.width * k), math.ceil(im.height * k)), Image.LANCZOS)
        x, y = (im.width - W) // 2, (im.height - H) // 2
        return im.crop((x, y, x + W, y + H))
    s = 1160
    ph = ImageOps.fit(im, (s, s), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6, 70, 2))
    ph = ph.crop(((s - W) // 2, 0, (s + W) // 2, s))
    top = 390
    arr = np.asarray(ph)
    pad = np.pad(arr, ((top, H - s - top), (0, 0), (0, 0)), mode="reflect")
    back = Image.fromarray(pad).filter(ImageFilter.GaussianBlur(80))
    mask = np.zeros(H, np.float32)
    f = 150
    mask[top:top + s] = 1
    ramp = np.linspace(0, 1, f)
    ramp = ramp * ramp * (3 - 2 * ramp)
    mask[top:top + f] = ramp
    mask[top + s - f:top + s] = ramp[::-1]
    m = Image.fromarray(np.repeat((mask * 255).astype(np.uint8)[:, None], W, 1))
    back.paste(ph, (0, top), m.crop((0, top, W, top + s)))
    return back


# ------------------------------------------------------------------ texto
def text_block(text, size, max_w=900, color=(255, 255, 255), accent=(255, 199, 44), box=None, path=ANTON,
               upper=True, max_lines=3, shadow=True):
    """Bloco de texto centralizado. box = cor da faixa atrás de cada linha. Encolhe até caber."""
    text = re.sub(r"\*([^*]+)\*([,.!?;:…]+)", r"*\1\2*", str(text or ""))  # "*corpo*," deixava um asterisco na tela
    words = words_of(text) if upper else [(w, False) for w in str(text or "").replace("*", "").split()]
    if not words:
        return None
    while True:
        f = font(path, size)
        sp = f.getlength(" ")
        lines, cur, cw = [], [], 0.0
        for w, hl in words:
            ww = f.getlength(w)
            if cur and cw + sp + ww > max_w:
                lines.append((cur, cw))
                cur, cw = [], 0.0
            cw += (sp if cur else 0) + ww
            cur.append((w, hl, ww))
        lines.append((cur, cw))
        if (len(lines) <= max_lines and max(c for _, c in lines) <= max_w) or size <= 32:
            break
        size -= 4
    asc, desc = f.getmetrics()
    cap = f.getbbox("H")
    ch = cap[3] - cap[1]
    px, py = int(size * 0.30), int(size * 0.24)
    lh = ch + 2 * py + (10 if box else 0) if box else int(ch * 1.32)
    m = 40
    bw = int(max(c for _, c in lines)) + 2 * px + 2 * m
    bh = int(lh * len(lines) + asc - ch + desc + 2 * m)
    lay = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for i, (line, lw) in enumerate(lines):
        x, y = (bw - lw) / 2, m + i * lh
        if box:
            d.rounded_rectangle((x - px, y, x + lw + px, y + ch + 2 * py), radius=int(size * 0.16), fill=box + (255,))
        ty = y + (py if box else 0) - cap[1]
        for w, hl, ww in line:
            d.text((x, ty), w, font=f, fill=(accent if hl else color) + (255,))
            x += ww + sp
    if shadow:
        a = lay.getchannel("A").filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.55))
        sh = Image.new("RGBA", lay.size, (0, 0, 0, 0))
        sh.putalpha(ImageChops.offset(a, 0, 6))
        sh.alpha_composite(lay)
        lay = sh
    return lay


# ------------------------------------------------------------------ filme
class Film:
    def __init__(self, spec, base):
        c = spec.get("colors") or {}
        self.primary = hex_rgb(c.get("primary"), (227, 38, 46))
        self.accent = hex_rgb(c.get("accent"), (255, 199, 44))
        self.spec = spec
        photos = []
        for p in (spec.get("photos") or [])[:7]:
            im = Image.open(p if os.path.isabs(p) else os.path.join(base, p))
            photos.append(ImageOps.exif_transpose(im).convert("RGB"))
        if not photos:
            raise SystemExit("roteiro sem fotos")
        whites = [p for p in photos if is_white(p)]
        scenes = [p for p in photos if not is_white(p)]
        self.cut = None
        for p in whites:
            self.cut = cut_white(p)
            if self.cut:
                break
        self.frames = [full_frame(p) for p in (scenes or whites)]
        self._stage()
        self._plan()

    def _stage(self):
        """Fundo de estúdio na cor do tema: claro atrás do pin (o metal aparece) e mais fechado nas pontas."""
        yy, xx = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32)
        r = np.sqrt(((xx / (W / 4) - 0.5) / 0.75) ** 2 + ((yy / (H / 4) - 0.5) / 0.66) ** 2)
        k = np.clip(r, 0, 1)[..., None]
        k = k * k * (3 - 2 * k)
        light = np.array(mix(self.primary, (255, 255, 255), 0.62), np.float32)
        deep = np.array(mix(self.primary, (0, 0, 0), 0.22), np.float32)
        img = Image.fromarray((light * (1 - k) + deep * k).astype(np.uint8)).resize((W, H), Image.BICUBIC)
        self.stage = img

    def _plan(self):
        s = self.spec
        feats = [f for f in (s.get("features") or []) if f][:3]
        # Faixa preta com texto branco lê em qualquer tema e sobre qualquer foto
        pill = lambda t, sz=80: text_block(t, sz, 860, (255, 255, 255), self.accent, (17, 17, 17), max_lines=2)  # noqa: E731
        name = str(s.get("title") or s.get("name") or "")
        name = name.replace("(Metal Esmaltado)", "").strip(" -–")
        self.t_hook = text_block(s.get("hook") or f"Chegou *{name}*", 128, 940, accent=self.accent)
        self.t_name = text_block(name, 92, 940, accent=self.accent, max_lines=2)
        self.t_sub = text_block(s.get("subtitle") or "", 42, 900, path=POPPINS, upper=False, max_lines=2)
        # Botão da chamada: preto com texto branco lê em qualquer tema
        self.t_cta = text_block(s.get("cta") or "Garanta o seu", 104, 880, (255, 255, 255), self.accent, (17, 17, 17), max_lines=2)
        # No fim o fundo é a cor do tema já fechada: branco sempre lê
        self.t_urg = text_block(s.get("urgency") or "", 44, 860, path=POPPINS, upper=False, max_lines=2)
        self.t_brand = text_block(s.get("handle") or s.get("brand") or "", 46, 860, path=POPPINS, upper=False, max_lines=1)
        F = self.frames
        n = len(F)
        cut = self.cut is not None
        f = [pill(x) for x in feats] + [None] * 3
        # (tipo, imagem, zoom inicial, zoom final, texto, batidas)
        self.scenes = [
            ("hook", F[0], 1.0, 1.08, None, 5),
            ("hero", None, 0.9, 1.0, f[0], 5) if cut else ("photo", F[1 % n], 1.12, 1.0, f[0], 5),
            ("photo", F[1 % n], 1.0, 1.1, f[1], 5) if n > 1 or cut else ("photo", F[0], 1.2, 1.1, f[1], 5),
            ("macro", None, 1.0, 1.0, f[2], 5) if cut else ("photo", F[2 % n], 1.04, 1.16, f[2], 5),
            ("name", F[0], 1.1, 1.0, None, 4),
            ("cta", None, 1.0, 1.0, None, 5),
        ]
        self.starts, t = [], 0.0
        for sc in self.scenes:
            self.starts.append(t)
            t += sc[5] * BEAT
        self.dur = t
        # degradê que só escurece atrás do texto do alto (o pin nunca fica coberto)
        y = np.arange(H, dtype=np.float32)
        top = np.clip(1 - (y - 330) / 420, 0, 1) * 0.62
        g = lambda a: Image.fromarray(np.repeat((a * 255).astype(np.uint8)[:, None], W, 1))  # noqa: E731
        self.top = g(top)

    # --- peças
    @staticmethod
    def cam(im, z, cx=0.5, cy=0.5):
        w, h = im.width / z, im.height / z
        x = min(max(im.width * cx - w / 2, 0), im.width - w)
        y = min(max(im.height * cy - h / 2, 0), im.height - h)
        return im.resize((W, H), Image.BICUBIC, box=(x, y, x + w, y + h))

    @staticmethod
    def put(img, lay, cx, cy, alpha=1.0, scale=1.0):
        if lay is None or alpha <= 0:
            return
        if scale != 1.0:
            lay = lay.resize((max(1, round(lay.width * scale)), max(1, round(lay.height * scale))), Image.BICUBIC)
        m = lay.getchannel("A")
        if alpha < 1:
            m = m.point(lambda v: int(v * alpha))
        img.paste(lay.convert("RGB"), (round(cx - lay.width / 2), round(cy - lay.height / 2)), m)

    def pin(self, img, t, size_w, size_h, cy, scale=1.0, shine=0.0, tilt=1.0):
        """Pin recortado flutuando: gira de leve em 3D, com sombra no fundo e um brilho atravessando o metal."""
        cut = self.cut
        k = min(size_w / cut.width, size_h / cut.height, UP_MAX) * scale
        w, h = cut.width * k, cut.height * k
        a = 0.30 * tilt * math.sin(t * 1.7)  # giro em torno do eixo vertical (rad)
        cw, chh = int(w * 1.12) + 8, int(h * 1.12) + 8
        d = 3.2 * max(w, h)
        pts = []
        for sx, sy in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
            x, z = sx * w / 2 * math.cos(a), sx * w / 2 * math.sin(a)
            p = d / (d + z)
            pts.append((cw / 2 + x * p, chh / 2 + sy * h / 2 * p))
        src = [(0, 0), (0, cut.height), (cut.width, cut.height), (cut.width, 0)]
        rows, rhs = [], []
        for (X, Y), (u, v) in zip(pts, src):
            rows += [[X, Y, 1, 0, 0, 0, -u * X, -u * Y], [0, 0, 0, X, Y, 1, -v * X, -v * Y]]
            rhs += [u, v]
        co = np.linalg.solve(np.array(rows), np.array(rhs))
        lay = cut.transform((cw, chh), Image.PERSPECTIVE, tuple(co), Image.BICUBIC)
        al = lay.getchannel("A")
        if 0 < shine < 1:
            yy, xx = np.mgrid[0:chh, 0:cw].astype(np.float32)
            pos = -0.4 + 1.8 * shine
            band = np.exp(-(((xx / cw + 0.35 * yy / chh) - pos * 1.1) / 0.09) ** 2) * 60
            rgb = np.asarray(lay.convert("RGB"), np.float32) + band[..., None]
            lay = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert("RGBA")
            lay.putalpha(al)
        cx, y = W / 2, cy + 10 * math.sin(t * 2.1)
        q = 4  # sombra em baixa resolução (é só um borrão)
        sh = Image.new("L", (W // q, H // q), 0)
        sm = al.resize((cw // q, chh // q))
        sh.paste(sm, (int((cx + 26 - cw / 2) / q), int((y + 46 - chh / 2) / q)))
        sh = sh.filter(ImageFilter.GaussianBlur(9)).resize((W, H), Image.BILINEAR).point(lambda v: int(v * 0.42))
        img.paste(mix(self.primary, (0, 0, 0), 0.75), (0, 0), sh)
        img.paste(lay.convert("RGB"), (round(cx - cw / 2), round(y - chh / 2)), al)

    def pop(self, img, lay, cx, cy, t):
        p = min(1, max(0, t / 0.28))
        s = 1 + 1.9 * (p - 1) ** 3 + 0.9 * (p - 1) ** 2 if p < 1 else 1.0  # passa um pouquinho e volta
        self.put(img, lay, cx, cy, ease(p * 1.6), max(0.3, s))

    def scene(self, i, lt):
        kind, base, z0, z1, txt, beats = self.scenes[i]
        d = beats * BEAT
        p = lt / d
        if kind in ("hook", "photo", "name"):
            img = self.cam(base, z0 + (z1 - z0) * ease_out(p) if kind == "name" else z0 + (z1 - z0) * p, 0.5, 0.53)
        else:
            img = self.stage.copy()
        if kind == "hook":  # o pin aparece desde o 1º quadro, com o gancho em cima
            img.paste((0, 0, 0), (0, 0), self.top)
            self.put(img, self.t_hook, W / 2, 400, 1, 1.12 - 0.12 * ease_out(lt / 0.35))
        elif kind == "hero":
            self.pin(img, lt - 0.4, 840, 960, 1010, 0.6 + 0.4 * ease_out(lt / 0.45), (lt - 0.8) / 0.9)
        elif kind == "macro":
            self.pin(img, lt + 1.6, 1000, 1060, 1010, 0.92 + 0.08 * p, (lt - 0.6) / 0.9, 0.6)
        elif kind == "name":
            img.paste((0, 0, 0), (0, 0), self.top)
            self.pop(img, self.t_name, W / 2, 380, lt - 0.15)
            self.put(img, self.t_sub, W / 2, 380 + (self.t_name.height / 2 if self.t_name else 0), ease((lt - 0.45) / 0.3))
        elif kind == "cta":
            if self.cut:
                self.pin(img, lt, 720, 680, 590, 0.85 + 0.15 * ease_out(lt / 0.4), (lt - 0.9) / 0.9)
            else:
                c = self.frames[0].crop((0, 390, W, 1550)).resize((800, 859), Image.LANCZOS)
                m = Image.new("L", c.size, 0)
                ImageDraw.Draw(m).rounded_rectangle((0, 0, 799, 858), 48, fill=255)
                img.paste(c, (140, 180), m)
            pulse = 1 + 0.025 * max(0, math.sin(lt * math.pi / BEAT)) if lt > 0.6 else 1
            if lt < 0.6:
                self.pop(img, self.t_cta, W / 2, 1180, lt - 0.2)
            else:
                self.put(img, self.t_cta, W / 2, 1180, 1, pulse)
            self.put(img, self.t_urg, W / 2, 1340, ease((lt - 0.5) / 0.3))
            self.put(img, self.t_brand, W / 2, 1425, ease((lt - 0.7) / 0.3))
        if txt is not None:
            self.pop(img, txt, W / 2, 340, lt - 0.3)
        return img

    def frame(self, n):
        t = n / FPS
        i = max(k for k, s in enumerate(self.starts) if s <= t + 1e-6)
        lt = t - self.starts[i]
        img = self.scene(i, lt)
        x = 0.2  # troca de cena: a nova empurra a anterior para cima
        if i and lt < x:
            p = ease_out(lt / x)
            old = self.scene(i - 1, self.starts[i] - self.starts[i - 1] - 1 / FPS)
            y = round(H * (1 - p))
            out = Image.new("RGB", (W, H))
            out.paste(old, (0, y - H))
            out.paste(img, (0, y))
            return out
        return img

    # --- trilha: batida leve de 120 BPM, whoosh nas trocas e "ding" na chamada
    def soundtrack(self, path):
        sr = A.SR
        buf = np.zeros((int((self.dur + 0.5) * sr), 2))
        add = lambda x, t, g=1.0: A._add(buf, x, t, g)  # noqa: E731

        def pluck(freq, d=0.5):
            tt = A._t(d)
            x = (np.sin(2 * np.pi * freq * tt) + 0.35 * np.sin(4 * np.pi * freq * tt)) * np.exp(-tt * 9) * np.minimum(1, tt / 0.004)
            return np.stack([x, np.roll(x, int(0.009 * sr))], 1)

        chords = [(261.6, 329.6, 392.0), (196.0, 246.9, 392.0), (220.0, 261.6, 329.6), (174.6, 220.0, 349.2)]
        n = int(round(self.dur / BEAT))
        for b in range(n):
            t = b * BEAT
            ch = chords[(b // 4) % 4]
            last = b >= n - 1
            if not last:
                add(A.kick(), t, 0.75)
                add(A.hat(), t + BEAT / 2, 0.28)
                if b % 2:
                    add(A.clap(), t, 0.38)
                add(pluck(ch[b % 3] * 2), t, 0.16)
                add(pluck(ch[(b + 1) % 3] * 2), t + BEAT / 2, 0.11)
            if b % 4 == 0:
                for q in ch:
                    add(pluck(q, 1.8 if not last else 1.0), t, 0.13)
            add(pluck(ch[0] / 2, 0.42), t, 0.3)
        for s in self.starts[1:]:
            add(A.whoosh(0.4), max(0, s - 0.22), 0.4)
        add(pluck(1046.5, 1.2), self.starts[-1] + 0.25, 0.3)
        add(pluck(1568.0, 1.2), self.starts[-1] + 0.33, 0.2)
        buf = buf[: int(self.dur * sr)]
        k = int(0.4 * sr)
        buf[-k:] *= np.linspace(1, 0, k)[:, None]
        buf = np.tanh(buf * 1.1)
        A.write_wav(path, buf / (np.abs(buf).max() + 1e-9) * 0.9)

    def render(self, out):
        wav = os.path.splitext(out)[0] + ".wav"
        self.soundtrack(wav)
        p = subprocess.Popen(
            [ffmpeg_bin(), "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
             "-i", wav, "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
             "-maxrate", "12M", "-bufsize", "24M", "-pix_fmt", "yuv420p", "-profile:v", "high", "-colorspace", "bt709",
             "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "192k", "-shortest",
             "-movflags", "+faststart", out], stdin=subprocess.PIPE)
        total = int(self.dur * FPS)
        for n in range(total):
            p.stdin.write(self.frame(n).tobytes())
        p.stdin.close()
        if p.wait() != 0:
            raise SystemExit("ffmpeg falhou")
        os.remove(wav)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding="utf-8") as f:
        spec = json.load(f)
    film = Film(spec, os.path.dirname(os.path.abspath(sys.argv[1])))
    if "--stills" in sys.argv:
        d = sys.argv[sys.argv.index("--stills") + 1]
        os.makedirs(d, exist_ok=True)
        for i, s in enumerate(film.starts):
            film.frame(int((s + 1.4) * FPS)).save(os.path.join(d, f"still_{i}.jpg"), quality=90)
        return
    film.render(sys.argv[2])
    print("ok", sys.argv[2])


if __name__ == "__main__":
    main()
