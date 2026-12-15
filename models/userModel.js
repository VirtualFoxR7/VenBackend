const pool = require('../config/db');
const auditModel = require('./auditModel');
const bcrypt = require('bcrypt');

const sanitizeUser = (user) => {
    if (!user) return null;
    const { password: _password, ...safeUser } = user;
    return safeUser;
};

const UserModel = {

    async getAll() {
        const query = `SELECT 
        profile.id, 
        profile.first_name, 
        profile.last_name, 
        profile.email, 
        profile.last_access, 
        profile.registration_date, 
        profile.profile_type, 
        profile.block, 
        profile.profile_image_url, 
        profile.banner_image_url, 
        profile.membership_type, 
        profile.membership_start_date, 
        profile.membership_end_date
    FROM profile;`;
        const [rows] = await pool.query(query);
        return rows;
    },

    async getById(id) {
        const numericId = Number(id);
        if (!numericId) return null;

        const query = `SELECT 
            profile.id, 
            profile.first_name, 
            profile.last_name, 
            profile.email, 
            profile.last_access, 
            profile.registration_date, 
            profile.profile_type, 
            profile.block, 
            profile.profile_image_url, 
            profile.banner_image_url, 
            profile.membership_type, 
            profile.membership_start_date, 
            profile.membership_end_date
        FROM profile
        WHERE profile.id = ?
        LIMIT 1;`;
        const [rows] = await pool.query(query, [numericId]);
        return rows && rows.length > 0 ? rows[0] : null;
    },

    async getByEmail(email) {
        const query = `SELECT 
            profile.id, 
            profile.first_name, 
            profile.last_name, 
            profile.email, 
            profile.last_access, 
            profile.registration_date, 
            profile.profile_type, 
            profile.password, 
            profile.block, 
            profile.profile_image_url, 
            profile.banner_image_url, 
            profile.membership_type, 
            profile.membership_start_date, 
            profile.membership_end_date
        FROM profile
        WHERE profile.email = ?;`;
        const [rows] = await pool.query(query, [email]);
        return rows[0];
    },

    async getSummariesByIds(ids = []) {
        const numericIds = Array.from(
            new Set(
                (Array.isArray(ids) ? ids : [])
                    .map((val) => Number(val))
                    .filter((num) => Number.isInteger(num) && num > 0)
            )
        );

        if (numericIds.length === 0) return [];

        const placeholders = numericIds.map(() => '?').join(', ');
        const query = `SELECT
            profile.id,
            profile.first_name,
            profile.last_name,
            profile.email,
            profile.profile_type,
            profile.block
        FROM profile
        WHERE profile.id IN (${placeholders});`;

        const [rows] = await pool.query(query, numericIds);
        return rows;
    },

    async createUser(userData) {
        const { first_name, last_name, email, password, profile_type, actorId } = userData;
        const resolvedProfileType = profile_type !== undefined ? profile_type : null;
        const query = `INSERT INTO profile (first_name, last_name, email, password, profile_type) VALUES (?, ?, ?, ?, ?)`;
        const values = [
            first_name,
            last_name,
            email,
            password,
            resolvedProfileType
        ];
        const [result] = await pool.query(query, values);
        const newUserId = result.insertId;

        await auditModel.record({
            userId: actorId ?? newUserId,
            tableName: 'profile',
            action: 'INSERT',
            affectedId: newUserId,
            oldData: null,
            newData: {
                id: newUserId,
                first_name,
                last_name,
                email,
                profile_type: resolvedProfileType
            }
        });

        return newUserId;
    },

    async updatePasswordById(userId, hashedPassword, actorId = null) {
        const numericId = Number(userId);
        if (!numericId || !hashedPassword) {
            return false;
        }

        const existing = await this.getById(numericId);
        if (!existing) {
            return false;
        }

        const previousClean = sanitizeUser(existing);

        await pool.query(
            'UPDATE profile SET password = ? WHERE id = ?',
            [hashedPassword, numericId]
        );

        await auditModel.record({
            userId: actorId ?? numericId,
            tableName: 'profile',
            action: 'UPDATE',
            affectedId: numericId,
            oldData: previousClean,
            newData: {
                ...previousClean,
                password_reset: true
            }
        });

        return true;
    },

    async changePassword({ userId, currentPassword, newPassword, actorId = null }) {
        const numericUserId = Number(userId);
        if (!numericUserId || !currentPassword || !newPassword) {
            return { invalidInput: true, message: 'Datos incompletos para cambiar la contraseña' };
        }

        const existing = await this.getById(numericUserId);
        if (!existing) {
            return { notFound: true, message: 'El usuario no existe' };
        }

        if (Number(existing.block) === 1) {
            return { blocked: true, message: 'La cuenta se encuentra bloqueada' };
        }

        const userWithPassword = await this.getByEmail(existing.email);
        if (!userWithPassword || !userWithPassword.password) {
            return { invalidInput: true, message: 'No se pudo validar la contraseña actual' };
        }

        const isMatch = await bcrypt.compare(currentPassword, userWithPassword.password);
        if (!isMatch) {
            return { invalidCredentials: true, message: 'La contraseña actual no es correcta' };
        }

        const isSamePassword = await bcrypt.compare(newPassword, userWithPassword.password);
        if (isSamePassword) {
            return { samePassword: true, message: 'La nueva contraseña debe ser distinta a la actual' };
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
        const previousClean = sanitizeUser(existing);

        await pool.query(
            'UPDATE profile SET password = ? WHERE id = ?',
            [hashedPassword, numericUserId]
        );

        const updated = await this.getById(numericUserId);
        const updatedClean = sanitizeUser(updated);

        await auditModel.record({
            userId: actorId ?? numericUserId,
            tableName: 'profile',
            action: 'UPDATE',
            affectedId: numericUserId,
            oldData: previousClean,
            newData: {
                ...updatedClean,
                password_changed: true
            }
        });

        return {
            updated: true,
            user: updatedClean
        };
    },

    async adminSetPassword({ targetUserId, newPassword, adminId }) {
        const numericTargetId = Number(targetUserId);
        const numericAdminId = Number(adminId);

        if (!numericTargetId || !numericAdminId || !newPassword) {
            return { invalidInput: true, message: 'Datos incompletos para asignar la contraseña' };
        }

        const adminUser = await this.getById(numericAdminId);
        if (!adminUser || String(adminUser.profile_type || '').trim().toLowerCase() !== 'administrador') {
            return { forbidden: true, message: 'Solo un administrador puede realizar esta acción' };
        }

        const targetUser = await this.getById(numericTargetId);
        if (!targetUser) {
            return { notFound: true, message: 'El usuario objetivo no existe' };
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(String(newPassword), saltRounds);

        const updated = await this.updatePasswordById(numericTargetId, hashedPassword, numericAdminId);
        if (!updated) {
            return { failed: true, message: 'No se pudo actualizar la contraseña del usuario' };
        }

        const updatedTarget = await this.getById(numericTargetId);
        return {
            updated: true,
            user: sanitizeUser(updatedTarget)
        };
    },

    async setBlockStatus({ targetUserId, blocked, adminId }) {
        const numericTargetId = Number(targetUserId);
        const numericAdminId = Number(adminId);
        const nextBlockValue = blocked ? 1 : 0;

        if (!numericTargetId || !numericAdminId) {
            return { invalidInput: true, message: 'Identificadores inválidos para actualizar el bloqueo' };
        }

        const existing = await this.getById(numericTargetId);
        if (!existing) {
            return { notFound: true, message: 'El usuario no existe' };
        }

        if (numericTargetId === numericAdminId) {
            return { selfAction: true, message: 'No es posible modificar el propio estado de bloqueo' };
        }

        if (existing.profile_type === 'administrador' && nextBlockValue === 1) {
            return { targetIsAdmin: true, message: 'No está permitido bloquear a otro administrador' };
        }

        const previousClean = sanitizeUser(existing);

        await pool.query(
            'UPDATE profile SET block = ? WHERE id = ?',
            [nextBlockValue, numericTargetId]
        );

        const updated = await this.getById(numericTargetId);
        const updatedClean = sanitizeUser(updated);

        await auditModel.record({
            userId: numericAdminId,
            tableName: 'profile',
            action: 'UPDATE',
            affectedId: numericTargetId,
            oldData: previousClean,
            newData: updatedClean
        });

        return {
            updated: true,
            user: updatedClean
        };
    }
};

module.exports = UserModel;