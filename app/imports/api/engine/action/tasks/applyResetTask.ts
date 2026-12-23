import { EngineAction } from '/imports/api/engine/action/EngineActions';
import InputProvider from '/imports/api/engine/action/functions/userInput/InputProvider';
import { ResetTask } from '/imports/api/engine/action/tasks/Task';
import TaskResult from '/imports/api/engine/action/tasks/TaskResult';
import applyTask from '/imports/api/engine/action/tasks/applyTask';
import { getCreature, getPropertiesByFilter, getPropertiesOfType } from '/imports/api/engine/loadCreatures';
import { dealDamage } from '/imports/api/engine/action/applyProperties/applyDamageProperty';
import numberToSignedString from '/imports/api/utility/numberToSignedString';
import { RULESETS } from '/imports/api/builder/rulesets';
import getPropertyTitle from '/imports/api/utility/getPropertyTitle';

export default async function applyResetTask(
  task: ResetTask, action: EngineAction, result: TaskResult, userInput: InputProvider
): Promise<void> {
  // Event name must be defined
  if (!task.eventName) return;

  // This task can only be applied to a single target
  if (task.targetIds.length !== 1) {
    throw new Meteor.Error('wrong-number-of-targets', `Must reset the properties of a single creature at a time, ${task.targetIds.length} targets were provided`)
  }

  // Print a title for rest events
  switch (task.eventName) {
    case 'shortRest':
      result.appendLog({
        name: 'Short Rest',
        silenced: task.silent ?? false,
      }, task.targetIds);
      break;
    case 'longRest':
      result.appendLog({
        name: 'Long Rest',
        silenced: task.silent ?? false,
      }, task.targetIds);
      break;
  }

  await applyRestTriggers(task, action, userInput, 'before');

  // Reset the properties by this event name
  await resetProperties(task, action, result, userInput);

  // Reset hit dice on a long rest, starting with the highest dice
  if (task.eventName === 'longRest') {
    await resetHitDice(task, action, result, userInput);
  }

  if (task.eventName === 'shortRest') {
    await spendHitDice(task, action, result, userInput);
  }

  await applyRestTriggers(task, action, userInput, 'after');
  await applyRestTriggers(task, action, userInput, 'afterChildren');
}

/** Rest triggers fire once per rest, unlike the others, which are linked to properties */
async function applyRestTriggers(
  task: ResetTask, action: EngineAction, userInput: InputProvider, timing: string
) {
  const events = ['shortRest', 'longRest'].includes(task.eventName) ? [task.eventName, 'anyRest'] : [];
  const triggers = getPropertiesOfType(task.targetIds[0], 'trigger').filter(prop =>
    !prop.inactive && events.includes(prop.event) && prop.timing === timing
  );
  for (const prop of triggers) {
    await applyTask(action, { prop, targetIds: task.targetIds }, userInput);
  }
}

export async function resetProperties(task: ResetTask, action: EngineAction, result: TaskResult, userInput: InputProvider) {
  const creatureId = task.targetIds[0];

  // Long rests reset short rest properties as well
  let mongoFilter: Mongo.Selector<object>
  if (task.eventName === 'longRest') {
    mongoFilter = { reset: { $in: ['shortRest', 'longRest'] } }
  } else {
    mongoFilter = { reset: task.eventName };
  }

  const filterFn = (prop) => {
    if (task.eventName === 'longRest') {
      if (prop.reset !== 'longRest' && prop.reset !== 'shortRest') return false;
    } else {
      if (prop.reset !== task.eventName) return false;
    }
    return true;
  }

  // Attributes

  const attributeFilter: Mongo.Selector<object> = {
    ...mongoFilter,
    type: 'attribute',
    damage: { $nin: [0, undefined] },
  }

  const attributeFilterFunction = (att) => {
    if (att.type !== 'attribute') return false;
    if (!filterFn(att)) return false;
    if (att.damage === 0 || att.damage === undefined) return false;
    return true;
  }

  const attributes = getPropertiesByFilter(creatureId, attributeFilterFunction, attributeFilter);

  for (const prop of attributes) {
    await applyTask(action, {
      targetIds: [action.creatureId],
      subtaskFn: 'damageProp',
      params: {
        title: getPropertyTitle(prop),
        operation: 'increment',
        value: -prop.damage || 0,
        targetProp: prop,
      },
    }, userInput);
  }

  // Action-like properties

  const actionFilter = {
    ...mongoFilter,
    type: {
      $in: ['action', 'spell']
    },
    usesUsed: { $nin: [0, undefined] },
  };

  const actionFilterFunction = (prop) => {
    if (prop.type !== 'action' && prop.type !== 'spell') return false;
    if (!filterFn(prop)) return false;
    if (prop.usesUsed === 0 || prop.usesUsed === undefined) return false;
    return true;
  }

  const actionProps = getPropertiesByFilter(creatureId, actionFilterFunction, actionFilter);

  for (const prop of actionProps) {
    result.mutations.push({
      targetIds: [creatureId],
      updates: [{
        propId: prop._id,
        type: prop.type,
        set: { usesUsed: 0 },
      }],
      contents: [{
        name: prop.name,
        value: prop.usesUsed >= 0 ? `Restored ${prop.usesUsed} uses` : `Removed ${-prop.usesUsed} uses`
      }],
    });
  }
}

function getRuleset(creatureId: string) {
  const creature = getCreature(creatureId);
  return RULESETS.find(r => creature.allowedLibraryCollections?.includes(r.collectionId));
}

/** Active hit dice, biggest first */
function getHitDice(creatureId: string) {
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  return getPropertiesOfType(creatureId, 'attribute')
    .filter(prop => prop.attributeType === 'hitDice' && !prop.inactive && !prop.removed && !prop.overridden)
    .sort((a, b) => collator.compare(b.hitDiceSize, a.hitDiceSize));
}

/** On a short rest, roll hit dice one at a time to heal, until the player stops or is at full health */
async function spendHitDice(task: ResetTask, action: EngineAction, result: TaskResult, userInput: InputProvider) {
  const creatureId = task.targetIds[0];
  // Mutations are only written after the action, so keep count here
  const dice = getHitDice(creatureId).map(prop => ({
    prop, spent: 0, left: prop.value || 0, sides: Number(prop.hitDiceSize?.slice(1)) || 0,
  }));
  const healthBars = getPropertiesOfType(creatureId, 'attribute').filter(prop =>
    prop.attributeType === 'healthBar' && !prop.healthBarNoHealing
    && !prop.inactive && !prop.removed && !prop.overridden
  );
  const total = healthBars.reduce((sum, bar) => sum + (bar.total || 0), 0);
  const missing = healthBars.reduce((sum, bar) => sum + (bar.damage || 0), 0);
  const minimum = getRuleset(creatureId)?.hitDieMinimum ?? 0;

  let healed = 0;
  while (healed < missing) {
    const choices = dice.filter(die => die.left > 0 && die.sides > 0);
    if (!choices.length) break;
    const chosen = await userInput.hitDie({
      health: total - missing + healed,
      total,
      dice: choices.map(({ prop, left }) => ({
        _id: prop._id, size: prop.hitDiceSize, left, bonus: prop.constitutionMod || 0,
      })),
    });
    const die = choices.find(({ prop }) => prop._id === chosen);
    if (!die) break;
    const [[roll]] = await userInput.rollDice([{ number: 1, diceSize: die.sides }]);
    const bonus = die.prop.constitutionMod || 0;
    const healing = Math.max(roll + bonus, minimum);
    die.left -= 1;
    die.spent += 1;
    healed += healing;
    result.appendLog({
      name: 'Hit Die',
      value: `1${die.prop.hitDiceSize} [${roll}] ${numberToSignedString(bonus)} = **${healing}** healing`,
      inline: true,
      silenced: task.silent ?? false,
    }, task.targetIds);
  }

  for (const { prop, spent } of dice) {
    if (!spent) continue;
    await applyTask(action, {
      targetIds: [creatureId],
      subtaskFn: 'damageProp',
      params: { title: getPropertyTitle(prop), operation: 'increment', value: spent, targetProp: prop },
    }, userInput);
  }
  if (healed) {
    await dealDamage(action, undefined, result, userInput, creatureId, 'healing', Math.min(healed, missing));
  }
}

async function resetHitDice(task: ResetTask, action: EngineAction, result: TaskResult, userInput: InputProvider) {
  const creatureId = task.targetIds[0];
  const hitDice = getHitDice(creatureId);

  // Get the total number of hit dice that can be recovered this rest
  const totalHd = hitDice.reduce((sum, hd) => sum + (hd.total || 0), 0);
  const resetMultiplier = getCreature(creatureId).settings.hitDiceResetMultiplier
    ?? getRuleset(creatureId)?.hitDiceRegained ?? 0.5;
  let recoverableHd = Math.max(Math.floor(totalHd * resetMultiplier), 1);

  // recover each hit dice in turn until the recoverable amount is used up
  let amountToRecover;
  for (const hd of hitDice) {
    if (!recoverableHd) return;
    amountToRecover = Math.min(recoverableHd, hd.damage ?? 0);
    if (!amountToRecover) continue;
    recoverableHd -= amountToRecover;

    // Apply the damage prop task
    await applyTask(action, {
      targetIds: [creatureId],
      subtaskFn: 'damageProp',
      params: {
        title: getPropertyTitle(hd),
        operation: 'increment',
        value: -amountToRecover,
        targetProp: hd,
      },
    }, userInput);

  }
}
