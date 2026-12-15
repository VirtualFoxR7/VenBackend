// Resumen: Actualiza auditModel.js para incluir correo y nombre del usuario desde profile y una etiqueta descriptiva del elemento afectado sin modificar la estructura de audit_log.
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

function buildAffectedLabel(row, oldParsed, newParsed) {
    const data = newParsed && typeof newParsed === 'object'
        ? newParsed
        : oldParsed && typeof oldParsed === 'object'
            ? oldParsed
            : null;

    if (data) {
        if (data.email) return String(data.email);
        if (data.name) return String(data.name);
        if (data.room_number) return `Habitación ${data.room_number}`;
        if (data.model) {
            return data.brand ? `${data.brand} ${data.model}` : String(data.model);
        }
        if (data.registration_plate) return `Vehículo ${data.registration_plate}`;
        if (data.status) return `${row.table_name} (${data.status})`;
    }

    return row.table_name ? String(row.table_name) : 'Registro';
}

function enrichAuditRow(row) {
    const oldParsed = parseMaybeJson(row.old_data);
    const newParsed = parseMaybeJson(row.new_data);

    return {
        ...row,
        actor_email: row.actor_email || null,
        actor_name: [row.actor_first_name, row.actor_last_name].filter(Boolean).join(' ') || null,
        affected_label: buildAffectedLabel(row, oldParsed, newParsed),
        old_data_parsed: oldParsed,
        new_data_parsed: newParsed
    };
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
            conditions.push('al.table_name = ?');
            params.push(String(tableName));
        }

        if (affectedId !== undefined && affectedId !== null && affectedId !== '') {
            conditions.push('al.affected_id = ?');
            params.push(Number(affectedId));
        }

        if (action) {
            conditions.push('al.action = ?');
            params.push(String(action));
        }

        if (userId !== undefined && userId !== null && userId !== '') {
            conditions.push('al.user_id = ?');
            params.push(Number(userId));
        }

        if (fromDate) {
            conditions.push('al.action_timestamp >= ?');
            params.push(String(fromDate));
        }

        if (toDate) {
            conditions.push('al.action_timestamp <= ?');
            params.push(String(toDate));
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
        const safeOffset = Math.max(Number(offset) || 0, 0);

        const [rows] = await db.query(
            `SELECT
                al.id,
                al.user_id,
                al.table_name,
                al.action,
                al.affected_id,
                al.action_timestamp,
                al.old_data,
                al.new_data,
                p.email AS actor_email,
                p.first_name AS actor_first_name,
                p.last_name AS actor_last_name
             FROM audit_log al
             LEFT JOIN profile p ON al.user_id = p.id
             ${whereClause}
             ORDER BY al.action_timestamp DESC, al.id DESC
             LIMIT ? OFFSET ?`,
            [...params, safeLimit, safeOffset]
        );

        return rows.map(enrichAuditRow);
    },

    async getById(id) {
        const numericId = Number(id);
        if (!numericId) return null;

        const [rows] = await db.query(
            `SELECT
                al.id,
                al.user_id,
                al.table_name,
                al.action,
                al.affected_id,
                al.action_timestamp,
                al.old_data,
                al.new_data,
                p.email AS actor_email,
                p.first_name AS actor_first_name,
                p.last_name AS actor_last_name
             FROM audit_log al
             LEFT JOIN profile p ON al.user_id = p.id
             WHERE al.id = ?
             LIMIT 1`,
            [numericId]
        );

        if (!rows || rows.length === 0) return null;

        return enrichAuditRow(rows[0]);
    }
};

module.exports = auditModel;