// Fetch public DiceCloud libraries over DDP (no account needed) and write them
// as JSON for the static build. Nodes in other libraries that these libraries
// reference are fetched too (only those subtrees), so references resolve.
// Usage: node tools/fetch-library.mjs <outFile> <libraryId>...
import { writeFileSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
// --full: keep referenced libraries whole and subscribe to them too
const full = args.includes('--full');
// --collection <id>: also fetch every library in a library collection
// (dicecloud.com only lists those to signed-in users: set DICECLOUD_TOKEN to a
// login token, e.g. Meteor.loginToken from a signed-in browser's localStorage)
const collectionIds = [];
const rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--full') continue;
  if (args[i] === '--collection') collectionIds.push(args[++i]);
  else rest.push(args[i]);
}
const [out, ...ids] = rest;
if (!out || !(ids.length || collectionIds.length)) {
  console.error('Usage: node tools/fetch-library.mjs <outFile> <libraryId>...');
  process.exit(1);
}
const fields = JSON.parse(readFileSync(new URL('./library-node-keys.json', import.meta.url)));
const ws = new WebSocket('wss://dicecloud.com/websocket');
const docs = { libraries: new Map(), libraryNodes: new Map(), libraryCollections: new Map() };
let n = 0;
const pending = new Map();
const send = m => ws.send(JSON.stringify(m));
const rawSub = (name, params) => new Promise((resolve, reject) => {
  const id = String(++n);
  pending.set(id, { resolve, reject });
  send({ msg: 'sub', id, name, params });
});
// dicecloud.com allows 50 subscriptions per 10 s: stay under it, and wait
// and retry when told to slow down
let lastSub = 0;
async function sub(name, params) {
  for (let attempt = 0; ; attempt++) {
    const slot = Math.max(Date.now(), lastSub + 250);
    lastSub = slot;
    await new Promise(resolve => setTimeout(resolve, slot - Date.now()));
    try {
      return await rawSub(name, params);
    } catch (e) {
      const seconds = /wait (\d+) seconds/.exec(e?.reason || e?.message || '')?.[1];
      if (!seconds || attempt > 5) throw e;
      await new Promise(resolve => setTimeout(resolve, (+seconds + 1) * 1000));
    }
  }
}
const withTimeout = (promise, ms = 30000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
]);

ws.onopen = () => send({ msg: 'connect', version: '1', support: ['1'] });
ws.onerror = e => { console.error('websocket error', e.message); process.exit(1); };
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.msg === 'ping') return send({ msg: 'pong', id: m.id });
  if (m.msg === 'added' && docs[m.collection]) docs[m.collection].set(m.id, { _id: m.id, ...m.fields });
  if (m.msg === 'changed' && docs[m.collection]) Object.assign(docs[m.collection].get(m.id) || {}, m.fields);
  if (m.msg === 'ready') m.subs.forEach(id => pending.get(id)?.resolve());
  if (m.msg === 'nosub') pending.get(m.id)?.reject(m.error || new Error('nosub'));
  if (m.msg === 'connected') run().catch(e => { console.error(e); process.exit(1); });
};

async function login(token) {
  return new Promise((resolve, reject) => {
    const id = 'login';
    const handler = ev => {
      const m = JSON.parse(ev.data);
      if (m.msg !== 'result' || m.id !== id) return;
      ws.removeEventListener('message', handler);
      m.error ? reject(new Error(m.error.reason || 'login failed')) : resolve();
    };
    ws.addEventListener('message', handler);
    send({ msg: 'method', id, method: 'login', params: [{ resume: token }] });
  });
}

async function run() {
  if (process.env.DICECLOUD_TOKEN) {
    await login(process.env.DICECLOUD_TOKEN);
    console.error('logged in');
  }
  for (const collectionId of collectionIds) {
    await sub('libraryCollection', [collectionId]);
    const collection = docs.libraryCollections.get(collectionId);
    if (!collection) throw new Error(`collection ${collectionId} not visible; is DICECLOUD_TOKEN set?`);
    console.error(`collection ${collection.name}: ${collection.libraries.length} libraries`);
    collection.libraries.forEach(id => ids.includes(id) || ids.push(id));
  }
  for (const id of ids) {
    await sub('library', [id]);
    await sub('libraryNodes', [id, fields]);
    console.error(`library ${id}: ${docs.libraryNodes.size} nodes so far`);
  }
  const mainLibraryIds = new Set(ids);
  // Follow references into other libraries. Fetching single nodes does not
  // work without an account, so fetch whole referenced libraries, then keep
  // only the referenced subtrees.
  const fetchedLibraries = new Set(ids);
  for (let round = 0; round < 10; round++) {
    const missingRefs = [...docs.libraryNodes.values()]
      .filter(node => node.type === 'reference' && node.ref?.collection === 'libraryNodes'
        && !docs.libraryNodes.has(node.ref.id));
    const libraryIds = new Set(missingRefs.map(node => node.cache?.library?.id)
      .filter(id => id && !fetchedLibraries.has(id)));
    if (!libraryIds.size) break;
    console.error(`round ${round}: ${missingRefs.length} unresolved references in ${libraryIds.size} libraries`);
    for (const id of libraryIds) {
      fetchedLibraries.add(id);
      try {
        await withTimeout(sub('library', [id]), 60000);
        await withTimeout(sub('libraryNodes', [id, fields]), 300000);
      } catch (e) {
        console.error(`could not fetch library ${id}:`, e.reason || e.message || e);
      }
      console.error(`  library ${id}: ${docs.libraryNodes.size} nodes so far`);
    }
  }
  if (full) fetchedLibraries.forEach(id => ids.includes(id) || ids.push(id));
  else pruneToReferenced(docs.libraryNodes, new Set(ids));
  const mainLibraryIds2 = new Set(ids);
  const usedLibraryIds = new Set([...docs.libraryNodes.values()].map(node => node.root?.id || node.ancestors?.[0]?.id));
  const libraries = [...docs.libraries.values()].filter(l => usedLibraryIds.has(l._id));
  const nodes = toNestedSets([...docs.libraryNodes.values()]);
  writeFileSync(out, JSON.stringify({
    fetchedAt: new Date().toISOString(),
    // Libraries the user is subscribed to
    libraries: libraries.filter(l => mainLibraryIds2.has(l._id)),
    // Libraries only present for their referenced nodes
    referencedLibraries: libraries.filter(l => !mainLibraryIds2.has(l._id)),
    libraryNodes: nodes,
  }));
  console.error(`wrote ${docs.libraryNodes.size} nodes, ${libraries.length} libraries to ${out}`);
  ws.close();
}

/**
 * dicecloud.com still serves the schema v2 tree (ancestors/parent/order);
 * this app uses schema v3 nested sets (root/parentId/left/right).
 * Same as migrateProperty2To3 followed by rebuildNestedSets.
 */
function toNestedSets(nodes) {
  const byId = new Map(nodes.map(node => [node._id, node]));
  const children = new Map();
  for (const node of nodes) {
    if (!node.root) node.root = node.ancestors?.[0];
    if (node.parentId === undefined && node.parent?.collection === 'libraryNodes') node.parentId = node.parent.id;
    const parentKey = node.parentId && byId.has(node.parentId) ? node.parentId : `root:${node.root?.id}`;
    if (!children.has(parentKey)) children.set(parentKey, []);
    children.get(parentKey).push(node);
  }
  for (const list of children.values()) list.sort((a, b) => (a.left ?? a.order ?? 0) - (b.left ?? b.order ?? 0));
  const counters = new Map();
  const visit = (node) => {
    const rootId = node.root?.id;
    let count = counters.get(rootId) || 0;
    node.left = ++count;
    counters.set(rootId, count);
    for (const child of children.get(node._id) || []) visit(child);
    count = counters.get(rootId);
    node.right = ++count;
    counters.set(rootId, count);
  };
  for (const [key, list] of children) {
    if (key.startsWith('root:')) list.forEach(visit);
  }
  for (const node of nodes) {
    delete node.ancestors;
    delete node.parent;
    delete node.order;
  }
  return nodes;
}

/** Drop nodes of referenced libraries that nothing references */
function pruneToReferenced(nodeMap, mainLibraryIds) {
  const nodes = [...nodeMap.values()];
  const children = new Map();
  for (const node of nodes) {
    const parentId = node.parent?.collection === 'libraryNodes' ? node.parent.id : node.parentId;
    if (!parentId) continue;
    if (!children.has(parentId)) children.set(parentId, []);
    children.get(parentId).push(node);
  }
  const keep = new Set();
  const keepTree = (node) => {
    if (keep.has(node._id)) return;
    keep.add(node._id);
    (children.get(node._id) || []).forEach(keepTree);
    if (node.type === 'reference' && nodeMap.has(node.ref?.id)) keepTree(nodeMap.get(node.ref.id));
  };
  for (const node of nodes) {
    const rootId = node.root?.id || node.ancestors?.[0]?.id;
    if (mainLibraryIds.has(rootId)) keepTree(node);
  }
  for (const id of [...nodeMap.keys()]) if (!keep.has(id)) nodeMap.delete(id);
  console.error(`kept ${keep.size} of ${nodes.length} nodes`);
}
