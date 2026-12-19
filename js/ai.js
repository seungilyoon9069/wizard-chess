/* ============================================================
   Wizard's Chess — 1:1 AI  (alpha-beta + PST + quiescence)
   Depends on ChessGame (chess-engine.js)
   ============================================================ */
(function (root) {
  'use strict';

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  const PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0
    ],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50
    ],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20
    ],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0
    ],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20
    ],
    k: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20
    ],
    kEnd: [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50
    ]
  };

  function evaluate(game) {
    const b = game.board;
    let score = 0, phaseMat = 0;
    const counts = { w: { b: 0 }, b: { b: 0 } };
    for (let i = 0; i < 64; i++) {
      const p = b[i]; if (!p) continue;
      const t = p[1];
      if (t !== 'p' && t !== 'k') phaseMat += VAL[t];
      if (t === 'b') counts[p[0]].b++;
    }
    const endgame = phaseMat <= 1300;
    for (let i = 0; i < 64; i++) {
      const p = b[i]; if (!p) continue;
      const t = p[1], c = p[0];
      const idx = c === 'w' ? i : (i ^ 56); // mirror for black
      const table = t === 'k' ? (endgame ? PST.kEnd : PST.k) : PST[t];
      const v = VAL[t] + table[idx];
      score += c === 'w' ? v : -v;
    }
    // bishop pair
    if (counts.w.b >= 2) score += 20;
    if (counts.b.b >= 2) score -= 20;
    return score; // positive = good for white
  }

  function mvvLva(m) {
    if (!m.cap) return m.promo ? 800 : 0;
    return 1000 + VAL[m.cap[1]] * 10 - VAL[m.piece[1]];
  }

  class WizardAI {
    constructor(game) { this.g = game; this.nodes = 0; this.stopAt = 0; this.aborted = false; }

    _ordered(moves) {
      return moves.map(m => ({ m, s: mvvLva(m) })).sort((a, b) => b.s - a.s).map(o => o.m);
    }

    quiescence(alpha, beta, colorSign) {
      this.nodes++;
      if ((this.nodes & 1023) === 0 && Date.now() > this.stopAt) this.aborted = true;
      const g = this.g;
      let stand = evaluate(g) * colorSign;
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      if (this.aborted) return alpha;
      const caps = this._ordered(g._pseudo(g.turn, true).filter(m => this._legalQuick(m)));
      for (const m of caps) {
        g._apply(m);
        g.turn = g.turn === 'w' ? 'b' : 'w';
        const sc = -this.quiescence(-beta, -alpha, -colorSign);
        g.turn = g.turn === 'w' ? 'b' : 'w';
        g._revert(m);
        if (this.aborted) return alpha;
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }

    _legalQuick(m) {
      const g = this.g, me = m.piece[0];
      g._apply(m);
      const ks = g.findKing(me);
      const bad = ks >= 0 && g.isAttacked(ks, me === 'w' ? 'b' : 'w');
      g._revert(m);
      return !bad;
    }

    negamax(depth, alpha, beta, colorSign) {
      this.nodes++;
      if ((this.nodes & 1023) === 0 && Date.now() > this.stopAt) { this.aborted = true; }
      if (this.aborted) return alpha;
      const g = this.g;
      const moves = this._ordered(g.legalMoves());
      if (moves.length === 0) {
        // mate or stalemate
        if (g.inCheck(g.turn)) return -90000 - depth; // prefer faster mates
        return 0;
      }
      if (depth <= 0) return this.quiescence(alpha, beta, colorSign);
      for (const m of moves) {
        g._apply(m);
        g.turn = g.turn === 'w' ? 'b' : 'w';
        const sc = -this.negamax(depth - 1, -beta, -alpha, -colorSign);
        g.turn = g.turn === 'w' ? 'b' : 'w';
        g._revert(m);
        if (this.aborted) return alpha;
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }

    /* difficulty: 'easy' | 'medium' | 'hard' */
    chooseMove(difficulty) {
      const g = this.g;
      const moves = g.legalMoves();
      if (!moves.length) return null;
      const sign = g.turn === 'w' ? 1 : -1;

      if (difficulty === 'easy') {
        // 1-ply greedy with generous noise, so beginners can win
        let best = [], bestScore = -Infinity;
        for (const m of moves) {
          g._apply(m); g.turn = g.turn === 'w' ? 'b' : 'w';
          let sc = evaluate(g) * sign;
          g.turn = g.turn === 'w' ? 'b' : 'w'; g._revert(m);
          sc += (Math.random() * 2 - 1) * 140;
          if (sc > bestScore + 1e-9) { bestScore = sc; best = [m]; }
          else if (Math.abs(sc - bestScore) < 1e-9) best.push(m);
        }
        // avoid hanging the king into immediate mate? easy mode keeps simple.
        return best[Math.floor(Math.random() * best.length)];
      }

      const depth = difficulty === 'medium' ? 2 : 3;
      this.nodes = 0; this.aborted = false;
      this.stopAt = Date.now() + (difficulty === 'hard' ? 2600 : 1100);
      let rootMoves = this._ordered(moves);
      let bestMove = rootMoves[0], bestScore = -Infinity;
      // iterative deepening
      for (let d = 1; d <= depth; d++) {
        let alpha = -Infinity, localBest = null, localScores = [];
        for (const m of rootMoves) {
          g._apply(m); g.turn = g.turn === 'w' ? 'b' : 'w';
          const sc = -this.negamax(d - 1, -Infinity, -alpha, -sign);
          g.turn = g.turn === 'w' ? 'b' : 'w'; g._revert(m);
          if (this.aborted && localBest) break;
          localScores.push({ m, sc });
          if (sc > alpha) { alpha = sc; localBest = m; }
        }
        if (localBest) {
          bestMove = localBest; bestScore = alpha;
          // reorder root moves by score for next iteration
          localScores.sort((a, b) => b.sc - a.sc);
          rootMoves = localScores.map(o => o.m).concat(rootMoves.filter(m => !localScores.some(o => o.m === m)));
        }
        if (this.aborted || Date.now() > this.stopAt) break;
      }
      return bestMove;
    }
  }

  root.WizardAI = WizardAI;
  root.aiEvaluate = evaluate;
  if (typeof module !== 'undefined' && module.exports) module.exports = { WizardAI, evaluate };
})(typeof window !== 'undefined' ? window : globalThis);
