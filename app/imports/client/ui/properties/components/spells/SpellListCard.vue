<template lang="html">
  <toolbar-card
    :color="model.color"
    :data-id="model._id"
    @toolbarclick="clickSpellList(model._id)"
  >
    <template slot="toolbar">
      <v-toolbar-title
        v-if="!preparingSpells"
      >
        {{ model.name }}
      </v-toolbar-title>
      <v-spacer v-if="!preparingSpells && preparedError" />
      <v-toolbar-title
        v-if="preparingSpells || preparedError"
        :class="{'error--text' : preparedError}"
      >
        {{ numPrepared }}/{{ model.maxPrepared && model.maxPrepared.value || 0 }} spells prepared
      </v-toolbar-title>
      <v-spacer />
      <v-btn
        v-if="spellSlot && !preparingSpells"
        small
        text
        class="list-action-btn"
        :data-id="`add-spell-${model._id}`"
        title="Add a spell from the library to this list"
        @click.stop="addSpell"
      >
        <v-icon
          small
          left
        >
          mdi-plus
        </v-icon>
        Add spell
      </v-btn>
      <v-btn
        small
        text
        class="list-action-btn"
        :title="preparingSpells ? 'Done preparing' : 'Choose prepared spells'"
        @click.stop="preparingSpells = !preparingSpells"
      >
        <v-icon
          small
          left
        >
          {{ preparingSpells ? 'mdi-check' : 'mdi-checkbox-multiple-marked-outline' }}
        </v-icon>
        {{ preparingSpells ? 'Done' : 'Prepare' }}
      </v-btn>
    </template>
    <spell-list
      :spells="spells"
      :preparing-spells="preparingSpells"
    />
  </toolbar-card>
</template>

<script lang="js">
import ToolbarCard from '/imports/client/ui/components/ToolbarCard.vue';
import SpellList from '/imports/client/ui/properties/components/spells/SpellList.vue';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import insertPropertyFromLibraryNode from '/imports/api/creature/creatureProperties/methods/insertPropertyFromLibraryNode';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';

export default {
  components: {
    ToolbarCard,
    SpellList,
  },
  props: {
    model: {
      type: Object,
      required: true,
    },
    organize: Boolean,
  },
  data() {
    return {
      preparingSpells: false,
    }
  },
  meteor: {
    // The slot that new spells for this list go into
    spellSlot() {
      const slots = CreatureProperties.find({
        ...getFilter.descendants(this.model),
        type: 'propertySlot',
        slotType: 'spell',
        removed: { $ne: true },
        inactive: { $ne: true },
      }, { sort: { left: 1 } }).fetch();
      // Prefer a slot with room, and leveled spells over cantrips
      const hasRoom = slot => !slot.quantityExpected?.value || slot.spaceLeft > 0;
      return slots.find(s => hasRoom(s) && !/cantrip/i.test(s.name))
        || slots.find(hasRoom) || slots[0];
    },
    spells() {
      let filter = {
        ...getFilter.descendants(this.model),
        type: 'spell',
        removed: { $ne: true },
      };
      if (this.preparingSpells) {
        filter.deactivatedByAncestor = { $ne: true };
        filter.deactivatedByToggle = { $ne: true };
      } else {
        filter.inactive = { $ne: true };
      }
      return CreatureProperties.find(filter, {
        sort: {
          level: 1,
          left: 1,
        }
      });
    },
    numPrepared() {
      return CreatureProperties.find({
        ...getFilter.descendants(this.model),
        type: 'spell',
        removed: { $ne: true },
        prepared: true,
        alwaysPrepared: { $ne: true },
        deactivatedByAncestor: { $ne: true },
        deactivatedByToggle: { $ne: true },
      }).count();
    },
    preparedError() {
      if (!this.model.maxPrepared) return;
      let numPrepared = this.numPrepared;
      let maxPrepared = this.model.maxPrepared.value || 0;
      return numPrepared !== maxPrepared
    },
  },
  methods: {
    addSpell() {
      const slotId = this.spellSlot._id;
      this.$store.commit('pushDialogStack', {
        component: 'slot-fill-dialog',
        elementId: `add-spell-${this.model._id}`,
        data: { slotId, creatureId: this.model.root.id },
        callback(nodeIds) {
          if (!nodeIds || !nodeIds.length) return;
          insertPropertyFromLibraryNode.call({
            nodeIds,
            parentRef: { id: slotId, collection: 'creatureProperties' },
          }, error => {
            if (error) snackbar({ text: error.reason || error.message || error.toString() });
          });
        },
      });
    },
    clickSpellList(_id) {
      this.$store.commit('pushDialogStack', {
        component: 'creature-property-dialog',
        elementId: `${_id}`,
        data: { _id },
      });
    },
  }
};
</script>

<style lang="css" scoped>
.list-action-btn {
  padding: 0 6px !important;
  min-width: 0 !important;
}

</style>
