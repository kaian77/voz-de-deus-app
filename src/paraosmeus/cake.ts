// Bolo 3D montável (site da Joyce Costa · Para os Meus). Tudo feito por código, com cuidado no acabamento:
// andar com borda arredondada, cobertura com textura, bico de confeitar na base, drip escorrendo de verdade,
// morangos com sementinhas, rosetas de chantilly, confeitos que caem, topper dourado com o nome e boleira de porcelana.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ParametricGeometry } from "three/examples/jsm/geometries/ParametricGeometry.js";

export type Frosting = "chantininho" | "ganache" | "naked" | "pasta";
export type Drip = "none" | "chocolate" | "caramelo" | "morango" | "branco";
export type Topping = "morangos" | "rosetas" | "confeitos";
export type CakeState = { tiers: 1 | 2 | 3; frosting: Frosting; color: string; drip: Drip; toppings: Topping[]; name: string };

const H = 0.62; // altura de cada andar
const RADII = [1.0, 0.74, 0.5];
const DRIP_COLORS: Record<Exclude<Drip, "none">, number> = { chocolate: 0x3a1d12, caramelo: 0xb4652a, morango: 0xd65a6e, branco: 0xf5ecdf };

function rand(seed: number) { // aleatório que se repete (o bolo não muda de cara a cada clique)
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function noiseTexture(size = 256, strength = 26) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!;
  const img = x.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * strength; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  x.putImageData(img, 0, 0);
  // pinceladas largas de espátula
  for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},0.05)`; x.lineWidth = 6 + Math.random() * 18; x.beginPath(); const y = Math.random() * size; x.moveTo(0, y); x.bezierCurveTo(size / 3, y + 20, size / 1.5, y - 20, size, y + Math.random() * 10); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const BUMP = noiseTexture();

// Perfil do andar (borda de cima arredondada). Devolve também onde começa/termina a lateral no "v" da textura.
function tierProfile(r: number, h: number) {
  const rho = 0.07, pts: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, h - rho)];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(r - rho + Math.cos(a) * rho, h - rho + Math.sin(a) * rho)); }
  pts.push(new THREE.Vector2(0, h));
  // LatheGeometry põe o "v" da textura por índice do ponto: a lateral vai do ponto 1 ao 2
  const n = pts.length - 1;
  return { pts, side0: 1 / n, side1: 2 / n };
}

// Textura do "naked": camadas de massa e recheio aparecendo na lateral
function nakedTexture(side0: number, side1: number, seed: number) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 1024;
  const x = c.getContext("2d")!, R = rand(seed);
  x.fillStyle = "#f4e9da"; x.fillRect(0, 0, 256, 1024);
  const y0 = (1 - side1) * 1024, y1 = (1 - side0) * 1024, bands = [0.34, 0.08, 0.3, 0.08, 0.2];
  let y = y0;
  bands.forEach((b, i) => {
    const hh = (y1 - y0) * b;
    if (i % 2 === 0) { // massa
      const g = x.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, "#d9a066"); g.addColorStop(0.5, "#e8b980"); g.addColorStop(1, "#d39a5e");
      x.fillStyle = g; x.fillRect(0, y, 256, hh);
      for (let k = 0; k < 260; k++) { x.fillStyle = `rgba(120,70,30,${0.12 + R() * 0.2})`; x.beginPath(); x.arc(R() * 256, y + R() * hh, 0.6 + R() * 1.8, 0, 7); x.fill(); }
    } else { x.fillStyle = "#fbf3e6"; x.fillRect(0, y, 256, hh); }
    y += hh;
  });
  // véu de creme por cima (naked de verdade não é 100% nu)
  x.fillStyle = "rgba(250,243,232,0.32)";
  for (let k = 0; k < 90; k++) { x.fillRect(R() * 256, y0 + R() * (y1 - y0), 6 + R() * 40, 2 + R() * 10); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1);
  return t;
}

function strawberryTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#9e0f1f"); g.addColorStop(0.6, "#d8203a"); g.addColorStop(1, "#e2484a");
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) { const px = Math.random() * 256, py = 20 + Math.random() * 220; x.fillStyle = "rgba(255,226,120,.9)"; x.beginPath(); x.ellipse(px, py, 1.6, 2.6, 0, 0, 7); x.fill(); x.fillStyle = "rgba(120,0,20,.35)"; x.beginPath(); x.arc(px, py + 2.5, 2.4, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const STRAW_TEX = strawberryTexture();

function shadowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d")!, g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, "rgba(60,25,15,.42)"); g.addColorStop(0.55, "rgba(60,25,15,.14)"); g.addColorStop(1, "rgba(60,25,15,0)");
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

type Anim = { start: number; dur: number; run: (p: number) => void };
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeBack = (p: number) => { const c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const bounce = (p: number) => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375; };

export class Cake3D {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  controls: OrbitControls;
  root = new THREE.Group();
  cake = new THREE.Group();
  anims: Anim[] = [];
  state: CakeState | null = null;
  camGoal = { y: 0.9, dist: 6.2 };
  idle = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.3;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 1.0;

    const key = new THREE.DirectionalLight(0xfff1e2, 2.8); key.position.set(3, 6, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 3.5, bottom: -1, near: 1, far: 15 });
    const rim = new THREE.DirectionalLight(0xffd6e0, 1.1); rim.position.set(-4, 3, -4);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xfff6ee, 0xd9b4a2, 0.8));

    // mesa + sombra macia
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.33;
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.16 }));
    catcher.rotation.x = -Math.PI / 2; catcher.position.y = -0.329; catcher.receiveShadow = true;
    this.root.add(shadow, catcher, this.stand(), this.cake);
    this.scene.add(this.root);

    this.camera.position.set(0, 2.4, 6.2);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.enableDamping = true; c.enablePan = false; c.minDistance = 3.4; c.maxDistance = 9;
    c.minPolarAngle = 0.35; c.maxPolarAngle = 1.42; c.autoRotate = true; c.autoRotateSpeed = 0.9;
    c.target.set(0, 0.9, 0);
    c.addEventListener("start", () => { c.autoRotate = false; this.idle = performance.now(); });
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    const loop = (now: number) => {
      this.anims = this.anims.filter((a) => { const p = Math.min(1, Math.max(0, (now - a.start) / a.dur)); a.run(p); return p < 1; });
      if (!c.autoRotate && now - this.idle > 6000) c.autoRotate = true;
      // câmera acompanha a altura do bolo
      c.target.y += (this.camGoal.y - c.target.y) * 0.06;
      const d = this.camera.position.distanceTo(c.target);
      if (Math.abs(d - this.camGoal.dist) > 0.02 && c.autoRotate) {
        const dir = this.camera.position.clone().sub(c.target).normalize();
        this.camera.position.copy(c.target).addScaledVector(dir, d + (this.camGoal.dist - d) * 0.05);
      }
      c.update();
      r.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.zoom = w < h ? 0.78 : 1; this.camera.updateProjectionMatrix();
  }

  private stand() {
    const g = new THREE.Group();
    const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xfbf8f4, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
    const prof = [[0, -0.33], [0.55, -0.33], [0.6, -0.3], [0.22, -0.24], [0.12, -0.12], [0.14, -0.06], [1.32, -0.05], [1.36, -0.02], [1.33, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    const plate = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), porcelain); plate.castShadow = plate.receiveShadow = true;
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a85a, metalness: 1, roughness: 0.28 });
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(1.345, 0.012, 8, 128), gold); rimRing.rotation.x = Math.PI / 2; rimRing.position.y = -0.02;
    g.add(plate, rimRing);
    return g;
  }

  private frostingMat(s: CakeState, r: number, seed: number) {
    // cor um pouco mais viva: a luz de vitrine clareia os tons pastel
    const col = new THREE.Color(s.color).offsetHSL(0, 0.14, -0.05);
    switch (s.frosting) {
      case "ganache": return new THREE.MeshPhysicalMaterial({ color: 0x4a2414, roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.45, bumpMap: BUMP, bumpScale: 0.5 });
      case "pasta": return new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.4, sheen: 0.15, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5, envMapIntensity: 0.7 });
      case "naked": { const p = tierProfile(r, H); return new THREE.MeshStandardMaterial({ map: nakedTexture(p.side0, p.side1, seed), roughness: 0.8, bumpMap: BUMP, bumpScale: 1.2 }); }
      default: return new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.62, sheen: 0.4, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.6, envMapIntensity: 0.75, bumpMap: BUMP, bumpScale: 2.2 });
    }
  }
  private pipeColor(s: CakeState) {
    if (s.frosting === "ganache") return new THREE.Color(0x4a2618);
    if (s.frosting === "naked") return new THREE.Color(0xfbf3e6);
    return new THREE.Color(s.color).lerp(new THREE.Color(0xffffff), 0.25);
  }

  /** Bico de confeitar: bolinhas em volta da base (ou de uma borda) */
  private piping(r: number, y: number, size: number, col: THREE.Color) {
    const n = Math.round((2 * Math.PI * r) / (size * 1.55));
    const geo = new THREE.SphereGeometry(size, 14, 10); geo.scale(1, 0.78, 1.25);
    const mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0xffffff), bumpMap: BUMP, bumpScale: 1.5 });
    const im = new THREE.InstancedMesh(geo, mat, n); im.castShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      q.setFromEuler(new THREE.Euler(0.35, -a, 0));
      m.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, m);
    }
    return im;
  }

  /** Drip escorrendo: casca fina em volta do topo, com pingos de comprimentos diferentes e gota na ponta */
  private drip(r: number, color: number, seed: number) {
    const R = rand(seed), g = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
    const drips: { a: number; len: number; w: number }[] = [];
    const n = Math.round(r * 15);
    for (let i = 0; i < n; i++) drips.push({ a: ((i + R() * 0.6) / n) * Math.PI * 2, len: 0.12 + R() * 0.36, w: (0.03 + R() * 0.018) / r });
    const len = (a: number) => {
      let best = 0.05;
      for (const d of drips) { let da = Math.abs(a - d.a); da = Math.min(da, Math.PI * 2 - da); const x = da / d.w; if (x >= 1.35) continue; const k = x < 0.9 ? 1 : Math.sqrt(Math.max(0, 1 - ((x - 0.9) / 0.45) ** 2)); best = Math.max(best, 0.05 + (d.len - 0.05) * k); }
      return best;
    };
    const SEG = 300, ROWS = 26, rr = r + 0.014;
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS;
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2, L = len(a), bulge = 0.006 * Math.sin(t * Math.PI) + 0.01 * Math.pow(t, 6) * (L > 0.1 ? 1 : 0.3);
        // topo dobra por cima da borda (fica redondinho)
        const y = t === 0 ? 0.012 : -t * L, rad = t === 0 ? rr - 0.02 : rr + bulge;
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
      }
    }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const shell = new THREE.Mesh(geo, mat); shell.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr - 0.015, rr - 0.015, 0.02, 96), mat); cap.position.y = 0.004;
    g.add(shell, cap);
    for (const d of drips) { const tr = d.w * r * 1.05; const tip = new THREE.Mesh(new THREE.SphereGeometry(tr, 18, 12), mat); tip.scale.set(1, 1.15, 0.8); tip.position.set(Math.cos(d.a) * (rr + 0.004), -d.len + tr * 0.55, Math.sin(d.a) * (rr + 0.004)); g.add(tip); }
    return g;
  }

  private strawberry() {
    const prof = [[0, -0.12], [0.03, -0.11], [0.06, -0.075], [0.078, -0.03], [0.08, 0.01], [0.07, 0.04], [0.04, 0.055], [0, 0.058]].map(([x, y]) => new THREE.Vector2(x, y));
    const s = new THREE.Group();
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), new THREE.MeshPhysicalMaterial({ map: STRAW_TEX, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
    body.castShadow = true;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7d2c, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 4), leafMat); lf.rotation.z = Math.PI / 2.4; lf.rotation.y = (i / 6) * Math.PI * 2; lf.position.set(Math.cos(-(i / 6) * Math.PI * 2) * 0.03, 0.06, Math.sin(-(i / 6) * Math.PI * 2) * 0.03); s.add(lf); }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.04, 6), leafMat); stem.position.y = 0.08;
    s.add(body, stem);
    s.scale.setScalar(1.15);
    return s;
  }

  private rosette(col: THREE.Color) {
    const geo = new ParametricGeometry((u, v, target) => {
      const th = u * Math.PI * 2, prof = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.62) * Math.pow(1 - v, 0.55);
      const rad = 0.09 * prof * (1 + 0.16 * Math.cos(7 * th + v * 9)) + 0.003;
      target.set(Math.cos(th) * rad, v * 0.12, Math.sin(th) * rad);
    }, 96, 28);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0xffffff) }));
    m.castShadow = true;
    return m;
  }

  private topper(text: string) {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 360;
    const x = c.getContext("2d")!;
    let size = 170; x.font = `${size}px "Great Vibes", cursive`;
    while (x.measureText(text).width > 960 && size > 60) { size -= 8; x.font = `${size}px "Great Vibes", cursive`; }
    const g = x.createLinearGradient(0, 60, 0, 300); g.addColorStop(0, "#f7e3a6"); g.addColorStop(0.45, "#d4a24c"); g.addColorStop(0.55, "#b8862f"); g.addColorStop(1, "#f0d38a");
    x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    x.strokeStyle = "#a0702a"; x.lineWidth = 16; x.strokeText(text, 512, 190);
    x.fillStyle = g; x.fillText(text, 512, 190);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g3 = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.44), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, metalness: 0.65, roughness: 0.3, side: THREE.DoubleSide }));
    plane.position.y = 0.4; plane.castShadow = true;
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a85a, metalness: 1, roughness: 0.3 });
    for (const sx of [-0.34, 0.34]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), gold); st.position.set(sx, 0.17, -0.006); g3.add(st); }
    g3.add(plane);
    return g3;
  }

  /** Monta o bolo do zero e anima só o que mudou em relação ao estado anterior */
  set(s: CakeState) {
    const prev = this.state; this.state = { ...s, toppings: [...s.toppings] };
    const now = performance.now();
    this.cake.clear(); this.anims = [];
    let base = 0;
    const tierTops: { r: number; y: number }[] = [];
    for (let i = 0; i < s.tiers; i++) {
      const r = RADII[i], seed = 7 + i * 31;
      const tier = new THREE.Group();
      const prof = tierProfile(r, H);
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof.pts, 128), this.frostingMat(s, r, seed));
      body.castShadow = body.receiveShadow = true;
      tier.add(body);
      if (s.frosting !== "naked" || i === 0) tier.add(this.piping(r + 0.005, 0.035, i === 0 ? 0.055 : 0.045, this.pipeColor(s)));
      if (s.drip !== "none") {
        const d = this.drip(r, DRIP_COLORS[s.drip], seed); d.position.y = H; tier.add(d);
        if (!prev || prev.drip !== s.drip || i >= prev.tiers) { d.scale.y = 0.001; this.anims.push({ start: now + 250 + i * 180, dur: 1400, run: (p) => { d.scale.y = Math.max(0.001, easeOut(p)); } }); }
      }
      tier.position.y = base;
      // andar novo cai lá de cima
      if (!prev || i >= prev.tiers) {
        const y0 = base;
        tier.position.y = y0 + 3.5;
        this.anims.push({ start: now + i * 120, dur: 900, run: (p) => { tier.position.y = y0 + 3.5 * (1 - bounce(p)); } });
      }
      this.cake.add(tier);
      tierTops.push({ r, y: base + H });
      base += H;
    }
    const top = tierTops[tierTops.length - 1];
    const R = rand(99);
    const has = (t: Topping) => s.toppings.includes(t);
    const isNew = (t: Topping) => !prev || !prev.toppings.includes(t) || prev.tiers !== s.tiers;
    const hasName = s.name.trim().length > 0;

    if (has("rosetas")) {
      const col = this.pipeColor(s);
      tierTops.forEach((tt, k) => {
        const n = Math.round(tt.r * 11);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, ro = this.rosette(col);
          ro.position.set(Math.cos(a) * (tt.r - 0.1), tt.y + 0.002, Math.sin(a) * (tt.r - 0.1));
          ro.rotation.y = R() * 6;
          this.cake.add(ro);
          if (isNew("rosetas")) { ro.scale.setScalar(0.001); this.anims.push({ start: now + 300 + (k * n + i) * 40, dur: 500, run: (p) => ro.scale.setScalar(Math.max(0.001, easeBack(p))) }); }
        }
      });
    }
    if (has("morangos")) {
      const n = has("rosetas") ? 6 : 8, ring = has("rosetas") ? top.r - 0.28 : top.r - 0.14;
      const spots: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.3; spots.push(new THREE.Vector3(Math.cos(a) * ring, top.y + 0.1, Math.sin(a) * ring)); }
      if (!hasName) spots.push(new THREE.Vector3(0, top.y + 0.11, 0));
      spots.forEach((v, i) => {
        const st = this.strawberry(); st.position.copy(v); st.rotation.set(0.25 * (R() - 0.5), R() * 6, 0.25 * (R() - 0.5));
        this.cake.add(st);
        if (isNew("morangos")) { st.scale.setScalar(0.001); this.anims.push({ start: now + 350 + i * 90, dur: 600, run: (p) => st.scale.setScalar(Math.max(0.001, 1.15 * easeBack(p))) }); }
      });
    }
    if (has("confeitos")) {
      const n = 220, geo = new THREE.CapsuleGeometry(0.011, 0.04, 3, 6);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6 }), n);
      const palette = [0xf7a8b8, 0xfff1a8, 0xa8d8f7, 0xb9f2c4, 0xffffff, 0xe7b6f2, 0xffb37a].map((c) => new THREE.Color(c));
      const finals: THREE.Matrix4[] = [], delays: number[] = [];
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      for (let i = 0; i < n; i++) {
        let x = 0, z = 0;
        do { x = (R() * 2 - 1) * top.r * 0.92; z = (R() * 2 - 1) * top.r * 0.92; } while (x * x + z * z > (top.r * 0.92) ** 2 || (hasName && x * x + z * z < 0.05));
        q.setFromEuler(new THREE.Euler(Math.PI / 2, R() * 6, 0));
        const f = new THREE.Matrix4().compose(new THREE.Vector3(x, top.y + (s.drip !== "none" ? 0.03 : 0.014), z), q, new THREE.Vector3(1, 1, 1));
        finals.push(f); delays.push(R());
        im.setMatrixAt(i, f); im.setColorAt(i, palette[i % palette.length]);
      }
      this.cake.add(im);
      if (isNew("confeitos")) {
        const p0 = new THREE.Vector3(), s1 = new THREE.Vector3(), q1 = new THREE.Quaternion();
        this.anims.push({ start: now + 200, dur: 1600, run: (p) => {
          for (let i = 0; i < n; i++) {
            const local = Math.min(1, Math.max(0, (p - delays[i] * 0.45) / 0.55));
            finals[i].decompose(p0, q1, s1);
            p0.y += 2.2 * (1 - bounce(local));
            m.compose(p0, q1, s1); im.setMatrixAt(i, m);
          }
          im.instanceMatrix.needsUpdate = true;
        } });
      }
    }
    if (hasName) {
      const tp = this.topper(s.name.trim().slice(0, 22)); tp.position.y = top.y; this.cake.add(tp);
      if (!prev || prev.name !== s.name || prev.tiers !== s.tiers) { tp.scale.setScalar(0.001); this.anims.push({ start: now + 300, dur: 700, run: (p) => tp.scale.setScalar(Math.max(0.001, easeBack(p))) }); }
    }
    // câmera enquadra a altura do bolo
    const hTot = s.tiers * H + (hasName ? 0.6 : 0.2);
    this.camGoal = { y: hTot * 0.45, dist: 4.6 + s.tiers * 0.75 };
    this.controls.autoRotate = true;
  }
}
