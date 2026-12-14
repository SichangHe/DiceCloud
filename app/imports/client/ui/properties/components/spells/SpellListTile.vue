<template lang="html">
  <v-list-item
    class="spell"
    v-bind="$attrs"
    :disabled="disabled"
    v-on="hasClickListener ? {click} : {}"
  >
    <v-list-item-avatar
      class="spell-avatar"
      :style="schoolColor ? { borderLeft: `3px solid ${schoolColor}` } : {}"
      :title="model.school"
    >
      <property-icon
        class="mr-2"
        :model="model"
        :color="model.color"
        :disabled="disabled"
      />
    </v-list-item-avatar>
    <v-list-item-content>
      <v-list-item-title>
        {{ title }}
      </v-list-item-title>
      <div class="spell-facts">
        <span
          v-for="fact in facts"
          :key="fact.key"
          class="spell-fact"
          :title="fact.title"
          :style="fact.color ? { color: fact.color } : {}"
        >
          <v-icon
            v-if="fact.icon"
            x-small
            class="spell-fact-icon"
            :style="fact.color ? { color: fact.color } : {}"
          >{{ fact.icon }}</v-icon>{{ fact.text }}</span>
        <span
          v-if="spellComponents"
          class="spell-fact spell-components"
          :title="model.material ? `Material: ${model.material}` : 'Components'"
        >{{ spellComponents }}</span>
      </div>
    </v-list-item-content>
    <v-list-item-action v-if="preparingSpells || showInfoButton">
      <smart-checkbox
        v-if="preparingSpells"
        :value="model.prepared || model.alwaysPrepared"
        :disabled="model.alwaysPrepared || context.editPermission === false"
        @click.native.stop="() => {}"
        @change="setPrepared"
      />
      <v-btn
        v-else-if="showInfoButton"
        icon
        class="info-icon"
        :disabled="disabled"
        :data-id="`spell-info-btn-${model._id}`"
        @click.stop="$emit('show-info')"
      >
        <v-icon>mdi-information</v-icon>
      </v-btn>
    </v-list-item-action>
  </v-list-item>
</template>

<script lang="js">
import treeNodeViewMixin from '/imports/client/ui/properties/treeNodeViews/treeNodeViewMixin';
import updateCreatureProperty from '/imports/api/creature/creatureProperties/methods/updateCreatureProperty';
import spellSummary from '/imports/client/ui/properties/components/spells/spellSummary';
import { schoolColor } from '/imports/client/ui/utility/statColors';

export default {
  mixins: [treeNodeViewMixin],
  inject: {
    context: { default: {} }
  },
  props: {
    preparingSpells: Boolean,
    showInfoButton: Boolean,
    disabled: Boolean,
  },
  computed: {
    hasClickListener() {
      return this.$listeners && !!this.$listeners.click;
    },
    spellComponents() {
      let components = [];
      if (this.model.ritual) components.push('R');
      if (this.model.concentration) components.push('C');
      if (this.model.verbal) components.push('V');
      if (this.model.somatic) components.push('S');
      if (this.model.material) components.push('M');
      return components.join(' ');
    },
    schoolColor() {
      return schoolColor(this.model.school);
    },
  },
  meteor: {
    facts() {
      return spellSummary(this.model);
    },
  },
  methods: {
    click(e) {
      this.$emit('click', e);
    },
    setPrepared(val, ack) {
      updateCreatureProperty.call({
        _id: this.model._id,
        path: ['prepared'],
        value: val
      }, ack);
    }
  },
}
</script>

<style lang="css" scoped>
.spell-avatar {
  min-width: 32px;
  border-radius: 0 !important;
  padding-left: 2px;
}

.spell-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  font-size: 12px;
  line-height: 16px;
  opacity: 0.9;
}

.spell-fact {
  white-space: nowrap;
}

.spell-fact-icon {
  margin-right: 2px;
  vertical-align: -1px;
  color: inherit;
  opacity: 0.85;
}

.spell-components {
  opacity: 0.6;
}

.spell {
  background-color: inherit;
}

.primary--text .v-icon,
.primary--text .v-list__tile__sub-title {
  color: #b71c1c
}

.theme--light.info-icon {
  color: rgba(0, 0, 0, .54) !important;
}
</style>
