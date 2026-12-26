// ปังโกะ: ทองและเหรียญ
import * as THREE from "three";
import type { Pos } from "../../core/types";
import { isWalkable, MAP_HEIGHT, MAP_WIDTH } from "../../data/map";
import { pangkoArmor } from "../models/pangko";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import {
  BIG_JUMP,
  CHEST,
  clamp01,
  cubeGeo,
  deco,
  type Deco,
  ease,
  flat,
  GOLD,
  GOLD_DARK,
  TAU,
  GOLD_LIGHT,
  INK,
  inkMat,
  outlined,
  tileGeo,
  toon,
  TOP,
} from "./shared";
import { crackTexture, curtainTexture } from "./textures";

const coinGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12);

/** เหรียญกระเด็นออกรอบจุด มีแรงโน้มถ่วง เด้งพื้น 1 ครั้ง */
export function coinBurst(fx: FxLayer, at: THREE.Vector3, n: number, delay = 0): void {
  const mat = toon(GOLD);
  const ink = inkMat();
  const g = new THREE.Group();
  const coins = Array.from({ length: n }, (_, i) => {
    const c = outlined(coinGeo, mat, ink, 1.22);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const sp = 1.4 + Math.random() * 1.2;
    const st = {
      c,
      p: at.clone().setY(TOP + 0.15),
      v: new THREE.Vector3(Math.cos(a) * sp, 2.6 + Math.random() * 1.2, Math.sin(a) * sp),
      spin: 8 + Math.random() * 8,
      bounced: false,
    };
    g.add(c);
    return st;
  });
  let last = 0;
  fx.add(
    g,
    1.0,
    (t, sec) => {
      const dt = sec - last;
      last = sec;
      for (const s of coins) {
        s.v.y -= 9 * dt;
        s.p.addScaledVector(s.v, dt);
        if (s.p.y < TOP + 0.03) {
          s.p.y = TOP + 0.03;
          if (!s.bounced) {
            s.v.y *= -0.35;
            s.bounced = true;
          } else s.v.y = 0;
          s.v.x *= 0.6;
          s.v.z *= 0.6;
        }
        s.c.position.copy(s.p);
        s.c.rotation.x += s.spin * dt;
        s.c.rotation.z += s.spin * 0.5 * dt;
        s.c.scale.setScalar(t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      }
    },
    [mat, ink],
    delay,
  );
}

/** S1 deluxe: เหรียญบินตามทางกระโดด → ลงพื้น: พื้น 3×3 แตก เหรียญกระจาย จอสั่น */
export function pangkoS1(fx: FxLayer, from: Pos, land: Pos, held: Held): void {
  held.act("slam", BIG_JUMP.time * 1.5);
  const a = fx.host.world(from, TOP + 0.3);
  const b = fx.host.world(land, TOP + 0.3);
  const T = BIG_JUMP.time;

  // เหรียญตามทางกระโดด
  const mat = toon(GOLD);
  const ink = inkMat();
  const trail = new THREE.Group();
  const side = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x).normalize();
  const coins = Array.from({ length: 6 }, (_, i) => {
    const c = outlined(coinGeo, mat, ink, 1.22);
    trail.add(c);
    return { c, lag: 0.05 + i * 0.045, off: (i % 2 ? 1 : -1) * (0.12 + 0.05 * i) };
  });
  fx.add(
    trail,
    T + 0.35,
    (_, sec) => {
      for (const k of coins) {
        const u = clamp01((sec - k.lag) / T);
        k.c.visible = sec > k.lag * 0.5 && u < 1;
        k.c.position.lerpVectors(a, b, u);
        k.c.position.y += BIG_JUMP.height * 4 * u * (1 - u);
        k.c.position.addScaledVector(side, k.off * Math.sin(u * Math.PI));
        k.c.rotation.set(sec * 14, 0, sec * 6);
      }
    },
    [mat, ink],
  );

  // ลงพื้น
  const hit = fx.host.world(land, TOP);
  // รอยแตกเฉพาะช่องที่เดินได้ใน 3×3 (ไม่ลามไปบนน้ำ) · แต่ละช่องใช้ส่วนของรูปรอยแตกตรงตำแหน่งนั้น
  const cmat = new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, opacity: 0 });
  const crack = new THREE.Group();
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!isWalkable({ x: land.x + dx, y: land.y + dy })) continue;
      const geo = new THREE.PlaneGeometry(0.96, 0.96);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + dx + 1) / 3, (uv.getY(i) - dy + 1) / 3);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, cmat);
      m.position.set(dx, 0, dy);
      crack.add(m);
    }
  crack.position.copy(hit).setY(TOP + 0.035);
  fx.add(
    crack,
    1.3,
    (t) => {
      cmat.opacity = t < 0.6 ? 0.85 : 0.85 * (1 - (t - 0.6) / 0.4);
    },
    [cmat],
    T,
  );
  coinBurst(fx, hit, 12, T);
  fx.ring(hit, 0.3, 1.6, 0.4, T);
  fx.glow(hit.clone().setY(TOP + 0.3), 2.2, 0.3, T);
  setTimeout(() => fx.host.shake(0.12), T * 1000);
}

/** S2 dominant: แท่งแสงทองพุ่งไปชนเป้า + วงล็อคหดเข้ารัดเป้า (โซ่ค้างอยู่จากสถานะ rooted) · เป้าเป็นตัวเอง = เสาแสงบัฟ */
export function pangkoS2(fx: FxLayer, from: Pos, target: Pos, held: Held): void {
  const self = from.x === target.x && from.y === target.y;
  if (self) {
    goldPillar(fx, from);
    return;
  }
  const chest = fx.host.world(from, CHEST);
  const b = fx.host.world(target, CHEST);
  held.act("point", 0.75, b.clone().sub(chest));

  const coreM = flat("#fffbe6", 1);
  const outM = flat(GOLD, 0.95);
  const inkM = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, transparent: true, opacity: 0.9 });
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5); // ยาวตามแกน z จาก 0 ถึง 1
  const core = new THREE.Mesh(geo, coreM);
  core.scale.set(0.06, 0.06, 1);
  const out = new THREE.Mesh(geo, outM);
  out.scale.set(0.16, 0.16, 1);
  const edge = new THREE.Mesh(geo, inkM);
  edge.scale.set(0.2, 0.2, 1);
  core.renderOrder = 7;
  g.add(edge, out, core);
  fx.add(
    g,
    0.7,
    (t, sec) => {
      // ลำแสงออกจากปลายดาบตลอด (สวมเกราะอยู่ = ออกจากหมัด)
      const a = held.at() ?? chest;
      g.position.copy(a);
      g.lookAt(b);
      g.scale.z = a.distanceTo(b) * ease(clamp01(sec / 0.15));
      const thin = t < 0.55 ? 1 + 0.25 * Math.sin(sec * 40) : 1 - (t - 0.55) / 0.45;
      g.scale.x = g.scale.y = Math.max(0.001, thin);
    },
    [coreM, outM, inkM],
  );

  // วงล็อคหดเข้าหาเป้า
  const lockM = flat(GOLD, 0.95);
  const lockInk = flat(INK, 0.7);
  const lock = new THREE.Group();
  lock.add(
    new THREE.Mesh(new THREE.RingGeometry(0.88, 1.06, 6).rotateX(-Math.PI / 2), lockInk),
    new THREE.Mesh(new THREE.RingGeometry(0.92, 1.02, 6).rotateX(-Math.PI / 2), lockM),
  );
  lock.position.copy(fx.host.world(target, TOP + 0.06));
  fx.add(
    lock,
    0.75,
    (t) => {
      const k = ease(clamp01(t / 0.5));
      lock.scale.setScalar(1.3 - 0.85 * k);
      lock.rotation.y = k * Math.PI;
      const fade = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1;
      lockM.opacity = 0.95 * fade;
      lockInk.opacity = 0.7 * fade;
    },
    [lockM, lockInk],
    0.1,
  );
  fx.glow(b, 1.4, 0.35, 0.12);
  setTimeout(() => fx.host.shake(0.05), 120);
}

/** เสาแสงทองขึ้นจากเท้า (ใช้ S2 แบบบัฟตัวเอง) */
export function goldPillar(fx: FxLayer, at: Pos): void {
  const p = fx.host.world(at, TOP);
  const m = flat(GOLD, 0.55);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1, 8, 1, true).translate(0, 0.5, 0), m);
  pillar.position.copy(p);
  fx.add(
    pillar,
    0.7,
    (t) => {
      pillar.scale.set(1 - 0.3 * t, 2.2 * ease(Math.min(1, t * 3)), 1 - 0.3 * t);
      m.opacity = 0.55 * (1 - t);
    },
    [m],
  );
  fx.ring(p, 0.3, 0.9, 0.45);
  fx.dust(p, 10, 0.2, 0.8);
}

/** Ult complete aromatic: คลื่นทองวิ่งออกทีละวงจนสุด 7×7 · กรอบสี่เหลี่ยมขยาย · ฝุ่นทองหมุน · จอสั่น */
export function pangkoUlt(fx: FxLayer, center: Pos, _edge: Pos[]): void {
  const c = fx.host.world(center, TOP);
  const STEP = 0.1;
  // ช่องเด้งเป็นสีทองตามระยะ (ทีละวง)
  const tiles: Pos[] = [];
  for (let y = center.y - 3; y <= center.y + 3; y++)
    for (let x = center.x - 3; x <= center.x + 3; x++) if (isWalkable({ x, y })) tiles.push({ x, y });
  for (const p of tiles) {
    const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
    const m = flat(d % 2 ? GOLD : GOLD_LIGHT, 0);
    const q = new THREE.Mesh(tileGeo, m);
    const base = fx.host.world(p, TOP + 0.03);
    q.position.copy(base);
    fx.add(
      q,
      0.65,
      (t) => {
        q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
        q.position.y = base.y + 0.12 * Math.sin(Math.min(1, t * 2) * Math.PI);
        m.opacity = 0.75 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      },
      [m],
      d * STEP,
    );
  }
  // กรอบสี่เหลี่ยมขยายจากตัวไปถึงขอบ 7×7
  const fM = flat(GOLD, 1);
  const fInk = flat(INK, 0.8);
  const frame = new THREE.Group();
  const bars: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const ink = new THREE.Mesh(cubeGeo, fInk);
    const bar = new THREE.Mesh(cubeGeo, fM);
    frame.add(ink, bar);
    bars.push(ink, bar);
  }
  frame.position.copy(c).setY(TOP + 0.08);
  const edgeT = STEP * 3 + 0.08;
  fx.add(
    frame,
    0.6,
    (_, sec) => {
      const h = 0.5 + 3 * ease(clamp01(sec / edgeT));
      bars.forEach((m, i) => {
        const side = i >> 1;
        const w = i % 2 ? 0.09 : 0.15;
        const horiz = side % 2 === 0;
        m.scale.set(horiz ? h * 2 + w : w, w, horiz ? w : h * 2 + w);
        m.position.set(horiz ? 0 : side === 1 ? h : -h, 0, horiz ? (side === 0 ? -h : h) : 0);
      });
      const fade = sec > edgeT ? 1 - (sec - edgeT) / (0.6 - edgeT) : 1;
      fM.opacity = fade;
      fInk.opacity = 0.8 * fade;
    },
    [fM, fInk],
  );
  // ตราทองหมุนใต้เท้า: ดาว 8 แฉก (สี่เหลี่ยมซ้อน) + วงแหวน
  const sM = flat(GOLD_DARK, 0);
  const sL = flat(GOLD_LIGHT, 0);
  const seal = new THREE.Group();
  const sq = (r: number, m: THREE.Material, rot: number) => {
    const q = new THREE.Mesh(new THREE.RingGeometry(r * 0.93, r, 4).rotateX(-Math.PI / 2), m);
    q.rotation.y = rot;
    seal.add(q);
  };
  sq(1, sM, 0);
  sq(1, sM, Math.PI / 4);
  sq(0.62, sL, 0);
  sq(0.62, sL, Math.PI / 4);
  seal.add(new THREE.Mesh(new THREE.RingGeometry(1.0, 1.07, 48).rotateX(-Math.PI / 2), sM));
  seal.position.copy(c).setY(TOP + 0.06);
  fx.add(
    seal,
    1.1,
    (t) => {
      seal.scale.setScalar(0.4 + 2 * ease(clamp01(t * 1.8)));
      seal.rotation.y = t * 2.4;
      const o = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      sM.opacity = 0.9 * o;
      sL.opacity = o;
    },
    [sM, sL],
  );
  goldBeam(fx, c, 0.42, 2.8, 0.75);
  fx.glow(c.clone().setY(TOP + 0.5), 3.5, 0.4);
  fx.dust(c, 36, 2.6, 1.1);
  fx.host.shake(0.18);
}

/** เสาแสงทองพุ่งขึ้นจากพื้น */
export function goldBeam(fx: FxLayer, at: THREE.Vector3, r: number, h: number, dur: number): void {
  const out = new THREE.MeshBasicMaterial({
    map: curtainTexture(),
    color: GOLD,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const core = flat(GOLD_LIGHT, 0.8);
  const g = new THREE.Group();
  const shell = new THREE.Mesh(beamGeo, out);
  const inner = new THREE.Mesh(beamGeo, core);
  inner.scale.set(0.35, 1, 0.35);
  g.add(shell, inner);
  g.position.copy(at).setY(TOP);
  fx.add(
    g,
    dur,
    (t) => {
      const w = r * (t < 0.2 ? ease(t / 0.2) : 1 - 0.75 * ((t - 0.2) / 0.8));
      g.scale.set(w, h * ease(clamp01(t * 3)), w);
      g.rotation.y = t * 5;
      out.opacity = 1 - t * t;
      core.opacity = 0.8 * (1 - t);
    },
    [out, core],
  );
}

/** ศัตรูแตะขอบวง: เสาแสงทองพุ่ง + คลื่นวง + เศษทองกระเด็น */
export function pangkoRingHit(fx: FxLayer, at: Pos): void {
  const c = fx.host.world(at, TOP);
  goldBeam(fx, c, 0.5, 2.2, 0.6);
  fx.ring(c, 0.2, 1.3, 0.45);
  fx.ring(c, 0.1, 0.9, 0.4, 0.1, GOLD_LIGHT);
  fx.glow(c.clone().setY(CHEST), 2.2, 0.35);
  fx.dust(c, 22, 1.1, 0.8);
  fx.host.shake(0.12);
}

/** บัฟ Ult ปังโกะ: วงทองรอบเท้าเต้นเป็นจังหวะ + ก้อนทองเล็ก ๆ ลอยขึ้น */
export function goldAura(): Deco {
  const ringM = flat(GOLD, 0.7);
  const bitM = toon(GOLD_LIGHT);
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 8).rotateX(-Math.PI / 2), ringM);
  ring.position.y = 0.03;
  g.add(ring);
  const bits = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(cubeGeo, bitM);
    g.add(m);
    return { m, ph: i / 6, a: (i / 6) * Math.PI * 2 };
  });
  return deco(
    g,
    (sec) => {
      const pulse = 0.5 + 0.5 * Math.sin(sec * 4);
      ring.scale.setScalar(1 + 0.08 * pulse);
      ringM.opacity = 0.45 + 0.35 * pulse;
      for (const b of bits) {
        const u = (sec * 0.6 + b.ph) % 1;
        b.m.position.set(Math.cos(b.a + sec) * 0.36, 0.05 + u * 1.1, Math.sin(b.a + sec) * 0.36);
        b.m.scale.setScalar(0.07 * (1 - u));
        b.m.rotation.set(sec * 3, sec * 2, 0);
      }
    },
    [ringM, bitM],
  );
}

/** เกราะทองปังโกะ (Ult): ชิ้นเกราะลอยเข้ามาสวมทีละชิ้น แล้วค้างไว้จนบัฟหมด */
export function goldArmor(): Deco {
  const g = new THREE.Group();
  const parts = pangkoArmor();
  for (const p of parts) {
    p.g.visible = false;
    g.add(p.g);
  }
  let t0 = 0;
  return deco(
    g,
    (now) => {
      t0 ||= now;
      parts.forEach((p, i) => {
        const t = clamp01((now - t0 - 0.1 - i * 0.09) / 0.22);
        p.g.visible = t > 0;
        p.g.position.copy(p.from).multiplyScalar(1 - ease(t));
      });
    },
    [],
  );
}

const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
const gemGeo = new THREE.OctahedronGeometry(0.15);

/**
 * ขอบวง complete aromatic ของปังโกะ (ค้างบนพื้น อยู่กับที่): ช่องขอบปูทอง + ลายเพชรวิ่งวนรอบ · ม่านแสงไหลที่ขอบนอก
 * · เสาทองยอดเพชร 4 มุม · ละอองหอมลอยขึ้น · ก่อนทำงาน (userData.armed) ม่านเตี้ยจาง พอจบตาปังโกะค่อยสูงสว่าง
 * ส่วนที่เลยขอบกระดานไม่วาด
 */
export function goldRingDeco(center: Pos, r: number): Deco {
  const tileM = flat(GOLD, 0.4);
  const gemM = flat(GOLD_LIGHT, 0.95);
  const railM = toon(GOLD);
  const darkM = toon(GOLD_DARK);
  const lightM = toon(GOLD_LIGHT);
  const ink = inkMat();
  const tex = curtainTexture().clone();
  const wallM = new THREE.MeshBasicMaterial({
    map: tex,
    color: "#ffae00",
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const g = new THREE.Group();

  // ช่องขอบเรียงตามเข็ม → ลายเพชรสว่างไล่กันเป็นวง
  const gems: { m: THREE.Mesh; i: number }[] = [];
  const side = r * 2;
  for (let i = 0; i < side * 4; i++) {
    const k = i % side;
    const [dx, dz] = [
      [-r + k, -r],
      [r, -r + k],
      [r - k, r],
      [-r, r - k],
    ][Math.floor(i / side)];
    if (!isWalkable({ x: center.x + dx, y: center.y + dz })) continue;
    const t = new THREE.Mesh(tileGeo, tileM);
    t.position.set(dx, 0.01, dz);
    t.renderOrder = 2;
    const m = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.27, 4).rotateX(-Math.PI / 2), gemM);
    m.position.set(dx, 0.02, dz);
    m.renderOrder = 3;
    g.add(t, m);
    gems.push({ m, i });
  }

  // ขอบนอก: ราง + ม่านแสง ตัดที่ขอบกระดาน
  const e = r + 0.5;
  const x0 = Math.max(-e, -0.5 - center.x),
    x1 = Math.min(e, MAP_WIDTH - 0.5 - center.x);
  const z0 = Math.max(-e, -0.5 - center.y),
    z1 = Math.min(e, MAP_HEIGHT - 0.5 - center.y);
  const walls: THREE.Mesh[] = [];
  const edge = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.abs(bx - ax) + Math.abs(bz - az);
    const horiz = az === bz;
    const bar = outlined(cubeGeo, railM, ink, 1);
    bar.children[0].scale.set(1 + 0.05 / len, 1.5, 1.5);
    bar.scale.set(len, 0.07, 0.08);
    const geo = new THREE.PlaneGeometry(len, 1).translate(0, 0.5, 0).rotateX((horiz ? az : ax) > 0 ? 1.25 : -1.25); // เอนออกนอกวง กล้องมองจากบนจะได้เห็นม่าน
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 3.5);
    const wall = new THREE.Mesh(geo, wallM);
    wall.renderOrder = 4;
    for (const o of [bar, wall]) {
      o.position.set((ax + bx) / 2, 0.03, (az + bz) / 2);
      if (!horiz) o.rotation.y = Math.PI / 2;
      g.add(o);
    }
    walls.push(wall);
  };
  if (z0 === -e) edge(x0, z0, x1, z0);
  if (z1 === e) edge(x0, z1, x1, z1);
  if (x0 === -e) edge(x0, z0, x0, z1);
  if (x1 === e) edge(x1, z0, x1, z1);

  // เสา 4 มุม + เพชรลอย
  const posts: { p: THREE.Group; gem: THREE.Group }[] = [];
  for (const [x, z] of [
    [-e, -e],
    [e, -e],
    [e, e],
    [-e, e],
  ]) {
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const p = new THREE.Group();
    const part = (w: number, h: number, y: number, m: THREE.Material) => {
      const b = outlined(new THREE.BoxGeometry(w, h, w), m, ink, 1.14);
      b.position.y = y;
      p.add(b);
    };
    part(0.36, 0.12, 0.06, darkM);
    part(0.2, 0.56, 0.4, railM);
    part(0.3, 0.09, 0.72, darkM);
    const gem = outlined(gemGeo, lightM, ink, 1.2);
    p.add(gem);
    p.position.set(x, 0, z);
    g.add(p);
    posts.push({ p, gem });
  }

  // ละอองหอม: ลอยขึ้นพลิ้วตามแนวขอบ
  const bits = Array.from({ length: 22 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, i % 3 ? lightM : railM);
    const s = (Math.random() * 2 - 1) * e;
    const [x, z] = [
      [s, -e],
      [e, s],
      [s, e],
      [-e, s],
    ][i % 4];
    b.visible = x >= x0 && x <= x1 && z >= z0 && z <= z1;
    g.add(b);
    return { b, x, z, ph: Math.random(), sp: 0.22 + Math.random() * 0.2 };
  });

  g.position.y = TOP + 0.02;
  let born = 0,
    last = 0,
    power = 0;
  return deco(
    g,
    (sec) => {
      if (!born) born = last = sec;
      const dt = Math.min(0.1, sec - last);
      last = sec;
      // โผล่ตามคลื่นทองของท่าร่าย (ถึงขอบราว 0.35 วิ)
      const grow = ease(clamp01((sec - born - 0.3) / 0.45));
      power += ((g.userData.armed ? 1 : 0) - power) * Math.min(1, dt * 4);
      const breath = 0.5 + 0.5 * Math.sin(sec * 2.4);
      tex.offset.x = sec * 0.07;
      for (const w of walls) w.scale.y = Math.max(0.001, grow * (0.4 + 0.75 * power + 0.08 * breath));
      wallM.opacity = grow * (0.5 + 0.5 * power);
      tileM.opacity = grow * (0.22 + 0.2 * power + 0.06 * breath);
      gemM.opacity = grow * (0.55 + 0.4 * power);
      for (const q of gems) {
        const wave = Math.max(0, Math.sin(sec * 3 - (q.i / (side * 4)) * Math.PI * 6)) ** 3;
        q.m.scale.setScalar(0.7 + 0.55 * wave * (0.4 + 0.6 * power));
      }
      posts.forEach((q, i) => {
        q.p.scale.setScalar(Math.max(0.001, grow));
        q.gem.position.y = 1.02 + 0.06 * Math.sin(sec * 2 + i * 1.5);
        q.gem.rotation.y = sec * (0.8 + power);
      });
      for (const q of bits) {
        const u = (sec * q.sp + q.ph) % 1;
        q.b.position.set(
          q.x + Math.sin(sec * 1.3 + q.ph * 9) * 0.14,
          0.1 + u * 1.3,
          q.z + Math.cos(sec * 1.1 + q.ph * 7) * 0.14,
        );
        q.b.rotation.set(sec * 2 + q.ph * 6, sec + q.ph * 4, 0);
        q.b.scale.setScalar(grow * (0.4 + 0.6 * power) * 0.075 * Math.sin(u * Math.PI));
      }
    },
    [tileM, gemM, railM, darkM, lightM, ink, wallM],
  );
}

const linkGeo = new THREE.TorusGeometry(0.075, 0.024, 5, 10).scale(1.35, 1, 1);
const cuffGeo = new THREE.TorusGeometry(0.29, 0.05, 6, 16).rotateX(Math.PI / 2);
const pegGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.16, 6);

/** โดน S2 ล็อกขา: ปลอกทองรัดข้อเท้า + โซ่ 4 เส้นตึงไปหาหมุดที่มุมช่อง + วงหกเหลี่ยมที่พื้น (วงเดียวกับตอนยิง) */
export function goldShackles(): Deco {
  const gold = toon(GOLD);
  const dark = toon(GOLD_DARK);
  const ink = inkMat();
  const seal = flat(GOLD, 0.5);
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.57, 6).rotateX(-Math.PI / 2), seal);
  floor.position.y = 0.03;
  const cuff = outlined(cuffGeo, gold, ink, 1.12);
  cuff.position.y = 0.17;
  g.add(floor, cuff);
  const LINKS = 4;
  const chains = [0, 1, 2, 3].map((c) => {
    const arm = new THREE.Group();
    arm.rotation.y = Math.PI / 4 + (c / 4) * TAU;
    const peg = outlined(pegGeo, dark, ink, 1.25);
    peg.position.set(0.72, 0.08, 0);
    arm.add(peg);
    const links = Array.from({ length: LINKS }, (_, i) => {
      const l = outlined(linkGeo, i % 2 ? dark : gold, ink, 1.25);
      l.rotation.x = i % 2 ? Math.PI / 2 : 0.35; // ห่วงสลับแนวตั้ง-นอนเหมือนโซ่จริง
      arm.add(l);
      return l;
    });
    g.add(arm);
    return links;
  });
  let born = -1;
  return deco(
    g,
    (sec) => {
      if (born < 0) born = sec;
      const pull = ease(clamp01((sec - born) / 0.25)); // โซ่พุ่งจากหมุดมารัด
      const tug = Math.max(0, Math.sin(sec * 1.6)) ** 10; // นาน ๆ กระตุกที เหมือนพยายามดิ้น
      cuff.scale.setScalar(2 - pull);
      cuff.position.y = 0.17 + 0.03 * tug;
      seal.opacity = 0.4 + 0.15 * Math.sin(sec * 3);
      chains.forEach((links, c) =>
        links.forEach((l, i) => {
          const u = (i + 0.5) / LINKS; // 0 = หมุด · 1 = ข้อเท้า
          const shake = tug * 0.025 * Math.sin(sec * 45 + i * 2 + c);
          l.position.set(0.7 - 0.4 * u * pull, 0.08 + 0.1 * u + shake, 0);
        }),
      );
    },
    [gold, dark, ink, seal],
  );
}
