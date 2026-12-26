// ของแบน ๆ ที่วาดบนช่อง: สีช่อง เส้นขอบ ไอคอน เลขเทิร์น · ล้างแล้ววาดใหม่ทุกครั้งที่เกมเปลี่ยน
import * as THREE from "three";
import type { GameState, Pos, Side } from "../../core/types";
import type { Highlights } from "../BoardView";
import { LOTUS, lotusPick } from "../fx/godGenerator";
import { hasIcon } from "../icons";
import { clearMat, shade, TEAM_COLOR, TOP, world } from "./layout";
import type { LabelTextures } from "./textures";

/** แผ่นช่อง (เล็กกว่าช่องนิดหน่อย เห็นเส้นช่อง) */
export const TILE = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
const AREA = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** ป้ายช่องเกิด: คริสตัลสีทีมลอยเหนือช่อง ขอบเข้ม + วงสีทีมที่พื้น (แทนไอคอนหมุดแบบแอป ให้เข้ากับฉาก voxel) */
const gemGeo = new THREE.OctahedronGeometry(0.17, 0);
const ringGeo = new THREE.RingGeometry(0.26, 0.34, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4);
const spawnMats = new Map<string, THREE.Material[]>();
function spawnArrow(team: Side): THREE.Group {
  let mats = spawnMats.get(team);
  if (!mats) {
    mats = [
      new THREE.MeshLambertMaterial({
        color: TEAM_COLOR[team],
        flatShading: true,
        emissive: shade(TEAM_COLOR[team], -0.25),
      }),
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

export class Markers {
  readonly group = new THREE.Group();

  constructor(private labels: LabelTextures) {}

  clear(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.LineSegments)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.group.clear();
  }

  mark(p: Pos, color: string, opacity: number, h = TOP + 0.02, size = 1): void {
    const mesh = new THREE.Mesh(TILE, clearMat(color, opacity));
    mesh.position.copy(world(p, h));
    mesh.scale.setScalar(size);
    mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  private outline(p: Pos, color: string): void {
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(TILE), new THREE.LineBasicMaterial({ color }));
    line.position.copy(world(p, TOP + 0.03));
    this.group.add(line);
  }

  /** เส้นขอบหนารอบพื้นที่สกิล (ตัดที่ขอบกระดาน) · อยู่เหนือสีช่องเดิน จะได้เห็นระยะชัดเสมอ */
  areaBorder(state: GameState, c: Pos, rx: number, ry: number, color: string): void {
    const x0 = Math.max(0, c.x - rx) - 0.5,
      x1 = Math.min(state.width - 1, c.x + rx) + 0.5;
    const y0 = Math.max(0, c.y - ry) - 0.5,
      y1 = Math.min(state.height - 1, c.y + ry) + 0.5;
    const W = 0.11;
    const bar = (x: number, y: number, w: number, h: number) => {
      const m = new THREE.Mesh(AREA, clearMat(color, 0.95));
      m.position.copy(world({ x, y }, TOP + 0.04));
      m.scale.set(w, 1, h);
      m.renderOrder = 3;
      this.group.add(m);
    };
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    bar(cx, y0 + W / 2, x1 - x0, W);
    bar(cx, y1 - W / 2, x1 - x0, W);
    bar(x0 + W / 2, cy, W, y1 - y0);
    bar(x1 - W / 2, cy, W, y1 - y0);
  }

  /** เลขนับถอยหลังกลางวง: เหลืออีกกี่เทิร์น */
  turnNumber(p: Pos, left: number, h = TOP + 0.12, scale = 0.55): void {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.labels.turns(left), depthTest: false, transparent: true }),
    );
    s.position.copy(world(p, h));
    s.scale.setScalar(scale);
    s.renderOrder = 5; // ใต้รูปหน้า/เลือด (6)
    this.group.add(s);
  }

  /** ป้ายลอยบนช่อง: ชื่อไอคอน (icons.ts) หรือข้อความ */
  icon(p: Pos, text: string, h = TOP + 0.45, scale = 0.45): void {
    const map = hasIcon(text) ? this.labels.icon(text) : this.labels.text(text, "#1d1d1f", 64, false);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
    s.position.copy(world(p, h));
    s.scale.set(scale, scale, 1);
    s.renderOrder = 3;
    this.group.add(s);
  }

  /** ช่องเดิน / ระยะตี / ช่องเล็งสกิล / พรีวิว */
  highlight(state: GameState, hl: Highlights): void {
    for (const p of hl.moves) {
      this.mark(p, "#2ecc40", 0.62, TOP + 0.02, 0.9);
      this.outline(p, "#1b7a2a");
    }
    for (const p of hl.attackRange ?? []) this.mark(p, "#ff3b30", 0.2);
    for (const p of hl.plantPick ?? []) {
      this.mark(p, LOTUS, 0.55, TOP + 0.02, 0.9);
      this.outline(p, "#a8326f");
      const bud = lotusPick();
      bud.position.copy(world(p, TOP + 0.2));
      this.group.add(bud);
    }
    for (const p of hl.spawnPick ?? []) {
      this.mark(p, "#2ecc71", 0.45);
      const a = spawnArrow(state.activeTeam);
      a.position.copy(world(p, TOP + 0.12));
      this.group.add(a);
    }
    for (const p of hl.skillTiles) this.mark(p, "#9b5de5", 0.5, TOP + 0.02, 0.88);
    for (const p of hl.preview) {
      this.mark(p, hl.previewColor ?? "#ff3b30", 0.55, TOP + 0.03);
      this.outline(p, hl.previewColor ?? "#ff3b30");
    }
  }
}
