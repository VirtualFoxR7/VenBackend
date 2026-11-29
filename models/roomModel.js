// Resumen: Integra auditModel.record en RoomModel para registrar creaciones, bloqueos y desbloqueos de habitaciones usando el user_id del propietario de la posada.
const pool = require('../config/db');
const auditModel = require('./auditModel');

const normalizeRoomImages = (images, fallbackImageUrl) => {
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

const attachImagesToRooms = async (rooms) => {
    if (!Array.isArray(rooms) || rooms.length === 0) {
        return rooms;
    }

    const ids = rooms.map((room) => room.id);
    const placeholders = ids.map(() => '?').join(', ');
    const [imageRows] = await pool.query(
        `SELECT room_id, image_url, sort_order
         FROM room_images
         WHERE room_id IN (${placeholders})
         ORDER BY sort_order ASC, id ASC`,
        ids
    );

    const imagesByRoomId = new Map();
    for (const row of imageRows) {
        if (!imagesByRoomId.has(row.room_id)) {
            imagesByRoomId.set(row.room_id, []);
        }
        imagesByRoomId.get(row.room_id).push(row.image_url);
    }

    return rooms.map((room) => ({
        ...room,
        images: imagesByRoomId.get(room.id) || (room.image_url ? [room.image_url] : []),
    }));
};

const RoomModel = {
    async getAll() {
        const query = `SELECT 
            rooms.id, 
            rooms.room_number, 
            rooms.type, 
            rooms.quality, 
            rooms.image_url, 
            rooms.description, 
            rooms.price, 
            rooms.capacity, 
            rooms.inn_id, 
            rooms.status, 
            rooms.block,
            inns.user_id
        FROM rooms
        INNER JOIN inns ON rooms.inn_id = inns.id`;
        const [rows] = await pool.query(query);
        return attachImagesToRooms(rows);
    },

    async getById(id) {
        const query = `SELECT 
            rooms.id, 
            rooms.room_number, 
            rooms.type, 
            rooms.quality, 
            rooms.image_url, 
            rooms.description, 
            rooms.price, 
            rooms.capacity, 
            rooms.inn_id, 
            rooms.status, 
            rooms.block,
            inns.user_id
        FROM rooms
        INNER JOIN inns ON rooms.inn_id = inns.id
        WHERE rooms.id = ?`;
        const [rows] = await pool.query(query, [id]);
        if (!rows.length) {
            return undefined;
        }
        const [roomWithImages] = await attachImagesToRooms(rows);
        return roomWithImages;
    },

    async getByInnId(innId) {
        const query = `SELECT 
            rooms.id, 
            rooms.room_number, 
            rooms.type, 
            rooms.quality, 
            rooms.image_url, 
            rooms.description, 
            rooms.price, 
            rooms.capacity, 
            rooms.inn_id, 
            rooms.status, 
            rooms.block,
            inns.user_id
        FROM rooms
        INNER JOIN inns ON rooms.inn_id = inns.id
        WHERE rooms.inn_id = ?`;
        const [rows] = await pool.query(query, [innId]);
        return attachImagesToRooms(rows);
    },

    async create(roomData) {
        const {
            room_number,
            type = null,
            quality = null,
            image_url = null,
            images = [],
            description = null,
            price,
            capacity = 1,
            inn_id,
            status = 1,
            block = 0
        } = roomData;

        const cleanImages = normalizeRoomImages(images, image_url);
        const resolvedCoverUrl = cleanImages[0] || image_url || null;

        const query = `INSERT INTO rooms (
            room_number,
            type,
            quality,
            image_url,
            description,
            price,
            capacity,
            inn_id,
            status,
            block
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const params = [
            room_number,
            type,
            quality,
            resolvedCoverUrl,
            description,
            price,
            capacity,
            inn_id,
            status,
            block
        ];

        const [result] = await pool.query(query, params);
        const newRoomId = result.insertId;

        for (let i = 0; i < cleanImages.length; i += 1) {
            await pool.query(
                'INSERT INTO room_images (room_id, image_url, sort_order) VALUES (?, ?, ?)',
                [newRoomId, cleanImages[i], i + 1]
            );
        }

        const createdRoom = {
            id: newRoomId,
            room_number,
            type,
            quality,
            image_url: resolvedCoverUrl,
            images: cleanImages,
            description,
            price,
            capacity,
            inn_id,
            status,
            block
        };

        const [innRows] = await pool.query(
            'SELECT user_id FROM inns WHERE id = ? LIMIT 1',
            [inn_id]
        );

        await auditModel.record({
            userId: innRows[0]?.user_id,
            tableName: 'rooms',
            action: 'INSERT',
            affectedId: newRoomId,
            oldData: null,
            newData: createdRoom
        });

        return createdRoom;
    },

    async blockById(id, userId) {
        const [rows] = await pool.query(
            `SELECT r.*, i.user_id
             FROM rooms r
             INNER JOIN inns i ON r.inn_id = i.id
             WHERE r.id = ?`,
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const { user_id: _ownerId, ...previousRoom } = rows[0];

        await pool.query('UPDATE rooms SET block = 1 WHERE id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'rooms',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousRoom,
            newData: { ...previousRoom, block: 1 }
        });

        return { success: true };
    },

    async unblockById(id, userId) {
        const [rows] = await pool.query(
            `SELECT r.*, i.user_id
             FROM rooms r
             INNER JOIN inns i ON r.inn_id = i.id
             WHERE r.id = ?`,
            [id]
        );

        if (!rows.length) {
            return { notFound: true };
        }

        if (Number(rows[0].user_id) !== Number(userId)) {
            return { forbidden: true };
        }

        const { user_id: _ownerId, ...previousRoom } = rows[0];

        await pool.query('UPDATE rooms SET block = 0 WHERE id = ?', [id]);

        await auditModel.record({
            userId,
            tableName: 'rooms',
            action: 'UPDATE',
            affectedId: id,
            oldData: previousRoom,
            newData: { ...previousRoom, block: 0 }
        });

        return { success: true };
    }
};

module.exports = RoomModel;