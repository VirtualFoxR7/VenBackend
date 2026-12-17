// Resumen: Resuelve la tabla y llave foránea según el tipo de bien y provee operaciones de consulta, inserción, reordenamiento y eliminación sobre {bien}_images.
const pool = require('../../config/db');

const RESOURCE_CONFIG = {
  inn: {
    table: 'inn_images',
    foreignKey: 'inn_id',
    folder: 'inn',
  },
  room: {
    table: 'room_images',
    foreignKey: 'room_id',
    folder: 'room',
  },
  vehicle: {
    table: 'vehicle_images',
    foreignKey: 'vehicle_id',
    folder: 'vehicle',
  },
};

function getClient(dbClient) {
  return dbClient && typeof dbClient.query === 'function' ? dbClient : pool;
}

function getResourceMediaConfig(resourceType) {
  const key = String(resourceType || '').trim().toLowerCase();
  return RESOURCE_CONFIG[key] || null;
}

async function listResourceImages(dbClient, resourceType, resourceId) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  if (!config || !numericResourceId) return [];

  const client = getClient(dbClient);
  const sql = `SELECT id, ${config.foreignKey} AS resource_id, image_url, sort_order FROM ${config.table} WHERE ${config.foreignKey} = ? ORDER BY sort_order ASC, id ASC`;
  const [rows] = await client.query(sql, [numericResourceId]);
  return rows || [];
}

async function getResourceImageById(dbClient, resourceType, resourceId, imageId) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  const numericImageId = Number(imageId);
  if (!config || !numericResourceId || !numericImageId) return null;

  const client = getClient(dbClient);
  const sql = `SELECT id, ${config.foreignKey} AS resource_id, image_url, sort_order FROM ${config.table} WHERE id = ? AND ${config.foreignKey} = ? LIMIT 1`;
  const [rows] = await client.query(sql, [numericImageId, numericResourceId]);
  return rows && rows[0] ? rows[0] : null;
}

async function getNextSortOrder(dbClient, resourceType, resourceId) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  if (!config || !numericResourceId) return 1;

  const client = getClient(dbClient);
  const sql = `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM ${config.table} WHERE ${config.foreignKey} = ?`;
  const [rows] = await client.query(sql, [numericResourceId]);
  return rows && rows[0] ? Number(rows[0].next_order) || 1 : 1;
}

async function insertResourceImage(dbClient, resourceType, resourceId, imageUrl, sortOrder = null) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  if (!config || !numericResourceId || !imageUrl) {
    return { insertId: null, affectedRows: 0, sortOrder: 1 };
  }

  const client = getClient(dbClient);
  const resolvedOrder = sortOrder !== null && sortOrder !== undefined
    ? Number(sortOrder)
    : await getNextSortOrder(client, resourceType, numericResourceId);

  const sql = `INSERT INTO ${config.table} (${config.foreignKey}, image_url, sort_order) VALUES (?, ?, ?)`;
  const [result] = await client.query(sql, [numericResourceId, imageUrl, resolvedOrder]);

  return {
    id: result?.insertId ?? null,
    resourceId: numericResourceId,
    imageUrl,
    sortOrder: resolvedOrder,
    affectedRows: result?.affectedRows ?? 0,
  };
}

async function updateResourceImageOrder(dbClient, resourceType, resourceId, imageId, sortOrder) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  const numericImageId = Number(imageId);
  const numericOrder = Number(sortOrder);
  if (!config || !numericResourceId || !numericImageId || Number.isNaN(numericOrder)) {
    return { affectedRows: 0 };
  }

  const client = getClient(dbClient);
  const sql = `UPDATE ${config.table} SET sort_order = ? WHERE id = ? AND ${config.foreignKey} = ?`;
  const [result] = await client.query(sql, [numericOrder, numericImageId, numericResourceId]);
  return { affectedRows: result?.affectedRows ?? 0 };
}

async function deleteResourceImage(dbClient, resourceType, resourceId, imageId) {
  const config = getResourceMediaConfig(resourceType);
  const numericResourceId = Number(resourceId);
  const numericImageId = Number(imageId);
  if (!config || !numericResourceId || !numericImageId) {
    return { affectedRows: 0 };
  }

  const client = getClient(dbClient);
  const sql = `DELETE FROM ${config.table} WHERE id = ? AND ${config.foreignKey} = ?`;
  const [result] = await client.query(sql, [numericImageId, numericResourceId]);
  return { affectedRows: result?.affectedRows ?? 0 };
}

module.exports = {
  RESOURCE_CONFIG,
  getResourceMediaConfig,
  listResourceImages,
  getResourceImageById,
  getNextSortOrder,
  insertResourceImage,
  updateResourceImageOrder,
  deleteResourceImage,
};