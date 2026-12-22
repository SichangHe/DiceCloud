<template lang="html">
  <v-card
    outlined
    class="class-card"
  >
    <strong>{{ choice.name }}</strong>
    <label>
      Level
      <select
        :value="choice.level"
        :disabled="!editable || busy"
        @change="setLevel(Number($event.target.value))"
      >
        <option
          v-if="!choice.level"
          :value="0"
        >-</option>
        <option
          v-for="level in 20"
          :key="level"
          :value="level"
        >{{ level }}</option>
      </select>
    </label>
    <v-btn
      small
      color="accent"
      :disabled="!editable || busy || choice.level >= 20"
      data-id="level-up-btn"
      @click="setLevel(choice.level + 1)"
    >
      <v-icon left>
        mdi-arrow-up-bold
      </v-icon>
      Level up
    </v-btn>
    <span
      v-if="message"
      role="status"
      :class="{ 'error--text': failed }"
    >{{ message }}</span>
  </v-card>
</template>

<script lang="js">
import { setClassLevel, listChoices } from '/imports/api/builder/choices';

/** A class and its level. Lowering it takes back what the higher levels gave. */
export default {
  props: {
    choice: { type: Object, required: true },
    creatureId: { type: String, required: true },
    editable: Boolean,
  },
  data: () => ({ message: undefined, failed: false, busy: false }),
  methods: {
    async setLevel(level) {
      if (level < this.choice.level
        && !window.confirm(`Go down to level ${level}? This removes the choices made at higher levels.`)) {
        this.$forceUpdate();
        return;
      }
      this.busy = true;
      this.failed = false;
      this.message = undefined;
      const before = new Set(listChoices(this.creatureId).map(c => c.id));
      try {
        await setClassLevel(this.creatureId, this.choice.id, level);
        const added = listChoices(this.creatureId).filter(c => !before.has(c.id)).map(c => c.name);
        this.message = added.length ? `New: ${added.join(', ')}` : `Now level ${level}`;
      } catch (e) {
        this.failed = true;
        this.message = e.reason || e.message || String(e);
      }
      this.busy = false;
    },
  },
};
</script>

<style lang="css" scoped>
.class-card { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px; margin-bottom: 8px; }
.class-card select { padding: 4px; border: 1px solid rgba(128, 128, 128, 0.6); border-radius: 4px; background: transparent; color: inherit; }
.class-card option { color: #000; background: #fff; }
</style>
