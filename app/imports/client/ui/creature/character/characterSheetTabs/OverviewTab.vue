<template lang="html">
  <div class="overview-tab">
    <div class="overview-header">
      <ability-strip
        class="overview-abilities"
        :abilities="abilities"
        :stats="headlineStats"
        @click-property="clickProperty"
      />
      <v-card
        v-if="healthBars.length"
        class="overview-health px-2 py-1"
      >
        <health-bar
          v-for="healthBar in healthBars"
          :key="healthBar._id"
          :model="healthBar"
          @change="({ type, value }) => incrementChange(healthBar._id, { type, value })"
          @click="clickProperty({_id: healthBar._id})"
        />
      </v-card>
    </div>
    <div
      class="overview-body"
      :class="{ 'defense-only': mode === 'defense', 'actions-only': mode === 'actions' }"
    >
      <div
        v-if="mode !== 'actions'"
        class="overview-side"
      >
        <v-card v-if="saves.length">
          <v-list>
            <v-subheader>Saving Throws</v-subheader>
            <skill-list-tile
              v-for="save in saves"
              :key="save._id"
              :model="save"
              :data-id="save._id"
              @click="clickProperty({_id: save._id})"
            />
            <div
              v-for="note in notes(saves)"
              :key="note.text"
              class="conditional-note"
            >
              * {{ note.text }}
            </div>
          </v-list>
        </v-card>
        <damage-multiplier-card
          v-if="mode === 'defense' && multipliers.length"
          :multipliers="multipliers"
          @click-multiplier="clickProperty"
        />
        <v-card v-if="mode === 'defense' && buffs.length">
          <v-list>
            <v-subheader>Buffs and conditions</v-subheader>
            <buff-list-item
              v-for="buff in buffs"
              :key="buff._id"
              :data-id="buff._id"
              :model="buff"
              @click="clickProperty({_id: buff._id})"
              @remove="softRemove(buff._id)"
            />
          </v-list>
        </v-card>
        <v-card v-if="mode === 'defense'">
          <v-card-text class="d-flex flex-wrap justify-center">
            <rest-button
              :creature-id="creatureId"
              type="shortRest"
              class="ma-1"
            />
            <rest-button
              :creature-id="creatureId"
              type="longRest"
              class="ma-1"
            />
          </v-card-text>
        </v-card>
        <v-card v-if="mode !== 'defense' && skills.length">
          <v-list>
            <v-subheader>Skills</v-subheader>
            <skill-list-tile
              v-for="skill in skills"
              :key="skill._id"
              :model="skill"
              :data-id="skill._id"
              @click="clickProperty({_id: skill._id})"
            />
            <div
              v-for="note in notes(skills)"
              :key="note.text"
              class="conditional-note"
            >
              * {{ note.text }}
            </div>
          </v-list>
        </v-card>
      </div>
      <div class="overview-main">
        <div
          v-if="mode !== 'defense' && resources.length"
          class="overview-resources"
        >
          <resource-card
            v-for="resource in resources"
            :key="resource._id"
            :model="resource"
            :data-id="resource._id"
            @click="clickProperty({_id: resource._id})"
            @change="e => incrementChange(resource._id, e)"
          />
          <spell-slot-card
            v-if="spellSlots.length"
            :creature-id="creatureId"
            :spell-slots="spellSlots"
          />
        </div>
        <action-groups
          :creature-id="creatureId"
          :only="mode === 'defense' ? ['reaction'] : undefined"
        />
      </div>
    </div>
  </div>
</template>

<script lang="js">
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { getFilter } from '/imports/api/parenting/parentingFunctions';
import AbilityStrip from '/imports/client/ui/properties/components/attributes/AbilityStrip.vue';
import HealthBar from '/imports/client/ui/properties/components/attributes/HealthBar.vue';
import SkillListTile from '/imports/client/ui/properties/components/skills/SkillListTile.vue';
import ResourceCard from '/imports/client/ui/properties/components/attributes/ResourceCard.vue';
import SpellSlotCard from '/imports/client/ui/properties/components/attributes/SpellSlotCard.vue';
import DamageMultiplierCard from '/imports/client/ui/properties/components/damageMultipliers/DamageMultiplierCard.vue';
import BuffListItem from '/imports/client/ui/properties/components/buffs/BuffListItem.vue';
import RestButton from '/imports/client/ui/creature/RestButton.vue';
import ActionGroups from '/imports/client/ui/creature/character/play/ActionGroups.vue';
import softRemoveProperty from '/imports/api/creature/creatureProperties/methods/softRemoveProperty';
import doAction from '/imports/client/ui/creature/actions/doAction';
import getPropertyTitle from '/imports/client/ui/properties/shared/getPropertyTitle';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';
import { uniqBy } from 'lodash';

/**
 * One screen for play: abilities and headline stats on top, saves and skills
 * on the side, and everything the character can do grouped by when it can be
 * done. `mode` narrows it to what matters on offense or defense.
 */
export default {
  components: {
    AbilityStrip,
    HealthBar,
    SkillListTile,
    ResourceCard,
    SpellSlotCard,
    DamageMultiplierCard,
    BuffListItem,
    RestButton,
    ActionGroups,
  },
  props: {
    creatureId: { type: String, required: true },
    // 'all', 'actions' or 'defense'
    mode: { type: String, default: 'all' },
  },
  computed: {
    headlineStats() {
      const stats = this.attributes.filter(a => a.attributeType === 'stat');
      const modifiers = this.attributes.filter(a => a.attributeType === 'modifier')
        .map(m => ({ ...m, modifierStyle: true }));
      const checks = this.checks.map(c => ({ ...c, modifierStyle: true }));
      return [...stats, ...modifiers, ...checks];
    },
    abilities() {
      return this.attributes.filter(a => a.attributeType === 'ability');
    },
    healthBars() {
      return this.attributes.filter(a => a.attributeType === 'healthBar');
    },
    resources() {
      return this.attributes.filter(a => a.attributeType === 'resource');
    },
    spellSlots() {
      return this.attributes.filter(a => a.attributeType === 'spellSlot');
    },
    saves() {
      return this.skillProps.filter(s => s.skillType === 'save');
    },
    skills() {
      return this.skillProps.filter(s => s.skillType === 'skill');
    },
    checks() {
      return this.skillProps.filter(s => s.skillType === 'check');
    },
  },
  meteor: {
    attributes() {
      return CreatureProperties.find({
        ...getFilter.descendantsOfRoot(this.creatureId),
        type: 'attribute',
        removed: { $ne: true },
        inactive: { $ne: true },
        overridden: { $ne: true },
      }, { sort: { left: 1 } }).fetch().filter(prop =>
        !(prop.hideWhenTotalZero && prop.total === 0) &&
        !(prop.hideWhenValueZero && prop.value === 0)
      );
    },
    skillProps() {
      return CreatureProperties.find({
        ...getFilter.descendantsOfRoot(this.creatureId),
        type: 'skill',
        removed: { $ne: true },
        inactive: { $ne: true },
        overridden: { $ne: true },
      }, { sort: { left: 1 } }).fetch();
    },
    multipliers() {
      return CreatureProperties.find({
        ...getFilter.descendantsOfRoot(this.creatureId),
        type: 'damageMultiplier',
        removed: { $ne: true },
        inactive: { $ne: true },
      }, { sort: { value: 1 } }).fetch();
    },
    buffs() {
      return CreatureProperties.find({
        ...getFilter.descendantsOfRoot(this.creatureId),
        type: 'buff',
        removed: { $ne: true },
        inactive: { $ne: true },
      }, { sort: { left: 1 } }).fetch();
    },
  },
  methods: {
    notes(props) {
      const notes = [];
      props.forEach(prop => prop.conditionalBenefits?.forEach(text => notes.push({ text })));
      return uniqBy(notes, 'text');
    },
    clickProperty({ _id }) {
      this.$store.commit('pushDialogStack', {
        component: 'creature-property-dialog',
        elementId: `${_id}`,
        data: { _id },
      });
    },
    incrementChange(_id, { type, value, ack }) {
      const model = CreatureProperties.findOne(_id);
      if (!model) return;
      if (type === 'increment') value = -value;
      doAction({
        creatureId: model.root.id,
        $store: this.$store,
        elementId: `${model._id}`,
        task: {
          subtaskFn: 'damageProp',
          targetIds: [model.root.id],
          params: {
            title: getPropertyTitle(model),
            operation: type,
            value,
            targetProp: model,
          },
        },
      }).then(() => ack?.()).catch(error => {
        if (ack) return ack(error);
        snackbar({ text: error.reason || error.message || error.toString() });
      });
    },
    softRemove(_id) {
      softRemoveProperty.call({ _id }, error => {
        if (error) snackbar({ text: error.reason || error.message || error.toString() });
      });
    },
  },
};
</script>

<style lang="css" scoped>
.overview-header {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px 4px 0;
}

.overview-abilities {
  flex: 3 1 560px;
}

.overview-health {
  flex: 1 1 220px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.overview-body {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  gap: 4px;
  padding: 4px;
  align-items: start;
}

.overview-body.actions-only {
  grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 700px) {
  .overview-body {
    grid-template-columns: minmax(0, 1fr);
  }
}

.overview-side,
.overview-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.overview-resources {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 4px;
}

.conditional-note {
  font-size: 12px;
  opacity: 0.75;
  padding: 2px 8px 4px;
}
</style>
