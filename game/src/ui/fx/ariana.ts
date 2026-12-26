// Ariana: คำสาปม่วง กรงเล็บ ตุ๊กตา เงา
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { CHEST, clamp01, cubeGeo, DASH, deco, type Deco, ease, flat, inkMat, outlined, TAU, toon, TOP } from "./shared";

/** เส้นข่วนแหลมหัวท้าย: ปลายบนอยู่ที่ 0 ยืดลงล่าง 1 หน่วย */
const BLADE = new THREE.ShapeGeometry(
  new THREE.Shape(
    [
      [0, 0],
      [0.5, -0.4],
      [0, -1],
      [-0.5, -0.4],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  ),
);
export const CURSE = "#8e5cc4";
const CURSE_LIGHT = "#d6b8f5";

/** Ariana ตีปกติ: รอยข่วนม่วงเข้ม 2 รอยไขว้กัน (เส้นแหลมบาง ๆ รวมเป็นมัด) หันเข้าหากล้อง */
export function claw(fx: FxLayer, at: THREE.Vector3, delay = 0): void {
  const mats = ["#2b1146", "#3f1d66", "#5a2f8a"].map((c) => flat(c, 0.95));
  for (const m of mats) {
    m.depthTest = false;
    m.side = THREE.DoubleSide;
  }
  const root = new THREE.Group();
  const n = (fx.host.facing?.() ?? new THREE.Vector3(0, 0, 1)).clone().multiplyScalar(0.6).setY(0.8);
  root.position.copy(at);
  root.lookAt(at.clone().add(n));
  const blades: { m: THREE.Mesh; s: number; len: number; w: number }[] = [];
  // [มุมเอียง, ยาว, กว้างของมัด, จำนวนเส้น, เริ่มที่]
  const strokes: [number, number, number, number, number][] = [
    [-1.0, 2.1, 0.36, 19, 0],
    [0.2, 1.45, 0.55, 13, 0.25],
  ];
  strokes.forEach(([ang, len, wide, count, s], k) => {
    const g = new THREE.Group();
    g.rotation.z = ang;
    for (let i = 0; i < count; i++) {
      const u = (i / (count - 1)) * 2 - 1; // -1..1 ขวางมัด
      const m = new THREE.Mesh(BLADE, mats[(i * 2 + k) % 3]);
      m.position.set(u * wide * 0.5, len * 0.5 + (Math.random() - 0.5) * 0.45, 0); // จุดเริ่ม = ปลายบน
      m.rotation.z = u * 0.07 + (Math.random() - 0.5) * 0.06;
      m.renderOrder = 9 + k;
      g.add(m);
      blades.push({
        m,
        s,
        len: len * (1 - Math.abs(u) * 0.35) * (0.8 + Math.random() * 0.3),
        w: (0.034 + Math.random() * 0.036) * (1 - Math.abs(u) * 0.4),
      });
    }
    root.add(g);
  });
  fx.add(
    root,
    0.42,
    (t) => {
      const out = clamp01((t - 0.6) / 0.4);
      for (const b of blades) {
        const e = ease(clamp01((t - b.s) / 0.25));
        b.m.visible = e > 0;
        b.m.scale.set(Math.max(0.001, b.w * (1 - out * 0.7)), Math.max(0.001, b.len * e), 1);
      }
      for (const m of mats) m.opacity = 0.95 * (1 - out);
    },
    mats,
    delay,
  );
}

/** S1 Ariana: ควันม่วงพวยพุ่ง → ตุ๊กตาร่วงลงกลางวง (ตัวตุ๊กตาที่ค้างคือ dollDeco) */
export function arianaDoll(fx: FxLayer, from: Pos, center: Pos, tiles: Pos[], held: Held): void {
  const c = fx.host.world(center, TOP);
  const chest = fx.host.world(from, CHEST);
  held.act("cast", 0.6, c.clone().sub(chest).setY(0));
  fx.bolt(held.at(0) ?? chest, c.clone().setY(TOP + 0.6), CURSE, 0.22);
  fx.smoke(c, 8, 0.2);
  fx.tileFlash(center, tiles, [CURSE, CURSE_LIGHT], 0.6, 0.22);
  fx.ring(c, 0.3, 1.6, 0.45, 0.22, CURSE);
  fx.glow(c.clone().setY(TOP + 0.4), 1.6, 0.3, 0.22);
}

/** S2 Ariana: เงาดำที่จุดเดิม → พุ่ง → วงฟันม่วงรอบจุดที่ลง */
export function arianaShadow(fx: FxLayer, from: Pos, land: Pos, tiles: Pos[], held: Held): void {
  held.act("spin", DASH.time + 0.4);
  const a = fx.host.world(from, TOP);
  const b = fx.host.world(land, TOP);
  fx.smoke(a, 6);
  const T = DASH.time;
  fx.tileFlash(
    land,
    tiles.filter((p) => Math.max(Math.abs(p.x - land.x), Math.abs(p.y - land.y)) <= 1),
    [CURSE, CURSE_LIGHT],
    0.5,
    T,
  );
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * TAU;
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    fx.slash(b.clone().setY(CHEST).addScaledVector(dir, 0.6), dir, CURSE, T + i * 0.05, i % 2 === 1);
  }
  fx.ring(b, 0.3, 1.5, 0.4, T, CURSE);
  setTimeout(() => fx.host.shake(0.06), T * 1000);
}

/** Ariana กลับเงา: ควันทั้งสองจุด */
export function arianaReturn(fx: FxLayer, from: Pos, to: Pos): void {
  fx.smoke(fx.host.world(from, TOP), 6);
  fx.smoke(fx.host.world(to, TOP), 6, 0.15);
}

/** Ult Ariana: ด้ายคำสาปพุ่งไปพันเป้า + ตาแดงวาบ */
export function arianaUlt(fx: FxLayer, from: Pos, target: Pos, held: Held): void {
  const a = fx.host.world(from, CHEST);
  const b = fx.host.world(target, CHEST);
  held.act("cast", 0.7, b.clone().sub(a));
  for (let i = 0; i < 3; i++) fx.bolt(held.at(i) ?? a, b, i === 1 ? "#e63946" : CURSE, 0.3, i * 0.06);
  fx.ring(fx.host.world(target, TOP), 0.2, 1.1, 0.5, 0.3, CURSE);
  fx.ring(fx.host.world(target, TOP), 0.2, 0.8, 0.5, 0.45, "#e63946");
  fx.smoke(fx.host.world(target, TOP), 6, 0.3);
  fx.glow(b, 1.6, 0.35, 0.3);
}

/** สั่งตุ๊กตาคำสาปของ Ariana เดิน: ควัน + วงม่วงที่จุดใหม่ */
export function dollMove(fx: FxLayer, to: Pos): void {
  const c = fx.host.world(to, TOP);
  fx.smoke(c, 6);
  fx.ring(c, 0.3, 1.4, 0.4, 0, CURSE);
}

/** ตุ๊กตาคำสาปของ Ariana: ตุ๊กตาผ้าม่วง ตากระดุม รอยเย็บ ลอยโยกเยก + วงม่วงที่พื้น */
export function dollDeco(): Deco {
  const cloth = toon("#7b4fa8");
  const dark = toon("#3d2257");
  const btn = toon("#f1e9ff");
  const red = toon("#e63946");
  const ink = inkMat();
  const glowM = flat(CURSE, 0.25);
  const g = new THREE.Group();
  const doll = new THREE.Group();
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = outlined(new THREE.BoxGeometry(w, h, d), m, ink, 1.12);
    b.position.set(x, y, z);
    doll.add(b);
    return b;
  };
  box(0.3, 0.32, 0.2, cloth, 0, 0.3, 0); // ตัว
  box(0.36, 0.32, 0.3, cloth, 0, 0.62, 0); // หัว
  box(0.1, 0.24, 0.1, cloth, -0.2, 0.32, 0).rotation.z = 0.5; // แขน
  box(0.1, 0.24, 0.1, cloth, 0.2, 0.32, 0).rotation.z = -0.5;
  box(0.1, 0.16, 0.1, dark, -0.08, 0.08, 0); // ขา
  box(0.1, 0.16, 0.1, dark, 0.08, 0.08, 0);
  box(0.08, 0.08, 0.03, btn, -0.08, 0.66, 0.16); // ตากระดุม
  box(0.08, 0.08, 0.03, btn, 0.08, 0.66, 0.16);
  box(0.16, 0.025, 0.03, red, 0, 0.55, 0.16); // ปากเย็บ
  box(0.03, 0.2, 0.03, red, 0.04, 0.3, 0.11); // รอยเย็บกลางตัว
  doll.scale.setScalar(1.4);
  g.add(doll);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32).rotateX(-Math.PI / 2), glowM);
  floor.position.y = 0.01;
  g.add(floor);
  g.position.y = TOP + 0.02;
  return deco(
    g,
    (sec) => {
      doll.position.y = 0.12 + Math.sin(sec * 2.2) * 0.06;
      doll.rotation.z = Math.sin(sec * 1.7) * 0.15;
      doll.rotation.y = Math.sin(sec * 0.6) * 0.5;
      glowM.opacity = 0.18 + Math.sin(sec * 2.5) * 0.07;
    },
    [cloth, dark, btn, red, ink, glowM],
  );
}

/** เงาของ Ariana (S2): ร่างเดียวกับตัวจริงแต่เป็นม่วงดำทั้งตัว + ควันม่วงลอยขึ้น (body = โมเดลที่ตั้งขนาด/เอนแล้ว) */
export function shadowDeco(body: THREE.Object3D): Deco {
  const m = new THREE.MeshLambertMaterial({ color: "#3a1a5c", emissive: "#160824", transparent: true, opacity: 0.92 });
  const poolM = flat("#241038", 0.5);
  const wispM = flat("#4a2470", 0.7);
  const g = new THREE.Group();
  body.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.material = m;
      o.castShadow = false;
    }
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), poolM);
  pool.position.y = 0.02;
  g.add(body, pool);
  const wisps = Array.from({ length: 10 }, (_, i) => {
    const w = new THREE.Mesh(cubeGeo, wispM);
    g.add(w);
    return { w, a: i * 2.4, ph: (i * 0.37) % 1 };
  });
  g.position.y = TOP;
  g.userData.body = body; // BoardView3D หมุนให้หันหน้าทางเดียวกับตัวละคร
  return deco(
    g,
    (sec) => {
      m.opacity = 0.88 + Math.sin(sec * 4) * 0.07;
      for (const q of wisps) {
        const u = (sec * 0.45 + q.ph) % 1;
        q.w.position.set(Math.cos(q.a + u) * 0.5, 0.05 + u * 1.2, Math.sin(q.a + u) * 0.4);
        q.w.scale.setScalar(0.11 * Math.sin(u * Math.PI) + 0.001);
        q.w.rotation.y = sec + q.a;
      }
    },
    [m, poolM, wispM],
  );
}

/** โดน Ariana ควบคุม: วงม่วงหมุนเหนือหัว + ตาแดงตรงกลาง */
export function charmHalo(h: number): Deco {
  const ringM = toon(CURSE);
  const eyeM = toon("#e63946");
  const ink = inkMat();
  const g = new THREE.Group();
  const ring = outlined(new THREE.TorusGeometry(0.22, 0.035, 6, 20).rotateX(Math.PI / 2), ringM, ink, 1.3);
  const eye = outlined(new THREE.OctahedronGeometry(0.07, 0), eyeM, ink, 1.3);
  eye.position.y = 0.12;
  g.add(ring, eye);
  g.position.y = h + 0.1;
  return deco(
    g,
    (sec) => {
      ring.rotation.y = sec * 2;
      eye.position.y = 0.12 + Math.sin(sec * 4) * 0.03;
      eye.rotation.y = sec * 3;
    },
    [ringM, eyeM, ink],
  );
}
