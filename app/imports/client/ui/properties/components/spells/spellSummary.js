// At-a-glance facts about a spell (time, range, area, save or attack, damage),
// gathered from its fields, its computed summary text, and its child
// properties, so they show without opening the spell.
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import { abilityColor, abilityIcon, damageColor, damageIcon, areaIcon, FACT_ICONS } from '/imports/client/ui/utility/statColors';

const SAVE_ABILITY = {
  strength: 'STR', dexterity: 'DEX', constitution: 'CON',
  intelligence: 'INT', wisdom: 'WIS', charisma: 'CHA',
};

function shortTime(time) {
  if (!time) return;
  return time
    .replace(/^1 (?=(bonus )?action|reaction)/i, '')
    .replace(/bonus action/i, 'Bonus')
    .replace(/^action$/i, 'Action')
    .replace(/^reaction.*$/i, 'Reaction')
    .replace(/minutes?/i, 'min')
    .replace(/hours?/i, 'hr');
}

function shortRange(range) {
  // Skip ranges with calculations that were not filled in
  if (!range || /[{}]/.test(range)) return;
  return range
    .replace(/\s*feet|\s*foot/i, ' ft')
    .replace(/miles?/i, 'mi')
    .replace(/^self\s*\((.*)\)$/i, 'Self ($1)');
}

function shortDuration(duration) {
  if (!duration || /^instantaneous$/i.test(duration)) return;
  return duration
    .replace(/^up to /i, '')
    .replace(/concentration,?\s*/i, '')
    .replace(/minutes?/i, 'min')
    .replace(/hours?/i, 'hr')
    .replace(/rounds?/i, 'rnd');
}

const stripMarkdown = text => (text || '').replace(/\*\*?|__?/g, '');

export default function spellSummary(spell) {
  const text = stripMarkdown(spell.summary?.value || spell.summary?.text || spell.description?.value || '');
  const facts = [];
  const time = shortTime(spell.castingTime);
  if (time) facts.push({ key: 'time', text: time, title: 'Casting time' });
  const range = shortRange(spell.range);
  if (range) facts.push({ key: 'range', text: range, title: 'Range' });

  // Area of effect, e.g. "10-foot-radius sphere", "15-foot cone"
  const area = /(\d+)-foot(?:[- ]radius)?[- ](sphere|cone|cube|line|cylinder|radius|square|emanation|hemisphere)/i.exec(text);
  if (area) facts.push({ key: 'area', text: `${area[1]} ft ${area[2].toLowerCase()}`, title: 'Area', icon: areaIcon(area[2].toLowerCase()) });

  // Save or attack
  let saves = [];
  let damages = [];
  if (spell.root?.id) {
    const descendants = CreatureProperties.find({
      ...getFilter.descendants(spell),
      removed: { $ne: true },
      type: { $in: ['savingThrow', 'damage'] },
    }, { sort: { left: 1 }, fields: { type: 1, dc: 1, stat: 1, amount: 1, damageType: 1 } }).fetch();
    saves = descendants.filter(p => p.type === 'savingThrow');
    damages = descendants.filter(p => p.type === 'damage');
  }
  const save = saves[0];
  if (save && save.dc?.value !== undefined) {
    const ability = (save.stat || '').replace(/Save$/, '');
    facts.push({
      key: 'save',
      text: `DC ${save.dc.value} ${SAVE_ABILITY[ability] || ability.slice(0, 3).toUpperCase()}`,
      color: abilityColor(ability),
      icon: abilityIcon(ability),
      title: 'Saving throw',
    });
  } else {
    const textSave = /DC (\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i.exec(text);
    if (textSave) {
      const ability = textSave[2].toLowerCase();
      facts.push({ key: 'save', text: `DC ${textSave[1]} ${SAVE_ABILITY[ability]}`, color: abilityColor(ability), icon: abilityIcon(ability), title: 'Saving throw' });
    }
  }
  const attack = spell.attackRoll?.value;
  if (typeof attack === 'number') {
    facts.push({ key: 'attack', text: `${attack >= 0 ? '+' : ''}${attack} hit`, title: 'Spell attack' });
  }

  // Damage or healing: prefer the computed summary, it has the numbers filled in
  const textDamage = /(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder) damage/i.exec(text);
  const textHealing = /regains?(?: a number of)? hit points equal to (\d+d\d+(?:\s*[+-]\s*\d+)?)/i.exec(text.replace(/(\d+)\s*d(\d+)/g, '$1d$2'));
  if (textDamage) {
    const type = textDamage[2].toLowerCase();
    facts.push({ key: 'damage', text: `${textDamage[1].replace(/\s+/g, '')} ${type}`, color: damageColor(type), title: 'Damage' });
  } else if (textHealing) {
    facts.push({ key: 'damage', text: `${textHealing[1].replace(/\s+/g, '')} heal`, color: damageColor('healing'), title: 'Healing' });
  } else {
    const damage = damages.find(d => /^\d*d\d+/.test(d.amount?.value || '') || typeof d.amount?.value === 'number');
    if (damage) {
      // Weapons keep their ability modifier as an effect on the amount
      let amount = String(damage.amount.value).replace(/^d/, '1d').replace(/\s+/g, '');
      const bonus = (damage.amount.effects || [])
        .filter(e => e.operation === 'add' && typeof e.amount?.value === 'number')
        .reduce((sum, e) => sum + e.amount.value, 0);
      if (bonus) amount += bonus > 0 ? `+${bonus}` : `${bonus}`;
      facts.push({
        key: 'damage',
        text: `${amount} ${damage.damageType === 'healing' ? 'heal' : damage.damageType || ''}`.trim(),
        color: damageColor(damage.damageType),
        title: 'Damage',
      });
    }
  }

  const duration = shortDuration(spell.duration);
  if (duration) facts.push({ key: 'duration', text: duration, title: 'Duration' });
  facts.forEach(fact => {
    if (fact.icon) return;
    if (fact.key === 'damage') fact.icon = damageIcon(fact.text.split(' ').pop()) || 'mdi-dice-multiple';
    else fact.icon = FACT_ICONS[fact.key];
  });
  return facts;
}
