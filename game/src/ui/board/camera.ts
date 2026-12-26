// กล้องของกระดาน: มองจากหลังป้อมฝั่งเราไปตามเลน (ฝั่งเราอยู่ล่างจอเสมอ) เอียงข้างนิดเดียวให้เห็นด้านข้างบล็อก
// ppu = จำนวนพิกเซลต่อ 1 ช่อง (มาก = ซูมเข้า)
import * as THREE from "three";
import type { Pos, TeamId } from "../../core/types";
import { MAP_HEIGHT, MAP_WIDTH } from "../../data/map";
import { MARGIN, TILE_GROW, TOP } from "./layout";

const YAW = 0.28;
const PITCH = 1.07;
const MIN_PPU = 24;
const MAX_PPU = 130 * TILE_GROW;
/** ขอบโลก (เผื่อเข้ามา 1.5 ช่อง ไม่ให้เห็นข้างกล่องริมสุด) */
const WORLD = { x0: -MARGIN + 1, x1: MAP_WIDTH + MARGIN - 2, z0: -MARGIN + 1, z1: MAP_HEIGHT + MARGIN - 2 };
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);

export class BoardCamera {
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  ppu = 38;
  /** มุมหันที่แสดงอยู่ (ค่อย ๆ หมุนไปหา yaw) */
  yawShown = YAW;
  private yaw = YAW;
  private target = new THREE.Vector3(7.5, TOP, 9);
  private shown = new THREE.Vector3(7.5, TOP, 9);
  private shakeAmt = 0;
  /** ผู้เล่นซูมเองแล้ว = ไม่ปรับซูมตามขนาดจอให้อีก */
  private userZoomed = false;
  private raycaster = new THREE.Raycaster();

  constructor(private canvas: HTMLCanvasElement) {}

  private size(): { w: number; h: number } {
    return { w: this.canvas.clientWidth || 352, h: this.canvas.clientHeight || 572 };
  }

  /** ครึ่งความกว้าง/ยาวบนพื้นที่จอมองเห็น (ตามแกนโลก) ที่ ppu นี้ */
  private footprint(ppu: number): { ex: number; ez: number } {
    const { w, h } = this.size();
    const hw = w / 2 / ppu;
    const hf = h / 2 / ppu / Math.sin(PITCH); // ขอบบน-ล่างของจอ ตกบนพื้นไกลกว่าเพราะกล้องเอียง
    const c = Math.abs(Math.cos(this.yaw)),
      s = Math.abs(Math.sin(this.yaw));
    return { ex: c * hw + s * hf, ez: s * hw + c * hf };
  }

  /** ซูมออกได้สุดแค่ที่จอยังอยู่ในโลก */
  private clampPpu(v: number): number {
    const a = this.footprint(1);
    const need = Math.max(a.ex / ((WORLD.x1 - WORLD.x0) / 2), a.ez / ((WORLD.z1 - WORLD.z0) / 2));
    return Math.min(MAX_PPU, Math.max(MIN_PPU, need, v));
  }

  /** จุดที่กล้องมอง → เลื่อนเข้ามาจนขอบจอไม่เลยขอบโลก */
  private clampView(x: number, z: number): { x: number; z: number } {
    const { ex, ez } = this.footprint(this.ppu);
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    return { x: clamp(x, WORLD.x0 + ex, WORLD.x1 - ex), z: clamp(z, WORLD.z0 + ez, WORLD.z1 - ez) };
  }

  /** ตอนลากจอ: จุดโฟกัส (ก่อนบวก ahead) ที่ถูกจำกัดแล้ว · ลากชนขอบแล้วหยุด ไม่สะสมระยะที่มองไม่เห็น */
  clampFocus(p: Pos, ahead: number): Pos {
    const c = this.clampView(p.x, p.y + ahead);
    return { x: c.x, y: c.z - ahead };
  }

  /** ตั้งจุดที่จะมอง: ล้ำหน้าตัวที่เลือกไปทางศัตรูนิดหน่อย จะได้เห็นทางข้างหน้า */
  lookAt(viewer: TeamId, focus: Pos): void {
    this.yaw = viewer === "A" ? YAW : YAW + Math.PI;
    const v = this.clampView(focus.x, focus.y + (viewer === "A" ? -2 : 2));
    this.target.set(v.x, TOP, v.z);
  }

  /** ลากเลื่อนกล้อง: ขยับทันทีไม่ต้องค่อย ๆ เลื่อน */
  snap(): void {
    this.shown.copy(this.target);
  }

  zoomBy(factor: number): void {
    this.userZoomed = true;
    this.ppu = this.clampPpu(this.ppu * factor);
    this.update();
  }

  /** ซูมเริ่มต้นตามขนาดจอ: ช่องใหญ่ (จำนวนช่องเท่าเดิม) · คอมเห็นราว 8 แถว (ตัวละครใหญ่เท่าเดิม กระเบื้องใหญ่ขึ้น) · มือถือเห็นราว 6 ช่องกว้างเท่าเดิม */
  fit(w: number, h: number): void {
    if (!this.userZoomed) this.ppu = this.clampPpu(Math.min((h / 9.5) * TILE_GROW, w / 6));
  }

  shake(power: number): void {
    this.shakeAmt = Math.max(this.shakeAmt, power);
  }

  /** เลื่อน/หมุนเข้าหาเป้าแบบนุ่ม ๆ + แรงสั่นค่อย ๆ หาย · คืน true ถ้ายังขยับอยู่ */
  step(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 10);
    let moving = false;
    if (this.shown.distanceToSquared(this.target) > 1e-4) {
      this.shown.lerp(this.target, k);
      moving = true;
    } else this.shown.copy(this.target);
    const turn = this.yaw - this.yawShown;
    if (Math.abs(turn) > 1e-3) {
      this.yawShown += turn * k;
      moving = true;
    } else this.yawShown = this.yaw;
    if (this.shakeAmt > 0.003) {
      this.shakeAmt *= Math.exp(-dt * 9);
      moving = true;
    } else this.shakeAmt = 0;
    return moving;
  }

  /** จัดตำแหน่งกล้องจริงก่อนวาด */
  update(): void {
    this.ppu = this.clampPpu(this.ppu);
    const { w, h } = this.size();
    const hw = w / 2 / this.ppu;
    const hh = h / 2 / this.ppu;
    Object.assign(this.cam, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.cam.updateProjectionMatrix();
    const d = 40;
    const v = this.clampView(this.shown.x, this.shown.z);
    const t = new THREE.Vector3(v.x, this.shown.y, v.z);
    this.cam.position.set(
      t.x + Math.sin(this.yawShown) * Math.cos(PITCH) * d,
      t.y + Math.sin(PITCH) * d,
      t.z + Math.cos(this.yawShown) * Math.cos(PITCH) * d,
    );
    const o = new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2).multiplyScalar(this.shakeAmt);
    this.cam.position.add(o);
    this.cam.lookAt(t.clone().add(o));
  }

  /** จุดบนพื้น (ทศนิยม) ใต้ตำแหน่งนี้บนจอ */
  groundAt(clientX: number, clientY: number): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cam);
    const hit = this.raycaster.ray.intersectPlane(GROUND, new THREE.Vector3());
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** จุดในโลก → ตำแหน่งบนจอ */
  toScreen(point: THREE.Vector3): { x: number; y: number; inside: boolean } {
    const rect = this.canvas.getBoundingClientRect();
    const v = point.clone().project(this.cam);
    const x = rect.left + ((v.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - v.y) / 2) * rect.height;
    return { x, y, inside: x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom };
  }
}
