/**
 * Data layer for backend-free mode: local user, persistence, libraries and
 * local character computation. See staticMode.js.
 */
import STATIC_MODE from '/imports/constants/STATIC_MODE';
import getSlotFillFilter from '/imports/api/creature/creatureProperties/methods/getSlotFillFilter';
import escapeRegex from '/imports/api/utility/escapeRegex';
import { Tracker } from 'meteor/tracker';
import { EJSON } from 'meteor/ejson';
import migrateApiCreature from '/imports/migrations/apiCreature/migrateApiCreature';
import { rebuildNestedSets } from '/imports/api/parenting/parentingFunctions';
import { LOCAL_USER_ID, setSubscribeHandler } from '/imports/client/static/staticMode';
import { startCharacterStore } from './characterStore';
import { debounce, isEqual } from 'lodash';
import { Random } from 'meteor/random';
import { ReactiveVar } from 'meteor/reactive-var';
import Creatures from '/imports/api/creature/creatures/Creatures';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import CreatureVariables from '/imports/api/creature/creatures/CreatureVariables';
import CreatureFolders from '/imports/api/creature/creatureFolders/CreatureFolders';
import Experiences from '/imports/api/creature/experience/Experiences';
import CreatureLogs from '/imports/api/creature/log/CreatureLogs';
import Libraries from '/imports/api/library/Libraries';
import LibraryNodes from '/imports/api/library/LibraryNodes';
import LibraryCollections from '/imports/api/library/LibraryCollections';
import { withoutComputedFields } from '/imports/api/builder/compactCharacter';
import { characterLibraryIds } from '/imports/api/builder/rulesets';
import computeCreature from '/imports/api/engine/computeCreature';
import { loadCreature } from '/imports/api/engine/loadCreatures';
import { rebuildCreatureNestedSets } from '/imports/api/parenting/parentingFunctions';
import VERSION from '/imports/constants/VERSION';
// Make sure every method the server would offer is registered locally
import '/imports/api/parenting/organizeMethods';
import '/imports/api/creature/creatureProperties/methods/index';
import '/imports/api/creature/creatures/methods/index';
import '/imports/api/engine/action/methods/index';
import '/imports/api/library/methods/index';
import '/imports/api/sharing/sharing';

// Collections saved in the browser, by storage key
export const persistedCollections = {
  users: Meteor.users,
  creatures: Creatures,
  creatureProperties: CreatureProperties,
  creatureVariables: CreatureVariables,
  creatureFolders: CreatureFolders,
  experiences: Experiences,
  creatureLogs: CreatureLogs,
};

const STORAGE_PREFIX = 'dicecloud-static:';

const seenText = {}; // storage key => what this tab last read or wrote

function parseStore(text, key) {
  try {
    return text ? [EJSON.parse(text)].flat() : [];
  } catch (e) {
    console.error('Could not read saved ' + key, e);
    return [];
  }
}

function readStore(key) {
  try {
    seenText[key] = localStorage.getItem(STORAGE_PREFIX + key);
  } catch (e) {
    console.error('Could not read saved ' + key, e);
  }
  return parseStore(seenText[key], key);
}

const LOGS_KEPT = 100; // per character

/**
 * What to remember: browser storage holds about 5 MB, so leave out what the
 * engine computes again when a character is opened
 */
function savedDocs(key, collection) {
  if (key === 'creatureLogs') {
    const nKept = {};
    return collection.find({}, { sort: { date: -1 } }).fetch().filter(log => {
      nKept[log.creatureId] = (nKept[log.creatureId] || 0) + 1;
      return nKept[log.creatureId] <= LOGS_KEPT;
    });
  }
  return collection.find({}).fetch();
}

/** Take over what other tabs saved, except for documents this tab changed too */
function pullStore(key, collection) {
  const text = localStorage.getItem(STORAGE_PREFIX + key);
  // Nothing there: cleared or never kept, not a tab that removed every character
  if (text === null || text === seenText[key]) return;
  const byId = docs => new Map(docs.map(doc => [doc._id, doc]));
  const base = byId(parseStore(seenText[key], key));
  const theirs = byId(parseStore(text, key));
  const ours = byId(EJSON.parse(EJSON.stringify(savedDocs(key, collection))));
  seenText[key] = text;
  new Set([...base.keys(), ...theirs.keys()]).forEach(id => {
    const doc = theirs.get(id);
    if (isEqual(doc, base.get(id)) || isEqual(doc, ours.get(id)) || !isEqual(ours.get(id), base.get(id))) return;
    collection._collection.remove({ _id: id });
    if (doc) insertRaw(collection, doc);
  });
}

function characters(creatures, properties, experiences) {
  const records = new Map();
  for (const { computeVersion, ...creature } of creatures) {
    records.set(creature._id, { creatures: [creature], creatureProperties: [], experiences: [] });
  }
  for (const prop of properties) records.get(prop.root.id)?.creatureProperties.push(prop);
  for (const xp of experiences) records.get(xp.creatureId)?.experiences.push(xp);
  for (const [id, data] of records) records.set(id, EJSON.stringify(data));
  return records;
}

function legacyCharacters() {
  return characters(...['creatures', 'creatureProperties', 'experiences'].map(key => {
    const text = localStorage.getItem(STORAGE_PREFIX + key);
    return text ? [EJSON.parse(text)].flat() : [];
  }));
}

function snapshot() {
  return characters(Creatures.find().fetch(),
    CreatureProperties.find({ removed: { $ne: true } }).map(withoutComputedFields),
    Experiences.find().fetch());
}

function replaceCharacters(updates) {
  allOrNothing(() => {
    // A restored backup may reuse the previous characters' property IDs.
    for (const [id, text] of updates) {
      CreatureProperties._collection.remove({ 'root.id': id });
      Experiences._collection.remove({ creatureId: id });
      Creatures._collection.remove({ _id: id });
      if (!text) CreatureVariables._collection.remove({ _creatureId: id });
    }
    for (const text of updates.values()) {
      if (!text) continue;
      const data = EJSON.parse(text);
      insertRaw(Creatures, data.creatures[0]);
      data.creatureProperties.forEach(doc => insertRaw(CreatureProperties, doc));
      data.experiences.forEach(doc => insertRaw(Experiences, doc));
    }
  });
  for (const id of updates.keys()) {
    if (CreatureVariables.findOne({ _creatureId: id })) recompute(id);
  }
}

function recompute(creatureId) {
  return Promise.resolve(rebuildCreatureNestedSets(creatureId))
    .then(() => computeCreature(creatureId))
    .catch(e => console.error(e));
}

function writeStore(key, collection) {
  try {
    pullStore(key, collection);
    const text = EJSON.stringify(savedDocs(key, collection));
    if (text === localStorage.getItem(STORAGE_PREFIX + key)) return;
    localStorage.setItem(STORAGE_PREFIX + key, text);
    seenText[key] = text;
  } catch (e) {
    console.error('Could not save ' + key, e);
    if (!writeStore.warned) {
      writeStore.warned = true;
      alert(`Browser storage may be full. Changes to ${key} were not saved.`);
    }
  }
}

/**
 * Before this version first saves, keep the text the previous one saved. It
 * held removed properties and computed fields too. See docs/character-format.md.
 */
function keepOldStorage() {
  const marker = STORAGE_PREFIX + 'savedFormat';
  if (!window.indexedDB || localStorage.getItem(marker)) return;
  const old = Object.keys(persistedCollections)
    .map(key => [key, localStorage.getItem(STORAGE_PREFIX + key)]).filter(([, text]) => text);
  const done = () => localStorage.setItem(marker, '2');
  if (!old.length) return done();
  const request = indexedDB.open('dicecloud-static-old', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('texts');
  request.onsuccess = () => {
    const transaction = request.result.transaction('texts', 'readwrite');
    old.forEach(([key, text]) => transaction.objectStore('texts').put(text, key));
    transaction.oncomplete = done;
  };
}

function insertRaw(collection, doc) {
  // Bypass schema cleaning and validation: the doc was valid when it was saved
  collection._collection.insert(doc);
}

const isId = id => typeof id === 'string' && id.length > 0;

/** The documents of an opened file. An id that is an object would act as a query. */
function checkedDocs(data, key) {
  const docs = data[key] ?? [];
  if (!Array.isArray(docs) || docs.some(doc => !isId(doc?._id))) {
    throw new Meteor.Error('bad-file', `That file is damaged: its ${key} are not a list with ids`);
  }
  if (new Set(docs.map(doc => doc._id)).size !== docs.length) {
    throw new Meteor.Error('bad-file', `That file is damaged: its ${key} repeat an id`);
  }
  return docs;
}

/** Run `change`, putting everything back if it fails halfway */
function allOrNothing(change) {
  const before = Object.values(persistedCollections).map(collection => [collection, collection.find({}).fetch()]);
  try {
    return change();
  } catch (e) {
    before.forEach(([collection, docs]) => {
      collection._collection.remove({});
      docs.forEach(doc => insertRaw(collection, doc));
    });
    throw e;
  }
}

export function replaceAllData(data) {
  const keys = Object.keys(persistedCollections).filter(key => data[key]);
  keys.forEach(key => checkedDocs(data, key));
  allOrNothing(() => {
    keys.forEach(key => {
      persistedCollections[key]._collection.remove({});
      data[key].forEach(doc => insertRaw(persistedCollections[key], doc));
    });
    ensureLocalUser();
  });
}

export function exportAllData() {
  const data = { app: 'dicecloud-static', version: VERSION };
  for (const key in persistedCollections) {
    data[key] = persistedCollections[key].find({}).fetch();
  }
  return data;
}

/** Everything belonging to one creature, for export */
export function exportCreature(creatureId) {
  return {
    app: 'dicecloud-static',
    version: VERSION,
    creatures: Creatures.find({ _id: creatureId }).fetch(),
    creatureProperties: CreatureProperties.find({ 'root.id': creatureId }).fetch(),
    creatureVariables: CreatureVariables.find({ _creatureId: creatureId }).fetch(),
    experiences: Experiences.find({ creatureId }).fetch(),
    creatureLogs: CreatureLogs.find({ creatureId }).fetch(),
  };
}

/** Give documents whose id another character already uses a new id, with everything that points at them */
function avoidTakenIds(docs, collection, ownerIdOf, creatureIds) {
  const renamed = new Map();
  docs.forEach(doc => {
    const saved = collection.findOne({ _id: doc._id });
    if (saved && !creatureIds.includes(ownerIdOf(saved))) renamed.set(doc._id, Random.id());
  });
  if (!renamed.size) return docs;
  const rename = (value, key) => {
    if (typeof value === 'string') {
      return key !== 'libraryNodeId' && /^_?ids?$|Ids?$|^removedWith$/.test(key) && renamed.get(value) || value;
    }
    if (Array.isArray(value)) return value.map(item => rename(item, key));
    if (!value || typeof value !== 'object' || value instanceof Date) return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, k)]));
  };
  return docs.map(doc => rename(doc));
}

/**
 * Import creatures, replacing any with the same id if `mayReplace(creatures)`
 * agrees. Resolves to their ids. Logs of a replaced creature stay: they are
 * what happened in this browser.
 */
export function importCreatures(data, mayReplace = () => true) {
  const creatures = checkedDocs(data, 'creatures');
  if (!creatures.length) throw new Meteor.Error('bad-file', 'No characters found in that file');
  const ids = creatures.map(creature => creature._id);
  checkedDocs(data, 'creatureProperties');
  // dicecloud.com still exports the older tree format, convert it
  const oldTree = data.creatureProperties?.some(prop => prop.ancestors && !prop.root);
  if (oldTree) migrateApiCreature(data);
  let properties = checkedDocs(data, 'creatureProperties');
  let experiences = checkedDocs(data, 'experiences');
  if (properties.some(prop => !ids.includes(prop.root?.id) || (prop.parentId && !isId(prop.parentId)))
    || experiences.some(experience => !ids.includes(experience.creatureId))) {
    throw new Meteor.Error('bad-file', 'That file is damaged: parts of it belong to a character that is not in it');
  }
  const existing = Creatures.find({ _id: { $in: ids } }).fetch();
  if (existing.length && !mayReplace(existing)) return ids;
  properties = avoidTakenIds(properties, CreatureProperties, prop => prop.root.id, ids);
  experiences = avoidTakenIds(experiences, Experiences, experience => experience.creatureId, ids);
  allOrNothing(() => {
    CreatureProperties._collection.remove({ 'root.id': { $in: ids } });
    CreatureVariables._collection.remove({ _creatureId: { $in: ids } });
    Experiences._collection.remove({ creatureId: { $in: ids } });
    creatures.forEach(({ computeVersion, ...creature }) => {
      Creatures._collection.remove({ _id: creature._id });
      // DiceCloud's own API export has the same shape, but no owner
      insertRaw(Creatures, { ...creature, owner: LOCAL_USER_ID, readers: [], writers: [], dirty: true });
    });
    properties.forEach(doc => insertRaw(CreatureProperties, doc));
    experiences.forEach(doc => insertRaw(Experiences, doc));
    if (oldTree) ids.forEach(id => rebuildNestedSets(CreatureProperties, id));
  });
  return ids;
}

function ensureLocalUser() {
  const libraryIds = [...subscribedLibraryIds];
  const user = Meteor.users.findOne(LOCAL_USER_ID);
  if (!user) {
    insertRaw(Meteor.users, {
      _id: LOCAL_USER_ID,
      username: 'You',
      createdAt: new Date(),
      roles: [],
      emails: [],
      services: {},
      subscribedLibraries: libraryIds,
      subscribedLibraryCollections: [],
      preferences: {},
    });
  } else {
    const missing = libraryIds.filter(id => !user.subscribedLibraries?.includes(id));
    if (missing.length) Meteor.users._collection.update(LOCAL_USER_ID, {
      $addToSet: { subscribedLibraries: { $each: missing } },
    });
  }
}

// The server works out which library nodes can fill a slot and shares the
// filter with the subscriber, do the same with the local libraries
function publishFillerFilter(name, [slotId, searchTerm, isDummySlot], handle) {
  const computation = Tracker.autorun(() => {
    const slot = isDummySlot ? LibraryNodes.findOne(slotId) : CreatureProperties.findOne(slotId);
    if (!slot) return;
    const creature = !isDummySlot && Creatures.findOne(slot.root.id);
    const libraryIds = characterLibraryIds(creature);
    const filter = getSlotFillFilter({ slot, libraryIds });
    if (name === 'slotFillers') {
      if (searchTerm) {
        if (!filter.$and) filter.$and = [];
        filter.$and.push({
          $or: [
            { name: { $regex: escapeRegex(searchTerm), '$options': 'i' } },
            { libraryTags: searchTerm },
          ],
        });
      } else {
        delete filter.name;
      }
    }
    handle.setData('countAll', LibraryNodes.find(filter).count());
    handle.setData('libraryNodeFilter', EJSON.stringify(filter));
  });
  handle.onStop(() => computation.stop());
}

const subscribedLibraryIds = new Set();
export const libraryStatus = new ReactiveVar('ready');

const libraryBase = () => `${__meteor_runtime_config__.ROOT_URL_PATH_PREFIX || ''}/libraries`;
const libraryFiles = new Map(); // file name => promise of it being loaded
let libraryIndex;
let nLibraryLoads = 0;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Meteor.Error('fetch', `Could not load ${url} (${response.status})`);
  return response.json();
}

function getLibraryIndex() {
  if (!libraryIndex) {
    libraryIndex = fetchJson(`${libraryBase()}/index.json`).then(index => {
      index.collections.forEach(collection => insertRaw(LibraryCollections, {
        ...collection, owner: LOCAL_USER_ID, public: true, readers: [], writers: [],
      }));
      return index;
    });
    // Let the next caller try again
    libraryIndex.catch(() => { libraryIndex = undefined });
  }
  return libraryIndex;
}

async function loadLibraryFile(file) {
  const data = await fetchJson(`${libraryBase()}/${file}`);
  // Insert in chunks so the page stays responsive
  const nodes = data.libraryNodes;
  for (let i = 0; i < nodes.length; i += 500) {
    nodes.slice(i, i + 500).forEach(node => insertRaw(LibraryNodes, node));
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  // Only offer a library once all of it is here
  [...data.libraries, ...data.referencedLibraries || []].forEach(lib => {
    if (Libraries.findOne(lib._id)) return;
    insertRaw(Libraries, { ...lib, public: true, readers: [], writers: [] });
  });
  data.libraries.forEach(lib => subscribedLibraryIds.add(lib._id));
  ensureLocalUser();
}

/** Load bundled libraries by id, each at most once. Ids that are not bundled are skipped. */
export async function loadLibraryFiles(libraryIds) {
  const { files } = await getLibraryIndex();
  const wanted = libraryIds.map(id => `${id}.json`).filter(file => files.includes(file));
  nLibraryLoads += 1;
  libraryStatus.set('loading');
  let status = 'ready';
  try {
    await Promise.all(wanted.map(file => {
      if (!libraryFiles.has(file)) {
        const loading = loadLibraryFile(file);
        libraryFiles.set(file, loading);
        loading.catch(() => libraryFiles.delete(file));
      }
      return libraryFiles.get(file);
    }));
  } catch (e) {
    status = 'error';
    throw e;
  } finally {
    nLibraryLoads -= 1;
    if (!nLibraryLoads || status === 'error') libraryStatus.set(status);
  }
}

/** Load the libraries of these collections, or every library when none is bundled */
export async function loadCollections(collectionIds) {
  const { files, collections } = await getLibraryIndex();
  const known = collections.filter(c => collectionIds?.includes(c._id));
  await loadLibraryFiles(known.length
    ? known.flatMap(c => c.libraries) : files.map(file => file.replace('.json', '')));
}

export let charactersReady;
if (STATIC_MODE) {
  try {
    keepOldStorage();
  } catch (e) {
    console.error('Could not keep the old storage', e);
  }
  // Characters use IndexedDB. Computed variables are rebuilt on open.
  const other = { users: Meteor.users, creatureFolders: CreatureFolders, creatureLogs: CreatureLogs };
  for (const key in other) readStore(key).forEach(doc => insertRaw(other[key], doc));
  ensureLocalUser();

  if (window.navigator.userAgent !== 'dnd-cli') {
    charactersReady = startCharacterStore({
      legacy: legacyCharacters, snapshot, replace: replaceCharacters,
      observe(save) {
        for (const collection of [Creatures, CreatureProperties, Experiences]) {
          collection.find().observeChanges({ added: save, changed: save, removed: save });
        }
      },
    }).catch(error => {
      console.error('Could not open character storage', error);
      alert('Could not open character storage. Any older copies shown may be out of date. Changes in this tab will not be saved. Download a copy before closing.');
      // In private windows the browser may refuse either storage API.
      try {
        replaceCharacters(legacyCharacters());
      } catch (e) {
        console.error('Could not read older characters', e);
      }
    });
  }
  const saves = Object.entries(other).map(([key, collection]) => {
    const save = debounce(() => writeStore(key, collection), 500, { maxWait: 3000 });
    collection.find({}).observeChanges({ added: save, changed: save, removed: save });
    return save;
  });
  // Only what is still waiting: another tab may have saved since
  window.addEventListener('beforeunload', () => saves.forEach(save => save.flush()));
  window.addEventListener('storage', event => {
    const key = event.key?.replace(STORAGE_PREFIX, '');
    if (Object.hasOwn(other, key)) pullStore(key, other[key]);
  });

  // Libraries load when a character or page needs them, not at startup
  const LIBRARY_PAGES = ['libraries', 'library', 'libraryNodes', 'libraryCollection', 'browseLibraries'];
  const report = e => console.error('Could not load libraries', e);

  // Mirror the server side effects of publications
  setSubscribeHandler((name, args, handle) => {
    if (LIBRARY_PAGES.includes(name)) loadCollections().catch(report);
    if (name === 'slotFillers' || name === 'classFillers') {
      publishFillerFilter(name, args, handle);
      return;
    }
    if (name === 'singleCharacter' && args[0]) {
      const creatureId = args[0];
      loadCreature(creatureId, handle);
      const opened = Creatures.findOne(creatureId);
      if (opened) loadCollections(opened.allowedLibraryCollections).catch(report);
      const creature = Creatures.findOne(creatureId, { fields: { computeVersion: 1 } });
      if (creature && creature.computeVersion !== VERSION) {
        recompute(creatureId);
      }
    }
  });
}
