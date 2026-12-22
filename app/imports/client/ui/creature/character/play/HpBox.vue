<template lang="html">
  <v-menu
    v-model="open"
    offset-y
    :close-on-content-click="false"
  >
    <template #activator="{ on, attrs }">
      <button
        type="button"
        class="hp-box"
        :data-id="model._id"
        :title="`${model.name}: damage or heal`"
        v-bind="attrs"
        v-on="on"
      >
        <span class="hp-label">{{ model.name === 'Hit Points' ? 'HP' : model.name }}</span>
        <span class="hp-value">{{ model.value }}<span class="hp-total">/{{ model.total }}</span></span>
        <span class="hp-bar">
          <span
            class="hp-fill"
            :style="{ width: `${fraction * 100}%`, background: color }"
          />
        </span>
      </button>
    </template>
    <v-card class="hp-menu">
      <form @submit.prevent="change(-1)">
        <v-text-field
          v-if="open"
          v-model.number="amount"
          type="number"
          min="1"
          autofocus
          outlined
          dense
          hide-details
          label="How much?"
          :disabled="!editable"
        />
        <v-btn
          type="submit"
          color="error"
          :disabled="!valid"
        >
          Damage
        </v-btn>
        <v-btn
          color="success"
          :disabled="!valid"
          @click="change(1)"
        >
          Heal
        </v-btn>
      </form>
      <v-btn
        text
        small
        @click="open = false; $emit('click')"
      >
        Details
      </v-btn>
    </v-card>
  </v-menu>
</template>

<script lang="js">
/** A compact health box; clicking it takes damage or heals */
export default {
  props: {
    model: { type: Object, required: true },
    editable: Boolean,
  },
  data: () => ({ open: false, amount: undefined }),
  computed: {
    valid() {
      return this.editable && Number.isInteger(this.amount) && this.amount > 0;
    },
    fraction() {
      return Math.max(0, Math.min(1, this.model.value / (this.model.total || 1)));
    },
    color() {
      if (this.fraction > 0.5) return '#43a047';
      if (this.fraction > 0.25) return '#f9a825';
      return '#e53935';
    },
  },
  methods: {
    change(sign) {
      if (!this.valid) return;
      this.$emit('change', { type: 'increment', value: sign * this.amount });
      this.amount = undefined;
      this.open = false;
    },
  },
};
</script>

<style lang="css" scoped>
.hp-box {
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

.theme--light .hp-box {
  background: #fff;
}

.theme--dark .hp-box {
  background: #1e1e1e;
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

.hp-menu {
  padding: 8px;
}

.hp-menu form {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
}

.hp-fill {
  display: block;
  height: 100%;
}
</style>
