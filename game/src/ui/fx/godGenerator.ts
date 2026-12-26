// God:Generator: ดอกบัวชมพู + มังกรเขียว (ตามม็อกอัปของเพื่อน)
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { snakeHead, snakeMats } from "./mesu";
import {
  clamp01,
  cubeGeo,
  DASH,
  deco,
  type Deco,
  ease,
  flat,
  inkMat,
  outlined,
  TAU,
  toon,
  TOP,
  X_AXIS,
} from "./shared";

export const LOTUS = "#ff8fc8";
export const LOTUS_LIGHT = "#ffd3ea";
const LOTUS_DEEP = "#e0559c";
const LEAF = "#3f9b3a";
const petalGeo = new THREE.SphereGeometry(0.5, 10, 8);

function lotusMats() {
  const outer = toon(LOTUS),
    inner = toon(LOTUS_LIGHT),
    tip = toon(LOTUS_DEEP),
    core = toon("#ffd23f"),
    leaf = toon(LEAF),
    ink = inkMat();
  return { outer, inner, tip, core, leaf, ink, all: [outer, inner, tip, core, leaf, ink] };
}

type LotusMats = ReturnType<typeof lotusMats>;

/** ดอกบัว (ขนาด ~0.6 ช่อง) บนใบบัวกลม · คืน group + ฟังก์ชันบาน (0 = ตูม, 1 = บานเต็ม) */
function lotus(m: LotusMats): { g: THREE.Group; open(t: number): void } {
  const g = new THREE.Group();
  const pad = outlined(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 18), m.leaf, m.ink, 1.08);
  g.add(pad);
  const ring = (n: number, mat: THREE.Material, len: number, y: number, off: number) =>
    Array.from({ length: n }, (_, i) => {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / n) * TAU + off;
      const petal = outlined(petalGeo, mat, m.ink, 1.12);
      petal.scale.set(0.11, len, 0.2);
      petal.position.set(0, len * 0.45, 0);
      const hinge = new THREE.Group();
      hinge.position.set(0, y, 0.05);
      hinge.add(petal);
      pivot.add(hinge);
      g.add(pivot);
      return hinge;
    });
  const outerP = ring(8, m.outer, 0.34, 0.03, 0);
  const innerP = ring(6, m.inner, 0.26, 0.05, 0.3);
  const core = outlined(new THREE.CylinderGeometry(0.07, 0.09, 0.06, 10), m.core, m.ink, 1.15);
  core.position.y = 0.1;
  g.add(core);
  const open = (t: number) => {
    // ตูม: กลีบตั้งชิดกัน · บาน: กลีบนอกกางเกือบแบน กลีบในกางครึ่งเดียว
    for (const h of outerP) h.rotation.x = 0.15 + t * 1.05;
    for (const h of innerP) h.rotation.x = 0.05 + t * 0.6;
    core.scale.setScalar(0.3 + t * 0.7);
  };
  open(1);
  return { g, open };
}

/** ดอกบัวบานบนช่อง (โผล่ → บาน → ค้าง → ร่วง) + แสงชมพูที่พื้น */
export function lotusBloom(fx: FxLayer, p: THREE.Vector3, delay: number, size = 1, hold = 0.9, burst = false): void {
  const m = lotusMats();
  const { g, open } = lotus(m);
  g.position.copy(p).setY(TOP + 0.02);
  const glowM = flat(LOTUS, 0.35);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24).rotateX(-Math.PI / 2), glowM);
  floor.position.y = -0.01;
  g.add(floor);
  const GROW = 0.35,
    FADE = 0.35;
  fx.add(
    g,
    GROW + hold + FADE,
    (_, sec) => {
      const grow = clamp01(sec / GROW);
      const fade = clamp01((sec - GROW - hold) / FADE);
      open(ease(grow));
      // เด้งตอนบาน · ตอนระเบิดพองขึ้นแล้วหาย
      const pop = grow < 1 ? 1 + Math.sin(grow * Math.PI) * 0.25 : 1;
      g.scale.setScalar(size * ease(Math.min(1, grow * 1.5)) * pop * (burst ? 1 + fade * 0.6 : 1 - fade * 0.4));
      g.rotation.y = sec * 0.6;
      glowM.opacity = 0.35 * (1 - fade);
      for (const mt of m.all) {
        mt.transparent = fade > 0;
        mt.opacity = 1 - fade;
      }
    },
    [...m.all, glowM],
    delay,
  );
  fx.glow(p.clone().setY(TOP + 0.3), 1.1 * size, 0.6, delay + GROW * 0.6);
}

/** กลีบบัวปลิว (กระจายออกแล้วค่อย ๆ ตก) */
export function petals(fx: FxLayer, at: THREE.Vector3, n: number, spread: number, dur: number, delay = 0): void {
  const mats = [toon(LOTUS), toon(LOTUS_LIGHT)];
  const g = new THREE.Group();
  g.position.copy(at);
  const ps = Array.from({ length: n }, (_, i) => {
    const mesh = new THREE.Mesh(petalGeo, mats[i % 2]);
    mesh.scale.set(0.05, 0.1, 0.03);
    g.add(mesh);
    const a = (i / n) * TAU + Math.random();
    return {
      mesh,
      v: new THREE.Vector3(Math.cos(a) * spread, 1.2 + Math.random() * 0.8, Math.sin(a) * spread),
      spin: 4 + Math.random() * 6,
    };
  });
  fx.add(
    g,
    dur,
    (t, sec) => {
      for (const q of ps) {
        // ลอยขึ้นแล้วร่วงช้า ๆ (แรงต้านอากาศ) ส่ายไปมาแบบกลีบไม้
        q.mesh.position.set(q.v.x * ease(t), q.v.y * sec - 1.6 * sec * sec * 0.5, q.v.z * ease(t));
        q.mesh.position.x += Math.sin(sec * 6 + q.spin) * 0.05;
        q.mesh.rotation.set(sec * q.spin, sec * q.spin * 0.7, 0);
      }
    },
    mats,
    delay,
  );
}

/** S1: มังกรพ่นเมล็ดโค้งไปช่องเป้า → ตกพื้น ดอกบัวบาน + กลีบปลิว */
export function ggS1(fx: FxLayer, from: Pos, to: Pos, held: Held): void {
  const a = held.at() ?? fx.host.world(from, TOP + 0.9);
  const b = fx.host.world(to, TOP + 0.08);
  held.act("attack", 0.55);
  const seedM = toon("#7a5230"),
    sprout = toon(LEAF),
    ink = inkMat();
  const seed = new THREE.Group();
  const body = outlined(cubeGeo, seedM, ink, 1.2);
  body.scale.set(0.12, 0.16, 0.12);
  const leaf = outlined(cubeGeo, sprout, ink, 1.2);
  leaf.scale.set(0.1, 0.04, 0.05);
  leaf.position.set(0.04, 0.1, 0);
  seed.add(body, leaf);
  const FLY = 0.45;
  const arc = Math.min(1.6, 0.6 + a.distanceTo(b) * 0.35);
  fx.add(
    seed,
    FLY,
    (t) => {
      seed.position.copy(a).lerp(b, t);
      seed.position.y += Math.sin(t * Math.PI) * arc;
      seed.rotation.set(t * 8, t * 5, 0);
    },
    [seedM, sprout, ink],
  );
  fx.ring(b, 0.2, 0.9, 0.4, FLY, LOTUS);
  lotusBloom(fx, b, FLY, 1.15, 0.9);
  petals(fx, b.clone().setY(TOP + 0.3), 10, 0.5, 1.3, FLY + 0.25);
}

/** S2: มังกรที่พันตัวเธอพุ่งออกไป เลื้อยนำหน้าตามทางพุ่ง ทิ้งกลีบบัวไว้ตามทาง แล้วกลับมาพันตัวเหมือนเดิม */
export function ggS2(fx: FxLayer, from: Pos, land: Pos, held: Held): void {
  const start = held.at() ?? fx.host.world(from, TOP + 1);
  const a = fx.host.world(from, TOP + 0.55);
  const b = fx.host.world(land, TOP + 0.55);
  const len = a.distanceTo(b);
  const dir = b.clone().sub(a).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const m = snakeMats(false);
  const horn = toon("#ffd23f"),
    mane = toon(LOTUS);
  const g = new THREE.Group();
  const GAP = 0.2;
  const N = Math.round(12 + len * 4);
  const segs = Array.from({ length: N }, (_, i) => {
    const sg = outlined(cubeGeo, i % 3 === 1 ? m.dark : m.body, m.ink, 1.18);
    // ครีบหลังชมพูทุก 2 ข้อ
    if (i % 2 === 0) {
      const fin = outlined(cubeGeo, mane, m.ink, 1.25);
      fin.scale.set(0.5, 0.7, 0.25);
      fin.position.y = 0.6;
      sg.add(fin);
    }
    g.add(sg);
    return { sg, s: 0.42 * (1 - (i / N) * 0.6) };
  });
  const head = snakeHead(m, 3.0);
  for (const sx of [-1, 1]) {
    const h = outlined(cubeGeo, horn, m.ink, 1.2);
    h.scale.set(0.05, 0.16, 0.05);
    h.position.set(-0.04, 0.1, sx * 0.05);
    h.rotation.z = 0.6;
    head.g.add(h);
  }
  g.add(head.g);
  const RUN = DASH.time * 1.4,
    HOLD = 0.3,
    CURL = 0.35;
  held.use(0, RUN + HOLD + CURL - 0.08);
  const LEAD = 1.2;
  const total = len + LEAD;
  const at = (d: number, sec: number, taper: number) => {
    const p = a
      .clone()
      .addScaledVector(dir, d)
      .addScaledVector(side, Math.sin(d * 3.2 - sec * 10) * 0.28 * taper)
      .add(new THREE.Vector3(0, Math.sin(d * 2.4 - sec * 8) * 0.18 * taper, 0));
    // ต้นทาง: ออกจากหัวมังกรที่อยู่เหนือไหล่ แล้วโฉบลงมา
    return p.lerp(start, (1 - clamp01(d / 0.9)) ** 2);
  };
  fx.add(
    g,
    RUN + HOLD + CURL,
    (_, sec) => {
      const dh = total * clamp01(sec / RUN) + Math.max(0, sec - RUN) * 0.8;
      const fade = clamp01((sec - RUN - HOLD) / CURL); // ม้วนกลับไปหาตัวเธอ
      const home = fade > 0 ? (held.at() ?? b) : b;
      for (let i = 0; i < N; i++) {
        const d = dh - (i + 1) * GAP;
        const q = segs[i];
        q.sg.visible = d > -0.1;
        q.sg.position.copy(at(d, sec, i / N + 0.4)).lerp(home, ease(fade));
        q.sg.scale.setScalar(q.s * (1 - fade * 0.7));
        q.sg.rotation.y = Math.atan2(-dir.z, dir.x);
      }
      const hp = at(dh, sec, 0.3);
      const look = at(dh + 0.05, sec, 0.3)
        .sub(at(dh - 0.05, sec, 0.3))
        .normalize();
      head.g.position
        .copy(hp)
        .setY(hp.y + 0.1)
        .lerp(home, ease(fade));
      head.g.quaternion.setFromUnitVectors(X_AXIS, look);
      head.g.scale.setScalar(3.0 - 1.6 * fade);
      head.jaw(sec < RUN ? 0.6 + 0.4 * Math.sin(sec * 24) : Math.max(0, 1 - (sec - RUN) * 4));
    },
    [...m.all, horn, mane],
  );
  // กลีบบัวร่วงตามทาง + ดอกบัวเล็ก ๆ โผล่ตามช่องที่พุ่งผ่าน (เมล็ดรอบ ๆ โตเร็วขึ้น)
  const steps = Math.max(1, Math.round(len));
  for (let i = 0; i <= steps; i++) {
    const p = a
      .clone()
      .lerp(b, i / steps)
      .setY(TOP + 0.3);
    petals(fx, p, 5, 0.35, 1.1, (i / steps) * RUN);
    if (i > 0) lotusBloom(fx, p.clone(), (i / steps) * RUN, 0.6, 0.4);
  }
  fx.ring(b.clone().setY(TOP), 0.3, 1.4, 0.45, RUN, LEAF);
  fx.dust(b.clone().setY(TOP), 8, 0.6, 0.5, RUN, [LEAF, LOTUS, "#8a7a5a"]);
}

/** Ult: ดอกบัวยักษ์ที่จุดกลาง + ทุกเมล็ด/ดอกไม้ในพื้นที่บานแล้วระเบิดเป็นกลีบ */
export function ggUlt(fx: FxLayer, center: Pos, sites: Pos[], held: Held): void {
  held.act("cast", 0.9);
  const c = fx.host.world(center, TOP);
  fx.ring(c, 0.5, 3.6, 0.7, 0, LOTUS);
  lotusBloom(fx, c.clone(), 0, 2.2, 0.6, true);
  petals(fx, c.clone().setY(TOP + 0.5), 24, 1.6, 1.6, 0.5);
  sites.forEach((p, i) => {
    const w = fx.host.world(p, TOP);
    const d = 0.15 + i * 0.08;
    lotusBloom(fx, w, d, 1.1, 0.35, true);
    fx.glow(w.clone().setY(TOP + 0.4), 1.6, 0.5, d + 0.6);
    petals(fx, w.clone().setY(TOP + 0.4), 12, 0.8, 1.2, d + 0.6);
  });
  setTimeout(() => fx.host.shake(0.08), 700);
}

/** เมล็ดของ God:Generator ที่อยู่บนกระดาน: ดอกบัวตูมบนใบบัว โตขึ้นตามรอบที่เหลือ (grow 0 = เพิ่งปลูก → 1 = ใกล้บาน) */
export function lotusBudDeco(grow: number): Deco {
  const m = lotusMats();
  const g = new THREE.Group();
  const { g: flower, open } = lotus(m);
  open(0.05 + grow * 0.3);
  flower.scale.setScalar(0.75 + grow * 0.45);
  g.add(flower);
  g.position.y = TOP + 0.02;
  return deco(
    g,
    (sec) => {
      flower.rotation.y = sec * 0.2;
      flower.position.y = Math.sin(sec * 1.8) * 0.015;
    },
    m.all,
  );
}

let pickModel: THREE.Group | undefined;
/** ป้าย "วางเมล็ดช่องนี้ได้": ดอกบัวตูมลอยเหนือช่อง (ใช้โมเดลเดียวซ้ำทุกช่อง) */
export function lotusPick(): THREE.Group {
  if (!pickModel) {
    const { g, open } = lotus(lotusMats());
    open(0.12);
    g.children[0].visible = false; // ไม่เอาใบบัว จะได้ไม่เหมือนอันที่วางไปแล้ว
    g.scale.setScalar(0.85);
    pickModel = new THREE.Group();
    pickModel.add(g);
  }
  return pickModel.clone();
}

/** ดอกไม้ของ God:Generator ที่อยู่บนกระดาน: ดอกบัวบาน ส่ายช้า ๆ + แสงชมพูที่พื้น (ขนาดตามรัศมีพื้นที่) */
export function lotusDeco(radius: number): Deco {
  const m = lotusMats();
  const g = new THREE.Group();
  const { g: flower } = lotus(m);
  flower.scale.setScalar(1.3);
  g.add(flower);
  const glowM = flat(LOTUS, 0.22);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.6 + radius * 0.5, 32).rotateX(-Math.PI / 2), glowM);
  floor.position.y = 0.01;
  g.add(floor);
  g.position.y = TOP + 0.02;
  return deco(
    g,
    (sec) => {
      flower.rotation.y = sec * 0.25;
      flower.position.y = Math.sin(sec * 1.6) * 0.02;
      glowM.opacity = 0.18 + Math.sin(sec * 2) * 0.06;
    },
    [...m.all, glowM],
  );
}
