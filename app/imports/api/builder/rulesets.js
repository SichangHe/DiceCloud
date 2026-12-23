import LibraryCollections from '/imports/api/library/LibraryCollections';
import Libraries from '/imports/api/library/Libraries';

/** Starting points for a new character, from the bundled Libraries of Vexus */
export const RULESETS = [
  {
    id: '2024',
    title: '2024 rules (5.5e)',
    collectionId: '5EKp4S55tDzRivSLn',
    baseNodeId: 'QHm2JLhrEywQ4EhDa',
    // Core Sourcebooks (2024)
    sourceNodeId: 'zrFjzGaHwaQnrxRjK',
    // Share of all hit dice that a long rest gives back
    hitDiceRegained: 1,
    // Least a hit die heals, whatever the Constitution
    hitDieMinimum: 1,
  }, {
    id: '2014',
    title: '2014 rules (5e)',
    collectionId: 'jp6xTaHDZK4ELYzvN',
    baseNodeId: 'oTSfYuom8R54MvpBZ',
    // Bundle: All
    sourceNodeId: 'cAZhwQLtavsPARHxF',
    hitDiceRegained: 0.5,
    hitDieMinimum: 0,
  },
];

/** Libraries a character may pick from: its own selection, or everything loaded when none of it is bundled */
export function characterLibraryIds(creature) {
  const allowed = new Set(creature?.allowedLibraries || []);
  const bundled = LibraryCollections.find({
    _id: { $in: creature?.allowedLibraryCollections || [] },
  }).fetch();
  bundled.forEach(collection => collection.libraries.forEach(id => allowed.add(id)));
  const loaded = Libraries.find({}, { fields: { _id: 1 } }).map(lib => lib._id);
  const usable = loaded.filter(id => allowed.has(id));
  // Still loading: never offer another ruleset's entries meanwhile
  if (!usable.length && bundled.length) return [...allowed];
  return usable.length ? usable : loaded;
}
