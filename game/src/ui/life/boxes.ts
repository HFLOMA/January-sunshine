// โมเดลจิ๋วจากกล่องหลายสี รวมเป็นก้อนเดียว (วาดทีเดียวต่อตัว)
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** [x, y ก้นกล่อง, z, กว้าง, สูง, ลึก, สี] */
export type MiniBox = [number, number, number, number, number, number, string];

export function miniModel(list: MiniBox[]): THREE.BufferGeometry {
  return mergeGeometries(
    list.map(([x, y, z, w, h, d, color]) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
      const c = new THREE.Color(color);
      const n = g.attributes.position.count;
      g.setAttribute(
        "color",
        new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3),
      );
      return g;
    }),
  );
}

export const miniMat = new THREE.MeshLambertMaterial({ vertexColors: true });
