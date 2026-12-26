// ชั้นเอฟเฟกต์บนกระดาน: เก็บของที่กำลังเล่นอยู่ + ชิ้นส่วนที่หลายตัวใช้ซ้ำ (วงแสง ฝุ่น ควัน ประกาย กระสุน)
// สไตล์: ทรงการ์ตูนขอบดำ (เข้ากับ voxel) + วิ่งตามช่องกระดาน (เห็นระยะสกิลชัด) + แสงเรืองนิดหน่อยเฉพาะจุดเด่น
// ทั้งหมดเป็นภาพอย่างเดียว ไม่ยุ่งกับกฎ · ยาวไม่เกินราว 1 วิ จะได้ไม่ถ่วงตาเดิน
// เอฟเฟกต์ของแต่ละตัวละครอยู่ไฟล์ของตัวเอง เป็นฟังก์ชันที่รับ FxLayer ตัวนี้
import * as THREE from "three";
import type { Pos } from "../../core/types";
import {
  clamp01,
  cubeGeo,
  ease,
  flat,
  glowSprite,
  GOLD,
  GOLD_DARK,
  GOLD_LIGHT,
  HEAL,
  INK,
  inkMat,
  outlined,
  plusSign,
  TAU,
  tileGeo,
  toon,
  TOP,
} from "./shared";
import { whiteGlow } from "./textures";

export interface FxHost {
  scene: THREE.Scene;
  world(p: Pos, h?: number): THREE.Vector3;
  shake(power: number): void;
  /** ทิศที่หน้าตัวละครหันไป (บนพื้น) */
  facing?(): THREE.Vector3;
}

interface Item {
  t0: number;
  /** วินาที */
  dur: number;
  obj: THREE.Object3D;
  /** t = 0..1 · sec = วินาทีตั้งแต่เริ่ม */
  tick(t: number, sec: number): void;
  mats: THREE.Material[];
}

export class FxLayer {
  private items: Item[] = [];

  constructor(readonly host: FxHost) {}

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

  add(obj: THREE.Object3D, dur: number, tick: Item["tick"], mats: THREE.Material[] = [], delay = 0): void {
    obj.visible = false;
    this.host.scene.add(obj);
    this.items.push({ t0: performance.now() + delay * 1000, dur, obj, tick, mats });
  }

  // ---------- ชิ้นส่วนที่ใช้ซ้ำ ----------

  /** แสงวาบ */
  glow(at: THREE.Vector3, size: number, dur: number, delay = 0, tint?: string): void {
    const { sprite, mat } = glowSprite();
    if (tint) {
      mat.map = whiteGlow();
      mat.color.set(tint);
    }
    sprite.position.copy(at);
    this.add(
      sprite,
      dur,
      (t) => {
        sprite.scale.setScalar(size * ease(Math.min(1, t * 2.5)));
        mat.opacity = 1 - t;
      },
      [mat],
      delay,
    );
  }

  /** วงคลื่นแบนบนพื้น ขยายออก */
  ring(at: THREE.Vector3, from: number, to: number, dur: number, delay = 0, color = GOLD): void {
    const mat = flat(color, 0.9);
    const ink = flat(INK, 0.6);
    const g = new THREE.Group();
    const geo = new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2);
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.04, 32).rotateX(-Math.PI / 2), ink);
    g.add(edge, new THREE.Mesh(geo, mat));
    g.position.copy(at);
    g.position.y = TOP + 0.04;
    this.add(
      g,
      dur,
      (t) => {
        g.scale.setScalar(from + (to - from) * ease(t));
        mat.opacity = 0.9 * (1 - t);
        ink.opacity = 0.6 * (1 - t);
      },
      [mat, ink],
      delay,
    );
  }

  /** ก้อนสี่เหลี่ยมเล็ก ๆ ลอยขึ้นหมุนวน (ฝุ่นทอง) */
  dust(
    center: THREE.Vector3,
    n: number,
    spread: number,
    dur: number,
    delay = 0,
    colors = [GOLD, GOLD_LIGHT, GOLD_DARK],
  ): void {
    const mats = colors.map((c) => toon(c));
    const g = new THREE.Group();
    const bits = Array.from({ length: n }, (_, i) => {
      const m = new THREE.Mesh(cubeGeo, mats[i % mats.length]);
      const s = 0.05 + Math.random() * 0.07;
      m.scale.setScalar(s);
      g.add(m);
      return {
        m,
        s,
        a: Math.random() * Math.PI * 2,
        r: Math.random() * 0.5,
        rise: 0.8 + Math.random() * 0.9,
        out: spread * (0.6 + Math.random() * 0.6),
      };
    });
    g.position.copy(center).setY(TOP);
    this.add(
      g,
      dur,
      (t, sec) => {
        for (const b of bits) {
          const a = b.a + sec * 2.6;
          const r = b.r + b.out * ease(t);
          b.m.position.set(Math.cos(a) * r, 0.1 + b.rise * t, Math.sin(a) * r);
          b.m.rotation.set(sec * 4, sec * 3, 0);
          b.m.scale.setScalar(b.s * (t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1));
        }
      },
      mats,
      delay,
    );
  }

  /** ควันจาง ๆ เตี้ย ๆ (ไม่บังตัวละคร) */
  smoke(at: THREE.Vector3, n: number, delay = 0): void {
    const m = toon("#6c5a7e", 0.75);
    const g = new THREE.Group();
    g.position.copy(at).setY(TOP + 0.1);
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const puffs = Array.from({ length: n }, (_, i) => {
      const p = new THREE.Mesh(geo, m);
      g.add(p);
      return { p, a: (i / n) * TAU + Math.random(), r: 0.35 + Math.random() * 0.3, s: 0.16 + Math.random() * 0.1 };
    });
    this.add(
      g,
      0.6,
      (t) => {
        const e = ease(t);
        for (const q of puffs) {
          q.p.position.set(Math.cos(q.a) * q.r * e, 0.25 * e, Math.sin(q.a) * q.r * e);
          q.p.scale.setScalar(q.s * (0.5 + e));
          q.p.rotation.set(t * 2, q.a, 0);
        }
        m.opacity = 0.75 * (1 - t);
      },
      [m],
      delay,
    );
  }

  // ---------- ตีปกติ ----------

  /** ประกายตอนโดน: แฉกเล็ก ๆ ขาว+สีตัวละคร กระเด็นออก + แสงวาบ */
  hitSpark(at: THREE.Vector3, color: string, delay = 0, big = false): void {
    const mats = [toon("#ffffff"), toon(color)];
    const ink = inkMat();
    const g = new THREE.Group();
    g.position.copy(at);
    const n = big ? 8 : 6;
    const bits = Array.from({ length: n }, (_, i) => {
      const b = outlined(cubeGeo, mats[i % 2], ink, 1.3);
      const a = (i / n) * TAU + Math.random() * 0.4;
      const up = (Math.random() - 0.3) * 0.8;
      g.add(b);
      return { b, v: new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize() };
    });
    this.add(
      g,
      0.32,
      (t) => {
        const e = ease(t);
        for (const q of bits) {
          q.b.position.copy(q.v).multiplyScalar(0.6 * e * (big ? 1.3 : 1));
          q.b.scale.setScalar(0.13 * (1 - t) + 0.02);
          q.b.rotation.set(t * 6, t * 4, 0);
        }
      },
      [...mats, ink],
      delay,
    );
    this.glow(at, big ? 1.4 : 0.9, 0.2, delay);
  }

  /** รอยฟันโค้ง (ระยะประชิด): เสี้ยววงขาวขอบสีตัวละคร กวาดผ่านเป้า */
  slash(at: THREE.Vector3, dir: THREE.Vector3, color: string, delay = 0, flip = false): void {
    const core = flat("#ffffff", 1);
    const edge = flat(color, 0.9);
    // วาดทับตัวละครเสมอ (ไม่งั้นโดนตัวเป้าบังจนมองไม่เห็น)
    core.depthTest = false;
    edge.depthTest = false;
    const g = new THREE.Group();
    const arc = (r0: number, r1: number, m: THREE.Material, order: number) => {
      // วางเกือบแบนขนานพื้น (กล้องมองจากบน เห็นได้ทุกทิศที่ฟัน) · มุม 0 ของวง = แกน +x
      const mesh = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 20, 1, -1.0, 2.0).rotateX(-Math.PI / 2), m);
      mesh.renderOrder = order;
      g.add(mesh);
      return mesh;
    };
    arc(0.38, 0.6, edge, 9);
    arc(0.43, 0.54, core, 10);
    // ให้กลางเสี้ยววงหันไปทางคนตี แล้วกวาดผ่าน · เอียงนิดให้ดูเป็นวงฟันเฉียง
    const face = Math.atan2(dir.z, -dir.x);
    const tilt = new THREE.Group();
    tilt.rotation.x = flip ? 0.35 : -0.35;
    tilt.add(g);
    const root = new THREE.Group();
    root.position.copy(at);
    root.add(tilt);
    this.add(
      root,
      0.22,
      (t) => {
        g.rotation.y = face + (flip ? -1 : 1) * (0.9 - 1.8 * ease(t));
        g.scale.setScalar(0.8 + 0.5 * ease(t));
        core.opacity = 1 - t;
        edge.opacity = 0.9 * (1 - t);
      },
      [core, edge],
      delay,
    );
  }

  /** กระสุน (ระยะไกล): ก้อนเรืองแสงสีตัวละครวิ่งโค้งนิด ๆ ไปหาเป้า */
  bolt(from: THREE.Vector3, to: THREE.Vector3, color: string, dur: number, delay = 0): void {
    const m = toon(color);
    const inner = toon("#ffffff");
    const ink = inkMat();
    const g = outlined(new THREE.OctahedronGeometry(0.16, 0), m, ink, 1.3);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), inner);
    g.add(core);
    const { sprite, mat } = glowSprite();
    sprite.scale.setScalar(0.9);
    g.add(sprite);
    const lift = Math.min(0.6, from.distanceTo(to) * 0.12);
    this.add(
      g,
      dur,
      (t) => {
        g.position.lerpVectors(from, to, t);
        g.position.y += Math.sin(t * Math.PI) * lift;
        g.rotation.set(t * 10, t * 14, 0);
        mat.opacity = 0.8;
      },
      [m, inner, ink, mat],
      delay,
    );
  }

  /** กากบาทฮีลเขียวลอยขึ้นรอบตัว */
  pluses(center: THREE.Vector3, n: number, dur: number, delay = 0): void {
    const m = toon(HEAL);
    const ink = inkMat();
    const g = new THREE.Group();
    const ps = Array.from({ length: n }, (_, i) => {
      const p = plusSign(m, ink);
      g.add(p);
      const a = (i / n) * TAU + Math.random() * 0.5;
      return { p, a, r: 0.35 + Math.random() * 0.2, t0: Math.random() * 0.3 };
    });
    g.position.copy(center);
    this.add(
      g,
      dur,
      (_, sec) => {
        for (const q of ps) {
          const t = clamp01((sec - q.t0) / (dur - 0.3));
          q.p.visible = sec > q.t0;
          q.p.position.set(Math.cos(q.a) * q.r, 0.3 + t * 1.2, Math.sin(q.a) * q.r);
          q.p.scale.setScalar(t < 0.2 ? t / 0.2 : 1 - Math.max(0, t - 0.7) / 0.3);
        }
      },
      [m, ink],
      delay,
    );
  }
  // ======================================================================
  // 4 ตัวใหม่: Elisia · Ariana · Harm: chainsaw · Harm: ยืดหด
  // ======================================================================

  /** ช่องในพื้นที่เด้งเป็นสีที่กำหนด ทีละวงจากกลาง (แบบ tileWave แต่เลือกสีได้) */
  tileFlash(center: Pos, tiles: Pos[], colors: [string, string], dur: number, delay = 0, peak = 0.7): void {
    for (const p of tiles) {
      const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
      const m = flat(colors[d % 2], 0);
      const q = new THREE.Mesh(tileGeo, m);
      const base = this.host.world(p, TOP + 0.03);
      q.position.copy(base);
      this.add(
        q,
        dur,
        (t) => {
          q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
          q.position.y = base.y + 0.08 * Math.sin(Math.min(1, t * 2) * Math.PI);
          m.opacity = peak * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
        },
        [m],
        delay + d * 0.06,
      );
    }
  }

  /** ผลึกน้ำแข็ง/ชิ้นส่วนแตกกระจายออกจากจุด */
  shards(at: THREE.Vector3, n: number, colors: string[], dur: number, delay = 0, power = 1): void {
    const mats = colors.map((c) => toon(c));
    const ink = inkMat();
    const g = new THREE.Group();
    g.position.copy(at);
    const geo = new THREE.OctahedronGeometry(1, 0);
    const bits = Array.from({ length: n }, (_, i) => {
      const b = outlined(geo, mats[i % mats.length], ink, 1.25);
      const a = (i / n) * TAU + Math.random() * 0.5;
      g.add(b);
      return {
        b,
        v: new THREE.Vector3(Math.cos(a), 0.6 + Math.random() * 0.8, Math.sin(a)),
        s: 0.06 + Math.random() * 0.05,
      };
    });
    this.add(
      g,
      dur,
      (t) => {
        const e = ease(t);
        for (const q of bits) {
          q.b.position.set(q.v.x * e * power, q.v.y * Math.sin(t * Math.PI) * 0.6 * power, q.v.z * e * power);
          q.b.scale.set(q.s, q.s * 1.8, q.s).multiplyScalar(1 - t * 0.8);
          q.b.rotation.set(t * 5, t * 3, 0);
        }
      },
      [...mats, ink],
      delay,
    );
  }
}
