// ฉากกระดาน: ทางเดินหินกลางทุ่งหญ้า · แม่น้ำคั่นเลนมีสะพานไม้ · ค่ายมอน · แคมป์ ป่า และภูเขารอบนอก
// ทุกอย่างเป็นกล่องที่รวมเป็น InstancedMesh ก้อนเดียว (วาดทีเดียว) สร้างครั้งเดียวตอนเปิดเกม
import * as THREE from "three";
import { spawnTiles } from "../../core/game";
import type { Pos, TeamId } from "../../core/types";
import { isWalkable, MAP_HEIGHT, MAP_WIDTH, MONSTER_SPAWNS } from "../../data/map";
import { Ambient, WIND, windMaterial, type AmbientSpots } from "../ambient";
import { MARGIN, shade, TEAM_COLOR, TOP } from "./layout";
import { campProp, campSite, FENCE, fence, hash, smoothNoise, tree, type AddBox, type Face } from "./scenery";

/** ช่องที่เป็นแม่น้ำ (คอลัมน์) · ช่องที่เดินได้บนแม่น้ำ = สะพาน */
const RIVER_COLS = [4, 5, 10, 11];
/** เลยจากแผนที่เท่านี้ = เลิกเป็นแคมป์ เริ่มเป็นป่าทึบ */
const CAMP_TO = 7;
/** เลยจากแผนที่เท่านี้ = ภูเขา */
const MOUNT = 9;
const CAMPS = new Set(MONSTER_SPAWNS.map((m) => `${m.pos.x},${m.pos.y}`));

interface Box {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  color: THREE.Color;
  wind: number;
}

/** ของที่ใช้ตอนปูพื้นทีละช่อง */
interface Ground {
  add: AddBox;
  /** จุดที่ของมีชีวิต (ผีเสื้อ ปลา ควันไฟ) ไปอยู่ได้ */
  spots: AmbientSpots;
  /** ช่องเกิดของแต่ละทีม */
  spawn: Map<string, TeamId>;
  /** ช่องที่แคมป์จองไว้ (ไม่วางต้นไม้/หินทับ) */
  reserved: Set<string>;
}

/** คอลัมน์พื้นจาก -1 ถึงความสูง top */
function column(add: AddBox, x: number, z: number, top: number, color: THREE.Color | string, side = "#8a6f4e"): void {
  add(x, (top - 1.2) / 2, z, 1, top + 1.2, 1, side);
  add(x, top - 0.06, z, 1, 0.12, 1, color);
}

/** สะพานไม้: แผ่นไม้ขวางทาง + เสา */
function bridgeTile({ add, spots }: Ground, x: number, y: number): void {
  add(x, TOP - 0.55, y, 1, 0.1, 1, "#3e6f8a");
  for (let i = 0; i < 4; i++)
    add(x, TOP - 0.08, y - 0.375 + i * 0.25, 0.98, 0.14, 0.22, shade("#b9854f", (hash(x, y, i) - 0.5) * 0.08));
  add(x, TOP - 0.3, y - 0.48, 0.12, 0.5, 0.08, "#7a5230");
  add(x, TOP - 0.3, y + 0.48, 0.12, 0.5, 0.08, "#7a5230");
  spots.bridgePosts.push(new THREE.Vector3(x, 0, y - 0.48), new THREE.Vector3(x, 0, y + 0.48));
}

/** ทางเดินหิน: ฐานเข้ม + แผ่นหินเล็กกว่าช่องนิดหน่อย (เห็นเส้นช่องชัด) · ช่องเกิด = สีทีม */
function stoneTile({ add, spawn }: Ground, x: number, y: number, r: number): void {
  const team = spawn.get(`${x},${y}`);
  add(x, (TOP - 0.1 - 1.2) / 2, y, 1, TOP - 0.1 + 1.2, 1, "#9c8a6c");
  const base = team ? shade(TEAM_COLOR[team], 0.28) : new THREE.Color((x + y) % 2 ? "#f6efdc" : "#ece2c8");
  add(x, TOP - 0.07, y, 0.92, 0.14, 0.92, base.clone().offsetHSL(0, 0, (r - 0.5) * 0.04));
  // รายละเอียดเล็ก ๆ บนหิน: รอยแตก/ตะไคร่ (เตี้ยมาก ไม่บังอะไร)
  if (!team && r < 0.16)
    add(
      x + (hash(x, y, 1) - 0.5) * 0.5,
      TOP + 0.005,
      y + (hash(x, y, 2) - 0.5) * 0.5,
      0.18,
      0.02,
      0.12,
      r < 0.08 ? "#b9c98f" : "#d8ccae",
    );
}

/** ค่ายมอนสเตอร์: เกาะหินกลางน้ำ (มอนกลาง) / ลานหญ้ามีหินล้อม (มอนข้าง) */
function monsterTile({ add }: Ground, x: number, y: number, r: number): void {
  const river = RIVER_COLS.includes(x);
  column(add, x, y, TOP, river ? "#a7b0a4" : "#7fb069", river ? "#7d8a80" : undefined);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r;
    add(x + Math.cos(a) * 0.42, TOP + 0.05, y + Math.sin(a) * 0.42, 0.14, 0.1, 0.14, river ? "#d8d2c2" : "#c9c3b0");
  }
}

/** ผิวน้ำ 1 ช่อง + คลื่นเล็ก ๆ บางช่อง */
function waterTile({ add }: Ground, x: number, y: number, r: number, lighter = 0): void {
  add(x, -0.4, y, 1, 0.6, 1, "#3e6f8a");
  add(x, 0.02, y, 1, 0.12, 1, shade("#6fc0dc", (r - 0.5) * 0.06 + lighter), WIND.water);
  if (r < 0.12) add(x + (r - 0.06) * 4, 0.1, y, 0.22, 0.08, 0.1, "#e8f7fb", WIND.wave);
}

/** แม่น้ำนอกสนาม: ไหลต่อจากในแผนที่ออกไปทั้งสองปลาย → ถึงตีนเขาเป็นน้ำตกขั้นบันได */
function outerRiverTile(g: Ground, x: number, y: number, r: number): void {
  const { add, spots } = g;
  const out = y < 0 ? -y : y - (MAP_HEIGHT - 1); // ห่างขอบแผนที่กี่ช่อง
  const toMap = y < 0 ? 1 : -1; // ทิศ z ที่หันเข้าสนาม
  if (out < MOUNT) {
    waterTile(g, x, y, r);
    if (out === MOUNT - 1) {
      // ฟองน้ำที่ฐานน้ำตก
      for (let i = 0; i < 4; i++)
        add(
          x + (hash(x, y, i + 51) - 0.5) * 0.8,
          0.12,
          y - toMap * (0.25 + hash(x, y, i + 57) * 0.2),
          0.2,
          0.1,
          0.16,
          "#f4fbfd",
          WIND.wave,
        );
    } else spots.river.push(new THREE.Vector3(x, 0, y));
    return;
  }
  const step = out - MOUNT + 1;
  const h = TOP - 0.1 + step * 0.9;
  const below = step === 1 ? 0.08 : TOP - 0.1 + (step - 1) * 0.9;
  add(x, (h - 1.2) / 2, y, 1, h + 1.2, 1, "#6f7369");
  add(x, h - 0.05, y, 1, 0.12, 1, shade("#6fc0dc", (r - 0.5) * 0.06), WIND.water);
  // ม่านน้ำตกด้านที่หันเข้าสนาม
  add(x, (below + h) / 2, y + toMap * 0.52, 1, h - below, 0.08, "#c9ecf7", WIND.fall);
}

/** ภูเขา: ยิ่งไกลยิ่งสูง · เชิงเขามีต้นไม้ กลางเขาเป็นหิน ยอดเป็นหิมะ */
function mountainTile({ add }: Ground, x: number, y: number, r: number, dist: number): void {
  const mt = Math.min(4.2, (dist - MOUNT + 1) * (0.55 + 0.9 * smoothNoise(x, y)) + smoothNoise(x + 40, y) * 0.7);
  const mtop = TOP - 0.1 + 0.6 + mt;
  const snow = mt > 2.7,
    rock = mt > 1.0;
  const color = snow
    ? shade("#f2f5f7", (r - 0.5) * 0.04)
    : rock
      ? shade((x + y) % 2 ? "#8d9189" : "#80857d", (r - 0.5) * 0.08)
      : shade((x + y) % 2 ? "#6fa553" : "#679c4c", (r - 0.5) * 0.06);
  add(x, (mtop - 1.2) / 2, y, 1, mtop + 1.2, 1, rock ? "#6f7369" : "#8a6f4e");
  add(x, mtop - 0.06, y, 1, 0.12, 1, color);
  if (!rock && r < 0.5)
    tree(add, x + (hash(x, y, 31) - 0.5) * 0.3, mtop, y + (hash(x, y, 37) - 0.5) * 0.3, 0.1 + hash(x, y, 41) * 0.9);
  else if (rock && !snow && r < 0.18) add(x, mtop + 0.12, y, 0.4, 0.24, 0.35, "#9a9e96");
}

/** ทุ่งหญ้า (ในแผนที่ = คอลัมน์ริม, นอกแผนที่ = รั้ว แคมป์ ป่า) */
function meadowTile(
  { add, spots, reserved }: Ground,
  x: number,
  y: number,
  r: number,
  dist: number,
  inMap: boolean,
): void {
  const forest = dist > CAMP_TO;
  const top =
    TOP -
    0.1 +
    (dist > FENCE && r > 0.7 && !reserved.has(`${x},${y}`) ? 0.25 : 0) +
    (forest ? Math.min(0.6, (dist - CAMP_TO) * 0.12) : 0);
  const grass = shade(
    forest ? ((x + y) % 2 ? "#6fa553" : "#679c4c") : (x + y) % 2 ? "#8cc26a" : "#82b862",
    (r - 0.5) * 0.06,
  );
  column(add, x, y, top, grass);

  // รั้วไม้ล้อมสนาม (วงที่ FENCE) · เว้นช่องตรงกลางของแต่ละด้านเป็นทางเข้า
  if (dist === FENCE) fence(add, x, y, top);
  // แคมป์รอบสนาม
  const nearCamp = reserved.has(`${x},${y}`);
  if (dist > FENCE && dist <= CAMP_TO && !nearCamp && campProp(add, x, y, top, r)) return;
  // ป่าทึบรอบนอก: ยิ่งไกลยิ่งแน่น
  if (forest) {
    if (r < 0.45 + (dist - CAMP_TO) * 0.08)
      tree(add, x + (hash(x, y, 31) - 0.5) * 0.3, top, y + (hash(x, y, 37) - 0.5) * 0.3, 0.1 + hash(x, y, 41) * 0.9);
    return;
  }

  // ของตกแต่ง: อยู่ห่างเลนอย่างน้อย 2 ช่อง จะได้ไม่บังตัวละคร
  if (dist >= 1) spots.meadow.push(new THREE.Vector3(x, top, y));
  // ใบหญ้าไหว (นอกแผนที่เท่านั้น ในเลนสะอาด)
  if (dist >= 1 && r >= 0.3 && r < 0.62) {
    for (let i = 0; i < 3; i++) {
      const gx = x + (hash(x, y, i + 11) - 0.5) * 0.75;
      const gz = y + (hash(x, y, i + 17) - 0.5) * 0.75;
      const h = 0.12 + hash(x, y, i + 23) * 0.1;
      add(gx, top + h / 2, gz, 0.045, h, 0.045, shade("#6aab4c", (hash(x, y, i) - 0.5) * 0.1), WIND.grass);
    }
  }
  if (dist > FENCE && !nearCamp) {
    if (r < 0.16) tree(add, x, top, y, r * 2);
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

/** เลือกว่าช่องนี้เป็นพื้นแบบไหน */
function groundTile(g: Ground, p: Pos): void {
  const { x, y } = p;
  const inMap = x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT;
  const river = RIVER_COLS.includes(x);
  const r = hash(x, y);
  if (inMap && isWalkable(p)) return river ? bridgeTile(g, x, y) : stoneTile(g, x, y, r);
  if (inMap && CAMPS.has(`${x},${y}`)) return monsterTile(g, x, y, r);
  if (inMap && river) {
    waterTile(g, x, y, r, y % 3 === 0 ? 0.02 : 0);
    g.spots.river.push(new THREE.Vector3(x, 0, y));
    return;
  }
  if (river && (y < 0 || y >= MAP_HEIGHT)) return outerRiverTile(g, x, y, r);
  const dist = inMap ? 0 : Math.max(-x, x - (MAP_WIDTH - 1), -y, y - (MAP_HEIGHT - 1), 0);
  if (dist >= MOUNT) return mountainTile(g, x, y, r, dist);
  meadowTile(g, x, y, r, dist, inMap);
}

/** แคมป์พักแรม: ฝั่งละ 2 หย่อม (เต็นท์ 1–2 หลังหันเข้ากองไฟ + ขอนนั่ง) · ฝั่ง B = หมุน 180° ของฝั่ง A */
function campList(): { x: number; y: number; face: Face; tents: number; team: TeamId }[] {
  // face = ทิศที่ประตูเต็นท์หัน (ไปทางกองไฟ/สนาม)
  const campsA: { x: number; y: number; face: Face; tents: number }[] = [
    { x: -5, y: 14, face: "px", tents: 2 },
    { x: 8, y: MAP_HEIGHT + 3, face: "nz", tents: 1 },
  ];
  const flip = (f: Face): Face => (({ px: "nx", nx: "px", pz: "nz", nz: "pz" }) as const)[f];
  return [
    ...campsA.map((c) => ({ ...c, team: "A" as TeamId })),
    ...campsA.map((c) => ({
      x: MAP_WIDTH - 1 - c.x,
      y: MAP_HEIGHT - 1 - c.y,
      face: flip(c.face),
      tents: c.tents,
      team: "B" as TeamId,
    })),
  ];
}

/** ลานหลังป้อม: ธงสีทีมบนฝั่งหญ้าสองข้างเลนกลาง (ไม่ปักในแม่น้ำ) */
function flags(add: AddBox): void {
  for (const team of ["A", "B"] as TeamId[]) {
    const z = team === "A" ? MAP_HEIGHT + 0.5 : -1.5;
    for (const x of [6, 9]) {
      add(x, TOP + 0.7, z, 0.08, 1.6, 0.08, "#6b4f35");
      add(x + 0.22, TOP + 1.3, z, 0.4, 0.3, 0.04, TEAM_COLOR[team], WIND.flag);
    }
  }
}

/** กล่องทั้งหมด → InstancedMesh ก้อนเดียว */
function instanced(list: Box[], geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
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
  return mesh;
}

/** สร้างฉากทั้งหมดใส่ scene · คืนของมีชีวิต (ผีเสื้อ ปลา ควัน) กับเวลาลมให้กระดานขยับต่อ */
export function buildTerrain(scene: THREE.Scene): { ambient: Ambient; windTime: { value: number } } {
  const boxes: Box[] = [];
  const add: AddBox = (x, y, z, sx, sy, sz, color, wind = WIND.none) =>
    boxes.push({ x, y, z, sx, sy, sz, color: typeof color === "string" ? new THREE.Color(color) : color, wind });
  const bounds = { minX: -MARGIN + 1, maxX: MAP_WIDTH + MARGIN - 2, minZ: -MARGIN + 1, maxZ: MAP_HEIGHT + MARGIN - 2 };
  const spots: AmbientSpots = {
    meadow: [],
    river: [],
    bridgePosts: [],
    fires: [],
    mapW: MAP_WIDTH,
    mapH: MAP_HEIGHT,
    bounds,
  };

  const spawn = new Map<string, TeamId>();
  for (const t of ["A", "B"] as TeamId[]) for (const p of spawnTiles(t)) spawn.set(`${p.x},${p.y}`, t);
  const camps = campList();
  const reserved = new Set<string>();
  for (const c of camps)
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) reserved.add(`${c.x + dx},${c.y + dy}`);

  const ground: Ground = { add, spots, spawn, reserved };
  for (let y = -MARGIN; y < MAP_HEIGHT + MARGIN; y++)
    for (let x = -MARGIN; x < MAP_WIDTH + MARGIN; x++) groundTile(ground, { x, y });
  for (const c of camps) {
    const top = TOP - 0.1;
    campSite(add, c.x, c.y, top, c.face, c.tents, c.team);
    spots.fires.push(new THREE.Vector3(c.x, top, c.y));
  }
  flags(add);

  // ธงแยกก้อนเพราะต้องแบ่งช่องให้โบกเป็นคลื่นได้
  const { mat, uTime } = windMaterial();
  scene.add(
    instanced(
      boxes.filter((b) => b.wind !== WIND.flag),
      new THREE.BoxGeometry(1, 1, 1),
      mat,
    ),
  );
  scene.add(
    instanced(
      boxes.filter((b) => b.wind === WIND.flag),
      new THREE.BoxGeometry(1, 1, 1, 8, 1, 1),
      mat,
    ),
  );
  const ambient = new Ambient(spots);
  scene.add(ambient.group);
  return { ambient, windTime: uTime };
}
