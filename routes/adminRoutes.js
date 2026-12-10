// Resumen: Agrega rutas administrativas para actualizar y alternar el estatus de disponibilidad de recursos manteniendo intactas las rutas existentes.
const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const authMiddleware = require("../middlewares/authMiddleware");
const requireAdmin = require("../middlewares/requireAdmin");

router.use(authMiddleware, requireAdmin);

router.get("/status", adminController.getAdminStatus);

router.get("/users", adminController.listUsers);
router.patch("/users/:id/block", adminController.setUserBlockStatus);

router.get("/resources", adminController.listResources);
router.patch(
  "/resources/:resourceType/:id/block",
  adminController.setResourceBlockStatus,
);
router.patch(
  "/resources/:resourceType/:id/status",
  adminController.setResourceStatus,
);
router.patch(
  "/resources/:resourceType/:id/toggle-status",
  adminController.toggleResourceStatus,
);

router.get("/reservations/pending", adminController.listPendingReservations);
router.get("/reservations", adminController.listReservations);
router.patch(
  "/reservations/:id/status",
  adminController.updateReservationStatus,
);

router.get("/audit-logs", adminController.listAuditLogs);

module.exports = router;