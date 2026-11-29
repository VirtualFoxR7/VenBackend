// Resumen: Define auditModel.js con record, list y getById adaptados a las columnas y tipos de la tabla audit_log en venbooking.
const db = require('../config/db');

function parseMaybeJson(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return String(value);
    }
}

function serializeData(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value;
    return JSON.stringify(value);
}

const auditModel = {
    async record({ userId, tableName, action, affectedId, oldData = null, newData = null }) {
        const numericUserId = Number(userId);
        const numericAffectedId = Number(affectedId);

        if (!numericUserId || !numericAffectedId || !tableName || !action) {
            return null;
        }

        const [result] = await db.query(
            `INSERT INTO audit_log (user_id, table_name, action, affected_id, old_data, new_data)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                numericUserId,
                String(tableName),
                String(action),
                numericAffectedId,
                serializeData(oldData),
                serializeData(newData)
            ]
        );

        return result.insertId;
    },

    async list({ tableName, affectedId, action, userId, fromDate, toDate, limit = 50, offset = 0 } = {}) {
        const conditions = [];
        const params = [];

        if (tableName) {
            conditions.push('table_name = ?');
            params.push(String(tableName));
        }

        if (affectedId !== undefined && affectedId !== null && affectedId !== '') {
            conditions.push('affected_id = ?');
            params.push(Number(affectedId));
        }

        if (action) {
            conditions.push('action = ?');
            params.push(String(action));
        }

        if (userId !== undefined && userId !== null && userId !== '') {
            conditions.push('user_id = ?');
            params.push(Number(userId));
        }

        if (fromDate) {
            conditions.push('action_timestamp >= ?');
            params.push(String(fromDate));
        }

        if (toDate) {
            conditions.push('action_timestamp <= ?');
            params.push(String(toDate));
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
        const safeOffset = Math.max(Number(offset) || 0, 0);

        const [rows] = await db.query(
            `SELECT id, user_id, table_name, action, affected_id, action_timestamp, old_data, new_data
             FROM audit_log
             ${whereClause}
             ORDER BY action_timestamp DESC, id DESC
             LIMIT ? OFFSET ?`,
            [...params, safeLimit, safeOffset]
        );

        return rows.map((row) => ({
            ...row,
            old_data_parsed: parseMaybeJson(row.old_data),
            new_data_parsed: parseMaybeJson(row.new_data)
        }));
    },

    async getById(id) {
        const numericId = Number(id);
        if (!numericId) return null;

        const [rows] = await db.query(
            `SELECT id, user_id, table_name, action, affected_id, action_timestamp, old_data, new_data
             FROM audit_log
             WHERE id = ?
             LIMIT 1`,
            [numericId]
        );

        if (!rows || rows.length === 0) return null;

        const row = rows[0];
        return {
            ...row,
            old_data_parsed: parseMaybeJson(row.old_data),
            new_data_parsed: parseMaybeJson(row.new_data)
        };
    }
};

module.exports = auditModel;