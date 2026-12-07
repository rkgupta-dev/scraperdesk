<template>
  <!-- Line chart over time buckets. Colours are CSS variables (theme.css --sr-chart-*). -->
  <div ref="wrap" class="trend">
    <div v-if="series.length > 1" class="legend" aria-hidden="true">
      <span v-for="s in series" :key="s.key" class="legend-item">
        <span class="legend-swatch" :style="{ background: s.color }"></span>{{ s.label }}
      </span>
    </div>
    <svg
      v-if="width"
      :width="width"
      :height="height"
      :viewBox="`0 0 ${width} ${height}`"
      class="trend-svg"
      aria-hidden="true"
      @mousemove="hover"
      @mouseleave="active = null"
    >
      <g class="grid">
        <g v-for="t in yTicks" :key="t">
          <line :x1="pad.left" :x2="width - pad.right" :y1="y(t)" :y2="y(t)"></line>
          <text :x="pad.left - 8" :y="y(t)" dy="0.32em" text-anchor="end">{{ t }}</text>
        </g>
      </g>
      <text v-for="i in xLabelIndexes" :key="`x${i}`" class="axis-label" :x="x(i)" :y="height - 6" :text-anchor="anchor(i)">
        {{ label(points[i].date) }}
      </text>
      <line v-if="active !== null" class="cursor" :x1="x(active)" :x2="x(active)" :y1="pad.top" :y2="height - pad.bottom"></line>
      <g v-for="s in series" :key="s.key">
        <path :d="path(s.key)" fill="none" :stroke="s.color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
        <circle v-if="points.length === 1" :cx="x(0)" :cy="y(points[0][s.key])" r="3.5" :fill="s.color"></circle>
        <circle
          v-if="active !== null"
          :cx="x(active)"
          :cy="y(points[active][s.key])"
          r="4"
          :fill="s.color"
          stroke="var(--sr-surface)"
          stroke-width="2"
        ></circle>
      </g>
    </svg>
    <div v-if="active !== null" class="tip" :style="tipStyle">
      <div class="tip-title">{{ rangeLabel(active) }}</div>
      <div v-for="s in series" :key="s.key" class="tip-row">
        <span class="legend-swatch" :style="{ background: s.color }"></span>{{ s.label }}
        <strong class="sr-num">{{ points[active][s.key] }}</strong>
      </div>
    </div>

    <!-- Same data for screen readers -->
    <table class="sr-visually-hidden">
      <caption>{{ caption }}</caption>
      <thead>
        <tr>
          <th scope="col">{{ bucket === "week" ? "Week of" : "Day" }}</th>
          <th v-for="s in series" :key="s.key" scope="col">{{ s.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in points" :key="p.date">
          <th scope="row">{{ label(p.date) }}</th>
          <td v-for="s in series" :key="s.key">{{ p[s.key] }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script>
import moment from "moment";

export default {
  name: "TrendChart",
  props: {
    // [{ date: "YYYY-MM-DD", [series.key]: number }]
    points: { type: Array, required: true },
    // [{ key, label, color }]
    series: { type: Array, required: true },
    bucket: { type: String, default: "day" },
    caption: { type: String, default: "" },
    height: { type: Number, default: 240 },
  },
  data() {
    return { width: 0, active: null, pad: { top: 12, right: 12, bottom: 28, left: 40 } };
  },
  computed: {
    max() {
      const values = this.points.flatMap((p) => this.series.map((s) => p[s.key] || 0));
      return Math.max(0, ...values);
    },
    // 0 and up to 4 more "nice" steps (1, 2, 5 × 10ⁿ).
    yTicks() {
      if (!this.max) return [0, 1];
      const raw = this.max / 4;
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw));
      const ticks = [];
      for (let t = 0; t <= this.max + step - 1 && ticks.length < 6; t += step) ticks.push(t);
      return ticks;
    },
    yMax() {
      return this.yTicks[this.yTicks.length - 1] || 1;
    },
    xLabelIndexes() {
      const n = this.points.length;
      if (!n) return [];
      const room = Math.max(2, Math.floor((this.width - this.pad.left - this.pad.right) / 72));
      const every = Math.max(1, Math.ceil(n / room));
      const out = [];
      for (let i = 0; i < n; i += every) out.push(i);
      // Always label the last point, unless it would collide with the previous label.
      if (out[out.length - 1] !== n - 1) {
        if (n - 1 - out[out.length - 1] < every / 2 && out.length > 1) out.pop();
        out.push(n - 1);
      }
      return out;
    },
    tipStyle() {
      const left = this.x(this.active);
      const flip = left > this.width / 2;
      return flip ? { right: `${this.width - left + 12}px` } : { left: `${left + 12}px` };
    },
  },
  mounted() {
    this.measure();
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(this.$refs.wrap);
    } else {
      window.addEventListener("resize", this.measure);
    }
  },
  beforeDestroy() {
    if (this.observer) this.observer.disconnect();
    else window.removeEventListener("resize", this.measure);
  },
  methods: {
    measure() {
      this.width = this.$refs.wrap ? this.$refs.wrap.clientWidth : 0;
    },
    x(i) {
      const n = this.points.length;
      const inner = this.width - this.pad.left - this.pad.right;
      return this.pad.left + (n > 1 ? (i / (n - 1)) * inner : inner / 2);
    },
    y(v) {
      const inner = this.height - this.pad.top - this.pad.bottom;
      return this.pad.top + inner - ((v || 0) / this.yMax) * inner;
    },
    path(key) {
      return this.points.map((p, i) => `${i ? "L" : "M"}${this.x(i).toFixed(1)},${this.y(p[key]).toFixed(1)}`).join("");
    },
    anchor(i) {
      if (this.points.length === 1) return "middle";
      return i === 0 ? "start" : i === this.points.length - 1 ? "end" : "middle";
    },
    label(date) {
      return moment(date).format("D MMM");
    },
    rangeLabel(i) {
      const d = moment(this.points[i].date);
      if (this.bucket !== "week") return d.format("ddd, D MMM YYYY");
      const next = this.points[i + 1];
      const end = next ? moment(next.date).subtract(1, "day") : d.clone().add(6, "days");
      return `${d.format("D MMM")} – ${end.format("D MMM YYYY")}`;
    },
    hover(e) {
      const n = this.points.length;
      if (!n) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const inner = this.width - this.pad.left - this.pad.right;
      const rel = (e.clientX - rect.left - this.pad.left) / (inner || 1);
      this.active = Math.min(n - 1, Math.max(0, Math.round(rel * (n - 1))));
    },
  },
};
</script>

<style scoped>
.trend {
  position: relative;
  width: 100%;
}
.trend-svg {
  display: block;
  overflow: visible;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-4);
  margin-bottom: var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.legend-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  flex-shrink: 0;
}
.grid line {
  stroke: var(--sr-chart-grid);
  stroke-width: 1;
}
.grid text,
.axis-label {
  font-size: 11px;
  fill: var(--sr-text-muted);
  font-variant-numeric: tabular-nums;
}
.cursor {
  stroke: var(--sr-border-strong);
  stroke-dasharray: 3 3;
}
.tip {
  position: absolute;
  top: 36px;
  z-index: 2;
  min-width: 160px;
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-sm);
  box-shadow: var(--sr-shadow-md);
  pointer-events: none;
}
.tip-title {
  margin-bottom: var(--sr-space-1);
  font-weight: var(--sr-weight-semibold);
}
.tip-row {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  color: var(--sr-text-secondary);
}
.tip-row strong {
  margin-left: auto;
  color: var(--sr-text);
}
</style>
