import "./styles.css";
// gideon300-3d main.js —— UI 接線+潛行/信號 HUD+播報(字幕+mp3 人聲)+經文朗讀(曉臻)
// 玩法:WASD 潛行避火把光錐→就位→指針進綠區按 J 吹角/K 破瓶/L 舉火把。
import { GideonGame, DIFFICULTY_PRESETS } from "./game.js";
import { AudioManager } from "./audio.js";
import { loadSettings, saveSettings } from "./storage.js";
import { speakLine, setVoiceEnabled } from "./voice.js";
import { SCRIPTURES } from "./voicePhrases.js";

const $ = (id) => document.getElementById(id);
const ui = {
  canvas: $("gameCanvas"),
  scoreSheet: $("scoreSheet"),
  powerPanel: $("powerPanel"), powerFill: $("powerFill"), powerLabel: $("powerLabel"),
  statusMessage: $("statusMessage"), commentaryBar: $("commentaryBar"), strikeFlash: $("strikeFlash"),
  touchRoll: $("touchRoll"), touchLeft: $("touchLeft"), touchRight: $("touchRight"),
  menuButton: $("menuButton"), audioButton: $("audioButton"), cameraButton: $("cameraButton"),
  matchOverlay: $("matchOverlay"), overlayTitle: $("overlayTitle"), overlayText: $("overlayText"),
  overlayMenuButton: $("overlayMenuButton"), overlayReplayButton: $("overlayReplayButton"),
  homeScreen: $("homeScreen"),
  framesSelect: $("framesSelect"), difficultySelect: $("difficultySelect"), audioSelect: $("audioSelect"),
  startMatchButton: $("startMatchButton"),
};

const settings = loadSettings();
let selectedDifficulty = DIFFICULTY_PRESETS[settings.difficulty] ? settings.difficulty : "easy";
let selectedLegs = [1, 2, 3].includes(settings.frames) ? settings.frames : 2;
let audioEnabled = settings.audioEnabled !== false;

const audio = new AudioManager();
audio.setEnabled(audioEnabled);
setVoiceEnabled(audioEnabled);

const game = new GideonGame({ canvas: ui.canvas });
window.__gideon3d = game; // dev hook

function pushCommentary(sub, tone = "info", say = "") {
  const bar = ui.commentaryBar;
  if (!bar || !sub) return;
  bar.hidden = false;
  bar.dataset.tone = tone;
  bar.textContent = sub;
  bar.style.animation = "none";
  void bar.offsetWidth;
  bar.style.animation = "";
  if (say) speakLine(say);
}
function flash(text, ms = 1200) {
  ui.strikeFlash.hidden = false;
  ui.strikeFlash.textContent = text;
  ui.strikeFlash.style.animation = "none";
  void ui.strikeFlash.offsetWidth;
  ui.strikeFlash.style.animation = "";
  setTimeout(() => { ui.strikeFlash.hidden = true; }, ms);
}

game.onEvent = (event) => {
  switch (event.type) {
    case "match-start":
      pushCommentary("三更之初才換更的時候——起來吧!耶和華已將米甸交在你們手中!(士7:15)", "info", SCRIPTURES[1]); // 開幕經文自動朗讀(曉臻)
      setTimeout(() => speakLine("夜襲行動,現在開始!"), 9000);
      break;
    case "caught":
      audio.buzz();
      flash("被發現了!", 1000);
      pushCommentary("火把照到你了……退回藏身點,貼著岩石走!", "cool", "被發現了,退回藏身點!");
      break;
    case "leg":
      audio.uiTap();
      pushCommentary(`好位置!前進到第 ${event.n} 個紅圈。`, "hot", "好位置,繼續前進!");
      break;
    case "signal-start":
      audio.cheer();
      flash("就位!", 900);
      pushCommentary("到位了!看我行事——指針進綠區,照順序發信號!", "hot", "到位了,看我行事!");
      break;
    case "signal-hit":
      audio.kick(0.8);
      flash(event.label + "!", 900);
      pushCommentary(`${event.label}!三百人一齊行動!`, "hot", event.phrase);
      break;
    case "signal-miss":
      audio.uiTap();
      pushCommentary("還沒齊……等指針進綠區再按!", "cool", "還沒齊,再等指針進綠區。");
      break;
    case "signal-wrong":
      pushCommentary(`現在要按的是「${event.expect}」!`, "cool", "");
      break;
    case "rout":
      audio.horn(); audio.crowdCheer(1);
      flash("耶和華和基甸的刀,喊出來!", 1800);
      pushCommentary("號角齊鳴、火把齊舉——全營亂竄,敵人自相擊殺奔逃!(士7:21-22)", "hot", "耶和華和基甸的刀,喊出來!");
      setTimeout(() => speakLine("全營大亂,敵人逃跑了!"), 2400);
      break;
    case "status":
      pushCommentary(event.text, "info", "");
      break;
    case "match-end":
      try { if (!['localhost','127.0.0.1'].includes(location.hostname)) {   // -done:玩完一局(t=本局秒數,/stats 使用次數與平均停留吃這個)
        var __dt = Math.round((Date.now() - (window.__matchT0 || Date.now())) / 1000);
        navigator.sendBeacon?.('https://hfpc-play-stats.summer09201017.workers.dev/api/ping?g=gideon300-3d-done&t=' + __dt);
      } } catch (_) {}
      audio.cheer(); audio.crowdCheer(1);
      ui.matchOverlay.classList.add("visible");
      ui.overlayTitle.textContent = event.title;
      ui.overlayText.textContent = event.text;
      if (event.caught === 0) speakLine("三百人如同一人。");
      setTimeout(() => speakLine(SCRIPTURES[0]), 2600); // 終幕經文自動朗讀(曉臻)
      break;
    default:
      break;
  }
};

// HUD:潛行=段數/被發現;信號=指針大條+綠區
game.onHud = (s) => {
  ui.statusMessage.textContent = s.message;
  if (s.phase === "signal") {
    ui.powerPanel.hidden = false;
    ui.powerLabel.textContent = `信號:${s.signalLabel}`;
    ui.powerFill.style.transform = `scaleX(${s.meterValue})`;
    const inWin = s.meterValue >= s.windowStart && s.meterValue <= s.windowEnd;
    ui.powerFill.classList.toggle("full", inWin);
  } else {
    ui.powerPanel.hidden = true;
  }
  if (ui.touchRoll) {
    ui.touchRoll.hidden = s.phase !== "signal";
    ui.touchRoll.textContent = s.phase === "signal" ? `🎺 ${s.signalLabel}(J/K/L 或點我)` : "—";
    ui.touchRoll.disabled = s.phase !== "signal";
  }
  const sneak = s.phase === "sneak";
  if (ui.touchLeft) ui.touchLeft.hidden = !sneak;
  if (ui.touchRight) ui.touchRight.hidden = !sneak;
  if (s.phase === "menu") { ui.scoreSheet.hidden = true; return; }
  ui.scoreSheet.hidden = false;
  ui.scoreSheet.innerHTML = `<table><tr><td class="pname">路段</td><td class="total">${s.legIdx}/${s.totalLegs}</td></tr><tr><td class="pname">被發現</td><td class="total">${s.caught} 次</td></tr></table><div class="stones-left">信號 ${s.signalIdx}/3・避開火把光錐</div>`;
};

// ── 鍵盤:WASD/方向鍵 移動;J/K/L 信號;V 視角 ──
const held = { x: 0, z: 0 };
function syncMove() { game.move.x = held.x; game.move.z = held.z; }
window.addEventListener("keydown", (e) => {
  if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
  if (game.phase === "menu" || game.phase === "done") return;
  audio.unlock();
  if (e.code === "KeyA" || e.code === "ArrowLeft") held.x = -1;
  if (e.code === "KeyD" || e.code === "ArrowRight") held.x = 1;
  if (e.code === "KeyW" || e.code === "ArrowUp") held.z = -1;
  if (e.code === "KeyS" || e.code === "ArrowDown") held.z = 1;
  syncMove();
  if (!e.repeat) {
    if (e.code === "Space") game.pressSignal(["horn", "jar", "torch"][game.signalIdx] || "horn"); // 空白鍵=當前該按的信號(手機/簡化)
    if (e.code === "KeyJ") game.pressSignal("horn");
    if (e.code === "KeyK") game.pressSignal("jar");
    if (e.code === "KeyL") game.pressSignal("torch");
    if (e.code === "KeyV") game.cycleCamView();
  }
});
window.addEventListener("keyup", (e) => {
  if (["KeyA", "ArrowLeft"].includes(e.code) && held.x === -1) held.x = 0;
  if (["KeyD", "ArrowRight"].includes(e.code) && held.x === 1) held.x = 0;
  if (["KeyW", "ArrowUp"].includes(e.code) && held.z === -1) held.z = 0;
  if (["KeyS", "ArrowDown"].includes(e.code) && held.z === 1) held.z = 0;
  syncMove();
});

// 拖曳=朝手指方向移動(手機單指流)
let press = null;
ui.canvas.addEventListener("pointerdown", (e) => {
  if (game.phase === "menu" || game.phase === "done") return;
  audio.unlock();
  press = { x: e.clientX, y: e.clientY };
});
window.addEventListener("pointermove", (e) => {
  if (!press || game.phase !== "sneak") return;
  const dx = e.clientX - press.x, dy = e.clientY - press.y;
  const m = Math.hypot(dx, dy);
  if (m > 14) { game.move.x = dx / m; game.move.z = dy / m; }
});
for (const ev of ["pointerup", "pointercancel"]) {
  window.addEventListener(ev, () => { press = null; game.move.x = held.x; game.move.z = held.z; });
}
window.addEventListener("contextmenu", (e) => { if (e.target.closest(".touch-action") || e.target.id === "gameCanvas") e.preventDefault(); });

// 觸控鈕:信號鈕(當前信號)+左右微調
ui.touchRoll.addEventListener("pointerdown", (e) => {
  e.preventDefault(); audio.unlock();
  const key = ["horn", "jar", "torch"][game.signalIdx] || "horn";
  game.pressSignal(key);
});
let holdL = null, holdR = null;
ui.touchLeft.addEventListener("pointerdown", (e) => { e.preventDefault(); audio.unlock(); holdL = setInterval(() => { game.move.x = -1; }, 40); });
ui.touchRight.addEventListener("pointerdown", (e) => { e.preventDefault(); audio.unlock(); holdR = setInterval(() => { game.move.x = 1; }, 40); });
for (const ev of ["pointerup", "pointerleave", "pointercancel"]) {
  ui.touchLeft.addEventListener(ev, () => { clearInterval(holdL); game.move.x = held.x; });
  ui.touchRight.addEventListener(ev, () => { clearInterval(holdR); game.move.x = held.x; });
}

// HUD 鈕
ui.cameraButton.addEventListener("click", () => { audio.uiTap(); game.cycleCamView(); });
ui.menuButton.addEventListener("click", () => {
  audio.uiTap();
  game.phase = "menu";
  ui.homeScreen.classList.add("visible");
  ui.matchOverlay.classList.remove("visible");
  ui.scoreSheet.hidden = true;
  ui.powerPanel.hidden = true;
});
const setAudio = (on) => {
  audioEnabled = on;
  audio.setEnabled(on);
  setVoiceEnabled(on);
  ui.audioButton.textContent = on ? "音效開啟" : "音效靜音";
  persist();
};
ui.audioButton.addEventListener("click", () => setAudio(!audioEnabled));
ui.audioSelect.addEventListener("change", (e) => setAudio(e.target.value === "on"));

function persist() {
  saveSettings({ modeId: "solo", difficulty: selectedDifficulty, frames: selectedLegs, audioEnabled });
}
function syncMenu() {
  ui.difficultySelect.value = selectedDifficulty;
  ui.framesSelect.value = String(selectedLegs);
  ui.audioSelect.value = audioEnabled ? "on" : "off";
}
ui.difficultySelect.addEventListener("change", (e) => { selectedDifficulty = e.target.value; persist(); });
ui.framesSelect.addEventListener("change", (e) => { selectedLegs = Number(e.target.value); persist(); });

ui.startMatchButton.addEventListener("click", () => {
  window.__matchT0 = Date.now();   // -done beacon 用:本局開始時間
  audio.unlock(); audio.uiTap();
  persist();
  game.applyPresentation({ difficulty: selectedDifficulty, frames: selectedLegs });
  ui.homeScreen.classList.remove("visible");
  ui.matchOverlay.classList.remove("visible");
  game.startMatch();
});
ui.overlayReplayButton.addEventListener("click", () => {
  audio.uiTap();
  ui.matchOverlay.classList.remove("visible");
  game.startMatch();
});
ui.overlayMenuButton.addEventListener("click", () => {
  audio.uiTap();
  ui.matchOverlay.classList.remove("visible");
  game.phase = "menu";
  ui.homeScreen.classList.add("visible");
  ui.scoreSheet.hidden = true;
});

const doResize = () => game.resize();
window.addEventListener("resize", doResize);
syncMenu();
doResize();
game.startLoop();


// ── 真實停留 -dwell(07-25 廣佈:開頁到離開單發回報,手機安全;/stats 真實平均+最近一次)──
(function () {
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return;
  var _dwT0 = Date.now(), _dwSent = false;
  function _dwLeave() {
    if (_dwSent) return; _dwSent = true;
    var s = Math.round((Date.now() - _dwT0) / 1000);
    if (s >= 3 && s <= 1800 && navigator.sendBeacon)
      navigator.sendBeacon("https://hfpc-play-stats.summer09201017.workers.dev/api/ping?g=gideon300-3d-dwell&t=" + s);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") _dwLeave(); });
  window.addEventListener("pagehide", _dwLeave);
})();
