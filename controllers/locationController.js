const LocationModel = require('../models/locationModel');

const LocationController = {
    async getStates(req, res) {
        try {
            const data = await LocationModel.getStates();
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener estados:', error);
            res.status(500).json({ success: false, error: 'Error al obtener estados' });
        }
    },

    async getMunicipalities(req, res) {
        try {
            const stateId = req.query.state_id || req.params.stateId || null;
            const data = await LocationModel.getMunicipalities(stateId);
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener municipios:', error);
            res.status(500).json({ success: false, error: 'Error al obtener municipios' });
        }
    },

    async getParishes(req, res) {
        try {
            const municipalityId = req.query.municipality_id || req.params.municipalityId || null;
            const data = await LocationModel.getParishes(municipalityId);
            res.json({ success: true, data });
        } catch (error) {
            console.error('Error al obtener parroquias:', error);
            res.status(500).json({ success: false, error: 'Error al obtener parroquias' });
        }
    }
};

module.exports = LocationController;