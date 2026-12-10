// Resumen: Añade setStatusById y toggleStatusById a VehicleModel para actualizar o alternar status en vehicles según propiedad o rol administrador y registrar auditoría.
const pool = require('../../config/db');
const auditModel = require('../auditModel');

const normalizeVehicleImages = (images, fallbackImageUrl) => {
    const rawList = Array.isArray(images) && images.length > 0
        ? images
        : fallbackImageUrl
            ? [fallbackImageUrl]
            : [];

    return rawList
        .map((item) => (typeof item === 'string' ? item : item?.image_url))
        .map((url) => (typeof url === 'string' ? url.trim() : ''))
        .filter(Boolean);
};

const attachImagesToVehicles = async (vehicles) => {
    if (!Array.isArray(vehicles) || vehicles.length === 0) {
        return vehicles;
    }

    const ids = vehicles.map((vehicle) => vehicle.id);
    const placeholders = ids.map(() => '?').join(', ');
    const [imageRows] = await pool.query(
        `SELECT vehicle_id, image_url, sort_order
         FROM vehicle_images
         WHERE vehicle_id IN (${placeholders})
         ORDER BY sort_order ASC, id ASC`,
        ids
    );

    const imagesByVehicleId = new Map();
    for (const row of imageRows) {
        if (!imagesByVehicleId.has(row.vehicle_id)) {
            imagesByVehicleId.set(row.vehicle_id, []);
        }
        imagesByVehicleId.get(row.vehicle_id).push(row.image_url);
    }

    return vehicles.map((vehicle) => ({
        ...vehicle,
        images: imagesByVehicleId.get(vehicle.id) || (vehicle.image_url ? [vehicle.image_url] : []),
    }));
};

const applyVehicleBlockState = async ({ id, nextBlockValue, actorUserId, enforceOwner = false }) => {
    const [rows] = await pool.query(
        `SELECT v.*, i.user_id
         FROM vehicles v
         INNER JOIN inns i ON v.inn_id = i.id
         WHERE v.id = ?`,
        [id]
    );

    if (!rows.length) {
        return { notFound: true };
    }

    if (enforceOwner && Number(rows[0].user_id) !== Number(actorUserId)) {
        return { forbidden: true };
    }

    const { user_id: _ownerId, ...previousVehicle } = rows[0];

    await pool.query('UPDATE vehicles SET block = ? WHERE id = ?', [nextBlockValue, id]);

    await auditModel.record({
        userId: actorUserId,
        tableName: 'vehicles',
        action: 'UPDATE',
        affectedId: id,
        oldData: previousVehicle,
        newData: { ...previousVehicle, block: nextBlockValue }
    });

    return { success: true };
};

const applyVehicleStatusState = async ({ id, nextStatusValue, actorUserId, isAdmin = false }) => {
    const [rows] = await pool.query(
        `SELECT v.*, i.user_id
         FROM vehicles v
         INNER JOIN inns i ON v.inn_id = i.id
         WHERE v.id = ?`,
        [id]
    );

    if (!rows.length) {
        return { notFound: true };
    }

    const { user_id: ownerId, ...previousVehicle } = rows[0];

    if (!isAdmin && Number(ownerId) !== Number(actorUserId)) {
        return { forbidden: true };
    }

    const normalizedStatus = Number(nextStatusValue) === 1 ? 1 : 0;

    await pool.query('UPDATE vehicles SET status = ? WHERE id = ?', [normalizedStatus, id]);

    const updatedVehicle = {
        ...previousVehicle,
        status: normalizedStatus
    };

    await auditModel.record({
        userId: actorUserId ?? ownerId,
        tableName: 'vehicles',
        action: 'UPDATE',
        affectedId: id,
        oldData: previousVehicle,
        newData: updatedVehicle
    });

    return {
        success: true,
        data: updatedVehicle
    };
};

const VehicleModel = {
    async getAll() {
        const query = `SELECT 
            vehicles.id, 
            vehicles.inn_id, 
            vehicles.type, 
            vehicles.brand, 
            vehicles.description, 
            vehicles.price, 
            vehicles.capacity, 
            vehicles.year, 
            vehicles.model, 
            vehicles.registration_plate, 
            vehicles.image_url, 
            vehicles.created_at, 
            vehicles.updated_at, 
            vehicles.status, 
            vehicles.block,
            inns.user_id
        FROM vehicles
        INNER JOIN inns ON vehicles.inn_id = inns.id`;
        const [rows] = await pool.query(query);
        return attachImagesToVehicles(rows);
    },

    async getById(id) {
        const query = `SELECT 
            vehicles.id, 
            vehicles.inn_id, 
            vehicles.type, 
            vehicles.brand, 
            vehicles.description, 
            vehicles.price, 
            vehicles.capacity, 
            vehicles.year, 
            vehicles.model, 
            vehicles.registration_plate, 
            vehicles.image_url, 
            vehicles.created_at, 
            vehicles.updated_at, 
            vehicles.status, 
            vehicles.block,
            inns.user_id
        FROM vehicles
        INNER JOIN inns ON vehicles.inn_id = inns.id
        WHERE vehicles.id = ?`;
        const [rows] = await pool.query(query, [id]);
        if (!rows.length) {
            return undefined;
        }
        const [vehicleWithImages] = await attachImagesToVehicles(rows);
        return vehicleWithImages;
    },

    async getByInnId(innId) {
        const query = `SELECT 
            vehicles.id, 
            vehicles.inn_id, 
            vehicles.type, 
            vehicles.brand, 
            vehicles.description, 
            vehicles.price, 
            vehicles.capacity, 
            vehicles.year, 
            vehicles.model, 
            vehicles.registration_plate, 
            vehicles.image_url, 
            vehicles.created_at, 
            vehicles.updated_at, 
            vehicles.status, 
            vehicles.block,
            inns.user_id
        FROM vehicles
        INNER JOIN inns ON vehicles.inn_id = inns.id
        WHERE vehicles.inn_id = ?`;
        const [rows] = await pool.query(query, [innId]);
        return attachImagesToVehicles(rows);
    },

    async create(vehicleData) {
        const {
            inn_id,
            type = null,
            brand = null,
            description = null,
            price,
            capacity = 1,
            year = null,
            model = null,
            registration_plate = null,
            image_url = null,
            images = [],
            status = 0,
            block = 0
        } = vehicleData;

        const cleanImages = normalizeVehicleImages(images, image_url);
        const resolvedCoverUrl = cleanImages[0] || image_url || null;

        const query = `INSERT INTO vehicles (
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
            status,
            block
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const params = [
            inn_id,
            type,
            brand,
            description,
            price,
            capacity,
            year,
            model,
            registration_plate,
            resolvedCoverUrl,
            status,
            block
        ];

        const [result] = await pool.query(query, params);
        const newVehicleId = result.insertId;

        for (let i = 0; i < cleanImages.length; i += 1) {
            await pool.query(
                'INSERT INTO vehicle_images (vehicle_id, image_url, sort_order) VALUES (?, ?, ?)',
                [newVehicleId, cleanImages[i], i + 1]
            );
        }

        const createdVehicle = {
            id: newVehicleId,
            inn_id,
            type,
            brand,
            description,
            price,
            capacity,
            year,
            model,
            registration_plate,
            image_url: resolvedCoverUrl,
            images: cleanImages,
            status,
            block
        };

        const [innRows] = await pool.query(
            'SELECT user_id FROM inns WHERE id = ? LIMIT 1',
            [inn_id]
        );

        await auditModel.record({
            userId: innRows[0]?.user_id,
            tableName: 'vehicles',
            action: 'INSERT',
            affectedId: newVehicleId,
            oldData: null,
            newData: createdVehicle
        });

        return createdVehicle;
    },

    async setStatusById(id, { status, actorUserId = null, isAdmin = false } = {}) {
        return applyVehicleStatusState({
            id,
            nextStatusValue: status,
            actorUserId,
            isAdmin
        });
    },

    async toggleStatusById(id, { actorUserId = null, isAdmin = false } = {}) {
        const [rows] = await pool.query(
            `SELECT v.id, v.status, i.user_id
             FROM vehicles v
             INNER JOIN inns i ON v.inn_id = i.id
             WHERE v.id = ?`,
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (!isAdmin && Number(rows[0].user_id) !== Number(actorUserId)) {
            return { forbidden: true };
        }

        const nextStatusValue = Number(rows[0].status) === 1 ? 0 : 1;
        return applyVehicleStatusState({
            id,
            nextStatusValue,
            actorUserId,
            isAdmin
        });
    },

    async blockById(id, userId) {
        return applyVehicleBlockState({
            id,
            nextBlockValue: 1,
            actorUserId: userId,
            enforceOwner: true
        });
    },

    async unblockById(id, userId) {
        return applyVehicleBlockState({
            id,
            nextBlockValue: 0,
            actorUserId: userId,
            enforceOwner: true
        });
    },

    async setBlockByAdmin({ id, blocked, adminId }) {
        return applyVehicleBlockState({
            id,
            nextBlockValue: blocked ? 1 : 0,
            actorUserId: adminId,
            enforceOwner: false
        });
    },

    async blockByAdmin(id, adminId) {
        return applyVehicleBlockState({
            id,
            nextBlockValue: 1,
            actorUserId: adminId,
            enforceOwner: false
        });
    },

    async unblockByAdmin(id, adminId) {
        return applyVehicleBlockState({
            id,
            nextBlockValue: 0,
            actorUserId: adminId,
            enforceOwner: false
        });
    }
};

module.exports = VehicleModel;