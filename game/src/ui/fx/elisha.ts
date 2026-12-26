// Elisia: หิมะและน้ำแข็ง
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { CHEST, clamp01, cubeGeo, deco, type Deco, ease, flat, inkMat, outlined, TAU, toon, TOP } from "./shared";

export const ICE = "#7cc8f2";
const ICE_LIGHT = "#d4f0ff";

export function snowMats() {
  const body = toon(ICE_LIGHT);
  const core = toon(ICE);
  const ink = inkMat();
  return { body, core, ink, all: [body, core, ink] };
}

type SnowMats = ReturnType<typeof snowMats>;

/** เกล็ดหิมะ 6 แฉก แบนขนานพื้น (แขนหลัก + กิ่งรูปตัว V) */
export function snowflake(m: SnowMats): THREE.Group {
  const g = new THREE.Group();
  const arm = new THREE.BoxGeometry(0.62, 0.05, 0.08);
  const twig = new THREE.BoxGeometry(0.2, 0.05, 0.06);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const holder = new THREE.Group();
    holder.rotation.y = a;
    const main = outlined(arm, m.body, m.ink, 1.2);
    main.position.x = 0.31;
    holder.add(main);
    for (const s of [-1, 1]) {
      const t = outlined(twig, m.body, m.ink, 1.2);
      t.position.set(0.42, 0, s * 0.07);
      t.rotation.y = s * 0.9;
      holder.add(t);
    }
    g.add(holder);
  }
  const hub = outlined(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 6), m.core, m.ink, 1.2);
  g.add(hub);
  return g;
}

/** S1 Elisia: ลูกน้ำแข็งพุ่งไปกลางวง → เกล็ดหิมะยักษ์หมุนลงมา → ช่องฟ้าเด้ง + ผลึกแตก */
export function elishaSnow(fx: FxLayer, from: Pos, center: Pos, tiles: Pos[], layers: number, held: Held): void {
  const a = held.at() ?? fx.host.world(from, CHEST); // ผลึกบนคทา
  const c = fx.host.world(center, TOP);
  held.act("attack", 0.5, c.clone().sub(fx.host.world(from, TOP)));
  const T = 0.25;
  fx.bolt(a, c.clone().setY(TOP + 1.2), ICE, T);
  const big = 1 + Math.min(1.5, (layers - 1) * 0.25);
  const m = snowMats();
  const flake = snowflake(m);
  const g = new THREE.Group();
  g.add(flake);
  g.position.copy(c);
  fx.add(
    g,
    0.55,
    (t) => {
      const e = ease(Math.min(1, t * 1.6));
      flake.scale.setScalar(big * (0.3 + 0.9 * e) * (t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1));
      g.position.y = TOP + 1.2 - 1.1 * e;
      flake.rotation.y = t * 5;
    },
    m.all,
    T,
  );
  fx.tileFlash(center, tiles, [ICE, ICE_LIGHT], 0.6, T + 0.3);
  fx.ring(c, 0.3, 1.2 + Math.max(...tiles.map((p) => Math.abs(p.x - center.x))) * 0.9, 0.45, T + 0.3, ICE);
  fx.shards(c.clone().setY(TOP + 0.3), 10, [ICE, ICE_LIGHT, "#ffffff"], 0.5, T + 0.32, 1 + layers * 0.08);
  fx.glow(c.clone().setY(TOP + 0.4), 1.8 * big, 0.3, T + 0.3);
  setTimeout(() => fx.host.shake(0.04 + layers * 0.01), (T + 0.3) * 1000);
}

/** S2 Elisia (rough): หนามน้ำแข็งโผล่จากพื้นทุกช่องในพื้นที่ ทีละวงจากกลาง + วงน้ำแข็งที่ตัวเอง */
export function elishaRough(fx: FxLayer, from: Pos, center: Pos, tiles: Pos[], held: Held): void {
  held.act("slam", 0.7);
  const m = toon(ICE);
  const tip = toon("#ffffff");
  const ink = inkMat();
  const g = new THREE.Group();
  const cone = new THREE.ConeGeometry(0.13, 0.55, 5);
  const spikes = tiles.map((p, i) => {
    const s = outlined(cone, i % 3 ? m : tip, ink, 1.2);
    const w = fx.host.world(p, TOP);
    s.position.set(w.x + (Math.random() - 0.5) * 0.3, TOP, w.z + (Math.random() - 0.5) * 0.3);
    s.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4);
    g.add(s);
    return { s, d: Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y)) };
  });
  fx.add(
    g,
    1.0,
    (_, sec) => {
      for (const q of spikes) {
        const u = clamp01((sec - q.d * 0.07) / 0.18);
        const out = sec > 0.75 ? 1 - (sec - 0.75) / 0.25 : 1;
        q.s.scale.set(1, Math.max(0.01, ease(u) * out), 1);
        q.s.position.y = TOP + 0.27 * ease(u) * out;
      }
    },
    [m, tip, ink],
  );
  fx.tileFlash(center, tiles, [ICE, ICE_LIGHT], 0.7, 0, 0.5);
  fx.ring(fx.host.world(from, TOP), 0.3, 0.9, 0.4, 0, ICE);
  fx.host.shake(0.06);
}

/** Ult Elisia: เสาน้ำแข็งพุ่งขึ้นรอบตัว + เกล็ดหิมะหมุนวนขึ้น + แสงฟ้า */
export function elishaUlt(fx: FxLayer, from: Pos, held: Held): void {
  held.act("cast", 1.1);
  const c = fx.host.world(from, TOP);
  const m = toon(ICE, 0.85);
  const ink = inkMat();
  const g = new THREE.Group();
  g.position.copy(c);
  const col = new THREE.CylinderGeometry(0.1, 0.16, 1, 6);
  const pillars = Array.from({ length: 8 }, (_, i) => {
    const p = outlined(col, m, ink, 1.15);
    const a = (i / 8) * TAU;
    p.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62);
    g.add(p);
    return { p, h: 0.7 + (i % 2) * 0.5, d: i * 0.03 };
  });
  fx.add(
    g,
    1.1,
    (_, sec) => {
      for (const q of pillars) {
        const u = ease(clamp01((sec - q.d) / 0.25));
        const out = sec > 0.8 ? 1 - (sec - 0.8) / 0.3 : 1;
        q.p.scale.set(1, Math.max(0.01, q.h * u * out), 1);
        q.p.position.y = (q.h * u * out) / 2;
      }
    },
    [m, ink],
  );
  fx.dust(c, 18, 0.9, 1.1, 0.1, [ICE, ICE_LIGHT, "#ffffff"]);
  fx.ring(c, 0.3, 2.2, 0.6, 0.1, ICE);
  fx.glow(c.clone().setY(TOP + 0.8), 2.6, 0.45, 0.05);
  fx.host.shake(0.08);
}

/** ออกจากสภาวะราชินี: ผลึกแตกร่วง */
export function elishaCancel(fx: FxLayer, from: Pos): void {
  fx.shards(fx.host.world(from, TOP + 0.6), 10, [ICE, ICE_LIGHT], 0.5, 0, 0.8);
}

/** เกล็ดหิมะของ Elisia บนกระดาน: เกล็ดใหญ่โปร่งหมุนช้า ๆ กลางวง + หิมะร่วงทั่วพื้นที่ (rx/ry = ครึ่งกว้าง/สูงเป็นช่อง)
 *  userData.life 0-1 = เวลาที่เหลือ: เต็ม = เกล็ดเต็มวง → เล็กลงทุกเทิร์นจนหาย */
export function snowFieldDeco(rx: number, ry: number): Deco {
  const m = snowMats();
  const g = new THREE.Group();
  const flake = snowflake(m);
  const full = (Math.min(rx, ry) + 0.4) / 0.62; // แขนยาว 0.62 → เกือบถึงขอบวง
  let size = 0.3;
  let last = 0;
  flake.position.y = 0.1;
  g.add(flake);
  const fm = toon("#ffffff");
  const bits = Array.from({ length: 8 + (rx + ry) * 3 }, () => {
    const b = new THREE.Mesh(cubeGeo, fm);
    g.add(b);
    return {
      b,
      x: (Math.random() * 2 - 1) * (rx + 0.4),
      z: (Math.random() * 2 - 1) * (ry + 0.4),
      ph: Math.random(),
      sp: 0.25 + Math.random() * 0.2,
    };
  });
  g.position.y = TOP + 0.02;
  return deco(
    g,
    (sec) => {
      const want = full * (0.06 + 0.94 * ((g.userData.life as number | undefined) ?? 1));
      size += (want - size) * Math.min(1, Math.max(0, sec - last) * 4); // ย่อ/ขยายแบบนุ่ม
      last = sec;
      flake.scale.set(size, Math.min(1.4, size), size);
      flake.rotation.y = sec * 0.3;
      flake.position.y = 0.1 + Math.sin(sec * 1.4) * 0.03;
      for (const q of bits) {
        const u = (sec * q.sp + q.ph) % 1;
        q.b.position.set(q.x + Math.sin(sec + q.ph * 6) * 0.08, 1.1 * (1 - u), q.z);
        q.b.scale.setScalar(0.07 * Math.sin(u * Math.PI));
      }
    },
    [...m.all, fm],
  );
}

/** แช่แข็ง (passive Elisia): ก้อนน้ำแข็งโปร่งครอบตัว */
export function iceBlock(): Deco {
  const m = new THREE.MeshLambertMaterial({ color: ICE, transparent: true, opacity: 0.45, depthWrite: false });
  const edge = new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.8 });
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.78, 1.25, 0.78);
  const b = new THREE.Mesh(geo, m);
  b.position.y = 0.62;
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge);
  lines.position.y = 0.62;
  g.add(b, lines);
  return deco(
    g,
    (sec) => {
      m.opacity = 0.4 + Math.sin(sec * 2) * 0.05;
    },
    [m, edge],
  );
}

/** สภาวะราชินีเหมันต์: วงน้ำแข็งที่เท้า + เกล็ดเล็กหมุนรอบตัว */
export function frostAura(): Deco {
  const ringM = flat(ICE, 0.6);
  const m = snowMats();
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 6).rotateX(-Math.PI / 2), ringM);
  ring.position.y = 0.03;
  g.add(ring);
  const flakes = [0, 1, 2].map((i) => {
    const f = snowflake(m);
    f.scale.setScalar(0.28);
    g.add(f);
    return { f, ph: (i / 3) * TAU };
  });
  return deco(
    g,
    (sec) => {
      ring.rotation.y = sec * 0.6;
      ringM.opacity = 0.45 + Math.sin(sec * 3) * 0.15;
      for (const q of flakes) {
        const a = sec * 1.3 + q.ph;
        q.f.position.set(Math.cos(a) * 0.5, 0.5 + Math.sin(sec * 2 + q.ph) * 0.25, Math.sin(a) * 0.5);
        q.f.rotation.set(0.6, sec * 2, 0);
      }
    },
    [ringM, ...m.all],
  );
}

const gemGeo = new THREE.OctahedronGeometry(0.07, 0).scale(1, 1.7, 1);
const shardGeo = new THREE.ConeGeometry(0.11, 1, 5).translate(0, 0.5, 0);

/** โดน S2 ล็อกขา: ก้อนน้ำแข็งเกาะแค่ขา มีแท่งแหลมแทงขึ้นรอบเท้า (คนละแบบกับ iceBlock ที่ครอบทั้งตัว) */
export function iceFeet(): Deco {
  const ice = toon("#4db4ee");
  const light = toon(ICE_LIGHT);
  const ink = inkMat();
  const clear = new THREE.MeshLambertMaterial({ color: "#5cc0f5", transparent: true, opacity: 0.6, depthWrite: false });
  const frost = flat("#8fd8ff", 0.7);
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.56, 7).rotateX(-Math.PI / 2), frost);
  floor.position.y = 0.025;
  const lump = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.44, 0.34, 7), clear);
  lump.position.y = 0.17;
  g.add(floor, lump);
  const N = 9;
  const shards = Array.from({ length: N }, (_, i) => {
    const s = outlined(shardGeo, i % 3 ? ice : light, ink, 1.12);
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / N) * TAU + (i % 2) * 0.12;
    s.position.x = 0.4 + (i % 2) * 0.08;
    s.rotation.z = -0.08 - (i % 3) * 0.08; // เอนออกจากตัว
    pivot.add(s);
    g.add(pivot);
    return { s, h: 0.36 + (i % 3) * 0.13, d: (i % 4) * 0.04 };
  });
  let born = -1;
  return deco(
    g,
    (sec) => {
      if (born < 0) born = sec;
      const t = sec - born;
      for (const q of shards) q.s.scale.set(1, Math.max(0.01, q.h * ease(clamp01((t - q.d) / 0.2))), 1);
      lump.scale.y = Math.max(0.01, ease(clamp01(t / 0.25)));
      clear.opacity = 0.58 + 0.08 * Math.sin(sec * 2);
    },
    [ice, light, ink, clear, frost],
  );
}

/** Elisia ล็อกขาตัวเองหลังใช้ S2: ยืนกลางเกล็ดหิมะใหญ่ที่พื้น มีผลึกเล็กลอยรอบ (ดูเป็นเวทของเธอ ไม่ใช่โดนจับ) */
export function snowSeal(): Deco {
  const m = snowMats();
  const rim = flat(ICE, 0.6);
  const g = new THREE.Group();
  const flake = snowflake(m);
  flake.position.y = 0.05;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.66, 32).rotateX(-Math.PI / 2), rim);
  ring.position.y = 0.03;
  g.add(flake, ring);
  const gems = Array.from({ length: 6 }, (_, i) => {
    const c = outlined(gemGeo, i % 2 ? m.core : m.body, m.ink, 1.25);
    g.add(c);
    return { c, a: (i / 6) * TAU };
  });
  let born = -1;
  return deco(
    g,
    (sec) => {
      if (born < 0) born = sec;
      const k = ease(clamp01((sec - born) / 0.35));
      flake.scale.set(k, 1, k);
      ring.scale.setScalar(Math.max(0.01, k));
      flake.rotation.y = sec * 0.25;
      rim.opacity = 0.45 + 0.15 * Math.sin(sec * 2);
      for (const q of gems) {
        const a = q.a + sec * 0.25;
        q.c.position.set(Math.cos(a) * 0.63 * k, 0.16 + 0.04 * Math.sin(sec * 2 + q.a * 2), Math.sin(a) * 0.63 * k);
        q.c.rotation.y = sec;
      }
    },
    [...m.all, rim],
  );
}
