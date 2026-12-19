/* ============================================================
   Wizard's Chess — main app (UI, rendering, cutscenes, FX)
   ============================================================ */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const TYPENAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  const PIECE_KO = { k: '킹', q: '퀸', r: '룩', b: '비숍', n: '나이트', p: '폰' };
  const CUT_NAME = { pawn: '방패 돌격', rook: '성채 강타', bishop: '심판의 지팡이', knight: '스톤 스매시', queen: '여왕의 일격', king: '왕의 심판' };
  const PIECE_H = { k: 1.52, q: 1.42, b: 1.30, r: 1.10, n: 1.24, p: 0.88 };
  const DIFF_KO = { easy: '쉬움', medium: '보통', hard: '어려움' };
  const ARMY_NAME = { S: '남', W: '서', N: '북', E: '동' };
  const ARMY_COLOR = { S: '#f3ead6', W: '#9aa7d0', N: '#ffcf6a', E: '#ff6a52' };
  const TEAM_KO = { light: '빛의 연합', dark: '어둠의 연합' };

  const S = {
    mode: null, difficulty: 'medium',
    game: null, n: 8,
    sel: null, legal: [], lastMove: null,
    busy: false, over: false, started: false,
    cutscenes: true, sound: true,
    human: [], aiTimer: null,
  };

  let fx = null;
  let sfx = null;

  /* ---------------- settings persistence ---------------- */
  function loadSettings() {
    try {
      const raw = localStorage.getItem('wchess_settings');
      if (raw) { const o = JSON.parse(raw); if (typeof o.cutscenes === 'boolean') S.cutscenes = o.cutscenes; if (typeof o.sound === 'boolean') S.sound = o.sound; }
    } catch (e) { /* ignore */ }
  }
  function saveSettings() {
    try { localStorage.setItem('wchess_settings', JSON.stringify({ cutscenes: S.cutscenes, sound: S.sound })); } catch (e) {}
  }

  /* ---------------- helpers ---------------- */
  function isTeam() { return S.mode === 'team1' || S.mode === 'team4'; }
  function spriteFor(color, type) { return `assets/pieces/${color === 'w' ? 'white' : 'black'}_${TYPENAME[type]}.png`; }
  function pieceColor(piece) { return isTeam() ? TeamColor(piece[0]) : piece[0]; }
  function TeamColor(army) { return (army === 'S' || army === 'N') ? 'w' : 'b'; }
  function humanControlsArmy(army) { return S.human.indexOf(army) >= 0; }
  function humanControlsColor(color) { return S.human.indexOf(color) >= 0; }

  function showToast(msg, ms) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => t.classList.add('hidden'), ms || 1500);
  }

  /* ---------------- board / rendering ---------------- */
  function buildBoard(n) {
    S.n = n;
    const board = $('board');
    const frame = $('boardFrame');
    frame.style.setProperty('--n', n);
    board.innerHTML = '';
    board.style.setProperty('--n', n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const d = document.createElement('div');
        let cls = 'sq ';
        if (n === 14 && !teamUtil.valid(r, c)) cls += 'wall';
        else cls += ((r + c) % 2 === 0) ? 'light' : 'dark';
        d.className = cls;
        d.dataset.sq = r * n + c;
        d.dataset.r = r; d.dataset.c = c;
        board.appendChild(d);
      }
    }
    const tint = document.createElement('div');
    tint.className = 'tint';
    board.appendChild(tint);
  }

  function sqToRig(sq) { return { r: Math.floor(sq / S.n), c: sq % S.n }; }

  function renderPieces() {
    const layer = $('pieces');
    layer.innerHTML = '';
    const g = S.game; if (!g) return;
    const n = S.n;
    for (let sq = 0; sq < g.board.length; sq++) {
      const p = g.board[sq]; if (!p) continue;
      const { r, c } = sqToRig(sq);
      const army = isTeam() ? p[0] : null;
      const color = isTeam() ? TeamColor(army) : p[0];
      const type = p[1];
      const petrified = isTeam() && g.petrified && g.petrified.has(sq);
      const wrap = document.createElement('div');
      wrap.className = 'pw ' + (color === 'w' ? 'plight' : 'pdark');
      if (isTeam()) {
        const info = teamUtil.INFO[army];
        wrap.classList.add('army-' + army, 'aura-' + info.aura);
        if (petrified) wrap.classList.add('petrified');
      }
      // checked king highlight
      const curArmy = isTeam() ? g.army() : g.turn;
      const inCheckNow = isTeam() ? (!g.eliminated[curArmy] && g.inCheck(curArmy)) : g.inCheck(g.turn);
      const kingSq = inCheckNow ? (isTeam() ? g.findKing(curArmy) : g.findKing(g.turn)) : -1;
      if (sq === kingSq) wrap.classList.add('checked-king');
      wrap.style.setProperty('--r', r);
      wrap.style.setProperty('--c', c);
      wrap.style.setProperty('--ph', String(Math.round(PIECE_H[type] * 100)));
      wrap.dataset.sq = sq;
      wrap.dataset.piece = p;
      const sh = document.createElement('span');
      sh.className = 'pshadow';
      wrap.appendChild(sh);
      const img = document.createElement('img');
      img.src = spriteFor(color, type);
      img.alt = (color === 'w' ? '백 ' : '흑 ') + PIECE_KO[type];
      img.draggable = false;
      wrap.appendChild(img);
      layer.appendChild(wrap);
    }
  }

  function renderHL() {
    const layer = $('hlLayer');
    layer.innerHTML = '';
    const g = S.game; if (!g) return;
    const add = (sq, cls) => {
      const { r, c } = sqToRig(sq);
      const d = document.createElement('div');
      d.className = 'hl ' + cls;
      d.style.setProperty('--r', r);
      d.style.setProperty('--c', c);
      layer.appendChild(d);
    };
    if (S.lastMove) { add(S.lastMove.from, 'last-from'); add(S.lastMove.to, 'last'); }
    if (S.sel !== null) {
      add(S.sel, 'sel');
      for (const m of S.legal) add(m.to, m.cap ? 'cap' : 'dot');
    }
    // check glow
    if (isTeam()) {
      const a = g.army();
      if (!g.winner && !g.draw && !g.eliminated[a] && g.inCheck(a)) {
        const ks = g.findKing(a); if (ks >= 0) add(ks, 'check');
      }
    } else {
      if (g.inCheck(g.turn)) { const ks = g.findKing(g.turn); if (ks >= 0) add(ks, 'check'); }
    }
  }

  function updateModeChip() {
    const el = $('modeChip');
    if (S.mode === 'ai') el.textContent = `1:1 마법사 체스 · AI ${DIFF_KO[S.difficulty]}`;
    else if (S.mode === 'local') el.textContent = '1:1 마법사 체스 · 2인 로컬';
    else if (S.mode === 'team1') el.textContent = `2:2 팀전 · 1인+아군 AI (${DIFF_KO[S.difficulty]})`;
    else if (S.mode === 'team4') el.textContent = '2:2 팀전 · 4인 로컬';
    else el.textContent = '마법사 체스';
  }

  function renderSide() {
    const g = S.game; if (!g) return;
    const turnCard = $('turnCard'), turnDot = $('turnDot'), turnText = $('turnText'), turnSub = $('turnSub');
    const armyStrip = $('armyStrip');
    const capCard = $('capturedCard');

    if (!isTeam()) {
      armyStrip.classList.add('hidden');
      capCard.classList.remove('hidden');
      const white = g.turn === 'w';
      turnDot.style.background = white ? '#f5eedd' : '#23252e';
      turnDot.style.boxShadow = white ? '0 0 12px rgba(255,246,220,.8)' : '0 0 10px rgba(120,130,170,.8)';
      turnText.textContent = white ? '백(아이보리)의 차례' : '흑(흑요석)의 차례';
      const chk = g.inCheck(g.turn);
      const st = g.status();
      let sub = '기물을 선택해 이동하세요';
      if (st.over) sub = '대국 종료';
      else if (S.busy && S.mode === 'ai' && !white) sub = 'AI가 생각 중…';
      else if (chk) sub = '체크! 킹을 지켜야 합니다';
      else if (S.mode === 'ai') sub = white ? '당신은 백 기물입니다' : '';
      else sub = white ? '백 플레이어 차례' : '흑 플레이어 차례';
      turnSub.textContent = sub;
      turnCard.classList.toggle('check', !st.over && chk);
      // captured
      const cap = g.capturedBy();
      $('capByBlack').innerHTML = cap.w.map(p => `<img src="${spriteFor('w', p[1])}" alt="">`).join('');
      $('capByWhite').innerHTML = cap.b.map(p => `<img src="${spriteFor('b', p[1])}" alt="">`).join('');
      // moves
      const rows = g.movePairs();
      $('moveList').innerHTML = rows.map(r => `<li><span class="mn">${r.n}.</span><span class="mw">${r.w}</span><span class="mb">${r.b}</span></li>`).join('');
      const sc = $('movesScroll'); sc.scrollTop = sc.scrollHeight;
      $('statusLine').textContent = S.mode === 'ai'
        ? `난이도 ${DIFF_KO[S.difficulty]} · AI 대전 (당신 = 백)`
        : '한 화면 2인 대전 · 백 vs 흑';
    } else {
      capCard.classList.add('hidden');
      armyStrip.classList.remove('hidden');
      const cur = g.army();
      const info = teamUtil.INFO[cur];
      turnDot.style.background = ARMY_COLOR[cur];
      turnDot.style.boxShadow = `0 0 12px ${ARMY_COLOR[cur]}`;
      const who = (S.mode === 'team1' && cur === 'S') ? ' (플레이어)' : (S.mode === 'team1' ? ' (AI)' : '');
      turnText.textContent = `${info.ko} ${cur === 'S' || cur === 'N' ? '빛의 연합' : '어둠의 연합'} · ${info.ko}쪽 차례${who}`;
      const chk = g.inCheck(cur);
      let sub = '기물을 선택해 이동하세요';
      if (g.winner) sub = '팀 승부 결정!';
      else if (g.draw) sub = '무승부';
      else if (S.busy && (S.mode !== 'team4') && cur !== 'S') sub = `${info.ko}쪽 AI가 생각 중…`;
      else if (chk) sub = `체크! ${info.ko}쪽 킹을 지켜야 합니다`;
      turnSub.textContent = sub;
      turnCard.classList.toggle('check', !g.winner && chk);
      // army strip
      armyStrip.innerHTML = teamUtil.ARMIES.map(a => {
        const inf = teamUtil.INFO[a];
        const dead = g.eliminated[a];
        const cls = ['army-pill', inf.team, a === cur && !dead ? 'active' : '', dead ? 'dead' : ''].join(' ');
        let tag = inf.ko;
        if (S.mode === 'team1') tag += a === 'S' ? '(나)' : '(AI)';
        return `<div class="${cls}"><b>${tag}</b>${inf.team === 'light' ? '빛' : '어둠'}</div>`;
      }).join('');
      // moves list
      $('moveList').innerHTML = g.history.map(rec => {
        const a = rec.move.piece[0];
        return `<li class="team-li"><span class="dot" style="background:${ARMY_COLOR[a]};color:${ARMY_COLOR[a]}"></span><span class="txt">${rec.text}</span></li>`;
      }).join('');
      const sc = $('movesScroll'); sc.scrollTop = sc.scrollHeight;
      const deadList = teamUtil.ARMIES.filter(a => g.eliminated[a]).map(a => teamUtil.INFO[a].ko + '쪽');
      $('statusLine').innerHTML = `빛의 연합(남·북) vs 어둠의 연합(서·동) · ${S.mode === 'team1' ? '난이도 ' + DIFF_KO[S.difficulty] : '4인 로컬'}` +
        (deadList.length ? ` · <b>탈락: ${deadList.join(', ')}</b>` : '');
    }
    $('btnUndo').disabled = S.busy || !g.history.length;
  }

  function renderAll() {
    renderPieces();
    renderHL();
    renderSide();
  }

  function tiltRev() {
    const raw = (getComputedStyle(document.documentElement).getPropertyValue('--tilt') || '32deg').trim();
    const deg = parseFloat(raw) || 32;
    return `rotateX(${-deg}deg)`;
  }

  /* ---------------- FLIP animation ---------------- */
  function flipAnimate(oldRects, move, isKnight) {
    // oldRects: [{sq, rect}] ; move.to / castle rook handled by caller list
    const layer = $('pieces');
    const cell = layer.getBoundingClientRect().width / S.n;
    const rev = tiltRev();
    for (const { fromSq, toSq, knight } of animateList(move)) {
      const oldRect = oldRects[fromSq];
      const el = layer.querySelector(`.pw[data-sq="${toSq}"]`);
      if (!oldRect || !el) continue;
      const img = el.querySelector('img');
      if (!img) continue;
      const nr = el.getBoundingClientRect();
      const dx = oldRect.left - nr.left, dy = oldRect.top - nr.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      if (knight) {
        img.animate([
          { transform: `translate(${dx}px, ${dy}px) ${rev}` },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.55 - cell * 0.75}px) ${rev} scale(1.08)` },
          { transform: `translate(0, 0) ${rev}` }
        ], { duration: 380, easing: 'cubic-bezier(.3,.6,.4,1)' });
        el.style.zIndex = 999;
      } else {
        img.animate([
          { transform: `translate(${dx}px, ${dy}px) ${rev} scale(1.04)` },
          { transform: `translate(0, 0) ${rev}` }
        ], { duration: 280, easing: 'cubic-bezier(.2,.75,.25,1)' });
      }
    }
  }
  function animateList(move) {
    const list = [{ fromSq: move.from, toSq: move.to, knight: move.piece[1] === 'n' }];
    if (move.castle) {
      const row = move.piece[0] === 'w' ? 7 : 0;
      const n = S.n;
      if (move.castle === 'K') list.push({ fromSq: row * n + 7, toSq: row * n + 5, knight: false });
      else list.push({ fromSq: row * n + 0, toSq: row * n + 3, knight: false });
    }
    return list;
  }
  function captureOldRects(move) {
    const layer = $('pieces');
    const rects = {};
    for (const { fromSq } of animateList(move)) {
      const el = layer.querySelector(`.pw[data-sq="${fromSq}"]`);
      if (el) rects[fromSq] = el.getBoundingClientRect();
    }
    return rects;
  }

  /* ---------------- coordinates & screen effects ---------------- */
  function sqCenterViewport(sq) {
    const { r, c } = sqToRig(sq);
    const rect = $('pieces').getBoundingClientRect();
    const cw = rect.width / S.n, ch = rect.height / S.n;
    return { x: rect.left + (c + 0.5) * cw, y: rect.top + (r + 0.5) * ch };
  }
  function flashScreen() {
    const f = $('flash');
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }
  function shakeBoard() {
    const b = $('boardFrame');
    b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
    setTimeout(() => b.classList.remove('shake'), 640);
  }

  /* ---------------- cutscene ---------------- */
  let cutTimer = null, cutRaf = null, cutResolve = null;
  function cutsceneSrc(type, color) {
    if (type === 'knight' && color === 'b') return 'assets/videos/knight_black.mp4';
    return `assets/videos/${type}_white.mp4`;
  }
  function playCutscene(type, color) {
    return new Promise(resolve => {
      const overlay = $('cutOverlay');
      const video = $('cutVideo');
      const bar = $('cutBar');
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        clearTimeout(cutTimer); cancelAnimationFrame(cutRaf);
        overlay.classList.add('closing');
        setTimeout(() => { overlay.classList.add('hidden'); overlay.classList.remove('closing'); try { video.pause(); } catch (e) {} }, 210);
        cutResolve = null;
        resolve();
      };
      cutResolve = finish;
      overlay.classList.remove('hidden', 'closing');
      const KO2 = { king: '킹', queen: '퀸', rook: '룩', bishop: '비숍', knight: '나이트', pawn: '폰' };
      $('cutCaption').innerHTML = `${KO2[type]} <b>${CUT_NAME[type] || '스톤 스매시'}</b>${color === 'b' ? ' — 흑요석의 분노' : ' — 아이보리의 심판'}`;
      const src = cutsceneSrc(type, color);
      video.style.filter = (color === 'b' && src.indexOf('knight_black') < 0) ? 'brightness(.68) saturate(.6) contrast(1.1)' : '';
      video.muted = !sfx.enabled;
      video.volume = 1;
      try { video.currentTime = 0; } catch (e) {}
      if (video.dataset.src !== src) { video.src = src; video.dataset.src = src; }
      bar.style.width = '0%';
      const start = performance.now();
      let playTried = false;
      window.__cutLog = window.__cutLog || [];
      const attempt = video.play();
      window.__cutLog.push('play1:' + (attempt ? 'p' : 'null'));
      if (attempt && attempt.catch) {
        attempt.catch(err => {
          window.__cutLog.push('play1err:' + (err && err.name) + ':' + (err && err.message || '').slice(0, 60));
          // autoplay with sound may be blocked (e.g. AI-initiated capture) -> play muted, else just resolve
          video.muted = true;
          const p2 = video.play();
          window.__cutLog.push('play2:' + (p2 ? 'p' : 'null'));
          if (p2 && p2.catch) p2.catch(err2 => { window.__cutLog.push('play2err:' + (err2 && err2.name)); finish(); });
        });
      }
      video.addEventListener('error', () => { window.__cutLog.push('verr:' + (video.error && video.error.code)); finish(); });
      video.addEventListener('loadeddata', () => window.__cutLog.push('loadeddata'));
      video.addEventListener('playing', () => window.__cutLog.push('playing'));
      const tick = () => {
        const dur = (isFinite(video.duration) && video.duration > 0) ? video.duration : 3.0;
        const t = video.currentTime || 0;
        bar.style.width = Math.min(100, (t / dur) * 100) + '%';
        // safety timer when the video cannot advance
        if (performance.now() - start > 6200) { finish(); return; }
        cutRaf = requestAnimationFrame(tick);
      };
      cutRaf = requestAnimationFrame(tick);
      const onEnded = () => { video.removeEventListener('ended', onEnded); finish(); };
      video.addEventListener('ended', onEnded);
      cutTimer = setTimeout(() => { if (video.paused || video.readyState === 0) finish(); }, 5200); // if playback never starts
    });
  }
  function skipCutscene() { if (cutResolve) cutResolve(); }

  /* ---------------- promotion ---------------- */
  function choosePromotion(armyOrColor, moves) {
    return new Promise(resolve => {
      const modal = $('promoModal');
      const box = $('promoOptions');
      const color = isTeam() ? TeamColor(armyOrColor) : armyOrColor;
      box.innerHTML = '';
      const opts = moves.map(m => ({ m, type: m.promo }));
      opts.sort((a, b) => ({ q: 0, r: 1, b: 2, n: 3 })[a.type] - ({ q: 0, r: 1, b: 2, n: 3 })[b.type]);
      for (const o of opts) {
        const b = document.createElement('button');
        b.className = 'promo-opt';
        b.innerHTML = `<img src="${spriteFor(color, o.type)}" alt=""><span>${PIECE_KO[o.type]}으로 승격</span>`;
        b.onclick = () => { modal.classList.add('hidden'); sfx.ui(); resolve(o.m); };
        box.appendChild(b);
      }
      modal.classList.remove('hidden');
    });
  }

  /* ---------------- move execution ---------------- */
  async function executeMove(move) {
    const g = S.game;
    S.busy = true;
    S.sel = null; S.legal = []; renderHL(); renderSide();
    const isTeamMode = isTeam();
    const attackerColor = isTeamMode ? TeamColor(move.piece[0]) : move.piece[0];
    const attackerType = move.piece[1];
    const victimColor = move.cap ? (isTeamMode ? TeamColor(move.cap[0]) : move.cap[0]) : null;

    // ① cinematic cutscene on capture
    if (move.cap && S.cutscenes) {
      try { await playCutscene(TYPENAME[attackerType], attackerColor); } catch (e) {}
    }

    // ② apply the move
    const oldRects = captureOldRects(move);
    const rec = g.makeMove(move);
    S.lastMove = { from: move.from, to: move.to };

    // ③ board explosion effects on capture
    const center = sqCenterViewport(move.to);
    if (move.cap) {
      fx.explosion(center.x, center.y, victimColor === 'b' ? 'b' : 'w');
      flashScreen(); shakeBoard();
      sfx.capture();
    } else if (isTeamMode && rec.events && rec.events.some(e => e.type === 'eliminated')) {
      sfx.capture(); shakeBoard();
    } else if (move.castle) sfx.castle();
    else if (move.promo) sfx.promote();
    else sfx.move();

    // ④ re-render with FLIP slide animation
    renderPieces();
    flipAnimate(oldRects, move);
    renderHL();

    // ⑤ event feedback (team)
    if (isTeamMode && rec.events) {
      for (const ev of rec.events) {
        if (ev.type === 'eliminated') {
          const ks = rec.move.to;
          const c2 = sqCenterViewport(ks);
          fx.puff(c2.x, c2.y);
          sfx.eliminate();
          shakeBoard();
          const ko = teamUtil.INFO[ev.army].ko;
          showToast(ev.reason === 'kingcapture' ? `${ko}쪽 킹이 쓰러졌다! ${ko}쪽 석화!` : `${ko}쪽 체크메이트! ${ko}쪽 석화!`, 2200);
          renderPieces(); renderHL();
        }
      }
    }
    // ⑥ check feedback
    if (!isTeamMode) {
      const st = g.status();
      if (!st.over && st.check) { sfx.check(); showToast('체크!', 1100); }
      renderSide();
      S.busy = false;
      if (st.over) { endGame(st); return; }
    } else {
      if (rec.events && rec.events.some(e => e.type === 'check')) { sfx.check(); showToast('체크!', 1000); }
      renderSide();
      S.busy = false;
      const st = g.status();
      if (st.over) { endGame(st); return; }
    }
    scheduleAI();
  }

  function scheduleAI() {
    const g = S.game; if (!g || S.over) return;
    if (S.mode === 'ai') {
      if (g.turn !== 'b') return;
      S.busy = true; renderSide();
      clearTimeout(S.aiTimer);
      S.aiTimer = setTimeout(() => {
        const ai = new WizardAI(g);
        const m = ai.chooseMove(S.difficulty);
        if (!m) { S.busy = false; return; }
        executeMove(m);
      }, 480);
    } else if (S.mode === 'team1') {
      const army = g.army();
      if (army === 'S' || g.winner) return;
      S.busy = true; renderSide();
      clearTimeout(S.aiTimer);
      S.aiTimer = setTimeout(() => {
        const ai = new TeamAI(g);
        const m = ai.chooseMove(army, S.difficulty);
        if (!m) { S.busy = false; return; }
        executeMove(m);
      }, 560);
    }
  }

  /* ---------------- end game ---------------- */
  function endGame(st) {
    S.over = true; S.busy = false;
    const modal = $('resultModal');
    const crest = $('resultCrest'), title = $('resultTitle'), sub = $('resultSub');
    if (!isTeam()) {
      if (st.reason === 'checkmate') {
        const w = st.winner;
        title.textContent = w === 'w' ? '체크메이트! 백 기물 승리' : '체크메이트! 흑 기물 승리';
        crest.textContent = w === 'w' ? '♕' : '♛';
        if (S.mode === 'ai') sub.textContent = w === 'w' ? 'AI 흑 기물을 꺾었습니다. 마법사 체스의 승리자!' : 'AI가 승리했습니다. 다시 도전해 보세요.';
        else sub.textContent = `${w === 'w' ? '백' : '흑'} 플레이어 승리!`;
        if (S.mode === 'ai' && w === 'b') sfx.lose(); else sfx.win();
      } else {
        title.textContent = '무승부';
        crest.textContent = '⚖';
        const reasons = { stalemate: '스테일메이트 — 합법적인 수가 없습니다', repetition: '3회 동형 반복', fifty: '50수 규칙', insufficient: '기물 부족' };
        sub.textContent = reasons[st.reason] || '';
        sfx.draw();
      }
    } else {
      if (st.winner) {
        title.textContent = `${TEAM_KO[st.winner]} 승리!`;
        crest.textContent = st.winner === 'light' ? '♕' : '♛';
        sub.textContent = '상대 팀 두 진영의 킹이 모두 쓰러졌습니다.';
        const humanTeam = S.mode === 'team1' ? 'light' : null;
        if (humanTeam && st.winner !== humanTeam) sfx.lose(); else sfx.win();
      } else {
        title.textContent = '무승부'; crest.textContent = '⚖'; sub.textContent = '모든 진영이 쓰러졌습니다.'; sfx.draw();
      }
    }
    renderSide();
    setTimeout(() => modal.classList.remove('hidden'), 1150);
  }

  /* ---------------- user interaction ---------------- */
  function onSquareClick(sq) {
    const g = S.game;
    if (!g || S.busy || S.over) return;
    if (!S.started) return;
    const isTeamMode = isTeam();
    let myTurn;
    if (isTeamMode) myTurn = humanControlsArmy(g.army()) && !g.winner && !g.draw;
    else myTurn = humanControlsColor(g.turn);
    if (!myTurn) return;

    // 1) if something selected, try to move there
    if (S.sel !== null) {
      const cand = S.legal.filter(m => m.to === sq);
      if (cand.length) {
        onSquareClick._resolve(cand);
        return;
      }
    }
    const p = g.board[sq];
    if (p) {
      const owner = isTeamMode ? p[0] : p[0];
      const mine = isTeamMode ? (owner === g.army() && !g.petrified.has(sq)) : (owner === g.turn);
      if (mine) {
        S.sel = sq;
        S.legal = g.movesFrom(sq);
        sfx.select();
        renderHL(); renderSide();
        return;
      }
    }
    if (S.sel !== null) { S.sel = null; S.legal = []; renderHL(); }
  }
  function pickAndMove(cand) {
    if (cand.length > 1) {
      const army = isTeam() ? S.game.army() : S.game.turn;
      choosePromotion(army, cand).then(m => executeMove(m));
    } else {
      executeMove(cand[0]);
    }
  }
  onSquareClick._resolve = pickAndMove;

  /* ---------------- undo ---------------- */
  function undo() {
    const g = S.game; if (!g || S.busy || !g.history.length) return;
    clearTimeout(S.aiTimer);
    S.over = false;
    $('resultModal').classList.add('hidden');
    if (S.mode === 'ai') {
      g.undoMove();
      if (g.history.length && g.turn !== 'w') g.undoMove();
    } else if (S.mode === 'team1') {
      g.undoMove();
      let guard = 0;
      while (g.history.length && g.army() !== 'S' && guard++ < 8) g.undoMove();
      if (g.army() !== 'S' && g.history.length === 0) { /* back to start: S's turn */ }
    } else {
      g.undoMove();
    }
    const top = g.history[g.history.length - 1];
    S.lastMove = top ? { from: top.move.from, to: top.move.to } : null;
    S.sel = null; S.legal = [];
    S.busy = false;
    sfx.ui();
    renderAll();
  }

  /* ---------------- start / rematch / menu ---------------- */
  function startGame(mode, diff) {
    clearTimeout(S.aiTimer);
    $('startScreen').classList.add('hidden');
    $('resultModal').classList.add('hidden');
    $('promoModal').classList.add('hidden');
    $('cutOverlay').classList.add('hidden');
    S.mode = mode; S.difficulty = diff || 'medium';
    S.over = false; S.started = true; S.sel = null; S.legal = []; S.lastMove = null; S.busy = false;
    if (mode === 'ai' || mode === 'local') {
      S.game = new ChessGame();
      S.human = mode === 'ai' ? ['w'] : ['w', 'b'];
      buildBoard(8);
    } else {
      S.game = new TeamGame();
      S.human = mode === 'team1' ? ['S'] : ['S', 'W', 'N', 'E'];
      buildBoard(14);
    }
    updateModeChip();
    renderAll();
    sfx.ensure();
    sfx.ui();
    if (mode === 'ai') showToast(`AI 대전 (${DIFF_KO[S.difficulty]}) — 당신은 백 기물`, 2000);
    else if (mode === 'team1') showToast(`2:2 팀전 — 남(플레이어) + 북(아군 AI) vs 서·동 AI`, 2400);
    else if (mode === 'team4') showToast('2:2 팀전 — 4인 로컬 (남 → 서 → 북 → 동)', 2400);
    preloadCutscenes();
  }

  let preloaded = false;
  function preloadCutscenes() {
    if (preloaded) return; preloaded = true;
    setTimeout(() => {
      ['pawn', 'rook', 'bishop', 'queen', 'king', 'knight'].forEach(t => {
        const v = document.createElement('video');
        v.preload = 'auto'; v.muted = true; v.src = `assets/videos/${t}_white.mp4`;
        v.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.appendChild(v);
      });
    }, 1200);
  }

  /* ---------------- UI bindings ---------------- */
  function refreshToggleButtons() {
    const bc = $('btnCutscene'), bs = $('btnSound');
    bc.classList.toggle('on', S.cutscenes);
    bc.textContent = S.cutscenes ? '컷신 ON' : '컷신 OFF';
    bs.classList.toggle('on', S.sound);
    bs.textContent = S.sound ? '🔊 소리' : '🔇 음소거';
  }

  function initUI() {
    loadSettings();
    fx = new FX($('fxCanvas'));
    fx.start();
    sfx = new SoundFX(); sfx.enabled = S.sound;

    $('board').addEventListener('click', e => {
      const cell = e.target.closest('.sq');
      if (!cell) return;
      onSquareClick(parseInt(cell.dataset.sq, 10));
    });
    $('btnUndo').addEventListener('click', undo);
    $('btnNew').addEventListener('click', () => { sfx.ui(); $('startScreen').classList.remove('hidden'); });
    $('btnMenu').addEventListener('click', () => { sfx.ui(); $('startScreen').classList.remove('hidden'); });
    $('btnRematch').addEventListener('click', () => { sfx.ui(); startGame(S.mode === 'local' ? 'local' : S.mode === 'team4' ? 'team4' : S.mode, S.difficulty); });
    $('btnToMenu').addEventListener('click', () => { sfx.ui(); $('resultModal').classList.add('hidden'); $('startScreen').classList.remove('hidden'); });
    $('btnRules').addEventListener('click', () => { sfx.ui(); $('rulesModal').classList.remove('hidden'); });
    $('btnRulesClose').addEventListener('click', () => { sfx.ui(); $('rulesModal').classList.add('hidden'); });
    $('rulesModal').addEventListener('click', e => { if (e.target === $('rulesModal')) $('rulesModal').classList.add('hidden'); });
    $('btnCutscene').addEventListener('click', () => {
      S.cutscenes = !S.cutscenes; refreshToggleButtons(); saveSettings(); sfx.ui();
      showToast(S.cutscenes ? '파괴 컷신 ON — 포획 시 3초 컷신이 재생됩니다' : '파괴 컷신 OFF', 1400);
    });
    $('btnSound').addEventListener('click', () => {
      S.sound = !S.sound; sfx.enabled = S.sound; refreshToggleButtons(); saveSettings();
      if (S.sound) { sfx.ensure(); sfx.ui(); }
    });
    $('cutOverlay').addEventListener('click', skipCutscene);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (!$('cutOverlay').classList.contains('hidden')) { skipCutscene(); return; }
        if (!$('rulesModal').classList.contains('hidden')) $('rulesModal').classList.add('hidden');
        if (!$('promoModal').classList.contains('hidden')) { $('promoModal').classList.add('hidden'); S.sel = null; S.legal = []; renderHL(); }
      }
    });
    // start-screen buttons
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        sfx.ensure();
        startGame(btn.dataset.mode, btn.dataset.diff || 'medium');
      });
    });
    refreshToggleButtons();
    // debug hooks for testing
    window.WZ = { S, startGame, executeMove, undo, onSquareClick, playCutscene, sfx: () => sfx, fx: () => fx };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
  else initUI();
})();
