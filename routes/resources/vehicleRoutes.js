// Resumen: Añade rutas convencionales para actualizar y alternar el estatus de vehículos propios manteniendo intactas las rutas ya existentes.
const express = require('express');
const router = express.Router();
const VehicleController = require('../../controllers/resources/vehicleController');
const authMiddleware = require('../../middlewares/authMiddleware');

router.get('/vehicles', VehicleController.list);
router.get('/vehicles/:id', VehicleController.getOne);
router.get('/inns/:innId/vehicles', VehicleController.getByInn);
router.post('/vehicles', authMiddleware, VehicleController.create);

router.patch('/vehicles/:id/status', authMiddleware, VehicleController.setStatus);
router.patch('/vehicles/:id/toggle-status', authMiddleware, VehicleController.toggleStatus);

router.delete('/vehicles/:id', authMiddleware, VehicleController.block);
router.patch('/vehicles/:id/unblock', authMiddleware, VehicleController.unblock);

module.exports = router;