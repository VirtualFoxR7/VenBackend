// Resumen: Integra auditModel.record en VehicleModel para registrar creaciones, bloqueos y desbloqueos de vehículos usando el user_id del propietario de la posada.
const pool = require('../config/db');
const auditModel = require('./auditModel');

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

    async blockById(id, userId) {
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

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const { user_id: _ownerId, ...previousVehicle } = rows[0];

        await pool.query('UPDATE vehicles SET block = 1 WHERE id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'vehicles',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousVehicle,
            newData: { ...previousVehicle, block: 1 }
        });

        return { success: true };
    },

    async unblockById(id, userId) {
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

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const { user_id: _ownerId, ...previousVehicle } = rows[0];

        await pool.query('UPDATE vehicles SET block = 0 WHERE id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'vehicles',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousVehicle,
            newData: { ...previousVehicle, block: 0 }
        });

        return { success: true };
    }
};

module.exports = VehicleModel;