import { describe, it, expect } from 'vitest';
import { parseBoditraxCsv, parseFrenchDate, parseIsoDateTime } from '../boditraxParser.js';

describe('Boditrax Parser Unit Tests', () => {
  it('should parse French date/time strings correctly into ISO dates', () => {
    const res = parseFrenchDate('13/08/2026 04:51:20');
    expect(res).toEqual({
      isoDate: '2026-08-13',
      isoDateTime: '2026-08-13 04:51:20'
    });
  });

  it('should reconstitute split French decimal numbers and convert BMR kJ to kcal', () => {
    const sampleCsv = `
User Details
Email,FirstName LastName,DateOfBirth,Gender
placeholder@example.invalid,Nicolas,LOMBARD,14/02/1988 00:00:00,Male
User Scan Details
BodyMetricTypeId,Value,CreatedDate
FatMass,26,6,13/08/2026 04:51:20
BodyWeight,103,1,13/08/2026 04:51:20
MetabolicAge,51,13/08/2026 04:51:20
BasalMetabolicRatekJ,9519,13/08/2026 04:51:20
User Login Details
    `;

    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions.length).toBe(1);
    const session = sessions[0];
    expect(session.scan_datetime).toBe('2026-08-13 04:51:20');
    expect(session.weight_kg).toBe(103.1);
    expect(session.fat_mass_kg).toBe(26.6);
    expect(session.metabolic_age).toBe(51);
    // 9519 kJ / 4.184 = 2275 kcal
    expect(session.bmr_kcal).toBe(2275);
  });

  it('should parse ISO timestamps and normalise missing seconds to 00', () => {
    expect(parseIsoDateTime('2026-12-20 08:59')).toEqual({
      isoDate: '2026-12-20',
      isoDateTime: '2026-12-20 08:59:00'
    });
    expect(parseIsoDateTime('2026-12-20 08:59:33')).toEqual({
      isoDate: '2026-12-20',
      isoDateTime: '2026-12-20 08:59:33'
    });
    expect(parseIsoDateTime('pas une date')).toBeNull();
    expect(parseIsoDateTime(null)).toBeNull();
  });

  it('should parse the ISO export format (ScanTimeUtc,Measurement,Value)', () => {
    const sampleCsv = `
User Details
Email,FirstName,LastName,DateOfBirth,SexAtBirth
placeholder@example.invalid,Nicolas,LOMBARD,14/02/1988 00:00:00,Male

User Physique Details
HeightCm,RecentClothesWeightKg,ChestCm,WaistCm,ShoeSize,ActivityLevel
175.00,1.00,,,,3

User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,BodyWeight,90.100
2026-12-20 08:59,FatMass,17.700
2026-12-20 08:59,FatFreeMass,72.400
2026-12-20 08:59,MuscleMass,68.800
2026-12-20 08:59,BoneMass,3.600
2026-12-20 08:59,WaterMass,50.600
2026-12-20 08:59,BodyMassIndex,29.400
2026-12-20 08:59,VisceralFatRating,8.000
2026-12-20 08:59,BasalMetabolicRatekJ,8853.000
2026-12-20 08:59,MetabolicAge,33.000
2026-12-20 08:59,Age,38.000
2026-12-20 08:59,Height,175.000
User Login Details
TimeUtc,App,IpAddress,Failed
2026-12-20 09:05,boditrax.mobile.app,192.168.0.1,No
    `;

    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions.length).toBe(1);
    const session = sessions[0];
    expect(session.scan_datetime).toBe('2026-12-20 08:59:00');
    expect(session.scan_date).toBe('2026-12-20');
    expect(session.weight_kg).toBeCloseTo(90.1, 2);
    expect(session.fat_mass_kg).toBeCloseTo(17.7, 2);
    expect(session.fat_free_mass_kg).toBeCloseTo(72.4, 2);
    expect(session.muscle_mass_kg).toBeCloseTo(68.8, 2);
    expect(session.bone_mass_kg).toBeCloseTo(3.6, 2);
    expect(session.water_mass_kg).toBeCloseTo(50.6, 2);
    expect(session.bmi).toBeCloseTo(29.4, 2);
    expect(session.visceral_fat_rating).toBe(8);
    expect(session.metabolic_age).toBe(33);
    // 8853 kJ / 4.184 = 2116 kcal
    expect(session.bmr_kcal).toBe(2116);
  });

  it('should not mix the ISO scan section with the login details section', () => {
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,BodyWeight,90.100
User Login Details
TimeUtc,App,IpAddress,Failed
2026-12-20 09:05,boditrax.mobile.app,192.168.0.1,No
2026-12-20 09:06,,198.51.100.42,No
    `;

    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions.length).toBe(1);
    const raw = JSON.parse(sessions[0].raw_metrics_json);
    expect(Object.keys(raw)).toEqual(['BodyWeight']);
  });

  it('should handle corrupted or empty CSV input gracefully', () => {
    expect(parseBoditraxCsv(null)).toEqual([]);
    expect(parseBoditraxCsv('')).toEqual([]);
    expect(parseBoditraxCsv('random text without scan details')).toEqual([]);
  });

  it('should detect the ISO format regardless of case and surrounding spaces', () => {
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,BodyWeight,90.100
    `;
    expect(parseBoditraxCsv(sampleCsv)).toHaveLength(1);

    const lowerCase = `
User Scan Details
scantimeutc,measurement,value
2026-12-20 08:59,BodyWeight,90.100
    `;
    expect(parseBoditraxCsv(lowerCase)).toHaveLength(1);
  });

  it('should accept an ISO timestamp using the T separator', () => {
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20T08:59,BodyWeight,90.100
    `;
    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].scan_datetime).toBe('2026-12-20 08:59:00');
  });

  it('should parse a CRLF (Windows) CSV', () => {
    const sampleCsv = [
      'User Scan Details',
      'ScanTimeUtc,Measurement,Value',
      '2026-12-20 08:59,BodyWeight,90.100'
    ].join('\r\n');
    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].weight_kg).toBeCloseTo(90.1, 2);
  });

  it('should regroup several metrics sharing the same ISO timestamp', () => {
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,BodyWeight,90.100
2026-12-20 08:59,FatMass,17.700
    `;
    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].weight_kg).toBeCloseTo(90.1, 2);
    expect(sessions[0].fat_mass_kg).toBeCloseTo(17.7, 2);
  });

  it('should keep a negative measurement (phase angle)', () => {
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,PhaseAngleLeftArm,-7.200
    `;
    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions).toHaveLength(1);
    const raw = JSON.parse(sessions[0].raw_metrics_json);
    expect(raw.PhaseAngleLeftArm).toBeCloseTo(-7.2, 2);
  });

  it('should not truncate an ISO value whose decimal separator is a French comma', () => {
    // Le séparateur décimal français scinde la valeur sur deux colonnes :
    // sans traitement, « 90,100 » serait lu 90 au lieu de 90.1.
    const sampleCsv = `
User Scan Details
ScanTimeUtc,Measurement,Value
2026-12-20 08:59,BodyWeight,90,100
    `;
    const sessions = parseBoditraxCsv(sampleCsv);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].weight_kg).toBeCloseTo(90.1, 2);
  });

  it('should return no session for an unknown scan header instead of guessing', () => {
    // Format inconnu : le parseur ne doit rien inventer. C'est le cas qui
    // a produit le bug : un nouveau format Boditrax était ignoré en silence.
    const sampleCsv = `
User Scan Details
ScanTimestamp,Metric,Val
2026-12-20 08:59,BodyWeight,90.100
    `;
    expect(parseBoditraxCsv(sampleCsv)).toEqual([]);
  });

  it('should return no session when the scan section is missing', () => {
    const sampleCsv = `
User Details
Email,FirstName,LastName
a,b,c
    `;
    expect(parseBoditraxCsv(sampleCsv)).toEqual([]);
  });
});
