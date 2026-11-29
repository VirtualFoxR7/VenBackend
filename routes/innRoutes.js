// Resumen: Registra la ruta PATCH para desbloquear una posada en el router de Express vinculándola con InnController.unblock.
const express = require('express');
const router = express.Router();
const InnController = require('../controllers/innControllers');

router.get('/inns', InnController.list);
router.get('/inns/:id', InnController.getOne);
router.post('/inns', InnController.create);

router.delete('/inns/:id', InnController.block);
router.patch('/inns/:id/unblock', InnController.unblock);

module.exports = router;