import { EJSON } from 'meteor/ejson';
import { Random } from 'meteor/random';
import { debounce } from 'lodash';

// One record per character. The first upgrade imports all legacy records in
// the same transaction that creates the store. Never edit the old tab's keys.
const database = 'dicecloud-characters';
const store = 'characters';

// Properties and experiences also have globally unique IDs in Minimongo.
// A conflicting import from another tab must fail before it reaches disk.
function record(id, text) {
  const version = Random.id();
  // Retain only the ID and version on deletion so a stale tab can't revive it.
  if (!text) return { id, version };
  const { creatureProperties, experiences } = JSON.parse(text);
  return { id, version, text, ids: [
    ...creatureProperties.map(p => 'p:' + p._id),
    ...experiences.map(e => 'e:' + e._id),
  ] };
}

function open(initial) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      if (!initial) return request.transaction.abort(); // Cleared since the check.
      const records = request.result.createObjectStore(store, { keyPath: 'version' });
      records.createIndex('character', 'id', { unique: true });
      records.createIndex('owners', 'ids', { unique: true, multiEntry: true });
      for (const [id, text] of initial) records.add(record(id, text));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function read(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function startCharacterStore({ legacy, snapshot, replace, observe }) {
  // The old app has no commit marker. Wait for a quiet save window, then
  // warn if an old tab writes again instead of merging its separate keys.
  let checking = true;
  let legacyChanged = false;
  function legacyWrite(event) {
    if (!/^dicecloud-static:(creatures|creatureProperties|experiences)$/.test(event.key)) return;
    legacyChanged = true;
    if (checking) return;
    window.removeEventListener('storage', legacyWrite);
    alert('An older tab changed its own saves. Download any edits from that tab and open the file here to keep them.');
  }
  window.addEventListener('storage', legacyWrite);
  // Copy before waiting. An older tab may start its first save even in the
  // gap between the end of the check and the database upgrade callback.
  let initial;
  // WebKit lists an aborted first migration as version 0.
  if (!(await indexedDB.databases?.())?.some(db => db.name === database && db.version > 0)) {
    initial = legacy();
    await new Promise(resolve => setTimeout(resolve, 3000));
    if (legacyChanged) {
      alert('An older tab is saving. Finish saving there, close it and reload here. This preview may be incomplete and changes will not be saved.');
      replace(legacy());
      return;
    }
  }
  checking = false;
  const db = await open(initial);
  const channel = new BroadcastChannel(database);
  db.onversionchange = event => {
    db.close();
    if (event.newVersion === null) alert('Character storage was cleared. Changes will not be saved. Download your characters before closing this tab.');
  };
  const seen = new Map();
  const queued = new Map();
  let refreshPending = false;
  async function refresh() {
    const records = await read(db);
    refreshPending = false;
    const local = snapshot();
    const updates = new Map();
    for (const { id, version, text } of records) {
      if (seen.get(id)?.version === version) continue;
      // Don't apply part of a backup over an unsaved edit.
      if (queued.has(id) || local.get(id) !== seen.get(id)?.text) {
        refreshPending = true;
        return;
      }
      updates.set(id, text);
    }
    if (!updates.size) return;
    replace(updates);
    for (const item of records) seen.set(item.id, item);
  }
  channel.onmessage = refresh;
  await refresh();

  let warned;
  function save() {
    // IndexedDB orders these transactions. Queue a revert immediately even
    // when the previous completion callback won't run until after unload.
    const base = new Map([...seen, ...queued]);
    const local = snapshot();
    const changed = [...new Set([...base.keys(), ...local.keys()])]
      .filter(id => local.get(id) !== base.get(id)?.text);
    if (!changed.length) return;
    const next = changed.map(id => record(id, local.get(id)));
    const finished = () => {
      for (const item of next) if (queued.get(item.id) === item) queued.delete(item.id);
    };
    const failed = () => {
      const names = changed.map(id => EJSON.parse(local.get(id) || base.get(id).text).creatures[0].name).join(', ');
      finished();
      if (warned === names) return;
      warned = names;
      const reason = transaction?.error?.name === 'ConstraintError' ?
        'Another tab changed these characters. Download a copy before reloading.' :
        'Browser storage may be full. Download a copy before closing this tab.';
      alert(`${names} — changes were not saved. ${reason}`);
    };
    let transaction;
    try {
      transaction = db.transaction(store, 'readwrite');
      for (const item of next) queued.set(item.id, item);
      transaction.onabort = failed;
      transaction.oncomplete = () => {
        for (const item of next) seen.set(item.id, item);
        warned = undefined;
        channel.postMessage('saved');
        finished();
        if (refreshPending && !queued.size) refresh();
      };
      const records = transaction.objectStore(store);
      // Delete only the versions we read. A newer version keeps its unique
      // character ID, rejecting the entire stale save without an async check.
      for (const id of changed) if (base.has(id)) records.delete(base.get(id).version);
      for (const item of next) records.put(item);
      transaction.commit?.();
    } catch (error) {
      if (!transaction) return failed();
      // An already aborted transaction will deliver its own abort event.
      try { transaction.abort(); } catch (e) { if (e.name !== 'InvalidStateError') throw e; }
    }
  }
  // Begin the first write before the next paint. Firefox can discard an
  // IndexedDB transaction started only when the tab is already unloading.
  const pending = debounce(save, 500, { leading: true, maxWait: 3000 });
  let scheduled = false;
  observe(() => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      pending();
    });
  });
  window.addEventListener('beforeunload', () => pending.flush());
  window.addEventListener('pagehide', () => pending.flush());
}
