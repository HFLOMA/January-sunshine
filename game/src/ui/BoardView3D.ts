// กระดานแบบ 3D voxel (Three.js) · ใช้ข้อมูลเดียวกับ BoardView 2D (Highlights)
// ไฟล์นี้แค่ประกอบชิ้นส่วนใน board/ เข้าด้วยกันกับลูปวาดภาพ:
//   terrain ฉาก · camera กล้อง · towers ป้อม · unit* ตัวละคร · zones พื้นที่สกิล · markers สีช่อง · popups ตัวเลขลอย
// เอฟเฟกต์สกิลอยู่ใน fx/ · โมเดลใน models/ · ท่ายืนใน idle/
import * as THREE from "three";
import { shieldOf } from "../core/effects";
import type { GameState, Pos, TeamId, Unit } from "../core/types";
import { CHARACTERS } from "../data/characters";
import { MAP_HEIGHT, MAP_WIDTH } from "../data/map";
import type { Ambient } from "./ambient";
import type { Highlights } from "./BoardView";
import { BoardCamera } from "./board/camera";
import { TOP, UNIT_SCALE, world } from "./board/layout";
import { Markers } from "./board/markers";
import { Popups } from "./board/popups";
import { buildTerrain } from "./board/terrain";
import { LabelTextures, unitTexture } from "./board/textures";
import { TowerModels } from "./board/towers";
import { isStone, syncDecos } from "./board/unitDecos";
import { heldBy } from "./board/unitHeld";
import { makeUnit, setStone, type UnitObj } from "./board/unitModel";
import { setPose, startMove, stepUnit } from "./board/unitMotion";
import { ZoneModels } from "./board/zones";
import { basicHit, type HitStyle } from "./fx/basicAttack";
import { FxLayer } from "./fx/layer";
import { petrify } from "./fx/mesu";
import { pangkoRingHit } from "./fx/pangko";
import { skillFxOf, type SkillMove } from "./fx/skills";
import { kayWhip } from "./fx/titanKay";
import { boardStatusOf } from "./icons";
import { MapLife } from "./life";
import { Daylight, timeOfDay } from "./life/daylight";
import { sound } from "./sound";

/** ฉากมีชีวิตอย่างเดียว (ไม่มีอะไรในเกมขยับ): วาดแค่ ~30 เฟรม/วิ */
const AMBIENT_FRAME_MS = 33;

export class BoardView3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: BoardCamera;
  private labels = new LabelTextures();
  private markers = new Markers(this.labels);
  private zones = new ZoneModels(this.scene, this.markers);
  private popups = new Popups(this.scene, this.labels);
  private towers = new TowerModels();
  private units = new Map<string, UnitObj>();
  private images = new Map<string, HTMLImageElement>();
  /** ชั้นเอฟเฟกต์สกิล */
  private fxl: FxLayer;
  /** ตัวที่กำลังย้ายที่ด้วยสกิล → ใช้ท่ากระโดด/พุ่ง/จรวด แทนเดินทีละช่อง */
  private skillMoves = new Map<string, SkillMove>();
  /** requestAnimationFrame ที่รออยู่ (0 = หยุดวาด) */
  private raf = 0;
  /** จำนวนของที่ขยับเองตลอด (ของติดตัว + โมเดลพื้นที่) · มีอยู่ = ต้องวาดต่อ */
  private decoCount = 0;
  /** ฉากมีชีวิต: ไม่เคยตั้ง = เปิด (ค่าเดียวกับปุ่มใน App) */
  private ambientOn = localStorage.getItem("js-ambient-v2") !== "0";
  private ambient: Ambient;
  private windTime: { value: number };
  private lastAmbient = 0;
  /** ของที่ตอบสนองกับเกม (ฝุ่นเท้า กบ ทหาร ลาง zuse) */
  private life: MapLife;
  private daylight!: Daylight;
  private turn = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    onReady: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // เงาคำนวณใหม่เฉพาะตอนมีของขยับ (ตัวละครเดิน/สถานะเปลี่ยน) ไม่ใช่ทุกเฟรม: ประหยัดที่สุดตอนเปิดฉากมีชีวิต
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.background = new THREE.Color("#2f5a2a"); // สีป่าเข้ม: ถ้าเผลอเห็นเลยขอบก็ยังดูเป็นป่า ไม่ใช่ช่องขาว

    this.camera = new BoardCamera(canvas);
    this.setupLights();
    const { ambient, windTime, spots } = buildTerrain(this.scene);
    this.ambient = ambient;
    this.windTime = windTime;
    ambient.group.visible = this.ambientOn;
    this.scene.add(this.markers.group, this.towers.group);
    this.fxl = new FxLayer({
      scene: this.scene,
      world,
      shake: (power) => {
        this.camera.shake(power);
        this.loop();
      },
      facing: () => new THREE.Vector3(Math.sin(this.camera.yawShown + 0.35), 0, Math.cos(this.camera.yawShown + 0.35)),
    });
    this.life = new MapLife({
      scene: this.scene,
      spots,
      fx: this.fxl,
      labels: this.labels,
      ripple: (at) => ambient.splash(at),
    });
    this.life.setOn(this.ambientOn);
    sound.setScenery(this.ambientOn);
    if (import.meta.env.DEV) (window as unknown as { __board: unknown }).__board = this; // ทดสอบเอฟเฟกต์จาก console

    this.loadPortraits(onReady);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY > 0 ? 0.9 : 1.1);
      },
      { passive: false },
    );
  }

  /** รูปหน้าตัวละครบนป้าย: โหลดเสร็จ = วาดป้ายใหม่ */
  private loadPortraits(onReady: () => void): void {
    for (const def of Object.values(CHARACTERS)) {
      if (!def.art) continue;
      const img = new Image();
      img.onload = () => {
        this.units.forEach((u) => (u.key = ""));
        onReady();
      };
      img.src = def.art;
      this.images.set(def.id, img);
    }
  }

  private setupLights(): void {
    const sky = new THREE.HemisphereLight("#fff6e0", "#7a9a5a", 1.6);
    const sun = new THREE.DirectionalLight("#ffe2b0", 2.4);
    sun.position.set(-10, 22, 6);
    sun.target.position.set(7.5, 0, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -20;
    s.right = 20;
    s.top = 22;
    s.bottom = -22;
    s.near = 1;
    s.far = 70;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sky, sun, sun.target);
    this.daylight = new Daylight(sun, sky);
  }

  /** พื้นทั้งหมดเป็นกล่อง voxel รวมเป็น InstancedMesh เดียว */

  // ---------- กล้องและการคลิก (ใช้จาก App · ชื่อเดียวกับ BoardView) ----------

  /** จุดบนพื้น (ทศนิยม) ใต้ตำแหน่งนี้บนจอ · ใช้ลากเลื่อนกล้อง */
  groundAt(clientX: number, clientY: number): Pos | null {
    return this.camera.groundAt(clientX, clientY);
  }

  clampFocus(p: Pos, ahead: number): Pos {
    return this.camera.clampFocus(p, ahead);
  }

  snapCamera(): void {
    this.camera.snap();
  }

  /** ซูม (ล้อเมาส์ / นิ้วถ่างหุบบนมือถือ) */
  zoomBy(factor: number): void {
    this.camera.zoomBy(factor);
    this.draw();
  }

  /** ช่องในเกม → ตำแหน่งบนจอ (ระดับหัวตัวละคร) ใช้วางเมนูรอบตัว · null = อยู่นอกจอ */
  screenOf(p: Pos): { x: number; y: number } | null {
    const base = this.unitAt(p)?.shown.clone() ?? world(p);
    const { x, y, inside } = this.camera.toScreen(base.add(new THREE.Vector3(0, 0.7, 0)));
    return inside ? { x, y } : null;
  }

  /** ช่องที่คลิกโดน */
  pickTile(clientX: number, clientY: number): Pos | null {
    // คลิกโดนรูปตัวละคร = ช่องของตัวนั้น (เช็กกรอบรูปบนจอเอง: รูปหันหน้าเข้ากล้องเสมอ ขนาดบนจอ = scale × ppu)
    let best: { p: Pos; d: number } | null = null;
    for (const u of this.units.values()) {
      const p = u.sprite.userData.pos as Pos | undefined;
      if (!p) continue;
      const hit = u.sprite.userData.hit as { base: number; w: number; h: number } | undefined;
      const foot = this.camera.toScreen(
        u.shown.clone().add(new THREE.Vector3(0, hit ? hit.base : u.sprite.position.y * UNIT_SCALE, 0)),
      );
      const w = (hit ? hit.w : u.sprite.scale.x * UNIT_SCALE) * this.camera.ppu;
      const h = (hit ? hit.h : u.sprite.scale.y * UNIT_SCALE) * this.camera.ppu;
      if (Math.abs(clientX - foot.x) <= w / 2 && clientY <= foot.y + 4 && clientY >= foot.y - h) {
        const d = Math.hypot(clientX - foot.x, clientY - (foot.y - h / 2));
        if (!best || d < best.d) best = { p, d };
      }
    }
    if (best) return { ...best.p };
    const ground = this.camera.groundAt(clientX, clientY);
    if (!ground) return null;
    const x = Math.round(ground.x);
    const y = Math.round(ground.y);
    return x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT ? null : { x, y };
  }

  private unitAt(p: Pos): UnitObj | undefined {
    return [...this.units.values()].find((u) => u.sprite.userData.pos?.x === p.x && u.sprite.userData.pos?.y === p.y);
  }

  // ---------- เอฟเฟกต์ (App เรียกตาม event ของเกม) ----------

  flash(tiles: Pos[], color: string): void {
    this.popups.flash(tiles, color);
    this.loop();
  }

  floatText(at: Pos, text: string, color: string, size = 16): void {
    this.popups.text(at, text, color, size);
    this.loop();
  }

  ringHitFx(at: Pos): void {
    pangkoRingHit(this.fxl, at);
    this.loop();
  }

  /** เอฟเฟกต์ของสกิล (ตารางใน fx/skills.ts) · คืน false = ไม่มีของเฉพาะ ให้ App วาดแบบธรรมดา */
  skillFx(
    e: { uid: string; skillId: string; tiles: Pos[]; from?: Pos; target?: Pos },
    land?: Pos,
    opts: { hits?: Pos[]; frenzy?: boolean } = {},
  ): boolean {
    const from = e.from;
    const skill = skillFxOf(e.skillId, land);
    if (!from || !skill) return false;
    const unit = this.units.get(e.uid);
    if (skill.move && land) this.skillMoves.set(e.uid, skill.move);
    skill.play(
      this.fxl,
      {
        from,
        target: e.target,
        at: e.target ?? from,
        tiles: e.tiles,
        land,
        hits: opts.hits ?? [],
        frenzy: !!opts.frenzy,
      },
      {
        pose: (kind, dur, yaw) => {
          if (unit) setPose(unit, kind, dur, yaw);
        },
        held: heldBy(unit),
        bloomsNear: (c) => this.zones.bloomsNear(e.uid, c),
      },
    );
    this.loop();
    return true;
  }

  /** ตีปกติ: ตัวตีพุ่ง/ถอย · กระสุนหรือรอยฟัน · เป้าสะดุ้ง */
  attackFx(
    e: { uid: string; from: Pos; to: Pos; hits: number; towerTeam?: string },
    color: string,
    ranged: boolean,
    style: HitStyle = "bolt",
    range = 1,
  ): void {
    const atk = this.units.get(e.uid);
    const dir = new THREE.Vector3(e.to.x - e.from.x, 0, e.to.y - e.from.y);
    const dist = dir.length();
    dir.normalize();
    const now = performance.now();
    const held = heldBy(atk);
    // ประชิด: พุ่งเข้าไปเกือบถึงเป้า (ระยะ 2 ก็พุ่งไกลขึ้น) · ยิง: ถอยนิดนึงเหมือนแรงสะท้อน
    if (atk) atk.jolt = { dir, t0: now, hits: e.hits, amp: ranged ? -0.1 : Math.max(0.32, dist - 0.7), delay: 0 };
    if (style === "whip" || style === "firewhip") {
      // ตีโดนหลายตัว = event หลายอันพร้อมกัน แต่แส้หมุนครั้งเดียว
      if (atk) {
        atk.jolt = undefined;
        const fire = style === "firewhip";
        if (!atk.whipT0) held.act("attack", 0.5);
        if (!atk.whipT0 || now - atk.whipT0 > 100)
          kayWhip(this.fxl, e.from, Math.max(range + 0.15, e.towerTeam ? dist : 0), fire, held);
        atk.whipT0 = now;
      }
    }
    const travel = basicHit(this.fxl, e.from, e.to, color, e.hits, !!e.towerTeam, ranged, style, held);
    if (!e.towerTeam) {
      const victim = this.unitAt(e.to);
      if (victim) victim.jolt = { dir, t0: now, hits: e.hits, amp: 0.14, delay: travel * 1000 };
    }
    this.loop();
  }

  /** เปิด/ปิดฉากมีชีวิต */
  setAmbient(on: boolean): void {
    this.ambientOn = on;
    this.ambient.group.visible = on;
    this.life.setOn(on);
    sound.setScenery(on);
    this.daylight.set(this.turn, on);
    this.renderer.shadowMap.needsUpdate = true;
    this.loop();
  }

  get ambientEnabled(): boolean {
    return this.ambientOn;
  }

  // ---------- วาดตาม state ของเกม ----------

  render(state: GameState, viewer: TeamId, hl: Highlights, focus: Pos): void {
    this.camera.lookAt(viewer, focus);
    this.towers.sync(state, hl);
    this.syncUnits(state, hl);
    this.markers.clear();
    this.zones.sync(state);
    this.markers.highlight(state, hl);
    this.turn = state.turn;
    this.daylight.set(state.turn, this.ambientOn);
    this.life.sync(state, this.markers);
    this.renderer.shadowMap.needsUpdate = true;
    this.loop();
  }

  private syncUnits(state: GameState, hl: Highlights): void {
    const seen = new Set<string>();
    for (const u of state.units) {
      if (!u.pos) continue;
      seen.add(u.uid);
      this.syncUnit(u, u.pos, hl);
    }
    for (const [uid, obj] of this.units) {
      if (seen.has(uid)) continue;
      obj.decos.forEach((d) => d.userData.dispose());
      this.scene.remove(obj.group);
      obj.sprite.material.map?.dispose();
      obj.sprite.material.dispose();
      this.units.delete(uid);
    }
  }

  private syncUnit(u: Unit, pos: Pos, hl: Highlights): void {
    const target = world(pos, TOP);
    if (u.defId === "zuse") target.x += 0.5; // zuse กว้าง 2 ช่อง: ยืนกึ่งกลางสองช่อง
    let obj = this.units.get(u.uid);
    if (!obj) {
      obj = makeUnit(u);
      obj.shown.copy(target);
      this.units.set(u.uid, obj);
      this.scene.add(obj.group);
    }
    obj.target.copy(target);

    const prev = obj.sprite.userData.pos as Pos | undefined;
    if (prev && (prev.x !== pos.x || prev.y !== pos.y) && obj.model) {
      startMove(obj, prev, pos, u.walked, this.skillMoves.get(u.uid));
      this.skillMoves.delete(u.uid);
    }
    obj.sprite.userData.pos = { ...pos };

    const stone = !!obj.model && isStone(u);
    if (stone !== !!obj.stone) {
      setStone(obj, stone);
      petrify(this.fxl, pos, !stone);
    }
    syncDecos(obj, u);
    this.syncBadge(obj, u, hl);
  }

  /** ป้ายหน้า/เลือด + วงใต้เท้า · วาดใหม่เฉพาะตอนมีอะไรเปลี่ยน */
  private syncBadge(obj: UnitObj, u: Unit, hl: Highlights): void {
    const selected = hl.selected?.uid === u.uid;
    const targeted = hl.targets.some((t) => t.uid === u.uid);
    const icons = boardStatusOf(u)
      .map(([k]) => k)
      .join(",");
    const key = [u.defId, u.team, u.hp, u.maxHp, shieldOf(u), icons, selected, targeted].join("|");
    obj.selected = selected;
    if (obj.key === key) return;
    obj.key = key;
    obj.sprite.material.map?.dispose();
    obj.sprite.material.map = unitTexture(u, this.images.get(u.defId), icons, selected, targeted);
    obj.sprite.material.needsUpdate = true;
    // วงใต้เท้า: เหลือง = เลือกอยู่ · แดง = ตีได้
    const ring = obj.group.getObjectByName("ring") as THREE.Mesh;
    ring.visible = selected || targeted;
    (ring.material as THREE.MeshBasicMaterial).color.set(targeted ? "#ff3b30" : "#ffd60a");
  }

  // ---------- ลูปวาดภาพ ----------

  /** เริ่มวาดต่อเนื่อง (ถ้ายังไม่ได้วาดอยู่) · ไม่มีอะไรขยับแล้วหยุดเอง */
  private loop(): void {
    if (this.raf) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const moving = this.step(now, dt);
      const active = moving || this.popups.busy || this.fxl.busy || this.decoCount > 0;
      // ซ่อนกระดานอยู่ (โหมด 2D) = ไม่ต้องขยับฉาก
      const ambient = this.ambientOn && this.canvas.offsetParent !== null;
      if (active || !ambient || now - this.lastAmbient >= AMBIENT_FRAME_MS) {
        if (ambient) this.tickAmbient(now);
        this.popups.tick(now);
        this.fxl.update(now);
        this.tickDecos(now / 1000, dt);
        if (moving) this.renderer.shadowMap.needsUpdate = true;
        this.draw();
      }
      this.raf = active || ambient ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** กล้อง + ตัวละคร · คืน true ถ้ายังขยับอยู่ */
  private step(now: number, dt: number): boolean {
    let moving = this.camera.step(dt);
    moving = this.daylight.step(dt) || moving;
    const people = [...this.units.values()].filter((u) => u.model).map((u) => u.shown);
    const env = { now, dt, yaw: this.camera.yawShown, lively: this.ambientOn, people };
    for (const u of this.units.values()) {
      moving = stepUnit(u, env) || moving;
      for (const at of u.steps.splice(0)) this.life.stepOn(at, now / 1000);
    }
    return moving;
  }

  private tickAmbient(now: number): void {
    const dt = Math.min(0.1, (now - (this.lastAmbient || now)) / 1000);
    this.windTime.value = now / 1000;
    this.ambient.update(now / 1000, dt);
    this.life.update(now / 1000, dt, this.units.values());
    sound.ambience(timeOfDay(this.turn) > 1.5);
    this.lastAmbient = now;
  }

  private tickDecos(sec: number, dt: number): void {
    this.decoCount = this.zones.count;
    for (const u of this.units.values()) {
      for (const d of u.decos.values()) d.userData.tick(sec);
      this.decoCount += u.decos.size;
    }
    this.zones.tick(sec, dt, this.camera.yawShown);
  }

  private draw(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (w && h && (size.x !== w || size.y !== h)) {
      this.renderer.setSize(w, h, false);
      this.camera.fit(w, h);
    }
    this.camera.update();
    this.renderer.render(this.scene, this.camera.cam);
  }
}
