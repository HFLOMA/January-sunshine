// ทดสอบเซิร์ฟเวอร์ออนไลน์แบบเล่นจริง: เปิดเซิร์ฟเวอร์ แล้วให้ผู้เล่นปลอม 2-3 คนต่อเข้ามา
// รัน: npm run test:online
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { freeSpawnTiles, reachableTiles } from "../src/core/game";
import type { ClientMsg, ServerMsg } from "../src/net/protocol";

const PORT = 8799;
let URL_WS = `ws://localhost:${PORT}/ws`;
let failed = 0;

function check(ok: unknown, label: string): void {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
}

class Bot {
  ws!: WebSocket;
  inbox: ServerMsg[] = [];
  private waiters: { pred: (m: ServerMsg) => boolean; res: (m: ServerMsg) => void }[] = [];

  async open(): Promise<this> {
    this.ws = new WebSocket(URL_WS);
    this.ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      const w = this.waiters.findIndex((x) => x.pred(m));
      if (w >= 0) this.waiters.splice(w, 1)[0].res(m);
      else this.inbox.push(m);
    });
    await new Promise((r) => this.ws.once("open", r));
    return this;
  }

  send(m: ClientMsg): void {
    this.ws.send(JSON.stringify(m));
  }

  /** รอข้อความที่ตรงเงื่อนไข (ดูในกล่องที่ค้างก่อน) */
  wait<T extends ServerMsg["t"]>(
    t: T,
    pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true,
    ms = 3000,
  ): Promise<Extract<ServerMsg, { t: T }>> {
    const match = (m: ServerMsg) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>);
    const i = this.inbox.findIndex(match);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0] as Extract<ServerMsg, { t: T }>);
    return new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error(`รอ ${t} ไม่มา`)), ms);
      this.waiters.push({
        pred: match,
        res: (m) => {
          clearTimeout(timer);
          res(m as Extract<ServerMsg, { t: T }>);
        },
      });
    });
  }

  clear(): void {
    this.inbox = [];
  }
}

async function main(): Promise<void> {
  const server = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./index.ts", import.meta.url))], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((res) =>
    server.stdout!.on("data", (d) => {
      if (String(d).includes("server")) res();
    }),
  );

  try {
    const a = await new Bot().open();
    a.send({ t: "create", size: 2 });
    const sa = await a.wait("session");
    check(sa.team === "A" && /^[A-Z2-9]{4}$/.test(sa.code), `สร้างห้องได้รหัส ${sa.code} เป็นฝั่ง A`);

    const lost = await new Bot().open();
    lost.send({ t: "join", code: "ZZZZ" });
    check((await lost.wait("error")).reason === "ไม่พบห้องนี้", "รหัสห้องผิด → ไม่พบห้อง");

    const b = await new Bot().open();
    b.send({ t: "join", code: sa.code.toLowerCase() });
    const sb = await b.wait("session");
    check(sb.team === "B", "เพื่อนเข้าห้องได้ (พิมพ์ตัวเล็กก็ได้) เป็นฝั่ง B");
    check(
      (await a.wait("room", (m) => m.room.phase === "pick")).room.players.B!.joined,
      "ฝั่ง A เห็นว่าเพื่อนเข้าแล้ว → เข้าหน้าเลือกตัว",
    );

    lost.send({ t: "join", code: sa.code });
    check((await lost.wait("error")).reason === "ห้องเต็มแล้ว", "คนที่ 3 เข้าไม่ได้ (ห้องเต็ม)");

    b.send({ t: "pick", defIds: ["hiiro"] });
    check((await b.wait("error")).reason.includes("2 ตัว"), "เลือกไม่ครบ → ไม่รับ");
    b.send({ t: "pick", defIds: ["hiiro", "monsterMid"] });
    check(!!(await b.wait("error")), "เลือกมอนสเตอร์ป่ามาเล่น → ไม่รับ");

    a.send({ t: "pick", defIds: ["hiiro", "pangko"] });
    const afterA = await b.wait("room", (m) => m.room.players.A!.picked);
    check(afterA.room.phase === "pick", "A เลือกแล้ว B ยังเห็นแค่ว่าเลือกเสร็จ (ไม่เห็นว่าตัวไหน)");
    b.send({ t: "pick", defIds: ["mesu", "mesu"] });
    check((await b.wait("error")).reason.includes("ซ้ำ"), "ทีมเดียวกันเลือกตัวซ้ำ → ไม่รับ");
    b.send({ t: "pick", defIds: ["mesu", "hiiro"] }); // ซ้ำกับอีกทีมได้

    const stA = await a.wait("state");
    const stB = await b.wait("state");
    check(stA.state.units.filter((u) => u.team !== "N").length === 4, "เริ่มเกม: มีตัวละคร 4 ตัว");
    check(
      stB.state.units.filter((u) => u.team === "A").every((u) => u.mana === -1),
      "B มองไม่เห็นมานาของ A",
    );
    check(
      stB.state.units.filter((u) => u.team === "B").every((u) => u.mana >= 0),
      "B เห็นมานาของตัวเอง",
    );
    check(stA.state.rng === 0 && stB.state.rng === 0, "ไม่ส่งค่าสุ่มให้เครื่องผู้เล่น");

    b.send({ t: "cmd", cmd: { type: "endTurn" } });
    check((await b.wait("error")).reason === "ยังไม่ถึงตาของคุณ", "B กดจบตาตอนตา A → ไม่รับ");

    const bUnit = stA.state.units.find((u) => u.team === "B")!;
    a.send({ t: "cmd", cmd: { type: "deploy", uid: bUnit.uid, at: { x: 0, y: 0 } } });
    check((await a.wait("error")).reason === "สั่งได้เฉพาะตัวละครของตัวเอง", "A สั่งตัวของ B → ไม่รับ");

    const aUnit = stA.state.units.find((u) => u.team === "A")!;
    const tile = freeSpawnTiles(stA.state, "A")[0];
    a.send({ t: "cmd", cmd: { type: "deploy", uid: aUnit.uid, at: tile } });
    const dA = await a.wait("state");
    const dB = await b.wait("state");
    check(
      dA.state.units.find((u) => u.uid === aUnit.uid)?.pos && dB.state.units.find((u) => u.uid === aUnit.uid)?.pos,
      "A ลงกระดาน → ทั้งสองฝั่งเห็นตรงกัน",
    );

    // เน็ตหลุดแล้วกลับเข้าห้องเดิม
    a.ws.close();
    check((await b.wait("room", (m) => !m.room.players.A!.connected)).room.players.A!.joined, "A หลุด → B เห็นว่าอีกฝั่งหลุด");
    const a2 = await new Bot().open();
    a2.send({ t: "rejoin", code: sa.code, token: sa.token });
    check((await a2.wait("session")).team === "A", "A กลับเข้าห้องเดิมด้วย token");
    const back = await a2.wait("state");
    check(back.state.units.find((u) => u.uid === aUnit.uid)?.pos, "กลับมาแล้วเกมยังอยู่ที่เดิม");

    const thief = await new Bot().open();
    thief.send({ t: "rejoin", code: sa.code, token: "nope" });
    check((await thief.wait("error")).fatal, "token ปลอม → เข้าไม่ได้");

    a2.send({ t: "cmd", cmd: { type: "endTurn", uid: aUnit.uid } });
    const e1 = await b.wait("state");
    check(e1.state.activeTeam === "B", "A จบตา → ถึงตา B");

    // บัคตาค้าง: เครื่องที่ตกหล่น state เปลี่ยนตา ต้องรู้ตัวจาก ping แล้วขอ state ใหม่ได้
    b.send({ t: "ping" });
    const pong = await b.wait("pong");
    check(pong.seq === e1.seq, `ping บอกเลข state ล่าสุดของห้อง (${pong.seq})`);
    b.send({ t: "sync" });
    const re = await b.wait("state");
    check(re.seq === e1.seq && re.state.activeTeam === "B", "ขอ sync → ได้ state ล่าสุดที่เป็นตา B");
    lost.send({ t: "ping" });
    check((await lost.wait("pong")).seq === -1, "ping ตอนไม่ได้อยู่ในห้อง → ไม่พัง");

    // ส่งของแปลก ๆ เซิร์ฟเวอร์ต้องไม่ล่ม
    b.ws.send("not json");
    b.send({ t: "cmd", cmd: { type: "hack" } as never });
    check((await b.wait("error")).reason === "คำสั่งไม่ถูกต้อง", "คำสั่งแปลก → ไม่รับ และเซิร์ฟเวอร์ไม่ล่ม");

    b.send({ t: "leave" });
    check((await a2.wait("error")).fatal, "B ออกกลางเกม → A ได้รับแจ้งว่าห้องปิด");

    for (const bot of [a2, b, lost, thief]) bot.ws.close();
  } finally {
    server.kill();
  }

  await twoVsTwo();
  await charm();
  console.log(failed ? `\n❌ ไม่ผ่าน ${failed} ข้อ` : "\n✅ ผ่านทุกข้อ");
  process.exit(failed ? 1 : 0);
}

/** 2v2: 4 คน คุมคนละ 1–2 ตัว ทีมเดียวกันห้ามซ้ำ · หมดเวลาตาแล้วจบตาให้ (เปิดเซิร์ฟเวอร์ใหม่ให้หมดเวลาใน 1 วิ) */
async function twoVsTwo(): Promise<void> {
  const port = 8800;
  URL_WS = `ws://localhost:${port}/ws`;
  const server = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./index.ts", import.meta.url))], {
    env: { ...process.env, PORT: String(port), TURN_SECONDS: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((res) =>
    server.stdout!.on("data", (d) => {
      if (String(d).includes("server")) res();
    }),
  );
  try {
    console.log("\n--- 2v2 ---");
    const a = await new Bot().open();
    a.send({ t: "create", size: 0, mode: "2v2" });
    const sa = await a.wait("session");
    const join = async (team: "A" | "B") => {
      const x = await new Bot().open();
      x.send({ t: "join", code: sa.code, team });
      return [x, await x.wait("session")] as const;
    };
    const asker = await new Bot().open();
    asker.send({ t: "join", code: sa.code });
    check((await asker.wait("choose")).room.mode === "2v2", "เข้าห้อง 2v2 โดยไม่บอกฝั่ง → ให้เลือกฝั่งก่อน");
    const [a2, sa2] = await join("A");
    check(sa2.seat === "A2" && sa2.team === "A", "เลือกฝั่ง A → ได้ที่นั่ง A2");
    asker.send({ t: "join", code: sa.code, team: "A" });
    check((await asker.wait("error")).reason.includes("เต็ม"), "ฝั่ง A ครบ 2 คนแล้ว → เลือกฝั่ง A ไม่ได้");
    const [b, sb] = await join("B");
    const [b2, sb2] = await join("B");
    check(sb.seat === "B" && sb2.seat === "B2", "อีก 2 คนเลือกฝั่ง B → B, B2");
    asker.ws.close();
    check((await a.wait("room", (m) => m.room.phase === "pick")).room.mode === "2v2", "ครบ 4 คน → เข้าหน้าเลือกตัว");

    a.send({ t: "pick", defIds: ["mesu", "pangko"] });
    const seen = await a2.wait("room", (m) => !!m.room.players.A?.picked);
    check(seen.room.players.A?.picks?.join() === "mesu,pangko", "เพื่อนร่วมทีมเห็นตัวที่ A เลือก");
    const other = await b.wait("room", (m) => !!m.room.players.A?.picked);
    check(!other.room.players.A?.picks, "อีกทีมไม่เห็นตัวที่ A เลือก");
    a2.send({ t: "pick", defIds: ["mesu"] });
    check((await a2.wait("error")).reason.includes("ซ้ำ"), "เพื่อนร่วมทีมเลือกตัวซ้ำ → ไม่ได้");
    a2.send({ t: "pick", defIds: ["hiiro", "titanKay", "bluescape"] });
    check((await a2.wait("error")).reason.includes("1–2"), "เลือกเกิน 2 ตัว → ไม่ได้");
    a2.send({ t: "pick", defIds: ["hiiro"] });
    b.send({ t: "pick", defIds: ["mesu"] }); // อีกทีมเลือกซ้ำกับฝั่ง A ได้
    b2.send({ t: "pick", defIds: ["yellowscape", "titanKay"] });
    const st = await a.wait("state");
    check(
      st.state.units.filter((u) => u.team === "A").length === 3 &&
        st.state.units.filter((u) => u.team === "B").length === 3,
      "เริ่มเกม: ฝั่ง A 3 ตัว (2+1) ฝั่ง B 3 ตัว (1+2)",
    );
    check(st.mine.length === 2 && st.mine.every((u) => /mesu|pangko/.test(u)), "A คุมแค่ 2 ตัวที่ตัวเองเลือก");
    check(st.msLeft !== null && st.msLeft > 0, "มีเวลาเหลือของตาส่งมาด้วย");
    const st2 = await a2.wait("state");
    check(st2.mine.length === 1 && st2.mine[0].includes("hiiro"), "A2 คุมแค่ฮิอิโระ");

    const mesu = st.state.units.find((u) => u.uid.includes("mesu") && u.team === "A")!;
    const at = freeSpawnTiles(st.state, "A")[0];
    a2.send({ t: "cmd", cmd: { type: "deploy", uid: mesu.uid, at } });
    check((await a2.wait("error")).reason.includes("เพื่อน"), "A2 สั่งตัวของ A → ไม่ได้");

    const timedOut = await b.wait("state", (m) => m.state.activeTeam === "B", 4000);
    check(
      timedOut.state.log.some((l) => l.includes("หมดเวลา")),
      "ไม่ทำอะไรจนหมดเวลา → จบตาให้อัตโนมัติ ถึงตาฝั่ง B",
    );

    for (const x of [a, b, a2, b2]) x.ws.close();
  } finally {
    server.kill();
  }
}

/** บัค 27/12: Ariana Ult ยึดศัตรูมาแล้วสั่งไม่ได้ (เซิร์ฟเวอร์ยังถือว่าเป็นตัวของเจ้าของเดิม) · เล่นจริงจนมานาครบ 10 */
async function charm(): Promise<void> {
  const port = 8801;
  URL_WS = `ws://localhost:${port}/ws`;
  const server = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./index.ts", import.meta.url))], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((res) =>
    server.stdout!.on("data", (d) => {
      if (String(d).includes("server")) res();
    }),
  );
  try {
    console.log("\n--- Ariana ยึดตัว ---");
    const a = await new Bot().open();
    a.send({ t: "create", size: 1 });
    const code = (await a.wait("session")).code;
    const b = await new Bot().open();
    b.send({ t: "join", code });
    await b.wait("session");
    a.send({ t: "pick", defIds: ["ariana"] });
    b.send({ t: "pick", defIds: ["pangko"] });
    const ariana = "A-ariana-0",
      pangko = "B-pangko-0";
    let sa = await a.wait("state");
    let sb = await b.wait("state");
    const cmd = async (bot: Bot, c: Extract<ClientMsg, { t: "cmd" }>["cmd"]) => {
      bot.send({ t: "cmd", cmd: c });
      sa = await a.wait("state");
      sb = await b.wait("state");
    };
    const at = (uid: string) => sa.state.units.find((u) => u.uid === uid)!;
    const gap = (p: { x: number; y: number }) => Math.abs(p.x - 7) + Math.abs(p.y - 9);
    for (let i = 0; i < 40; i++) {
      const isA = sa.state.activeTeam === "A";
      const [bot, uid] = isA ? ([a, ariana] as const) : ([b, pangko] as const);
      const u = at(uid);
      if (u.awaitingDeploy) {
        const tile = freeSpawnTiles(sa.state, isA ? "A" : "B").sort((p, q) => gap(p) - gap(q))[0];
        await cmd(bot, { type: "deploy", uid, at: tile });
      } else {
        const foe = at(isA ? pangko : ariana).pos;
        const near = foe && Math.abs(foe.x - u.pos!.x) + Math.abs(foe.y - u.pos!.y) <= 4;
        if (isA && near && u.mana >= 10) break;
        const to = reachableTiles(sa.state, u).sort((p, q) => gap(p) - gap(q))[0];
        if (!near && to && gap(to) < gap(u.pos!)) await cmd(bot, { type: "move", uid, to });
      }
      await cmd(bot, { type: "endTurn", uid });
    }
    await cmd(a, { type: "skill", uid: ariana, skillId: "ariana.ult", target: at(pangko).pos! });
    check(at(pangko).team === "A" && sa.mine.includes(pangko), "ใช้ Ult แล้ว ปังโกะอยู่ในรายชื่อตัวที่ A คุม");
    check(!sb.mine.includes(pangko), "B คุมปังโกะไม่ได้ระหว่างโดนยึด");
    await cmd(a, { type: "endTurn", uid: ariana });
    const to = reachableTiles(sa.state, at(pangko))[0];
    await cmd(a, { type: "move", uid: pangko, to });
    check(at(pangko).pos!.x === to.x && at(pangko).pos!.y === to.y, "A สั่งปังโกะเดินได้");
    await cmd(a, { type: "endTurn", uid: pangko });
    for (let i = 0; i < 6 && at(pangko).team === "A"; i++)
      await cmd(a, { type: "endTurn", uid: sa.state.acted.includes(ariana) ? pangko : ariana });
    check(
      at(pangko).team === "B" && sb.mine.includes(pangko) && !sa.mine.includes(pangko),
      "ครบ 2 เทิร์น → กลับไปให้ B คุม",
    );
    for (const x of [a, b]) x.ws.close();
  } finally {
    server.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
