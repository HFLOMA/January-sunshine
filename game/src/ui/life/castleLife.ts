// ปราสาทมีชีวิต: ทหารเดินตรวจบนกำแพง (ป้อมโดนตี = กระโดดตกใจ) + ควันไฟตอนป้อมเลือดน้อย
import * as THREE from "three";
import type { GameState, TeamId } from "../../core/types";
import { castleFires, damageStage, WALL_H } from "../board/castle";
import { TEAM_COLOR, TOP } from "../board/layout";
import { miniMat, miniModel } from "./boxes";
import type { Puffs } from "./puffs";

/** ช่วงกำแพงระหว่างป้อมประตู 3 หลัง */
const WALKS: [number, number][] = [
  [3.4, 6.1],
  [8.9, 11.6],
];

const guardModel = (team: TeamId) =>
  miniModel([
    [-0.035, 0, 0, 0.05, 0.08, 0.06, "#3a3f4a"],
    [0.035, 0, 0, 0.05, 0.08, 0.06, "#3a3f4a"],
    [0, 0.08, 0, 0.16, 0.13, 0.1, TEAM_COLOR[team]],
    [0, 0.21, 0, 0.12, 0.1, 0.1, "#f0c8a0"],
    [-0.03, 0.25, 0.051, 0.02, 0.03, 0.01, "#1d1d1f"],
    [0.03, 0.25, 0.051, 0.02, 0.03, 0.01, "#1d1d1f"],
    [0, 0.29, 0, 0.15, 0.06, 0.13, "#c9ced6"],
    [0, 0.35, 0, 0.04, 0.05, 0.1, TEAM_COLOR[team]],
    [0.12, 0.02, 0.03, 0.02, 0.42, 0.02, "#7a5230"],
    [0.12, 0.44, 0.03, 0.045, 0.08, 0.03, "#e8edf2"],
  ]);

interface Guard {
  m: THREE.Mesh;
  team: TeamId;
  walk: [number, number];
  z: number;
  phase: number;
}

export class CastleLife {
  readonly group = new THREE.Group();
  private guards: Guard[] = [];
  private fires: { at: THREE.Vector3; burning: boolean; next: number }[] = [];
  private hp: Partial<Record<TeamId, number>> = {};
  /** เวลาที่ทหารของทีมนี้ตกใจถึง */
  private panic: Record<TeamId, number> = { A: 0, B: 0 };
  private key = "";

  constructor(private puffs: Puffs) {}

  sync(state: GameState): void {
    if (!this.guards.length)
      for (const t of Object.values(state.towers)) {
        const geo = guardModel(t.team);
        WALKS.forEach((walk, i) => {
          for (const k of [0, 1]) {
            const m = new THREE.Mesh(geo, miniMat);
            m.scale.setScalar(1.15);
            m.position.set(walk[k], TOP + WALL_H.alive + 0.11, t.tiles[0].y);
            this.group.add(m);
            this.guards.push({ m, team: t.team, walk, z: t.tiles[0].y + (k ? 0.13 : -0.13), phase: i * 3.7 + k * 5.2 });
          }
        });
      }
    for (const t of Object.values(state.towers)) {
      if ((this.hp[t.team] ?? t.hp) > t.hp) this.panic[t.team] = performance.now() / 1000 + 1.8;
      this.hp[t.team] = t.hp;
      for (const g of this.guards) if (g.team === t.team) g.m.visible = t.hp > 0;
    }
    const key = Object.values(state.towers)
      .map((t) => damageStage(t))
      .join();
    if (key === this.key) return;
    this.key = key;
    this.fires = Object.values(state.towers).flatMap((t) =>
      castleFires(t).map((at) => ({ at, burning: damageStage(t) >= 2, next: 0 })),
    );
  }

  update(sec: number): void {
    for (const g of this.guards) {
      const [a, b] = g.walk;
      const scared = sec < this.panic[g.team];
      // เดินไปกลับ หยุดยืนมองที่ปลายทาง
      const T = 11;
      const u = ((sec + g.phase) % T) / T;
      const go = u < 0.4 ? u / 0.4 : u < 0.5 ? 1 : u < 0.9 ? 1 - (u - 0.5) / 0.4 : 0;
      const walking = u < 0.4 || (u >= 0.5 && u < 0.9);
      g.m.position.set(
        a + (b - a) * go,
        TOP +
          WALL_H.alive +
          0.11 +
          (scared ? 0.16 * Math.abs(Math.sin(sec * 13 + g.phase)) : walking ? 0.03 * Math.abs(Math.sin(sec * 8)) : 0),
        g.z,
      );
      const field = g.team === "A" ? Math.PI : 0; // หันเข้าสนาม
      g.m.rotation.y = scared || !walking ? field : u < 0.4 ? Math.PI / 2 : -Math.PI / 2;
    }
    for (const f of this.fires) {
      if (sec < f.next) continue;
      f.next = sec + (f.burning ? 0.09 : 0.32);
      const x = (Math.random() - 0.5) * 0.3;
      const z = (Math.random() - 0.5) * 0.2;
      const at = f.at.clone().add(new THREE.Vector3(x, 0, z));
      if (f.burning && Math.random() < 0.65)
        this.puffs.emit({
          at,
          vel: new THREE.Vector3(x * 0.4, 0.9, 0),
          size: [0.2, 0.13],
          dur: 0.5,
          color: ["#ff7b22", "#ffb52e", "#ffe07a"][Math.floor(Math.random() * 3)],
        });
      else
        this.puffs.emit({
          at: at.setY(at.y + (f.burning ? 0.35 : 0)),
          vel: new THREE.Vector3(0.18, 0.7, 0.05),
          size: [0.1, 0.27],
          dur: 1.7,
          color: f.burning ? "#4d4a4a" : "#8b8781",
        });
    }
  }
}
