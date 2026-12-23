const express = require('express');
const router = express.Router();
const pool = require('../db');
const { verifyToken } = require('../middleware/auth');
const { calcularKCUnificado } = require('../utils/kcCalculator');
const { calcularAbsorcionEfectiva } = require('../utils/calculosHidricos');




// Función para convertir valores nulos o undefined a 0
const convertToNumberOrZero = (value) => {
    const number = parseFloat(value);
    return isNaN(number) ? 0 : number;
};

const calcularETC = (evapotranspiracion, kc) => {
    const eto = parseFloat(evapotranspiracion) || 0;
    const kcValue = parseFloat(kc) || 0;
    const etc = eto * kcValue;
    
    // Validar que el resultado sea un número válido
    if (isNaN(etc)) {
        console.warn(`ETC resultó en NaN: ETo(${eto}) * KC(${kcValue})`);
        return 0;
    }
    
    return etc;
};



// Función para calcular crecimiento radicular
async function calcularCrecimientoRadicular(client, loteId, diasDesdeSiembra) {
    if (diasDesdeSiembra <= 6) return 0;

    const cultivoResult = await client.query(
        'SELECT indice_crecimiento_radicular FROM cultivos WHERE id = (SELECT cultivo_id FROM lotes WHERE id = $1)',
        [loteId]
    );
    
    const ultimoCrecimientoResult = await client.query(
        'SELECT crecimiento_radicular FROM cambios_diarios WHERE lote_id = $1 ORDER BY fecha_cambio DESC LIMIT 1',
        [loteId]
    );

    const indice = convertToNumberOrZero(cultivoResult.rows[0]?.indice_crecimiento_radicular);
    const ultimoCrecimiento = convertToNumberOrZero(ultimoCrecimientoResult.rows[0]?.crecimiento_radicular);

    return ultimoCrecimiento > 0 ? ultimoCrecimiento + indice : indice;
}

// Convierte a número o null (para campos opcionales como temperaturas)
const toNumberOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = parseFloat(value);
    return isNaN(number) ? null : number;
};

const esAdmin = (req) => req.user?.role?.toLowerCase() === 'admin';

// Calcula grados días a partir de temp máx/mín y la temperatura base del cultivo del lote
async function calcularGradosDias(client, loteId, tempMax, tempMin) {
    if (tempMax === null || tempMin === null) return null;
    const { rows } = await client.query(`
        SELECT COALESCE(c.temp_base_grados_dias, 10) AS temp_base
        FROM lotes l JOIN cultivos c ON c.id = l.cultivo_id
        WHERE l.id = $1
    `, [loteId]);
    const tempBase = parseFloat(rows[0]?.temp_base ?? 10);
    return Math.max(0, parseFloat((((tempMax + tempMin) / 2) - tempBase).toFixed(2)));
}


// Obtener todos los cambios diarios para un lote
router.get('/:loteId', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        const { rows } = await client.query(
            'SELECT * FROM cambios_diarios WHERE lote_id = $1 ORDER BY fecha_cambio DESC',
            [req.params.loteId]
        );
        res.json(rows);
    } catch (err) {
        console.error('Error al obtener cambios diarios:', err);
        res.status(500).json({ error: 'Error del servidor' });
    } finally {
        client.release();
    }
});




// Crear nuevo cambio diario
router.post('/', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            lote_id,
            fecha_cambio,
            riego_cantidad = 0,
            riego_fecha_inicio = null,
            precipitaciones = 0,
            humedad = 0,
            temperatura = 0,
            evapotranspiracion = 0,
            correccion_agua = 0,
            temp_max = null,
            temp_min = null,
        } = req.body;

        // Validación básica
        if (!lote_id) {
            return res.status(400).json({ error: 'ID de lote requerido' });
        }
        
        if (!fecha_cambio) {
            return res.status(400).json({ error: 'Fecha de cambio requerida' });
        }

        // Validación de valores numéricos
        const safeRiego = parseFloat(riego_cantidad) || 0;
        const safePrecipitaciones = parseFloat(precipitaciones) || 0;
        const safeHumedad = parseFloat(humedad) || 0;
        const safeTemperatura = parseFloat(temperatura) || 0;
        const safeEvapotranspiracion = parseFloat(evapotranspiracion) || 0;
        // Solo los administradores pueden cargar correcciones de agua
        const safeCorreccion = esAdmin(req) ? (parseFloat(correccion_agua) || 0) : 0;
        const safeTempMax = esAdmin(req) ? toNumberOrNull(temp_max) : null;
        const safeTempMin = esAdmin(req) ? toNumberOrNull(temp_min) : null;

        if (safeTempMax !== null && safeTempMin !== null && safeTempMin > safeTempMax) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La temperatura mínima no puede ser mayor que la máxima' });
        }

        // Obtener fecha de siembra y datos del lote (incluye parámetros CN y capacidad_extraccion)
        const { rows } = await client.query(
            'SELECT fecha_siembra, cultivo_id, cn_soil, cn_man, au_pmp, tita_sup_pmp, tita_sup_cc, capacidad_extraccion FROM lotes WHERE id = $1 AND activo = true',
            [lote_id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Lote no encontrado o no está activo' });
        }

        const loteInfo = rows[0];

        // Verificar explícitamente que hay fecha de siembra
        if (!loteInfo.fecha_siembra) {
            console.error(`El lote ${lote_id} no tiene fecha de siembra definida`);
            return res.status(400).json({ 
                error: 'Fecha de siembra no definida',
                details: 'Defina una fecha de siembra válida para este lote antes de crear cambios diarios'
            });
        }

        // Log para verificar la fecha de siembra
       // console.log(`Lote ${lote_id} - Fecha de siembra: ${loteInfo.fecha_siembra}`);

        // Verificar máximo de días
        const { rows: [maxDays] } = await client.query(`
            SELECT MAX(GREATEST(cc.indice_dias, COALESCE(ccl.dias_correccion, cc.indice_dias))) as max_dias
            FROM coeficiente_cultivo cc
            LEFT JOIN coeficiente_cultivo_lote ccl ON ccl.lote_id = $2 AND ccl.coeficiente_cultivo_id = cc.id
            WHERE cc.cultivo_id = $1
        `, [loteInfo.cultivo_id, lote_id]);

        const maxDiasSimulacion = parseInt(maxDays?.max_dias) || 150;
        
        // Calcular días desde siembra de forma segura
        let diasDesdeSiembra;
        try {
            const { rows: [{ dias_calculados }] } = await client.query(
                `SELECT ($2::date - $1::date) + 1 as dias_calculados`,
                [loteInfo.fecha_siembra, fecha_cambio]
            );
            
            diasDesdeSiembra = parseInt(dias_calculados);
            
            // Validación de seguridad
            if (isNaN(diasDesdeSiembra) || diasDesdeSiembra < 1) {
                console.error(`Días calculados inválidos: ${dias_calculados}. Fechas: siembra=${loteInfo.fecha_siembra}, cambio=${fecha_cambio}`);
                return res.status(400).json({ 
                    error: 'Error en el cálculo de días desde siembra',
                    details: `Fecha de siembra: ${loteInfo.fecha_siembra}, Fecha de cambio: ${fecha_cambio}`
                });
            }
            
            console.log(`Días desde siembra calculados correctamente: ${diasDesdeSiembra} (siembra: ${loteInfo.fecha_siembra}, cambio: ${fecha_cambio})`);
            
        } catch (error) {
            console.error('Error al calcular días desde siembra con PostgreSQL:', error);
            return res.status(400).json({ 
                error: 'Error en el cálculo de días desde siembra',
                details: error.message
            });
        }

        // Rechazar si se excede el máximo de días
        if (diasDesdeSiembra > maxDiasSimulacion) {
            return res.status(400).json({ 
                error: 'No se pueden crear cambios diarios después del máximo de días configurado',
                maxDias: maxDiasSimulacion,
                diasActuales: diasDesdeSiembra
            });
        }

        // Calcular KC y ETC de forma segura
        let kc, etc, lluvia_efectiva, riego_efectivo, aguaUtilAnterior = 0, aguaUtil1mAnteriorPost = 0;
        try {
            // Usar función unificada para calcular KC
            kc = await calcularKCUnificado(client, lote_id, diasDesdeSiembra);
            if (kc === null) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    error: 'No se puede calcular KC para este lote',
                    details: `No hay coeficientes KC definidos para el día ${diasDesdeSiembra} del lote ${lote_id}. ` +
                            'Por favor, configure los coeficientes KC del cultivo antes de crear cambios diarios.',
                    loteId: lote_id,
                    diasDesdeSiembra: diasDesdeSiembra
                });
            }

            // Calcular ETC usando la función helper consistente
            etc = calcularETC(safeEvapotranspiracion, kc);

            // Obtener agua_util_1m del día anterior para calcular tita_sup dinámicamente (CN)
            const { rows: prevAu1mRowsPost } = await client.query(
                'SELECT agua_util_1m, agua_util_diaria FROM cambios_diarios WHERE lote_id = $1 AND fecha_cambio < $2 ORDER BY fecha_cambio DESC LIMIT 1',
                [lote_id, fecha_cambio]
            );
            aguaUtil1mAnteriorPost = prevAu1mRowsPost.length > 0 ? parseFloat(prevAu1mRowsPost[0].agua_util_1m) || 0 : 0;
            aguaUtilAnterior = prevAu1mRowsPost.length > 0 ? parseFloat(prevAu1mRowsPost[0].agua_util_diaria) || 0 : 0;

            // Usar agua_util_1m del día anterior para CN (tita_sup del horizonte superficial)
            lluvia_efectiva = calcularAbsorcionEfectiva(safePrecipitaciones, loteInfo, aguaUtil1mAnteriorPost);
            riego_efectivo = calcularAbsorcionEfectiva(safeRiego, loteInfo, aguaUtil1mAnteriorPost);

            if (isNaN(lluvia_efectiva)) lluvia_efectiva = 0;
            if (isNaN(riego_efectivo)) riego_efectivo = 0;

        } catch (error) {
            console.error('Error al calcular KC, ETC o lluvia efectiva:', error);
            kc = null;
            etc = 0;
            lluvia_efectiva = 0;
            riego_efectivo = 0;
        }

        // Calcular agua_util_diaria (balance zona radicular)
        const { rows: cultivoRowsPost } = await client.query(
            `SELECT c.indice_capacidad_extraccion
             FROM cultivos c JOIN lotes l ON l.cultivo_id = c.id WHERE l.id = $1`,
            [lote_id]
        );
        const indiceCapacidadExtraccionPost = parseFloat(cultivoRowsPost[0]?.indice_capacidad_extraccion) || 0;
        const capacidadExtraccionPost = indiceCapacidadExtraccionPost * aguaUtilAnterior;
        const perdidaPost = Math.min(capacidadExtraccionPost, etc || 0);
        const agua_util_diaria = Math.max(0, parseFloat(
            (aguaUtilAnterior + lluvia_efectiva + riego_efectivo - perdidaPost + safeCorreccion).toFixed(2)
        ));

        // Calcular agua_util_1m (balance primer metro, igual que simulación)
        const { rows: auInicialRowsPost } = await client.query(
            'SELECT COALESCE(SUM(valor), 0) as au1m FROM agua_util_inicial WHERE lote_id = $1 AND estratos <= 5',
            [lote_id]
        );
        const auInicial1mPost = parseFloat(auInicialRowsPost[0]?.au1m) || 0;
        const capExtraccionPctPost = parseFloat(loteInfo.capacidad_extraccion) || 0;
        const esPrimerDiaPost = diasDesdeSiembra === 1 || aguaUtil1mAnteriorPost === 0;
        const au1mPrevPost = aguaUtil1mAnteriorPost <= 0 ? auInicial1mPost * 0.1 : aguaUtil1mAnteriorPost;
        const capExt1mPost = Math.max(0.8, au1mPrevPost * capExtraccionPctPost / 100);
        const etr1mPost = Math.min(etc || 0, capExt1mPost);
        const gananciaAguaPost = lluvia_efectiva + riego_efectivo + safeCorreccion;
        const agua_util_1m = Math.max(0, parseFloat(
            ((esPrimerDiaPost ? auInicial1mPost : aguaUtil1mAnteriorPost) - etr1mPost + gananciaAguaPost).toFixed(2)
        ));

        // Insertar en la base de datos con valores validados
        const insertResult = await client.query(
            `INSERT INTO cambios_diarios
            (lote_id, fecha_cambio, riego_cantidad, riego_fecha_inicio,
             precipitaciones, humedad, temperatura, evapotranspiracion,
             lluvia_efectiva, etc, kc, dias, correccion_agua,
             temp_max, temp_min, grados_dias, riego_efectivo, agua_util_diaria, agua_util_1m)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
            RETURNING *`,
            [
                lote_id,
                fecha_cambio,
                safeRiego,
                riego_fecha_inicio,
                safePrecipitaciones,
                safeHumedad,
                safeTemperatura,
                safeEvapotranspiracion,
                lluvia_efectiva,
                etc,
                kc,
                diasDesdeSiembra,
                safeCorreccion,
                safeTempMax,
                safeTempMin,
                await calcularGradosDias(client, lote_id, safeTempMax, safeTempMin),
                riego_efectivo,
                agua_util_diaria,
                agua_util_1m
            ]
        );

        if (insertResult.rows.length === 0) {
            throw new Error('No se pudo insertar el cambio diario');
        }

        // Verificar que se calculó el día correctamente en el registro insertado
        if (insertResult.rows[0].dias != diasDesdeSiembra) {
            console.warn(`Inconsistencia: día calculado (${diasDesdeSiembra}) difiere del día insertado (${insertResult.rows[0].dias})`);
        }

        await client.query('COMMIT');
        //console.log('Cambio diario insertado correctamente:', insertResult.rows[0]);
        res.status(201).json(insertResult.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al crear cambio diario:', err);
        res.status(500).json({ 
            error: 'Error del servidor', 
            details: err.message,
            originalError: err.toString()
        });
    } finally {
        client.release();
    }
});

// Actualizar cambio diario
router.put('/:id', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const { id } = req.params;
        const {
            riego_cantidad,
            riego_fecha_inicio,
            precipitaciones,
            humedad,
            temperatura,
            evapotranspiracion,
            correccion_agua,
            temp_max,
            temp_min
        } = req.body;

        // Validación de valores numéricos
        const safeRiego = parseFloat(riego_cantidad) || 0;
        const safePrecipitaciones = parseFloat(precipitaciones) || 0;
        const safeHumedad = parseFloat(humedad) || 0;
        const safeTemperatura = parseFloat(temperatura) || 0;
        const safeEvapotranspiracion = parseFloat(evapotranspiracion) || 0;

        // Obtener el lote_id del cambio diario actual (incluye parámetros CN y capacidad_extraccion)
        const { rows: [cambioActual] } = await client.query(
            `SELECT cd.lote_id, cd.fecha_cambio, cd.correccion_agua, cd.temp_max, cd.temp_min, cd.dias,
                    l.fecha_siembra, l.cn_soil, l.cn_man, l.au_pmp, l.tita_sup_pmp, l.tita_sup_cc, l.capacidad_extraccion
             FROM cambios_diarios cd JOIN lotes l ON cd.lote_id = l.id WHERE cd.id = $1`,
            [id]
        );

        if (!cambioActual) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Cambio diario no encontrado' });
        }

        // Solo los administradores pueden modificar la corrección de agua y las temperaturas máx/mín.
        // Para el resto de los usuarios se conservan los valores existentes.
        const admin = esAdmin(req);
        const safeCorreccion = admin
            ? (parseFloat(correccion_agua) || 0)
            : (parseFloat(cambioActual.correccion_agua) || 0);
        const safeTempMax = admin ? toNumberOrNull(temp_max) : toNumberOrNull(cambioActual.temp_max);
        const safeTempMin = admin ? toNumberOrNull(temp_min) : toNumberOrNull(cambioActual.temp_min);

        if (safeTempMax !== null && safeTempMin !== null && safeTempMin > safeTempMax) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La temperatura mínima no puede ser mayor que la máxima' });
        }
        const gradosDias = await calcularGradosDias(client, cambioActual.lote_id, safeTempMax, safeTempMin);

        // Calcular días desde siembra de forma segura
        let diasDesdeSiembra;
        try {
            const { rows: [{ dias_calculados }] } = await client.query(
                `SELECT ($2::date - $1::date) + 1 as dias_calculados`,
                [cambioActual.fecha_siembra, cambioActual.fecha_cambio]
            );
            
            diasDesdeSiembra = parseInt(dias_calculados);
            
            if (isNaN(diasDesdeSiembra) || diasDesdeSiembra < 1) {
                console.error(`Días calculados inválidos en actualización: ${dias_calculados}`);
                await client.query('ROLLBACK');
                return res.status(400).json({ 
                    error: 'Error en el cálculo de días desde siembra',
                    details: `Fecha de siembra: ${cambioActual.fecha_siembra}, Fecha de cambio: ${cambioActual.fecha_cambio}`
                });
            }
            
        } catch (error) {
            console.error('Error al calcular días desde siembra en actualización:', error);
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'Error en el cálculo de días desde siembra',
                details: error.message
            });
        }
        
        // Calcular KC y ETC de forma segura
        let kc, etc, lluvia_efectiva, riego_efectivo, aguaUtilAnteriorPut = 0, aguaUtil1mAnteriorPut = 0;
        try {
            // Usar función unificada para calcular KC
            kc = await calcularKCUnificado(client, cambioActual.lote_id, diasDesdeSiembra);
            if (kc === null) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    error: 'No se puede calcular KC para este lote',
                    details: `No hay coeficientes KC definidos para el día ${diasDesdeSiembra} del lote ${cambioActual.lote_id}. ` +
                            'Por favor, configure los coeficientes KC del cultivo antes de actualizar cambios diarios.',
                    loteId: cambioActual.lote_id,
                    diasDesdeSiembra: diasDesdeSiembra
                });
            }

            // Calcular ETC usando la función helper consistente
            etc = calcularETC(safeEvapotranspiracion, kc);

            // Obtener agua_util_1m del día anterior para CN (tita_sup)
            const { rows: prevAuRowsPut } = await client.query(
                'SELECT agua_util_1m, agua_util_diaria FROM cambios_diarios WHERE lote_id = $1 AND fecha_cambio < $2 ORDER BY fecha_cambio DESC LIMIT 1',
                [cambioActual.lote_id, cambioActual.fecha_cambio]
            );
            aguaUtil1mAnteriorPut = prevAuRowsPut.length > 0 ? parseFloat(prevAuRowsPut[0].agua_util_1m) || 0 : 0;
            aguaUtilAnteriorPut = prevAuRowsPut.length > 0 ? parseFloat(prevAuRowsPut[0].agua_util_diaria) || 0 : 0;

            // Usar agua_util_1m del día anterior para CN
            lluvia_efectiva = calcularAbsorcionEfectiva(safePrecipitaciones, cambioActual, aguaUtil1mAnteriorPut);
            riego_efectivo = calcularAbsorcionEfectiva(safeRiego, cambioActual, aguaUtil1mAnteriorPut);

            if (isNaN(lluvia_efectiva)) lluvia_efectiva = 0;
            if (isNaN(riego_efectivo)) riego_efectivo = 0;

        } catch (error) {
            console.error('Error al calcular KC, ETC o lluvia efectiva:', error);
            kc = 0.8;
            etc = 0;
            lluvia_efectiva = 0;
            riego_efectivo = 0;
        }

        const { rows: cultivoRowsPut } = await client.query(
            `SELECT c.indice_capacidad_extraccion
             FROM cultivos c JOIN lotes l ON l.cultivo_id = c.id WHERE l.id = $1`,
            [cambioActual.lote_id]
        );
        const indiceCapacidadExtraccionPut = parseFloat(cultivoRowsPut[0]?.indice_capacidad_extraccion) || 0;
        const capacidadExtraccionPut = indiceCapacidadExtraccionPut * aguaUtilAnteriorPut;
        const perdidaPut = Math.min(capacidadExtraccionPut, etc || 0);
        const agua_util_diaria_put = Math.max(0, parseFloat(
            (aguaUtilAnteriorPut + lluvia_efectiva + riego_efectivo - perdidaPut + safeCorreccion).toFixed(2)
        ));

        // Calcular agua_util_1m (balance primer metro)
        const { rows: auInicialRowsPut } = await client.query(
            'SELECT COALESCE(SUM(valor), 0) as au1m FROM agua_util_inicial WHERE lote_id = $1 AND estratos <= 5',
            [cambioActual.lote_id]
        );
        const auInicial1mPut = parseFloat(auInicialRowsPut[0]?.au1m) || 0;
        const capExtraccionPctPut = parseFloat(cambioActual.capacidad_extraccion) || 0;
        const esPrimerDiaPut = cambioActual.dias === 1 || aguaUtil1mAnteriorPut === 0;
        const au1mPrevPut = aguaUtil1mAnteriorPut <= 0 ? auInicial1mPut * 0.1 : aguaUtil1mAnteriorPut;
        const capExt1mPut = Math.max(0.8, au1mPrevPut * capExtraccionPctPut / 100);
        const etr1mPut = Math.min(etc || 0, capExt1mPut);
        const gananciaAguaPut = lluvia_efectiva + riego_efectivo + safeCorreccion;
        const agua_util_1m_put = Math.max(0, parseFloat(
            ((esPrimerDiaPut ? auInicial1mPut : aguaUtil1mAnteriorPut) - etr1mPut + gananciaAguaPut).toFixed(2)
        ));

        const { rows } = await client.query(
            `UPDATE cambios_diarios SET
            riego_cantidad = $1,
            riego_fecha_inicio = $2,
            precipitaciones = $3,
            humedad = $4,
            temperatura = $5,
            evapotranspiracion = $6,
            etc = $7,
            lluvia_efectiva = $8,
            kc = $9,
            correccion_agua = $10,
            temp_max = $11,
            temp_min = $12,
            grados_dias = $13,
            riego_efectivo = $14,
            agua_util_diaria = $15,
            agua_util_1m = $16
            WHERE id = $17
            RETURNING *`,
            [
                safeRiego,
                riego_fecha_inicio,
                safePrecipitaciones,
                safeHumedad,
                safeTemperatura,
                safeEvapotranspiracion,
                etc,
                lluvia_efectiva,
                kc,
                safeCorreccion,
                safeTempMax,
                safeTempMin,
                gradosDias,
                riego_efectivo,
                agua_util_diaria_put,
                agua_util_1m_put,
                id
            ]
        );

        await client.query('COMMIT');
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Cambio diario no encontrado' });
        }
        res.json(rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al actualizar cambio diario:', err);
        res.status(500).json({ 
            error: 'Error del servidor',
            details: err.message 
        });
    } finally {
        client.release();
    }
});

// Eliminar cambio diario
router.delete('/:id', verifyToken, async (req, res) => {
    const { id } = req.params;
    try {
        const { rowCount } = await pool.query('DELETE FROM cambios_diarios WHERE id = $1', [id]);
        if (rowCount === 0) {
            return res.status(404).json({ error: 'Cambio diario no encontrado' });
        }
        res.json({ message: 'Cambio diario eliminado con éxito' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error del servidor' });
    }
});

router.post('/evapotranspiracion-masiva', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { datos, tipo, ids } = req.body;

        // Obtener todos los lotes afectados
        let lotes = [];
        if (tipo === 'campo') {
            const lotesQuery = await client.query(
                'SELECT id FROM lotes WHERE campo_id = ANY($1)',
                [ids]
            );
            lotes = lotesQuery.rows.map(row => row.id);
        } else {
            lotes = ids;
        }

        // Procesar cada fecha y valor de evapotranspiración
        for (const { fecha, evapotranspiracion, precipitaciones  } of datos) {
            for (const loteId of lotes) {
                // Verificar si existe un registro para esa fecha
                const { rows: [existingRecord] } = await client.query(
                    'SELECT id FROM cambios_diarios WHERE lote_id = $1 AND fecha_cambio = $2',
                    [loteId, fecha]
                );

                // Obtener datos necesarios del lote (incluye parámetros CN)
                const { rows: [loteInfo] } = await client.query(
                    'SELECT fecha_siembra, cn_soil, cn_man, au_pmp, tita_sup_pmp, tita_sup_cc FROM lotes WHERE id = $1',
                    [loteId]
                );

                // Obtener agua útil del día anterior para calcular tita_sup dinámicamente
                const { rows: prevAuMasiva } = await client.query(
                    'SELECT agua_util_diaria FROM cambios_diarios WHERE lote_id = $1 AND fecha_cambio < $2 ORDER BY fecha_cambio DESC LIMIT 1',
                    [loteId, fecha]
                );
                const aguaUtilAnteriorMasiva = prevAuMasiva.length > 0 ? parseFloat(prevAuMasiva[0].agua_util_diaria) || 0 : 0;

                // Calcular días desde siembra
                const diasDesdeSiembra = Math.floor(
                    (new Date(fecha) - new Date(loteInfo.fecha_siembra)) / (1000 * 60 * 60 * 24)
                );

                // Calcular KC y ETC
                const kc = await calcularKCUnificado(client, loteId, diasDesdeSiembra);
                if (kc === null) {
                    console.error(`No se puede calcular KC para lote ${loteId}, día ${diasDesdeSiembra}. Saltando este registro.`);
                    continue; // Saltar este lote y continuar con el siguiente
                }
                const etc = calcularETC(evapotranspiracion, kc);
                const lluvia_efectiva = precipitaciones ? calcularAbsorcionEfectiva(precipitaciones, loteInfo, aguaUtilAnteriorMasiva) : 0;

                if (existingRecord) {
                    // Actualizar registro existente
                    await client.query(
                        `UPDATE cambios_diarios 
                        SET evapotranspiracion = $1, etc = $2, kc = $3, 
                            precipitaciones = $4, lluvia_efectiva = $5
                        WHERE id = $6`,
                        [evapotranspiracion, etc, kc, precipitaciones || 0, lluvia_efectiva, existingRecord.id]
                    );
                } else {
                    // Crear nuevo registro
                    await client.query(
                        `INSERT INTO cambios_diarios 
                        (lote_id, fecha_cambio, evapotranspiracion, etc, kc, dias,
                            precipitaciones, lluvia_efectiva, correccion_agua)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                        [loteId, fecha, evapotranspiracion, etc, kc, diasDesdeSiembra, 
                            precipitaciones || 0, lluvia_efectiva, 0]
                    );
                }
            }
        }

        await client.query('COMMIT');
        res.json({ message: 'Actualización masiva completada con éxito' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error en actualización masiva:', err);
        res.status(500).json({ 
            error: 'Error del servidor',
            details: err.message 
        });
    } finally {
        client.release();
    }
});

// Recalcular lluvia_efectiva, riego_efectivo y agua_util_diaria de un lote en cadena cronológica
router.post('/recalcular-lote/:loteId', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { loteId } = req.params;

        // Obtener parámetros CN del lote
        const { rows: [lote] } = await client.query(
            'SELECT cn_soil, cn_man, au_pmp, tita_sup_pmp, tita_sup_cc FROM lotes WHERE id = $1',
            [loteId]
        );
        if (!lote) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Lote no encontrado' });
        }

        // Registros en orden cronológico con todos los campos del balance
        const { rows: registros } = await client.query(
            `SELECT id, fecha_cambio, precipitaciones, riego_cantidad,
                    lluvia_efectiva, riego_efectivo, agua_util_diaria,
                    etc, correccion_agua, crecimiento_radicular, estrato_alcanzado, dias
             FROM cambios_diarios WHERE lote_id = $1 ORDER BY fecha_cambio ASC`,
            [loteId]
        );

        // Lote con todos los parámetros que usa la simulación
        const { rows: [loteExtra] } = await client.query(
            `SELECT l.capacidad_extraccion, l.utilizar_un_metro, l.agua_util_total, l.capacidad_almacenamiento_2m,
                    c.indice_crecimiento_radicular,
                    (SELECT array_agg(valor ORDER BY estratos) FROM agua_util_inicial WHERE lote_id = l.id) as valores_estratos
             FROM lotes l JOIN cultivos c ON c.id = l.cultivo_id WHERE l.id = $1`,
            [loteId]
        );
        const capExtraccionPct = parseFloat(loteExtra?.capacidad_extraccion) || 0;
        const indCrecimiento = parseFloat(loteExtra?.indice_crecimiento_radicular) || 0;  // tasa (cm/día) del cultivo
        const valoresEstratos = (loteExtra?.valores_estratos || []).map(v => parseFloat(v) || 0);
        const numEstratos = loteExtra?.utilizar_un_metro
            ? Math.min(valoresEstratos.length, 5)
            : valoresEstratos.length;
        const auInicial1 = valoresEstratos[0] || 0;
        // agua útil inicial al primer metro (primeros 5 estratos de 20cm cada uno)
        const auInicial1m = valoresEstratos.slice(0, 5).reduce((a, b) => a + b, 0);

        let aguaUtilPrev = null;
        let aguaUtil1mPrev = null;   // balance independiente del primer metro
        let estratoAnterior = 0;
        let updated = 0;
        const DIAS_SIN_CRECIMIENTO = 6;

        for (let index = 0; index < registros.length; index++) {
            const reg = registros[index];
            const pp = parseFloat(reg.precipitaciones) || 0;
            const riego = parseFloat(reg.riego_cantidad) || 0;
            const etcDia = parseFloat(reg.etc) || 0;
            const correccion = parseFloat(reg.correccion_agua) || 0;
            const dia = parseInt(reg.dias) || 0;
            const esPrimerDia = index === 0 || dia === 1;

            // Profundidad y estratos: usa indice del CULTIVO (igual que simulación)
            const diasEfectivos = dia <= DIAS_SIN_CRECIMIENTO ? 0 : dia - DIAS_SIN_CRECIMIENTO;
            const profundidadRaices = Math.min(diasEfectivos * indCrecimiento, numEstratos * 20);
            const estratosDisponibles = Math.max(1, Math.min(Math.floor(profundidadRaices / 20) + 1, numEstratos));
            const estratosDisponiblesFinales = Math.max(estratosDisponibles, estratoAnterior || 1);

            // Recalcular lluvia/riego efectivo con CN usando agua_util_1m del día anterior (tita_sup superficial)
            const au1mForCN = aguaUtil1mPrev === null ? 0 : aguaUtil1mPrev;
            const newLluviaEf = calcularAbsorcionEfectiva(pp, lote, au1mForCN);
            const newRiegoEf = calcularAbsorcionEfectiva(riego, lote, au1mForCN);
            const gananciaAgua = newLluviaEf + newRiegoEf + correccion;

            // ETR zona radicular: usa aguaUtilPrev y capExtraccionPct (igual que simulación)
            const auPrevVal = (!aguaUtilPrev || aguaUtilPrev <= 0) ? (auInicial1 * 0.1) : aguaUtilPrev;
            const capacidadExtraccion = Math.max(0.8, (auPrevVal * capExtraccionPct) / 100);
            const etr = Math.min(etcDia, capacidadExtraccion);

            let newAguaUtil;
            if (esPrimerDia) {
                newAguaUtil = Math.max(0, parseFloat((auInicial1 - etr + gananciaAgua).toFixed(2)));
            } else {
                let base = aguaUtilPrev;
                if (estratosDisponiblesFinales > (estratoAnterior || 1)) {
                    for (let i = (estratoAnterior || 1); i < estratosDisponiblesFinales; i++) {
                        if (i < valoresEstratos.length) base += valoresEstratos[i];
                    }
                }
                newAguaUtil = Math.max(0, parseFloat((base - etr + gananciaAgua).toFixed(2)));
            }

            // Balance del primer metro (independiente, igual que simulación)
            const au1mPrevValor = (!aguaUtil1mPrev || aguaUtil1mPrev <= 0) ? auInicial1m * 0.1 : aguaUtil1mPrev;
            const capExt1m = Math.max(0.8, au1mPrevValor * capExtraccionPct / 100);
            const etr1m = Math.min(etcDia, capExt1m);
            const newAguaUtil1m = Math.max(0, parseFloat(
                ((esPrimerDia ? auInicial1m : aguaUtil1mPrev) - etr1m + gananciaAgua).toFixed(2)
            ));

            await client.query(
                'UPDATE cambios_diarios SET lluvia_efectiva = $1, riego_efectivo = $2, agua_util_diaria = $3, agua_util_1m = $4 WHERE id = $5',
                [newLluviaEf, newRiegoEf, newAguaUtil, newAguaUtil1m, reg.id]
            );

            aguaUtilPrev = newAguaUtil;
            aguaUtil1mPrev = newAguaUtil1m;
            estratoAnterior = estratosDisponiblesFinales;
            updated++;
        }

        await client.query('COMMIT');
        res.json({ message: `Recálculo completado. ${updated} registros actualizados.`, updated });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error en recálculo de lote:', err);
        res.status(500).json({ error: 'Error del servidor', details: err.message });
    } finally {
        client.release();
    }
});

router.post('/temperatura-masiva', verifyToken, async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { datos, tipo, ids } = req.body;

        let lotes = [];
        if (tipo === 'campo') {
            const lotesQuery = await client.query(
                'SELECT id FROM lotes WHERE campo_id = ANY($1)',
                [ids]
            );
            lotes = lotesQuery.rows.map(row => row.id);
        } else {
            lotes = ids;
        }

        for (const { fecha, temp_max, temp_min } of datos) {
            const tMax = parseFloat(temp_max);
            const tMin = parseFloat(temp_min);
            if (isNaN(tMax) || isNaN(tMin)) continue;

            for (const loteId of lotes) {
                const { rows: tempRows } = await client.query(
                    `SELECT COALESCE(c.temp_base_grados_dias, 10) AS temp_base
                     FROM lotes l JOIN cultivos c ON c.id = l.cultivo_id
                     WHERE l.id = $1`, [loteId]
                );
                const tempBase = parseFloat(tempRows[0]?.temp_base || 10);
                const gradosDias = Math.max(0, parseFloat(((tMax + tMin) / 2 - tempBase).toFixed(2)));

                const { rows: [existingRecord] } = await client.query(
                    'SELECT id FROM cambios_diarios WHERE lote_id = $1 AND fecha_cambio = $2',
                    [loteId, fecha]
                );

                if (existingRecord) {
                    await client.query(
                        `UPDATE cambios_diarios SET temp_max = $1, temp_min = $2, grados_dias = $3 WHERE id = $4`,
                        [tMax, tMin, gradosDias, existingRecord.id]
                    );
                }
                // No insertar filas nuevas: filas sin evapotranspiracion rompen el balance hidrico
            }
        }

        await client.query('COMMIT');
        res.json({ message: 'Carga masiva de temperatura completada con éxito' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error en carga masiva de temperatura:', err);
        res.status(500).json({ error: 'Error del servidor', details: err.message });
    } finally {
        client.release();
    }
});

module.exports = router;