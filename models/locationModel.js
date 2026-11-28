// Resumen: Define las consultas en LocationModel para obtener estados activos, municipios filtrados por state_id y parroquias filtradas por municipality_id según el esquema de la base de datos venbooking.
const pool = require('../config/db');

const LocationModel = {
    async getStates() {
        const query = `SELECT id, name, flag_url, status
            FROM states
            WHERE status = 1
            ORDER BY name ASC`;
        const [rows] = await pool.query(query);
        return rows;
    },

    async getMunicipalities(stateId = null) {
        if (stateId) {
            const query = `SELECT id, state_id, name, flag_url, status
                FROM municipalities
                WHERE state_id = ? AND status = 1
                ORDER BY name ASC`;
            const [rows] = await pool.query(query, [stateId]);
            return rows;
        }

        const query = `SELECT id, state_id, name, flag_url, status
            FROM municipalities
            WHERE status = 1
            ORDER BY name ASC`;
        const [rows] = await pool.query(query);
        return rows;
    },

    async getParishes(municipalityId = null) {
        if (municipalityId) {
            const query = `SELECT id, municipality_id, name, status
                FROM parishes
                WHERE municipality_id = ? AND status = 1
                ORDER BY name ASC`;
            const [rows] = await pool.query(query, [municipalityId]);
            return rows;
        }

        const query = `SELECT id, municipality_id, name, status
            FROM parishes
            WHERE status = 1
            ORDER BY name ASC`;
        const [rows] = await pool.query(query);
        return rows;
    }
};

module.exports = LocationModel;