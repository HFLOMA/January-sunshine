// เอฟเฟกต์สกิลบนกระดาน 3D
// สไตล์: ทรงการ์ตูนขอบดำ (เข้ากับ voxel) + วิ่งตามช่องกระดาน (เห็นระยะสกิลชัด) + แสงเรืองนิดหน่อยเฉพาะจุดเด่น
// ทั้งหมดเป็นภาพอย่างเดียว ไม่ยุ่งกับกฎ · ยาวไม่เกินราว 1 วิ จะได้ไม่ถ่วงตาเดิน
import * as THREE from "three";
import { bluePose, blueRocket, pangkoArmor } from "./voxelModels";
import type { Pos } from "../core/types";
import { MAP_HEIGHT, MAP_WIDTH, isWalkable } from "../data/map";

export interface FxHost {
  scene: THREE.Scene;
  world(p: Pos, h?: number): THREE.Vector3;
  shake(power: number): void;
  /** ทิศที่หน้าตัวละครหันไป (บนพื้น) */
  facing?(): THREE.Vector3;
}

const TOP = 0.5;
const CHEST = TOP + 0.55;
const GOLD = "#ffc533";
const GOLD_LIGHT = "#fff1a8";
const GOLD_DARK = "#c98a00";
const INK = "#2b1d0e";

/** เวลากระโดดของ S1 ปังโกะ (กระดานใช้ค่าเดียวกันตอนขยับตัว) */
export const PANGKO_JUMP = { time: 0.5, height: 1.5 };
/** S1 เมซู: พุ่งตรง ๆ เตี้ย ๆ (ไม่กระโดด) */
export const MESU_DASH = { time: 0.32, height: 0.06 };
/** เส้นข่วนแหลมหัวท้าย: ปลายบนอยู่ที่ 0 ยืดลงล่าง 1 หน่วย */
const BLADE = new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [0.5, -0.4], [0, -1], [-0.5, -0.4]].map(([x, y]) => new THREE.Vector2(x, y))));
/** Titan Kay: เวลาแส้หมุนครบรอบ */
export const KAY_WHIP = 0.42;
/** S2 Bluescape: ขี่จรวด */
export const BLUE_ROCKET = { time: 0.95, height: 2.1 };
const X_AXIS = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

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
const blueBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2);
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

let glowWhite: THREE.CanvasTexture | null = null;
/** แสงนวลสีขาว (เอาไปย้อมสีเองได้) */
function whiteGlow(): THREE.CanvasTexture {
  if (glowWhite) return glowWhite;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,0.6)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return (glowWhite = new THREE.CanvasTexture(c));
}

function glowSprite(): { sprite: THREE.Sprite; mat: THREE.SpriteMaterial } {
  const mat = new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 8;
  return { sprite, mat };
}

// ---------- กางเกงใน (ฮิอิโระ) ----------
const PINK = "#ff8fc0";
const PINK_LIGHT = "#ffd1e6";
const PANTY_COLORS = ["#ffb3cf", "#a8d8ff", "#fff1a8", "#c4efc0", "#dcc3ff", "#ffffff"];
const TAU = Math.PI * 2;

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

// ---------- เมซู: งู voxel ----------
const SNAKE = "#3f9b3a";
const SNAKE_DARK = "#2d6e29";
const SNAKE_LIGHT = "#9be36a";
const SNAKE_BELLY = "#c8e88a";
const SNAKE_RED = "#e63946";

function snakeMats(red: boolean) {
  const body = toon(SNAKE), dark = toon(SNAKE_DARK), belly = toon(SNAKE_BELLY);
  const eye = toon(red ? SNAKE_RED : "#111111"), tongue = toon("#ff6f91"), ink = inkMat();
  return { body, dark, belly, eye, tongue, ink, all: [body, dark, belly, eye, tongue, ink] };
}
type SnakeMats = ReturnType<typeof snakeMats>;

/** หัวงูหันไปทาง +x · jaw(0..1) = อ้าปาก */
function snakeHead(m: SnakeMats, s = 1): { g: THREE.Group; jaw(open: number): void } {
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
  return { g, jaw(open) { upper.rotation.z = open * 0.55; lower.rotation.z = -open * 0.4; } };
}

// ---------- เยลโลว์สเคป: แก้วเบียร์ ----------
const BEER = "#f2a93b";
const FOAM = "#fffdf2";
const HEAL = "#5ee07a";

function mugMats() {
  const beer = toon(BEER), foam = toon(FOAM), glass = toon("#f7d48a"), ink = inkMat();
  return { beer, foam, glass, ink, all: [beer, foam, glass, ink] };
}

/** แก้วเบียร์ (ก้นแก้วที่ 0, ตั้งขึ้นแกน +y) */
function beerMug(m: ReturnType<typeof mugMats>): THREE.Group {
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

function plusSign(m: THREE.Material, ink: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const h = outlined(cubeGeo, m, ink, 1.2);
  h.scale.set(0.2, 0.07, 0.07);
  const v = outlined(cubeGeo, m, ink, 1.2);
  v.scale.set(0.07, 0.2, 0.07);
  g.add(h, v);
  return g;
}

// ---------- God:Generator: ดอกบัวชมพู + มังกรเขียว (ตามม็อกอัปของเพื่อน) ----------
const LOTUS = "#ff8fc8";
const LOTUS_LIGHT = "#ffd3ea";
const LOTUS_DEEP = "#e0559c";
const LEAF = "#3f9b3a";
const petalGeo = new THREE.SphereGeometry(0.5, 10, 8);

function lotusMats() {
  const outer = toon(LOTUS), inner = toon(LOTUS_LIGHT), tip = toon(LOTUS_DEEP), core = toon("#ffd23f"), leaf = toon(LEAF), ink = inkMat();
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

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));


// ---------- 4 ตัวใหม่ ----------

const ICE = "#7cc8f2";
const ICE_LIGHT = "#d4f0ff";
const CURSE = "#8e5cc4";
const CURSE_LIGHT = "#d6b8f5";
const SAW = "#e2483d";
const STRETCH = "#f2a65a";
const BLUE = "#3a8fd9";
/** แบบตีปกติ: ไกล = กระสุน · ใกล้ = ฟัน (ตามตัวละคร) */
export type HitStyle = "bolt" | "panty" | "bite" | "ice" | "claw" | "petal" | "beer" | "coin" | "saw" | "heavy" | "stretch" | "whip" | "firewhip";
/** สีบัฟ ult Harm ยืดหด: เร็ว / แรง / ฮีล / เจาะเกราะ */
export const LING_COLORS: Record<string, string> = { lingSpd: "#4cc9f0", lingAtk: "#e63946", lingHeal: HEAL, lingPen: "#ffb703" };

function snowMats() {
  const body = toon(ICE_LIGHT);
  const core = toon(ICE);
  const ink = inkMat();
  return { body, core, ink, all: [body, core, ink] };
}
type SnowMats = ReturnType<typeof snowMats>;

/** เกล็ดหิมะ 6 แฉก แบนขนานพื้น (แขนหลัก + กิ่งรูปตัว V) */
function snowflake(m: SnowMats): THREE.Group {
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
  private glow(at: THREE.Vector3, size: number, dur: number, delay = 0, tint?: string): void {
    const { sprite, mat } = glowSprite();
    if (tint) { mat.map = whiteGlow(); mat.color.set(tint); }
    sprite.position.copy(at);
    this.add(sprite, dur, (t) => {
      sprite.scale.setScalar(size * ease(Math.min(1, t * 2.5)));
      mat.opacity = 1 - t;
    }, [mat], delay);
  }

  /** วงคลื่นแบนบนพื้น ขยายออก */
  private ring(at: THREE.Vector3, from: number, to: number, dur: number, delay = 0, color = GOLD): void {
    const mat = flat(color, 0.9);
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
  private dust(center: THREE.Vector3, n: number, spread: number, dur: number, delay = 0, colors = [GOLD, GOLD_LIGHT, GOLD_DARK]): void {
    const mats = colors.map((c) => toon(c));
    const g = new THREE.Group();
    const bits = Array.from({ length: n }, (_, i) => {
      const m = new THREE.Mesh(cubeGeo, mats[i % mats.length]);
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

  /** กางเกงในพุ่งออกรอบจุด หมุนติ้ว แล้วหดหาย */
  private pantyBurst(at: THREE.Vector3, n: number, dist: number, dur: number, delay = 0, rise = 0.8): void {
    const { mats, band, ink, all } = pantyMats();
    const g = new THREE.Group();
    g.position.copy(at);
    const ps = Array.from({ length: n }, (_, i) => {
      const p = panty(mats[i % mats.length], band, ink);
      g.add(p);
      return { p, a: (i / n) * TAU + Math.random() * 0.5, d: dist * (0.7 + Math.random() * 0.5), spin: (Math.random() - 0.5) * 14, up: rise * (0.6 + Math.random() * 0.6) };
    });
    this.add(g, dur, (t) => {
      const e = ease(t);
      for (const s of ps) {
        s.p.position.set(Math.cos(s.a) * s.d * e, s.up * Math.sin(t * Math.PI), Math.sin(s.a) * s.d * e);
        // หันหน้าขึ้นหากล้องเสมอ (เอนไปข้างหลัง) แค่ส่าย/หมุนในระนาบ จะได้ไม่เห็นเป็นเส้นบาง ๆ
        s.p.rotation.set(-0.9 + Math.sin(t * 8 + s.a) * 0.25, 0, s.a + t * s.spin * 0.4);
        s.p.scale.setScalar(1.9 * Math.min(1, t * 6) * (t > 0.7 ? (1 - t) / 0.3 : 1));
      }
    }, all, delay);
  }

  /** ควันจาง ๆ เตี้ย ๆ (ไม่บังตัวละคร) */
  private smoke(at: THREE.Vector3, n: number, delay = 0): void {
    const m = toon("#6c5a7e", 0.75);
    const g = new THREE.Group();
    g.position.copy(at).setY(TOP + 0.1);
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const puffs = Array.from({ length: n }, (_, i) => {
      const p = new THREE.Mesh(geo, m);
      g.add(p);
      return { p, a: (i / n) * TAU + Math.random(), r: 0.35 + Math.random() * 0.3, s: 0.16 + Math.random() * 0.1 };
    });
    this.add(g, 0.6, (t) => {
      const e = ease(t);
      for (const q of puffs) {
        q.p.position.set(Math.cos(q.a) * q.r * e, 0.25 * e, Math.sin(q.a) * q.r * e);
        q.p.scale.setScalar(q.s * (0.5 + e));
        q.p.rotation.set(t * 2, q.a, 0);
      }
      m.opacity = 0.75 * (1 - t);
    }, [m], delay);
  }

  /** ช่องในพื้นที่เด้งเป็นสีชมพูทีละวงจากกลาง */
  private tileWave(center: Pos, tiles: Pos[], dur: number, delay = 0): void {
    for (const p of tiles) {
      const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
      const m = flat(d % 2 ? PINK : PINK_LIGHT, 0);
      const q = new THREE.Mesh(tileGeo, m);
      const base = this.host.world(p, TOP + 0.03);
      q.position.copy(base);
      this.add(q, dur, (t) => {
        q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
        q.position.y = base.y + 0.1 * Math.sin(Math.min(1, t * 2) * Math.PI);
        m.opacity = 0.7 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      }, [m], delay + d * 0.08);
    }
  }

  /** S1 ฮิอิโระ (โหมดมืออาชีพ): วงชมพู + กางเกงในเด้งขึ้นรอบตัว */
  hiiroS1(from: Pos): void {
    const c = this.host.world(from, TOP);
    this.ring(c, 0.3, 1.0, 0.45, 0, PINK);
    this.pantyBurst(c.clone().setY(CHEST), 6, 0.7, 0.75, 0, 0.9);
  }

  /** S2 ฮิอิโระ: ควันตอนกระโดด → ลงกลางพายุ: ควัน + ช่อง 5×5 เด้ง + กางเกงในกระจาย + จอสั่น */
  hiiroS2(from: Pos, land: Pos, tiles: Pos[]): void {
    const J = PANGKO_JUMP.time;
    const l = this.host.world(land, TOP);
    this.smoke(this.host.world(from, TOP), 5);
    this.smoke(l, 8, J);
    this.tileWave(land, tiles, 0.55, J);
    this.ring(l, 0.3, 2.6, 0.5, J, PINK);
    this.pantyBurst(l.clone().setY(TOP + 0.4), 10, 2.2, 0.8, J, 1);
    setTimeout(() => this.host.shake(0.1), J * 1000);
  }

  /** Ult ฮิอิโระ: ช่อง 5×5 เด้ง + กางเกงในระเบิดออกหมุนขึ้น (ตัวพายุที่ค้างอยู่คือ stormDeco) */
  hiiroUlt(center: Pos, tiles: Pos[]): void {
    const c = this.host.world(center, TOP);
    this.tileWave(center, tiles, 0.6);
    this.ring(c, 0.4, 2.8, 0.6, 0, PINK);
    this.pantyBurst(c.clone().setY(TOP + 0.5), 12, 2.3, 1.0, 0, 1.5);
    this.glow(c.clone().setY(TOP + 0.6), 2.5, 0.35);
    this.host.shake(0.1);
  }

  // ---------- ตีปกติ ----------

  /** ประกายตอนโดน: แฉกเล็ก ๆ ขาว+สีตัวละคร กระเด็นออก + แสงวาบ */
  private hitSpark(at: THREE.Vector3, color: string, delay = 0, big = false): void {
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
    this.add(g, 0.32, (t) => {
      const e = ease(t);
      for (const q of bits) {
        q.b.position.copy(q.v).multiplyScalar(0.6 * e * (big ? 1.3 : 1));
        q.b.scale.setScalar(0.13 * (1 - t) + 0.02);
        q.b.rotation.set(t * 6, t * 4, 0);
      }
    }, [...mats, ink], delay);
    this.glow(at, big ? 1.4 : 0.9, 0.2, delay);
  }

  /** รอยฟันโค้ง (ระยะประชิด): เสี้ยววงขาวขอบสีตัวละคร กวาดผ่านเป้า */
  private slash(at: THREE.Vector3, dir: THREE.Vector3, color: string, delay = 0, flip = false): void {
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
    this.add(root, 0.22, (t) => {
      g.rotation.y = face + (flip ? -1 : 1) * (0.9 - 1.8 * ease(t));
      g.scale.setScalar(0.8 + 0.5 * ease(t));
      core.opacity = 1 - t;
      edge.opacity = 0.9 * (1 - t);
    }, [core, edge], delay);
  }

  /** กระสุน (ระยะไกล): ก้อนเรืองแสงสีตัวละครวิ่งโค้งนิด ๆ ไปหาเป้า */
  private bolt(from: THREE.Vector3, to: THREE.Vector3, color: string, dur: number, delay = 0): void {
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
    this.add(g, dur, (t) => {
      g.position.lerpVectors(from, to, t);
      g.position.y += Math.sin(t * Math.PI) * lift;
      g.rotation.set(t * 10, t * 14, 0);
      mat.opacity = 0.8;
    }, [m, inner, ink, mat], delay);
  }

  /** ตีปกติ: ประชิด = ฟัน 1 ทีต่อ hit · ไกล = ยิงกระสุน · จบด้วยประกายที่เป้า */
  /** กางเกงในปลิวหมุนไปหาเป้า (ตีปกติฮิอิโระ) */
  private pantyThrow(from: THREE.Vector3, to: THREE.Vector3, dur: number, delay = 0, i = 0): void {
    const { mats, band, ink, all } = pantyMats();
    const p = panty(mats[(i * 2 + Math.floor(Math.random() * 6)) % mats.length], band, ink);
    p.scale.setScalar(1.7);
    const g = new THREE.Group();
    g.add(p);
    const lift = Math.min(0.8, from.distanceTo(to) * 0.18);
    this.add(g, dur, (t) => {
      g.position.lerpVectors(from, to, t);
      g.position.y += Math.sin(t * Math.PI) * lift;
      p.rotation.set(-0.9, 0, t * 14); // หน้าหันขึ้นหากล้อง หมุนติ้วเหมือนจานร่อน
    }, all, delay);
  }

  basicHit(from: Pos, to: Pos, color: string, hits: number, onTower: boolean, ranged: boolean, style: HitStyle = "bolt"): number {
    const a = this.host.world(from, CHEST);
    const b = this.host.world(to, onTower ? TOP + 0.9 : CHEST);
    const dir = b.clone().sub(a).setY(0).normalize();
    const gap = 0.2;
    if (style === "bite") {
      // บัฟ Ult เมซู: หัวงูพุ่งไปงับแทนฟัน
      const t = 0.16;
      for (let i = 0; i < hits; i++) {
        this.snakeBite(a.clone().addScaledVector(dir, 0.2), b, t, i * gap);
        this.hitSpark(b, SNAKE, i * gap + t, onTower);
      }
      setTimeout(() => this.host.shake(onTower ? 0.05 : 0.03), t * 1000);
      return t;
    }
    if (style === "whip" || style === "firewhip") {
      // Titan Kay: แส้กวาดมาถึงเป้า (ตัวแส้หมุนวาดครั้งเดียวใน kayWhip)
      const fire = style === "firewhip";
      const g = this.host.world(to, TOP);
      this.hitSpark(b, fire ? "#ff8c1a" : "#9b2226", KAY_WHIP * 0.5, onTower || fire);
      this.ring(g, 0.2, 1.0, 0.3, KAY_WHIP * 0.5, fire ? "#ff8c1a" : "#e63946");
      this.dust(g, 7, 0.4, 0.45, KAY_WHIP * 0.5, fire ? ["#e8590c", "#ffa41b", "#ffe08a"] : ["#8d7b63", "#c9b79c"]);
      setTimeout(() => this.host.shake(0.06), KAY_WHIP * 500);
      return KAY_WHIP * 0.5;
    }
    if (style === "stretch") {
      // Harm ยืดหด: แขนยืดเป็นท่อขาวพุ่งไปชกแล้วหดกลับ
      const t = 0.14;
      for (let i = 0; i < hits; i++) {
        this.stretchPunch(a.clone().addScaledVector(dir, 0.15), b, t * 2.2, i * gap);
        this.hitSpark(b, STRETCH, i * gap + t, onTower);
      }
      setTimeout(() => this.host.shake(onTower ? 0.05 : 0.03), t * 1000);
      return t;
    }
    const slow = style === "panty" || style === "beer" || style === "petal";
    const travel = ranged ? Math.min(slow ? 0.45 : 0.35, (slow ? 0.14 : 0.08) + a.distanceTo(b) * 0.05) : 0.09; // ประชิด: ฟันโดนตอนพุ่งไปสุด
    const spark = style === "ice" ? ICE : style === "claw" ? CURSE : style === "petal" ? LOTUS : style === "beer" ? BEER : style === "saw" ? SAW : color;
    for (let i = 0; i < hits; i++) {
      const d = i * gap;
      const start = a.clone().addScaledVector(dir, 0.3);
      if (ranged && style === "panty") this.pantyThrow(start, b, travel, d, i);
      else if (ranged && (style === "ice" || style === "petal" || style === "beer")) this.missile(start, b, style, travel, d);
      else if (ranged) this.bolt(start, b, color, travel, d);
      else if (style === "saw") {
        // เลื่อยยนต์: ฟันถี่ 3 ที สะเก็ดแดง/เหลือง
        for (let k = 0; k < 3; k++) {
          this.slash(b.clone().addScaledVector(dir, -0.1), dir, SAW, d + 0.04 + k * 0.06, k % 2 === 1);
          this.hitSpark(b, k % 2 ? "#ffd60a" : SAW, d + 0.08 + k * 0.06);
        }
      } else if (style === "heavy") {
        // Titan Kay: ฟาดหนัก วงแรงกระแทกที่พื้น
        this.slash(b.clone().addScaledVector(dir, -0.1), dir, "#9b2226", d + 0.06);
        this.ring(this.host.world(to, TOP), 0.2, 1.1, 0.3, d + 0.1, "#e63946");
        this.dust(b.clone().setY(TOP), 6, 0.4, 0.4, d + 0.1, ["#8d7b63", "#c9b79c"]);
      } else if (style === "claw") {
        // Ariana: ข่วนไขว้ 2 ที รอยม่วงเข้มเป็นเส้นขนแปรง
        this.claw(b, d + 0.05);
      } else if (style === "coin") {
        // ปังโกะ: ฟันทอง เหรียญเด้งออก
        this.slash(b.clone().addScaledVector(dir, -0.1), dir, GOLD, d + 0.06, i % 2 === 1);
        this.coinBurst(b.clone().setY(TOP + 0.3), 4, d + 0.1);
      } else this.slash(b.clone().addScaledVector(dir, -0.1), dir, color, d + 0.06, i % 2 === 1);
      this.hitSpark(b, spark, d + travel, onTower);
    }
    const power = style === "heavy" ? 0.06 : style === "saw" ? 0.04 : 0.025;
    setTimeout(() => this.host.shake(onTower ? 0.05 : power), travel * 1000);
    return travel;
  }

  /** Titan Kay ตีปกติ: ฟาดแส้หมุนรอบตัว 1 รอบ · fire = แส้ไฟ (มีบัฟ Ult) · เรียกครั้งเดียวต่อการตี 1 ครั้ง */
  kayWhip(from: Pos, radius: number, fire: boolean): void {
    const c = this.host.world(from, TOP + 0.35);
    const colors = fire ? ["#e8590c", "#ffa41b", "#ffd45e", "#c9401a"] : ["#4a2c1a", "#5b3822", "#3b2113", "#4a2c1a"];
    const mats = colors.map((x) => toon(x));
    const emberM = ["#ff7b1a", "#ffc53d"].map((x) => flat(x, 0.95));
    const trailM = flat(fire ? "#ff9d2e" : "#5b3822", 0.3);
    const face = this.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
    const a0 = Math.atan2(face.z, face.x) + 0.6; // เริ่มจากมือที่ถือแส้ (ซ้ายจอ)
    const N = Math.round(46 * Math.max(1, radius / 1.3));
    const SWEEP = TAU * 1.12;
    const g = new THREE.Group();
    g.position.copy(c);
    const at = (u: number) => {
      const r = radius * (0.35 + 0.65 * Math.min(1, u * 5)); // ออกจากมือแล้วกางเต็มวง
      return new THREE.Vector3(Math.cos(a0 + u * SWEEP) * r, 0.05 * Math.sin(u * 22), Math.sin(a0 + u * SWEEP) * r);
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
    this.add(g, KAY_WHIP + 0.28, (_, sec) => {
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
    }, [...mats, ...emberM, trailM]);
    if (fire) this.glow(c, radius * 2.4, 0.5, 0.05, "#ff7b1a");
  }

  /** Ariana ตีปกติ: รอยข่วนม่วงเข้ม 2 รอยไขว้กัน (เส้นแหลมบาง ๆ รวมเป็นมัด) หันเข้าหากล้อง */
  private claw(at: THREE.Vector3, delay = 0): void {
    const mats = ["#2b1146", "#3f1d66", "#5a2f8a"].map((c) => flat(c, 0.95));
    for (const m of mats) { m.depthTest = false; m.side = THREE.DoubleSide; }
    const root = new THREE.Group();
    const n = (this.host.facing?.() ?? new THREE.Vector3(0, 0, 1)).clone().multiplyScalar(0.6).setY(0.8);
    root.position.copy(at);
    root.lookAt(at.clone().add(n));
    const blades: { m: THREE.Mesh; s: number; len: number; w: number }[] = [];
    // [มุมเอียง, ยาว, กว้างของมัด, จำนวนเส้น, เริ่มที่]
    const strokes: [number, number, number, number, number][] = [[-1.0, 2.1, 0.36, 19, 0], [0.2, 1.45, 0.55, 13, 0.25]];
    strokes.forEach(([ang, len, wide, count, s], k) => {
      const g = new THREE.Group();
      g.rotation.z = ang;
      for (let i = 0; i < count; i++) {
        const u = (i / (count - 1)) * 2 - 1; // -1..1 ขวางมัด
        const m = new THREE.Mesh(BLADE, mats[(i * 2 + k) % 3]);
        m.position.set(u * wide * 0.5, len * 0.5 + (Math.random() - 0.5) * 0.45, 0); // จุดเริ่ม = ปลายบน
        m.rotation.z = u * 0.07 + (Math.random() - 0.5) * 0.06;
        m.renderOrder = 9 + k;
        g.add(m);
        blades.push({ m, s, len: len * (1 - Math.abs(u) * 0.35) * (0.8 + Math.random() * 0.3), w: (0.034 + Math.random() * 0.036) * (1 - Math.abs(u) * 0.4) });
      }
      root.add(g);
    });
    this.add(root, 0.42, (t) => {
      const out = clamp01((t - 0.6) / 0.4);
      for (const b of blades) {
        const e = ease(clamp01((t - b.s) / 0.25));
        b.m.visible = e > 0;
        b.m.scale.set(Math.max(0.001, b.w * (1 - out * 0.7)), Math.max(0.001, b.len * e), 1);
      }
      for (const m of mats) m.opacity = 0.95 * (1 - out);
    }, mats, delay);
  }

  /** กระสุนตีปกติแบบเฉพาะตัว: เกล็ดหิมะ (Elisia) · ลูกคำสาป (Ariana) · กลีบบัว (God:Generator) · แก้วเบียร์ (Yellowscape) */
  private missile(from: THREE.Vector3, to: THREE.Vector3, kind: "ice" | "petal" | "beer", dur: number, delay = 0): void {
    const g = new THREE.Group();
    let mats: THREE.Material[] = [];
    let spin = (t: number) => { g.rotation.y = t * 10; };
    if (kind === "ice") {
      const m = snowMats();
      const f = snowflake(m);
      f.scale.setScalar(0.38);
      f.rotation.x = 1.1;
      g.add(f);
      mats = m.all;
    } else if (kind === "petal") {
      const m = toon(LOTUS);
      const light = toon(LOTUS_LIGHT);
      const ink = inkMat();
      for (let i = 0; i < 3; i++) {
        const pt = outlined(cubeGeo, i % 2 ? light : m, ink, 1.2);
        pt.scale.set(0.16, 0.04, 0.09);
        const a = (i / 3) * TAU;
        pt.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
        pt.rotation.y = -a;
        g.add(pt);
      }
      mats = [m, light, ink];
      spin = (t) => { g.rotation.y = t * 14; };
    } else {
      const m = mugMats();
      const mug = beerMug(m);
      mug.position.y = -0.15;
      mug.scale.setScalar(0.8);
      g.add(mug);
      mats = m.all;
      spin = (t) => { g.rotation.set(0, 0, t * 9); };
    }
    const lift = Math.min(0.7, from.distanceTo(to) * 0.16);
    this.add(g, dur, (t) => {
      g.position.lerpVectors(from, to, t);
      g.position.y += Math.sin(t * Math.PI) * lift;
      spin(t);
    }, mats, delay);
  }

  /** แขนยืด (Harm ยืดหด): ท่อขาวขอบดำยืดจากตัวไปถึงเป้าแล้วหดกลับ + กำปั้นกลมที่ปลาย */
  private stretchPunch(from: THREE.Vector3, to: THREE.Vector3, dur: number, delay = 0): void {
    const white = toon("#ffffff");
    const ink = inkMat();
    const g = new THREE.Group();
    const len = from.distanceTo(to);
    const arm = outlined(new THREE.CylinderGeometry(0.06, 0.06, 1, 10).translate(0, 0.5, 0).rotateX(Math.PI / 2), white, ink, 1.35);
    const fist = outlined(new THREE.SphereGeometry(0.11, 12, 10), white, ink, 1.25);
    g.add(arm, fist);
    g.position.copy(from);
    g.lookAt(to);
    this.add(g, dur, (t) => {
      const k = Math.sin(t * Math.PI); // ยืดออกแล้วหดกลับ
      arm.scale.set(1, 1, Math.max(0.01, len * k));
      fist.position.z = len * k;
    }, [white, ink], delay);
  }

  /** กลายเป็นหิน (พาสซีฟเมซู): ฝุ่นหินเทา ๆ ฟุ้งรอบตัว + เศษหินร่วง */
  petrify(at: Pos, breaking = false): void {
    const c = this.host.world(at, TOP + 0.4);
    const m = toon(breaking ? "#b9b3a6" : "#8f897d");
    const ink = inkMat();
    const g = new THREE.Group();
    g.position.copy(c);
    const n = breaking ? 12 : 9;
    const bits = Array.from({ length: n }, (_, i) => {
      const b = outlined(cubeGeo, m, ink, 1.25);
      const a = (i / n) * TAU + Math.random() * 0.5;
      g.add(b);
      return { b, a, up: breaking ? 1.6 + Math.random() : 0.6 + Math.random() * 0.4, r: breaking ? 0.9 : 0.45, s: 0.08 + Math.random() * 0.06 };
    });
    this.add(g, breaking ? 0.6 : 0.5, (t) => {
      for (const q of bits) {
        // โค้งขึ้นแล้วตกตามแรงโน้มถ่วง
        const y = q.up * t - 2.6 * t * t;
        q.b.position.set(Math.cos(q.a) * q.r * ease(t), y, Math.sin(q.a) * q.r * ease(t));
        q.b.scale.setScalar(q.s * (1 - t * 0.6));
        q.b.rotation.set(t * 5, q.a, t * 3);
      }
    }, [m, ink]);
    this.ring(this.host.world(at, TOP), 0.3, breaking ? 1.2 : 0.9, 0.4, 0, breaking ? "#d8d2c2" : "#8f897d");
    if (breaking) this.host.shake(0.04);
  }

  // ======================================================================
  // เมซู
  // ======================================================================


  /** ดอกบัวบานบนช่อง (โผล่ → บาน → ค้าง → ร่วง) + แสงชมพูที่พื้น */
  private lotusBloom(p: THREE.Vector3, delay: number, size = 1, hold = 0.9, burst = false): void {
    const m = lotusMats();
    const { g, open } = lotus(m);
    g.position.copy(p).setY(TOP + 0.02);
    const glowM = flat(LOTUS, 0.35);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24).rotateX(-Math.PI / 2), glowM);
    floor.position.y = -0.01;
    g.add(floor);
    const GROW = 0.35, FADE = 0.35;
    this.add(g, GROW + hold + FADE, (_, sec) => {
      const grow = clamp01(sec / GROW);
      const fade = clamp01((sec - GROW - hold) / FADE);
      open(ease(grow));
      // เด้งตอนบาน · ตอนระเบิดพองขึ้นแล้วหาย
      const pop = grow < 1 ? 1 + Math.sin(grow * Math.PI) * 0.25 : 1;
      g.scale.setScalar(size * ease(Math.min(1, grow * 1.5)) * pop * (burst ? 1 + fade * 0.6 : 1 - fade * 0.4));
      g.rotation.y = sec * 0.6;
      glowM.opacity = 0.35 * (1 - fade);
      for (const mt of m.all) { mt.transparent = fade > 0; mt.opacity = 1 - fade; }
    }, [...m.all, glowM], delay);
    this.glow(p.clone().setY(TOP + 0.3), 1.1 * size, 0.6, delay + GROW * 0.6);
  }

  /** กลีบบัวปลิว (กระจายออกแล้วค่อย ๆ ตก) */
  private petals(at: THREE.Vector3, n: number, spread: number, dur: number, delay = 0): void {
    const mats = [toon(LOTUS), toon(LOTUS_LIGHT)];
    const g = new THREE.Group();
    g.position.copy(at);
    const ps = Array.from({ length: n }, (_, i) => {
      const mesh = new THREE.Mesh(petalGeo, mats[i % 2]);
      mesh.scale.set(0.05, 0.1, 0.03);
      g.add(mesh);
      const a = (i / n) * TAU + Math.random();
      return { mesh, v: new THREE.Vector3(Math.cos(a) * spread, 1.2 + Math.random() * 0.8, Math.sin(a) * spread), spin: 4 + Math.random() * 6 };
    });
    this.add(g, dur, (t, sec) => {
      for (const q of ps) {
        // ลอยขึ้นแล้วร่วงช้า ๆ (แรงต้านอากาศ) ส่ายไปมาแบบกลีบไม้
        q.mesh.position.set(q.v.x * ease(t), q.v.y * sec - 1.6 * sec * sec * 0.5, q.v.z * ease(t));
        q.mesh.position.x += Math.sin(sec * 6 + q.spin) * 0.05;
        q.mesh.rotation.set(sec * q.spin, sec * q.spin * 0.7, 0);
      }
    }, mats, delay);
  }

  /** S1: โยนเมล็ดโค้งไปช่องเป้า → ตกพื้น ดอกบัวบาน + กลีบปลิว */
  ggS1(from: Pos, to: Pos): void {
    const a = this.host.world(from, TOP + 0.9);
    const b = this.host.world(to, TOP + 0.08);
    const seedM = toon("#7a5230"), sprout = toon(LEAF), ink = inkMat();
    const seed = new THREE.Group();
    const body = outlined(cubeGeo, seedM, ink, 1.2);
    body.scale.set(0.12, 0.16, 0.12);
    const leaf = outlined(cubeGeo, sprout, ink, 1.2);
    leaf.scale.set(0.1, 0.04, 0.05);
    leaf.position.set(0.04, 0.1, 0);
    seed.add(body, leaf);
    const FLY = 0.45;
    const arc = Math.min(1.6, 0.6 + a.distanceTo(b) * 0.35);
    this.add(seed, FLY, (t) => {
      seed.position.copy(a).lerp(b, t);
      seed.position.y += Math.sin(t * Math.PI) * arc;
      seed.rotation.set(t * 8, t * 5, 0);
    }, [seedM, sprout, ink]);
    this.ring(b, 0.2, 0.9, 0.4, FLY, LOTUS);
    this.lotusBloom(b, FLY, 1.15, 0.9);
    this.petals(b.clone().setY(TOP + 0.3), 10, 0.5, 1.3, FLY + 0.25);
  }

  /** S2: มังกรเขียวพุ่งออกจากหลัง เลื้อยนำหน้าไปตามทางพุ่ง ทิ้งกลีบบัวไว้ตามทาง แล้วม้วนกลับ */
  ggS2(from: Pos, land: Pos): void {
    const a = this.host.world(from, TOP + 0.55);
    const b = this.host.world(land, TOP + 0.55);
    const len = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const m = snakeMats(false);
    const horn = toon("#ffd23f"), mane = toon(LOTUS);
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
    const RUN = MESU_DASH.time * 1.4, HOLD = 0.3, CURL = 0.4;
    const LEAD = 1.2;
    const total = len + LEAD;
    const at = (d: number, sec: number, taper: number) =>
      a.clone().addScaledVector(dir, d).addScaledVector(side, Math.sin(d * 3.2 - sec * 10) * 0.28 * taper).add(new THREE.Vector3(0, Math.sin(d * 2.4 - sec * 8) * 0.18 * taper, 0));
    this.add(g, RUN + HOLD + CURL, (_, sec) => {
      const dh = total * clamp01(sec / RUN) + Math.max(0, sec - RUN) * 0.8;
      const fade = clamp01((sec - RUN - HOLD) / CURL); // ม้วนหายเป็นกลีบบัว
      for (let i = 0; i < N; i++) {
        const d = dh - (i + 1) * GAP;
        const q = segs[i];
        q.sg.visible = d > -0.1;
        q.sg.position.copy(at(d, sec, i / N + 0.4));
        q.sg.scale.setScalar(q.s * (1 - fade));
        q.sg.rotation.y = Math.atan2(-dir.z, dir.x);
      }
      const hp = at(dh, sec, 0.3);
      const look = at(dh + 0.05, sec, 0.3).sub(at(dh - 0.05, sec, 0.3)).normalize();
      head.g.position.copy(hp).setY(hp.y + 0.1);
      head.g.quaternion.setFromUnitVectors(X_AXIS, look);
      head.g.scale.setScalar(3.0 * (1 - fade));
      head.jaw(sec < RUN ? 0.6 + 0.4 * Math.sin(sec * 24) : Math.max(0, 1 - (sec - RUN) * 4));
    }, [...m.all, horn, mane]);
    // กลีบบัวร่วงตามทาง + ดอกบัวเล็ก ๆ โผล่ตามช่องที่พุ่งผ่าน (เมล็ดรอบ ๆ โตเร็วขึ้น)
    const steps = Math.max(1, Math.round(len));
    for (let i = 0; i <= steps; i++) {
      const p = a.clone().lerp(b, i / steps).setY(TOP + 0.3);
      this.petals(p, 5, 0.35, 1.1, (i / steps) * RUN);
      if (i > 0) this.lotusBloom(p.clone(), (i / steps) * RUN, 0.6, 0.4);
    }
    this.ring(b.clone().setY(TOP), 0.3, 1.4, 0.45, RUN, LEAF);
    this.dust(b.clone().setY(TOP), 8, 0.6, 0.5, RUN, [LEAF, LOTUS, "#8a7a5a"]);
  }

  /** Ult: ดอกบัวยักษ์ที่จุดกลาง + ทุกเมล็ด/ดอกไม้ในพื้นที่บานแล้วระเบิดเป็นกลีบ */
  ggUlt(center: Pos, sites: Pos[]): void {
    const c = this.host.world(center, TOP);
    this.ring(c, 0.5, 3.6, 0.7, 0, LOTUS);
    this.lotusBloom(c.clone(), 0, 2.2, 0.6, true);
    this.petals(c.clone().setY(TOP + 0.5), 24, 1.6, 1.6, 0.5);
    sites.forEach((p, i) => {
      const w = this.host.world(p, TOP);
      const d = 0.15 + i * 0.08;
      this.lotusBloom(w, d, 1.1, 0.35, true);
      this.glow(w.clone().setY(TOP + 0.4), 1.6, 0.5, d + 0.6);
      this.petals(w.clone().setY(TOP + 0.4), 12, 0.8, 1.2, d + 0.6);
    });
    setTimeout(() => this.host.shake(0.08), 700);
  }
  /** S1: งู voxel ตัวยาวเลื้อยนำหน้าตามทางพุ่ง งับทุกตัวที่ผ่าน แล้วมุดหายลงดิน · red = ตาแดง (ติด Ult) */
  mesuS1(from: Pos, land: Pos, hits: Pos[], red: boolean): void {
    const a = this.host.world(from, TOP + 0.4);
    const b = this.host.world(land, TOP + 0.4);
    const len = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const m = snakeMats(red);
    const g = new THREE.Group();
    const GAP = 0.17;
    const N = Math.round(10 + len * 3);
    const segs = Array.from({ length: N }, (_, i) => {
      const sg = outlined(cubeGeo, i % 3 === 1 ? m.dark : m.body, m.ink, 1.2);
      g.add(sg);
      return { sg, s: 0.3 * (1 - (i / N) * 0.55) };
    });
    const head = snakeHead(m, 2.2);
    g.add(head.g);
    const RUN = MESU_DASH.time;
    const LEAD = 0.9; // หัวงูนำหน้าตัวเมซู แล้วเลื้อยเลยจุดลงไปอีกนิด
    const total = len + LEAD;
    const at = (d: number, sec: number, taper: number) =>
      a.clone().addScaledVector(dir, d).addScaledVector(side, Math.sin(d * 5 - sec * 14) * 0.16 * taper);
    const HOLD = 0.25, SINK = 0.35;
    this.add(g, RUN + HOLD + SINK, (_, sec) => {
      // ระหว่างพุ่ง หัวงูนำหน้า · หลังเมซูถึงที่ งูเลื้อยต่ออีกนิดแล้วมุดดิน
      const dh = total * clamp01(sec / RUN) + Math.max(0, sec - RUN) * 1.2;
      const sink = clamp01((sec - RUN - HOLD) / SINK); // มุดลงดิน
      for (let i = 0; i < N; i++) {
        const d = dh - (i + 1) * GAP;
        const q = segs[i];
        q.sg.visible = d > -0.1;
        q.sg.position.copy(at(d, sec, i / N + 0.3));
        q.sg.position.y -= sink * 0.5;
        q.sg.scale.setScalar(q.s * (1 - sink));
        q.sg.rotation.y = Math.atan2(-dir.z, dir.x);
      }
      const hp = at(dh, sec, 0.2);
      const look = at(dh + 0.05, sec, 0.2).sub(at(dh - 0.05, sec, 0.2)).normalize();
      head.g.position.copy(hp).setY(hp.y + 0.05 - sink * 0.5);
      head.g.quaternion.setFromUnitVectors(X_AXIS, look);
      head.g.scale.setScalar(2.2 * (1 - sink));
      head.jaw(sec < RUN ? 0.5 + 0.5 * Math.sin(sec * 30) : Math.max(0, 1 - (sec - RUN) * 6));
    }, m.all);
    // งับตัวที่โดน: ประกายตอนหัวงูผ่าน
    for (const h of hits) {
      const p = this.host.world(h, CHEST);
      const d = clamp01(p.clone().sub(a).dot(dir) / total);
      this.hitSpark(p, red ? SNAKE_RED : SNAKE, d * RUN, true);
    }
    if (hits.length) setTimeout(() => this.host.shake(0.05), RUN * 500);
    this.ring(this.host.world(land, TOP), 0.3, 1.2, 0.4, RUN, red ? SNAKE_RED : SNAKE_LIGHT);
    this.dust(this.host.world(land, TOP), 8, 0.6, 0.5, RUN + HOLD, [SNAKE, SNAKE_DARK, "#8a7a5a"]);
  }

  /** S2: งู 3 ตัวยืดออกจากหัวเป็นสายโค้งไปงับเป้า แล้วหดกลับ */
  mesuS2(from: Pos, to: Pos, red: boolean): void {
    const a = this.host.world(from, TOP + 1.25);
    const b = this.host.world(to, CHEST);
    const m = snakeMats(red);
    const g = new THREE.Group();
    const flatDir = b.clone().sub(a).setY(0).normalize();
    const side = new THREE.Vector3(-flatDir.z, 0, flatDir.x);
    const dist = a.distanceTo(b);
    const snakes = [-1, 0, 1].map((k) => {
      const start = a.clone().addScaledVector(side, k * 0.15);
      const ctrl = a.clone().lerp(b, 0.45).addScaledVector(side, k * 1.0).add(new THREE.Vector3(0, k === 0 ? 1.2 : 0.8, 0));
      const tip = b.clone().addScaledVector(side, k * 0.2).addScaledVector(flatDir, -0.15).add(new THREE.Vector3(0, k === 0 ? 0.15 : -0.05, 0));
      const curve = new THREE.QuadraticBezierCurve3(start, ctrl, tip);
      const n = Math.round(10 + dist * 4);
      const segs = Array.from({ length: n }, (_, i) => {
        const sg = outlined(cubeGeo, i % 3 === 1 ? m.dark : m.body, m.ink, 1.2);
        sg.scale.setScalar(0.16 - (i / n) * 0.04);
        g.add(sg);
        return sg;
      });
      const head = snakeHead(m, 1.25);
      g.add(head.g);
      return { curve, segs, head, ph: k * 1.7 };
    });
    const EXT = 0.28, HOLD = 0.32, RET = 0.25;
    this.add(g, EXT + HOLD + RET, (_, sec) => {
      const reach = sec < EXT ? ease(sec / EXT) : sec < EXT + HOLD ? 1 : 1 - ease((sec - EXT - HOLD) / RET);
      for (const s of snakes) {
        const n = s.segs.length;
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
    }, m.all);
    this.hitSpark(b, red ? SNAKE_RED : SNAKE, EXT + 0.03, true);
    this.glow(b, 1.1, 0.3, EXT);
    setTimeout(() => this.host.shake(0.05), (EXT + 0.03) * 1000);
  }

  /** Ult: ประกายเขียวระเบิดรอบตัว (งูบนหัวที่ค้างอยู่ = hairSnakes) */
  mesuUlt(from: Pos): void {
    const c = this.host.world(from, TOP);
    this.ring(c, 0.3, 2.0, 0.55, 0, SNAKE_LIGHT);
    this.dust(c, 22, 1.0, 1.1, 0, [SNAKE, SNAKE_LIGHT, "#e8ffb0"]);
    this.glow(c.clone().setY(TOP + 1.2), 1.8, 0.4);
    this.host.shake(0.07);
  }

  /** ตีปกติตอนติด Ult: หัวงูพุ่งไปงับ */
  private snakeBite(from: THREE.Vector3, to: THREE.Vector3, dur: number, delay: number): void {
    const m = snakeMats(true);
    const g = new THREE.Group();
    const head = snakeHead(m, 1.5);
    g.add(head.g);
    const segs = Array.from({ length: 6 }, (_, i) => {
      const sg = outlined(cubeGeo, i % 2 ? m.dark : m.body, m.ink, 1.2);
      sg.scale.setScalar(0.15);
      g.add(sg);
      return sg;
    });
    head.g.quaternion.setFromUnitVectors(X_AXIS, to.clone().sub(from).normalize());
    const BACK = 0.18;
    this.add(g, dur + BACK, (_, sec) => {
      const reach = sec < dur ? ease(sec / dur) : 1 - 0.8 * ease((sec - dur) / BACK);
      head.g.position.copy(from).lerp(to, reach);
      head.g.position.y += Math.sin(reach * Math.PI) * 0.25;
      segs.forEach((sg, i) => {
        const k = reach * (1 - (i + 1) / 7);
        sg.position.copy(from).lerp(to, k);
        sg.position.y += Math.sin(k * Math.PI) * 0.25 + Math.sin(k * 10 - sec * 20) * 0.04;
      });
      head.jaw(sec < dur * 0.85 ? 1 : 0);
    }, m.all, delay);
  }

  // ======================================================================
  // เยลโลว์สเคป
  // ======================================================================

  /** S1 drink / S2 ฮีล: แก้วเบียร์ใหญ่ลอยมาที่ปาก กระดก ฟองกระเด็น · heal = กากบาทเขียวลอยขึ้นด้วย */
  yellowDrink(from: Pos, heal: boolean): void {
    const f = this.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
    const axis = new THREE.Vector3().crossVectors(f, UP).normalize(); // หมุนรอบแกนนี้ = ปากแก้วเอียงเข้าหน้า
    const mouth = this.host.world(from, TOP + 1.0).addScaledVector(f, 0.42);
    const hand = mouth.clone().addScaledVector(axis, 0.45).add(new THREE.Vector3(0, -0.45, 0));
    const mm = mugMats();
    const mug = beerMug(mm);
    const g = new THREE.Group();
    g.add(mug);
    const UPT = 0.22, DRINK = 0.6, DOWN = 0.25;
    this.add(g, UPT + DRINK + DOWN, (_, sec) => {
      const up = ease(clamp01(sec / UPT));
      const down = ease(clamp01((sec - UPT - DRINK) / DOWN));
      g.position.copy(hand).lerp(mouth, up).lerp(hand, down);
      const tilt = sec < UPT ? 0.3 * up : sec < UPT + DRINK ? 0.3 + 1.0 * ease((sec - UPT) / DRINK) : 1.3 * (1 - down);
      g.quaternion.setFromAxisAngle(axis, tilt);
      g.position.y += Math.sin(sec * 40) * 0.01 * (sec > UPT && sec < UPT + DRINK ? 1 : 0); // ซดอึก ๆ
      g.scale.setScalar(1.5 * (sec < 0.08 ? sec / 0.08 : 1) * (1 - down * 0.6));
    }, mm.all);
    // ฟองเบียร์กระเซ็นจากปากแก้ว
    const foam = [toon(FOAM), toon(BEER)];
    const fg = new THREE.Group();
    const bubbles = Array.from({ length: 14 }, (_, i) => {
      const b = new THREE.Mesh(cubeGeo, foam[i % 4 === 3 ? 1 : 0]);
      fg.add(b);
      const a = Math.random() * TAU;
      return { b, t0: Math.random() * 0.5, v: new THREE.Vector3(Math.cos(a) * 0.7, 1.4 + Math.random() * 0.8, Math.sin(a) * 0.7), s: 0.05 + Math.random() * 0.05 };
    });
    fg.position.copy(mouth).add(new THREE.Vector3(0, 0.2, 0));
    this.add(fg, 1.0, (_, sec) => {
      for (const q of bubbles) {
        const t = sec - q.t0;
        q.b.visible = t > 0 && t < 0.5;
        q.b.position.set(q.v.x * t, q.v.y * t - 3.5 * t * t, q.v.z * t);
        q.b.scale.setScalar(q.s * (1 - t * 1.6));
        q.b.rotation.set(t * 6, t * 4, 0);
      }
    }, foam, UPT);
    if (heal) {
      const c = this.host.world(from, TOP);
      this.ring(c, 0.3, 1.1, 0.5, UPT + DRINK * 0.6, HEAL);
      this.pluses(c, 6, 1.0, UPT + DRINK * 0.5);
    } else this.glow(mouth, 1.0, 0.3, UPT + DRINK);
  }

  /** กากบาทฮีลเขียวลอยขึ้นรอบตัว */
  private pluses(center: THREE.Vector3, n: number, dur: number, delay = 0): void {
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
    this.add(g, dur, (_, sec) => {
      for (const q of ps) {
        const t = clamp01((sec - q.t0) / (dur - 0.3));
        q.p.visible = sec > q.t0;
        q.p.position.set(Math.cos(q.a) * q.r, 0.3 + t * 1.2, Math.sin(q.a) * q.r);
        q.p.scale.setScalar(t < 0.2 ? t / 0.2 : 1 - Math.max(0, t - 0.7) / 0.3);
      }
    }, [m, ink], delay);
  }

  /** Ult alcoholism: เกลียวลมทองหมุนพันรอบตัวขึ้นไป + ฝุ่นทอง + ฟอง */
  yellowUlt(from: Pos): void {
    const c = this.host.world(from, TOP);
    const mat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    const g = new THREE.Group();
    g.position.copy(c);
    const layers = Array.from({ length: 4 }, (_, i) => {
      const l = new THREE.Mesh(new THREE.RingGeometry(0.42 + i * 0.08, 0.6 + i * 0.08, 24, 1, i * 1.3, Math.PI * 1.2).rotateX(-Math.PI / 2), mat);
      g.add(l);
      return l;
    });
    this.add(g, 0.9, (t, sec) => {
      layers.forEach((l, i) => {
        l.rotation.y = sec * (7 - i) * (i % 2 ? -1 : 1);
        l.position.y = 0.1 + i * 0.3 + t * 0.4;
        l.scale.setScalar(0.6 + ease(t) * 0.9);
      });
      mat.opacity = 0.8 * (1 - t * t);
    }, [mat]);
    this.ring(c, 0.3, 2.0, 0.55);
    this.dust(c, 20, 0.9, 1.0);
    this.glow(c.clone().setY(TOP + 0.8), 2.0, 0.4);
    this.host.shake(0.07);
  }

  /** Ult complete aromatic: คลื่นทองวิ่งออกทีละวงจนสุด 7×7 · กรอบสี่เหลี่ยมขยาย · ฝุ่นทองหมุน · จอสั่น */
  pangkoUlt(center: Pos, _edge: Pos[]): void {
    const c = this.host.world(center, TOP);
    const STEP = 0.1;
    // ช่องเด้งเป็นสีทองตามระยะ (ทีละวง)
    const tiles: Pos[] = [];
    for (let y = center.y - 3; y <= center.y + 3; y++)
      for (let x = center.x - 3; x <= center.x + 3; x++) if (isWalkable({ x, y })) tiles.push({ x, y });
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
    // ตราทองหมุนใต้เท้า: ดาว 8 แฉก (สี่เหลี่ยมซ้อน) + วงแหวน
    const sM = flat(GOLD_DARK, 0);
    const sL = flat(GOLD_LIGHT, 0);
    const seal = new THREE.Group();
    const sq = (r: number, m: THREE.Material, rot: number) => {
      const q = new THREE.Mesh(new THREE.RingGeometry(r * 0.93, r, 4).rotateX(-Math.PI / 2), m);
      q.rotation.y = rot;
      seal.add(q);
    };
    sq(1, sM, 0); sq(1, sM, Math.PI / 4); sq(0.62, sL, 0); sq(0.62, sL, Math.PI / 4);
    seal.add(new THREE.Mesh(new THREE.RingGeometry(1.0, 1.07, 48).rotateX(-Math.PI / 2), sM));
    seal.position.copy(c).setY(TOP + 0.06);
    this.add(seal, 1.1, (t) => {
      seal.scale.setScalar(0.4 + 2 * ease(clamp01(t * 1.8)));
      seal.rotation.y = t * 2.4;
      const o = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      sM.opacity = 0.9 * o;
      sL.opacity = o;
    }, [sM, sL]);
    this.goldBeam(c, 0.42, 2.8, 0.75);
    this.glow(c.clone().setY(TOP + 0.5), 3.5, 0.4);
    this.dust(c, 36, 2.6, 1.1);
    this.host.shake(0.18);
  }

  /** เสาแสงทองพุ่งขึ้นจากพื้น */
  private goldBeam(at: THREE.Vector3, r: number, h: number, dur: number): void {
    const out = new THREE.MeshBasicMaterial({ map: curtainTexture(), color: GOLD, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const core = flat(GOLD_LIGHT, 0.8);
    const g = new THREE.Group();
    const shell = new THREE.Mesh(beamGeo, out);
    const inner = new THREE.Mesh(beamGeo, core);
    inner.scale.set(0.35, 1, 0.35);
    g.add(shell, inner);
    g.position.copy(at).setY(TOP);
    this.add(g, dur, (t) => {
      const w = r * (t < 0.2 ? ease(t / 0.2) : 1 - 0.75 * ((t - 0.2) / 0.8));
      g.scale.set(w, h * ease(clamp01(t * 3)), w);
      g.rotation.y = t * 5;
      out.opacity = 1 - t * t;
      core.opacity = 0.8 * (1 - t);
    }, [out, core]);
  }

  /** ศัตรูแตะขอบวง: เสาแสงทองพุ่ง + คลื่นวง + เศษทองกระเด็น */
  pangkoRingHit(at: Pos): void {
    const c = this.host.world(at, TOP);
    this.goldBeam(c, 0.5, 2.2, 0.6);
    this.ring(c, 0.2, 1.3, 0.45);
    this.ring(c, 0.1, 0.9, 0.4, 0.1, GOLD_LIGHT);
    this.glow(c.clone().setY(CHEST), 2.2, 0.35);
    this.dust(c, 22, 1.1, 0.8);
    this.host.shake(0.12);
  }
  // ======================================================================
  // 4 ตัวใหม่: Elisia · Ariana · Harm: chainsaw · Harm: ยืดหด
  // ======================================================================

  /** ช่องในพื้นที่เด้งเป็นสีที่กำหนด ทีละวงจากกลาง (แบบ tileWave แต่เลือกสีได้) */
  private tileFlash(center: Pos, tiles: Pos[], colors: [string, string], dur: number, delay = 0, peak = 0.7): void {
    for (const p of tiles) {
      const d = Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y));
      const m = flat(colors[d % 2], 0);
      const q = new THREE.Mesh(tileGeo, m);
      const base = this.host.world(p, TOP + 0.03);
      q.position.copy(base);
      this.add(q, dur, (t) => {
        q.scale.setScalar(0.6 + 0.4 * ease(Math.min(1, t * 4)));
        q.position.y = base.y + 0.08 * Math.sin(Math.min(1, t * 2) * Math.PI);
        m.opacity = peak * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      }, [m], delay + d * 0.06);
    }
  }

  /** ผลึกน้ำแข็ง/ชิ้นส่วนแตกกระจายออกจากจุด */
  private shards(at: THREE.Vector3, n: number, colors: string[], dur: number, delay = 0, power = 1): void {
    const mats = colors.map((c) => toon(c));
    const ink = inkMat();
    const g = new THREE.Group();
    g.position.copy(at);
    const geo = new THREE.OctahedronGeometry(1, 0);
    const bits = Array.from({ length: n }, (_, i) => {
      const b = outlined(geo, mats[i % mats.length], ink, 1.25);
      const a = (i / n) * TAU + Math.random() * 0.5;
      g.add(b);
      return { b, v: new THREE.Vector3(Math.cos(a), 0.6 + Math.random() * 0.8, Math.sin(a)), s: 0.06 + Math.random() * 0.05 };
    });
    this.add(g, dur, (t) => {
      const e = ease(t);
      for (const q of bits) {
        q.b.position.set(q.v.x * e * power, q.v.y * Math.sin(t * Math.PI) * 0.6 * power, q.v.z * e * power);
        q.b.scale.set(q.s, q.s * 1.8, q.s).multiplyScalar(1 - t * 0.8);
        q.b.rotation.set(t * 5, t * 3, 0);
      }
    }, [...mats, ink], delay);
  }

  /** S1 Elisia: ลูกน้ำแข็งพุ่งไปกลางวง → เกล็ดหิมะยักษ์หมุนลงมา → ช่องฟ้าเด้ง + ผลึกแตก */
  elishaSnow(from: Pos, center: Pos, tiles: Pos[], layers = 1): void {
    const a = this.host.world(from, CHEST);
    const c = this.host.world(center, TOP);
    const T = 0.25;
    this.bolt(a, c.clone().setY(TOP + 1.2), ICE, T);
    const big = 1 + Math.min(1.5, (layers - 1) * 0.25);
    const m = snowMats();
    const flake = snowflake(m);
    const g = new THREE.Group();
    g.add(flake);
    g.position.copy(c);
    this.add(g, 0.55, (t) => {
      const e = ease(Math.min(1, t * 1.6));
      flake.scale.setScalar(big * (0.3 + 0.9 * e) * (t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1));
      g.position.y = TOP + 1.2 - 1.1 * e;
      flake.rotation.y = t * 5;
    }, m.all, T);
    this.tileFlash(center, tiles, [ICE, ICE_LIGHT], 0.6, T + 0.3);
    this.ring(c, 0.3, 1.2 + Math.max(...tiles.map((p) => Math.abs(p.x - center.x))) * 0.9, 0.45, T + 0.3, ICE);
    this.shards(c.clone().setY(TOP + 0.3), 10, [ICE, ICE_LIGHT, "#ffffff"], 0.5, T + 0.32, 1 + layers * 0.08);
    this.glow(c.clone().setY(TOP + 0.4), 1.8 * big, 0.3, T + 0.3);
    setTimeout(() => this.host.shake(0.04 + layers * 0.01), (T + 0.3) * 1000);
  }

  /** S2 Elisia (rough): หนามน้ำแข็งโผล่จากพื้นทุกช่องในพื้นที่ ทีละวงจากกลาง + วงน้ำแข็งที่ตัวเอง */
  elishaRough(from: Pos, center: Pos, tiles: Pos[]): void {
    const m = toon(ICE);
    const tip = toon("#ffffff");
    const ink = inkMat();
    const g = new THREE.Group();
    const cone = new THREE.ConeGeometry(0.13, 0.55, 5);
    const spikes = tiles.map((p, i) => {
      const s = outlined(cone, i % 3 ? m : tip, ink, 1.2);
      const w = this.host.world(p, TOP);
      s.position.set(w.x + (Math.random() - 0.5) * 0.3, TOP, w.z + (Math.random() - 0.5) * 0.3);
      s.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4);
      g.add(s);
      return { s, d: Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y)) };
    });
    this.add(g, 1.0, (_, sec) => {
      for (const q of spikes) {
        const u = clamp01((sec - q.d * 0.07) / 0.18);
        const out = sec > 0.75 ? 1 - (sec - 0.75) / 0.25 : 1;
        q.s.scale.set(1, Math.max(0.01, ease(u) * out), 1);
        q.s.position.y = TOP + 0.27 * ease(u) * out;
      }
    }, [m, tip, ink]);
    this.tileFlash(center, tiles, [ICE, ICE_LIGHT], 0.7, 0, 0.5);
    this.ring(this.host.world(from, TOP), 0.3, 0.9, 0.4, 0, ICE);
    this.host.shake(0.06);
  }

  /** Ult Elisia: เสาน้ำแข็งพุ่งขึ้นรอบตัว + เกล็ดหิมะหมุนวนขึ้น + แสงฟ้า */
  elishaUlt(from: Pos): void {
    const c = this.host.world(from, TOP);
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
    this.add(g, 1.1, (_, sec) => {
      for (const q of pillars) {
        const u = ease(clamp01((sec - q.d) / 0.25));
        const out = sec > 0.8 ? 1 - (sec - 0.8) / 0.3 : 1;
        q.p.scale.set(1, Math.max(0.01, q.h * u * out), 1);
        q.p.position.y = (q.h * u * out) / 2;
      }
    }, [m, ink]);
    this.dust(c, 18, 0.9, 1.1, 0.1, [ICE, ICE_LIGHT, "#ffffff"]);
    this.ring(c, 0.3, 2.2, 0.6, 0.1, ICE);
    this.glow(c.clone().setY(TOP + 0.8), 2.6, 0.45, 0.05);
    this.host.shake(0.08);
  }

  /** ออกจากสภาวะราชินี: ผลึกแตกร่วง */
  elishaCancel(from: Pos): void {
    this.shards(this.host.world(from, TOP + 0.6), 10, [ICE, ICE_LIGHT], 0.5, 0, 0.8);
  }

  /** S1 Ariana: ควันม่วงพวยพุ่ง → ตุ๊กตาร่วงลงกลางวง (ตัวตุ๊กตาที่ค้างคือ dollDeco) */
  arianaDoll(from: Pos, center: Pos, tiles: Pos[]): void {
    const c = this.host.world(center, TOP);
    this.bolt(this.host.world(from, CHEST), c.clone().setY(TOP + 0.6), CURSE, 0.22);
    this.smoke(c, 8, 0.2);
    this.tileFlash(center, tiles, [CURSE, CURSE_LIGHT], 0.6, 0.22);
    this.ring(c, 0.3, 1.6, 0.45, 0.22, CURSE);
    this.glow(c.clone().setY(TOP + 0.4), 1.6, 0.3, 0.22);
  }

  /** S2 Ariana: เงาดำที่จุดเดิม → พุ่ง → วงฟันม่วงรอบจุดที่ลง */
  arianaShadow(from: Pos, land: Pos, tiles: Pos[]): void {
    const a = this.host.world(from, TOP);
    const b = this.host.world(land, TOP);
    this.smoke(a, 6);
    const T = MESU_DASH.time;
    this.tileFlash(land, tiles.filter((p) => Math.max(Math.abs(p.x - land.x), Math.abs(p.y - land.y)) <= 1), [CURSE, CURSE_LIGHT], 0.5, T);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * TAU;
      const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
      this.slash(b.clone().setY(CHEST).addScaledVector(dir, 0.6), dir, CURSE, T + i * 0.05, i % 2 === 1);
    }
    this.ring(b, 0.3, 1.5, 0.4, T, CURSE);
    setTimeout(() => this.host.shake(0.06), T * 1000);
  }

  /** Ariana กลับเงา: ควันทั้งสองจุด */
  arianaReturn(from: Pos, to: Pos): void {
    this.smoke(this.host.world(from, TOP), 6);
    this.smoke(this.host.world(to, TOP), 6, 0.15);
  }

  /** Ult Ariana: ด้ายคำสาปพุ่งไปพันเป้า + ตาแดงวาบ */
  arianaUlt(from: Pos, target: Pos): void {
    const a = this.host.world(from, CHEST);
    const b = this.host.world(target, CHEST);
    for (let i = 0; i < 3; i++) this.bolt(a, b, i === 1 ? "#e63946" : CURSE, 0.3, i * 0.06);
    this.ring(this.host.world(target, TOP), 0.2, 1.1, 0.5, 0.3, CURSE);
    this.ring(this.host.world(target, TOP), 0.2, 0.8, 0.5, 0.45, "#e63946");
    this.smoke(this.host.world(target, TOP), 6, 0.3);
    this.glow(b, 1.6, 0.35, 0.3);
  }

  /** S1 Harm chainsaw (รักกัน): ฟัน 3 ช่องด้านหน้า + ประกายแดง + บวกเขียวที่ตัวเอง */
  chainsawLove(from: Pos, tiles: Pos[]): void {
    const a = this.host.world(from, CHEST);
    tiles.forEach((p, i) => {
      const b = this.host.world(p, CHEST);
      const dir = b.clone().sub(a).setY(0).normalize();
      this.slash(b, dir, SAW, i * 0.06, i % 2 === 1);
      this.hitSpark(b, SAW, i * 0.06 + 0.08);
    });
    this.pluses(this.host.world(from, TOP), 4, 0.8, 0.15);
    this.host.shake(0.05);
  }

  /** S2 Harm chainsaw: สไลด์ (ฝุ่นตามทาง) ชนเป้า ประกายใหญ่ */
  chainsawSlide(from: Pos, land: Pos, hit?: Pos): void {
    const T = MESU_DASH.time;
    this.dust(this.host.world(from, TOP), 8, 0.4, 0.5, 0, ["#c9b79c", "#8d7b63"]);
    if (!hit) return;
    const b = this.host.world(hit, CHEST);
    const dir = b.clone().sub(this.host.world(land, CHEST)).setY(0).normalize();
    this.slash(b, dir, SAW, T);
    this.hitSpark(b, SAW, T + 0.05, true);
    setTimeout(() => this.host.shake(0.08), T * 1000);
  }

  /** Ult Harm chainsaw: ฟันกากบาทใส่เป้าหลายที + ประกายใหญ่ + จอสั่น */
  chainsawUlt(from: Pos, target: Pos): void {
    const a = this.host.world(from, CHEST);
    const b = this.host.world(target, CHEST);
    const dir = b.clone().sub(a).setY(0).normalize();
    for (let i = 0; i < 5; i++) {
      this.slash(b, dir, SAW, i * 0.09, i % 2 === 1);
      this.hitSpark(b, i % 2 ? "#ffd60a" : SAW, i * 0.09 + 0.05, i === 4);
    }
    this.ring(this.host.world(target, TOP), 0.3, 1.3, 0.4, 0.4, SAW);
    setTimeout(() => this.host.shake(0.12), 400);
  }

  /** S1 Bluescape (คนเก่งออกแรงน้อย): พิมพ์โน้ตบุ๊ก (ท่าอยู่ใน BoardView3D) → พิกเซลฟ้าลอยจากจอ → ออร่า 3 ชั้น (ได้ 3 stack) */
  blueS1(from: Pos): void {
    const c = this.host.world(from, TOP);
    const face = this.host.facing?.() ?? new THREE.Vector3(0, 0, 1);
    const at = c.clone().addScaledVector(face, 0.55).setY(TOP + 0.55);
    for (let i = 0; i < 4; i++) this.dust(at, 5, 0.25, 0.7, i * 0.22, [BLUE, "#7cd4ff", "#d8f3ff", "#ffffff"]);
    for (let i = 0; i < 3; i++) this.ring(c.clone().setY(TOP + i * 0.35), 0.9, 0.4, 0.5, 0.75 + i * 0.12, BLUE);
    this.glow(at, 1.0, 1.0, 0, "#4fc3ff");
  }

  /** S2 Bluescape: จรวดพุ่งขึ้นจากจุดเดิม พื้นแตกเป็นวง เศษหินกระเด็น → ลงพื้นที่ใหม่มีฝุ่น */
  blueS2(from: Pos, land: Pos): void {
    const a = this.host.world(from, TOP);
    const b = this.host.world(land, TOP);
    const T = BLUE_ROCKET.time;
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
    this.add(g, 1.7, (t) => {
      const up = ease(clamp01(t / 0.08));
      const down = clamp01((t - 0.8) / 0.2);
      for (const { m, s } of rocks) m.position.y = -s + (s * 1.35) * up - s * 1.5 * down;
    }, mats);
    const cm = new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false });
    const crack = new THREE.Mesh(tileGeo, cm);
    crack.position.copy(a).setY(TOP + 0.03);
    crack.scale.setScalar(1.3);
    this.add(crack, 1.7, (t) => { cm.opacity = t < 0.75 ? 0.9 : 0.9 * (1 - (t - 0.75) / 0.25); }, [cm]);
    this.dust(a, 14, 0.9, 0.9, 0, ["#b5a88f", "#8d7b63", "#cbbd9f"]);
    this.dust(a, 10, 0.7, 1.2, 0.1, ["#e8e2d6", "#cfc8ba"]);
    this.glow(a.clone().setY(TOP + 0.2), 1.6, 0.45);
    this.host.shake(0.08);
    this.dust(b, 10, 0.6, 0.5, T, ["#d8ccb4", "#b5a88f"]);
    this.dust(b, 6, 0.8, 0.7, T, ["#e8e2d6", "#cfc8ba"]);
    setTimeout(() => this.host.shake(0.06), T * 1000);
  }

  /** Ult Bluescape: ลำแสงฟ้าขาวยิงจากจอโน้ตบุ๊ก + วงแหวนพิกเซลวิ่งตามลำ + เศษพิกเซลกระจาย */
  blueUlt(from: Pos, tiles: Pos[]): void {
    if (!tiles.length) return;
    const a = this.host.world(from, CHEST);
    const pts = tiles.map((p) => this.host.world(p, CHEST));
    const center = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    const far = pts.reduce((m, p) => (p.distanceTo(a) > m.distanceTo(a) ? p : m), pts[0]);
    const alongX = Math.abs(center.x - a.x) > Math.abs(center.z - a.z);
    const end = far.clone();
    if (alongX) end.z = center.z; else end.x = center.x;
    const dir = new THREE.Vector3(alongX ? Math.sign(end.x - a.x) : 0, 0, alongX ? 0 : Math.sign(end.z - a.z));
    const start = a.clone().addScaledVector(dir, 0.55); // หน้าจอโน้ตบุ๊ก
    end.addScaledVector(dir, 0.5);
    const len = start.distanceTo(end);
    const WAIT = 0.18; // หันจอ + ชาร์จก่อนยิง
    const DUR = 0.95;
    const pw = (t: number) => (t < 0.12 ? t / 0.12 : 1 - clamp01((t - 0.65) / 0.35));

    const layers: [number, string, number][] = [[0.46, BLUE, 0.35], [0.3, "#4fd2ff", 0.7], [0.16, "#ffffff", 1]];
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
    this.add(g, DUR, (t, sec) => {
      const w = pw(t) * (1 + 0.08 * Math.sin(sec * 50));
      const l = len * ease(clamp01(t / 0.15));
      for (const m of beams) { m.scale.set(m.userData.r * w, m.userData.r * w, l); m.position.z = l / 2; }
      mats.forEach((m, i) => { m.opacity = layers[i][2] * Math.min(1, pw(t) * 1.5); });
    }, mats, WAIT);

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
      this.add(hoop, k ? 0.65 : DUR, (t, sec) => {
        const r = k ? 0.42 + 0.22 * t : 0.5 + 0.08 * Math.sin(sec * 14);
        cubes.forEach((c, i) => c.position.set(Math.cos((i / n) * TAU + sec * 2) * r, Math.sin((i / n) * TAU + sec * 2) * r, 0));
        if (k) hoop.position.copy(start).lerp(end, 0.1 + 0.85 * t);
        m.opacity = 0.95 * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
      }, [m], WAIT + (k ? (k - 1) * 0.13 + 0.05 : 0));
    }
    // เศษพิกเซลกระจายออกข้างลำแสง
    const pm = ["#ffffff", "#7cd4ff", BLUE].map((c) => flat(c, 1));
    const bits = new THREE.Group();
    const sideV = new THREE.Vector3(-dir.z, 0, dir.x);
    const list = Array.from({ length: 40 }, (_, i) => {
      const c = new THREE.Mesh(cubeGeo, pm[i % 3]);
      const p0 = start.clone().lerp(end, i < 12 ? 0 : Math.random());
      const v = sideV.clone().multiplyScalar((Math.random() - 0.5) * 2.6).addScaledVector(dir, Math.random() * 1.6).setY((Math.random() - 0.3) * 1.6);
      c.renderOrder = 10;
      bits.add(c);
      return { c, p0, v, s: 0.05 + Math.random() * 0.06 };
    });
    this.add(bits, DUR, (t) => {
      for (const b of list) { b.c.position.copy(b.p0).addScaledVector(b.v, ease(t)); b.c.scale.setScalar(b.s * (1 - t)); }
    }, pm, WAIT);
    this.glow(start, 2.2, 0.8, WAIT, "#6fd6ff");
    this.tileFlash(from, tiles, [BLUE, "#a8d8ff"], 0.6, WAIT, 0.6);
    setTimeout(() => this.host.shake(0.14), WAIT * 1000);
  }

  /** S1 Titan Kay (ยั่วยุ): คลื่นเสียงคำรามสีแดงไปตามแนว + ช่องแดงเด้ง */
  kayS1(from: Pos, tiles: Pos[]): void {
    const c = this.host.world(from, TOP);
    for (let i = 0; i < 3; i++) this.ring(c, 0.3, 2.2, 0.5, i * 0.12, "#e63946");
    this.tileFlash(from, tiles, ["#e63946", "#ffb4a2"], 0.6, 0.1, 0.6);
    for (const p of tiles) this.hitSpark(this.host.world(p, CHEST), "#e63946", 0.2 + Math.random() * 0.15);
    this.host.shake(0.07);
  }

  /** S2 Titan Kay (unstoppable): สายฟ้ากับประกายไฟระเบิดที่เท้า (ค้างต่อด้วย footSparks) */
  kayS2(from: Pos): void {
    const c = this.host.world(from, TOP);
    this.dust(c, 18, 0.8, 0.8, 0, ["#ff8c1a", "#ffd45e", "#fff3c4"]);
    this.ring(c, 0.3, 1.3, 0.45, 0, "#ffa41b");
    this.ring(c, 0.3, 1.0, 0.45, 0.12, "#9fdcff");
    this.glow(c.clone().setY(TOP + 0.2), 1.8, 0.5, 0, "#ffb347");
    this.host.shake(0.06);
  }

  /** Ult Titan Kay (ล้างบาง): เปลวดำม่วงระเบิดออก (ค้างต่อด้วย darkFlames) */
  kayUlt(from: Pos): void {
    const c = this.host.world(from, TOP);
    this.dust(c, 26, 1.0, 1.0, 0, ["#2a1038", "#5b2378", "#b0307a", "#ff9d2e"]);
    this.ring(c, 0.3, 2.4, 0.55, 0, "#5b2378");
    this.ring(c, 0.3, 1.7, 0.5, 0.12, "#ffb020");
    this.glow(c.clone().setY(TOP + 0.7), 3, 0.5, 0, "#a040ff");
    this.host.shake(0.14);
  }

  /** ขยับพายุ (ฮิอิโระ) / สั่งตุ๊กตาเดิน (Ariana): วงที่จุดใหม่ */
  zoneMove(to: Pos, kind: "storm" | "doll"): void {
    const c = this.host.world(to, TOP);
    if (kind === "storm") {
      this.ring(c, 0.3, 2.2, 0.45, 0, PINK);
      this.pantyBurst(c.clone().setY(TOP + 0.4), 5, 1.2, 0.6, 0, 0.8);
    } else {
      this.smoke(c, 6);
      this.ring(c, 0.3, 1.4, 0.4, 0, CURSE);
    }
  }

  /** S1 Harm ยืดหด: วงส้มขยายรอบตัว + ฝุ่นส้มลอย */
  stretchFree(from: Pos): void {
    const c = this.host.world(from, TOP);
    this.ring(c, 0.3, 1.4, 0.45, 0, STRETCH);
    this.dust(c, 10, 0.5, 0.7, 0, [STRETCH, "#ffd29d"]);
  }

  /** S2 Harm ยืดหด: พวก = ลูกเขียว + บวกเขียว · ศัตรู = ลูกส้ม + ประกาย (ตัวพุ่งตามไป) */
  stretchLove(from: Pos, target: Pos, ally: boolean): void {
    const a = this.host.world(from, CHEST);
    const b = this.host.world(target, CHEST);
    this.bolt(a, b, ally ? HEAL : STRETCH, 0.25);
    if (ally) this.pluses(this.host.world(target, TOP), 5, 0.8, 0.25);
    else this.hitSpark(b, STRETCH, 0.25, true);
  }

  /** Ult Harm ยืดหด: ช่อง 7×7 เด้งสีของบัฟ + วงใหญ่ + ฝุ่นลอย */
  stretchUlt(from: Pos, tiles: Pos[], color: string): void {
    const c = this.host.world(from, TOP);
    this.tileFlash(from, tiles, [color, "#fff3e0"], 0.7, 0, 0.5);
    this.ring(c, 0.3, 3.2, 0.6, 0, color);
    this.dust(c, 16, 1.2, 1.0, 0.05, [color, "#ffffff"]);
    this.glow(c.clone().setY(TOP + 0.6), 2.2, 0.35);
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

/** เกราะทองปังโกะ (Ult): ชิ้นเกราะลอยเข้ามาสวมทีละชิ้น แล้วค้างไว้จนบัฟหมด */
export function goldArmor(): Deco {
  const g = new THREE.Group();
  const parts = pangkoArmor();
  for (const p of parts) { p.g.visible = false; g.add(p.g); }
  let t0 = 0;
  return deco(g, (now) => {
    t0 ||= now;
    parts.forEach((p, i) => {
      const t = clamp01((now - t0 - 0.1 - i * 0.09) / 0.22);
      p.g.visible = t > 0;
      p.g.position.copy(p.from).multiplyScalar(1 - ease(t));
    });
  }, []);
}

/** Bluescape: แขน + โน้ตบุ๊กตอนใช้สกิล · type = มือพิมพ์สลับกัน */
export function blueHands(kind: "type" | "blast" | "ride"): Deco {
  const { g, hands } = bluePose(kind);
  return deco(g, (sec) => {
    if (kind === "type") hands.forEach((h, i) => { h.position.y = 0.03 * Math.max(0, Math.sin(sec * 26 + i * Math.PI)); });
  }, []);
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
  return deco(g, (sec) => {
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
  }, mats);
}

/** สายฟ้าหยัก: แท่งบาง ๆ ต่อกันจากจุดหนึ่งไปอีกจุด */
function zigzag(a: THREE.Vector3, b: THREE.Vector3, n: number, amp: number, w: number, m: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  let p = a.clone();
  for (let i = 1; i <= n; i++) {
    const q = a.clone().lerp(b, i / n);
    if (i < n) q.add(new THREE.Vector3((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp));
    const s = new THREE.Mesh(cubeGeo, m);
    s.position.copy(p).lerp(q, 0.5);
    s.scale.set(w, p.distanceTo(q) + w * 0.5, w);
    s.quaternion.setFromUnitVectors(UP, q.clone().sub(p).normalize());
    s.renderOrder = 5;
    g.add(s);
    p = q;
  }
  return g;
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
    const a = (i / 21) * TAU, b = a + 0.5 + Math.random() * 0.5;
    const z = zigzag(new THREE.Vector3(Math.cos(a) * 0.6, 0.06, Math.sin(a) * 0.6),
      new THREE.Vector3(Math.cos(b) * 0.8, 0.3 + Math.random() * 0.45, Math.sin(b) * 0.8), 5, 0.17, 0.038, mats[i % 3]);
    g.add(z);
    return z;
  });
  const bits = Array.from({ length: 18 }, (_, i) => {
    const m = new THREE.Mesh(cubeGeo, mats[i % 2]);
    g.add(m);
    return { m, ph: (i * 0.29) % 1, a: i * 2.4 };
  });
  return deco(g, (sec) => {
    ringM.opacity = 0.35 + 0.2 * Math.sin(sec * 9);
    const f = Math.floor(sec * 10);
    bolts.forEach((b, i) => { b.visible = (f * 7 + i * 5) % 5 < 2; });
    for (const b of bits) {
      const u = (sec * 0.8 + b.ph) % 1;
      b.m.position.set(Math.cos(b.a) * (0.62 + 0.25 * u), 0.05 + u * 0.95, Math.sin(b.a) * (0.62 + 0.25 * u));
      b.m.scale.setScalar(0.1 * (1 - u));
    }
  }, [...mats, ringM]);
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
    const z = zigzag(V3(s * 0.55, y, 0.2), V3(s * (i % 3 ? 0.05 : 0.3), y - 0.12 + (i % 4) * 0.07, 0.34), 5, 0.13, 0.024, boltM[i % 4 === 3 ? 1 : 0]);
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
  return deco(g, (sec) => {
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
    bolts.forEach((b, i) => { b.visible = (f * 5 + i * 7) % 5 < 2; });
    sprite.scale.set(0.9 + 0.1 * Math.sin(sec * 10), 0.3, 1);
    for (const r of rocks) {
      r.m.position.set(Math.cos(r.a + sec * 0.7) * 0.85, 0.7 + 0.35 * Math.sin(sec * 1.3 + r.a * 2), Math.sin(r.a + sec * 0.7) * 0.7);
      r.m.rotation.set(sec, sec * 1.4, 0);
      r.m.scale.setScalar(r.s);
    }
  }, [...mats, ...boltM, eyeM, rockM, mat]);
}

/** บัฟ S1 ฮิอิโระ: กางเกงใน 2 ตัวลอยวนข้างตัว */
export function pantyOrbit(h: number): Deco {
  const { mats, band, ink, all } = pantyMats();
  const g = new THREE.Group();
  const ps = [0, 1].map((i) => {
    const p = panty(mats[i ? 1 : 5], band, ink);
    p.scale.setScalar(1.3);
    g.add(p);
    return p;
  });
  g.position.y = h - 0.1;
  return deco(g, (sec) => {
    ps.forEach((p, i) => {
      const a = sec * 1.8 + i * Math.PI;
      p.position.set(Math.cos(a) * 0.45, Math.sin(sec * 3 + i * 2) * 0.06, Math.sin(a) * 0.4);
      p.rotation.set(-0.7, 0, Math.sin(sec * 4 + i) * 0.35);
    });
  }, all);
}

/** พายุกางเกงในที่ค้างบนกระดาน (Ult ฮิอิโระ 3 เทิร์น): ลมหมุนโปร่ง ๆ ทรงกรวย + กางเกงในวนขึ้นเป็นเกลียว */
export function stormDeco(): Deco {
  const g = new THREE.Group();
  const windM = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const floorM = flat(PINK, 0.18);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32).rotateX(-Math.PI / 2), floorM);
  floor.position.y = 0.05;
  g.add(floor);
  // ชั้นลมหมุน: ส่วนโค้งเปิด (ไม่ใช่วงเต็ม) จะได้เห็นว่ามันหมุน
  const layers = Array.from({ length: 6 }, (_, i) => {
    const r = 0.3 + i * 0.22;
    const l = new THREE.Group();
    for (const off of [0, Math.PI]) {
      const arc = new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r, 24, 1, off, Math.PI * 0.9).rotateX(-Math.PI / 2), windM);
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
  return deco(g, (sec) => {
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
  }, [windM, floorM, ...all]);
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
  return deco(g, (sec) => {
    eye.position.y = Math.sin(sec * 2.5) * 0.03;
    const blink = sec % 2.6 < 0.12;
    eye.scale.set(1, blink ? 0.15 : 1, 1);
    p.position.x = Math.sin(sec * 0.9) * 0.05;
  }, [iris, pupil, ink]);
}

/** บัฟ Ult เมซู: งูตาแดง 5 หัวงอกจากผม ส่ายไปมา + ประกายเขียว */
export function hairSnakes(h: number): Deco {
  const m = snakeMats(true);
  const spark = toon("#d9ff8a");
  const g = new THREE.Group();
  const bases: [number, number][] = [[-0.17, -0.05], [0, -0.14], [0.17, -0.05], [-0.09, 0.1], [0.09, 0.1]];
  const snakes = bases.map(([x, z], i) => {
    const out = new THREE.Vector3(x, 0, z).normalize();
    const segs = Array.from({ length: 5 }, (_, j) => {
      const sg = outlined(cubeGeo, j % 2 ? m.dark : m.body, m.ink, 1.2);
      sg.scale.setScalar(0.1 - j * 0.008);
      g.add(sg);
      return sg;
    });
    const head = snakeHead(m, 0.85);
    g.add(head.g);
    return { x, z, out, segs, head, ph: i * 1.3, tall: 0.5 + (i % 3) * 0.08 };
  });
  const sparks = Array.from({ length: 6 }, (_, i) => {
    const sp = new THREE.Mesh(cubeGeo, spark);
    g.add(sp);
    return { sp, a: (i / 6) * TAU, ph: i * 0.37 };
  });
  g.position.y = h - 0.2;
  let t0 = -1;
  const pos = (s: (typeof snakes)[number], k: number, sec: number) => {
    const sway = Math.sin(sec * 2.6 + s.ph) * 0.06 * k;
    return new THREE.Vector3(
      s.x + s.out.x * (0.22 * k * k) + sway * s.out.z,
      s.tall * k,
      s.z + s.out.z * (0.22 * k * k) - sway * s.out.x,
    );
  };
  return deco(g, (sec) => {
    if (t0 < 0) t0 = sec;
    const grow = Math.min(1, (sec - t0) / 0.5);
    g.scale.setScalar(ease(grow));
    for (const s of snakes) {
      s.segs.forEach((sg, j) => sg.position.copy(pos(s, (j / 5) * 0.95, sec)));
      const tip = pos(s, 1, sec);
      s.head.g.position.copy(tip);
      s.head.g.quaternion.setFromUnitVectors(X_AXIS, tip.clone().sub(pos(s, 0.9, sec)).add(new THREE.Vector3(s.out.x * 0.1, 0, s.out.z * 0.1)).normalize());
      s.head.jaw(Math.max(0, Math.sin(sec * 3 + s.ph * 2)) * 0.8);
    }
    for (const q of sparks) {
      const u = (sec * 0.5 + q.ph) % 1;
      q.sp.position.set(Math.cos(q.a + sec) * 0.45, -0.6 + u * 1.2, Math.sin(q.a + sec) * 0.45);
      q.sp.scale.setScalar(0.06 * Math.sin(u * Math.PI));
      q.sp.rotation.set(sec * 3, sec * 2, 0);
    }
  }, [...m.all, spark]);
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
  return deco(g, (sec) => {
    mugs.forEach((mg, i) => {
      const a = sec * 1.5 + (i / 3) * TAU;
      mg.position.set(Math.cos(a) * 0.5, Math.sin(sec * 3 + i * 2) * 0.05, Math.sin(a) * 0.45);
      mg.rotation.set(0, -a, Math.sin(sec * 4 + i) * 0.25);
    });
  }, mm.all);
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
  return deco(g, (sec) => {
    for (const q of ps) {
      const u = (sec * 0.4 + q.ph) % 1;
      q.p.position.set(Math.cos(q.a) * 0.42, 0.1 + u * 1.1, Math.sin(q.a) * 0.42);
      q.p.scale.setScalar(0.7 * Math.sin(u * Math.PI));
    }
  }, [m, ink]);
}

/** Ult เยลโลว์สเคป (3 เทิร์น ตีได้โล่): เกลียวลมทองหมุนรอบตัวบาง ๆ + ฟองลอย */
export function boozeSwirl(): Deco {
  const mat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const foam = toon(FOAM);
  const g = new THREE.Group();
  const layers = [0, 1, 2].map((i) => {
    const l = new THREE.Mesh(new THREE.RingGeometry(0.42 + i * 0.04, 0.52 + i * 0.04, 20, 1, i * 2, Math.PI * 1.1).rotateX(-Math.PI / 2), mat);
    l.position.y = 0.15 + i * 0.35;
    g.add(l);
    return l;
  });
  const bubbles = Array.from({ length: 5 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, foam);
    g.add(b);
    return { b, a: (i / 5) * TAU, ph: i / 5 };
  });
  return deco(g, (sec) => {
    layers.forEach((l, i) => { l.rotation.y = sec * (2.2 + i * 0.6) * (i % 2 ? -1 : 1); });
    mat.opacity = 0.4 + 0.15 * Math.sin(sec * 3);
    for (const q of bubbles) {
      const u = (sec * 0.5 + q.ph) % 1;
      q.b.position.set(Math.cos(q.a + sec * 0.7) * 0.38, 0.1 + u * 1.2, Math.sin(q.a + sec * 0.7) * 0.38);
      q.b.scale.setScalar(0.06 * Math.sin(u * Math.PI));
    }
  }, [mat, foam]);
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
  return deco(g, (sec) => {
    flower.rotation.y = sec * 0.2;
    flower.position.y = Math.sin(sec * 1.8) * 0.015;
  }, m.all);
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
  return deco(g, (sec) => {
    flower.rotation.y = sec * 0.25;
    flower.position.y = Math.sin(sec * 1.6) * 0.02;
    glowM.opacity = 0.18 + Math.sin(sec * 2) * 0.06;
  }, [...m.all, glowM]);
}

// ---------- ของค้างของ 4 ตัวใหม่ ----------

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
    return { b, x: (Math.random() * 2 - 1) * (rx + 0.4), z: (Math.random() * 2 - 1) * (ry + 0.4), ph: Math.random(), sp: 0.25 + Math.random() * 0.2 };
  });
  g.position.y = TOP + 0.02;
  return deco(g, (sec) => {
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
  }, [...m.all, fm]);
}

const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
const gemGeo = new THREE.OctahedronGeometry(0.15);

let curtainTex: THREE.CanvasTexture | null = null;
/** ม่านแสง: ทึบที่พื้น จางขึ้นบน + ริ้วแสงแนวตั้ง (ต่อกันได้แนวนอน) */
function curtainTexture(): THREE.CanvasTexture {
  if (curtainTex) return curtainTex;
  const W = 128, H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const a = (x / W) * Math.PI * 2;
    const wave = 0.5 + 0.25 * Math.sin(a * 2) + 0.15 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9 + 2);
    for (let y = 0; y < H; y++) {
      const up = 1 - y / (H - 1); // 0 = พื้น
      const o = clamp01(1 - up / (0.45 + 0.55 * wave)) ** 1.3;
      const i = (y * W + x) * 4;
      img.data.set([255, 235 + 20 * wave, 170 + 85 * (1 - up) * wave, 235 * o], i);
    }
  }
  g.putImageData(img, 0, 0);
  curtainTex = new THREE.CanvasTexture(c);
  curtainTex.wrapS = THREE.RepeatWrapping;
  return curtainTex;
}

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
  const wallM = new THREE.MeshBasicMaterial({ map: tex, color: "#ffae00", transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.Group();

  // ช่องขอบเรียงตามเข็ม → ลายเพชรสว่างไล่กันเป็นวง
  const gems: { m: THREE.Mesh; i: number }[] = [];
  const side = r * 2;
  for (let i = 0; i < side * 4; i++) {
    const k = i % side;
    const [dx, dz] = [[-r + k, -r], [r, -r + k], [r - k, r], [-r, r - k]][Math.floor(i / side)];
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
  const x0 = Math.max(-e, -0.5 - center.x), x1 = Math.min(e, MAP_WIDTH - 0.5 - center.x);
  const z0 = Math.max(-e, -0.5 - center.y), z1 = Math.min(e, MAP_HEIGHT - 0.5 - center.y);
  const walls: THREE.Mesh[] = [];
  const edge = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.abs(bx - ax) + Math.abs(bz - az);
    const horiz = az === bz;
    const bar = outlined(cubeGeo, railM, ink, 1);
    bar.children[0].scale.set(1 + 0.05 / len, 1.5, 1.5);
    bar.scale.set(len, 0.07, 0.08);
    const geo = new THREE.PlaneGeometry(len, 1).translate(0, 0.5, 0)
      .rotateX((horiz ? az : ax) > 0 ? 1.25 : -1.25); // เอนออกนอกวง กล้องมองจากบนจะได้เห็นม่าน
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 3.5);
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
  for (const [x, z] of [[-e, -e], [e, -e], [e, e], [-e, e]]) {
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
    const [x, z] = [[s, -e], [e, s], [s, e], [-e, s]][i % 4];
    b.visible = x >= x0 && x <= x1 && z >= z0 && z <= z1;
    g.add(b);
    return { b, x, z, ph: Math.random(), sp: 0.22 + Math.random() * 0.2 };
  });

  g.position.y = TOP + 0.02;
  let born = 0, last = 0, power = 0;
  return deco(g, (sec) => {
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
      q.b.position.set(q.x + Math.sin(sec * 1.3 + q.ph * 9) * 0.14, 0.1 + u * 1.3, q.z + Math.cos(sec * 1.1 + q.ph * 7) * 0.14);
      q.b.rotation.set(sec * 2 + q.ph * 6, sec + q.ph * 4, 0);
      q.b.scale.setScalar(grow * (0.4 + 0.6 * power) * 0.075 * Math.sin(u * Math.PI));
    }
  }, [tileM, gemM, railM, darkM, lightM, ink, wallM]);
}

/** ตุ๊กตาคำสาปของ Ariana: ตุ๊กตาผ้าม่วง ตากระดุม รอยเย็บ ลอยโยกเยก + วงม่วงที่พื้น */
export function dollDeco(): Deco {
  const cloth = toon("#7b4fa8");
  const dark = toon("#3d2257");
  const btn = toon("#f1e9ff");
  const red = toon("#e63946");
  const ink = inkMat();
  const glowM = flat(CURSE, 0.25);
  const g = new THREE.Group();
  const doll = new THREE.Group();
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = outlined(new THREE.BoxGeometry(w, h, d), m, ink, 1.12);
    b.position.set(x, y, z);
    doll.add(b);
    return b;
  };
  box(0.3, 0.32, 0.2, cloth, 0, 0.3, 0); // ตัว
  box(0.36, 0.32, 0.3, cloth, 0, 0.62, 0); // หัว
  box(0.1, 0.24, 0.1, cloth, -0.2, 0.32, 0).rotation.z = 0.5; // แขน
  box(0.1, 0.24, 0.1, cloth, 0.2, 0.32, 0).rotation.z = -0.5;
  box(0.1, 0.16, 0.1, dark, -0.08, 0.08, 0); // ขา
  box(0.1, 0.16, 0.1, dark, 0.08, 0.08, 0);
  box(0.08, 0.08, 0.03, btn, -0.08, 0.66, 0.16); // ตากระดุม
  box(0.08, 0.08, 0.03, btn, 0.08, 0.66, 0.16);
  box(0.16, 0.025, 0.03, red, 0, 0.55, 0.16); // ปากเย็บ
  box(0.03, 0.2, 0.03, red, 0.04, 0.3, 0.11); // รอยเย็บกลางตัว
  doll.scale.setScalar(1.4);
  g.add(doll);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32).rotateX(-Math.PI / 2), glowM);
  floor.position.y = 0.01;
  g.add(floor);
  g.position.y = TOP + 0.02;
  return deco(g, (sec) => {
    doll.position.y = 0.12 + Math.sin(sec * 2.2) * 0.06;
    doll.rotation.z = Math.sin(sec * 1.7) * 0.15;
    doll.rotation.y = Math.sin(sec * 0.6) * 0.5;
    glowM.opacity = 0.18 + Math.sin(sec * 2.5) * 0.07;
  }, [cloth, dark, btn, red, ink, glowM]);
}

/** เงาของ Ariana (S2): ร่างเดียวกับตัวจริงแต่เป็นม่วงดำทั้งตัว + ควันม่วงลอยขึ้น (body = โมเดลที่ตั้งขนาด/เอนแล้ว) */
export function shadowDeco(body: THREE.Object3D): Deco {
  const m = new THREE.MeshLambertMaterial({ color: "#3a1a5c", emissive: "#160824", transparent: true, opacity: 0.92 });
  const poolM = flat("#241038", 0.5);
  const wispM = flat("#4a2470", 0.7);
  const g = new THREE.Group();
  body.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = m; o.castShadow = false; } });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), poolM);
  pool.position.y = 0.02;
  g.add(body, pool);
  const wisps = Array.from({ length: 10 }, (_, i) => {
    const w = new THREE.Mesh(cubeGeo, wispM);
    g.add(w);
    return { w, a: i * 2.4, ph: (i * 0.37) % 1 };
  });
  g.position.y = TOP;
  g.userData.body = body; // BoardView3D หมุนให้หันหน้าทางเดียวกับตัวละคร
  return deco(g, (sec) => {
    m.opacity = 0.88 + Math.sin(sec * 4) * 0.07;
    for (const q of wisps) {
      const u = (sec * 0.45 + q.ph) % 1;
      q.w.position.set(Math.cos(q.a + u) * 0.5, 0.05 + u * 1.2, Math.sin(q.a + u) * 0.4);
      q.w.scale.setScalar(0.11 * Math.sin(u * Math.PI) + 0.001);
      q.w.rotation.y = sec + q.a;
    }
  }, [m, poolM, wispM]);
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
  return deco(g, (sec) => {
    m.opacity = 0.4 + Math.sin(sec * 2) * 0.05;
  }, [m, edge]);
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
  return deco(g, (sec) => {
    ring.rotation.y = sec * 0.6;
    ringM.opacity = 0.45 + Math.sin(sec * 3) * 0.15;
    for (const q of flakes) {
      const a = sec * 1.3 + q.ph;
      q.f.position.set(Math.cos(a) * 0.5, 0.5 + Math.sin(sec * 2 + q.ph) * 0.25, Math.sin(a) * 0.5);
      q.f.rotation.set(0.6, sec * 2, 0);
    }
  }, [ringM, ...m.all]);
}

/** โดน Ariana ควบคุม: วงม่วงหมุนเหนือหัว + ตาแดงตรงกลาง */
export function charmHalo(h: number): Deco {
  const ringM = toon(CURSE);
  const eyeM = toon("#e63946");
  const ink = inkMat();
  const g = new THREE.Group();
  const ring = outlined(new THREE.TorusGeometry(0.22, 0.035, 6, 20).rotateX(Math.PI / 2), ringM, ink, 1.3);
  const eye = outlined(new THREE.OctahedronGeometry(0.07, 0), eyeM, ink, 1.3);
  eye.position.y = 0.12;
  g.add(ring, eye);
  g.position.y = h + 0.1;
  return deco(g, (sec) => {
    ring.rotation.y = sec * 2;
    eye.position.y = 0.12 + Math.sin(sec * 4) * 0.03;
    eye.rotation.y = sec * 3;
  }, [ringM, eyeM, ink]);
}

/** บัฟทั่วไป (Harm ยืดหด ult / S1): วงสีที่เท้าเต้นช้า ๆ + ก้อนเล็กลอยขึ้น */
export function buffAura(color: string): Deco {
  const ringM = flat(color, 0.6);
  const bitM = toon(color);
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 20).rotateX(-Math.PI / 2), ringM);
  ring.position.y = 0.04;
  g.add(ring);
  const bits = Array.from({ length: 4 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, bitM);
    g.add(b);
    return { b, a: (i / 4) * TAU, ph: i / 4 };
  });
  return deco(g, (sec) => {
    const p = 0.5 + 0.5 * Math.sin(sec * 3);
    ring.scale.setScalar(1 + 0.08 * p);
    ringM.opacity = 0.35 + 0.3 * p;
    for (const q of bits) {
      const u = (sec * 0.5 + q.ph) % 1;
      q.b.position.set(Math.cos(q.a + sec * 0.8) * 0.34, 0.05 + u, Math.sin(q.a + sec * 0.8) * 0.34);
      q.b.scale.setScalar(0.06 * (1 - u));
    }
  }, [ringM, bitM]);
}
