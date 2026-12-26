// หน้าจอตอนเล่น: เลย์เอาต์ตาม "UI game" ที่เพื่อนวาดใน Miro
//   ซ้าย  = HP/สเตตัส/ไอเทมทีมเรา · มินิแมพ
//   กลาง  = จำนวนเทิร์น · กระดาน (กล้องตามตัวที่เลือก) · บัฟ/ดีบัฟ · Act's left
//   ขวา   = HP/สเตตัสศัตรู · Shop · Skill 1,2,3 · End turn
// UI v2: กดตัวละคร = เห็นช่องเดิน (เขียว) + ศัตรูที่ตีได้ (กรอบแดง) → กดช่อง/ศัตรูเพื่อเดิน/ตีได้เลย
//        กดตัวเดิมซ้ำ = เมนูรอบตัว (Skill / Item / จบตา / กลับ)
//        เลือกสกิล = เห็นช่องที่ถึง (ม่วง) → กดช่อง = เล็ง → กดช่องเดิมซ้ำ = ใช้จริง
//        ชี้เมาส์ที่ตัวไหนก็ได้ = การ์ดสถานะ · มือถือ: กดค้าง
import {
  attackableTargets,
  attackableTower,
  buyPlan,
  canDoAction,
  freeSpawnTiles,
  isPending,
  plantTiles,
  reachableTiles,
  shopBlocked,
  skillArea,
  skillBlocked,
  skillTargets,
  towerAt,
  unitAt,
} from "../core/game";
import { ITEMS, MAX_ITEM_SLOTS } from "../data/items";
import { hasStatus, shieldOf, stats } from "../core/effects";
import { RULES, samePos } from "../core/rules";
import { LANE_NAMES } from "../data/map";
import { CHARACTERS } from "../data/characters";
import { KITS, MAX_WAR, cdKeyOf, findSkill, skillLabel, skillMana } from "../data/skills";
import type { Transport } from "../transport/Transport";
import type { GameEvent, Pos, Status, TeamId, Unit } from "../core/types";
import { BoardView, type Highlights } from "./BoardView";
import { sound } from "./sound";
import { ico, statusLook, withIcons } from "./icons";
import type { BoardView3D } from "./BoardView3D";
import type { HitStyle } from "./fx/basicAttack";

/** ท่าตีปกติของแต่ละตัว (ไม่มี = กระสุน/ฟันสีประจำตัว) */
const HIT_STYLE: Record<string, HitStyle> = {
  hiiro: "panty",
  mesu: "snake",
  pangko: "coin",
  titanKay: "whip",
  yellowscape: "beer",
  godGenerator: "petal",
  elisha: "ice",
  ariana: "claw",
  harmChainsaw: "saw",
  harmStretch: "stretch",
};

const VIEW_KEY = "js-board-view";
export const AMBIENT_KEY = "js-ambient-v2";
/** ฉากมีชีวิตเปิดไหม: ไม่เคยตั้ง = เปิด */
export const ambientPref = () => localStorage.getItem(AMBIENT_KEY) !== "0";

/** act = เดิน/ตีจากการกดกระดาน · plant = God:Generator วางเมล็ด */
type Mode = "act" | "plant" | "attack"; // attack = กดปุ่มตีธรรมดาแล้ว รอเลือกเป้า
type Menu = null | "main" | "skills";

// {i:ชื่อ} = ไอคอน (แปลงด้วย withIcons)
const STATUS_TEXT_RAW: Record<Status["kind"], string> = {
  stun: "{i:stun} stun",
  rooted: "{i:rooted} โซ่ทองล็อกขา: เดินไม่ได้",
  slow: "{i:slow} ช้าลง",
  shield: "{i:shield} โล่",
  goldStack: "{i:goldStack} god of gold",
  hiiroRapid: "{i:hiiroRapid} ตีเร็ว ×2",
  pantyMark: "{i:pantyMark} เครื่องหมาย",
  pangkoDominant: "{i:pangkoDominant} dominant",
  pangkoAromatic: "{i:pangkoAromatic} aromatic",
  mesuMark: "{i:mesuMark} กลิ่นเทวา",
  mesuFrenzy: "{i:mesuFrenzy} อสุรา: ตีปกติแรง ×2 + ดูดเลือด 100% · S1 พุ่ง 4 ช่อง",
  tripleNext: "{i:tripleNext} ตี 3 ครั้งเทิร์นหน้า",
  regenLost: "{i:regenLost} ฟื้นฟู",
  alcohol: "{i:alcohol} alcoholism",
  taunted: "{i:taunted} โดนยั่วยุ",
  unstoppable: "{i:unstoppable} unstoppable",
  kayRage: "{i:kayRage} ล้างบาง",
  antiHeal: "{i:antiHeal} ฟื้นเลือดลด 35%",
  frostCount: "{i:frostCount} ความเย็นสะสม",
  iceQueen: "{i:iceQueen} ราชินีเหมันต์: ลดดาเมจ 20% · snowflakes ฟรี",
  charmed: "{i:charmed} โดนควบคุม",
  spdDown: "{i:spdDown} spd ลด",
  stretchFree: "{i:stretchFree} ระยะ +2 ตีทะลุ ดูดเลือด",
  lingSpd: "{i:lingSpd} ลึงค์เร็วรวด",
  lingAtk: "{i:lingAtk} ลึงค์รุนแรง",
  lingHeal: "{i:lingHeal} ลึงค์ไร้ล้ม",
  lingPen: "{i:lingPen} ลึงค์เลาะโล่",
};
/** ล็อกขาแบบของ Elisia (ชื่อจาก statusLook) */
const ROOT_TEXT: Record<string, string> = {
  rootIce: withIcons("{i:rootIce} น้ำแข็งเกาะขา: เดินไม่ได้"),
  rootSnow: withIcons("{i:rootSnow} ตรึงตัวเอง: เดินไม่ได้"),
};
const statusText = (st: Status) => ROOT_TEXT[statusLook(st)] ?? STATUS_TEXT[st.kind];
const STATUS_TEXT = Object.fromEntries(Object.entries(STATUS_TEXT_RAW).map(([k, v]) => [k, withIcons(v)])) as Record<
  Status["kind"],
  string
>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class App {
  private board: BoardView;
  /** กระดาน 3D (โหลดทีหลัง) · 2D ยังวาดอยู่เสมอเพราะใช้ทำมินิแมพ */
  private board3d: BoardView3D | null = null;
  /** ใช้กระดาน 3D เสมอ (โหมด 2D เอาออกแล้ว · เหลือแค่เป็นทางสำรองตอนเครื่องเปิด 3D ไม่ได้) */
  private use3d = true;
  private selectedUid: string | null = null;
  private inspectUid: string | null = null;
  private mode: Mode = "act";
  private menu: Menu = null;
  private menuRaf = 0;
  private hoverUid: string | null = null;
  /** สกิลที่กดเลือกไว้ (ยังไม่ใช้ จนกว่าจะกดยืนยัน) */
  private aimingSkill: string | null = null;
  /** กำลังเล็งสกิล counter ในเทิร์นศัตรู (uid ของตัวที่ใช้) */
  private counterUid: string | null = null;
  /** ช่องเป้าที่เลือกไว้แล้ว (สกิลที่ต้องเล็ง) */
  private aimTarget: Pos | null = null;
  private camera: Pos | null = null;
  private message = "";
  /** ใช้ตรวจว่าตาเปลี่ยน (ฝั่ง/ตัวที่เล่น/รอบ) */
  private lastTurnKey = "";
  private holdTimer = 0;
  private held = false;
  /** ช่องที่เมาส์ชี้อยู่ / สกิลที่ชี้อยู่ (ไว้พรีวิวพื้นที่) */
  private hoverTile: Pos | null = null;
  private hoverSkill: string | null = null;
  /** ปุ่มสกิลแบบลัดด้านล่างจอ (เปิด/ปิดได้ จำไว้ในเครื่อง) */
  private skillBar = localStorage.getItem("js-skillbar") === "1";
  private shopOpen = false;
  /** ทำหลังได้ผลคำสั่งที่ส่งไป (ออนไลน์ผลมาทีหลัง จอเดียวมาทันที) */
  private afterResult: (() => void) | null = null;
  /** ข้อความเพิ่มบนหัวจอ เช่น อีกฝั่งหลุด (ออนไลน์) */
  private notice = "";

  constructor(private transport: Transport) {
    this.board = new BoardView($<HTMLCanvasElement>("board"), $<HTMLCanvasElement>("minimap"), () => this.render());
    localStorage.removeItem(VIEW_KEY);
    this.setView(true);
    setInterval(() => this.tickTimer(), 500);

    // คลิก/แตะ = ทำ action · กดค้าง = การ์ดข้อมูลตัวละคร · ลาก = เลื่อนกล้อง (3D) · 2 นิ้ว = ซูม
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; moved: boolean } | null = null;
    let pinch = 0;
    for (const canvas of [$<HTMLCanvasElement>("board"), $<HTMLCanvasElement>("board3d")]) {
      canvas.addEventListener("pointerdown", (e) => {
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
          // เริ่มซูม 2 นิ้ว: ยกเลิกการแตะ/ลาก
          clearTimeout(this.holdTimer);
          const [p, q] = [...pointers.values()];
          pinch = Math.hypot(p.x - q.x, p.y - q.y);
          drag = null;
          return;
        }
        drag = { x: e.clientX, y: e.clientY, moved: false };
        this.held = false;
        if (e.pointerType !== "mouse") this.showHoverCard(null);
        this.holdTimer = window.setTimeout(() => {
          if (drag?.moved) return;
          this.held = true;
          const tile = this.view().pickTile(e.clientX, e.clientY);
          const u = tile && unitAt(this.transport.getState(), tile);
          if (u) {
            this.inspectUid = u.uid;
            this.showHoverCard(u.uid, e.clientX, e.clientY);
            this.render();
          }
        }, 450);
      });
      const release = (e: PointerEvent, click: boolean) => {
        pointers.delete(e.pointerId);
        clearTimeout(this.holdTimer);
        if (pointers.size > 0) return;
        if (pinch) {
          pinch = 0;
          drag = null;
          return;
        }
        if (click && drag && !drag.moved && !this.held) this.onClick(e.clientX, e.clientY);
        drag = null;
      };
      canvas.addEventListener("pointerup", (e) => release(e, true));
      canvas.addEventListener("pointercancel", (e) => release(e, false));
      canvas.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse" && !pointers.size) {
          this.hoverTile = null;
          this.showHoverCard(null);
          this.renderBoard();
        }
      });
      canvas.addEventListener("pointermove", (e) => {
        if (pointers.has(e.pointerId)) {
          const prev = pointers.get(e.pointerId)!;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.size === 2 && pinch && this.board3d && this.use3d) {
            const [p, q] = [...pointers.values()];
            const d = Math.hypot(p.x - q.x, p.y - q.y);
            this.board3d.zoomBy(d / pinch);
            pinch = d;
            return;
          }
          if (drag && (drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10)) {
            drag.moved = true;
            clearTimeout(this.holdTimer);
            this.panCamera(prev, { x: e.clientX, y: e.clientY });
            return;
          }
        }
        const t = this.view().pickTile(e.clientX, e.clientY);
        if (e.pointerType === "mouse")
          this.showHoverCard(t && unitAt(this.state(), t) ? unitAt(this.state(), t)!.uid : null, e.clientX, e.clientY);
        if (t?.x === this.hoverTile?.x && t?.y === this.hoverTile?.y) return;
        this.hoverTile = t;
        if (this.aimingSkill) this.renderBoard();
      });
      canvas.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.back();
      });
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.back();
    });

    $("minimap").addEventListener("click", (e) => {
      const p = this.board.pickMini(e.clientX, e.clientY);
      if (p) {
        this.camera = p;
        this.render();
      }
    });
    $("end-turn").onclick = this.guard(() => this.endTurn());
    $("shop").onclick = this.guard(() => {
      this.shopOpen = !this.shopOpen;
      this.render();
    });
    // ปุ่มเครื่องมือมุมจอ: แผนที่ย่อ / บันทึก / ลิ้นชักข้อมูล
    const toggle = (btn: string, panel: string, after?: () => void) => {
      $(btn).onclick = () => {
        $(panel).hidden = !$(panel).hidden;
        $(btn).classList.toggle("on", !$(panel).hidden);
        after?.();
        this.render();
      };
    };
    // ปุ่มใน index.html ที่มี data-ico → ใส่ไอคอนนำหน้าข้อความเดิม
    document.querySelectorAll<HTMLElement>("#game [data-ico]").forEach((b) => {
      if (!b.querySelector("svg")) b.insertAdjacentHTML("afterbegin", ico(b.dataset.ico!));
    });
    // ปุ่มสกิลแบบลัด (แบบแรกตาม Miro: ปุ่มสกิลอยู่บนจอตลอด) · จำค่าไว้ในเครื่อง · ค่าเริ่มต้น = ปิด (ใช้เมนูรอบตัว)
    $("btn-skillbar").classList.toggle("on", this.skillBar);
    $("btn-skillbar").onclick = () => {
      this.skillBar = !this.skillBar;
      localStorage.setItem("js-skillbar", this.skillBar ? "1" : "0");
      $("btn-skillbar").classList.toggle("on", this.skillBar);
      this.render();
    };
    // ปุ่มร้านค้า: เปิด/ปิดลิ้นชักร้านค้าของตัวที่เลือก (ยังไม่ได้เลือก = ตัวแรกของเรา) · แทนปุ่มแผนที่ย่อเดิม
    $("btn-shop").onclick = () => {
      if (this.shopOpen && !$("drawer").hidden) {
        this.shopOpen = false;
        $("drawer").hidden = true;
        $("btn-info").classList.remove("on");
      } else {
        if (!this.selected()) {
          const mine = this.state().units.find((u) => u.team === this.viewer() && this.controls(u));
          if (mine) this.select(mine);
        }
        this.setMenu(null);
        this.shopOpen = true;
        $("drawer").hidden = false;
        $("btn-info").classList.add("on");
      }
      this.render();
    };
    // บันทึกเกม: อยู่ใต้ป้ายรอบ/Act's left (บนซ้าย) ไม่ไปบังแผงทีมเราด้านล่าง
    $("hud-top").appendChild($("log"));
    toggle("btn-log", "log");
    // ฉากมีชีวิต: ครั้งแรกเปิดเสมอ · ผู้เล่นกดปิดเอง = จำไว้ (เข้ารอบหน้าก็ปิด) จนกว่าจะกดเปิดอีก
    // key ใหม่ (v2): ค่า "ปิด" เก่าที่ค้างจากตอนทดสอบไม่มีผล
    localStorage.removeItem("js-ambient");
    $("btn-ambient").classList.toggle("on", ambientPref());
    $("btn-ambient").onclick = () => {
      const on = !$("btn-ambient").classList.contains("on");
      localStorage.setItem(AMBIENT_KEY, on ? "1" : "0");
      $("btn-ambient").classList.toggle("on", on);
      this.boards().forEach((b) => {
        if ("setAmbient" in b) b.setAmbient(on);
      });
    };
    const showSound = () => {
      $("btn-sound").innerHTML = ico(sound.on ? "soundOn" : "soundOff");
      $("btn-sound").classList.toggle("on", sound.on);
    };
    sound.init();
    showSound();
    $("btn-sound").onclick = () => {
      sound.toggle();
      showSound();
    };
    toggle("btn-info", "drawer", () => {
      if ($("drawer").hidden) this.shopOpen = false;
    });
    $("drawer-close").onclick = () => {
      $("drawer").hidden = true;
      $("btn-info").classList.remove("on");
      this.shopOpen = false;
      this.render();
    };
    // ปุ่มที่กดแล้วไม่ค้างโฟกัส (กัน Enter/Space ค้างแล้วกดซ้ำรัว ๆ)
    document.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("#game button")) (document.activeElement as HTMLElement | null)?.blur();
    });

    transport.subscribe((_, events) => {
      this.playFx(events);
      const after = this.afterResult;
      this.afterResult = null;
      after?.();
      this.render();
    });
    transport.onError((reason) => {
      this.afterResult = null;
      this.message = reason;
      this.render();
    });
    this.render();
  }

  // ---------- ตัวช่วย ----------

  private lastPress = 0;
  /** กันกดซ้ำ: กดได้ครั้งเดียวในช่วง 350ms และไม่รับการกดจากปุ่มคีย์บอร์ดค้าง */
  private guard(fn: () => void): (e: MouseEvent) => void {
    return (e) => {
      const now = performance.now();
      if (now - this.lastPress < 350) return;
      this.lastPress = now;
      (e.currentTarget as HTMLElement | null)?.blur();
      fn();
    };
  }

  private state() {
    return this.transport.getState();
  }
  private viewer() {
    return this.transport.viewerTeam();
  }
  private unit(uid: string | null) {
    return uid ? this.state().units.find((u) => u.uid === uid) : undefined;
  }
  private selected() {
    return this.unit(this.selectedUid);
  }
  private nameOf(u: Unit) {
    return CHARACTERS[u.defId].name;
  }

  /** ส่งคำสั่ง · after = ทำต่อเมื่อคำสั่งสำเร็จ (ตอนได้ state ใหม่) */
  private send(cmd: Parameters<Transport["send"]>[0], after?: () => void): void {
    this.message = "";
    this.afterResult = after ?? null;
    const err = this.transport.send(cmd);
    if (err) {
      this.afterResult = null;
      this.message = err;
    }
  }

  /** ส่งคำสั่งที่เป็น action แล้วปรับโหมดเมื่อได้ผล */
  private sendAction(cmd: Parameters<Transport["send"]>[0]): void {
    this.send(cmd, () => this.adjustMode());
    this.render();
  }

  /** หน้าจอนี้สั่งได้ไหม (จอเดียว = ได้เสมอ · ออนไลน์ = เฉพาะตาของเรา · 2v2 = เพื่อนยังไม่ได้เริ่มเล่นตัวของเขาในตานี้) */
  private myTurn(): boolean {
    const s = this.state();
    if (s.winner || s.activeTeam !== this.viewer()) return false;
    if (s.activeUid) return this.transport.controls(s.activeUid);
    return s.units.some((u) => isPending(s, u) && this.transport.controls(u.uid));
  }

  /** ตัวนี้หน้าจอนี้สั่งได้ไหม */
  private controls(u: Unit): boolean {
    return u.team === this.state().activeTeam && this.myTurn() && this.transport.controls(u.uid);
  }

  currentWinner(): TeamId | null {
    return this.state().winner;
  }

  /** เกมใหม่ในห้องเดิม: ล้างสิ่งที่ค้างจากเกมก่อน */
  resetView(): void {
    this.lastTurnKey = "";
    this.selectedUid = this.inspectUid = this.aimingSkill = null;
    this.setMenu(null);
    this.aimTarget = this.camera = null;
    this.shopOpen = false;
    this.message = "";
    this.render();
  }

  /** กระดานที่ใช้คลิกอยู่ตอนนี้ */
  private view(): BoardView | BoardView3D {
    return this.use3d && this.board3d ? this.board3d : this.board;
  }

  private boards(): (BoardView | BoardView3D)[] {
    return this.use3d && this.board3d ? [this.board3d] : [this.board];
  }

  /** use3d = false เฉพาะตอนเครื่องเปิด 3D ไม่ได้ (ทางสำรอง) */
  private setView(use3d: boolean): void {
    this.use3d = use3d;
    if (use3d && !this.board3d) {
      import("./BoardView3D")
        .then((m) => {
          this.board3d = new m.BoardView3D($<HTMLCanvasElement>("board3d"), () => this.renderBoard());
          this.setView(this.use3d);
        })
        .catch((err) => {
          console.error(err);
          this.message = "เครื่องนี้เปิดกระดาน 3D ไม่ได้ ใช้ 2D แทน";
          this.setView(false);
        });
    }
    // ระหว่างรอโหลด 3D ไม่โชว์ 2D แทน (เคยทำให้จอแวบเป็น 2D)
    $("board").hidden = use3d;
    $("board3d").hidden = !use3d || !this.board3d;
    this.renderBoard();
  }

  setNotice(html: string): void {
    this.notice = html;
    this.render();
  }

  private select(u: Unit): void {
    this.selectedUid = u.uid;
    this.aimingSkill = null;
    this.camera = null; // กล้องกลับมาตามตัวที่เลือก
    const s = this.state();
    this.mode = "act";
    this.setMenu(null);
    if (u.awaitingDeploy) this.camera = s.towers[u.team as TeamId].pos;
  }

  /** ตัวแรกของฝั่งที่ถึงเทิร์น ที่ยังรอเลือกช่องเกิด */
  private nextToDeploy(): Unit | undefined {
    const s = this.state();
    return s.units.find((u) => isPending(s, u) && u.awaitingDeploy);
  }

  /** ตัวที่ต้องจบตา: ตัวที่กำลังเล่น > ตัวที่เลือก (ถ้ายังเล่นได้) > ตัวแรกที่ยังไม่ได้เล่น */
  private actingUnit(): Unit | undefined {
    const s = this.state();
    const sel = this.selected();
    return this.unit(s.activeUid) ?? (sel && isPending(s, sel) ? sel : s.units.find((u) => isPending(s, u)));
  }

  /** เริ่มเทิร์นใหม่: เลือกตัวแรกของฝั่งที่ถึงเทิร์นให้อัตโนมัติ */
  private onTurnChange(): void {
    const s = this.state();
    this.lastTurnKey = this.turnKey();
    this.inspectUid = null;
    this.counterUid = null;
    if (!this.myTurn()) {
      this.selectedUid = null;
      this.camera = null;
      this.aimingSkill = null;
      this.shopOpen = false;
      this.setMenu(null);
      return;
    }
    const mine = (u: Unit) => this.transport.controls(u.uid);
    const deploy = this.nextToDeploy();
    const first =
      (deploy && mine(deploy) ? deploy : undefined) ??
      s.units.find((u) => isPending(s, u) && u.pos && mine(u)) ??
      s.units.find((u) => isPending(s, u) && mine(u));
    if (first) this.select(first);
    else {
      this.selectedUid = null;
      this.camera = null;
    }
  }

  /** เล่นเอฟเฟกต์ตาม event ที่ได้จากกฎ */
  private playFx(events: GameEvent[]): void {
    const s = this.state();
    events.forEach((e, i) => {
      if (e.type === "skillCast") {
        sound.play("cast");
        const caster = this.unit(e.uid);
        // สกิลที่ย้ายตัว: ตำแหน่งที่ลง = event "moved" ถัดไปของตัวเดียวกัน
        const moved = events.slice(i + 1).find((x) => x.type === "moved" && x.uid === e.uid);
        const land = moved?.type === "moved" ? moved.to : undefined;
        // ตัวที่โดนสกิลนี้ (ถึง event สกิลถัดไป) · เมซูติด Ult = งูตาแดง
        const next = events.findIndex((x, j) => j > i && x.type === "skillCast");
        const hits = events
          .slice(i + 1, next < 0 ? undefined : next)
          .flatMap((x) => (x.type === "damaged" ? [x.at] : []));
        const frenzy = !!caster?.statuses.some((x) => x.kind === "mesuFrenzy");
        this.boards().forEach((b) => {
          if ("skillFx" in b && b.skillFx(e, land, { hits, frenzy })) return;
          b.flash(e.tiles, caster ? CHARACTERS[caster.defId].color : "#ff9f1c");
        });
      } else if (e.type === "attacked") {
        const u = this.unit(e.uid);
        const color = u ? CHARACTERS[u.defId].color : "#ffffff";
        // ระยะ 3+ = ยิง · ต่ำกว่า = พุ่งเข้าไปฟัน (Harm ยืดหด ยืดแขนชก)
        const ranged = u ? CHARACTERS[u.defId].range >= 3 : false;
        // ท่าตีปกติประจำตัว · เมซูติด Ult = หัวงูงับ
        const style: HitStyle =
          u?.defId === "mesu" && u.statuses.some((x) => x.kind === "mesuFrenzy")
            ? "bite"
            : u?.defId === "titanKay" && u.statuses.some((x) => x.kind === "kayRage")
              ? "firewhip"
              : (HIT_STYLE[u?.defId ?? ""] ?? "bolt");
        this.boards().forEach((b) => {
          if ("attackFx" in b) b.attackFx(e, color, ranged, style, u ? stats(u).range : 1);
        });
      } else if (e.type === "damaged") {
        sound.play("hit", 0.12);
        this.boards().forEach((b) =>
          b.floatText(e.at, `-${e.amount}${e.crit ? "!" : ""}`, e.crit ? "#f77f00" : "#d62828", e.crit ? 20 : 16),
        );
      } else if (e.type === "ringHit") {
        this.boards().forEach((b) => {
          if ("ringHitFx" in b) b.ringHitFx(e.at);
          else b.flash([e.at], "#ffc533");
        });
      } else if (e.type === "healed") {
        this.boards().forEach((b) => b.floatText(e.at, `+${e.amount}`, "#2a9d8f"));
      } else if (e.type === "turnStarted") {
        for (const u of s.units)
          if (u.pos && u.team !== "N") this.boards().forEach((b) => b.floatText(u.pos!, "+1 มานา", "#3a86ff", 13));
      } else if (e.type === "gameOver") {
        sound.play("win", 0.4);
      } else if (e.type === "towerDamaged") {
        sound.play("tower", 0.12);
        this.boards().forEach((b) => b.floatText(s.towers[e.team].pos, `-${e.amount}`, "#d62828"));
      }
    });
  }

  /** วาดเฉพาะกระดาน (ตอนเมาส์ขยับ ไม่ต้องสร้าง HTML ใหม่ทั้งหน้า) */
  private renderBoard(): void {
    const s = this.state();
    const sel = this.selected();
    const aim = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    const can = (k: "move" | "attack") => !!sel && canDoAction(s, sel, k);
    const skillTiles = sel && aim ? skillTargets(s, sel, aim) : [];

    // พรีวิว: เล็งอยู่ + ชี้ช่องที่ใช้ได้ → พื้นที่ที่จะโดน / ชี้ปุ่มสกิลแบบไม่ต้องเล็ง → พื้นที่ทันที
    let preview: Pos[] = [];
    const hoverOk = this.hoverTile && skillTiles.some((p) => samePos(p, this.hoverTile!));
    if (sel && aim && !aim.targets) {
      preview = skillArea(s, sel, aim); // สกิลไม่ต้องเล็ง: โชว์พื้นที่ทันทีที่กดเลือก
    } else if (sel && aim && (this.aimTarget || hoverOk)) {
      preview = skillArea(s, sel, aim, hoverOk && !this.aimTarget ? this.hoverTile! : this.aimTarget!);
    } else if (sel && this.hoverSkill) {
      const sk = findSkill(sel.defId, this.hoverSkill);
      if (sk && !sk.targets) preview = skillArea(s, sel, sk);
    }

    const hl: Highlights = {
      selected: sel,
      moves: sel && !aim && this.mode === "act" && this.myTurn() && can("move") ? reachableTiles(s, sel) : [],
      // โหมดตี: โชว์แค่เป้าที่ตีได้ (ซ่อนช่องเดิน จะได้ไม่สับสน)
      targets: sel && !aim && this.myTurn() && can("attack") ? attackableTargets(s, sel) : [],
      tower: sel && !aim && this.myTurn() && can("attack") ? attackableTower(s, sel)?.team : undefined,
      skillTiles,
      spawnPick: sel?.awaitingDeploy && isPending(s, sel) ? freeSpawnTiles(s, s.activeTeam) : [],
      plantPick: sel && !aim && this.mode === "plant" ? plantTiles(s, sel) : [],
      attackRange: [],
      preview,
      previewColor: "#ff6b00", // พื้นที่ที่จะโดน: ส้มแดง (ไม่ปนกับช่องเล็งสีม่วง)
    };
    // ตาอีกฝั่ง: กล้องตามตัวที่อีกฝั่งกำลังเล่น
    const cam = this.currentCam();
    if (!this.use3d) this.board.render(s, this.viewer(), hl, cam);
    if (this.use3d) this.board3d?.render(s, this.viewer(), hl, cam);
  }

  // ---------- อินพุต ----------

  private onClick(clientX: number, clientY: number): void {
    const s = this.state();
    const tile = this.view().pickTile(clientX, clientY);
    if (!tile) return;
    const clicked = unitAt(s, tile);
    const sel = this.selected();
    this.message = "";

    if (!this.myTurn() && !this.counterUid) {
      // ไม่ใช่ตาเรา (ออนไลน์): คลิกได้แค่ดูข้อมูล
      if (clicked) this.inspectUid = clicked.uid;
      else if (!s.winner) this.message = `รอฝั่ง ${s.activeTeam} เล่น`;
      return this.render();
    }

    if (sel && this.aimingSkill) {
      // กดครั้งแรก = เล็ง (เห็นพื้นที่ที่จะโดน) · กดช่องเดิมซ้ำ = ใช้สกิลจริง
      const skill = findSkill(sel.defId, this.aimingSkill)!;
      if (skill.targets && skillTargets(s, sel, skill).some((p) => samePos(p, tile))) {
        if (this.aimTarget && samePos(this.aimTarget, tile)) return this.confirmSkill();
        this.aimTarget = tile;
        this.message = "กดช่องเดิมอีกครั้งเพื่อใช้สกิล";
      } else if (
        !skill.targets &&
        (samePos(tile, sel.pos!) || skillArea(s, sel, skill).some((p) => samePos(p, tile)))
      ) {
        return this.confirmSkill();
      } else {
        this.message = skill.targets ? "กดช่องสีม่วง · คลิกขวา/Esc = ยกเลิก" : "กดในพื้นที่สกิลเพื่อใช้ · คลิกขวา/Esc = ยกเลิก";
      }
      return this.render();
    }
    if (sel?.awaitingDeploy && isPending(s, sel)) {
      if (freeSpawnTiles(s, s.activeTeam).some((p) => samePos(p, tile))) {
        this.send({ type: "deploy", uid: sel.uid, at: tile }, () => this.select(this.unit(sel.uid)!));
      } else this.message = "เลือกช่องสีเขียวหน้าป้อม";
      return this.render();
    }
    if (sel && this.mode === "plant") {
      if (plantTiles(s, sel).some((p) => samePos(p, tile))) {
        return this.sendAction({ type: "plantSeed", uid: sel.uid, at: tile });
      }
    }
    if (clicked && this.controls(clicked)) {
      // กดตัวเดิมซ้ำ = เปิด/ปิดเมนูรอบตัว · กดตัวอื่นของเรา = เลือกตัวนั้น
      if (clicked.uid === this.selectedUid) this.setMenu(this.menu ? null : "main");
      else this.select(clicked);
      return this.render();
    }
    this.setMenu(null);

    if (
      sel &&
      this.mode === "act" &&
      !clicked &&
      canDoAction(s, sel, "move") &&
      reachableTiles(s, sel).some((p) => samePos(p, tile))
    ) {
      return this.sendAction({ type: "move", uid: sel.uid, to: tile });
    }
    if (sel && canDoAction(s, sel, "attack")) {
      const tower = towerAt(s, tile);
      if (tower && tower.team !== sel.team && attackableTower(s, sel))
        return this.sendAction({ type: "attackTower", uid: sel.uid, tower: tower.team });
      if (clicked && attackableTargets(s, sel).includes(clicked))
        return this.sendAction({ type: "attack", uid: sel.uid, targetUid: clicked.uid });
    }
    if (this.mode === "attack") {
      this.mode = "act";
      this.message = "";
    } // กดที่อื่นตอนเล็งตี = ยกเลิก
    if (clicked)
      this.inspectUid = clicked.uid; // คลิกตัวอื่น = ดูข้อมูล
    else if (sel && this.mode === "plant") this.mode = "act"; // กดที่อื่นระหว่างวางเมล็ด = กลับไปเดิน/ตี
    this.render();
  }

  /** หลังทำ action: ถ้าโหมดเดิมทำต่อไม่ได้แล้ว เปลี่ยนไปโหมดที่ยังทำได้ */
  private adjustMode(): void {
    const s = this.state();
    const sel = this.selected();
    if (sel && sel.pos && !this.message) {
      this.mode = "act";
      // God:Generator เดินเสร็จ → เปิดโหมดวางเมล็ดให้เลย
      if (sel.defId === "godGenerator" && plantTiles(s, sel).length) this.mode = "plant";
    }
  }

  /** จุดที่กล้องมองอยู่ตอนนี้ */
  private currentCam(): Pos {
    const s = this.state();
    const watch = this.myTurn() ? undefined : (this.unit(s.activeUid)?.pos ?? undefined);
    return this.camera ?? this.selected()?.pos ?? watch ?? s.towers[this.viewer()].pos;
  }

  /** ลากนิ้ว/เมาส์บนกระดาน 3D = เลื่อนกล้อง */
  private panCamera(from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (!this.use3d || !this.board3d) return;
    const a = this.board3d.groundAt(from.x, from.y);
    const b = this.board3d.groundAt(to.x, to.y);
    if (!a || !b) return;
    const cam = this.currentCam();
    const ahead = this.viewer() === "A" ? -2 : 2; // ต้องตรงกับ BoardView3D.render
    // ลากไปดูแคมป์รอบสนามได้ แต่หยุดที่ขอบโลก (กระดานคำนวณจากขนาดจอ/ซูมตอนนี้)
    this.camera = this.board3d.clampFocus({ x: cam.x + a.x - b.x, y: cam.y + a.y - b.y }, ahead);
    this.renderBoard();
    this.board3d.snapCamera();
  }

  /** เปิด/ปิดเมนูรอบตัว (ตามตำแหน่งตัวละครทุกเฟรม เพราะกล้องเลื่อนนุ่ม ๆ) */
  private setMenu(m: Menu): void {
    this.menu = m;
    cancelAnimationFrame(this.menuRaf);
    if (!m) {
      const el = document.getElementById("radial");
      if (el) el.hidden = true;
      return;
    }
    const follow = () => {
      this.placeMenu();
      if (this.menu) this.menuRaf = requestAnimationFrame(follow);
    };
    this.menuRaf = requestAnimationFrame(follow);
  }

  /** ปุ่มย้อน (↩ / คลิกขวา / Esc): ยกเลิกสกิล → ปิดรายการสกิล → ปิดเมนู */
  private back(): void {
    if (this.aimingSkill) return this.cancelSkill();
    if (this.menu === "skills") {
      this.setMenu("main");
      return this.render();
    }
    if (this.menu) {
      this.setMenu(null);
      return this.render();
    }
    if (this.mode === "plant" || this.mode === "attack") {
      this.mode = "act";
      this.message = "";
      this.render();
    }
  }

  /** ปุ่มตีธรรมดา: ทำไมกดไม่ได้ (undefined = กดได้) */
  private attackBlocked(sel: Unit): string | undefined {
    const s = this.state();
    if (!canDoAction(s, sel, "attack")) return "ตีไปแล้วตานี้";
    if (!attackableTargets(s, sel).length && !attackableTower(s, sel)) return "ไม่มีศัตรูในระยะ";
    return undefined;
  }

  /** กดปุ่มตีธรรมดา: เป้าเดียว = ตีเลย · หลายเป้า = ให้เลือก (กดซ้ำ = ยกเลิก) */
  private onAttackButton(): void {
    const s = this.state();
    const sel = this.selected();
    if (!sel || this.attackBlocked(sel)) return;
    if (this.mode === "attack") return this.back();
    if (this.aimingSkill) this.cancelSkill();
    this.setMenu(null);
    this.mode = "attack";
    const n = attackableTargets(s, sel).length + (attackableTower(s, sel) ? 1 : 0);
    this.message = n > 1 ? "เลือกศัตรูที่จะตี (กรอบแดง) · คลิกขวา/Esc = ยกเลิก" : "กดศัตรูที่กรอบแดงเพื่อตี · คลิกขวา/Esc = ยกเลิก";
    this.render();
  }

  private attackButtonHtml(sel: Unit, cls: string): string {
    const why = this.attackBlocked(sel);
    const st = stats(sel);
    const name = cls === "sb-btn" ? `<span class="sb-name">ตีธรรมดา</span>` : "ตีธรรมดา";
    const info =
      cls === "sb-btn"
        ? `<span class="sb-short">ดาเมจ ${st.atk} · ระยะ ${st.range}</span>`
        : `<span class="r-short">ดาเมจ ${st.atk} · ระยะ ${st.range}</span>`;
    return `<button class="${cls} ${this.mode === "attack" ? "aiming" : ""}" data-attack ${why ? "disabled" : ""} title="${why ?? "ตีศัตรูในระยะ 1 ครั้ง"}">
      <b>${ico("attack")}</b> ${name} ${info}<small>ไม่ใช้มานา${why ? ` · ${why}` : ""}</small></button>`;
  }

  /** ปุ่ม counter ตอนเป็นเทิร์นศัตรู (เช่น Bluescape S2) */
  private counterButtons(): string {
    const s = this.state();
    if (s.winner || this.myTurn() || this.counterUid) return "";
    const rows: string[] = [];
    for (const u of s.units) {
      if (!u.pos || !this.transport.canCounterWith(u.uid)) continue;
      for (const sk of KITS[u.defId]?.skills ?? []) {
        if (sk.counterStacks === undefined) continue;
        const why = skillBlocked(s, u, sk);
        rows.push(`<button class="counter-btn" data-counter="${u.uid}" data-skill="${sk.id}" ${why ? "disabled" : ""} title="${why ?? sk.desc}">
          ${ico("skill")} Counter: ${this.nameOf(u)} · ${sk.name} <small>(aura ${sk.counterStacks} stack${why ? ` · ${why}` : ""})</small></button>`);
      }
    }
    return rows.length ? `<div class="tips counter">${rows.join("")}</div>` : "";
  }

  private startCounter(uid: string, skillId: string): void {
    const u = this.unit(uid);
    if (!u) return;
    this.selectedUid = uid;
    this.counterUid = uid;
    this.aimingSkill = skillId;
    this.aimTarget = null;
    this.message = "Counter: กดช่องสีม่วงเพื่อเล็ง แล้วกดช่องเดิมซ้ำเพื่อใช้ · คลิกขวา/Esc = ยกเลิก";
    this.render();
  }

  /** กดปุ่มสกิล = เลือกไว้ + โชว์พื้นที่ ยังไม่ใช้จริง (กดซ้ำ = ยกเลิก) */
  private onSkill(skillId: string): void {
    const sel = this.selected();
    if (!sel) return;
    this.setMenu(null);
    if (this.aimingSkill === skillId) return this.cancelSkill();
    if (this.mode === "attack") this.mode = "act";
    const skill = findSkill(sel.defId, skillId)!;
    this.aimingSkill = skillId;
    this.aimTarget = null;
    this.message = skill.targets ? "กดช่องสีม่วงเพื่อเล็ง แล้วกดช่องเดิมซ้ำเพื่อใช้" : "กดในพื้นที่สกิล (หรือที่ตัวเอง) เพื่อใช้";
    this.render();
  }

  private confirmSkill(): void {
    const sel = this.selected();
    const skill = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    if (!sel || !skill) return;
    if (skill.targets && !this.aimTarget) {
      this.message = "ยังไม่ได้เลือกเป้า";
      return this.render();
    }
    const cmd = { type: "skill" as const, uid: sel.uid, skillId: skill.id, target: this.aimTarget ?? undefined };
    this.aimingSkill = null;
    this.aimTarget = null;
    if (this.counterUid) {
      this.counterUid = null;
      this.selectedUid = null;
      this.send(cmd);
      return this.render();
    }
    this.sendAction(cmd);
  }

  private cancelSkill(): void {
    if (!this.aimingSkill) return;
    this.aimingSkill = null;
    if (this.counterUid) {
      this.counterUid = null;
      this.selectedUid = null;
    }
    this.aimTarget = null;
    this.message = "";
    this.render();
  }

  private endTurn(): void {
    if (!this.myTurn()) return;
    this.setMenu(null);
    this.aimingSkill = null;
    this.aimTarget = null;
    this.send({ type: "endTurn", uid: this.actingUnit()?.uid });
  }

  private turnKey(): string {
    const s = this.state();
    return `${s.turn}|${s.activeTeam}|${s.acted.length}`;
  }

  // ---------- วาดหน้าจอ ----------

  private render(): void {
    const s = this.state();
    if (this.turnKey() !== this.lastTurnKey) this.onTurnChange();
    const viewer = this.viewer();
    const sel = this.selected();
    const can = (k: "move" | "attack") => !!sel && canDoAction(s, sel, k);
    this.renderBoard();

    const enemy: TeamId = viewer === "A" ? "B" : "A";
    $("turn").innerHTML = s.winner
      ? `<b>${ico("win")} ฝั่ง ${s.winner} ชนะ</b>`
      : `<b>รอบที่ ${s.turn}</b> · <span class="team-tag team-${s.activeTeam}">ตาฝั่ง ${s.activeTeam}</span>
         ${this.actingUnit() ? `<small class="t-acting">${ico("play")} ${this.nameOf(this.actingUnit()!)}</small>` : ""}
         <small>ฆ่า ${s.kills[viewer]}/${RULES.killsToWin}${this.walletOf(viewer)}</small>
         <span id="turn-timer" class="turn-timer"></span>`;
    $("turn").innerHTML += this.notice;

    // กล่องหลอดเลือดพับได้ (กดหัวกล่อง) · จำไว้ในเครื่อง · พับแล้วเหลือแค่หัวกล่อง ไม่บังกระดาน
    const fold = (id: "team" | "enemy") => {
      const shut = localStorage.getItem(`js-fold-${id}`) === "1";
      $(id).classList.toggle("folded", shut);
      return `<span class="fold" title="${shut ? "เปิดหลอดเลือด" : "พับเก็บ"}">${shut ? "▸" : "▾"}</span>`;
    };
    $("team").innerHTML =
      `<h4 data-fold="team">${fold("team")} ทีมเรา (ฝั่ง ${viewer}) · ป้อม ${s.towers[viewer].hp}</h4>` +
      s.units
        .filter((u) => u.team === viewer)
        .map((u) => this.hpRow(u, u.uid === this.selectedUid))
        .join("");
    $("enemy").innerHTML =
      `<h4 data-fold="enemy">${fold("enemy")} ศัตรู (ฝั่ง ${enemy}) · ป้อม ${s.towers[enemy].hp}</h4>` +
      s.units
        .filter((u) => u.team === enemy)
        .map((u) => this.hpRow(u, u.uid === this.inspectUid))
        .join("") +
      this.inspectCard();
    for (const id of ["team", "enemy"] as const) {
      const h = $(id).querySelector<HTMLElement>("[data-fold]");
      if (h)
        h.onclick = () => {
          localStorage.setItem(`js-fold-${id}`, $(id).classList.contains("folded") ? "0" : "1");
          this.render();
        };
    }
    $("team")
      .querySelectorAll<HTMLElement>("[data-uid]")
      .forEach((el) => {
        el.onclick = () => {
          const u = this.unit(el.dataset.uid!);
          if (u && (u.pos || u.awaitingDeploy) && this.controls(u)) {
            this.select(u);
            this.render();
          }
        };
      });
    $("enemy")
      .querySelectorAll<HTMLElement>("[data-uid]")
      .forEach((el) => {
        el.onclick = () => {
          this.inspectUid = el.dataset.uid!;
          const u = this.unit(this.inspectUid);
          if (u?.pos) this.camera = u.pos;
          this.render();
        };
      });

    $("unit").innerHTML = sel ? this.unitStats(sel) : `<small>เลือกตัวละคร</small>`;

    // วิธีเล่น (แทนปุ่ม Walk / Basic attack / Skill เดิม)
    const tips = [
      can("move") && `<i class="sw sw-move"></i> กดช่องเขียว = เดิน`,
      can("attack") && `<i class="sw sw-attack"></i> กดศัตรูกรอบแดง = ตี`,
      sel && sel.pos && isPending(s, sel) && `${ico("tap")} กดตัวเองซ้ำ = เมนู (สกิล / ไอเทม / จบตา)`,
      this.mode === "plant" && `${ico("bloom")} กดช่องสีชมพู = วางเมล็ด (${sel?.stacks.seeds ?? 0}) · คลิกขวา = ข้าม`,
    ].filter(Boolean);
    $("actions").innerHTML =
      this.myTurn() && sel
        ? `<div class="tips">${tips.map((t) => `<div>${t}</div>`).join("")}</div>`
        : this.counterButtons();
    $("actions")
      .querySelectorAll<HTMLButtonElement>("[data-counter]")
      .forEach((b) => {
        b.onclick = () => this.startCounter(b.dataset.counter!, b.dataset.skill!);
      });
    this.renderSkillBar();
    const acting = this.actingUnit();
    $("end-turn").textContent = acting ? `จบตา: ${this.nameOf(acting)}` : "End turn";

    const aimSkill = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    $("confirm").innerHTML = aimSkill
      ? `
      <span>${ico("skill")} <b>${aimSkill.name}</b><span class="c-hint">${aimSkill.targets ? (this.aimTarget ? " · กดช่องเดิมซ้ำ หรือปุ่มใช้สกิล" : " · เลือกช่องสีม่วง") : ""}</span>${aimSkill.short ? `<span class="c-short">${aimSkill.short}</span>` : ""}</span>
      <button id="skill-ok" class="primary" ${aimSkill.targets && !this.aimTarget ? "disabled" : ""}>${ico("check")} ใช้สกิล</button>
      <button id="skill-cancel">${ico("close")} ยกเลิก</button>`
      : "";
    $("confirm").hidden = !aimSkill;
    if (aimSkill) {
      $("skill-ok").onclick = () => this.confirmSkill();
      $("skill-cancel").onclick = () => this.cancelSkill();
    }

    $("buffs").innerHTML =
      (sel ? this.stackChips(sel) : "") +
      (sel && sel.statuses.length ? this.statusChips(sel) : `<small class="muted">ไม่มีบัฟ/ดีบัฟ</small>`);
    if (sel?.awaitingDeploy && sel.team === s.activeTeam) {
      $("buffs").innerHTML =
        `<span class="status deploy">${ico("pin")} เลือกช่องสีเขียวหน้าป้อมเพื่อให้ ${this.nameOf(sel)} ลงกระดาน</span>`;
    }
    const left = sel ? RULES.actionsPerTurn - sel.actionsUsed.length : 0;
    $("acts").innerHTML =
      `Act's left: <b>${left}</b>${sel?.actionsUsed.length ? ` <small>(ใช้: ${sel.actionsUsed.join(", ")})</small>` : ""}`;
    // พลัง zuse (patch v0.2): กดใช้ได้ในตาของเรา ไม่เสีย action
    const charge = s.zuseCharge?.[viewer];
    if (charge != null && this.myTurn()) {
      $("acts").innerHTML += `<div class="zuse">${ico("zuse")} พลัง zuse (ใช้ได้ถึงรอบ ${charge}) กันป้อม:
        ${LANE_NAMES.map((n, i) => `<button data-zuse="${i}">${n}</button>`).join("")}</div>`;
      $("acts")
        .querySelectorAll<HTMLButtonElement>("[data-zuse]")
        .forEach((b) => {
          b.onclick = () => {
            this.send({ type: "zuseShield", lane: Number(b.dataset.zuse) as 0 | 1 | 2 });
            this.render();
          };
        });
    }

    $("shop").classList.toggle("on", this.shopOpen);
    $("btn-shop").classList.toggle("on", this.shopOpen && !$("drawer").hidden);
    $<HTMLButtonElement>("shop").disabled = !sel;
    $("skills").innerHTML = !sel ? "" : this.shopOpen ? this.shopPanel(sel) : this.skillList(sel);
    $("skills")
      .querySelectorAll<HTMLButtonElement>("[data-skill]")
      .forEach((b) => {
        b.onclick = () => this.onSkill(b.dataset.skill!);
        b.onmouseenter = () => {
          this.hoverSkill = b.dataset.skill!;
          this.renderBoard();
        };
        b.onmouseleave = () => {
          this.hoverSkill = null;
          this.renderBoard();
        };
      });
    $("skills")
      .querySelectorAll<HTMLButtonElement>("[data-buy]")
      .forEach((b) => {
        b.onclick = () => {
          this.send({ type: "buy", uid: sel!.uid, itemId: b.dataset.buy! });
          this.render();
        };
      });
    $("skills")
      .querySelectorAll<HTMLButtonElement>("[data-sell]")
      .forEach((b) => {
        b.onclick = () => {
          this.send({ type: "sell", uid: sel!.uid, index: Number(b.dataset.sell) });
          this.render();
        };
      });
    $("msg").textContent = this.message;
    $<HTMLButtonElement>("end-turn").disabled = !this.myTurn();
    if (!this.myTurn() && !s.winner) {
      $("end-turn").textContent = s.activeTeam === viewer ? "ตาเพื่อนร่วมทีม..." : `ตาฝั่ง ${s.activeTeam}...`;
    }
    this.tickTimer();

    $("log").innerHTML = s.log
      .slice(-8)
      .map((l) => `<div>${withIcons(l)}</div>`)
      .join("");
    this.renderMenu();
    if (this.hoverUid) this.showHoverCard(this.hoverUid);
  }

  /** ปุ่มสกิลแบบลัด: S1/S2/Ult ด้านล่างจอ กดทีเดียว = เริ่มเล็ง (เหมือนเลือกจากเมนูรอบตัว) */
  private renderSkillBar(): void {
    const el = $("skillbar");
    const s = this.state();
    const sel = this.selected();
    const show = this.skillBar && this.myTurn() && !!sel && !!sel.pos && isPending(s, sel);
    el.hidden = !show;
    if (!show || !sel) {
      el.innerHTML = "";
      return;
    }
    const kit = KITS[sel.defId];
    const rows = [
      this.attackButtonHtml(sel, "sb-btn"),
      ...(kit?.skills ?? []).map((sk, i) => {
        const why = skillBlocked(s, sel, sk);
        const cd = sel.cooldowns[cdKeyOf(sk)] ?? 0;
        return `<button class="sb-btn ${this.aimingSkill === sk.id ? "aiming" : ""}" data-skill="${sk.id}" ${why ? "disabled" : ""} title="${why ?? sk.desc}">
        <b>${skillLabel(sk, i)}</b> <span class="sb-name">${sk.name}</span>
        ${sk.short ? `<span class="sb-short">${sk.short}</span>` : ""}
        <small>${ico("mana")}${skillMana(sel, sk)}${cd ? ` · ${ico("cooldown")}${cd}` : ""}</small></button>`;
      }),
    ];
    if (sel.defId === "godGenerator") {
      const n = plantTiles(s, sel).length;
      rows.push(`<button class="sb-btn" data-plant ${n ? "" : "disabled"}>${ico("seed")} <span class="sb-name">วางเมล็ด</span>
        <small>เหลือ ${sel.stacks.seeds ?? 0}${n ? "" : " · ต้องเดินก่อน"}</small></button>`);
    }
    el.innerHTML = rows.join("");
    el.querySelectorAll<HTMLButtonElement>("[data-skill]").forEach((b) => {
      b.onclick = this.guard(() => this.onSkill(b.dataset.skill!));
      b.onmouseenter = () => {
        this.hoverSkill = b.dataset.skill!;
        this.renderBoard();
      };
      b.onmouseleave = () => {
        this.hoverSkill = null;
        this.renderBoard();
      };
    });
    el.querySelector<HTMLButtonElement>("[data-plant]")?.addEventListener(
      "click",
      this.guard(() => {
        this.setMenu(null);
        this.mode = "plant";
        this.render();
      }),
    );
    el.querySelector<HTMLButtonElement>("[data-attack]")?.addEventListener(
      "click",
      this.guard(() => this.onAttackButton()),
    );
  }

  // ---------- เมนูรอบตัว + การ์ดตอนชี้ ----------

  private renderMenu(): void {
    let el = document.getElementById("radial");
    if (!el) {
      el = document.createElement("div");
      el.id = "radial";
      document.body.appendChild(el);
    }
    const s = this.state();
    const sel = this.selected();
    if (!this.menu || !sel?.pos || !this.myTurn()) {
      el.hidden = true;
      return;
    }
    const canSkill = isPending(s, sel);
    if (this.menu === "main") {
      el.className = "radial";
      el.innerHTML = `
        <button class="r-top r-skill" data-m="skills" ${canSkill ? "" : "disabled"}>${ico("skill")}<span>Skill</span></button>
        <button class="r-left r-end" data-m="end">${ico("end")}<span>จบตา</span></button>
        <button class="r-right r-item" data-m="item">${ico("bag")}<span>Item</span></button>
        <button class="r-bottom r-back" data-m="back">${ico("back")}</button>`;
    } else {
      el.className = "radial list";
      const kit = KITS[sel.defId];
      const rows = [
        this.attackButtonHtml(sel, "r-row"),
        ...(kit?.skills ?? []).map((sk, i) => {
          const why = skillBlocked(s, sel, sk);
          const cd = sel.cooldowns[cdKeyOf(sk)] ?? 0;
          return `<button class="r-row" data-skill="${sk.id}" ${why ? "disabled" : ""} title="${why ?? sk.desc}">
          <b>${skillLabel(sk, i)}</b> ${sk.name}
          ${sk.short ? `<span class="r-short">${sk.short}</span>` : ""}
          <small>${ico("mana")}${skillMana(sel, sk)}${cd ? ` · ${ico("cooldown")}${cd}` : ""}${why ? ` · ${why}` : ""}</small></button>`;
        }),
      ];
      if (sel.defId === "godGenerator") {
        const n = plantTiles(s, sel).length;
        rows.push(
          `<button class="r-row" data-m="plant" ${n ? "" : "disabled"}>${ico("seed")} วางเมล็ด <small>เหลือ ${sel.stacks.seeds ?? 0}${n ? "" : " · ต้องเดินก่อน"}</small></button>`,
        );
      }
      el.innerHTML = `<div class="r-head">${ico("mana")} มานา ${sel.mana}</div>${rows.join("")}<button class="r-row r-back" data-m="back">${ico("back")} กลับ</button>`;
    }
    el.hidden = false;
    el.querySelectorAll<HTMLButtonElement>("[data-m]").forEach((b) => {
      b.onclick = this.guard(() => {
        const m = b.dataset.m;
        if (m === "skills") {
          this.setMenu("skills");
          this.render();
        } else if (m === "item") {
          this.setMenu(null);
          this.shopOpen = true;
          $("drawer").hidden = false;
          $("btn-info").classList.add("on");
          this.render();
        } else if (m === "end") this.endTurn();
        else if (m === "plant") {
          this.setMenu(null);
          this.mode = "plant";
          this.render();
        } else this.back();
      });
    });
    el.querySelectorAll<HTMLButtonElement>("[data-skill]").forEach((b) => {
      b.onclick = this.guard(() => this.onSkill(b.dataset.skill!));
      b.onmouseenter = () => {
        this.hoverSkill = b.dataset.skill!;
        this.renderBoard();
      };
      b.onmouseleave = () => {
        this.hoverSkill = null;
        this.renderBoard();
      };
    });
    el.querySelector<HTMLButtonElement>("[data-attack]")?.addEventListener(
      "click",
      this.guard(() => this.onAttackButton()),
    );
    this.placeMenu();
  }

  private placeMenu(): void {
    const el = document.getElementById("radial");
    const sel = this.selected();
    if (!el || !this.menu || !sel?.pos) return;
    const p = this.view().screenOf(sel.pos);
    if (!p) {
      el.style.visibility = "hidden";
      return;
    }
    el.style.visibility = "visible";
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    // รายการสกิล: ถ้าล้นขอบจอบน → ย้ายไปใต้ตัว · ล้นซ้าย/ขวา → เลื่อนเข้ามา
    if (el.classList.contains("list")) {
      el.classList.remove("below");
      let r = el.getBoundingClientRect();
      if (r.top < 8) {
        el.classList.add("below");
        r = el.getBoundingClientRect();
      }
      const shift = r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0;
      if (shift) el.style.left = `${p.x + shift}px`;
    }
  }

  /** การ์ดสถานะตอนชี้เมาส์ที่ตัวละคร/มอน */
  private showHoverCard(uid: string | null, x?: number, y?: number): void {
    let el = document.getElementById("hovercard");
    if (!el) {
      el = document.createElement("div");
      el.id = "hovercard";
      document.body.appendChild(el);
    }
    const u = this.unit(uid);
    if (!u || !u.pos || this.menu) {
      this.hoverUid = null;
      el.hidden = true;
      return;
    }
    if (uid !== this.hoverUid || x === undefined) {
      const def = CHARACTERS[u.defId];
      const st = stats(u);
      const mine = u.team === this.viewer();
      const pct = Math.max(0, (u.hp / u.maxHp) * 100);
      const team = u.team === "N" ? "มอนสเตอร์" : mine ? "ทีมเรา" : "ศัตรู";
      el.innerHTML = `
        <div class="hc-head">${def.art ? `<img src="${def.art}" alt="">` : ""}<div><b>${def.name}</b><small class="hc-team hc-${mine ? "me" : u.team === "N" ? "n" : "foe"}">${team}</small></div></div>
        <div class="hc-hp"><i style="width:${pct}%"></i></div><small>HP ${u.hp}/${u.maxHp}${shieldOf(u) ? ` · <b class="shield-num">${ico("shield")} โล่ ${shieldOf(u)}</b>` : ""}${def.monster ? ` · ${ico("gold")} ${def.monster.gold}` : ""}</small>
        <div class="stats"><span>ATK ${st.atk}</span><span>DEF ${st.def}</span><span>SPD ${st.spd}</span><span>ระยะ ${st.range}</span>${def.monster ? "" : `<span>มานา ${mine ? u.mana : "?"}</span>`}</div>
        ${this.stackChips(u) ? `<div class="hc-status">${this.stackChips(u)}</div>` : ""}
        ${u.statuses.length ? `<div class="hc-status">${this.statusChips(u)}</div>` : `<small class="muted">ไม่มีบัฟ/ดีบัฟ</small>`}
        ${u.items.length ? `<div class="hc-items">${u.items.map((id) => `<span title="${ITEMS[id].name}">${ico(ITEMS[id].icon)}</span>`).join("")}</div>` : ""}`;
    }
    this.hoverUid = uid;
    if (x !== undefined && y !== undefined) {
      const w = 240;
      el.style.left = `${Math.min(x + 18, window.innerWidth - w - 8)}px`;
      el.style.top = `${Math.min(y + 18, window.innerHeight - el.offsetHeight - 8)}px`;
    }
    el.hidden = false;
  }

  /** นับถอยหลังเวลาตา (อัปเดตทุกวินาทีโดยไม่ต้องวาดใหม่ทั้งจอ) */
  private tickTimer(): void {
    const el = document.getElementById("turn-timer");
    if (!el) return;
    const until = this.transport.deadline();
    if (until === null) {
      el.textContent = "";
      return;
    }
    const sec = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    el.innerHTML = `${ico("cooldown")} ${sec} วิ`;
    el.classList.toggle("low", sec <= 10);
  }

  /** เงินของตัวที่กำลังเล่น/เลือกอยู่ (v0.3: เงินแยกรายตัว) */
  private walletOf(viewer: TeamId): string {
    const u = [this.actingUnit(), this.selected()].find((x) => x && x.team === viewer);
    return u ? `<span class="t-wallet"> · ${ico("gold")} ${this.nameOf(u)} ${u.gold}</span>` : "";
  }

  private hpRow(u: Unit, active: boolean): string {
    const def = CHARACTERS[u.defId];
    const pct = Math.max(0, (u.hp / u.maxHp) * 100);
    const s = this.state();
    const mark = s.activeUid === u.uid ? ico("play") + " " : s.acted.includes(u.uid) ? ico("check") + " " : "";
    const mate =
      this.transport.hasTeammate() && u.team === this.viewer() && !this.transport.controls(u.uid)
        ? `<small class="muted">(เพื่อน)</small> `
        : "";
    const status =
      mark +
      mate +
      (u.pos
        ? `${u.hp}/${u.maxHp}${shieldOf(u) ? ` <b class="shield-num">${ico("shield")}+${shieldOf(u)}</b>` : ""}`
        : u.awaitingDeploy
          ? `${ico("pin")} รอเลือกช่องเกิด`
          : `ตาย · เกิดใน ${u.respawnIn}`);
    return `
      <div class="hp-row ${active ? "active" : ""} ${u.pos ? "" : "dead"} ${s.acted.includes(u.uid) ? "done" : ""}" data-uid="${u.uid}" title="${s.acted.includes(u.uid) ? "เล่นไปแล้วในรอบนี้" : ""}">
        <div class="avatar" style="background:${def.color}">${def.art ? `<img src="${def.art}" alt="">` : def.name.slice(0, 2)}</div>
        <div class="hp-info">
          <div class="hp-name"><span class="hp-who">${def.name}</span> <small>${status}</small>${u.team === this.viewer() ? ` <small class="hp-gold">${ico("gold")} ${u.gold}</small>` : ""}</div>
          <div class="hp-bar"><div style="width:${pct}%"></div>${shieldOf(u) ? `<i class="shield-bar" style="width:${Math.min(100, (shieldOf(u) / u.maxHp) * 100)}%"></i>` : ""}</div>
        </div>
      </div>`;
  }

  private unitStats(u: Unit): string {
    const st = stats(u);
    const mana = u.team === this.viewer() ? u.mana : "?"; // มานาซ่อนจากคู่แข่ง
    const extra = this.stackChips(u);
    return `
      <h4>${this.nameOf(u)} <small>${CHARACTERS[u.defId].roles.join(", ")}</small></h4>
      <div class="stats">
        <span>ATK ${st.atk}${hasStatus(u, "mesuFrenzy") ? ` <b class="buffed" title="อสุราเขมือบเทพ">(ตีปกติ ${st.atk * 2})</b>` : ""}</span><span>DEF ${st.def}</span><span>SPD ${st.spd}</span>
        <span>ระยะ ${st.range}</span><span>มานา ${mana}</span>
      </div>
      ${extra ? `<div class="hc-status">${extra}</div>` : ""}
      <div class="items"><span>ไอเทม</span>${Array.from({ length: MAX_ITEM_SLOTS }, (_, i) => {
        const it = u.items[i] ? ITEMS[u.items[i]] : undefined;
        return it ? `<i class="full" title="${it.name}: ${it.desc}">${ico(it.icon)}</i>` : "<i></i>";
      }).join("")}</div>`;
  }

  private inspectCard(): string {
    const u = this.unit(this.inspectUid);
    if (!u || u.team === this.viewer()) return "";
    const def = CHARACTERS[u.defId];
    const st = stats(u);
    const kit = KITS[u.defId];
    return `
      <div class="inspect">
        <b>${def.name}</b> ${def.monster ? `<small>${ico("gold")} ${def.monster.gold}</small>` : ""}
        <div class="stats"><span>ATK ${st.atk}</span><span>DEF ${st.def}</span><span>SPD ${st.spd}</span><span>ระยะ ${st.range}</span>${def.monster ? "" : "<span>มานา ?</span>"}</div>
        ${u.statuses.length ? `<div>${u.statuses.map((x) => `<span class="status">${statusText(x)}</span>`).join("")}</div>` : ""}
        ${kit ? `<small>P: ${kit.passive.name} · ${kit.skills.map((x) => x.name).join(" / ")}</small>` : ""}
      </div>`;
  }

  /** หน้าร้านค้า (แทนที่รายการสกิลตอนเปิด Shop) */
  private shopPanel(u: Unit): string {
    const s = this.state();
    const why = shopBlocked(s, u);
    const gold = u.gold;
    const group = (lv: 1 | 2 | 3) =>
      Object.values(ITEMS)
        .filter((it) => it.lv === lv)
        .map((it) => {
          const plan = buyPlan(u, it.id);
          const full = plan.slotsAfter > MAX_ITEM_SLOTS;
          const short = gold < plan.cost;
          const reason = why ?? (full ? "ช่องไอเทมเต็ม" : short ? `เงินไม่พอ (ขาดอีก ${plan.cost - gold})` : "");
          // เหตุผลสั้น ๆ ใต้ราคา (ถ้าห้ามซื้อทั้งร้าน เช่น ไม่ใช่ตาเรา บอกไว้ด้านบนแล้ว ไม่ต้องซ้ำทุกแถว)
          const tag = why
            ? ""
            : full
              ? "ช่องเต็ม"
              : short
                ? `ขาด ${plan.cost - gold}`
                : plan.used.length
                  ? "ใช้ของที่มี"
                  : "";
          const recipe = it.recipe.length
            ? `<small class="si-recipe">ประกอบจาก: ${it.recipe.map((r) => ITEMS[r].name).join(" + ")}</small>`
            : "";
          return `<button class="shop-item ${reason ? "no" : "ok"}" data-buy="${it.id}" ${reason ? "disabled" : ""} title="${reason}">
        <span class="icon">${ico(it.icon)}</span>
        <span class="si-body"><b>${it.name}</b><small class="si-desc">${it.desc}</small>${recipe}</span>
        <span class="si-price ${short && !why ? "short" : ""}"><span>${ico("gold")} ${plan.cost}</span>${tag ? `<em>${tag}</em>` : ""}</span>
      </button>`;
        })
        .join("");
    const slots = Array.from({ length: MAX_ITEM_SLOTS }, (_, i) => {
      const id = u.items[i];
      if (!id) return `<span class="slot empty" title="ช่องว่าง"></span>`;
      const it = ITEMS[id];
      return `<button class="slot" data-sell="${i}" ${why ? "disabled" : ""} title="${it.name}: ${it.desc} · กดเพื่อขาย">
        ${ico(it.icon)}<small>ขาย +${Math.floor(it.price * 0.5)}</small></button>`;
    }).join("");
    return `
      <div class="shop">
        <div class="shop-head"><span class="sh-title">${ico("shop")} ร้านค้า · ${this.nameOf(u)}</span><span class="sh-gold">${ico("gold")} ${gold}</span></div>
        ${why ? `<p class="msg-inline">${why}</p>` : ""}
        <div class="shop-slots"><span class="sh-label">ช่องไอเทม ${u.items.length}/${MAX_ITEM_SLOTS}</span>${slots}</div>
        <h5>Lv 1 · พื้นฐาน</h5>${group(1)}
        <h5>Lv 2 · ประกอบจาก Lv 1</h5>${group(2)}
        <h5>Lv 3 · ประกอบจาก Lv 2</h5>${group(3)}
      </div>`;
  }

  /** patch v0.3 "ดู stack ตัวเอง": stack ของ passive โชว์ตลอด (เป็น 0 ก็โชว์) */
  private stackChips(u: Unit): string {
    const chip = (label: string, n: number, max: number) =>
      `<span class="status stack">${label} <b>${n}/${max}</b> stack</span>`;
    if (u.defId === "bluescape") return chip("aura farming", u.stacks.aura ?? 0, 10);
    if (u.defId === "elisha") {
      // เกล็ดหิมะแต่ละวง: กี่ชั้น เหลือกี่เทิร์นก่อนหาย (ร่ายซ้ำ = นับใหม่)
      return this.state()
        .zones.filter((z) => z.kind === "snow" && z.ownerUid === u.uid)
        .map(
          (z) =>
            `<span class="status stack${z.turnsLeft <= 2 ? " low" : ""}">${ico("snow")} เกล็ดหิมะ ${z.layers ?? 1}/8 ชั้น · เหลือ <b>${z.turnsLeft}</b> เทิร์น</span>`,
        )
        .join("");
    }
    if (u.defId === "titanKay") return chip("warmonger", u.stacks.war ?? 0, MAX_WAR);
    return "";
  }

  /** ป้ายสถานะ: ตัวเลขในวงเล็บ = เหลืออีกกี่เทิร์น · god of gold รวมเป็นชั้น */
  private statusChips(u: Unit): string {
    const turns = (t: number) => (t >= 99 ? "" : ` · เหลือ ${t} เทิร์น`);
    const gold = u.statuses.filter((x) => x.kind === "goldStack");
    const chips = u.statuses
      .filter((x) => x.kind !== "goldStack")
      .map(
        (st) =>
          `<span class="status">${st.source === "mesu.passive" ? `${ico("curse")} กลายเป็นหิน (stun)` : statusText(st)}${this.statusValue(st)}${turns(st.turns)}</span>`,
      );
    if (gold.length) {
      chips.unshift(
        `<span class="status">${ico("goldStack")} god of gold ${gold.length} ชั้น (atk/def/spd +${gold.length})${turns(Math.max(...gold.map((g) => g.turns)))}</span>`,
      );
    }
    return chips.join("");
  }

  private statusValue(st: Status): string {
    if (st.value === undefined || st.kind === "tripleNext") return "";
    return st.kind === "slow" ? ` ${Math.round(st.value * 100)}%` : ` ${st.value}`;
  }

  private skillList(u: Unit): string {
    const s = this.state();
    const kit = KITS[u.defId];
    if (!kit) return "";
    return `
      <div class="passive" title="${kit.passive.desc}">Passive: <b>${kit.passive.name}</b><br><small>${kit.passive.desc}</small></div>
      ${kit.skills
        .map((sk, i) => {
          const why = skillBlocked(s, u, sk);
          const cd = u.cooldowns[cdKeyOf(sk)] ?? 0;
          return `<button data-skill="${sk.id}" class="skill ${this.aimingSkill === sk.id ? "aiming" : ""}"
            ${why ? "disabled" : ""} title="${why ?? sk.desc}">
          <b>${({ S1: "Skill 1", S2: "Skill 2", Ult: "Ult" } as Record<string, string>)[skillLabel(sk, i)] ?? "เพิ่มเติม"} · ${sk.name}</b>
          <small>${sk.desc}</small>
          <small class="meta">มานา ${skillMana(u, sk)} · cd ${sk.cooldown}${cd ? ` · ${ico("cooldown")} ${cd}` : ""}${sk.actions === 0 ? " · ไม่ใช้ act" : ""}${why ? ` · ${why}` : ""}</small>
        </button>`;
        })
        .join("")}`;
  }
}
