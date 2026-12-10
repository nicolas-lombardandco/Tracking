import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TrendDeltaCards from '@/components/TrendDeltaCards.vue';
import TrendDeltaTable from '@/components/TrendDeltaTable.vue';

const TREND_FIXTURE = {
  end_date: '2026-12-10',
  today: '2026-12-10',
  windows: [
    { key: '7d', label: '7 j', days: 7, start_date: '2026-12-04', end_date: '2026-12-10' },
    { key: '30d', label: '30 j', days: 30, start_date: '2026-11-11', end_date: '2026-12-10' },
    { key: '90d', label: '90 j', days: 90, start_date: '2026-09-12', end_date: '2026-12-10' },
    { key: '365d', label: '1 an', days: 365, start_date: '2025-12-11', end_date: '2026-12-10' }
  ],
  groups: [
    { key: 'biometrie', label: 'Impédancemétrie Biométrique (Scans)' },
    { key: 'calorie', label: 'Apport Calorique & Dépense' }
  ],
  indicators: [
    {
      key: 'weight_kg',
      label: 'Poids',
      unit: 'kg',
      decimals: 1,
      group: 'biometrie',
      direction: 'down_good',
      values: {
        '7d': { start_date: '2026-12-04', start_value: 91.9, end_date: '2026-12-10', end_value: 92.1, delta: 0.2, pct: 0.2, n_days: 3, verdict: 'bad', in_progress_excluded: false },
        '30d': { start_date: '2026-11-12', start_value: 94.1, end_date: '2026-12-10', end_value: 92.1, delta: -2, pct: -2.1, n_days: 8, verdict: 'good', in_progress_excluded: false },
        '90d': { start_date: '2026-09-15', start_value: 100.1, end_date: '2026-12-10', end_value: 92.1, delta: -8, pct: -8, n_days: 25, verdict: 'good', in_progress_excluded: false },
        '365d': { start_date: '2025-12-14', start_value: 113, end_date: '2026-12-10', end_value: 92.1, delta: -20.9, pct: -18.5, n_days: 83, verdict: 'good', in_progress_excluded: false }
      }
    },
    {
      key: 'kcal_in',
      label: 'Calories Consommées',
      unit: 'kcal',
      decimals: 0,
      group: 'calorie',
      direction: 'neutral',
      values: {
        '7d': { start_date: '2026-12-04', start_value: 1430, end_date: '2026-12-09', end_value: 2081, delta: 651, pct: 45.5, n_days: 6, verdict: 'neutral', in_progress_excluded: true },
        '30d': { start_date: '2026-11-11', start_value: 2172, end_date: '2026-12-09', end_value: 2081, delta: -91, pct: -4.2, n_days: 29, verdict: 'neutral', in_progress_excluded: true },
        '90d': { start_date: '2026-09-12', start_value: 2424, end_date: '2026-12-09', end_value: 2081, delta: -343, pct: -14.2, n_days: 89, verdict: 'neutral', in_progress_excluded: true },
        '365d': { start_date: '2026-08-03', start_value: 2194, end_date: '2026-12-09', end_value: 2081, delta: -113, pct: -5.2, n_days: 129, verdict: 'neutral', in_progress_excluded: true }
      }
    }
  ]
};

describe('TrendDeltaCards — deltas de l’indicateur sélectionné', () => {
  it('affiche une carte par fenêtre (7 j / 30 j / 90 j / 1 an)', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: TREND_FIXTURE, metricKey: 'weight_kg' }
    });
    const cards = wrapper.findAll('.grid > div');
    expect(cards).toHaveLength(4);
    expect(wrapper.text()).toContain('7 j');
    expect(wrapper.text()).toContain('30 j');
    expect(wrapper.text()).toContain('90 j');
    expect(wrapper.text()).toContain('1 an');
  });

  it('affiche le delta signé de l’indicateur sélectionné', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: TREND_FIXTURE, metricKey: 'weight_kg' }
    });
    expect(wrapper.text()).toContain('+0.2 kg');
    expect(wrapper.text()).toContain('-2.0 kg');
    expect(wrapper.text()).toContain('-8.0 kg');
    expect(wrapper.text()).toContain('-20.9 kg');
  });

  it('applique la couleur sémantique favorable/défavorable', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: TREND_FIXTURE, metricKey: 'weight_kg' }
    });
    const cards = wrapper.findAll('.grid > div');
    // 7 j : +0.2 kg (poids qui monte) = défavorable
    expect(cards[0].classes().join(' ')).toContain('rose');
    // 30 j : -2.0 kg = favorable
    expect(cards[1].classes().join(' ')).toContain('emerald');
  });

  it('affiche les bornes de la fenêtre', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: TREND_FIXTURE, metricKey: 'weight_kg' }
    });
    expect(wrapper.text()).toContain('04/12 → 10/12');
  });

  it('signale l’exclusion de la journée en cours', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: TREND_FIXTURE, metricKey: 'kcal_in' }
    });
    expect(wrapper.text()).toContain('journée en cours est exclue');
  });

  it('gère l’absence de données', () => {
    const wrapper = mount(TrendDeltaCards, {
      props: { trend: null, metricKey: 'weight_kg' }
    });
    expect(wrapper.text()).toContain('Chargement des tendances');
  });
});

describe('TrendDeltaTable — tous les indicateurs × 4 fenêtres', () => {
  it('affiche une ligne par indicateur et une colonne par fenêtre', () => {
    const wrapper = mount(TrendDeltaTable, { props: { trend: TREND_FIXTURE } });
    const headers = wrapper.findAll('thead th');
    expect(headers).toHaveLength(5); // indicateur + 4 fenêtres
    expect(wrapper.text()).toContain('Poids');
    expect(wrapper.text()).toContain('Calories Consommées');
  });

  it('regroupe les indicateurs par famille', () => {
    const wrapper = mount(TrendDeltaTable, { props: { trend: TREND_FIXTURE } });
    expect(wrapper.text()).toContain('Impédancemétrie Biométrique (Scans)');
    expect(wrapper.text()).toContain('Apport Calorique & Dépense');
  });

  it('affiche les deltas de chaque cellule', () => {
    const wrapper = mount(TrendDeltaTable, { props: { trend: TREND_FIXTURE } });
    const cells = wrapper.findAll('tbody td');
    const texts = cells.map(c => c.text());
    expect(texts).toContain('+0.2 kg');
    expect(texts).toContain('-20.9 kg');
    expect(texts).toContain('+651 kcal');
    expect(texts).toContain('-113 kcal');
  });

  it('colore les cellules selon le verdict', () => {
    const wrapper = mount(TrendDeltaTable, { props: { trend: TREND_FIXTURE } });
    const cells = wrapper.findAll('tbody td');
    const weightRow = cells.filter(c => c.text().includes('+0.2 kg'));
    expect(weightRow[0].classes().join(' ')).toContain('rose');
    const kcalRow = cells.filter(c => c.text().includes('+651 kcal'));
    expect(kcalRow[0].classes().join(' ')).toContain('slate');
  });
});
