import "./style.css";
import { LocalTransport } from "./transport/Transport";
import { App } from "./ui/App";
import { PickScreen } from "./ui/PickScreen";

const pickRoot = document.getElementById("pick")!;
const gameRoot = document.getElementById("game")!;

let started = false;
new PickScreen(pickRoot, (teams) => {
  if (started) return; // กันกดเริ่มเกมซ้ำแล้วได้ 2 เกมซ้อน
  started = true;
  pickRoot.hidden = true;
  gameRoot.hidden = false;
  new App(new LocalTransport(teams));
});
