// Titan Kay: แส้ สายฟ้า เปลวไฟดำ
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { CHEST, clamp01, cubeGeo, deco, type Deco, ease, flat, glowSprite, TAU, toon, TOP, zigzag } from "./shared";
import { whiteGlow } from "./textures";

/** Titan Kay: เวลาแส้หมุนครบรอบ */
export const KAY_WHIP = 0.42;

/** Titan Kay ตีปกติ: ฟาดแส้หมุนรอบตัว 1 รอบ · fire = แส้ไฟ (มีบัฟ Ult) · เรียกครั้งเดียวต่อการตี 1 ครั้ง */
export function kayWhip(fx: FxLayer, from: Pos, radius: number, fire: boolean, held: Held): void {
  const c = fx.host.world(from, TOP + 0.35);
  const hand = held.at()?.sub(c); // ปลายด้ามแส้ในมือ
  const colors = fire ? ["#e8590c", "#ffa41b", "#ffd45e", "#c9401a"] : ["#4a2c1a", "#5b3822", "#3b2113", "#4a2c1a"];
  const mats = colors.map((x) => toon(x));
  const emberM = ["#ff7b1a", "#ffc53d"].map((x) => flat(x, 0.95));
  const trailM = flat(fire ? "#ff9d2e" : "#5b3822", 0.3);
  const face = fx.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
  const a0 = Math.atan2(face.z, face.x) + 0.6; // เริ่มจากมือที่ถือแส้ (ซ้ายจอ)
  const N = Math.round(46 * Math.max(1, radius / 1.3));
  const SWEEP = TAU * 1.12;
  const g = new THREE.Group();
  g.position.copy(c);
  const at = (u: number) => {
    const r = radius * (0.35 + 0.65 * Math.min(1, u * 5)); // ออกจากมือแล้วกางเต็มวง
    const p = new THREE.Vector3(Math.cos(a0 + u * SWEEP) * r, 0.05 * Math.sin(u * 22), Math.sin(a0 + u * SWEEP) * r);
    return hand ? hand.clone().lerp(p, Math.min(1, u * 9)) : p; // โคนแส้ต่อกับมือ
  };
  const seg = (SWEEP * radius) / N;
  const links = Array.from({ length: N }, (_, i) => {
    const u = i / (N - 1);
    const m = new THREE.Mesh(cubeGeo, mats[i % 4]);
    const w = (0.15 - 0.07 * u) * (fire ? 1.2 : 1);
    m.position.copy(at(u));
    m.rotation.y = -(a0 + u * SWEEP);
    m.castShadow = true;
    g.add(m);
    const e = fire && i % 2 === 0 ? new THREE.Mesh(cubeGeo, emberM[(i >> 1) % 2]) : null;
    if (e) g.add(e);
    return { m, u, w, e, ph: (i * 0.37) % 1 };
  });
  const trail = new THREE.Mesh(new THREE.RingGeometry(radius * 0.72, radius * 1.04, 40).rotateX(-Math.PI / 2), trailM);
  trail.position.y = -0.2;
  g.add(trail);
  fx.add(
    g,
    KAY_WHIP + 0.28,
    (_, sec) => {
      const head = ease(clamp01(sec / KAY_WHIP));
      const out = clamp01((sec - KAY_WHIP) / 0.28);
      for (const l of links) {
        const on = l.u <= head;
        const k = on ? 1 - out : 0;
        l.m.visible = k > 0.01;
        l.m.scale.set(l.w * k, l.w * k, seg * 1.15 * Math.max(0.01, k));
        if (l.e) {
          const v = (sec * 2.4 + l.ph) % 1;
          l.e.visible = k > 0.01;
          l.e.position.copy(l.m.position).setY(l.m.position.y + 0.08 + v * 0.45);
          l.e.scale.setScalar(Math.max(0.001, 0.13 * (1 - v) * k));
        }
      }
      trailM.opacity = 0.3 * head * (1 - out);
    },
    [...mats, ...emberM, trailM],
  );
  if (fire) fx.glow(c, radius * 2.4, 0.5, 0.05, "#ff7b1a");
}

/** S1 Titan Kay (ยั่วยุ): คลื่นเสียงคำรามสีแดงไปตามแนว + ช่องแดงเด้ง */
export function kayS1(fx: FxLayer, from: Pos, tiles: Pos[], held: Held): void {
  held.act("roar", 0.8);
  const c = fx.host.world(from, TOP);
  for (let i = 0; i < 3; i++) fx.ring(c, 0.3, 2.2, 0.5, i * 0.12, "#e63946");
  fx.tileFlash(from, tiles, ["#e63946", "#ffb4a2"], 0.6, 0.1, 0.6);
  for (const p of tiles) fx.hitSpark(fx.host.world(p, CHEST), "#e63946", 0.2 + Math.random() * 0.15);
  fx.host.shake(0.07);
}

/** S2 Titan Kay (unstoppable): สายฟ้ากับประกายไฟระเบิดที่เท้า (ค้างต่อด้วย footSparks) */
export function kayS2(fx: FxLayer, from: Pos, held: Held): void {
  held.act("roar", 0.8);
  const c = fx.host.world(from, TOP);
  fx.dust(c, 18, 0.8, 0.8, 0, ["#ff8c1a", "#ffd45e", "#fff3c4"]);
  fx.ring(c, 0.3, 1.3, 0.45, 0, "#ffa41b");
  fx.ring(c, 0.3, 1.0, 0.45, 0.12, "#9fdcff");
  fx.glow(c.clone().setY(TOP + 0.2), 1.8, 0.5, 0, "#ffb347");
  fx.host.shake(0.06);
}

/** Ult Titan Kay (ล้างบาง): เปลวดำม่วงระเบิดออก (ค้างต่อด้วย darkFlames) */
export function kayUlt(fx: FxLayer, from: Pos, held: Held): void {
  held.act("roar", 0.8);
  const c = fx.host.world(from, TOP);
  fx.dust(c, 26, 1.0, 1.0, 0, ["#2a1038", "#5b2378", "#b0307a", "#ff9d2e"]);
  fx.ring(c, 0.3, 2.4, 0.55, 0, "#5b2378");
  fx.ring(c, 0.3, 1.7, 0.5, 0.12, "#ffb020");
  fx.glow(c.clone().setY(TOP + 0.7), 3, 0.5, 0, "#a040ff");
  fx.host.shake(0.14);
}

/** Titan Kay S2 (unstoppable): สายฟ้าส้ม/ฟ้าแลบรอบเท้า + ประกายไฟลอยขึ้น */
export function footSparks(): Deco {
  const g = new THREE.Group();
  const mats = ["#ffa41b", "#fff0b8", "#9fdcff"].map((c) => flat(c, 0.95));
  const ringM = flat("#ff9d2e", 0.45);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.76, 14).rotateX(-Math.PI / 2), ringM);
  ring.position.y = 0.04;
  g.add(ring);
  const bolts = Array.from({ length: 21 }, (_, i) => {
    const a = (i / 21) * TAU,
      b = a + 0.5 + Math.random() * 0.5;
    const z = zigzag(
      new THREE.Vector3(Math.cos(a) * 0.6, 0.06, Math.sin(a) * 0.6),
      new THREE.Vector3(Math.cos(b) * 0.8, 0.3 + Math.random() * 0.45, Math.sin(b) * 0.8),
      5,
      0.17,
      0.038,
      mats[i % 3],
    );
    g.add(z);
    return z;
  });
  const bits = Array.from({ length: 18 }, (_, i) => {
    const m = new THREE.Mesh(cubeGeo, mats[i % 2]);
    g.add(m);
    return { m, ph: (i * 0.29) % 1, a: i * 2.4 };
  });
  return deco(
    g,
    (sec) => {
      ringM.opacity = 0.35 + 0.2 * Math.sin(sec * 9);
      const f = Math.floor(sec * 10);
      bolts.forEach((b, i) => {
        b.visible = (f * 7 + i * 5) % 5 < 2;
      });
      for (const b of bits) {
        const u = (sec * 0.8 + b.ph) % 1;
        b.m.position.set(Math.cos(b.a) * (0.62 + 0.25 * u), 0.05 + u * 0.95, Math.sin(b.a) * (0.62 + 0.25 * u));
        b.m.scale.setScalar(0.1 * (1 - u));
      }
    },
    [...mats, ringM],
  );
}

/** Titan Kay Ult (kayRage): เปลวไฟดำม่วงลุกท่วมตัว + สายฟ้าเหลืองแลบ + ตาเรืองแสง (ติดกับโมเดล) */
export function darkFlames(): Deco {
  const g = new THREE.Group();
  const mats = [flat("#1c0a26", 0.9), flat("#4b1d63", 0.85), flat("#a02c7d", 0.7)];
  const boltM = [flat("#ffe14d", 1), flat("#ff9d2e", 1)];
  const eyeM = flat("#fff2a0", 1);
  const rockM = toon("#1c1424");
  // ลิ้นไฟรอบตัว: ก้อนซ้อนเล็กลงขึ้นไป ส่ายไปมา · ด้านหน้าเตี้ย ไม่บังหน้า
  const tongues = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * TAU;
    const front = Math.max(0, Math.sin(a)); // +z = หน้า
    const h = (front > 0.35 ? 0.4 : 1.35) + (i % 3) * 0.14;
    const cubes = Array.from({ length: 6 }, (_, k) => {
      const m = new THREE.Mesh(cubeGeo, mats[(i + (k > 3 ? 1 : 0)) % 3]);
      m.renderOrder = 4;
      g.add(m);
      return m;
    });
    return { cubes, x: Math.cos(a) * 0.62, z: Math.sin(a) * 0.46 - 0.03, h, ph: i * 1.7 };
  });
  const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bolts = Array.from({ length: 12 }, (_, i) => {
    const s = i % 2 ? 1 : -1;
    const y = 0.25 + (i / 12) * 0.75;
    const z = zigzag(
      V3(s * 0.55, y, 0.2),
      V3(s * (i % 3 ? 0.05 : 0.3), y - 0.12 + (i % 4) * 0.07, 0.34),
      5,
      0.13,
      0.024,
      boltM[i % 4 === 3 ? 1 : 0],
    );
    g.add(z);
    return z;
  });
  for (const x of [-2.2, 0.7]) {
    const e = new THREE.Mesh(cubeGeo, eyeM);
    e.scale.set(0.15, 0.08, 0.03);
    e.position.set((x + 0.75) * 0.094, 10.35 * 0.094, 3.3 * 0.094);
    g.add(e);
  }
  const { sprite, mat } = glowSprite();
  mat.map = whiteGlow();
  mat.color.set("#ff9d2e");
  sprite.position.set(0, 0.98, 0.42);
  g.add(sprite);
  const rocks = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(cubeGeo, rockM);
    g.add(m);
    return { m, a: (i / 6) * TAU, s: 0.05 + (i % 3) * 0.02 };
  });
  return deco(
    g,
    (sec) => {
      for (const t of tongues) {
        const lick = 0.8 + 0.25 * Math.sin(sec * 7 + t.ph);
        t.cubes.forEach((c, k) => {
          const u = k / 5;
          const sway = 0.09 * u * Math.sin(sec * 6 + t.ph + k * 0.9);
          c.position.set(t.x * (1 + 0.12 * Math.sin(u * 3)) + sway, u * t.h * lick, t.z + sway * 0.5);
          const w = 0.22 * (1 - u * 0.68);
          c.scale.set(w, (t.h * lick) / 5 + 0.03, w * 0.8);
          c.rotation.z = sway * 2;
        });
      }
      const f = Math.floor(sec * 11);
      bolts.forEach((b, i) => {
        b.visible = (f * 5 + i * 7) % 5 < 2;
      });
      sprite.scale.set(0.9 + 0.1 * Math.sin(sec * 10), 0.3, 1);
      for (const r of rocks) {
        r.m.position.set(
          Math.cos(r.a + sec * 0.7) * 0.85,
          0.7 + 0.35 * Math.sin(sec * 1.3 + r.a * 2),
          Math.sin(r.a + sec * 0.7) * 0.7,
        );
        r.m.rotation.set(sec, sec * 1.4, 0);
        r.m.scale.setScalar(r.s);
      }
    },
    [...mats, ...boltM, eyeM, rockM, mat],
  );
}
