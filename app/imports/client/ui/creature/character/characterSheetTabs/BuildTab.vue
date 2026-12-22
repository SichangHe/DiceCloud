<template lang="html">
  <div class="build-tab">
    <character-errors :creature-id="creatureId" />
    <nav
      class="build-steps"
      aria-label="Build steps"
    >
      <v-btn
        v-for="item in steps"
        :key="item.id"
        small
        :color="step === item.id ? 'primary' : undefined"
        :outlined="step !== item.id"
        :aria-current="step === item.id ? 'step' : undefined"
        @click="chosenStep = item.id"
      >
        <v-icon
          left
          small
        >
          {{ item.icon }}
        </v-icon>
        {{ item.title }}
        <span
          v-if="item.pending"
          class="step-badge"
          :aria-label="`${item.pending} left to choose`"
        >{{ item.pending }}</span>
        <v-icon
          v-else-if="item.finished"
          right
          small
          aria-label="Done"
        >
          mdi-check
        </v-icon>
      </v-btn>
    </nav>
    <v-alert
      v-if="libraryStatus !== 'ready'"
      dense
      text
      :type="libraryStatus === 'error' ? 'error' : 'info'"
    >
      {{ libraryStatus === 'error'
        ? 'The rules libraries could not be loaded. Check your connection and reload the page.'
        : 'Loading the rules libraries. Options appear once they are here.' }}
    </v-alert>
    <scores-card
      v-if="step === 'abilities'"
      :choice="scores"
      :creature-id="creatureId"
      :editable="editable"
    />
    <section
      v-for="group in groups"
      :key="group.key"
    >
      <h3 v-if="group.source">
        {{ group.source }}
      </h3>
      <template v-for="choice in group.choices">
        <class-card
          v-if="choice.kind === 'class'"
          :key="choice.id"
          :choice="choice"
          :creature-id="creatureId"
          :editable="editable"
        />
        <choice-card
          v-else
          :key="choice.id"
          :choice="choice"
          :creature-id="creatureId"
          :editable="editable"
          :loading="libraryStatus === 'loading'"
          @show="showProperty"
        />
      </template>
    </section>
    <p
      v-if="!groups.length && step !== 'abilities'"
      class="text--secondary"
    >
      {{ emptyText }}
    </p>
    <v-btn
      v-if="nextStep"
      small
      color="accent"
      @click="chosenStep = nextStep.id"
    >
      Next: {{ nextStep.title }}
      <v-icon right>
        mdi-arrow-right
      </v-icon>
    </v-btn>
  </div>
</template>

<script lang="js">
import Creatures from '/imports/api/creature/creatures/Creatures';
import CharacterErrors from '/imports/client/ui/creature/character/errors/CharacterErrors.vue';
import ChoiceCard from '/imports/client/ui/creature/builder/ChoiceCard.vue';
import ClassCard from '/imports/client/ui/creature/builder/ClassCard.vue';
import ScoresCard from '/imports/client/ui/creature/builder/ScoresCard.vue';
import { STEPS, listChoices, isPending } from '/imports/api/builder/choices';
import { libraryStatus } from '/imports/client/static/staticData';
import { assertEditPermission } from '/imports/api/creature/creatures/creaturePermissions';

/** Every choice of the character, by step, at any time. See docs/builder.md. */
// 🧑 "I want a proper builder that you can revisit"
export default {
  components: { CharacterErrors, ChoiceCard, ClassCard, ScoresCard },
  props: {
    creatureId: { type: String, required: true },
  },
  data: () => ({ chosenStep: undefined }),
  meteor: {
    choices() { return listChoices(this.creatureId) },
    libraryStatus() { return libraryStatus.get() },
    editable() {
      try {
        assertEditPermission(Creatures.findOne(this.creatureId), Meteor.userId());
        return true;
      } catch (e) {
        return false;
      }
    },
  },
  computed: {
    steps() {
      return STEPS.map(step => {
        const own = (this.choices || []).filter(c => c.step === step.id);
        const pending = own.filter(isPending).length;
        return { ...step, pending, finished: !pending && own.some(c => c.status === 'done') };
      });
    },
    step() { return this.chosenStep || STEPS[0].id },
    nextStep() { return this.steps[this.steps.findIndex(s => s.id === this.step) + 1] },
    scores() { return (this.choices || []).find(c => c.kind === 'scores') },
    groups() {
      const groups = [];
      (this.choices || []).forEach(choice => {
        if (choice.step !== this.step || choice.kind === 'scores') return;
        // The scores card sets this one
        if (choice.prop.slotTags?.includes('statAssignment')) return;
        const last = groups[groups.length - 1];
        if (last && last.source === choice.source) last.choices.push(choice);
        else groups.push({ key: choice.id, source: choice.source, choices: [choice] });
      });
      return groups;
    },
    emptyText() {
      return this.step === 'spells' ? 'No spells to choose. A spellcasting class adds them here.'
        : 'Nothing to choose here yet.';
    },
  },
  watch: {
    choices: {
      immediate: true,
      // Open at the first unfinished step, then stay where the player is
      handler(choices) {
        if (this.chosenStep || !choices?.length) return;
        this.chosenStep = this.steps.find(s => s.pending)?.id;
      },
    },
  },
  methods: {
    showProperty(_id) {
      this.$store.commit('pushDialogStack', {
        component: 'creature-property-dialog', elementId: _id, data: { _id },
      });
    },
  },
};
</script>

<style lang="css" scoped>
.build-tab { max-width: 1000px; margin: 0 auto; padding: 8px 12px 72px; }
.build-steps { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
@media (max-width: 600px) {
  .build-steps { flex-wrap: nowrap; overflow-x: auto; margin: 0 -12px 10px; padding: 0 12px 4px; }
  .build-steps .v-btn { flex: none; }
}
.build-tab h3 { font-size: 14px; margin: 10px 0 4px; }
.step-badge { min-width: 18px; margin-left: 6px; padding: 0 5px; border-radius: 9px; background: #fb8c00; color: #000; font-size: 11px; line-height: 18px; }
</style>
