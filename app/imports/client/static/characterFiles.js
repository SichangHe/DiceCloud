// Character files: reading any export, writing the compact format.
// Works without a page, so the CLI shares it.
import Creatures from '/imports/api/creature/creatures/Creatures';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import Experiences from '/imports/api/creature/experience/Experiences';
import LibraryNodes from '/imports/api/library/LibraryNodes';
import CreatureVariables, { getFromScope } from '/imports/api/creature/creatures/CreatureVariables';
import { encodeCharacter, decodeCharacter, isCompact, characterText } from '/imports/api/builder/compactCharacter';
import { importCreatures, loadCollections, loadLibraryFiles } from '/imports/client/static/staticData';

const getLibraryNode = id => LibraryNodes.findOne(id);

/** The text of a character file, see docs/character-format.md */
export function exportCharacter(creatureId) {
  const character = encodeCharacter({
    creatures: Creatures.find({ _id: creatureId }).fetch(),
    creatureProperties: CreatureProperties.find({ 'root.id': creatureId }).fetch(),
    experiences: Experiences.find({ creatureId }).fetch(),
  }, getLibraryNode);
  const used = new Set();
  const visit = node => {
    const libraryId = !node.full && getLibraryNode(node.lib)?.root.id;
    if (libraryId) used.add(libraryId);
    node.children?.forEach(visit);
  };
  character.sheet.forEach(visit);
  const { sheet, ...details } = character;
  return characterText({ ...details, libraries: [...used].sort(), sheet });
}

/** Like exportCharacter, but first loads the libraries that keep the file small */
export async function exportLoadedCharacter(creatureId) {
  try {
    await loadCollections(Creatures.findOne(creatureId).allowedLibraryCollections);
  } catch (e) {
    // Offline: the file is bigger, but complete
    console.warn('Writing the file without its libraries', e);
  }
  return exportCharacter(creatureId);
}

/** Import one character or DiceCloud export, resolves to the ids of the characters. For `mayReplace` see importCreatures. */
export async function importCharacterText(text, mayReplace) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Meteor.Error('not-json', 'That file is not a character: it is not valid JSON');
  }
  if (!isCompact(data)) {
    const documents = EJSON.fromJSONValue(data);
    const ids = importCreatures(documents, mayReplace);
    await loadCollections(documents.creatures[0].allowedLibraryCollections)
      .catch(e => console.error('Could not load libraries', e));
    return ids;
  }
  if (!Array.isArray(data.sheet)) {
    throw new Meteor.Error('bad-file', 'That file is damaged: it has no character sheet');
  }
  await Promise.all([
    loadLibraryFiles(data.libraries || []),
    loadCollections(data.allowedLibraryCollections),
  ]);
  return importCreatures(decodeCharacter(data, getLibraryNode), mayReplace);
}

/** The numbers a player looks up most */
export function describeCharacter(creatureId) {
  const variables = CreatureVariables.findOne({ _creatureId: creatureId }) || {};
  const creature = Creatures.findOne(creatureId);
  const props = CreatureProperties.find({
    'root.id': creatureId, removed: { $ne: true }, inactive: { $ne: true },
  }, { sort: { left: 1 } }).fetch();
  const number = name => {
    const variable = getFromScope(name, { ...variables, _creatureId: creatureId });
    return variable?.total ?? variable?.value;
  };
  return {
    id: creatureId,
    name: creature.name,
    classes: props.filter(p => p.type === 'class').map(p => ({ name: p.name, level: p.level || 0 })),
    abilities: Object.fromEntries(
      ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
        .map(name => [name, number(name)])
    ),
    hitPoints: number('hitPoints'),
    armor: number('armor'),
    speed: number('speed'),
    proficiencyBonus: number('proficiencyBonus'),
    skills: Object.fromEntries(props.filter(p => p.type === 'skill' && p.skillType === 'skill')
      .map(p => [p.name, p.value])),
    spells: props.filter(p => p.type === 'spell').map(p => ({ name: p.name, level: p.level || 0 })),
    errors: (creature.computeErrors || []).map(e => `${e.type}: ${e.details?.error || JSON.stringify(e.details)}`),
  };
}
