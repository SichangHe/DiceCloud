<template
  lang="html"
  functional
>
  <div
    class="column-layout"
    :class="wideColumns ? 'wide-columns' : ''"
  >
    <slot />
  </div>
</template>

<script lang="js">
export default {
  props: {
    wideColumns: Boolean,
  },
};
</script>

<style lang="css">
.column-layout {
  column-count: 12;
  column-fill: balance;
  column-gap: 4px;
  column-width: 220px;
  padding: 4px;
}

.column-layout.wide-columns {
  column-width: 300px;
}

.column-layout>*,
.column-layout>span>div {
  break-inside: avoid;
  page-break-inside: avoid;
  margin-bottom: 4px;
  width: 100%;
}
</style>
