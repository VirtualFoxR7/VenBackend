// Resumen: Expone los endpoints REST para consultar, subir y eliminar comprobantes de pago de reservaciones en memoria con multer.
const express = require('express');
const multer = require('multer');
const {
  getPaymentReceiptController,
  uploadPaymentReceiptController,
  deletePaymentReceiptController,
} = require('../../controllers/media/payment');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function handleSingleReceiptUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.code === 'LIMIT_FILE_SIZE'
          ? 'El comprobante supera el límite de 10 MB'
          : 'Error al procesar el archivo de comprobante',
      });
    }
    return next();
  });
}

router.get('/media/payments/:reservationId', getPaymentReceiptController);
router.post('/media/payments', handleSingleReceiptUpload, uploadPaymentReceiptController);
router.post('/media/payments/:reservationId', handleSingleReceiptUpload, uploadPaymentReceiptController);
router.delete('/media/payments/:reservationId', deletePaymentReceiptController);

module.exports = router;