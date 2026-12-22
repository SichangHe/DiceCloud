import { isEqual } from 'lodash';
import computedOnlySchemas from '/imports/api/properties/computedOnlyPropertySchemasIndex';
import { DenormalisedOnlyCreaturePropertySchema as denormSchema }
  from '/imports/api/creature/creatureProperties/CreatureProperties';
import removeSchemaFields from '/imports/api/engine/computation/buildComputation/removeSchemaFields';

/**
 * The compact character format: what the player chose, not what the engine can
 * work out or the bundled libraries already say. See docs/character-format.md.
 */

export const FORMAT = 'dnd-character/1';

// Caches of parsing and computing that schemas do not mark
const CACHE_KEYS = new Set([
  'parseNode', 'parseError', 'valueNode', 'hash', 'inlineCalculations', '_key', '_parseLevel',
]);
// Written next to `calculation` by the engine
const COMPUTED_KEYS = new Set(['type', 'value', 'displayValue', 'unaffected', 'errors',
  'effectIds', 'proficiencyIds', 'proficiency', 'proficiencyBonus', 'advantage', 'disadvantage', 'rollBonus']);
const TREE_KEYS = ['_id', 'root', 'parentId', 'left', 'right', 'libraryNodeId',
  'order', 'parent', 'ancestors', 'dirty', 'removed', 'removedAt', 'removedWith'];
const CREATURE_KEYS = ['name', 'alignment', 'gender', 'picture', 'avatarPicture', 'color',
  'type', 'allowedLibraries', 'allowedLibraryCollections', 'denormalizedStats', 'settings'];

function dropCaches(value) {
  if (Array.isArray(value)) return value.map(dropCaches);
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date) return EJSON.toJSONValue(value);
  const isCalculation = typeof value.calculation === 'string';
  const result = {};
  for (const key in value) {
    if (value[key] === undefined || CACHE_KEYS.has(key)) continue;
    if (isCalculation && COMPUTED_KEYS.has(key)) continue;
    result[key] = dropCaches(value[key]);
  }
  return result;
}

/** A property as the engine needs it before computing */
export function withoutComputedFields(doc) {
  const copy = EJSON.clone(doc);
  removeSchemaFields([computedOnlySchemas[copy.type], denormSchema], copy);
  // Not on the property itself: a constant is a calculation with a real type
  const fields = {};
  for (const key in copy) if (!CACHE_KEYS.has(key)) fields[key] = dropCaches(copy[key]);
  return fields;
}

/** The fields someone wrote, without the place in the tree */
function authoredFields(doc) {
  const fields = withoutComputedFields(doc);
  TREE_KEYS.forEach(key => delete fields[key]);
  return fields;
}

/**
 * @param data `{ creatures: [creature], creatureProperties, experiences }`
 * @param getLibraryNode id => library node, or undefined when not bundled
 */
export function encodeCharacter(data, getLibraryNode) {
  const [creature] = data.creatures;
  const props = data.creatureProperties.filter(p => !p.removed).sort((a, b) => a.left - b.left);
  const ids = new Set(props.map(p => p._id));
  const childrenOf = {};
  props.forEach(p => {
    const parentId = ids.has(p.parentId) ? p.parentId : creature._id;
    (childrenOf[parentId] = childrenOf[parentId] || []).push(p);
  });
  const encode = doc => {
    const node = { id: doc._id };
    const fields = authoredFields(doc);
    const libraryDoc = doc.libraryNodeId && getLibraryNode(doc.libraryNodeId);
    if (doc.libraryNodeId) node.lib = doc.libraryNodeId;
    if (libraryDoc && libraryDoc.type === doc.type) {
      node.name = doc.name;
      const base = authoredFields(libraryDoc);
      const set = {};
      for (const key in fields) if (!isEqual(fields[key], base[key])) set[key] = fields[key];
      const unset = Object.keys(base).filter(key => !(key in fields));
      if (Object.keys(set).length) node.set = set;
      if (unset.length) node.unset = unset;
    } else {
      node.full = fields;
    }
    const children = childrenOf[doc._id];
    if (children) node.children = children.map(encode);
    return node;
  };
  const character = { format: FORMAT, id: creature._id };
  CREATURE_KEYS.forEach(key => {
    if (creature[key] !== undefined) character[key] = creature[key];
  });
  if (data.experiences?.length) {
    character.experiences = data.experiences.map(e => EJSON.toJSONValue(e));
  }
  character.sheet = (childrenOf[creature._id] || []).map(encode);
  return character;
}

/** JSON with one property per line, so that git shows what changed */
export function characterText({ sheet, ...details }) {
  const line = (node, indent) => {
    const { children, ...own } = node;
    const text = JSON.stringify(own);
    if (!children) return indent + text;
    return `${indent}${text.slice(0, -1)},"children":[\n`
      + `${children.map(child => line(child, indent + ' ')).join(',\n')}\n${indent}]}`;
  };
  const head = Object.keys(details).map(key => ` ${JSON.stringify(key)}: ${JSON.stringify(details[key])}`);
  return `{\n${head.join(',\n')},\n "sheet": [\n${sheet.map(node => line(node, ' ')).join(',\n')}\n]}\n`;
}

export function isCompact(data) {
  return typeof data?.format === 'string' && data.format.startsWith('dnd-character/');
}

/** Turn a compact character back into documents, ready to be computed */
export function decodeCharacter(character, getLibraryNode) {
  if (character.format !== FORMAT) {
    throw new Meteor.Error('format', `This app reads ${FORMAT}, not ${character.format}`);
  }
  const creature = { _id: character.id };
  CREATURE_KEYS.forEach(key => {
    if (character[key] !== undefined) creature[key] = character[key];
  });
  const root = { collection: 'creatures', id: character.id };
  const creatureProperties = [];
  let index = 0;
  const decode = (node, parentId) => {
    let doc;
    if (node.full) {
      doc = EJSON.clone(node.full);
    } else {
      const libraryDoc = getLibraryNode(node.lib);
      if (!libraryDoc) {
        throw new Meteor.Error('library', `${node.name || node.id} needs a library entry this app does not have (${node.lib})`);
      }
      doc = authoredFields(libraryDoc);
      node.unset?.forEach(key => delete doc[key]);
      Object.assign(doc, EJSON.clone(node.set || {}));
    }
    doc._id = node.id;
    doc.root = { ...root };
    if (parentId) doc.parentId = parentId;
    if (node.lib) doc.libraryNodeId = node.lib;
    doc.dirty = true;
    doc.left = ++index;
    creatureProperties.push(doc);
    node.children?.forEach(child => decode(child, node.id));
    doc.right = ++index;
  };
  character.sheet.forEach(node => decode(node));
  return {
    creatures: [creature],
    creatureProperties,
    experiences: (character.experiences || []).map(e => EJSON.fromJSONValue(e)),
  };
}
