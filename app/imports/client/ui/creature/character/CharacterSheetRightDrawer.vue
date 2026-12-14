<template lang="html">
  <!-- The roll log floats over the sheet instead of taking a column -->
  <transition name="log-slide">
    <v-card
      v-show="drawer"
      class="floating-log"
      elevation="12"
    >
      <div class="floating-log-bar">
        <v-icon
          small
          class="mr-1"
        >
          mdi-message-text-outline
        </v-icon>
        Log
        <v-spacer />
        <v-btn
          icon
          x-small
          title="Hide the log"
          @click="drawer = false"
        >
          <v-icon small>
            mdi-chevron-up
          </v-icon>
        </v-btn>
      </div>
      <character-log
        class="floating-log-content"
        :creature-id="$route.params.id"
      />
    </v-card>
  </transition>
</template>

<script lang="js">
import CharacterLog from '/imports/client/ui/log/CharacterLog.vue';
export default {
  components: {
    CharacterLog,
  },
  computed: {
    drawer: {
      get () {
        return this.$store.state.rightDrawer;
      },
      set (value) {
        this.$store.commit('setRightDrawer', value);
      },
    },
  },
}
</script>

<style lang="css" scoped>
.floating-log {
  position: fixed !important;
  right: 8px;
  top: 92px;
  width: 380px;
  height: calc(100vh - 100px);
  z-index: 5;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 8px !important;
}

.floating-log-bar {
  display: flex;
  align-items: center;
  padding: 2px 4px 2px 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-bottom: 1px solid rgba(128, 128, 128, 0.3);
  flex: none;
}

.floating-log-content {
  flex: 1 1 auto;
  min-height: 0;
}

.log-slide-enter-active,
.log-slide-leave-active {
  transition: transform 0.2s ease, opacity 0.2s ease;
}

.log-slide-enter,
.log-slide-leave-to {
  transform: translateY(-24px);
  opacity: 0;
}
</style>
