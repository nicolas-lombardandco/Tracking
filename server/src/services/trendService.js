import { getDailyDashboard } from './dashboardAggregator.js';

/**
 * Tendances : deltas point-à-point entre le début et la fin d'une fenêtre.
 *
 * Principe (demandé par l'utilisateur) :
 *   delta = valeur_fin − valeur_début
 * où les deux bornes sont les PREMIER et DERNIER jours de la fenêtre qui
 * portent une MESURE RÉELLE de l'indicateur.
 *
 * Pourquoi ne pas valoriser une journée sans mesure à 0 pour les bornes :
 *   - sur la fenêtre 1 an, le premier jour est antérieur au début du
 *     suivi : un delta « 0 → 1 900 kcal » ne décrit aucune tendance ;
 *   - sur la biométrie, 0 kg n'est pas une mesure (le poids hérité du
 *     dashboard n'est pas une nouvelle mesure).
 *
 * Une journée porte une mesure si :
 *   - scan  : impédancemétrie réelle du jour (scan.has_scan)
 *   - meal  : au moins une ligne meal_log (repas ou hydratation) ; une
 *             journée « eau seule » vaut bien 0 kcal (convention /dashboard)
 *   - sport : au moins une séance de sport
 *
 * Journée en cours : pour les indicateurs de REPAS, la journée du jour
 * n'est pas terminée (le dîner n'est pas encore loggué) : l'inclure
 * produirait un delta artifactuel. Elle est donc écartée des bornes et
 * signalée via `in_progress_excluded`. Les scans (mesure ponctuelle) et
 * les séances de sport (événement terminé) sont conservés tels quels.
 */

/** Fenêtres affichées : 7 j / 30 j / 90 j / 1 an. */
export const TREND_WINDOWS = [
  { key: '7d', label: '7 j', days: 7 },
  { key: '30d', label: '30 j', days: 30 },
  { key: '90d', label: '90 j', days: 90 },
  { key: '365d', label: '1 an', days: 365 }
];

export const TREND_GROUPS = [
  { key: 'biometrie', label: 'Impédancemétrie Biométrique (Scans)' },
  { key: 'calorie', label: 'Apport Calorique & Dépense' },
  { key: 'macro', label: 'Macronutriments' },
  { key: 'micro', label: 'Micronutriments & Minéraux' }
];

/**
 * Catalogue des indicateurs de tendance.
 * family    : source de présence d'une mesure sur la journée
 *              'scan' (impédancemétrie), 'meal' (repas), 'sport' (séance)
 * source    : emplacement de la valeur dans la ligne dashboard
 *              'row' | 'micro' | 'scan'
 * direction : 'up_good' | 'down_good' | 'neutral' → verdict sémantique
 */
export const TREND_INDICATORS = [
  // --- Impédancemétrie ---
  { key: 'weight_kg', label: 'Poids', unit: 'kg', decimals: 1, group: 'biometrie', family: 'scan', source: 'scan', direction: 'down_good' },
  { key: 'muscle_mass_kg', label: 'Masse Musculaire', unit: 'kg', decimals: 1, group: 'biometrie', family: 'scan', source: 'scan', direction: 'up_good' },
  { key: 'fat_mass_kg', label: 'Masse Grasse', unit: 'kg', decimals: 1, group: 'biometrie', family: 'scan', source: 'scan', direction: 'down_good' },
  { key: 'visceral_fat_rating', label: 'Indice Visceral', unit: 'pts', decimals: 1, group: 'biometrie', family: 'scan', source: 'scan', direction: 'down_good' },

  // --- Apport calorique & dépense ---
  { key: 'kcal_in', label: 'Calories Consommées', unit: 'kcal', decimals: 0, group: 'calorie', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'kcal_sport', label: 'Dépense Sportive', unit: 'kcal', decimals: 0, group: 'calorie', family: 'sport', source: 'row', direction: 'up_good' },
  { key: 'total_kcal_expended', label: 'Dépense Globale (BMR + Sport)', unit: 'kcal', decimals: 0, group: 'calorie', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'net_balance', label: 'Bilan Calorique Net', unit: 'kcal', decimals: 0, group: 'calorie', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'bmr_kcal', label: 'Métabolisme de Base (BMR)', unit: 'kcal', decimals: 0, group: 'calorie', family: 'scan', source: 'scan', direction: 'neutral' },

  // --- Macronutriments ---
  { key: 'proteins_g', label: 'Protéines', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'up_good' },
  { key: 'carbs_g', label: 'Glucides', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'sugars_g', label: 'Sucres', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'down_good' },
  { key: 'fiber_g', label: 'Fibres', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'up_good' },
  { key: 'fat_g', label: 'Lipides', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'saturated_fat_g', label: 'Lipides Saturés', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'down_good' },
  { key: 'monounsaturated_fat_g', label: 'Acides Gras Mono-insaturés', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'polyunsaturated_fat_g', label: 'Acides Gras Poly-insaturés', unit: 'g', decimals: 1, group: 'macro', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'omega_3_g', label: 'Oméga-3', unit: 'g', decimals: 2, group: 'macro', family: 'meal', source: 'row', direction: 'up_good' },
  { key: 'omega_6_g', label: 'Oméga-6', unit: 'g', decimals: 2, group: 'macro', family: 'meal', source: 'row', direction: 'neutral' },
  { key: 'trans_fat_g', label: 'Acides Gras Trans', unit: 'g', decimals: 2, group: 'macro', family: 'meal', source: 'row', direction: 'down_good' },
  { key: 'cholesterol_mg', label: 'Cholestérol', unit: 'mg', decimals: 0, group: 'macro', family: 'meal', source: 'row', direction: 'down_good' },
  { key: 'salt_g', label: 'Sel', unit: 'g', decimals: 2, group: 'macro', family: 'meal', source: 'row', direction: 'down_good' },

  // --- Micronutriments & minéraux ---
  { key: 'sodium_mg', label: 'Sodium', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'down_good' },
  { key: 'calcium_mg', label: 'Calcium', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'iron_mg', label: 'Fer', unit: 'mg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'magnesium_mg', label: 'Magnésium', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'phosphorus_mg', label: 'Phosphore', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'potassium_mg', label: 'Potassium', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'zinc_mg', label: 'Zinc', unit: 'mg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'copper_mg', label: 'Cuivre', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'manganese_mg', label: 'Manganèse', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'selenium_mcg', label: 'Sélénium', unit: 'µg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'iodine_mcg', label: 'Iode', unit: 'µg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_a_mcg', label: 'Vitamine A', unit: 'µg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_d_mcg', label: 'Vitamine D', unit: 'µg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_e_mg', label: 'Vitamine E', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_k_mcg', label: 'Vitamine K', unit: 'µg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_c_mg', label: 'Vitamine C', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b1_mg', label: 'Vitamine B1', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b2_mg', label: 'Vitamine B2', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b3_mg', label: 'Vitamine B3', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b5_mg', label: 'Vitamine B5', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b6_mg', label: 'Vitamine B6', unit: 'mg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b9_mcg', label: 'Vitamine B9', unit: 'µg', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'vit_b12_mcg', label: 'Vitamine B12', unit: 'µg', decimals: 2, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'water_g', label: 'Eau', unit: 'g', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'up_good' },
  { key: 'alcohol_g', label: 'Alcool', unit: 'g', decimals: 1, group: 'micro', family: 'meal', source: 'micro', direction: 'down_good' },
  { key: 'caffeine_mg', label: 'Caféine', unit: 'mg', decimals: 0, group: 'micro', family: 'meal', source: 'micro', direction: 'neutral' }
];

/** Fuseau de référence du tracker (Europe/Paris) : journée locale de l'utilisateur. */
export const TREND_TIMEZONE = 'Europe/Paris';

function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Date du jour dans le fuseau de l'utilisateur (YYYY-MM-DD).
 * Le conteneur tourne en UTC : sans cette conversion, « aujourd'hui »
 * serait décalé d'un jour entre 23 h et minuit.
 */
export function todayInUserTimezone(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TREND_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);
    const get = (type) => parts.find(p => p.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * La journée porte-t-elle une mesure réelle pour cet indicateur ?
 */
function hasMeasure(row, indicator) {
  switch (indicator.family) {
    case 'scan':
      return !!(row.scan && row.scan.has_scan);
    case 'sport':
      return !!(row.sport && row.sport.duration_min > 0);
    case 'meal':
    default:
      return !!row.has_meal_logged;
  }
}

function readValue(row, indicator) {
  if (indicator.source === 'scan') {
    return row.scan ? row.scan[indicator.key] : null;
  }
  if (indicator.source === 'micro') {
    return row.micros ? row.micros[indicator.key] : null;
  }
  return row[indicator.key];
}

/**
 * Verdict sémantique : un mouvement favorable n'est pas la même chose selon
 * l'indicateur (le sel qui baisse est bon, les protéines qui montent aussi).
 * Un indicateur de direction 'neutral' reste neutre : pas de couleur.
 */
export function semanticVerdict(direction, delta) {
  if (delta === null || delta === undefined || delta === 0) return 'neutral';
  if (direction === 'up_good') return delta > 0 ? 'good' : 'bad';
  if (direction === 'down_good') return delta < 0 ? 'good' : 'bad';
  return 'neutral';
}

/**
 * Deltas de tendance sur les fenêtres 7j / 30j / 90j / 1 an.
 * @param {string} endDateStr date de fin (YYYY-MM-DD)
 * @param {object} [customDb] base de test
 * @param {object} [options] { today } journée en cours (défaut : fuseau Paris)
 */
export function getTrendDeltas(endDateStr, customDb = null, options = {}) {
  const end = endDateStr;
  const today = options.today || todayInUserTimezone();
  const maxDays = Math.max(...TREND_WINDOWS.map(w => w.days));
  const start = shiftDate(end, -(maxDays - 1));

  const dashboard = getDailyDashboard(start, end, customDb);
  const rows = dashboard.rows;

  const windows = TREND_WINDOWS.map(w => ({
    ...w,
    start_date: shiftDate(end, -(w.days - 1)),
    end_date: end
  }));

  const indicators = TREND_INDICATORS.map(ind => {
    const values = {};

    for (const w of windows) {
      const inWindow = rows.filter(r => r.date >= w.start_date && r.date <= w.end_date);

      // Journée en cours : exclue des bornes pour les indicateurs de repas
      // (le jour n'est pas terminé, le delta serait un artefact).
      const inProgress = ind.family === 'meal' && end === today;
      const candidates = inWindow.filter(r => !(inProgress && r.date === today));

      const measured = candidates
        .filter(r => hasMeasure(r, ind))
        .map(r => ({ date: r.date, value: readValue(r, ind) }))
        .filter(m => m.value !== null && m.value !== undefined && !Number.isNaN(m.value));

      if (measured.length === 0) {
        values[w.key] = {
          start_date: null, start_value: null,
          end_date: null, end_value: null,
          delta: null, pct: null, n_days: 0,
          verdict: 'neutral',
          in_progress_excluded: inProgress
        };
        continue;
      }

      const first = measured[0];
      const last = measured[measured.length - 1];
      const delta = Math.round((last.value - first.value) * 1000) / 1000;
      const pct = first.value !== 0 ? Math.round((delta / Math.abs(first.value)) * 1000) / 10 : null;

      values[w.key] = {
        start_date: first.date,
        start_value: first.value,
        end_date: last.date,
        end_value: last.value,
        delta,
        pct,
        n_days: measured.length,
        verdict: semanticVerdict(ind.direction, delta),
        in_progress_excluded: inProgress
      };
    }

    return {
      key: ind.key,
      label: ind.label,
      unit: ind.unit,
      decimals: ind.decimals,
      group: ind.group,
      family: ind.family,
      direction: ind.direction,
      values
    };
  });

  return {
    end_date: end,
    today,
    windows,
    groups: TREND_GROUPS,
    indicators
  };
}
