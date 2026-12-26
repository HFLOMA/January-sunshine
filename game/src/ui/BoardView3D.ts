// กระดานแบบ 3D voxel (Three.js) · ใช้ข้อมูลเดียวกับ BoardView 2D (Highlights)
// ธีม: ทางเดินหินกลางทุ่งหญ้า · ระหว่างเลนเป็นแม่น้ำ มีสะพานไม้ · มอนกลางอยู่บนเกาะหิน · แดดเช้าอุ่น ๆ
// ตัวละครยังเป็นรูป 2D ตั้งบนกระดาน (ทำโมเดล voxel ทีหลัง)
// กล้องมองจากหลังป้อมฝั่งเราไปตามเลน (ฝั่งเราอยู่ล่างจอเสมอ) เอียงข้างนิดเดียวให้เห็นด้านข้างบล็อก
import { SNOW_TURNS } from "../data/skills";
import * as THREE from "three";
import { CHARACTERS } from "../data/characters";
import { spawnTiles } from "../core/game";
import { hasStatus, shieldOf } from "../core/effects";
import { buildModel } from "./voxelModels";
import { makeIdle, type Idle } from "./idle";
import { BOARD_STATUS, drawIcon, fillIconText, hasIcon } from "./icons";
import { MAP_HEIGHT, MAP_WIDTH, MONSTER_SPAWNS, isWalkable, laneOf } from "../data/map";
import type { GameState, Pos, Side, TeamId, Unit } from "../core/types";
import type { Highlights } from "./BoardView";
import { Ambient, WIND, windMaterial, type AmbientSpots } from "./ambient";
import { FxLayer, pantyOrbit, stormDeco, lotusDeco, PANGKO_JUMP, goldArmor, KAY_WHIP, darkFlames, footSparks, BLUE_ROCKET, blueHands, rocketDeco, goldAura, rootChains, stunStars, type Deco, MESU_DASH, snakeEye, hairSnakes, mugOrbit, healMotes, boozeSwirl,
  type HitStyle, lotusBudDeco, snowFieldDeco, goldRingDeco, dollDeco, shadowDeco, iceBlock, frostAura, charmHalo, buffAura, LING_COLORS } from "./skillFx";

/** ความสูงผิวช่องที่เดินได้ */
const TOP = 0.5;
/** ขอบตกแต่งรอบแผนที่ (ช่อง) */
/** ทุ่งรอบสนาม (ช่อง): 1–2 ลานหญ้า + รั้ว · 3–7 แคมป์ (เต็นท์ กองไฟ ถัง เป้า) · 8+ ป่าทึบ */
const MARGIN = 12;
const FENCE = 2;
const CAMP_TO = 7;
/** วงนอกสุด: ภูเขา (ห่างขอบสนามตั้งแต่กี่ช่อง) · แม่น้ำไหลออกไปตกเป็นน้ำตกที่ตีนเขา */
const MOUNT = 9;
const TEAM_COLOR: Record<Side, string> = { A: "#3a86ff", B: "#ff006e", N: "#9a8c98" };
const YAW = 0.28;
const PITCH = 1.07;
const MIN_PPU = 24;
const MAX_PPU = 130;

const RIVER_COLS = [4, 5, 10, 11];
const BRIDGE_COLS = RIVER_COLS;
const CAMPS = new Set(MONSTER_SPAWNS.map((m) => `${m.pos.x},${m.pos.y}`));

/** สุ่มแบบคงที่ตามตำแหน่ง (แผนที่หน้าตาเหมือนเดิมทุกครั้ง) */
function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** noise นุ่ม ๆ (ตาราง 3 ช่อง) ไว้ทำความสูงภูเขาให้เป็นยอด ๆ ไม่ใช่กำแพงเรียบ */
function smoothNoise(x: number, y: number): number {
  const gx = x / 3, gy = y / 3;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(gx - ix), fy = s(gy - iy);
  const a = hash(ix, iy, 91), b = hash(ix + 1, iy, 91), c = hash(ix, iy + 1, 91), d = hash(ix + 1, iy + 1, 91);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}


/** ผิวน้ำ (ฐานของสะพานโค้ง) */
const WATER_TOP = 0.08;

/** สะพานโค้งของกำแพงป้อมช่วงข้ามแม่น้ำ: ตัวสะพานเว้าเป็นซุ้มครึ่งวง + ขอบซุ้มสีเข้ม (ทรงเหลี่ยมนิด ๆ ให้เข้ากับ voxel) */
function archBridge(width: number, height: number, stone: string, z: number, cx: number): THREE.Mesh[] {
  const r = Math.max(0.2, Math.min(width / 2 - 0.22, height - 0.2));
  const half = width / 2;
  const body = new THREE.Shape();
  body.moveTo(-half, 0);
  body.lineTo(-r, 0);
  body.absarc(0, 0, r, Math.PI, 0, true);
  body.lineTo(half, 0);
  body.lineTo(half, height);
  body.lineTo(-half, height);
  body.closePath();
  const band = new THREE.Shape();
  band.moveTo(-r - 0.12, 0);
  band.absarc(0, 0, r + 0.12, Math.PI, 0, true);
  band.lineTo(r, 0);
  band.absarc(0, 0, r, 0, Math.PI, false);
  band.closePath();
  const make = (shape: THREE.Shape, depth: number, color: THREE.ColorRepresentation) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 7 });
    geo.translate(0, 0, -depth / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, flatShading: true }));
    m.position.set(cx, WATER_TOP, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  return [make(body, 0.8, stone), make(band, 0.84, shade(stone, -0.14))];
}

/** ป้ายช่องเกิด: คริสตัลสีทีมลอยเหนือช่อง ขอบเข้ม + วงสีทีมที่พื้น (แทนไอคอนหมุดแบบแอป ให้เข้ากับฉาก voxel) */
const gemGeo = new THREE.OctahedronGeometry(0.17, 0);
const ringGeo = new THREE.RingGeometry(0.26, 0.34, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4);
const spawnMats = new Map<string, THREE.Material[]>();
function spawnArrow(team: Side): THREE.Group {
  let mats = spawnMats.get(team);
  if (!mats) {
    mats = [
      new THREE.MeshLambertMaterial({ color: TEAM_COLOR[team], flatShading: true, emissive: shade(TEAM_COLOR[team], -0.25) }),
      new THREE.MeshBasicMaterial({ color: "#2b1d0e", side: THREE.BackSide }),
      new THREE.MeshBasicMaterial({ color: TEAM_COLOR[team], transparent: true, opacity: 0.85, depthWrite: false }),
    ];
    spawnMats.set(team, mats);
  }
  const [main, ink, ring] = mats;
  const g = new THREE.Group();
  const gem = new THREE.Mesh(gemGeo, main);
  gem.scale.set(1, 1.5, 1);
  gem.position.y = 0.42;
  const edge = new THREE.Mesh(gemGeo, ink);
  edge.scale.set(1.22, 1.7, 1.22);
  edge.position.y = 0.42;
  const base = new THREE.Mesh(ringGeo, ring);
  base.position.y = 0.02;
  g.add(edge, gem, base);
  return g;
}

function shade(hex: string, amt: number): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
}

interface Box { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: THREE.Color; wind: number }
type Face = "px" | "nx" | "pz" | "nz";
type AddBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color | string, wind?: number) => void;

type Fx =
  | { kind: "flash"; tiles: Pos[]; color: string; t0: number; dur: number; obj?: THREE.Group }
  | { kind: "text"; at: Pos; text: string; color: string; size: number; t0: number; dur: number; obj?: THREE.Sprite };

interface UnitObj {
  group: THREE.Group;
  sprite: THREE.Sprite;
  /** โมเดล voxel (ถ้ามี) · หมุนหน้าเข้ากล้องเสมอ */
  model?: THREE.Group;
  key: string;
  /** ตำแหน่งที่แสดงอยู่ (เลื่อนไปหาตำแหน่งจริงแบบนุ่ม ๆ) */
  shown: THREE.Vector3;
  target: THREE.Vector3;
  /** เดินแบบกระโดดดึ๋ง ๆ ทีละช่อง: ช่องที่ยังต้องกระโดดไป */
  hops: THREE.Vector3[];
  /** จุดเริ่มของการกระโดดครั้งนี้ */
  hopFrom: THREE.Vector3;
  /** ความคืบหน้าของการกระโดดครั้งนี้ 0..1 */
  hopT: number;
  /** ยุบตัวตอนลงพื้น 1 → 0 */
  land: number;
  /** เวลา/ความสูงต่อการกระโดด 1 ครั้ง (กระโดดไกลจากสกิลใช้ค่าใหญ่กว่าเดินปกติ) */
  hopTime: number;
  hopHeight: number;
  /** ของที่ติดตัวตามสถานะ (ดาว stun, โซ่ rooted, ออร่า) */
  decos: Map<string, Deco>;
  /** กำลังเป็นหิน (พาสซีฟเมซู) */
  stone?: boolean;
  /** ท่าตี: พุ่งไปหาเป้าแล้วกลับ (ประชิด) / ถอยนิดนึง (ยิงไกล) · ท่าโดนตี: สะดุ้งถอยหลัง */
  jolt?: { dir: THREE.Vector3; t0: number; hits: number; amp: number; delay: number };
  /** เงยหน้ากระดกเบียร์ (เยลโลว์สเคป S1/S2): เวลาเริ่ม */
  chug?: number;
  /** โมเดลมอนป่า (ปูหิน/เห็ด/zuse): หายใจ ขยับก้าม/หมวก สะดุ้งตอนโดนตี */
  beast?: THREE.Group;
  /** ท่ายืนประจำตัว + เวลาของตัวเอง (หยุดเดินตอนโดน stun/แช่แข็ง/หิน) */
  idle?: Idle;
  idleT: number;
  selected?: boolean;
  wide?: boolean;
  /** Titan Kay ฟาดแส้: เวลาเริ่ม (ซ่อนสายแส้ในมือระหว่างหมุน) */
  whipT0?: number;
  /** ท่าใช้สกิลของ Bluescape: พิมพ์โน้ตบุ๊ก / หันจอยิง / ขี่จรวด */
  pose?: { kind: "type" | "blast" | "ride"; t0: number; dur: number; yaw?: number };
  /** ความสูงหัวของโมเดล (หน่วยของโมเดล ก่อนย่อขยาย) */
  headY: number;
}

/** สถานะ → ของที่ติดตัว · head = ความสูงหัว */
const DECOS: [status: string, make: (head: number) => Deco][] = [
  ["stun", (h) => stunStars(h)],
  ["rooted", () => rootChains()],
  ["pangkoAromatic", () => goldAura()],
  ["pangkoArmor", () => goldArmor()], // เกราะทองตอน Ult ปังโกะ (ไม่ใช่สถานะจริง · ใส่คู่กับ pangkoAromatic)
  ["unstoppable", () => footSparks()],
  ["kayRage", () => darkFlames()],
  ["hiiroRapid", (h) => pantyOrbit(h)],
  ["mesuMark", (h) => snakeEye(h)],
  ["mesuFrenzy", (h) => hairSnakes(h)],
  ["tripleNext", () => mugOrbit()],
  ["regenLost", () => healMotes()],
  ["alcohol", () => boozeSwirl()],
  ["frozen", () => iceBlock()], // stun จาก passive Elisia (ไม่ใช่สถานะจริง · คิดใน syncUnits)
  ["iceQueen", () => frostAura()],
  ["charmed", (h) => charmHalo(h)],
  ["stretchFree", () => buffAura("#f2a65a")],
  ["lingSpd", () => buffAura(LING_COLORS.lingSpd)],
  ["lingAtk", () => buffAura(LING_COLORS.lingAtk)],
  ["lingHeal", () => buffAura(LING_COLORS.lingHeal)],
  ["lingPen", () => buffAura(LING_COLORS.lingPen)],
];
/** ของที่ติดกับโมเดลตรงหัว (ที่เหลืออยู่ที่เท้า) */
const HEAD_DECOS = new Set(["stun", "mesuMark", "mesuFrenzy", "charmed"]);
/** Ult Harm ยืดหด: ปุ่มไหนให้บัฟอะไร */
const LING_OF: Record<string, string> = {
  "harmStretch.ult": "lingSpd", "harmStretch.ult2": "lingAtk", "harmStretch.ult3": "lingHeal", "harmStretch.ult4": "lingPen",
};

/** เวลากระโดด 1 ช่อง (วินาที) / ความสูง (หน่วยช่อง) */
const HOP_TIME = 0.2;
const HOP_HEIGHT = 0.32;
/** หน้ามอนป่าแต่ละตัวไม่ซ้ำกัน: ลำดับที่ในบรรดาชนิดเดียวกันบนแผนที่ (จุดเกิดเดิม = หน้าเดิมเสมอ) */
const monsterFace = (u: Unit) =>
  Math.max(0, MONSTER_SPAWNS.filter((m) => m.defId === u.defId).findIndex((m) => m.pos.x === u.home?.x && m.pos.y === u.home?.y)) % 4;
const MODEL_SCALE = 1.1;

/** ช่องที่เดินผ่านจาก prev ไป now (ดูจาก unit.walked) · ไม่รู้ทาง = กระโดดตรงไปทีเดียว */
function hopPath(walked: Pos[], prev: Pos, now: Pos): Pos[] {
  let i = walked.length - 1;
  while (i >= 0 && !(walked[i].x === prev.x && walked[i].y === prev.y)) i--;
  const path = walked.slice(i + 1);
  const last = path[path.length - 1];
  const steps = [prev, ...path];
  const ok = last && last.x === now.x && last.y === now.y && path.length <= 10 &&
    steps.every((p, k) => k === 0 || Math.abs(p.x - steps[k - 1].x) + Math.abs(p.y - steps[k - 1].y) === 1);
  return ok ? path : [now];
}

export class BoardView3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private camTarget = new THREE.Vector3(7.5, TOP, 9);
  private camShown = new THREE.Vector3(7.5, TOP, 9);
  private ppu = 38;
  /** ผู้เล่นซูมเองแล้ว: ไม่ปรับซูมตามขนาดจออีก */
  private userZoomed = false;
  private yaw = YAW;
  private yawShown = YAW;

  private dynamic = new THREE.Group(); // ไฮไลต์ + พื้นที่สกิล (สร้างใหม่ทุกครั้ง)
  private towersGroup = new THREE.Group();
  private units = new Map<string, UnitObj>();
  private images = new Map<string, HTMLImageElement>();
  private texCache = new Map<string, THREE.CanvasTexture>();
  private matCache = new Map<string, THREE.Material>();
  private quad = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
  private fx: Fx[] = [];
  private raf = 0;
  private raycaster = new THREE.Raycaster();
  private towerKey = "";
  private fxl: FxLayer;
  /** ตัวที่จะกระโดดไกลรอบหน้า (สกิลกระโดด) */
  private bigJumps = new Set<string>();
  /** ตัวที่กำลังพุ่งตรง (S1 เมซู) */
  private dashes = new Set<string>();
  /** ขี่จรวด (Bluescape S2) */
  private rockets = new Set<string>();
  /** พายุฮิอิโระที่ค้างบนกระดาน (zone id → โมเดล) · ขยับพายุ = เลื่อนไปช้า ๆ */
  private storms = new Map<number, Deco>();
  /** ดอกไม้ God:Generator บนกระดาน (ตาม zone id) */
  private lotuses = new Map<number, Deco>();
  /** ของค้างของพื้นที่สกิลตัวใหม่ (เกล็ดหิมะ / ตุ๊กตา / เงา) · key = ชนิด+ขนาด (ขนาดเปลี่ยน = สร้างใหม่) */
  private areaGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private zoneDecos = new Map<number, { d: Deco; key: string }>();
  /** เมล็ด/ดอกไม้ที่วาดอยู่ตอนนี้ (Ult ใช้หาจุดระเบิด เพราะ state ใหม่ลบไปแล้ว) */
  private bloomSites: { center: Pos; owner: string }[] = [];
  private lastSites: { center: Pos; owner: string }[] = [];
  private shakeAmt = 0;
  private decoCount = 0;
  /** ฉากมีชีวิต (น้ำไหล ต้นไม้ไหว ผีเสื้อ ...) · ปิดได้จากปุ่มบนขวา · จำไว้ในเครื่อง */
  private ambientOn = localStorage.getItem("js-ambient-v2") !== "0"; // ไม่เคยตั้ง = เปิด (ค่าเดียวกับ App.AMBIENT_KEY)
  private ambient!: Ambient;
  private windTime!: { value: number };
  private lastAmbient = 0;

  constructor(private canvas: HTMLCanvasElement, onReady: () => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // เงาคำนวณใหม่เฉพาะตอนมีของขยับ (ตัวละครเดิน/สถานะเปลี่ยน) ไม่ใช่ทุกเฟรม: ประหยัดที่สุดตอนเปิดฉากมีชีวิต
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.background = new THREE.Color("#2f5a2a"); // สีป่าเข้ม: ถ้าเผลอเห็นเลยขอบก็ยังดูเป็นป่า ไม่ใช่ช่องขาว

    this.setupLights();
    this.buildTerrain();
    this.scene.add(this.dynamic, this.towersGroup);
    this.fxl = new FxLayer({ scene: this.scene, world: (p, h) => this.world(p, h), shake: (k) => { this.shakeAmt = Math.max(this.shakeAmt, k); this.loop(); },
      facing: () => new THREE.Vector3(Math.sin(this.yawShown + 0.35), 0, Math.cos(this.yawShown + 0.35)) });
    if (import.meta.env.DEV) (window as unknown as { __board: unknown }).__board = this; // ทดสอบเอฟเฟกต์จาก console

    for (const def of Object.values(CHARACTERS)) {
      if (!def.art) continue;
      const img = new Image();
      img.onload = () => { this.units.forEach((u) => (u.key = "")); onReady(); };
      img.src = def.art;
      this.images.set(def.id, img);
    }

    // ซูมด้วยล้อเมาส์
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.userZoomed = true;
      this.ppu = this.clampPpu(this.ppu * (e.deltaY > 0 ? 0.9 : 1.1));
      this.updateCamera();
      this.draw();
    }, { passive: false });
  }

  // ---------- ฉาก ----------

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight("#fff6e0", "#7a9a5a", 1.6));
    const sun = new THREE.DirectionalLight("#ffe2b0", 2.4);
    sun.position.set(-10, 22, 6);
    sun.target.position.set(7.5, 0, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -20; s.right = 20; s.top = 22; s.bottom = -22; s.near = 1; s.far = 70;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);
  }

  /** พื้นทั้งหมดเป็นกล่อง voxel รวมเป็น InstancedMesh เดียว */
  private buildTerrain(): void {
    const boxes: Box[] = [];
    const add: AddBox = (x, y, z, sx, sy, sz, color, wind = WIND.none) =>
      boxes.push({ x, y, z, sx, sy, sz, color: typeof color === "string" ? new THREE.Color(color) : color, wind });
    const spots: AmbientSpots = { meadow: [], river: [], bridgePosts: [], fires: [], mapW: MAP_WIDTH, mapH: MAP_HEIGHT, bounds: { minX: -MARGIN + 1, maxX: MAP_WIDTH + MARGIN - 2, minZ: -MARGIN + 1, maxZ: MAP_HEIGHT + MARGIN - 2 } };
    /** คอลัมน์พื้นจาก -1 ถึงความสูง top */
    const column = (x: number, z: number, top: number, color: THREE.Color | string, side?: string) => {
      add(x, (top - 1.2) / 2, z, 1, top + 1.2, 1, side ?? "#8a6f4e");
      add(x, top - 0.06, z, 1, 0.12, 1, color);
    };

    const spawn = new Map<string, TeamId>();
    for (const t of ["A", "B"] as TeamId[]) for (const p of spawnTiles(t)) spawn.set(`${p.x},${p.y}`, t);

    // แคมป์พักแรม: ฝั่งละ 2 หย่อม (เต็นท์ 1–2 หลังหันเข้ากองไฟ + ขอนนั่ง) · ฝั่ง B = หมุน 180° ของฝั่ง A
    // face = ทิศที่ประตูเต็นท์หัน (ไปทางกองไฟ/สนาม)
    const campsA: { x: number; y: number; face: Face; tents: number }[] = [
      { x: -5, y: 14, face: "px", tents: 2 },
      { x: 8, y: MAP_HEIGHT + 3, face: "nz", tents: 1 },
    ];
    const flip = (f: Face): Face => ({ px: "nx", nx: "px", pz: "nz", nz: "pz" } as const)[f];
    const camps = [
      ...campsA.map((c) => ({ ...c, team: "A" as TeamId })),
      ...campsA.map((c) => ({ x: MAP_WIDTH - 1 - c.x, y: MAP_HEIGHT - 1 - c.y, face: flip(c.face), tents: c.tents, team: "B" as TeamId })),
    ];
    const reserved = new Set<string>();
    for (const c of camps) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) reserved.add(`${c.x + dx},${c.y + dy}`);

    for (let y = -MARGIN; y < MAP_HEIGHT + MARGIN; y++)
      for (let x = -MARGIN; x < MAP_WIDTH + MARGIN; x++) {
        const inMap = x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT;
        const r = hash(x, y);
        const p = { x, y };

        if (inMap && isWalkable(p)) {
          const bridge = BRIDGE_COLS.includes(x);
          if (bridge) {
            // สะพานไม้: แผ่นไม้ขวางทาง + เสา
            add(x, TOP - 0.55, y, 1, 0.1, 1, "#3e6f8a");
            for (let i = 0; i < 4; i++) add(x, TOP - 0.08, y - 0.375 + i * 0.25, 0.98, 0.14, 0.22, shade("#b9854f", (hash(x, y, i) - 0.5) * 0.08));
            add(x, TOP - 0.3, y - 0.48, 0.12, 0.5, 0.08, "#7a5230");
            add(x, TOP - 0.3, y + 0.48, 0.12, 0.5, 0.08, "#7a5230");
            spots.bridgePosts.push(new THREE.Vector3(x, 0, y - 0.48), new THREE.Vector3(x, 0, y + 0.48));
            continue;
          }
          // ทางเดินหิน: ฐานเข้ม + แผ่นหินเล็กกว่าช่องนิดหน่อย (เห็นเส้นช่องชัด)
          const team = spawn.get(`${x},${y}`);
          add(x, (TOP - 0.1 - 1.2) / 2, y, 1, TOP - 0.1 + 1.2, 1, "#9c8a6c");
          const base = team ? shade(TEAM_COLOR[team], 0.28) : new THREE.Color((x + y) % 2 ? "#f6efdc" : "#ece2c8");
          add(x, TOP - 0.07, y, 0.92, 0.14, 0.92, base.clone().offsetHSL(0, 0, (r - 0.5) * 0.04));
          // รายละเอียดเล็ก ๆ บนหิน: รอยแตก/ตะไคร่ (เตี้ยมาก ไม่บังอะไร)
          if (!team && r < 0.16) add(x + (hash(x, y, 1) - 0.5) * 0.5, TOP + 0.005, y + (hash(x, y, 2) - 0.5) * 0.5, 0.18, 0.02, 0.12, r < 0.08 ? "#b9c98f" : "#d8ccae");
          continue;
        }

        if (inMap && CAMPS.has(`${x},${y}`)) {
          // ค่ายมอนสเตอร์: เกาะหินกลางน้ำ (มอนกลาง) / ลานหญ้ามีหินล้อม (มอนข้าง)
          const river = RIVER_COLS.includes(x);
          column(x, y, TOP, river ? "#a7b0a4" : "#7fb069", river ? "#7d8a80" : undefined);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + r;
            add(x + Math.cos(a) * 0.42, TOP + 0.05, y + Math.sin(a) * 0.42, 0.14, 0.1, 0.14, river ? "#d8d2c2" : "#c9c3b0");
          }
          continue;
        }

        if (inMap && RIVER_COLS.includes(x)) {
          // แม่น้ำ
          add(x, -0.4, y, 1, 0.6, 1, "#3e6f8a");
          add(x, 0.02, y, 1, 0.12, 1, shade("#6fc0dc", (r - 0.5) * 0.06 + (y % 3 === 0 ? 0.02 : 0)), WIND.water);
          if (r < 0.12) add(x + (r - 0.06) * 4, 0.1, y, 0.22, 0.08, 0.1, "#e8f7fb", WIND.wave); // คลื่นเล็ก ๆ
          spots.river.push(new THREE.Vector3(x, 0, y));
          continue;
        }

        // แม่น้ำนอกสนาม: ไหลต่อจากในแผนที่ออกไปทั้งสองปลาย → ถึงตีนเขาเป็นน้ำตกขั้นบันได
        if (!inMap && RIVER_COLS.includes(x) && (y < 0 || y >= MAP_HEIGHT)) {
          const out = y < 0 ? -y : y - (MAP_HEIGHT - 1); // ห่างขอบแผนที่กี่ช่อง
          const toMap = y < 0 ? 1 : -1; // ทิศ z ที่หันเข้าสนาม
          if (out < MOUNT) {
            add(x, -0.4, y, 1, 0.6, 1, "#3e6f8a");
            add(x, 0.02, y, 1, 0.12, 1, shade("#6fc0dc", (r - 0.5) * 0.06), WIND.water);
            if (r < 0.12) add(x + (r - 0.06) * 4, 0.1, y, 0.22, 0.08, 0.1, "#e8f7fb", WIND.wave);
            if (out === MOUNT - 1) {
              // ฟองน้ำที่ฐานน้ำตก
              for (let i = 0; i < 4; i++) add(x + (hash(x, y, i + 51) - 0.5) * 0.8, 0.12, y - toMap * (0.25 + hash(x, y, i + 57) * 0.2), 0.2, 0.1, 0.16, "#f4fbfd", WIND.wave);
            } else spots.river.push(new THREE.Vector3(x, 0, y));
            continue;
          }
          const step = out - MOUNT + 1;
          const h = TOP - 0.1 + step * 0.9;
          const below = step === 1 ? 0.08 : TOP - 0.1 + (step - 1) * 0.9;
          add(x, (h - 1.2) / 2, y, 1, h + 1.2, 1, "#6f7369");
          add(x, h - 0.05, y, 1, 0.12, 1, shade("#6fc0dc", (r - 0.5) * 0.06), WIND.water);
          // ม่านน้ำตกด้านที่หันเข้าสนาม
          add(x, (below + h) / 2, y + toMap * 0.52, 1, h - below, 0.08, "#c9ecf7", WIND.fall);
          continue;
        }

        // ทุ่งหญ้า (ในแผนที่ = คอลัมน์ 0/15, นอกแผนที่ = ขอบตกแต่ง) · วงนอกสุด = ภูเขา
        const dist = inMap ? 0 : Math.max(-x, x - (MAP_WIDTH - 1), -y, y - (MAP_HEIGHT - 1), 0);
        const mt = dist >= MOUNT ? Math.min(4.2, (dist - MOUNT + 1) * (0.55 + 0.9 * smoothNoise(x, y)) + smoothNoise(x + 40, y) * 0.7) : 0;
        if (dist >= MOUNT) {
          const mtop = TOP - 0.1 + 0.6 + mt;
          const snow = mt > 2.7, rock = mt > 1.0;
          const color = snow ? shade("#f2f5f7", (r - 0.5) * 0.04) : rock ? shade((x + y) % 2 ? "#8d9189" : "#80857d", (r - 0.5) * 0.08) : shade((x + y) % 2 ? "#6fa553" : "#679c4c", (r - 0.5) * 0.06);
          add(x, (mtop - 1.2) / 2, y, 1, mtop + 1.2, 1, rock ? "#6f7369" : "#8a6f4e");
          add(x, mtop - 0.06, y, 1, 0.12, 1, color);
          if (!rock && r < 0.5) this.tree(add, x + (hash(x, y, 31) - 0.5) * 0.3, mtop, y + (hash(x, y, 37) - 0.5) * 0.3, 0.1 + hash(x, y, 41) * 0.9);
          else if (rock && !snow && r < 0.18) add(x, mtop + 0.12, y, 0.4, 0.24, 0.35, "#9a9e96");
          continue;
        }
        const forest = dist > CAMP_TO;
        const top = TOP - 0.1 + (dist > FENCE && r > 0.7 && !reserved.has(`${x},${y}`) ? 0.25 : 0) + (forest ? Math.min(0.6, (dist - CAMP_TO) * 0.12) : 0);
        const grass = shade(forest ? ((x + y) % 2 ? "#6fa553" : "#679c4c") : (x + y) % 2 ? "#8cc26a" : "#82b862", (r - 0.5) * 0.06);
        column(x, y, top, grass);

        // รั้วไม้ล้อมสนาม (วงที่ FENCE) · เว้นช่องตรงกลางของแต่ละด้านเป็นทางเข้า
        if (dist === FENCE) this.fence(add, x, y, top);
        // แคมป์รอบสนาม
        const nearCamp = reserved.has(`${x},${y}`);
        if (dist > FENCE && dist <= CAMP_TO && !nearCamp && this.campProp(add, x, y, top, r)) continue;
        // ป่าทึบรอบนอก: ยิ่งไกลยิ่งแน่น
        if (forest) {
          if (r < 0.45 + (dist - CAMP_TO) * 0.08) this.tree(add, x + (hash(x, y, 31) - 0.5) * 0.3, top, y + (hash(x, y, 37) - 0.5) * 0.3, 0.1 + hash(x, y, 41) * 0.9);
          continue;
        }

        // ของตกแต่ง: อยู่ห่างเลนอย่างน้อย 2 ช่อง จะได้ไม่บังตัวละคร
        const edge = false;
        if (dist >= 1 && !edge) spots.meadow.push(new THREE.Vector3(x, top, y));
        // ใบหญ้าไหว (นอกแผนที่เท่านั้น ในเลนสะอาด)
        if (dist >= 1 && !edge && r >= 0.3 && r < 0.62) {
          for (let i = 0; i < 3; i++) {
            const gx = x + (hash(x, y, i + 11) - 0.5) * 0.75;
            const gz = y + (hash(x, y, i + 17) - 0.5) * 0.75;
            const h = 0.12 + hash(x, y, i + 23) * 0.1;
            add(gx, top + h / 2, gz, 0.045, h, 0.045, shade("#6aab4c", (hash(x, y, i) - 0.5) * 0.1), WIND.grass);
          }
        }
        if (dist > FENCE && !edge && !nearCamp) {
          if (r < 0.16) this.tree(add, x, top, y, r * 2);
          else if (r < 0.3) add(x + 0.15, top + 0.12, y - 0.1, 0.35, 0.24, 0.3, "#a9a49a"); // หิน
        }
        if (r > 0.82 && (dist >= 1 || inMap)) {
          // ดอกไม้
          const colors = ["#ffd166", "#ffffff", "#ef476f", "#f4a259"];
          for (let i = 0; i < 3; i++) {
            const fx = (hash(x, y, i + 3) - 0.5) * 0.7;
            const fz = (hash(x, y, i + 7) - 0.5) * 0.7;
            add(x + fx, top + 0.05, y + fz, 0.1, 0.1, 0.1, colors[Math.floor(hash(x, y, i) * colors.length)]);
          }
        }
      }

    for (const c of camps) {
      const top = TOP - 0.1;
      this.campSite(add, c.x, c.y, top, c.face, c.tents, c.team);
      spots.fires.push(new THREE.Vector3(c.x, top, c.y));
    }

    // ลานหลังป้อม: ธงสีทีม
    for (const team of ["A", "B"] as TeamId[]) {
      const z = team === "A" ? MAP_HEIGHT + 0.5 : -1.5;
      for (const x of [5, 10]) {
        add(x, TOP + 0.7, z, 0.08, 1.6, 0.08, "#6b4f35");
        add(x + 0.22, TOP + 1.3, z, 0.4, 0.3, 0.04, TEAM_COLOR[team], WIND.flag);
      }
    }

    // กล่องทั้งหมดเป็น InstancedMesh (วาดทีเดียว) · ธงแยกก้อนเพราะต้องแบ่งช่องให้โบกเป็นคลื่นได้
    const { mat, uTime } = windMaterial();
    this.windTime = uTime;
    const build = (list: Box[], geo: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const wind = new Float32Array(list.length);
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, b.color);
        wind[i] = b.wind;
      });
      geo.setAttribute("aWind", new THREE.InstancedBufferAttribute(wind, 1));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    build(boxes.filter((b) => b.wind !== WIND.flag), new THREE.BoxGeometry(1, 1, 1));
    build(boxes.filter((b) => b.wind === WIND.flag), new THREE.BoxGeometry(1, 1, 1, 8, 1, 1));
    this.ambient = new Ambient(spots);
    this.ambient.group.visible = this.ambientOn;
    this.scene.add(this.ambient.group);
  }

  /** รั้วไม้: เสาทุกช่อง + ราวสองเส้นตามแนวรั้ว · มุมต่อกัน */
  private fence(add: AddBox, x: number, y: number, top: number): void {
    const x0 = -FENCE, x1 = MAP_WIDTH - 1 + FENCE, y0 = -FENCE, y1 = MAP_HEIGHT - 1 + FENCE;
    // ทางเข้ากลางด้านซ้าย/ขวา (แนวแม่น้ำกลาง) เว้นไว้ให้ดูเป็นลาน ไม่ใช่กรง
    const midY = Math.floor(MAP_HEIGHT / 2);
    if ((x === x0 || x === x1) && Math.abs(y - midY) <= 1) return;
    const wood = shade("#9a6a3c", (hash(x, y, 5) - 0.5) * 0.1);
    add(x, top + 0.3, y, 0.14, 0.6, 0.14, shade("#7a5230", 0));
    add(x, top + 0.62, y, 0.18, 0.06, 0.18, "#5e3f22");
    const horiz = y === y0 || y === y1;
    const vert = x === x0 || x === x1;
    for (const h of [0.22, 0.44]) {
      if (horiz) add(x, top + h, y, 1, 0.08, 0.06, wood);
      if (vert) add(x, top + h, y, 0.06, 0.08, 1, wood);
    }
  }

  /** ของเล็ก ๆ ประปรายรอบสนาม (ถัง เป้า กองฟืน) · คืน true = ช่องนี้มีของแล้ว */
  private campProp(add: AddBox, x: number, y: number, top: number, r: number): boolean {
    const team: TeamId = y >= MAP_HEIGHT / 2 ? "A" : "B";
    const k = hash(x, y, 99);
    if (((x + 40) % 4 !== 0) || ((y + 40) % 4 !== 0)) return false;
    if (k < 0.1) {
      for (let i = 0; i < 2 + (r > 0.5 ? 1 : 0); i++) {
        const bx = x + (i - 1) * 0.32, bz = y + (i % 2) * 0.25;
        add(bx, top + 0.2, bz, 0.28, 0.4, 0.28, "#9a6a3c");
        add(bx, top + 0.12, bz, 0.3, 0.05, 0.3, "#5e5e66");
        add(bx, top + 0.3, bz, 0.3, 0.05, 0.3, "#5e5e66");
      }
      return true;
    }
    if (k < 0.18) {
      add(x, top + 0.35, y, 0.08, 0.7, 0.08, "#7a5230");
      add(x, top + 0.75, y, 0.55, 0.55, 0.08, "#f6efdc");
      add(x, top + 0.75, y, 0.38, 0.38, 0.1, TEAM_COLOR[team]);
      add(x, top + 0.75, y, 0.16, 0.16, 0.12, "#ffd166");
      return true;
    }
    if (k < 0.26) {
      for (let i = 0; i < 3; i++) add(x, top + 0.08 + i * 0.13, y + (i % 2 ? 0.06 : 0), 0.8 - i * 0.15, 0.13, 0.14, shade("#8a5a30", i * 0.05));
      return true;
    }
    return false;
  }

  /** หย่อมแคมป์: กองไฟกลาง · เต็นท์ 1–2 หลังอยู่หลังไฟ หันประตูเข้าหาไฟ · ขอนไม้นั่งฝั่งตรงข้าม · ถังกับฟืนข้าง ๆ */
  private campSite(add: AddBox, x: number, y: number, top: number, face: Face, tents: number, team: TeamId): void {
    const dir = { px: [1, 0], nx: [-1, 0], pz: [0, 1], nz: [0, -1] }[face];
    const side = [-dir[1], dir[0]]; // ตั้งฉาก
    this.campfire(add, x, y, top);
    // เต็นท์อยู่ด้านหลังไฟ (ตรงข้ามทิศที่หัน)
    const offs = tents === 1 ? [0] : [-1, 1];
    for (const o of offs) {
      const tx = x - dir[0] * 1.8 + side[0] * o * 1.1;
      const ty = y - dir[1] * 1.8 + side[1] * o * 1.1;
      this.tent(add, tx, ty, top, team, face);
    }
    // ขอนไม้นั่งหน้ากองไฟ 2 ท่อน
    for (const o of [-1, 1]) {
      const lx = x + dir[0] * 0.9 + side[0] * o * 0.55;
      const ly = y + dir[1] * 0.9 + side[1] * o * 0.55;
      const alongX = dir[0] === 0;
      add(lx, top + 0.1, ly, alongX ? 0.6 : 0.18, 0.18, alongX ? 0.18 : 0.6, "#7a4e28");
    }
    // ถังไม้กับฟืนข้างเต็นท์
    const bx = x - dir[0] * 1.2 + side[0] * (tents === 1 ? 1.3 : 2.1);
    const by = y - dir[1] * 1.2 + side[1] * (tents === 1 ? 1.3 : 2.1);
    add(bx, top + 0.2, by, 0.28, 0.4, 0.28, "#9a6a3c");
    add(bx, top + 0.12, by, 0.3, 0.05, 0.3, "#5e5e66");
    add(bx, top + 0.3, by, 0.3, 0.05, 0.3, "#5e5e66");
    const wx = x - side[0] * 1.4, wy = y - side[1] * 1.4;
    for (let i = 0; i < 3; i++) add(wx, top + 0.07 + i * 0.12, wy, dir[0] === 0 ? 0.14 : 0.7 - i * 0.15, 0.12, dir[0] === 0 ? 0.7 - i * 0.15 : 0.14, shade("#8a5a30", i * 0.05));
  }

  /** เต็นท์ทรงสามเหลี่ยม (ขั้นบันได voxel) สีทีม + ประตูเข้ม + ธงเล็กบนยอด */
  private tent(add: AddBox, x: number, y: number, top: number, team: TeamId, face: Face): void {
    const c = TEAM_COLOR[team];
    const along = face === "px" || face === "nx"; // สันหลังคาตามแนวที่ประตูหัน
    const sgn = face === "px" || face === "pz" ? 1 : -1;
    const L = 1.3;
    for (let i = 0; i < 5; i++) {
      const w = 1.25 - i * 0.24;
      const col = shade(c, (i % 2 ? 0.04 : -0.04) + (i === 4 ? 0.1 : 0));
      add(x, top + 0.11 + i * 0.2, y, along ? L : w, 0.2, along ? w : L, col);
    }
    // ประตู
    const door = along ? [x + (sgn * L) / 2, y] : [x, y + (sgn * L) / 2];
    add(door[0], top + 0.3, door[1], along ? 0.05 : 0.4, 0.55, along ? 0.4 : 0.05, "#2b1d0e");
    add(x, top + 1.25, y, 0.05, 0.5, 0.05, "#6b4f35");
    add(x + 0.13, top + 1.4, y, 0.24, 0.16, 0.03, "#fff3c4", WIND.flag);
  }

  /** กองไฟ: หินล้อม + ฟืน + เปลวไฟ (ไหวด้วย shader) */
  private campfire(add: AddBox, x: number, y: number, top: number): void {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      add(x + Math.cos(a) * 0.34, top + 0.06, y + Math.sin(a) * 0.34, 0.14, 0.12, 0.14, shade("#9a958a", (hash(x, y, i) - 0.5) * 0.1));
    }
    add(x, top + 0.07, y, 0.5, 0.08, 0.1, "#6b4426");
    add(x, top + 0.07, y, 0.1, 0.08, 0.5, "#6b4426");
    add(x, top + 0.2, y, 0.3, 0.26, 0.3, "#ff8c1a", WIND.fire);
    add(x, top + 0.34, y, 0.18, 0.3, 0.18, "#ffd166", WIND.fire);
    add(x, top + 0.48, y, 0.08, 0.16, 0.08, "#fff3c4", WIND.fire);
  }

  private tree(add: AddBox, x: number, top: number, z: number, r: number): void {
    const h = 0.5 + r * 2;
    add(x, top + h / 2, z, 0.2, h, 0.2, "#7a5230");
    const green = r < 0.1 ? "#4f8f3a" : "#5fa044";
    add(x, top + h + 0.25, z, 0.8, 0.5, 0.8, green, WIND.leaf);
    add(x, top + h + 0.6, z, 0.55, 0.35, 0.55, shade(green, 0.06), WIND.leaf);
    add(x + 0.2, top + h + 0.05, z + 0.2, 0.3, 0.25, 0.3, shade(green, -0.05), WIND.leaf);
  }

  // ---------- ช่วยแปลงตำแหน่ง ----------

  private world(p: Pos, h = TOP): THREE.Vector3 {
    return new THREE.Vector3(p.x, h, p.y);
  }

  /** ครึ่งความกว้าง/ยาวบนพื้นที่จอมองเห็น (ตามแกนโลก) ที่ ppu นี้ */
  private footprint(ppu: number): { ex: number; ez: number } {
    const w = this.canvas.clientWidth || 352;
    const h = this.canvas.clientHeight || 572;
    const hw = w / 2 / ppu;
    const hf = h / 2 / ppu / Math.sin(PITCH); // ขอบบน-ล่างของจอ ตกบนพื้นไกลกว่าเพราะกล้องเอียง
    const c = Math.abs(Math.cos(this.yaw)), s = Math.abs(Math.sin(this.yaw));
    return { ex: c * hw + s * hf, ez: s * hw + c * hf };
  }

  /** ขอบโลก (เผื่อเข้ามา 1.5 ช่อง ไม่ให้เห็นข้างกล่องริมสุด) */
  private static readonly WORLD = { x0: -MARGIN + 1, x1: MAP_WIDTH + MARGIN - 2, z0: -MARGIN + 1, z1: MAP_HEIGHT + MARGIN - 2 };

  /** ซูมออกได้สุดแค่ที่จอยังอยู่ในโลก */
  private clampPpu(v: number): number {
    const W = BoardView3D.WORLD;
    const a = this.footprint(1);
    const need = Math.max(a.ex / ((W.x1 - W.x0) / 2), a.ez / ((W.z1 - W.z0) / 2));
    return Math.min(MAX_PPU, Math.max(MIN_PPU, need, v));
  }

  /** จุดที่กล้องมอง → เลื่อนเข้ามาจนขอบจอไม่เลยขอบโลก */
  private clampView(x: number, z: number): { x: number; z: number } {
    const W = BoardView3D.WORLD;
    const { ex, ez } = this.footprint(this.ppu);
    const cl = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    return { x: cl(x, W.x0 + ex, W.x1 - ex), z: cl(z, W.z0 + ez, W.z1 - ez) };
  }

  /** ใช้จาก App ตอนลากจอ: จุดโฟกัส (ก่อนบวก ahead) ที่ถูกจำกัดแล้ว · ลากชนขอบแล้วหยุด ไม่สะสมระยะที่มองไม่เห็น */
  clampFocus(p: Pos, ahead: number): Pos {
    const c = this.clampView(p.x, p.y + ahead);
    return { x: c.x, y: c.z - ahead };
  }

  private updateCamera(): void {
    this.ppu = this.clampPpu(this.ppu);
    const w = this.canvas.clientWidth || 352;
    const h = this.canvas.clientHeight || 572;
    const hw = w / 2 / this.ppu;
    const hh = h / 2 / this.ppu;
    Object.assign(this.cam, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.cam.updateProjectionMatrix();
    const d = 40;
    const v = this.clampView(this.camShown.x, this.camShown.z);
    const t = new THREE.Vector3(v.x, this.camShown.y, v.z);
    this.cam.position.set(
      t.x + Math.sin(this.yawShown) * Math.cos(PITCH) * d,
      t.y + Math.sin(PITCH) * d,
      t.z + Math.cos(this.yawShown) * Math.cos(PITCH) * d,
    );
    const o = new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2).multiplyScalar(this.shakeAmt);
    this.cam.position.add(o);
    this.cam.lookAt(t.clone().add(o));
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (w && h && (size.x !== w || size.y !== h)) {
      this.renderer.setSize(w, h, false);
      // ซูมเริ่มต้นตามขนาดจอ: ช่องใหญ่ (จำนวนช่องเท่าเดิม) · จอสูงเห็นราว 9–10 แถว · มือถือเห็นราว 6 ช่องกว้าง
      if (!this.userZoomed) this.ppu = this.clampPpu(Math.min(h / 9.5, w / 6));
    }
  }

  // ---------- ใช้จาก App (ชื่อเดียวกับ BoardView) ----------

  /** จุดบนพื้น (ทศนิยม) ใต้ตำแหน่งนี้บนจอ · ใช้ลากเลื่อนกล้อง */
  groundAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cam);
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), new THREE.Vector3());
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** ซูม (นิ้วถ่าง/หุบบนมือถือ) */
  zoomBy(factor: number): void {
    this.userZoomed = true;
    this.ppu = this.clampPpu(this.ppu * factor);
    this.updateCamera();
    this.draw();
  }

  /** ลากเลื่อนกล้อง: ขยับทันทีไม่ต้องค่อย ๆ เลื่อน */
  snapCamera(): void {
    this.camShown.copy(this.camTarget);
  }

  /** ช่องในเกม → ตำแหน่งบนจอ (ระดับหัวตัวละคร) ใช้วางเมนูรอบตัว */
  screenOf(p: Pos): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const obj = [...this.units.values()].find((u) => u.sprite.userData.pos?.x === p.x && u.sprite.userData.pos?.y === p.y);
    const v = (obj ? obj.shown.clone() : this.world(p)).add(new THREE.Vector3(0, 0.7, 0)).project(this.cam);
    const x = rect.left + ((v.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - v.y) / 2) * rect.height;
    return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom ? null : { x, y };
  }

  pickTile(clientX: number, clientY: number): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cam);
    // คลิกโดนรูปตัวละคร = ช่องของตัวนั้น (เช็กกรอบรูปบนจอเอง: รูปหันหน้าเข้ากล้องเสมอ ขนาดบนจอ = scale × ppu)
    let best: { p: Pos; d: number } | null = null;
    for (const u of this.units.values()) {
      const p = u.sprite.userData.pos as Pos | undefined;
      if (!p) continue;
      const hit = u.sprite.userData.hit as { base: number; w: number; h: number } | undefined;
      const base = u.shown.clone().add(new THREE.Vector3(0, hit ? hit.base : u.sprite.position.y, 0)).project(this.cam);
      const bx = rect.left + ((base.x + 1) / 2) * rect.width;
      const by = rect.top + ((1 - base.y) / 2) * rect.height;
      const w = (hit ? hit.w : u.sprite.scale.x) * this.ppu;
      const h = (hit ? hit.h : u.sprite.scale.y) * this.ppu;
      if (Math.abs(clientX - bx) <= w / 2 && clientY <= by + 4 && clientY >= by - h) {
        const d = Math.hypot(clientX - bx, clientY - (by - h / 2));
        if (!best || d < best.d) best = { p, d };
      }
    }
    if (best) return { ...best.p };
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), new THREE.Vector3());
    if (!hit) return null;
    const x = Math.round(hit.x);
    const y = Math.round(hit.z);
    if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return null;
    return { x, y };
  }

  flash(tiles: Pos[], color: string): void {
    this.fx.push({ kind: "flash", tiles, color, t0: performance.now(), dur: 750 });
    this.loop();
  }

  /** ศัตรูแตะขอบวงของปังโกะ */
  ringHitFx(at: Pos): void {
    this.fxl.pangkoRingHit(at);
    this.loop();
  }

  /** เอฟเฟกต์เฉพาะสกิล · คืน false ถ้าสกิลนี้ยังไม่มี (ให้ใช้ช่องกะพริบแทน) */
  skillFx(e: { uid: string; skillId: string; tiles: Pos[]; from?: Pos; target?: Pos }, land?: Pos, opts: { hits?: Pos[]; frenzy?: boolean } = {}): boolean {
    const from = e.from;
    if (!from) return false;
    switch (e.skillId) {
      case "pangko.s1":
        if (!land) return false;
        this.bigJumps.add(e.uid);
        this.fxl.pangkoS1(from, land);
        break;
      case "pangko.s2": this.fxl.pangkoS2(from, e.target ?? from); break;
      case "pangko.ult": this.fxl.pangkoUlt(from, e.tiles); break;
      case "hiiro.s1": this.fxl.hiiroS1(from); break;
      case "hiiro.s2":
        if (!land) return false;
        this.bigJumps.add(e.uid);
        this.fxl.hiiroS2(from, land, e.tiles);
        break;
      case "hiiro.ult": this.fxl.hiiroUlt(e.target ?? from, e.tiles); break;
      case "mesu.s1":
        if (!land) return false;
        this.dashes.add(e.uid);
        this.fxl.mesuS1(from, land, opts.hits ?? [], !!opts.frenzy);
        break;
      case "mesu.s2": this.fxl.mesuS2(from, e.target ?? from, !!opts.frenzy); break;
      case "mesu.ult": this.fxl.mesuUlt(from); break;
      case "yellowscape.s1":
      case "yellowscape.s2": {
        this.fxl.yellowDrink(from, e.skillId === "yellowscape.s2");
        const u = this.units.get(e.uid);
        if (u) u.chug = performance.now();
        break;
      }
      case "yellowscape.ult": this.fxl.yellowUlt(from); break;
      case "godGenerator.s1": this.fxl.ggS1(from, e.target ?? from); break;
      case "godGenerator.s2":
        if (!land) return false;
        this.dashes.add(e.uid);
        this.fxl.ggS2(from, land);
        break;
      case "godGenerator.ult": {
        // จุดระเบิด = เมล็ด/ดอกไม้ของตัวนี้ในระยะ 7×7 (ดูจากที่วาดอยู่ หรือรอบก่อนถ้า state ใหม่ลบไปแล้ว)
        const c = e.target ?? from;
        const near = (list: { center: Pos; owner: string }[]) =>
          list.filter((z) => z.owner === e.uid && Math.max(Math.abs(z.center.x - c.x), Math.abs(z.center.y - c.y)) <= 3).map((z) => z.center);
        let sites = near(this.bloomSites);
        if (!sites.length) sites = near(this.lastSites);
        this.fxl.ggUlt(c, sites);
        break;
      }
      case "bluescape.s1":
        this.setPose(e.uid, "type", 1.15);
        this.fxl.blueS1(from);
        break;
      case "bluescape.s2":
        if (!land) return false;
        this.rockets.add(e.uid);
        this.setPose(e.uid, "ride", BLUE_ROCKET.time);
        this.fxl.blueS2(from, land);
        break;
      case "bluescape.ult": {
        const to = e.target ?? e.tiles[0] ?? from;
        this.setPose(e.uid, "blast", 1.25, Math.atan2(to.x - from.x, to.y - from.y));
        this.fxl.blueUlt(from, e.tiles);
        break;
      }
      case "titanKay.s1": this.fxl.kayS1(from, e.tiles); break;
      case "titanKay.s2": this.fxl.kayS2(from); break;
      case "titanKay.ult": this.fxl.kayUlt(from); break;
      case "hiiro.move": this.fxl.zoneMove(e.target ?? from, "storm"); break;
      case "ariana.doll": this.fxl.zoneMove(e.target ?? from, "doll"); break;
      case "elisha.s1":
      case "elisha.free": {
        // เกล็ดรวมกัน: กลางวง = กลางพื้นที่ที่โดน (ไม่ใช่จุดที่กด)
        const xs = e.tiles.map((p) => p.x);
        const ys = e.tiles.map((p) => p.y);
        const c = { x: Math.round((Math.min(...xs) + Math.max(...xs)) / 2), y: Math.round((Math.min(...ys) + Math.max(...ys)) / 2) };
        const layers = Math.max(1, Math.round((Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / 2) - 1);
        this.fxl.elishaSnow(from, e.tiles.length ? c : e.target ?? from, e.tiles, layers);
        break;
      }
      case "elisha.s2": this.fxl.elishaRough(from, e.target ?? from, e.tiles); break;
      case "elisha.ult": this.fxl.elishaUlt(from); break;
      case "elisha.cancel": this.fxl.elishaCancel(from); break;
      case "ariana.s1": this.fxl.arianaDoll(from, e.target ?? from, e.tiles); break;
      case "ariana.s2":
        if (!land) return false;
        this.dashes.add(e.uid);
        this.fxl.arianaShadow(from, land, e.tiles);
        break;
      case "ariana.return":
        if (!land) return false;
        this.dashes.add(e.uid);
        this.fxl.arianaReturn(from, land);
        break;
      case "ariana.ult": this.fxl.arianaUlt(from, e.target ?? from); break;
      case "harmChainsaw.s1": this.fxl.chainsawLove(from, e.tiles); break;
      case "harmChainsaw.s2":
        if (land) this.dashes.add(e.uid);
        this.fxl.chainsawSlide(from, land ?? from, opts.hits?.[0]);
        break;
      case "harmChainsaw.ult": this.fxl.chainsawUlt(from, e.target ?? from); break;
      case "harmStretch.s1": this.fxl.stretchFree(from); break;
      case "harmStretch.s2":
        if (land) this.dashes.add(e.uid);
        this.fxl.stretchLove(from, e.target ?? from, !land && !opts.hits?.length);
        break;
      case "harmStretch.ult":
      case "harmStretch.ult2":
      case "harmStretch.ult3":
      case "harmStretch.ult4":
        this.fxl.stretchUlt(from, e.tiles, LING_COLORS[LING_OF[e.skillId]]);
        break;
      default: return false;
    }
    this.loop();
    return true;
  }

  /** เริ่มท่าใช้สกิล: ซ่อนแขน/ของท่ายืน แล้วใส่แขน + ของของท่านั้น */
  private setPose(uid: string, kind: "type" | "blast" | "ride", dur: number, yaw?: number): void {
    const u = this.units.get(uid);
    if (!u?.model) return;
    this.endPose(u);
    u.pose = { kind, t0: performance.now(), dur, yaw };
    for (const o of u.model.children) if (o.name === "idle") o.visible = false;
    const hands = blueHands(kind);
    u.decos.set("pose", hands);
    u.model.add(hands);
    if (kind === "ride") {
      const r = rocketDeco();
      r.scale.setScalar(MODEL_SCALE * 1.25);
      r.rotation.order = "YXZ";
      u.decos.set("rocket", r);
      u.group.add(r);
    }
  }

  private endPose(u: UnitObj): void {
    if (!u.pose || !u.model) return;
    u.pose = undefined;
    for (const k of ["pose", "rocket"]) {
      const d = u.decos.get(k);
      d?.parent?.remove(d);
      d?.userData.dispose();
      u.decos.delete(k);
    }
    for (const o of u.model.children) if (o.name === "idle") o.visible = true;
    u.model.position.set(0, 0, 0);
  }

  /** ตีปกติ: ตัวตีพุ่ง/ถอย · กระสุนหรือรอยฟัน · เป้าสะดุ้ง */
  attackFx(e: { uid: string; from: Pos; to: Pos; hits: number; towerTeam?: string }, color: string, ranged: boolean, style: HitStyle = "bolt", range = 1): void {
    const atk = this.units.get(e.uid);
    const dir = new THREE.Vector3(e.to.x - e.from.x, 0, e.to.y - e.from.y);
    const dist = dir.length();
    dir.normalize();
    const now = performance.now();
    // ประชิด: พุ่งเข้าไปเกือบถึงเป้า (ระยะ 2 ก็พุ่งไกลขึ้น) · ยิง: ถอยนิดนึงเหมือนแรงสะท้อน
    if (atk) atk.jolt = { dir, t0: now, hits: e.hits, amp: ranged ? -0.1 : Math.max(0.32, dist - 0.7), delay: 0 };
    if (style === "whip" || style === "firewhip") {
      // ตีโดนหลายตัว = event หลายอันพร้อมกัน แต่แส้หมุนครั้งเดียว
      if (atk) {
        atk.jolt = undefined;
        const fire = style === "firewhip";
        if (!atk.whipT0 || now - atk.whipT0 > 100) this.fxl.kayWhip(e.from, Math.max(range + 0.15, e.towerTeam ? dist : 0), fire);
        atk.whipT0 = now;
      }
    }
    const travel = this.fxl.basicHit(e.from, e.to, color, e.hits, !!e.towerTeam, ranged, style);
    if (!e.towerTeam) {
      const victim = [...this.units.values()].find((u) => u.sprite.userData.pos?.x === e.to.x && u.sprite.userData.pos?.y === e.to.y);
      if (victim) victim.jolt = { dir, t0: now, hits: e.hits, amp: 0.14, delay: travel * 1000 };
    }
    this.loop();
  }

  /** เปลี่ยนทั้งตัวเป็นหิน: สีหินเทาที่ความสว่างเท่าสีเดิม (ยังเห็นรายละเอียดหน้า/ชุด) · คืนสีเดิมตอนหาย */
  private stoneMats = new Map<string, THREE.MeshLambertMaterial>();
  private setStone(obj: UnitObj, on: boolean): void {
    obj.stone = on;
    obj.model?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (on) {
        const orig = o.material as THREE.MeshLambertMaterial;
        if (!orig.color || o.userData.origMat) return;
        o.userData.origMat = orig;
        const hsl = { h: 0, s: 0, l: 0 };
        orig.color.getHSL(hsl);
        const l = 0.32 + hsl.l * 0.45; // บีบช่วงสว่าง ไม่ให้ดำ/ขาวจัด
        const key = l.toFixed(2);
        let m = this.stoneMats.get(key);
        if (!m) { m = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(0.11, 0.08, l) }); this.stoneMats.set(key, m); }
        o.material = m;
      } else if (o.userData.origMat) {
        o.material = o.userData.origMat;
        delete o.userData.origMat;
      }
    });
  }

  /** เปิด/ปิดฉากมีชีวิต */
  setAmbient(on: boolean): void {
    this.ambientOn = on;
    this.ambient.group.visible = on;
    this.loop();
  }

  get ambientEnabled(): boolean {
    return this.ambientOn;
  }

  floatText(at: Pos, text: string, color: string, size = 16): void {
    const same = this.fx.filter((f) => f.kind === "text" && f.at.x === at.x && f.at.y === at.y).length;
    this.fx.push({ kind: "text", at, text, color, size, t0: performance.now() + same * 120, dur: 1000 });
    this.loop();
  }

  render(state: GameState, viewer: TeamId, hl: Highlights, camera: Pos): void {

    this.yaw = viewer === "A" ? YAW : YAW + Math.PI;
    // กล้อง: ไม่ให้เลยขอบแผนที่มากเกินไป
    // มองล้ำหน้าตัวที่เลือกไปทางศัตรูนิดหน่อย จะได้เห็นทางข้างหน้า
    const ahead = viewer === "A" ? -2 : 2;
    const v = this.clampView(camera.x, camera.y + ahead);
    this.camTarget.set(v.x, TOP, v.z);
    this.buildTowers(state, hl);
    this.buildUnits(state, hl);
    this.buildHighlights(state, hl);
    this.renderer.shadowMap.needsUpdate = true;
    this.loop();
  }

  // ---------- ของที่เปลี่ยนตามเกม ----------

  private mat(color: string, opacity: number): THREE.Material {
    const key = `${color}|${opacity}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      this.matCache.set(key, m);
    }
    return m;
  }

  private mark(p: Pos, color: string, opacity: number, h = TOP + 0.02, size = 1): THREE.Mesh {
    const mesh = new THREE.Mesh(this.quad, this.mat(color, opacity));
    mesh.position.copy(this.world(p, h));
    mesh.scale.setScalar(size);
    mesh.renderOrder = 2;
    this.dynamic.add(mesh);
    return mesh;
  }

  private outline(p: Pos, color: string): void {
    const geo = new THREE.EdgesGeometry(this.quad);
    const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }));
    line.position.copy(this.world(p, TOP + 0.03));
    this.dynamic.add(line);
  }

  /** เส้นขอบหนารอบพื้นที่สกิล (ตัดที่ขอบกระดาน) · อยู่เหนือสีช่องเดิน จะได้เห็นระยะชัดเสมอ */
  private areaBorder(state: GameState, c: Pos, rx: number, ry: number, color: string): void {
    const x0 = Math.max(0, c.x - rx) - 0.5, x1 = Math.min(state.width - 1, c.x + rx) + 0.5;
    const y0 = Math.max(0, c.y - ry) - 0.5, y1 = Math.min(state.height - 1, c.y + ry) + 0.5;
    const W = 0.11;
    const bar = (x: number, y: number, w: number, h: number) => {
      const m = new THREE.Mesh(this.areaGeo, this.mat(color, 0.95));
      m.position.copy(this.world({ x, y }, TOP + 0.04));
      m.scale.set(w, 1, h);
      m.renderOrder = 3;
      this.dynamic.add(m);
    };
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    bar(cx, y0 + W / 2, x1 - x0, W);
    bar(cx, y1 - W / 2, x1 - x0, W);
    bar(x0 + W / 2, cy, W, y1 - y0);
    bar(x1 - W / 2, cy, W, y1 - y0);
  }

  /** ร่างเงาของ Ariana: โมเดลเดียวกับเจ้าของ ขนาด/มุมเอนเท่ากัน */
  private shadowBody(uid: string, state: GameState): THREE.Object3D {
    const body = buildModel(state.units.find((u) => u.uid === uid)?.defId ?? "ariana") ?? new THREE.Group();
    body.scale.setScalar(MODEL_SCALE);
    body.rotation.order = "YXZ";
    body.rotation.x = -0.5;
    return body;
  }

  /** เลขนับถอยหลังกลางวง: เหลืออีกกี่เทิร์น · 2 ลงไป = แดง (ใกล้หาย) */
  private turnNumber(p: Pos, left: number): void {
    const key = `turns|${left}`;
    let tex = this.texCache.get(key);
    if (!tex) {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.font = "bold 100px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 20;
      ctx.strokeStyle = left <= 2 ? "#c1121f" : "#0b3a66";
      ctx.strokeText(String(left), 64, 70);
      ctx.fillStyle = "#fff";
      ctx.fillText(String(left), 64, 70);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.texCache.set(key, tex);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.position.copy(this.world(p, TOP + 0.12));
    s.scale.setScalar(0.55);
    s.renderOrder = 5; // ใต้รูปหน้า/เลือด (6)
    this.dynamic.add(s);
  }

  /** ป้ายลอยบนช่อง: ชื่อไอคอน (icons.ts) หรือข้อความ */
  private icon(p: Pos, text: string, h = TOP + 0.45, scale = 0.45): void {
    const map = hasIcon(text) ? this.iconTex(text) : this.textTex(text, "#1d1d1f", 64, false);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
    s.position.copy(this.world(p, h));
    s.scale.set(scale, scale, 1);
    s.renderOrder = 3;
    this.dynamic.add(s);
  }

  private buildHighlights(state: GameState, hl: Highlights): void {
    this.dynamic.traverse((o) => { if (o instanceof THREE.LineSegments) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.dynamic.clear();

    const prevSites = this.bloomSites;
    this.bloomSites = state.zones.filter((z) => z.kind === "seed" || z.kind === "flower").map((z) => ({ center: z.center, owner: z.ownerUid }));
    if (prevSites.length) this.lastSites = prevSites;
    const flowers = new Set<number>();
    for (const z of state.zones) {
      if (z.kind === "flower") {
        flowers.add(z.id);
        if (!this.lotuses.has(z.id)) {
          const d = lotusDeco(z.radius);
          const w = this.world(z.center, 0);
          d.position.x = w.x;
          d.position.z = w.z;
          this.lotuses.set(z.id, d);
          this.scene.add(d);
        }
      }
      if (z.kind === "seed") {
        // ดอกบัวตูม (โมเดลค้างบนสนาม) + ตัวเลขรอบที่เหลือก่อนบาน
        this.icon(z.center, String(z.growIn), TOP + 0.95, 0.3);
        continue;
      }
      if (z.kind === "shadow" || z.kind === "ring") continue; // วาดเป็นโมเดลข้างล่าง
      // ดอกไม้ = ชมพูบัว (ตามม็อกอัป) · เกล็ดหิมะ = ฟ้าน้ำแข็ง · ตุ๊กตา = ม่วงคำสาป
      const color = z.kind === "storm" ? "#f08cbc" : z.kind === "snow" ? "#3cc4f5" : z.kind === "doll" ? "#a884d6" : "#ff8fc8";
      const rx = z.rx ?? z.radius;
      const ry = z.ry ?? z.radius;
      for (let dy = -ry; dy <= ry; dy++)
        for (let dx = -rx; dx <= rx; dx++) {
          const p = { x: z.center.x + dx, y: z.center.y + dy };
          if (p.x >= 0 && p.y >= 0 && p.x < state.width && p.y < state.height) this.mark(p, color, z.kind === "snow" ? 0.62 : 0.32);
        }
      if (z.kind === "snow") this.areaBorder(state, z.center, rx, ry, "#12a5e0");
    }

    // พายุ: สร้าง/ย้าย/ลบโมเดลให้ตรงกับ zone
    const alive = new Set<number>();
    for (const z of state.zones) {
      if (z.kind !== "storm") continue;
      alive.add(z.id);
      let d = this.storms.get(z.id);
      const to = this.world(z.center, 0);
      if (!d) {
        d = stormDeco();
        d.position.set(to.x, d.position.y, to.z);
        this.storms.set(z.id, d);
        this.scene.add(d);
      }
      d.userData.to = to;
    }
    for (const [id, d] of this.storms) if (!alive.has(id)) { this.scene.remove(d); d.userData.dispose(); this.storms.delete(id); }
    // เกล็ดหิมะ / ตุ๊กตา / เงา: สร้างตามชนิด+ขนาด · ย้ายแบบนุ่ม ๆ (ตุ๊กตาเดินได้)
    const zAlive = new Set<number>();
    for (const z of state.zones) {
      if (z.kind !== "snow" && z.kind !== "doll" && z.kind !== "shadow" && z.kind !== "seed" && z.kind !== "ring") continue;
      zAlive.add(z.id);
      const key = z.kind === "seed" ? `seed:${z.growIn}` : `${z.kind}:${z.rx ?? z.radius}:${z.ry ?? z.radius}`;
      let rec = this.zoneDecos.get(z.id);
      const to = this.world(z.center, 0);
      if (rec && rec.key !== key) { this.scene.remove(rec.d); rec.d.userData.dispose(); rec = undefined; }
      if (!rec) {
        const d = z.kind === "snow" ? snowFieldDeco(z.rx ?? 1, z.ry ?? 1)
          : z.kind === "ring" ? goldRingDeco(z.center, z.radius)
          : z.kind === "doll" ? dollDeco()
          : z.kind === "seed" ? lotusBudDeco(Math.max(0, Math.min(1, 1 - (z.growIn ?? 3) / 3)))
          : shadowDeco(this.shadowBody(z.ownerUid, state));
        d.position.set(to.x, d.position.y, to.z);
        rec = { d, key };
        this.zoneDecos.set(z.id, rec);
        this.scene.add(d);
      }
      rec.d.userData.to = to;
      rec.d.userData.armed = !!z.armed;
      if (z.kind === "snow") {
        rec.d.userData.life = Math.min(1, z.turnsLeft / SNOW_TURNS);
        this.turnNumber(z.center, z.turnsLeft);
      }
    }
    for (const [id, r] of this.zoneDecos) if (!zAlive.has(id)) { this.scene.remove(r.d); r.d.userData.dispose(); this.zoneDecos.delete(id); }
    for (const [id, d] of this.lotuses) if (!flowers.has(id)) { this.scene.remove(d); d.userData.dispose(); this.lotuses.delete(id); }

    for (const p of hl.moves) { this.mark(p, "#2ecc40", 0.62, TOP + 0.02, 0.9); this.outline(p, "#1b7a2a"); }
    for (const p of hl.attackRange ?? []) this.mark(p, "#ff3b30", 0.2);
    for (const p of hl.plantPick ?? []) { this.mark(p, "#6a994e", 0.5); this.icon(p, "seed"); }
    for (const p of hl.spawnPick ?? []) {
      this.mark(p, "#2ecc71", 0.45);
      const a = spawnArrow(state.activeTeam);
      a.position.copy(this.world(p, TOP + 0.12));
      this.dynamic.add(a);
    }
    for (const p of hl.skillTiles) this.mark(p, "#9b5de5", 0.5, TOP + 0.02, 0.88);
    for (const p of hl.preview) {
      this.mark(p, hl.previewColor ?? "#ff3b30", 0.55, TOP + 0.03);
      this.outline(p, hl.previewColor ?? "#ff3b30");
    }
  }

  private buildTowers(state: GameState, hl: Highlights): void {
    const shield = (t: TeamId) => (state.laneShield?.[t] ?? [0, 0, 0]).map((u) => (u >= state.turn ? 1 : 0)).join("");
    const key = Object.values(state.towers).map((t) => `${t.team}${t.hp}${shield(t.team)}`).join("|") + `|${hl.tower ?? ""}`;
    if (key === this.towerKey) return;
    this.towerKey = key;
    this.towersGroup.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); } });
    this.towersGroup.clear();
    const box = (g: THREE.Group, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };

    for (const t of Object.values(state.towers)) {
      const g = new THREE.Group();
      const alive = t.hp > 0;
      const main = alive ? TEAM_COLOR[t.team] : "#8a8a8a";
      const stone = alive ? "#e9e4da" : "#9a9a9a";
      const xs = t.tiles.map((p) => p.x);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const w = Math.max(...xs) - Math.min(...xs) + 1;
      const z = t.tiles[0].y;
      const h = alive ? 0.55 : 0.25;
      // กำแพง + ใบเสมา · ช่วงที่ข้ามแม่น้ำเป็นสะพานโค้ง (น้ำไหลลอดใต้ซุ้ม)
      const x0 = Math.min(...xs);
      for (let i = 0; i < w;) {
        const wet = !isWalkable({ x: x0 + i, y: z });
        let j = i;
        while (j < w && !isWalkable({ x: x0 + j, y: z }) === wet) j++;
        const sw = j - i;
        const sx = x0 + i + sw / 2 - 0.5;
        const l = x0 + i - 0.5 + (i === 0 ? 0.05 : 0);
        const r = x0 + j - 0.5 - (j === w ? 0.05 : 0);
        if (!wet) box(g, (l + r) / 2, TOP + h / 2, z, r - l, h, 0.8, stone);
        else g.add(...archBridge(sw, TOP + h - WATER_TOP, stone, z, sx));
        i = j;
      }
      box(g, cx, TOP + h - 0.07, z, w - 0.05, 0.16, 0.86, shade(main, 0.1)); // สูงกว่ากำแพงนิด กันผิวซ้อนระดับเดียวกัน (กะพริบตอนเลื่อนกล้อง)
      if (alive) {
        for (let i = 0; i < w * 2; i++) {
          const x = cx - w / 2 + 0.25 + i * 0.5;
          box(g, x, TOP + h + 0.12, z - 0.32, 0.22, 0.24, 0.16, stone);
          box(g, x, TOP + h + 0.12, z + 0.32, 0.22, 0.24, 0.16, stone);
        }
        // หอ 1 หลังต่อเลน (ป้อมยาวเต็มแถว: เลนซ้าย/กลาง/ขวา) + หลังคาสีทีม + ธงที่หอกลาง
        const front = t.team === "A" ? -0.41 : 0.41;
        for (const lane of [0, 1, 2]) {
          const lx = t.tiles.filter((p) => laneOf(p.x) === lane && isWalkable(p)).map((p) => p.x);
          const tx = (Math.min(...lx) + Math.max(...lx)) / 2;
          box(g, tx, TOP + h + 0.35, z, 1.2, 0.7, 0.7, stone);
          box(g, tx, TOP + h + 0.8, z, 1.35, 0.22, 0.85, main);
          box(g, tx, TOP + h + 1.0, z, 0.9, 0.2, 0.6, shade(main, -0.08));
          box(g, tx, TOP + 0.2, z + front, 0.45, 0.4, 0.04, "#5a4030");
          if (lane === 1) {
            box(g, tx, TOP + h + 1.45, z, 0.06, 0.7, 0.06, "#6b4f35");
            box(g, tx + 0.2, TOP + h + 1.65, z, 0.36, 0.24, 0.04, main);
          }
          // พลัง zuse กันเลนนี้อยู่: กำแพงเรืองสีเหลือง
          if ((state.laneShield?.[t.team]?.[lane] ?? 0) >= state.turn) {
            const lw = Math.max(...lx) - Math.min(...lx) + 1;
            const glow = new THREE.Mesh(new THREE.BoxGeometry(lw + 0.1, h + 0.5, 1), new THREE.MeshBasicMaterial({ color: "#ffd60a", transparent: true, opacity: 0.35, depthWrite: false }));
            glow.position.set(tx, TOP + (h + 0.5) / 2, z);
            g.add(glow);
          }
        }
      }
      // ป้ายเลือดป้อมอยู่ด้านนอกแผนที่ (ไม่ทับตัวละครที่ยืนหน้าป้อม) · มีทุกเลน เพราะกล้องเห็นทีละเลน
      const tex = this.barTex(`${t.hp}/${t.maxHp}`, t.hp / t.maxHp, hl.tower === t.team);
      for (const lx of [2, 7.5, 13]) {
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
        label.position.set(lx, TOP + 0.2, z + (t.team === "A" ? 1.1 : -1.1));
        label.scale.set(2.1, 0.66, 1);
        label.center.set(0.5, 0.5);
        label.renderOrder = 5;
        g.add(label);
      }
      if (hl.tower === t.team) {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.06, 1.05), new THREE.MeshBasicMaterial({ color: "#ff3b30", transparent: true, opacity: 0.7 }));
        ring.position.set(cx, TOP + 0.04, z);
        g.add(ring);
      }
      this.towersGroup.add(g);
    }
  }

  private buildUnits(state: GameState, hl: Highlights): void {
    const seen = new Set<string>();
    for (const u of state.units) {
      if (!u.pos) continue;
      seen.add(u.uid);
      const selected = hl.selected?.uid === u.uid;
      const targeted = hl.targets.some((t) => t.uid === u.uid);
      const icons = BOARD_STATUS.filter(([k]) => hasStatus(u, k as never)).map(([k]) => k).join(",");
      const key = `${u.defId}|${u.team}|${u.hp}|${u.maxHp}|${shieldOf(u)}|${icons}|${selected}|${targeted}`;
      let obj = this.units.get(u.uid);
      const target = this.world(u.pos, TOP);
      if (u.defId === "zuse") target.x += 0.5; // zuse กว้าง 2 ช่อง: ยืนกึ่งกลางสองช่อง
      if (!obj) {
        obj = this.makeUnit(u);
        obj.shown.copy(target);
        this.units.set(u.uid, obj);
        this.scene.add(obj.group);
      }
      const prev = obj.sprite.userData.pos as Pos | undefined;
      if (prev && (prev.x !== u.pos.x || prev.y !== u.pos.y) && obj.model) {
        // เดินไปที่ใหม่ → กระโดดทีละช่องตามทางที่เดิน
        const lift = target.clone().sub(this.world(u.pos, TOP));
        obj.hopFrom.copy(obj.shown);
        obj.hopT = 0;
        const big = this.bigJumps.delete(u.uid);
        const dash = this.dashes.delete(u.uid);
        const rocket = this.rockets.delete(u.uid);
        obj.hopTime = rocket ? BLUE_ROCKET.time : big ? PANGKO_JUMP.time : dash ? MESU_DASH.time : HOP_TIME;
        obj.hopHeight = rocket ? BLUE_ROCKET.height : big ? PANGKO_JUMP.height : dash ? MESU_DASH.height : HOP_HEIGHT;
        obj.hops = big || dash || rocket ? [target.clone()] : hopPath(u.walked, prev, u.pos).map((p) => this.world(p, TOP).add(lift));
      }
      // ของติดตัวตามสถานะ
      // พาสซีฟเมซู: stun แบบ "กลายเป็นหิน" = ทั้งตัวเป็นสีหิน (ไม่มีดาว)
      const stone = !!obj.model && u.statuses.some((x) => x.kind === "stun" && x.source === "mesu.passive");
      if (stone !== !!obj.stone) {
        this.setStone(obj, stone);
        this.fxl.petrify(u.pos, !stone);
      }
      // พาสซีฟ Elisia: stun แบบ "แช่แข็ง" = ก้อนน้ำแข็งครอบ (ไม่มีดาว)
      const frozen = u.statuses.some((x) => x.kind === "stun" && x.source === "elisha.freeze");
      for (const [k, make] of DECOS) {
        const on = k === "frozen" ? frozen : k === "pangkoArmor" ? !!obj.model && hasStatus(u, "pangkoAromatic") : hasStatus(u, k as never) && !(k === "stun" && (stone || frozen));
        const d = obj.decos.get(k);
        if (on && !d) {
          // ดาว stun ติดไปกับโมเดล (โมเดลเอนหลัง หัวไม่ได้อยู่ตรงเหนือเท้า) · อย่างอื่นอยู่ที่เท้า
          const onHead = HEAD_DECOS.has(k) && obj.model;
          const nd = make(onHead ? obj.headY + 0.12 : 0.75);
          obj.decos.set(k, nd);
          (onHead || ((k === "pangkoArmor" || k === "kayRage") && obj.model) ? obj.model! : obj.group).add(nd);
        } else if (!on && d) {
          d.parent?.remove(d);
          d.userData.dispose();
          obj.decos.delete(k);
        }
      }
      const sword = obj.model?.getObjectByName("sword");
      if (sword) sword.visible = !obj.decos.has("pangkoArmor");
      obj.selected = selected;
      obj.target.copy(target);
      obj.sprite.userData.pos = { ...u.pos };
      if (obj.key !== key) {
        obj.key = key;
        const old = obj.sprite.material.map;
        obj.sprite.material.map = this.unitTex(u, icons, selected, targeted);
        obj.sprite.material.needsUpdate = true;
        old?.dispose();
        // วงใต้เท้า: เหลือง = เลือกอยู่ · แดง = ตีได้
        const ring = obj.group.getObjectByName("ring") as THREE.Mesh;
        ring.visible = selected || targeted;
        (ring.material as THREE.MeshBasicMaterial).color.set(targeted ? "#ff3b30" : "#ffd60a");
      }
    }
    for (const [uid, obj] of this.units) {
      if (seen.has(uid)) continue;
      obj.decos.forEach((d) => d.userData.dispose());
      this.scene.remove(obj.group);
      obj.sprite.material.map?.dispose();
      obj.sprite.material.dispose();
      this.units.delete(uid);
    }
  }

  private makeUnit(u: Unit): UnitObj {
    const def = CHARACTERS[u.defId];
    const group = new THREE.Group();
    // เงาใต้ตัว
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20).rotateX(-Math.PI / 2), this.mat("#000000", 0.22));
    shadow.position.y = 0.015;
    group.add(shadow);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffd60a", transparent: true, opacity: 0.95 }));
    ring.position.y = 0.025;
    ring.name = "ring";
    ring.visible = false;
    group.add(ring);

    const big = u.defId === "zuse" ? 3 : 1; // zuse: ก้อนใหญ่กว้าง 2 ช่อง
    if (big > 1) {
      shadow.scale.set(2.8, 1, 1.4);
      ring.scale.set(2.2, 1, 1.2);
    }
    const beast = def.monster ? buildModel(u.defId, monsterFace(u)) : null; // ปูหิน / เห็ด / zuse เทพสายฟ้า
    if (beast) {
      beast.rotation.order = "YXZ";
      group.add(beast);
      if (big === 1) shadow.scale.setScalar(1.25);
    }

    // ตัวที่มีโมเดล 3D แล้ว: โมเดลยืนบนช่อง + ป้ายหน้าเล็ก ๆ ลอยเหนือหัว
    const model = def.monster ? null : buildModel(u.defId);
    const headY = model ? new THREE.Box3().setFromObject(model).max.y : 0.6;
    if (model) {
      // พอดีช่อง + เอนหลัง: กล้องมองจากบนลงมาชัน ไม่เอนจะเห็นแต่หัว
      model.scale.setScalar(MODEL_SCALE);
      model.rotation.order = "YXZ";
      model.rotation.x = -0.5; // เอนหลัง: หน้าเงยขึ้นหากล้องที่อยู่สูง
      group.add(model);
    }

    // รูปตัวละครวาดทับทุกอย่าง: ไม่โดนป้อม/ต้นไม้บัง (เกมวางแผนต้องเห็นตัวเสมอ)
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
    sprite.center.set(0.5, 0);
    if (model) {
      sprite.scale.set(0.5, 0.61, 1);
      sprite.position.y = 1.5;
      // จุดกดได้ (หน่วยโลก)
      sprite.userData.hit = { base: 0, w: 0.9, h: 0.9 }; // แค่ลำตัว: ส่วนบนจอทับช่องข้างหน้า (กดช่องนั้นต้องได้)
    } else if (def.monster) {
      sprite.scale.set(0.5 * (big > 1 ? 1.8 : 1), 0.3 * (big > 1 ? 1.8 : 1), 1);
      sprite.position.y = beast ? new THREE.Box3().setFromObject(beast).max.y + (big > 1 ? 0.45 : 0.12) : 0.62;
    } else {
      sprite.scale.set(1.15, 1.4, 1);
      sprite.position.y = 0.04;
    }
    sprite.renderOrder = 6;
    group.add(sprite);
    return { group, sprite, beast: beast ?? undefined, idle: model ? makeIdle(u.defId, model) : undefined, idleT: Math.random() * 20, wide: big > 1, model: model ?? undefined, key: "", shown: new THREE.Vector3(), target: new THREE.Vector3(),
      hops: [], hopFrom: new THREE.Vector3(), hopT: 0, land: 0, hopTime: HOP_TIME, hopHeight: HOP_HEIGHT, decos: new Map(), headY };
  }

  // ---------- รูปบน canvas ----------

  private unitTex(u: Unit, icons: string, selected: boolean, targeted: boolean): THREE.CanvasTexture {
    const def = CHARACTERS[u.defId];
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    if (def.monster) {
      c.width = 100; c.height = 60;
      ctx.font = "bold 40px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#fff";
      ctx.strokeText(String(u.hp), 50, 32);
      ctx.fillStyle = targeted ? "#d62828" : "#1d1d1f";
      ctx.fillText(String(u.hp), 50, 32);
    } else {
      c.width = 164; c.height = 200;
      const cx = 82, cy = 82, r = 66;
      // ป้ายตั้งบนฐาน: วงกลมรูปตัวละคร + กรอบสีทีม
      ctx.fillStyle = "rgba(0,0,0,.25)";
      ctx.fillRect(cx - 5, cy + r, 10, 30);
      ctx.beginPath();
      ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
      ctx.fillStyle = selected ? "#ffd60a" : targeted ? "#ff3b30" : TEAM_COLOR[u.team];
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      const img = this.images.get(def.id);
      if (img?.complete && img.naturalWidth > 0) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      else {
        ctx.fillStyle = def.color;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 44px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(def.name.slice(0, 2), cx, cy);
      }
      ctx.restore();
      // แถบเลือด
      const bw = 130, bx = cx - bw / 2, by = 172;
      ctx.fillStyle = "#1d1d1f";
      ctx.fillRect(bx - 3, by - 3, bw + 6, 20);
      ctx.fillStyle = "#555";
      ctx.fillRect(bx, by, bw, 14);
      ctx.fillStyle = u.hp / u.maxHp > 0.3 ? "#2ecc71" : "#ff9f1c";
      ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 14);
      // โล่: แถบฟ้าทับด้านล่าง + ตัวเลข (patch v0.4)
      const sh = shieldOf(u);
      if (sh) {
        ctx.fillStyle = "#4cc9f0";
        ctx.fillRect(bx, by + 8, bw * Math.min(1, sh / u.maxHp), 6);
        ctx.font = "bold 46px sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 10;
        ctx.strokeStyle = "#0b2545";
        ctx.strokeText(`+${sh}`, bx + bw + 18, by - 24);
        ctx.fillStyle = "#8be9ff";
        ctx.fillText(`+${sh}`, bx + bw + 18, by - 24);
      }
      icons.split(",").filter(Boolean).forEach((k, i) => {
        drawIcon(ctx, k, 18 + i * 34, 18, 32, BOARD_STATUS.find(([n]) => n === k)![1], "#fff");
      });
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private textTex(text: string, color: string, size: number, stroke = true): THREE.CanvasTexture {
    const key = `${text}|${color}|${size}|${stroke}`;
    const hit = this.texCache.get(key);
    if (hit) return hit;
    const c = document.createElement("canvas");
    c.width = size * 2;
    c.height = size * 1.3;
    const ctx = c.getContext("2d")!;
    ctx.font = `bold ${size}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (stroke) {
      ctx.lineWidth = size / 6;
      ctx.strokeStyle = "#fff";
      ctx.strokeText(text, c.width / 2, c.height / 2);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, c.width / 2, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (this.texCache.size > 200) this.texCache.clear();
    this.texCache.set(key, tex);
    return tex;
  }

  private iconTex(name: string): THREE.CanvasTexture {
    const key = `icon|${name}`;
    const hit = this.texCache.get(key);
    if (hit) return hit;
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const color = name === "seed" ? "#2d6a4f" : name === "pin" ? "#1b4332" : "#1d1d1f";
    drawIcon(c.getContext("2d")!, name, 48, 48, 76, color, "#fff");
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texCache.set(key, tex);
    return tex;
  }

  private barTex(text: string, frac: number, danger: boolean): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 80;
    const ctx = c.getContext("2d")!;
    if (document.body.classList.contains("ui-pixel")) return this.pixelBarTex(c, ctx, text, frac, danger);
    ctx.fillStyle = danger ? "rgba(214,40,40,.9)" : "rgba(29,29,31,.8)";
    ctx.beginPath();
    ctx.roundRect(8, 4, 240, 72, 16);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fillIconText(ctx, "tower", text, 128, 30, 30, "#fff");
    ctx.fillStyle = "#555";
    ctx.fillRect(28, 54, 200, 10);
    ctx.fillStyle = "#2ecc71";
    ctx.fillRect(28, 54, 200 * Math.max(0, frac), 10);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** ป้ายเลือดป้อมแบบธีมพิกเซล: กรอบไม้มุมแหว่ง + หลอดเลือดเป็นช่อง (สีเดียวกับ ui-pixel.css) */
  private pixelBarTex(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D, text: string, frac: number, danger: boolean): THREE.CanvasTexture {
    const u = 4; // 1 พิกเซลของ UI
    const box = (x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    /** สี่เหลี่ยมมุมแหว่ง (ตัดมุมละ 1 พิกเซล) */
    const notched = (x: number, y: number, w: number, h: number, color: string) => {
      box(x + u, y, w - 2 * u, h, color);
      box(x, y + u, w, h - 2 * u, color);
    };
    const X = 8, Y = 4, W = 240, H = 70;
    notched(X, Y + u, W, H, "rgba(42,22,8,.45)"); // เงาแข็งด้านล่าง
    notched(X, Y, W, H - u, "#2a1608"); // ขอบดำ
    box(X + u, Y + u, W - 2 * u, H - 3 * u, danger ? "#e9c46a" : "#c96f2c"); // ขอบไม้ (อันตราย = ทอง)
    box(X + u, Y + u, W - 2 * u, u, danger ? "#fff1a8" : "#f0a45a"); // ไฮไลต์บน
    box(X + 2 * u, Y + 2 * u, W - 4 * u, H - 5 * u, danger ? "#a8261c" : "#4a2c18"); // พื้นในกรอบ
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fillIconText(ctx, "tower", text, 130, 30, 30, "#2a1608"); // เงาตัวหนังสือ
    fillIconText(ctx, "tower", text, 128, 28, 30, "#fbe8c8");
    // หลอดเลือดเป็นช่อง
    const bx = 30, by = 50, bw = 196, bh = 10;
    box(bx - u / 2, by - u / 2, bw + u, bh + u, "#2a1608");
    box(bx, by, bw, bh, "#351e0f");
    const fill = Math.round(bw * Math.max(0, Math.min(1, frac)));
    box(bx, by, fill, bh, "#4cbb3c");
    box(bx, by, fill, 3, "#8ff06a");
    box(bx, by + bh - 3, fill, 3, "#2f8a2a");
    for (let x = bx + 10; x < bx + fill; x += 12) box(x, by, 2, bh, "rgba(42,22,8,.55)");
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------- วาด / แอนิเมชัน ----------

  private loop(): void {
    if (this.raf) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const moving = this.step(dt);
      const active = moving || this.fx.length > 0 || this.fxl.busy || this.decoCount > 0;
      // ฉากมีชีวิตอย่างเดียว (ไม่มีอะไรในเกมขยับ): วาดแค่ ~30 เฟรม/วิ · ซ่อนกระดานอยู่ (โหมด 2D) = ไม่วาด
      const ambient = this.ambientOn && this.canvas.offsetParent !== null;
      if (active || !ambient || now - this.lastAmbient >= 33) {
        if (ambient) {
          const adt = Math.min(0.1, (now - (this.lastAmbient || now)) / 1000);
          this.windTime.value = now / 1000;
          this.ambient.update(now / 1000, adt);
          this.lastAmbient = now;
        }
        this.drawFx(now);
        this.fxl.update(now);
        this.decoCount = 0;
        for (const u of this.units.values()) for (const d of u.decos.values()) { d.userData.tick(now / 1000); this.decoCount++; }
        for (const d of this.lotuses.values()) { d.userData.tick(now / 1000); this.decoCount++; }
        for (const d of [...this.storms.values(), ...[...this.zoneDecos.values()].map((r) => r.d)]) {
          const to = d.userData.to as THREE.Vector3;
          d.position.x += (to.x - d.position.x) * Math.min(1, dt * 4);
          d.position.z += (to.z - d.position.z) * Math.min(1, dt * 4);
          if (d.userData.body) d.userData.body.rotation.y = this.yawShown + 0.35;
          d.userData.tick(now / 1000);
          this.decoCount++;
        }
        if (moving) this.renderer.shadowMap.needsUpdate = true;
        this.draw();
      }
      this.raf = active || ambient ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** เลื่อนกล้อง/ตัวละครเข้าหาเป้าแบบนุ่ม ๆ · คืน true ถ้ายังขยับอยู่ */
  private step(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 10);
    let moving = false;
    if (this.camShown.distanceToSquared(this.camTarget) > 1e-4) { this.camShown.lerp(this.camTarget, k); moving = true; }
    else this.camShown.copy(this.camTarget);
    const dy = this.yaw - this.yawShown;
    if (Math.abs(dy) > 1e-3) { this.yawShown += dy * k; moving = true; } else this.yawShown = this.yaw;
    for (const u of this.units.values()) {
      let lift = 0;
      let squash = 0; // + = ยุบ (เตี้ยลง/อ้วนขึ้น) · - = ยืด
      if (u.hops.length) {
        // กระโดดดึ๋ง ๆ ทีละช่อง: ย่อตัวก่อนกระโดด → ยืดตัวกลางอากาศ → ยุบตอนลงพื้น
        moving = true;
        u.hopT += dt / u.hopTime;
        while (u.hopT >= 1 && u.hops.length) { u.hopFrom.copy(u.hops.shift()!); u.hopT -= 1; }
        if (!u.hops.length) { u.shown.copy(u.hopFrom); u.hopT = 0; u.land = 1; }
        else {
          const t = u.hopT;
          const e = t * t * (3 - 2 * t);
          u.shown.lerpVectors(u.hopFrom, u.hops[0], e);
          lift = u.hopHeight * 4 * t * (1 - t);
          squash = t < 0.15 ? 0.22 * (1 - t / 0.15) : -0.12 * Math.sin(((t - 0.15) / 0.85) * Math.PI);
        }
      } else if (u.shown.distanceToSquared(u.target) > 1e-4) {
        u.shown.lerp(u.target, 1 - Math.exp(-dt * 12));
        lift = Math.min(0.15, u.shown.distanceTo(u.target) * 0.3);
        moving = true;
      } else u.shown.copy(u.target);
      if (u.land > 0) {
        u.land = Math.max(0, u.land - dt / 0.22);
        squash += 0.25 * Math.sin(u.land * Math.PI) * u.land;
        moving = true;
      }
      u.group.position.set(u.shown.x, u.shown.y + lift, u.shown.z);
      if (u.jolt) {
        // แต่ละ hit = พุ่งออกแล้วกลับใน 0.18 วิ ห่างกัน 0.2 วิ
        const sec = (performance.now() - u.jolt.t0 - u.jolt.delay) / 1000;
        const total = (u.jolt.hits - 1) * 0.2 + 0.18;
        if (sec >= total) u.jolt = undefined;
        else if (sec > 0) {
          const k = (sec % 0.2) / 0.18;
          const off = k <= 1 ? Math.sin(k * Math.PI) * u.jolt.amp : 0;
          u.group.position.addScaledVector(u.jolt.dir, off);
        }
        moving = true;
      }
      if (u.beast) {
        const sec = (this.ambientOn ? performance.now() / 1000 : 0) + u.target.x * 1.7 + u.target.z; // แต่ละตัวจังหวะไม่ตรงกัน
        const hurt = u.jolt ? Math.max(0, 1 - Math.max(0, performance.now() - u.jolt.t0 - u.jolt.delay) / 250) : 0;
        const sy = 1 + 0.03 * Math.sin(sec * 2.2) - (hurt < 1 ? 0.25 * hurt : 0);
        const sx = 1 / Math.sqrt(sy);
        u.beast.scale.set(sx, sy, sx);
        // zuse กว้าง 2 ช่อง: หันตรงตามแนวช่อง (0 หรือ 180°) เมฆจะได้ไม่ล้ำช่องอื่น
        u.beast.rotation.set(-0.45, u.wide ? Math.round(this.yawShown / Math.PI) * Math.PI : this.yawShown + 0.3, 0);
        const snap = Math.max(0, Math.sin(sec * 1.1)) ** 8; // นาน ๆ ยกก้าม/กำปั้นที
        for (const o of u.beast.children) {
          if (o.name === "clawL") o.rotation.set(-0.35 * snap, 0, 0.06 * Math.sin(sec * 2.2) - 0.25 * snap);
          else if (o.name === "clawR") o.rotation.set(-0.35 * snap, 0, -0.06 * Math.sin(sec * 2.2) + 0.25 * snap);
          else if (o.name === "spark") o.visible = (Math.floor(sec * 9) * 7 + Math.round(o.position.x * 40)) % 4 === 0;
          else if (o.name === "cap") o.rotation.z = 0.05 * Math.sin(sec * 1.6);
        }
      }
      if (u.model) {
        // กระดกเบียร์: เงยหน้าขึ้นแล้วกลับ
        let lean = -0.5;
        if (u.chug !== undefined) {
          const sec = (performance.now() - u.chug) / 1000;
          if (sec >= 1) u.chug = undefined;
          else lean -= 0.4 * Math.sin(Math.min(1, Math.max(0, (sec - 0.15) / 0.75)) * Math.PI);
          moving = true;
        }
        u.model.rotation.x = lean;
        // ท่ายืน: ตามปุ่ม "ฉากมีชีวิต" · โดนคุมจนขยับไม่ได้ = ค้างท่าเดิม
        const held = u.stone || u.decos.has("frozen") || u.decos.has("stun");
        const live = this.ambientOn && !held;
        if (live) {
          u.idleT += dt;
          u.idle?.(u.idleT, !u.decos.has("pangkoArmor") && !u.decos.has("kayRage"));
          if (u.selected && !u.hops.length && !u.pose) u.group.position.y += 0.07 * Math.abs(Math.sin(u.idleT * 3.6)); // ตัวที่เลือกอยู่: เด้งให้รู้ว่าถึงตา
        }
        const sy = 1 - squash + (this.ambientOn ? 0.02 * Math.sin(u.idleT * 2.1) : 0);
        const sx = 1 / Math.sqrt(sy); // ปริมาตรเท่าเดิม: เตี้ยลงก็อ้วนขึ้น
        u.model.scale.set(MODEL_SCALE * sx, MODEL_SCALE * sy, MODEL_SCALE * sx);
      }
      // หันหน้าเข้ากล้อง (เอียง 3/4 นิดนึงให้เห็นความหนา)
      if (u.model) u.model.rotation.y = this.yawShown + 0.35;
      if (u.whipT0 && u.model) {
        const on = performance.now() - u.whipT0 < (KAY_WHIP + 0.2) * 1000;
        const whip = u.model.getObjectByName("whip");
        if (whip) whip.visible = !on;
        if (!on) u.whipT0 = undefined;
        moving = true;
      }
      if (u.pose && u.model) {
        moving = true;
        const sec = (performance.now() - u.pose.t0) / 1000;
        // จรวด: จบตอนลงพื้นจริง (เครื่องช้าก็ไม่หลุดกลางอากาศ)
        if (u.pose.kind === "ride" ? sec > 0.1 && !u.hops.length : sec >= u.pose.dur) this.endPose(u);
        else if (u.pose.kind === "type") {
          u.model.rotation.y = this.yawShown + 0.95; // หันข้าง: เห็นแป้นพิมพ์
          u.model.rotation.x = -0.32 + 0.03 * Math.sin(sec * 13);
        }
        else if (u.pose.kind === "blast") {
          u.model.rotation.y = u.pose.yaw!;
          u.model.rotation.x = -0.12 - 0.1 * Math.min(1, Math.max(0, (sec - 0.18) / 0.08)) * Math.max(0, 1 - sec / u.pose.dur);
        } else {
          // จรวดอยู่ซ้ายจอ ตัวเกาะทางขวา หันหน้าเข้าหาจรวด
          const rx = Math.cos(this.yawShown), rz = -Math.sin(this.yawShown);
          const r = u.decos.get("rocket")!;
          r.position.set(-rx * 0.34, 0.15, -rz * 0.34);
          r.rotation.set(-0.6, this.yawShown + 0.2, 0); // เอนหลัง: กล้องมองจากบน จะได้เห็นทั้งลำกับไฟท้าย
          u.model.position.set(rx * 0.28, 0.2, rz * 0.28);
          u.model.rotation.y = this.yawShown - 0.8;
          u.model.rotation.x = -0.35;
        }
      }
    }
    if (this.shakeAmt > 0.003) { this.shakeAmt *= Math.exp(-dt * 9); moving = true; } else this.shakeAmt = 0;
    return moving;
  }

  private drawFx(now: number): void {
    this.fx = this.fx.filter((f) => {
      const t = (now - f.t0) / f.dur;
      if (t >= 1) {
        if (f.obj) this.scene.remove(f.obj);
        if (f.kind === "text") f.obj?.material.dispose();
        return false;
      }
      if (t < 0) return true;
      if (f.kind === "flash") {
        if (!f.obj) {
          f.obj = new THREE.Group();
          for (const p of f.tiles) {
            const m = new THREE.Mesh(this.quad, new THREE.MeshBasicMaterial({ color: f.color, transparent: true, depthWrite: false }));
            m.position.copy(this.world(p, TOP + 0.05));
            f.obj.add(m);
          }
          this.scene.add(f.obj);
        }
        const a = Math.max(0, 0.8 * (1 - t)) * (0.6 + 0.4 * Math.sin(t * Math.PI * 4));
        f.obj.position.y = t * 0.3;
        f.obj.children.forEach((m) => ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = a);
        if (t > 0.97) f.obj.children.forEach((m) => ((m as THREE.Mesh).material as THREE.Material).dispose());
      } else {
        if (!f.obj) {
          f.obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTex(f.text, f.color, 64), depthTest: false, transparent: true }));
          const s = f.size / 40;
          f.obj.scale.set(s * 2, s * 1.3, 1);
          f.obj.renderOrder = 10;
          this.scene.add(f.obj);
        }
        f.obj.position.copy(this.world(f.at, TOP + 1.2 + t * 0.7));
        f.obj.material.opacity = 1 - t;
      }
      return true;
    });
  }

  private draw(): void {
    this.resize();
    this.updateCamera();
    this.renderer.render(this.scene, this.cam);
  }
}
