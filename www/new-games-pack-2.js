/* ============================================================================
 * EL D5LA2 — New 10 Games Pack: Batch 2 (Social / Party / Trivia)
 * Games: drawguess, mafia, taboo, emojiquiz
 * ============================================================================ */
(function () {
  'use strict';

  const sfx = {
    tap() { try { if (typeof Sound !== 'undefined' && Sound.tap) Sound.tap(); } catch (e) {} },
    win() { try { if (typeof Sound !== 'undefined' && Sound.win) Sound.win(); } catch (e) {} },
    err() { try { if (typeof Sound !== 'undefined' && Sound.error) Sound.error(); } catch (e) {} }
  };
  function showRoundEnd(msg) {
    sfx.win();
    try { if (typeof EndRoundUI !== 'undefined' && EndRoundUI.show) EndRoundUI.show(msg); } catch (e) {}
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }
  function normAr(s) {
    return String(s || '').trim().toLowerCase()
      .replace(/[\u064B-\u0652]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/^ال/, '').replace(/\s+/g, ' ');
  }

  // ==========================================================================
  // 4. DRAW & GUESS (رسم وخمّن)
  // ==========================================================================
  (() => {
    const WORDS = [
      'شمس', 'قمر', 'هرم', 'نخلة', 'سمكة', 'قطة', 'كلب', 'أسد', 'فيل', 'عصفور',
      'سيارة', 'طيارة', 'سفينة', 'عجلة', 'قطار', 'بيت', 'جامع', 'كوبري', 'كتاب', 'مفتاح',
      'ساعة', 'نظارة', 'تليفون', 'كمبيوتر', 'مظلة', 'شجرة', 'وردة', 'تفاحة', 'موزة', 'بطيخ',
      'بيتزا', 'كشري', 'قهوة', 'شاي', 'كورة', 'مقص', 'شمعة', 'تاج', 'نجمة', 'قلب'
    ];
    let root = null, screen = 'pick', playMode = 'duo', myRoleIdx = 0, st = null, timerIv = null, drawing = false, lastPt = null;

    function initState() {
      st = {
        round: 1, maxRounds: 6,
        scores: [0, 0],
        drawer: 0,
        word: WORDS[Math.floor(Math.random() * WORDS.length)],
        phase: 'draw', // shield | draw | guess
        timeLeft: 60,
        strokes: [],
        hintShown: 0,
        msg: 'ارسم الكلمة من غير ما تكتب حروف!',
        color: '#0f172a',
        size: 4
      };
    }

    function stopTimer() { if (timerIv) { clearInterval(timerIv); timerIv = null; } }
    function startTimer() {
      stopTimer();
      timerIv = setInterval(() => {
        if (!st || screen !== 'play') return stopTimer();
        st.timeLeft--;
        const el = document.getElementById('dgTimer'); if (el) el.textContent = st.timeLeft;
        if (st.timeLeft === 35 || st.timeLeft === 15) {
          st.hintShown++;
          const h = document.getElementById('dgHint');
          if (h) h.textContent = 'تلميح: ' + makeHint(st.word, st.hintShown);
        }
        if (st.timeLeft <= 0) {
          stopTimer();
          st.msg = `انتهى الوقت! الكلمة كانت: ${st.word}`;
          nextTurn(false);
        }
      }, 1000);
    }

    function makeHint(w, lvl) {
      return [...w].map((ch, i) => (i === 0 || (lvl >= 2 && i === w.length - 1)) ? ch : ' _ ').join('');
    }

    function nextTurn(guessed) {
      stopTimer();
      if (guessed) {
        const pts = Math.max(20, st.timeLeft + 10);
        const guesser = st.drawer === 0 ? 1 : 0;
        st.scores[guesser] += pts;
        st.scores[st.drawer] += Math.floor(pts / 2);
      }
      if (st.round >= st.maxRounds) {
        const w = st.scores[0] >= st.scores[1] ? 0 : 1;
        showRoundEnd(`🏆 انتهت رسم وخمّن! لاعب 1: ${st.scores[0]} • لاعب 2: ${st.scores[1]} (الفائز: لاعب ${w + 1})`);
        screen = 'done'; render(); return;
      }
      st.round++;
      st.drawer = st.drawer === 0 ? 1 : 0;
      st.word = WORDS[Math.floor(Math.random() * WORDS.length)];
      st.timeLeft = 60;
      st.hintShown = 0;
      st.strokes = [];
      st.phase = playMode === 'duo' ? 'draw' : 'draw';
      if (playMode === 'online' && myRoleIdx === 0) {
        NetRoom.send({ t: 'dg_round', round: st.round, drawer: st.drawer, word: st.word, scores: st.scores });
      }
      render();
    }

    function replayStrokes(ctx) {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const s of st.strokes) {
        ctx.strokeStyle = s.c; ctx.lineWidth = s.w;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      }
    }

    function handleNet(d) {
      if (!d || !st) return;
      if (d.t === 'dg_stroke') {
        st.strokes.push(d.s);
        const cv = document.getElementById('dgCanvas');
        if (cv) {
          const ctx = cv.getContext('2d');
          ctx.lineCap = 'round'; ctx.strokeStyle = d.s.c; ctx.lineWidth = d.s.w;
          ctx.beginPath(); ctx.moveTo(d.s.x1, d.s.y1); ctx.lineTo(d.s.x2, d.s.y2); ctx.stroke();
        }
      } else if (d.t === 'dg_clear') {
        st.strokes = [];
        const cv = document.getElementById('dgCanvas'); if (cv) replayStrokes(cv.getContext('2d'));
      } else if (d.t === 'dg_round') {
        st.round = d.round; st.drawer = d.drawer; st.word = d.word; st.scores = d.scores; st.strokes = []; st.timeLeft = 60;
        render();
      } else if (d.t === 'dg_correct') {
        nextTurn(true);
      }
    }

    function render() {
      if (!root) return;
      stopTimer();
      if (screen === 'pick') {
        const opts = globalPlayMode === 'online'
          ? [{ id: 'online_2', label: '🌐 أونلاين (1 ضد 1)', desc: 'رسم مباشر وتخمين في الوقت الفعلي', icon: '🎨', primary: true }]
          : [
              { id: 'duo', label: '👥 لاعبين (نفس التليفون)', desc: 'ارسم وسلم التليفون لصاحبك يخمّن', icon: '🎨', primary: true },
              { id: 'solo', label: '🎯 تدريب سريع', desc: 'ارسم الكلمة واختبر نفسك في 60 ثانية', icon: '✏️', primary: false }
            ];
        root.innerHTML = renderPlayerCountPicker('رسم وخمّن', '🎨', globalPlayMode, opts, 'drawguess');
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
        root.innerHTML = NetRoom.renderRoomUI('رسم وخمّن', 'زوجي 2 لاعبين', 'drawguess');
        const cb = document.getElementById('nrCancelBtn'); if (cb) cb.addEventListener('click', () => { NetRoom.cleanup(); screen = 'pick'; render(); });
        const cr = document.getElementById('nrCreateBtn'); if (cr) cr.addEventListener('click', () => NetRoom.host('dw-dg-', document.getElementById('nrNameInp').value, 2, 2, {
          onStart: () => { myRoleIdx = 0; screen = 'play'; initState(); NetRoom.send({ t: 'dg_round', round: 1, drawer: 0, word: st.word, scores: [0,0] }); render(); },
          onData: handleNet, onChange: render
        }));
        const jn = document.getElementById('nrJoinBtn'); if (jn) jn.addEventListener('click', () => NetRoom.join('dw-dg-', document.getElementById('nrNameInp').value, document.getElementById('nrCodeInp').value, {
          onStart: () => { myRoleIdx = 1; screen = 'play'; initState(); render(); },
          onData: handleNet, onChange: render
        }));
        return;
      }
      if (screen === 'done') {
        root.innerHTML = `<div class="p-6 text-center space-y-4 bg-slate-900/90 rounded-3xl border border-pink-400/30 my-auto">
          <div class="text-4xl">🎨🏆</div>
          <div class="text-lg font-black text-white">انتهت اللعبة!</div>
          <div class="text-sm font-bold text-pink-200">لاعب 1: ${st.scores[0]} نقطة • لاعب 2: ${st.scores[1]} نقطة</div>
          <button id="dgResetBtn" class="tap-btn px-5 py-2.5 rounded-xl bg-pink-500 text-white font-black">🔄 جولة جديدة</button>
        </div>`;
        document.getElementById('dgResetBtn').addEventListener('click', () => { initState(); screen = 'play'; render(); });
        return;
      }

      const amDrawer = playMode === 'online' ? (st.drawer === myRoleIdx) : (st.phase === 'draw');
      root.innerHTML = `
        <div class="flex flex-col gap-2 w-full max-w-[360px] mx-auto flex-1 justify-between py-1">
          <div class="flex items-center justify-between px-3 py-1.5 rounded-2xl bg-slate-900/90 border border-pink-400/30 text-white text-xs font-black">
            <span>جولة ${st.round}/${st.maxRounds}</span>
            <span class="text-amber-300">⏱ <b id="dgTimer">${st.timeLeft}</b>ث</span>
            <span>${st.scores[0]} - ${st.scores[1]}</span>
          </div>
          <div class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl border border-pink-400/50 text-xs font-black text-white" style="background:linear-gradient(90deg,#831843,#3b0764);"><img src="${(typeof GAME_ICONS!=='undefined'&&GAME_ICONS.drawguess)||''}" class="w-8 h-8 rounded-xl object-cover border border-pink-300/60" alt=""/><div class="flex-1 text-center">
            ${amDrawer ? `ارسم كلمة: <span class="text-amber-300 text-sm">${st.word}</span>` : `<span id="dgHint">تلميح: ${makeHint(st.word, st.hintShown)}</span>`}
          </div></div>
          <canvas id="dgCanvas" width="340" height="300" style="width:100%;aspect-ratio:340/300;background:#fff;border-radius:16px;border:3px solid #ec4899;touch-action:none;"></canvas>
          ${amDrawer ? `
            <div class="flex items-center justify-between gap-1 px-1">
              ${['#0f172a','#ef4444','#2563eb','#16a34a','#eab308','#ffffff'].map(c => `<button class="dg-col w-7 h-7 rounded-full border-2 ${st.color===c?'border-amber-300 scale-110':'border-slate-500'}" data-c="${c}" style="background:${c}"></button>`).join('')}
              <button id="dgClear" class="tap-btn px-2.5 py-1.5 rounded-lg bg-slate-700 text-white text-[11px] font-bold">مسح</button>
              <button id="dgDoneDraw" class="tap-btn px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-black">${playMode==='duo' ? 'سلّم يخمّن ←' : 'خلصت ✓'}</button>
            </div>
          ` : `
            <div class="flex gap-2">
              <input id="dgGuessInp" type="text" placeholder="اكتب تخمينك هنا..." class="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-600 text-white text-sm font-bold"/>
              <button id="dgGuessBtn" class="tap-btn px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs">تخمين</button>
            </div>
          `}
          <div class="text-center text-[11px] font-bold text-slate-300">${st.msg}</div>
        </div>`;

      const cv = document.getElementById('dgCanvas');
      const ctx = cv.getContext('2d');
      replayStrokes(ctx);

      if (amDrawer) {
        const ptOf = e => {
          const r = cv.getBoundingClientRect();
          return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
        };
        cv.addEventListener('pointerdown', e => { drawing = true; lastPt = ptOf(e); cv.setPointerCapture(e.pointerId); });
        cv.addEventListener('pointermove', e => {
          if (!drawing || !lastPt) return;
          const p = ptOf(e);
          const s = { x1: lastPt.x, y1: lastPt.y, x2: p.x, y2: p.y, c: st.color, w: st.color === '#ffffff' ? 16 : st.size };
          st.strokes.push(s);
          ctx.lineCap = 'round'; ctx.strokeStyle = s.c; ctx.lineWidth = s.w;
          ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
          lastPt = p;
          if (playMode === 'online') NetRoom.send({ t: 'dg_stroke', s });
        });
        const stop = () => { drawing = false; lastPt = null; };
        cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);

        document.querySelectorAll('.dg-col').forEach(b => b.addEventListener('click', () => { st.color = b.dataset.c; document.querySelectorAll('.dg-col').forEach(x => x.classList.remove('border-amber-300','scale-110')); b.classList.add('border-amber-300','scale-110'); }));
        document.getElementById('dgClear').addEventListener('click', () => { st.strokes = []; replayStrokes(ctx); if (playMode === 'online') NetRoom.send({ t: 'dg_clear' }); });
        document.getElementById('dgDoneDraw').addEventListener('click', () => {
          sfx.tap();
          if (playMode === 'duo') { st.phase = 'guess'; st.msg = 'خمّن الكلمة المرسومة!'; render(); }
          else nextTurn(true);
        });
      } else {
        const submit = () => {
          const v = document.getElementById('dgGuessInp').value;
          if (!v.trim()) return;
          if (normAr(v) === normAr(st.word)) {
            sfx.win(); st.msg = `✅ صح! الكلمة هي "${st.word}"`;
            if (playMode === 'online') NetRoom.send({ t: 'dg_correct' });
            nextTurn(true);
          } else {
            sfx.err(); st.msg = `❌ غلط ("${escHtml(v)}") — حاول تاني!`;
            const el = root.querySelector('.text-slate-300'); if (el) el.textContent = st.msg;
          }
        };
        document.getElementById('dgGuessBtn').addEventListener('click', submit);
        document.getElementById('dgGuessInp').addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      }
      startTimer();
    }

    registerGame({
      id: 'drawguess', title: 'رسم وخمّن', subtitle: 'ارسم الكلمة وخمّنها قبل الوقت • أونلاين أو نفس التليفون',
      icon: '🎨', badge: 'جديد 🔥', category: 'party', bgClass: 'bg-pink-600/20 border border-pink-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { stopTimer(); NetRoom.cleanup(); root = null; }
    });
  })();

  // ==========================================================================
  // 5. MAFIA (مافيا) — Roles: Mafia, Doctor, Detective, Citizens
  // ==========================================================================
  (() => {
    let root = null, screen = 'pick', st = null;

    function initGame(count) {
      const roles = ['mafia', 'doctor', 'detective'];
      if (count >= 7) roles.push('mafia');
      while (roles.length < count) roles.push('citizen');
      const assigned = shuffle(roles);
      st = {
        players: assigned.map((r, i) => ({ id: i, name: `لاعب ${i + 1}`, role: r, alive: true })),
        phase: 'reveal', // reveal | night | day | vote | result
        idx: 0,
        revealed: false,
        nightPick: { mafia: null, doctor: null, detective: null },
        nightStep: 0, // 0 mafia, 1 doctor, 2 detective
        lastLog: '',
        detInfo: '',
        votes: {},
        winner: null
      };
    }

    const ROLE_META = {
      mafia: { name: 'مافيا 🔪', color: 'text-rose-400', desc: 'اختر لاعبًا لإقصائه كل ليلة دون أن يكشفك أحد.' },
      doctor: { name: 'دكتور 🩺', color: 'text-emerald-400', desc: 'احمِ لاعبًا واحدًا كل ليلة من هجوم المافيا.' },
      detective: { name: 'محقق 🕵️', color: 'text-sky-400', desc: 'اكشف هوية لاعب واحد كل ليلة لتعرف إن كان مافيا.' },
      citizen: { name: 'مواطن 🧑', color: 'text-amber-300', desc: 'ناقش وادعم التصويت لإخراج المافيا نهارًا.' }
    };

    function checkWin() {
      const maf = st.players.filter(p => p.alive && p.role === 'mafia').length;
      const inn = st.players.filter(p => p.alive && p.role !== 'mafia').length;
      if (maf === 0) { st.winner = 'المواطنين'; st.phase = 'result'; showRoundEnd('🏆 فاز المواطنون! تم كشف كل المافيا.'); return true; }
      if (maf >= inn) { st.winner = 'المافيا'; st.phase = 'result'; showRoundEnd('🔪 فازت المافيا! سيطرت على المدينة.'); return true; }
      return false;
    }

    function resolveNight() {
      const target = st.nightPick.mafia;
      const saved = st.nightPick.doctor;
      if (target != null && target !== saved) {
        st.players[target].alive = false;
        st.lastLog = `☀️ أشرقت الشمس... وتم إقصاء ${st.players[target].name} الليلة الماضية!`;
      } else {
        st.lastLog = `☀️ أشرقت الشمس... وأنقذ الدكتور الهدف! لم يمت أحد الليلة!`;
      }
      st.nightPick = { mafia: null, doctor: null, detective: null };
      st.phase = checkWin() ? 'result' : 'day';
      render();
    }

    function render() {
      if (!root) return;
      if (screen === 'pick') {
        const opts = [
          { id: 'p4', label: '👥 4 لاعبين (سريعة)', desc: '1 مافيا • دكتور • محقق • مواطن', icon: '🕵️', primary: true },
          { id: 'p6', label: '👥 6 لاعبين (كلاسيك)', desc: '1 مافيا • دكتور • محقق • 3 مواطنين', icon: '🔪', primary: false },
          { id: 'p7', label: '👥 7 لاعبين (حماسية)', desc: '2 مافيا • دكتور • محقق • 3 مواطنين', icon: '🔥', primary: false }
        ];
        root.innerHTML = renderPlayerCountPicker('مافيا', '🕵️', 'offline', opts, 'mafia');
        document.querySelectorAll('.pick-game-mode').forEach(b => b.addEventListener('click', () => {
          sfx.tap();
          const n = b.dataset.pickMode === 'p4' ? 4 : (b.dataset.pickMode === 'p6' ? 6 : 7);
          initGame(n); screen = 'play'; render();
        }));
        return;
      }

      if (st.phase === 'reveal') {
        const p = st.players[st.idx];
        const m = ROLE_META[p.role];
        root.innerHTML = `
          <div class="max-w-[350px] mx-auto my-auto w-full p-5 rounded-3xl bg-slate-900/95 border border-rose-500/40 text-center space-y-4">
            <img src="${(typeof GAME_ICONS!=='undefined'&&GAME_ICONS.mafia)||''}" class="w-20 h-20 mx-auto rounded-2xl object-cover border-2 border-rose-500/70" alt=""/><div class="text-xs font-bold text-slate-400">توزيع الأدوار السري (${st.idx + 1}/${st.players.length})</div>
            <div class="text-xl font-black text-white">${p.name}</div>
            ${st.revealed ? `
              <div class="p-4 rounded-2xl bg-slate-800 border border-slate-600 space-y-2">
                <div class="text-2xl font-black ${m.color}">${m.name}</div>
                <div class="text-xs font-bold text-slate-300">${m.desc}</div>
              </div>
              <button id="mfNext" class="tap-btn w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-black">فهمت، أخفِ الدور</button>
            ` : `
              <div class="p-6 rounded-2xl bg-slate-800/80 border border-dashed border-slate-600 text-slate-400 text-sm font-bold">مرّر التليفون إلى ${p.name} فقط</div>
              <button id="mfShow" class="tap-btn w-full py-3 rounded-xl bg-rose-600 text-white font-black">👁️ اكشف دوري السري</button>
            `}
          </div>`;
        const s = document.getElementById('mfShow'); if (s) s.addEventListener('click', () => { sfx.tap(); st.revealed = true; render(); });
        const n = document.getElementById('mfNext'); if (n) n.addEventListener('click', () => {
          sfx.tap(); st.revealed = false;
          if (st.idx + 1 < st.players.length) st.idx++;
          else { st.phase = 'night'; st.nightStep = 0; }
          render();
        });
        return;
      }

      if (st.phase === 'night') {
        const steps = ['mafia', 'doctor', 'detective'];
        const curRole = steps[st.nightStep];
        const alive = st.players.filter(p => p.alive);
        const roleAlive = alive.some(p => p.role === curRole);
        if (!roleAlive) {
          st.nightStep++;
          if (st.nightStep >= 3) resolveNight(); else render();
          return;
        }
        const titles = { mafia: '🌙 الليل: دور المافيا — اختر ضحية', doctor: '🌙 الليل: دور الدكتور — اختر من تحميه', detective: '🌙 الليل: دور المحقق — اختر من تفحصه' };
        root.innerHTML = `
          <div class="max-w-[360px] mx-auto w-full p-4 rounded-3xl bg-slate-950/95 border border-indigo-500/40 space-y-3 my-auto">
            <div class="text-sm font-black text-indigo-200 text-center">${titles[curRole]}</div>
            ${st.detInfo ? `<div class="p-3 rounded-xl bg-sky-900/60 text-sky-100 text-center text-xs font-black">${st.detInfo}</div>` : ''}
            <div class="grid grid-cols-2 gap-2">
              ${alive.map(p => `<button class="mf-pick tap-btn py-3 rounded-xl bg-slate-800 border border-slate-600 text-white font-black text-xs" data-id="${p.id}">${p.name}</button>`).join('')}
            </div>
            ${st.detInfo ? `<button id="mfEndNight" class="tap-btn w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs">التالي ☀️</button>` : ''}
          </div>`;
        const en = document.getElementById('mfEndNight'); if (en) en.addEventListener('click', () => { st.detInfo = ''; resolveNight(); });
        if (!st.detInfo) {
          document.querySelectorAll('.mf-pick').forEach(b => b.addEventListener('click', () => {
            sfx.tap();
            const id = Number(b.dataset.id);
            if (curRole === 'detective') {
              const target = st.players[id];
              st.detInfo = target.role === 'mafia' ? `🚨 ${target.name} هو مافيا!` : `✅ ${target.name} بريء (ليس مافيا).`;
              render();
            } else {
              st.nightPick[curRole] = id;
              st.nightStep++;
              if (st.nightStep >= 3) resolveNight(); else render();
            }
          }));
        }
        return;
      }

      if (st.phase === 'day') {
        const alive = st.players.filter(p => p.alive);
        root.innerHTML = `
          <div class="max-w-[360px] mx-auto w-full p-4 rounded-3xl bg-slate-900/95 border border-amber-400/40 space-y-3 my-auto">
            <div class="text-sm font-black text-amber-300 text-center">${st.lastLog}</div>
            <div class="text-xs font-bold text-slate-300 text-center">الأحياء: ${alive.map(p => p.name).join('، ')}</div>
            <div class="text-xs font-black text-white text-center">ناقشوا ثم اضغطوا التصويت لإخراج المشتبه به:</div>
            <div class="grid grid-cols-2 gap-2">
              ${alive.map(p => `<button class="mf-elim tap-btn py-3 rounded-xl bg-rose-700/80 border border-rose-400/50 text-white font-black text-xs" data-id="${p.id}">إخراج ${p.name}</button>`).join('')}
            </div>
            <button id="mfSkipVote" class="tap-btn w-full py-2 rounded-xl bg-slate-700 text-white text-xs font-bold">تخطي التصويت (تعادل)</button>
          </div>`;
        document.querySelectorAll('.mf-elim').forEach(b => b.addEventListener('click', () => {
          sfx.tap();
          const p = st.players[Number(b.dataset.id)];
          p.alive = false;
          st.lastLog = `تم التصويت على إخراج ${p.name} — كان ${ROLE_META[p.role].name}`;
          if (!checkWin()) { st.phase = 'night'; st.nightStep = 0; }
          render();
        }));
        document.getElementById('mfSkipVote').addEventListener('click', () => { sfx.tap(); st.phase = 'night'; st.nightStep = 0; render(); });
        return;
      }

      root.innerHTML = `
        <div class="max-w-[360px] mx-auto w-full p-5 rounded-3xl bg-slate-900/95 border border-emerald-400/40 text-center space-y-3 my-auto">
          <div class="text-3xl">🏆</div>
          <div class="text-lg font-black text-white">فاز فريق ${st.winner}!</div>
          <div class="space-y-1 text-xs font-bold text-slate-200">
            ${st.players.map(p => `<div class="flex justify-between px-3 py-1.5 rounded-lg bg-slate-800"><span>${p.name}</span><span class="${ROLE_META[p.role].color}">${ROLE_META[p.role].name}</span></div>`).join('')}
          </div>
          <button id="mfResetBtn" class="tap-btn w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black">🔄 جولة جديدة</button>
        </div>`;
      document.getElementById('mfResetBtn').addEventListener('click', () => { screen = 'pick'; render(); });
    }

    registerGame({
      id: 'mafia', title: 'مافيا', subtitle: '4–7 لاعبين • مافيا ودكتور ومحقق ومواطنين',
      icon: '🕵️', badge: 'جديد 🔥', category: 'party', bgClass: 'bg-rose-700/20 border border-rose-500/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { root = null; }
    });
  })();

  // ==========================================================================
  // 6. TABOO (كلمة السر) — Forbidden words party game
  // ==========================================================================
  (() => {
    const CARDS = [
      { w: 'الأهرامات', f: ['مصر','جيزة','أبو الهول','فراعنة','مثلث'] },
      { w: 'كشري', f: ['مكرونة','أرز','عدس','صلصة','بصل'] },
      { w: 'كرة القدم', f: ['ملعب','هدف','حكم','فريق','جول'] },
      { w: 'الموبايل', f: ['تليفون','شاشة','شاحن','تطبيق','مكالمة'] },
      { w: 'البحر', f: ['مية','شط','سمك','موج','رمل'] },
      { w: 'المطار', f: ['طيارة','سفر','جواز','شنطة','رحلة'] },
      { w: 'المدرسة', f: ['طالب','مدرس','فصل','امتحان','كتاب'] },
      { w: 'رمضان', f: ['صيام','فطار','سحور','فانوس','عيد'] },
      { w: 'القهوة', f: ['بن','فنجان','سادة','مظبوط','كافيين'] },
      { w: 'السينما', f: ['فيلم','شاشة','فشار','تذكرة','ممثل'] },
      { w: 'الدكتور', f: ['مريض','مستشفى','دواء','كشف','سماعة'] },
      { w: 'الشتاء', f: ['برد','مطر','جاكيت','ثلج','سقعة'] },
      { w: 'المترو', f: ['محطة','قطر','تذكرة','نفق','ركاب'] },
      { w: 'البيتزا', f: ['جبنة','عجينة','فرن','صلصة','إيطالي'] },
      { w: 'النيل', f: ['نهر','مصر','مية','مركب','فلوكة'] },
      { w: 'العيد', f: ['كحك','عيدية','صلاة','هدوم','فرحة'] },
      { w: 'المطبخ', f: ['أكل','بوتجاز','تلاجة','طبيخ','طبق'] },
      { w: 'الأوتوبيس', f: ['سواق','ركاب','تذكرة','مواصلات','محطة'] },
      { w: 'الأسد', f: ['غابة','ملك','زئير','حيوان','مفترس'] },
      { w: 'الجيم', f: ['عضلات','رياضة','حديد','تمرين','كوتش'] },
      { w: 'الزواج', f: ['عريس','عروسة','فرح','دبلة','مهر'] },
      { w: 'الصحراء', f: ['رمل','جمل','حر','جفاف','واحة'] },
      { w: 'البطيخ', f: ['أحمر','لب','صيف','أخضر','فاكهة'] },
      { w: 'التليفزيون', f: ['ريموت','قناة','شاشة','مسلسل','صوت'] },
      { w: 'الطعمية', f: ['فول','قلي','سندوتش','سمسم','فطار'] }
    ];
    let root = null, screen = 'pick', st = null, timerIv = null;

    function initState() {
      st = { deck: shuffle(CARDS), idx: 0, scores: [0, 0], team: 0, round: 1, maxRounds: 4, timeLeft: 60, skips: 3, phase: 'ready' };
    }
    function stopT() { if (timerIv) { clearInterval(timerIv); timerIv = null; } }
    function startT() {
      stopT();
      timerIv = setInterval(() => {
        if (!st || st.phase !== 'play') return stopT();
        st.timeLeft--;
        const el = document.getElementById('tbTimer'); if (el) el.textContent = st.timeLeft;
        if (st.timeLeft <= 0) {
          stopT();
          if (st.round >= st.maxRounds) {
            const w = st.scores[0] >= st.scores[1] ? 'فريق 1' : 'فريق 2';
            showRoundEnd(`🏆 انتهت كلمة السر! فريق 1: ${st.scores[0]} • فريق 2: ${st.scores[1]} (الفائز: ${w})`);
            st.phase = 'over';
          } else {
            st.round++; st.team = st.team === 0 ? 1 : 0; st.timeLeft = 60; st.skips = 3; st.phase = 'ready';
          }
          render();
        }
      }, 1000);
    }

    function nextCard() { st.idx = (st.idx + 1) % st.deck.length; render(); }

    function render() {
      if (!root) return;
      if (screen === 'pick') {
        initState(); screen = 'play';
      }
      const c = st.deck[st.idx];
      if (st.phase === 'ready') {
        root.innerHTML = `
          <div class="max-w-[350px] mx-auto my-auto w-full p-5 rounded-3xl bg-slate-900/95 border border-violet-400/40 text-center space-y-4">
            <div class="text-4xl">🗣️</div>
            <div class="text-lg font-black text-white">كلمة السر — دور فريق ${st.team + 1}</div>
            <div class="text-xs font-bold text-violet-200">فريق 1: ${st.scores[0]} • فريق 2: ${st.scores[1]} | جولة ${st.round}/${st.maxRounds}</div>
            <div class="text-xs font-bold text-slate-300">اشرح الكلمة لفريقك من غير ما تقول ولا كلمة من الكلمات الـ5 الممنوعة!</div>
            <button id="tbStart" class="tap-btn w-full py-3 rounded-xl bg-violet-500 text-white font-black">ابدأ 60 ثانية ▶️</button>
          </div>`;
        document.getElementById('tbStart').addEventListener('click', () => { sfx.tap(); st.phase = 'play'; startT(); render(); });
        return;
      }
      if (st.phase === 'over') {
        root.innerHTML = `
          <div class="max-w-[350px] mx-auto my-auto w-full p-5 rounded-3xl bg-slate-900/95 border border-emerald-400/40 text-center space-y-4">
            <div class="text-4xl">🏆</div>
            <div class="text-lg font-black text-white">النتيجة النهائية</div>
            <div class="text-sm font-black text-amber-300">فريق 1: ${st.scores[0]} • فريق 2: ${st.scores[1]}</div>
            <button id="tbResetBtn" class="tap-btn w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black">🔄 جولة جديدة</button>
          </div>`;
        document.getElementById('tbResetBtn').addEventListener('click', () => { initState(); render(); });
        return;
      }

      root.innerHTML = `
        <div class="max-w-[360px] mx-auto w-full flex flex-col gap-3 flex-1 justify-between py-2">
          <div class="flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-900/90 border border-violet-400/30 text-xs font-black text-white">
            <span>فريق ${st.team + 1}</span>
            <span class="text-amber-300 text-sm">⏱ <b id="tbTimer">${st.timeLeft}</b>ث</span>
            <span>${st.scores[0]} - ${st.scores[1]}</span>
          </div>
          <div class="p-5 rounded-3xl text-slate-900 text-center space-y-3 border-4 border-violet-400" style="background:linear-gradient(160deg,#ffffff,#ede9fe);"><img src="${(typeof GAME_ICONS!=='undefined'&&GAME_ICONS.taboo)||''}" class="w-14 h-14 mx-auto rounded-2xl object-cover border-2 border-violet-500/60" alt=""/>
            <div class="text-2xl font-black text-violet-800">${c.w}</div>
            <div class="text-[11px] font-black text-rose-600">🚫 ممنوع تقول:</div>
            <div class="space-y-1.5">
              ${c.f.map(w => `<div class="py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-black text-sm">${w}</div>`).join('')}
            </div>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button id="tbBad" class="tap-btn py-3 rounded-xl bg-rose-600 text-white font-black text-xs">❌ ممنوع (-1)</button>
            <button id="tbSkip" class="tap-btn py-3 rounded-xl bg-slate-700 text-white font-black text-xs" ${st.skips<=0?'disabled':''}>⏭ تخطي (${st.skips})</button>
            <button id="tbGood" class="tap-btn py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs">✅ صح (+1)</button>
          </div>
          <button id="tbAiCard" class="tap-btn w-full py-2 rounded-xl bg-indigo-600/90 border border-indigo-400/50 text-white font-black text-xs">✨ ولّد بطاقة جديدة بالذكاء الاصطناعي</button>
        </div>`;
      const tbAi = document.getElementById('tbAiCard');
      if (tbAi) tbAi.addEventListener('click', async () => {
        if (!window.AIGamesEngine || !navigator.onLine) { nextCard(); return; }
        tbAi.disabled = true; tbAi.textContent = '⏳ جاري التوليد بالـ AI...';
        const aiCard = await window.AIGamesEngine.generateTabooCard();
        if (aiCard && aiCard.w) {
          st.deck.splice(st.idx, 0, { w: aiCard.w, f: aiCard.f, ai: true });
          sfx.win();
          render();
        } else {
          tbAi.disabled = false; tbAi.textContent = '✨ ولّد بطاقة جديدة بالذكاء الاصطناعي';
          nextCard();
        }
      });
      document.getElementById('tbGood').addEventListener('click', () => { sfx.win(); st.scores[st.team]++; nextCard(); });
      document.getElementById('tbBad').addEventListener('click', () => { sfx.err(); st.scores[st.team] = Math.max(0, st.scores[st.team] - 1); nextCard(); });
      document.getElementById('tbSkip').addEventListener('click', () => { if (st.skips > 0) { sfx.tap(); st.skips--; nextCard(); } });
    }

    registerGame({
      id: 'taboo', title: 'كلمة السر', subtitle: 'اشرح الكلمة بدون الكلمات الـ5 الممنوعة',
      icon: '🗣️', badge: 'جديد 🔥', category: 'party', bgClass: 'bg-violet-600/20 border border-violet-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { stopT(); root = null; }
    });
  })();

  // ==========================================================================
  // 7. FLAGS & EGYPTIAN MOVIES EMOJI QUIZ (أعلام وأفلام بالإيموجي)
  // ==========================================================================
  (() => {
    const FLAGS = [
      { q: '🇪🇬', a: 'مصر', o: ['مصر','اليمن','العراق','سوريا'] },
      { q: '🇸🇦', a: 'السعودية', o: ['السعودية','الكويت','الجزائر','الأردن'] },
      { q: '🇦🇪', a: 'الإمارات', o: ['الإمارات','الكويت','قطر','عمان'] },
      { q: '🇲🇦', a: 'المغرب', o: ['المغرب','تونس','الجزائر','لبنان'] },
      { q: '🇹🇳', a: 'تونس', o: ['تونس','المغرب','تركيا','ليبيا'] },
      { q: '🇯🇴', a: 'الأردن', o: ['الأردن','فلسطين','الكويت','السودان'] },
      { q: '🇱🇧', a: 'لبنان', o: ['لبنان','سوريا','اليمن','البحرين'] },
      { q: '🇧🇷', a: 'البرازيل', o: ['البرازيل','الأرجنتين','البرتغال','كولومبيا'] },
      { q: '🇯🇵', a: 'اليابان', o: ['اليابان','كوريا الجنوبية','الصين','تايلاند'] },
      { q: '🇩🇪', a: 'ألمانيا', o: ['ألمانيا','بلجيكا','إسبانيا','هولندا'] },
      { q: '🇮🇹', a: 'إيطاليا', o: ['إيطاليا','المكسيك','فرنسا','أيرلندا'] },
      { q: '🇫🇷', a: 'فرنسا', o: ['فرنسا','هولندا','روسيا','إيطاليا'] },
      { q: '🇦🇷', a: 'الأرجنتين', o: ['الأرجنتين','أوروجواي','اليونان','تشيلي'] },
      { q: '🇪🇸', a: 'إسبانيا', o: ['إسبانيا','البرتغال','المكسيك','كولومبيا'] },
      { q: '🇹🇷', a: 'تركيا', o: ['تركيا','تونس','المغرب','باكستان'] },
      { q: '🇰🇷', a: 'كوريا الجنوبية', o: ['كوريا الجنوبية','اليابان','الصين','فيتنام'] }
    ];
    const MOVIES = [
      { q: '👓🎓🏫', a: 'الناظر', o: ['الناظر','عبود على الحدود','فول الصين العظيم','الكبير أوي'] },
      { q: '💣🇺🇸😂', a: 'صعيدي في الجامعة الأمريكية', o: ['صعيدي في الجامعة الأمريكية','همام في أمستردام','إسماعيلية رايح جاي','اللمبي'] },
      { q: '🚢🌍😂', a: 'همام في أمستردام', o: ['همام في أمستردام','صعيدي في الجامعة الأمريكية','جاءنا البيان التالي','بلية ودماغه العالية'] },
      { q: '🇨🇳🍜🥋', a: 'فول الصين العظيم', o: ['فول الصين العظيم','عسل أسود','الباشا تلميذ','يا أنا يا خالتي'] },
      { q: '🍯⬛🇺🇸', a: 'عسل أسود', o: ['عسل أسود','إكس لارج','ألف مبروك','مطب صناعي'] },
      { q: '👻🏠😂', a: 'الحرب العالمية الثالثة', o: ['الحرب العالمية الثالثة','لا تراجع ولا استسلام','سمير وشهير وبهير','ورقة شفرة'] },
      { q: '⏰🔁📅', a: 'ألف مبروك', o: ['ألف مبروك','عسل أسود','بدل فاقد','ظرف طارق'] },
      { q: '🍔🏠👨‍👩‍👦', a: 'إكس لارج', o: ['إكس لارج','الناظر','آسف على الإزعاج','جعلتني مجرمًا'] },
      { q: '👮‍♂️🏫😂', a: 'الباشا تلميذ', o: ['الباشا تلميذ','حرامية في كي جي تو','بوحة','اللمبي'] },
      { q: '🔵🐘🏥', a: 'الفيل الأزرق', o: ['الفيل الأزرق','ولاد رزق','تراب الماس','كيرة والجن'] },
      { q: '🔪🥩😂', a: 'بوحة', o: ['بوحة','عوكل','كتكوت','اللي بالي بالك'] },
      { q: '📺🚗🕶️', a: 'إبراهيم الأبيض', o: ['إبراهيم الأبيض','الجزيرة','المصلحة','ولاد رزق'] },
      { q: '🕰️👨‍👦‍👦😂', a: 'سمير وشهير وبهير', o: ['سمير وشهير وبهير','بنات العم','الحرب العالمية الثالثة','قلب أمه'] },
      { q: '🏝️💍😂', a: 'غبي منه فيه', o: ['غبي منه فيه','بوبوس','مرجان أحمد مرجان','السفارة في العمارة'] },
      { q: '🏢🇮🇱😂', a: 'السفارة في العمارة', o: ['السفارة في العمارة','الإرهابي','التجربة الدنماركية','حسن ومرقص'] }
    ];
    let root = null, screen = 'pick', st = null, timerIv = null;

    function initState(deckType) {
      const pool = deckType === 'flags' ? FLAGS : (deckType === 'movies' ? MOVIES : [...FLAGS, ...MOVIES]);
      st = { qs: shuffle(pool).slice(0, 10), idx: 0, score: 0, streak: 0, timeLeft: 12, locked: false, picked: null, deckType };
    }
    function stopT() { if (timerIv) { clearInterval(timerIv); timerIv = null; } }
    function startT() {
      stopT();
      timerIv = setInterval(() => {
        if (!st || st.locked || screen !== 'play') return stopT();
        st.timeLeft--;
        const el = document.getElementById('eqTimer'); if (el) el.textContent = st.timeLeft;
        if (st.timeLeft <= 0) answer('__timeout__');
      }, 1000);
    }

    function answer(opt) {
      if (st.locked) return;
      st.locked = true; st.picked = opt; stopT();
      const q = st.qs[st.idx];
      if (opt === q.a) {
        sfx.win(); st.streak++;
        st.score += 10 + st.timeLeft + (st.streak >= 3 ? 5 : 0);
      } else {
        sfx.err(); st.streak = 0;
      }
      render();
      setTimeout(() => {
        if (screen !== 'play') return;
        if (st.idx + 1 >= st.qs.length) {
          screen = 'done';
          showRoundEnd(`🏆 خلصت التحدي! مجموع نقاطك: ${st.score}`);
          render();
        } else {
          st.idx++; st.timeLeft = 12; st.locked = false; st.picked = null;
          render();
        }
      }, 900);
    }

    function render() {
      if (!root) return;
      stopT();
      if (screen === 'pick') {
        const opts = [
          { id: 'mixed', label: '🔥 مشكل (أعلام + أفلام)', desc: '10 أسئلة متنوعة وسريعة', icon: '🎬', primary: true },
          { id: 'flags', label: '🌍 تحدي الأعلام فقط', desc: 'أعلام عربية وعالمية', icon: '🇪🇬', primary: false },
          { id: 'movies', label: '🎬 أفلام مصرية بالإيموجي', desc: 'خمّن الفيلم من الرموز!', icon: '😂', primary: false }
        ];
        root.innerHTML = renderPlayerCountPicker('أعلام وأفلام', '🎬', 'offline', opts, 'emojiquiz');
        document.querySelectorAll('.pick-game-mode').forEach(b => b.addEventListener('click', () => {
          sfx.tap(); initState(b.dataset.pickMode); screen = 'play'; render();
        }));
        return;
      }
      if (screen === 'done') {
        root.innerHTML = `
          <div class="max-w-[350px] mx-auto my-auto w-full p-5 rounded-3xl bg-slate-900/95 border border-orange-400/40 text-center space-y-4">
            <div class="text-4xl">🎬🏆</div>
            <div class="text-lg font-black text-white">أحسنت!</div>
            <div class="text-2xl font-black text-amber-300">${st.score} نقطة</div>
            <button id="eqResetBtn" class="tap-btn w-full py-3 rounded-xl bg-orange-500 text-white font-black">🔄 العب تاني</button>
          </div>`;
        document.getElementById('eqResetBtn').addEventListener('click', () => { screen = 'pick'; render(); });
        return;
      }
      const q = st.qs[st.idx];
      const opts = st._optsIdx === st.idx ? st._opts : (st._optsIdx = st.idx, st._opts = shuffle(q.o));
      root.innerHTML = `
        <div class="max-w-[360px] mx-auto w-full flex flex-col gap-3 flex-1 justify-between py-2">
          <div class="flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-900/90 border border-orange-400/30 text-xs font-black text-white">
            <span>سؤال ${st.idx + 1}/${st.qs.length}</span>
            <span class="text-amber-300">⏱ <b id="eqTimer">${st.timeLeft}</b>ث</span>
            <span>نقاط: ${st.score}</span>
          </div>
          <div class="p-6 rounded-3xl border-2 border-orange-400/70 text-center space-y-3" style="background:radial-gradient(circle,#7c2d12 0%,#1c1917 85%);"><img src="${(typeof GAME_ICONS!=='undefined'&&GAME_ICONS.emojiquiz)||''}" class="w-16 h-16 mx-auto rounded-2xl object-cover border-2 border-amber-300/70" alt=""/>
            <div class="text-5xl tracking-wider">${q.q}</div>
            ${st.streak >= 2 ? `<div class="text-xs font-black text-amber-300 mt-3">🔥 سلسلة إجابات صح: ${st.streak}</div>` : ''}
          </div>
          <div class="grid grid-cols-1 gap-2">
            ${opts.map(o => {
              let cls = 'bg-slate-800 border-slate-600 text-white';
              if (st.locked) {
                if (o === q.a) cls = 'bg-emerald-600 border-emerald-300 text-white';
                else if (o === st.picked) cls = 'bg-rose-600 border-rose-300 text-white';
              }
              return `<button class="eq-opt tap-btn py-3 px-4 rounded-xl border-2 font-black text-sm ${cls}" data-o="${escHtml(o)}">${o}</button>`;
            }).join('')}
          </div>
          <div class="flex gap-1.5">
            <input id="eqFreeInp" type="text" placeholder="أو اكتب إجابتك والـ AI يصححها..." class="flex-1 bg-slate-900 border border-orange-400/40 rounded-xl px-3 py-2 text-xs text-white outline-none" ${st.locked ? 'disabled' : ''}/>
            <button id="eqFreeBtn" class="tap-btn px-3 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs" ${st.locked ? 'disabled' : ''}>تصحيح AI</button>
            <button id="eqAiGen" class="tap-btn px-2.5 py-2 rounded-xl bg-indigo-600 text-white font-black text-xs">✨ سؤال AI</button>
          </div>
        </div>`;
      document.querySelectorAll('.eq-opt').forEach(b => b.addEventListener('click', () => answer(b.dataset.o)));
      const eqfb = document.getElementById('eqFreeBtn');
      if (eqfb) eqfb.addEventListener('click', async () => {
        const inp = document.getElementById('eqFreeInp');
        const val = inp ? inp.value.trim() : '';
        if (!val || st.locked) return;
        eqfb.disabled = true; eqfb.textContent = '⏳';
        const res = window.AIGamesEngine ? await window.AIGamesEngine.judgeFreeAnswer(`خمن من الإيموجي: ${q.q}`, q.a, val) : { correct: val === q.a };
        answer(res && res.correct ? q.a : val);
      });
      const eqag = document.getElementById('eqAiGen');
      if (eqag) eqag.addEventListener('click', async () => {
        if (!window.AIGamesEngine || !navigator.onLine) return;
        eqag.disabled = true; eqag.textContent = '⏳';
        const aiQ = await window.AIGamesEngine.generateEmojiQuiz(st.deckType || 'mixed');
        if (aiQ && aiQ.q) {
          st.qs[st.idx] = aiQ;
          st._optsIdx = -1;
          st.timeLeft = 12;
          st.locked = false;
          st.picked = null;
          sfx.win();
          render();
        } else {
          eqag.disabled = false; eqag.textContent = '✨ سؤال AI';
        }
      });
      if (!st.locked) startT();
    }

    registerGame({
      id: 'emojiquiz', title: 'أعلام وأفلام', subtitle: 'أعلام الدول وأفلام مصرية بالإيموجي',
      icon: '🎬', badge: 'جديد 🔥', category: 'quiz', bgClass: 'bg-orange-600/20 border border-orange-400/40',
      mount(c) { root = c; screen = 'pick'; render(); },
      unmount() { stopT(); root = null; }
    });
  })();
})();
