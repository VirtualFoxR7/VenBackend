// Resumen: Incorpora rutas convencionales para actualizar y alternar el estatus de habitaciones propias conservando intactas las demás rutas de roomRoutes.js.
const express = require('express');
const router = express.Router();
const RoomController = require('../../controllers/resources/roomController');
const authMiddleware = require('../../middlewares/authMiddleware');

router.get('/rooms', RoomController.list);
router.get('/rooms/:id', RoomController.getOne);
router.get('/inns/:innId/rooms', RoomController.getByInn);
router.post('/rooms', authMiddleware, RoomController.create);

router.patch('/rooms/:id/status', authMiddleware, RoomController.setStatus);
router.patch('/rooms/:id/toggle-status', authMiddleware, RoomController.toggleStatus);

router.delete('/rooms/:id', authMiddleware, RoomController.block);
router.patch('/rooms/:id/unblock', authMiddleware, RoomController.unblock);

module.exports = router;