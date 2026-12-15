const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const pool = require('../db');

// Crear un nuevo lote
router.post('/', verifyToken, async (req, res) => {
    const {
        campo_id,
        nombre_lote,
        cultivo_id,
        especie,
        variedad,
        fecha_siembra,
        activo,
        campaña,
        porcentaje_agua_util_umbral,
        agua_util_total,
        capacidad_almacenamiento_2m,
        capacidad_extraccion,
        cn_soil,
        cn_man,
        tita_sup,
        tita_sup_pmp,
        tita_sup_cc,
        grupo_hidrologico,
        tipo_grano,
        cobertura_suelo,
        calidad_cobertura,
        practica_manejo
    } = req.body;

    try {
        const result = await pool.query(
            `INSERT INTO lotes (campo_id, nombre_lote, cultivo_id, especie, variedad, fecha_siembra, activo, campaña,
             porcentaje_agua_util_umbral, agua_util_total, capacidad_almacenamiento_2m, capacidad_extraccion,
             cn_soil, cn_man, tita_sup, tita_sup_pmp, tita_sup_cc,
             grupo_hidrologico, tipo_grano, cobertura_suelo, calidad_cobertura, practica_manejo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
            [campo_id, nombre_lote, cultivo_id, especie, variedad, fecha_siembra, activo, campaña,
             porcentaje_agua_util_umbral, agua_util_total, capacidad_almacenamiento_2m, capacidad_extraccion,
             cn_soil || null, cn_man || null, tita_sup || null, tita_sup_pmp || null, tita_sup_cc || null,
             grupo_hidrologico || null, tipo_grano || null, cobertura_suelo || null, calidad_cobertura || null, practica_manejo || null]
        );

        res.status(201).json({ message: 'Lote creado con éxito', loteId: result.rows[0].id });
    } catch (err) {
        console.error('Error al crear lote:', err);
        res.status(500).json({ error: 'Error del servidor', details: err.message });
    }
});

// Obtener todos los lotes
router.get('/', verifyToken, async (req, res) => {
    try {
        const result = await pool.query('SELECT id, nombre_lote FROM lotes');
        res.json(result.rows);
    } catch (err) {
        console.error('Error al obtener lotes:', err);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

// Obtener lotes de un campo específico
router.get('/campo/:campoId', verifyToken, async (req, res) => {
    try {
        const { campoId } = req.params;

        const result = await pool.query(`
            WITH campo_info AS (
                SELECT nombre_campo FROM campos WHERE id = $1
            )
            SELECT
                c.nombre_campo,
                l.id,
                l.nombre_lote,
                l.cultivo_id,
                l.especie,
                l.variedad,
                l.fecha_siembra,
                l.activo,
                l.campaña,
                l.porcentaje_agua_util_umbral,
                l.agua_util_total,
                l.capacidad_almacenamiento_2m,
                l.utilizar_un_metro,
                l.capacidad_extraccion,
                l.cn_soil,
                l.cn_man,
                l.tita_sup,
                l.tita_sup_pmp,
                l.tita_sup_cc,
                l.grupo_hidrologico,
                l.tipo_grano,
                l.cobertura_suelo,
                l.calidad_cobertura,
                l.practica_manejo,
                cu.nombre_cultivo,
                cu.indice_capacidad_extraccion
            FROM campo_info c
            CROSS JOIN LATERAL (
                SELECT * FROM lotes WHERE campo_id = $1
            ) l
            LEFT JOIN cultivos cu ON l.cultivo_id = cu.id
        `, [campoId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Campo no encontrado o sin lotes' });
        }

        const nombreCampo = result.rows[0].nombre_campo;
        const lotes = result.rows.map(row => {
            const { nombre_campo, ...loteData } = row;
            return loteData;
        });

        res.json({ nombre_campo: nombreCampo, lotes });
    } catch (err) {
        console.error('Error al obtener lotes del campo:', err);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

// Actualizar un lote
router.put('/:loteId', verifyToken, async (req, res) => {
    const { loteId } = req.params;
    const { nombre_lote, cultivo_id, especie, variedad, fecha_siembra, activo, campaña, porcentaje_agua_util_umbral,
            agua_util_total, capacidad_almacenamiento_2m, utilizar_un_metro, capacidad_extraccion,
            cn_soil, cn_man, tita_sup, tita_sup_pmp, tita_sup_cc,
            grupo_hidrologico, tipo_grano, cobertura_suelo, calidad_cobertura, practica_manejo } = req.body;

    try {
        if (utilizar_un_metro !== undefined && Object.keys(req.body).length === 1) {
            const updateResult = await pool.query(
                'UPDATE lotes SET utilizar_un_metro = $1 WHERE id = $2 RETURNING *',
                [utilizar_un_metro, loteId]
            );

            if (updateResult.rows.length === 0) {
                return res.status(404).json({ error: 'Lote no encontrado' });
            }

            return res.json(updateResult.rows[0]);
        }
        const result = await pool.query(
            `UPDATE lotes SET nombre_lote = $1, cultivo_id = $2, especie = $3, variedad = $4, fecha_siembra = $5,
             activo = $6, campaña = $7, porcentaje_agua_util_umbral = $8, agua_util_total = $9,
             capacidad_almacenamiento_2m = $10, utilizar_un_metro = COALESCE($11, utilizar_un_metro),
             capacidad_extraccion = $12,
             cn_soil = $13, cn_man = $14, tita_sup = $15, tita_sup_pmp = $16, tita_sup_cc = $17,
             grupo_hidrologico = $18, tipo_grano = $19, cobertura_suelo = $20, calidad_cobertura = $21, practica_manejo = $22
             WHERE id = $23 RETURNING *`,
            [nombre_lote, cultivo_id, especie, variedad, fecha_siembra, activo, campaña,
             porcentaje_agua_util_umbral, agua_util_total, capacidad_almacenamiento_2m, utilizar_un_metro, capacidad_extraccion,
             cn_soil || null, cn_man || null, tita_sup || null, tita_sup_pmp || null, tita_sup_cc || null,
             grupo_hidrologico || null, tipo_grano || null, cobertura_suelo || null, calidad_cobertura || null, practica_manejo || null,
             loteId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Lote no encontrado' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

// Eliminar un lote
router.delete('/:loteId', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { loteId } = req.params;

        // Eliminar registros dependientes en orden
        await client.query('DELETE FROM pronostico WHERE lote_id = $1', [loteId]);
        await client.query('DELETE FROM agua_util_inicial WHERE lote_id = $1', [loteId]);
        await client.query('DELETE FROM cambios_diarios WHERE lote_id = $1', [loteId]);
        await client.query('DELETE FROM estado_fenologico WHERE lote_id = $1', [loteId]);
        
        // Finalmente eliminar el lote
        const result = await client.query('DELETE FROM lotes WHERE id = $1 RETURNING *', [loteId]);

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Lote no encontrado' });
        }

        await client.query('COMMIT');
        res.json({ message: 'Lote eliminado con éxito' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al eliminar lote:', err);
        res.status(500).json({ error: 'Error del servidor' });
    } finally {
        client.release();
    }
});

// Nueva ruta para obtener el cultivo de un lote específico para una campaña
router.get('/:loteId/cultivo', verifyToken, async (req, res) => {
    const { loteId } = req.params;
    const { campaña } = req.query;

    try {
        const result = await pool.query(
            `SELECT l.cultivo_id, l.especie, c.nombre_cultivo 
             FROM lotes l 
             LEFT JOIN cultivos c ON l.cultivo_id = c.id 
             WHERE l.id = $1 AND l.campaña = $2`,
            [loteId, campaña]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'No se encontró cultivo para el lote y campaña especificados' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al obtener cultivo del lote:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

router.get('/:loteId', verifyToken, async (req, res) => {
    try {
        const { loteId } = req.params;

        const result = await pool.query(`
            SELECT 
                l.id,
                l.nombre_lote,
                l.campo_id,
                l.cultivo_id,
                l.especie,
                l.variedad,
                l.fecha_siembra,
                l.activo,
                l.campaña,
                l.porcentaje_agua_util_umbral,
                l.agua_util_total,
                l.capacidad_almacenamiento_2m,
                l.capacidad_extraccion,
                c.nombre_campo,
                cu.nombre_cultivo,
                cu.indice_capacidad_extraccion
            FROM lotes l
            LEFT JOIN campos c ON l.campo_id = c.id
            LEFT JOIN cultivos cu ON l.cultivo_id = cu.id
            WHERE l.id = $1
        `, [loteId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Lote no encontrado' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al obtener lote:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

router.post('/:loteId/corregir-dias', verifyToken, async (req, res) => {
    const { corregirDiasLote } = require('../controllers/simulationController');
    return corregirDiasLote(req, res);
});

module.exports = router;