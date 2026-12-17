// Resumen: Integra los enrutadores de medios de perfil y de recursos (inn, room, vehicle) en /api y registra el pool de base de datos en la instancia de Express.
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');

const innRoutes = require('./routes/resources/innRoutes');
const roomRoutes = require('./routes/resources/roomRoutes');
const vehicleRoutes = require('./routes/resources/vehicleRoutes');
const userRoutes = require('./routes/userRoutes');
const locationRoutes = require('./routes/locationRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const auditRoutes = require('./routes/auditRoutes');
const adminRoutes = require('./routes/adminRoutes');
const profileMediaRoutes = require('./routes/media/profile');
const resourceMediaRoutes = require('./routes/media/resources');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('db', pool);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/api', innRoutes);
app.use('/api', roomRoutes);
app.use('/api', vehicleRoutes);
app.use('/api', userRoutes);
app.use('/api', locationRoutes);
app.use('/api', reservationRoutes);
app.use('/api', auditRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', profileMediaRoutes);
app.use('/api', resourceMediaRoutes);

app.get('/api/test-db', async (req, res) => {
  console.log('[Servidor] Petición de prueba de base de datos recibida.');
  try {
    const [rows] = await pool.query('SELECT 1 + 1 AS solution');
    console.log('[Servidor] Respuesta exitosa obtenida de la base de datos:', rows);
    res.status(200).json({
      success: true,
      message: 'Conexión con la base de datos establecida correctamente',
      solution: rows[0].solution
    });
  } catch (error) {
    console.error('[Servidor] Error al consultar la base de datos:', error);
    res.status(500).json({
      success: false,
      message: 'Fallo en la conexión con la base de datos',
      error: error.message
    });
  }
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Ruta no encontrada'
  });
});

app.use((err, req, res, next) => {
  console.error('[Servidor] Error no controlado:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Error interno del servidor'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});