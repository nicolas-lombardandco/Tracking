import { Router } from 'express';
import multer from 'multer';
import { importBoditraxData, getAllScans } from '../services/boditraxService.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// POST /api/boditrax/upload
router.post('/boditrax/upload', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: true, message: 'Aucun fichier CSV fourni.' });
    }

    const csvContent = req.file.buffer.toString('utf8');
    const result = importBoditraxData(csvContent);

    // Un fichier qui ne contient AUCUNE session exploitable ne doit PAS être
    // rapporté comme un succès : c'est exactement ce qui a masqué le
    // changement de format Boditrax (l'insertion de 0 ligne passait pour
    // une importation réussie). Le client et l'API doivent le voir.
    if (result.totalDetected === 0) {
      return res.status(422).json({
        success: false,
        error: true,
        message: 'Aucune session Boditrax détectée dans le fichier. Le format d\'export a peut-être changé : vérifiez que la section "User Scan Details" est présente et que son en-tête est connu ("ScanTimeUtc,Measurement,Value" ou "BodyMetricTypeId,Value,CreatedDate").',
        result
      });
    }

    res.json({
      success: true,
      message: `Importation réussie : ${result.inserted} nouveaux scans insérés, ${result.duplicatesIgnored} doublons ignorés.`,
      result
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/boditrax/scans
router.get('/boditrax/scans', (req, res) => {
  const scans = getAllScans();
  res.json(scans);
});

export default router;
