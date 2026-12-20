import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { makeTempDbPath, removeTempDb } from '../../test-utils/tempDb.js';
import { runMigrations } from '../../database/migrate.js';

const adminSecret = 'test_secret';
const tempDbPath = makeTempDbPath('temp_health_auth_db.db');

// Le secret d'administration est imposé AVANT l'import de `app.js` : le
// middleware le lit au moment de la requête. Le test ne doit dépendre ni du
// `.env` local ni du secret de production.
process.env.ADMIN_SECRET = adminSecret;
// Base temporaire : ce test ne touche pas la base de production.
process.env.DB_PATH = tempDbPath;

const { default: app } = await import('../../app.js');

// Les hooks sont déclarés au niveau du fichier, pas dans un `describe` :
// en Vitest, le `afterAll` d'un `describe` s'exécute avant le `describe`
// suivant, ce qui supprimerait la base entre les deux blocs de tests.
beforeAll(() => {
  // Schéma complet : les lectures de scans Boditrax exigent la table
  // `body_scans`, absente d'une base vide. La base est nettoyée avant
  // migration pour que le test soit rejouable sans état résiduel.
  removeTempDb(tempDbPath);
  runMigrations(tempDbPath);
});

afterAll(() => {
  removeTempDb(tempDbPath);
});

describe('Health and Auth Endpoints', () => {
  it('GET /api/health should be publicly accessible without token', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timestamp).toBeDefined();
  });

  it('GET /api/health should stay accessible with a trailing slash', async () => {
    const res = await request(app).get('/api/health/');
    expect(res.status).toBe(200);
  });

  it('POST /api/auth/verify without token should return 401', async () => {
    const res = await request(app).post('/api/auth/verify');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe(true);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/auth/verify with invalid token should return 401', async () => {
    const res = await request(app)
      .post('/api/auth/verify')
      .set('Authorization', 'Bearer wrong_token');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe(true);
  });

  it('POST /api/auth/verify with valid token should return 200 { valid: true }', async () => {
    const res = await request(app)
      .post('/api/auth/verify')
      .set('Authorization', `Bearer ${adminSecret}`);
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
  });
});

describe('Lecture authentifiée des données de santé', () => {
  // Les lectures GET exposaient les repas, les sports, les scans Boditrax
  // et les analyses à quiconque connaissait l'URL. Elles exigent désormais
  // le jeton administrateur.

  it('GET /api/boditrax/scans without token should return 401', async () => {
    const res = await request(app).get('/api/boditrax/scans');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe(true);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/boditrax/scans with invalid token should return 401', async () => {
    const res = await request(app)
      .get('/api/boditrax/scans')
      .set('Authorization', 'Bearer wrong_token');
    expect(res.status).toBe(401);
  });

  it('GET /api/boditrax/scans with valid token should return 200', async () => {
    const res = await request(app)
      .get('/api/boditrax/scans')
      .set('Authorization', `Bearer ${adminSecret}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/meals without token should return 401', async () => {
    const res = await request(app).get('/api/meals?date=2026-08-15');
    expect(res.status).toBe(401);
  });

  it('GET /api/dashboard without token should return 401', async () => {
    const res = await request(app).get('/api/dashboard?start=2026-08-15&end=2026-08-15');
    expect(res.status).toBe(401);
  });

  it('GET /api/analytics/trends without token should return 401', async () => {
    const res = await request(app).get('/api/analytics/trends');
    expect(res.status).toBe(401);
  });

  it('OPTIONS preflight should never be blocked', async () => {
    const res = await request(app)
      .options('/api/boditrax/scans')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.status).not.toBe(401);
  });

  it('routes hors /api doivent rester publiques (assets et SPA)', async () => {
    // Le client (bundle JS, index.html) doit pouvoir se charger sans jeton,
    // sinon l'écran de connexion ne s'affiche jamais.
    const res = await request(app).get('/');
    expect(res.status).not.toBe(401);
  });
});
