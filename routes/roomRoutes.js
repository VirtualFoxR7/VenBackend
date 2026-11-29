// Resumen: Aplica authMiddleware a las rutas de creación, bloqueo y desbloqueo de habitaciones en roomRoutes.js, dejando públicas las consultas de lectura.
const express = require('express');
const router = express.Router();
const RoomController = require('../controllers/roomController');
const authMiddleware = require('../middlewares/authMiddleware');

router.get('/rooms', RoomController.list);
router.get('/rooms/:id', RoomController.getOne);
router.get('/inns/:innId/rooms', RoomController.getByInn);
router.post('/rooms', authMiddleware, RoomController.create);

router.delete('/rooms/:id', authMiddleware, RoomController.block);
router.patch('/rooms/:id/unblock', authMiddleware, RoomController.unblock);

module.exports = router;