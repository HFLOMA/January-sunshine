// เอฟเฟกต์สกิลบนกระดาน 3D
// สไตล์: ทรงการ์ตูนขอบดำ (เข้ากับ voxel) + วิ่งตามช่องกระดาน (เห็นระยะสกิลชัด) + แสงเรืองนิดหน่อยเฉพาะจุดเด่น
// ทั้งหมดเป็นภาพอย่างเดียว ไม่ยุ่งกับกฎ · ยาวไม่เกินราว 1 วิ จะได้ไม่ถ่วงตาเดิน
import * as THREE from "three";
import type { Pos } from "../core/types";
import { isWalkable } from "../data/map";

export interface FxHost {
  scene: THREE.Scene;
  world(p: Pos, h?: number): THREE.Vector3;
  shake(power: number): void;
}

const TOP = 0.5;
const CHEST = TOP + 0.55;
const GOLD = "#ffc533";
const GOLD_LIGHT = "#fff1a8";
const GOLD_DARK = "#c98a00";
const INK = "#2b1d0e";

/** เวลากระโดดของ S1 ปังโกะ (กระดานใช้ค่าเดียวกันตอนขยับตัว) */
export const PANGKO_JUMP = { time: 0.5, height: 1.5 };

interface Item {
  t0: number;
  /** วินาที */
  dur: number;
  obj: THREE.Object3D;
  /** t = 0..1 · sec = วินาทีตั้งแต่เริ่ม */
  tick(t: number, sec: number): void;
  mats: THREE.Material[];
}

// ---------- ของที่ใช้ร่วมกัน (สร้างครั้งเดียว) ----------

let glowTex: THREE.CanvasTexture | null = null;
function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,240,1)");
  r.addColorStop(0.25, "rgba(255,214,90,0.8)");
  r.addColorStop(1, "rgba(255,180,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

let crackTex: THREE.CanvasTexture | null = null;
/** รอยพื้นแตก: เส้นหยัก ๆ แตกออกจากกลาง (สุ่มคงที่ หน้าตาเหมือนเดิมทุกครั้ง) */
function crackTexture(): THREE.CanvasTexture {
  if (crackTex) return crackTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = "#4a3016";
  g.lineCap = "round";
  g.lineJoin = "round";
  const crack = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 5; i++) {
      ang += (rnd() - 0.5) * 0.9;
      x += Math.cos(ang) * len / 5;
      y += Math.sin(ang) * len / 5;
      g.lineTo(x, y);
      if (depth > 0 && rnd() < 0.35) crack(x, y, ang + (rnd() < 0.5 ? 0.8 : -0.8), len * 0.45, w * 0.6, depth - 1);
    }
    g.stroke();
  };
  for (let i = 0; i < 9; i++) crack(128, 128, (i / 9) * Math.PI * 2 + rnd() * 0.4, 70 + rnd() * 40, 7, 2);
  g.fillStyle = "#4a3016";
  g.beginPath();
  g.arc(128, 128, 14, 0, Math.PI * 2);
  g.fill();
  crackTex = new THREE.CanvasTexture(c);
  return crackTex;
}

const coinGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12);
const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
const tileGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
const linkGeo = new THREE.TorusGeometry(0.065, 0.022, 4, 8);

function starGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.045 : 0.11;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).center();
}
const STAR = starGeo();

const toon = (color: string, opacity = 1) =>
  new THREE.MeshToonMaterial({ color, transparent: opacity < 1, opacity });
const flat = (color: string, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
const inkMat = (opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, transparent: opacity < 1, opacity });

/** ใส่ขอบดำแบบการ์ตูน (เปลือกกลับด้านที่ใหญ่กว่านิดหน่อย) */
function outlined(geo: THREE.BufferGeometry, mat: THREE.Material, ink: THREE.Material, grow = 1.25): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, mat);
  const edge = new THREE.Mesh(geo, ink);
  edge.scale.setScalar(grow);
  g.add(edge, body);
  return g;
}

function glowSprite(): { sprite: THREE.Sprite; mat: THREE.SpriteMaterial } {
  const mat = new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 8;
  return { sprite, mat };
}

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

// ======================================================================

export class FxLayer {
  private items: Item[] = [];

  constructor(private host: FxHost) {}

  get busy(): boolean {
    return this.items.length > 0;
  }

  update(now: number): void {
    this.items = this.items.filter((it) => {
      const sec = (now - it.t0) / 1000;
      if (sec >= it.dur) {
        this.host.scene.remove(it.obj);
        it.mats.forEach((m) => m.dispose());
        return false;
      }
      it.obj.visible = sec >= 0;
      if (sec >= 0) it.tick(sec / it.dur, sec);
      return true;
    });
  }

  private add(obj: THREE.Object3D, dur: number, tick: Item["tick"], mats: THREE.Material[] = [], delay = 0): void {
    obj.visible = false;
    this.host.scene.add(obj);
    this.items.push({ t0: performance.now() + delay * 1000, dur, obj, tick, mats });
  }

  // ---------- ชิ้นส่วนที่ใช้ซ้ำ ----------

  /** แสงวาบ */
  private glow(at: THREE.Vector3, size: number, dur: number, delay = 0): void {
    const { sprite, mat } = glowSprite();
    sprite.position.copy(at);
    this.add(sprite, dur, (t) => {
      sprite.scale.setScalar(size * ease(Math.min(1, t * 2.5)));
      mat.opacity = 1 - t;
    }, [mat], delay);
  }

  /** วงคลื่นแบนบนพื้น ขยายออก */
  private ring(at: THREE.Vector3, from: number, to: number, dur: number, delay = 0): void {
    const mat = flat(GOLD, 0.9);
    const ink = flat(INK, 0.6);
    const g = new THREE.Group();
    const geo = new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2);
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.04, 32).rotateX(-Math.PI / 2), ink);
    g.add(edge, new THREE.Mesh(geo, mat));
    g.position.copy(at);
    g.position.y = TOP + 0.04;
    this.add(g, dur, (t) => {
      g.scale.setScalar(from + (to - from) * ease(t));
      mat.opacity = 0.9 * (1 - t);
      ink.opacity = 0.6 * (1 - t);
    }, [mat, ink], delay);
  }

  /** เหรียญกระเด็นออกรอบจุด มีแรงโน้มถ่วง เด้งพื้น 1 ครั้ง */
  private coinBurst(at: THREE.Vector3, n: number, delay = 0): void {
    const mat = toon(GOLD);
    const ink = inkMat();
    const g = new THREE.Group();
    const coins = Array.from({ length: n }, (_, i) => {
      const c = outlined(coinGeo, mat, ink, 1.22);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 1.4 + Math.random() * 1.2;
      const st = { c, p: at.clone().setY(TOP + 0.15), v: new THREE.Vector3(Math.cos(a) * sp, 2.6 + Math.random() * 1.2, Math.sin(a) * sp), spin: 8 + Math.random() * 8, bounced: false };
      g.add(c);
      return st;
    });
    let last = 0;
    this.add(g, 1.0, (t, sec) => {
      const dt = sec - last;
      last = sec;
      for (const s of coins) {
        s.v.y -= 9 * dt;
        s.p.addScaledVector(s.v, dt);
        if (s.p.y < TOP + 0.03) {
          s.p.y = TOP + 0.03;
          if (!s.bounced) { s.v.y *= -0.35; s.bounced = true; } else s.v.y = 0;
          s.v.x *= 0.6; s.v.z *= 0.6;
        }
        s.c.position.copy(s.p);
        s.c.rotation.x += s.spin * dt;
        s.c.rotation.z += s.spin * 0.5 * dt;
        s.c.scale.setScalar(t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      }
    }, [mat, ink], delay);
  }

  /** ก้อนสี่เหลี่ยมเล็ก ๆ ลอยขึ้นหมุนวน (ฝุ่นทอง) */
  private dust(center: THREE.Vector3, n: number, spread: number, dur: number, delay = 0): void {
    const mats = [toon(GOLD), toon(GOLD_LIGHT), toon(GOLD_DARK)];
    const g = new THREE.Group();
    const bits = Array.from({ length: n }, (_, i) => {
      const m = new THREE.Mesh(cubeGeo, mats[i % 3]);
      const s = 0.05 + Math.random() * 0.07;
      m.scale.setScalar(s);
      g.add(m);
      return { m, s, a: Math.random() * Math.PI * 2, r: Math.random() * 0.5, rise: 0.8 + Math.random() * 0.9, out: spread * (0.6 + Math.random() * 0.6) };
    });
    g.position.copy(center).setY(TOP);
    this.add(g, dur, (t, sec) => {
      for (const b of bits) {
        const a = b.a + sec * 2.6;
        const r = b.r + b.out * ease(t);
        b.m.position.set(Math.cos(a) * r, 0.1 + b.rise * t, Math.sin(a) * r);
        b.m.rotation.set(sec * 4, sec * 3, 0);
        b.m.scale.setScalar(b.s * (t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1));
      }
    }, mats, delay);
  }

  // ======================================================================
  // ปังโกะ
  // ======================================================================

  /** S1 deluxe: เหรียญบินตามทางกระโดด → ลงพื้น: พื้น 3×3 แตก เหรียญกระจาย จอสั่น */
  pangkoS1(from: Pos, land: Pos): void {
    const a = this.host.world(from, TOP + 0.3);
    const b = this.host.world(land, TOP + 0.3);
    const T = PANGKO_JUMP.time;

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
    this.add(trail, T + 0.35, (_, sec) => {
      for (const k of coins) {
        const u = clamp01((sec - k.lag) / T);
        k.c.visible = sec > k.lag * 0.5 && u < 1;
        k.c.position.lerpVectors(a, b, u);
        k.c.position.y += PANGKO_JUMP.height * 4 * u * (1 - u);
        k.c.position.addScaledVector(side, k.off * Math.sin(u * Math.PI));
        k.c.rotation.set(sec * 14, 0, sec * 6);
      }
    }, [mat, ink]);

    // ลงพื้น
    const hit = this.host.world(land, TOP);
    // รอยแตกเฉพาะช่องที่เดินได้ใน 3×3 (ไม่ลามไปบนน้ำ) · แต่ละช่องใช้ส่วนของรูปรอยแตกตรงตำแหน่งนั้น
    const cmat = new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, opacity: 0 });
    const crack = new THREE.Group();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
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
    this.add(crack, 1.3, (t) => {
      cmat.opacity = t < 0.6 ? 0.85 : 0.85 * (1 - (t - 0.6) / 0.4);
    }, [cmat], T);
    this.coinBurst(hit, 12, T);
    this.ring(hit, 0.3, 1.6, 0.4, T);
    this.glow(hit.clone().setY(TOP + 0.3), 2.2, 0.3, T);
    setTimeout(() => this.host.shake(0.12), T * 1000);
  }

  /** S2 dominant: แท่งแสงทองพุ่งไปชนเป้า + วงล็อคหดเข้ารัดเป้า (โซ่ค้างอยู่จากสถานะ rooted) · เป้าเป็นตัวเอง = เสาแสงบัฟ */
  pangkoS2(from: Pos, target: Pos): void {
    const self = from.x === target.x && from.y === target.y;
    if (self) { this.goldPillar(from); return; }
    const a = this.host.world(from, CHEST);
    const b = this.host.world(target, CHEST);
    const len = a.distanceTo(b);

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
    g.position.copy(a);
    g.lookAt(b);
    this.add(g, 0.7, (t, sec) => {
      g.scale.z = len * ease(clamp01(sec / 0.15));
      const thin = t < 0.55 ? 1 + 0.25 * Math.sin(sec * 40) : 1 - (t - 0.55) / 0.45;
      g.scale.x = g.scale.y = Math.max(0.001, thin);
    }, [coreM, outM, inkM]);

    // วงล็อคหดเข้าหาเป้า
    const lockM = flat(GOLD, 0.95);
    const lockInk = flat(INK, 0.7);
    const lock = new THREE.Group();
    lock.add(
      new THREE.Mesh(new THREE.RingGeometry(0.88, 1.06, 6).rotateX(-Math.PI / 2), lockInk),
      new THREE.Mesh(new THREE.RingGeometry(0.92, 1.02, 6).rotateX(-Math.PI / 2), lockM),
    );
    lock.position.copy(this.host.world(target, TOP + 0.06));
    this.add(lock, 0.75, (t) => {
      const k = ease(clamp01(t / 0.5));
      lock.scale.setScalar(1.3 - 0.85 * k);
      lock.rotation.y = k * Math.PI;
      const fade = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1;
      lockM.opacity = 0.95 * fade;
      lockInk.opacity = 0.7 * fade;
    }, [lockM, lockInk], 0.1);
    this.glow(b, 1.4, 0.35, 0.12);
    setTimeout(() => this.host.shake(0.05), 120);
  }

  /** เสาแสงทองขึ้นจากเท้า (ใช้ S2 แบบบัฟตัวเอง) */
  private goldPillar(at: Pos): void {
    const p = this.host.world(at, TOP);
    const m = flat(GOLD, 0.55);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1, 8, 1, true).translate(0, 0.5, 0), m);
    pillar.position.copy(p);
    this.add(pillar, 0.7, (t) => {
      pillar.scale.set(1 - 0.3 * t, 2.2 * ease(Math.min(1, t * 3)), 1 - 0.3 * t);
      m.opacity = 0.55 * (1 - t);
    }, [m]);
    this.ring(p, 0.3, 0.9, 0.45);
    this.dust(p, 10, 0.2, 0.8);
  }

  /** Ult complete aromatic: คลื่นทองวิ่งออกทีละวงจนสุด 7×7 · กรอบสี่เหลี่ยมขยาย · ฝุ่นทองหมุน · จอสั่น */
  pangkoUlt(center: Pos, tiles: Pos[]): void {
    const c = this.host.world(center, TOP);
    const STEP = 0.1;
    // ช่องเด้งเป็นสีทองตามระยะ (ทีละวง)
    for (const p of tiles) {
      const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
      const m = flat(d % 2 ? GOLD : GOLD_LIGHT, 0);
      const q = new THREE.Mesh(tileGeo, m);
      const base = this.host.world(p, TOP + 0.03);
      q.position.copy(base);
      this.add(q, 0.65, (t) => {
        q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
        q.position.y = base.y + 0.12 * Math.sin(Math.min(1, t * 2) * Math.PI);
        m.opacity = 0.75 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      }, [m], d * STEP);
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
    this.add(frame, 0.6, (_, sec) => {
      const h = 0.5 + 3 * ease(clamp01(sec / edgeT));
      bars.forEach((m, i) => {
        const side = i >> 1;
        const w = i % 2 ? 0.09 : 0.15;
        const horiz = side % 2 === 0;
        m.scale.set(horiz ? h * 2 + w : w, w, horiz ? w : h * 2 + w);
        m.position.set(horiz ? 0 : (side === 1 ? h : -h), 0, horiz ? (side === 0 ? -h : h) : 0);
      });
      const fade = sec > edgeT ? 1 - (sec - edgeT) / (0.6 - edgeT) : 1;
      fM.opacity = fade;
      fInk.opacity = 0.8 * fade;
    }, [fM, fInk]);
    this.glow(c.clone().setY(TOP + 0.5), 3.5, 0.4);
    this.dust(c, 36, 2.6, 1.1);
    this.host.shake(0.18);
  }
}

// ======================================================================
// ของที่ค้างอยู่บนตัวตามสถานะ (ติดไปกับตัวละคร ขยับตามตัว)
// ======================================================================

export type Deco = THREE.Group & { userData: { tick(sec: number): void; dispose(): void } };

function deco(g: THREE.Group, tick: (sec: number) => void, mats: THREE.Material[]): Deco {
  g.userData.tick = tick;
  g.userData.dispose = () => mats.forEach((m) => m.dispose());
  return g as Deco;
}

/** stun: ดาวการ์ตูนหมุนเหนือหัว */
export function stunStars(head: number): Deco {
  const mat = toon("#ffd60a");
  const ink = inkMat();
  const g = new THREE.Group();
  const stars = [0, 1, 2].map(() => {
    const s = outlined(STAR, mat, ink, 1.3);
    s.scale.setScalar(1.5);
    g.add(s);
    return s;
  });
  g.position.y = head;
  return deco(g, (sec) => {
    stars.forEach((s, i) => {
      const a = sec * 2.4 + (i / 3) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.3, Math.sin(sec * 5 + i) * 0.03, Math.sin(a) * 0.26);
      s.rotation.set(0, -a, sec * 3);
    });
  }, [mat, ink]);
}

/** rooted: วงโซ่ทองรอบเท้า */
export function rootChains(): Deco {
  const mat = toon(GOLD);
  const ink = inkMat();
  const g = new THREE.Group();
  const N = 12;
  for (let i = 0; i < N; i++) {
    const l = outlined(linkGeo, mat, ink, 1.25);
    const a = (i / N) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
    l.rotation.set(0, -a + Math.PI / 2, i % 2 ? Math.PI / 2 : 0);
    g.add(l);
  }
  g.position.y = 0.14;
  return deco(g, (sec) => {
    g.rotation.y = sec * 0.7;
    g.position.y = 0.14 + Math.sin(sec * 3) * 0.02;
  }, [mat, ink]);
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
  return deco(g, (sec) => {
    const pulse = 0.5 + 0.5 * Math.sin(sec * 4);
    ring.scale.setScalar(1 + 0.08 * pulse);
    ringM.opacity = 0.45 + 0.35 * pulse;
    for (const b of bits) {
      const u = (sec * 0.6 + b.ph) % 1;
      b.m.position.set(Math.cos(b.a + sec) * 0.36, 0.05 + u * 1.1, Math.sin(b.a + sec) * 0.36);
      b.m.scale.setScalar(0.07 * (1 - u));
      b.m.rotation.set(sec * 3, sec * 2, 0);
    }
  }, [ringM, bitM]);
}
