// What a spell's damage or healing comes to when cast with a given slot level
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import CreatureVariables from '/imports/api/creature/creatures/CreatureVariables';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import resolve from '/imports/parser/resolve';
import toString from '/imports/parser/toString';
import { cloneDeep } from 'lodash';

function nearestAncestor(prop, type) {
  return CreatureProperties.findOne({
    ...getFilter.ancestors(prop),
    type,
    removed: { $ne: true },
  }, { sort: { left: -1 } });
}

/**
 * Resolve the spell's slot level dependent damage at `slotLevel`, returns
 * `{ text, damageType }` or undefined if its damage doesn't scale.
 */
export default async function upcastDamage(spell, slotLevel) {
  const props = CreatureProperties.find({
    ...getFilter.descendants(spell),
    type: { $in: ['damage', 'roll'] },
    removed: { $ne: true },
  }, { sort: { left: 1 } }).fetch();
  const firstDamage = props.find(p => p.type === 'damage');
  // The damage itself, or a roll it uses, e.g. `shatterDamage`
  const scaling = p => {
    const calc = p.type === 'damage' ? p.amount : p.roll;
    return /slotLevel/.test(calc?.calculation || '') && calc?.parseNode && calc;
  };
  const damage = props.find(p => p.type === 'damage' && scaling(p)) || props.find(p => p.type === 'roll' && scaling(p));
  if (!damage) return;
  const calculation = scaling(damage);
  const variables = CreatureVariables.findOne({ _creatureId: spell.root.id }) || {};
  const scope = {
    ...variables,
    _creatureId: spell.root.id,
    slotLevel: { value: slotLevel },
    '~slotLevel': { value: slotLevel },
  };
  for (const type of ['spellList', 'spell', 'action', 'feature', 'item', 'class', 'classLevel']) {
    const ancestor = type === 'spell' ? spell : nearestAncestor(damage, type);
    if (ancestor) scope[`#${type}`] = ancestor;
  }
  try {
    const { result } = await resolve('compile', cloneDeep(calculation.parseNode), scope);
    const text = toString(result).replace(/\s+/g, '');
    if (/[#a-z]{3,}/i.test(text.replace(/\d*d\d+/g, ''))) return;
    return { text, damageType: (damage.type === 'damage' ? damage : firstDamage)?.damageType };
  } catch (e) {
    return;
  }
}
