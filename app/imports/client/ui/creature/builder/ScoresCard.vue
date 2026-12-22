<template lang="html">
  <v-card
    outlined
    class="scores-card"
  >
    <div class="score-methods">
      <v-btn
        v-for="option in methods"
        :key="option.id"
        small
        :color="method === option.id ? 'primary' : undefined"
        :outlined="method !== option.id"
        :aria-pressed="String(method === option.id)"
        :disabled="!editable"
        @click="chooseMethod(option.id)"
      >
        {{ option.title }}
      </v-btn>
    </div>
    <form
      v-if="askArray"
      class="score-array"
      @submit.prevent="useArray"
    >
      <v-text-field
        v-model="arrayText"
        dense
        hide-details
        autofocus
        label="Six numbers, e.g. 12 15 13 13 16 8"
      />
      <v-btn
        small
        color="accent"
        type="submit"
      >
        Use these
      </v-btn>
      <v-btn
        small
        text
        @click="roll"
      >
        Roll 4d6, drop lowest
      </v-btn>
    </form>
    <div
      v-if="choice && hasTotal"
      class="score-points"
      :class="{ 'error--text': choice.prop.pointsLeft < 0 }"
    >
      {{ choice.prop.pointsLeft }} of {{ choice.prop.total.value }} points left
    </div>
    <table
      v-if="choice"
      class="score-table"
    >
      <thead>
        <tr><th>Ability</th><th>Base</th><th v-if="hasTotal">Cost</th><th>Bonus</th><th>Total</th><th>Modifier</th></tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.id"
        >
          <th scope="row">
            {{ row.name }}
          </th>
          <td>
            <select
              v-if="isArray"
              :value="row.value"
              :aria-label="`${row.name} base score`"
              :disabled="!editable"
              @change="swap(row, Number($event.target.value))"
            >
              <option
                v-for="number in arrayNumbers"
                :key="number"
                :value="number"
              >
                {{ number }}
              </option>
            </select>
            <span
              v-else
              class="score-stepper"
            >
              <v-btn
                icon
                small
                :aria-label="`Lower ${row.name}`"
                :disabled="!editable || row.value <= min"
                @click="set({ [row.name]: row.value - 1 })"
              ><v-icon>mdi-minus</v-icon></v-btn>
              <strong>{{ row.value }}</strong>
              <v-btn
                icon
                small
                :aria-label="`Raise ${row.name}`"
                :disabled="!editable || row.value >= max || (hasTotal && choice.prop.pointsLeft <= 0)"
                @click="set({ [row.name]: row.value + 1 })"
              ><v-icon>mdi-plus</v-icon></v-btn>
            </span>
          </td>
          <td v-if="hasTotal">
            {{ row.spent }}
          </td>
          <td>{{ row.total === undefined ? '' : signed(row.total - row.value) }}</td>
          <td>{{ row.total }}</td>
          <td><strong v-if="row.total !== undefined">{{ signed(Math.floor(row.total / 2) - 5) }}</strong></td>
        </tr>
      </tbody>
    </table>
    <div
      v-if="error"
      role="alert"
      class="error--text pa-2"
    >
      {{ error }}
    </div>
  </v-card>
</template>

<script lang="js">
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import { SCORE_METHODS, scoreMethod, setScoreMethod, setScores } from '/imports/api/builder/choices';

/** Base ability scores by any method, next to what they add up to. */
// 🧑 "Is there a place that can edit point buy directly just like in D&D Beyond"
export default {
  props: {
    choice: { type: Object, default: undefined },
    creatureId: { type: String, required: true },
    editable: Boolean,
  },
  data: () => ({ methods: SCORE_METHODS, askArray: false, arrayText: '', error: undefined }),
  computed: {
    method() { return this.choice && scoreMethod(this.choice) },
    isArray() { return ['standard', 'array'].includes(this.method) },
    hasTotal() { return typeof this.choice?.prop.total?.value === 'number' },
    min() { return this.choice.prop.min?.value ?? 1 },
    max() { return this.choice.prop.max?.value ?? 30 },
    arrayNumbers() {
      return [...new Set(this.choice.prop.values.map(r => r.value))].sort((a, b) => b - a);
    },
    rows() {
      return this.choice.prop.values.map(row => ({
        id: row._id, name: row.name, value: row.value, spent: row.spent,
        total: this.totals[row.name?.toLowerCase()],
      }));
    },
  },
  meteor: {
    totals() {
      const totals = {};
      CreatureProperties.find({
        'root.id': this.creatureId, type: 'attribute', attributeType: 'ability',
        removed: { $ne: true }, inactive: { $ne: true }, overridden: { $ne: true },
      }).forEach(p => { totals[p.name?.toLowerCase()] = p.total });
      return totals;
    },
  },
  methods: {
    signed: n => (n > 0 ? `+${n}` : `${n}`),
    async attempt(action) {
      this.error = undefined;
      try {
        await action();
        return true;
      } catch (e) {
        this.error = e.reason || e.message || String(e);
      }
    },
    chooseMethod(id) {
      this.askArray = id === 'array';
      if (id !== 'array' && id !== this.method) this.attempt(() => setScoreMethod(this.creatureId, id));
    },
    async useArray() {
      const numbers = (this.arrayText.match(/\d+/g) || []).map(Number);
      if (await this.attempt(() => setScoreMethod(this.creatureId, 'array', numbers))) this.askArray = false;
    },
    roll() {
      const die = () => 1 + Math.floor(Math.random() * 6);
      this.arrayText = Array.from({ length: 6 }, () => {
        const dice = [die(), die(), die(), die()];
        return dice.reduce((a, b) => a + b) - Math.min(...dice);
      }).join(' ');
    },
    set(scores) { this.attempt(() => setScores(this.creatureId, this.choice.id, scores)) },
    swap(row, value) {
      const other = this.rows.find(r => r.id !== row.id && r.value === value);
      if (other) this.set({ [row.name]: value, [other.name]: row.value });
    },
  },
};
</script>

<style lang="css" scoped>
.scores-card { margin-bottom: 8px; padding: 8px; }
.score-methods, .score-array { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
.score-array .v-input { flex: 1 1 200px; }
.score-points { font-weight: 700; margin-bottom: 4px; }
.score-table { border-collapse: collapse; }
.score-table th, .score-table td { padding: 2px 10px 2px 4px; text-align: center; }
.score-table th[scope=row] { text-align: left; }
.score-table thead th { font-size: 11px; opacity: 0.7; }
.score-table select { min-width: 56px; padding: 4px; border: 1px solid rgba(128, 128, 128, 0.6); border-radius: 4px; background: transparent; color: inherit; }
.score-table option { color: #000; background: #fff; }
.score-stepper { display: inline-flex; align-items: center; gap: 4px; }
.score-stepper strong { min-width: 20px; }
@media (max-width: 600px) { .score-table th, .score-table td { padding: 2px 4px 2px 2px; } }
</style>
