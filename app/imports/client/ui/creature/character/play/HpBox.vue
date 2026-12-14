<template lang="html">
  <div
    class="hp-box"
    :data-id="model._id"
    :title="`${model.name}: click to change`"
    @click="$emit('click')"
  >
    <div class="hp-label">
      {{ model.name === 'Hit Points' ? 'HP' : model.name }}
    </div>
    <div class="hp-value">
      {{ model.value }}<span class="hp-total">/{{ model.total }}</span>
    </div>
    <div class="hp-bar">
      <div
        class="hp-fill"
        :style="{ width: `${fraction * 100}%`, background: color }"
      />
    </div>
  </div>
</template>

<script lang="js">
/** A compact health box for the header strip */
export default {
  props: {
    model: { type: Object, required: true },
  },
  computed: {
    fraction() {
      return Math.max(0, Math.min(1, this.model.value / (this.model.total || 1)));
    },
    color() {
      if (this.fraction > 0.5) return '#43a047';
      if (this.fraction > 0.25) return '#f9a825';
      return '#e53935';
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

.hp-fill {
  height: 100%;
}
</style>
