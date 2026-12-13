// ---------- Chess engine: rules, moves, check/mate, simple AI ----------
// Board: 64 squares, index = row*8 + col, row 0 = rank 8 (black's back rank).
// Pieces: 'P N B R Q K' white, 'p n b r q k' black, '' empty.
const Chess = (() => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const isW = (p) => p && p === p.toUpperCase();
  const colorOf = (p) => (p ? (isW(p) ? 'w' : 'b') : null);
  const rc = (s) => [s >> 3, s & 7];
  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const sqName = (s) => 'abcdefgh'[s & 7] + (8 - (s >> 3));

  function fromFen(fen) {
    const b = [];
    for (const ch of fen) {
      if (ch === '/') continue;
      if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push('');
      else b.push(ch);
    }
    return b;
  }

  function newGame() {
    return { b: fromFen(START), turn: 'w', castle: 'KQkq', ep: -1, half: 0, moves: [], last: null, result: null, reps: {} };
  }

  const N_OFF = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const K_OFF = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  // Is square s attacked by color `by`?
  function attacked(b, s, by) {
    const [r, c] = rc(s);
    const pawn = by === 'w' ? 'P' : 'p';
    const pr = by === 'w' ? r + 1 : r - 1; // white pawns attack upward (towards row 0)
    for (const dc of [-1, 1]) if (on(pr, c + dc) && b[pr * 8 + c + dc] === pawn) return true;
    const knight = by === 'w' ? 'N' : 'n';
    for (const [dr, dc] of N_OFF) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === knight) return true;
    const king = by === 'w' ? 'K' : 'k';
    for (const [dr, dc] of K_OFF) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === king) return true;
    const slide = (dirs, set) => {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (on(rr, cc)) {
          const p = b[rr * 8 + cc];
          if (p) { if (colorOf(p) === by && set.includes(p.toUpperCase())) return true; break; }
          rr += dr; cc += dc;
        }
      }
      return false;
    };
    return slide(DIAG, 'BQ') || slide(ORTH, 'RQ');
  }

  const kingSq = (b, col) => b.indexOf(col === 'w' ? 'K' : 'k');
  const inCheck = (g, col = g.turn) => attacked(g.b, kingSq(g.b, col), col === 'w' ? 'b' : 'w');

  // Pseudo-legal moves for side to move
  function pseudo(g) {
    const { b, turn } = g, out = [];
    const opp = turn === 'w' ? 'b' : 'w';
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p || colorOf(p) !== turn) continue;
      const [r, c] = rc(s), t = p.toUpperCase();
      const add = (to, extra = {}) => out.push({ from: s, to, piece: p, cap: b[to] || '', ...extra });
      if (t === 'P') {
        const dir = turn === 'w' ? -1 : 1, startRow = turn === 'w' ? 6 : 1, lastRow = turn === 'w' ? 0 : 7;
        const one = (r + dir) * 8 + c;
        const pushPromo = (to, extra = {}) => {
          if ((to >> 3) === lastRow) for (const pr of 'QRBN') add(to, { ...extra, promo: turn === 'w' ? pr : pr.toLowerCase() });
          else add(to, extra);
        };
        if (on(r + dir, c) && !b[one]) {
          pushPromo(one);
          const two = (r + 2 * dir) * 8 + c;
          if (r === startRow && !b[two]) add(two, { double: true });
        }
        for (const dc of [-1, 1]) {
          if (!on(r + dir, c + dc)) continue;
          const to = (r + dir) * 8 + c + dc;
          if (b[to] && colorOf(b[to]) === opp) pushPromo(to);
          else if (to === g.ep) add(to, { ep: true, cap: turn === 'w' ? 'p' : 'P' });
        }
      } else if (t === 'N' || t === 'K') {
        for (const [dr, dc] of t === 'N' ? N_OFF : K_OFF) {
          if (!on(r + dr, c + dc)) continue;
          const to = (r + dr) * 8 + c + dc;
          if (!b[to] || colorOf(b[to]) === opp) add(to);
        }
        if (t === 'K') {
          const row = turn === 'w' ? 7 : 0, k = turn === 'w' ? 'K' : 'k', q = turn === 'w' ? 'Q' : 'q';
          if (s === row * 8 + 4 && !attacked(b, s, opp)) {
            if (g.castle.includes(k) && !b[row * 8 + 5] && !b[row * 8 + 6] && b[row * 8 + 7] === (turn === 'w' ? 'R' : 'r') &&
              !attacked(b, row * 8 + 5, opp) && !attacked(b, row * 8 + 6, opp)) add(row * 8 + 6, { castle: 'k' });
            if (g.castle.includes(q) && !b[row * 8 + 3] && !b[row * 8 + 2] && !b[row * 8 + 1] && b[row * 8] === (turn === 'w' ? 'R' : 'r') &&
              !attacked(b, row * 8 + 3, opp) && !attacked(b, row * 8 + 2, opp)) add(row * 8 + 2, { castle: 'q' });
          }
        }
      } else {
        const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH);
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (on(rr, cc)) {
            const to = rr * 8 + cc;
            if (b[to]) { if (colorOf(b[to]) === opp) add(to); break; }
            add(to);
            rr += dr; cc += dc;
          }
        }
      }
    }
    return out;
  }

  // Apply a move, returning a new game object (does not evaluate result)
  function make(g, m) {
    const b = g.b.slice();
    const turn = g.turn, opp = turn === 'w' ? 'b' : 'w';
    b[m.to] = m.promo || m.piece;
    b[m.from] = '';
    if (m.ep) b[m.to + (turn === 'w' ? 8 : -8)] = '';
    if (m.castle) {
      const row = turn === 'w' ? 7 : 0;
      if (m.castle === 'k') { b[row * 8 + 5] = b[row * 8 + 7]; b[row * 8 + 7] = ''; }
      else { b[row * 8 + 3] = b[row * 8]; b[row * 8] = ''; }
    }
    let castle = g.castle;
    const strip = (chs) => { for (const ch of chs) castle = castle.replace(ch, ''); };
    if (m.piece === 'K') strip('KQ');
    if (m.piece === 'k') strip('kq');
    for (const s of [m.from, m.to]) {
      if (s === 63) strip('K'); if (s === 56) strip('Q'); if (s === 7) strip('k'); if (s === 0) strip('q');
    }
    return {
      b, turn: opp, castle,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: m.piece.toUpperCase() === 'P' || m.cap ? 0 : g.half + 1,
      moves: g.moves, last: g.last, result: g.result, reps: g.reps,
    };
  }

  function legal(g) {
    return pseudo(g).filter((m) => {
      const n = make(g, m);
      return !attacked(n.b, kingSq(n.b, g.turn), n.turn);
    });
  }

  function insufficient(b) {
    const rest = b.filter((p) => p && p.toUpperCase() !== 'K');
    if (rest.length === 0) return true;
    if (rest.length === 1 && 'BN'.includes(rest[0].toUpperCase())) return true;
    return false;
  }

  function san(g, m, all) {
    if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
    const t = m.piece.toUpperCase();
    let s = '';
    if (t !== 'P') {
      s = t;
      const same = all.filter((o) => o !== m && o.piece === m.piece && o.to === m.to);
      if (same.length) {
        const fileClash = same.some((o) => (o.from & 7) === (m.from & 7));
        const rankClash = same.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!fileClash) s += 'abcdefgh'[m.from & 7];
        else if (!rankClash) s += 8 - (m.from >> 3);
        else s += sqName(m.from);
      }
    } else if (m.cap) s = 'abcdefgh'[m.from & 7];
    if (m.cap) s += 'x';
    s += sqName(m.to);
    if (m.promo) s += '=' + m.promo.toUpperCase();
    return s;
  }

  // Play a move chosen by from/to/promo. Returns new game or null if illegal.
  function play(g, from, to, promo) {
    if (g.result) return null;
    const all = legal(g);
    const m = all.find((x) => x.from === from && x.to === to && (!x.promo || x.promo.toUpperCase() === (promo || 'Q').toUpperCase()));
    if (!m) return null;
    const n = make(g, m);
    const key = n.b.join(',') + n.turn + n.castle + n.ep;
    n.reps = { ...g.reps, [key]: (g.reps[key] || 0) + 1 };
    const nl = legal(n);
    const check = inCheck(n);
    let text = san(g, m, all) + (check ? (nl.length ? '+' : '#') : '');
    n.moves = g.moves.concat(text);
    n.last = { from: m.from, to: m.to };
    if (!nl.length) n.result = check ? { winner: g.turn, why: 'Checkmate' } : { winner: null, why: 'Stalemate' };
    else if (insufficient(n.b)) n.result = { winner: null, why: 'Not enough pieces' };
    else if (n.half >= 100) n.result = { winner: null, why: '50-move rule' };
    else if (n.reps[key] >= 3) n.result = { winner: null, why: 'Repetition' };
    return n;
  }

  // ---------- AI: alpha-beta with piece-square tables ----------
  const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
  const PST = {
    P: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    N: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    B: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    R: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    Q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    K: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  };
  function evaluate(b) { // from white's view
    let s = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = p.toUpperCase();
      if (p === t) s += VAL[t] + PST[t][i];
      else s -= VAL[t] + PST[t][(7 - (i >> 3)) * 8 + (i & 7)];
    }
    return s;
  }
  function order(ms) {
    return ms.sort((a, b) => (b.cap ? VAL[b.cap.toUpperCase()] * 10 - VAL[b.piece.toUpperCase()] : 0) + (b.promo ? 800 : 0) -
      ((a.cap ? VAL[a.cap.toUpperCase()] * 10 - VAL[a.piece.toUpperCase()] : 0) + (a.promo ? 800 : 0)));
  }
  function search(g, depth, alpha, beta, ply, deadline) {
    const ms = legal(g);
    if (!ms.length) return inCheck(g) ? -100000 + ply : 0;
    if (depth <= 0) return quiesce(g, alpha, beta, 4);
    if (Date.now() > deadline) depth = 1;
    for (const m of order(ms)) {
      const v = -search(make(g, m), depth - 1, -beta, -alpha, ply + 1, deadline);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  function quiesce(g, alpha, beta, left) {
    const stand = (g.turn === 'w' ? 1 : -1) * evaluate(g.b);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (left <= 0) return alpha;
    for (const m of order(pseudo(g).filter((x) => x.cap))) {
      const n = make(g, m);
      if (attacked(n.b, kingSq(n.b, g.turn), n.turn)) continue;
      const v = -quiesce(n, -beta, -alpha, left - 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  // level: 1 easy, 2 medium, 3 hard
  function bestMove(g, level = 2) {
    const ms = legal(g);
    if (!ms.length) return null;
    if (level === 1 && Math.random() < 0.35) return ms[Math.floor(Math.random() * ms.length)];
    const depth = level === 1 ? 1 : level === 2 ? 2 : 3;
    const deadline = Date.now() + 2500;
    let best = null, bestV = -Infinity;
    for (const m of order(ms.slice()).sort(() => Math.random() - 0.5).sort((a, b) => (b.cap ? 1 : 0) - (a.cap ? 1 : 0))) {
      const v = -search(make(g, m), depth - 1, -Infinity, Infinity, 1, deadline) + Math.random() * (level === 3 ? 4 : 20);
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }

  return { newGame, legal, play, inCheck, bestMove, colorOf, sqName, fromFen, attacked, kingSq };
})();
if (typeof module !== 'undefined') module.exports = Chess;
