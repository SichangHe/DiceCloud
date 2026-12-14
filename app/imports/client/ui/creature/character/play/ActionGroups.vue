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
        <span class="action-group-count">{{ group.items.length }}</span>
      </div>
      <div
        v-for="item in group.items"
        :key="item._id"
        class="action-row"
        :data-id="item._id"
        @click="clickProperty(item._id)"
      >
        <v-btn
          small
          depressed
          class="action-use-btn"
          :color="item.type === 'spell' ? 'deep-purple' : 'primary'"
          dark
          :disabled="!context.editPermission || item.insufficientResources || (item.usesLeft === 0)"
          :loading="loadingId === item._id"
          :data-id="`${item._id}-do-action-button`"
          :title="item.insufficientResources ? 'Not enough resources' : useLabel(item)"
          @click.stop="use(item)"
        >
          {{ useLabel(item) }}
        </v-btn>
        <div class="action-main">
          <div class="action-name">
            <span
              v-if="item.type === 'spell' && item.level"
              class="spell-level"
              :style="{ borderColor: schoolColor(item.school), color: schoolColor(item.school) }"
              :title="`Level ${item.level} ${item.school || ''} spell`"
            >{{ item.level }}</span>
            {{ item.name }}
            <span
              v-if="item.concentration"
              class="tag"
              title="Concentration"
            >C</span>
            <span
              v-if="item.ritual"
              class="tag"
              title="Ritual"
            >R</span>
          </div>
          <div class="action-facts">
            <span
              v-for="fact in item.facts"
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
          </div>
        </div>
        <div
          v-if="item.uses"
          class="action-uses"
          :title="`${item.usesLeft} of ${item.uses} uses left`"
        >
          {{ item.usesLeft }}/{{ item.uses }}
          <div class="action-uses-reset">
            {{ resetName(item.reset) }}
          </div>
        </div>
      </div>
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
import doAction from '/imports/client/ui/creature/actions/doAction';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';
import spellSummary from '/imports/client/ui/properties/components/spells/spellSummary';
import { schoolColor } from '/imports/client/ui/utility/statColors';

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
    return { loadingId: undefined };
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
      const byGroup = new Map(GROUPS.map(g => [g.key, { ...g, items: [] }]));
      for (const prop of props) {
        const group = GROUPS.find(g => g.types.includes(prop.actionType)) || GROUPS[0];
        byGroup.get(group.key).items.push({
          ...prop,
          facts: spellSummary(prop).filter(f => f.key !== 'time'),
          uses: prop.uses?.value,
        });
      }
      for (const group of byGroup.values()) {
        // Non-spells first, then spells by level
        group.items.sort((a, b) =>
          (a.type === 'spell') - (b.type === 'spell') || (a.level || 0) - (b.level || 0)
        );
      }
      return [...byGroup.values()].filter(g => g.items.length && (!this.only || this.only.includes(g.key)));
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
    clickProperty(_id) {
      this.$store.commit('pushDialogStack', {
        component: 'creature-property-dialog',
        elementId: _id,
        data: { _id },
      });
    },
    use(item) {
      this.loadingId = item._id;
      doAction({
        propId: item._id,
        creatureId: this.creatureId,
        $store: this.$store,
        elementId: `${item._id}-do-action-button`,
        targetIds: [],
      }).catch(error => {
        snackbar({ text: error.reason || error.message || error.toString() });
        console.error(error);
      }).finally(() => {
        this.loadingId = undefined;
      });
    },
  },
};
</script>

<style lang="css" scoped>
.action-groups {
  display: flex;
  flex-direction: column;
  gap: 4px;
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

.action-row:hover {
  background: rgba(128, 128, 128, 0.08);
}

.action-use-btn {
  min-width: 64px !important;
  height: 26px !important;
  font-size: 12px;
  letter-spacing: 0.04em;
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
  text-align: right;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.1;
  flex-shrink: 0;
}

.action-uses-reset {
  font-size: 11px;
  font-weight: 400;
  opacity: 0.7;
}
</style>
