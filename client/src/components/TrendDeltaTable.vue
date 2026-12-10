<template>
  <!-- Tableau de tous les indicateurs × 4 fenêtres (7 j / 30 j / 90 j / 1 an) -->
  <div class="glass-panel p-4 sm:p-6 rounded-2xl border border-slate-800 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 class="text-base font-bold text-white flex items-center gap-2">
          <TableProperties class="w-5 h-5 text-cyan-400" />
          Tendances : tous les indicateurs
        </h3>
        <p class="text-xs text-slate-400">
          Delta point-à-point entre le début et la fin de chaque fenêtre (mesures réelles uniquement).
        </p>
      </div>
      <div class="flex items-center gap-3 text-[11px] font-mono text-slate-400">
        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-400" /> favorable</span>
        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-rose-400" /> défavorable</span>
        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-slate-400" /> neutre</span>
      </div>
    </div>

    <div v-if="!trend" class="text-xs text-slate-500 italic">Chargement des tendances…</div>

    <div v-else class="overflow-x-auto">
      <table class="w-full text-xs font-mono border-collapse">
        <thead>
          <tr class="text-slate-400 border-b border-slate-700">
            <th class="text-left py-2 pr-3 font-semibold sticky left-0 bg-slate-950/95 z-10">Indicateur</th>
            <th
              v-for="w in trend.windows"
              :key="w.key"
              class="text-right py-2 px-3 font-semibold whitespace-nowrap"
              :title="`${w.start_date} → ${w.end_date}`"
            >
              {{ w.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="group in trend.groups" :key="group.key">
            <tr class="bg-slate-900/60">
              <td
                :colspan="trend.windows.length + 1"
                class="py-1.5 pl-3 text-[10px] uppercase tracking-wide text-cyan-300/80 font-semibold"
              >
                {{ group.label }}
              </td>
            </tr>
            <tr
              v-for="ind in indicatorsByGroup[group.key]"
              :key="ind.key"
              class="border-b border-slate-800/60 hover:bg-slate-900/40 transition"
            >
              <td class="py-1.5 pr-3 text-slate-300 whitespace-nowrap sticky left-0 bg-slate-950/95 z-10">
                {{ ind.label }}
                <span class="text-slate-600">{{ ind.unit }}</span>
              </td>
              <td
                v-for="w in trend.windows"
                :key="w.key"
                class="py-1.5 px-3 text-right tabular-nums"
                :class="deltaTextClass(ind.values[w.key])"
                :title="trendTooltip(ind.values[w.key], ind)"
              >
                {{ formatDelta(ind.values[w.key], ind.decimals, ind.unit) }}
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { TableProperties } from 'lucide-vue-next';
import {
  formatDelta,
  deltaTextClass,
  trendTooltip
} from '@/utils/trendFormat.js';

const props = defineProps({
  trend: { type: Object, default: null }
});

const indicatorsByGroup = computed(() => {
  const map = {};
  if (!props.trend || !Array.isArray(props.trend.indicators)) return map;
  for (const group of props.trend.groups || []) {
    map[group.key] = props.trend.indicators.filter(i => i.group === group.key);
  }
  return map;
});
</script>
