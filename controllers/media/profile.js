const { createClient } = require('@supabase/supabase-js');
const { getProfileMediaUrl, updateProfileMediaUrl } = require('../../models/media/profile');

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

async function uploadProfileMediaController(req, res) {
  try {
    const userId = Number(req.user?.id || req.body?.userId);
    const field = req.body?.field === 'cover' ? 'cover' : 'avatar';
    const dbClient = req.app.get('db') || req.app.get('pool') || global.db;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'No autenticado' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Archivo requerido' });
    }

    if (!dbClient) {
      return res.status(500).json({ success: false, message: 'Conexión de base de datos no disponible' });
    }

    const { currentUrl } = await getProfileMediaUrl(dbClient, userId, field);
    const previousStoragePath = extractStoragePathFromUrl(currentUrl, bucketName);

    const ext = extensionByMime[req.file.mimetype] || 'jpg';
    const filePath = `profiles/${userId}/${field}-${Date.now()}.${ext}`;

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
      return res.status(500).json({ success: false, message: 'No se generó URL pública' });
    }

    const { column, affectedRows } = await updateProfileMediaUrl(dbClient, userId, field, imageUrl);

    if (affectedRows === 0) {
      await supabase.storage.from(bucketName).remove([filePath]);
      return res.status(404).json({
        success: false,
        message: 'No se encontró un perfil para actualizar la imagen',
      });
    }

    if (previousStoragePath && previousStoragePath !== filePath) {
      const { error: removeError } = await supabase.storage
        .from(bucketName)
        .remove([previousStoragePath]);
      if (removeError) {
        console.error('No se pudo eliminar la imagen anterior en Supabase:', removeError);
      }
    }

    return res.status(200).json({
      success: true,
      field,
      column,
      affectedRows,
      url: imageUrl,
      [column]: imageUrl,
    });
  } catch (error) {
    console.error('Error en uploadProfileMediaController:', error);
    return res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

module.exports = {
  uploadProfileMediaController,
};