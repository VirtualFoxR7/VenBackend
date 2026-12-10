// Resumen: Añade rutas convencionales para actualizar y alternar el estatus de posadas propias manteniendo intactas las rutas existentes.
const express = require('express');
const router = express.Router();
const InnController = require('../../controllers/resources/innControllers');
const authMiddleware = require('../../middlewares/authMiddleware');

router.get('/inns', InnController.list);
router.get('/inns/:id', InnController.getOne);
router.post('/inns', authMiddleware, InnController.create);

router.patch('/inns/:id/status', authMiddleware, InnController.setStatus);
router.patch('/inns/:id/toggle-status', authMiddleware, InnController.toggleStatus);

router.delete('/inns/:id', authMiddleware, InnController.block);
router.patch('/inns/:id/unblock', authMiddleware, InnController.unblock);

module.exports = router;