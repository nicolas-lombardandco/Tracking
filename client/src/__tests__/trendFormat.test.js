import { describe, it, expect } from 'vitest';
import {
  formatDelta,
  deltaTextClass,
  deltaCardClass,
  formatDateShort,
  trendRangeLabel,
  trendTooltip
} from '@/utils/trendFormat.js';

describe('trendFormat — formatage des deltas', () => {
  it('formate un delta positif avec le signe +', () => {
    expect(formatDelta({ delta: 651 }, 0, 'kcal')).toBe('+651 kcal');
  });

  it('formate un delta négatif', () => {
    expect(formatDelta({ delta: -1 }, 1, 'kg')).toBe('-1.0 kg');
  });

  it('formate un delta nul sans signe', () => {
    expect(formatDelta({ delta: 0 }, 1, 'kg')).toBe('0.0 kg');
  });

  it('retourne un tiret quand il n’y a pas de mesure', () => {
    expect(formatDelta({ delta: null }, 1, 'kg')).toBe('—');
    expect(formatDelta(null, 1, 'kg')).toBe('—');
    expect(formatDelta(undefined, 1, 'kg')).toBe('—');
  });

  it('colore selon le verdict sémantique', () => {
    expect(deltaTextClass({ delta: -1, verdict: 'good' })).toContain('emerald');
    expect(deltaTextClass({ delta: 1, verdict: 'bad' })).toContain('rose');
    expect(deltaTextClass({ delta: 5, verdict: 'neutral' })).toContain('slate');
    expect(deltaTextClass({ delta: null, verdict: 'neutral' })).toContain('slate');
  });

  it('colore la carte selon le verdict sémantique', () => {
    expect(deltaCardClass({ delta: -1, verdict: 'good' })).toContain('emerald');
    expect(deltaCardClass({ delta: 1, verdict: 'bad' })).toContain('rose');
    expect(deltaCardClass({ delta: 5, verdict: 'neutral' })).toContain('slate');
  });

  it('formate les dates en jj/mm', () => {
    expect(formatDateShort('2026-12-10')).toBe('10/12');
    expect(formatDateShort(null)).toBe('—');
    expect(formatDateShort('invalide')).toBe('invalide');
  });

  it('affiche les bornes de la fenêtre', () => {
    expect(trendRangeLabel({ start_date: '2026-12-04', end_date: '2026-12-10' })).toBe('04/12 → 10/12');
    expect(trendRangeLabel({ delta: null })).toBe('—');
  });

  it('compose l’infobulle avec bornes, valeurs, delta et nombre de mesures', () => {
    const entry = {
      start_date: '2026-12-04',
      start_value: 91.9,
      end_date: '2026-12-10',
      end_value: 92.1,
      delta: 0.2,
      pct: 0.2,
      n_days: 3,
      verdict: 'neutral'
    };
    const tip = trendTooltip(entry, { unit: 'kg', decimals: 1 });
    expect(tip).toContain('04/12');
    expect(tip).toContain('10/12');
    expect(tip).toContain('+0.2 kg');
    expect(tip).toContain('3 mesures');
  });

  it('signale la journée en cours exclue dans l’infobulle', () => {
    const tip = trendTooltip(
      { start_date: '2026-12-04', start_value: 1, end_date: '2026-12-09', end_value: 2, delta: 1, pct: null, n_days: 6, in_progress_excluded: true },
      { unit: 'kcal', decimals: 0 }
    );
    expect(tip).toContain('journée en cours exclue');
  });
});
