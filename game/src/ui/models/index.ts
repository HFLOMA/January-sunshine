// โมเดล voxel ของทุกตัว: เพิ่มตัวใหม่ = เพิ่มไฟล์ + 1 บรรทัดใน BUILDERS
import * as THREE from "three";
import { ariana } from "./ariana";
import { bluescape } from "./bluescape";
import { elisha } from "./elisha";
import { godGenerator } from "./godGenerator";
import { harmChainsaw } from "./harmChainsaw";
import { harmStretch } from "./harmStretch";
import { hiiro } from "./hiiro";
import { mesu } from "./mesu";
import { monsterMid } from "./monsterMid";
import { monsterSide } from "./monsterSide";
import { pangko } from "./pangko";
import { titanKay } from "./titanKay";
import { yellowscape } from "./yellowscape";
import { zuse } from "./zuse";

const BUILDERS: Record<string, (variant?: number) => THREE.Group> = {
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
  monsterMid,
  monsterSide,
  zuse,
};

/** โมเดล 3D ของตัวละครนี้ · variant = หน้าแบบที่เท่าไหร่ 0-3 (มอนป่าเท่านั้น) (ยังไม่มี = null → ใช้รูปวงกลมแบบเดิม) */
export function buildModel(defId: string, variant = 0): THREE.Group | null {
  return BUILDERS[defId]?.(variant) ?? null;
}
