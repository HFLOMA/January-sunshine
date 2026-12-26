// ป้อมของทั้งสองทีม: กำแพงยาวเต็มแถว (ข้ามแม่น้ำเป็นสะพานโค้ง) + หอ 3 หลัง + ป้ายเลือด
import * as THREE from "three";
import type { GameState, TeamId, Tower } from "../../core/types";
import { isWalkable, laneOf } from "../../data/map";
import type { Highlights } from "../BoardView";
import { shade, TEAM_COLOR, TOP } from "./layout";
import { towerBarTexture } from "./textures";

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

function box(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: THREE.ColorRepresentation,
): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
}

/** กำแพง + ใบเสมา · ช่วงที่ข้ามแม่น้ำเป็นสะพานโค้ง (น้ำไหลลอดใต้ซุ้ม) */
function addWall(g: THREE.Group, x0: number, w: number, z: number, h: number, stone: string): void {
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
}

/** หอ 1 หลังต่อเลน (ป้อมยาวเต็มแถว: เลนซ้าย/กลาง/ขวา) + หลังคาสีทีม + ธงที่หอกลาง */
function addLaneTowers(
  g: THREE.Group,
  t: Tower,
  state: GameState,
  z: number,
  h: number,
  stone: string,
  main: string,
): void {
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
      const glow = new THREE.Mesh(
        new THREE.BoxGeometry(lw + 0.1, h + 0.5, 1),
        new THREE.MeshBasicMaterial({ color: "#ffd60a", transparent: true, opacity: 0.35, depthWrite: false }),
      );
      glow.position.set(tx, TOP + (h + 0.5) / 2, z);
      g.add(glow);
    }
  }
}

/** ป้ายเลือดป้อมอยู่ด้านนอกแผนที่ (ไม่ทับตัวละครที่ยืนหน้าป้อม) · มีทุกเลน เพราะกล้องเห็นทีละเลน */
function addHpLabels(g: THREE.Group, t: Tower, z: number, aimed: boolean): void {
  const tex = towerBarTexture(`${t.hp}/${t.maxHp}`, t.hp / t.maxHp, aimed);
  for (const lx of [2, 7.5, 13]) {
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    label.position.set(lx, TOP + 0.2, z + (t.team === "A" ? 1.1 : -1.1));
    label.scale.set(2.1, 0.66, 1);
    label.center.set(0.5, 0.5);
    label.renderOrder = 5;
    g.add(label);
  }
}

function buildTower(t: Tower, state: GameState, aimed: boolean): THREE.Group {
  const g = new THREE.Group();
  const alive = t.hp > 0;
  const main = alive ? TEAM_COLOR[t.team] : "#8a8a8a";
  const stone = alive ? "#e9e4da" : "#9a9a9a";
  const xs = t.tiles.map((p) => p.x);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.max(...xs) - Math.min(...xs) + 1;
  const z = t.tiles[0].y;
  const h = alive ? 0.55 : 0.25;
  const x0 = Math.min(...xs);
  addWall(g, x0, w, z, h, stone);
  box(g, cx, TOP + h - 0.07, z, w - 0.05, 0.16, 0.86, shade(main, 0.1)); // สูงกว่ากำแพงนิด กันผิวซ้อนระดับเดียวกัน (กะพริบตอนเลื่อนกล้อง)
  if (alive) {
    for (let i = 0; i < w * 2; i++) {
      const x = cx - w / 2 + 0.25 + i * 0.5;
      box(g, x, TOP + h + 0.12, z - 0.32, 0.22, 0.24, 0.16, stone);
      box(g, x, TOP + h + 0.12, z + 0.32, 0.22, 0.24, 0.16, stone);
    }
    addLaneTowers(g, t, state, z, h, stone, main);
  }
  addHpLabels(g, t, z, aimed);
  if (aimed) {
    const ring = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.1, 0.06, 1.05),
      new THREE.MeshBasicMaterial({ color: "#ff3b30", transparent: true, opacity: 0.7 }),
    );
    ring.position.set(cx, TOP + 0.04, z);
    g.add(ring);
  }
  return g;
}

export class TowerModels {
  readonly group = new THREE.Group();
  /** หน้าตาล่าสุดที่วาดไว้ (เลือด โล่ การเล็ง) · ไม่เปลี่ยน = ไม่สร้างใหม่ */
  private key = "";

  sync(state: GameState, hl: Highlights): void {
    const shield = (t: TeamId) => (state.laneShield?.[t] ?? [0, 0, 0]).map((u) => (u >= state.turn ? 1 : 0)).join("");
    const towers = Object.values(state.towers);
    const key = towers.map((t) => `${t.team}${t.hp}${shield(t.team)}`).join("|") + `|${hl.tower ?? ""}`;
    if (key === this.key) return;
    this.key = key;
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.group.clear();
    for (const t of towers) this.group.add(buildTower(t, state, hl.tower === t.team));
  }
}
