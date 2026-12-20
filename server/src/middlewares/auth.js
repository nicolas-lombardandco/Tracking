import crypto from 'node:crypto';
import { loadEnv } from '../config/env.js';

loadEnv();

// Seules ces routes API restent accessibles sans jeton administrateur.
//
// `/api/health` est interrogé par le health-check Docker et par les sondes
// externes : le rendre privé rendrait le conteneur "unhealthy" et
// casserait la supervision.
//
// Tout le reste de l'API — y compris les lectures GET — exige le jeton :
// les repas, les sports, les scans Boditrax et les analyses révèlent des
// données de santé personnelles qui ne doivent pas être lisibles par
// quiconque connaît l'URL.
//
// Les fichiers statiques et les routes du SPA (hors `/api`) ne sont PAS
// concernés : ils restent publics, sinon le navigateur ne pourrait pas
// charger le bundle JavaScript ni afficher l'écran de connexion.
const PUBLIC_API_PATHS = new Set(['/api/health']);

export function safeCompare(providedToken, secretToken) {
  if (typeof providedToken !== 'string' || typeof secretToken !== 'string') {
    return false;
  }
  const hashProvided = crypto.createHash('sha256').update(providedToken).digest();
  const hashSecret = crypto.createHash('sha256').update(secretToken).digest();
  return crypto.timingSafeEqual(hashProvided, hashSecret);
}

export function isPublicRequest(req) {
  // Préflight CORS : jamais bloqué, sinon le navigateur refuse l'appel.
  if (req.method === 'OPTIONS') {
    return true;
  }

  // Ressources du client (assets, index.html, routes du SPA) : publiques.
  // Elles ne contiennent aucune donnée personnelle et l'application doit
  // pouvoir se charger pour présenter l'écran de connexion.
  if (!req.path.startsWith('/api')) {
    return true;
  }

  // Comparaison insensible à la barre finale : `/api/health` et
  // `/api/health/` doivent être traités identiquement.
  const normalized = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
  return PUBLIC_API_PATHS.has(normalized);
}

export function authMiddleware(req, res, next) {
  if (isPublicRequest(req)) {
    return next();
  }

  const authHeader = req.headers.authorization;
  const adminSecret = process.env.ADMIN_SECRET;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: true,
      message: 'Accès non autorisé : jeton administrateur invalide ou manquant.',
      code: 'UNAUTHORIZED'
    });
  }

  const token = authHeader.substring(7).trim();

  if (!safeCompare(token, adminSecret)) {
    return res.status(401).json({
      error: true,
      message: 'Accès non autorisé : jeton administrateur invalide ou manquant.',
      code: 'UNAUTHORIZED'
    });
  }

  next();
}
