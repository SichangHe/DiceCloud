// Do an action or cast a spell straight from the sheet: roll, spend
// resources, and log the result.
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import doAction from '/imports/client/ui/creature/actions/doAction';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';

export function spellSlots(creatureId) {
  return CreatureProperties.find({
    ...getFilter.descendantsOfRoot(creatureId),
    type: 'attribute',
    attributeType: 'spellSlot',
    removed: { $ne: true },
    inactive: { $ne: true },
    overridden: { $ne: true },
  }, { sort: { 'spellSlotLevel.value': 1, left: 1 } }).fetch()
    .filter(slot => slot.total > 0)
    .map(slot => ({ ...slot, level: Number(slot.spellSlotLevel?.value) || 0 }))
    // One slot pool per level, some libraries define a level more than once
    .filter((slot, index, slots) => slots.findIndex(s =>
      s.level === slot.level && (s.total > slot.total || (s.total === slot.total && slots.indexOf(s) < index))
    ) === -1);
}

// Whether a spell needs a slot to be cast
export function needsSlot(spell) {
  return spell.type === 'spell' && spell.level > 0 && !spell.castWithoutSpellSlots;
}

/**
 * Use a property. Spells that need a slot are cast with `slotId`, or with the
 * lowest slot that is left if none is given.
 */
export default function useProperty({ prop, creatureId, $store, elementId, slotId, ritual }) {
  let promise;
  if (prop.type === 'spell') {
    if (needsSlot(prop) && !slotId && !ritual) {
      slotId = spellSlots(creatureId).find(s => s.level >= prop.level && s.value > 0)?._id;
    }
    const withoutSpellSlot = !ritual && !needsSlot(prop);
    promise = doAction({
      creatureId,
      $store,
      elementId,
      task: {
        subtaskFn: 'castSpell',
        prop,
        targetIds: [],
        params: { slotId: withoutSpellSlot || ritual ? undefined : slotId, ritual: !!ritual, withoutSpellSlot },
      },
    });
  } else {
    promise = doAction({ propId: prop._id, creatureId, $store, elementId, targetIds: [] });
  }
  return promise.catch(error => {
    snackbar({ text: error.reason || error.message || error.toString() });
    console.error(error);
  });
}
