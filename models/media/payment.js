// Resumen: Valida los métodos de pago permitidos y provee consultas y actualizaciones de receipt_path y payment_method sobre la tabla reservations.
const pool = require('../../config/db');

const ALLOWED_PAYMENT_METHODS = Object.freeze([
  'bank_transfer',
  'binance',
  'mobile_payment',
  'paypal',
  'zelle',
  'zinli',
]);

function getClient(dbClient) {
  return dbClient && typeof dbClient.query === 'function' ? dbClient : pool;
}

function normalizePaymentMethod(method) {
  const normalized = String(method || '').trim().toLowerCase();
  return ALLOWED_PAYMENT_METHODS.includes(normalized) ? normalized : null;
}

async function getReservationPaymentById(dbClient, reservationId) {
  const numericId = Number(reservationId);
  if (!numericId) return null;

  const client = getClient(dbClient);
  const sql = `SELECT id, user_id, payment_method, receipt_path, reference_code, status, total_amount FROM reservations WHERE id = ? LIMIT 1`;
  const [rows] = await client.query(sql, [numericId]);
  return rows && rows[0] ? rows[0] : null;
}

async function updateReservationReceiptPath(
  dbClient,
  reservationId,
  receiptPath,
  paymentMethod = null
) {
  const numericId = Number(reservationId);
  if (!numericId) {
    return { affectedRows: 0 };
  }

  const client = getClient(dbClient);
  const normalizedMethod = paymentMethod ? normalizePaymentMethod(paymentMethod) : null;

  if (normalizedMethod) {
    const sql = `UPDATE reservations SET receipt_path = ?, payment_method = ? WHERE id = ?`;
    const [result] = await client.query(sql, [receiptPath, normalizedMethod, numericId]);
    return { affectedRows: result?.affectedRows ?? 0 };
  }

  const sql = `UPDATE reservations SET receipt_path = ? WHERE id = ?`;
  const [result] = await client.query(sql, [receiptPath, numericId]);
  return { affectedRows: result?.affectedRows ?? 0 };
}

async function clearReservationReceiptPath(dbClient, reservationId) {
  const numericId = Number(reservationId);
  if (!numericId) {
    return { affectedRows: 0 };
  }

  const client = getClient(dbClient);
  const sql = `UPDATE reservations SET receipt_path = NULL WHERE id = ?`;
  const [result] = await client.query(sql, [numericId]);
  return { affectedRows: result?.affectedRows ?? 0 };
}

module.exports = {
  ALLOWED_PAYMENT_METHODS,
  normalizePaymentMethod,
  getReservationPaymentById,
  updateReservationReceiptPath,
  clearReservationReceiptPath,
};