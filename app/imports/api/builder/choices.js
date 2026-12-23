import Creatures from '/imports/api/creature/creatures/Creatures';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import CreatureVariables from '/imports/api/creature/creatures/CreatureVariables';
import LibraryNodes from '/imports/api/library/LibraryNodes';
import getSlotFillFilter from '/imports/api/creature/creatureProperties/methods/getSlotFillFilter';
import insertPropertyFromLibraryNode from '/imports/api/creature/creatureProperties/methods/insertPropertyFromLibraryNode';
import softRemoveProperty from '/imports/api/creature/creatureProperties/methods/softRemoveProperty';
import updateCreatureProperty from '/imports/api/creature/creatureProperties/methods/updateCreatureProperty';
import evaluateFillerCondition from '/imports/api/builder/evaluateFillerCondition';
import { characterLibraryIds } from '/imports/api/builder/rulesets';
import computeCreature from '/imports/api/engine/computeCreature';
import { rebuildCreatureNestedSets } from '/imports/api/parenting/parentingFunctions';

/**
 * Every decision a player makes about a character, with its rules.
 * Shared by the Build tab and the CLI. See docs/builder.md.
 */

export const STEPS = [
  { id: 'species', title: 'Species', icon: 'mdi-account-group' },
  { id: 'background', title: 'Background', icon: 'mdi-book-open-variant' },
  { id: 'class', title: 'Class', icon: 'mdi-sword-cross' },
  { id: 'abilities', title: 'Abilities', icon: 'mdi-arm-flex' },
  { id: 'spells', title: 'Spells', icon: 'mdi-auto-fix' },
  { id: 'equipment', title: 'Equipment', icon: 'mdi-bag-personal' },
  { id: 'extras', title: 'Extras', icon: 'mdi-puzzle' },
];

const STEP_BY_TAG = {
  race: 'species',
  background: 'background',
  background2024: 'background',
  class: 'class',
  statAssignment: 'abilities',
  ASI: 'abilities',
  ASIplus1: 'abilities',
  ASIplus2: 'abilities',
  language: 'species',
};
const EQUIPMENT_NAME = /starting (funds|equipment)/i;
// How the libraries set up spell slots inside: no decision, but variants such
// as spell points stay reachable in Extras
const SPELL_SLOT_PLUMBING = /spell slot structure|spellcasting type/i;
const NORMAL_SPELLCASTING = 'Spellcasting';
// Entries that only explain how to search DiceCloud's own picker
const SEARCH_HINT = /^!!\s*Type /;

/** Step a slot belongs to, falling back to the step of the choice it sits in */
function stepOf(slot, parentStep) {
  if (SPELL_SLOT_PLUMBING.test(slot.name)) return 'extras';
  if (slot.slotType === 'spell') return 'spells';
  if (slot.slotType === 'item' || EQUIPMENT_NAME.test(slot.name)) return 'equipment';
  if (parentStep && parentStep !== 'extras') {
    const tag = slot.slotTags?.find(t => /^ASI(plus\d)?$/.test(t));
    return tag ? 'abilities' : parentStep;
  }
  const tag = slot.slotTags?.find(t => STEP_BY_TAG[t]);
  return tag ? STEP_BY_TAG[tag] : 'extras';
}

function isHiddenByCondition(prop) {
  const condition = prop.slotCondition;
  return !!condition && 'value' in condition && !condition.value;
}

function fillQuantity(doc) {
  return Number.isFinite(doc.slotQuantityFilled) ? doc.slotQuantityFilled : 1;
}

// Class levels per spell level, for classes that learn slower than one in 2
const LEVELS_PER_SPELL_LEVEL = { paladin: 4, ranger: 4, artificer: 4, fighter: 6, rogue: 6 };

/** Highest spell level a slot may take, undefined when the slot sets its own */
function spellLevelCap(slot, props) {
  // Mystic Arcanum gives a spell above the character's spell slots
  if (slot.slotType !== 'spell' || slot.slotTags?.some(tag => /^spellLevel\d$/.test(tag))) return undefined;
  const highestSlot = Math.max(0, ...props.filter(p =>
    p.type === 'attribute' && p.attributeType === 'spellSlot' && !p.inactive && p.total > 0
  ).map(p => p.spellSlotLevel?.value || 0));
  const classes = props.filter(p => p.type === 'class' && !p.inactive);
  if (classes.length < 2) return highestSlot;
  // Classes share spell slots, but each learns spells as if it were the only one
  const byId = new Map(props.map(p => [p._id, p]));
  let owner = slot;
  while (owner && owner.type !== 'class') owner = byId.get(owner.parentId);
  if (!owner) return highestSlot;
  const level = Math.max(0, ...props.filter(p => p.type === 'classLevel' && p.parentId === owner._id).map(p => p.level));
  return Math.min(highestSlot, Math.ceil(level / (LEVELS_PER_SPELL_LEVEL[owner.name?.toLowerCase()] || 2)));
}

const lastEdit = new Map(); // creature id => promise of its latest edit

/** Edits of a character run one after another: each reads what the one before computed */
function oneAtATime(edit) {
  return (creatureId, ...args) => {
    const result = (lastEdit.get(creatureId) || Promise.resolve()).then(() => edit(creatureId, ...args));
    lastEdit.set(creatureId, result.catch(() => {}));
    return result;
  };
}

function pickOf(prop) {
  return {
    id: prop._id,
    name: prop.name || prop.slotFillerName || prop.type,
    libraryNodeId: prop.libraryNodeId,
    ...prop.type === 'spell' && { level: prop.level || 0 },
  };
}

function propsOf(creatureId) {
  return CreatureProperties.find({
    'root.id': creatureId, removed: { $ne: true },
  }, { sort: { left: 1 } }).fetch();
}

/**
 * The choices in the order a player meets them. Each is
 * `{ id, kind, step, name, source, description, picks, max, left, status }`:
 * - `kind`: `slot` picks from the libraries, `scores` sets numbers, `class` has a level
 * - `source`: what granted the choice, e.g. `Bard 3`
 * - `max`: how many picks fit, undefined when unlimited
 * - `status`: `todo`, `done`, `over` (more picks than allowed) or `optional`
 */
export function listChoices(creatureId) {
  const props = propsOf(creatureId);
  const byId = new Map(props.map(p => [p._id, p]));
  const childrenOf = new Map();
  props.forEach(p => {
    if (!childrenOf.has(p.parentId)) childrenOf.set(p.parentId, []);
    childrenOf.get(p.parentId).push(p);
  });
  const contexts = new Map();
  const choices = [];
  const spellLimits = new Map(); // spell list id => choices that share its limit
  for (const prop of props) {
    const parent = contexts.get(prop.parentId) || {};
    const context = { ...parent };
    contexts.set(prop._id, context);
    if (prop.type === 'spellList') context.spellList = prop;
    if (prop.type === 'classLevel') context.source = `${prop.name} ${prop.level}`;
    const slot = byId.get(prop.parentId);
    if (slot?.type === 'propertySlot' && prop.type !== 'spellList' && !slot.slotTags?.includes('base')) {
      context.source = prop.name || context.source;
    }
    if (prop.inactive || !['propertySlot', 'pointBuy', 'class'].includes(prop.type)) continue;
    if (prop.type !== 'class' && isHiddenByCondition(prop)) continue;
    const base = { id: prop._id, source: parent.source, prop,
      // The libraries repeat the source in the name, `Expertise [Bard]`
      name: (prop.name || 'Choice').replace(/\s*\[[^\]]+\]$/, ''),
    };
    if (prop.type === 'pointBuy') {
      choices.push({
        ...base, kind: 'scores', step: 'abilities', picks: [],
        status: prop.total && prop.pointsLeft < 0 ? 'over'
          : prop.total && prop.pointsLeft > 0 ? 'todo' : 'done',
      });
    } else if (prop.type === 'class') {
      const levels = (childrenOf.get(prop._id) || []).filter(p => p.type === 'classLevel');
      choices.push({
        ...base, kind: 'class', step: 'class', picks: levels.map(pickOf),
        level: levels.reduce((max, l) => Math.max(max, l.level), 0),
        status: levels.length ? 'done' : 'todo',
      });
    } else {
      context.step = stepOf(prop, parent.step);
      if (prop.slotTags?.includes('base')) context.step = undefined;
      const fillers = childrenOf.get(prop._id) || [];
      const max = prop.quantityExpected?.value || undefined;
      const left = max === undefined ? undefined
        : max - fillers.reduce((sum, p) => sum + fillQuantity(p), 0);
      choices.push({
        ...base, kind: 'slot', step: context.step || 'extras', picks: fillers.map(pickOf),
        max, left, description: prop.description?.value || prop.description?.text,
        status: left === undefined || (left > 0 && isOptional(prop, context)) ? 'optional'
          : left > 0 ? 'todo' : left < 0 ? 'over' : 'done',
      });
      // Spells known have no quantity of their own, the spell list limits them
      // together. A wizard's extra spells go in the spellbook, which has no limit.
      if (max === undefined && prop.slotType === 'spell' && parent.spellList?.maxPrepared?.value
        && !spellSlotsBeside(prop, childrenOf).some(hasSpellbookQuantity)) {
        const { _id } = parent.spellList;
        if (!spellLimits.has(_id)) spellLimits.set(_id, { max: parent.spellList.maxPrepared.value, choices: [] });
        spellLimits.get(_id).choices.push(choices[choices.length - 1]);
      }
    }
  }
  for (const { max, choices: sharing } of spellLimits.values()) {
    const left = max - sharing.reduce((sum, c) => sum + c.picks.length, 0);
    for (const choice of sharing) {
      choice.left = left;
      choice.max = Math.max(0, choice.picks.length + left);
      choice.status = left > 0 ? 'todo' : left < 0 ? 'over' : 'done';
    }
  }
  return choices;
}

const spellSlotsBeside = (slot, childrenOf) => (childrenOf.get(slot.parentId) || [])
  .filter(p => p.type === 'propertySlot' && p.slotType === 'spell' && p._id !== slot._id);

/** Spells copied into a spellbook, as opposed to cantrips */
const hasSpellbookQuantity = slot => slot.quantityExpected?.value > 0
  && !slot.slotTags?.some(tag => /cantrip/i.test(tag));

function isOptional(slot, { step }) {
  return !!slot.ignored || !step || step === 'extras' || slot.slotTags?.includes('optionalFeature');
}

/** Whether the player still has to do something about a choice */
export const isPending = choice => ['todo', 'over'].includes(choice.status);

export const countPending = creatureId => listChoices(creatureId).filter(isPending).length;

export function getChoice(creatureId, choiceId) {
  const choice = listChoices(creatureId).find(c => c.id === choiceId);
  if (!choice) throw new Meteor.Error('no-choice', `There is no choice ${choiceId} on this character`);
  return choice;
}

/**
 * A species raises different abilities, e.g. a 2014 Half-Elf's +1s cannot go to
 * the Charisma that already got +2. So does a 2024 background, whose +2 and +1
 * are picks of one slot. The libraries leave that to the player.
 */
function raisedAbilities(slot, props) {
  if (/^background ability score/i.test(slot.name)) {
    return new Set(props.filter(p => p.parentId === slot._id).map(p => p.name?.replace(/^\+\d+ /, '')));
  }
  const isSpeciesBonus = p => p.slotTags?.some(tag => /^ASIplus\d$/.test(tag));
  if (!isSpeciesBonus(slot)) return new Set();
  const slotIds = new Set(props.filter(p => p.parentId === slot.parentId && isSpeciesBonus(p)).map(p => p._id));
  return new Set(props.filter(p => slotIds.has(p.parentId)).map(p => p.name?.replace(/^\+\d+ /, '')));
}

/**
 * Library entries that match a slot, each with `blocked`: why the rules forbid
 * picking it now, or undefined when it is allowed.
 */
export async function listOptions(creatureId, choice) {
  const creature = Creatures.findOne(creatureId);
  const libraryIds = characterLibraryIds(creature);
  const slot = choice.prop;
  const filter = getSlotFillFilter({ slot, libraryIds });
  const variables = CreatureVariables.findOne({ _creatureId: creatureId }) || {};
  const props = propsOf(creatureId);
  const maxSpellLevel = spellLevelCap(slot, props);
  // One spell list holds a spell once, whichever of its slots it came from
  const besides = new Set(slot.slotType === 'spell' ? props.filter(p =>
    p.type === 'propertySlot' && p.slotType === 'spell' && p.parentId === slot.parentId
  ).map(p => p._id) : [slot._id]);
  const taken = new Set((slot.unique === 'uniqueInCreature'
    ? props : props.filter(p => besides.has(p.parentId))
  ).map(p => p.libraryNodeId));
  const raised = raisedAbilities(slot, props);
  const conditionCache = new Map();
  const nodes = LibraryNodes.find(filter, { sort: { name: 1, left: 1 } }).fetch()
    .filter(node => !SEARCH_HINT.test(node.name));
  return Promise.all(nodes.map(async node => {
    let blocked, unavailable = false;
    if (node.slotFillerCondition) {
      if (!conditionCache.has(node.slotFillerCondition)) {
        conditionCache.set(node.slotFillerCondition,
          evaluateFillerCondition(node.slotFillerCondition, variables));
      }
      const { ok, error } = await conditionCache.get(node.slotFillerCondition);
      if (!ok) {
        blocked = node.slotFillerConditionNote || `Requires ${error}`;
        unavailable = true;
      }
    }
    if (!blocked && maxSpellLevel !== undefined && node.level > maxSpellLevel) {
      blocked = `Needs level ${node.level} spell slots`;
      unavailable = true;
    }
    if (!blocked && slot.unique && taken.has(node._id)) blocked = 'Already picked';
    if (!blocked && raised.has(node.name?.replace(/^\+\d+ /, ''))) blocked = 'Already raised, choose another ability';
    if (!blocked && choice.left !== undefined && fillQuantity(node) > choice.left) {
      blocked = choice.max === 1 ? undefined : `No picks left (${choice.max} of ${choice.max} used)`;
    }
    return {
      id: node._id,
      name: node.name || node.slotFillerName || node.cache?.node?.name?.replace(/^!+/, '') || node.type,
      level: node.level,
      node,
      blocked,
      // Not legal for this character at all, rather than just full
      unavailable,
    };
  }));
}

/**
 * Compute the character, and fill required one-pick choices that have a single
 * legal option: those are no decision for the player.
 */
export async function settle(creatureId) {
  const MAX_ROUNDS = 6; // a filled slot can hold more slots
  for (let round = 0; round < MAX_ROUNDS; round++) {
    await rebuildCreatureNestedSets(creatureId);
    await computeCreature(creatureId);
    let nFilled = 0;
    for (const choice of listChoices(creatureId)) {
      if (choice.kind !== 'slot' || choice.max !== 1 || choice.picks.length) continue;
      if (choice.status !== 'todo' && !SPELL_SLOT_PLUMBING.test(choice.prop.name)) continue;
      const legal = (await listOptions(creatureId, choice)).filter(o => !o.unavailable);
      const option = legal.length === 1 ? legal[0]
        : SPELL_SLOT_PLUMBING.test(choice.prop.name) && legal.find(o => o.name === NORMAL_SPELLCASTING);
      if (!option || option.blocked) continue;
      insertPropertyFromLibraryNode.call({
        nodeIds: [option.id], parentRef: { id: choice.id, collection: 'creatureProperties' },
      });
      nFilled += 1;
    }
    if (!nFilled) return;
  }
}

/** Pick an option. A choice that holds one pick swaps it, others refuse when full. */
export const pickOption = oneAtATime(pickNow);

async function pickNow(creatureId, choiceId, optionId) {
  const choice = getChoice(creatureId, choiceId);
  if (choice.kind !== 'slot') {
    throw new Meteor.Error('not-a-pick', `${choice.name} does not take picks`);
  }
  const option = (await listOptions(creatureId, choice)).find(o => o.id === optionId);
  if (!option) throw new Meteor.Error('no-option', `That is not an option for ${choice.name}`);
  if (option.blocked) throw new Meteor.Error('blocked', `${option.name}: ${option.blocked}`);
  if (choice.max === 1) choice.picks.forEach(pick => softRemoveProperty.call({ _id: pick.id }));
  insertPropertyFromLibraryNode.call({
    nodeIds: [optionId],
    parentRef: { id: choiceId, collection: 'creatureProperties' },
  });
  await settle(creatureId);
}

export const removePick = oneAtATime(async (creatureId, choiceId, pickId) => {
  const choice = getChoice(creatureId, choiceId);
  if (!choice.picks.some(pick => pick.id === pickId)) {
    throw new Meteor.Error('no-pick', `${choice.name} has no such pick`);
  }
  softRemoveProperty.call({ _id: pickId });
  // Not `settle`, which could put the same pick back
  await rebuildCreatureNestedSets(creatureId);
  await computeCreature(creatureId);
});

/** Set the level of a class by adding or removing its levels */
export const setClassLevel = oneAtATime(async (creatureId, choiceId, level) => {
  const choice = getChoice(creatureId, choiceId);
  if (choice.kind !== 'class') throw new Meteor.Error('not-a-class', `${choice.name} is not a class`);
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new Meteor.Error('bad-level', 'A class level is a whole number from 1 to 20');
  }
  const current = CreatureProperties.find({
    'root.id': creatureId, parentId: choiceId, type: 'classLevel', removed: { $ne: true },
  }).fetch();
  const have = new Set(current.map(l => l.level));
  const filter = getSlotFillFilter({
    slot: { ...choice.prop, level: 0, missingLevels: undefined },
    libraryIds: characterLibraryIds(Creatures.findOne(creatureId)),
  });
  const nodeIds = [];
  for (let wanted = 1; wanted <= level; wanted++) {
    if (have.has(wanted)) continue;
    const node = LibraryNodes.findOne({ $and: [filter, { level: wanted }] });
    if (!node) throw new Meteor.Error('no-level', `The library has no ${choice.name} level ${wanted}`);
    nodeIds.push(node._id);
  }
  current.filter(l => l.level > level).forEach(l => softRemoveProperty.call({ _id: l._id }));
  if (nodeIds.length) insertPropertyFromLibraryNode.call({
    nodeIds, parentRef: { id: choiceId, collection: 'creatureProperties' },
  });
  // Milestone characters are as high as their classes add up to
  const milestone = Creatures.findOne(creatureId).denormalizedStats?.milestoneLevels;
  if (milestone) {
    const total = CreatureProperties.find({
      'root.id': creatureId, type: 'classLevel', removed: { $ne: true },
    }).count();
    Creatures.update(creatureId, { $set: { 'denormalizedStats.milestoneLevels': total, dirty: true } });
  }
  await settle(creatureId);
});

/** Set ability scores, `{ [row name or variable name]: number }`, within the choice's rules */
export const setScores = oneAtATime((creatureId, choiceId, scores) => {
  const choice = getChoice(creatureId, choiceId);
  if (choice.kind !== 'scores') throw new Meteor.Error('not-scores', `${choice.name} has no scores`);
  const { values = [], min, max, tags } = choice.prop;
  const rows = values.map(({ _id, name, variableName, value }) => ({ _id, name, variableName, value }));
  for (const key in scores) {
    const row = rows.find(r => [r.name, r.variableName].some(n => n?.toLowerCase() === key.toLowerCase()));
    if (!row) throw new Meteor.Error('no-score', `There is no score called ${key}`);
    const value = scores[key];
    if (!Number.isInteger(value)) throw new Meteor.Error('bad-score', `${key} must be a whole number`);
    if (value < min?.value || value > max?.value) {
      throw new Meteor.Error('bad-score', `${row.name} must be from ${min.value} to ${max.value}`);
    }
    row.value = value;
  }
  // 🧑 "We get to choose from 12, 15, 13, 13, 16, 8"
  if (tags?.includes('fixedAbilityArray')) {
    const sorted = list => list.map(r => r.value).sort((a, b) => a - b).join();
    if (sorted(rows) !== sorted(values)) {
      throw new Meteor.Error('bad-score', `Use each of ${sorted(values)} once`);
    }
  }
  updateCreatureProperty.call({ _id: choiceId, path: ['values'], value: rows });
});

export const SCORE_METHODS = [
  { id: 'standard', title: 'Standard array' },
  { id: 'array', title: 'Your own numbers' },
  { id: 'pointbuy', title: 'Point buy' },
  { id: 'manual', title: 'Type any score' },
];
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

/** The method in use, one of SCORE_METHODS, or undefined for the libraries' own ways */
export function scoreMethod(choice) {
  if (choice.prop.tags?.includes('fixedAbilityArray')) {
    const sorted = choice.prop.values.map(r => r.value).sort((a, b) => b - a);
    return sorted.join() === STANDARD_ARRAY.join() ? 'standard' : 'array';
  }
  return choice.prop.total ? 'pointbuy' : 'manual';
}

/** Change how base scores are set. `array` takes the six numbers to assign. */
export const setScoreMethod = oneAtATime(async (creatureId, method, array = STANDARD_ARRAY) => {
  if (!SCORE_METHODS.some(m => m.id === method)) {
    throw new Meteor.Error('bad-method', `A method is one of ${SCORE_METHODS.map(m => m.id).join(', ')}`);
  }
  const numbers = method === 'standard' ? STANDARD_ARRAY : array;
  if (['standard', 'array'].includes(method)
    && (numbers.length !== 6 || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 20))) {
    throw new Meteor.Error('bad-array', 'Give six whole numbers from 1 to 20');
  }
  const slot = listChoices(creatureId).find(c => c.prop.slotTags?.includes('statAssignment'));
  if (!slot) throw new Meteor.Error('no-scores', 'This ruleset has no place to set base scores');
  const before = listChoices(creatureId).find(c => c.kind === 'scores')?.prop.values || [];
  const wantedName = method === 'pointbuy' ? 'Point Buy' : 'Manual';
  if (slot.picks[0]?.name !== wantedName) {
    const option = (await listOptions(creatureId, slot))
      .find(o => o.name === wantedName && !o.unavailable);
    if (!option) throw new Meteor.Error('no-method', `The libraries have no ${wantedName}`);
    await pickNow(creatureId, slot.id, option.id);
  }
  const pick = CreatureProperties.findOne({ parentId: slot.id, removed: { $ne: true } });
  const editor = CreatureProperties.findOne({
    'root.id': creatureId, type: 'pointBuy', parentId: pick._id, removed: { $ne: true },
  });
  const fixed = ['standard', 'array'].includes(method);
  // Biggest number to the ability that had the biggest score
  const order = editor.values.map((row, index) => ({
    index, score: before.find(r => r.variableName === row.variableName)?.value || 0,
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  const byNumber = [...numbers].sort((a, b) => b - a);
  const values = editor.values.map(({ _id, name, variableName }, index) => ({
    _id, name, variableName,
    value: fixed ? byNumber[order.findIndex(o => o.index === index)]
      : method === 'pointbuy' ? 8 : before.find(r => r.variableName === variableName)?.value || 10,
  }));
  const tags = (editor.tags || []).filter(tag => tag !== 'fixedAbilityArray');
  updateCreatureProperty.call({
    _id: editor._id, path: ['tags'], value: fixed ? [...tags, 'fixedAbilityArray'] : tags,
  });
  updateCreatureProperty.call({ _id: editor._id, path: ['values'], value: values });
});
