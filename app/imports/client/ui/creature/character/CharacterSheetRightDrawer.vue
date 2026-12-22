<template lang="html">
  <!-- The roll log is a draggable bubble that shows the latest result, and
  expands into the full log -->
  <v-card
    v-show="drawer || !building"
    class="log-bubble"
    :class="{ expanded: drawer }"
    :style="{ left: `${pos.x}px`, top: `${pos.y}px` }"
    elevation="12"
  >
    <div
      class="log-bubble-bar"
      title="Drag to move, double click to expand or shrink"
      @mousedown="startDrag"
      @dblclick="drawer = !drawer"
    >
      <v-icon
        small
        class="mr-1"
      >
        mdi-dice-multiple
      </v-icon>
      Log
      <v-spacer />
      <v-btn
        icon
        x-small
        :title="drawer ? 'Shrink the log' : 'Show the whole log'"
        @mousedown.stop
        @click="drawer = !drawer"
      >
        <v-icon small>
          {{ drawer ? 'mdi-arrow-collapse' : 'mdi-arrow-expand' }}
        </v-icon>
      </v-btn>
    </div>
    <character-log
      v-if="drawer"
      class="log-bubble-content"
      :creature-id="$route.params.id"
    />
    <div
      v-else
      :key="latest && latest._id"
      class="log-latest"
      :class="{ flash: !!latest }"
      @click="drawer = true"
    >
      <template v-if="latest">
        <div class="latest-title">
          {{ latest.title }}
        </div>
        <div
          v-for="(line, i) in latest.lines"
          :key="i"
          class="latest-line"
        >
          <span class="latest-name">{{ line.name }}</span>
          <span class="latest-total">{{ line.total }}</span>
          <span
            v-if="line.suffix"
            class="latest-suffix"
          >{{ line.suffix }}</span>
        </div>
      </template>
      <div
        v-else
        class="latest-empty"
      >
        Rolls show up here
      </div>
    </div>
  </v-card>
</template>

<script lang="js">
import CharacterLog from '/imports/client/ui/log/CharacterLog.vue';
import CreatureLogs from '/imports/api/creature/log/CreatureLogs';

const POS_KEY = 'dicecloud-log-bubble';

// The final number of a log line, e.g. "1d20 [12] + 5\n**17**" or "7 psychic damage"
function total(value) {
  const lines = String(value || '').trim().split('\n');
  const match = /^\**(-?\d+)\**((?:\s+[a-z][a-z ]*)?)$/i.exec(lines[lines.length - 1].trim());
  return match && { total: match[1], suffix: match[2].trim() };
}

export default {
  components: {
    CharacterLog,
  },
  data() {
    let pos;
    try {
      pos = JSON.parse(localStorage.getItem(POS_KEY));
    } catch (e) { /* storage unavailable */ }
    return { pos: pos || { x: window.innerWidth - 280, y: window.innerHeight - 140 } };
  },
  computed: {
    // Nothing rolls while building, so keep out of the way
    building() {
      return this.$store.getters.tabNameById(this.$route.params.id) === 'build';
    },
    drawer: {
      get () {
        return this.$store.state.rightDrawer;
      },
      set (value) {
        this.$store.commit('setRightDrawer', value);
      },
    },
  },
  meteor: {
    latest() {
      const log = CreatureLogs.findOne({ creatureId: this.$route.params.id }, { sort: { date: -1 } });
      if (!log) return;
      const content = (log.content || []).filter(c => !c.silenced);
      const lines = content
        .map(c => ({ name: c.name, ...total(c.value) }))
        .filter(l => l.total !== undefined)
        .slice(-3);
      // The spell or action, rather than how it was cast
      const title = content.find(c => c.name && !/^(Casting|Ritual casting)\b/.test(c.name))?.name
        || content.find(c => c.name)?.name || 'Log';
      return { _id: log._id, title, lines };
    },
  },
  watch: {
    // Expanding makes it bigger, keep it all on screen
    drawer() {
      this.$nextTick(() => this.clamp());
    },
  },
  mounted() {
    this.clamp();
    this.onResize = () => this.clamp();
    window.addEventListener('resize', this.onResize);
  },
  beforeDestroy() {
    window.removeEventListener('resize', this.onResize);
  },
  methods: {
    clamp() {
      const rect = this.$el?.getBoundingClientRect?.();
      const width = rect?.width || (this.drawer ? 380 : 260);
      const height = rect?.height || 60;
      this.pos = {
        x: Math.max(0, Math.min(window.innerWidth - width, this.pos.x)),
        y: Math.max(0, Math.min(window.innerHeight - height, this.pos.y)),
      };
    },
    startDrag(event) {
      const start = { x: event.clientX - this.pos.x, y: event.clientY - this.pos.y };
      const move = e => {
        this.pos = { x: e.clientX - start.x, y: e.clientY - start.y };
        this.clamp();
      };
      const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        document.body.style.userSelect = '';
        try {
          localStorage.setItem(POS_KEY, JSON.stringify(this.pos));
        } catch (e) { /* storage unavailable */ }
      };
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    },
  },
}
</script>

<style lang="css" scoped>
.log-bubble {
  position: fixed !important;
  width: 260px;
  z-index: 9;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px !important;
}

.log-bubble.expanded {
  width: 380px;
  height: min(640px, calc(100vh - 100px));
}

.log-bubble-bar {
  display: flex;
  align-items: center;
  padding: 2px 4px 2px 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-bottom: 1px solid rgba(128, 128, 128, 0.3);
  cursor: move;
  flex: none;
}

.log-bubble-content {
  flex: 1 1 auto;
  min-height: 0;
}

/* A slim roll input */
.log-bubble-content ::v-deep .v-card:last-child {
  box-shadow: none !important;
  border-top: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 0 !important;
}
.log-bubble-content ::v-deep .v-text-field {
  margin: 0 !important;
  padding: 4px 8px 2px !important;
  font-size: 13px;
}
.log-bubble-content ::v-deep .v-text-field .v-input__slot {
  min-height: 28px;
}
.log-bubble-content ::v-deep .v-text-field .v-messages {
  font-size: 11px;
  min-height: 0;
}
.log-bubble-content ::v-deep .card-raised-background {
  padding: 6px !important;
}

.log-latest {
  padding: 4px 10px 6px;
  cursor: pointer;
}

.log-latest.flash {
  animation: flash 0.6s ease-out;
}

@keyframes flash {
  0% { background: rgba(103, 58, 183, 0.35); }
  100% { background: transparent; }
}

.latest-title {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.latest-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.latest-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  opacity: 0.75;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.latest-total {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.1;
}

.latest-suffix {
  font-size: 12px;
}

.latest-empty {
  font-size: 12px;
  opacity: 0.6;
}
</style>
