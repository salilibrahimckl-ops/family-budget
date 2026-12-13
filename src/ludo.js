// ---------- Ludo engine ----------
// Token position (relative to its own colour): -1 = in yard, 0..50 = main track, 51..55 = home column, 56 = home.
// Colours sit clockwise: 0 red (top-left), 1 green (top-right), 2 yellow (bottom-right), 3 blue (bottom-left).
const Ludo = (() => {
  const COLORS = ['red', 'green', 'yellow', 'blue'];
  const HOME = 56;
  // 52 track squares as [x, y] on a 15x15 grid, starting at red's start square, going clockwise.
  const TRACK = [];
  const push = (x, y) => TRACK.push([x, y]);
  for (let x = 1; x <= 5; x++) push(x, 6);
  for (let y = 5; y >= 0; y--) push(6, y);
  push(7, 0);
  for (let y = 0; y <= 5; y++) push(8, y);
  for (let x = 9; x <= 14; x++) push(x, 6);
  push(14, 7);
  push(14, 8);
  for (let x = 13; x >= 9; x--) push(x, 8);
  for (let y = 9; y <= 14; y++) push(8, y);
  push(7, 14);
  for (let y = 14; y >= 9; y--) push(6, y);
  for (let x = 5; x >= 0; x--) push(x, 8);
  push(0, 7);
  push(0, 6);
  const START = [0, 13, 26, 39];
  const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
  // Home columns (5 squares each) per colour
  const HOMECOL = [
    [1, 2, 3, 4, 5].map((x) => [x, 7]),
    [1, 2, 3, 4, 5].map((y) => [7, y]),
    [13, 12, 11, 10, 9].map((x) => [x, 7]),
    [13, 12, 11, 10, 9].map((y) => [7, y]),
  ];
  const YARD = [
    [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]],
    [[10.5, 1.5], [12.5, 1.5], [10.5, 3.5], [12.5, 3.5]],
    [[10.5, 10.5], [12.5, 10.5], [10.5, 12.5], [12.5, 12.5]],
    [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]],
  ];
  const CENTER = [[6.6, 7], [7, 6.6], [7.4, 7], [7, 7.4]];

  const absIndex = (color, pos) => (pos >= 0 && pos <= 50 ? (START[color] + pos) % 52 : -1);
  // Grid cell (x,y, top-left of the cell; yard/centre values are already centres minus .5)
  function cell(color, pos, token) {
    if (pos < 0) return YARD[color][token].map((v) => v - 0.5);
    if (pos <= 50) return TRACK[absIndex(color, pos)];
    if (pos < HOME) return HOMECOL[color][pos - 51];
    return CENTER[color].map((v) => v - 0.5);
  }

  // seats: array of colour indexes in play order
  function newGame(colors) {
    const tokens = {};
    for (const c of colors) tokens[c] = [-1, -1, -1, -1];
    return { colors, tokens, turn: 0, dice: null, rolled: false, sixes: 0, winners: [], last: null, log: [], over: false, rollId: 0 };
  }

  const current = (g) => g.colors[g.turn];

  function movable(g, color = current(g), dice = g.dice) {
    if (!dice) return [];
    const out = [];
    g.tokens[color].forEach((p, i) => {
      if (p === HOME) return;
      if (p < 0) { if (dice === 6) out.push(i); return; }
      if (p + dice <= HOME) out.push(i);
    });
    return out;
  }

  function nextTurn(g) {
    if (g.over) return;
    let t = g.turn;
    for (let k = 0; k < g.colors.length; k++) {
      t = (t + 1) % g.colors.length;
      if (!g.winners.includes(g.colors[t])) break;
    }
    g.turn = t;
    g.sixes = 0;
  }

  function roll(g, value) {
    if (g.over || g.rolled) return false;
    const d = value || 1 + Math.floor(Math.random() * 6);
    g.dice = d;
    g.rolled = true;
    g.rollId++;
    const c = current(g);
    if (d === 6) g.sixes++;
    if (g.sixes >= 3) {
      g.log.push({ c, t: 'three sixes – turn lost' });
      g.last = { c, three: true };
      g.rolled = false; g.dice = d;
      nextTurn(g);
      return true;
    }
    if (!movable(g).length) g.pendingPass = true;
    return true;
  }

  // Called when the current player had no move after rolling
  function pass(g) {
    if (!g.rolled) return false;
    g.rolled = false;
    g.pendingPass = false;
    const six = g.dice === 6;
    if (!six) nextTurn(g);
    return true;
  }

  function move(g, token) {
    if (g.over || !g.rolled) return false;
    const c = current(g);
    if (!movable(g).includes(token)) return false;
    const from = g.tokens[c][token];
    const to = from < 0 ? 0 : from + g.dice;
    g.tokens[c][token] = to;
    let bonus = g.dice === 6;
    const captured = [];
    if (to <= 50) {
      const a = absIndex(c, to);
      if (!SAFE.has(a)) {
        for (const oc of g.colors) {
          if (oc === c) continue;
          g.tokens[oc].forEach((p, i) => {
            if (absIndex(oc, p) === a) { g.tokens[oc][i] = -1; captured.push([oc, i]); }
          });
        }
      }
    }
    if (captured.length) bonus = true;
    if (to === HOME) {
      bonus = true;
      if (g.tokens[c].every((p) => p === HOME)) {
        g.winners.push(c);
        bonus = false;
        const left = g.colors.filter((x) => !g.winners.includes(x));
        if (left.length <= 1) { g.winners.push(...left); g.over = true; }
      }
    }
    g.last = { c, token, from, to, captured, dice: g.dice };
    g.rolled = false;
    g.pendingPass = false;
    if (!bonus) nextTurn(g);
    else if (g.winners.includes(c)) nextTurn(g);
    return true;
  }

  // ---------- Computer player ----------
  function threatAt(g, color, abs) {
    // How many opponent tokens could reach `abs` with one roll (1..6)
    if (abs < 0 || SAFE.has(abs)) return 0;
    let n = 0;
    for (const oc of g.colors) {
      if (oc === color) continue;
      for (const p of g.tokens[oc]) {
        if (p < 0 || p > 50) continue;
        const a = absIndex(oc, p);
        const d = (abs - a + 52) % 52;
        if (d >= 1 && d <= 6) {
          // make sure the opponent doesn't turn into its home column before reaching abs
          if (p + d <= 50) n++;
        }
      }
    }
    return n;
  }
  function botChoice(g) {
    const c = current(g), opts = movable(g);
    if (!opts.length) return null;
    let best = opts[0], bestS = -Infinity;
    for (const i of opts) {
      const from = g.tokens[c][i];
      const to = from < 0 ? 0 : from + g.dice;
      let s = 0;
      if (to === HOME) s += 900;
      if (from < 0) s += 600;
      if (to <= 50) {
        const a = absIndex(c, to);
        if (!SAFE.has(a)) {
          for (const oc of g.colors) if (oc !== c) for (const p of g.tokens[oc]) if (absIndex(oc, p) === a) s += 1000 + p * 5;
        }
        if (SAFE.has(a)) s += 150;
        s -= threatAt(g, c, a) * 260;
      } else s += 300; // entering home column is safe
      if (from >= 0 && from <= 50) s += threatAt(g, c, absIndex(c, from)) * 220; // escaping danger
      s += to * 2;
      s += Math.random() * 10;
      if (s > bestS) { bestS = s; best = i; }
    }
    return best;
  }

  return { COLORS, TRACK, START, SAFE, HOMECOL, YARD, HOME, newGame, current, movable, roll, pass, move, cell, absIndex, botChoice };
})();
if (typeof module !== 'undefined') module.exports = Ludo;
