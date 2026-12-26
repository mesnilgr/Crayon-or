// two devices, one family account: progress must merge and never be lost
const cloud = {}; // shared fake cloud: docId -> body
function device() {
  const ls = {};
  const localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } };
  const col = {
    get: async () => ({ metadata: { fromCache: false }, empty: !Object.keys(cloud).length, docs: Object.entries(cloud).map(([id, body]) => ({ id, exists: true, data: () => body })) }),
    doc: (id) => ({ set: async (body) => { cloud[id] = JSON.parse(JSON.stringify(body)); }, delete: async () => { delete cloud[id]; } }),
  };
  const claude = { use: async (n) => (n === 'db' ? { collection: () => col } : n === 'user' ? { id: async () => 'u_1' } : null) };
  return { localStorage, claude };
}
async function withDevice(dev, fn) {
  globalThis.localStorage = dev.localStorage; globalThis.window = { claude: dev.claude };
  const { Store, newPlayer } = await import('../js/store.js?x=' + Math.random());
  return fn(Store, newPlayer);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const A = device(), B = device();
// device A: Léo plays
let sA = await withDevice(A, async (Store) => { const s = new Store(); s.pl.name = 'Léo'; s.wrote('a', 'memo', true, 0.9, 1); s.save(); await s.connect(); await s.push(); return s; });
console.log('cloud after A:', Object.keys(cloud).sort().join(','));
// device B (new tablet): connects, should receive Léo and drop its empty default player
let sB = await withDevice(B, async (Store, newPlayer) => { const s = new Store(); await s.connect(); return s; });
console.log('B players:', sB.s.players.map((p) => p.name + ':' + Object.keys(p.g).join('')).join(' | '));
// device B: add a second child and play
await withDevice(B, async (Store, newPlayer) => { const s = sB; s.s.players.push(newPlayer(1)); s.s.cur = 1; s.pl.name = 'Mia'; s.wrote('l', 'guide', true, 0.5, 0); await sleep(5); s.save(); await s.push(); });
console.log('cloud after B:', Object.keys(cloud).sort().join(','));
// device A meanwhile: Léo writes another letter, then reconnects (new visit)
await withDevice(A, async (Store) => { const s = new Store(); s.wrote('o', 'memo', true, 0.9, 1); await sleep(5); s.save(); await s.connect(); await s.push(); sA = s; });
console.log('A players:', sA.s.players.map((p) => p.name + ':' + Object.keys(p.g).join('')).join(' | '));
// device B reconnects: must now see Léo's new letter and keep Mia
await withDevice(B, async (Store) => { const s = new Store(); await s.connect(); sB = s; });
console.log('B players:', sB.s.players.map((p) => p.name + ':' + Object.keys(p.g).join('')).join(' | '));
const ok = sB.s.players.length === 2 && sB.s.players[0].g.o && sB.s.players[1].g.l && sA.s.players.length === 2;
console.log(ok ? 'SYNC OK' : 'SYNC FAILED');
process.exit(0);
