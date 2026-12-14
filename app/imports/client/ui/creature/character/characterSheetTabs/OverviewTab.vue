<template lang="html">
  <div class="overview-tab">
    <div class="overview-header">
      <ability-strip
        class="overview-abilities"
        :abilities="abilities"
        :stats="headlineStats"
        @click-property="clickProperty"
      >
        <div
          v-for="healthBar in healthBars"
          :key="healthBar._id"
          class="overview-health"
          :data-id="healthBar._id"
          :title="`${healthBar.name}: click to change`"
          @click="clickProperty({_id: healthBar._id})"
        >
          <div class="hp-label">
            {{ healthBar.name === 'Hit Points' ? 'HP' : healthBar.name }}
          </div>
          <div class="hp-value">
            {{ healthBar.value }}<span class="hp-total">/{{ healthBar.total }}</span>
          </div>
          <div class="hp-bar">
            <div
              class="hp-fill"
              :style="{ width: `${Math.max(0, Math.min(100, 100 * healthBar.value / (healthBar.total || 1)))}%`, background: hpColor(healthBar) }"
            />
          </div>
        </div>
      </ability-strip>
    </div>
    <div
      class="overview-body"
      :class="{ 'defense-only': mode === 'defense', 'actions-only': mode === 'actions' }"
    >
      <div
        v-if="mode !== 'actions'"
        class="overview-side"
      >
        <v-card v-if="resources.length">
          <div class="mini-title">
            Resources
          </div>
          <div
            v-for="resource in resources"
            :key="resource._id"
            class="resource-row"
            :data-id="resource._id"
            @click="clickProperty({_id: resource._id})"
          >
            <span class="resource-name">{{ resource.name }}</span>
            <button
              class="resource-step"
              :disabled="!context.editPermission || resource.value <= 0"
              title="Spend one"
              @click.stop="incrementChange(resource._id, { type: 'increment', value: -1 })"
            >
              <v-icon small>
                mdi-minus
              </v-icon>
            </button>
            <span class="resource-value">{{ resource.value }}<span class="resource-total">/{{ resource.total }}</span></span>
            <button
              class="resource-step"
              :disabled="!context.editPermission || resource.value >= resource.total"
              title="Regain one"
              @click.stop="incrementChange(resource._id, { type: 'increment', value: 1 })"
            >
              <v-icon small>
                mdi-plus
              </v-icon>
            </button>
          </div>
        </v-card>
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
        <damage-multiplier-card
          v-if="multipliers.length"
          :multipliers="multipliers"
          @click-multiplier="clickProperty"
        />
        <v-card v-if="buffs.length">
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
        <v-card>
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
      </div>
      <div class="overview-main">
        <v-card
          v-if="mode === 'actions' && resources.length"
          class="fight-resources"
        >
          <div
            v-for="resource in resources"
            :key="resource._id"
            class="resource-row"
            :data-id="resource._id"
            @click="clickProperty({_id: resource._id})"
          >
            <span class="resource-name">{{ resource.name }}</span>
            <button
              class="resource-step"
              :disabled="!context.editPermission || resource.value <= 0"
              title="Spend one"
              @click.stop="incrementChange(resource._id, { type: 'increment', value: -1 })"
            >
              <v-icon small>
                mdi-minus
              </v-icon>
            </button>
            <span class="resource-value">{{ resource.value }}<span class="resource-total">/{{ resource.total }}</span></span>
            <button
              class="resource-step"
              :disabled="!context.editPermission || resource.value >= resource.total"
              title="Regain one"
              @click.stop="incrementChange(resource._id, { type: 'increment', value: 1 })"
            >
              <v-icon small>
                mdi-plus
              </v-icon>
            </button>
          </div>
        </v-card>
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
import SkillListTile from '/imports/client/ui/properties/components/skills/SkillListTile.vue';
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
  inject: {
    context: { default: {} },
  },
  components: {
    AbilityStrip,
    SkillListTile,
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
      return this.attributes.filter(a => a.attributeType === 'resource' || a.attributeType === 'hitDice');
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
    hpColor(bar) {
      const fraction = bar.value / (bar.total || 1);
      if (fraction > 0.5) return '#43a047';
      if (fraction > 0.25) return '#f9a825';
      return '#e53935';
    },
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
  padding: 2px 2px 0;
}

.overview-abilities {
  flex: 1 1 auto;
}

.overview-health {
  flex: 0 0 110px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  border-radius: 4px;
  padding: 1px 6px 3px;
  text-align: center;
  cursor: pointer;
  line-height: 1.1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.hp-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.hp-value {
  font-size: 17px;
  font-weight: 600;
}

.hp-total {
  font-size: 12px;
  font-weight: 400;
  opacity: 0.7;
}

.hp-bar {
  height: 4px;
  border-radius: 2px;
  background: rgba(128, 128, 128, 0.25);
  overflow: hidden;
}

.hp-fill {
  height: 100%;
}

.theme--light .overview-health {
  background: #fff;
}

.overview-body {
  display: grid;
  grid-template-columns: minmax(230px, 270px) minmax(0, 1fr);
  gap: 4px;
  padding: 2px;
  align-items: start;
}

.overview-body.actions-only {
  grid-template-columns: minmax(0, 1fr);
}

.overview-tab {
  container-type: inline-size;
}

@container (max-width: 640px) {
  .overview-body {
    grid-template-columns: minmax(0, 1fr);
  }
}

.overview-side,
.overview-main,
.overview-right {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.fight-resources {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
}

.fight-resources .resource-row {
  border-top: none;
  border-right: 1px solid rgba(128, 128, 128, 0.2);
}

.mini-title {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 4px 8px 2px;
  opacity: 0.8;
}

.resource-row {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 1px 4px 1px 8px;
  border-top: 1px solid rgba(128, 128, 128, 0.2);
  cursor: pointer;
  font-size: 13px;
}

.resource-row:hover {
  background: rgba(128, 128, 128, 0.08);
}

.resource-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.resource-value {
  min-width: 36px;
  text-align: center;
  font-weight: 700;
  font-size: 15px;
}

.resource-total {
  font-weight: 400;
  font-size: 12px;
  opacity: 0.7;
}

.resource-step {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.resource-step:hover:not(:disabled) {
  background: rgba(128, 128, 128, 0.2);
}

.resource-step:disabled {
  opacity: 0.3;
}

.conditional-note {
  font-size: 12px;
  opacity: 0.75;
  padding: 2px 8px 4px;
}
</style>
