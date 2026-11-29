// Resumen: Protege las rutas de creación, bloqueo y desbloqueo de vehículos con authMiddleware y conserva públicas las rutas de lectura.
const express = require('express');
const router = express.Router();
const VehicleController = require('../controllers/vehicleController');
const authMiddleware = require('../middlewares/authMiddleware');

router.get('/vehicles', VehicleController.list);
router.get('/vehicles/:id', VehicleController.getOne);
router.get('/inns/:innId/vehicles', VehicleController.getByInn);
router.post('/vehicles', authMiddleware, VehicleController.create);

router.delete('/vehicles/:id', authMiddleware, VehicleController.block);
router.patch('/vehicles/:id/unblock', authMiddleware, VehicleController.unblock);

module.exports = router;