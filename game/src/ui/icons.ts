// ไอคอนทั้งเกม (แทนอีโมจิ)
// - ปุ่ม/เมนู: Lucide (ISC license) — เส้นเรียบแบบแอป
// - ไอเทม/สถานะ/เหตุการณ์ในเกม: game-icons.net (CC BY 3.0 · รายชื่อผู้วาดใน src/assets/gi-credits.txt)
// ใช้ได้ 2 แบบ: ico() = SVG ใน HTML · drawIcon() = วาดลง canvas ทันที (Path2D ไม่ต้องรอโหลดรูป)
import {
  Map as LMap,
  ScrollText,
  Info,
  X,
  ShoppingCart,
  Backpack,
  Undo2,
  Square,
  Sparkles,
  MapPin,
  Check,
  Play,
  Hourglass,
  Leaf,
  Droplet,
  Globe,
  Monitor,
  Cuboid,
  Grid2x2,
  WifiOff,
  ArrowLeftRight,
  Pointer,
  CircleCheck,
  CircleX,
  Sword,
  Link,
  Snowflake,
  Volume2,
  VolumeX,
} from "lucide";
import type { Status, Unit } from "../core/types";

type LucideNode = [string, Record<string, string | number>][];

const LUCIDE: Record<string, LucideNode> = {
  map: LMap,
  log: ScrollText,
  info: Info,
  close: X,
  shop: ShoppingCart,
  bag: Backpack,
  back: Undo2,
  end: Square,
  skill: Sparkles,
  pin: MapPin,
  check: Check,
  play: Play,
  cooldown: Hourglass,
  mana: Droplet,
  online: Globe,
  local: Monitor,
  view3d: Cuboid,
  view2d: Grid2x2,
  offline: WifiOff,
  sell: ArrowLeftRight,
  tap: Pointer,
  ok: CircleCheck,
  cancel: CircleX,
  leaf: Leaf,
  attack: Sword,
  rooted: Link,
  soundOn: Volume2,
  soundOff: VolumeX,
  rootIce: Snowflake,
  rootSnow: Snowflake,
} as unknown as Record<string, LucideNode>;

// ชื่อเรียก → ไฟล์ใน assets/gi
const GI_FILE: Record<string, string> = {
  // ไอเทม
  hunterKnife: "bowie-knife",
  galeBoots: "wingfoot",
  woodShield: "round-shield",
  soulBerry: "elderberry",
  luckyCharm: "gem-pendant",
  wallBreaker: "mailed-fist",
  indigoArmor: "breastplate",
  armorBoots: "steeltoe-boots",
  lionPaw: "paw",
  forestGuard: "pine-tree",
  tycoonDice: "perspective-dice-six-faces-random",
  demonFang: "fangs",
  royalThrone: "throne-king",
  sunCloak: "cape",
  moonHalberd: "halberd",
  witchWings: "bat-wing",
  clover: "clover",
  // สถานะ
  stun: "knocked-out-stars",
  slow: "snail",
  shield: "magic-shield",
  goldStack: "two-coins",
  hiiroRapid: "lightning-trio",
  pantyMark: "underwear",
  pangkoDominant: "sunbeams",
  pangkoAromatic: "vortex",
  mesuMark: "snake",
  mesuFrenzy: "blood",
  tripleNext: "beer-stein",
  regenLost: "heart-plus",
  alcohol: "beer-bottle",
  taunted: "enrage",
  unstoppable: "moai",
  kayRage: "flame",
  antiHeal: "broken-heart",
  frostCount: "vortex",
  iceQueen: "throne-king",
  charmed: "bleeding-eye",
  spdDown: "snail",
  stretchFree: "mailed-fist",
  lingSpd: "wingfoot",
  lingAtk: "mailed-fist",
  lingHeal: "heart-plus",
  lingPen: "fangs",
  snow: "vortex",
  // เหตุการณ์ / ของบนกระดาน
  crit: "bright-explosion",
  kill: "skull-crossed-bones",
  monster: "paw-print",
  zuse: "lightning-helix",
  win: "trophy",
  storm: "tornado",
  curse: "bleeding-eye",
  blast: "spiky-explosion",
  bloom: "daisy",
  seed: "seedling",
  sun: "sun",
  tower: "castle",
  beer: "beer-stein",
  gold: "two-coins",
};

const RAW = import.meta.glob("../assets/gi/*.svg", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;
const GI: Record<string, string> = {};
for (const [name, file] of Object.entries(GI_FILE)) {
  const raw = RAW[`../assets/gi/${file}.svg`];
  // ไฟล์ game-icons = พื้นหลังดำ 1 path + ตัวไอคอน 1 path → เอาแค่ตัวไอคอน
  const d = raw
    ? [...raw.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]).filter((x) => x !== "M0 0h512v512H0z")
    : [];
  if (d.length) GI[name] = d.join(" ");
  else console.warn("ไม่มีไอคอน", name, file);
}

export type IconName = string;

export function hasIcon(name: string): boolean {
  return name in GI || name in LUCIDE;
}

/** SVG สำหรับใส่ใน HTML · สีตาม currentColor */
export function ico(name: IconName, cls = ""): string {
  const c = `ico i-${name}${cls ? " " + cls : ""}`;
  if (GI[name])
    return `<svg class="${c}" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="${GI[name]}"/></svg>`;
  const node = LUCIDE[name];
  if (!node) return "";
  const inner = node
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ")}/>`,
    )
    .join("");
  return `<svg class="${c} lu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

/** แปลง {i:ชื่อ} ในข้อความ (เช่น log จาก core) เป็นไอคอน */
export function withIcons(text: string): string {
  return text.replace(/\{i:([\w-]+)\}/g, (_, n: string) => ico(n));
}

/** ตัด {i:ชื่อ} ออก (ใช้ตอนต้องการข้อความล้วน) */
export function stripIcons(text: string): string {
  return text.replace(/\{i:[\w-]+\}\s?/g, "");
}

// ---------- วาดลง canvas ----------

const pathCache = new Map<string, Path2D>();
const n = (v: string | number | undefined) => Number(v ?? 0);

function lucidePath(name: string): Path2D {
  let p = pathCache.get(name);
  if (p) return p;
  p = new Path2D();
  for (const [tag, a] of LUCIDE[name]) {
    if (tag === "path") p.addPath(new Path2D(String(a.d)));
    else if (tag === "circle") {
      p.moveTo(n(a.cx) + n(a.r), n(a.cy));
      p.arc(n(a.cx), n(a.cy), n(a.r), 0, Math.PI * 2);
    } else if (tag === "ellipse") {
      p.moveTo(n(a.cx) + n(a.rx), n(a.cy));
      p.ellipse(n(a.cx), n(a.cy), n(a.rx), n(a.ry), 0, 0, Math.PI * 2);
    } else if (tag === "rect") p.roundRect(n(a.x), n(a.y), n(a.width), n(a.height), n(a.rx));
    else if (tag === "line") {
      p.moveTo(n(a.x1), n(a.y1));
      p.lineTo(n(a.x2), n(a.y2));
    } else if (tag === "polyline" || tag === "polygon") {
      const pts = String(a.points)
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      p.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
      if (tag === "polygon") p.closePath();
    }
  }
  pathCache.set(name, p);
  return p;
}

/** วาดไอคอนกึ่งกลางที่ (cx,cy) ขนาด size px · halo = ขอบสีรอบไอคอนให้อ่านง่ายบนพื้นลาย */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  name: IconName,
  cx: number,
  cy: number,
  size: number,
  color: string,
  halo?: string,
): void {
  ctx.save();
  if (GI[name]) {
    let p = pathCache.get(name);
    if (!p) {
      p = new Path2D(GI[name]);
      pathCache.set(name, p);
    }
    const k = size / 512;
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(k, k);
    if (halo) {
      ctx.lineJoin = "round";
      ctx.lineWidth = 56;
      ctx.strokeStyle = halo;
      ctx.stroke(p);
    }
    ctx.fillStyle = color;
    ctx.fill(p);
  } else if (LUCIDE[name]) {
    const p = lucidePath(name);
    const k = size / 24;
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(k, k);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (halo) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = halo;
      ctx.stroke(p);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke(p);
  }
  ctx.restore();
}

/** ข้อความมีไอคอนนำหน้า กึ่งกลางที่ (cx,cy) · ใช้ ctx.font ที่ตั้งไว้ */
export function fillIconText(
  ctx: CanvasRenderingContext2D,
  name: IconName,
  text: string,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const gap = size * 0.25;
  const w = size + gap + ctx.measureText(text).width;
  const x0 = cx - w / 2;
  drawIcon(ctx, name, x0 + size / 2, cy, size, color);
  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = color;
  ctx.fillText(text, x0 + size + gap, cy);
  ctx.restore();
}

/** สถานะที่โชว์บนตัวละครบนกระดาน + สีไอคอน */
export const BOARD_STATUS: [kind: string, color: string][] = [
  ["stun", "#f4a100"],
  ["rooted", "#b08900"],
  ["rootIce", "#1f8fd6"],
  ["rootSnow", "#1f8fd6"],
  ["slow", "#5c677d"],
  ["shield", "#3a86ff"],
  ["taunted", "#d62828"],
];

/** ล็อกขาเป็นของใคร: โซ่ทอง = ปังโกะ · น้ำแข็งเกาะขา = โดน Elisia · วงเกล็ดหิมะ = Elisia ล็อกตัวเอง */
export function statusLook(st: Status): string {
  if (st.kind !== "rooted") return st.kind;
  return st.source === "elisha.s2" ? "rootIce" : st.source === "elisha.self" ? "rootSnow" : "rooted";
}

/** ไอคอนสถานะของตัวนี้ที่โชว์บนกระดาน */
export function boardStatusOf(u: Unit): [look: string, color: string][] {
  const has = new Set(u.statuses.map(statusLook));
  return BOARD_STATUS.filter(([k]) => has.has(k));
}
