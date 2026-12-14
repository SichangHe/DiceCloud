<template lang="html">
  <div class="ability-strip">
    <div
      v-for="ability in abilities"
      :key="ability._id"
      class="ability-box"
      :style="{ borderTopColor: color(ability) }"
      :data-id="ability._id"
      @click="$emit('click-property', { _id: ability._id })"
    >
      <div
        class="ability-name"
        :style="{ color: color(ability) }"
      >
        <v-icon
          v-if="icon(ability)"
          x-small
          :style="{ color: color(ability) }"
        >
          {{ icon(ability) }}
        </v-icon>
        {{ shortName(ability) }}
      </div>
      <div class="ability-values">
        <button
        class="ability-mod"
        :data-id="`check-btn-${ability._id}`"
        :disabled="!context.editPermission"
        title="Roll a check"
        @click.stop="check(ability)"
      >
        {{ swapScoresAndMods ? ability.value : signed(ability.modifier) }}
      </button>
      <div
        class="ability-score"
        :class="{'primary--text': ability.total !== ability.value}"
      >
        {{ swapScoresAndMods ? signed(ability.modifier) : ability.value }}
      </div>
      </div>
    </div>
    <div
      v-for="stat in stats"
      :key="stat._id"
      class="ability-box stat-box"
      :data-id="stat._id"
      @click="$emit('click-property', { _id: stat._id })"
    >
      <div class="ability-name">
        {{ stat.name }}
      </div>
      <div class="ability-mod">
        {{ stat.modifierStyle ? signed(stat.value) : stat.value }}
      </div>
    </div>
    <slot />
  </div>
</template>

<script lang="js">
import numberToSignedString from '/imports/api/utility/numberToSignedString';
import doAction from '/imports/client/ui/creature/actions/doAction';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';
import { abilityColor, abilityIcon, abilityShortName } from '/imports/client/ui/utility/statColors';

/**
 * Ability scores and headline stats in one compact row, like the header of a
 * D&D Beyond sheet.
 */
export default {
  inject: {
    context: { default: {} },
  },
  props: {
    abilities: { type: Array, default: () => [] },
    // { _id, name, value, modifierStyle }
    stats: { type: Array, default: () => [] },
  },
  meteor: {
    swapScoresAndMods() {
      const user = Meteor.user();
      return user?.preferences?.swapAbilityScoresAndModifiers;
    },
  },
  methods: {
    signed: numberToSignedString,
    color(ability) {
      return abilityColor(ability.variableName) || 'currentColor';
    },
    icon(ability) {
      return abilityIcon(ability.variableName);
    },
    shortName(ability) {
      return abilityColor(ability.variableName) ? abilityShortName(ability.variableName) : ability.name;
    },
    check(ability) {
      doAction({
        creatureId: ability.root.id,
        $store: this.$store,
        elementId: `check-btn-${ability._id}`,
        task: {
          subtaskFn: 'check',
          targetIds: [ability.root.id],
          advantage: ability.advantage,
          skillVariableName: undefined,
          abilityVariableName: ability.variableName,
          dc: null,
        },
      }).catch(error => {
        snackbar({ text: error.reason || error.message || error.toString() });
        console.error(error);
      });
    },
  },
};
</script>

<style lang="css" scoped>
.ability-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 3px;
}

.ability-box {
  flex: 0 0 auto;
  min-width: 58px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  border-top: 3px solid rgba(128, 128, 128, 0.6);
  border-radius: 4px;
  background: var(--v-card-background, inherit);
  text-align: center;
  padding: 0 6px 1px;
  cursor: pointer;
  line-height: 1.1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.theme--light .ability-box {
  background: #fff;
}

.theme--dark .ability-box {
  background: #1e1e1e;
}

.ability-box:hover {
  border-color: rgba(128, 128, 128, 0.8);
}

.ability-name {
  font-size: 10px;
  line-height: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ability-values {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 4px;
}

.ability-mod {
  font-size: 17px;
  font-weight: 600;
  line-height: 20px;
  color: inherit;
}

button.ability-mod:hover:not(:disabled) {
  text-decoration: underline;
}

.ability-score {
  font-size: 12px;
  opacity: 0.7;
}

.stat-box .ability-name {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 500;
  opacity: 0.8;
}
</style>
