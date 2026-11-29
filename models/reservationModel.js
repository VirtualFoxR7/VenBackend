// Resumen: Amplía ReservationModel con consultas por id, por usuario y por posadero, además de updateStatus con auditoría en audit_log.
const db = require('../config/db');
const auditModel = require('./auditModel');

const ALLOWED_STATUSES = ['Pending', 'Confirmed', 'Cancelled'];

const RESOURCE_CONFIG = {
    inn: {
        column: 'inn_id',
        query: 'SELECT id, price, block FROM inns WHERE id = ? LIMIT 1'
    },
    room: {
        column: 'room_id',
        query: `SELECT r.id, r.price, r.block, r.inn_id, i.block AS inn_block
                FROM rooms r
                INNER JOIN inns i ON i.id = r.inn_id
                WHERE r.id = ? LIMIT 1`
    },
    vehicle: {
        column: 'vehicle_id',
        query: `SELECT v.id, v.price, v.block, v.inn_id, i.block AS inn_block
                FROM vehicles v
                INNER JOIN inns i ON i.id = v.inn_id
                WHERE v.id = ? LIMIT 1`
    }
};

function calculateDays(startDate, endDate) {
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const diffMs = end.getTime() - start.getTime();
    return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

const ReservationModel = {
    async findById(id) {
        const [rows] = await db.query(
            'SELECT * FROM reservations WHERE id = ? LIMIT 1',
            [id]
        );
        return rows && rows.length > 0 ? rows[0] : null;
    },

    async findByUserId(userId) {
        const [rows] = await db.query(
            `SELECT *
             FROM reservations
             WHERE user_id = ?
             ORDER BY id DESC`,
            [userId]
        );
        return rows || [];
    },

    async findByInnkeeperId(ownerId) {
        const [rows] = await db.query(
            `SELECT DISTINCT r.*
             FROM reservations r
             LEFT JOIN inns i_direct
                ON r.reservation_type = 'inn' AND r.inn_id = i_direct.id
             LEFT JOIN rooms rm
                ON r.reservation_type = 'room' AND r.room_id = rm.id
             LEFT JOIN inns i_room
                ON rm.inn_id = i_room.id
             LEFT JOIN vehicles vh
                ON r.reservation_type = 'vehicle' AND r.vehicle_id = vh.id
             LEFT JOIN inns i_vehicle
                ON vh.inn_id = i_vehicle.id
             WHERE i_direct.user_id = ?
                OR i_room.user_id = ?
                OR i_vehicle.user_id = ?
             ORDER BY r.id DESC`,
            [ownerId, ownerId, ownerId]
        );
        return rows || [];
    },

    async updateStatus({ id, status, userId = null }) {
        if (!ALLOWED_STATUSES.includes(status)) {
            return { invalidStatus: true, message: 'Estado de reservación no válido' };
        }

        const existing = await this.findById(id);
        if (!existing) {
            return { notFound: true, message: 'La reservación no existe' };
        }

        await db.query(
            'UPDATE reservations SET status = ? WHERE id = ?',
            [status, id]
        );

        const updated = await this.findById(id);

        await auditModel.record({
            userId: userId ?? existing.user_id,
            tableName: 'reservations',
            action: 'UPDATE',
            affectedId: id,
            oldData: existing,
            newData: updated
        });

        return {
            updated: true,
            reservation: updated
        };
    },

    async checkAvailability({ reservationType, resourceId, startDate, endDate }) {
        const config = RESOURCE_CONFIG[reservationType];
        if (!config) {
            throw new Error('Tipo de reservación no válido');
        }

        const [resourceRows] = await db.query(config.query, [resourceId]);
        if (!resourceRows || resourceRows.length === 0) {
            return {
                notFound: true,
                available: false,
                reason: 'resource_not_found',
                message: 'El bien reservable no existe'
            };
        }

        const resource = resourceRows[0];
        const isResourceBlocked = Number(resource.block) === 1;
        const isInnBlocked =
            reservationType === 'inn'
                ? Number(resource.block) === 1
                : Number(resource.inn_block) === 1;

        if (isResourceBlocked || isInnBlocked) {
            return {
                notFound: false,
                blocked: true,
                available: false,
                reason: isInnBlocked && reservationType !== 'inn' ? 'inn_blocked' : 'resource_blocked',
                message:
                    isInnBlocked && reservationType !== 'inn'
                        ? 'La posada asociada se encuentra bloqueada'
                        : 'El bien reservable se encuentra bloqueado',
                requestedRange: {
                    start_date: startDate,
                    end_date: endDate
                },
                conflicts: []
            };
        }

        const [rows] = await db.query(
            `SELECT id, reservation_type, inn_id, room_id, vehicle_id, start_date, end_date, status
             FROM reservations
             WHERE ${config.column} = ?
               AND status <> 'Cancelled'
               AND start_date < ?
               AND end_date > ?
             ORDER BY start_date ASC`,
            [resourceId, endDate, startDate]
        );

        const conflicts = rows.map((row) => {
            const occupiedStart = String(row.start_date).slice(0, 10);
            const occupiedEnd = String(row.end_date).slice(0, 10);
            const conflictingDates = [];

            if (startDate >= occupiedStart && startDate < occupiedEnd) {
                conflictingDates.push({
                    inputField: 'start_date',
                    inputDate: startDate,
                    occupiedDate: occupiedStart,
                    occupiedRange: { start_date: occupiedStart, end_date: occupiedEnd },
                    reservationId: row.id,
                    status: row.status
                });
            }

            if (endDate > occupiedStart && endDate <= occupiedEnd) {
                conflictingDates.push({
                    inputField: 'end_date',
                    inputDate: endDate,
                    occupiedDate: occupiedEnd,
                    occupiedRange: { start_date: occupiedStart, end_date: occupiedEnd },
                    reservationId: row.id,
                    status: row.status
                });
            }

            if (conflictingDates.length === 0 && startDate < occupiedStart && endDate > occupiedEnd) {
                conflictingDates.push({
                    inputField: 'range',
                    inputDate: `${startDate} - ${endDate}`,
                    occupiedDate: `${occupiedStart} - ${occupiedEnd}`,
                    occupiedRange: { start_date: occupiedStart, end_date: occupiedEnd },
                    reservationId: row.id,
                    status: row.status
                });
            }

            return {
                reservationId: row.id,
                status: row.status,
                occupiedRange: {
                    start_date: occupiedStart,
                    end_date: occupiedEnd
                },
                conflictingDates
            };
        });

        return {
            notFound: false,
            blocked: false,
            available: conflicts.length === 0,
            requestedRange: {
                start_date: startDate,
                end_date: endDate
            },
            conflicts
        };
    },

    async create({
        reservationType,
        resourceId,
        userId,
        startDate,
        endDate,
        paymentMethod,
        receiptPath,
        referenceCode
    }) {
        const config = RESOURCE_CONFIG[reservationType];
        if (!config) {
            throw new Error('Tipo de reservación no válido');
        }

        const [resourceRows] = await db.query(config.query, [resourceId]);
        if (!resourceRows || resourceRows.length === 0) {
            return { notFound: true, message: 'El bien reservable no existe' };
        }

        const resource = resourceRows[0];
        const isResourceBlocked = Number(resource.block) === 1;
        const isInnBlocked =
            reservationType === 'inn'
                ? Number(resource.block) === 1
                : Number(resource.inn_block) === 1;

        if (isResourceBlocked || isInnBlocked) {
            return {
                blocked: true,
                message:
                    isInnBlocked && reservationType !== 'inn'
                        ? 'La posada asociada se encuentra bloqueada'
                        : 'El bien reservable se encuentra bloqueado'
            };
        }

        const availability = await this.checkAvailability({
            reservationType,
            resourceId,
            startDate,
            endDate
        });

        if (!availability.available) {
            return {
                unavailable: true,
                message: 'El bien no está disponible en las fechas seleccionadas',
                conflicts: availability.conflicts
            };
        }

        const days = calculateDays(startDate, endDate);
        const unitPrice = Number(resource.price) || 0;
        const totalAmount = Number((unitPrice * days).toFixed(2));
        const status = 'Pending';

        const innIdValue = reservationType === 'inn' ? resourceId : resource.inn_id ?? null;
        const roomIdValue = reservationType === 'room' ? resourceId : null;
        const vehicleIdValue = reservationType === 'vehicle' ? resourceId : null;

        const [insertResult] = await db.query(
            `INSERT INTO reservations (
                reservation_type,
                user_id,
                inn_id,
                room_id,
                vehicle_id,
                start_date,
                end_date,
                payment_method,
                receipt_path,
                reference_code,
                status,
                total_amount
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                reservationType,
                userId,
                innIdValue,
                roomIdValue,
                vehicleIdValue,
                startDate,
                endDate,
                paymentMethod || null,
                receiptPath || null,
                referenceCode || null,
                status,
                totalAmount
            ]
        );

        const createdReservation = await this.findById(insertResult.insertId);

        await auditModel.record({
            userId,
            tableName: 'reservations',
            action: 'INSERT',
            affectedId: createdReservation.id,
            oldData: null,
            newData: createdReservation
        });

        return {
            created: true,
            days,
            unitPrice,
            reservation: createdReservation
        };
    }
};

module.exports = ReservationModel;