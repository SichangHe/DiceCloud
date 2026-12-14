// Load DiceCloud libraries from JSON files (made by tools/fetch-library.mjs)
// into the database at startup, so a local server has the same rule content
// as dicecloud.com.
// Set LIBRARY_DIR to the folder holding index.json (defaults to ../libraries
// next to the app). New users are subscribed to the libraries automatically.
import fs from 'fs';
import path from 'path';
import Libraries from '/imports/api/library/Libraries';
import LibraryNodes from '/imports/api/library/LibraryNodes';
import LibraryCollections from '/imports/api/library/LibraryCollections';

function libraryDir() {
  if (process.env.LIBRARY_DIR) return process.env.LIBRARY_DIR;
  // During `meteor run`, PWD is the app folder
  return path.resolve(process.env.PWD || '.', '../libraries');
}

Meteor.startup(async () => {
  const dir = libraryDir();
  const indexFile = path.join(dir, 'index.json');
  if (!fs.existsSync(indexFile)) {
    console.log(`No libraries to load: ${indexFile} not found`);
    return;
  }
  const { files, collections = [] } = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const subscribeIds = [];
  // Libraries also reachable from a collection need no direct subscription
  const inCollection = new Set(collections.flatMap(c => c.libraries));
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const lib of data.libraries) if (!inCollection.has(lib._id)) subscribeIds.push(lib._id);
    for (const lib of [...data.libraries, ...data.referencedLibraries || []]) {
      const { _id, ...fields } = lib;
      await Libraries.rawCollection().updateOne({ _id }, { $set: { ...fields, public: true } }, { upsert: true });
    }
    const ops = data.libraryNodes.map(({ _id, ...fields }) => ({
      replaceOne: { filter: { _id }, replacement: fields, upsert: true },
    }));
    for (let i = 0; i < ops.length; i += 1000) {
      await LibraryNodes.rawCollection().bulkWrite(ops.slice(i, i + 1000), { ordered: false });
    }
    console.log(`Loaded ${data.libraryNodes.length} library nodes from ${file}`);
  }
  for (const { _id, ...fields } of collections) {
    await LibraryCollections.rawCollection().updateOne({ _id }, {
      $set: { ...fields, public: true, showInMarket: true },
      $setOnInsert: { owner: 'dicecloud.com', readers: [], writers: [] },
    }, { upsert: true });
  }
  const collectionIds = collections.map(c => c._id);
  // Subscribe every user, including new ones, to the loaded libraries
  Meteor.users.find({}, { fields: { _id: 1 } }).observeChanges({
    added(userId) {
      Meteor.users.rawCollection().updateOne({ _id: userId }, {
        $addToSet: {
          subscribedLibraries: { $each: subscribeIds },
          subscribedLibraryCollections: { $each: collectionIds },
        },
      });
    },
  });
});
