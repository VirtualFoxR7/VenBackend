const express = require('express');
const multer = require('multer');
const { uploadProfileMediaController } = require('../../controllers/media/profile');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function handleSingleFileUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.code === 'LIMIT_FILE_SIZE'
          ? 'El archivo supera el límite de 10 MB'
          : 'Error al procesar el archivo enviado',
      });
    }
    return next();
  });
}

router.post('/profile/media', handleSingleFileUpload, uploadProfileMediaController);

module.exports = router;