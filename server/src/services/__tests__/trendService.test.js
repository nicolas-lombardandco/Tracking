import { describe, it, expect, afterEach } from 'vitest';
import { runMigrations } from '../../database/migrate.js';
import { getDatabase, closeDatabase } from '../../database/db.js';
import {
  getTrendDeltas,
  semanticVerdict,
  todayInUserTimezone,
  TREND_WINDOWS
} from '../trendService.js';
import { makeTempDbPath, removeTempDb } from '../../test-utils/tempDb.js';

/**
 * Helpers de constitution d'une base de test minimaliste.
 */
function insertFood(db, name, kcal100g, extra = {}) {
  const cols = Object.keys(extra);
  const colSql = cols.length ? `, ${cols.join(', ')}` : '';
  const valSql = cols.length ? `, ${cols.map(() => '?').join(', ')}` : '';
  const stmt = db.prepare(
    `INSERT INTO foods (name, category, energy_kcal_100g${colSql})
     VALUES (?, 'autre', ?${valSql})`
  );
  const info = stmt.run(name, kcal100g, ...cols.map(c => extra[c]));
  return Number(info.lastInsertRowid);
}

function insertMeal(db, date, foodId, quantityG, period = 'dejeuner') {
  db.prepare(
    `INSERT INTO meal_log (date_, period, food_id, quantity_g, logged_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(date, period, foodId, quantityG, `${date} 12:00:00`);
}

function insertScan(db, date, weight) {
  db.prepare(
    `INSERT INTO body_scans (scan_datetime, scan_date, weight_kg)
     VALUES (?, ?, ?)`
  ).run(`${date} 06:00:00`, date, weight);
}

function insertSport(db, date, kcal) {
  db.prepare(
    `INSERT INTO sport_log (date_, sport_type, duration_min, kcal_burned, logged_at)
     VALUES (?, 'tapis_roulant', 30, ?, ?)`
  ).run(date, kcal, `${date} 09:00:00`);
}

function indicatorOf(result, key) {
  return result.indicators.find(i => i.key === key);
}

describe('Trend Service — deltas point-à-point', () => {
  const tempDbPath = makeTempDbPath('temp_trend_db.db');

  afterEach(() => {
    closeDatabase();
    removeTempDb(tempDbPath);
  });

  it('calcule un delta de poids de -1 kg entre 91 kg et 90 kg (7 jours)', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    insertScan(db, '2026-12-01', 91.0);
    insertScan(db, '2026-12-07', 90.0);

    const res = getTrendDeltas('2026-12-07', db, { today: '2026-12-07' });
    const w = indicatorOf(res, 'weight_kg').values['7d'];

    expect(w.delta).toBeCloseTo(-1.0, 5);
    expect(w.start_value).toBe(91.0);
    expect(w.end_value).toBe(90.0);
    expect(w.start_date).toBe('2026-12-01');
    expect(w.end_date).toBe('2026-12-07');
    expect(w.n_days).toBe(2);
  });

  it('ignore les journées sans impédancemétrie (pas de poids hérité en borne)', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    insertScan(db, '2026-12-01', 91.0);
    // 2026-12-03 : aucune mesure → ne doit pas devenir une borne
    insertScan(db, '2026-12-07', 90.0);

    const res = getTrendDeltas('2026-12-07', db, { today: '2026-12-07' });
    const w = indicatorOf(res, 'weight_kg').values['7d'];

    expect(w.start_date).toBe('2026-12-01');
    expect(w.end_date).toBe('2026-12-07');
    expect(w.n_days).toBe(2);
    expect(w.delta).toBeCloseTo(-1.0, 5);
  });

  it('traite une journée sans repas comme 0 kcal dans la série, sans la retenir comme borne', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const food = insertFood(db, 'Repas Test', 100); // 100 kcal / 100 g
    insertMeal(db, '2026-12-01', food, 200); // 200 kcal
    // 2026-12-03 : aucun repas
    insertMeal(db, '2026-12-07', food, 100); // 100 kcal

    // 2026-12-07 est une journée terminée : today = 2026-12-08
    const res = getTrendDeltas('2026-12-07', db, { today: '2026-12-08' });
    const kcal = indicatorOf(res, 'kcal_in').values['7d'];

    expect(kcal.start_date).toBe('2026-12-01');
    expect(kcal.start_value).toBe(200);
    expect(kcal.end_date).toBe('2026-12-07');
    expect(kcal.end_value).toBe(100);
    expect(kcal.delta).toBe(-100);
    expect(kcal.in_progress_excluded).toBe(false);
  });

  it('écarte la journée du jour des bornes repas même si elle porte des repas', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const food = insertFood(db, 'Repas Test', 100);
    insertMeal(db, '2026-12-04', food, 200);
    insertMeal(db, '2026-12-07', food, 100);

    // La fenêtre se termine « aujourd'hui » : le 07 est encore en cours.
    const res = getTrendDeltas('2026-12-07', db, { today: '2026-12-07' });
    const kcal = indicatorOf(res, 'kcal_in').values['7d'];

    expect(kcal.end_date).toBe('2026-12-04');
    expect(kcal.end_value).toBe(200);
    expect(kcal.delta).toBe(0);
    expect(kcal.in_progress_excluded).toBe(true);
  });

  it('exclut la journée en cours des bornes des indicateurs de repas', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const food = insertFood(db, 'Repas Test', 100);
    insertMeal(db, '2026-12-04', food, 200);
    insertMeal(db, '2026-12-09', food, 150);
    insertMeal(db, '2026-12-10', food, 50); // journée en cours, incomplète

    const res = getTrendDeltas('2026-12-10', db, { today: '2026-12-10' });
    const kcal = indicatorOf(res, 'kcal_in').values['7d'];

    expect(kcal.end_date).toBe('2026-12-09');
    expect(kcal.end_value).toBe(150);
    expect(kcal.delta).toBe(-50);
    expect(kcal.in_progress_excluded).toBe(true);
  });

  it('conserve la journée en cours pour les scans (mesure ponctuelle)', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    insertScan(db, '2026-12-04', 91.0);
    insertScan(db, '2026-12-10', 92.1);

    const res = getTrendDeltas('2026-12-10', db, { today: '2026-12-10' });
    const w = indicatorOf(res, 'weight_kg').values['7d'];

    expect(w.end_date).toBe('2026-12-10');
    expect(w.end_value).toBe(92.1);
    expect(w.delta).toBeCloseTo(1.1, 5);
  });

  it('renvoie un delta nul quand la fenêtre ne contient aucune mesure', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const res = getTrendDeltas('2026-12-10', db, { today: '2026-12-10' });
    const w = indicatorOf(res, 'weight_kg').values['7d'];

    expect(w.delta).toBeNull();
    expect(w.n_days).toBe(0);
    expect(w.start_date).toBeNull();
  });

  it('calcule les bornes de dates des fenêtres 7j / 30j / 90j / 1 an', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const res = getTrendDeltas('2026-12-10', db, { today: '2026-12-10' });
    const byKey = Object.fromEntries(res.windows.map(w => [w.key, w]));

    expect(byKey['7d'].start_date).toBe('2026-12-04');
    expect(byKey['7d'].end_date).toBe('2026-12-10');
    expect(byKey['30d'].start_date).toBe('2026-11-11');
    expect(byKey['90d'].start_date).toBe('2026-09-12');
    expect(byKey['365d'].start_date).toBe('2025-12-11');
    expect(res.windows).toHaveLength(TREND_WINDOWS.length);
  });

  it('utilise une base réelle de repas comme borne de début au lieu de 0 kcal', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const food = insertFood(db, 'Repas Test', 100);
    // Suivi démarré il y a 100 jours : les jours précédents n'ont aucun repas
    insertMeal(db, '2026-09-01', food, 200);
    insertMeal(db, '2026-12-09', food, 100);

    const res = getTrendDeltas('2026-12-10', db, { today: '2026-12-10' });
    const kcal = indicatorOf(res, 'kcal_in').values['365d'];

    expect(kcal.start_date).toBe('2026-09-01');
    expect(kcal.start_value).toBe(200);
    expect(kcal.delta).toBe(-100);
  });

  it('distingue les journées de sport des journées sans séance', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    insertSport(db, '2026-12-01', 400);
    insertSport(db, '2026-12-07', 600);

    const res = getTrendDeltas('2026-12-07', db, { today: '2026-12-07' });
    const sport = indicatorOf(res, 'kcal_sport').values['7d'];

    expect(sport.start_value).toBe(400);
    expect(sport.end_value).toBe(600);
    expect(sport.delta).toBe(200);
    expect(sport.n_days).toBe(2);
  });

  it('applique un verdict sémantique selon la direction favorable de l’indicateur', () => {
    expect(semanticVerdict('down_good', -1)).toBe('good');
    expect(semanticVerdict('down_good', 1)).toBe('bad');
    expect(semanticVerdict('up_good', 1)).toBe('good');
    expect(semanticVerdict('up_good', -1)).toBe('bad');
    expect(semanticVerdict('neutral', 5)).toBe('neutral');
    expect(semanticVerdict('up_good', 0)).toBe('neutral');
    expect(semanticVerdict('up_good', null)).toBe('neutral');
  });

  it('retourne la date du jour dans le fuseau Europe/Paris', () => {
    const iso = todayInUserTimezone(new Date('2026-12-10T23:30:00Z'));
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // 23h30 UTC = 00h30 le lendemain à Paris (UTC+1 en hiver)
    expect(iso).toBe('2026-12-11');
  });
});
