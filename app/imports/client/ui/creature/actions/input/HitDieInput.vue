<template>
  <div class="hit-die-input d-flex flex-column align-center pa-4">
    <div class="text-h6">
      Spend hit dice
    </div>
    <div class="mb-3">
      {{ health }} of {{ total }} hit points
    </div>
    <v-btn
      v-for="die in dice"
      :key="die._id"
      color="primary"
      class="mb-2"
      :data-id="`roll-hit-die-${die.size}`"
      @click="choose(die._id)"
    >
      Roll {{ die.size }} {{ signed(die.bonus) }} ({{ die.left }} left)
    </v-btn>
    <v-btn
      text
      data-id="finish-rest"
      @click="choose('')"
    >
      Finish rest
    </v-btn>
  </div>
</template>

<script lang="js">
import numberToSignedString from '/imports/api/utility/numberToSignedString';

export default {
  props: {
    health: { type: Number, required: true },
    total: { type: Number, required: true },
    dice: { type: Array, required: true },
  },
  methods: {
    signed: numberToSignedString,
    choose(_id) {
      this.$emit('input', _id);
      this.$emit('continue');
    },
  },
};
</script>
