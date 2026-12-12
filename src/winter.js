// La web en Navidad (index.html sólo lo carga del 1 de diciembre al 6 de enero, o con ?xmas=1):
//   - una guirnalda arriba, con los colores del menú, que se encienden por turnos; pulsar una bombilla toca
//     la siguiente nota de «Jingle Bells»
//   - nieve que cae y cuaja en el suelo, en las letras del título y en el botón. El ratón (o el dedo) la barre,
//     y al hacer girar la estrella se levanta un remolino (evento star-spin, de star.js)
// Con «reducir movimiento» no se mueve nada: nieve cuajada y luces fijas.
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dpr = () => Math.min(devicePixelRatio || 1, 2);

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
// ruido suave de una dimensión
function noise1(seed) {
  const r = rng(seed), v = Array.from({ length: 256 }, r);
  return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i & 255] * (1 - u) + v[(i + 1) & 255] * u; };
}

function layer(className, parent, before) {
  const cv = document.createElement('canvas');
  cv.className = className;
  cv.setAttribute('aria-hidden', 'true');
  parent.insertBefore(cv, before || null);
  return cv;
}
function sprite(w, h, draw) {
  const s = dpr(), cv = document.createElement('canvas');
  cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s);
  const c = cv.getContext('2d');
  c.scale(s, s);
  draw(c);
  return cv;
}

const main = document.querySelector('main');
const title = document.querySelector('h1'), join = document.querySelector('.join');
const back = layer('winter', document.body, main), ground = layer('winter', document.body, main), front = layer('winter', document.body);
const bc = back.getContext('2d'), gc = ground.getContext('2d'), fc = front.getContext('2d');
let W = 0, H = 0;

// ---------- nieve suelta ----------
const dot = sprite(16, 16, (c) => {
  const g = c.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(244,249,255,.85)'); g.addColorStop(1, 'rgba(225,236,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 16, 16);
});
let flakes = [];
const powder = [];
function newFlake(near, anywhere) {
  const k = near ? 0.75 + Math.random() * 0.5 : 0.3 + Math.random() * 0.4;
  return {
    near, r: k * (near ? 2.5 : 2.2), a: near ? 0.95 : 0.25 + k * 0.6,
    x: Math.random() * (W + 80) - 40, y: anywhere ? Math.random() * H : -10 - Math.random() * 40,
    fall: 20 + k * 34, sway: Math.random() * TAU, rate: 0.5 + Math.random() * 0.8, wide: 6 + Math.random() * 12,
    vx: 0, vy: 0,
  };
}
function puff(x, y, vx, vy, r) {
  if (powder.length > 500 || still) return;
  powder.push({ x, y, vx, vy, r: r || 0.8 + Math.random() * 1.5, a: 0.95, age: 0 });
}

// ---------- nieve cuajada ----------
// Un montón: por cada columna (CSS px), la altura de la superficie, lo que aguanta y lo que hay ahora.
class Pile {
  constructor(host, over, under, drip, round, slip) {
    this.host = host; this.over = over; this.under = under;       // lo que sobresale por arriba y por abajo del borde
    this.drip = drip; this.round = round;                         // largo de los goterones y radio de los extremos
    this.slip = slip;                                             // cuánto resbala en las cuestas
    this.cv = layer('pile', host);
    this.c = this.cv.getContext('2d');
    this.fill = 0.75;
  }
  // top: altura de la superficie en cada columna (px desde arriba del host; NaN donde no hay)
  set(top, height, seed) {
    const n = top.length, noise = noise1(seed), old = this.snow && this.snow.length === n ? this.snow : null;
    this.n = n; this.top = top;
    this.max = new Float32Array(n); this.parts = [];
    for (let i = 0; i < n;) {
      if (Number.isNaN(top[i])) { i++; continue; }
      let j = i + 1;
      while (j < n && Math.abs(top[j] - top[j - 1]) <= 2.5) j++;
      const len = j - i;
      // ni en las rendijas, resguardadas entre dos bordes más altos (la de la u)
      const pit = len < 13 && i > 0 && j < n && top[i - 1] < top[i] - 8 && top[j] < top[j - 1] - 8;
      if (len >= 4 && !pit) {
        const e = Math.min(this.round, len / 2), size = height * Math.sqrt(Math.min(1, len / 24));
        for (let k = i; k < j; k++) {
          const a = Math.max(i, k - 2), b = Math.min(j - 1, k + 2), slope = Math.abs(top[b] - top[a]) / Math.max(1, b - a);
          const edge = 1 - Math.min(1, (Math.min(k - i, j - 1 - k) + 0.5) / e);
          this.max[k] = size * Math.sqrt(1 - edge * edge) * clamp(1.3 - slope * this.slip, 0, 1) * (0.72 + 0.5 * noise(k / 11));
        }
        this.parts.push([i, j]);
      }
      i = j;
    }
    for (let pass = 0; pass < 2; pass++) for (const [i, j] of this.parts) {
      let p = this.max[i];
      for (let k = i; k < j; k++) { const v = (p + this.max[k] * 2 + this.max[Math.min(j - 1, k + 1)]) / 4; p = this.max[k]; this.max[k] = v; }
    }
    this.snow = old || this.max.map((v) => v * this.fill);
    const s = dpr(), w = n + 8, h = this.over + this.under;
    this.cv.width = Math.round(w * s); this.cv.height = Math.round(h * s);
    Object.assign(this.cv.style, { left: '-4px', top: `${-this.over}px`, width: `${w}px`, height: `${h}px` });
    this.noise = noise; this.s = s;
    this.draw();
  }
  grow(dt) {
    let dirty = false;
    for (let i = 0; i < this.n; i++) if (this.snow[i] < this.max[i]) {
      this.snow[i] = Math.min(this.max[i], this.snow[i] + (this.max[i] * dt) / 50);
      dirty = true;
    }
    if (dirty) this.dirty = true;
  }
  // un copo que cae en la columna i
  land(i) {
    for (let k = Math.max(0, i - 3); k <= Math.min(this.n - 1, i + 3); k++)
      this.snow[k] = Math.min(this.max[k] * 1.15, this.snow[k] + this.max[k] * 0.1 * (1 - Math.abs(k - i) / 4));
    this.dirty = true;
  }
  // quita la nieve entre dos columnas y la tira en polvo
  knock(from, to, vx, vy, keep = 0) {
    const r = this.host.getBoundingClientRect();
    let lost = 0;
    for (let i = Math.max(0, Math.floor(from)); i <= Math.min(this.n - 1, to); i++) {
      const gone = this.snow[i] * (1 - keep);
      if (gone < 0.4) continue;
      lost += gone;
      if (Math.random() < 0.16 + gone * 0.05) puff(r.left + i, r.top + this.top[i] - this.snow[i] * Math.random(),
        vx * (0.4 + Math.random() * 0.8) + (Math.random() - 0.5) * 40, vy * Math.random() - Math.random() * 30);
      this.snow[i] *= keep;
    }
    if (lost) this.dirty = true;
  }
  path(c, dy) {
    c.beginPath();
    for (const [i, j] of this.parts) {
      let a = i;
      while (a < j) {
        while (a < j && this.snow[a] < 0.35) a++;
        let b = a;
        while (b < j && this.snow[b] >= 0.35) b++;
        if (b - a > 2) {
          c.moveTo(a + 4, this.top[a] + this.over + dy);
          for (let k = a; k < b; k++) c.lineTo(k + 4.5, this.top[k] + this.over - this.snow[k] + dy);
          // por abajo monta un poco sobre el borde, con goterones
          for (let k = b - 1; k >= a; k--) {
            const lip = Math.sin(Math.min(1, Math.min(k - a, b - 1 - k) / 5) * Math.PI / 2) * Math.min(1, this.snow[k] / 4);
            c.lineTo(k + 4.5, this.top[k] + this.over + dy + lip * (0.8 + this.drip * Math.pow(this.noise(k / 7 + 90), 2)));
          }
          c.closePath();
        }
        a = b;
      }
    }
  }
  draw() {
    const { c, s } = this;
    this.dirty = false;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.clearRect(0, 0, this.n + 8, this.over + this.under);
    c.save();
    c.shadowColor = 'rgba(8,10,40,.55)'; c.shadowBlur = 3 * s; c.shadowOffsetY = 1.6 * s;
    c.fillStyle = '#b9cdea';
    this.path(c, 0.6); c.fill();
    c.restore();
    c.fillStyle = '#fbfdff';
    this.path(c, -0.6); c.fill();
  }
}

const titlePile = new Pile(title, 14, 60, 3.2, 9, 1.15), joinPile = new Pile(join, 20, 22, 5, 14, 0.12);
const piles = [titlePile, joinPile];

// el perfil de arriba de las letras, pintándolas aparte en el mismo sitio que en la página
function titleTop() {
  const box = title.getBoundingClientRect(), st = getComputedStyle(title), node = title.firstChild, text = node.data, s = 2;
  const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true });
  const n = Math.round(box.width), h = Math.ceil(box.height);
  cv.width = n * s; cv.height = h * s;
  c.scale(s, s);
  c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  const ascent = c.measureText(text).fontBoundingBoxAscent, range = document.createRange();
  for (let i = 0; i < text.length; i++) {
    range.setStart(node, i); range.setEnd(node, i + 1);
    const r = range.getBoundingClientRect();
    c.fillText(text[i], r.left - box.left, r.top - box.top + ascent);
  }
  const px = c.getImageData(0, 0, cv.width, cv.height).data, top = new Float32Array(n).fill(NaN);
  for (let x = 0; x < n; x++) for (let y = 0; y < cv.height; y++) if (px[(y * cv.width + x * s) * 4 + 3] > 120) { top[x] = y / s; break; }
  return top;
}
function joinTop() {
  const n = Math.round(join.offsetWidth), r = parseFloat(getComputedStyle(join).borderTopLeftRadius) || 0, top = new Float32Array(n);
  for (let x = 0; x < n; x++) { const d = Math.max(0, r - Math.min(x + 0.5, n - x - 0.5)); top[x] = r - Math.sqrt(r * r - d * d); }
  return top;
}

// ---------- el suelo ----------
const COL = 3;
const hill = noise1(77), hill2 = noise1(1234);
// land: la altura de verdad; shown: la que se pinta, que va detrás con suavidad (nada cambia de golpe)
let land = new Float32Array(0), shown = land, landMax = land, landH = 0, far = land, landDirty = true, glints = [];
function layGround() {
  const n = Math.ceil(W / COL) + 2, free = H - document.querySelector('.link').getBoundingClientRect().bottom;
  landH = clamp(Math.min(H * 0.052, free - 14), 10, 44);
  landMax = new Float32Array(n); far = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * COL;
    landMax[i] = landH * (0.38 + 0.5 * hill(x / 260) + 0.14 * hill(x / 70 + 40));
    far[i] = landH * (0.62 + 0.5 * hill2(x / 330 + 9) + 0.07 * hill2(x / 60));
  }
  land = landMax.map((v) => v * 0.85);
  shown = land.slice();
  const r = rng(99);
  glints = Array.from({ length: Math.round(W / 46) }, () => ({ x: r() * W, d: 0.12 + r() * 0.75, t: r() * TAU, v: 0.6 + r() * 1.3 }));
  landDirty = true;
}
const landAt = (x) => shown[clamp(Math.round(x / COL), 0, shown.length - 1)] || 0;
function drawGround() {
  landDirty = false;
  const h = ground.clientHeight;
  gc.clearRect(0, 0, W, h);
  const trace = (a) => {
    gc.beginPath(); gc.moveTo(-COL * 3, h + 9);
    for (let i = 0; i < a.length; i++) gc.lineTo(i * COL, h - a[i]);
    gc.lineTo(W + COL * 4, h + 9); gc.closePath();
  };
  let g = gc.createLinearGradient(0, h - landH * 1.15, 0, h);
  g.addColorStop(0, '#29344d'); g.addColorStop(1, '#131a29');
  gc.fillStyle = g; trace(far); gc.fill();
  g = gc.createLinearGradient(0, h - landH, 0, h);
  g.addColorStop(0.1, '#d9e4f5'); g.addColorStop(0.6, '#a5b7d6'); g.addColorStop(1, '#6a80a8');
  gc.save();
  gc.shadowColor = 'rgba(190,212,255,.2)'; gc.shadowBlur = 12 * dpr();
  gc.fillStyle = g; trace(shown); gc.fill();
  gc.restore();
  gc.strokeStyle = 'rgba(255,255,255,.5)'; gc.lineWidth = 1.2; gc.stroke();
}
// el ratón abre una hondonada en la nieve del suelo; parte se queda en una loma baja y ancha por delante y el resto
// salta en polvo. La hondonada y la loma son perfiles fijos respecto al ratón: insistir en un sitio no los hace crecer
function plough(x0, y0, x1, y1) {
  if (H - Math.max(y0, y1) > landH * 1.5) return;
  const steps = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 6)), dir = Math.sign(x1 - x0);
  for (let s = 1; s <= steps; s++) dig(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps, dir, (x1 - x0) / steps);
}
function dig(x, y, dir, speed) {
  const R = 58, HEAP = 130, depth = H - y, low = Math.max(3, depth - 8);
  let moved = 0;
  for (let i = Math.max(0, Math.ceil((x - R) / COL)); i <= Math.min(land.length - 1, (x + R) / COL); i++) {
    const u = (i * COL - x) / R, top = low + landH * 1.15 * u * u;
    if (land[i] > top) { moved += land[i] - top; land[i] = top; }
  }
  if (moved < 0.5) return;
  for (const side of dir ? [dir] : [-1, 1]) for (let d = R * 0.7; d < R * 0.7 + HEAP; d += COL) {
    const i = Math.round((x + side * d) / COL), hump = Math.sin((Math.PI * (d - R * 0.7)) / HEAP) ** 2;
    if (i < 0 || i >= land.length) continue;
    const room = landMax[i] + landH * 0.16 * hump - land[i];
    if (room > 0) land[i] += Math.min(room, (moved * 0.06 * hump));
  }
  if (Math.random() < moved / 40) puff(x + (Math.random() - 0.5) * R, H - landAt(x), speed * (6 + Math.random() * 14) + (Math.random() - 0.5) * 50, -30 - Math.random() * 70);
}
// lo que se pinta alcanza a lo de verdad en unas décimas
function ease(dt) {
  const k = 1 - Math.exp(-dt * 7);
  let change = 0;
  for (let i = 0; i < land.length; i++) { const v = (land[i] - shown[i]) * k; shown[i] += v; change = Math.max(change, Math.abs(v)); }
  if (change > 0.003) landDirty = true;
}
function settle(dt) {
  for (let i = 1; i < land.length - 1; i++) {
    const flat = (land[i - 1] + land[i + 1]) / 2 - land[i], steep = Math.abs(land[i - 1] - land[i + 1]) / (2 * COL);
    land[i] += flat * Math.min(1, dt * (2 + steep * 26)) * 0.5 + (landMax[i] - land[i]) * dt * 0.05;
  }
}

// ---------- guirnalda ----------
const COLORS = [['#ff5a52', '#a30d14'], ['#ffc64a', '#a86400'], ['#4fe07c', '#0d7a35'], ['#4fb0ff', '#0b4fa0'], ['#e86bff', '#7b12a0']];
let bulbArt = [], bulbs = [], cable = null;
function bulbSprites() {
  bulbArt = COLORS.map(([a, b]) => {
    const art = (on) => sprite(20, 30, (c) => {
      c.translate(10, 2); c.scale(1, -1); c.translate(0, 0);
      c.fillStyle = '#1c3d29'; c.beginPath(); c.rect(-3, -7, 6, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(-2, -6.5, 1.2, 6);
      const g = c.createRadialGradient(-1, -13, 0.8, 0, -12, 9);
      if (on) { g.addColorStop(0, '#fff'); g.addColorStop(0.3, a); g.addColorStop(1, b); }
      else { g.addColorStop(0, a); g.addColorStop(0.6, b); g.addColorStop(1, '#14080a'); }
      c.fillStyle = g; c.beginPath(); c.moveTo(-3, -7);
      c.bezierCurveTo(-7, -12, -4.5, -18, 0, -22.5); c.bezierCurveTo(4.5, -18, 7, -12, 3, -7); c.fill();
      c.fillStyle = `rgba(255,255,255,${on ? 0.85 : 0.4})`;
      c.beginPath(); c.ellipse(-2, -13.5, 0.9, 2.8, 0.25, 0, TAU); c.fill();
    });
    const glow = sprite(96, 96, (c) => {
      const n = parseInt(a.slice(1), 16), rgb = `${n >> 16},${(n >> 8) & 255},${n & 255}`, g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, `rgba(${rgb},.9)`); g.addColorStop(0.3, `rgba(${rgb},.32)`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 96, 96);
    });
    return { off: art(false), on: art(true), glow };
  });
}
function layLights() {
  const swags = Math.max(2, Math.round(W / 620) * 2), w = W / swags;      // pares: en el centro, sobre la estrella, va alta
  const sag = clamp(H * 0.034, 14, 26), y0 = -4;
  const at = (x) => { const u = ((x / w) % 1 + 1) % 1; return y0 + sag * 4 * u * (1 - u); };
  const n = Math.max(3, Math.round(w / 50));
  bulbs = [];
  for (let s = 0; s < swags; s++) for (let i = 0; i < n; i++) {
    const x = (s + (i + 0.5) / n) * w;
    bulbs.push({ x, y: at(x), c: bulbs.length % COLORS.length, a: 0, v: 0, flash: 0, phase: Math.random() * TAU });
  }
  cable = new Path2D();
  for (let s = 0; s < swags; s++) { cable.moveTo(s * w, y0); cable.quadraticCurveTo((s + 0.5) * w, y0 + sag * 2, (s + 1) * w, y0); }
}
const bulbAt = (x, y) => bulbs.find((b) => Math.hypot(x - b.x, y - b.y - 9) < 18);      // aunque se balancee
function drawLights(t) {
  for (const [color, width, dy] of [['rgba(0,0,0,.5)', 3, 1.2], ['#15382a', 1.8, 0], ['#3a7350', 0.6, -0.5]]) {
    fc.save(); fc.translate(0, dy); fc.strokeStyle = color; fc.lineWidth = width; fc.stroke(cable); fc.restore();
  }
  for (const b of bulbs) {
    const art = bulbArt[b.c];
    const on = still ? 0.8 : clamp(Math.max(0.5 + 0.75 * Math.sin(t * 1.5 - (b.c * TAU) / COLORS.length), b.flash * 1.6), 0, 1);
    fc.save();
    fc.translate(b.x, b.y - 1);
    fc.rotate(-b.a);
    fc.scale(0.72, 0.72);
    fc.drawImage(art.off, -10, -2, 20, 30);
    if (on > 0.01) {
      fc.globalAlpha = on;
      fc.drawImage(art.on, -10, -2, 20, 30);
      fc.globalCompositeOperation = 'lighter';
      const size = 72 + b.flash * 60;
      fc.globalAlpha = on * (0.3 + b.flash * 0.5);
      fc.drawImage(art.glow, -size / 2, 13 - size / 2, size, size);
    }
    fc.restore();
  }
}

// ---------- «Jingle Bells», una nota por bombilla pulsada ----------
const NOTES = { C: 523.25, D: 587.33, E: 659.25, F: 698.46, G: 783.99 };
const TUNE = 'EEEEEEEGCDEFFFFFEEEEDDEDGEEEEEEEGCDEFFFFFEEEGGFDC';
let audio = null, note = 0, lastNote = 0;
function ring() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio ||= new Ctx();
  audio.resume?.();
  if (performance.now() - lastNote > 6000) note = 0;      // si se deja un rato, vuelve a empezar
  lastNote = performance.now();
  const hz = NOTES[TUNE[note++ % TUNE.length]], t = audio.currentTime + 0.005;
  for (const [mult, vol, len] of [[1, 0.13, 1.3], [2.76, 0.045, 0.55], [5.4, 0.018, 0.25]]) {      // una campanita
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = hz * mult;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + len);
  }
}

// ---------- ratón y dedo ----------
let mx = -999, my = -999, mvx = 0, mvy = 0, mt = 0;
addEventListener('pointermove', (e) => {
  const now = performance.now(), dt = Math.max(8, now - mt) / 1000, fresh = now - mt < 120;
  const dx = fresh ? e.clientX - mx : 0, dy = fresh ? e.clientY - my : 0;
  mvx = clamp(dx / dt, -900, 900); mvy = clamp(dy / dt, -900, 900);
  mx = e.clientX; my = e.clientY; mt = now;
  root.classList.toggle('on-bulb', e.pointerType === 'mouse' && !!bulbAt(mx, my));
  if (still) return;
  for (const p of piles) {
    const r = p.host.getBoundingClientRect(), x = mx - r.left, i = clamp(Math.round(x), 0, p.n - 1);
    if (x < -8 || x > p.n + 8 || Number.isNaN(p.top[i])) continue;
    const y = my - r.top - p.top[i];
    if (y > -p.max[i] - 8 && y < 16) p.knock(Math.min(x, x - dx) - 7, Math.max(x, x - dx) + 7, mvx * 0.22, Math.min(0, mvy * 0.1) - 20);
  }
  plough(mx - dx, my - dy, mx, my);
  for (const b of bulbs) {
    const d = Math.hypot(mx - b.x, my - b.y - 12);
    if (d < 30) b.v += clamp(mvx, -500, 500) * 0.004 * (1 - d / 30);
  }
}, { passive: true });
addEventListener('pointerdown', (e) => {
  const b = bulbAt(e.clientX, e.clientY);
  if (!b) return;
  b.flash = 1; b.v = (b.v < 0 ? -1 : 1) * 3.5;
  ring();
});

let whirl = 0, shaken = false;
addEventListener('star-spin', (e) => {
  whirl = clamp(e.detail, -24, 24);
  if (Math.abs(whirl) > 12 && !shaken) {      // con el tirón, las letras sueltan la nieve
    shaken = true;
    titlePile.knock(0, titlePile.n, whirl * 5, -40, 0.12);
    for (const b of bulbs) b.v += (Math.random() - 0.2) * whirl * 0.12;
  } else if (Math.abs(whirl) < 5) shaken = false;
});

// ---------- animación ----------
function star() { const r = document.querySelector('.hero').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
let sx = 0, sy = 0, boxes = [];
function step(dt, t) {
  const breeze = Math.sin(t * 0.13) * 9 + Math.sin(t * 0.37 + 2) * 5;
  for (const f of flakes) {
    f.sway += f.rate * dt;
    const px = f.x - mx, py = f.y - my, pd = Math.hypot(px, py);
    if (pd < 90 && t * 1000 - mt < 60) { const k = (1 - pd / 90) * dt * 5; f.vx += mvx * k; f.vy += mvy * k; }
    if (whirl) {
      // remolino alrededor de la estrella: los copos de delante van hacia un lado y los de detrás, hacia el otro
      const dx = f.x - sx, dy = f.y - sy, d = Math.hypot(dx, dy * 1.4), k = Math.exp(-((d / 300) ** 2)) * Math.abs(whirl) * dt;
      f.vx += (f.near ? 1 : -1) * Math.sign(whirl) * k * 190 - dx * k * 0.5;
      f.vy -= k * 34;
    }
    f.vx *= Math.exp(-dt * 1.6); f.vy *= Math.exp(-dt * 1.6);
    f.x += (f.vx + breeze * (f.near ? 1.2 : 0.7) + Math.cos(f.sway) * f.wide) * dt;
    const y0 = f.y;
    f.y += (f.fall + f.vy) * dt;
    if (f.x < -50) f.x += W + 90; else if (f.x > W + 50) f.x -= W + 90;
    let gone = f.y > H - landAt(f.x) * (f.near ? 1 : 1.1);
    if (gone && f.near) { const i = clamp(Math.round(f.x / COL), 1, land.length - 2); land[i] = Math.min(landH * 1.4, land[i] + 0.5); }
    if (!gone && f.near) for (const { p, r } of boxes) {
      const i = Math.round(f.x - r.left);
      if (i < 0 || i >= p.n || p.max[i] < 0.5) continue;
      const y = r.top + p.top[i] - p.snow[i];
      if (y0 <= y && f.y >= y) { p.land(i); gone = true; break; }
    }
    if (gone) Object.assign(f, newFlake(f.near, false));
  }
  for (let i = powder.length - 1; i >= 0; i--) {
    const p = powder[i];
    p.age += dt;
    p.vy += 230 * dt; p.vx *= Math.exp(-dt * 1.5); p.vy *= Math.exp(-dt * 1.1);
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.a = 0.95 - smooth(0.9, 2.6, p.age) * 0.95;
    if (p.a <= 0.01 || p.y > H - landAt(p.x)) powder.splice(i, 1);
  }
  for (const b of bulbs) {
    b.v += (-b.a * 42 + (breeze * 0.02 + Math.sin(t * 1.1 + b.phase) * 0.05) * 6) * dt;
    b.v *= Math.exp(-dt * 1.8);
    b.a = clamp(b.a + b.v * dt, -1.2, 1.2);
    b.flash *= Math.exp(-dt * 2.2);
  }
  whirl *= Math.exp(-dt * 4);
  if (Math.abs(whirl) < 0.05) whirl = 0;
}
function draw(t) {
  bc.clearRect(0, 0, W, H);
  fc.clearRect(0, 0, W, H);
  for (const f of flakes) {
    const c = f.near ? fc : bc;
    // los de delante se apagan al llegar a la estrella: no le cruzan la cara
    c.globalAlpha = f.near ? f.a * smooth(85, 125, Math.hypot(f.x - sx, f.y - sy + 18)) : f.a;
    c.drawImage(dot, f.x - f.r * 1.6, f.y - f.r * 1.6, f.r * 3.2, f.r * 3.2);
  }
  for (const p of powder) { fc.globalAlpha = p.a; fc.drawImage(dot, p.x - p.r * 1.5, p.y - p.r * 1.5, p.r * 3, p.r * 3); }
  for (const g of glints) {      // brillos en la nieve del suelo
    const a = still ? 0.4 : Math.pow(Math.max(0, Math.sin(t * g.v + g.t)), 12);
    if (a < 0.02) continue;
    const y = H - landAt(g.x) * g.d;
    fc.globalAlpha = a; fc.drawImage(dot, g.x - 3, y - 3, 6, 6);
  }
  fc.globalAlpha = 1;
  if (landDirty) drawGround();
  drawLights(t);
}

function size(cv, c, w, h) {
  const s = dpr();
  cv.width = Math.round(w * s); cv.height = Math.round(h * s);
  cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  c.setTransform(s, 0, 0, s, 0, 0);
}
function layout() {
  W = root.clientWidth; H = root.clientHeight;
  size(back, bc, W, H); size(front, fc, W, H); size(ground, gc, W, 130);
  bulbSprites();
  layGround(); layLights();
  titlePile.set(titleTop(), clamp(title.offsetHeight * 0.13, 5, 8), 31);
  joinPile.set(joinTop(), 11, 58);
  [sx, sy] = star();
  const area = W * H, n = still ? 0 : 1;
  flakes = [
    ...Array.from({ length: n * clamp(area / 12000, 26, 130) | 0 }, () => newFlake(false, true)),
    ...Array.from({ length: n * clamp(area / 24000, 14, 60) | 0 }, () => newFlake(true, true)),
  ];
  if (still) draw(0);
}

let last = 0, slow = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now; slow += dt;
  if (slow > 0.08) {      // lo que cambia despacio, unas 12 veces por segundo
    settle(slow);
    for (const p of piles) p.grow(slow);
    boxes = piles.map((p) => ({ p, r: p.host.getBoundingClientRect() }));
    slow = 0;
  }
  for (const p of piles) if (p.dirty) p.draw();
  ease(dt);
  step(dt, now / 1000);
  draw(now / 1000);
  requestAnimationFrame(frame);
}

layout();
let wait = 0;
addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(layout, 120); });
root.classList.add('snowing');      // index.html lo hace aparecer
if (!still) requestAnimationFrame((now) => { last = now; frame(now); });
