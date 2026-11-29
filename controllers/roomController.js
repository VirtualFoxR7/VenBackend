// Resumen: Agrega el método unblock a InnController para reactivar una posada y sus bienes asociados mediante InnModel.unblockById.
const InnModel = require('../models/innModel');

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