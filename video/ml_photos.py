#!/usr/bin/env python3
"""Fotos dos anúncios do Mercado Livre no padrão exigido — roda no GitHub Actions (workflow "Fotos do Mercado Livre").

O ML pausa anúncios cuja foto de capa "descumpre o tamanho mínimo, posição e proporção do produto": ele quer
1200x1200, fundo branco, produto de frente, centralizado e ocupando quase toda a foto, sem textos nem logos.

Fila: tabela ml_photos (status "queued"). Para cada foto:
- cover: recorta o fundo (rembg) e põe o pin grande e centralizado num quadrado branco de 1200x1200;
- extra: só deixa a foto quadrada (completa com branco) em 1200x1200;
- detail / angle: fotos geradas da capa quando a loja tem menos de 3 (o ML pede no mínimo 3):
  detail = close no centro do pin; angle = pin girado de lado, com sombra suave.
O resultado vai para o storage público do Studio (media/<user>/ml/...) e a linha fica "done" com result_url.

Variáveis: SUPABASE_URL, SUPABASE_SERVICE_KEY. Uso: python3 video/ml_photos.py [--check]
"""
import datetime as dt
import hashlib
import io
import os
import random
import sys
import time
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "engine", "scripts"))
from worker import KEY, URL, http, rest  # noqa: E402

MAX_ATTEMPTS = 3
SIZE = 1200
FILL = 0.8  # o pin ocupa 80% do lado maior da foto (o ML corta o branco que sobra em volta)
VERSION = "v2"  # muda o endereço das fotos refeitas (o ML guarda a foto pelo endereço)


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def queued(limit=40):
    return rest("GET", f"ml_photos?status=eq.queued&attempts=lt.{MAX_ATTEMPTS}&order=created_at&limit={limit}&select=*") or []


def download(url):
    from PIL import Image, ImageOps

    req = urllib.request.Request(url, headers={"User-Agent": "BraxStudio/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        im = Image.open(io.BytesIO(r.read()))
    return ImageOps.exif_transpose(im).convert("RGBA")


def _sharp(im, k):
    """Ampliar muito deixa o pin borrado: devolve um pouco da nitidez."""
    from PIL import ImageFilter

    if k <= 1.25:
        return im
    a = im.getchannel("A") if im.mode == "RGBA" else None
    out = im.convert("RGB").filter(ImageFilter.UnsharpMask(radius=2 + min(k, 4), percent=int(min(140, 50 + 25 * k)), threshold=2))
    if a is not None:
        out.putalpha(a)
    return out


def _scaled(im, fill, size=SIZE):
    from PIL import Image

    k = size * fill / max(im.width, im.height)
    out = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    return _sharp(out, k)


def _shadow(alpha, size, pos, blur, strength, squash=0.16):
    """Sombra de contato: uma elipse borrada embaixo do produto."""
    from PIL import Image, ImageDraw, ImageFilter

    w, h = alpha.size
    x, y = pos
    sh = Image.new("L", size, 0)
    d = ImageDraw.Draw(sh)
    ew, eh = w * 0.82, max(10, h * squash)
    cx, cy = x + w / 2, y + h - eh * 0.35
    d.ellipse((cx - ew / 2, cy - eh / 2, cx + ew / 2, cy + eh / 2), fill=int(255 * strength))
    return sh.filter(ImageFilter.GaussianBlur(blur))


def on_white(im, fill, shadow=False):
    """Centraliza a imagem (com transparência) num quadrado branco SIZE x SIZE, com o lado maior em fill*SIZE."""
    from PIL import Image

    im = _scaled(im, fill)
    canvas = Image.new("RGB", (SIZE, SIZE), (255, 255, 255))
    pos = ((SIZE - im.width) // 2, (SIZE - im.height) // 2)
    if shadow and im.mode == "RGBA":
        canvas.paste((0, 0, 0), (0, 0), _shadow(im.getchannel("A"), canvas.size, pos, 22, 0.28))
    canvas.paste(im, pos, im if im.mode == "RGBA" else None)
    return canvas


def studio(im, fill):
    """Produto menor num fundo de estúdio cinza bem claro (degradê) com sombra: foto extra que não fica "de perto"."""
    from PIL import Image

    im = _scaled(im, fill)
    top, bottom = (246, 246, 244), (226, 226, 223)
    grad = Image.linear_gradient("L").resize((SIZE, SIZE))
    canvas = Image.composite(Image.new("RGB", (SIZE, SIZE), bottom), Image.new("RGB", (SIZE, SIZE), top), grad)
    pos = ((SIZE - im.width) // 2, round(SIZE * 0.47 - im.height / 2))
    canvas.paste((60, 60, 58), (0, 0), _shadow(im.getchannel("A"), canvas.size, pos, 26, 0.45, 0.2))
    canvas.paste(im, pos, im)
    return canvas


_SESSION = []


def cutout(im):
    """Recorte com rembg, com o modelo carregado uma vez só (sem sessão, o rembg recarrega o modelo a cada foto)."""
    from common import cutout as flat_cutout, trim

    try:
        from rembg import new_session, remove
    except ImportError:
        return flat_cutout(im, method="flat")
    if not _SESSION:
        _SESSION.append(new_session("u2net"))
    return trim(remove(im, session=_SESSION[0]))


def cover(im):
    cut = cutout(im)
    import numpy as np

    solid = float((np.asarray(cut.getchannel("A")) > 128).mean())
    # Recorte que sumiu com quase tudo (ou não tirou nada de uma foto com fundo): usa a foto inteira
    if cut.width * cut.height < 0.02 * im.width * im.height or solid < 0.15:
        print("   recorte duvidoso; usando a foto inteira", flush=True)
        return on_white(im, 1.0)
    return on_white(cut, FILL, shadow=True)


def detail(im):
    """Foto extra (quando a loja tem menos de 3): o pin inteiro, menor, num fundo de estúdio com sombra.
    Antes era um close no miolo do pin, que cortava as bordas e ficava borrado."""
    return studio(cutout(im), 0.6)


def angle(im):
    """Pin visto de lado: perspectiva de uns 25 graus, no fundo de estúdio com sombra."""
    from PIL import Image

    cut = cutout(im)
    w, h = cut.size
    squeeze = 0.28  # quanto o lado de trás encolhe
    # Coeficientes da perspectiva: o lado direito fica mais baixo e estreito
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    dst = [(0, 0), (w * 0.75, h * squeeze / 2), (w * 0.75, h * (1 - squeeze / 2)), (0, h)]
    coeffs = _perspective(dst, src)
    tilted = cut.transform((round(w * 0.75), h), Image.PERSPECTIVE, coeffs, Image.BICUBIC)
    return studio(tilted, 0.58)


def _perspective(pa, pb):
    import numpy as np

    m = []
    for (x, y), (u, v) in zip(pa, pb):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(m, dtype=float)
    b = np.array(pb, dtype=float).reshape(8)
    return np.linalg.solve(a, b).tolist()


KINDS = {"cover": cover, "detail": detail, "angle": angle}


def process(row):
    im = download(row["source_url"])
    out = KINDS.get(row["kind"], lambda i: on_white(i, 1.0))(im)
    buf = io.BytesIO()
    out.save(buf, "JPEG", quality=92)
    name = hashlib.sha1(f"{row['source_url']}|{row['kind']}|{VERSION}".encode()).hexdigest()[:20]
    path = f"{row['user_id']}/ml/{name}.jpg"
    http("POST", f"{URL}/storage/v1/object/media/{path}", buf.getvalue(), {"Content-Type": "image/jpeg", "x-upsert": "true"}, raw=True)
    return f"{URL}/storage/v1/object/public/media/{path}"


def main():
    if not URL or not KEY:
        sys.exit("Defina SUPABASE_URL e SUPABASE_SERVICE_KEY")
    if "--check" in sys.argv:  # o workflow pula a instalação quando a fila está vazia
        print("queued" if queued(1) else "empty")
        return
    started = time.time()
    while time.time() - started < 50 * 60:
        rows = queued()
        if not rows:
            break
        random.shuffle(rows)  # vários jobs em paralelo: cada um começa por uma foto diferente
        for row in rows:
            attempts = row["attempts"] + 1
            claimed = rest("PATCH", f"ml_photos?id=eq.{row['id']}&status=eq.queued&attempts=eq.{row['attempts']}", {"attempts": attempts})
            if not claimed:
                continue
            try:
                url = process(row)
                rest("PATCH", f"ml_photos?id=eq.{row['id']}", {"status": "done", "result_url": url, "error": None, "updated_at": now()})
                print(f"ok {row['kind']} {url}", flush=True)
            except Exception as e:  # noqa: BLE001 — registra o erro e segue
                rest("PATCH", f"ml_photos?id=eq.{row['id']}",
                     {"status": "failed" if attempts >= MAX_ATTEMPTS else "queued", "error": str(e)[:500], "updated_at": now()})
                print(f"erro {row['source_url']}: {e}", flush=True)


if __name__ == "__main__":
    main()
