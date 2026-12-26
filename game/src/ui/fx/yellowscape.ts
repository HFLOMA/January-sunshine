// Yellowscape: แก้วเบียร์
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { FxLayer } from "./layer";
import {
  clamp01,
  cubeGeo,
  deco,
  type Deco,
  ease,
  GOLD,
  HEAL,
  inkMat,
  outlined,
  plusSign,
  TAU,
  toon,
  TOP,
  UP,
} from "./shared";

export const BEER = "#f2a93b";
const FOAM = "#fffdf2";

export function mugMats() {
  const beer = toon(BEER),
    foam = toon(FOAM),
    glass = toon("#f7d48a"),
    ink = inkMat();
  return { beer, foam, glass, ink, all: [beer, foam, glass, ink] };
}

/** แก้วเบียร์ (ก้นแก้วที่ 0, ตั้งขึ้นแกน +y) */
export function beerMug(m: ReturnType<typeof mugMats>): THREE.Group {
  const g = new THREE.Group();
  const body = outlined(cubeGeo, m.beer, m.ink, 1.12);
  body.scale.set(0.2, 0.26, 0.2);
  body.position.y = 0.13;
  const foam = outlined(cubeGeo, m.foam, m.ink, 1.12);
  foam.scale.set(0.24, 0.07, 0.24);
  foam.position.y = 0.29;
  const handle = outlined(cubeGeo, m.glass, m.ink, 1.2);
  handle.scale.set(0.05, 0.15, 0.05);
  handle.position.set(0.14, 0.14, 0);
  g.add(body, foam, handle);
  return g;
}

/** S1 drink / S2 ฮีล: แก้วเบียร์ใหญ่ลอยมาที่ปาก กระดก ฟองกระเด็น · heal = กากบาทเขียวลอยขึ้นด้วย */
export function yellowDrink(fx: FxLayer, from: Pos, heal: boolean): void {
  const f = fx.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
  const axis = new THREE.Vector3().crossVectors(f, UP).normalize(); // หมุนรอบแกนนี้ = ปากแก้วเอียงเข้าหน้า
  const mouth = fx.host.world(from, TOP + 1.0).addScaledVector(f, 0.42);
  const hand = mouth
    .clone()
    .addScaledVector(axis, 0.45)
    .add(new THREE.Vector3(0, -0.45, 0));
  const mm = mugMats();
  const mug = beerMug(mm);
  const g = new THREE.Group();
  g.add(mug);
  const UPT = 0.22,
    DRINK = 0.6,
    DOWN = 0.25;
  fx.add(
    g,
    UPT + DRINK + DOWN,
    (_, sec) => {
      const up = ease(clamp01(sec / UPT));
      const down = ease(clamp01((sec - UPT - DRINK) / DOWN));
      g.position.copy(hand).lerp(mouth, up).lerp(hand, down);
      const tilt = sec < UPT ? 0.3 * up : sec < UPT + DRINK ? 0.3 + 1.0 * ease((sec - UPT) / DRINK) : 1.3 * (1 - down);
      g.quaternion.setFromAxisAngle(axis, tilt);
      g.position.y += Math.sin(sec * 40) * 0.01 * (sec > UPT && sec < UPT + DRINK ? 1 : 0); // ซดอึก ๆ
      g.scale.setScalar(1.5 * (sec < 0.08 ? sec / 0.08 : 1) * (1 - down * 0.6));
    },
    mm.all,
  );
  // ฟองเบียร์กระเซ็นจากปากแก้ว
  const foam = [toon(FOAM), toon(BEER)];
  const fg = new THREE.Group();
  const bubbles = Array.from({ length: 14 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, foam[i % 4 === 3 ? 1 : 0]);
    fg.add(b);
    const a = Math.random() * TAU;
    return {
      b,
      t0: Math.random() * 0.5,
      v: new THREE.Vector3(Math.cos(a) * 0.7, 1.4 + Math.random() * 0.8, Math.sin(a) * 0.7),
      s: 0.05 + Math.random() * 0.05,
    };
  });
  fg.position.copy(mouth).add(new THREE.Vector3(0, 0.2, 0));
  fx.add(
    fg,
    1.0,
    (_, sec) => {
      for (const q of bubbles) {
        const t = sec - q.t0;
        q.b.visible = t > 0 && t < 0.5;
        q.b.position.set(q.v.x * t, q.v.y * t - 3.5 * t * t, q.v.z * t);
        q.b.scale.setScalar(q.s * (1 - t * 1.6));
        q.b.rotation.set(t * 6, t * 4, 0);
      }
    },
    foam,
    UPT,
  );
  if (heal) {
    const c = fx.host.world(from, TOP);
    fx.ring(c, 0.3, 1.1, 0.5, UPT + DRINK * 0.6, HEAL);
    fx.pluses(c, 6, 1.0, UPT + DRINK * 0.5);
  } else fx.glow(mouth, 1.0, 0.3, UPT + DRINK);
}

/** Ult alcoholism: เกลียวลมทองหมุนพันรอบตัวขึ้นไป + ฝุ่นทอง + ฟอง */
export function yellowUlt(fx: FxLayer, from: Pos): void {
  const c = fx.host.world(from, TOP);
  const mat = new THREE.MeshBasicMaterial({
    color: GOLD,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const g = new THREE.Group();
  g.position.copy(c);
  const layers = Array.from({ length: 4 }, (_, i) => {
    const l = new THREE.Mesh(
      new THREE.RingGeometry(0.42 + i * 0.08, 0.6 + i * 0.08, 24, 1, i * 1.3, Math.PI * 1.2).rotateX(-Math.PI / 2),
      mat,
    );
    g.add(l);
    return l;
  });
  fx.add(
    g,
    0.9,
    (t, sec) => {
      layers.forEach((l, i) => {
        l.rotation.y = sec * (7 - i) * (i % 2 ? -1 : 1);
        l.position.y = 0.1 + i * 0.3 + t * 0.4;
        l.scale.setScalar(0.6 + ease(t) * 0.9);
      });
      mat.opacity = 0.8 * (1 - t * t);
    },
    [mat],
  );
  fx.ring(c, 0.3, 2.0, 0.55);
  fx.dust(c, 20, 0.9, 1.0);
  fx.glow(c.clone().setY(TOP + 0.8), 2.0, 0.4);
  fx.host.shake(0.07);
}

/** S1 เยลโลว์สเคป (ตีครั้งต่อไป 3 ครั้ง): แก้วเบียร์เล็ก 3 ใบลอยวนรอบตัว */
export function mugOrbit(): Deco {
  const mm = mugMats();
  const g = new THREE.Group();
  const mugs = [0, 1, 2].map(() => {
    const mg = beerMug(mm);
    mg.scale.setScalar(0.85);
    g.add(mg);
    return mg;
  });
  g.position.y = 0.6;
  return deco(
    g,
    (sec) => {
      mugs.forEach((mg, i) => {
        const a = sec * 1.5 + (i / 3) * TAU;
        mg.position.set(Math.cos(a) * 0.5, Math.sin(sec * 3 + i * 2) * 0.05, Math.sin(a) * 0.45);
        mg.rotation.set(0, -a, Math.sin(sec * 4 + i) * 0.25);
      });
    },
    mm.all,
  );
}

/** S2 เยลโลว์สเคป (ฟื้นต่อ 2 เทิร์น): กากบาทเขียวลอยขึ้นช้า ๆ */
export function healMotes(): Deco {
  const m = toon(HEAL);
  const ink = inkMat();
  const g = new THREE.Group();
  const ps = Array.from({ length: 3 }, (_, i) => {
    const p = plusSign(m, ink);
    p.scale.setScalar(0.7);
    g.add(p);
    return { p, a: (i / 3) * TAU + 0.5, ph: i / 3 };
  });
  return deco(
    g,
    (sec) => {
      for (const q of ps) {
        const u = (sec * 0.4 + q.ph) % 1;
        q.p.position.set(Math.cos(q.a) * 0.42, 0.1 + u * 1.1, Math.sin(q.a) * 0.42);
        q.p.scale.setScalar(0.7 * Math.sin(u * Math.PI));
      }
    },
    [m, ink],
  );
}

/** Ult เยลโลว์สเคป (3 เทิร์น ตีได้โล่): เกลียวลมทองหมุนรอบตัวบาง ๆ + ฟองลอย */
export function boozeSwirl(): Deco {
  const mat = new THREE.MeshBasicMaterial({
    color: GOLD,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const foam = toon(FOAM);
  const g = new THREE.Group();
  const layers = [0, 1, 2].map((i) => {
    const l = new THREE.Mesh(
      new THREE.RingGeometry(0.42 + i * 0.04, 0.52 + i * 0.04, 20, 1, i * 2, Math.PI * 1.1).rotateX(-Math.PI / 2),
      mat,
    );
    l.position.y = 0.15 + i * 0.35;
    g.add(l);
    return l;
  });
  const bubbles = Array.from({ length: 5 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, foam);
    g.add(b);
    return { b, a: (i / 5) * TAU, ph: i / 5 };
  });
  return deco(
    g,
    (sec) => {
      layers.forEach((l, i) => {
        l.rotation.y = sec * (2.2 + i * 0.6) * (i % 2 ? -1 : 1);
      });
      mat.opacity = 0.4 + 0.15 * Math.sin(sec * 3);
      for (const q of bubbles) {
        const u = (sec * 0.5 + q.ph) % 1;
        q.b.position.set(Math.cos(q.a + sec * 0.7) * 0.38, 0.1 + u * 1.2, Math.sin(q.a + sec * 0.7) * 0.38);
        q.b.scale.setScalar(0.06 * Math.sin(u * Math.PI));
      }
    },
    [mat, foam],
  );
}
