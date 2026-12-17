// Resumen: Gestiona la subida de imágenes a VenMedia bajo {bien}/{id}, su registro en {bien}_images, el reordenamiento por sort_order y el borrado sincronizado en base de datos y Supabase Storage.
const { createClient } = require('@supabase/supabase-js');
const {
  getResourceMediaConfig,
  listResourceImages,
  getResourceImageById,
  insertResourceImage,
  updateResourceImageOrder,
  deleteResourceImage,
} = require('../../models/media/resources');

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
};

function extractStoragePathFromUrl(url, bucket) {
  if (!url || typeof url !== 'string') return null;
  const marker = `/object/public/${bucket}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split('?')[0];
  return rawPath ? decodeURIComponent(rawPath) : null;
}

function resolveDbClient(req) {
  return req.app.get('db') || req.app.get('pool') || global.db;
}

async function listResourceImagesController(req, res) {
  try {
    const resourceType = req.params.resourceType || req.query.resourceType;
    const resourceId = Number(req.params.resourceId || req.query.resourceId);
    const config = getResourceMediaConfig(resourceType);
    const dbClient = resolveDbClient(req);

    if (!config) {
      return res.status(400).json({ success: false, message: 'Tipo de recurso no válido' });
    }

    if (!resourceId) {
      return res.status(400).json({ success: false, message: 'Identificador de recurso inválido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const images = await listResourceImages(dbClient, resourceType, resourceId);
    return res.status(200).json({ success: true, data: images });
  } catch (error) {
    console.error('Error en listResourceImagesController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

async function uploadResourceImageController(req, res) {
  try {
    const resourceType = req.body?.resourceType || req.params?.resourceType;
    const resourceId = Number(req.body?.resourceId || req.params?.resourceId);
    const requestedOrder = req.body?.sortOrder !== undefined && req.body?.sortOrder !== ''
      ? Number(req.body.sortOrder)
      : null;

    const config = getResourceMediaConfig(resourceType);
    const dbClient = resolveDbClient(req);

    if (!config) {
      return res.status(400).json({ success: false, message: 'Tipo de recurso no válido' });
    }

    if (!resourceId) {
      return res.status(400).json({ success: false, message: 'Identificador de recurso inválido' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Archivo requerido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const ext = extensionByMime[req.file.mimetype] || 'jpg';
    const filePath = `${config.folder}/${resourceId}/${config.folder}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(bucketName)
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      return res.status(500).json({ success: false, message: 'Error al subir a storage' });
    }

    const { data: publicUrlData } = supabase.storage
      .from(bucketName)
      .getPublicUrl(filePath);

    const imageUrl = publicUrlData?.publicUrl;

    if (!imageUrl) {
      await supabase.storage.from(bucketName).remove([filePath]);
      return res.status(500).json({ success: false, message: 'No se generó URL pública' });
    }

    const inserted = await insertResourceImage(
      dbClient,
      resourceType,
      resourceId,
      imageUrl,
      requestedOrder
    );

    if (!inserted.affectedRows) {
      await supabase.storage.from(bucketName).remove([filePath]);
      return res.status(500).json({ success: false, message: 'No se pudo registrar la imagen' });
    }

    return res.status(201).json({
      success: true,
      data: {
        id: inserted.id,
        resource_id: resourceId,
        image_url: imageUrl,
        sort_order: inserted.sortOrder,
      },
    });
  } catch (error) {
    console.error('Error en uploadResourceImageController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

async function reorderResourceImageController(req, res) {
  try {
    const resourceType = req.params.resourceType || req.body?.resourceType;
    const resourceId = Number(req.params.resourceId || req.body?.resourceId);
    const imageId = Number(req.params.imageId || req.body?.imageId);
    const sortOrder = Number(req.body?.sortOrder);

    const config = getResourceMediaConfig(resourceType);
    const dbClient = resolveDbClient(req);

    if (!config || !resourceId || !imageId || Number.isNaN(sortOrder)) {
      return res.status(400).json({ success: false, message: 'Parámetros inválidos para reordenar' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const { affectedRows } = await updateResourceImageOrder(
      dbClient,
      resourceType,
      resourceId,
      imageId,
      sortOrder
    );

    if (!affectedRows) {
      return res.status(404).json({ success: false, message: 'Imagen no encontrada para el recurso' });
    }

    return res.status(200).json({ success: true, affectedRows });
  } catch (error) {
    console.error('Error en reorderResourceImageController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

async function deleteResourceImageController(req, res) {
  try {
    const resourceType = req.params.resourceType || req.body?.resourceType;
    const resourceId = Number(req.params.resourceId || req.body?.resourceId);
    const imageId = Number(req.params.imageId || req.body?.imageId);

    const config = getResourceMediaConfig(resourceType);
    const dbClient = resolveDbClient(req);

    if (!config || !resourceId || !imageId) {
      return res.status(400).json({ success: false, message: 'Parámetros inválidos para eliminar' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const existing = await getResourceImageById(dbClient, resourceType, resourceId, imageId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Imagen no encontrada' });
    }

    const { affectedRows } = await deleteResourceImage(dbClient, resourceType, resourceId, imageId);
    if (!affectedRows) {
      return res.status(404).json({ success: false, message: 'No se pudo eliminar el registro de imagen' });
    }

    const storagePath = extractStoragePathFromUrl(existing.image_url, bucketName);
    if (storagePath) {
      const { error: removeError } = await supabase.storage
        .from(bucketName)
        .remove([storagePath]);
      if (removeError) {
        console.error('No se pudo eliminar la imagen de recurso en Supabase:', removeError);
      }
    }

    return res.status(200).json({ success: true, deletedId: imageId, affectedRows });
  } catch (error) {
    console.error('Error en deleteResourceImageController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

module.exports = {
  listResourceImagesController,
  uploadResourceImageController,
  reorderResourceImageController,
  deleteResourceImageController,
};