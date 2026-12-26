// ฮิอิโระ: กางเกงใน
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held, Prop } from "./held";
import type { FxLayer } from "./layer";
import { BIG_JUMP, CHEST, deco, type Deco, ease, flat, inkMat, outlined, TAU, tileGeo, toon, TOP } from "./shared";

const PINK = "#ff8fc0";
const PINK_LIGHT = "#ffd1e6";
const PANTY_COLORS = ["#ffb3cf", "#a8d8ff", "#fff1a8", "#c4efc0", "#dcc3ff", "#ffffff"];

function pantyShape(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.16, 0.09);
  s.lineTo(0.16, 0.09);
  s.lineTo(0.15, 0.01);
  s.quadraticCurveTo(0.05, -0.01, 0.035, -0.1); // รูขาขวา
  s.lineTo(-0.035, -0.1);
  s.quadraticCurveTo(-0.05, -0.01, -0.15, 0.01); // รูขาซ้าย
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false });
  g.center();
  return g;
}

const PANTY = pantyShape();
const bandGeo = new THREE.BoxGeometry(0.33, 0.035, 0.045);

/** กางเกงในการ์ตูน 1 ตัว: ตัวสี + ขอบเอวขาว + ขอบดำ */
function panty(mat: THREE.Material, band: THREE.Material, ink: THREE.Material): THREE.Group {
  const g = outlined(PANTY, mat, ink, 1.18);
  const b = new THREE.Mesh(bandGeo, band);
  b.position.y = 0.075;
  g.add(b);
  return g;
}

function pantyMats(): { mats: THREE.Material[]; band: THREE.Material; ink: THREE.Material; all: THREE.Material[] } {
  const mats = PANTY_COLORS.map((c) => toon(c));
  const band = toon("#ffffff");
  const ink = inkMat();
  return { mats, band, ink, all: [...mats, band, ink] };
}

/** กางเกงในพุ่งออกรอบจุด หมุนติ้ว แล้วหดหาย */
export function pantyBurst(
  fx: FxLayer,
  at: THREE.Vector3,
  n: number,
  dist: number,
  dur: number,
  delay = 0,
  rise = 0.8,
): void {
  const { mats, band, ink, all } = pantyMats();
  const g = new THREE.Group();
  g.position.copy(at);
  const ps = Array.from({ length: n }, (_, i) => {
    const p = panty(mats[i % mats.length], band, ink);
    g.add(p);
    return {
      p,
      a: (i / n) * TAU + Math.random() * 0.5,
      d: dist * (0.7 + Math.random() * 0.5),
      spin: (Math.random() - 0.5) * 14,
      up: rise * (0.6 + Math.random() * 0.6),
    };
  });
  fx.add(
    g,
    dur,
    (t) => {
      const e = ease(t);
      for (const s of ps) {
        s.p.position.set(Math.cos(s.a) * s.d * e, s.up * Math.sin(t * Math.PI), Math.sin(s.a) * s.d * e);
        // หันหน้าขึ้นหากล้องเสมอ (เอนไปข้างหลัง) แค่ส่าย/หมุนในระนาบ จะได้ไม่เห็นเป็นเส้นบาง ๆ
        s.p.rotation.set(-0.9 + Math.sin(t * 8 + s.a) * 0.25, 0, s.a + t * s.spin * 0.4);
        s.p.scale.setScalar(1.9 * Math.min(1, t * 6) * (t > 0.7 ? (1 - t) / 0.3 : 1));
      }
    },
    all,
    delay,
  );
}

/** ช่องในพื้นที่เด้งเป็นสีชมพูทีละวงจากกลาง */
export function tileWave(fx: FxLayer, center: Pos, tiles: Pos[], dur: number, delay = 0): void {
  for (const p of tiles) {
    const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
    const m = flat(d % 2 ? PINK : PINK_LIGHT, 0);
    const q = new THREE.Mesh(tileGeo, m);
    const base = fx.host.world(p, TOP + 0.03);
    q.position.copy(base);
    fx.add(
      q,
      dur,
      (t) => {
        q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
        q.position.y = base.y + 0.1 * Math.sin(Math.min(1, t * 2) * Math.PI);
        m.opacity = 0.7 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      },
      [m],
      delay + d * 0.08,
    );
  }
}

/** S1 ฮิอิโระ (โหมดมืออาชีพ): วงชมพู + กางเกงในเด้งขึ้นรอบตัว */
export function hiiroS1(fx: FxLayer, from: Pos): void {
  const c = fx.host.world(from, TOP);
  fx.ring(c, 0.3, 1.0, 0.45, 0, PINK);
  pantyBurst(fx, c.clone().setY(CHEST), 6, 0.7, 0.75, 0, 0.9);
}

/** S2 ฮิอิโระ: ควันตอนกระโดด → ลงกลางพายุ: ควัน + ช่อง 5×5 เด้ง + กางเกงในกระจาย + จอสั่น */
export function hiiroS2(fx: FxLayer, from: Pos, land: Pos, tiles: Pos[]): void {
  const J = BIG_JUMP.time;
  const l = fx.host.world(land, TOP);
  fx.smoke(fx.host.world(from, TOP), 5);
  fx.smoke(l, 8, J);
  tileWave(fx, land, tiles, 0.55, J);
  fx.ring(l, 0.3, 2.6, 0.5, J, PINK);
  pantyBurst(fx, l.clone().setY(TOP + 0.4), 10, 2.2, 0.8, J, 1);
  setTimeout(() => fx.host.shake(0.1), J * 1000);
}

/** Ult ฮิอิโระ: ช่อง 5×5 เด้ง + กางเกงในระเบิดออกหมุนขึ้น (ตัวพายุที่ค้างอยู่คือ stormDeco) */
export function hiiroUlt(fx: FxLayer, center: Pos, tiles: Pos[], held: Held): void {
  const c = fx.host.world(center, TOP);
  // ขว้างสองตัวในมือไปกลางวง แล้วระเบิดเป็นพายุ
  const T = 0.24;
  held.act("cast", 0.5);
  for (const i of [0, 1]) pantyThrow(fx, held, i, c.clone().setY(TOP + 0.5), c.clone().setY(TOP + 0.5), T, 0);
  tileWave(fx, center, tiles, 0.6, T);
  fx.ring(c, 0.4, 2.8, 0.6, T, PINK);
  pantyBurst(fx, c.clone().setY(TOP + 0.5), 12, 2.3, 1.0, T, 1.5);
  fx.glow(c.clone().setY(TOP + 0.6), 2.5, 0.35, T);
  setTimeout(() => fx.host.shake(0.1), T * 1000);
}

/** สีของสองตัวที่ถืออยู่ในมือ (ซ้ายจอขาว ขวาจอดำ) */
const HAND_COLORS = ["#ffffff", "#2a2a2e"];

/** กางเกงในในมือข้างที่ i ปลิวหมุนไปหาเป้า (ตีปกติฮิอิโระ) · chest = จุดเริ่มสำรอง */
export function pantyThrow(
  fx: FxLayer,
  held: Held,
  i: number,
  chest: THREE.Vector3,
  to: THREE.Vector3,
  dur: number,
  delay = 0,
): void {
  const from = held.at(i) ?? chest;
  held.use(i, dur + 0.2, delay);
  const cloth = toon(HAND_COLORS[i % 2]);
  const band = toon(i % 2 ? "#4a4a50" : "#eeeeee");
  const ink = inkMat();
  const all = [cloth, band, ink];
  const p = panty(cloth, band, ink);
  p.scale.setScalar(1.7);
  const g = new THREE.Group();
  g.add(p);
  const lift = Math.min(0.8, from.distanceTo(to) * 0.18);
  fx.add(
    g,
    dur,
    (t) => {
      g.position.lerpVectors(from, to, t);
      g.position.y += Math.sin(t * Math.PI) * lift;
      p.rotation.set(-0.9, 0, t * 14); // หน้าหันขึ้นหากล้อง หมุนติ้วเหมือนจานร่อน
    },
    all,
    delay,
  );
}

/** ขยับพายุกางเกงใน (หลัง Ult ฮิอิโระ): วงชมพูที่จุดใหม่ */
export function stormMove(fx: FxLayer, to: Pos): void {
  const c = fx.host.world(to, TOP);
  fx.ring(c, 0.3, 2.2, 0.45, 0, PINK);
  pantyBurst(fx, c.clone().setY(TOP + 0.4), 5, 1.2, 0.6, 0, 0.8);
}

/** บัฟ S1 ฮิอิโระ: กางเกงใน 2 ตัวในมือลอยขึ้นมาวนรอบตัว */
export function pantyOrbit(h: number): Deco {
  const mats = HAND_COLORS.map((c) => toon(c));
  const band = toon("#dddddd");
  const ink = inkMat();
  const g = new THREE.Group();
  const ps = [0, 1].map((i) => {
    const p = panty(mats[i], band, ink);
    p.scale.setScalar(1.3);
    g.add(p);
    return p;
  });
  g.position.y = h - 0.1;
  g.userData.props = ps.map((p): Prop => ({ parts: [p], tip: p }));
  return deco(
    g,
    (sec) => {
      ps.forEach((p, i) => {
        const a = sec * 1.8 + i * Math.PI;
        p.position.set(Math.cos(a) * 0.45, Math.sin(sec * 3 + i * 2) * 0.06, Math.sin(a) * 0.4);
        p.rotation.set(-0.7, 0, Math.sin(sec * 4 + i) * 0.35);
      });
    },
    [...mats, band, ink],
  );
}

/** พายุกางเกงในที่ค้างบนกระดาน (Ult ฮิอิโระ 3 เทิร์น): ลมหมุนโปร่ง ๆ ทรงกรวย + กางเกงในวนขึ้นเป็นเกลียว */
export function stormDeco(): Deco {
  const g = new THREE.Group();
  const windM = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const floorM = flat(PINK, 0.18);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32).rotateX(-Math.PI / 2), floorM);
  floor.position.y = 0.05;
  g.add(floor);
  // ชั้นลมหมุน: ส่วนโค้งเปิด (ไม่ใช่วงเต็ม) จะได้เห็นว่ามันหมุน
  const layers = Array.from({ length: 6 }, (_, i) => {
    const r = 0.3 + i * 0.22;
    const l = new THREE.Group();
    for (const off of [0, Math.PI]) {
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(r * 0.8, r, 24, 1, off, Math.PI * 0.9).rotateX(-Math.PI / 2),
        windM,
      );
      l.add(arc);
    }
    l.position.y = 0.15 + i * 0.36;
    g.add(l);
    return l;
  });
  const { mats, band, ink, all } = pantyMats();
  const ps = Array.from({ length: 9 }, (_, i) => {
    const p = panty(mats[i % mats.length], band, ink);
    g.add(p);
    return { p, ph: i / 9 };
  });
  g.position.y = TOP;
  return deco(
    g,
    (sec) => {
      layers.forEach((l, i) => {
        l.rotation.y = sec * (4 - i * 0.4);
        l.position.x = Math.sin(sec * 1.5 + i * 0.6) * 0.05 * i;
      });
      for (const q of ps) {
        const u = (sec * 0.22 + q.ph) % 1;
        const a = sec * 2.6 + q.ph * TAU;
        const r = 0.35 + u * 1.05;
        q.p.position.set(Math.cos(a) * r, 0.15 + u * 1.7, Math.sin(a) * r);
        q.p.rotation.set(-0.8 + Math.sin(sec * 3 + q.ph * 9) * 0.3, 0, a + Math.sin(sec * 2 + q.ph * 5) * 0.4);
        q.p.scale.setScalar(1.6 * Math.min(1, u * 6, (1 - u) * 6));
      }
      floorM.opacity = 0.14 + 0.06 * Math.sin(sec * 3);
    },
    [windM, floorM, ...all],
  );
}
