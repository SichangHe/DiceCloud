import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import insertCreature from '/imports/api/creature/creatures/methods/insertCreature';
import insertPropertyFromLibraryNode from '/imports/api/creature/creatureProperties/methods/insertPropertyFromLibraryNode';
import softRemoveProperty from '/imports/api/creature/creatureProperties/methods/softRemoveProperty';
import { settle } from '/imports/api/builder/choices';
import { RULESETS } from '/imports/api/builder/rulesets';

/**
 * A level 1 character with its ruleset and rulebooks in place, so the player's
 * first decision is about the character. Needs the ruleset's libraries loaded.
 */
export default async function createCharacter({ name, rulesetId }) {
  const ruleset = RULESETS.find(r => r.id === rulesetId);
  if (!ruleset) throw new Meteor.Error('no-ruleset', `There is no ruleset ${rulesetId}`);
  const creatureId = insertCreature.call({
    name, startingLevel: 1, allowedLibraryCollections: [ruleset.collectionId],
  });
  const slotWithTag = tag => CreatureProperties.findOne({
    'root.id': creatureId, type: 'propertySlot', slotTags: tag, removed: { $ne: true },
  });
  const fill = (slot, nodeId) => insertPropertyFromLibraryNode.call({
    nodeIds: [nodeId], parentRef: { id: slot._id, collection: 'creatureProperties' },
  });
  const base = slotWithTag('base');
  if (!CreatureProperties.findOne({ parentId: base._id })) fill(base, ruleset.baseNodeId);
  fill(slotWithTag('source'), ruleset.sourceNodeId);
  // The 2014 ruleset starts in a tutorial of the library that hides the real choices
  CreatureProperties.find({ parentId: slotWithTag('tutorial')?._id, removed: { $ne: true } })
    .forEach(({ _id }) => softRemoveProperty.call({ _id }));
  await settle(creatureId);
  return creatureId;
}
