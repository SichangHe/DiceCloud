<template lang="html">
  <div class="action-groups">
    <v-card
      v-for="group in groups"
      :key="group.key"
      class="action-group"
    >
      <div class="action-group-title">
        <v-icon
          small
          class="mr-1"
        >
          {{ group.icon }}
        </v-icon>
        {{ group.title }}
        <span class="action-group-count">{{ group.count }}</span>
      </div>
      <template v-for="row in group.rows">
        <div
          v-if="row.slot && !row.item"
          :key="row.key"
          class="slot-header"
        >
          <span class="slot-header-name">{{ row.slot.extra ? `${row.slot.name} free cast` : `Level ${row.slot.level} slots` }}</span>
          <span
            v-for="n in row.slot.total"
            :key="n"
            class="slot-pip"
            :class="{ filled: n <= row.slot.value }"
          />
          <span class="slot-header-count">{{ row.slot.value }}/{{ row.slot.total }}<template v-if="row.slot.reset"> per {{ resetName(row.slot.reset) }}</template></span>
        </div>
        <div
          v-else
          :key="row.key"
          class="action-row"
          :class="{ upcast: row.slot && row.slot.level > row.item.level }"
          :data-id="row.slot ? `${row.item._id}-${row.slot.level}` : row.item._id"
          @click="clickProperty(row.item._id, row.slot ? `${row.item._id}-${row.slot.level}` : row.item._id)"
        >
        <v-btn
          small
          depressed
          class="action-use-btn"
          :color="row.item.type === 'spell' ? 'deep-purple' : 'primary'"
          dark
          :disabled="!context.editPermission || (!row.slot && row.item.insufficientResources) || (row.item.usesLeft === 0) || (row.slot && row.slot.value <= 0)"
          :loading="loadingId === row.key"
          :data-id="`${row.key}-do-action-button`"
          :title="row.slot ? `Cast with a level ${row.slot.level} slot` : row.item.insufficientResources ? 'Not enough resources' : useLabel(row.item)"
          @click.stop="use(row)"
        >
          {{ useLabel(row.item) }}
        </v-btn>
        <div class="action-main">
          <div class="action-name">
            <span
              v-if="row.item.type === 'spell' && row.item.level"
              class="spell-level"
              :style="{ borderColor: schoolColor(row.item.school), color: schoolColor(row.item.school) }"
              :title="`Level ${row.item.level} ${row.item.school || ''} spell`"
            >{{ row.item.level }}</span>
            {{ row.item.name }}
            <span
              v-if="row.item.concentration"
              class="tag"
              title="Concentration"
            >C</span>
            <span
              v-if="row.item.ritual"
              class="tag"
              title="Ritual"
            >R</span>
          </div>
          <div class="action-facts">
            <span
              v-for="fact in factsFor(row)"
              :key="fact.key"
              class="action-fact"
              :title="fact.title"
              :style="fact.color ? { color: fact.color } : {}"
            >
              <v-icon
                v-if="fact.icon"
                x-small
                class="action-fact-icon"
                :style="fact.color ? { color: fact.color } : {}"
              >{{ fact.icon }}</v-icon>{{ fact.text }}
            </span>
            <span
              v-if="row.item.snippet"
              class="action-desc"
            >{{ row.item.snippet }}</span>
          </div>
        </div>
        <div
          v-if="row.item.uses"
          class="action-uses"
          :title="`${row.item.usesLeft} of ${row.item.uses} uses left`"
        >
          <span
            v-for="n in row.item.uses"
            :key="n"
            class="slot-pip"
            :class="{ filled: n <= row.item.usesLeft }"
          />
          <span class="slot-header-count">{{ row.item.usesLeft }}/{{ row.item.uses }}<template v-if="row.item.reset"> per {{ resetName(row.item.reset) }}</template></span>
        </div>
        </div>
      </template>
    </v-card>
    <v-card
      v-if="!groups.length"
      class="pa-2"
    >
      Nothing to do here yet.
    </v-card>
  </div>
</template>

<script lang="js">
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import useProperty, { spellSlots, needsSlot, slotFits } from '/imports/client/ui/creature/character/play/useProperty';
import upcastDamage from '/imports/client/ui/creature/character/play/upcast';
import { damageColor } from '/imports/client/ui/utility/statColors';
import spellSummary from '/imports/client/ui/properties/components/spells/spellSummary';
import { schoolColor } from '/imports/client/ui/utility/statColors';

// The start of the description, as plain text
function snippet(prop) {
  const text = prop.summary?.value || prop.summary?.text || prop.description?.value || prop.description?.text || '';
  return text.replace(/[*_#>`]|\[|\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// When things can be done, in the order a turn needs them
const GROUPS = [
  { key: 'action', title: 'Action', icon: 'mdi-circle', types: ['action', 'attack'] },
  { key: 'bonus', title: 'Bonus action', icon: 'mdi-triangle', types: ['bonus'] },
  { key: 'reaction', title: 'Reaction', icon: 'mdi-flash', types: ['reaction'] },
  { key: 'free', title: 'Free', icon: 'mdi-circle-outline', types: ['free'] },
  { key: 'long', title: 'Longer than an action and rests', icon: 'mdi-timer-sand', types: ['long'] },
];

/**
 * Everything a creature can do, grouped by when it can be done, each with a
 * button that does it: roll attacks and damage, spend slots and uses, and log
 * the result.
 */
export default {
  inject: {
    context: { default: {} },
  },
  props: {
    creatureId: { type: String, required: true },
    // Only show these group keys
    only: { type: Array, default: undefined },
  },
  data() {
    return { loadingId: undefined, upcast: {} };
  },
  watch: {
    groups: { handler: 'computeUpcast', immediate: true },
  },
  meteor: {
    groups() {
      const props = CreatureProperties.find({
        ...getFilter.descendantsOfRoot(this.creatureId),
        type: { $in: ['action', 'spell'] },
        actionType: { $ne: 'event' },
        removed: { $ne: true },
        inactive: { $ne: true },
        overridden: { $ne: true },
      }, { sort: { left: 1 } }).fetch().filter(prop => {
        if (prop.type !== 'spell') return true;
        return !prop.level || prop.prepared || prop.alwaysPrepared || prop.castWithoutSpellSlots;
      });
      const slots = spellSlots(this.creatureId);
      const byGroup = new Map(GROUPS.map(g => [g.key, { ...g, items: [], slotted: [] }]));
      for (const prop of props) {
        const group = GROUPS.find(g => g.types.includes(prop.actionType)) || GROUPS[0];
        const item = {
          ...prop,
          facts: spellSummary(prop).filter(f => f.key !== 'time'),
          snippet: snippet(prop),
          uses: prop.uses?.value,
        };
        if (needsSlot(prop)) byGroup.get(group.key).slotted.push(item);
        else byGroup.get(group.key).items.push(item);
      }
      for (const group of byGroup.values()) {
        // Non-spells first, then cantrips and spells cast without slots
        group.items.sort((a, b) =>
          (a.type === 'spell') - (b.type === 'spell') || (a.level || 0) - (b.level || 0)
        );
        group.rows = group.items.map(item => ({ key: item._id, item }));
        group.count = group.items.length + group.slotted.length;
        // Then each slot level, with every spell that can be cast with it
        for (const slot of slots) {
          const spells = group.slotted
            .filter(spell => slotFits(slot, spell))
            // The same spell can come from more than one list
            .filter((spell, index, list) => list.findIndex(s => s.name === spell.name) === index)
            .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
          if (!spells.length) continue;
          group.rows.push({ key: `${group.key}-slot-${slot._id}`, slot });
          spells.forEach(item => group.rows.push({ key: `${item._id}-${slot._id}`, item, slot }));
        }
      }
      return [...byGroup.values()].filter(g => g.count && (!this.only || this.only.includes(g.key)));
    },
  },
  methods: {
    schoolColor,
    useLabel(item) {
      if (item.type === 'spell') return 'Cast';
      if (item.attackRoll?.value !== undefined || item.actionType === 'attack') return 'Attack';
      return 'Use';
    },
    resetName(reset) {
      return { longRest: 'long rest', shortRest: 'short rest' }[reset] || reset || '';
    },
    clickProperty(_id, elementId = _id) {
      this.$store.commit('pushDialogStack', {
        component: 'creature-property-dialog',
        elementId,
        data: { _id },
      });
    },
    factsFor(row) {
      const upcast = row.slot && this.upcast[`${row.item._id}-${row.slot.level}`];
      if (!upcast) return row.item.facts;
      const damage = {
        key: 'damage',
        text: `${upcast.text} ${upcast.damageType === 'healing' ? 'heal' : upcast.damageType || ''}`.trim(),
        color: damageColor(upcast.damageType),
        title: `Damage with a level ${row.slot.level} slot`,
        icon: row.item.facts.find(f => f.key === 'damage')?.icon || 'mdi-dice-multiple',
      };
      const facts = row.item.facts.filter(f => f.key !== 'damage');
      const index = facts.findIndex(f => f.key === 'duration');
      facts.splice(index === -1 ? facts.length : index, 0, damage);
      return facts;
    },
    async computeUpcast(groups) {
      const upcast = {};
      for (const group of groups || []) {
        for (const row of group.rows) {
          if (!row.item || !row.slot) continue;
          const result = await upcastDamage(row.item, row.slot.level);
          if (result) upcast[`${row.item._id}-${row.slot.level}`] = result;
        }
      }
      this.upcast = upcast;
    },
    use(row) {
      this.loadingId = row.key;
      useProperty({
        prop: row.item,
        creatureId: this.creatureId,
        $store: this.$store,
        elementId: `${row.key}-do-action-button`,
        slotId: row.slot?._id,
      }).finally(() => {
        this.loadingId = undefined;
      });
    },
  },
};
</script>

<style lang="css" scoped>
.action-groups {
  column-width: 400px;
  column-gap: 4px;
}

.action-group {
  margin-bottom: 4px;
  break-inside: auto;
}

.action-group-title,
.slot-header {
  break-after: avoid;
}

.action-row,
.slot-header {
  break-inside: avoid;
}

.action-desc {
  flex: 1 1 120px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgba(128, 128, 128, 0.95);
}

.action-group-title {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 4px 8px 2px;
  display: flex;
  align-items: center;
}

.action-group-count {
  margin-left: 6px;
  opacity: 0.6;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 8px;
  border-top: 1px solid rgba(128, 128, 128, 0.2);
  cursor: pointer;
}

.slot-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px 3px;
  border-top: 1px solid rgba(128, 128, 128, 0.3);
  background: rgba(103, 58, 183, 0.08);
  font-size: 12px;
  font-weight: 600;
}

.slot-header-name {
  margin-right: 6px;
}

.slot-pip {
  width: 12px;
  height: 12px;
  margin: 0 2px;
  border-radius: 50%;
  border: 2px solid rgba(128, 128, 128, 0.7);
  background: transparent;
}

/* Available: a solid dot inside its own ring */
.slot-pip.filled {
  border: none;
  background: #673ab7;
  box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px #673ab7;
}

.slot-header-count {
  margin-left: 4px;
  opacity: 0.75;
  font-weight: 400;
}

.action-row.upcast .action-name {
  opacity: 0.85;
}

.action-row:hover {
  background: rgba(128, 128, 128, 0.08);
}

.action-use-btn {
  min-width: 64px !important;
  height: 26px !important;
  font-size: 12px;
  letter-spacing: 0.04em;
}

.action-row .action-use-btn.v-btn.v-btn--disabled.v-btn--has-bg,
.action-row .action-use-btn.v-btn.v-btn--disabled {
  background-color: rgba(128, 128, 128, 0.35) !important;
  color: rgba(255, 255, 255, 0.9) !important;
}

.action-main {
  flex: 1 1 auto;
  min-width: 0;
}

.action-name {
  font-size: 14px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spell-level {
  display: inline-block;
  min-width: 16px;
  text-align: center;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid;
  border-radius: 8px;
  line-height: 14px;
  margin-right: 2px;
}

.tag {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.6;
  margin-left: 2px;
}

.action-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  font-size: 12px;
  line-height: 16px;
  opacity: 0.9;
}

.action-fact {
  white-space: nowrap;
}

.action-fact-icon {
  margin-right: 2px;
  vertical-align: -1px;
  color: inherit;
  opacity: 0.85;
}

.action-uses {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  flex-shrink: 0;
}

.action-uses-reset {
  font-size: 11px;
  font-weight: 400;
  opacity: 0.7;
}
</style>
