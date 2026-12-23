/* ============================================================================
 * EL D5LA2 — New 10 Games Pack (v1.1.0)
 * ----------------------------------------------------------------------------
 * Batch 1: airhockey, carrom, penalty
 * Batch 2: drawguess, mafia, taboo, emojiquiz
 * Batch 3: minigolf, monopoly, trix
 *
 * WebView-safe: flat 2D Canvas, zero preserve-3d / perspective / backdrop-blur
 * ============================================================================ */
(function () {
  'use strict';

  // ---- Shared safe helpers ----
  const sfx = {
    tap() { try { if (typeof Sound !== 'undefined' && Sound.tap) Sound.tap(); } catch (e) {} },
    win() { try { if (typeof Sound !== 'undefined' && Sound.win) Sound.win(); } catch (e) {} },
    err() { try { if (typeof Sound !== 'undefined' && Sound.error) Sound.error(); } catch (e) {} },
    beep(freq, dur, type, vol) {
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem('eld5la2_muted') === '1') return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!sfx._ctx) sfx._ctx = new AC();
        const ctx = sfx._ctx;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type || 'triangle';
        o.frequency.value = freq || 440;
        g.gain.setValueAtTime(vol || 0.08, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (dur || 0.09));
        o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + (dur || 0.09));
      } catch (e) {}
    }
  };

  function makeIcon(emoji, c1, c2, label) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="46" fill="url(#bg)"/>
      <circle cx="128" cy="112" r="76" fill="rgba(255,255,255,0.14)"/>
      <text x="128" y="138" text-anchor="middle" font-size="108">${emoji}</text>
      <text x="128" y="218" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="28" fill="#fff">${label}</text>
    </svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  const NEW_ICON_IDS = ['airhockey', 'carrom', 'penalty', 'drawguess', 'mafia', 'taboo', 'emojiquiz', 'minigolf', 'monopoly', 'trix'];
  if (typeof GAME_ICONS !== 'undefined') {
    NEW_ICON_IDS.forEach(id => { GAME_ICONS[id] = 'assets/' + id + '.jpg'; });
  }
  if (typeof GAME_BACKGROUNDS !== 'undefined') {
    NEW_ICON_IDS.forEach(id => { GAME_BACKGROUNDS[id] = 'assets/' + id + '.jpg'; });
  }

  function showRoundEnd(msg) {
    sfx.win();
    try {
      if (typeof EndRoundUI !== 'undefined' && EndRoundUI.show) EndRoundUI.show(msg);
    } catch (e) {}
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getCanvasPos(canvas, clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (clientX - r.left) * (canvas.width / r.width),
      y: (clientY - r.top) * (canvas.height / r.height)
    };
  }

  // Elastic circle collision resolver
  function collideCircles(a, b, restitution) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const minD = a.r + b.r;
    if (d === 0 || d >= minD) return false;
    const nx = dx / d, ny = dy / d;
    const overlap = minD - d;
    const invA = a.invMass != null ? a.invMass : 1;
    const invB = b.invMass != null ? b.invMass : 1;
    const invSum = invA + invB;
    if (invSum === 0) return false;
    a.x -= nx * overlap * (invA / invSum);
    a.y -= ny * overlap * (invA / invSum);
    b.x += nx * overlap * (invB / invSum);
    b.y += ny * overlap * (invB / invSum);

    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return true;
    const e = restitution != null ? restitution : 0.9;
    const j = -(1 + e) * velAlongNormal / invSum;
    const ix = j * nx, iy = j * ny;
    a.vx -= ix * invA; a.vy -= iy * invA;
    b.vx += ix * invB; b.vy += iy * invB;
    return true;
  }

  function myDisplayName() {
    try { return (typeof PlayerProfile !== 'undefined' && PlayerProfile.data && PlayerProfile.data.name) || 'أنت'; }
    catch (e) { return 'أنت'; }
  }

  // ==========================================================================
  // 1. AIR HOCKEY (هوكي هوائي) — Substepped 2D elastic physics
  // ==========================================================================
  (() => {
    let root = null, screen = 'pick', playMode = 'bot', rafId = null, myRoleIdx = 0;
    const W = 360, H = 560, GOAL_W = 136, MAX_SCORE = 7;
    let state = null, pointers = {};

    function initState() {
      state = {
        scores: [0, 0], // [bottom/P0, top/P1]
        over: false,
        winner: null,
        pauseUntil: 0,
        lastMsg: 'اسحب مضربك لتسجيل الهدف!',
        puck: { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 16, invMass: 1 },
        mallets: [
          { x: W / 2, y: H - 72, px: W / 2, py: H - 72, vx: 0, vy: 0, r: 26, invMass: 0.3 }, // bottom P0
          { x: W / 2, y: 72, px: W / 2, py: 72, vx: 0, vy: 0, r: 26, invMass: 0.3 }          // top P1/Bot
        ]
      };
    }

    function resetPuck(towardIdx) {
      state.puck.x = W / 2;
      state.puck.y = towardIdx === 0 ? H * 0.58 : (towardIdx === 1 ? H * 0.42 : H / 2);
      state.puck.vx = 0; state.puck.vy = 0;
      state.pauseUntil = performance.now() + 600;
    }

    function stepBot(dt) {
      const m = state.mallets[1], p = state.puck;
      let tx = W / 2, ty = 64;
      if (p.y < H * 0.52) {
        if (p.vy > -1 && p.y > m.y) {
          tx = p.x; ty = p.y;
        } else {
          tx = clamp(p.x, 42, W - 42);
          ty = clamp(p.y - 24, 34, H / 2 - 34);
        }
      } else {
        tx = clamp(W / 2 + (p.x - W / 2) * 0.45, 76, W - 76);
        ty = 66;
      }
      const speed = 420;
      const dx = tx - m.x, dy = ty - m.y;
      const d = Math.hypot(dx, dy);
      if (d > 2) {
        const mv = Math.min(d, speed * dt);
        m.x += (dx / d) * mv;
        m.y += (dy / d) * mv;
      }
      m.x = clamp(m.x, m.r + 8, W - m.r - 8);
      m.y = clamp(m.y, m.r + 8, H / 2 - m.r - 4);
    }

    function stepPhysics(dt) {
      if (state.over) return;
      const now = performance.now();
      const m0 = state.mallets[0], m1 = state.mallets[1], p = state.puck;

      if (playMode === 'bot') stepBot(dt);

      // Mallet velocities from movement
      [m0, m1].forEach(m => {
        m.vx = (m.x - m.px) / Math.max(dt, 0.008);
        m.vy = (m.y - m.py) / Math.max(dt, 0.008);
        // Cap extreme teleport impulse
        const spd = Math.hypot(m.vx, m.vy);
        if (spd > 950) { m.vx = (m.vx / spd) * 950; m.vy = (m.vy / spd) * 950; }
        m.px = m.x; m.py = m.y;
      });

      if (now < state.pauseUntil) return;

      const isGuest = playMode === 'online' && myRoleIdx === 1;
      if (isGuest) return; // Host runs authoritative puck

      const sub = 4, sdt = dt / sub;
      const goalLeft = (W - GOAL_W) / 2, goalRight = (W + GOAL_W) / 2;

      for (let s = 0; s < sub; s++) {
        p.x += p.vx * sdt;
        p.y += p.vy * sdt;

        // Table friction
        const damp = Math.pow(0.84, sdt);
        p.vx *= damp; p.vy *= damp;

        // Left & right walls
        if (p.x - p.r < 8) { p.x = 8 + p.r; p.vx = Math.abs(p.vx) * 0.92; sfx.beep(260, 0.04, 'square', 0.04); }
        if (p.x + p.r > W - 8) { p.x = W - 8 - p.r; p.vx = -Math.abs(p.vx) * 0.92; sfx.beep(260, 0.04, 'square', 0.04); }

        // Top & bottom walls (except goal mouth)
        const inGoalX = p.x > goalLeft + p.r * 0.25 && p.x < goalRight - p.r * 0.25;
        if (p.y - p.r < 8) {
          if (inGoalX) {
            if (p.y < -4) {
              state.scores[0]++;
              sfx.beep(780, 0.16, 'triangle', 0.12);
              checkWin() || resetPuck(1);
              break;
            }
          } else {
            p.y = 8 + p.r; p.vy = Math.abs(p.vy) * 0.92; sfx.beep(260, 0.04, 'square', 0.04);
          }
        }
        if (p.y + p.r > H - 8) {
          if (inGoalX) {
            if (p.y > H + 4) {
              state.scores[1]++;
              sfx.beep(320, 0.18, 'sawtooth', 0.08);
              checkWin() || resetPuck(0);
              break;
            }
          } else {
            p.y = H - 8 - p.r; p.vy = -Math.abs(p.vy) * 0.92; sfx.beep(260, 0.04, 'square', 0.04);
          }
        }

        // Collide puck with mallets
        [m0, m1].forEach(m => {
          const hit = collideCircles(p, m, 0.92);
          if (hit) {
            // Keep mallet in its half
            m.x = clamp(m.x, m.r + 8, W - m.r - 8);
            if (m === m0) m.y = clamp(m.y, H / 2 + m.r + 4, H - m.r - 8);
            else m.y = clamp(m.y, m.r + 8, H / 2 - m.r - 4);
            // Boost slightly with mallet speed
            const pSpd = Math.hypot(p.vx, p.vy);
            if (pSpd > 860) { p.vx = (p.vx / pSpd) * 860; p.vy = (p.vy / pSpd) * 860; }
            sfx.beep(520, 0.05, 'triangle', 0.07);
          }
        });
      }
      // Update HUD scores
      const sb0 = document.getElementById('ahScore0'); if (sb0) sb0.textContent = state.scores[0];
      const sb1 = document.getElementById('ahScore1'); if (sb1) sb1.textContent = state.scores[1];
    }

    function checkWin() {
      if (state.scores[0] >= MAX_SCORE || state.scores[1] >= MAX_SCORE) {
        state.over = true;
        state.winner = state.scores[0] >= MAX_SCORE ? 0 : 1;
        const msg = playMode === 'bot'
          ? (state.winner === 0 ? '🏆 مبروك! كسبت الهوكي الهوائي!' : '😅 الكمبيوتر كسب الماتش، حاول تاني!')
          : `🏆 فاز اللاعب ${state.winner + 1} (${state.scores[0]} - ${state.scores[1]})!`;
        state.lastMsg = msg;
        showRoundEnd(msg);
        return true;
      }
      return false;
    }

    function drawTable(ctx) {
      // Metallic 3D frame
      const fg = ctx.createLinearGradient(0, 0, W, H);
      fg.addColorStop(0, '#38bdf8'); fg.addColorStop(0.5, '#0f172a'); fg.addColorStop(1, '#f43f5e');
      ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);

      // Inner ice surface with radial spotlight depth
      const ig = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, H * 0.6);
      ig.addColorStop(0, '#e0f2fe'); ig.addColorStop(0.55, '#bae6fd'); ig.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = ig; ctx.fillRect(8, 8, W - 16, H - 16);

      // Inner rim recess
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, W - 20, H - 20);

      // Subtle glossy ice diagonal sheen
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(W * 0.62, 8); ctx.lineTo(8, H * 0.42); ctx.closePath(); ctx.fill();

      // Center line & glowing circle
      ctx.strokeStyle = 'rgba(225,29,72,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(8, H / 2); ctx.lineTo(W - 8, H / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 52, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(56,189,248,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 44, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(W / 2, H / 2, 6, 0, Math.PI * 2); ctx.fill();

      // Faceoff dots
      [[82, 130], [W - 82, 130], [82, H - 130], [W - 82, H - 130]].forEach(([dx, dy]) => {
        ctx.strokeStyle = 'rgba(2,132,199,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(dx, dy, 22, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#0284c7'; ctx.beginPath(); ctx.arc(dx, dy, 4, 0, Math.PI * 2); ctx.fill();
      });

      // Goal creases & recessed dark mouths
      const gL = (W - GOAL_W) / 2;
      ctx.strokeStyle = 'rgba(2,132,199,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(W / 2, 8, GOAL_W / 2, 0, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, H - 8, GOAL_W / 2, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#020617';
      ctx.fillRect(gL, 0, GOAL_W, 12); ctx.fillRect(gL, H - 12, GOAL_W, 12);
      ctx.fillStyle = 'rgba(244,63,94,0.65)'; ctx.fillRect(gL + 2, 10, GOAL_W - 4, 3);
      ctx.fillStyle = 'rgba(56,189,248,0.65)'; ctx.fillRect(gL + 2, H - 13, GOAL_W - 4, 3);

      // Score watermark
      ctx.fillStyle = 'rgba(15,23,42,0.16)';
      ctx.font = 'bold 58px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(state.scores[1]), W / 2, H * 0.30);
      ctx.fillText(String(state.scores[0]), W / 2, H * 0.76);

      // 3D sculpted mallets
      [state.mallets[0], state.mallets[1]].forEach((m, i) => {
        // Grounded shadow
        ctx.fillStyle = 'rgba(2,6,23,0.36)';
        ctx.beginPath(); ctx.arc(m.x + 3, m.y + 6, m.r + 1, 0, Math.PI * 2); ctx.fill();
        // Outer base cylinder gradient
        const og = ctx.createRadialGradient(m.x - m.r * 0.3, m.y - m.r * 0.3, 2, m.x, m.y, m.r);
        if (i === 0) { og.addColorStop(0, '#93c5fd'); og.addColorStop(0.55, '#1d4ed8'); og.addColorStop(1, '#1e3a8a'); }
        else { og.addColorStop(0, '#fca5a5'); og.addColorStop(0.55, '#dc2626'); og.addColorStop(1, '#7f1d1d'); }
        ctx.fillStyle = og; ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
        // Inner raised handle knob
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.arc(m.x + 1, m.y + 3, m.r * 0.56, 0, Math.PI * 2); ctx.fill();
        const hg = ctx.createRadialGradient(m.x - 4, m.y - 5, 1, m.x, m.y, m.r * 0.52);
        hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, i === 0 ? '#3b82f6' : '#ef4444'); hg.addColorStop(1, i === 0 ? '#1e40af' : '#991b1b');
        ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 0.5, 0, Math.PI * 2); ctx.fill();
        // Glossy specular dot
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath(); ctx.ellipse(m.x - m.r * 0.18, m.y - m.r * 0.22, 4.5, 2.5, -0.5, 0, Math.PI * 2); ctx.fill();
      });

      // Puck with speed glow & 3D bevel
      const p = state.puck;
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > 180) {
        ctx.fillStyle = 'rgba(56,189,248,0.26)';
        ctx.beginPath(); ctx.arc(p.x - p.vx * 0.015, p.y - p.vy * 0.015, p.r * 1.15, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(2,6,23,0.4)';
      ctx.beginPath(); ctx.arc(p.x + 2, p.y + 5, p.r, 0, Math.PI * 2); ctx.fill();
      const pg = ctx.createRadialGradient(p.x - 5, p.y - 5, 1, p.x, p.y, p.r);
      pg.addColorStop(0, '#64748b'); pg.addColorStop(0.45, '#0f172a'); pg.addColorStop(1, '#020617');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.8; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.62, 0, Math.PI * 2); ctx.stroke();
    }

    function handleNet(d) {
      if (!d || !state) return;
      if (d.t === 'ah_sync' && myRoleIdx === 1) {
        state.puck.x = d.px; state.puck.y = d.py;
        state.mallets[0].x = d.m0x; state.mallets[0].y = d.m0y;
        state.scores = d.sc;
        if (d.over && !state.over) { state.over = true; state.winner = d.w; showRoundEnd(`النتيجة: ${d.sc[0]} - ${d.sc[1]}`); }
      } else if (d.t === 'ah_m1' && myRoleIdx === 0) {
        state.mallets[1].x = d.x; state.mallets[1].y = d.y;
      }
    }

    function startLoop() {
      stopLoop();
      const canvas = document.getElementById('ahCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      let last = performance.now(), syncAcc = 0;

      function tick(now) {
        if (screen !== 'play' || !document.getElementById('ahCanvas')) return;
        const dt = Math.min(0.033, (now - last) / 1000);
        last = now;
        stepPhysics(dt);
        drawTable(ctx);

        if (playMode === 'online') {
          syncAcc += dt;
          if (syncAcc >= 0.04) {
            syncAcc = 0;
            try {
              if (myRoleIdx === 0) NetRoom.send({ t: 'ah_sync', px: state.puck.x, py: state.puck.y, m0x: state.mallets[0].x, m0y: state.mallets[0].y, sc: state.scores, over: state.over, w: state.winner });
              else NetRoom.send({ t: 'ah_m1', x: state.mallets[1].x, y: state.mallets[1].y });
            } catch (e) {}
          }
        }
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }
    function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } }

    function render() {
      if (!root) return;
      stopLoop();
      if (screen === 'pick') {
        const opts = globalPlayMode === 'online'
          ? [{ id: 'online_2', label: '🌐 أونلاين (1 ضد 1)', desc: 'مباراة مباشرة على الإنترنت', icon: '🏒', primary: true }]
          : [
              { id: 'bot', label: '🤖 ضد الكمبيوتر', desc: 'أول لاعب يوصل 7 أهداف يكسب', icon: '🏒', primary: true },
              { id: 'duo', label: '👥 لاعبين (نفس الشاشة)', desc: 'شاشة مقسومة باللمس المتعدد', icon: '⚔️', primary: false }
            ];
        root.innerHTML = renderPlayerCountPicker('هوكي هوائي', '🏒', globalPlayMode, opts, 'airhockey');
        document.querySelectorAll('.pick-game-mode').forEach(b => b.addEventListener('click', () => {
          sfx.tap();
          const m = b.dataset.pickMode;
          if (m === 'online_2') { playMode = 'online'; screen = 'net'; NetRoom.cleanup(); }
          else { playMode = m; myRoleIdx = 0; screen = 'play'; initState(); }
          render();
        }));
        return;
      }
      if (screen === 'net') {
        root.innerHTML = NetRoom.renderRoomUI('هوكي هوائي', 'زوجي 2 لاعبين', 'airhockey');
        const cb = document.getElementById('nrCancelBtn'); if (cb) cb.addEventListener('click', () => { NetRoom.cleanup(); screen = 'pick'; render(); });
        const cr = document.getElementById('nrCreateBtn'); if (cr) cr.addEventListener('click', () => NetRoom.host('dw-ah-', document.getElementById('nrNameInp').value, 2, 2, {
          onStart: () => { myRoleIdx = 0; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        const jn = document.getElementById('nrJoinBtn'); if (jn) jn.addEventListener('click', () => NetRoom.join('dw-ah-', document.getElementById('nrNameInp').value, document.getElementById('nrCodeInp').value, {
          onStart: () => { myRoleIdx = 1; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        return;
      }

      root.innerHTML = `
        <div class="flex flex-col items-center gap-2 flex-1 justify-between py-1">
          <div class="w-full max-w-[360px] flex items-center justify-between px-3 py-1.5 rounded-2xl bg-slate-900/90 border border-sky-400/30 text-white text-xs font-black">
            <span class="text-rose-400">${playMode === 'bot' ? '🤖 الكمبيوتر' : 'لاعب 2'}: <b id="ahScore1">${state.scores[1]}</b></span>
            <button id="ahResetBtn" type="button" class="tap-btn px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black">🔄 جديد</button>
            <span class="text-sky-400">أنت: <b id="ahScore0">${state.scores[0]}</b></span>
          </div>
          <canvas id="ahCanvas" width="${W}" height="${H}" style="width:100%;max-width:360px;max-height:70vh;aspect-ratio:${W}/${H};border-radius:18px;border:3px solid #38bdf8;touch-action:none;"></canvas>
          <div class="text-[11px] font-bold text-slate-300">أول من يسجل ${MAX_SCORE} أهداف يفوز • اسحب المضرب باللمس</div>
        </div>`;

      document.getElementById('ahResetBtn').addEventListener('click', () => {
        sfx.tap(); initState();
        if (typeof EndRoundUI !== 'undefined') EndRoundUI.hide();
        render();
      });

      const canvas = document.getElementById('ahCanvas');
      const assign = (ev) => {
        const pt = getCanvasPos(canvas, ev.clientX, ev.clientY);
        let idx = pointers[ev.pointerId];
        if (idx == null) {
          if (playMode === 'bot') idx = 0;
          else if (playMode === 'online') idx = myRoleIdx;
          else idx = pt.y >= H / 2 ? 0 : 1;
          pointers[ev.pointerId] = idx;
        }
        const m = state.mallets[idx];
        m.x = clamp(pt.x, m.r + 8, W - m.r - 8);
        if (idx === 0) m.y = clamp(pt.y, H / 2 + m.r + 4, H - m.r - 8);
        else m.y = clamp(pt.y, m.r + 8, H / 2 - m.r - 4);
      };
      canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); assign(e); });
      canvas.addEventListener('pointermove', e => { if (pointers[e.pointerId] != null) assign(e); });
      const endP = e => { delete pointers[e.pointerId]; };
      canvas.addEventListener('pointerup', endP);
      canvas.addEventListener('pointercancel', endP);

      startLoop();
    }

    registerGame({
      id: 'airhockey', title: 'هوكي هوائي', subtitle: 'فيزياء سريعة 60fps • ضد الكمبيوتر أو 2 على نفس الشاشة',
      icon: '🏒', badge: 'جديد 🔥', category: 'action', bgClass: 'bg-sky-600/20 border border-sky-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { stopLoop(); pointers = {}; NetRoom.cleanup(); root = null; }
    });
  })();

  // ==========================================================================
  // 2. CARROM (كيرم) — 19 pieces (Queen + 9 White + 9 Black) + exact rules
  // ==========================================================================
  (() => {
    let root = null, screen = 'pick', playMode = 'bot', rafId = null, myRoleIdx = 0;
    const S = 360, POCKET_R = 20, DISC_R = 11, STRIKER_R = 14;
    const POCKETS = [[20, 20], [S - 20, 20], [20, S - 20], [S - 20, S - 20]];
    const BASE_Y = [S - 66, 66];
    let st = null, drag = null, botTimer = null;

    function makePieces() {
      const cx = S / 2, cy = S / 2, d = DISC_R * 2.08;
      const pieces = [{ id: 'Q', color: 'red', x: cx, y: cy, vx: 0, vy: 0, r: DISC_R, invMass: 1, alive: true }];
      // Inner ring (6 alternating)
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        pieces.push({ id: 'i' + i, color: i % 2 === 0 ? 'white' : 'black', x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, vx: 0, vy: 0, r: DISC_R, invMass: 1, alive: true });
      }
      // Outer ring (12 alternating)
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        const rad = i % 2 === 0 ? d * 2 : d * 1.732;
        pieces.push({ id: 'o' + i, color: i % 2 === 0 ? 'white' : 'black', x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad, vx: 0, vy: 0, r: DISC_R, invMass: 1, alive: true });
      }
      return pieces;
    }

    function initState() {
      st = {
        pieces: makePieces(),
        striker: { x: S / 2, y: BASE_Y[0], vx: 0, vy: 0, r: STRIKER_R, invMass: 0.72 },
        turn: 0, // 0 = white (bottom), 1 = black (top)
        phase: 'aim', // aim | moving | over
        pocketed: [0, 0],
        queenOwner: null, // null | 'pending_0' | 'pending_1' | 0 | 1
        shotEvents: [],
        msg: 'دور الأبيض: اسحب المضرب للخلف وصوّب!',
        winner: null
      };
    }

    function placeStrikerOnBaseline(x) {
      st.striker.x = clamp(x, 76, S - 76);
      st.striker.y = BASE_Y[st.turn];
      st.striker.vx = 0; st.striker.vy = 0;
    }

    function returnPieceToCenter(color) {
      const dead = st.pieces.find(p => !p.alive && p.color === color);
      if (dead) {
        dead.alive = true; dead.vx = 0; dead.vy = 0;
        dead.x = S / 2 + (Math.random() - 0.5) * 16;
        dead.y = S / 2 + (Math.random() - 0.5) * 16;
      }
    }

    function endShot() {
      const myCol = st.turn === 0 ? 'white' : 'black';
      const gotOwn = st.shotEvents.includes(myCol);
      const gotRed = st.shotEvents.includes('red');
      const foul = st.shotEvents.includes('striker');
      let keepTurn = false;

      if (foul) {
        st.msg = 'فاول! المضرب وقع — ترجع قطعة للمنتصف';
        if (st.pocketed[st.turn] > 0) { st.pocketed[st.turn]--; returnPieceToCenter(myCol); }
        if (st.queenOwner === 'pending_' + st.turn) { st.queenOwner = null; returnPieceToCenter('red'); }
      } else {
        if (gotRed) {
          if (gotOwn) { st.queenOwner = st.turn; st.msg = '🔥 الملكة اتغطّت بنجاح! +3 نقط'; keepTurn = true; }
          else { st.queenOwner = 'pending_' + st.turn; st.msg = '👑 الملكة وقعت! غطّيها بقطعة من لونك الدور الجاي'; keepTurn = true; }
        } else if (st.queenOwner === 'pending_' + st.turn) {
          if (gotOwn) { st.queenOwner = st.turn; st.msg = '👑 مبروك! غطّيت الملكة!'; keepTurn = true; }
          else { st.queenOwner = null; returnPieceToCenter('red'); st.msg = 'مغطّتش الملكة — رجعت للمنتصف'; }
        } else if (gotOwn) {
          keepTurn = true;
          st.msg = '🎯 ضربة ممتازة! العب تاني';
        }
      }

      const wLeft = st.pieces.filter(p => p.alive && p.color === 'white').length;
      const bLeft = st.pieces.filter(p => p.alive && p.color === 'black').length;
      if (wLeft === 0 || bLeft === 0) {
        st.phase = 'over';
        st.winner = wLeft === 0 ? 0 : 1;
        const msg = st.winner === 0
          ? `🏆 فاز الأبيض${st.queenOwner === 0 ? ' مع الملكة (+3)' : ''}!`
          : `🏆 فاز الأسود${st.queenOwner === 1 ? ' مع الملكة (+3)' : ''}!`;
        st.msg = msg;
        showRoundEnd(msg);
        updateHud();
        return;
      }

      if (!keepTurn) st.turn = st.turn === 0 ? 1 : 0;
      st.phase = 'aim';
      st.shotEvents = [];
      placeStrikerOnBaseline(S / 2);
      if (!keepTurn) st.msg = `دور ${st.turn === 0 ? 'الأبيض' : 'الأسود'}`;
      updateHud();

      if (playMode === 'bot' && st.turn === 1 && st.phase === 'aim') {
        botTimer = setTimeout(botShoot, 750);
      }
    }

    function shoot(vx, vy) {
      if (st.phase !== 'aim') return;
      st.striker.vx = vx; st.striker.vy = vy;
      st.shotEvents = [];
      st.phase = 'moving';
      sfx.beep(440, 0.06, 'triangle', 0.08);
    }

    function botShoot() {
      if (!st || st.phase !== 'aim' || st.turn !== 1) return;
      const targets = st.pieces.filter(p => p.alive && (p.color === 'black' || p.color === 'red'));
      if (!targets.length) return;
      let best = targets[0], bestDist = 1e9, bestPocket = POCKETS[0];
      targets.forEach(t => {
        POCKETS.forEach(pk => {
          const d = dist(t.x, t.y, pk[0], pk[1]);
          if (d < bestDist) { bestDist = d; best = t; bestPocket = pk; }
        });
      });
      const sx = clamp(best.x + (Math.random() - 0.5) * 40, 82, S - 82);
      placeStrikerOnBaseline(sx);
      const dx = best.x - st.striker.x, dy = best.y - st.striker.y;
      const len = Math.hypot(dx, dy) || 1;
      const pwr = clamp(420 + bestDist * 1.1, 440, 740);
      shoot((dx / len) * pwr, (dy / len) * pwr);
      if (playMode === 'online') NetRoom.send({ t: 'cr_shoot', sx, vx: st.striker.vx, vy: st.striker.vy });
    }

    function stepPhysics(dt) {
      if (st.phase !== 'moving') return;
      const sub = 4, sdt = dt / sub;
      const active = [st.striker, ...st.pieces.filter(p => p.alive)];

      for (let s = 0; s < sub; s++) {
        for (const o of active) {
          o.x += o.vx * sdt; o.y += o.vy * sdt;
          const damp = Math.pow(0.18, sdt);
          o.vx *= damp; o.vy *= damp;
          if (Math.abs(o.vx) < 3) o.vx = 0;
          if (Math.abs(o.vy) < 3) o.vy = 0;

          // Cushions
          if (o.x - o.r < 16) { o.x = 16 + o.r; o.vx = Math.abs(o.vx) * 0.82; }
          if (o.x + o.r > S - 16) { o.x = S - 16 - o.r; o.vx = -Math.abs(o.vx) * 0.82; }
          if (o.y - o.r < 16) { o.y = 16 + o.r; o.vy = Math.abs(o.vy) * 0.82; }
          if (o.y + o.r > S - 16) { o.y = S - 16 - o.r; o.vy = -Math.abs(o.vy) * 0.82; }

          // Pockets
          for (const pk of POCKETS) {
            if (dist(o.x, o.y, pk[0], pk[1]) < POCKET_R + 3) {
              if (o === st.striker) {
                if (!st.shotEvents.includes('striker')) st.shotEvents.push('striker');
                o.vx = 0; o.vy = 0; o.x = -100; o.y = -100;
              } else if (o.alive) {
                o.alive = false; o.vx = 0; o.vy = 0;
                st.shotEvents.push(o.color);
                if (o.color === 'white') st.pocketed[0]++;
                else if (o.color === 'black') st.pocketed[1]++;
                sfx.beep(720, 0.1, 'sine', 0.1);
              }
              break;
            }
          }
        }
        // Disc-disc collisions
        for (let i = 0; i < active.length; i++) {
          for (let j = i + 1; j < active.length; j++) {
            const a = active[i], b = active[j];
            if ((a.alive === false) || (b.alive === false)) continue;
            if (collideCircles(a, b, 0.88)) sfx.beep(980, 0.025, 'triangle', 0.04);
          }
        }
      }

      const moving = active.some(o => (o.alive !== false) && (Math.abs(o.vx) > 4 || Math.abs(o.vy) > 4));
      if (!moving) endShot();
    }

    function drawBoard(ctx) {
      // Rich mahogany 3D frame
      const fg = ctx.createLinearGradient(0, 0, S, S);
      fg.addColorStop(0, '#7c3f12'); fg.addColorStop(0.5, '#451a03'); fg.addColorStop(1, '#290f02');
      ctx.fillStyle = fg; ctx.fillRect(0, 0, S, S);

      // Gold brass corner accents
      ctx.fillStyle = '#d97706';
      [[0,0],[S-26,0],[0,S-26],[S-26,S-26]].forEach(([x,y]) => ctx.fillRect(x,y,26,26));

      // Polished warm plywood board with radial sheen
      const bg = ctx.createRadialGradient(S * 0.42, S * 0.38, 12, S / 2, S / 2, S * 0.65);
      bg.addColorStop(0, '#fef3c7'); bg.addColorStop(0.55, '#f1d39b'); bg.addColorStop(1, '#d6a461');
      ctx.fillStyle = bg; ctx.fillRect(16, 16, S - 32, S - 32);

      // Subtle horizontal wood grain lines
      ctx.strokeStyle = 'rgba(120,53,15,0.06)'; ctx.lineWidth = 1;
      for (let y = 24; y < S - 16; y += 12) { ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(S - 16, y); ctx.stroke(); }

      // Inner recessed bevel shadow
      ctx.strokeStyle = 'rgba(69,26,3,0.45)'; ctx.lineWidth = 3;
      ctx.strokeRect(17, 17, S - 34, S - 34);

      // Diagonal arrows pointing to corner pockets
      ctx.strokeStyle = 'rgba(120,53,15,0.4)'; ctx.lineWidth = 1.6;
      [[64,64,120,120],[S-64,64,S-120,120],[64,S-64,120,S-120],[S-64,S-64,S-120,S-120]].forEach(([x1,y1,x2,y2]) => {
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      });

      // Ornate center mandala circle
      ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 48, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 42, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(185,28,28,0.22)';
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 16, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 1.5; ctx.stroke();

      // Baselines with glossy red end-circles
      [BASE_Y[0], BASE_Y[1]].forEach(y => {
        ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(76, y - 6); ctx.lineTo(S - 76, y - 6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(76, y + 6); ctx.lineTo(S - 76, y + 6); ctx.stroke();
        [76, S - 76].forEach(x => {
          const eg = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
          eg.addColorStop(0, '#fca5a5'); eg.addColorStop(0.5, '#dc2626'); eg.addColorStop(1, '#7f1d1d');
          ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 1.2; ctx.stroke();
        });
      });

      // Recessed corner pockets with rim shadow
      POCKETS.forEach(pk => {
        ctx.fillStyle = '#020617';
        ctx.beginPath(); ctx.arc(pk[0], pk[1], POCKET_R + 1, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath(); ctx.arc(pk[0], pk[1], POCKET_R * 0.6, 0, Math.PI * 2); ctx.fill();
      });

      // 3D sculpted coins with drop shadow & specular highlight
      st.pieces.forEach(p => {
        if (!p.alive) return;
        ctx.fillStyle = 'rgba(41,15,2,0.34)';
        ctx.beginPath(); ctx.arc(p.x + 1.8, p.y + 3.2, p.r, 0, Math.PI * 2); ctx.fill();
        const cg = ctx.createRadialGradient(p.x - 3.5, p.y - 3.5, 1, p.x, p.y, p.r);
        if (p.color === 'red') { cg.addColorStop(0, '#fda4af'); cg.addColorStop(0.45, '#dc2626'); cg.addColorStop(1, '#7f1d1d'); }
        else if (p.color === 'white') { cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.6, '#fef3c7'); cg.addColorStop(1, '#b45309'); }
        else { cg.addColorStop(0, '#64748b'); cg.addColorStop(0.45, '#1e293b'); cg.addColorStop(1, '#020617'); }
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = p.color === 'black' ? '#94a3b8' : '#78350f'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.56, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath(); ctx.arc(p.x - 3, p.y - 3, 2.2, 0, Math.PI * 2); ctx.fill();
      });

      // 3D glossy striker disc
      if (st.striker.x > 0) {
        ctx.fillStyle = 'rgba(2,6,23,0.38)';
        ctx.beginPath(); ctx.arc(st.striker.x + 2, st.striker.y + 4, st.striker.r, 0, Math.PI * 2); ctx.fill();
        const sg = ctx.createRadialGradient(st.striker.x - 4, st.striker.y - 4, 1, st.striker.x, st.striker.y, st.striker.r);
        sg.addColorStop(0, '#e0f2fe'); sg.addColorStop(0.45, '#0284c7'); sg.addColorStop(1, '#0c4a6e');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(st.striker.x, st.striker.y, st.striker.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.beginPath(); ctx.arc(st.striker.x, st.striker.y, st.striker.r * 0.52, 0, Math.PI * 2); ctx.stroke();
      }

      // Aim trajectory line with power glow
      if (drag && st.phase === 'aim') {
        const dx = st.striker.x - drag.x, dy = st.striker.y - drag.y;
        const len = Math.min(Math.hypot(dx, dy), 110);
        const nx = dx / (Math.hypot(dx, dy) || 1), ny = dy / (Math.hypot(dx, dy) || 1);
        ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 4; ctx.setLineDash([7, 5]);
        ctx.beginPath(); ctx.moveTo(st.striker.x, st.striker.y); ctx.lineTo(st.striker.x + nx * len * 1.4, st.striker.y + ny * len * 1.4); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    function updateHud() {
      const m = document.getElementById('crMsg'); if (m) m.textContent = st.msg;
      const w = document.getElementById('crW'); if (w) w.textContent = st.pocketed[0];
      const b = document.getElementById('crB'); if (b) b.textContent = st.pocketed[1];
    }

    function handleNet(d) {
      if (d && d.t === 'cr_shoot' && st && st.phase === 'aim') {
        placeStrikerOnBaseline(d.sx);
        shoot(d.vx, d.vy);
      }
    }

    function startLoop() {
      stopLoop();
      const canvas = document.getElementById('crCanvas'); if (!canvas) return;
      const ctx = canvas.getContext('2d');
      let last = performance.now();
      function tick(now) {
        if (screen !== 'play' || !document.getElementById('crCanvas')) return;
        const dt = Math.min(0.033, (now - last) / 1000); last = now;
        stepPhysics(dt);
        drawBoard(ctx);
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }
    function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } clearTimeout(botTimer); }

    function render() {
      if (!root) return;
      stopLoop();
      if (screen === 'pick') {
        const opts = globalPlayMode === 'online'
          ? [{ id: 'online_2', label: '🌐 أونلاين (1 ضد 1)', desc: 'نفس القوانين والملكة أونلاين', icon: '🎯', primary: true }]
          : [
              { id: 'bot', label: '🤖 ضد الكمبيوتر', desc: 'أنت الأبيض • الكمبيوتر الأسود', icon: '🎯', primary: true },
              { id: 'duo', label: '👥 لاعبين (نفس التليفون)', desc: 'تبادل الأدوار بقانون الملكة', icon: '⚔️', primary: false }
            ];
        root.innerHTML = renderPlayerCountPicker('كيرم', '🎯', globalPlayMode, opts, 'carrom');
        document.querySelectorAll('.pick-game-mode').forEach(b => b.addEventListener('click', () => {
          sfx.tap();
          const m = b.dataset.pickMode;
          if (m === 'online_2') { playMode = 'online'; screen = 'net'; NetRoom.cleanup(); }
          else { playMode = m; myRoleIdx = 0; screen = 'play'; initState(); }
          render();
        }));
        return;
      }
      if (screen === 'net') {
        root.innerHTML = NetRoom.renderRoomUI('كيرم', 'زوجي 2 لاعبين', 'carrom');
        const cb = document.getElementById('nrCancelBtn'); if (cb) cb.addEventListener('click', () => { NetRoom.cleanup(); screen = 'pick'; render(); });
        const cr = document.getElementById('nrCreateBtn'); if (cr) cr.addEventListener('click', () => NetRoom.host('dw-cr-', document.getElementById('nrNameInp').value, 2, 2, {
          onStart: () => { myRoleIdx = 0; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        const jn = document.getElementById('nrJoinBtn'); if (jn) jn.addEventListener('click', () => NetRoom.join('dw-cr-', document.getElementById('nrNameInp').value, document.getElementById('nrCodeInp').value, {
          onStart: () => { myRoleIdx = 1; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        return;
      }

      root.innerHTML = `
        <div class="flex flex-col items-center gap-2 flex-1 justify-between py-1">
          <div class="w-full max-w-[360px] flex items-center justify-between px-3 py-1.5 rounded-2xl bg-slate-900/90 border border-amber-400/30 text-white text-xs font-black">
            <span>⚫ الأسود: <b id="crB">${st.pocketed[1]}</b>/9</span>
            <button id="crResetBtn" type="button" class="tap-btn px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black">🔄 جديد</button>
            <span>⚪ الأبيض: <b id="crW">${st.pocketed[0]}</b>/9</span>
          </div>
          <div id="crMsg" class="text-xs font-black text-amber-200 text-center">${st.msg}</div>
          <canvas id="crCanvas" width="${S}" height="${S}" style="width:100%;max-width:360px;aspect-ratio:1/1;border-radius:16px;border:3px solid #b45309;touch-action:none;"></canvas>
          <div class="w-full max-w-[340px] flex items-center gap-2 px-2">
            <span class="text-[10px] font-bold text-slate-300">مكان المضرب</span>
            <input id="crSlide" type="range" min="76" max="${S - 76}" value="${S / 2}" class="flex-1 accent-amber-500"/>
          </div>
          <div class="text-[10px] font-bold text-slate-400">اسحب من المضرب للخلف للتصويب والضرب • غطّي الملكة الحمراء!</div>
        </div>`;

      document.getElementById('crResetBtn').addEventListener('click', () => { sfx.tap(); initState(); if (typeof EndRoundUI !== 'undefined') EndRoundUI.hide(); render(); });
      document.getElementById('crSlide').addEventListener('input', e => {
        if (st.phase === 'aim' && (playMode !== 'online' || st.turn === myRoleIdx)) placeStrikerOnBaseline(Number(e.target.value));
      });

      const canvas = document.getElementById('crCanvas');
      const canAim = () => st.phase === 'aim' && (playMode !== 'bot' || st.turn === 0) && (playMode !== 'online' || st.turn === myRoleIdx);
      canvas.addEventListener('pointerdown', e => {
        if (!canAim()) return;
        const pt = getCanvasPos(canvas, e.clientX, e.clientY);
        if (dist(pt.x, pt.y, st.striker.x, st.striker.y) < 38) {
          canvas.setPointerCapture(e.pointerId);
          drag = pt;
        }
      });
      canvas.addEventListener('pointermove', e => { if (drag) drag = getCanvasPos(canvas, e.clientX, e.clientY); });
      canvas.addEventListener('pointerup', () => {
        if (!drag) return;
        const dx = st.striker.x - drag.x, dy = st.striker.y - drag.y;
        const len = Math.hypot(dx, dy);
        drag = null;
        if (len > 14) {
          const pwr = Math.min(len * 7.5, 820);
          const vx = (dx / len) * pwr, vy = (dy / len) * pwr;
          if (playMode === 'online') NetRoom.send({ t: 'cr_shoot', sx: st.striker.x, vx, vy });
          shoot(vx, vy);
        }
      });

      startLoop();
    }

    registerGame({
      id: 'carrom', title: 'كيرم', subtitle: 'لوح خشبي • قانون الملكة الحمراء والفاولات',
      icon: '🎯', badge: 'جديد 🔥', category: 'board', bgClass: 'bg-amber-600/20 border border-amber-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { stopLoop(); NetRoom.cleanup(); root = null; }
    });
  })();

  // ==========================================================================
  // 3. PENALTY SHOOTOUT (ضربات جزاء) — Realistic Stadium, Articulated Keeper & Physics
  // ==========================================================================
  (() => {
    let root = null, screen = 'pick', playMode = 'bot', myRoleIdx = 0, st = null, animId = null, idleId = null;
    const W = 360, H = 300;
    const GOAL = { left: 42, right: W - 42, top: 64, bottom: 192 };
    const BALL_HOME = { x: W / 2, y: H - 28, r: 14 };
    let swipe = null;

    function initState() {
      swipe = null;
      st = {
        round: 0,
        score: [0, 0],
        history: [[], []],
        over: false,
        busy: false,
        msg: 'اسحب صباعك من الكورة ناحية الزاوية لتحديد التسديدة!',
        myPick: null,
        oppPick: null
      };
    }

    function swipeToGoalTarget(sx, sy, cx, cy) {
      const dx = cx - sx, dy = cy - sy;
      const rawX = W / 2 + dx * 1.65;
      const up = Math.max(0, -dy);
      const rawY = clamp(GOAL.bottom - 16 - up * 1.15, GOAL.top - 14, GOAL.bottom - 10);
      return { x: clamp(rawX, GOAL.left - 22, GOAL.right + 22), y: rawY };
    }

    function swipeToKeeperDive(sx, sy, cx, cy) {
      const dx = cx - sx, dy = cy - sy;
      return {
        x: clamp(W / 2 + dx * 1.65, GOAL.left + 22, GOAL.right - 22),
        y: clamp(154 + dy * 0.55, GOAL.top + 38, GOAL.bottom - 18)
      };
    }

    function drawRealisticKeeper(ctx, cx, cy, leanRad, reach, phaseT, diveDir) {
      const isIdle = Math.abs(leanRad) < 0.08 && reach < 0.1;
      const sway = isIdle ? Math.sin(phaseT * 4.2) * 5 : 0;
      const bob = isIdle ? Math.abs(Math.sin(phaseT * 4.2)) * 2.5 : 0;
      const kx = cx + sway, ky = cy + bob;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(kx, GOAL.bottom + 4, 22 + Math.abs(leanRad) * 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(leanRad);

      // Articulated legs + socks + cleats
      const legSpread = isIdle ? 11 : 9 + reach * 5;
      const kickShift = diveDir * reach * 6;
      // Left leg
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(-legSpread, 25); ctx.stroke();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-legSpread, 25); ctx.lineTo(-legSpread - kickShift * 0.5, 36); ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.ellipse(-legSpread - kickShift * 0.5, 38, 6.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
      // Right leg
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(6, 12); ctx.lineTo(legSpread, 25); ctx.stroke();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(legSpread, 25); ctx.lineTo(legSpread - kickShift * 0.5, 36); ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.ellipse(legSpread - kickShift * 0.5, 38, 6.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();

      // Athletic shorts
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-13, 6, 26, 13, 4); else ctx.rect(-13, 6, 26, 13);
      ctx.fill();

      // Keeper jersey (3D shaded neon lime/gold gradient)
      const jg = ctx.createLinearGradient(-14, -20, 14, 10);
      jg.addColorStop(0, '#fef08a'); jg.addColorStop(0.5, '#eab308'); jg.addColorStop(1, '#a16207');
      ctx.fillStyle = jg;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-14, -18, 28, 27, 7); else ctx.rect(-14, -18, 28, 27);
      ctx.fill();
      ctx.strokeStyle = '#713f12'; ctx.lineWidth = 1.2; ctx.stroke();
      // Jersey number
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('1', 0, -1);

      // Articulated outstretched arms with elbow bend
      const armReachX = isIdle ? 21 : 18 + reach * 16;
      const armReachY = isIdle ? -4 + Math.sin(phaseT * 4.2) * 2 : -26 - reach * 8;
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 6.5; ctx.lineCap = 'round';
      // Left arm
      ctx.beginPath(); ctx.moveTo(-12, -13); ctx.quadraticCurveTo(-armReachX * 0.72, -14, -armReachX, armReachY); ctx.stroke();
      // Right arm
      ctx.beginPath(); ctx.moveTo(12, -13); ctx.quadraticCurveTo(armReachX * 0.72, -14, armReachX, armReachY); ctx.stroke();

      // Realistic padded goalkeeper gloves
      [[-armReachX, armReachY], [armReachX, armReachY]].forEach(([gx, gy]) => {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.ellipse(gx, gy, 7, 8, leanRad * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(gx, gy + 1, 2.5, 0, Math.PI * 2); ctx.fill();
      });

      // Neck & head
      ctx.fillStyle = '#e8b98a';
      ctx.fillRect(-3.5, -23, 7, 6);
      ctx.fillStyle = '#f1c27d';
      ctx.beginPath(); ctx.arc(0, -30, 10, 0, Math.PI * 2); ctx.fill();
      // Hair
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.arc(0, -33, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      // Eyes
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4.5, -31, 2, 2);
      ctx.fillRect(2.5, -31, 2, 2);

      ctx.restore();
    }

    function drawStriker(ctx, kickT) {
      // Subtle translucent back-view striker kicking from penalty spot area
      if (kickT <= 0) return;
      const sx = W / 2 - 22 + kickT * 10;
      const sy = H - 8 - kickT * 12;
      ctx.save();
      ctx.globalAlpha = 0.85 * (1 - kickT * 0.65);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(sx, sy + 4, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
      // Leg swing
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy - 16); ctx.lineTo(sx + 8 + kickT * 12, sy - 2 - kickT * 10); ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sx - 9, sy - 34, 18, 22, 5) : ctx.rect(sx - 9, sy - 34, 18, 22); ctx.fill();
      ctx.fillStyle = '#f1c27d';
      ctx.beginPath(); ctx.arc(sx, sy - 41, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawScene(ballX, ballY, ballR, ballSpin, kX, kY, kLean, kReach, kDir, flash, preview, phaseT, netRipple, kickT) {
      const c = document.getElementById('penCanvas'); if (!c) return;
      const ctx = c.getContext('2d');

      // Night stadium sky
      const sky = ctx.createLinearGradient(0, 0, 0, 128);
      sky.addColorStop(0, '#020617'); sky.addColorStop(0.55, '#0f172a'); sky.addColorStop(1, '#1e3a5f');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 130);

      // Tiered stadium crowd stands
      ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 74, W, 56);
      for (let row = 0; row < 4; row++) {
        const y = 80 + row * 12;
        for (let x = 6; x < W - 4; x += 9) {
          const seed = (x * 13 + row * 29) % 7;
          ctx.fillStyle = seed === 0 ? '#f87171' : (seed === 1 ? '#facc15' : (seed === 2 ? '#38bdf8' : (seed === 3 ? '#e2e8f0' : '#475569')));
          ctx.fillRect(x, y, 5, 6);
        }
      }

      // Floodlight beams & towers
      [[34, 16], [W - 34, 16]].forEach(([fx, fy]) => {
        const beam = ctx.createRadialGradient(fx, fy, 3, fx, fy, 135);
        beam.addColorStop(0, 'rgba(254,249,195,0.6)'); beam.addColorStop(0.45, 'rgba(254,240,138,0.12)'); beam.addColorStop(1, 'rgba(254,240,138,0)');
        ctx.fillStyle = beam; ctx.beginPath(); ctx.arc(fx, fy, 135, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef9c3'; ctx.fillRect(fx - 10, fy - 4, 20, 7);
      });

      // Stadium LED ad boards
      ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 128, W, 14);
      ctx.fillStyle = '#0284c7'; ctx.fillRect(8, 130, 80, 10);
      ctx.fillStyle = '#d97706'; ctx.fillRect(96, 130, 74, 10);
      ctx.fillStyle = '#16a34a'; ctx.fillRect(178, 130, 86, 10);
      ctx.fillStyle = '#dc2626'; ctx.fillRect(272, 130, 80, 10);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 6.5px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('EL D5LA2', 48, 137.5); ctx.fillText('CUP 2026', 133, 137.5); ctx.fillText('LIVE HD', 221, 137.5); ctx.fillText('GOAL!', 312, 137.5);

      // Perspective grass pitch with mowed stripes
      const gg = ctx.createLinearGradient(0, 142, 0, H);
      gg.addColorStop(0, '#14532d'); gg.addColorStop(0.45, '#16a34a'); gg.addColorStop(1, '#15803d');
      ctx.fillStyle = gg; ctx.fillRect(0, 142, W, H - 142);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(0, 142 + i * 23, W, 23);
      }

      // Penalty box lines & spot
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, GOAL.bottom); ctx.lineTo(W, GOAL.bottom); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(22, GOAL.bottom); ctx.lineTo(0, H);
      ctx.moveTo(W - 22, GOAL.bottom); ctx.lineTo(W, H);
      ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(W / 2, H - 22, 8.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();

      // Goal 3D depth box + rippling diamond net
      const backInset = 18;
      ctx.fillStyle = 'rgba(2,6,23,0.42)';
      ctx.fillRect(GOAL.left, GOAL.top, GOAL.right - GOAL.left, GOAL.bottom - GOAL.top);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
      for (let x = GOAL.left + 12; x < GOAL.right; x += 14) {
        const rip = netRipple ? Math.sin((x - GOAL.left) * 0.08 + phaseT * 20) * netRipple * 6 : 0;
        ctx.beginPath(); ctx.moveTo(x, GOAL.top); ctx.lineTo(x + rip, GOAL.bottom - backInset * 0.4); ctx.stroke();
      }
      for (let y = GOAL.top + 12; y < GOAL.bottom; y += 14) {
        const rip = netRipple ? Math.sin(y * 0.1 + phaseT * 22) * netRipple * 5 : 0;
        ctx.beginPath(); ctx.moveTo(GOAL.left, y); ctx.lineTo(GOAL.right, y + rip); ctx.stroke();
      }
      // Inner depth side bars
      ctx.strokeStyle = 'rgba(203,213,225,0.55)'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(GOAL.left, GOAL.top); ctx.lineTo(GOAL.left + backInset, GOAL.top + 10);
      ctx.moveTo(GOAL.right, GOAL.top); ctx.lineTo(GOAL.right - backInset, GOAL.top + 10);
      ctx.lineTo(GOAL.left + backInset, GOAL.top + 10);
      ctx.stroke();

      // 3D cylindrical goalposts
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 9;
      ctx.strokeRect(GOAL.left, GOAL.top, GOAL.right - GOAL.left, GOAL.bottom - GOAL.top);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 5;
      ctx.strokeRect(GOAL.left, GOAL.top, GOAL.right - GOAL.left, GOAL.bottom - GOAL.top);

      // Realistic articulated goalkeeper
      drawRealisticKeeper(ctx, kX, kY, kLean, kReach, phaseT || 0, kDir || 0);

      // Swipe aim trajectory preview
      if (preview && preview.kind === 'shoot') {
        const inside = preview.tx >= GOAL.left + 8 && preview.tx <= GOAL.right - 8 && preview.ty >= GOAL.top + 6;
        ctx.strokeStyle = inside ? '#fde047' : '#fb7185';
        ctx.lineWidth = 3.5; ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(BALL_HOME.x, BALL_HOME.y);
        ctx.quadraticCurveTo((BALL_HOME.x + preview.tx) / 2, Math.min(BALL_HOME.y, preview.ty) - 30, preview.tx, preview.ty);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = inside ? 'rgba(250,204,21,0.32)' : 'rgba(244,63,94,0.38)';
        ctx.beginPath(); ctx.arc(preview.tx, preview.ty, 14, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = inside ? '#fef08a' : '#fda4af'; ctx.lineWidth = 2; ctx.stroke();
      } else if (preview && preview.kind === 'keep') {
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4; ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(W / 2, 154); ctx.lineTo(preview.tx, preview.ty); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(56,189,248,0.4)';
        ctx.beginPath(); ctx.arc(preview.tx, preview.ty, 15, 0, Math.PI * 2); ctx.fill();
      }

      // 3D spinning soccer ball
      ctx.fillStyle = 'rgba(0,0,0,0.36)';
      ctx.beginPath(); ctx.ellipse(ballX + 2, ballY + ballR * 0.9, ballR * 0.85, ballR * 0.34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.translate(ballX, ballY);
      ctx.rotate(ballSpin || 0);
      const bg = ctx.createRadialGradient(-ballR * 0.35, -ballR * 0.35, 1, 0, 0, ballR);
      bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.7, '#e2e8f0'); bg.addColorStop(1, '#64748b');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, ballR, 0, Math.PI * 2); ctx.fill();
      // Pentagon seam panels
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(0, 0, ballR * 0.28, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        ctx.beginPath(); ctx.arc(Math.cos(a) * ballR * 0.68, Math.sin(a) * ballR * 0.68, ballR * 0.16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(0, 0, ballR, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Striker follow-through silhouette
      drawStriker(ctx, kickT || 0);

      if (flash) {
        ctx.fillStyle = flash === 'G' ? 'rgba(34,197,94,0.28)' : 'rgba(239,68,68,0.28)';
        ctx.fillRect(0, 0, W, H);
      }
    }

    function startIdle() {
      if (idleId) cancelAnimationFrame(idleId);
      function tick(now) {
        if (screen !== 'play' || !st || st.busy || !document.getElementById('penCanvas')) return;
        drawScene(BALL_HOME.x, BALL_HOME.y, BALL_HOME.r, 0, W / 2, 156, 0, 0, 0, null, swipe, now / 1000, 0, 0);
        idleId = requestAnimationFrame(tick);
      }
      idleId = requestAnimationFrame(tick);
    }

    function resolveKick(shotPt, divePt) {
      st.busy = true;
      if (idleId) { cancelAnimationFrame(idleId); idleId = null; }
      const inFrame = shotPt.x >= GOAL.left + 6 && shotPt.x <= GOAL.right - 6 && shotPt.y >= GOAL.top + 4 && shotPt.y <= GOAL.bottom;
      const saveDist = dist(shotPt.x, shotPt.y, divePt.x, divePt.y);
      const saved = inFrame && saveDist <= 46;
      const missed = !inFrame;
      const start = performance.now();
      const shooterIsP0 = st.round % 2 === 0;
      const dir = divePt.x < W / 2 - 14 ? -1 : (divePt.x > W / 2 + 14 ? 1 : 0);

      function step(now) {
        const t = Math.min(1, (now - start) / 580);
        const ease = 1 - Math.pow(1 - t, 2);
        const kX = W / 2 + (divePt.x - W / 2) * Math.min(1, ease * 1.1);
        const kY = 156 + (divePt.y - 156) * Math.min(1, ease * 1.1) - Math.sin(t * Math.PI) * 28;
        const kLean = dir * Math.sin(t * Math.PI * 0.62) * 1.05;
        const kReach = Math.sin(t * Math.PI * 0.72);

        let bx = BALL_HOME.x + (shotPt.x - BALL_HOME.x) * t;
        let by = BALL_HOME.y + (shotPt.y - BALL_HOME.y) * t - Math.sin(t * Math.PI) * 36;
        let br = BALL_HOME.r - t * 4.8;
        const spin = t * Math.PI * 5;
        let netRip = 0;

        if (saved && t > 0.76) {
          const dt = (t - 0.76) / 0.24;
          bx += (dir >= 0 ? 1 : -1) * dt * 44;
          by += dt * 30;
        } else if (!saved && !missed && t > 0.8) {
          netRip = Math.sin(((t - 0.8) / 0.2) * Math.PI);
        }

        const fl = t >= 0.94 ? (saved || missed ? 'M' : 'G') : null;
        drawScene(bx, by, br, spin, kX, kY, kLean, kReach, dir, fl, null, now / 1000, netRip, Math.min(1, t * 2.2));

        if (t < 1) { animId = requestAnimationFrame(step); return; }

        if (missed) { sfx.beep(200, 0.2, 'sawtooth', 0.08); st.history[shooterIsP0 ? 0 : 1].push('M'); st.msg = '😬 الكورة طلعت بره المرمى!'; }
        else if (saved) { sfx.beep(240, 0.2, 'sawtooth', 0.1); st.history[shooterIsP0 ? 0 : 1].push('M'); st.msg = '🧤 تصدي خيالي من الحارس!'; }
        else { sfx.beep(880, 0.22, 'triangle', 0.12); st.score[shooterIsP0 ? 0 : 1]++; st.history[shooterIsP0 ? 0 : 1].push('G'); st.msg = '⚽ جوووول في الزاوية!'; }

        st.round++;
        const k0 = st.history[0].length, k1 = st.history[1].length;
        if (k0 >= 5 && k1 >= 5 && k0 === k1 && st.score[0] !== st.score[1]) {
          st.over = true;
          const winner = st.score[0] > st.score[1] ? 0 : 1;
          st.msg = winner === 0 ? `🏆 فزت بضربات الجزاء (${st.score[0]}-${st.score[1]})!` : `😅 خسرت (${st.score[0]}-${st.score[1]})!`;
          showRoundEnd(st.msg);
        }
        st.myPick = null; st.oppPick = null; st.busy = false;
        setTimeout(() => { if (screen === 'play') render(); }, 950);
      }
      animId = requestAnimationFrame(step);
    }

    function handleNet(d) {
      if (!d || !st) return;
      if (d.t === 'pen_pt') {
        st.oppPick = d.pt;
        if (st.myPick) {
          const iAmShooter = (st.round % 2 === myRoleIdx);
          resolveKick(iAmShooter ? st.myPick : st.oppPick, iAmShooter ? st.oppPick : st.myPick);
        }
      }
    }

    function render() {
      if (!root) return;
      if (animId) { cancelAnimationFrame(animId); animId = null; }
      if (idleId) { cancelAnimationFrame(idleId); idleId = null; }
      if (screen === 'pick') {
        const opts = globalPlayMode === 'online'
          ? [{ id: 'online_2', label: '🌐 أونلاين (1 ضد 1)', desc: 'اسحب صباعك لتحديد المسار والغطس', icon: '⚽', primary: true }]
          : [
              { id: 'bot', label: '🤖 ضد الكمبيوتر', desc: 'حارس واقعي متحرك + ملعب كامل', icon: '⚽', primary: true },
              { id: 'duo', label: '👥 لاعبين (نفس التليفون)', desc: 'اختيار سري بالسحب لكل دور', icon: '🧤', primary: false }
            ];
        root.innerHTML = renderPlayerCountPicker('ضربات جزاء', '⚽', globalPlayMode, opts, 'penalty');
        document.querySelectorAll('.pick-game-mode').forEach(b => b.addEventListener('click', () => {
          sfx.tap();
          const m = b.dataset.pickMode;
          if (m === 'online_2') { playMode = 'online'; screen = 'net'; NetRoom.cleanup(); }
          else { playMode = m; myRoleIdx = 0; screen = 'play'; initState(); }
          render();
        }));
        return;
      }
      if (screen === 'net') {
        root.innerHTML = NetRoom.renderRoomUI('ضربات جزاء', 'زوجي 2 لاعبين', 'penalty');
        const cb = document.getElementById('nrCancelBtn'); if (cb) cb.addEventListener('click', () => { NetRoom.cleanup(); screen = 'pick'; render(); });
        const cr = document.getElementById('nrCreateBtn'); if (cr) cr.addEventListener('click', () => NetRoom.host('dw-pen-', document.getElementById('nrNameInp').value, 2, 2, {
          onStart: () => { myRoleIdx = 0; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        const jn = document.getElementById('nrJoinBtn'); if (jn) jn.addEventListener('click', () => NetRoom.join('dw-pen-', document.getElementById('nrCodeInp').value, document.getElementById('nrNameInp').value, {
          onStart: () => { myRoleIdx = 1; screen = 'play'; initState(); render(); }, onData: handleNet, onChange: render
        }));
        return;
      }

      const dots = arr => arr.map(x => x === 'G' ? '🟢' : '🔴').join('') || '—';
      const isShoot = playMode === 'bot' ? (st.round % 2 === 0) : (playMode === 'online' ? (st.round % 2 === myRoleIdx) : (!st.myPick));

      root.innerHTML = `
        <div class="flex flex-col items-center gap-2 flex-1 justify-between py-1">
          <div class="w-full max-w-[360px] flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-900/90 border border-emerald-400/30 text-white text-xs font-black">
            <div>أنت: ${st.score[0]} <span class="text-[10px]">${dots(st.history[0])}</span></div>
            <button id="penResetBtn" type="button" class="tap-btn px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-black">🔄</button>
            <div>الخصم: ${st.score[1]} <span class="text-[10px]">${dots(st.history[1])}</span></div>
          </div>
          <div class="text-xs font-black text-emerald-200 text-center">${st.msg}</div>
          <canvas id="penCanvas" width="${W}" height="${H}" style="width:100%;max-width:360px;border-radius:16px;border:3px solid #22c55e;touch-action:none;"></canvas>
          <div class="px-3 py-1.5 rounded-xl bg-slate-900/80 border border-emerald-500/30 text-[11px] font-black text-amber-200 text-center">
            ${isShoot ? '⚽ دورك تشوت: اسحب صباعك لفوق ناحية الزاوية!' : '🧤 دورك تصد: اسحب صباعك يمين أو شمال عشان الحارس يغطس!'}
          </div>
        </div>`;

      document.getElementById('penResetBtn').addEventListener('click', () => { sfx.tap(); initState(); if (typeof EndRoundUI !== 'undefined') EndRoundUI.hide(); render(); });
      startIdle();

      const c = document.getElementById('penCanvas');
      const kind = isShoot ? 'shoot' : 'keep';

      c.addEventListener('pointerdown', e => {
        if (st.over || st.busy) return;
        const pt = getCanvasPos(c, e.clientX, e.clientY);
        c.setPointerCapture(e.pointerId);
        const mapped = kind === 'shoot' ? swipeToGoalTarget(pt.x, pt.y, pt.x, pt.y) : swipeToKeeperDive(pt.x, pt.y, pt.x, pt.y);
        swipe = { sx: pt.x, sy: pt.y, cx: pt.x, cy: pt.y, tx: mapped.x, ty: mapped.y, kind };
      });
      c.addEventListener('pointermove', e => {
        if (!swipe || st.over || st.busy) return;
        const pt = getCanvasPos(c, e.clientX, e.clientY);
        swipe.cx = pt.x; swipe.cy = pt.y;
        const mapped = swipe.kind === 'shoot' ? swipeToGoalTarget(swipe.sx, swipe.sy, pt.x, pt.y) : swipeToKeeperDive(swipe.sx, swipe.sy, pt.x, pt.y);
        swipe.tx = mapped.x; swipe.ty = mapped.y;
      });
      const endSwipe = () => {
        if (!swipe || st.over || st.busy) { swipe = null; return; }
        const picked = { x: swipe.tx, y: swipe.ty };
        const moved = Math.hypot(swipe.cx - swipe.sx, swipe.cy - swipe.sy);
        const swKind = swipe.kind;
        swipe = null;
        if (moved < 10) return;
        sfx.tap();
        if (playMode === 'bot') {
          if (swKind === 'shoot') {
            const botDive = { x: GOAL.left + 32 + Math.random() * (GOAL.right - GOAL.left - 64), y: GOAL.top + 48 + Math.random() * 82 };
            resolveKick(picked, botDive);
          } else {
            const botShot = { x: GOAL.left + 26 + Math.random() * (GOAL.right - GOAL.left - 52), y: GOAL.top + 26 + Math.random() * 100 };
            resolveKick(botShot, picked);
          }
        } else if (playMode === 'duo') {
          if (!st.myPick) { st.myPick = picked; st.msg = 'مرّر الموبايل للحارس واسحب لتحديد اتجاه الغطس!'; render(); }
          else resolveKick(st.myPick, picked);
        } else {
          st.myPick = picked; NetRoom.send({ t: 'pen_pt', pt: picked });
          if (st.oppPick) {
            const iAmShooter = (st.round % 2 === myRoleIdx);
            resolveKick(iAmShooter ? st.myPick : st.oppPick, iAmShooter ? st.oppPick : st.myPick);
          } else { st.msg = 'تم الإرسال! في انتظار حركة الخصم...'; render(); }
        }
      };
      c.addEventListener('pointerup', endSwipe);
      c.addEventListener('pointercancel', endSwipe);
    }

    registerGame({
      id: 'penalty', title: 'ضربات جزاء', subtitle: 'استاد واقعي وحارس متحرك وغطس وتصدي',
      icon: '⚽', badge: 'جديد 🔥', category: 'action', bgClass: 'bg-emerald-600/20 border border-emerald-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { if (animId) cancelAnimationFrame(animId); if (idleId) cancelAnimationFrame(idleId); NetRoom.cleanup(); root = null; }
    });
  })();
})();
