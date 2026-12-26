// ตัวละคร/มอน 1 ตัวบนกระดาน: สร้างโมเดล + เงา + วงเลือก + ป้ายหน้า · เปลี่ยนทั้งตัวเป็นหิน
import * as THREE from "three";
import type { Unit } from "../../core/types";
import { CHARACTERS } from "../../data/characters";
import { MONSTER_SPAWNS } from "../../data/map";
import type { HandPose } from "../fx/bluescape";
import type { Deco } from "../fx/shared";
import { makeIdle, type Idle } from "../idle";
import { buildModel } from "../models";
import { clearMat, MODEL_SCALE, UNIT_SCALE } from "./layout";

/** เวลากระโดด 1 ช่อง (วินาที) / ความสูง (หน่วยช่อง) */
export const HOP = { time: 0.2, height: 0.32 };

/** ตัวละคร/มอน 1 ตัวบนกระดาน: โมเดล + ป้าย + สถานะการเคลื่อนไหว */
export interface UnitObj {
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
  /** ท่าที่กำลังทำ (ฟัน ขว้าง ดื่ม ...) · yaw = หันไปทางนี้ */
  act?: { name: string; t0: number; dur: number; yaw?: number; reps: number };
  /** ของบนตัวที่ถูกใช้ไป (ซ่อนไว้จนกว่าจะกลับมา) */
  away: { parts: THREE.Object3D[]; from: number; until: number }[];
  /** โมเดลมอนป่า (ปูหิน/เห็ด/zuse): หายใจ ขยับก้าม/หมวก สะดุ้งตอนโดนตี */
  beast?: THREE.Group;
  /** ท่ายืนประจำตัว + เวลาของตัวเอง (หยุดเดินตอนโดน stun/แช่แข็ง/หิน) */
  idle?: Idle;
  idleT: number;
  /** ช่องที่เพิ่งเหยียบลงในเฟรมนี้ (ฝุ่น สะพานยุบ กบหนี) · กระดานหยิบไปแล้วล้าง */
  steps: THREE.Vector3[];
  /** มอนป่า: 0 = ไม่มีใครใกล้ → 1 = เห็นคนแล้ว · sleepy = ชนิดที่หลับ (เห็ด) */
  awake?: number;
  sleepy?: boolean;
  /** กำลังเลือกอยู่ (ยืนเด้งเบา ๆ) */
  selected?: boolean;
  /** กว้าง 2 ช่อง (zuse) */
  wide?: boolean;
  /** Titan Kay ฟาดแส้: เวลาเริ่ม (ซ่อนสายแส้ในมือระหว่างหมุน) */
  whipT0?: number;
  /** ท่าใช้สกิลของ Bluescape: พิมพ์โน้ตบุ๊ก / หันจอยิง / ขี่จรวด */
  pose?: { kind: HandPose; t0: number; dur: number; yaw?: number };
  /** ความสูงหัวของโมเดล (หน่วยของโมเดล ก่อนย่อขยาย) */
  headY: number;
}

/** หน้ามอนป่าแต่ละตัวไม่ซ้ำกัน: ลำดับที่ในบรรดาชนิดเดียวกันบนแผนที่ (จุดเกิดเดิม = หน้าเดิมเสมอ) */
const monsterFace = (u: Unit) =>
  Math.max(
    0,
    MONSTER_SPAWNS.filter((m) => m.defId === u.defId).findIndex((m) => m.pos.x === u.home?.x && m.pos.y === u.home?.y),
  ) % 4;

export function makeUnit(u: Unit): UnitObj {
  const def = CHARACTERS[u.defId];
  const group = new THREE.Group();
  group.scale.setScalar(UNIT_SCALE);
  // เงาใต้ตัว
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20).rotateX(-Math.PI / 2), clearMat("#000000", 0.22));
  shadow.position.y = 0.015;
  group.add(shadow);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.46, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#ffd60a", transparent: true, opacity: 0.95 }),
  );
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
  return {
    group,
    sprite,
    headY,
    model: model ?? undefined,
    beast: beast ?? undefined,
    wide: big > 1,
    idle: model ? makeIdle(u.defId, model) : undefined,
    idleT: Math.random() * 20, // แต่ละตัวเริ่มคนละจังหวะ
    key: "",
    shown: new THREE.Vector3(),
    target: new THREE.Vector3(),
    hops: [],
    hopFrom: new THREE.Vector3(),
    hopT: 0,
    hopTime: HOP.time,
    hopHeight: HOP.height,
    land: 0,
    away: [],
    steps: [],
    sleepy: u.defId === "monsterSide",
    decos: new Map(),
  };
}

const stoneMats = new Map<string, THREE.MeshLambertMaterial>();
/** เปลี่ยนทั้งตัวเป็นหิน: สีหินเทาที่ความสว่างเท่าสีเดิม (ยังเห็นรายละเอียดหน้า/ชุด) · คืนสีเดิมตอนหาย */
export function setStone(obj: UnitObj, on: boolean): void {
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
      let m = stoneMats.get(key);
      if (!m) {
        m = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(0.11, 0.08, l) });
        stoneMats.set(key, m);
      }
      o.material = m;
    } else if (o.userData.origMat) {
      o.material = o.userData.origMat;
      delete o.userData.origMat;
    }
  });
}
