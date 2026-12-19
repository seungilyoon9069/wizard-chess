/* ============================================================
   Wizard's Chess — 2:2 Team Chess Engine (14×14 cross board)
   Armies (clockwise turn order): S → W → N → E
   Teams: light = S + N (ivory / gold aura)
          dark  = W + E (obsidian / crimson aura)
   Board: 14×14, the four 3×3 corners are gothic castle wall (invalid).
   Piece codes: army letter (uppercase S W N E) + type (lowercase p n b r q k)
   ============================================================ */
(function (root) {
  'use strict';

  const N = 14;
  const ARMIES = ['S', 'W', 'N', 'E'];
  const TEAM = { S: 'light', N: 'light', W: 'dark', E: 'dark' };
  const COLOR = { S: 'w', N: 'w', W: 'b', E: 'b' };
  const ORDER = { S: 0, W: 1, N: 2, E: 3 };
  const FILES = 'ABCDEFGHIJKLMN';
  const BACK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

  const INFO = {
    S: { ko: '남', label: '남쪽 · 빛의 연합', color: 'w', team: 'light', aura: 'south', en: 'SOUTH' },
    W: { ko: '서', label: '서쪽 · 어둠의 연합', color: 'b', team: 'dark', aura: 'west', en: 'WEST' },
    N: { ko: '북', label: '북쪽 · 빛의 연합', color: 'w', team: 'light', aura: 'north', en: 'NORTH' },
    E: { ko: '동', label: '동쪽 · 어둠의 연합', color: 'b', team: 'dark', aura: 'east', en: 'EAST' }
  };

  // forward direction of each army (dr, dc)
  const DIR = { S: [-1, 0], N: [1, 0], W: [0, 1], E: [0, -1] };
  const PAWN_START = { S: 12, N: 1, W: 1, E: 12 };
  const PROMO_LINE = { S: 0, N: 13, W: 13, E: 0 };
  const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const BISHOP_D = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const ROOK_D = [[-1,0],[1,0],[0,-1],[0,1]];
  const QUEEN_D = BISHOP_D.concat(ROOK_D);

  const idx = (r, c) => r * N + c;
  const rr = i => (i / N) | 0;
  const cc = i => i % N;
  const valid = (r, c) => r >= 0 && r < N && c >= 0 && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
  const sqName = i => FILES[cc(i)] + (N - rr(i));
  const otherTeam = t => (t === 'light' ? 'dark' : 'light');
  const isEnemy = (pa, pb) => TEAM[pa[0]] !== TEAM[pb[0]];

  class TeamGame {
    constructor(settings) {
      this.settings = settings || {};
      this.reset();
    }

    reset() {
      this.board = new Array(N * N).fill(null);
      // invalid corners stay null (marked invalid by valid())
      const place = (r, c, p) => { this.board[idx(r, c)] = p; };
      // South: row 13 back, row 12 pawns, cols 3..10
      for (let i = 0; i < 8; i++) { place(13, 3 + i, 'S' + BACK[i]); place(12, 3 + i, 'Sp'); }
      // North: row 0 back, row 1 pawns
      for (let i = 0; i < 8; i++) { place(0, 3 + i, 'N' + BACK[i]); place(1, 3 + i, 'Np'); }
      // West: col 0 back, col 1 pawns, rows 3..10
      for (let i = 0; i < 8; i++) { place(3 + i, 0, 'W' + BACK[i]); place(3 + i, 1, 'Wp'); }
      // East: col 13 back, col 12 pawns
      for (let i = 0; i < 8; i++) { place(3 + i, 13, 'E' + BACK[i]); place(3 + i, 12, 'Ep'); }

      this.turn = 0;                                  // index into ARMIES: S→W→N→E
      this.eliminated = { S: false, W: false, N: false, E: false };
      this.petrified = new Set();                     // squares of petrified statues
      this.ep = -1;                                   // en-passant target square
      this.epArmy = null;
      this.history = [];
      this._legalCache = null;
      this.winner = null;                             // 'light' | 'dark' | null
      this.draw = false;
    }

    army() { return ARMIES[this.turn]; }
    teamOf(army) { return TEAM[army]; }
    colorOf(piece) { return COLOR[piece[0]]; }

    /* ---------------- attacks / check ---------------- */
    _attacksSquare(from, target) {
      const b = this.board, p = b[from];
      if (!p) return false;
      const a = p[0], t = p[1];
      const r = rr(from), c = cc(from), tr = rr(target), tc = cc(target);
      const dr = tr - r, dc = tc - c;
      if (t === 'p') {
        const [fr, fc] = DIR[a];
        if (dr === fr && Math.abs(dc) === 1) return true;
        return false;
      }
      if (t === 'n') return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
      if (t === 'k') return Math.max(Math.abs(dr), Math.abs(dc)) === 1;
      const isDiag = Math.abs(dr) === Math.abs(dc) && dr !== 0;
      const isOrth = (dr === 0) !== (dc === 0);
      if (t === 'b' && !isDiag) return false;
      if (t === 'r' && !isOrth) return false;
      if (t === 'q' && !isDiag && !isOrth) return false;
      const sr = Math.sign(dr), sc = Math.sign(dc);
      let r2 = r + sr, c2 = c + sc;
      while (r2 !== tr || c2 !== tc) {
        if (b[idx(r2, c2)]) return false;
        r2 += sr; c2 += sc;
      }
      return true;
    }

    findKing(army) {
      const k = army + 'k';
      for (let i = 0; i < N * N; i++) if (this.board[i] === k && !this.petrified.has(i)) return i;
      return -1;
    }

    isAttacked(sq, byTeam, excludeArmy) {
      const b = this.board;
      for (let i = 0; i < N * N; i++) {
        const p = b[i];
        if (!p) continue;
        const a = p[0];
        if (excludeArmy && a === excludeArmy) continue;
        if (TEAM[a] !== byTeam) continue;
        if (this.petrified.has(i)) continue;
        if (this._attacksSquare(i, sq)) return true;
      }
      return false;
    }

    inCheck(army) {
      if (this.eliminated[army]) return false;
      const ks = this.findKing(army);
      if (ks < 0) return false;
      return this.isAttacked(ks, otherTeam(TEAM[army]), army);
    }

    /* ---------------- pseudo-legal moves ---------------- */
    _pseudo(army) {
      const b = this.board, moves = [], team = TEAM[army];
      for (let from = 0; from < N * N; from++) {
        const p = b[from];
        if (!p || p[0] !== army) continue;
        if (this.petrified.has(from)) continue;
        const r = rr(from), c = cc(from), t = p[1];
        const push = (to, cap, extra) => {
          const q = b[to];
          if (q && (!isEnemy(p, q) || this.petrified.has(to))) return;
          moves.push(Object.assign({ from, to, piece: p, cap: q || null, capSq: q ? to : -1, promo: null, army }, extra || {}));
        };
        if (t === 'p') {
          const [dr, dc] = DIR[army];
          const r1 = r + dr, c1 = c + dc;
          if (valid(r1, c1) && !b[idx(r1, c1)]) {
            const to = idx(r1, c1);
            const promoLine = (dr !== 0) ? r1 === PROMO_LINE[army] : c1 === PROMO_LINE[army];
            if (promoLine) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from, to, piece: p, cap: null, capSq: -1, promo: pr, army });
            else {
              moves.push({ from, to, piece: p, cap: null, capSq: -1, promo: null, army });
              // double step from starting rank
              const startRank = PAWN_START[army];
              const onStart = (dr !== 0) ? r === startRank : c === startRank;
              if (onStart) {
                const r2 = r + 2 * dr, c2 = c + 2 * dc;
                if (valid(r2, c2) && !b[idx(r2, c2)]) moves.push({ from, to: idx(r2, c2), piece: p, cap: null, capSq: -1, promo: null, army, double: true });
              }
            }
          }
          // diagonal captures
          const diag = (dr !== 0) ? [[r + dr, c - 1], [r + dr, c + 1]] : [[r - 1, c + dc], [r + 1, c + dc]];
          for (const [r2, c2] of diag) {
            if (!valid(r2, c2)) continue;
            const to = idx(r2, c2), q = b[to];
            if (q) {
              if (!isEnemy(p, q) || this.petrified.has(to)) continue;
              const promoLine = (dr !== 0) ? r2 === PROMO_LINE[army] : c2 === PROMO_LINE[army];
              if (promoLine) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from, to, piece: p, cap: q, capSq: to, promo: pr, army });
              else moves.push({ from, to, piece: p, cap: q, capSq: to, promo: null, army });
            } else if (to === this.ep && this.epArmy && TEAM[this.epArmy] !== team) {
              // en passant: the captured pawn sits beside us
              const capSq = (dr !== 0) ? idx(r, c2) : idx(r2, c);
              const cp = b[capSq];
              if (cp && cp === this.epArmy + 'p' && cp[0] !== army) {
                moves.push({ from, to, piece: p, cap: cp, capSq, promo: null, army, ep: true });
              }
            }
          }
        } else if (t === 'n' || t === 'k') {
          const dirs = t === 'n' ? KNIGHT_D : KING_D;
          for (const [dr, dc] of dirs) {
            const r2 = r + dr, c2 = c + dc;
            if (!valid(r2, c2)) continue;
            push(idx(r2, c2), null, {});
          }
        } else {
          const dirs = t === 'b' ? BISHOP_D : t === 'r' ? ROOK_D : QUEEN_D;
          for (const [dr, dc] of dirs) {
            let r2 = r + dr, c2 = c + dc;
            while (valid(r2, c2)) {
              const to = idx(r2, c2), q = b[to];
              if (q) {
                if (isEnemy(p, q) && !this.petrified.has(to)) moves.push({ from, to, piece: p, cap: q, capSq: to, promo: null, army });
                break;
              }
              moves.push({ from, to, piece: p, cap: null, capSq: -1, promo: null, army });
              r2 += dr; c2 += dc;
            }
          }
        }
      }
      return moves;
    }

    _apply(m) {
      const b = this.board, p = m.piece, a = p[0];
      b[m.from] = null;
      if (m.ep) b[m.capSq] = null;
      b[m.to] = m.promo ? (a + m.promo) : p;
    }
    _revert(m) {
      const b = this.board, p = m.piece;
      b[m.from] = p;
      if (m.cap) {
        if (m.ep) { b[m.to] = null; b[m.capSq] = m.cap; }
        else b[m.to] = m.cap;
      } else b[m.to] = null;
    }
    _legalAfter(m, army) {
      const team = TEAM[army];
      const ks0 = this.findKing(army);
      this._apply(m);
      let ok = true;
      if (ks0 >= 0) {
        const ks = this.findKing(army);
        if (ks < 0) ok = false;
        else if (this.isAttacked(ks, otherTeam(team), army)) ok = false;
      }
      this._revert(m);
      return ok;
    }

    legalMoves(army) {
      army = army || this.army();
      if (this.eliminated[army]) return [];
      if (army === this.army() && this._legalCache) return this._legalCache;
      const out = [];
      for (const m of this._pseudo(army)) {
        if (m.cap && m.cap[1] === 'k') { out.push(m); continue; }   // capturing a king is always allowed
        if (this._legalAfter(m, army)) out.push(m);
      }
      if (army === this.army()) this._legalCache = out;
      return out;
    }
    movesFrom(sq) { return this.legalMoves().filter(m => m.from === sq); }

    /* ---------------- elimination ---------------- */
    _petrifyArmy(army) {
      this.eliminated[army] = true;
      for (let i = 0; i < N * N; i++) {
        const p = this.board[i];
        if (p && p[0] === army) this.petrified.add(i);
      }
    }

    /* ---------------- make move ---------------- */
    makeMove(m) {
      const army = m.piece[0];
      const snapshot = {
        board: this.board.slice(), turn: this.turn,
        eliminated: Object.assign({}, this.eliminated),
        petrified: new Set(this.petrified),
        ep: this.ep, epArmy: this.epArmy, winner: this.winner, draw: this.draw
      };
      const events = [];

      this._apply(m);
      // en passant target
      if (m.double) {
        const [dr, dc] = DIR[army];
        this.ep = idx(rr(m.from) + dr, cc(m.from) + dc);
        this.epArmy = army;
      } else { this.ep = -1; this.epArmy = null; }
      this._legalCache = null;

      // king captured directly?
      if (m.cap && m.cap[1] === 'k') {
        const victim = m.cap[0];
        this._petrifyArmy(victim);
        events.push({ type: 'eliminated', army: victim, reason: 'kingcapture' });
        this._checkTeamWin(events);
      }

      // advance turn to next alive army
      let guard = 0;
      do {
        this.turn = (this.turn + 1) % 4;
        if (this.winner) break;
        const a = this.army();
        if (this.eliminated[a]) continue;
        // checkmate / stalemate check for the army about to move
        const ms = this.legalMoves(a);
        if (ms.length === 0) {
          const reason = this.inCheck(a) ? 'checkmate' : 'stalemate';
          this._petrifyArmy(a);
          events.push({ type: 'eliminated', army: a, reason });
          this._checkTeamWin(events);
          continue;
        }
        break;
      } while (guard++ < 8);

      const cur = this.army();
      const check = !this.winner && !this.eliminated[cur] && this.inCheck(cur);
      if (check) events.push({ type: 'check', army: cur });

      const text = this._moveText(m);
      const rec = { move: m, text, snapshot, events, captured: m.cap ? { piece: m.cap, sq: m.capSq } : null };
      this.history.push(rec);
      this._legalCache = null;
      return rec;
    }

    _checkTeamWin(events) {
      const lightAlive = ARMIES.filter(a => TEAM[a] === 'light' && !this.eliminated[a]);
      const darkAlive = ARMIES.filter(a => TEAM[a] === 'dark' && !this.eliminated[a]);
      if (lightAlive.length === 0 && darkAlive.length > 0) { this.winner = 'dark'; events.push({ type: 'win', team: 'dark' }); }
      else if (darkAlive.length === 0 && lightAlive.length > 0) { this.winner = 'light'; events.push({ type: 'win', team: 'light' }); }
      else if (lightAlive.length === 0 && darkAlive.length === 0) { this.draw = true; events.push({ type: 'draw' }); }
    }

    undoMove() {
      const rec = this.history.pop();
      if (!rec) return null;
      const s = rec.snapshot;
      this.board = s.board; this.turn = s.turn; this.eliminated = s.eliminated; this.petrified = s.petrified;
      this.ep = s.ep; this.epArmy = s.epArmy; this.winner = s.winner; this.draw = s.draw;
      this._legalCache = null;
      return rec;
    }

    _moveText(m) {
      const a = m.piece[0], t = m.piece[1];
      const names = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
      let s = `${INFO[a].ko} ${names[t]} ${sqName(m.from)}→${sqName(m.to)}`;
      if (m.cap) s += ' ×';
      if (m.promo) s += ' ' + names[m.promo];
      return s;
    }

    /* status for UI */
    status() {
      if (this.winner) return { over: true, winner: this.winner, reason: 'teamwin' };
      if (this.draw) return { over: true, winner: null, reason: 'draw' };
      const a = this.army();
      return { over: false, army: a, check: this.inCheck(a) };
    }
    aliveArmies() { return ARMIES.filter(a => !this.eliminated[a]); }
  }

  root.TeamGame = TeamGame;
  root.teamUtil = { N, ARMIES, TEAM, COLOR, INFO, DIR, valid, idx, rr, cc, sqName, FILES };
  if (typeof module !== 'undefined' && module.exports) module.exports = { TeamGame };
})(typeof window !== 'undefined' ? window : globalThis);
