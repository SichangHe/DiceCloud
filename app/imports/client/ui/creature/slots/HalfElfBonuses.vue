<template>
  <v-card outlined tabindex="-1" class="pa-3 mb-3 half-elf-bonuses">
    <strong>Half-Elf bonuses · {{ selected.length }}/2</strong>
    <div>+2 Charisma. Choose 2 other abilities. Click a selected bonus to remove it.</div>
    <v-btn
      v-for="name in choices"
      :key="name"
      class="mr-2 mt-2"
      :outlined="!selected.includes(name)"
      :color="selected.includes(name) ? 'primary' : undefined"
      :aria-pressed="String(selected.includes(name))"
      :disabled="!context.editPermission || busy || (!selected.includes(name) && (selected.length >= 2 || !options[name]))"
      @click="toggle(name)"
    >
      {{ name }}
    </v-btn>
    <div v-if="error" role="alert">{{ error }}</div>
  </v-card>
</template>

<script>
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import LibraryNodes from '/imports/api/library/LibraryNodes';
import insert from '/imports/api/creature/creatureProperties/methods/insertPropertyFromLibraryNode';
import remove from '/imports/api/creature/creatureProperties/methods/softRemoveProperty';

// 🧑 "I want a proper builder that you can revisit"
const abilities = ['+1 Strength', '+1 Dexterity', '+1 Constitution', '+1 Intelligence', '+1 Wisdom'];

export default {
  props: { slotId: { type: String, required: true } },
  inject: ['context'],
  data: () => ({ busy: false, error: '' }),
  meteor: {
    $subscribe: {
      slotFillers(){ return [this.slotId]; },
    },
    bonuses(){
      return CreatureProperties.find({ parentId: this.slotId, removed: { $ne: true } });
    },
    options(){
      const filter = this._subs.slotFillers?.data('libraryNodeFilter');
      if (!filter) return {};
      const options = {};
      LibraryNodes.find(EJSON.parse(filter)).forEach(node => {
        if (abilities.includes(node.name)) options[node.name] = node._id;
      });
      return options;
    },
  },
  computed: {
    selected(){ return (this.bonuses || []).map(b => b.name); },
    choices(){ return [...new Set([...abilities, ...this.selected])]; },
  },
  methods: {
    toggle(name){
      const existing = this.bonuses.find(b => b.name === name);
      this.busy = true;
      this.error = '';
      const done = error => {
        this.busy = false;
        if (error) this.error = error.reason || error.message;
      };
      if (existing) return remove.call({ _id: existing._id }, done);
      insert.call({
        nodeIds: [this.options[name]],
        parentRef: { id: this.slotId, collection: 'creatureProperties' },
      }, done);
    },
  },
};
</script>
