<template>
  <dialog-base>
    <v-toolbar-title slot="toolbar">
      New character
    </v-toolbar-title>
    <v-text-field
      v-model="name"
      outlined
      autofocus
      label="Name"
      :error-messages="name.trim() ? [] : ['A character needs a name']"
      @keydown.enter="submit"
    />
    <v-radio-group
      v-model="rulesetId"
      label="Which rules does your table use?"
    >
      <v-radio
        v-for="ruleset in rulesets"
        :key="ruleset.id"
        :label="ruleset.title"
        :value="ruleset.id"
      />
    </v-radio-group>
    <div
      v-if="error"
      role="alert"
      class="error--text"
    >
      {{ error }}
    </div>
    <template slot="actions">
      <v-btn
        text
        @click="$emit('pop')"
      >
        Cancel
      </v-btn>
      <v-spacer />
      <v-btn
        color="accent"
        :loading="loading"
        :disabled="!name.trim()"
        @click="submit"
      >
        Create
      </v-btn>
    </template>
  </dialog-base>
</template>

<script lang="js">
import DialogBase from '/imports/client/ui/dialogStack/DialogBase.vue';
import createCharacter from '/imports/api/builder/createCharacter';
import { RULESETS } from '/imports/api/builder/rulesets';
import { loadCollections } from '/imports/client/static/staticData';

/** Two questions, then the Build tab asks the rest. */
export default {
  components: { DialogBase },
  data: () => ({
    name: '', rulesetId: RULESETS[0].id, rulesets: RULESETS, loading: false, error: undefined,
  }),
  methods: {
    async submit() {
      if (!this.name.trim() || this.loading) return;
      this.loading = true;
      this.error = undefined;
      try {
        const { collectionId } = RULESETS.find(r => r.id === this.rulesetId);
        await loadCollections([collectionId]);
        const id = await createCharacter({ name: this.name.trim(), rulesetId: this.rulesetId });
        this.$store.commit('setTabForCharacterSheet', { id, tab: 'build' });
        const open = () => this.$router.push({ name: 'characterSheet', params: { id } });
        // Closing a dialog goes back in the browser's history, move on after that
        if (history.state?.openDialogs) window.addEventListener('popstate', () => setTimeout(open), { once: true });
        else open();
        this.$emit('pop', id);
      } catch (e) {
        this.error = e.reason || e.message || String(e);
      }
      this.loading = false;
    },
  },
};
</script>
