// Resumen: Registra la ruta PATCH /rooms/:id/unblock en el router de habitaciones para desbloquear habitaciones mediante RoomController.unblock.
const express = require('express');
const router = express.Router();
const RoomController = require('../controllers/roomController');

router.get('/rooms', RoomController.list);
router.get('/rooms/:id', RoomController.getOne);
router.get('/inns/:innId/rooms', RoomController.getByInn);
router.post('/rooms', RoomController.create);

router.delete('/rooms/:id', RoomController.block);
router.patch('/rooms/:id/unblock', RoomController.unblock);

module.exports = router;