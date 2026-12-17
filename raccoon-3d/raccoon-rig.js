/* =========================================================================
   라쿤 3D 리그 (raccoon-rig.js)
   - three.js r160 기본 도형만으로 조형한 치비 라쿤
   - 전부 계층 그룹(관절) 회전으로 움직인다. 2D 판때기 없음.
   - DOM/캔버스를 쓰지 않으므로 헤드리스로도 돌려 볼 수 있다.
   사용)  var rig = RaccoonRig.create({arenaRadius:7});
          scene.add(rig.root);
          rig.setInput(dx, dz, mag);   // dx,dz = 월드 기준 단위 방향, mag = 0..1
          rig.setMode('stand'|'sit'|'crawl');
          rig.jump();
          rig.update(dt);
   ========================================================================= */
(function (global) {
  'use strict';
  var T = global.THREE;
  if (!T) return;

  /* ---------- 비율 상수 (미터 감각) ---------- */
  var HIP_Y = 0.439;        // 골반(다리 관절) 높이
  var HIP_X = 0.108;        // 좌우 다리 간격
  var THIGH = 0.20;         // 허벅지 길이
  var SHIN = 0.18;          // 정강이 길이
  var SHO_Y = 0.305;        // 어깨 높이(몸통 기준)
  var SHO_X = 0.196;
  var ARM_UP = 0.17;
  var HEAD_Y = 0.44;        // 목 관절 높이(몸통 기준)

  var COL = {
    fleece:  0xf1e5cf,      // 크림 플리스
    fleeceD: 0xdcc9ac,
    khaki:   0x6d6a4a,      // 카키 비니·집업
    khakiD:  0x53503a,
    fur:     0xbaa792,
    furL:    0xded0bb,
    mask:    0x4b372b,      // 눈 주변 무늬
    dark:    0x33261d,      // 발바닥·손·코
    ring:    0x57422f,      // 꼬리 줄무늬
    eye:     0x15100c,
    metal:   0x9c9a92
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function approach(cur, target, dt, k) {
    return cur + (target - cur) * (1 - Math.exp(-k * dt));
  }
  function wrapPi(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function createRaccoon(opts) {
    opts = opts || {};
    var arena = opts.arenaRadius === undefined ? 7 : opts.arenaRadius;

    /* ---------- 재질 (플리스는 매트하게) ---------- */
    function std(hex, rough, metal) {
      return new T.MeshStandardMaterial({
        color: new T.Color(hex),
        roughness: rough === undefined ? 0.94 : rough,
        metalness: metal || 0
      });
    }
    var M = {
      fleece: std(COL.fleece, 0.96),
      fleeceD: std(COL.fleeceD, 0.94),
      khaki: std(COL.khaki, 0.97),
      khakiD: std(COL.khakiD, 0.97),
      fur: std(COL.fur, 0.86),
      furL: std(COL.furL, 0.84),
      mask: std(COL.mask, 0.8),
      dark: std(COL.dark, 0.66),
      ring: std(COL.ring, 0.86),
      eye: std(COL.eye, 0.14, 0.02),
      shine: new T.MeshBasicMaterial({ color: 0xffffff }),
      metal: std(COL.metal, 0.32, 0.8)
    };

    var SPH = new T.SphereGeometry(1, 22, 16);

    /* ---------- 조형 헬퍼 ---------- */
    function ball(mat, r, x, y, z, sx, sy, sz) {
      var m = new T.Mesh(SPH, mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.scale.set(r * (sx === undefined ? 1 : sx),
                  r * (sy === undefined ? 1 : sy),
                  r * (sz === undefined ? 1 : sz));
      m.castShadow = true;
      return m;
    }
    function cap(mat, r, len, x, y, z) {
      var m = new T.Mesh(new T.CapsuleGeometry(r, len, 5, 16), mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = true;
      return m;
    }
    function boxm(mat, w, h, d, x, y, z, ry) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      m.castShadow = true;
      return m;
    }
    function ringm(mat, r, tube, x, y, z, rotX) {
      var m = new T.Mesh(new T.TorusGeometry(r, tube, 8, 26), mat);
      m.position.set(x, y, z);
      m.rotation.x = rotX === undefined ? Math.PI / 2 : rotX;
      m.castShadow = true;
      return m;
    }

    /* =====================================================================
       계층: root(위치/요 회전) > body(점프·스쿼시) > hips > torso > head
       ===================================================================== */
    var root = new T.Group();
    var body = new T.Group();
    root.add(body);

    var hips = new T.Group();
    hips.position.y = HIP_Y;
    body.add(hips);

    /* ---------------- 다리 (관절 3단: 고관절 > 무릎 > 발목) ---------------- */
    function buildLeg(side) {
      var hip = new T.Group();
      hip.position.set(side * HIP_X, 0, 0);
      hip.add(ball(M.fleece, 0.092, 0, 0.005, 0));
      hip.add(cap(M.fleece, 0.082, 0.070, 0, -0.095, 0));

      var knee = new T.Group();
      knee.position.set(0, -THIGH, 0);
      hip.add(knee);
      knee.add(ball(M.fleece, 0.076, 0, 0, 0));
      knee.add(cap(M.fleece, 0.070, 0.060, 0, -0.085, 0));

      var foot = new T.Group();
      foot.position.set(0, -SHIN, 0);
      knee.add(foot);
      foot.add(ball(M.fleeceD, 0.062, 0, 0.012, -0.018, 1, 0.82, 0.9)); // 발목 털
      foot.add(ball(M.dark, 0.084, 0, -0.002, 0.036, 1.0, 0.56, 1.48)); // 발바닥
      return { hip: hip, knee: knee, foot: foot };
    }
    var legL = buildLeg(-1), legR = buildLeg(1);
    hips.add(legL.hip); hips.add(legR.hip);

    /* ---------------- 꼬리 (4마디 관절, 갈색 링) ---------------- */
    var tailRoot = new T.Group();
    tailRoot.position.set(0, 0.055, -0.175);
    hips.add(tailRoot);
    tailRoot.add(ball(M.fur, 0.115, 0, 0.01, -0.03, 1, 0.95, 1));

    var tailSegs = [];
    var tailBaseX = [0.56, 0.18, 0.12, 0.10];
    (function buildTail() {
      var parent = tailRoot;
      for (var i = 0; i < 4; i++) {
        var g = new T.Group();
        g.position.set(0, 0, i === 0 ? -0.02 : -0.158);
        g.rotation.x = tailBaseX[i];
        parent.add(g);
        var r = 0.101 - i * 0.009;
        var seg = new T.Mesh(new T.CapsuleGeometry(r, 0.082, 4, 14), M.fur);
        seg.rotation.x = Math.PI / 2;
        seg.position.z = -0.074;
        seg.castShadow = true;
        g.add(seg);
        if (i > 0) {
          // 캡슐에 붙는 납작한 줄무늬 밴드 (타이어처럼 튀어나오지 않게)
          var rg = new T.Mesh(new T.CylinderGeometry(r * 1.025, r * 1.025, 0.072, 20, 1, false), M.ring);
          rg.rotation.x = Math.PI / 2;
          rg.position.z = -0.074;
          rg.castShadow = true;
          g.add(rg);
        }
        tailSegs.push(g);
        parent = g;
      }
      tailSegs[3].add(ball(M.ring, 0.058, 0, 0, -0.150, 1, 1, 1.25));
    })();

    /* ---------------- 몸통 ---------------- */
    var torso = new T.Group();
    hips.add(torso);

    torso.add(ball(M.fleece, 0.238, 0, 0.02, 0, 1.0, 0.80, 0.96));   // 골반 털
    var chest = cap(M.fleece, 0.235, 0.14, 0, 0.17, 0);              // 몸통
    torso.add(chest);

    // 카키 집업: 앞 세로 지퍼 라인 + 지퍼 손잡이 + 깃
    torso.add(boxm(M.khaki, 0.042, 0.335, 0.03, 0, 0.235, 0.222));
    torso.add(boxm(M.metal, 0.016, 0.048, 0.016, 0, 0.372, 0.246));
    torso.add(ringm(M.khaki, 0.152, 0.044, 0, 0.45, -0.005));
    // 카키 포켓 두 개
    torso.add(boxm(M.khaki, 0.112, 0.092, 0.030, -0.120, 0.062, 0.180, 0.52));
    torso.add(boxm(M.khaki, 0.112, 0.092, 0.030, 0.120, 0.062, 0.180, -0.52));

    /* ---------------- 팔 (어깨 > 팔꿈치 > 손) ---------------- */
    function buildArm(side) {
      var sh = new T.Group();
      sh.position.set(side * SHO_X, SHO_Y, 0.01);
      sh.rotation.z = side * 0.10;
      sh.add(ball(M.fleece, 0.083, 0, 0.005, 0));
      sh.add(cap(M.fleece, 0.073, 0.062, 0, -0.080, 0));

      var el = new T.Group();
      el.position.set(0, -ARM_UP, 0);
      sh.add(el);
      el.add(ball(M.fleece, 0.062, 0, 0, 0));
      el.add(cap(M.fleece, 0.062, 0.048, 0, -0.070, 0));
      el.add(ringm(M.khaki, 0.064, 0.016, 0, -0.122, 0));   // 소매 커프스
      var hand = ball(M.dark, 0.073, 0, -0.155, 0.012, 1.0, 0.95, 1.12);
      el.add(hand);
      return { sh: sh, el: el, hand: hand };
    }
    var armL = buildArm(-1), armR = buildArm(1);
    torso.add(armL.sh); torso.add(armR.sh);

    /* ---------------- 머리 ---------------- */
    var neck = new T.Group();
    neck.position.set(0, HEAD_Y, 0);
    torso.add(neck);
    var head = new T.Group();
    neck.add(head);

    head.add(ball(M.fur, 0.30, 0, 0.22, 0, 1.02, 0.97, 0.93));        // 머리통
    // 볼 털
    head.add(ball(M.furL, 0.082, -0.196, 0.115, 0.075, 1.0, 0.86, 0.8));
    head.add(ball(M.furL, 0.082, 0.196, 0.115, 0.075, 1.0, 0.86, 0.8));
    // 눈 주변 갈색 마스크 (눈을 감싸는 두 패치 + 콧대 연결)
    head.add(ball(M.mask, 0.108, -0.120, 0.268, 0.212, 1.45, 0.62, 0.42));
    head.add(ball(M.mask, 0.108, 0.120, 0.268, 0.212, 1.45, 0.62, 0.42));
    head.add(ball(M.mask, 0.052, 0, 0.266, 0.248, 1.6, 0.46, 0.55));
    // 눈 위 밝은 눈썹 털
    head.add(ball(M.furL, 0.058, -0.118, 0.343, 0.208, 1.25, 0.42, 0.42));
    head.add(ball(M.furL, 0.058, 0.118, 0.343, 0.208, 1.25, 0.42, 0.42));
    // 눈 (광택 + 작은 하이라이트)
    function buildEye(side) {
      var g = new T.Group();
      g.position.set(side * 0.113, 0.262, 0.250);
      g.add(ball(M.eye, 0.056, 0, 0, 0, 1.0, 1.05, 0.80));
      g.add(ball(M.shine, 0.0135, side * -0.004, 0.018, 0.040, 1, 1, 0.55));
      head.add(g);
      return g;
    }
    var eyeL = buildEye(-1), eyeR = buildEye(1);
    // 주둥이 + 코
    head.add(ball(M.furL, 0.096, 0, 0.146, 0.240, 0.98, 0.74, 0.94));
    head.add(ball(M.dark, 0.034, 0, 0.176, 0.303, 1.28, 0.84, 0.95));
    // 입 (작은 그늘)
    head.add(ball(M.mask, 0.020, 0, 0.127, 0.300, 1.5, 0.42, 0.5));
    // 귀
    function buildEar(side) {
      var g = new T.Group();
      g.position.set(side * 0.252, 0.372, -0.044);
      g.rotation.set(-0.05, side * 0.55, side * 0.60);
      g.add(ball(M.fur, 0.098, 0, 0, 0, 1.0, 1.06, 0.52));
      g.add(ball(M.furL, 0.050, 0, -0.004, 0.026, 1.0, 1.02, 0.28));
      head.add(g);
      return g;
    }
    var earL = buildEar(-1), earR = buildEar(1);

    // 카키 비니: 머리 꼭대기에 얹은 반구 + 울 테 + 뜨개 줄 + 폼롬
    var beanie = new T.Group();
    beanie.position.set(0, 0.268, -0.008);
    beanie.rotation.set(-0.05, 0, -0.04);
    head.add(beanie);
    (function buildBeanie() {
      var capM = new T.Mesh(
        new T.SphereGeometry(0.298, 30, 18, 0, Math.PI * 2, 0, Math.PI * 0.44),
        M.khaki
      );
      capM.scale.set(1.03, 0.96, 1.0);
      capM.castShadow = true;
      beanie.add(capM);
      // 울 테
      var brim = ringm(M.khakiD, 0.292, 0.033, 0, 0.024, 0);
      brim.scale.set(1.02, 1, 1.0);
      beanie.add(brim);
      // 뜨개 줄
      var ys = [0.075, 0.145, 0.205];
      for (var i = 0; i < ys.length; i++) {
        var dy = ys[i];
        var rr = 0.298 * Math.sqrt(Math.max(0, 1 - Math.pow(dy / (0.298 * 0.96), 2))) * 1.03;
        var knit = ringm(M.khakiD, rr * 0.996, 0.0065, 0, dy, 0);
        knit.scale.set(1, 1, 0.99);
        beanie.add(knit);
      }
      // 폼롬
      beanie.add(ball(M.fleece, 0.078, 0, 0.298, 0.006));
      beanie.add(ball(M.fleeceD, 0.042, 0.030, 0.328, 0.026));
      beanie.add(ball(M.fleeceD, 0.034, -0.036, 0.322, -0.018));
    })();

    /* =====================================================================
       애니메이션 상태
       ===================================================================== */
    var S = {
      mode: 'stand',     // stand | sit | crawl
      yaw: 0,
      targetYaw: 0,
      speed: 0,
      moving: false,
      airborne: false,
      groundSpeed: 0
    };
    var input = { x: 0, z: 0, mag: 0 };

    var sitW = 0, crawlW = 0, anticW = 0, airW = 0, landW = 0, stretchW = 0;
    var walkPhase = 0, tNow = 0;
    var blinkT = 1.8, blinkCur = 0;
    var twitchT = 2.6, twitch = 0;
    var tailLag = 0, yawRateSm = 0;

    var jump = { active: false, phase: '', t: 0, y: 0, vy: 0 };
    var JUMP_ANTIC = 0.11, JUMP_VY = 3.15, JUMP_G = 11.0,
        JUMP_LAND = 0.10, JUMP_RECOVER = 0.12;

    function startJump() {
      if (jump.active) return false;
      S.mode = 'stand';
      jump.active = true;
      jump.phase = 'antic';
      jump.t = 0;
      jump.y = 0;
      jump.vy = 0;
      return true;
    }

    /* ---------------- 프레임 갱신 ---------------- */
    function update(dt) {
      if (!(dt > 0)) dt = 1 / 60;
      if (dt > 0.1) dt = 0.1;
      tNow += dt;

      /* 1) 점프 상태 기계 */
      if (jump.active) {
        jump.t += dt;
        if (jump.phase === 'antic') {
          if (jump.t >= JUMP_ANTIC) {
            jump.phase = 'air';
            jump.t = 0;
            jump.vy = JUMP_VY;
            jump.y = 0.001;
          }
        } else if (jump.phase === 'air') {
          jump.vy -= JUMP_G * dt;
          jump.y += jump.vy * dt;
          if (jump.y <= 0) { jump.y = 0; jump.vy = 0; jump.phase = 'land'; jump.t = 0; }
        } else if (jump.phase === 'land') {
          if (jump.t >= JUMP_LAND) { jump.phase = 'recover'; jump.t = 0; }
        } else if (jump.phase === 'recover') {
          if (jump.t >= JUMP_RECOVER) { jump.active = false; jump.phase = ''; }
        }
      }
      S.airborne = jump.phase === 'air';

      anticW = approach(anticW, jump.phase === 'antic' ? 1 : 0, dt, 24);
      airW   = approach(airW,   jump.phase === 'air' ? 1 : 0, dt, 16);
      landW  = approach(landW,  jump.phase === 'land' ? 1 : 0, dt, 22);
      // 발사 직후 살짝 늘어나는 느낌
      var stretchTarget = (jump.phase === 'air' && jump.vy > 0.6) ? 1 : 0;
      stretchW = approach(stretchW, stretchTarget, dt, 14);

      /* 2) 모드 가중치 */
      var sT = (S.mode === 'sit' && !jump.active) ? 1 : 0;
      var cT = (S.mode === 'crawl' && !jump.active) ? 1 : 0;
      sitW = approach(sitW, sT, dt, 10);
      crawlW = approach(crawlW, cT, dt, 9);
      var standW = clamp(1 - sitW - crawlW, 0, 1);

      /* 3) 방향 전환 (밀리는 방향으로 몸을 돌린다) */
      var mag = input.mag;
      if (mag > 0.03 && sitW < 0.55) {
        S.targetYaw = Math.atan2(input.x, input.z);
      }
      var dYaw = wrapPi(S.targetYaw - S.yaw);
      var turnRate = 9.0;
      var step = dYaw * (1 - Math.exp(-9 * dt));
      var maxStep = turnRate * dt;
      step = clamp(step, -maxStep, maxStep);
      S.yaw = wrapPi(S.yaw + step);
      var yawRate = dt > 0 ? step / dt : 0;
      yawRateSm = approach(yawRateSm, yawRate, dt, 9);

      /* 4) 속도: 보는 방향으로만 나아간다(옆으로 미끄러지지 않음) */
      var align = Math.max(0, Math.cos(wrapPi(S.targetYaw - S.yaw)));
      var baseSpeed = (S.mode === 'crawl') ? 0.60 : 1.30;
      var targetSpeed = 0;
      if (mag > 0.05 && sitW < 0.6 && crawlW < 0.5 && !(S.mode === 'crawl' && sitW > 0.5)) {
        targetSpeed = baseSpeed * mag * Math.pow(align, 0.5);
      }
      if (S.mode === 'crawl' && mag > 0.05 && sitW < 0.5) {
        targetSpeed = 0.60 * mag * Math.pow(align, 0.5);
      }
      if (!jump.active) {
        S.speed = approach(S.speed, targetSpeed, dt, targetSpeed > S.speed ? 7 : 10);
      } else {
        // 공중에서는 관성 유지 + 약한 조작
        S.speed = approach(S.speed, Math.max(targetSpeed, S.speed * 0.85), dt, 2.2);
      }
      S.moving = S.speed > 0.05;

      /* 5) 실제 이동 + 우리(arena) 경계 */
      root.position.x += Math.sin(S.yaw) * S.speed * dt;
      root.position.z += Math.cos(S.yaw) * S.speed * dt;
      var rad = Math.sqrt(root.position.x * root.position.x + root.position.z * root.position.z);
      if (rad > arena) {
        root.position.x *= arena / rad;
        root.position.z *= arena / rad;
      }

      /* 6) 걸음 위상 */
      var wk = clamp(S.speed / 1.30, 0, 1);
      var strideRate = 1.5 + 5.0 * (S.speed / 1.30);
      if (S.moving && crawlW < 0.5) walkPhase += dt * strideRate;
      else if (S.moving) walkPhase += dt * (1.2 + 3.0 * (S.speed / 0.60));
      if (!S.moving && Math.abs(step) > 0.0015 && standW > 0.5) walkPhase += dt * 6.0; // 제자리 발구르기

      var p = walkPhase;
      var sinP = Math.sin(p), cosP = Math.cos(p);

      /* 7) 포즈 계산 ---------------------------------------------------- */
      var hipY = HIP_Y
        + 0.15 * sitW * (1 - sitW) + 0.10 * crawlW * (1 - crawlW)
        - 0.235 * sitW
        - 0.135 * crawlW
        - 0.090 * anticW
        - 0.070 * landW;
      var hipPitch = 0.10 * crawlW;
      var torsoPitch = 0.055 + 0.15 * wk * standW
        - 0.11 * sitW + 0.95 * crawlW
        + 0.24 * anticW + 0.20 * landW
        - 0.10 * airW;
      var torsoPitchAir = airW * clamp(-jump.vy * 0.06, -0.10, 0.14);
      var torsoYawSwing = -0.11 * sinP * wk * standW;
      var hipYawSwing = 0.09 * sinP * wk * standW;
      var hipRollSwing = -0.05 * sinP * wk * standW;
      var headPitch = 0.02 - 0.02 * wk * standW
        + 0.03 * sitW - 0.92 * crawlW
        - 0.16 * anticW + 0.10 * landW
        - 0.08 * airW;

      /* 다리 */
      var swingAmt = 0.60 * wk * standW;
      var hipSwingL = -swingAmt * sinP;
      var hipSwingR = swingAmt * sinP;
      var kneeWalkL = 0.42 * Math.max(0, cosP) * wk * standW;
      var kneeWalkR = 0.42 * Math.max(0, -cosP) * wk * standW;

      var hipSit = -1.90 * sitW;
      var kneeSit = 1.75 * sitW;
      var hipCrawl = 0.70 * crawlW;
      var kneeCrawl = 0.10 * crawlW;
      var hipTuck = -0.55 * airW;
      var kneeTuck = 1.05 * airW;
      var hipAntic = 0.42 * anticW;
      var kneeAntic = 0.55 * anticW;
      var hipLand = 0.30 * landW;
      var kneeLand = 0.45 * landW;

      var hipLX = hipSwingL + hipSit + hipCrawl + hipTuck + hipAntic + hipLand;
      var hipRX = hipSwingR + hipSit + hipCrawl + hipTuck + hipAntic + hipLand;
      var kneeLX = 0.13 + kneeWalkL + kneeSit + kneeCrawl + kneeTuck + kneeAntic + kneeLand;
      var kneeRX = 0.13 + kneeWalkR + kneeSit + kneeCrawl + kneeTuck + kneeAntic + kneeLand;

      legL.hip.rotation.set(hipLX, 0, -0.05 - 0.06 * sitW + 0.02 * crawlW);
      legR.hip.rotation.set(hipRX, 0, 0.05 + 0.06 * sitW - 0.02 * crawlW);
      legL.knee.rotation.x = kneeLX;
      legR.knee.rotation.x = kneeRX;

      // 발목: 바닥을 유지하려고 무릎/고관절 회전을 상쇄
      // 기어갈 때는 발목을 더 젖혀 발바닥이 땅을 향하게 (계수 1.0)
      var footK = 0.62 + 0.38 * crawlW;
      var footBaseL = -(hipLX + kneeLX) * footK;
      var footBaseR = -(hipRX + kneeRX) * footK;
      var toeL = 0.18 * Math.max(0, Math.sin(p + 0.6)) * wk * standW;
      var toeR = 0.18 * Math.max(0, Math.sin(p + Math.PI + 0.6)) * wk * standW;
      var footCrawl = 0.10 * crawlW;
      legL.foot.rotation.x = clamp(footBaseL + toeL + footCrawl, -0.9, 0.9) + 0.30 * airW;
      legR.foot.rotation.x = clamp(footBaseR + toeR + footCrawl, -0.9, 0.9) + 0.30 * airW;

      /* 팔 */
      var armSwing = 0.52 * sinP * wk * standW;
      var armSit = -0.42 * sitW;
      var armCrawl = -1.08 * crawlW;
      var armAir = -1.55 * airW;
      var armAntic = 0.62 * anticW;
      var armLand = -0.30 * landW;

      armL.sh.rotation.set(armSwing + armSit + armCrawl + armAir + armAntic + armLand,
                           0,
                           -0.10 - 0.05 * sitW - 0.16 * airW - 0.02 * crawlW);
      armR.sh.rotation.set(-armSwing + armSit + armCrawl + armAir + armAntic + armLand,
                           0,
                           0.10 + 0.05 * sitW + 0.16 * airW + 0.02 * crawlW);
      var elbowWalk = 0.18 * Math.abs(sinP) * wk * standW;
      armL.el.rotation.x = -0.22 - elbowWalk - 0.42 * sitW - 0.16 * crawlW - 0.25 * airW - 0.30 * anticW;
      armR.el.rotation.x = -0.22 - elbowWalk - 0.42 * sitW - 0.16 * crawlW - 0.25 * airW - 0.30 * anticW;

      /* 몸통 · 골반 */
      hips.position.y = hipY;
      hips.position.x = 0.014 * sinP * wk * standW;
      hips.rotation.set(hipPitch, hipYawSwing, hipRollSwing);
      torso.rotation.set(torsoPitch + torsoPitchAir, torsoYawSwing, 0);

      /* 머리 */
      neck.rotation.set(headPitch, 0.05 * sinP * wk * standW, -0.03 * sinP * wk * standW);
      head.rotation.y = 0.04 * Math.sin(tNow * 0.55) * (1 - wk * 0.6) + 0.03 * sinP * wk * standW;

      /* 귀 흔들림 + 깜빡임 + 숨쉬기 */
      twitchT -= dt;
      if (twitchT <= 0) { twitchT = 2.8 + Math.random() * 5.0; twitch = 1; }
      twitch = Math.max(0, twitch - dt * 3.6);
      var flick = Math.sin(twitch * Math.PI) * 0.34;

      var earBob = 0.16 * Math.sin(p * 2 + 0.7) * wk * standW;
      earL.rotation.x = -0.08 + earBob + flick - 0.10 * airW;
      earR.rotation.x = -0.08 + earBob + flick * 0.5 - 0.10 * airW;

      blinkT -= dt;
      if (blinkT <= 0) { blinkT = 2.2 + Math.random() * 3.6; blinkCur = 1; }
      blinkCur = Math.max(0, blinkCur - dt * 8.5);
      var lid = 1 - 0.90 * Math.sin(blinkCur * Math.PI);
      eyeL.scale.y = lid;
      eyeR.scale.y = lid;

      var breath = Math.sin(tNow * 1.65);
      var brAmt = (1 - wk * 0.55) * (0.5 + 0.5 * standW);
      chest.scale.set(1 + 0.010 * breath * brAmt,
                      1 + 0.017 * breath * brAmt,
                      1 + 0.008 * breath * brAmt);

      /* 꼬리: 모드별 기본 굽힘 + 회전 지연 + 잔잔한 흔들림 */
      var baseX = [
        0.52 * standW + 0.30 * sitW + 0.68 * crawlW + 0.20 * anticW + 0.30 * landW,
        0.20 * standW + 0.10 * sitW + 0.24 * crawlW + 0.10 * anticW + 0.14 * landW,
        0.16 * standW + 0.05 * sitW + 0.16 * crawlW + 0.06 * anticW + 0.10 * landW,
        0.14 * standW + 0.00 * sitW + 0.13 * crawlW + 0.04 * anticW + 0.08 * landW
      ];
      var lift = 0.55 * airW;   // 점프할 때 꼬리 들기
      tailLag = approach(tailLag, clamp(-yawRateSm * 0.22, -0.55, 0.55), dt, 7);
      var swayAmp = 0.10 * (0.35 + 0.65 * wk) * standW + 0.05;
      for (var i = 0; i < 4; i++) {
        var seg = tailSegs[i];
        seg.rotation.x = baseX[i] + lift * (1 - i * 0.12);
        var segSway = swayAmp * Math.sin(tNow * 1.5 - i * 0.55) + tailLag * (1 - i * 0.16);
        if (i === 0) segSway += 0.75 * sitW;   // 앉으면 옆으로 감싼다
        seg.rotation.y = segSway;
      }

      /* 8) 점프 높이 · 스쿼시 */
      var bob = (0.030 * Math.abs(Math.cos(p)) - 0.014) * wk * standW;
      body.position.y = jump.y + bob + 0.012 * anticW;
      var sy = 1 - 0.11 * landW - 0.055 * anticW + 0.055 * stretchW;
      var sxz = 1 + 0.075 * landW + 0.035 * anticW - 0.040 * stretchW;
      body.scale.set(sxz, sy, sxz);

      S.groundSpeed = S.speed;
      return S;
    }

    /* ---------------- 공개 API ---------------- */
    function setInput(dx, dz, mag) {
      var len = Math.sqrt(dx * dx + dz * dz);
      if (len > 1e-5) { input.x = dx / len; input.z = dz / len; }
      else { input.x = 0; input.z = 0; }
      input.mag = clamp(mag === undefined ? len : mag, 0, 1);
    }
    function setMode(m) {
      if (m !== 'stand' && m !== 'sit' && m !== 'crawl') return;
      S.mode = m;
    }
    function reset() {
      root.position.set(0, 0, 0);
      S.yaw = 0; S.targetYaw = 0; S.speed = 0; S.moving = false;
      S.mode = 'stand';
      sitW = crawlW = anticW = airW = landW = stretchW = 0;
      walkPhase = 0;
      input.x = 0; input.z = 0; input.mag = 0;
      jump.active = false; jump.phase = ''; jump.t = 0; jump.y = 0; jump.vy = 0;
      tailLag = 0; yawRateSm = 0;
      update(1 / 60);
    }

    update(1 / 60);  // 초기 자세 적용

    return {
      root: root,
      state: S,
      parts: {
        body: body, hips: hips, torso: torso, neck: neck, head: head, chest: chest,
        legL: legL, legR: legR, armL: armL, armR: armR,
        tail: tailSegs, tailRoot: tailRoot,
        eyeL: eyeL, eyeR: eyeR, earL: earL, earR: earR, beanie: beanie
      },
      setInput: setInput,
      setMode: setMode,
      jump: startJump,
      update: update,
      reset: reset,
      airHeight: function () { return jump.y; },
      jumpPhase: function () { return jump.phase; }
    };
  }

  global.RaccoonRig = { create: createRaccoon };
})(typeof window !== 'undefined' ? window : this);
