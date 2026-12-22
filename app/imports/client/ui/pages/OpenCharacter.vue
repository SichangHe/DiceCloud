<template lang="html">
  <v-container>
    <v-card
      class="pa-4 mx-auto"
      max-width="640"
    >
      <h2 class="text-h6 mb-3">
        Open a character from a link
      </h2>
      <form @submit.prevent="open">
        <v-text-field
          v-model="url"
          outlined
          autofocus
          label="Link to a character file"
          hint="For example a file on GitHub. This browser keeps its own copy."
          persistent-hint
          :error-messages="error ? [error] : []"
        />
        <v-btn
          class="mt-3"
          color="accent"
          type="submit"
          :loading="loading"
          :disabled="!url"
        >
          Open
        </v-btn>
      </form>
    </v-card>
  </v-container>
</template>

<script lang="js">
import { openUrl } from '/imports/client/static/fileTransfer';

/** `/open?url=…` opens a character directly, so a link can be shared. */
export default {
  data() {
    return { url: this.$route.query.url || '', error: undefined, loading: false };
  },
  mounted() {
    if (this.url) this.open();
  },
  methods: {
    async open() {
      this.loading = true;
      this.error = undefined;
      try {
        const [id] = await openUrl(this.url);
        if (id) this.$router.replace(`/character/${id}`);
      } catch (e) {
        console.error(e);
        this.error = e.reason || e.message || String(e);
      }
      this.loading = false;
    },
  },
};
</script>
