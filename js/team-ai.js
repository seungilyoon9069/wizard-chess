/* ============================================================
   Wizard's Chess — 2:2 Team AI
   Heuristic 2-ply (our move + enemy best immediate capture) team evaluation.
   ============================================================ */
(function (root) {
  'use strict';

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 50000 };
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  function teamEval(game, team) {
    const U = root.teamUtil;
    let score = 0;
    const promo = { S: 0, N: 13, W: 13, E: 0 };
    for (let i = 0; i < U.N * U.N; i++) {
      const p = game.board[i];
      if (!p) continue;
      const a = p[0], t = p[1];
      const sign = U.TEAM[a] === team ? 1 : -1;
      let v = VAL[t];
      // central control bonus
      const r = U.rr(i), c = U.cc(i);
      const d = Math.max(Math.abs(r - 6.5), Math.abs(c - 6.5));
      v += Math.round((7 - d) * (t === 'p' ? 2 : t === 'k' ? 0 : 3));
      // pawn advancement
      if (t === 'p') {
        const steps = (a === 'S') ? (12 - r) : (a === 'N') ? (r - 1) : (a === 'W') ? (c - 1) : (12 - c);
        v += Math.max(0, steps) * 5;
      }
      // king safety: penalise enemy pieces close to our king
      score += sign * v;
    }
    return score;
  }

  function capValue(piece) {
    return VAL[piece[1]] || 0;
  }

  /* Best immediate material gain available to `army` (approximation of a reply) */
  function bestCapture(game, army, alive) {
    let best = 0;
    const ms = game._pseudo(army);
    for (const m of ms) {
      if (!m.cap) continue;
      if (game.petrified.has(m.to)) continue;
      let v = capValue(m.cap) * 0.9;
      if (m.promo) v += 700;
      // skip obviously illegal moves that leave own king hanging
      if (!(m.cap[1] === 'k') && !game._legalAfter(m, army)) continue;
      if (v > best) best = v;
    }
    return best;
  }

  class TeamAI {
    constructor(game) { this.g = game; }

    /* army: 'S'|'W'|'N'|'E' , difficulty: 'easy'|'medium'|'hard' */
    chooseMove(army, difficulty) {
      const g = this.g;
      const moves = g.legalMoves(army);
      if (!moves.length) return null;
      const team = root.teamUtil.TEAM[army];
      const enemyTeam = team === 'light' ? 'dark' : 'light';
      const noise = difficulty === 'easy' ? 170 : difficulty === 'medium' ? 45 : 14;
      const enemies = root.teamUtil.ARMIES.filter(a => root.teamUtil.TEAM[a] === enemyTeam && !g.eliminated[a]);

      const base = teamEval(g, team);
      const scored = [];
      for (const m of moves) {
        g._apply(m);
        const saved = { eliminated: g.eliminated[m.cap ? m.cap[0] : army], ep: g.ep, epArmy: g.epArmy, petrified: null };
        let gain = 0;
        // immediate king capture / elimination bonus
        if (m.cap && m.cap[1] === 'k') gain += 52000;
        const after = teamEval(g, team) - base;
        // enemy best immediate reply
        let threat = 0;
        for (const e of enemies) {
          if (e === army) continue;
          const v = bestCapture(g, e, enemies);
          if (v > threat) threat = v;
        }
        // if our move captured the last king or similar, ignore threat
        if (m.cap && m.cap[1] === 'k' && g.eliminated[m.cap[0]]) threat *= 0.3;
        g._revert(m);
        let sc = gain + after - threat * 0.78;
        if (m.promo) sc += 600;
        sc += (Math.random() * 2 - 1) * noise;
        scored.push({ m, sc });
      }
      scored.sort((a, b) => b.sc - a.sc);
      if (difficulty === 'easy' && Math.random() < 0.35) {
        // sometimes pick a random reasonable move for beginner-friendly play
        const pool = scored.slice(0, Math.max(1, Math.min(6, scored.length)));
        return pool[Math.floor(Math.random() * pool.length)].m;
      }
      return scored[0].m;
    }
  }

  root.TeamAI = TeamAI;
  root.teamEval = teamEval;
  if (typeof module !== 'undefined' && module.exports) module.exports = { TeamAI };
})(typeof window !== 'undefined' ? window : globalThis);
