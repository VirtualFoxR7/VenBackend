// Resumen: Protege las rutas de creación, bloqueo y desbloqueo de posadas con authMiddleware dejando públicas las consultas de lectura.
const express = require('express');
const router = express.Router();
const InnController = require('../controllers/innControllers');
const authMiddleware = require('../middlewares/authMiddleware');

router.get('/inns', InnController.list);
router.get('/inns/:id', InnController.getOne);
router.post('/inns', authMiddleware, InnController.create);

router.delete('/inns/:id', authMiddleware, InnController.block);
router.patch('/inns/:id/unblock', authMiddleware, InnController.unblock);

module.exports = router;