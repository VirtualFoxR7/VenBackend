// Resumen: Gestiona la subida de comprobantes de pago a VenMedia en payments/{method}/res-{id}-{timestamp}.{ext}, actualiza receipt_path en reservations y permite consultar o eliminar el comprobante de forma sincronizada.
const { createClient } = require('@supabase/supabase-js');
const {
  normalizePaymentMethod,
  getReservationPaymentById,
  updateReservationReceiptPath,
  clearReservationReceiptPath,
} = require('../../models/media/payment');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const bucketName = process.env.SUPABASE_BUCKET || 'VenMedia';

const extensionByMime = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

function resolveDbClient(req) {
  return req.app.get('db') || req.app.get('pool') || global.db;
}

function extractStoragePath(receiptOrUrl, bucket) {
  if (!receiptOrUrl || typeof receiptOrUrl !== 'string') return null;
  const trimmed = receiptOrUrl.trim();
  if (!trimmed) return null;

  const marker = `/object/public/${bucket}/`;
  const idx = trimmed.indexOf(marker);
  if (idx !== -1) {
    const rawPath = trimmed.slice(idx + marker.length).split('?')[0];
    return rawPath ? decodeURIComponent(rawPath) : null;
  }

  return trimmed.replace(/^\/+/, '');
}

async function getPaymentReceiptController(req, res) {
  try {
    const reservationId = Number(req.params.reservationId);
    const dbClient = resolveDbClient(req);

    if (!reservationId) {
      return res.status(400).json({ success: false, message: 'ID de reservación inválido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const reservation = await getReservationPaymentById(dbClient, reservationId);
    if (!reservation) {
      return res.status(404).json({ success: false, message: 'Reservación no encontrada' });
    }

    const storagePath = extractStoragePath(reservation.receipt_path, bucketName);
    const publicUrl = storagePath
      ? supabase.storage.from(bucketName).getPublicUrl(storagePath)?.data?.publicUrl || null
      : null;

    return res.status(200).json({
      success: true,
      data: {
        reservation_id: reservation.id,
        payment_method: reservation.payment_method,
        receipt_path: reservation.receipt_path,
        public_url: publicUrl,
      },
    });
  } catch (error) {
    console.error('Error en getPaymentReceiptController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

async function uploadPaymentReceiptController(req, res) {
  try {
    const reservationId = Number(req.body?.reservationId || req.params?.reservationId);
    const rawMethod = req.body?.paymentMethod || req.body?.payment_method || req.params?.paymentMethod;
    const dbClient = resolveDbClient(req);

    if (!reservationId) {
      return res.status(400).json({ success: false, message: 'ID de reservación inválido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const reservation = await getReservationPaymentById(dbClient, reservationId);
    if (!reservation) {
      return res.status(404).json({ success: false, message: 'Reservación no encontrada' });
    }

    const paymentMethod = normalizePaymentMethod(rawMethod || reservation.payment_method);
    if (!paymentMethod) {
      return res.status(400).json({
        success: false,
        message: 'Método de pago inválido. Valores permitidos: bank_transfer, binance, mobile_payment, paypal, zelle, zinli',
      });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Archivo de comprobante requerido' });
    }

    const ext = extensionByMime[req.file.mimetype] || 'jpg';
    const receiptPath = `payments/${paymentMethod}/res-${reservationId}-${Date.now()}.${ext}`;

    const previousStoragePath = extractStoragePath(reservation.receipt_path, bucketName);

    const { error: uploadError } = await supabase.storage
      .from(bucketName)
      .upload(receiptPath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      return res.status(500).json({ success: false, message: 'Error al subir comprobante a storage' });
    }

    const { affectedRows } = await updateReservationReceiptPath(
      dbClient,
      reservationId,
      receiptPath,
      paymentMethod
    );

    if (!affectedRows) {
      await supabase.storage.from(bucketName).remove([receiptPath]);
      return res.status(500).json({ success: false, message: 'No se pudo guardar receipt_path en la reservación' });
    }

    if (previousStoragePath && previousStoragePath !== receiptPath) {
      const { error: removeOldError } = await supabase.storage
        .from(bucketName)
        .remove([previousStoragePath]);
      if (removeOldError) {
        console.error('No se pudo eliminar comprobante anterior en Supabase:', removeOldError);
      }
    }

    const publicUrl = supabase.storage.from(bucketName).getPublicUrl(receiptPath)?.data?.publicUrl || null;

    return res.status(201).json({
      success: true,
      data: {
        reservation_id: reservationId,
        payment_method: paymentMethod,
        receipt_path: receiptPath,
        public_url: publicUrl,
      },
    });
  } catch (error) {
    console.error('Error en uploadPaymentReceiptController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

async function deletePaymentReceiptController(req, res) {
  try {
    const reservationId = Number(req.params.reservationId);
    const dbClient = resolveDbClient(req);

    if (!reservationId) {
      return res.status(400).json({ success: false, message: 'ID de reservación inválido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const reservation = await getReservationPaymentById(dbClient, reservationId);
    if (!reservation) {
      return res.status(404).json({ success: false, message: 'Reservación no encontrada' });
    }

    const storagePath = extractStoragePath(reservation.receipt_path, bucketName);

    const { affectedRows } = await clearReservationReceiptPath(dbClient, reservationId);
    if (!affectedRows) {
      return res.status(500).json({ success: false, message: 'No se pudo limpiar receipt_path' });
    }

    if (storagePath) {
      const { error: removeError } = await supabase.storage
        .from(bucketName)
        .remove([storagePath]);
      if (removeError) {
        console.error('No se pudo eliminar el comprobante en Supabase:', removeError);
      }
    }

    return res.status(200).json({
      success: true,
      reservation_id: reservationId,
      receipt_path: null,
    });
  } catch (error) {
    console.error('Error en deletePaymentReceiptController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

module.exports = {
  getPaymentReceiptController,
  uploadPaymentReceiptController,
  deletePaymentReceiptController,
};