import { Router } from 'express';
import {
  getCorrelationSeries,
  getMicronutrientsRadar,
  getMealDistribution,
  getClinicalDiagnostics
} from '../services/analyticsService.js';
import { getPralReport, getPralRatio } from '../services/pralService.js';
import { getTrendDeltas, todayInUserTimezone } from '../services/trendService.js';

const router = Router();

// GET /api/analytics/correlation?start=YYYY-MM-DD&end=YYYY-MM-DD
router.get('/analytics/correlation', (req, res, next) => {
  try {
    const today = new Date().toISOString().substring(0, 10);
    const start = req.query.start || today;
    const end = req.query.end || today;

    const data = getCorrelationSeries(start, end);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/radar?start=YYYY-MM-DD&end=YYYY-MM-DD
router.get('/analytics/radar', (req, res, next) => {
  try {
    const today = new Date().toISOString().substring(0, 10);
    const start = req.query.start || today;
    const end = req.query.end || today;

    const data = getMicronutrientsRadar(start, end);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/meal-distribution?start=YYYY-MM-DD&end=YYYY-MM-DD
router.get('/analytics/meal-distribution', (req, res, next) => {
  try {
    const today = new Date().toISOString().substring(0, 10);
    const start = req.query.start || today;
    const end = req.query.end || today;

    const data = getMealDistribution(start, end);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/diagnostics?start=YYYY-MM-DD&end=YYYY-MM-DD
router.get('/analytics/diagnostics', (req, res, next) => {
  try {
    const today = new Date().toISOString().substring(0, 10);
    const start = req.query.start || today;
    const end = req.query.end || today;

    const data = getClinicalDiagnostics(start, end);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/pral?start=YYYY-MM-DD&end=YYYY-MM-DD
// Endpoint dédié : rapport PRAL complet (score, intervalle d'incertitude,
// journées valides/exclues, qualité des données, provenance des donneurs).
router.get('/analytics/pral', (req, res, next) => {
  try {
    const today = new Date().toISOString().substring(0, 10);
    const start = req.query.start || today;
    const end = req.query.end || today;

    const report = getPralReport(start, end);
    const ratio = getPralRatio(start, end);
    res.json({ ...report, ratio });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/trends?end=YYYY-MM-DD
// Deltas point-à-point (fin de fenêtre − début de fenêtre) pour tous les
// indicateurs, sur les fenêtres 7j / 30j / 90j / 1 an.
// `end` par défaut = date du jour en Europe/Paris (le conteneur tourne en UTC).
router.get('/analytics/trends', (req, res, next) => {
  try {
    const end = req.query.end || todayInUserTimezone();

    const data = getTrendDeltas(end);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;

