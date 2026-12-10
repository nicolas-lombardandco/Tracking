<template>
  <!-- Deltas de l'indicateur sélectionné : 7 j / 30 j / 90 j / 1 an -->
  <div class="border-t border-slate-800 pt-4">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <h4 class="text-sm font-bold text-white flex items-center gap-2">
        <TrendingUp class="w-4 h-4 text-cyan-400" />
        Tendance de l'indicateur sélectionné
      </h4>
      <span class="text-[11px] font-mono text-slate-400">
        Δ = valeur de fin − valeur de début · fenêtres 7 j / 30 j / 90 j / 1 an
      </span>
    </div>

    <div v-if="!trend" class="text-xs text-slate-500 italic">Chargement des tendances…</div>

    <div v-else-if="!selected" class="text-xs text-slate-500 italic">
      Indicateur « {{ metricKey }} » absent du calcul de tendance.
    </div>

    <div v-else class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div
        v-for="w in trend.windows"
        :key="w.key"
        class="rounded-xl border px-3 py-2.5"
        :class="deltaCardClass(selected.values[w.key])"
        :title="trendTooltip(selected.values[w.key], selected)"
      >
        <div class="text-[11px] font-mono uppercase tracking-wide opacity-80">{{ w.label }}</div>
        <div class="text-lg font-bold font-mono tabular-nums leading-tight">
          {{ formatDelta(selected.values[w.key], selected.decimals, selected.unit) }}
        </div>
        <div class="text-[10px] font-mono opacity-70">
          {{ trendRangeLabel(selected.values[w.key]) }}
        </div>
      </div>
    </div>

    <p v-if="selected && hasInProgressExcluded" class="mt-2 text-[11px] font-mono text-amber-400/80">
      ℹ La journée en cours est exclue des bornes des indicateurs de repas (journée non terminée).
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { TrendingUp } from 'lucide-vue-next';
import {
  formatDelta,
  deltaCardClass,
  trendRangeLabel,
  trendTooltip
} from '@/utils/trendFormat.js';

const props = defineProps({
  trend: { type: Object, default: null },
  metricKey: { type: String, required: true }
});

const selected = computed(() => {
  if (!props.trend || !Array.isArray(props.trend.indicators)) return null;
  return props.trend.indicators.find(i => i.key === props.metricKey) || null;
});

const hasInProgressExcluded = computed(() => {
  if (!selected.value) return false;
  return Object.values(selected.value.values).some(v => v && v.in_progress_excluded);
});
</script>
