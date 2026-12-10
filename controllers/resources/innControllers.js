// Resumen: Incorpora setStatus y toggleStatus en InnController para cambiar o alternar status de posadas según propiedad o rol administrador.
const InnModel = require('../../models/resources/innModel');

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

const InnController = {
    async list(req, res) {
        try {
            const data = await InnModel.getAll();
            res.json({ success: true, data });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al obtener posadas' });
        }
    },

    async getOne(req, res) {
        try {
            const { id } = req.params;
            const data = await InnModel.getById(id);

            if (!data) {
                return res.status(404).json({ success: false, message: 'No encontrado' });
            }

            res.json({ success: true, data });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al obtener la posada' });
        }
    },

    async create(req, res) {
        try {
            const {
                name,
                description,
                image_url,
                images,
                status,
                email,
                phone,
                user_id,
                block,
                quality,
                state_id,
                municipality_id,
                parish_id,
                category_id
            } = req.body;

            const ownerId = req.user?.id || user_id;

            if (!name || !ownerId) {
                return res.status(400).json({
                    success: false,
                    message: 'El nombre de la posada y el identificador del usuario son obligatorios'
                });
            }

            const createdInn = await InnModel.create({
                name,
                description,
                image_url,
                images,
                status,
                email,
                phone,
                user_id: ownerId,
                block,
                quality,
                state_id,
                municipality_id,
                parish_id,
                category_id
            });

            res.status(201).json({
                success: true,
                message: 'Posada creada con éxito',
                data: createdInn
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al crear la posada' });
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
                    message: 'El identificador del usuario es obligatorio para cambiar el estatus de la posada'
                });
            }

            const parsedStatus = parseStatusFlag(req.body?.status);
            if (parsedStatus === null) {
                return res.status(400).json({
                    success: false,
                    message: 'El campo status debe ser 0 o 1'
                });
            }

            const result = await InnModel.setStatusById(id, {
                status: parsedStatus,
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Posada no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para cambiar el estatus de esta posada'
                });
            }

            res.json({
                success: true,
                message: 'Estatus de la posada actualizado con éxito',
                data: result.data ?? { id: Number(id), status: parsedStatus }
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al actualizar el estatus de la posada' });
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
                    message: 'El identificador del usuario es obligatorio para alternar el estatus de la posada'
                });
            }

            const result = await InnModel.toggleStatusById(id, {
                actorUserId: actorId,
                isAdmin: adminAccess
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Posada no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para alternar el estatus de esta posada'
                });
            }

            res.json({
                success: true,
                message: 'Estatus de la posada alternado con éxito',
                data: result.data
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al alternar el estatus de la posada' });
        }
    },

    async block(req, res) {
        try {
            const { id } = req.params;
            const ownerId = req.user?.id || req.body?.user_id;

            if (!ownerId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para bloquear la posada'
                });
            }

            const result = await InnModel.blockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Posada no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para bloquear esta posada'
                });
            }

            res.json({
                success: true,
                message: 'Posada y recursos asociados bloqueados con éxito'
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al bloquear la posada' });
        }
    },

    async unblock(req, res) {
        try {
            const { id } = req.params;
            const ownerId = req.user?.id || req.body?.user_id;

            if (!ownerId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio para desbloquear la posada'
                });
            }

            const result = await InnModel.unblockById(id, ownerId);

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: 'Posada no encontrada'
                });
            }

            if (result.forbidden) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para desbloquear esta posada'
                });
            }

            res.json({
                success: true,
                message: 'Posada y recursos asociados desbloqueados con éxito'
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, error: 'Error al desbloquear la posada' });
        }
    }
};

module.exports = InnController;