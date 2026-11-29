// Resumen: Define auditController.js con list y getOne para consultar y filtrar los registros de auditoría de audit_log mediante auditModel.
const auditModel = require('../models/auditModel');

const auditController = {
    async list(req, res) {
        try {
            const {
                table_name,
                affected_id,
                action,
                user_id,
                from_date,
                to_date,
                limit,
                offset
            } = req.query;

            const data = await auditModel.list({
                tableName: table_name,
                affectedId: affected_id,
                action,
                userId: user_id,
                fromDate: from_date,
                toDate: to_date,
                limit,
                offset
            });

            return res.json({
                success: true,
                count: data.length,
                data
            });
        } catch (error) {
            console.error('Error al obtener registros de auditoría:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async getOne(req, res) {
        try {
            const { id } = req.params;
            const numericId = Number(id);

            if (!numericId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del registro de auditoría no es válido'
                });
            }

            const data = await auditModel.getById(numericId);

            if (!data) {
                return res.status(404).json({
                    success: false,
                    message: 'Registro de auditoría no encontrado'
                });
            }

            return res.json({
                success: true,
                data
            });
        } catch (error) {
            console.error('Error al obtener el registro de auditoría:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    }
};

module.exports = auditController;