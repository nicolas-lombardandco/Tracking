import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runMigrations } from '../../database/migrate.js';
import { getDatabase, closeDatabase } from '../../database/db.js';
import { importBoditraxData, getAllScans } from '../boditraxService.js';
import { makeTempDbPath, removeTempDb } from '../../test-utils/tempDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Fixture d'export Boditrax versionnée.
 *
 * Le test lisait `../BoditraxAccount_<timestamp>.csv` à la racine du repo :
 * un export utilisateur réel, jamais versionné (le `.gitignore` exclut
 * `*.csv`) et donc absent du dépôt. Le test échouait en CI et après tout
 * nettoyage du dossier de travail.
 *
 * La fixture ci-dessous a été reconstituée à partir de scans réels de la
 * base (3 sessions, export complet avec la virgule décimale française qui
 * devient un séparateur CSV). Elle est versionnée et déterministe.
 */
const FIXTURE = path.join(__dirname, 'fixtures', 'boditrax-export-sample.csv');

/**
 * Fixture de l'export Boditrax au format ISO (en-tête `ScanTimeUtc`).
 *
 * Trois sessions : 20/12/2026 (nouvelle), 17/12/2026 et 13/12/2026 (déjà
 * connues de la base de prod). Reproduit le format réel de l'export
 * `BoditraxAccount_<timestamp>.csv` : horodatage ISO à la minute, point
 * décimal, section `User Physique Details` et `User Login Details`.
 */
const FIXTURE_ISO = path.join(__dirname, 'fixtures', 'boditrax-export-iso-sample.csv');

describe('Boditrax Service Integration Tests', () => {
  const tempDbPath = makeTempDbPath('temp_boditrax_db.db');

  afterEach(() => {
    closeDatabase();
    removeTempDb(tempDbPath);
  });

  it('should import Boditrax CSV file and ignore duplicates on second import', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const csvContent = fs.readFileSync(FIXTURE, 'utf8');

    const result1 = importBoditraxData(csvContent, db);
    expect(result1.totalDetected).toBeGreaterThan(0);
    expect(result1.inserted).toBe(result1.totalDetected);
    expect(result1.duplicatesIgnored).toBe(0);

    const scans = getAllScans(db);
    expect(scans.length).toBe(result1.inserted);

    // Second import must ignore all duplicates idempotently
    const result2 = importBoditraxData(csvContent, db);
    expect(result2.totalDetected).toBe(result1.totalDetected);
    expect(result2.inserted).toBe(0);
    expect(result2.duplicatesIgnored).toBe(result1.totalDetected);

    const scansAfter = getAllScans(db);
    expect(scansAfter.length).toBe(result1.inserted);
  });

  it('should import every session of the export, not only the last one', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const csvContent = fs.readFileSync(FIXTURE, 'utf8');
    const result = importBoditraxData(csvContent, db);

    // La fixture contient 3 sessions distinctes : toutes doivent être
    // insérées (le parseur regroupe les métriques par horodatage).
    expect(result.totalDetected).toBe(3);
    expect(result.inserted).toBe(3);

    const scans = getAllScans(db);
    expect(scans.length).toBe(3);

    // Contrôle du contenu : la virgule décimale française doit être
    // reconstituée (103,1 -> 103.1, et non "103" + "1" lus séparément).
    const byDate = Object.fromEntries(scans.map((s) => [s.scan_date, s]));
    const dates = Object.keys(byDate).sort();

    expect(dates).toEqual(['2026-10-22', '2026-10-23', '2026-10-27']);

    // Poids, masse grasse et IMC de la session du 27/10 (valeurs réelles).
    const last = byDate['2026-10-27'];
    expect(last.weight_kg).toBeCloseTo(95.5, 1);
    expect(last.fat_mass_kg).toBeCloseTo(21, 1);
    expect(last.bmi).toBeCloseTo(31.2, 1);
    expect(last.metabolic_age).toBe(39);
    // BMR stocké en kcal : kJ / 4.184 arrondi.
    expect(last.bmr_kcal).toBe(2193);

    // Les métriques brutes sont conservées intégralement.
    const raw = JSON.parse(last.raw_metrics_json);
    expect(raw.BodyWeight).toBeCloseTo(95.5, 1);
    expect(raw.Height).toBe(175);
    expect(raw.Age).toBe(38);
  });

  it('should import only the sessions present in a partial export', () => {
    runMigrations(tempDbPath);
    const db = getDatabase(tempDbPath);

    const csvContent = fs.readFileSync(FIXTURE, 'utf8');

    // Import partiel : seules les métriques d'une seule date sont présentes.
    const partial = csvContent
      .split(/\r?\n/)
      .filter((line) => line.includes('27/10/2026') || line.startsWith('User ') ||
                        line.startsWith('BodyMetricTypeId') || line.startsWith('Email,'))
      .join('\n');

    const result = importBoditraxData(partial, db);

    expect(result.totalDetected).toBe(1);
    expect(result.inserted).toBe(1);

    const scans = getAllScans(db);
    expect(scans.length).toBe(1);
    expect(scans[0].scan_date).toBe('2026-10-27');
  });

  describe('format ISO (ScanTimeUtc,Measurement,Value)', () => {
    it('should import every session of an ISO export', () => {
      runMigrations(tempDbPath);
      const db = getDatabase(tempDbPath);

      const csvContent = fs.readFileSync(FIXTURE_ISO, 'utf8');
      const result = importBoditraxData(csvContent, db);

      expect(result.totalDetected).toBe(3);
      expect(result.inserted).toBe(3);
      expect(result.duplicatesIgnored).toBe(0);

      const scans = getAllScans(db);
      expect(scans.length).toBe(3);

      const byDate = Object.fromEntries(scans.map((s) => [s.scan_date, s]));
      expect(Object.keys(byDate).sort()).toEqual([
        '2026-12-13', '2026-12-17', '2026-12-20'
      ]);

      const last = byDate['2026-12-20'];
      expect(last.weight_kg).toBeCloseTo(90.1, 2);
      expect(last.fat_mass_kg).toBeCloseTo(17.7, 2);
      expect(last.muscle_mass_kg).toBeCloseTo(68.8, 2);
      expect(last.water_mass_kg).toBeCloseTo(50.6, 2);
      expect(last.bmi).toBeCloseTo(29.4, 2);
      expect(last.metabolic_age).toBe(33);
      // 8853 kJ / 4.184 = 2116 kcal
      expect(last.bmr_kcal).toBe(2116);
      // Horodatage ISO normalisé sur la forme stockée en base.
      expect(last.scan_datetime).toBe('2026-12-20 08:59:00');

      const raw = JSON.parse(last.raw_metrics_json);
      expect(raw.BodyWeight).toBeCloseTo(90.1, 2);
      expect(raw.Age).toBe(38);
      expect(raw.Height).toBe(175);
    });

    it('should be idempotent across two imports of the same ISO export', () => {
      runMigrations(tempDbPath);
      const db = getDatabase(tempDbPath);

      const csvContent = fs.readFileSync(FIXTURE_ISO, 'utf8');

      const result1 = importBoditraxData(csvContent, db);
      expect(result1.inserted).toBe(3);

      const result2 = importBoditraxData(csvContent, db);
      expect(result2.totalDetected).toBe(3);
      expect(result2.inserted).toBe(0);
      expect(result2.duplicatesIgnored).toBe(3);

      expect(getAllScans(db).length).toBe(3);
    });

    it('should not duplicate a scan already stored with the legacy format (seconds)', () => {
      runMigrations(tempDbPath);
      const db = getDatabase(tempDbPath);

      // Scan connu, stocké par l'ancien export : horodatage à la seconde.
      db.prepare(`
        INSERT INTO body_scans (scan_datetime, scan_date, weight_kg)
        VALUES ('2026-12-17 05:50:01', '2026-12-17', 91)
      `).run();

      const csvContent = fs.readFileSync(FIXTURE_ISO, 'utf8');
      const result = importBoditraxData(csvContent, db);

      // La session ISO du 17/12 est à 05:50 (sans seconde) : c'est le MÊME
      // scan que le 05:50:01 déjà stocké, pas un nouveau scan.
      expect(result.totalDetected).toBe(3);
      expect(result.inserted).toBe(2);
      expect(result.duplicatesIgnored).toBe(1);

      const onDate = db.prepare(
        "SELECT COUNT(*) AS c FROM body_scans WHERE scan_date = '2026-12-17'"
      ).get();
      expect(onDate.c).toBe(1);
    });

    it('should keep two real scans of the same day when they are far apart', () => {
      runMigrations(tempDbPath);
      const db = getDatabase(tempDbPath);

      // Le 21/08/2025 a deux pesées réelles : 16:24 et 17:00 (36 min).
      const csvContent = [
        'User Scan Details',
        'ScanTimeUtc,Measurement,Value',
        '2025-08-21 16:24,BodyWeight,116.000',
        '2025-08-21 17:00,BodyWeight,116.300',
        'User Login Details'
      ].join('\n');

      const result = importBoditraxData(csvContent, db);
      expect(result.totalDetected).toBe(2);
      expect(result.inserted).toBe(2);
      expect(result.duplicatesIgnored).toBe(0);
    });
  });
});
