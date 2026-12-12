// Estrella 3D sacada del icono: el contorno y la textura son los del PNG (tools/estrella.py),
// abombada por delante y por detrás, con los ojos en 3D para que parpadeen y miren al ratón.
// Se arrastra para girarla (con inercia) y un clic la hace dar vueltas.
// En Navidad (clase xmas en <html>, la pone index.html) lleva gorro (hat.js).
// Si algo falla (sin WebGL), la página enseña el PNG. Se empaqueta con three en ../star.js (tools/build).
import * as THREE from 'three';
import { ICON, EYES, OUTLINE } from './star-data.js';
import { createHat, BRIM } from './hat.js';

const TAU = Math.PI * 2;
const root = document.documentElement;
const canvas = document.querySelector('.star-gl');
const img = document.querySelector('.star-img');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const xmas = root.classList.contains('xmas');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- forma ----------
function radiusAt(theta) {
  const n = OUTLINE.length, f = ((((theta / TAU) % 1) + 1) % 1) * n, i = Math.floor(f), u = f - i;
  return OUTLINE[i % n] * (1 - u) + OUTLINE[(i + 1) % n] * u;
}

// Relieve: cúpula en cada radio (t = 0 en el centro, 1 en el borde), igual por los dos lados:
// con la de detrás más plana se veía el corte del borde al ponerla de canto.
const H_FRONT = 0.42, H_BACK = 0.42, PUFF = 0.45;
const profile = (t) => Math.pow(Math.max(0, 1 - t * t), PUFF);
function surfaceZ(x, y) {
  const t = Math.hypot(x, y) / radiusAt(Math.atan2(y, x));
  return H_FRONT * profile(Math.min(t, 1));
}

// Proyección plana de la textura: cada punto coge el píxel del icono que tiene delante (o detrás).
const uvOf = (x, y) => [(ICON.cx + x * ICON.scale) / ICON.w, 1 - (ICON.cy - y * ICON.scale) / ICON.h];

function starGeometry(M = 360, N = 44) {
  const pos = [], uv = [], uvIn = [], idx = [];
  const ringT = (i) => Math.sin(((i / N) * Math.PI) / 2);      // anillos más juntos cerca del borde
  // el canto coge la textura de un poco más adentro (comprime el último 14 % del radio): en el borde
  // del PNG están el contorno oscuro, el antialias y el relleno, que de lado dejaban la estrella negra
  const UV_FROM = 0.86, UV_SQUEEZE = 0.6;
  // uvIn: el mismo ángulo pero más hacia el centro (como mucho al 72 % del radio): el color del cuerpo
  // de esa punta, que es lo que lleva el canto (el borde del PNG tiene el contorno y los reflejos pintados)
  const UV_BODY = 0.72;
  const vertex = (x, y, z, t = 0) => {
    const f = t > UV_FROM ? (UV_FROM + (t - UV_FROM) * UV_SQUEEZE) / t : 1;
    const b = t > UV_BODY ? UV_BODY / t : 1;
    pos.push(x, y, z);
    uv.push(...uvOf(x * f, y * f));
    uvIn.push(...uvOf(x * b, y * b));
  };
  const ring = (h, sign, count) => {
    const start = pos.length / 3;
    for (let i = 1; i <= count; i++) {
      const t = ringT(i);
      for (let j = 0; j < M; j++) {
        const th = (j / M) * TAU, r = radiusAt(th) * t;
        vertex(Math.cos(th) * r, Math.sin(th) * r, sign * h * profile(t), t);
      }
    }
    return start;
  };
  vertex(0, 0, H_FRONT);
  const f0 = ring(H_FRONT, 1, N);
  const F = (i, j) => f0 + (i - 1) * M + (((j % M) + M) % M);
  const backCenter = pos.length / 3;
  vertex(0, 0, -H_BACK);
  const b0 = ring(H_BACK, -1, N - 1);
  const B = (i, j) => (i === N ? F(N, j) : b0 + (i - 1) * M + (((j % M) + M) % M));   // el borde es común
  for (let j = 0; j < M; j++) {
    idx.push(0, F(1, j), F(1, j + 1));
    idx.push(backCenter, B(1, j + 1), B(1, j));
    for (let i = 1; i < N; i++) {
      idx.push(F(i, j), F(i + 1, j), F(i + 1, j + 1), F(i, j), F(i + 1, j + 1), F(i, j + 1));
      idx.push(B(i, j), B(i + 1, j + 1), B(i + 1, j), B(i, j), B(i, j + 1), B(i + 1, j + 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uvIn', new THREE.Float32BufferAttribute(uvIn, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- escena ----------
async function init() {
  // la misma URL (con su ?v=) que el preload de index.html, para que salga de la caché
  const texUrl = document.querySelector('link[rel="preload"][as="image"]')?.href || 'star-tex.webp';
  const texLoad = new THREE.TextureLoader().loadAsync(texUrl);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;           // los colores del icono, sin retocar

  const tex = await texLoad;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const FOV = 20;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.set(0, 0, 8.6);

  // De frente, la suma de luz propia (emissive), ambiente y la principal da el color del PNG tal cual;
  // al girar, la principal (arriba a la izquierda) marca el volumen y el brillo del barniz. La de detrás es
  // su reflejo (misma fuerza, z al revés): así las dos mitades se ven iguales de canto y no se nota el borde.
  const EMISSIVE = 0.62, AMBIENT = 0.16;
  const keyDir = new THREE.Vector3(-0.45, 0.55, 0.7).normalize();
  const key = new THREE.DirectionalLight(0xffffff, ((1 - EMISSIVE - AMBIENT) * Math.PI) / keyDir.z);
  key.position.copy(keyDir).multiplyScalar(5);
  const back = new THREE.DirectionalLight(0xffffff, key.intensity);
  back.position.set(keyDir.x, keyDir.y, -keyDir.z).multiplyScalar(5);
  scene.add(key, back, new THREE.AmbientLight(0xffffff, AMBIENT * Math.PI));

  const look = new THREE.Group(), spinner = new THREE.Group();
  look.add(spinner);
  scene.add(look);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: EMISSIVE,
    roughness: 0.45, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.12,
  });
  // La proyección plana estira la textura donde la superficie se pone de canto (|normal.z| pequeño):
  // ahí se lee de un mipmap más pequeño (más borroso) en proporción al estiramiento, y no salen vetas.
  // Y en el canto mismo se pasa al color del cuerpo (uvIn, muy borroso): con el borde del PNG, de lado
  // parecía una cara cortada a cuchillo. De frente esa franja es el último par de píxeles del contorno.
  // uTurn: 0 de frente (o de espaldas), 1 de canto. De frente la franja es mínima y la estrella es el PNG;
  // girada, el color del cuerpo cubre también el contorno oscuro del PNG, que si no se ve como un aro.
  const turn = { value: 0 };
  bodyMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTurn = turn;
    sh.uniforms.uBrim = { value: BRIM.center };
    sh.uniforms.uBrimUp = { value: BRIM.up };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvIn;\nvarying vec2 vUvIn;\nvarying float vFacing;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacing = abs(normal.z);\nvUvIn = uvIn;\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vUvIn;
        varying float vFacing;
        uniform float uTurn;
        varying vec3 vAt;
        uniform vec3 uBrim, uBrimUp;
        // la sombra del gorro sobre la estrella
        float hatShade() {
          return ${xmas ? 'mix(1.0, 0.42, smoothstep(-0.27, -0.07, dot(vAt - uBrim, uBrimUp)))' : '1.0'};
        }
        vec4 starTex(sampler2D m, vec2 uv) {
          vec4 edge = texture(m, uv, clamp(log2(1.0 / max(vFacing, 0.02)) * 1.6, 0.0, 6.0));
          vec4 body = texture(m, vUvIn, 3.5);
          return mix(body, edge, smoothstep(0.04, mix(0.4, 0.9, uTurn), vFacing));
        }`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        diffuseColor *= starTex(map, vMapUv);
        diffuseColor.rgb *= hatShade();
      #endif`)
      .replace('#include <emissivemap_fragment>', `#ifdef USE_EMISSIVEMAP
        totalEmissiveRadiance *= starTex(emissiveMap, vEmissiveMapUv).rgb * hatShade();
      #endif`);
  };
  spinner.add(new THREE.Mesh(starGeometry(), bodyMat));

  const hat = xmas ? createHat(reduce) : null;
  if (hat) spinner.add(hat.group);

  // ojos: los óvalos del icono (posición, tamaño y giro), negros y brillantes, apoyados en la superficie
  const eyeGeo = new THREE.SphereGeometry(1, 40, 28);
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x040404, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  const Z = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), front = new THREE.Vector3(), tilt = new THREE.Quaternion();
  const eyes = EYES.map((e) => {
    const m = new THREE.Mesh(eyeGeo, eyeMat);
    m.userData = e;
    spinner.add(m);
    return m;
  });
  function placeEye(m, ox, oy, open) {
    const E = m.userData, x = E.x + ox, y = E.y + oy, d = 1e-3;
    n.set(-(surfaceZ(x + d, y) - surfaceZ(x - d, y)) / (2 * d), -(surfaceZ(x, y + d) - surfaceZ(x, y - d)) / (2 * d), 1).normalize();
    m.position.set(x, y, surfaceZ(x, y) - 0.014);
    m.quaternion.setFromUnitVectors(Z, n).multiply(tilt.setFromAxisAngle(Z, E.rot));
    m.scale.set(E.rx * 1.15, E.ry * 1.06 * open, 0.05);   // el umbral de oscuro deja fuera el borde gris del ojo
  }

  let up = 0;
  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    // con gorro el lienzo es más alto por arriba (CSS): la estrella sigue igual, centrada en el cuadrado de abajo
    up = h - w;
    const full = w + up * 2;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * full / w));
    camera.aspect = w / full;
    camera.setViewOffset(w, full, 0, 0, w, h);
  }
  new ResizeObserver(fit).observe(canvas);
  fit();

  // ---------- interacción ----------
  let px = 0, py = 0, lastMove = -1e9, hover = false;
  let mode = 'rest', spin = 0, spinVel = 0, springTo = 0;
  let dragging = false, moved = 0, lastX = 0, lastT = 0, dragVel = 0;

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    px = clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.5), -1, 1);
    py = clamp((e.clientY - (r.top + (r.height + up) / 2)) / (innerHeight * 0.5), -1, 1);
    lastMove = performance.now();
  });
  document.addEventListener('pointerleave', () => { lastMove = -1e9; });
  canvas.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover = true; });
  canvas.addEventListener('pointerleave', () => { hover = false; });

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; mode = 'drag'; moved = 0; dragVel = 0;
    lastX = e.clientX; lastT = e.timeStamp;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('grabbing');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, d = dx * 0.011, dt = Math.max(4, e.timeStamp - lastT) / 1000;
    spin += d; moved += Math.abs(dx);
    dragVel = dragVel * 0.5 + (d / dt) * 0.5;
    lastX = e.clientX; lastT = e.timeStamp;
  });
  const release = (e) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('grabbing');
    if (moved < 5) spinVel = (spinVel >= 0 ? 1 : -1) * 16;                // clic: un par de vueltas
    else spinVel = e.timeStamp - lastT > 90 ? 0 : clamp(dragVel, -40, 40);
    mode = 'free';
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // ---------- animación ----------
  let last = performance.now(), t = 0;
  let yaw = 0, pitch = 0, scale = 1, nextBlink = 2 + Math.random() * 2, blinkAt = -1, frames = 0, lastTurn = 0;
  const FRICTION = 1.6;

  function frame() {
    const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
    last = now; t += dt;
    const k = 1 - Math.exp(-dt * 6);

    const following = performance.now() - lastMove < 5000;
    const tYaw = following ? px * 0.75 : reduce ? 0 : Math.sin(t * 0.45) * 0.35;
    const tPitch = following ? py * 0.5 : reduce ? 0 : Math.sin(t * 0.31) * 0.1;
    yaw += (tYaw - yaw) * k;
    pitch += (tPitch - pitch) * k;

    if (mode === 'free') {
      spin += spinVel * dt;
      spinVel *= Math.exp(-dt * FRICTION);
      if (Math.abs(spinVel) < 2.5) {
        mode = 'spring';
        springTo = Math.round((spin + spinVel / FRICTION) / TAU) * TAU;   // la vuelta donde se pararía
      }
    } else if (mode === 'spring') {
      spinVel += ((springTo - spin) * 40 - spinVel * 10) * dt;
      spin += spinVel * dt;
      if (Math.abs(springTo - spin) < 1e-4 && Math.abs(spinVel) < 1e-3) { spin = springTo; spinVel = 0; mode = 'rest'; }
    }

    look.rotation.set(pitch, yaw, -yaw * 0.12);
    look.position.y = reduce ? 0 : Math.sin(t * 1.25) * 0.05;
    scale += ((hover || dragging ? 1.05 : 1) - scale) * k;
    look.scale.setScalar(scale);
    spinner.rotation.y = spin;
    if (hat) {
      const w = dt > 0 ? (spin + yaw - lastTurn) / dt : 0;
      lastTurn = spin + yaw;
      hat.update(dt, t, w);
      if (Math.abs(w) > 3) dispatchEvent(new CustomEvent('star-spin', { detail: w }));   // la nieve (winter.js) gira con ella
    }
    spinner.updateWorldMatrix(true, false);
    const facing = Math.abs(front.set(0, 0, 1).transformDirection(spinner.matrixWorld).z);
    turn.value = THREE.MathUtils.smoothstep(1 - facing, 0.08, 0.6);

    if (t > nextBlink) {
      blinkAt = t;
      nextBlink = t + (Math.random() < 0.2 ? 0.25 : 2.5 + Math.random() * 4);   // a veces dos seguidos
    }
    const b = t - blinkAt, open = b >= 0 && b < 0.16 ? 1 - Math.sin((b / 0.16) * Math.PI) * 0.92 : 1;
    const gx = following ? px * 0.02 : 0, gy = following ? -py * 0.015 : 0;   // los ojos se van un poco hacia el ratón
    for (const m of eyes) placeEye(m, gx, gy, open);

    renderer.render(scene, camera);
    if (++frames === 3) {          // se enseña tras unos fotogramas ya pintados, no con el primero
      canvas.classList.add('on');
      img.classList.add('off');
      root.classList.add('show');
    }
    requestAnimationFrame(frame);
  }
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  root.dataset.star = 'ready';     // ya no hace falta el PNG de reserva aunque la pestaña esté en segundo plano
  requestAnimationFrame(frame);
}

init().catch((err) => {
  console.warn('LuckyMorph: sin estrella 3D', err);
  root.classList.remove('gl');
});
