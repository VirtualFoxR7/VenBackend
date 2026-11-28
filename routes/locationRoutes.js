const express = require('express');
const router = express.Router();
const LocationController = require('../controllers/locationController');

router.get('/states', LocationController.getStates);
router.get('/municipalities', LocationController.getMunicipalities);
router.get('/parishes', LocationController.getParishes);

module.exports = router;