/* ============================================================
   Wizard's Chess — 1:1 Standard Chess Engine
   Full orthodox rules: castling, en passant, promotion,
   check / checkmate / stalemate, 3-fold repetition,
   50-move rule, insufficient material, SAN, undo.
   Board indexing: sq = r*8 + c ; r=0 is rank 8 (black home), r=7 rank 1 (white home)
   Pieces are 2-char strings: 'wp','wn','wb','wr','wq','wk','bp',...
   ============================================================ */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const START = [
    'br','bn','bb','bq','bk','bb','bn','br',
    'bp','bp','bp','bp','bp','bp','bp','bp',
    null,null,null,null,null,null,null,null,
    null,null,null,null,null,null,null,null,
    null,null,null,null,null,null,null,null,
    null,null,null,null,null,null,null,null,
    'wp','wp','wp','wp','wp','wp','wp','wp',
    'wr','wn','wb','wq','wk','wb','wn','wr'
  ];
  const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const BISHOP_D = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const ROOK_D = [[-1,0],[1,0],[0,-1],[0,1]];
  const QUEEN_D = BISHOP_D.concat(ROOK_D);

  function sqName(sq) { return FILES[sq & 7] + (8 - (sq >> 3)); }
  function sqFromName(n) { return (8 - parseInt(n[1], 10)) * 8 + FILES.indexOf(n[0]); }
  const other = c => (c === 'w' ? 'b' : 'w');

  class ChessGame {
    constructor() { this.reset(); }

    reset() {
      this.board = START.slice();
      this.turn = 'w';
      this.castling = { wK: true, wQ: true, bK: true, bQ: true };
      this.ep = -1;            // en-passant target square
      this.halfmove = 0;
      this.fullmove = 1;
      this.history = [];       // [{san, move, snapshot, ...}]
      this.posCount = Object.create(null);
      this._countPos(1);
      this._legalCache = null;
    }

    clone() {
      const g = Object.create(ChessGame.prototype);
      g.board = this.board.slice();
      g.turn = this.turn;
      g.castling = Object.assign({}, this.castling);
      g.ep = this.ep;
      g.halfmove = this.halfmove;
      g.fullmove = this.fullmove;
      g.history = this.history.slice();
      g.posCount = Object.assign(Object.create(null), this.posCount);
      g._legalCache = null;
      return g;
    }

    /* ---------- position key & repetition ---------- */
    key() {
      return this.board.map(p => p || '..').join('') + '|' + this.turn + '|' +
        (this.castling.wK ? 'K' : '') + (this.castling.wQ ? 'Q' : '') +
        (this.castling.bK ? 'k' : '') + (this.castling.bQ ? 'q' : '') + '|' + this.ep;
    }
    _countPos(delta) {
      const k = this.key();
      this.posCount[k] = (this.posCount[k] || 0) + delta;
      if (this.posCount[k] <= 0) delete this.posCount[k];
      return this.posCount[k] || 0;
    }
    repetitionCount() { return this.posCount[this.key()] || 0; }

    /* ---------- attacks ---------- */
    isAttacked(sq, by) {
      const b = this.board, r = sq >> 3, c = sq & 7;
      // pawns
      const pd = by === 'w' ? 1 : -1; // pawn of color `by` attacks upward/downward
      for (const dc of [-1, 1]) {
        const rr = r + pd, cc = c + dc;
        if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by + 'p') return true;
      }
      // knights
      for (const [dr, dc] of KNIGHT_D) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by + 'n') return true;
      }
      // king
      for (const [dr, dc] of KING_D) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === by + 'k') return true;
      }
      // sliders
      for (const [dr, dc] of BISHOP_D) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr * 8 + cc];
          if (p) { if (p[0] === by && (p[1] === 'b' || p[1] === 'q')) return true; break; }
          rr += dr; cc += dc;
        }
      }
      for (const [dr, dc] of ROOK_D) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr * 8 + cc];
          if (p) { if (p[0] === by && (p[1] === 'r' || p[1] === 'q')) return true; break; }
          rr += dr; cc += dc;
        }
      }
      return false;
    }
    findKing(color) {
      const k = color + 'k';
      for (let i = 0; i < 64; i++) if (this.board[i] === k) return i;
      return -1;
    }
    inCheck(color) {
      const ks = this.findKing(color);
      if (ks < 0) return false;
      return this.isAttacked(ks, other(color));
    }

    /* ---------- pseudo-legal move generation ---------- */
    _pseudo(color, capturesOnly) {
      const b = this.board, moves = [], me = color, opp = other(color);
      for (let from = 0; from < 64; from++) {
        const p = b[from];
        if (!p || p[0] !== me) continue;
        const r = from >> 3, c = from & 7, t = p[1];
        if (t === 'p') {
          const dir = me === 'w' ? -1 : 1;
          const startRow = me === 'w' ? 6 : 1;
          const promoRow = me === 'w' ? 0 : 7;
          const one = (r + dir) * 8 + c;
          if (!capturesOnly && r + dir >= 0 && r + dir < 8 && !b[one]) {
            if (r + dir === promoRow) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from, to: one, piece: p, cap: null, promo: pr });
            else {
              moves.push({ from, to: one, piece: p, cap: null, promo: null });
              if (r === startRow) {
                const two = (r + 2 * dir) * 8 + c;
                if (!b[two]) moves.push({ from, to: two, piece: p, cap: null, promo: null, double: true });
              }
            }
          }
          for (const dc of [-1, 1]) {
            const rr = r + dir, cc = c + dc;
            if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
            const to = rr * 8 + cc, q = b[to];
            if (q && q[0] === opp) {
              if (rr === promoRow) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from, to, piece: p, cap: q, capSq: to, promo: pr });
              else moves.push({ from, to, piece: p, cap: q, capSq: to, promo: null });
            } else if (!q && to === this.ep) {
              // en passant: the captured pawn sits beside us on the same rank
              const capSq = r * 8 + cc;
              const cp = b[capSq];
              if (cp && cp === opp + 'p') moves.push({ from, to, piece: p, cap: cp, capSq, promo: null, ep: true });
            }
          }
        } else if (t === 'n' || t === 'k') {
          const dirs = t === 'n' ? KNIGHT_D : KING_D;
          for (const [dr, dc] of dirs) {
            const rr = r + dr, cc = c + dc;
            if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
            const to = rr * 8 + cc, q = b[to];
            if (q && q[0] === me) continue;
            if (capturesOnly && !q) continue;
            moves.push({ from, to, piece: p, cap: q || null, capSq: q ? to : -1, promo: null });
          }
        } else {
          const dirs = t === 'b' ? BISHOP_D : t === 'r' ? ROOK_D : QUEEN_D;
          for (const [dr, dc] of dirs) {
            let rr = r + dr, cc = c + dc;
            while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
              const to = rr * 8 + cc, q = b[to];
              if (q) {
                if (q[0] === opp) moves.push({ from, to, piece: p, cap: q, capSq: to, promo: null });
                break;
              }
              if (!capturesOnly) moves.push({ from, to, piece: p, cap: null, capSq: -1, promo: null });
              rr += dr; cc += dc;
            }
          }
        }
      }
      // castling (never in captures-only / quiescence)
      if (!capturesOnly) {
        const homeRow = me === 'w' ? 7 : 0;
        const ks = homeRow * 8 + 4;
        if (b[ks] === me + 'k' && !this.isAttacked(ks, opp)) {
          const kSide = me === 'w' ? this.castling.wK : this.castling.bK;
          const qSide = me === 'w' ? this.castling.wQ : this.castling.bQ;
          if (kSide && !b[homeRow * 8 + 5] && !b[homeRow * 8 + 6] && b[homeRow * 8 + 7] === me + 'r' &&
              !this.isAttacked(homeRow * 8 + 5, opp) && !this.isAttacked(homeRow * 8 + 6, opp)) {
            moves.push({ from: ks, to: homeRow * 8 + 6, piece: me + 'k', cap: null, capSq: -1, promo: null, castle: 'K' });
          }
          if (qSide && !b[homeRow * 8 + 1] && !b[homeRow * 8 + 2] && !b[homeRow * 8 + 3] && b[homeRow * 8] === me + 'r' &&
              !this.isAttacked(homeRow * 8 + 3, opp) && !this.isAttacked(homeRow * 8 + 2, opp)) {
            moves.push({ from: ks, to: homeRow * 8 + 2, piece: me + 'k', cap: null, capSq: -1, promo: null, castle: 'Q' });
          }
        }
      }
      return moves;
    }

    /* ---------- apply / revert (core, silent) ---------- */
    _apply(move) {
      const b = this.board, p = move.piece, me = p[0];
      b[move.from] = null;
      if (move.ep) b[move.capSq] = null;
      b[move.to] = move.promo ? (me + move.promo) : p;
      if (move.castle) {
        const homeRow = me === 'w' ? 7 : 0;
        if (move.castle === 'K') { b[homeRow * 8 + 5] = b[homeRow * 8 + 7]; b[homeRow * 8 + 7] = null; }
        else { b[homeRow * 8 + 3] = b[homeRow * 8]; b[homeRow * 8] = null; }
      }
    }
    _revert(move) {
      const b = this.board, p = move.piece, me = p[0];
      b[move.from] = p;
      b[move.to] = null;
      if (move.ep) b[move.capSq] = move.cap;
      else if (move.cap) b[move.to] = move.cap;
      if (move.castle) {
        const homeRow = me === 'w' ? 7 : 0;
        if (move.castle === 'K') { b[homeRow * 8 + 7] = b[homeRow * 8 + 5]; b[homeRow * 8 + 5] = null; }
        else { b[homeRow * 8] = b[homeRow * 8 + 3]; b[homeRow * 8 + 3] = null; }
      }
    }

    _isLegalAfter(move, me) {
      this._apply(move);
      const ks = this.findKing(me);
      const bad = ks >= 0 && this.isAttacked(ks, other(me));
      this._revert(move);
      return !bad;
    }

    /* ---------- legal moves ---------- */
    legalMoves(color) {
      color = color || this.turn;
      if (color === this.turn && this._legalCache) return this._legalCache;
      const out = [];
      for (const m of this._pseudo(color, false)) {
        if (this._isLegalAfter(m, color)) out.push(m);
      }
      if (color === this.turn) this._legalCache = out;
      return out;
    }
    movesFrom(sq) { return this.legalMoves().filter(m => m.from === sq); }

    /* ---------- SAN ---------- */
    _sanOf(move) {
      const b = this.board;
      if (move.castle) return move.castle === 'K' ? 'O-O' : 'O-O-O';
      const t = move.piece[1];
      let s = '';
      if (t === 'p') {
        if (move.cap) s += FILES[move.from & 7] + 'x';
        s += sqName(move.to);
        if (move.promo) s += '=' + move.promo.toUpperCase();
        return s;
      }
      // disambiguation among same-type pieces that could reach the same square
      const others = this.legalMoves().filter(m2 => m2 !== move && m2.piece === move.piece && m2.to === move.to);
      s += t.toUpperCase();
      if (others.length) {
        const sameFile = others.some(m2 => (m2.from & 7) === (move.from & 7));
        const sameRank = others.some(m2 => (m2.from >> 3) === (move.from >> 3));
        if (!sameFile) s += FILES[move.from & 7];
        else if (!sameRank) s += (8 - (move.from >> 3));
        else s += sqName(move.from);
      }
      if (move.cap) s += 'x';
      s += sqName(move.to);
      return s;
    }

    /* ---------- make move (with history + SAN) ---------- */
    makeMove(move) {
      const me = this.turn, opp = other(me);
      const sanBase = this._sanOf(move);
      const snapshot = {
        board: this.board.slice(), turn: this.turn,
        castling: Object.assign({}, this.castling), ep: this.ep,
        halfmove: this.halfmove, fullmove: this.fullmove, sanBase
      };
      this._apply(move);

      // castling rights bookkeeping
      const pt = move.piece[1];
      if (pt === 'k') { if (me === 'w') { this.castling.wK = false; this.castling.wQ = false; } else { this.castling.bK = false; this.castling.bQ = false; } }
      if (move.from === 63 || move.to === 63) this.castling.wK = false;
      if (move.from === 56 || move.to === 56) this.castling.wQ = false;
      if (move.from === 7 || move.to === 7) this.castling.bK = false;
      if (move.from === 0 || move.to === 0) this.castling.bQ = false;

      // en-passant target
      this.ep = move.double ? ((move.from + move.to) / 2) : -1;

      // halfmove clock
      if (pt === 'p' || move.cap) this.halfmove = 0; else this.halfmove++;
      if (me === 'b') this.fullmove++;

      this.turn = opp;
      this._legalCache = null;

      // SAN suffix
      let suffix = '';
      if (this.inCheck(opp)) {
        suffix = this.legalMoves(opp).length === 0 ? '#' : '+';
      }
      else if (this.legalMoves(opp).length === 0) suffix = ' ½';
      const san = sanBase + suffix;

      const rep = this._countPos(1);
      const rec = { move, san, snapshot, captured: move.cap ? { piece: move.cap, sq: move.capSq } : null, rep };
      this.history.push(rec);
      return rec;
    }

    undoMove() {
      const rec = this.history.pop();
      if (!rec) return null;
      this._countPos(-1);
      const s = rec.snapshot;
      this.board = s.board; this.turn = s.turn; this.castling = s.castling; this.ep = s.ep;
      this.halfmove = s.halfmove; this.fullmove = s.fullmove;
      this._legalCache = null;
      return rec;
    }

    /* ---------- status ---------- */
    _insufficient() {
      const b = this.board;
      const minor = { w: [], b: [] };
      for (let i = 0; i < 64; i++) {
        const p = b[i]; if (!p) continue;
        const t = p[1];
        if (t === 'k') continue;
        if (t === 'p' || t === 'r' || t === 'q') return false;
        minor[p[0]].push(t + ((i >> 3) + (i & 7)) % 2);
      }
      const tot = minor.w.length + minor.b.length;
      if (tot === 0) return true;
      if (tot === 1) return true;                      // K+minor vs K
      if (tot === 2 && minor.w.length === 1 && minor.b.length === 1 && minor.w[0] === minor.b[0] && (minor.w[0][0] === 'b')) return true; // same-colour bishops
      return false;
    }
    status() {
      const moves = this.legalMoves();
      const check = this.inCheck(this.turn);
      if (moves.length === 0) {
        if (check) return { over: true, winner: other(this.turn), reason: 'checkmate' };
        return { over: true, winner: null, reason: 'stalemate' };
      }
      if (this.halfmove >= 100) return { over: true, winner: null, reason: 'fifty' };
      if (this.repetitionCount() >= 3) return { over: true, winner: null, reason: 'repetition' };
      if (this._insufficient()) return { over: true, winner: null, reason: 'insufficient' };
      return { over: false, check, winner: null, reason: null };
    }

    /* ---------- helpers for UI ---------- */
    kingSquare(color) { return this.findKing(color); }
    capturedBy() {
      // returns lists of captured pieces: {w:[...white pieces captured], b:[...]}
      const w = [], b = [];
      for (const h of this.history) {
        if (!h.captured) continue;
        const piece = h.captured.piece;
        if (piece[0] === 'w') w.push(piece); else b.push(piece);
      }
      return { w, b };
    }
    movePairs() {
      // [[1. e4 e5],[2. ...]] grouped by full moves
      const rows = [];
      for (let i = 0; i < this.history.length; i++) {
        const h = this.history[i];
        // reconstruct side to move: snapshot.turn
        const side = h.snapshot.turn;
        const n = h.snapshot.fullmove;
        if (side === 'w') rows.push({ n, w: h.san, b: '' });
        else {
          if (rows.length && rows[rows.length - 1].n === n && rows[rows.length - 1].b === '') rows[rows.length - 1].b = h.san;
          else rows.push({ n, w: '…', b: h.san });
        }
      }
      return rows;
    }
  }

  root.ChessGame = ChessGame;
  root.chessUtil = { sqName, sqFromName, FILES };
  if (typeof module !== 'undefined' && module.exports) module.exports = { ChessGame };
})(typeof window !== 'undefined' ? window : globalThis);
