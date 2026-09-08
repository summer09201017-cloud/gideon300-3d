// 3D 基甸三百勇士(gideon300-3d)——聖經佇列(士7:15-22,cuv 已查驗 2026-07-15)
// 玩法:①夜襲潛行——帶隊避開米甸巡邏兵的火把光錐,走到營旁就位點(被照到=退回檢查點,溫柔規則)
//      ②信號三連——吹角(J)/打破瓶子(K)/舉火把吶喊(L),指針掃到綠區按下=三百人如同一人
//      ③敵營潰逃——「耶和華和基甸的刀!」全營亂竄演出。
// 照 3d-game-kit:判定=畫面(光錐真實照到才算)、量值可調(路線 1/2/3 段)、V 五檔視角、字幕+人聲。
import * as THREE from "three";

export const DIFFICULTY_LABELS = { kids: "幼兒", child: "兒童", easy: "入門", normal: "標準", hard: "職業" };
// guards=巡邏兵數;fov=光錐半角(rad);range=光錐長;speed=巡邏速度;window=信號綠區寬
export const DIFFICULTY_PRESETS = {
  kids:   { guards: 1, fov: 0.30, range: 4.0, speed: 0.9, window: 0.26 },
  child:  { guards: 2, fov: 0.34, range: 5.0, speed: 1.2, window: 0.22 },
  easy:   { guards: 3, fov: 0.38, range: 5.5, speed: 1.5, window: 0.18 },
  normal: { guards: 4, fov: 0.44, range: 6.5, speed: 1.8, window: 0.13 },
  hard:   { guards: 5, fov: 0.50, range: 8.0, speed: 2.2, window: 0.10 },
};
export const GAME_MODES = { solo: { id: "solo", label: "三更之初" } };

const FIELD_HALF_W = 11;   // 場地半寬(x)
const START_Z = 16;        // 起點
const CAMP_Z = -14;        // 米甸營帳篷帶
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);

const SIGNALS = [
  { key: "horn", label: "吹角", phrase: "吹角!一齊吹角!" },
  { key: "jar", label: "打破瓶子", phrase: "打破瓶子!" },
  { key: "torch", label: "舉火把吶喊", phrase: "舉起火把!" },
];

export class GideonGame {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.onEvent = null;
    this.onHud = null;
    this.modeId = "solo";
    this.difficulty = "easy";
    this.totalLegs = 2; // 路線段數(1/2/3)
    this.phase = "menu"; // menu | sneak | signal | rout | done
    this.message = "";
    this.camView = 0;
    this.cameraShake = 0;
    try {
      const saved = Number(localStorage.getItem("gideon300-camview"));
      if ([0, 1, 2, 3, 4].includes(saved)) this.camView = saved;
    } catch { /* ignore */ }
    this.move = { x: 0, z: 0 }; // 玩家輸入向量(main.js 餵)
    // ★選單階段 render 也在跑:狀態必須先有數字,否則 undefined 進 lerp 把鏡頭毒成 NaN(07-15 踩雷)
    this.playerX = 0;
    this.playerZ = START_Z;
    this.caught = 0;
    this.legIdx = 0;
    this.signalIdx = 0;
    this.signalHits = 0;
    this.meterValue = 0;
    this.windowStart = 0.5;
    this.windowEnd = 0.7;
    this.checkpoint = { x: 0, z: START_Z };
    this._caughtT = 0;
    this._setupScene();
    this._buildField();
    this._buildActors();
    this._hudTimer = 0;
  }

  get preset() { return DIFFICULTY_PRESETS[this.difficulty]; }
  emit(type, payload = {}) { if (this.onEvent) this.onEvent({ type, ...payload }); }

  _setupScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b101e); // 三更之初的夜
    this.scene.fog = new THREE.Fog(0x0b101e, 30, 90);
    this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 200);
    this._camPos = new THREE.Vector3(0, 12, START_Z + 10);
    this._camLook = new THREE.Vector3(0, 0, 0);
    this.scene.add(new THREE.AmbientLight(0x9aa6c8, 1.25)); // 07-15 調亮:夜景要看得清
    const moon = new THREE.DirectionalLight(0xc2d0ea, 1.1);
    moon.position.set(-20, 30, 10);
    this.scene.add(moon);
  }

  _buildField() {
    const g = new THREE.Group();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 120),
      new THREE.MeshStandardMaterial({ color: 0x39415a, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    g.add(ground);
    // 米甸營:帳篷帶(z < CAMP_Z)
    this.tents = [];
    const tentMat = new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 0.95 });
    const tentMat2 = new THREE.MeshStandardMaterial({ color: 0x54463a, roughness: 0.95 });
    for (let i = 0; i < 26; i += 1) {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(rand(1.2, 1.9), rand(1.6, 2.3), 6), i % 2 ? tentMat : tentMat2);
      tent.position.set(rand(-24, 24), 0.9, CAMP_Z - rand(2, 22));
      g.add(tent);
      this.tents.push(tent);
    }
    // 營火(遠處點光)
    for (const [x, z] of [[-8, CAMP_Z - 8], [6, CAMP_Z - 14], [16, CAMP_Z - 6], [-18, CAMP_Z - 12]]) {
      const fire = new THREE.PointLight(0xff9a3a, 1.3, 14);
      fire.position.set(x, 1.2, z);
      g.add(fire);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0xffb03a }));
      flame.position.set(x, 0.35, z);
      g.add(flame);
    }
    // 藏身岩石(檢查點)
    this.rocks = [];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x525a6e, roughness: 0.95 });
    for (const [x, z, s] of [[-5, 8, 1.5], [6, 3, 1.7], [-3, -4, 1.6], [7, -8, 1.4], [-8, -1, 1.3]]) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
      rock.position.set(x, s * 0.6, z);
      rock.rotation.set(rand(0, 2), rand(0, 2), 0);
      g.add(rock);
      this.rocks.push(rock);
    }
    this.scene.add(g);
  }

  // 古裝小人(矩形身體鐵則;簡化版,巡邏兵/跟隨者/基甸共用)
  _makeFigure(robeColor, { torch = false, scale = 1 } = {}) {
    const g = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: robeColor, roughness: 0.85 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xe6b183, roughness: 0.7, emissive: 0x5a4632, emissiveIntensity: 0.35 });
    const dark = new THREE.MeshBasicMaterial({ color: 0x25201a });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28), robe); // 矩形身體
    chest.position.y = 1.28;
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.26), robe);
    skirt.position.y = 0.86;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 8), skin);
    neck.position.y = 1.66;
    neck.userData.neck = true;
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 14), skin);
    // 0908 人物頭頸鐵則(skill: figure-head-neck-rules):
    // ★ 這頂頭髮 thetaLength 0.45π = 81°,連直角都不到,只蓋住頭頂;加上 rotation.x=-0.2 往後戴,
    //   後緣也才到 92.5° ⇒ 從後面看,後腦杓往下整片是光的膚色(全艦隊人物體檢紅燈)。
    //   髮色也從 0x2b2119(接近黑)提亮到 0x3a2a1d,不然層次看不出來。
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.88 });
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), hairMat);
    hair.position.y = 0.02;
    hair.rotation.x = -0.2;
    // 後腦片:只包正後方 ±72°,兩側留空 ⇒ 不蓋耳(臉部鐵則「眼耳嘴眉齊」)
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.223, 16, 8, Math.PI * 1.5 - 1.266, 2.532, Math.PI / 2 - 0.06, 0.56),
      hairMat,
    );
    hairBack.position.y = 0.02;
    hairBack.userData.napeGuard = true;
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), white);
    eL.position.set(-0.075, 0.04, 0.175);
    const eR = eL.clone(); eR.position.x = 0.075;
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 6, 10, Math.PI), dark);
    mouth.position.set(0, -0.08, 0.165);
    mouth.rotation.z = Math.PI;
    head.add(skull, hair, hairBack, eL, eR, mouth);
    head.position.y = 1.9;
    const mkLeg = (sx) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.62, 4, 8), new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.9 }));
      leg.position.set(sx, 0.42, 0);
      return leg;
    };
    const mkArm = (sx) => {
      const pivot = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.5, 4, 8), robe);
      arm.position.y = -0.26;
      pivot.add(arm);
      pivot.position.set(sx, 1.52, 0);
      return pivot;
    };
    const legL = mkLeg(-0.12), legR = mkLeg(0.12);
    const armL = mkArm(-0.31), armR = mkArm(0.31);
    g.add(chest, skirt, neck, head, legL, legR, armL, armR);
    if (torch) { // 手持火把(巡邏兵/舉火把時)
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.6, 6), new THREE.MeshStandardMaterial({ color: 0x5a4028 }));
      stick.position.set(0, -0.5, 0.1);
      armR.add(stick);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 6), new THREE.MeshBasicMaterial({ color: 0xffb03a }));
      flame.position.set(0, -0.85, 0.1);
      armR.add(flame);
      armR.rotation.x = -1.2;
      const light = new THREE.PointLight(0xff9a3a, 1.1, 8);
      light.position.set(0, 1.4, 0.6);
      g.add(light);
    }
    g.scale.setScalar(scale);
    g.userData = { armL, armR, legL, legR, head, mouth };
    return g;
  }

  _buildActors() {
    // 基甸(亞麻袍)+兩名跟隨者
    this.gideon = this._makeFigure(0xc9b48a, { scale: 0.95 });
    this.scene.add(this.gideon);
    this.followers = [this._makeFigure(0x8a7a5a, { scale: 0.9 }), this._makeFigure(0x7a6a4a, { scale: 0.9 })];
    for (const f of this.followers) this.scene.add(f);
    // 巡邏兵池(最多 5)+光錐
    this.guards = [];
    for (let i = 0; i < 5; i += 1) {
      const fig = this._makeFigure(0x7a3a30, { torch: true, scale: 0.95 });
      fig.visible = false;
      this.scene.add(fig);
      const cone = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24, 0, 1), // 之後每幀重設角度/半徑
        new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
      );
      cone.rotation.x = -Math.PI / 2;
      cone.visible = false;
      this.scene.add(cone);
      this.guards.push({ fig, cone, x: 0, z: 0, dir: 0, wp: [], wpIdx: 0 });
    }
    // 就位點紅圈
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.1, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5544, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.goalRing.rotation.x = -Math.PI / 2;
    this.goalRing.visible = false;
    this.scene.add(this.goalRing);
    // 潰逃敵兵(InstancedMesh)
    const N = 70;
    this.routMen = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.16, 0.7, 4, 6),
      new THREE.MeshStandardMaterial({ color: 0x9a5a40, roughness: 0.9 }),
      N,
    );
    this.routMen.visible = false;
    this.scene.add(this.routMen);
    this._routSeeds = Array.from({ length: N }, () => ({
      x: rand(-24, 24), z: CAMP_Z - rand(2, 22),
      vx: 0, vz: 0, angle: rand(0, Math.PI * 2),
    }));
  }

  applyPresentation({ difficulty, frames }) {
    if (DIFFICULTY_PRESETS[difficulty]) this.difficulty = difficulty;
    this.totalLegs = [1, 2, 3].includes(frames) ? frames : 2;
  }

  startMatch() {
    this.legIdx = 0;
    this.caught = 0;
    this.signalIdx = 0;
    this.signalHits = 0;
    this.playerX = 0;
    this.playerZ = START_Z;
    this.checkpoint = { x: 0, z: START_Z };
    this.routMen.visible = false;
    this._setupLeg();
    this.phase = "sneak";
    this.message = "三更之初——避開巡邏火把的光,摸到營旁紅圈就位!";
    this.emit("match-start", {});
    this._pushHud();
  }

  _setupLeg() {
    const p = this.preset;
    // 就位點:一段一個,越後段越貼營
    const goals = [
      { x: rand(-6, 6), z: -2 },
      { x: rand(-8, 8), z: -8 },
      { x: rand(-5, 5), z: CAMP_Z + 2.5 },
    ];
    const pick = this.totalLegs === 1 ? [goals[2]] : this.totalLegs === 2 ? [goals[1], goals[2]] : goals;
    this.goal = pick[this.legIdx];
    this.goalRing.position.set(this.goal.x, 0.03, this.goal.z);
    this.goalRing.visible = true;
    // 巡邏兵:橫向來回路線,分佈在玩家與就位點之間
    for (let i = 0; i < this.guards.length; i += 1) {
      const gd = this.guards[i];
      const active = i < p.guards;
      gd.fig.visible = active;
      gd.cone.visible = active;
      if (!active) continue;
      const laneZ = THREE.MathUtils.lerp(this.playerZ - 4, this.goal.z + 2, (i + 1) / (p.guards + 1));
      const w = rand(5, 9);
      const cx = rand(-FIELD_HALF_W + w, FIELD_HALF_W - w);
      gd.wp = [{ x: cx - w, z: laneZ }, { x: cx + w, z: laneZ + rand(-1.5, 1.5) }];
      gd.wpIdx = 0;
      gd.x = gd.wp[0].x;
      gd.z = gd.wp[0].z;
    }
  }

  // ── 信號段 ──
  _startSignals() {
    this.phase = "signal";
    this.signalIdx = 0;
    this.signalHits = 0;
    this._meterT = 0;
    this.meterValue = 0;
    this._meterDir = 1;
    this._rollWindow();
    this.message = `就位!看我行事——指針進綠區按「${SIGNALS[0].label}」!`;
    this.emit("signal-start", {});
    this._pushHud();
  }

  _rollWindow() {
    const w = this.preset.window;
    this.windowStart = rand(0.45, 0.9 - w);
    this.windowEnd = this.windowStart + w;
  }

  pressSignal(key) {
    if (this.phase !== "signal") return;
    const expect = SIGNALS[this.signalIdx].key;
    if (key !== expect) { // 按錯鍵=提示,不懲罰
      this.emit("signal-wrong", { expect: SIGNALS[this.signalIdx].label });
      return;
    }
    const inWindow = this.meterValue >= this.windowStart && this.meterValue <= this.windowEnd;
    if (inWindow) {
      this.signalHits += 1;
      this.cameraShake = 0.16;
      this.emit("signal-hit", { idx: this.signalIdx, label: SIGNALS[this.signalIdx].label, phrase: SIGNALS[this.signalIdx].phrase });
      this.signalIdx += 1;
      if (this.signalIdx >= SIGNALS.length) {
        this._startRout();
        return;
      }
      this._rollWindow();
      this.message = `好!下一個——指針進綠區按「${SIGNALS[this.signalIdx].label}」!`;
    } else {
      this.emit("signal-miss", { label: SIGNALS[this.signalIdx].label });
      this.message = `還沒齊……再等指針進綠區,按「${SIGNALS[this.signalIdx].label}」!`;
    }
    this._pushHud();
  }

  _startRout() {
    this.phase = "rout";
    this._routT = 5.2;
    this.routMen.visible = true;
    for (const s of this._routSeeds) {
      const a = s.angle;
      s.vx = Math.cos(a) * rand(2.5, 5);
      s.vz = Math.abs(Math.sin(a)) * -rand(2.5, 5) - 1; // 往營後逃
    }
    this.cameraShake = 0.3;
    this.emit("rout", { hits: this.signalHits });
    this.message = "「耶和華和基甸的刀!」全營亂竄,敵人逃跑了!";
    this._pushHud();
  }

  _finish() {
    this.phase = "done";
    const perfect = this.caught === 0;
    this.emit("match-end", {
      title: perfect ? "三百人如同一人!大獲全勝!🔥" : "夜襲成功!耶和華已將米甸交在你手中!🎺",
      text: `被巡邏發現 ${this.caught} 次${perfect ? "(完美潛行!)" : ""}。「三隊的人就都吹角,打破瓶子……喊叫說:耶和華和基甸的刀!」(士7:20)——得勝不靠人多,三百人靠耶和華。`,
      caught: this.caught,
    });
    this._pushHud();
  }

  cycleCamView() {
    this.camView = (this.camView + 1) % 5;
    try { localStorage.setItem("gideon300-camview", String(this.camView)); } catch { /* ignore */ }
    this.emit("status", { text: ["視角:隊伍後上方。", "視角:低角跟隨。", "視角:高空俯瞰。", "視角:營地側面。", "視角:就位點回看。"][this.camView] });
  }

  update(dt) {
    if (this.phase === "menu" || this.phase === "done") return;
    const p = this.preset;
    if (this.phase === "sneak") {
      // 玩家移動(鏡頭固定朝 -z,不需鏡像)
      const spd = 4.8; // 07-19 調軟:玩家加速,更好穿越掃描
      this.playerX = clamp(this.playerX + this.move.x * spd * dt, -FIELD_HALF_W, FIELD_HALF_W);
      this.playerZ = clamp(this.playerZ + this.move.z * spd * dt, CAMP_Z + 1.2, START_Z + 2);
      // 巡邏兵走路+偵測(0.35s 寬限:掃到不秒抓,持續照到才算——07-19 調軟)
      let spotted = false;
      for (let i = 0; i < p.guards; i += 1) {
        const gd = this.guards[i];
        const wp = gd.wp[gd.wpIdx];
        const dx = wp.x - gd.x, dz = wp.z - gd.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) gd.wpIdx = (gd.wpIdx + 1) % gd.wp.length;
        else {
          gd.x += (dx / d) * p.speed * dt;
          gd.z += (dz / d) * p.speed * dt;
          gd.dir = Math.atan2(dx, dz);
        }
        // 光錐偵測(判定=畫面:錐形參數同渲染)
        const px = this.playerX - gd.x, pz = this.playerZ - gd.z;
        const dist = Math.hypot(px, pz);
        if (dist < p.range) {
          const ang = Math.atan2(px, pz);
          let diff = ang - gd.dir;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) < p.fov) spotted = true;
        }
      }
      if (spotted) {
        this._exposeT = (this._exposeT || 0) + dt;
        if (this._exposeT > 0.35) { this._exposeT = 0; this._caught(); }
      } else {
        this._exposeT = Math.max(0, (this._exposeT || 0) - dt * 2);
      }
      // 檢查點:碰到岩石附近就更新
      for (const rock of this.rocks) {
        if (Math.hypot(rock.position.x - this.playerX, rock.position.z - this.playerZ) < 2.2) {
          this.checkpoint = { x: this.playerX, z: this.playerZ };
        }
      }
      // 抵達就位點
      if (Math.hypot(this.goal.x - this.playerX, this.goal.z - this.playerZ) < 1.1) {
        this.legIdx += 1;
        if (this.legIdx >= this.totalLegs) {
          this.goalRing.visible = false;
          this._startSignals();
        } else {
          this.checkpoint = { x: this.playerX, z: this.playerZ };
          this._setupLeg();
          this.emit("leg", { n: this.legIdx + 1 });
          this.message = `好位置!繼續前進到下一個紅圈(第 ${this.legIdx + 1}/${this.totalLegs} 段)。`;
        }
      }
    } else if (this.phase === "signal") {
      // 指針來回掃
      const sweep = 0.55 + p.speed * 0.14;
      this.meterValue += this._meterDir * sweep * dt;
      if (this.meterValue >= 1) { this.meterValue = 1; this._meterDir = -1; }
      if (this.meterValue <= 0) { this.meterValue = 0; this._meterDir = 1; }
    } else if (this.phase === "rout") {
      this._routT -= dt;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < this._routSeeds.length; i += 1) {
        const s = this._routSeeds[i];
        s.x += s.vx * dt;
        s.z += s.vz * dt;
        dummy.position.set(s.x, 0.55 + Math.abs(Math.sin(performance.now() / 90 + i)) * 0.12, s.z);
        dummy.rotation.y = Math.atan2(s.vx, s.vz);
        dummy.updateMatrix();
        this.routMen.setMatrixAt(i, dummy.matrix);
      }
      this.routMen.instanceMatrix.needsUpdate = true;
      if (this._routT <= 0) this._finish();
    }
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
    if (this._caughtT > 0) this._caughtT -= dt;
    this._hudTimer -= dt;
    if (this._hudTimer <= 0) { this._hudTimer = 0.12; this._pushHud(); }
  }

  _caught() {
    if (this._caughtT > 0) return; // 免疫窗(避免連環觸發)
    this.caught += 1;
    this._caughtT = 1.6;
    this.cameraShake = 0.22;
    this.playerX = this.checkpoint.x;
    this.playerZ = this.checkpoint.z;
    this.emit("caught", { n: this.caught });
    this.message = "被火把照到了!退回藏身點——貼著岩石走。";
    this._pushHud();
  }

  _pushHud() {
    if (!this.onHud) return;
    this.onHud({
      phase: this.phase,
      message: this.message,
      legIdx: Math.min((this.legIdx ?? 0) + 1, this.totalLegs),
      totalLegs: this.totalLegs,
      caught: this.caught ?? 0,
      signalIdx: this.signalIdx ?? 0,
      signalLabel: this.phase === "signal" ? SIGNALS[this.signalIdx]?.label : "",
      meterValue: this.meterValue ?? 0,
      windowStart: this.windowStart ?? 0,
      windowEnd: this.windowEnd ?? 0,
    });
  }

  render(dt) {
    const t = performance.now() / 1000;
    // 基甸+跟隨者
    this.gideon.position.set(this.playerX, 0, this.playerZ);
    const moving = Math.abs(this.move.x) + Math.abs(this.move.z) > 0.01 && this.phase === "sneak";
    if (moving) {
      this.gideon.rotation.y = Math.atan2(this.move.x, this.move.z);
      const sw = Math.sin(t * 9) * 0.5;
      this.gideon.userData.armL.rotation.x = sw;
      this.gideon.userData.armR.rotation.x = -sw;
    } else {
      this.gideon.userData.armL.rotation.x *= Math.max(0, 1 - dt * 8);
      this.gideon.userData.armR.rotation.x *= Math.max(0, 1 - dt * 8);
    }
    if (this.phase === "signal") {
      // 舉手預備/依信號進度換姿勢
      this.gideon.rotation.y = Math.PI; // 面向營地
      this.gideon.userData.armR.rotation.x = -2.4; // 高舉
      if (this.signalIdx >= 2) this.gideon.userData.armL.rotation.x = -2.4;
    }
    this.followers.forEach((f, i) => {
      const tx = this.playerX + (i === 0 ? -1.1 : 1.1);
      const tz = this.playerZ + 1.4;
      f.position.x += (tx - f.position.x) * Math.min(1, dt * 4);
      f.position.z += (tz - f.position.z) * Math.min(1, dt * 4);
      f.rotation.y = this.gideon.rotation.y;
      if (this.phase === "signal") f.userData.armR.rotation.x = -2.4;
    });
    // 巡邏兵+光錐
    for (let i = 0; i < this.guards.length; i += 1) {
      const gd = this.guards[i];
      if (!gd.fig.visible) continue;
      gd.fig.position.set(gd.x, 0, gd.z);
      gd.fig.rotation.y = gd.dir;
      const p = this.preset;
      gd.cone.geometry.dispose();
      gd.cone.geometry = new THREE.CircleGeometry(p.range, 24, Math.PI / 2 - p.fov, p.fov * 2);
      gd.cone.position.set(gd.x, 0.05, gd.z);
      gd.cone.rotation.z = -gd.dir; // 錐面朝行進方向(rotation.x=-π/2 之後 z 軸掌方位)
    }
    // 就位點呼吸
    if (this.goalRing.visible) {
      this.goalRing.scale.setScalar(1 + Math.sin(t * 4) * 0.12);
    }
    // 被抓紅閃(苦臉)
    if (this.gideon.userData.mouth) this.gideon.userData.mouth.rotation.z = this._caughtT > 0 ? 0 : Math.PI;
    // 鏡頭(固定朝 -z 家族=不觸鏡像鐵則)
    let tPos, tLook;
    const px = this.playerX, pz = this.playerZ;
    if (this.camView === 1) {
      tPos = new THREE.Vector3(px, 3.4, pz + 7);
      tLook = new THREE.Vector3(px, 1, pz - 6);
    } else if (this.camView === 2) {
      tPos = new THREE.Vector3(px, 30, pz + 2);
      tLook = new THREE.Vector3(px, 0, pz - 3);
    } else if (this.camView === 3) {
      tPos = new THREE.Vector3(px - 16, 6, pz - 2);
      tLook = new THREE.Vector3(px, 0.8, pz - 2);
    } else if (this.camView === 4) {
      tPos = new THREE.Vector3(this.goal ? this.goal.x : 0, 4, (this.goal ? this.goal.z : 0) - 6);
      tLook = new THREE.Vector3(px, 0.8, pz);
    } else {
      tPos = new THREE.Vector3(px * 0.75, 11, pz + 11);
      tLook = new THREE.Vector3(px * 0.85, 0, pz - 4);
    }
    if (this.phase === "rout") {
      tPos = new THREE.Vector3(px, 16, pz + 8);
      tLook = new THREE.Vector3(0, 0, CAMP_Z - 8);
    }
    const k = 1 - Math.exp(-dt * 3.4);
    this._camPos.lerp(tPos, k);
    this._camLook.lerp(tLook, k);
    const sh = this.cameraShake;
    this.camera.position.set(this._camPos.x + rand(-sh, sh) * 0.4, this._camPos.y + rand(-sh, sh) * 0.3, this._camPos.z);
    this.camera.lookAt(this._camLook);
    this.renderer.render(this.scene, this.camera);
  }

  startLoop() {
    if (this._running) return;
    this._running = true;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      this.update(dt);
      this.render(dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
