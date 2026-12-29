#!/usr/bin/env python3
"""Renderiza os vídeos de produto da fila (tabela product_videos) — roda no GitHub Actions.

Fluxo: o Studio enfileira o vídeo (status "queued") com o roteiro escrito pela IA (campo brief);
este script baixa a foto, monta o briefing do motor de vídeo (video/engine/scripts/ad.py), renderiza o MP4
vertical, envia para o storage público do Studio e marca "rendered". O cron do Studio cria o post depois.

Variáveis: SUPABASE_URL, SUPABASE_SERVICE_KEY. Uso: python3 video/worker.py [--check]
"""
import datetime as dt
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request


HERE = os.path.dirname(os.path.abspath(__file__))
AD = os.path.join(HERE, "engine", "scripts", "ad.py")
CINEMA = os.path.join(HERE, "engine", "scripts", "cinema.py")
VITRINE = os.path.join(HERE, "engine", "scripts", "vitrine.py")
URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_KEY", "")
MAX_ATTEMPTS = 3
BATCH = 6

# Cores da marca Brax Pins Mania (vermelho, preto e dourado); o brief pode trazer as de um tema (ex.: Outubro Rosa)
COLORS = {"primary": "#E3262E", "secondary": "#111111", "accent": "#FFC72C", "text": "#FFFFFF"}


def http(method, url, body=None, headers=None, raw=False):
    data = body if isinstance(body, (bytes, type(None))) else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("apikey", KEY)
    req.add_header("Authorization", f"Bearer {KEY}")
    if not raw:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            out = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {url.split('?')[0]} -> {e.code}: {e.read()[:300].decode(errors='replace')}") from None
    if raw:
        return out
    return json.loads(out) if out else None


def rest(method, path, body=None):
    return http(method, f"{URL}/rest/v1/{path}", body, {"Prefer": "return=representation"})


def queued():
    return rest("GET", f"product_videos?status=eq.queued&attempts=lt.{MAX_ATTEMPTS}&order=created_at&limit={BATCH}&select=*") or []


def requeue_stuck():
    """Renderização interrompida (ex.: job cancelado) volta para a fila depois de 1 hora."""
    limit = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=1)).isoformat()
    rest("PATCH", f"product_videos?status=eq.rendering&updated_at=lt.{urllib.parse.quote(limit)}", {"status": "queued"})


def download_photo(url, path):
    from PIL import Image  # só no render (o --check roda sem dependências)

    req = urllib.request.Request(url, headers={"User-Agent": "BraxStudio/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        im = Image.open(io.BytesIO(r.read()))
    im.convert("RGB").save(path, quality=95)


# Enfeite animado pelo tema quando a IA não escolheu (vídeos antigos / piloto automático)
MOTIF_HINTS = [
    ("ribbons", ("outubro rosa", "novembro azul", "setembro amarelo", "laço", "conscientiza", "câncer", "cancer", "autismo")),
    ("hearts", ("amor", "namorad", "mães", "maes", "pais", "coração", "coracao", "doação", "doacao", "sangue")),
    ("stars", ("natal", "ano novo", "réveillon", "reveillon", "estrela", "festa", "aniversário", "aniversario")),
    ("petals", ("primavera", "flor", "rosa ", "mulher", "8 de março")),
]


def motif_for(brief, name):
    if brief.get("motif") in ("hearts", "ribbons", "petals", "stars"):
        return brief["motif"]
    if brief.get("motif") == "none":
        return None
    text = " ".join(str(brief.get(k) or "") for k in ("theme", "hook", "notes", "why")) + " " + name
    text = text.lower()
    for motif, words in MOTIF_HINTS:
        if any(w in text for w in words):
            return motif
    return None


def briefing(brief, name, handle):
    colors = {**COLORS, **{k: v for k, v in (brief.get("colors") or {}).items() if isinstance(v, str) and v.startswith("#")}}
    features = [f for f in (brief.get("features") or []) if f][:3]
    scenes = [
        {"type": "hook", "text": brief.get("hook") or f"Chegou *{name}*", "sub": brief.get("hook_sub") or "", "transition": "fade"},
    ]
    # Vista explodida em 3D: só quando pedida (brief.layers = true); por padrão o vídeo mostra a foto real
    if brief.get("layers") is True:
        scenes.append({"type": "layers", "title": brief.get("layers_title") or "Por dentro do *pin*",
                       "subtitle": brief.get("detail_title") or "", "transition": "whip"})
    scenes.append({"type": "product", "title": brief.get("title") or name, "subtitle": brief.get("subtitle") or "",
                   "badge": brief.get("badge") or "NOVO", "transition": "zoom"})
    if brief.get("layers") is not True:
        scenes.append({"type": "product", "image": "photo.jpg", "cutout": False, "title": brief.get("detail_title") or "Cada detalhe",
                       "subtitle": brief.get("detail_sub") or "", "transition": "whip"})
    if features:
        scenes.append({"type": "features", "title": brief.get("features_title") or "Por que você vai *amar*", "items": features, "transition": "slide"})
    # Sem "link na bio"/site: o mesmo vídeo vai para o TikTok, que pune quem manda o cliente para fora
    cta = {"type": "cta", "text": brief.get("cta") or "Garanta o seu", "sub": handle,
           "show_product": True, "confetti": True, "transition": "zoom"}
    if brief.get("urgency"):
        cta["urgency"] = brief["urgency"]
    scenes.append(cta)
    return {
        "format": "9:16", "fps": 30,
        "brand": {"name": brief.get("brand") or "", **colors},
        "watermark": False,
        "product": {"name": name, "image": "photo.jpg", "cutout": True},
        "music": "auto", "bpm": 118, "style": "pop", "sfx": True, "snap_to_beat": True,
        "motif": motif_for(brief, name),
        "scenes": scenes,
    }


def compress(path):
    """Versão leve para o storage: o motor sai em qualidade de master (~40 MB), e cada vez que o Instagram, o
    TikTok ou o Studio baixa o vídeo isso conta na banda do Supabase. 1080p com teto de 4 Mbps continua nítido
    no celular e fica ~4x menor. Se der erro ou não diminuir, usa o original."""
    small = path[:-4] + "-leve.mp4"
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-c:v", "libx264", "-preset", "medium", "-crf", "24",
                        "-maxrate", "4M", "-bufsize", "8M", "-pix_fmt", "yuv420p", "-profile:v", "high",
                        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", small], capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(small) or os.path.getsize(small) >= os.path.getsize(path):
        return path
    print(f"   leve: {os.path.getsize(path) / 1e6:.1f} MB -> {os.path.getsize(small) / 1e6:.1f} MB", flush=True)
    return small


def cinema_spec(brief, name, photos):
    """Roteiro do estilo cinematográfico: só a câmera se mexe sobre as fotos originais."""
    colors = {**COLORS, **{k: v for k, v in (brief.get("colors") or {}).items() if isinstance(v, str) and v.startswith("#")}}
    return {
        "photos": photos, "name": name,
        "hook": brief.get("hook") or f"Chegou *{name}*", "hook_sub": brief.get("hook_sub") or "",
        "features": [f for f in (brief.get("features") or []) if f][:3],
        "title": brief.get("title") or name, "subtitle": brief.get("subtitle") or "",
        "cta": brief.get("cta") or "Garanta o seu", "urgency": brief.get("urgency") or "",
        "handle": brief.get("handle") or "", "brand": brief.get("brand") or "",
        "colors": colors, "teaser": brief.get("teaser") is True,
    }


def render(row, suffix=""):
    with tempfile.TemporaryDirectory() as tmp:
        brief = row.get("brief") or {}
        style = brief.get("style") or "cinema"
        photos = []
        for i, url in enumerate(row["images"][: 7 if style == "cinema" else 1]):
            name = "photo.jpg" if i == 0 else f"photo{i}.jpg"
            try:
                download_photo(url, os.path.join(tmp, name))
                photos.append(name)
            except Exception as e:  # noqa: BLE001 — foto extra com problema não derruba o vídeo
                if i == 0:
                    raise
                print(f"   foto {i + 1} ignorada: {e}", flush=True)
        if style == "cinema":
            spec = cinema_spec(brief, row["name"], photos)
            # Padrão: vitrine (pin inteiro e nítido). O cinema.py ficou só para o suspense, que esconde o produto
            engine = CINEMA if spec["teaser"] else VITRINE
        else:
            spec, engine = briefing(brief, row["name"], brief.get("handle") or ""), AD
        with open(os.path.join(tmp, "briefing.json"), "w", encoding="utf-8") as f:
            json.dump(spec, f, ensure_ascii=False)
        out = os.path.join(tmp, "video.mp4")
        p = subprocess.run([sys.executable, engine, "briefing.json", "video.mp4"], cwd=tmp, capture_output=True, text=True, timeout=900)
        if p.returncode != 0 or not os.path.exists(out):
            raise RuntimeError(f"render falhou: {(p.stderr or p.stdout)[-400:]}")
        if engine != VITRINE:  # a vitrine já sai leve (~5 MB) e sem perder qualidade
            out = compress(out)
        with open(out, "rb") as f:
            data = f.read()
    path = f"{row['user_id']}/videos/{row['id']}{suffix}.mp4"
    http("POST", f"{URL}/storage/v1/object/media/{path}", data, {"Content-Type": "video/mp4", "x-upsert": "true"}, raw=True)
    return f"{URL}/storage/v1/object/public/media/{path}"


def main():
    if not URL or not KEY:
        sys.exit("Defina SUPABASE_URL e SUPABASE_SERVICE_KEY")
    if "--check" in sys.argv:  # usado pelo workflow para pular a instalação quando a fila está vazia
        requeue_stuck()
        print("queued" if queued() else "empty")
        return
    if "--redo-scheduled" in sys.argv:
        return redo_scheduled()
    # Lotes grandes (ex.: 50 vídeos da estratégia): continua pegando a fila até esvaziar ou chegar perto do limite do job
    started = time.time()
    while time.time() - started < 35 * 60:
        rows = queued()
        if not rows:
            break
        for row in rows:
            render_one(row)


def redo_scheduled():
    """Refaz, com o editor atual, os vídeos de produto que já estão agendados: troca só o arquivo do post (o horário e a
    legenda ficam iguais). Post que sai em menos de 20 minutos fica como está."""
    limit = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=20)).isoformat()
    posts = rest("GET", "posts?kind=eq.reel&status=in.(scheduled,pending_approval)&scheduled_at=gt."
                 f"{urllib.parse.quote(limit)}&order=scheduled_at&select=id,title,media") or []
    only = os.environ.get("REDO_ONLY") or ""  # regex: só os vídeos com isto no nome ou no roteiro
    suffix = "-" + dt.datetime.now(dt.timezone.utc).strftime("%y%m%d%H%M")
    done = failed = 0
    for post in posts:
        row = (rest("GET", f"product_videos?post_id=eq.{post['id']}&status=eq.ready&select=*") or [None])[0]
        old = ((post.get("media") or [{}])[0] or {}).get("url") or ""
        brief = (row or {}).get("brief") or {}
        # Só o que saiu deste editor (vídeo trocado à mão ou de outro estilo não é mexido)
        if not row or old != row.get("video_url") or (brief.get("style") or "cinema") != "cinema" or brief.get("teaser") is True:
            continue
        if only and not re.search(only, post["title"] + json.dumps(brief, ensure_ascii=False), re.I):
            continue
        print(f"-> {post['title']}", flush=True)
        try:
            url = render(row, suffix)
            media = [{**post["media"][0], "url": url}, *post["media"][1:]]
            if not rest("PATCH", f"posts?id=eq.{post['id']}&status=in.(scheduled,pending_approval)", {"media": media}):
                print("   o post já saiu; ficou o vídeo antigo", flush=True)
                continue
            rest("PATCH", f"product_videos?id=eq.{row['id']}", {"video_url": url})
            done += 1
            print("   ok", flush=True)
        except Exception as e:  # noqa: BLE001 — o vídeo antigo continua no post
            failed += 1
            print(f"   erro (ficou o vídeo antigo): {e}", flush=True)
    print(f"refeitos: {done}; com erro: {failed}", flush=True)


def render_one(row):
    claimed = rest("PATCH", f"product_videos?id=eq.{row['id']}&status=eq.queued",
                   {"status": "rendering", "attempts": row["attempts"] + 1, "error": None})
    if not claimed:
        return
    print(f"-> {row['name']} ({row['id']})", flush=True)
    try:
        url = render(row)
        rest("PATCH", f"product_videos?id=eq.{row['id']}", {"status": "rendered", "video_url": url, "error": None})
        print(f"   ok {url}", flush=True)
    except Exception as e:  # noqa: BLE001 — registra o erro na linha e segue para o próximo
        last = row["attempts"] + 1 >= MAX_ATTEMPTS
        rest("PATCH", f"product_videos?id=eq.{row['id']}", {"status": "failed" if last else "queued", "error": str(e)[:500]})
        print(f"   erro: {e}", flush=True)


if __name__ == "__main__":
    main()
