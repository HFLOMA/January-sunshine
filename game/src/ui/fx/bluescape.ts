// Bluescape: โน้ตบุ๊ก จรวด ลำแสง
import * as THREE from "three";
import type { Pos } from "../../core/types";
import { bluePose, blueRocket } from "../models/bluescape";
import type { FxLayer } from "./layer";
import { CHEST, clamp01, cubeGeo, deco, type Deco, ease, flat, TAU, tileGeo, toon, TOP } from "./shared";
import { crackTexture } from "./textures";

/** S2 Bluescape: ขี่จรวด */
export const ROCKET_RIDE = { time: 0.95, height: 2.1 };
const blueBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2);
const BLUE = "#3a8fd9";

/** S1 Bluescape (คนเก่งออกแรงน้อย): พิมพ์โน้ตบุ๊ก (ท่าอยู่ใน BoardView3D) → พิกเซลฟ้าลอยจากจอ → ออร่า 3 ชั้น (ได้ 3 stack) */
export function blueS1(fx: FxLayer, from: Pos): void {
  const c = fx.host.world(from, TOP);
  const face = fx.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
  const at = c
    .clone()
    .addScaledVector(face, 0.55)
    .setY(TOP + 0.55);
  for (let i = 0; i < 4; i++) fx.dust(at, 5, 0.25, 0.7, i * 0.22, [BLUE, "#7cd4ff", "#d8f3ff", "#ffffff"]);
  for (let i = 0; i < 3; i++) fx.ring(c.clone().setY(TOP + i * 0.35), 0.9, 0.4, 0.5, 0.75 + i * 0.12, BLUE);
  fx.glow(at, 1.0, 1.0, 0, "#4fc3ff");
}

/** S2 Bluescape: จรวดพุ่งขึ้นจากจุดเดิม พื้นแตกเป็นวง เศษหินกระเด็น → ลงพื้นที่ใหม่มีฝุ่น */
export function blueS2(fx: FxLayer, from: Pos, land: Pos): void {
  const a = fx.host.world(from, TOP);
  const b = fx.host.world(land, TOP);
  const T = ROCKET_RIDE.time;
  // วงหินแตก: ก้อนหินเรียงเป็นวงเด้งขึ้นมา ค้างไว้แล้วจมหาย
  const mats = ["#b5a88f", "#9a8e78", "#cbbd9f"].map((c) => toon(c));
  const g = new THREE.Group();
  g.position.copy(a);
  const rocks = Array.from({ length: 26 }, (_, i) => {
    const inner = i >= 18;
    const ang = (i / (inner ? 8 : 18)) * TAU + (i % 3) * 0.1;
    const r = inner ? 0.24 : 0.5 + (i % 2) * 0.1;
    const m = new THREE.Mesh(cubeGeo, mats[i % 3]);
    const s = inner ? 0.07 : 0.13 + (i % 4) * 0.02;
    m.scale.set(s * 1.4, s, s);
    m.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    m.rotation.set((i % 5) * 0.2 - 0.4, -ang + 1.57, (i % 3) * 0.25 - 0.25);
    g.add(m);
    return { m, s };
  });
  fx.add(
    g,
    1.7,
    (t) => {
      const up = ease(clamp01(t / 0.08));
      const down = clamp01((t - 0.8) / 0.2);
      for (const { m, s } of rocks) m.position.y = -s + s * 1.35 * up - s * 1.5 * down;
    },
    mats,
  );
  const cm = new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false });
  const crack = new THREE.Mesh(tileGeo, cm);
  crack.position.copy(a).setY(TOP + 0.03);
  crack.scale.setScalar(1.3);
  fx.add(
    crack,
    1.7,
    (t) => {
      cm.opacity = t < 0.75 ? 0.9 : 0.9 * (1 - (t - 0.75) / 0.25);
    },
    [cm],
  );
  fx.dust(a, 14, 0.9, 0.9, 0, ["#b5a88f", "#8d7b63", "#cbbd9f"]);
  fx.dust(a, 10, 0.7, 1.2, 0.1, ["#e8e2d6", "#cfc8ba"]);
  fx.glow(a.clone().setY(TOP + 0.2), 1.6, 0.45);
  fx.host.shake(0.08);
  fx.dust(b, 10, 0.6, 0.5, T, ["#d8ccb4", "#b5a88f"]);
  fx.dust(b, 6, 0.8, 0.7, T, ["#e8e2d6", "#cfc8ba"]);
  setTimeout(() => fx.host.shake(0.06), T * 1000);
}

/** Ult Bluescape: ลำแสงฟ้าขาวยิงจากจอโน้ตบุ๊ก + วงแหวนพิกเซลวิ่งตามลำ + เศษพิกเซลกระจาย */
export function blueUlt(fx: FxLayer, from: Pos, tiles: Pos[]): void {
  if (!tiles.length) return;
  const a = fx.host.world(from, CHEST);
  const pts = tiles.map((p) => fx.host.world(p, CHEST));
  const center = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const far = pts.reduce((m, p) => (p.distanceTo(a) > m.distanceTo(a) ? p : m), pts[0]);
  const alongX = Math.abs(center.x - a.x) > Math.abs(center.z - a.z);
  const end = far.clone();
  if (alongX) end.z = center.z;
  else end.x = center.x;
  const dir = new THREE.Vector3(alongX ? Math.sign(end.x - a.x) : 0, 0, alongX ? 0 : Math.sign(end.z - a.z));
  const start = a.clone().addScaledVector(dir, 0.55); // หน้าจอโน้ตบุ๊ก
  end.addScaledVector(dir, 0.5);
  const len = start.distanceTo(end);
  const WAIT = 0.18; // หันจอ + ชาร์จก่อนยิง
  const DUR = 0.95;
  const pw = (t: number) => (t < 0.12 ? t / 0.12 : 1 - clamp01((t - 0.65) / 0.35));

  const layers: [number, string, number][] = [
    [0.46, BLUE, 0.35],
    [0.3, "#4fd2ff", 0.7],
    [0.16, "#ffffff", 1],
  ];
  const mats = layers.map(([, c, o]) => flat(c, o));
  const g = new THREE.Group();
  const beams = layers.map(([r], i) => {
    const m = new THREE.Mesh(blueBeamGeo, mats[i]);
    m.renderOrder = 7 + i;
    m.userData.r = r;
    g.add(m);
    return m;
  });
  g.position.copy(start);
  g.lookAt(end);
  fx.add(
    g,
    DUR,
    (t, sec) => {
      const w = pw(t) * (1 + 0.08 * Math.sin(sec * 50));
      const l = len * ease(clamp01(t / 0.15));
      for (const m of beams) {
        m.scale.set(m.userData.r * w, m.userData.r * w, l);
        m.position.z = l / 2;
      }
      mats.forEach((m, i) => {
        m.opacity = layers[i][2] * Math.min(1, pw(t) * 1.5);
      });
    },
    mats,
    WAIT,
  );

  // วงแหวนพิกเซล: วงใหญ่ที่จอ + อีก 3 วงวิ่งไปตามลำแสง
  for (let k = 0; k < 4; k++) {
    const m = flat(k % 2 ? "#a8ecff" : "#4fd2ff", 0.95);
    const hoop = new THREE.Group();
    const n = 20;
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(cubeGeo, m);
      c.scale.setScalar(0.085);
      c.position.set(Math.cos((i / n) * TAU), Math.sin((i / n) * TAU), 0);
      c.renderOrder = 10;
      hoop.add(c);
    }
    hoop.position.copy(start);
    hoop.lookAt(end);
    const cubes = hoop.children;
    fx.add(
      hoop,
      k ? 0.65 : DUR,
      (t, sec) => {
        const r = k ? 0.42 + 0.22 * t : 0.5 + 0.08 * Math.sin(sec * 14);
        cubes.forEach((c, i) =>
          c.position.set(Math.cos((i / n) * TAU + sec * 2) * r, Math.sin((i / n) * TAU + sec * 2) * r, 0),
        );
        if (k) hoop.position.copy(start).lerp(end, 0.1 + 0.85 * t);
        m.opacity = 0.95 * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
      },
      [m],
      WAIT + (k ? (k - 1) * 0.13 + 0.05 : 0),
    );
  }
  // เศษพิกเซลกระจายออกข้างลำแสง
  const pm = ["#ffffff", "#7cd4ff", BLUE].map((c) => flat(c, 1));
  const bits = new THREE.Group();
  const sideV = new THREE.Vector3(-dir.z, 0, dir.x);
  const list = Array.from({ length: 40 }, (_, i) => {
    const c = new THREE.Mesh(cubeGeo, pm[i % 3]);
    const p0 = start.clone().lerp(end, i < 12 ? 0 : Math.random());
    const v = sideV
      .clone()
      .multiplyScalar((Math.random() - 0.5) * 2.6)
      .addScaledVector(dir, Math.random() * 1.6)
      .setY((Math.random() - 0.3) * 1.6);
    c.renderOrder = 10;
    bits.add(c);
    return { c, p0, v, s: 0.05 + Math.random() * 0.06 };
  });
  fx.add(
    bits,
    DUR,
    (t) => {
      for (const b of list) {
        b.c.position.copy(b.p0).addScaledVector(b.v, ease(t));
        b.c.scale.setScalar(b.s * (1 - t));
      }
    },
    pm,
    WAIT,
  );
  fx.glow(start, 2.2, 0.8, WAIT, "#6fd6ff");
  fx.tileFlash(from, tiles, [BLUE, "#a8d8ff"], 0.6, WAIT, 0.6);
  setTimeout(() => fx.host.shake(0.14), WAIT * 1000);
}

/** ท่าใช้สกิล: พิมพ์โน้ตบุ๊ก / หันจอยิง / ขี่จรวด */
export type HandPose = "type" | "blast" | "ride";

/** Bluescape: แขน + โน้ตบุ๊กตอนใช้สกิล · type = มือพิมพ์สลับกัน */
export function blueHands(kind: HandPose): Deco {
  const { g, hands } = bluePose(kind);
  return deco(
    g,
    (sec) => {
      if (kind === "type")
        hands.forEach((h, i) => {
          h.position.y = 0.03 * Math.max(0, Math.sin(sec * 26 + i * Math.PI));
        });
    },
    [],
  );
}

/** Bluescape S2: จรวด + ไฟท้ายพิกเซล */
export function rocketDeco(): Deco {
  const g = blueRocket();
  const mats = ["#e8590c", "#ffa41b", "#fff3b0"].map((c) => flat(c, 0.95));
  const flames = [0.24, 0.17, 0.09].map((w, i) => {
    const m = new THREE.Mesh(cubeGeo, mats[i]);
    m.renderOrder = 3 + i;
    g.add(m);
    return { m, w, l: 0.62 - i * 0.14 };
  });
  const bits = Array.from({ length: 8 }, (_, i) => {
    const m = new THREE.Mesh(cubeGeo, mats[i % 3]);
    g.add(m);
    return { m, ph: i / 8, a: i * 2.4 };
  });
  return deco(
    g,
    (sec) => {
      flames.forEach((f, i) => {
        const l = f.l * (0.8 + 0.25 * Math.sin(sec * 45 + i * 2));
        f.m.scale.set(f.w, l, f.w);
        f.m.position.y = 0.13 - l / 2;
      });
      for (const b of bits) {
        const u = (sec * 2.5 + b.ph) % 1;
        b.m.position.set(Math.cos(b.a) * 0.2 * u, 0.05 - u * 0.8, Math.sin(b.a) * 0.2 * u);
        b.m.scale.setScalar(0.1 * (1 - u));
      }
    },
    mats,
  );
}
