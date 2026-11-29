const jwt = require('jsonwebtoken');

const authMiddleware = (req, res, next) => {
    const authHeader = req.headers.authorization || req.headers.Authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            success: false,
            message: 'Token de autenticación no proporcionado'
        });
    }

    if (!process.env.JWT_SECRET) {
        console.error('[Auth] Falta configurar JWT_SECRET en las variables de entorno.');
        return res.status(500).json({
            success: false,
            error: 'Error de configuración de autenticación en el servidor'
        });
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = {
            ...decoded,
            id: decoded.id ?? decoded.userId ?? decoded.sub
        };
        return next();
    } catch (error) {
        const isExpired = error.name === 'TokenExpiredError';
        return res.status(401).json({
            success: false,
            message: isExpired ? 'El token ha expirado' : 'Token inválido'
        });
    }
};

module.exports = authMiddleware;