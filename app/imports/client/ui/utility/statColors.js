// Color coding for abilities, spell schools and damage types, so the sheet can
// be scanned at a glance.

// Six hues spread around the color wheel so no two abilities look alike
const ABILITY_COLORS = {
  strength: '#e53935', // red
  dexterity: '#43a047', // green
  constitution: '#f57c00', // orange
  intelligence: '#1e88e5', // blue
  wisdom: '#8e24aa', // purple
  charisma: '#c2a000', // gold
};

const ABILITY_ICONS = {
  strength: 'mdi-arm-flex',
  dexterity: 'mdi-run-fast',
  constitution: 'mdi-heart-pulse',
  intelligence: 'mdi-brain',
  wisdom: 'mdi-eye',
  charisma: 'mdi-account-voice',
};

export function abilityIcon(variableName) {
  return ABILITY_ICONS[variableName];
}

const ABILITY_SHORT = {
  strength: 'STR',
  dexterity: 'DEX',
  constitution: 'CON',
  intelligence: 'INT',
  wisdom: 'WIS',
  charisma: 'CHA',
};

export function abilityColor(variableName) {
  return ABILITY_COLORS[variableName];
}

export function abilityShortName(variableName) {
  return ABILITY_SHORT[variableName] || (variableName ? variableName.slice(0, 3).toUpperCase() : '');
}

const SCHOOL_COLORS = {
  abjuration: '#1e88e5',
  conjuration: '#fb8c00',
  divination: '#00acc1',
  enchantment: '#d81b60',
  evocation: '#e53935',
  illusion: '#8e24aa',
  necromancy: '#43a047',
  transmutation: '#6d4c41',
};

export function schoolColor(school) {
  return school && SCHOOL_COLORS[school.toLowerCase()];
}

const DAMAGE_COLORS = {
  acid: '#7cb342',
  bludgeoning: '#757575',
  cold: '#039be5',
  fire: '#f4511e',
  force: '#c2185b',
  lightning: '#1e88e5',
  necrotic: '#5e35b1',
  piercing: '#757575',
  poison: '#43a047',
  psychic: '#ec407a',
  radiant: '#fbc02d',
  slashing: '#757575',
  thunder: '#3949ab',
  healing: '#2e7d32',
  temporary: '#00897b',
};

export function damageColor(type) {
  return type && DAMAGE_COLORS[type.toLowerCase()];
}

const DAMAGE_ICONS = {
  acid: 'mdi-flask',
  bludgeoning: 'mdi-hammer',
  cold: 'mdi-snowflake',
  fire: 'mdi-fire',
  force: 'mdi-star-four-points',
  lightning: 'mdi-flash',
  necrotic: 'mdi-skull',
  piercing: 'mdi-arrow-projectile',
  poison: 'mdi-bottle-tonic-skull',
  psychic: 'mdi-head-flash',
  radiant: 'mdi-white-balance-sunny',
  slashing: 'mdi-sword',
  thunder: 'mdi-volume-high',
  healing: 'mdi-heart-plus',
  heal: 'mdi-heart-plus',
  temporary: 'mdi-shield-plus',
};

export function damageIcon(type) {
  return type && DAMAGE_ICONS[type.toLowerCase()];
}

const AREA_ICONS = {
  sphere: 'mdi-circle-outline',
  radius: 'mdi-circle-outline',
  emanation: 'mdi-circle-outline',
  hemisphere: 'mdi-circle-outline',
  cylinder: 'mdi-cylinder',
  cone: 'mdi-cone',
  cube: 'mdi-cube-outline',
  square: 'mdi-square-outline',
  line: 'mdi-ray-start-end',
};

export function areaIcon(shape) {
  return AREA_ICONS[shape] || 'mdi-vector-circle';
}

export const FACT_ICONS = {
  time: 'mdi-clock-outline',
  range: 'mdi-arrow-expand-horizontal',
  save: 'mdi-shield-half-full',
  attack: 'mdi-target',
  duration: 'mdi-timer-sand',
};
