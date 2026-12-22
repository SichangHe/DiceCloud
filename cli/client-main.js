// The app without its interface: what the CLI runs. tools/build-cli.sh swaps
// this in for app/client/main.js.
import '/imports/client/static/staticMode';
import '/imports/api/simpleSchemaConfig';
import 'ngraph.graph';
import { loadCollections } from '/imports/client/static/staticData';
import * as characters from '/imports/client/static/characterFiles';
import * as choices from '/imports/api/builder/choices';
import * as rulesets from '/imports/api/builder/rulesets';
import createCharacter from '/imports/api/builder/createCharacter';
import Creatures from '/imports/api/creature/creatures/Creatures';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import CreatureVariables from '/imports/api/creature/creatures/CreatureVariables';
import computeCreature from '/imports/api/engine/computeCreature';
import { rebuildCreatureNestedSets } from '/imports/api/parenting/parentingFunctions';
import updateCreatureProperty from '/imports/api/creature/creatureProperties/methods/updateCreatureProperty';

globalThis.dndEngine = {
  ...characters, ...choices, ...rulesets,
  loadCollections, createCharacter, updateCreatureProperty,
  Creatures, CreatureProperties, CreatureVariables,
  async compute(creatureId) {
    await rebuildCreatureNestedSets(creatureId);
    await computeCreature(creatureId);
  },
};
