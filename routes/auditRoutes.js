// Resumen: Protege las rutas de auditoría en auditRoutes.js con authMiddleware para exigir un token JWT válido.
const express = require('express');
const router = express.Router();
const auditController = require('../controllers/auditController');
const authMiddleware = require('../middlewares/authMiddleware');

router.get('/audit-logs', authMiddleware, auditController.list);
router.get('/audit-logs/:id', authMiddleware, auditController.getOne);

module.exports = router;