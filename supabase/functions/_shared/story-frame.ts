
/**
 * Foto quadrada do produto → story em pé (1080x1920): a foto inteira no meio e a própria foto bem desfocada
 * cobrindo o fundo (o Instagram corta a foto quadrada para a tela em pé e o pin ficava enorme, cortado).
 */
export async function storyFrame(bytes: Uint8Array) {
  // Importa só na hora: se a biblioteca não carregar, só o story fica sem moldura (o cron inteiro não cai)
  const { Image } = await import("npm:imagescript@1.3.0");
  const W = 1080, H = 1920, TW = 27, TH = 48;
  const src = await Image.decode(bytes);
  const s = src.bitmap, sw = src.width, sh = src.height;
  // fundo: média de cada bloco da foto (recorte em pé do meio) numa grade pequena…
  const cw = Math.min(sw, sh * W / H), ch = cw * H / W, cx = (sw - cw) / 2, cy = (sh - ch) / 2;
  const tiny = new Float32Array(TW * TH * 3);
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const x0 = Math.floor(cx + tx * cw / TW), x1 = Math.max(x0 + 1, Math.floor(cx + (tx + 1) * cw / TW));
    const y0 = Math.floor(cy + ty * ch / TH), y1 = Math.max(y0 + 1, Math.floor(cy + (ty + 1) * ch / TH));
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * sw + x) * 4;
      r += s[i]; g += s[i + 1]; b += s[i + 2]; n++;
    }
    const o = (ty * TW + tx) * 3;
    tiny[o] = r / n; tiny[o + 1] = g / n; tiny[o + 2] = b / n;
  }
  // …ampliada com mistura suave (vira desfoque) e um pouco escura para o pin se destacar
  const out = new Image(W, H), d = out.bitmap;
  for (let y = 0; y < H; y++) {
    const fy = Math.min(TH - 1, Math.max(0, (y + 0.5) * TH / H - 0.5)), y0 = Math.floor(fy), y1 = Math.min(TH - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(TW - 1, Math.max(0, (x + 0.5) * TW / W - 0.5)), x0 = Math.floor(fx), x1 = Math.min(TW - 1, x0 + 1), wx = fx - x0;
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = tiny[(y0 * TW + x0) * 3 + c] * (1 - wx) + tiny[(y0 * TW + x1) * 3 + c] * wx;
        const b = tiny[(y1 * TW + x0) * 3 + c] * (1 - wx) + tiny[(y1 * TW + x1) * 3 + c] * wx;
        d[i + c] = (a * (1 - wy) + b * wy) * 0.72;
      }
      d[i + 3] = 255;
    }
  }
  // foto inteira no meio, com 40 px de margem dos lados
  const fw = Math.min(1000, sw), fh = Math.round(sh * fw / sw);
  const fg = fw === sw ? src : src.resize(fw, fh);
  out.composite(fg, Math.round((W - fw) / 2), Math.round((H - fh) / 2));
  return await out.encodeJPEG(88);
}
