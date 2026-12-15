const sanitizeNumeric = (value) => {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const numValue = parseFloat(value);
    return isNaN(numValue) ? null : numValue;
};

const calcularLluviaEfectiva = (precipitaciones) => {
    const precipitacionesNum = sanitizeNumeric(precipitaciones);

    if (precipitacionesNum === null || precipitacionesNum === 0) {
        return 0;
    }

    if (precipitacionesNum < 15) {
        return precipitacionesNum;
    } else {
        return parseFloat((2.43 * Math.pow(precipitacionesNum, 0.667)).toFixed(2));
    }
};

// Calcula absorción efectiva (lluvia o riego) usando método CN (SCS-USDA)
// Fallback: fórmula antigua cuando no hay parámetros CN configurados
const calcularAbsorcionEfectiva = (cantidad, loteParams) => {
    const P = parseFloat(cantidad) || 0;
    if (P <= 0) return 0;

    const cnSoil = parseFloat(loteParams?.cn_soil);
    if (!loteParams || isNaN(cnSoil) || cnSoil <= 0) {
        if (P < 15) return P;
        return parseFloat((2.43 * Math.pow(P, 0.667)).toFixed(2));
    }

    const cnMan = parseFloat(loteParams.cn_man) || 0;
    const titaSup = parseFloat(loteParams.tita_sup);
    const titaSupPmp = parseFloat(loteParams.tita_sup_pmp);
    const titaSupCc = parseFloat(loteParams.tita_sup_cc);

    const CN2 = Math.min(100, Math.max(0, cnSoil * (100 + cnMan) / 100));
    let CN1 = -16.91 + 1.348 * CN2 - 0.01379 * CN2 ** 2 + 0.0001172 * CN2 ** 3;
    CN1 = Math.max(0, Math.min(100, CN1));
    let CN3 = 2.5838 + 1.9449 * CN2 - 0.014216 * CN2 ** 2 + 0.000045829 * CN2 ** 3;
    CN3 = Math.max(CN2, Math.min(100, CN3));

    const denom = titaSupCc - titaSupPmp;
    let CN;
    if (!isNaN(titaSup) && !isNaN(titaSupPmp) && !isNaN(titaSupCc) && denom > 0) {
        const W_REL = Math.max(0, Math.min(1, (titaSup - titaSupPmp) / denom));
        CN = CN1 + W_REL * (CN3 - CN1);
    } else {
        CN = CN2;
    }
    CN = Math.round(CN);
    if (CN <= 0) return P;

    const S = 254 * (100 / CN - 1);
    let RO = 0;
    if (P > 0.2 * S) {
        RO = Math.pow(P - 0.2 * S, 2) / (P + 0.8 * S);
    }
    return Math.max(0, parseFloat((P - RO).toFixed(2)));
};

// Función para calcular totales
const calcularTotales = (cambiosDiarios) => {
    return cambiosDiarios.reduce((acc, cambio) => {
        return {
            totalRiego: acc.totalRiego + (sanitizeNumeric(cambio.riego_cantidad) || 0),
            totalLluviaEfectiva: acc.totalLluviaEfectiva + (sanitizeNumeric(cambio.lluvia_efectiva) || 0)
        };
    }, { totalRiego: 0, totalLluviaEfectiva: 0 });
};

module.exports = {
    sanitizeNumeric,
    calcularLluviaEfectiva,
    calcularAbsorcionEfectiva,
    calcularTotales
};