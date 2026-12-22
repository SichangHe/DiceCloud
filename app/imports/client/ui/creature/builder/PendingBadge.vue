<template lang="html">
  <span
    v-if="count"
    class="pending-badge"
    :aria-label="`${count} left to choose`"
  >{{ count }}</span>
</template>

<script lang="js">
import { countPending } from '/imports/api/builder/choices';

/** How many choices the character still needs, shown wherever the player is */
export default {
  props: { creatureId: { type: String, required: true } },
  meteor: {
    count() { return countPending(this.creatureId) },
  },
};
</script>

<style lang="css" scoped>
.pending-badge { min-width: 18px; margin-left: 6px; padding: 0 5px; border-radius: 9px; background: #fb8c00; color: #000; font-size: 11px; line-height: 18px; }
</style>
