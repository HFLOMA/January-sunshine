// เมซู: งู voxel และการกลายเป็นหิน
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held, Prop } from "./held";
import type { FxLayer } from "./layer";
import {
  CHEST,
  clamp01,
  cubeGeo,
  DASH,
  deco,
  type Deco,
  ease,
  inkMat,
  outlined,
  TAU,
  toon,
  TOP,
  X_AXIS,
} from "./shared";

export const SNAKE = "#3f9b3a";
const SNAKE_DARK = "#2d6e29";
const SNAKE_LIGHT = "#9be36a";
const SNAKE_BELLY = "#c8e88a";
const SNAKE_RED = "#e63946";

export function snakeMats(red: boolean) {
  const body = toon(SNAKE),
    dark = toon(SNAKE_DARK),
    belly = toon(SNAKE_BELLY);
  const eye = toon(red ? SNAKE_RED : "#111111"),
    tongue = toon("#ff6f91"),
    ink = inkMat();
  return { body, dark, belly, eye, tongue, ink, all: [body, dark, belly, eye, tongue, ink] };
}

type SnakeMats = ReturnType<typeof snakeMats>;

/** หัวงูหันไปทาง +x · jaw(0..1) = อ้าปาก */
export function snakeHead(m: SnakeMats, s = 1): { g: THREE.Group; jaw(open: number): void } {
  const g = new THREE.Group();
  const upper = new THREE.Group();
  const lower = new THREE.Group();
  const top = outlined(cubeGeo, m.dark, m.ink, 1.12);
  top.scale.set(0.24, 0.09, 0.17);
  top.position.set(0.11, 0.045, 0);
  upper.add(top);
  for (const z of [-0.055, 0.055]) {
    const e = new THREE.Mesh(cubeGeo, m.eye);
    e.scale.set(0.045, 0.045, 0.035);
    e.position.set(0.07, 0.1, z);
    upper.add(e);
  }
  const bot = outlined(cubeGeo, m.belly, m.ink, 1.15);
  bot.scale.set(0.21, 0.05, 0.14);
  bot.position.set(0.1, -0.025, 0);
  lower.add(bot);
  const tg = new THREE.Mesh(cubeGeo, m.tongue);
  tg.scale.set(0.1, 0.015, 0.03);
  tg.position.set(0.25, -0.005, 0);
  lower.add(tg);
  g.add(upper, lower);
  g.scale.setScalar(s);
  return {
    g,
    jaw(open) {
      upper.rotation.z = open * 0.55;
      lower.rotation.z = -open * 0.4;
    },
  };
}

/** กลายเป็นหิน (พาสซีฟเมซู): ฝุ่นหินเทา ๆ ฟุ้งรอบตัว + เศษหินร่วง */
export function petrify(fx: FxLayer, at: Pos, breaking = false): void {
  const c = fx.host.world(at, TOP + 0.4);
  const m = toon(breaking ? "#b9b3a6" : "#8f897d");
  const ink = inkMat();
  const g = new THREE.Group();
  g.position.copy(c);
  const n = breaking ? 12 : 9;
  const bits = Array.from({ length: n }, (_, i) => {
    const b = outlined(cubeGeo, m, ink, 1.25);
    const a = (i / n) * TAU + Math.random() * 0.5;
    g.add(b);
    return {
      b,
      a,
      up: breaking ? 1.6 + Math.random() : 0.6 + Math.random() * 0.4,
      r: breaking ? 0.9 : 0.45,
      s: 0.08 + Math.random() * 0.06,
    };
  });
  fx.add(
    g,
    breaking ? 0.6 : 0.5,
    (t) => {
      for (const q of bits) {
        // โค้งขึ้นแล้วตกตามแรงโน้มถ่วง
        const y = q.up * t - 2.6 * t * t;
        q.b.position.set(Math.cos(q.a) * q.r * ease(t), y, Math.sin(q.a) * q.r * ease(t));
        q.b.scale.setScalar(q.s * (1 - t * 0.6));
        q.b.rotation.set(t * 5, q.a, t * 3);
      }
    },
    [m, ink],
  );
  fx.ring(fx.host.world(at, TOP), 0.3, breaking ? 1.2 : 0.9, 0.4, 0, breaking ? "#d8d2c2" : "#8f897d");
  if (breaking) fx.host.shake(0.04);
}

/** S1: งูบนหัวพุ่งออกไปตามทางพุ่ง ลากเมซูตามไป งับทุกตัวที่ผ่าน แล้วหดกลับเข้าหัว · red = ตาแดง (ติด Ult) */
export function mesuS1(fx: FxLayer, from: Pos, land: Pos, hits: Pos[], red: boolean, held: Held): void {
  const a = fx.host.world(from, TOP + 0.4);
  const b = fx.host.world(land, TOP + 0.4);
  const len = a.distanceTo(b);
  const dir = b.clone().sub(a).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const RUN = DASH.time;
  const LEAD = 0.9; // หัวงูเลื้อยเลยจุดลงไปอีกนิด
  const OUT = RUN * 0.75; // หัวงูไปถึงก่อนตัวเมซู
  const HOLD = 0.16;
  const BACK = 0.26;
  const total = len + LEAD;
  const end = RUN + HOLD + BACK;
  for (let i = 0; i < 3; i++) held.use(i, end);
  const root = () => held.at(1) ?? a.clone().setY(TOP + 1.2);

  const m = snakeMats(red);
  const g = new THREE.Group();
  const N = Math.round(12 + len * 4);
  const segs = Array.from({ length: N }, (_, i) => {
    const sg = outlined(cubeGeo, i % 3 === 1 ? m.dark : m.body, m.ink, 1.2);
    g.add(sg);
    return sg;
  });
  const head = snakeHead(m, 2.2);
  g.add(head.g);
  fx.add(
    g,
    end,
    (_, sec) => {
      const r = root();
      const back = ease(clamp01((sec - RUN - HOLD) / BACK));
      const front = a
        .clone()
        .addScaledVector(dir, total * ease(clamp01(sec / OUT)))
        .lerp(r, back);
      // ลำตัว: จากหัวเมซูโค้งลงมาระดับอก แล้วเลื้อยไปถึงหัวงู
      const body = (u: number) => {
        const p = r.clone().lerp(front, u);
        p.y = front.y + (r.y - front.y) * (1 - Math.min(1, u * 2.2)) ** 2;
        return p.addScaledVector(side, Math.sin(u * 9 - sec * 14) * 0.15 * Math.sin(u * Math.PI));
      };
      segs.forEach((sg, i) => {
        const u = i / N;
        sg.position.copy(body(u));
        sg.scale.setScalar((0.1 + 0.18 * Math.min(1, u * 3)) * (1 - 0.6 * back));
        sg.rotation.y = Math.atan2(-dir.z, dir.x);
      });
      head.g.position.copy(front);
      head.g.quaternion.setFromUnitVectors(X_AXIS, front.clone().sub(body(0.93)).normalize());
      head.g.scale.setScalar(2.2 - 1.6 * back);
      head.jaw(sec < RUN ? 0.5 + 0.5 * Math.sin(sec * 30) : 0.1);
    },
    m.all,
  );
  // งับตัวที่โดน: ประกายตอนหัวงูผ่าน
  for (const h of hits) {
    const p = fx.host.world(h, CHEST);
    const d = clamp01(p.clone().sub(a).dot(dir) / total);
    fx.hitSpark(p, red ? SNAKE_RED : SNAKE, d * OUT, true);
  }
  if (hits.length) setTimeout(() => fx.host.shake(0.05), OUT * 500);
  fx.ring(fx.host.world(land, TOP), 0.3, 1.2, 0.4, RUN, red ? SNAKE_RED : SNAKE_LIGHT);
}

/** S2: งู 3 ตัวบนหัวยืดเป็นสายโค้งไปงับเป้า แล้วหดกลับเข้าที่เดิม */
export function mesuS2(fx: FxLayer, from: Pos, to: Pos, red: boolean, held: Held): void {
  const a = fx.host.world(from, TOP + 1.25);
  const b = fx.host.world(to, CHEST);
  const m = snakeMats(red);
  const g = new THREE.Group();
  const flatDir = b.clone().sub(a).setY(0).normalize();
  const side = new THREE.Vector3(-flatDir.z, 0, flatDir.x);
  const dist = a.distanceTo(b);
  // งูตัวไหนอยู่ฝั่งไหน ก็พุ่งไปฝั่งนั้น (ไม่ไขว้กัน)
  const roots = [0, 1, 2]
    .map((id) => ({ id, p: held.at(id) ?? a.clone().addScaledVector(side, (id - 1) * 0.15) }))
    .sort((p, q) => p.p.dot(side) - q.p.dot(side));
  const snakes = [-1, 0, 1].map((k, order) => {
    const { id, p: start } = roots[order];
    const ctrl = a
      .clone()
      .lerp(b, 0.45)
      .addScaledVector(side, k * 1.0)
      .add(new THREE.Vector3(0, k === 0 ? 1.2 : 0.8, 0));
    const tip = b
      .clone()
      .addScaledVector(side, k * 0.2)
      .addScaledVector(flatDir, -0.15)
      .add(new THREE.Vector3(0, k === 0 ? 0.15 : -0.05, 0));
    const curve = new THREE.QuadraticBezierCurve3(start, ctrl, tip);
    const n = Math.round(10 + dist * 4);
    const segs = Array.from({ length: n }, (_, i) => {
      const sg = outlined(cubeGeo, i % 3 === 1 ? m.dark : m.body, m.ink, 1.2);
      sg.scale.setScalar(0.09 + 0.07 * Math.min(1, (i / n) * 3)); // โคนเล็กเท่างูบนหัว
      g.add(sg);
      return sg;
    });
    const head = snakeHead(m, 1.25);
    g.add(head.g);
    return { id, curve, segs, head, ph: k * 1.7 };
  });
  const EXT = 0.28,
    HOLD = 0.32,
    RET = 0.25;
  for (const q of snakes) held.use(q.id, EXT + HOLD + RET);
  fx.add(
    g,
    EXT + HOLD + RET,
    (_, sec) => {
      const reach = sec < EXT ? ease(sec / EXT) : sec < EXT + HOLD ? 1 : 1 - ease((sec - EXT - HOLD) / RET);
      for (const s of snakes) {
        const n = s.segs.length;
        s.curve.v0.copy(held.at(s.id) ?? s.curve.v0); // โคนงูติดหัวตลอด แม้หัวขยับ
        s.segs.forEach((sg, i) => {
          const u = (i / n) * reach;
          sg.visible = reach > 0.03;
          sg.position.copy(s.curve.getPoint(u));
          sg.position.y += Math.sin(u * 9 - sec * 12 + s.ph) * 0.04 * u;
          sg.rotation.y = i * 0.7 + sec;
        });
        const tu = Math.max(0.02, reach);
        s.head.g.visible = reach > 0.03;
        s.head.g.position.copy(s.curve.getPoint(tu));
        s.head.g.quaternion.setFromUnitVectors(X_AXIS, s.curve.getTangent(tu));
        // อ้าปากตอนพุ่ง → งับตอนถึง → ขย้ำค้าง
        s.head.jaw(sec < EXT ? 1 : sec < EXT + 0.07 ? 1 - (sec - EXT) / 0.07 : 0.12 + 0.12 * Math.sin(sec * 30 + s.ph));
      }
    },
    m.all,
  );
  fx.hitSpark(b, red ? SNAKE_RED : SNAKE, EXT + 0.03, true);
  fx.glow(b, 1.1, 0.3, EXT);
  setTimeout(() => fx.host.shake(0.05), (EXT + 0.03) * 1000);
}

/** Ult: ประกายเขียวระเบิดรอบตัว (งูบนหัวที่ค้างอยู่ = hairSnakes) */
export function mesuUlt(fx: FxLayer, from: Pos): void {
  const c = fx.host.world(from, TOP);
  fx.ring(c, 0.3, 2.0, 0.55, 0, SNAKE_LIGHT);
  fx.dust(c, 22, 1.0, 1.1, 0, [SNAKE, SNAKE_LIGHT, "#e8ffb0"]);
  fx.glow(c.clone().setY(TOP + 1.2), 1.8, 0.4);
  fx.host.shake(0.07);
}

/** ตีปกติ: งูบนหัวตัวที่ i พุ่งไปงับ แล้วหดกลับ · red = ติด Ult */
export function snakeBite(
  fx: FxLayer,
  held: Held,
  i: number,
  chest: THREE.Vector3,
  to: THREE.Vector3,
  dur: number,
  delay: number,
  red: boolean,
): void {
  const from = held.at(i) ?? chest.clone();
  const m = snakeMats(red);
  const g = new THREE.Group();
  const head = snakeHead(m, 1.5);
  g.add(head.g);
  const segs = Array.from({ length: 10 }, (_, j) => {
    const sg = outlined(cubeGeo, j % 2 ? m.dark : m.body, m.ink, 1.2);
    sg.scale.setScalar(0.15 - j * 0.006);
    g.add(sg);
    return sg;
  });
  head.g.quaternion.setFromUnitVectors(X_AXIS, to.clone().sub(from).normalize());
  const BACK = 0.18;
  held.use(i, dur + BACK, delay);
  fx.add(
    g,
    dur + BACK,
    (_, sec) => {
      const reach = sec < dur ? ease(sec / dur) : 1 - ease((sec - dur) / BACK);
      from.copy(held.at(i) ?? from); // ตัวเมซูพุ่งเข้าไปด้วย โคนงูตามหัว
      head.g.position.copy(from).lerp(to, reach);
      head.g.position.y += Math.sin(reach * Math.PI) * 0.25;
      segs.forEach((sg, j) => {
        const k = reach * (1 - (j + 1) / 11);
        sg.position.copy(from).lerp(to, k);
        sg.position.y += Math.sin(k * Math.PI) * 0.25 + Math.sin(k * 10 - sec * 20) * 0.04;
      });
      head.jaw(sec < dur * 0.85 ? 1 : 0);
    },
    m.all,
    delay,
  );
}

/** เป้าที่โดน S2 เมซู (2 เทิร์น ตายในเวลา = รีเซ็ต S1): ตางูลอยเหนือหัว กะพริบ */
export function snakeEye(h: number): Deco {
  const iris = toon("#c6f03c");
  const pupil = toon("#111111");
  const ink = inkMat();
  const g = new THREE.Group();
  const eye = new THREE.Group();
  const a = outlined(cubeGeo, iris, ink, 1.18);
  a.scale.set(0.34, 0.14, 0.05);
  const b = outlined(cubeGeo, iris, ink, 1.18);
  b.scale.set(0.18, 0.24, 0.05);
  const p = new THREE.Mesh(cubeGeo, pupil);
  p.scale.set(0.05, 0.2, 0.07);
  eye.add(a, b, p);
  g.add(eye);
  g.position.y = h + 0.3;
  return deco(
    g,
    (sec) => {
      eye.position.y = Math.sin(sec * 2.5) * 0.03;
      const blink = sec % 2.6 < 0.12;
      eye.scale.set(1, blink ? 0.15 : 1, 1);
      p.position.x = Math.sin(sec * 0.9) * 0.05;
    },
    [iris, pupil, ink],
  );
}

/** บัฟ Ult เมซู: งูบนหัวเดิม 5 ตัวโตเป็นงูตาแดง (ตัวเล็กของโมเดลซ่อนไว้) ส่ายไปมา + ประกายเขียว */
export function hairSnakes(h: number): Deco {
  const m = snakeMats(true);
  const spark = toon("#d9ff8a");
  const g = new THREE.Group();
  const bases: [number, number][] = [
    [-0.17, -0.05],
    [0, -0.14],
    [0.17, -0.05],
    [-0.09, 0.1],
    [0.09, 0.1],
  ];
  const snakes = bases.map(([x, z], i) => {
    const out = new THREE.Vector3(x, 0, z).normalize();
    const one = new THREE.Group(); // งู 1 ตัว: ซ่อนทั้งตัวตอนมันพุ่งออกไป
    const root = new THREE.Object3D();
    root.position.set(x, 0.05, z);
    one.add(root);
    g.add(one);
    const segs = Array.from({ length: 5 }, (_, j) => {
      const sg = outlined(cubeGeo, j % 2 ? m.dark : m.body, m.ink, 1.2);
      sg.scale.setScalar(0.1 - j * 0.008);
      one.add(sg);
      return sg;
    });
    const head = snakeHead(m, 0.85);
    one.add(head.g);
    return { one, root, x, z, out, segs, head, ph: i * 1.3, tall: 0.5 + (i % 3) * 0.08 };
  });
  const sparks = Array.from({ length: 6 }, (_, i) => {
    const sp = new THREE.Mesh(cubeGeo, spark);
    g.add(sp);
    return { sp, a: (i / 6) * TAU, ph: i * 0.37 };
  });
  g.position.y = h - 0.2;
  g.userData.props = snakes.map((s): Prop => ({ parts: [s.one], tip: s.root }));
  let t0 = -1;
  const pos = (s: (typeof snakes)[number], k: number, sec: number) => {
    const sway = Math.sin(sec * 2.6 + s.ph) * 0.06 * k;
    return new THREE.Vector3(
      s.x + s.out.x * (0.22 * k * k) + sway * s.out.z,
      s.tall * k,
      s.z + s.out.z * (0.22 * k * k) - sway * s.out.x,
    );
  };
  return deco(
    g,
    (sec) => {
      if (t0 < 0) t0 = sec;
      const grow = Math.min(1, (sec - t0) / 0.5);
      g.scale.setScalar(ease(grow));
      for (const s of snakes) {
        s.segs.forEach((sg, j) => sg.position.copy(pos(s, (j / 5) * 0.95, sec)));
        const tip = pos(s, 1, sec);
        s.head.g.position.copy(tip);
        s.head.g.quaternion.setFromUnitVectors(
          X_AXIS,
          tip
            .clone()
            .sub(pos(s, 0.9, sec))
            .add(new THREE.Vector3(s.out.x * 0.1, 0, s.out.z * 0.1))
            .normalize(),
        );
        s.head.jaw(Math.max(0, Math.sin(sec * 3 + s.ph * 2)) * 0.8);
      }
      for (const q of sparks) {
        const u = (sec * 0.5 + q.ph) % 1;
        q.sp.position.set(Math.cos(q.a + sec) * 0.45, -0.6 + u * 1.2, Math.sin(q.a + sec) * 0.45);
        q.sp.scale.setScalar(0.06 * Math.sin(u * Math.PI));
        q.sp.rotation.set(sec * 3, sec * 2, 0);
      }
    },
    [...m.all, spark],
  );
}
