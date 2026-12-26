// หน้าดูโมเดลตัวละครตอนพัฒนา: /?model=hiiro → โมเดลใหญ่ 3 มุม + ขนาดจริงบนช่อง
import * as THREE from "three";
import { buildModel } from "./models";
import { makeIdle } from "./idle";

export function previewModel(id: string): void {
  document.body.innerHTML = "";
  document.body.style.cssText =
    "margin:0;background:#cfe8c4;display:flex;gap:8px;flex-wrap:wrap;padding:8px;font-family:sans-serif";
  // /?model=all → ทุกตัว มุม 3/4 · /?model=hiiro → ตัวเดียว 3 มุม
  const ALL = [
    "hiiro",
    "pangko",
    "mesu",
    "bluescape",
    "yellowscape",
    "titanKay",
    "godGenerator",
    "elisha",
    "ariana",
    "harmStretch",
    "harmChainsaw",
    "monsterMid",
    "monsterSide",
    "zuse",
  ];
  const views: [string, number, number, string][] =
    id === "all"
      ? ALL.map((c) => [c, 0.35, 0.5, c])
      : id === "monsters"
        ? ["monsterMid", "monsterSide"].flatMap((c) =>
            [0, 1, 2, 3].map((v): [string, number, number, string] => [`${c} ${v}`, 0.3, 0.75, `${c}:${v}`]),
          )
        : [
            ["หน้า 3/4 (มุมในเกม)", 0.35, 0.5, id],
            ["ตรงหน้า", 0, 0.25, id],
            ["ด้านหลัง", Math.PI + 0.4, 0.4, id],
          ];
  for (const [label, yaw, pitch, who] of views) {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<div style="text-align:center;font-weight:bold">${label}</div>`;
    const canvas = document.createElement("canvas");
    canvas.width = id === "all" ? 300 : 360;
    canvas.height = id === "all" ? 380 : 420;
    wrap.appendChild(canvas);
    document.body.appendChild(wrap);
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa77, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    const m = buildModel(who.split(":")[0], Number(who.split(":")[1] ?? 0));
    if (!m) {
      wrap.innerHTML += "ไม่มีโมเดล";
      continue;
    }
    scene.add(m);
    const tile = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshLambertMaterial({ color: "#f3dfb8" }));
    tile.position.y = -0.05;
    scene.add(tile);
    const cam =
      who === "zuse"
        ? new THREE.OrthographicCamera(-1.35, 1.35, 1.75, -1.4, 0.1, 50)
        : new THREE.OrthographicCamera(-0.9, 0.9, 1.25, -0.85, 0.1, 50);
    cam.position.set(
      Math.sin(yaw) * 5 * Math.cos(pitch),
      0.7 + Math.sin(pitch) * 5,
      Math.cos(yaw) * 5 * Math.cos(pitch),
    );
    cam.lookAt(0, 0.7, 0);
    // ท่ายืนขยับจริง · &t=วินาที = หยุดดูที่เวลานั้น
    const at = new URLSearchParams(location.search).get("t");
    const idle = makeIdle(who, m);
    const draw = () => {
      idle(at ? Number(at) : performance.now() / 1000, true);
      r.render(scene, cam);
    };
    draw();
    if (!at) setInterval(draw, 33);
  }
}
