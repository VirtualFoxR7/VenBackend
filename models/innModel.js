// Resumen: Integra auditModel.record en InnModel para registrar creaciones, bloqueos y desbloqueos de posadas (y recursos asociados) sin depender de triggers SQL.
const pool = require('../config/db');
const auditModel = require('./auditModel');

const normalizeImageList = (images, fallbackImageUrl) => {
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

const attachImagesToInns = async (inns) => {
    if (!Array.isArray(inns) || inns.length === 0) {
        return inns;
    }

    const ids = inns.map((inn) => inn.id);
    const placeholders = ids.map(() => '?').join(', ');
    const [imageRows] = await pool.query(
        `SELECT inn_id, image_url, sort_order
         FROM inn_images
         WHERE inn_id IN (${placeholders})
         ORDER BY sort_order ASC, id ASC`,
        ids
    );

    const imagesByInnId = new Map();
    for (const row of imageRows) {
        if (!imagesByInnId.has(row.inn_id)) {
            imagesByInnId.set(row.inn_id, []);
        }
        imagesByInnId.get(row.inn_id).push(row.image_url);
    }

    return inns.map((inn) => ({
        ...inn,
        images: imagesByInnId.get(inn.id) || (inn.image_url ? [inn.image_url] : []),
    }));
};

const InnModel = {
    async getAll() {
        const query = `SELECT 
            inns.id, 
            inns.name, 
            inns.description, 
            inns.image_url, 
            inns.status, 
            inns.email, 
            inns.phone, 
            inns.user_id, 
            inns.block, 
            inns.quality, 
            states.name AS state, 
            municipalities.name AS municipality, 
            parishes.name AS parish, 
            categories.name AS category 
        FROM inns
        LEFT JOIN states ON inns.state_id = states.id
        LEFT JOIN municipalities ON inns.municipality_id = municipalities.id
        LEFT JOIN parishes ON inns.parish_id = parishes.id
        LEFT JOIN categories ON inns.category_id = categories.id`;
        const [rows] = await pool.query(query);
        return attachImagesToInns(rows);
    },

    async getById(id) {
        const query = `SELECT 
            inns.id, 
            inns.name, 
            inns.description, 
            inns.image_url, 
            inns.status, 
            inns.email, 
            inns.phone, 
            inns.user_id, 
            inns.block, 
            inns.quality, 
            states.name AS state, 
            municipalities.name AS municipality, 
            parishes.name AS parish, 
            categories.name AS category 
        FROM inns
        LEFT JOIN states ON inns.state_id = states.id
        LEFT JOIN municipalities ON inns.municipality_id = municipalities.id
        LEFT JOIN parishes ON inns.parish_id = parishes.id
        LEFT JOIN categories ON inns.category_id = categories.id
        WHERE inns.id = ?`;
        const [rows] = await pool.query(query, [id]);
        if (!rows.length) {
            return undefined;
        }
        const [innWithImages] = await attachImagesToInns(rows);
        return innWithImages;
    },

    async create(innData) {
        const {
            name,
            description = null,
            image_url = null,
            images = [],
            status = 1,
            email = null,
            phone = null,
            user_id,
            block = 0,
            quality = 'Media',
            state_id = null,
            municipality_id = null,
            parish_id = null,
            category_id = null
        } = innData;

        const cleanImages = normalizeImageList(images, image_url);
        const resolvedCoverUrl = cleanImages[0] || image_url || '';

        const query = `INSERT INTO inns (
            name,
            description,
            image_url,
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const params = [
            name,
            description,
            resolvedCoverUrl,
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
        ];

        const [result] = await pool.query(query, params);
        const newInnId = result.insertId;

        for (let i = 0; i < cleanImages.length; i += 1) {
            await pool.query(
                'INSERT INTO inn_images (inn_id, image_url, sort_order) VALUES (?, ?, ?)',
                [newInnId, cleanImages[i], i + 1]
            );
        }

        const createdInn = {
            id: newInnId,
            name,
            description,
            image_url: resolvedCoverUrl,
            images: cleanImages,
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
        };

        await auditModel.record({
            userId: user_id,
            tableName: 'inns',
            action: 'INSERT',
            affectedId: newInnId,
            oldData: null,
            newData: createdInn
        });

        return createdInn;
    },

    async blockById(id, userId) {
        const [rows] = await pool.query(
            'SELECT * FROM inns WHERE id = ?',
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const previousInn = rows[0];
        const [blockedRooms] = await pool.query(
            'SELECT id, block FROM rooms WHERE inn_id = ? AND block != 1',
            [id]
        );
        const [blockedVehicles] = await pool.query(
            'SELECT id, block FROM vehicles WHERE inn_id = ? AND block != 1',
            [id]
        );

        await pool.query('UPDATE inns SET block = 1 WHERE id = ?', [id]);
        await pool.query('UPDATE rooms SET block = 1 WHERE inn_id = ?', [id]);
        await pool.query('UPDATE vehicles SET block = 1 WHERE inn_id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'inns',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousInn,
            newData: { ...previousInn, block: 1 }
        });

        for (const room of blockedRooms) {
            await auditModel.record({
                userId,
                tableName: 'rooms',
                action: 'UPDATE',
                affectedId: room.id,
                oldData: room,
                newData: { ...room, block: 1 }
            });
        }

        for (const vehicle of blockedVehicles) {
            await auditModel.record({
                userId,
                tableName: 'vehicles',
                action: 'UPDATE',
                affectedId: vehicle.id,
                oldData: vehicle,
                newData: { ...vehicle, block: 1 }
            });
        }

        return { success: true };
    },

    async unblockById(id, userId) {
        const [rows] = await pool.query(
            'SELECT * FROM inns WHERE id = ?',
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const previousInn = rows[0];
        const [unblockedRooms] = await pool.query(
            'SELECT id, block FROM rooms WHERE inn_id = ? AND block != 0',
            [id]
        );
        const [unblockedVehicles] = await pool.query(
            'SELECT id, block FROM vehicles WHERE inn_id = ? AND block != 0',
            [id]
        );

        await pool.query('UPDATE inns SET block = 0 WHERE id = ?', [id]);
        await pool.query('UPDATE rooms SET block = 0 WHERE inn_id = ?', [id]);
        await pool.query('UPDATE vehicles SET block = 0 WHERE inn_id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'inns',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousInn,
            newData: { ...previousInn, block: 0 }
        });

        for (const room of unblockedRooms) {
            await auditModel.record({
                userId,
                tableName: 'rooms',
                action: 'UPDATE',
                affectedId: room.id,
                oldData: room,
                newData: { ...room, block: 0 }
            });
        }

        for (const vehicle of unblockedVehicles) {
            await auditModel.record({
                userId,
                tableName: 'vehicles',
                action: 'UPDATE',
                affectedId: vehicle.id,
                oldData: vehicle,
                newData: { ...vehicle, block: 0 }
            });
        }

        return { success: true };
    }
};

module.exports = InnModel;