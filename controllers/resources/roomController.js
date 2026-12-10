// Resumen: Incorpora setStatus y toggleStatus en RoomController para actualizar o alternar status de habitaciones según propiedad o rol administrador.
const RoomModel = require('../../models/resources/roomModel');

const isAdminUser = (user) =>
    String(user?.profile_type ?? '').trim().toLowerCase() === 'administrador';

const parseStatusFlag = (value) => {
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'number' && (value === 1 || value === 0)) return value;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === '1' || normalized === 'true' || normalized === 'active' || normalized === 'available') {
            return 1;
        }
        if (normalized === '0' || normalized === 'false' || normalized === 'inactive' || normalized === 'unavailable') {
            return 0;
        }
    }
    return null;
};

const RoomController = {
    async list(req, res) {
        try {
            const data = await RoomModel.getAll();
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener habitaciones:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async getOne(req, res) {
        try {
            const { id } = req.params;
            const data = await RoomModel.getById(id);

            if (!data) {
                return res.status(404).json({ success: false, message: 'Habitación no encontrada' });
            }

            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async getByInn(req, res) {
        try {
            const { innId } = req.params;
            const data = await RoomModel.getByInnId(innId);
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener habitaciones de la posada:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async create(req, res) {
        try {
            const {
                room_number,
                type,
                quality,
                image_url,
                images,
                description,
                price,
                capacity,
                inn_id,
                status,
                block
            } = req.body;

            if (!room_number || price === undefined || price === null || !inn_id) {
                return res.status(400).json({
                    success: false,
                    message: 'El número de habitación, el precio y el identificador de la posada son obligatorios'
                });
            }

            const createdRoom = await RoomModel.create({
                room_number,
                type,
                quality,
                image_url,
                images,
                description,
                price,
                capacity,
                inn_id,
                status,
                block
            });

            res.status(201).json({
                success: true,
                message: 'Habitación creada con éxito',
                data: createdRoom
            });
        } catch (error) {
            console.error('Error al crear la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async setStatus(req, res) {
        try {
            const { id } = req.params;
            const actorId = req.user?.id || req.body?.user_id;
            const adminAccess = isAdminUser(req.user);

            if (!actorId && !adminAccess) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para cambiar el estatus de la habitación'
                });
            }

            const parsedStatus = parseStatusFlag(req.body?.status);
            if (parsedStatus === null) {
                return res.status(400).json({
                    success: false,
                    message: 'El campo status debe ser 0 o 1'
                });
            }

            const result = await RoomModel.setStatusById(id, {
                status: parsedStatus,
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Habitación no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para cambiar el estatus de esta habitación'
                });
            }

            res.json({
                success: true,
                message: 'Estatus de la habitación actualizado con éxito',
                data: result.data ?? { id: Number(id), status: parsedStatus }
            });
        } catch (error) {
            console.error('Error al actualizar el estatus de la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async toggleStatus(req, res) {
        try {
            const { id } = req.params;
            const actorId = req.user?.id || req.body?.user_id;
            const adminAccess = isAdminUser(req.user);

            if (!actorId && !adminAccess) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para alternar el estatus de la habitación'
                });
            }

            const result = await RoomModel.toggleStatusById(id, {
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Habitación no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para alternar el estatus de esta habitación'
                });
            }

            res.json({
                success: true,
                message: 'Estatus de la habitación alternado con éxito',
                data: result.data
            });
        } catch (error) {
            console.error('Error al alternar el estatus de la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async block(req, res) {
        try {
            const { id } = req.params;
            const ownerId = req.user?.id || req.body?.user_id;

            if (!ownerId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para bloquear la habitación'
                });
            }

            const result = await RoomModel.blockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Habitación no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para bloquear esta habitación'
                });
            }

            res.json({
                success: true,
                message: 'Habitación bloqueada con éxito'
            });
        } catch (error) {
            console.error('Error al bloquear la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async unblock(req, res) {
        try {
            const { id } = req.params;
            const ownerId = req.user?.id || req.body?.user_id;

            if (!ownerId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para desbloquear la habitación'
                });
            }

            const result = await RoomModel.unblockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Habitación no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para desbloquear esta habitación'
                });
            }

            res.json({
                success: true,
                message: 'Habitación desbloqueada con éxito'
            });
        } catch (error) {
            console.error('Error al desbloquear la habitación:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    }
};

module.exports = RoomController;