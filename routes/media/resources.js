// Resumen: Expone los endpoints REST para listar, subir, reordenar y eliminar imágenes de recursos (inn, room, vehicle) con multer en memoria.
const express = require('express');
const multer = require('multer');
const {
  listResourceImagesController,
  uploadResourceImageController,
  reorderResourceImageController,
  deleteResourceImageController,
} = require('../../controllers/media/resources');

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

router.get('/media/resources/:resourceType/:resourceId', listResourceImagesController);
router.post('/media/resources', handleSingleFileUpload, uploadResourceImageController);
router.post('/media/resources/:resourceType/:resourceId', handleSingleFileUpload, uploadResourceImageController);
router.patch('/media/resources/:resourceType/:resourceId/:imageId/order', reorderResourceImageController);
router.delete('/media/resources/:resourceType/:resourceId/:imageId', deleteResourceImageController);

module.exports = router;