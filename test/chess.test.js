const C = require('../src/chess.js');
function fen(f){const [p,t,c,e]=f.split(' ');const g=C.newGame();g.b=C.fromFen(p);g.turn=t;g.castle=c==='-'?'':c;g.ep=e==='-'?-1:('abcdefgh'.indexOf(e[0])+(8-+e[1])*8);return g;}
function perft(g,d){if(!d)return 1;let n=0;for(const m of C.legal(g)){const x=C.play(g,m.from,m.to,m.promo);if(d===1)n++;else n+=perft(x,d-1);}return n;}
// play() stops at result; ok for perft at shallow depths except mates (count still fine since play returns game)
const t0=Date.now();
console.log('start d3', perft(C.newGame(),3), 'expect 8902');
const kp=fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -');
console.log('kiwipete d2', perft(kp,2), 'expect 2039');
console.log('kiwipete d3', perft(kp,3), 'expect 97862');
const p3=fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -');
console.log('pos3 d4', perft(p3,4), 'expect 43238');
const p4=fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
console.log('pos4 d3', perft(p4,3), 'expect 9467');
console.log('ms',Date.now()-t0);
// fool's mate
let g=C.newGame();const sq=s=>'abcdefgh'.indexOf(s[0])+(8-+s[1])*8;
for(const [a,b] of [['f2','f3'],['e7','e5'],['g2','g4'],['d8','h4']]) g=C.play(g,sq(a),sq(b));
console.log(g.moves.join(' '), g.result);
// AI timing
g=C.newGame(); let t=Date.now(); for(let i=0;i<10&&!g.result;i++){const m=C.bestMove(g,3); g=C.play(g,m.from,m.to,m.promo);} console.log('AI hard 10 plies', g.moves.join(' '), Date.now()-t,'ms');
