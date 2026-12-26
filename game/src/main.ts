import "./style.css";
import "./ui-pixel.css";
import "./ui-phone.css";
// ฟอนต์ไทย Mitr (ทรงมน เข้ากับเกมการ์ตูน) ฝังมากับเกม · โหลดเฉพาะตัวอักษรที่ใช้ (ไทย/อังกฤษ)
import "@fontsource/mitr/400.css";
import "@fontsource/mitr/500.css";
import "@fontsource/mitr/600.css";
import { LocalTransport, NetworkTransport } from "./transport/Transport";
import { App } from "./ui/App";
import { ico } from "./ui/icons";
import { PickScreen } from "./ui/PickScreen";
import { renderChooseSide, renderFatal, renderHome, renderWaiting } from "./ui/Lobby";
import { OnlineClient, clearSession, savedSession } from "./net/OnlineClient";
import { SEATS, type ClientMsg, type RoomInfo, type SeatId } from "./net/protocol";
import type { TeamId } from "./core/types";

// ธีม UI พิกเซล (ค่าเริ่มต้น) · /?ui=classic หรือ /?ui=pixel = สลับแล้วจำไว้ในเครื่อง
{
  const ui = new URLSearchParams(location.search).get("ui");
  if (ui === "classic" || ui === "pixel") localStorage.setItem("js-ui", ui);
  document.body.classList.toggle("ui-pixel", localStorage.getItem("js-ui") !== "classic");
}

const pickRoot = document.getElementById("pick")!;
const gameRoot = document.getElementById("game")!;

function showGame(show: boolean): void {
  pickRoot.hidden = show;
  gameRoot.hidden = !show;
}

// ---------- เล่นจอเดียว ----------

function playLocal(vsBot = false): void {
  let started = false;
  const pick = new PickScreen(pickRoot, (teams) => {
    if (started) return; // กันกดเริ่มเกมซ้ำแล้วได้ 2 เกมซ้อน
    started = true;
    showGame(true);
    new App(new LocalTransport(teams, vsBot ? "B" : undefined));
  });
  if (vsBot) {
    pick.vsBot = true;
    pick.refresh();
  }
}

// ---------- เล่นออนไลน์ ----------

function playOnline(first: ClientMsg | null): void {
  const client = new OnlineClient();
  if (first) client.send(first);

  let team: TeamId | null = null;
  let seat: SeatId | null = null;
  let room: RoomInfo | null = null;
  let app: App | null = null;
  /** หน้าเลือกตัวที่เปิดอยู่ (กันสร้างซ้ำตอนได้ข้อมูลห้องใหม่ระหว่างเลือก) */
  let picking = false;
  let pickScreen: PickScreen | null = null;
  /** 2v2: ห้องที่กำลังเลือกฝั่งอยู่ (ยังไม่ได้นั่ง) */
  let choosing: RoomInfo | null = null;
  let fatal = false;
  /** เริ่มเกมใหม่หลังกดเล่นอีกตา → ล้างการเลือก/กล้องของเกมก่อน */
  let newGame = false;

  const leave = () => {
    client.leave();
    client.close();
    location.href = location.pathname;
  };

  const notice = (): string => {
    if (!room || !team || !seat) return "";
    const others = SEATS[room.mode].filter((x) => x !== seat);
    const label = (x: SeatId) => (room!.mode === "2v2" ? `ผู้เล่น ${x}` : `ฝั่ง ${x}`);
    const parts = [
      `<small class="muted">ห้อง ${room.code} · คุณคือ${room.mode === "2v2" ? `ผู้เล่น ${seat} (ฝั่ง ${team})` : `ฝั่ง ${team}`}</small>`,
    ];
    const gone = others.filter((x) => !room!.players[x]?.connected);
    if (client.status !== "online") parts.push(`<span class="warn">${ico("offline")} เน็ตหลุด กำลังต่อใหม่...</span>`);
    else if (gone.length)
      parts.push(`<span class="warn">${ico("offline")} ${gone.map(label).join(", ")} หลุด รอกลับเข้ามา</span>`);
    const s = app && client.status === "online" ? (app as App).currentWinner() : null;
    if (s) {
      parts.push(
        room.players[seat]?.rematch
          ? `<small>รอคนอื่นกดเล่นอีกตา...</small>`
          : `<button data-rematch class="primary">เล่นอีกตา</button>`,
      );
      parts.push(`<button data-leave>ออก</button>`);
    }
    return " " + parts.join(" ");
  };

  /** 2v2: ตัวที่เพื่อนร่วมทีมเลือกแล้ว (เลือกซ้ำไม่ได้) */
  const mateTaken = (): string[] => {
    if (!room || !seat || room.mode !== "2v2") return [];
    return SEATS["2v2"].filter((x) => x !== seat && x[0] === seat![0]).flatMap((x) => room!.players[x]?.picks ?? []);
  };

  const update = () => {
    if (fatal) return;
    if (!room || !team || !seat) {
      showGame(false);
      return renderWaiting(
        pickRoot,
        null,
        null,
        client.status === "offline" ? "ต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่..." : "กำลังเข้าห้อง...",
        leave,
      );
    }
    const me = room.players[seat];
    if (room.phase === "play" && app) {
      picking = false;
      showGame(true);
      return app.setNotice(notice());
    }
    showGame(false);
    if (room.phase === "waiting") return renderWaiting(pickRoot, room, seat, "รอเพื่อน… ส่งรหัสหรือลิงก์ไปให้", leave);
    if (room.phase === "pick" && !me?.picked) {
      if (picking) {
        pickScreen?.setTaken(mateTaken());
        return;
      }
      picking = true;
      const myTeam = team;
      pickScreen = new PickScreen(pickRoot, (teams) => client.send({ t: "pick", defIds: teams[myTeam] }), {
        team: myTeam,
        size: room.size,
        onBack: leave,
        ...(room.mode === "2v2" ? { min: 1, unique: true, label: `ผู้เล่น ${seat}` } : {}),
      });
      pickScreen.setTaken(mateTaken());
      return;
    }
    picking = false;
    renderWaiting(pickRoot, room, seat, room.phase === "pick" ? "รอเพื่อนเลือกตัว..." : "กำลังเริ่มเกม...", leave);
  };

  client.on((msg) => {
    switch (msg.t) {
      case "choose":
        choosing = msg.room;
        return renderChooseSide(
          pickRoot,
          msg.room,
          (t) => client.send({ t: "join", code: msg.room.code, team: t }),
          leave,
        );
      case "session":
        choosing = null;
        team = msg.team;
        seat = msg.seat;
        history.replaceState(null, "", `${location.pathname}?room=${msg.code}`);
        break;
      case "room":
        if (room?.phase === "play" && msg.room.phase === "pick") newGame = true;
        room = msg.room;
        break;
      case "state":
        if (!app) app = new App(new NetworkTransport(client, team!, msg.state, msg, room?.mode === "2v2"));
        else if (newGame) {
          newGame = false;
          queueMicrotask(() => app!.resetView());
        }
        break;
      case "error":
        if (msg.fatal) {
          fatal = true;
          client.close();
          showGame(false);
          history.replaceState(null, "", location.pathname);
          return renderFatal(pickRoot, msg.reason);
        }
        if (choosing && !room) {
          // 2v2: ฝั่งที่เลือกเต็มแล้ว → ให้เลือกใหม่
          const c = choosing;
          return renderChooseSide(
            pickRoot,
            c,
            (t) => client.send({ t: "join", code: c.code, team: t }),
            leave,
            msg.reason,
          );
        }
        if (!app || room?.phase !== "play") {
          // error ก่อนเข้าห้อง (เช่น รหัสผิด) → กลับหน้าแรกพร้อมข้อความ
          if (!room) {
            client.close();
            clearSession();
            return home(msg.reason);
          }
          picking = false;
        }
        break;
    }
    // รอให้ NetworkTransport รับ state ใหม่ก่อน (listener ของมันทำงานต่อจากอันนี้) แล้วค่อยวาดหัวจอ
    queueMicrotask(update);
  });
  client.onStatus(() => update());

  // ปุ่มบนหัวจอเกม (เล่นอีกตา / ออก)
  document.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (el.closest("[data-rematch]")) client.send({ t: "rematch" });
    if (el.closest("[data-leave]")) leave();
  });

  update();
}

// ---------- หน้าแรก ----------

function home(error = ""): void {
  showGame(false);
  renderHome(
    pickRoot,
    {
      onLocal: () => playLocal(),
      onBot: () => playLocal(true),
      onCreate: (size, mode) => playOnline({ t: "create", size, mode }),
      // พิมพ์รหัสห้องเดิมที่เคยอยู่ = กลับที่นั่งเดิม (ไม่ใช่เข้าเป็นคนใหม่)
      onJoin: (code) => (savedSession()?.code === code ? playOnline(null) : playOnline({ t: "join", code })),
      onRejoin: savedSession() ? () => playOnline(null) : undefined,
    },
    error,
    savedSession()?.code,
  );
}

// ทดลองหน้าตากระดานตอนพัฒนา: /?demo → เข้าเกมจอเดียวทันที ลงตัวละครให้แล้ว
// /?demo&zuse → มี zuse บนกระดาน + ฝั่ง A มีพลัง zuse + ป้อม B กันเลนกลางอยู่
async function demo(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const { freeSpawnTiles } = await import("./core/game");
  // ?demo&fx&yellow → ฝั่ง B เป็นเมซู + เยลโลว์สเคป (แทน Titan Kay)
  // ?demo&new → 4 ตัวใหม่: A = Elisia + Ariana · B = Harm chainsaw + Harm ยืดหด
  const transport = params.has("new")
    ? new LocalTransport({ A: ["elisha", "ariana"], B: ["harmChainsaw", "harmStretch"] })
    : new LocalTransport({
        A: ["hiiro", "pangko"],
        B: ["mesu", params.has("blue") ? "bluescape" : params.has("yellow") ? "yellowscape" : "titanKay"],
      }); // &blue = Bluescape
  for (let i = 0; i < 4; i++) {
    const s = transport.getState();
    const u = s.units.find((x) => x.team === s.activeTeam && x.awaitingDeploy && !s.acted.includes(x.uid));
    if (!u) break;
    transport.send({ type: "deploy", uid: u.uid, at: freeSpawnTiles(s, s.activeTeam)[i % 2 ? 2 : 1] });
    transport.send({ type: "endTurn", uid: u.uid });
  }
  if (params.has("zuse")) {
    const s = transport.getState();
    const z = s.units.find((u) => u.defId === "zuse")!;
    z.pos = { ...z.home! };
    s.zuseCharge.A = s.turn + 7;
    s.laneShield.B[1] = s.turn + 3;
  }
  if (params.has("fx")) setupFxDemo(transport);
  showGame(true);
  new App(transport);
}

// /?demo&fx → ทดลองเอฟเฟกต์สกิล: ปังโกะยืนกลางแผนที่ มีศัตรูอยู่ใกล้ ๆ · ปุ่ม "รีเซ็ต" = เติมมานา ล้าง cd ให้กดสกิลซ้ำได้เรื่อย ๆ
function setupFxDemo(transport: LocalTransport): void {
  const place: Record<string, { x: number; y: number }> = {
    pangko: { x: 7, y: 10 },
    hiiro: { x: 6, y: 12 },
    mesu: { x: 7, y: 8 },
    titanKay: { x: 9, y: 9 },
    yellowscape: { x: 9, y: 9 },
    bluescape: { x: 9, y: 9 },
    elisha: { x: 7, y: 11 },
    ariana: { x: 8, y: 11 },
    harmChainsaw: { x: 7, y: 8 },
    harmStretch: { x: 9, y: 8 },
  };
  if (new URLSearchParams(location.search).has("near")) {
    place.titanKay = { x: 8, y: 10 };
    place.harmStretch = { x: 9, y: 10 };
  } // &near = ศัตรูอยู่ติดตัว ลองตีปกติได้เลย
  const reset = () => {
    const s = transport.getState();
    s.activeTeam = new URLSearchParams(location.search).has("teamB") ? "B" : "A"; // &teamB = เริ่มที่ตาฝั่ง B (ลองสกิลเมซู/เยลโลว์สเคป)
    s.activeUid = null;
    s.acted = [];
    for (const u of s.units) {
      if (place[u.defId] && u.team !== "N") {
        u.pos = { ...place[u.defId] };
        u.awaitingDeploy = false;
        u.hp = u.maxHp;
      }
      u.mana = 99;
      u.gold = Math.max(u.gold, 150); // พอซื้อของ Lv1 ได้ จะได้เห็นร้านค้าทั้งแบบซื้อได้/ไม่ได้
      u.cooldowns = {};
      u.actionsUsed = [];
      u.statuses = u.statuses.filter((x) =>
        [
          "stun",
          "rooted",
          "pangkoAromatic",
          "hiiroRapid",
          "mesuMark",
          "mesuFrenzy",
          "tripleNext",
          "regenLost",
          "alcohol",
          "shield",
        ].includes(x.kind),
      );
    }
    transport.devRefresh();
  };
  reset();
  const b = document.createElement("button");
  b.id = "dev-reset";
  b.textContent = "รีเซ็ต (เติมมานา/ล้าง cd)";
  b.onclick = reset;
  document.body.appendChild(b);
}

// รีเฟรชหน้าระหว่างเล่นออนไลน์ → กลับเข้าห้องเดิม
if (import.meta.env.DEV && new URLSearchParams(location.search).has("model")) {
  void import("./ui/ModelPreview").then((m) => m.previewModel(new URLSearchParams(location.search).get("model")!));
} else if (import.meta.env.DEV && new URLSearchParams(location.search).has("demo")) void demo();
else if (savedSession()) playOnline(null);
else home();
