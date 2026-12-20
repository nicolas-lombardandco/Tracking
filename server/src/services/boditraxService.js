import { getDatabase } from '../database/db.js';
import { parseBoditraxCsv } from './boditraxParser.js';

/**
 * Fenêtre de déduplication (en secondes).
 *
 * `body_scans.scan_datetime` est UNIQUE, mais les deux formats d'export
 * Boditrax n'ont pas la même précision :
 *  - legacy : `2026-12-17 05:50:01` (secondes présentes)
 *  - ISO    : `2026-12-17 05:50`     (tronqué à la minute)
 *
 * Un `INSERT OR IGNORE` sur l'horodatage exact réinsère donc TOUS les scans
 * déjà connus dès qu'une seconde diffère. La déduplication se fait donc sur
 * la fenêtre temporelle : un scan dont l'horodatage tombe dans la fenêtre
 * d'un scan déjà présent (même date, ± 120 s) est considéré comme le même
 * scan, pas comme un nouveau.
 *
 * 120 s est assez large pour absorber le décalage d'une minute entre deux
 * exports du même scan, et assez resserré pour ne pas fusionner deux
 * pesées réelles du même jour (le 21/08/2025 a deux scans à 16:24 et 17:00,
 * soit 36 min d'écart — ils restent distincts).
 */
export const DEDUPLICATION_WINDOW_SECONDS = 120;

/**
 * Convertit un horodatage naive (`YYYY-MM-DD HH:MM:SS` ou `YYYY-MM-DD HH:MM`)
 * en secondes absolues. Les composantes sont lues via Date.UTC pour que la
 * comparaison ne dépende pas du fuseau de la machine.
 */
export function toEpochSeconds(dateTime) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(dateTime).trim());
  if (!m) return null;
  const [, year, month, day, hour, minute, second = '0'] = m;
  return Date.UTC(
    Number(year), Number(month) - 1, Number(day),
    Number(hour), Number(minute), Number(second)
  ) / 1000;
}

/**
 * Index des scans déjà en base, par date, avec leur horodatage en secondes.
 */
function buildExistingIndex(db) {
  const rows = db.prepare('SELECT scan_datetime FROM body_scans').all();
  const index = new Map();
  for (const row of rows) {
    const seconds = toEpochSeconds(row.scan_datetime);
    if (seconds === null) continue;
    const date = row.scan_datetime.slice(0, 10);
    if (!index.has(date)) index.set(date, []);
    index.get(date).push(seconds);
  }
  return index;
}

/**
 * Un scan est un doublon s'il existe un scan connu à la même date dont
 * l'horodatage est dans la fenêtre de déduplication.
 */
function isDuplicate(index, scanDate, scanDatetime) {
  const seconds = toEpochSeconds(scanDatetime);
  if (seconds === null) return false;
  const sameDay = index.get(scanDate);
  if (!sameDay) return false;
  return sameDay.some(
    (known) => Math.abs(known - seconds) <= DEDUPLICATION_WINDOW_SECONDS
  );
}

export function importBoditraxData(csvContent, customDb = null) {
  const db = customDb || getDatabase();
  const sessions = parseBoditraxCsv(csvContent);

  if (sessions.length === 0) {
    return { totalDetected: 0, inserted: 0, duplicatesIgnored: 0 };
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO body_scans (
      scan_datetime, scan_date, weight_kg, fat_mass_kg, fat_free_mass_kg,
      muscle_mass_kg, bone_mass_kg, water_mass_kg, visceral_fat_rating,
      bmr_kcal, metabolic_age, bmi, raw_metrics_json
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `);

  let insertedCount = 0;
  let duplicatesCount = 0;

  const runBatch = db.transaction((items) => {
    // Index des scans déjà en base, mis à jour au fil de l'import pour que
    // deux sessions proches dans le MÊME fichier soient aussi dédupliquées.
    const index = buildExistingIndex(db);

    for (const item of items) {
      if (isDuplicate(index, item.scan_date, item.scan_datetime)) {
        duplicatesCount++;
        continue;
      }

      const res = insertStmt.run(
        item.scan_datetime,
        item.scan_date,
        item.weight_kg,
        item.fat_mass_kg,
        item.fat_free_mass_kg,
        item.muscle_mass_kg,
        item.bone_mass_kg,
        item.water_mass_kg,
        item.visceral_fat_rating,
        item.bmr_kcal,
        item.metabolic_age,
        item.bmi,
        item.raw_metrics_json
      );

      if (res.changes > 0) {
        insertedCount++;
        const seconds = toEpochSeconds(item.scan_datetime);
        if (seconds !== null) {
          if (!index.has(item.scan_date)) index.set(item.scan_date, []);
          index.get(item.scan_date).push(seconds);
        }
      } else {
        duplicatesCount++;
      }
    }
  });

  runBatch(sessions);

  return {
    totalDetected: sessions.length,
    inserted: insertedCount,
    duplicatesIgnored: duplicatesCount
  };
}

export function getAllScans(customDb = null) {
  const db = customDb || getDatabase();
  return db
    .prepare('SELECT * FROM body_scans ORDER BY scan_datetime DESC')
    .all();
}
