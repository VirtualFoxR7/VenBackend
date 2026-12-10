const UserModel = require("../models/userModel");

const requireAdmin = async (req, res, next) => {
  if (!req.user || !req.user.id) {
    return res.status(401).json({
      success: false,
      message: "Usuario no autenticado",
    });
  }

  if (req.user.profile_type !== "administrador") {
    return res.status(403).json({
      success: false,
      message: "Acceso denegado: se requiere rol de administrador",
    });
  }

  const dbUser = await UserModel.getById(req.user.id);

  if (!dbUser || dbUser.profile_type !== "administrador") {
    return res.status(403).json({
      success: false,
      message: "Permisos de administrador no vigentes",
    });
  }

  req.user.profile_type = dbUser.profile_type;
  return next();
};

module.exports = requireAdmin;
