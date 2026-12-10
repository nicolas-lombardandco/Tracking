/**
 * Formatage des deltas de tendance (Analytics).
 *
 * Le backend renvoie, pour chaque indicateur et chaque fenêtre :
 *   { start_date, start_value, end_date, end_value, delta, pct, n_days,
 *     verdict: 'good' | 'bad' | 'neutral', in_progress_excluded }
 *
 * `delta` = valeur de fin − valeur de début (point-à-point).
 */

/** Classes Tailwind du texte selon le verdict sémantique. */
export function deltaTextClass(entry) {
  if (!entry || entry.delta === null || entry.delta === undefined) return 'text-slate-600';
  if (entry.verdict === 'good') return 'text-emerald-400';
  if (entry.verdict === 'bad') return 'text-rose-400';
  return 'text-slate-300';
}

/** Classes Tailwind de la carte (fond + bordure + texte). */
export function deltaCardClass(entry) {
  if (!entry || entry.delta === null || entry.delta === undefined) {
    return 'bg-slate-900/50 border-slate-800 text-slate-500';
  }
  if (entry.verdict === 'good') return 'bg-emerald-950/30 border-emerald-500/30 text-emerald-400';
  if (entry.verdict === 'bad') return 'bg-rose-950/30 border-rose-500/30 text-rose-400';
  return 'bg-slate-900/50 border-slate-800 text-slate-300';
}

/**
 * Texte du delta : « +651 kcal », « -1.0 kg », « — » si pas de mesure.
 */
export function formatDelta(entry, decimals = 1, unit = '') {
  if (!entry || entry.delta === null || entry.delta === undefined || Number.isNaN(entry.delta)) {
    return '—';
  }
  const sign = entry.delta > 0 ? '+' : '';
  const value = entry.delta.toFixed(decimals);
  return unit ? `${sign}${value} ${unit}` : `${sign}${value}`;
}

/** Date courte jj/mm. */
export function formatDateShort(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

/**
 * Bornes utilisées pour le delta : « du 04/12 au 10/12 ».
 */
export function trendRangeLabel(entry) {
  if (!entry || !entry.start_date || !entry.end_date) return '—';
  return `${formatDateShort(entry.start_date)} → ${formatDateShort(entry.end_date)}`;
}

/**
 * Infobulle : bornes, valeurs de départ/arrivée, nombre de mesures.
 */
export function trendTooltip(entry, indicator) {
  if (!entry || entry.delta === null || entry.delta === undefined) {
    return 'Aucune mesure sur la fenêtre';
  }
  const unit = indicator?.unit || '';
  const decimals = indicator?.decimals ?? 1;
  const suffix = unit ? ` ${unit}` : '';
  const parts = [
    `Du ${formatDateShort(entry.start_date)} au ${formatDateShort(entry.end_date)}`,
    `${Number(entry.start_value).toFixed(decimals)}${suffix} → ${Number(entry.end_value).toFixed(decimals)}${suffix}`,
    `Δ ${formatDelta(entry, decimals, unit)}`,
    `${entry.n_days} mesure${entry.n_days > 1 ? 's' : ''}`
  ];
  if (entry.pct !== null && entry.pct !== undefined) {
    parts.push(`${entry.pct > 0 ? '+' : ''}${entry.pct} %`);
  }
  if (entry.in_progress_excluded) {
    parts.push('journée en cours exclue des bornes');
  }
  return parts.join(' • ');
}
