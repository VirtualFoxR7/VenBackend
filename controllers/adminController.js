const bcrypt = require('bcrypt');
const ReservationModel = require('../models/reservationModel');
const UserModel = require('../models/userModel');
const InnModel = require('../models/resources/innModel');
const RoomModel = require('../models/resources/roomModel');
const VehicleModel = require('../models/resources/vehicleModel');
const auditModel = require('../models/auditModel');

const ADMIN_ROLE = 'administrador';
const ALLOWED_ROLES = ['turista', 'posadero', 'administrador'];
const ALLOWED_RESERVATION_STATUSES = ['Pending', 'Confirmed', 'Cancelled'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESOURCE_MODELS = {
    inn: InnModel,
    room: RoomModel,
    vehicle: VehicleModel
};

const isAdminRole = (role) => String(role ?? '').trim().toLowerCase() === ADMIN_ROLE;

const parseBooleanFlag = (value) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0') return false;
    }
    return null;
};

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

const buildResourceLabel = (item, resourceType) => {
    if (resourceType === 'inn') {
        return item.name || `Posada #${item.id}`;
    }
    if (resourceType === 'room') {
        const roomText = item.room_number ? `Habitación ${item.room_number}` : `Habitación #${item.id}`;
        return item.inn_label ? `${roomText} — ${item.inn_label}` : roomText;
    }
    if (resourceType === 'vehicle') {
        const vehicleText =
            [item.brand, item.model].filter(Boolean).join(' ') ||
            item.type ||
            `Vehículo #${item.id}`;
        const plateText = item.registration_plate ? ` [${item.registration_plate}]` : '';
        const base = `${vehicleText}${plateText}`;
        return item.inn_label ? `${base} — ${item.inn_label}` : base;
    }
    return item.name || `Bien #${item.id}`;
};

const formatReservationForAdmin = (row) => {
    const type = String(row.reservation_type || '').toLowerCase();
    const innText = row.inn_name || (row.inn_id ? `Posada #${row.inn_id}` : null);
    let resourceLabel = innText || `Reserva #${row.id}`;

    if (type === 'room') {
        const roomText = row.room_number ? `Habitación ${row.room_number}` : `Habitación #${row.room_id}`;
        resourceLabel = innText ? `${roomText} (${innText})` : roomText;
    } else if (type === 'vehicle') {
        const vehicleText =
            [row.vehicle_brand, row.vehicle_model].filter(Boolean).join(' ') ||
            `Vehículo #${row.vehicle_id}`;
        const plateText = row.vehicle_plate ? ` [${row.vehicle_plate}]` : '';
        const fullVehicle = `${vehicleText}${plateText}`;
        resourceLabel = innText ? `${fullVehicle} (${innText})` : fullVehicle;
    }

    return {
        ...row,
        user_email: row.client_email || null,
        resource_label: resourceLabel
    };
};

const adminController = {
    async getAdminStatus(req, res) {
        try {
            if (!isAdminRole(req.user?.profile_type)) {
                return res.status(403).json({
                    success: false,
                    error: 'Acceso restringido al rol de administrador'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Acceso administrativo verificado',
                data: {
                    adminId: req.user.id,
                    profile_type: req.user.profile_type
                }
            });
        } catch (error) {
            console.error('Error en getAdminStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error interno del servidor'
            });
        }
    },

    async listUsers(req, res) {
        try {
            const { profileType, blocked, search } = req.query;
            let users = await UserModel.getAll();

            if (profileType) {
                const normalizedType = String(profileType).trim().toLowerCase();
                users = users.filter(
                    (user) => String(user.profile_type || '').trim().toLowerCase() === normalizedType
                );
            }

            const blockedFilter = parseBooleanFlag(blocked);
            if (blockedFilter !== null) {
                const expectedBlockValue = blockedFilter ? 1 : 0;
                users = users.filter((user) => Number(user.block) === expectedBlockValue);
            }

            if (search && String(search).trim() !== '') {
                const term = String(search).trim().toLowerCase();
                users = users.filter((user) => {
                    const fullName = `${user.first_name || ''} ${user.last_name || ''}`.toLowerCase();
                    const email = String(user.email || '').toLowerCase();
                    return fullName.includes(term) || email.includes(term);
                });
            }

            return res.status(200).json({
                success: true,
                data: users
            });
        } catch (error) {
            console.error('Error en listUsers:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al consultar los usuarios'
            });
        }
    },

    async createUserByAdmin(req, res) {
        try {
            if (!isAdminRole(req.user?.profile_type)) {
                return res.status(403).json({
                    success: false,
                    error: 'Acceso restringido al rol de administrador'
                });
            }

            const { first_name, last_name, email, password, confirm_password, profile_type } = req.body;
            const cleanFirstName = String(first_name || '').trim();
            const cleanLastName = String(last_name || '').trim();
            const cleanEmail = String(email || '').trim().toLowerCase();
            const cleanRole = String(profile_type || '').trim().toLowerCase();

            if (!cleanFirstName || !cleanLastName || !cleanEmail || !password) {
                return res.status(400).json({
                    success: false,
                    error: 'Nombre, apellido, correo y contraseña son obligatorios'
                });
            }

            if (confirm_password !== undefined && password !== confirm_password) {
                return res.status(400).json({
                    success: false,
                    error: 'Las contraseñas no coinciden'
                });
            }

            if (String(password).length < 6) {
                return res.status(400).json({
                    success: false,
                    error: 'La contraseña debe tener al menos 6 caracteres'
                });
            }

            if (!EMAIL_REGEX.test(cleanEmail)) {
                return res.status(400).json({
                    success: false,
                    error: 'Formato de correo electrónico inválido'
                });
            }

            if (!ALLOWED_ROLES.includes(cleanRole)) {
                return res.status(400).json({
                    success: false,
                    error: 'Rol de usuario no válido (use turista, posadero o administrador)'
                });
            }

            const existingUser = await UserModel.getByEmail(cleanEmail);
            if (existingUser) {
                return res.status(400).json({
                    success: false,
                    error: 'El correo ya está registrado'
                });
            }

            const hashedPassword = await bcrypt.hash(String(password), 10);
            const newUserId = await UserModel.createUser({
                first_name: cleanFirstName,
                last_name: cleanLastName,
                email: cleanEmail,
                password: hashedPassword,
                profile_type: cleanRole,
                actorId: req.user.id
            });

            return res.status(201).json({
                success: true,
                message: 'Usuario registrado correctamente desde administración',
                data: {
                    id: newUserId,
                    first_name: cleanFirstName,
                    last_name: cleanLastName,
                    email: cleanEmail,
                    profile_type: cleanRole,
                    block: 0
                }
            });
        } catch (error) {
            console.error('Error en createUserByAdmin:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al crear el usuario desde administración'
            });
        }
    },

    async changeUserPassword(req, res) {
        try {
            if (!isAdminRole(req.user?.profile_type)) {
                return res.status(403).json({
                    success: false,
                    error: 'Acceso restringido al rol de administrador'
                });
            }

            const targetUserId = Number(req.params?.id ?? req.body?.targetUserId);
            const newPassword = String(req.body?.newPassword ?? req.body?.password ?? '');

            if (!targetUserId || !newPassword) {
                return res.status(400).json({
                    success: false,
                    error: 'Se requiere un id de usuario válido y la nueva contraseña'
                });
            }

            if (newPassword.length < 6) {
                return res.status(400).json({
                    success: false,
                    error: 'La nueva contraseña debe tener al menos 6 caracteres'
                });
            }

            const result = await UserModel.adminSetPassword({
                targetUserId,
                newPassword,
                adminId: req.user.id
            });

            if (result?.invalidInput) {
                return res.status(400).json({
                    success: false,
                    error: result.message
                });
            }

            if (result?.forbidden) {
                return res.status(403).json({
                    success: false,
                    error: result.message
                });
            }

            if (result?.notFound) {
                return res.status(404).json({
                    success: false,
                    error: result.message
                });
            }

            if (!result?.updated) {
                return res.status(500).json({
                    success: false,
                    error: result?.message || 'No se pudo actualizar la contraseña del usuario'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Contraseña del usuario actualizada correctamente',
                data: result.user
            });
        } catch (error) {
            console.error('Error en changeUserPassword:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al actualizar la contraseña del usuario'
            });
        }
    },

    async listResources(req, res) {
        try {
            const { type, blocked, innId, userId } = req.query;
            const normalizedType = type ? String(type).trim().toLowerCase() : null;
            const blockedFilter = parseBooleanFlag(blocked);
            const numericInnId = innId !== undefined && innId !== null && innId !== '' ? Number(innId) : null;
            const numericUserId = userId !== undefined && userId !== null && userId !== '' ? Number(userId) : null;

            if (normalizedType && !RESOURCE_MODELS[normalizedType]) {
                return res.status(400).json({
                    success: false,
                    error: 'Tipo de bien no válido (use inn, room o vehicle)'
                });
            }

            const needInns =
                !normalizedType ||
                normalizedType === 'inn' ||
                normalizedType === 'room' ||
                normalizedType === 'vehicle';

            const [inns, rooms, vehicles] = await Promise.all([
                needInns ? InnModel.getAll() : Promise.resolve([]),
                !normalizedType || normalizedType === 'room' ? RoomModel.getAll() : Promise.resolve([]),
                !normalizedType || normalizedType === 'vehicle' ? VehicleModel.getAll() : Promise.resolve([])
            ]);

            const innMap = new Map();
            for (const inn of inns) {
                innMap.set(Number(inn.id), inn);
            }

            const ownerIds = new Set();
            for (const inn of inns) {
                if (inn.user_id) ownerIds.add(Number(inn.user_id));
            }
            for (const rm of rooms) {
                if (rm.user_id) ownerIds.add(Number(rm.user_id));
                const parentInn = innMap.get(Number(rm.inn_id));
                if (parentInn?.user_id) ownerIds.add(Number(parentInn.user_id));
            }
            for (const vh of vehicles) {
                const parentInn = innMap.get(Number(vh.inn_id));
                if (parentInn?.user_id) ownerIds.add(Number(parentInn.user_id));
            }

            const owners = await UserModel.getSummariesByIds(Array.from(ownerIds));
            const ownerMap = new Map();
            for (const owner of owners) {
                ownerMap.set(Number(owner.id), owner);
            }

            const filterItems = (items, resourceType) =>
                items
                    .map((item) => {
                        const parentInn = item.inn_id ? innMap.get(Number(item.inn_id)) : null;
                        const resolvedOwnerId =
                            resourceType === 'inn'
                                ? Number(item.user_id || 0) || null
                                : Number(parentInn?.user_id ?? item.user_id ?? 0) || null;
                        const ownerInfo = resolvedOwnerId ? ownerMap.get(resolvedOwnerId) : null;
                        const innLabel =
                            resourceType === 'inn'
                                ? item.name || `Posada #${item.id}`
                                : parentInn?.name || (item.inn_id ? `Posada #${item.inn_id}` : null);

                        return {
                            ...item,
                            resource_type: resourceType,
                            inn_label: innLabel,
                            owner_id: resolvedOwnerId,
                            owner_email: ownerInfo?.email || null,
                            owner_name: ownerInfo
                                ? [ownerInfo.first_name, ownerInfo.last_name].filter(Boolean).join(' ') || null
                                : null,
                            resource_label: buildResourceLabel({ ...item, inn_label: innLabel }, resourceType)
                        };
                    })
                    .filter((item) => {
                        if (blockedFilter !== null) {
                            const expectedBlock = blockedFilter ? 1 : 0;
                            if (Number(item.block) !== expectedBlock) return false;
                        }
                        if (numericInnId) {
                            const ownerInnId = resourceType === 'inn' ? item.id : item.inn_id;
                            if (Number(ownerInnId) !== numericInnId) return false;
                        }
                        if (numericUserId) {
                            if (Number(item.owner_id) !== numericUserId) return false;
                        }
                        return true;
                    });

            const data = normalizedType
                ? filterItems(
                      normalizedType === 'inn' ? inns : normalizedType === 'room' ? rooms : vehicles,
                      normalizedType
                  )
                : {
                      inns: filterItems(inns, 'inn'),
                      rooms: filterItems(rooms, 'room'),
                      vehicles: filterItems(vehicles, 'vehicle')
                  };

            return res.status(200).json({
                success: true,
                data
            });
        } catch (error) {
            console.error('Error en listResources:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al consultar los bienes'
            });
        }
    },

    async listPendingReservations(req, res) {
        try {
            const { limit, offset } = req.query;
            const reservations = await ReservationModel.findPendingForAdmin({ limit, offset });

            return res.status(200).json({
                success: true,
                data: reservations.map(formatReservationForAdmin)
            });
        } catch (error) {
            console.error('Error en listPendingReservations:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al obtener reservas pendientes'
            });
        }
    },

    async listReservations(req, res) {
        try {
            const { status, reservationType, innkeeperId, userId, limit, offset } = req.query;
            const reservations = await ReservationModel.findAllForAdmin({
                status: status || null,
                reservationType: reservationType || null,
                innkeeperId: innkeeperId || null,
                userId: userId || null,
                limit,
                offset
            });

            return res.status(200).json({
                success: true,
                data: reservations.map(formatReservationForAdmin)
            });
        } catch (error) {
            console.error('Error en listReservations:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al consultar las reservas'
            });
        }
    },

    async updateReservationStatus(req, res) {
        try {
            const reservationId = Number(req.params.id);
            const { status } = req.body;

            if (!reservationId) {
                return res.status(400).json({
                    success: false,
                    error: 'Identificador de reservación inválido'
                });
            }

            if (!ALLOWED_RESERVATION_STATUSES.includes(status)) {
                return res.status(400).json({
                    success: false,
                    error: 'Estado de reservación no válido'
                });
            }

            const result = await ReservationModel.updateStatus({
                id: reservationId,
                status,
                userId: req.user.id
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    error: result.message
                });
            }

            if (result.invalidStatus) {
                return res.status(400).json({
                    success: false,
                    error: result.message
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Estado de reservación actualizado',
                data: result.reservation
            });
        } catch (error) {
            console.error('Error en updateReservationStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al actualizar el estado de la reservación'
            });
        }
    },

    async setUserBlockStatus(req, res) {
        try {
            const targetUserId = Number(req.params.id);
            const blockedFlag = parseBooleanFlag(req.body.blocked);

            if (!targetUserId || blockedFlag === null) {
                return res.status(400).json({
                    success: false,
                    error: 'Se requiere un id de usuario válido y el campo booleano blocked'
                });
            }

            const result = await UserModel.setBlockStatus({
                targetUserId,
                blocked: blockedFlag,
                adminId: req.user.id
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    error: result.message
                });
            }

            if (result.selfAction || result.targetIsAdmin) {
                return res.status(403).json({
                    success: false,
                    error: result.message
                });
            }

            if (result.invalidInput) {
                return res.status(400).json({
                    success: false,
                    error: result.message
                });
            }

            return res.status(200).json({
                success: true,
                message: blockedFlag ? 'Usuario bloqueado correctamente' : 'Usuario desbloqueado correctamente',
                data: result.user
            });
        } catch (error) {
            console.error('Error en setUserBlockStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al actualizar el bloqueo del usuario'
            });
        }
    },

    async setResourceBlockStatus(req, res) {
        try {
            const resourceType = String(req.params.resourceType || '').toLowerCase();
            const resourceId = Number(req.params.id);
            const blockedFlag = parseBooleanFlag(req.body.blocked);
            const model = RESOURCE_MODELS[resourceType];

            if (!model) {
                return res.status(400).json({
                    success: false,
                    error: 'Tipo de bien no válido (use inn, room o vehicle)'
                });
            }

            if (!resourceId || blockedFlag === null) {
                return res.status(400).json({
                    success: false,
                    error: 'Se requiere un id válido y el campo booleano blocked'
                });
            }

            const result = await model.setBlockByAdmin({
                id: resourceId,
                blocked: blockedFlag,
                adminId: req.user.id
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    error: 'El bien solicitado no existe'
                });
            }

            return res.status(200).json({
                success: true,
                message: blockedFlag ? 'Bien bloqueado correctamente' : 'Bien desbloqueado correctamente',
                data: {
                    resourceType,
                    id: resourceId,
                    block: blockedFlag ? 1 : 0
                }
            });
        } catch (error) {
            console.error('Error en setResourceBlockStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al actualizar el bloqueo del bien'
            });
        }
    },

    async setResourceStatus(req, res) {
        try {
            const resourceType = String(req.params.resourceType || '').toLowerCase();
            const resourceId = Number(req.params.id);
            const parsedStatus = parseStatusFlag(req.body?.status);
            const model = RESOURCE_MODELS[resourceType];

            if (!model) {
                return res.status(400).json({
                    success: false,
                    error: 'Tipo de bien no válido (use inn, room o vehicle)'
                });
            }

            if (!resourceId || parsedStatus === null) {
                return res.status(400).json({
                    success: false,
                    error: 'Se requiere un id válido y el campo status (0 o 1)'
                });
            }

            const result = await model.setStatusById(resourceId, {
                status: parsedStatus,
                actorUserId: req.user.id,
                isAdmin: true
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    error: 'El bien solicitado no existe'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Estatus de disponibilidad actualizado correctamente',
                data: result.data ?? {
                    resourceType,
                    id: resourceId,
                    status: parsedStatus
                }
            });
        } catch (error) {
            console.error('Error en setResourceStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al actualizar el estatus de disponibilidad del bien'
            });
        }
    },

    async toggleResourceStatus(req, res) {
        try {
            const resourceType = String(req.params.resourceType || '').toLowerCase();
            const resourceId = Number(req.params.id);
            const model = RESOURCE_MODELS[resourceType];

            if (!model) {
                return res.status(400).json({
                    success: false,
                    error: 'Tipo de bien no válido (use inn, room o vehicle)'
                });
            }

            if (!resourceId) {
                return res.status(400).json({
                    success: false,
                    error: 'Se requiere un id de bien válido'
                });
            }

            const result = await model.toggleStatusById(resourceId, {
                actorUserId: req.user.id,
                isAdmin: true
            });

            if (result.notFound) {
                return res.status(404).json({
                    success: false,
                    error: 'El bien solicitado no existe'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Estatus de disponibilidad alternado correctamente',
                data: result.data ?? {
                    resourceType,
                    id: resourceId
                }
            });
        } catch (error) {
            console.error('Error en toggleResourceStatus:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al alternar el estatus de disponibilidad del bien'
            });
        }
    },

    async listAuditLogs(req, res) {
        try {
            const { tableName, affectedId, action, userId, fromDate, toDate, limit, offset } = req.query;
            const logs = await auditModel.list({
                tableName,
                affectedId,
                action,
                userId,
                fromDate,
                toDate,
                limit,
                offset
            });

            return res.status(200).json({
                success: true,
                data: logs
            });
        } catch (error) {
            console.error('Error en listAuditLogs:', error);
            return res.status(500).json({
                success: false,
                error: 'Error al obtener los registros de auditoría'
            });
        }
    }
};

module.exports = adminController;