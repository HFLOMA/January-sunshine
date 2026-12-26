// พื้นที่สกิลที่ค้างบนกระดาน (พายุ เกล็ดหิมะ ตุ๊กตา เงา เมล็ด ดอกไม้ วงทอง): สีพื้น + โมเดล
import * as THREE from "three";
import type { GameState, Pos, Zone } from "../../core/types";
import { SNOW_TURNS } from "../../data/skills";
import { dollDeco, shadowDeco } from "../fx/ariana";
import { snowFieldDeco } from "../fx/elisha";
import { lotusBudDeco, lotusDeco } from "../fx/godGenerator";
import { stormDeco } from "../fx/hiiro";
import { goldRingDeco } from "../fx/pangko";
import type { Deco } from "../fx/shared";
import { buildModel } from "../models";
import { MODEL_SCALE, TOP, UNIT_SCALE, world } from "./layout";
import type { Markers } from "./markers";

/** สีพื้นของพื้นที่ · ชนิดที่ไม่อยู่ในนี้ = ไม่ระบายพื้น (มีแต่โมเดล) */
const FLOOR: Partial<Record<Zone["kind"], string>> = {
  storm: "#f08cbc",
  snow: "#3cc4f5",
  doll: "#a884d6",
  flower: "#ff8fc8",
};
const SNOW_BORDER = "#12a5e0";

/** ร่างเงาของ Ariana: โมเดลเดียวกับเจ้าของ ขนาด/มุมเอนเท่ากัน */
function shadowBody(uid: string, state: GameState): THREE.Object3D {
  const body = buildModel(state.units.find((u) => u.uid === uid)?.defId ?? "ariana") ?? new THREE.Group();
  body.scale.setScalar(MODEL_SCALE * UNIT_SCALE);
  body.rotation.order = "YXZ";
  body.rotation.x = -0.5;
  return body;
}

function makeModel(z: Zone, state: GameState): Deco {
  switch (z.kind) {
    case "storm":
      return stormDeco();
    case "flower":
      return lotusDeco(z.radius);
    case "snow":
      return snowFieldDeco(z.rx ?? 1, z.ry ?? 1);
    case "ring":
      return goldRingDeco(z.center, z.radius);
    case "doll":
      return dollDeco();
    case "seed":
      return lotusBudDeco(Math.max(0, Math.min(1, 1 - (z.growIn ?? 3) / 3)));
    case "shadow":
      return shadowDeco(shadowBody(z.ownerUid, state));
  }
}

export class ZoneModels {
  /** โมเดลของแต่ละพื้นที่ · key เปลี่ยน (ขนาด/เมล็ดโต) = สร้างใหม่ */
  private models = new Map<number, { deco: Deco; key: string }>();
  private blooms: { center: Pos; owner: string }[] = [];
  private lastBlooms: { center: Pos; owner: string }[] = [];

  constructor(
    private scene: THREE.Scene,
    private markers: Markers,
  ) {}

  get count(): number {
    return this.models.size;
  }

  sync(state: GameState): void {
    const before = this.blooms;
    this.blooms = state.zones
      .filter((z) => z.kind === "seed" || z.kind === "flower")
      .map((z) => ({ center: z.center, owner: z.ownerUid }));
    if (before.length) this.lastBlooms = before;

    const alive = new Set(state.zones.map((z) => z.id));
    for (const [id, { deco }] of this.models) if (!alive.has(id)) this.remove(id, deco);
    for (const z of state.zones) this.paintFloor(z, state);
    for (const z of state.zones) this.syncModel(z, state);
  }

  /** เมล็ด/ดอกไม้ของตัวนี้ในระยะ 7×7 (ดูจากที่วาดอยู่ หรือรอบก่อนถ้า state ใหม่ลบไปแล้ว) */
  bloomsNear(owner: string, c: Pos): Pos[] {
    const near = (list: { center: Pos; owner: string }[]) =>
      list
        .filter((z) => z.owner === owner && Math.max(Math.abs(z.center.x - c.x), Math.abs(z.center.y - c.y)) <= 3)
        .map((z) => z.center);
    const now = near(this.blooms);
    return now.length ? now : near(this.lastBlooms);
  }

  /** ขยับทุกเฟรม: ย้ายที่แบบนุ่ม ๆ (พายุ/ตุ๊กตาเดินได้) · เงาหันหน้าเข้ากล้อง */
  tick(sec: number, dt: number, yaw: number): void {
    const k = Math.min(1, dt * 4);
    for (const { deco } of this.models.values()) {
      const to = deco.userData.to as THREE.Vector3;
      deco.position.x += (to.x - deco.position.x) * k;
      deco.position.z += (to.z - deco.position.z) * k;
      if (deco.userData.body) deco.userData.body.rotation.y = yaw + 0.35;
      deco.userData.tick(sec);
    }
  }

  private paintFloor(z: Zone, state: GameState): void {
    // เมล็ด: ตัวเลขรอบที่เหลือก่อนบาน
    if (z.kind === "seed") this.markers.turnNumber(z.center, z.growIn ?? 0, TOP + 0.75, 0.42);
    const color = FLOOR[z.kind];
    if (!color) return;
    const rx = z.rx ?? z.radius;
    const ry = z.ry ?? z.radius;
    for (let y = z.center.y - ry; y <= z.center.y + ry; y++)
      for (let x = z.center.x - rx; x <= z.center.x + rx; x++)
        if (x >= 0 && y >= 0 && x < state.width && y < state.height)
          this.markers.mark({ x, y }, color, z.kind === "snow" ? 0.62 : 0.32);
    if (z.kind === "snow") {
      this.markers.areaBorder(state, z.center, rx, ry, SNOW_BORDER);
      this.markers.turnNumber(z.center, z.turnsLeft);
    }
  }

  private syncModel(z: Zone, state: GameState): void {
    const key = z.kind === "seed" ? `seed:${z.growIn}` : `${z.kind}:${z.rx ?? z.radius}:${z.ry ?? z.radius}`;
    const to = world(z.center, 0);
    let rec = this.models.get(z.id);
    if (rec && rec.key !== key) {
      this.remove(z.id, rec.deco);
      rec = undefined;
    }
    if (!rec) {
      const deco = makeModel(z, state);
      deco.position.set(to.x, deco.position.y, to.z);
      this.scene.add(deco);
      rec = { deco, key };
      this.models.set(z.id, rec);
    }
    rec.deco.userData.to = to;
    rec.deco.userData.armed = !!z.armed;
    if (z.kind === "snow") rec.deco.userData.life = Math.min(1, z.turnsLeft / SNOW_TURNS);
  }

  private remove(id: number, deco: Deco): void {
    this.scene.remove(deco);
    deco.userData.dispose();
    this.models.delete(id);
  }
}
