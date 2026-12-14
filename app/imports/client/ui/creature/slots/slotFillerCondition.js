// Slot filler conditions resolve asynchronously, so cache each result on the
// component and let Vue recompute once it arrives.
import resolve from '/imports/parser/resolve';
import toString from '/imports/parser/toString';
import { prettifyParseError, parse } from '/imports/parser/parser';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';

// Variables can be links to properties, follow them through the client's copy
function linkedScope(variables) {
  const scope = {};
  for (const key in variables) {
    const value = variables[key];
    const propId = value?._propId?.split('_')[0];
    let prop = propId && !value._propId.includes('_row') && CreatureProperties.findOne(propId);
    // Constants only keep their calculation, parse it to a value
    if (prop?.type === 'constant' && prop.calculation !== undefined) {
      try {
        prop = { valueNode: prop.parseNode || parse(prop.calculation) };
      } catch (e) {
        prop = undefined;
      }
    }
    scope[key] = prop || value;
  }
  return scope;
}

/**
 * Returns `{ ok: true }`, `{ ok: false, error }`, or undefined while the
 * condition is still being resolved. `vm.conditionResults` must be reactive.
 */
export default function checkCondition(vm, condition, variables) {
  if (condition in vm.conditionResults) return vm.conditionResults[condition];
  let parseNode;
  try {
    parseNode = parse(condition);
  } catch (e) {
    const result = { ok: false, error: 'Condition error: ' + prettifyParseError(e) };
    vm.$set(vm.conditionResults, condition, result);
    return result;
  }
  resolve('reduce', parseNode, linkedScope(variables || {})).then(({ result: node }) => {
    let result;
    if (node?.parseType === 'constant') {
      result = node.value ? { ok: true } : { ok: false, error: condition };
    } else {
      result = { ok: false, error: toString(node) };
    }
    vm.$set(vm.conditionResults, condition, result);
  }).catch(e => {
    vm.$set(vm.conditionResults, condition, { ok: false, error: 'Condition error: ' + (e.message || e) });
  });
}
