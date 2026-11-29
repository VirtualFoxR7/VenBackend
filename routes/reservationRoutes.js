// Resumen: Registra en el router de reservas las rutas GET /reservations, GET /reservations/:id y PATCH /reservations/:id/status protegidas con authMiddleware junto a disponibilidad y creación.
const express = require('express');
const router = express.Router();
const ReservationController = require('../controllers/reservationController');
const authMiddleware = require('../middlewares/authMiddleware');

router.get('/reservations/availability', ReservationController.checkAvailability);
router.get('/reservations', authMiddleware, ReservationController.list);
router.get('/reservations/:id', authMiddleware, ReservationController.getById);
router.post('/reservations', authMiddleware, ReservationController.create);
router.patch('/reservations/:id/status', authMiddleware, ReservationController.updateStatus);

module.exports = router;