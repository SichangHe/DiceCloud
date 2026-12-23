<template lang="html">
  <!-- Never in the way: clicks go through it -->
  <div
    v-show="dice.length"
    class="dice-tray"
    :class="{ leaving }"
    :data-dice="dice.map(d => `d${d.size}:${d.value}`).join(' ')"
    :data-landed="String(landed)"
    aria-hidden="true"
  >
    <canvas ref="canvas" />
    <div
      class="dice-result"
      :class="{ landed }"
    >
      <span
        v-for="(line, i) in lines"
        :key="i"
      >{{ line.name }} <strong>{{ line.total }}</strong> {{ line.suffix }}</span>
      <span v-if="nHidden">and {{ nHidden }} more dice</span>
    </div>
  </div>
</template>

<script lang="js">
import { drawDie, makeDie } from '/imports/client/ui/dice/polyhedra';

const ROLL_MS = 1100;
const STAY_MS = 1800;
const LEAVE_MS = 300;
const MAX_DICE = 24;

/** Throws the dice of a finished roll across the screen; they land on what was rolled. */
// 🧑 "I also want the interface to have dice rolling animations."
export default {
  data: () => ({ dice: [], lines: [], nHidden: 0, landed: false, leaving: false }),
  beforeDestroy() { this.stop() },
  methods: {
    /** @param dice `[{ size, value, dropped }]` @param lines `[{ name, total, suffix }]` */
    throwDice(dice, lines) {
      this.stop();
      this.dice = dice.slice(0, MAX_DICE).map(die => Object.freeze(makeDie(die)));
      this.nHidden = dice.length - this.dice.length;
      this.lines = lines;
      this.landed = false;
      this.leaving = false;
      this.$emit('rolling', true);
      this.$nextTick(() => {
        this.layOut();
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const start = performance.now() - (still ? ROLL_MS : 0);
        const frame = now => {
          const progress = Math.max(0, Math.min(1, (now - start) / ROLL_MS));
          this.draw(progress);
          if (progress < 1) this.frame = requestAnimationFrame(frame);
          else this.land();
        };
        this.frame = requestAnimationFrame(frame);
      });
    },
    land() {
      this.landed = true;
      this.$emit('rolling', false);
      this.timer = setTimeout(() => {
        this.leaving = true;
        this.timer = setTimeout(() => { this.dice = [] }, LEAVE_MS);
      }, STAY_MS);
    },
    stop() {
      cancelAnimationFrame(this.frame);
      clearTimeout(this.timer);
    },
    layOut() {
      const width = document.documentElement.clientWidth;
      const n = this.dice.length;
      const perRow = Math.min(n, n <= 5 ? 5 : 8);
      this.radius = Math.min(64, Math.min(width, 640) / perRow / 2.3);
      this.perRow = perRow;
      const nRows = Math.ceil(n / perRow);
      const height = this.radius * (2.2 * nRows + 1.6);
      const { canvas } = this.$refs;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      this.size = { width, height, ratio };
    },
    draw(progress) {
      const { width, height, ratio } = this.size;
      const context = this.$refs.canvas.getContext('2d');
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      this.dice.forEach((die, i) => {
        const row = Math.floor(i / this.perRow);
        const inRow = Math.min(this.perRow, this.dice.length - row * this.perRow);
        const x = width / 2 + (i % this.perRow - (inRow - 1) / 2) * this.radius * 2.25;
        drawDie(context, die, x, this.radius * (2.6 + 2.2 * row), this.radius, progress);
      });
    },
  },
};
</script>

<style lang="css" scoped>
.dice-tray { position: fixed; left: 0; right: 0; top: 42%; z-index: 210; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; pointer-events: none; transition: opacity 0.3s; }
.dice-tray canvas { filter: drop-shadow(0 8px 8px rgba(0, 0, 0, 0.45)); }
.dice-tray.leaving { opacity: 0; }
.dice-result { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 16px; max-width: 90vw; padding: 4px 14px; border-radius: 10px; background: rgba(20, 20, 28, 0.88); color: #fff; font-size: 14px; visibility: hidden; }
.dice-result.landed { visibility: visible; animation: land 0.25s ease-out; }
.dice-result strong { font-size: 26px; line-height: 1.1; }
@keyframes land { 0% { transform: scale(0.6); opacity: 0; } 100% { transform: none; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .dice-result.landed { animation: none; } }
</style>
