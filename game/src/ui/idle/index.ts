// ท่ายืนประจำตัวของตัวละคร (ขยับเบา ๆ ตลอดเวลาที่ไม่ได้ทำอะไร) · 1 ไฟล์ต่อ 1 ตัว
import type * as THREE from "three";
import { ariana } from "./ariana";
import { bluescape } from "./bluescape";
import { elisha } from "./elisha";
import { godGenerator } from "./godGenerator";
import { harmChainsaw } from "./harmChainsaw";
import { harmStretch } from "./harmStretch";
import { hiiro } from "./hiiro";
import { mesu } from "./mesu";
import { pangko } from "./pangko";
import { titanKay } from "./titanKay";
import { yellowscape } from "./yellowscape";
import { makeRig, type Idle, type Rig } from "./rig";

export type { Idle } from "./rig";

const IDLES: Record<string, (rig: Rig) => Idle> = {
  hiiro,
  pangko,
  mesu,
  bluescape,
  yellowscape,
  titanKay,
  godGenerator,
  elisha,
  ariana,
  harmStretch,
  harmChainsaw,
};

/** ตัวที่ไม่มีท่าประจำตัว (มอนป่า) = อยู่เฉย ๆ */
export function makeIdle(defId: string, model: THREE.Group): Idle {
  const idle = IDLES[defId];
  if (!idle) return () => {};
  // Titan Kay ตัวใหญ่กว่าคนอื่น: กล่องอยู่ในกลุ่มชั้นใน
  return idle(makeRig((defId === "titanKay" ? model.children[0] : model) as THREE.Group));
}
