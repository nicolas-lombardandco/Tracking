export function parseFrenchDate(dateStr) {
  if (!dateStr) return null;
  // Format expected: "DD/MM/YYYY HH:MM:SS"
  const parts = dateStr.trim().split(' ');
  if (parts.length < 2) return null;
  const dateParts = parts[0].split('/');
  if (dateParts.length < 3) return null;

  const day = dateParts[0].padStart(2, '0');
  const month = dateParts[1].padStart(2, '0');
  const year = dateParts[2];
  const time = parts[1];

  const isoDate = `${year}-${month}-${day}`;
  const isoDateTime = `${isoDate} ${time}`;

  return { isoDate, isoDateTime };
}

/**
 * Format ISO des exports Boditrax récents : "YYYY-MM-DD HH:MM" (secondes
 * optionnelles). Les secondes sont normalisées à "00" pour que la valeur
 * stockée en base garde la même forme que les scans issus de l'ancien
 * format ("YYYY-MM-DD HH:MM:SS").
 */
export function parseIsoDateTime(dateStr) {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(dateStr.trim());
  if (!m) return null;

  const [, year, month, day, hour, minute, second = '00'] = m;
  const isoDate = `${year}-${month}-${day}`;
  const isoDateTime = `${isoDate} ${hour}:${minute}:${second}`;

  return { isoDate, isoDateTime };
}

/**
 * Deux formats d'export coexistent chez Boditrax :
 *
 *  - LEGACY  : en-tête `BodyMetricTypeId,Value,CreatedDate`,
 *              lignes `BodyWeight,95,1,22/10/2026 04:43:05`
 *              (virgule décimale française scindée en 2 colonnes,
 *              date française DD/MM/YYYY HH:MM:SS).
 *  - ISO     : en-tête `ScanTimeUtc,Measurement,Value`,
 *              lignes `2026-12-20 08:59,BodyWeight,90.100`
 *              (point décimal, horodatage ISO à la minute).
 *
 * Le format est détecté sur la ligne d'en-tête de la section scan, jamais
 * sur le nombre de colonnes : les deux formats ont 3 colonnes sur certaines
 * lignes, mais l'ordre des champs est inversé.
 */
function detectScanFormat(headerLine) {
  const firstField = headerLine.split(',')[0].trim().toLowerCase();
  if (firstField === 'scantimeutc') return 'iso';
  if (firstField === 'bodymetrictypeid') return 'legacy';
  return null;
}

export function parseBoditraxCsv(csvContent) {
  if (!csvContent || typeof csvContent !== 'string') {
    return [];
  }

  const lines = csvContent.split(/\r?\n/);
  let inScanSection = false;
  let format = 'legacy';

  // Map scan_datetime -> { scan_datetime, scan_date, metrics: {} }
  const sessionsMap = new Map();

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed === 'User Scan Details') {
      inScanSection = true;
      format = 'legacy';
      continue;
    }

    if (inScanSection && (trimmed.startsWith('User ') || trimmed === 'User Login Details')) {
      inScanSection = false;
      break;
    }

    if (!inScanSection) continue;

    // Ligne d'en-tête de la section scan : porte le format du fichier.
    const detected = detectScanFormat(trimmed);
    if (detected) {
      format = detected;
      continue;
    }

    const tokens = trimmed.split(',');
    let metricName = null;
    let numericValue = null;
    let rawDateStr = null;

    if (format === 'iso') {
      // ScanTimeUtc,Measurement,Value
      if (tokens.length < 3) continue;
      rawDateStr = tokens[0].trim();
      metricName = tokens[1].trim();
      if (tokens.length >= 4) {
        // Virgule décimale française scindée en 2 colonnes, comme dans le
        // format legacy : sans ce cas, la valeur serait tronquée en silence
        // (« 90,100 » deviendrait 90 au lieu de 90.1).
        numericValue = parseFloat(`${tokens[2].trim()}.${tokens[3].trim()}`);
      } else {
        numericValue = parseFloat(tokens[2].trim());
      }
    } else if (tokens.length === 4) {
      // BodyMetricTypeId,Value,Decimal,CreatedDate
      metricName = tokens[0].trim();
      numericValue = parseFloat(`${tokens[1].trim()}.${tokens[2].trim()}`);
      rawDateStr = tokens[3].trim();
    } else if (tokens.length === 3) {
      // BodyMetricTypeId,Value,CreatedDate
      metricName = tokens[0].trim();
      numericValue = parseFloat(tokens[1].trim());
      rawDateStr = tokens[2].trim();
    } else {
      continue;
    }

    if (!metricName || isNaN(numericValue) || !rawDateStr) {
      continue;
    }

    const dateParsed = format === 'iso'
      ? parseIsoDateTime(rawDateStr)
      : parseFrenchDate(rawDateStr);
    if (!dateParsed) continue;

    const { isoDateTime, isoDate } = dateParsed;

    if (!sessionsMap.has(isoDateTime)) {
      sessionsMap.set(isoDateTime, {
        scan_datetime: isoDateTime,
        scan_date: isoDate,
        raw_metrics: {}
      });
    }

    const session = sessionsMap.get(isoDateTime);
    session.raw_metrics[metricName] = numericValue;
  }

  // Convert sessions map to normalized scan objects
  const sessions = [];

  for (const session of sessionsMap.values()) {
    const rm = session.raw_metrics;
    const bmrkJ = rm['BasalMetabolicRatekJ'];
    const bmrKcal = bmrkJ != null ? Math.round(bmrkJ / 4.184) : null;

    sessions.push({
      scan_datetime: session.scan_datetime,
      scan_date: session.scan_date,
      weight_kg: rm['BodyWeight'] ?? null,
      fat_mass_kg: rm['FatMass'] ?? null,
      fat_free_mass_kg: rm['FatFreeMass'] ?? null,
      muscle_mass_kg: rm['MuscleMass'] ?? null,
      bone_mass_kg: rm['BoneMass'] ?? null,
      water_mass_kg: rm['WaterMass'] ?? null,
      visceral_fat_rating: rm['VisceralFatRating'] ?? null,
      bmr_kcal: bmrKcal,
      metabolic_age: rm['MetabolicAge'] ? Math.round(rm['MetabolicAge']) : null,
      bmi: rm['BodyMassIndex'] ?? null,
      raw_metrics_json: JSON.stringify(rm)
    });
  }

  // Return sorted chronologically
  return sessions.sort((a, b) => a.scan_datetime.localeCompare(b.scan_datetime));
}
