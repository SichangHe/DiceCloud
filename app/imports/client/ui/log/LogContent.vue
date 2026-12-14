<template lang="html">
  <div class="log-content">
    <div
      v-for="(content, index) in filteredModel"
      :key="index"
      class="content-line"
    >
      <h4
        class="content-name"
        style="min-height: 12px;"
      >
        {{ content.name }}
      </h4>
      <template v-if="content.value">
        <markdown-text
          v-if="split(content.value).rest"
          class="content-value"
          :markdown="split(content.value).rest"
        />
        <div
          v-if="split(content.value).total !== undefined"
          class="content-total"
        >
          <span class="total-number">{{ split(content.value).total }}</span>
          <span
            v-if="split(content.value).suffix"
            class="total-suffix"
          >{{ split(content.value).suffix }}</span>
        </div>
        <markdown-text
          v-if="split(content.value).total === undefined && !split(content.value).rest"
          class="content-value"
          :markdown="content.value"
        />
      </template>
      <div
        v-else
        style="min-height: 12px;"
      />
    </div>
  </div>
</template>

<script lang="js">
import MarkdownText from '/imports/client/ui/components/MarkdownText.vue';

export default {
  components: {
    MarkdownText,
  },
  props: {
    model: {
      type: Array,
      default: () => [],
    },
    showSilenced: {
      type: Boolean,
      default: false,
    },
  },
  methods: {
    // Pull the final number out of a result, e.g. "1d20 [12] + 5\n**17**"
    // or "7 psychic damage", so it can be shown big
    split(value) {
      const lines = String(value).trim().split('\n');
      const last = lines[lines.length - 1].trim();
      const match = /^\**(-?\d+)\**((?:\s+[a-z][a-z ]*)?)$/i.exec(last);
      if (!match) return { rest: undefined, total: undefined };
      return {
        rest: lines.slice(0, -1).join('\n').trim() || undefined,
        total: match[1],
        suffix: match[2].trim(),
      };
    },
  },
  computed: {
    filteredModel() {
      return this.model.filter(content => !content.silenced || this.showSilenced);
    }
  }
}
</script>

<style lang="css" scoped>
.content-line {
  min-height: 24px;
  margin-top: 8px;
  margin-bottom: 2px;
}
.content-total {
  display: flex;
  align-items: baseline;
  gap: 6px;
  line-height: 1.1;
}
.total-number {
  font-size: 28px;
  font-weight: 800;
  animation: total-pop 0.35s ease-out;
}
.total-suffix {
  font-size: 14px;
  font-weight: 500;
  opacity: 0.85;
}
@keyframes total-pop {
  0% { transform: scale(0.4) rotate(-20deg); opacity: 0; }
  70% { transform: scale(1.15) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); }
}
.content-line .details {
  display: inline-block;
}
</style>

<style lang="css">
  .log-content .content-value > p:last-of-type{
    margin-bottom: 0;
  }
</style>
