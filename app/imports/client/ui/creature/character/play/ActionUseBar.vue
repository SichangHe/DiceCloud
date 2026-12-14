<template lang="html">
  <div
    v-if="prop && (prop.type === 'action' || prop.type === 'spell')"
    class="action-use-bar"
  >
    <template v-if="slotChoices.length">
      <span class="use-label">Cast at</span>
      <v-btn
        v-for="slot in slotChoices"
        :key="slot._id"
        small
        depressed
        dark
        color="deep-purple"
        :disabled="!editPermission || slot.value <= 0"
        :data-id="`panel-cast-${slot._id}`"
        :title="`${slot.value} of ${slot.total} level ${slot.level} slots left`"
        @click="use({ slotId: slot._id, elementId: `panel-cast-${slot._id}` })"
      >
        {{ slot.extra ? slot.name : `Level ${slot.level}` }} <span class="slot-left">{{ slot.value }}/{{ slot.total }}</span>
      </v-btn>
      <v-btn
        v-if="prop.ritual"
        small
        outlined
        data-id="panel-cast-ritual"
        @click="use({ ritual: true, elementId: 'panel-cast-ritual' })"
      >
        Ritual
      </v-btn>
    </template>
    <v-btn
      v-else
      small
      depressed
      dark
      :color="prop.type === 'spell' ? 'deep-purple' : 'primary'"
      :disabled="!editPermission || prop.insufficientResources"
      data-id="panel-use-button"
      @click="use({ elementId: 'panel-use-button' })"
    >
      {{ prop.type === 'spell' ? 'Cast' : 'Use' }}
    </v-btn>
  </div>
</template>

<script lang="js">
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { assertEditPermission } from '/imports/api/creature/creatures/creaturePermissions';
import useProperty, { spellSlots, needsSlot, slotFits } from '/imports/client/ui/creature/character/play/useProperty';

/** Buttons to use an action or cast a spell at any slot level from its panel */
export default {
  props: {
    propId: { type: String, required: true },
  },
  meteor: {
    prop() {
      return CreatureProperties.findOne(this.propId);
    },
    editPermission() {
      const prop = CreatureProperties.findOne(this.propId);
      try {
        assertEditPermission(prop?.root?.id, Meteor.userId());
        return true;
      } catch (e) {
        return false;
      }
    },
    slotChoices() {
      const prop = CreatureProperties.findOne(this.propId);
      if (!prop || !needsSlot(prop)) return [];
      return spellSlots(prop.root.id).filter(slot => slotFits(slot, prop));
    },
  },
  methods: {
    use({ slotId, ritual, elementId }) {
      useProperty({
        prop: this.prop,
        creatureId: this.prop.root.id,
        $store: this.$store,
        elementId,
        slotId,
        ritual,
      });
    },
  },
};
</script>

<style lang="css" scoped>
.action-use-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.25);
}

.use-label {
  font-size: 12px;
  opacity: 0.75;
  margin-right: 2px;
}

.slot-left {
  margin-left: 4px;
  opacity: 0.8;
  font-weight: 400;
}
</style>
