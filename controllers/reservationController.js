// Resumen: Agrega list, getById y updateStatus a ReservationController conectándolos con ReservationModel y el router de reservas.
const ReservationModel = require('../models/reservationModel');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TYPES = ['inn', 'room', 'vehicle'];
const VALID_PAYMENT_METHODS = ['bank_transfer', 'binance', 'mobile_payment'];
const VALID_STATUSES = ['Pending', 'Confirmed', 'Cancelled'];

const ReservationController = {
    async list(req, res) {
        try {
            const authUserId = req.user?.id;
            const queryOwnerId = req.query.owner_id;
            const queryUserId = req.query.user_id;

            let rows = [];

            if (queryOwnerId) {
                rows = await ReservationModel.findByInnkeeperId(Number(queryOwnerId));
            } else if (queryUserId) {
                rows = await ReservationModel.findByUserId(Number(queryUserId));
            } else if (req.user?.profile_type === 'posadero' && authUserId) {
                rows = await ReservationModel.findByInnkeeperId(Number(authUserId));
            } else if (authUserId) {
                rows = await ReservationModel.findByUserId(Number(authUserId));
            }

            return res.status(200).json({
                success: true,
                data: rows
            });
        } catch (error) {
            console.error('Error al listar reservaciones:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async getById(req, res) {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador de la reservación no es válido'
                });
            }

            const reservation = await ReservationModel.findById(id);
            if (!reservation) {
                return res.status(404).json({
                    success: false,
                    message: 'Reservación no encontrada'
                });
            }

            return res.status(200).json({
                success: true,
                data: reservation
            });
        } catch (error) {
            console.error('Error al obtener reservación por ID:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async updateStatus(req, res) {
        try {
            const id = Number(req.params.id);
            const nextStatus = String(req.body?.status || '');

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador de la reservación no es válido'
                });
            }

            if (!VALID_STATUSES.includes(nextStatus)) {
                return res.status(400).json({
                    success: false,
                    message: 'El estado debe ser Pending, Confirmed o Cancelled'
                });
            }

            const result = await ReservationModel.updateStatus({
                id,
                status: nextStatus,
                userId: req.user?.id || null
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: result.message
                });
            }

            if (result.invalidStatus) {
                return res.status(400).json({
                    success: false,
                    message: result.message
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Estado de reservación actualizado con éxito',
                data: result.reservation
            });
        } catch (error) {
            console.error('Error al actualizar estado de reservación:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async checkAvailability(req, res) {
        try {
            const reservationType = String(
                req.query.reservation_type || req.query.type || req.body?.reservation_type || ''
            ).toLowerCase();

            const resourceId =
                req.query.resource_id ||
                req.query.inn_id ||
                req.query.room_id ||
                req.query.vehicle_id ||
                req.body?.resource_id;

            const startDate = req.query.start_date || req.body?.start_date;
            const endDate = req.query.end_date || req.body?.end_date;

            if (!VALID_TYPES.includes(reservationType)) {
                return res.status(400).json({
                    success: false,
                    message: 'El tipo de reservación debe ser inn, room o vehicle'
                });
            }

            if (!resourceId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del bien reservable es obligatorio'
                });
            }

            if (!DATE_REGEX.test(String(startDate)) || !DATE_REGEX.test(String(endDate))) {
                return res.status(400).json({
                    success: false,
                    message: 'Las fechas start_date y end_date deben tener formato YYYY-MM-DD'
                });
            }

            if (endDate <= startDate) {
                return res.status(400).json({
                    success: false,
                    message: 'La fecha de cierre debe ser posterior a la fecha de inicio'
                });
            }

            const result = await ReservationModel.checkAvailability({
                reservationType,
                resourceId: Number(resourceId),
                startDate: String(startDate),
                endDate: String(endDate)
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    available: false,
                    reason: result.reason,
                    message: result.message
                });
            }

            return res.json({
                success: true,
                available: result.available,
                blocked: result.blocked,
                reason: result.reason || null,
                message: result.message || null,
                requested_range: result.requestedRange,
                conflicts: result.conflicts
            });
        } catch (error) {
            console.error('Error al validar disponibilidad:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async create(req, res) {
        try {
            const {
                reservation_type,
                resource_id,
                inn_id,
                room_id,
                vehicle_id,
                user_id,
                start_date,
                end_date,
                payment_method,
                receipt_path,
                receipt_url,
                reference_code
            } = req.body;

            const reservationType = String(reservation_type || '').toLowerCase();
            const resolvedResourceId =
                resource_id ??
                (reservationType === 'inn'
                    ? inn_id
                    : reservationType === 'room'
                        ? room_id
                        : reservationType === 'vehicle'
                            ? vehicle_id
                            : null);
            const resolvedUserId = req.user?.id || user_id;
            const resolvedReceipt = receipt_path ?? receipt_url ?? null;

            if (!VALID_TYPES.includes(reservationType)) {
                return res.status(400).json({
                    success: false,
                    message: 'El tipo de reservación debe ser inn, room o vehicle'
                });
            }

            if (!resolvedResourceId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del bien reservable es obligatorio'
                });
            }

            if (!resolvedUserId) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del usuario es obligatorio'
                });
            }

            if (!DATE_REGEX.test(String(start_date || '')) || !DATE_REGEX.test(String(end_date || ''))) {
                return res.status(400).json({
                    success: false,
                    message: 'Las fechas start_date y end_date deben tener formato YYYY-MM-DD'
                });
            }

            if (String(end_date) <= String(start_date)) {
                return res.status(400).json({
                    success: false,
                    message: 'La fecha de cierre debe ser posterior a la fecha de inicio'
                });
            }

            if (payment_method && !VALID_PAYMENT_METHODS.includes(String(payment_method))) {
                return res.status(400).json({
                    success: false,
                    message: 'Método de pago no válido'
                });
            }

            const result = await ReservationModel.create({
                reservationType,
                resourceId: Number(resolvedResourceId),
                userId: Number(resolvedUserId),
                startDate: String(start_date),
                endDate: String(end_date),
                paymentMethod: payment_method ? String(payment_method) : null,
                receiptPath: resolvedReceipt ? String(resolvedReceipt) : null,
                referenceCode: reference_code ? String(reference_code) : null
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    message: result.message
                });
            }

            if (result.blocked) {
                return res.status(409).json({
                    success: false,
                    blocked: true,
                    message: result.message
                });
            }

            if (result.unavailable) {
                return res.status(409).json({
                    success: false,
                    available: false,
                    message: result.message,
                    conflicts: result.conflicts
                });
            }

            return res.status(201).json({
                success: true,
                message: 'Reservación creada con éxito',
                data: result.reservation,
                calculation: {
                    days: result.days,
                    unit_price: result.unitPrice,
                    total_amount: Number(result.reservation.total_amount)
                }
            });
        } catch (error) {
            console.error('Error al crear la reservación:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    }
};

module.exports = ReservationController;