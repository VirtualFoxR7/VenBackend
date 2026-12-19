const pool = require('../../config/db');

async function getProfileMediaUrl(dbClient, userId, field) {
  const client = dbClient && typeof dbClient.query === 'function' ? dbClient : pool;
  const column = field === 'cover' ? 'banner_image_url' : 'profile_image_url';
  const sql = `SELECT ${column} FROM profile WHERE id = ? LIMIT 1`;
  const [rows] = await client.query(sql, [userId]);
  const currentUrl = rows && rows[0] ? rows[0][column] : null;
  return { column, currentUrl };
}

async function updateProfileMediaUrl(dbClient, userId, field, imageUrl) {
  const client = dbClient && typeof dbClient.query === 'function' ? dbClient : pool;
  const column = field === 'cover' ? 'banner_image_url' : 'profile_image_url';
  const sql = `UPDATE profile SET ${column} = ? WHERE id = ?`;
  const [result] = await client.query(sql, [imageUrl, userId]);
  return { column, result, affectedRows: result?.affectedRows ?? 0 };
}

module.exports = {
  getProfileMediaUrl,
  updateProfileMediaUrl,
};