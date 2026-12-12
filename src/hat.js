// Gorro de Navidad de la estrella 3D: va pegado a su punta de arriba y la mitad de la tela y la borla
// cuelgan con inercia (se quedan atrás al arrastrarla y salen volando cuando da vueltas).
// Todo en las coordenadas de la estrella (radio 1, la punta en y = 1).
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// El eje de la tela en reposo, de la base a la borla: sube por encima de la punta y cae hacia la derecha.
const REST = [
  [0, 0.6, 0.015], [0.018, 0.75, 0.01], [0.05, 0.9, 0.005], [0.105, 1.04, 0.01], [0.195, 1.145, 0.035],
  [0.31, 1.175, 0.075], [0.42, 1.125, 0.12], [0.5, 1.02, 0.16], [0.55, 0.895, 0.185], [0.58, 0.765, 0.2],
].map((p) => new THREE.Vector3(...p));
const RIGID = 3;                             // hasta aquí la sujeta la punta de la estrella
const NODES = REST.length;
const SEG = REST.map((p, i) => (i ? p.distanceTo(REST[i - 1]) : 0));

// la base: un óvalo algo echado hacia delante y hacia la derecha
const BASE_X = 0.315, BASE_Z = 0.385, FUR_R = 0.082, POM_R = 0.098;
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, -0.1));
export const BRIM = { center: REST[0], up: new THREE.Vector3(0, 1, 0).applyQuaternion(TILT) };

// ---------- pelo del borde y de la borla ----------
// Capas: la misma forma repetida hacia fuera; en cada una sólo se pintan los mechones, más finos cuanto más lejos.
const SHELLS = 16;
function furry(geo, length) {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(geo.index);
  g.setAttribute('position', geo.attributes.position);
  g.setAttribute('normal', geo.attributes.normal);
  g.instanceCount = SHELLS;
  g.setAttribute('shell', new THREE.InstancedBufferAttribute(new Float32Array(SHELLS).map((_, i) => i / (SHELLS - 1)), 1));
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, emissive: 0xe9eefb, emissiveIntensity: 0.34, transparent: true,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shell;\nvarying float vShell;\nvarying vec3 vFur;')
      .replace('#include <begin_vertex>', `
        vShell = shell;
        vFur = position;
        vec3 transformed = position + normal * shell * ${length.toFixed(3)};
        transformed.y -= shell * shell * ${(length * 0.3).toFixed(3)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vShell;
        varying vec3 vFur;
        vec3 hash3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }
        // distancia al mechón más cercano (xyz en celdas) y su altura
        vec2 tuft(vec3 p) {
          vec3 c = floor(p);
          float best = 9.0, len = 1.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 k = c + vec3(x, y, z), h = hash3(k + 71.0);
            float d = distance(p, k + 0.2 + h * 0.6);
            if (d < best) { best = d; len = 0.55 + 0.45 * fract(h.x * 7.0 + h.y * 3.0); }
          }
          return vec2(best, len);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bend = (hash3(floor(vFur * 14.0)) - 0.5) * vShell * vShell * 0.9;
        vec2 tf = tuft(vFur * 44.0 + bend);
        float h = vShell / tf.y;
        float a = vShell < 0.01 ? 1.0 : 1.0 - smoothstep(0.72, 0.95, tf.x / max(0.001, 1.05 - h * 0.85));
        if (a < 0.02 || h > 1.0) discard;
        diffuseColor.a *= a * mix(1.0, 0.55, vShell);
        diffuseColor.rgb *= mix(vec3(0.60, 0.66, 0.78), vec3(1.0), smoothstep(0.0, 0.6, vShell + 0.25 - tf.x * 0.3));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function brimGeometry(M = 120, N = 20) {
  const pos = [], nor = [], idx = [], p = new THREE.Vector3(), n = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < M; i++) {
    const a = (i / M) * TAU, c = Math.cos(a), s = Math.sin(a);
    out.set(c / BASE_X, 0, s / BASE_Z).normalize();
    const lump = 1 + 0.05 * Math.sin(a * 7 + 1) + 0.035 * Math.sin(a * 13);      // no es un neumático
    for (let j = 0; j < N; j++) {
      const b = (j / N) * TAU;
      n.copy(out).multiplyScalar(Math.cos(b)); n.y = Math.sin(b);
      p.set(c * BASE_X, 0, s * BASE_Z).addScaledVector(n, FUR_R * lump);
      p.y += n.y * FUR_R * 0.2;
      p.applyQuaternion(TILT).add(REST[0]);
      n.applyQuaternion(TILT);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
      const A = i * N + j, B = ((i + 1) % M) * N + j, A1 = i * N + ((j + 1) % N), B1 = ((i + 1) % M) * N + ((j + 1) % N);
      idx.push(A, A1, B, B, A1, B1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// ---------- tela ----------
const RINGS = 44, SIDES = 48;
function clothMesh() {
  const g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
  for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES;
    idx.push(a, c, b, b, c, d);
  }
  g.setIndex(idx);
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xc40d1c, emissive: 0xc40d1c, emissiveIntensity: 0.3, roughness: 0.85,
    sheen: 1, sheenColor: 0xff6a6a, sheenRoughness: 0.45, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function createHat(still) {
  const group = new THREE.Group();
  const cloth = clothMesh(), brim = furry(brimGeometry(), 0.05);
  const pom = furry(new THREE.SphereGeometry(POM_R, 40, 28), 0.055);
  group.add(cloth, brim, pom);

  const P = REST.map((p) => p.clone()), V = REST.map(() => new THREE.Vector3()), prev = REST.map((p) => p.clone());
  const d = new THREE.Vector3(), f = new THREE.Vector3();

  // w: velocidad de giro de la estrella (rad/s); dw: su aceleración. Se simula dentro de la estrella, así que
  // las fuerzas del giro (centrífuga, arrastre y Coriolis) se ponen a mano.
  function simulate(dt, t, w, dw) {
    const spin2 = Math.min(w * w, 330) * 0.62;
    for (let i = RIGID + 1; i < NODES; i++) {
      const u = (i - RIGID) / (NODES - 1 - RIGID), p = P[i], v = V[i];
      f.copy(REST[i]).sub(p).multiplyScalar(170 - 125 * u).addScaledVector(v, -4.6);
      f.x += spin2 * p.x - dw * p.z * 0.8 - 2 * w * v.z * 0.35;
      f.z += spin2 * p.z + dw * p.x * 0.8 + 2 * w * v.x * 0.35;
      f.y += spin2 * 0.16;
      if (!still) f.x += Math.sin(t * 1.7 + i * 0.5) * 0.45 * u, f.z += Math.sin(t * 1.1 + i * 0.4) * 0.6 * u;
      v.addScaledVector(f, dt);
      prev[i].copy(p);
      p.addScaledVector(v, dt);
    }
    for (let k = 0; k < 5; k++) for (let i = RIGID + 1; i < NODES; i++) {
      const p = P[i], q = P[i - 1];
      d.copy(p).sub(q);
      const len = d.length() || 1e-6, fix = (len - SEG[i]) / len;
      if (i === RIGID + 1) p.addScaledVector(d, -fix);
      else { p.addScaledVector(d, -fix * 0.5); q.addScaledVector(d, fix * 0.5); }
      // fuera de la punta de la estrella
      if (p.y < 1.05) {
        const min = 0.2 + (1.05 - p.y) * 0.75, r = Math.hypot(p.x, p.z);
        if (r < min && r > 1e-5) { p.x *= min / r; p.z *= min / r; }
      }
    }
    for (let i = RIGID + 1; i < NODES; i++) V[i].copy(P[i]).sub(prev[i]).divideScalar(dt);
  }

  const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
  const c = new THREE.Vector3(), tan = new THREE.Vector3(), last = new THREE.Vector3(), q = new THREE.Quaternion();
  const ax = new THREE.Vector3(), az = new THREE.Vector3(), bend = new THREE.Vector3(), o = new THREE.Vector3();
  function shape() {
    const pos = cloth.geometry.attributes.position;
    ax.set(1, 0, 0).applyQuaternion(TILT);
    az.set(0, 0, 1).applyQuaternion(TILT);
    last.copy(BRIM.up);
    for (let i = 0; i < RINGS; i++) {
      const s = i / (RINGS - 1);
      curve.getPoint(s, c);
      curve.getTangent(s, tan);
      bend.copy(tan).sub(last).multiplyScalar(RINGS);              // hacia dónde se dobla, y cuánto
      q.setFromUnitVectors(last, tan);
      ax.applyQuaternion(q); az.applyQuaternion(q);
      last.copy(tan);
      const taper = Math.pow(1 - s, 0.78) * 0.94 + 0.06, round = Math.min(1, s * 2.2);
      const rx = (BASE_X + (0.345 - BASE_X) * round) * taper, rz = (BASE_Z + (0.345 - BASE_Z) * round) * taper;
      const loose = THREE.MathUtils.smoothstep(s, 0.12, 0.4);
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * TAU;
        o.set(0, 0, 0).addScaledVector(ax, Math.cos(a) * rx).addScaledVector(az, Math.sin(a) * rz);
        // arrugas: donde la tela se comprime (por dentro de la curva), y alguna a lo largo
        const squeeze = clamp(o.dot(bend) / (taper * 1.6), 0, 1.4);
        const k = 1 + loose * (squeeze * 0.12 * Math.sin(s * 74 + Math.sin(a * 2) * 1.3) + 0.028 * Math.sin(a * 3 + s * 9));
        pos.setXYZ(i * SIDES + j, c.x + o.x * k, c.y + o.y * k, c.z + o.z * k);
      }
    }
    pos.needsUpdate = true;
    cloth.geometry.computeVertexNormals();
    d.copy(P[NODES - 1]).sub(P[NODES - 2]).normalize();
    pom.position.copy(P[NODES - 1]).addScaledVector(d, POM_R * 0.55);
    pom.quaternion.setFromUnitVectors(o.set(0, -1, 0), d);
  }
  shape();

  let w0 = 0, w = 0, left = 0;
  const STEP = 1 / 150;
  return {
    group,
    update(dt, t, spinVel) {
      if (dt <= 0) return;
      w += (clamp(spinVel, -24, 24) - w) * (1 - Math.exp(-dt * 22));      // el arrastre llega a tirones
      const dw = clamp((w - w0) / dt, -90, 90);
      w0 = w;
      for (left += dt; left >= STEP; left -= STEP) simulate(STEP, t, w, dw);
      shape();
    },
  };
}
