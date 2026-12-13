const L=require('../src/ludo.js');
console.log('track',L.TRACK.length, new Set(L.TRACK.map(String)).size);
// adjacency check: consecutive squares differ by 1 step (or diagonal at corners)
let bad=0;for(let i=0;i<52;i++){const [a,b]=L.TRACK[i],[c,d]=L.TRACK[(i+1)%52];if(Math.abs(a-c)+Math.abs(b-d)>2)bad++;}console.log('jumps',bad);
// home column entry adjacency: track pos 50 to homecol[0]
for(let c=0;c<4;c++){const e=L.cell(c,50),h=L.cell(c,51);console.log(c,L.COLORS[c],'start',L.cell(c,0),'entry',e,'->',h,'last',L.cell(c,55));}
let turns=0, games=0;
for(const cols of [[0,2],[0,1,2],[0,1,2,3]]) for(let k=0;k<300;k++){
  const g=L.newGame(cols);let n=0;
  while(!g.over&&n<5000){L.roll(g);if(g.rolled){const m=L.botChoice(g);if(m===null)L.pass(g);else if(!L.move(g,m))throw 'bad move';}n++;
    for(const c of cols)for(const p of g.tokens[c])if(p<-1||p>56)throw 'range';}
  if(!g.over)throw 'no end '+n; turns+=n;games++;
  if(new Set(g.winners).size!==cols.length)throw 'winners';
}
console.log('games',games,'avg rolls',Math.round(turns/games));
// capture test
const g=L.newGame([0,2]);g.tokens[0][0]=10;g.tokens[2][0]=(10+52-26)%52+0; // abs index of red pos10 = 10; yellow pos p with abs 10 -> p=(10-26+52)%52=36
g.tokens[2][0]=36; g.turn=0; L.roll(g,0||null); g.dice=0;
g.rolled=true;g.dice=0;
const g2=L.newGame([0,2]);g2.tokens[0][0]=7;g2.tokens[2][0]=36;g2.rolled=true;g2.dice=3;L.move(g2,0);console.log('captured',g2.last.captured,'yellow',g2.tokens[2][0],'turn still red',g2.turn===0);
