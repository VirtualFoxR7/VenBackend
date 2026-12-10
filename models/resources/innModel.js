// Resumen: Añade setStatusById y toggleStatusById a InnModel para modificar o alternar status en inns respetando propiedad o rol administrador y registrando la auditoría.
const pool = require('../../config/db');
const auditModel = require('../auditModel');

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

const applyInnBlockState = async ({ id, nextBlockValue, actorUserId, enforceOwner = false }) => {
    const [rows] = await pool.query(
        'SELECT * FROM inns WHERE id = ?',
        [id]
    );

    if (!rows.length) {
        return { notFound: true };
    }

    if (enforceOwner && Number(rows[0].user_id) !== Number(actorUserId)) {
        return { forbidden: true };
    }

    const previousInn = rows[0];
    const [affectedRooms] = await pool.query(
        'SELECT id, block FROM rooms WHERE inn_id = ? AND block != ?',
        [id, nextBlockValue]
    );
    const [affectedVehicles] = await pool.query(
        'SELECT id, block FROM vehicles WHERE inn_id = ? AND block != ?',
        [id, nextBlockValue]
    );

    await pool.query('UPDATE inns SET block = ? WHERE id = ?', [nextBlockValue, id]);
    await pool.query('UPDATE rooms SET block = ? WHERE inn_id = ?', [nextBlockValue, id]);
    await pool.query('UPDATE vehicles SET block = ? WHERE inn_id = ?', [nextBlockValue, id]);

    await auditModel.record({
        userId: actorUserId,
        tableName: 'inns',
        action: 'UPDATE',
        affectedId: id,
        oldData: previousInn,
        newData: { ...previousInn, block: nextBlockValue }
    });

    for (const room of affectedRooms) {
        await auditModel.record({
            userId: actorUserId,
            tableName: 'rooms',
            action: 'UPDATE',
            affectedId: room.id,
            oldData: room,
            newData: { ...room, block: nextBlockValue }
        });
    }

    for (const vehicle of affectedVehicles) {
        await auditModel.record({
            userId: actorUserId,
            tableName: 'vehicles',
            action: 'UPDATE',
            affectedId: vehicle.id,
            oldData: vehicle,
            newData: { ...vehicle, block: nextBlockValue }
        });
    }

    return { success: true };
};

const applyInnStatusState = async ({ id, nextStatusValue, actorUserId, isAdmin = false }) => {
    const [rows] = await pool.query(
        'SELECT * FROM inns WHERE id = ?',
        [id]
    );

    if (!rows.length) {
        return { notFound: true };
    }

    const previousInn = rows[0];

    if (!isAdmin && Number(previousInn.user_id) !== Number(actorUserId)) {
        return { forbidden: true };
    }

    const normalizedStatus = Number(nextStatusValue) === 1 ? 1 : 0;

    await pool.query(
        'UPDATE inns SET status = ? WHERE id = ?',
        [normalizedStatus, id]
    );

    const updatedInn = {
        ...previousInn,
        status: normalizedStatus
    };

    await auditModel.record({
        userId: actorUserId ?? previousInn.user_id,
        tableName: 'inns',
        action: 'UPDATE',
        affectedId: id,
        oldData: previousInn,
        newData: updatedInn
    });

    return {
        success: true,
        data: updatedInn
    };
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

    async setStatusById(id, { status, actorUserId = null, isAdmin = false } = {}) {
        return applyInnStatusState({
            id,
            nextStatusValue: status,
            actorUserId,
            isAdmin
        });
    },

    async toggleStatusById(id, { actorUserId = null, isAdmin = false } = {}) {
        const [rows] = await pool.query(
            'SELECT id, status, user_id FROM inns WHERE id = ?',
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (!isAdmin && Number(rows[0].user_id) !== Number(actorUserId)) {
            return { forbidden: true };
        }

        const nextStatusValue = Number(rows[0].status) === 1 ? 0 : 1;
        return applyInnStatusState({
            id,
            nextStatusValue,
            actorUserId,
            isAdmin
        });
    },

    async blockById(id, userId) {
        return applyInnBlockState({
            id,
            nextBlockValue: 1,
            actorUserId: userId,
            enforceOwner: true
        });
    },

    async unblockById(id, userId) {
        return applyInnBlockState({
            id,
            nextBlockValue: 0,
            actorUserId: userId,
            enforceOwner: true
        });
    },

    async setBlockByAdmin({ id, blocked, adminId }) {
        return applyInnBlockState({
            id,
            nextBlockValue: blocked ? 1 : 0,
            actorUserId: adminId,
            enforceOwner: false
        });
    },

    async blockByAdmin(id, adminId) {
        return applyInnBlockState({
            id,
            nextBlockValue: 1,
            actorUserId: adminId,
            enforceOwner: false
        });
    },

    async unblockByAdmin(id, adminId) {
        return applyInnBlockState({
            id,
            nextBlockValue: 0,
            actorUserId: adminId,
            enforceOwner: false
        });
    }
};

module.exports = InnModel;