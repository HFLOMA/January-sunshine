// ป้อมของทั้งสองทีม: ตัวปราสาท (castle.ts) + ป้ายเลือด + กำแพงเรืองของพลัง zuse + แถบแดงตอนถูกเล็ง
import * as THREE from "three";
import type { GameState, TeamId, Tower } from "../../core/types";
import type { Highlights } from "../BoardView";
import { buildCastle, laneCols, WALL_H } from "./castle";
import { TOP } from "./layout";
import { towerBarTexture } from "./textures";

/** พลัง zuse กันเลนไหนอยู่: กำแพงเรืองสีเหลือง */
function addZuseShields(g: THREE.Group, t: Tower, state: GameState, z: number): void {
  const h = WALL_H.alive + 0.5;
  for (const lane of [0, 1, 2]) {
    if ((state.laneShield?.[t.team]?.[lane] ?? 0) < state.turn) continue;
    const cols = laneCols(t, lane);
    const [l, r] = [Math.min(...cols), Math.max(...cols)];
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(r - l + 1.1, h, 1.1),
      new THREE.MeshBasicMaterial({ color: "#ffd60a", transparent: true, opacity: 0.35, depthWrite: false }),
    );
    glow.position.set((l + r) / 2, TOP + h / 2, z);
    g.add(glow);
  }
}

/** ป้ายเลือดป้อมอยู่ด้านนอกแผนที่ (ไม่ทับตัวละครที่ยืนหน้าป้อม) · มีทุกเลน เพราะกล้องเห็นทีละเลน */
function addHpLabels(g: THREE.Group, t: Tower, z: number, aimed: boolean): void {
  const tex = towerBarTexture(`${t.hp}/${t.maxHp}`, t.hp / t.maxHp, aimed);
  for (const lx of [2, 7.5, 13]) {
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    label.position.set(lx, TOP + 0.2, z + (t.team === "A" ? 1.45 : -1.45));
    label.scale.set(2.1, 0.66, 1);
    label.center.set(0.5, 0.5);
    label.renderOrder = 5;
    g.add(label);
  }
}

function buildTower(t: Tower, state: GameState, aimed: boolean): THREE.Group {
  const g = buildCastle(t);
  const z = t.tiles[0].y;
  if (t.hp > 0) addZuseShields(g, t, state, z);
  addHpLabels(g, t, z, aimed);
  if (aimed) {
    const xs = t.tiles.map((p) => p.x);
    const [l, r] = [Math.min(...xs), Math.max(...xs)];
    const ring = new THREE.Mesh(
      new THREE.BoxGeometry(r - l + 1.1, 0.06, 1.05),
      new THREE.MeshBasicMaterial({ color: "#ff3b30", transparent: true, opacity: 0.7 }),
    );
    ring.position.set((l + r) / 2, TOP + 0.04, z);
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
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.group.clear();
    for (const t of towers) this.group.add(buildTower(t, state, hl.tower === t.team));
  }
}
