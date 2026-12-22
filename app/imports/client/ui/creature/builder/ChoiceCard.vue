<template lang="html">
  <v-card
    outlined
    class="choice-card"
    :class="{ 'choice-todo': isPending }"
    :data-id="`choice-${choice.id}`"
  >
    <div class="choice-head">
      <v-icon
        small
        :color="statusIcon.color"
        :aria-label="statusIcon.label"
      >
        {{ statusIcon.icon }}
      </v-icon>
      <strong>{{ choice.name }}</strong>
      <span
        v-if="choice.max !== undefined"
        :class="choice.status === 'over' ? 'error--text' : 'text--secondary'"
      >{{ used }} of {{ choice.max }}</span>
      <v-spacer />
      <v-btn
        v-if="editable"
        small
        :color="isPending ? 'accent' : undefined"
        :outlined="!isPending"
        :aria-expanded="String(open)"
        @click="toggle"
      >
        {{ open ? 'Close' : buttonText }}
      </v-btn>
    </div>
    <div
      v-if="choice.picks.length"
      class="choice-picks"
    >
      <v-chip
        v-for="pick in choice.picks"
        :key="pick.id"
        small
        :close="editable && choice.max !== 1"
        :close-label="`Remove ${pick.name}`"
        @click="$emit('show', pick.id)"
        @click:close="run(() => removePick(creatureId, choice.id, pick.id))"
      >
        {{ pick.name }}<span
          v-if="pick.level !== undefined"
          class="text--secondary ml-1"
        >{{ pick.level ? `level ${pick.level}` : 'cantrip' }}</span>
      </v-chip>
    </div>
    <div
      v-if="error"
      role="alert"
      class="error--text choice-line"
    >
      {{ error }}
    </div>
    <div
      v-if="open"
      class="choice-options"
    >
      <markdown-text
        v-if="choice.description"
        class="text--secondary"
        :markdown="choice.description"
      />
      <v-text-field
        v-if="options && options.length > 8"
        v-model="search"
        dense
        hide-details
        clearable
        autofocus
        prepend-inner-icon="mdi-magnify"
        :label="`Search ${available.length} options`"
      />
      <v-progress-linear
        v-if="!options"
        indeterminate
      />
      <template v-else>
        <template v-for="option in shown">
          <div
            v-if="option.heading"
            :key="option.heading"
            class="option-heading"
          >
            {{ option.heading }}
          </div>
          <div
            v-else
            :key="option.id"
            class="option"
          >
            <button
              type="button"
              class="option-text"
              :aria-expanded="String(expandedId === option.id)"
              @click="expandedId = expandedId === option.id ? undefined : option.id"
            >
              <span>{{ option.name }}</span>
              <span class="text--secondary option-summary">{{ option.blocked || summaryOf(option.node) }}</span>
            </button>
            <v-btn
              small
              text
              color="accent"
              :disabled="!!option.blocked || busy || !editable"
              :aria-label="`Choose ${option.name}`"
              @click="run(() => pickOption(creatureId, choice.id, option.id), choice.left === 1 || choice.max === 1)"
            >
              Choose
            </v-btn>
            <div
              v-if="expandedId === option.id"
              class="option-details"
            >
              <library-node-expansion-content :id="option.id" />
            </div>
          </div>
        </template>
        <div
          v-if="!matching.length"
          class="text--secondary choice-line"
        >
          {{ search ? 'Nothing matches.' : 'No options in the loaded libraries.' }}
        </div>
        <v-btn
          v-if="matching.length > limit"
          small
          text
          @click="limit += 100"
        >
          Show more ({{ matching.length - limit }})
        </v-btn>
        <v-btn
          v-if="unavailableCount"
          small
          text
          @click="showUnavailable = !showUnavailable"
        >
          {{ showUnavailable ? 'Hide' : 'Show' }} {{ unavailableCount }} not available to this character
        </v-btn>
      </template>
    </div>
  </v-card>
</template>

<script lang="js">
import MarkdownText from '/imports/client/ui/components/MarkdownText.vue';
import LibraryNodeExpansionContent from '/imports/client/ui/library/LibraryNodeExpansionContent.vue';
import { isPending, listOptions, pickOption, removePick } from '/imports/api/builder/choices';

const STATUS_ICONS = {
  todo: { icon: 'mdi-alert-circle', color: 'warning', label: 'To choose' },
  over: { icon: 'mdi-close-circle', color: 'error', label: 'Too many' },
  done: { icon: 'mdi-check-circle', color: 'success', label: 'Done' },
  optional: { icon: 'mdi-circle-outline', color: undefined, label: 'Optional' },
};

/** One slot: its picks, and the options its rules allow, in place. */
export default {
  components: { MarkdownText, LibraryNodeExpansionContent },
  props: {
    choice: { type: Object, required: true },
    creatureId: { type: String, required: true },
    editable: Boolean,
    loading: Boolean,
  },
  data: () => ({
    open: false,
    options: undefined,
    search: '',
    limit: 100,
    expandedId: undefined,
    showUnavailable: false,
    busy: false,
    error: undefined,
  }),
  computed: {
    isPending() { return isPending(this.choice) },
    statusIcon() { return STATUS_ICONS[this.choice.status] },
    used() { return this.choice.max - this.choice.left },
    buttonText() {
      if (this.choice.picks.length && this.choice.left !== undefined && this.choice.left <= 0) return 'Change';
      return this.choice.status === 'todo' ? 'Choose' : 'Add';
    },
    available() { return (this.options || []).filter(o => !o.unavailable) },
    unavailableCount() { return (this.options || []).length - this.available.length },
    matching() {
      const words = (this.search || '').toLowerCase().trim();
      const list = this.showUnavailable ? this.options || [] : this.available;
      const found = words ? list.filter(o => o.name.toLowerCase().includes(words)) : list;
      return this.choice.prop.slotType === 'spell'
        ? [...found].sort((a, b) => (a.level || 0) - (b.level || 0)) : found;
    },
    shown() {
      const rows = this.matching.slice(0, this.limit);
      if (this.choice.prop.slotType !== 'spell') return rows;
      const withHeadings = [];
      rows.forEach((option, i) => {
        if (i === 0 || option.level !== rows[i - 1].level) {
          withHeadings.push({ heading: option.level ? `Level ${option.level}` : 'Cantrips' });
        }
        withHeadings.push(option);
      });
      return withHeadings;
    },
    // Everything that decides which options are allowed
    refreshKey() { return [this.open, this.loading, this.choice.left, this.choice.picks.map(p => p.id).join()].join() },
  },
  watch: {
    refreshKey() { this.refresh() },
  },
  methods: {
    removePick,
    pickOption,
    toggle() {
      this.open = !this.open;
      this.error = undefined;
    },
    async refresh() {
      if (!this.open || this.loading) return;
      const key = this.refreshKey;
      const options = await listOptions(this.creatureId, this.choice);
      if (key === this.refreshKey) this.options = options;
    },
    summaryOf(node) {
      const text = node.summary?.text || node.description?.text || '';
      return text.replace(/\{[^}]*\}/g, '…').replace(/<[^>]*>|[*#_|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
    },
    async run(action, closeAfter) {
      this.busy = true;
      this.error = undefined;
      try {
        await action();
        if (closeAfter) this.open = false;
      } catch (e) {
        this.error = e.reason || e.message || String(e);
      }
      this.busy = false;
    },
  },
};
</script>

<style lang="css" scoped>
.choice-card { margin-bottom: 8px; }
.choice-todo { border-left: 3px solid #fb8c00 !important; }
.choice-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 6px 8px; }
.choice-picks { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px 8px 32px; }
.choice-line { padding: 4px 8px; }
.choice-options { max-height: 60vh; overflow-y: auto; border-top: 1px solid rgba(128, 128, 128, 0.3); padding: 8px; }
.option { display: flex; flex-wrap: wrap; align-items: center; border-bottom: 1px solid rgba(128, 128, 128, 0.15); }
.option-text { flex: 1 1 0; min-width: 0; padding: 6px 4px; text-align: left; color: inherit; }
.option-summary { display: block; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.option-details { flex-basis: 100%; padding: 0 4px 8px; }
.option-heading { font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 10px 4px 2px; }
</style>
