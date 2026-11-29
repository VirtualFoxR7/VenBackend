// Resumen: Registra la ruta PATCH /vehicles/:id/unblock en el router de vehículos para desbloquear vehículos mediante VehicleController.unblock.
const express = require('express');
const router = express.Router();
const VehicleController = require('../controllers/vehicleController');

router.get('/vehicles', VehicleController.list);
router.get('/vehicles/:id', VehicleController.getOne);
router.get('/inns/:innId/vehicles', VehicleController.getByInn);
router.post('/vehicles', VehicleController.create);

router.delete('/vehicles/:id', VehicleController.block);
router.patch('/vehicles/:id/unblock', VehicleController.unblock);

module.exports = router;