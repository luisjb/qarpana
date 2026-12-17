import React, { useState, useEffect } from 'react';
import { format, parseISO } from 'date-fns';
import {
    Dialog, DialogContent, DialogTitle, DialogActions,
    Stepper, Step, StepLabel, Button, TextField, FormControl,
    InputLabel, Select, MenuItem, FormControlLabel, Checkbox,
    Grid, Typography, Divider, Box,
    ToggleButtonGroup, ToggleButton, Alert, Collapse
} from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';

// CN lookup table
const CN_TABLE = {
    grueso: {
        desnudo:       { A: 77, B: 86, C: 91, D: 94 },
        pobre_sin:     { A: 72, B: 81, C: 88, D: 91 },
        pobre_curva:   { A: 70, B: 79, C: 84, D: 88 },
        pobre_terraza: { A: 66, B: 74, C: 80, D: 82 },
        buena_sin:     { A: 67, B: 78, C: 85, D: 89 },
        buena_curva:   { A: 65, B: 75, C: 82, D: 86 },
        buena_terraza: { A: 62, B: 71, C: 78, D: 81 },
    },
    fino: {
        desnudo:       { A: 77, B: 86, C: 91, D: 94 },
        pobre_sin:     { A: 64, B: 75, C: 83, D: 86 },
        pobre_curva:   { A: 62, B: 73, C: 81, D: 84 },
        pobre_terraza: { A: 60, B: 71, C: 78, D: 81 },
        buena_sin:     { A: 60, B: 72, C: 80, D: 84 },
        buena_curva:   { A: 59, B: 70, C: 78, D: 81 },
        buena_terraza: { A: 58, B: 69, C: 77, D: 80 },
    },
};

function lookupCN(tipo_grano, cobertura_suelo, calidad_cobertura, practica_manejo, grupo_hidrologico) {
    if (!tipo_grano || !grupo_hidrologico) return null;
    const grain = CN_TABLE[tipo_grano];
    if (!grain) return null;
    if (cobertura_suelo === 'desnudo') return grain.desnudo[grupo_hidrologico] ?? null;
    if (!calidad_cobertura || !practica_manejo) return null;
    const key = `${calidad_cobertura}_${practica_manejo}`;
    return grain[key]?.[grupo_hidrologico] ?? null;
}

const EMPTY_LOTE = {
    nombre_lote: '',
    cultivo_id: '',
    especie: '',
    variedad: '',
    fecha_siembra: '',
    activo: true,
    campaña: '',
    porcentaje_agua_util_umbral: '',
    agua_util_total: '',
    capacidad_almacenamiento_2m: '',
    capacidad_extraccion: '',
    grupo_hidrologico: '',
    tipo_grano: '',
    cobertura_suelo: '',
    calidad_cobertura: '',
    practica_manejo: '',
    cn_soil: '',
    cn_man: '',
    au_pmp: '',
    tita_sup_pmp: '',
    tita_sup_cc: '',
};

// Fields that should NOT be copied when importing from another lote
const NO_IMPORT_FIELDS = ['nombre_lote', 'fecha_siembra', 'id', 'campo_id'];

const STEPS = ['Información Básica', 'Capacidades', 'Curva Número CN', 'Contenido Volumétrico'];

export default function LoteWizard({ open, onClose, onSave, editingLote, cultivos, lotes = [] }) {
    const [activeStep, setActiveStep] = useState(0);
    const [data, setData] = useState(EMPTY_LOTE);
    const [showImport, setShowImport] = useState(false);
    const [importLoteId, setImportLoteId] = useState('');

    useEffect(() => {
        if (open) {
            if (editingLote) {
                setData({
                    ...EMPTY_LOTE,
                    ...editingLote,
                    cn_man: editingLote.cn_man ?? '',
                    cn_soil: editingLote.cn_soil ?? '',
                    au_pmp: editingLote.au_pmp ?? '',
                    tita_sup_pmp: editingLote.tita_sup_pmp ?? '',
                    tita_sup_cc: editingLote.tita_sup_cc ?? '',
                    grupo_hidrologico: editingLote.grupo_hidrologico ?? '',
                    tipo_grano: editingLote.tipo_grano ?? '',
                    cobertura_suelo: editingLote.cobertura_suelo ?? '',
                    calidad_cobertura: editingLote.calidad_cobertura ?? '',
                    practica_manejo: editingLote.practica_manejo ?? '',
                });
            } else {
                setData(EMPTY_LOTE);
            }
            setActiveStep(0);
            setShowImport(false);
            setImportLoteId('');
        }
    }, [open, editingLote]);

    const set = (field, value) => setData(prev => ({ ...prev, [field]: value }));

    // Auto-calculate CN_SOIL when decision tree changes
    useEffect(() => {
        const cn = lookupCN(data.tipo_grano, data.cobertura_suelo, data.calidad_cobertura, data.practica_manejo, data.grupo_hidrologico);
        if (cn !== null) {
            setData(prev => ({ ...prev, cn_soil: String(cn) }));
        }
    }, [data.tipo_grano, data.cobertura_suelo, data.calidad_cobertura, data.practica_manejo, data.grupo_hidrologico]);

    const handleCultivoChange = (selectedId) => {
        const selectedCultivo = cultivos.find(c => c.id === selectedId);
        if (selectedCultivo) {
            const idx = parseFloat(selectedCultivo.indice_capacidad_extraccion);
            setData(prev => ({
                ...prev,
                cultivo_id: selectedId,
                capacidad_extraccion: isNaN(idx) ? 5 : idx,
            }));
        }
    };

    const handleImport = (sourceLoteId) => {
        const source = lotes.find(l => l.id === sourceLoteId);
        if (!source) return;
        setData(prev => {
            const updated = { ...prev };
            Object.keys(EMPTY_LOTE).forEach(key => {
                if (!NO_IMPORT_FIELDS.includes(key) && source[key] != null && source[key] !== '') {
                    updated[key] = source[key];
                }
            });
            return updated;
        });
        setShowImport(false);
        setImportLoteId('');
    };

    // Minimum required: nombre_lote + cultivo_id
    const canSave = () => !!(data.nombre_lote && data.cultivo_id);

    const buildPayload = () => {
        let fechaSiembra = data.fecha_siembra;
        try { if (fechaSiembra) fechaSiembra = format(parseISO(fechaSiembra), 'yyyy-MM-dd'); } catch (e) { /* use as-is */ }

        return {
            ...data,
            fecha_siembra: fechaSiembra || null,
            cultivo_id: parseInt(data.cultivo_id),
            porcentaje_agua_util_umbral: data.porcentaje_agua_util_umbral !== '' ? parseFloat(data.porcentaje_agua_util_umbral) : null,
            agua_util_total: data.agua_util_total !== '' ? parseFloat(data.agua_util_total) : null,
            capacidad_almacenamiento_2m: data.capacidad_almacenamiento_2m !== '' ? parseFloat(data.capacidad_almacenamiento_2m) : null,
            capacidad_extraccion: data.capacidad_extraccion !== '' ? parseFloat(data.capacidad_extraccion) : null,
            cn_soil: data.cn_soil !== '' ? parseFloat(data.cn_soil) : null,
            cn_man: data.cn_man !== '' ? parseFloat(data.cn_man) : null,
            au_pmp: data.au_pmp !== '' ? parseFloat(data.au_pmp) : null,
            tita_sup_pmp: data.tita_sup_pmp !== '' ? parseFloat(data.tita_sup_pmp) : null,
            tita_sup_cc: data.tita_sup_cc !== '' ? parseFloat(data.tita_sup_cc) : null,
            grupo_hidrologico: data.grupo_hidrologico || null,
            tipo_grano: data.tipo_grano || null,
            cobertura_suelo: data.cobertura_suelo || null,
            calidad_cobertura: data.calidad_cobertura || null,
            practica_manejo: data.practica_manejo || null,
        };
    };

    const handleSubmit = () => onSave(buildPayload(), editingLote?.id);

    const fechaFormatted = () => {
        try { return data.fecha_siembra ? format(parseISO(data.fecha_siembra), 'yyyy-MM-dd') : ''; } catch { return data.fecha_siembra || ''; }
    };

    const cnPreview = lookupCN(data.tipo_grano, data.cobertura_suelo, data.calidad_cobertura, data.practica_manejo, data.grupo_hidrologico);

    // Lotes available for import (exclude the one being edited)
    const importableLotes = lotes.filter(l => l.id !== editingLote?.id && l.activo !== false);

    return (
        <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {editingLote ? 'Editar Lote' : 'Nuevo Lote'}
                {importableLotes.length > 0 && (
                    <Button size="small" startIcon={<FileDownloadOutlinedIcon />}
                        onClick={() => setShowImport(s => !s)} color="inherit" variant="outlined">
                        Importar datos
                    </Button>
                )}
            </DialogTitle>

            <DialogContent>
                {/* Import panel */}
                <Collapse in={showImport}>
                    <Box sx={{ mb: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                        <Typography variant="body2" sx={{ mb: 1 }}>
                            Seleccione un lote para copiar sus datos (excepto nombre y fecha de siembra):
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                            <FormControl size="small" sx={{ flex: 1 }}>
                                <InputLabel>Lote origen</InputLabel>
                                <Select value={importLoteId} label="Lote origen"
                                    onChange={e => setImportLoteId(e.target.value)}>
                                    <MenuItem value=""><em>Seleccione...</em></MenuItem>
                                    {importableLotes.map(l => (
                                        <MenuItem key={l.id} value={l.id}>
                                            {l.nombre_lote} {l.campaña ? `(${l.campaña})` : ''}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                            <Button variant="contained" size="small" disabled={!importLoteId}
                                onClick={() => handleImport(importLoteId)}>
                                Aplicar
                            </Button>
                            <Button size="small" onClick={() => setShowImport(false)}>Cancelar</Button>
                        </Box>
                    </Box>
                </Collapse>

                <Stepper activeStep={activeStep} sx={{ mb: 3, mt: 1 }}>
                    {STEPS.map(label => (
                        <Step key={label}><StepLabel>{label}</StepLabel></Step>
                    ))}
                </Stepper>

                {/* STEP 0: Información Básica */}
                {activeStep === 0 && (
                    <Grid container spacing={2}>
                        <Grid item xs={12}>
                            <TextField fullWidth label="Nombre del Lote *" value={data.nombre_lote}
                                onChange={e => set('nombre_lote', e.target.value)} />
                        </Grid>
                        <Grid item xs={12}>
                            <FormControl fullWidth required>
                                <InputLabel>Cultivo *</InputLabel>
                                <Select value={data.cultivo_id || ''} label="Cultivo *"
                                    onChange={e => handleCultivoChange(e.target.value)}>
                                    <MenuItem value=""><em>Seleccione un cultivo</em></MenuItem>
                                    {cultivos.map(c => (
                                        <MenuItem key={c.id} value={c.id}>{c.nombre_cultivo}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Especie" value={data.especie}
                                onChange={e => set('especie', e.target.value)} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Variedad" value={data.variedad}
                                onChange={e => set('variedad', e.target.value)} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Fecha de Siembra" type="date"
                                value={fechaFormatted()}
                                onChange={e => set('fecha_siembra', e.target.value)}
                                InputLabelProps={{ shrink: true }} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Campaña" value={data.campaña}
                                onChange={e => set('campaña', e.target.value)} />
                        </Grid>
                        <Grid item xs={12}>
                            <FormControlLabel
                                control={<Checkbox checked={!!data.activo} onChange={e => set('activo', e.target.checked)} />}
                                label="Lote Activo" />
                        </Grid>
                    </Grid>
                )}

                {/* STEP 1: Capacidades */}
                {activeStep === 1 && (
                    <Grid container spacing={2}>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="% Agua Útil Umbral" type="number"
                                value={data.porcentaje_agua_util_umbral}
                                onChange={e => set('porcentaje_agua_util_umbral', e.target.value)}
                                InputProps={{ inputProps: { min: 0, max: 100, step: 0.1 } }} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Cap. Almacenamiento (1m) mm" type="number"
                                value={data.agua_util_total}
                                onChange={e => set('agua_util_total', e.target.value)}
                                InputProps={{ inputProps: { min: 0, step: 0.1 } }} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Cap. Almacenamiento (2m) mm" type="number"
                                value={data.capacidad_almacenamiento_2m}
                                onChange={e => set('capacidad_almacenamiento_2m', e.target.value)}
                                InputProps={{ inputProps: { min: 0, step: 0.1 } }} />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField fullWidth label="Capacidad de Extracción (%)" type="number"
                                value={isNaN(parseFloat(data.capacidad_extraccion)) ? '' : data.capacidad_extraccion}
                                onChange={e => set('capacidad_extraccion', e.target.value)}
                                InputProps={{ inputProps: { min: 0, max: 100, step: 0.1 } }} />
                        </Grid>
                    </Grid>
                )}

                {/* STEP 2: Curva Número CN */}
                {activeStep === 2 && (
                    <Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            Complete las opciones para calcular el CN automáticamente. Este valor se usa para estimar pérdidas por escorrentía.
                        </Typography>

                        <Typography variant="subtitle2" sx={{ mb: 1 }}>Grupo Hidrológico del Suelo</Typography>
                        <ToggleButtonGroup exclusive value={data.grupo_hidrologico}
                            onChange={(_, v) => v && set('grupo_hidrologico', v)} sx={{ mb: 2 }}>
                            {['A', 'B', 'C', 'D'].map(g => (
                                <ToggleButton key={g} value={g} sx={{ minWidth: 56 }}>{g}</ToggleButton>
                            ))}
                        </ToggleButtonGroup>

                        <Typography variant="subtitle2" sx={{ mb: 1 }}>Tipo de Grano</Typography>
                        <ToggleButtonGroup exclusive value={data.tipo_grano}
                            onChange={(_, v) => v && set('tipo_grano', v)} sx={{ mb: 2 }}>
                            <ToggleButton value="grueso">Grueso (maíz, sorgo)</ToggleButton>
                            <ToggleButton value="fino">Fino (soja, trigo, girasol)</ToggleButton>
                        </ToggleButtonGroup>

                        <Typography variant="subtitle2" sx={{ mb: 1 }}>Cobertura del Suelo</Typography>
                        <ToggleButtonGroup exclusive value={data.cobertura_suelo}
                            onChange={(_, v) => { if (v) { set('cobertura_suelo', v); if (v === 'desnudo') { set('calidad_cobertura', ''); set('practica_manejo', ''); } } }}
                            sx={{ mb: 2 }}>
                            <ToggleButton value="desnudo">Suelo Desnudo</ToggleButton>
                            <ToggleButton value="con_cobertura">Con Cobertura</ToggleButton>
                        </ToggleButtonGroup>

                        {data.cobertura_suelo === 'con_cobertura' && (
                            <>
                                <Typography variant="subtitle2" sx={{ mb: 1 }}>Calidad de Cobertura</Typography>
                                <ToggleButtonGroup exclusive value={data.calidad_cobertura}
                                    onChange={(_, v) => v && set('calidad_cobertura', v)} sx={{ mb: 2 }}>
                                    <ToggleButton value="pobre">Pobre</ToggleButton>
                                    <ToggleButton value="buena">Buena</ToggleButton>
                                </ToggleButtonGroup>

                                <Typography variant="subtitle2" sx={{ mb: 1 }}>Práctica de Manejo</Typography>
                                <ToggleButtonGroup exclusive value={data.practica_manejo}
                                    onChange={(_, v) => v && set('practica_manejo', v)} sx={{ mb: 2 }}>
                                    <ToggleButton value="sin">Sin cruzar</ToggleButton>
                                    <ToggleButton value="curva">Curva de nivel</ToggleButton>
                                    <ToggleButton value="terraza">CN + Terraza</ToggleButton>
                                </ToggleButtonGroup>
                            </>
                        )}

                        <Divider sx={{ my: 2 }} />

                        <Grid container spacing={2} alignItems="center">
                            <Grid item xs={12} sm={6}>
                                <TextField fullWidth label="CN Suelo (calculado)" type="number"
                                    value={data.cn_soil}
                                    onChange={e => set('cn_soil', e.target.value)}
                                    InputProps={{ inputProps: { min: 0, max: 100, step: 1 } }}
                                    helperText={cnPreview !== null ? `Valor de tabla: ${cnPreview}` : 'Complete las opciones para auto-calcular'}
                                />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <TextField fullWidth label="Ajuste CN manejo (%)" type="number"
                                    value={data.cn_man}
                                    onChange={e => set('cn_man', e.target.value)}
                                    InputProps={{ inputProps: { step: 1 } }}
                                    helperText="Positivo aumenta CN, negativo disminuye" />
                            </Grid>
                        </Grid>

                        <Box sx={{ mt: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                            <Typography variant="body2" color="text.secondary">
                                Si no configura CN, se usará la fórmula clásica (2.43 × PP^0.667) como alternativa.
                            </Typography>
                        </Box>
                    </Box>
                )}

                {/* STEP 3: Contenido Volumétrico */}
                {activeStep === 3 && (
                    <Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            Ingrese los valores de humedad volumétrica del horizonte superficial del suelo.
                            Estos parámetros ajustan la absorción según la condición húmeda o seca del suelo.
                        </Typography>
                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={4}>
                                <TextField fullWidth label="Agua al PMP (mm)" type="number"
                                    value={data.au_pmp}
                                    onChange={e => set('au_pmp', e.target.value)}
                                    InputProps={{ inputProps: { min: 0, step: 1 } }}
                                    helperText="Contenido de agua en el suelo al PMP (mm, fijo del lote)" />
                            </Grid>
                            <Grid item xs={12} sm={4}>
                                <TextField fullWidth label="θ sup PMP (m³/m³)" type="number"
                                    value={data.tita_sup_pmp}
                                    onChange={e => set('tita_sup_pmp', e.target.value)}
                                    InputProps={{ inputProps: { min: 0, max: 1, step: 0.01 } }}
                                    helperText="Punto de marchitez permanente" />
                            </Grid>
                            <Grid item xs={12} sm={4}>
                                <TextField fullWidth label="θ sup CC (m³/m³)" type="number"
                                    value={data.tita_sup_cc}
                                    onChange={e => set('tita_sup_cc', e.target.value)}
                                    InputProps={{ inputProps: { min: 0, max: 1, step: 0.01 } }}
                                    helperText="Capacidad de campo" />
                            </Grid>
                        </Grid>
                        <Box sx={{ mt: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                            <Typography variant="body2" color="text.secondary">
                                El CN se ajusta diariamente usando el agua útil del balance hídrico. Si los tres valores son válidos, el CN se interpolará entre CN₁ (seco) y CN₃ (húmedo). Sin estos valores se usa CN₂ (condición media).
                            </Typography>
                        </Box>
                    </Box>
                )}
            </DialogContent>

            <DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
                <Button onClick={onClose} color="inherit">Cancelar</Button>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {/* Guardar parcial — siempre visible cuando hay datos mínimos */}
                    {canSave() && activeStep < STEPS.length - 1 && (
                        <Button variant="outlined" onClick={handleSubmit}>
                            {editingLote ? 'Guardar' : 'Crear lote'}
                        </Button>
                    )}
                    {activeStep > 0 && (
                        <Button onClick={() => setActiveStep(s => s - 1)}>Anterior</Button>
                    )}
                    {activeStep < STEPS.length - 1 ? (
                        <Button variant="contained" onClick={() => setActiveStep(s => s + 1)}>
                            Siguiente
                        </Button>
                    ) : (
                        <Button variant="contained" onClick={handleSubmit} disabled={!canSave()}>
                            {editingLote ? 'Guardar' : 'Crear lote'}
                        </Button>
                    )}
                </Box>
            </DialogActions>
        </Dialog>
    );
}
