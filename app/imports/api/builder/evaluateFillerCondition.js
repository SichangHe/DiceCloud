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

/** Resolves to `{ ok: true }` or `{ ok: false, error }` */
export default async function evaluateFillerCondition(condition, variables) {
  let parseNode;
  try {
    parseNode = parse(condition);
  } catch (e) {
    return { ok: false, error: 'Condition error: ' + prettifyParseError(e) };
  }
  try {
    const { result } = await resolve('reduce', parseNode, linkedScope(variables || {}));
    if (result?.parseType !== 'constant') return { ok: false, error: toString(result) };
    return result.value ? { ok: true } : { ok: false, error: condition };
  } catch (e) {
    return { ok: false, error: 'Condition error: ' + (e.message || e) };
  }
}
