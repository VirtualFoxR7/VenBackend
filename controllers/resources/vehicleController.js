// Resumen: Añade setStatus y toggleStatus en VehicleController para cambiar o alternar status de vehículos según propiedad o rol administrador.
const VehicleModel = require('../../models/resources/vehicleModel');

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

const VehicleController = {
    async list(req, res) {
        try {
            const data = await VehicleModel.getAll();
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener vehículos:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async getOne(req, res) {
        try {
            const { id } = req.params;
            const data = await VehicleModel.getById(id);

            if (!data) {
                return res.status(404).json({ success: false, message: 'Vehículo no encontrado' });
            }

            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener el vehículo:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async getByInn(req, res) {
        try {
            const { innId } = req.params;
            const data = await VehicleModel.getByInnId(innId);
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener vehículos de la posada:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    },

    async create(req, res) {
        try {
            const {
                inn_id,
                type,
                brand,
                description,
                price,
                capacity,
                year,
                model,
                registration_plate,
                image_url,
                images,
                status,
                block
            } = req.body;

            if (!inn_id || price === undefined || price === null) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador de la posada y el precio son obligatorios'
                });
            }

            const createdVehicle = await VehicleModel.create({
                inn_id,
                type,
                brand,
                description,
                price,
                capacity,
                year,
                model,
                registration_plate,
                image_url,
                images,
                status,
                block
            });

            res.status(201).json({
                success: true,
                message: 'Vehículo creado con éxito',
                data: createdVehicle
            });
        } catch (error) {
            console.error('Error al crear el vehículo:', error);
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
                    message: 'El identificador del usuario es obligatorio para cambiar el estatus del vehículo'
                });
            }

            const parsedStatus = parseStatusFlag(req.body?.status);
            if (parsedStatus === null) {
                return res.status(400).json({
                    success: false,
                    message: 'El campo status debe ser 0 o 1'
                });
            }

            const result = await VehicleModel.setStatusById(id, {
                status: parsedStatus,
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Vehículo no encontrado'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para cambiar el estatus de este vehículo'
                });
            }

            res.json({
                success: true,
                message: 'Estatus del vehículo actualizado con éxito',
                data: result.data ?? { id: Number(id), status: parsedStatus }
            });
        } catch (error) {
            console.error('Error al actualizar el estatus del vehículo:', error);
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
                    message: 'El identificador del usuario es obligatorio para alternar el estatus del vehículo'
                });
            }

            const result = await VehicleModel.toggleStatusById(id, {
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Vehículo no encontrado'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para alternar el estatus de este vehículo'
                });
            }

            res.json({
                success: true,
                message: 'Estatus del vehículo alternado con éxito',
                data: result.data
            });
        } catch (error) {
            console.error('Error al alternar el estatus del vehículo:', error);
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
                    message: 'El identificador del usuario es obligatorio para bloquear el vehículo'
                });
            }

            const result = await VehicleModel.blockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Vehículo no encontrado'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para bloquear este vehículo'
                });
            }

            res.json({
                success: true,
                message: 'Vehículo bloqueado con éxito'
            });
        } catch (error) {
            console.error('Error al bloquear el vehículo:', error);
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
                    message: 'El identificador del usuario es obligatorio para desbloquear el vehículo'
                });
            }

            const result = await VehicleModel.unblockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Vehículo no encontrado'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para desbloquear este vehículo'
                });
            }

            res.json({
                success: true,
                message: 'Vehículo desbloqueado con éxito'
            });
        } catch (error) {
            console.error('Error al desbloquear el vehículo:', error);
            res.status(500).json({ success: false, error: 'Error interno del servidor' });
        }
    }
};

module.exports = VehicleController;