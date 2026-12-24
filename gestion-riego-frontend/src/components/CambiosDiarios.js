import React, { useState, useEffect } from 'react';
import axios from '../axiosConfig';
import {
    Container, Typography, TextField, Button, Select, MenuItem,
    FormControl, InputLabel, Table, TableBody, TableCell,
    TableContainer, TableHead, TableRow, Paper, Dialog,
    DialogActions, DialogContent, DialogTitle, IconButton,
    Grid, Checkbox, ListItemText, OutlinedInput, Tooltip
} from '@mui/material';
import { Edit, Delete, CloudUpload, InfoOutlined } from '@mui/icons-material';

function CambiosDiarios() {
    const [campos, setCampos] = useState([]);
    const [lotes, setLotes] = useState([]);
    const [cambiosDiarios, setCambiosDiarios] = useState([]);
    const [selectedCampo, setSelectedCampo] = useState('');
    const [selectedLote, setSelectedLote] = useState('');
    const [openDialog, setOpenDialog] = useState(false);
    const [editing, setEditing] = useState(false);
    const [openEvapDialog, setOpenEvapDialog] = useState(false);
    const [evapMasiva, setEvapMasiva] = useState([{ fecha: '', evapotranspiracion: '', precipitaciones: '' }]);
    const [tipoEvapMasiva, setTipoEvapMasiva] = useState('campo');
    const [selectedItems, setSelectedItems] = useState([]);
    const [availableItems, setAvailableItems] = useState([]);
    const [openTempDialog, setOpenTempDialog] = useState(false);
    const [tempMasiva, setTempMasiva] = useState([{ fecha: '', temp_max: '', temp_min: '' }]);
    const [selectedTempItems, setSelectedTempItems] = useState([]);
    const initialCambioState = {
        fecha_cambio: new Date().toISOString().split('T')[0],
        riego_cantidad: '',
        riego_fecha_inicio: '',
        precipitaciones: '',
        humedad: '',
        temperatura: '',
        evapotranspiracion: '',
        etc: '',
        correccion_agua: '',
        temp_max: '',
        temp_min: ''
    };
    const [formData, setFormData] = useState({
        fecha_cambio: new Date().toISOString().split('T')[0], // Fecha actual por defecto
        riego_fecha_inicio: '',
    });
    

    
    const [currentCambio, setCurrentCambio] = useState(initialCambioState);
    const [isAdmin, setIsAdmin] = useState(false);
    const [recalculando, setRecalculando] = useState(false);
    const [recalcularMsg, setRecalcularMsg] = useState('');

    useEffect(() => {
        fetchCampos();
        checkAdminStatus();
    }, []);

    useEffect(() => {
        if (openEvapDialog || openTempDialog) {
            fetchAvailableItems();
        }
    }, [openEvapDialog, tipoEvapMasiva, openTempDialog]);

    const checkAdminStatus = () => {
        const userRole = localStorage.getItem('role');
        setIsAdmin(userRole && userRole.toLowerCase() === 'admin');
    };

    const handleRecalcularLote = async () => {
        if (!selectedLote) return;
        setRecalculando(true);
        setRecalcularMsg('');
        try {
            const response = await axios.post(`/cambios-diarios/recalcular-lote/${selectedLote}`);
            setRecalcularMsg(response.data.message || 'Recálculo completado.');
            fetchCambiosDiarios(selectedLote);
        } catch (error) {
            setRecalcularMsg('Error al recalcular: ' + (error.response?.data?.error || error.message));
        } finally {
            setRecalculando(false);
        }
    };

    const fetchCampos = async () => {
        try {
            const userRole = localStorage.getItem('role');
            const endpoint = userRole === 'Admin' ? '/campos/all' : '/campos';
            const response = await axios.get(endpoint);
            console.log('Campos fetched:', response.data);
            setCampos(response.data);
        } catch (error) {
            console.error('Error al obtener campos:', error);
        }
    };

    const fetchLotes = async (campoId) => {
        try {
            const response = await axios.get(`/lotes/campo/${campoId}`);
            // Filtrar solo lotes activos
            const activeLotes = Array.isArray(response.data) 
                ? response.data.filter(lote => lote.activo) 
                : (response.data.lotes || []).filter(lote => lote.activo);
            
            setLotes(activeLotes);
        } catch (error) {
            console.error('Error al obtener lotes:', error);
            setLotes([]);
        }
    };
    

    const fetchCambiosDiarios = async (loteId) => {
        try {
            const response = await axios.get(`/cambios-diarios/${loteId}`);
            console.log('Cambios diarios fetched:', response.data);
            setCambiosDiarios(response.data);
        } catch (error) {
            console.error('Error al obtener cambios diarios:', error);
        }
    };

    const handleCampoChange = (event) => {
        const campoId = event.target.value;
        console.log('Campo seleccionado:', campoId);
        setSelectedCampo(campoId);
        setSelectedLote('');
        setCambiosDiarios([]);
        fetchLotes(campoId);
    };

    const handleLoteChange = (event) => {
        const loteId = event.target.value;
        console.log('Lote seleccionado:', loteId);
        setSelectedLote(loteId);
        fetchCambiosDiarios(loteId);
    };

    const handleInputChange = (event) => {
        const { name, value } = event.target;
        if (name === 'fecha_cambio') {
            setCurrentCambio(prev => ({
                ...prev,
                [name]: value || new Date().toISOString().split('T')[0]
            }));
        } else if (name === 'temp_max' || name === 'temp_min') {
            // Temperaturas: se permite vacío (sin dato) y valores 0 o negativos
            setCurrentCambio(prev => ({
                ...prev,
                [name]: value
            }));
        } else if (name === 'riego_fecha_inicio') {
            setCurrentCambio(prev => ({
                ...prev,
                [name]: value // Mantener vacío si no hay valor
            }));
        } else {
            const numericValue = value === '' ? 0 : parseFloat(value);
            setCurrentCambio(prev => ({
                ...prev,
                [name]: isNaN(numericValue) ? 0 : numericValue
            }));
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        const tempMax = currentCambio.temp_max === '' || currentCambio.temp_max === null || currentCambio.temp_max === undefined
            ? null : Number(currentCambio.temp_max);
        const tempMin = currentCambio.temp_min === '' || currentCambio.temp_min === null || currentCambio.temp_min === undefined
            ? null : Number(currentCambio.temp_min);
        if (tempMax !== null && tempMin !== null && tempMin > tempMax) {
            window.alert('La temperatura mínima no puede ser mayor que la máxima');
            return;
        }
        try {
            const dataToSend = {
                ...currentCambio,
                fecha_cambio: currentCambio.fecha_cambio || new Date().toISOString().split('T')[0],
                riego_fecha_inicio: currentCambio.riego_fecha_inicio || null,
                // Convertir a números solo al enviar, permitiendo valores vacíos
                riego_cantidad: currentCambio.riego_cantidad === '' ? 0 : Number(currentCambio.riego_cantidad),
                precipitaciones: currentCambio.precipitaciones === '' ? 0 : Number(currentCambio.precipitaciones),
                humedad: currentCambio.humedad === '' ? 0 : Number(currentCambio.humedad),
                temperatura: currentCambio.temperatura === '' ? 0 : Number(currentCambio.temperatura),
                evapotranspiracion: currentCambio.evapotranspiracion === '' ? 0 : Number(currentCambio.evapotranspiracion),
                correccion_agua: currentCambio.correccion_agua === '' ? 0 : Number(currentCambio.correccion_agua),
                temp_max: tempMax,
                temp_min: tempMin
            };
            // Solo los administradores pueden cargar correcciones de agua y temperaturas máx/mín
            if (!isAdmin) {
                delete dataToSend.correccion_agua;
                delete dataToSend.temp_max;
                delete dataToSend.temp_min;
            }
    
            if (editing) {
                await axios.put(`/cambios-diarios/${currentCambio.id}`, dataToSend);
            } else {
                await axios.post('/cambios-diarios', { ...dataToSend, lote_id: selectedLote });
            }
            
            fetchCambiosDiarios(selectedLote);
            setOpenDialog(false);
            setEditing(false);
            setCurrentCambio(initialCambioState);
        } catch (error) {
            console.error('Error al guardar cambio diario:', error);
            const msg = error.response?.data?.error;
            if (msg) window.alert(msg);
        }
    };

    const handleEdit = (cambio) => {
        setCurrentCambio({
            ...cambio,
            temp_max: cambio.temp_max ?? '',
            temp_min: cambio.temp_min ?? ''
        });
        setEditing(true);
        setOpenDialog(true);
    };

    const handleDelete = async (id) => {
        if (window.confirm('¿Estás seguro de que quieres eliminar este cambio diario?')) {
            try {
                await axios.delete(`/cambios-diarios/${id}`);
                fetchCambiosDiarios(selectedLote);
            } catch (error) {
                console.error('Error al eliminar cambio diario:', error);
            }
        }
    };

    const handleEvapInputChange = (index, event) => {
        const { name, value } = event.target;
        const newEvapMasiva = [...evapMasiva];
        // Convertir valores numéricos vacíos a 0
        if (name === 'evapotranspiracion') {
            const numericValue = value === '' ? 0 : parseFloat(value);
            newEvapMasiva[index] = { 
                ...newEvapMasiva[index], 
                [name]: isNaN(numericValue) ? 0 : numericValue 
            };
        } else {
            newEvapMasiva[index] = { ...newEvapMasiva[index], [name]: value };
        }
        setEvapMasiva(newEvapMasiva);
    };

    const handleAddEvapRow = () => {
        setEvapMasiva([...evapMasiva, { fecha: '', evapotranspiracion: '' }]);
    };

    const handleRemoveEvapRow = (index) => {
        const newEvapMasiva = evapMasiva.filter((_, i) => i !== index);
        setEvapMasiva(newEvapMasiva);
    };

    const handleTempInputChange = (index, event) => {
        const { name, value } = event.target;
        const newTempMasiva = [...tempMasiva];
        newTempMasiva[index] = { ...newTempMasiva[index], [name]: value };
        setTempMasiva(newTempMasiva);
    };

    const handleAddTempRow = () => {
        setTempMasiva([...tempMasiva, { fecha: '', temp_max: '', temp_min: '' }]);
    };

    const handleRemoveTempRow = (index) => {
        setTempMasiva(tempMasiva.filter((_, i) => i !== index));
    };

    const handleTempItemSelection = (event) => {
        const { target: { value } } = event;
        setSelectedTempItems(typeof value === 'string' ? value.split(',') : value);
    };

    const handleTempMasivaSubmit = async () => {
        try {
            await axios.post('/cambios-diarios/temperatura-masiva', {
                datos: tempMasiva,
                tipo: 'campo',
                ids: selectedTempItems
            });
            setOpenTempDialog(false);
            setTempMasiva([{ fecha: '', temp_max: '', temp_min: '' }]);
            setSelectedTempItems([]);
            if (selectedLote) fetchCambiosDiarios(selectedLote);
        } catch (error) {
            console.error('Error al cargar temperatura masiva:', error);
            if (error.response) console.error('Detalles:', error.response.data);
        }
    };

    const handleEvapMasivaSubmit = async () => {
        try {
            const response = await axios.post('/cambios-diarios/evapotranspiracion-masiva', {
                datos: evapMasiva,
                tipo: tipoEvapMasiva,
                ids: selectedItems
            });
            console.log('Respuesta del servidor:', response.data);
            setOpenEvapDialog(false);
            // Refrescar los datos de cambios diarios para todos los lotes afectados
            if (tipoEvapMasiva === 'campo') {
                for (const campoId of selectedItems) {
                    const lotesResponse = await axios.get(`/lotes/campo/${campoId}`);
                    for (const lote of lotesResponse.data.lotes) {
                        await fetchCambiosDiarios(lote.id);
                    }
                }
            } else {
                for (const loteId of selectedItems) {
                    await fetchCambiosDiarios(loteId);
                }
            }
        } catch (error) {
            console.error('Error al cargar evapotranspiración masiva:', error);
            if (error.response) {
                console.error('Detalles del error:', error.response.data);
            }
        }
    };

    const handleItemSelection = (event) => {
        const {
            target: { value },
        } = event;
        setSelectedItems(
            typeof value === 'string' ? value.split(',') : value,
        );
    };

    const fetchAvailableItems = async () => {
        try {
            const userRole = localStorage.getItem('role');
            const endpoint = userRole === 'Admin' ? '/campos/all' : '/campos';
            const response = await axios.get(endpoint);
            setAvailableItems(response.data.map(campo => ({
                id: campo.id,
                nombre: campo.nombre_campo
            })));
        } catch (error) {
            console.error('Error al obtener los campos:', error);
            setAvailableItems([]);
        }
    };
    

    const formatDate = (dateString) => {
        if (!dateString) return '';
        try {
            // Handle both date-only strings and full ISO strings
            const date = new Date(dateString);
            if (isNaN(date.getTime())) return ''; // Invalid date
            return date.toISOString().split('T')[0];
        } catch (e) {
            console.error('Error formatting date:', e);
            return '';
        }
    };
    
    const formatRiegoDate = (dateString) => {
        if (!dateString) return '-';
        try {
            // Asegurar que se interprete la fecha correctamente sin problemas de zona horaria
            let date;
            
            // Si la fecha ya tiene información de tiempo, la usamos directamente
            if (dateString.includes('T')) {
                date = new Date(dateString);
            } else {
                // Si es solo fecha, agregamos mediodía para evitar problemas de zona horaria
                date = new Date(dateString + 'T12:00:00');
            }
            
            if (isNaN(date.getTime())) return '-';
            
            // Formatear manualmente para evitar problemas de zona horaria
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            
            return `${day}/${month}/${year}`;
        } catch (e) {
            console.error('Error formatting riego date:', e);
            return '-';
        }
    };
    const formatRiegoDateFixed = (dateString) => {
    if (!dateString) return '-';
    try {
        const datePart = dateString.split('T')[0]; // Solo la parte de fecha
        const [year, month, day] = datePart.split('-');
        return `${day}/${month}/${year}`;
    } catch (e) {
        return '-';
    }
};

    const diagnosticarFechas = (dateString, label = "") => {
        console.log(`=== DIAGNÓSTICO FECHA ${label} ===`);
        console.log('1. String original:', dateString);
        console.log('2. Tipo:', typeof dateString);
        
        if (dateString) {
            const dateActual = new Date(dateString);
            console.log('3. new Date(dateString):', dateActual.toString());
            console.log('4. toLocaleDateString():', dateActual.toLocaleDateString());
            
            const dateParts = dateString.split('T')[0].split('-');
            if (dateParts.length === 3) {
                const [year, month, day] = dateParts;
                console.log('5. Partes separadas:', { year, month, day });
                console.log('6. Fecha manual:', `${day}/${month}/${year}`);
            }
        }
        console.log('===================');
    };

    const buildCNTooltip = (cambio, prevCambio, loteData) => {
        const pp = parseFloat(cambio.precipitaciones) || 0;
        const riego = parseFloat(cambio.riego_cantidad) || 0;
        const au1mPrev = prevCambio?.agua_util_1m !== null && prevCambio?.agua_util_1m !== undefined
            ? parseFloat(prevCambio.agua_util_1m)
            : null;
        const auPmp = parseFloat(loteData?.au_pmp);
        const titaSupPmp = parseFloat(loteData?.tita_sup_pmp);
        const titaSupCc = parseFloat(loteData?.tita_sup_cc);
        const cnSoil = parseFloat(loteData?.cn_soil);
        const cnMan = parseFloat(loteData?.cn_man) || 0;

        const lines = [];
        lines.push(`Día: ${cambio.dias ?? '-'} | Fecha: ${formatDate(cambio.fecha_cambio)}`);
        lines.push(`PP bruta: ${pp.toFixed(2)} mm | Riego: ${riego.toFixed(2)} mm`);
        lines.push(`AU 1m día anterior: ${au1mPrev !== null ? au1mPrev.toFixed(2) + ' mm' : 'sin dato (recalcular)'}`);
        lines.push(`─── Parámetros CN del lote ───`);
        lines.push(`cn_soil=${loteData?.cn_soil ?? 'NULL'} cn_man=${loteData?.cn_man ?? 'NULL'}`);
        lines.push(`au_pmp=${loteData?.au_pmp ?? 'NULL'} θ_pmp=${loteData?.tita_sup_pmp ?? 'NULL'} θ_cc=${loteData?.tita_sup_cc ?? 'NULL'}`);
        lines.push(`─────────────────────────────`);

        if (!loteData?.cn_soil || isNaN(cnSoil) || cnSoil <= 0) {
            lines.push('⚠ Método: fórmula antigua (2.43 × PP^0.667)');
            lines.push('  → Cargar parámetros CN en configuración del lote');
            if (pp > 0) lines.push(`PPEF = ${(2.43 * Math.pow(pp, 0.667)).toFixed(2)} mm`);
        } else {
            const CN2 = Math.min(100, Math.max(0, cnSoil * (100 + cnMan) / 100));
            let CN1 = -16.91 + 1.348*CN2 - 0.01379*CN2**2 + 0.0001172*CN2**3;
            CN1 = Math.max(0, CN1);
            let CN3 = 2.5838 + 1.9449*CN2 - 0.014216*CN2**2 + 0.000045829*CN2**3;
            CN3 = Math.max(CN2, CN3);
            lines.push(`CN2=${CN2.toFixed(1)} CN1=${CN1.toFixed(1)} CN3=${CN3.toFixed(1)}`);

            const denom = titaSupCc - titaSupPmp;
            let CN, titaSup, wRel;
            if (!isNaN(auPmp) && au1mPrev !== null && denom > 0) {
                titaSup = (auPmp + au1mPrev) / 1000;
                wRel = (titaSup - titaSupPmp) / denom;
                lines.push(`θ_sup = (${auPmp}+${au1mPrev.toFixed(1)})/1000 = ${titaSup.toFixed(3)} m³/m³`);
                lines.push(`W_REL = (${titaSup.toFixed(3)}-${titaSupPmp})/(${titaSupCc}-${titaSupPmp}) = ${wRel.toFixed(3)}`);
                if (wRel <= 0) {
                    CN = CN1;
                    lines.push(`W_REL≤0 → CN = CN1 = ${CN1.toFixed(2)}`);
                } else if (wRel >= 1) {
                    CN = CN3;
                    lines.push(`W_REL≥1 → CN = CN3 = ${CN3.toFixed(2)}`);
                } else {
                    CN = CN1 + wRel * (CN3 - CN1);
                    lines.push(`CN = ${CN1.toFixed(1)} + ${wRel.toFixed(3)}×(${CN3.toFixed(1)}-${CN1.toFixed(1)}) = ${CN.toFixed(2)}`);
                }
            } else {
                CN = CN2;
                lines.push(`CN = CN2 = ${CN2.toFixed(1)} (sin θ_sup dinámico)`);
            }

            const calcLine = (P, label) => {
                if (P <= 0) return;
                const S = 254 * (100/CN - 1);
                const umbral = 0.2 * S;
                let RO = 0;
                if (P > umbral) RO = Math.pow(P - umbral, 2) / (P + 0.8*S);
                const ppef = Math.max(0, P - RO);
                lines.push(`${label}: S=${S.toFixed(2)} 0.2S=${umbral.toFixed(2)} RO=${RO.toFixed(2)} → PPEF=${ppef.toFixed(2)} mm`);
            };
            calcLine(pp, 'PP');
            calcLine(riego, 'Riego');
        }
        return lines.join('\n');
    };

    return (
        <Container maxWidth="xl">
            <Typography variant="h4" gutterBottom>
                Cambios Diarios
            </Typography>
            <FormControl fullWidth margin="normal">
                <InputLabel>Campo</InputLabel>
                <Select 
                value={selectedCampo} 
                onChange={handleCampoChange}
                label="Campo">
                    {campos.map((campo) => (
                        <MenuItem key={campo.id} value={campo.id}>{campo.nombre_campo}</MenuItem>
                    ))}
                </Select>
            </FormControl>
            <FormControl fullWidth margin="normal">
            <InputLabel>Lote</InputLabel>
            <Select 
                value={selectedLote} 
                onChange={handleLoteChange} 
                disabled={!selectedCampo}
                label="Lote"
            >
                {Array.isArray(lotes) && lotes.map((lote) => (
                    <MenuItem key={lote.id} value={lote.id}>
                        {lote.nombre_lote}
                    </MenuItem>
                ))}
            </Select>
        </FormControl>
            {isAdmin && (
                <Button
                    variant="contained"
                    color="primary"
                    onClick={() => setOpenDialog(true)}
                    disabled={!selectedLote}
                    style={{ marginTop: '20px' }}
                >
                    Agregar Cambio Diario
                </Button>
            )}
            <Button
                variant="contained"
                color="primary"
                onClick={() => setOpenEvapDialog(true)}
                disabled={!selectedCampo && !selectedLote}
                style={{ marginTop: '20px', marginLeft: '10px' }}
            >
                Carga Masiva Evapotranspiración
            </Button>
            {isAdmin && (
                <Button
                    variant="contained"
                    color="primary"
                    onClick={() => setOpenTempDialog(true)}
                    disabled={!selectedCampo && !selectedLote}
                    style={{ marginTop: '20px', marginLeft: '10px' }}
                >
                    Carga Masiva Temperatura
                </Button>
            )}
            {isAdmin && (
                <Button
                    variant="contained"
                    color="warning"
                    onClick={handleRecalcularLote}
                    disabled={!selectedLote || recalculando}
                    style={{ marginTop: '20px', marginLeft: '10px' }}
                >
                    {recalculando ? 'Recalculando...' : 'Recalcular Balance'}
                </Button>
            )}
            {recalcularMsg && (
                <Typography variant="body2" style={{ marginTop: '8px', color: recalcularMsg.startsWith('Error') ? 'red' : 'green' }}>
                    {recalcularMsg}
                </Typography>
            )}
            <TableContainer component={Paper} style={{ marginTop: '20px' }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell>Fecha de Registro</TableCell>
                            <TableCell>Riego (mm)</TableCell>
                            <TableCell>Fecha Inicio Riego</TableCell>
                            <TableCell>Precipitaciones (mm)</TableCell>
                            <TableCell>Humedad (%)</TableCell>
                            <TableCell>Temp. Máx (°C)</TableCell>
                            <TableCell>Temp. Mín (°C)</TableCell>
                            <TableCell>Evapotranspiración (mm)</TableCell>
                            <TableCell>Corrección Agua (mm)</TableCell>
                            <TableCell>ETC</TableCell>
                            <TableCell>Lluvia Efectiva (mm)</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {cambiosDiarios.map((cambio, index) => (
                            <TableRow key={cambio.id}>
                                <TableCell>
                                    {cambio.fecha_cambio ? formatDate(cambio.fecha_cambio) : '-'}
                                </TableCell>
                                <TableCell>{cambio.riego_cantidad !== null ? parseFloat(cambio.riego_cantidad).toFixed(2) : '-'}</TableCell>
                                <TableCell>{cambio.riego_fecha_inicio ? formatRiegoDateFixed(cambio.riego_fecha_inicio) : '-'}</TableCell>
                                <TableCell>{cambio.precipitaciones !== null ? parseFloat(cambio.precipitaciones).toFixed(2) : '-'}</TableCell>
                                <TableCell>{cambio.humedad !== null ? parseFloat(cambio.humedad).toFixed(2) : '-'}</TableCell>
                                <TableCell>{cambio.temp_max !== null && cambio.temp_max !== undefined ? parseFloat(cambio.temp_max).toFixed(1) : '-'}</TableCell>
                                <TableCell>{cambio.temp_min !== null && cambio.temp_min !== undefined ? parseFloat(cambio.temp_min).toFixed(1) : '-'}</TableCell>
                                <TableCell>{cambio.evapotranspiracion !== null ? parseFloat(cambio.evapotranspiracion).toFixed(2) : '-'}</TableCell>
                                <TableCell>{cambio.correccion_agua !== null ? parseFloat(cambio.correccion_agua).toFixed(2) : '-'}</TableCell>
                                <TableCell>{cambio.etc !== null ? parseFloat(cambio.etc).toFixed(2) : '-'}</TableCell>
                                <TableCell>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                        {cambio.lluvia_efectiva !== null ? parseFloat(cambio.lluvia_efectiva).toFixed(2) : '-'}
                                        {isAdmin && (parseFloat(cambio.precipitaciones) > 0 || parseFloat(cambio.riego_cantidad) > 0) && (
                                            <Tooltip
                                                title={
                                            <pre style={{ margin: 0, fontSize: 11, fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                                                {buildCNTooltip(cambio, cambiosDiarios[index + 1], lotes.find(l => String(l.id) === String(selectedLote)))}
                                            </pre>
                                        }
                                                placement="left"
                                                arrow
                                            >
                                                <InfoOutlined style={{ fontSize: 14, color: '#888', cursor: 'help' }} />
                                            </Tooltip>
                                        )}
                                    </span>
                                </TableCell>
                                <TableCell>
                                    <IconButton onClick={() => handleEdit(cambio)} color="primary">
                                        <Edit />
                                    </IconButton>
                                     {isAdmin && (
                                        <IconButton onClick={() => handleDelete(cambio.id)} color="error">
                                            <Delete />
                                        </IconButton>
                                     )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>
            <Dialog 
                open={openEvapDialog} 
                onClose={() => setOpenEvapDialog(false)}
                maxWidth="md"
                fullWidth
            >
                <DialogTitle>Carga Masiva de Evapotranspiración</DialogTitle>
                <DialogContent>
                    <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                            <FormControl fullWidth margin="normal">
                            <InputLabel>Campos</InputLabel>
                            <Select
                                multiple
                                value={selectedItems}
                                onChange={handleItemSelection}
                                label="Campo"
                                renderValue={(selected) => selected.map(id => 
                                    availableItems.find(item => item.id.toString() === id.toString())?.nombre
                                ).join(', ')}
                            >
                                {availableItems.map((item) => (
                                    <MenuItem key={item.id} value={item.id}>
                                        <Checkbox checked={selectedItems.indexOf(item.id.toString()) > -1} />
                                        <ListItemText primary={item.nombre} />
                                    </MenuItem>
                                ))}
                            </Select>
                            </FormControl>
                        </Grid>
                    </Grid>
                    {evapMasiva.map((item, index) => (
                        <Grid container spacing={2} key={index} alignItems="center" style={{ marginTop: '10px' }}>
                            <Grid item xs={5}>
                                <TextField
                                    fullWidth
                                    name="fecha"
                                    label="Fecha"
                                    type="date"
                                    value={item.fecha}
                                    onChange={(e) => handleEvapInputChange(index, e)}
                                    InputLabelProps={{ shrink: true }}
                                    required
                                />
                            </Grid>
                            <Grid item xs={5}>
                                <TextField
                                    fullWidth
                                    name="evapotranspiracion"
                                    label="Evapotranspiración"
                                    type="number"
                                    value={item.evapotranspiracion}
                                    onChange={(e) => handleEvapInputChange(index, e)}
                                />
                            </Grid>
                            <Grid item xs={3}>
                                <TextField
                                    fullWidth
                                    name="precipitaciones"
                                    label="Precipitaciones"
                                    type="number"
                                    value={item.precipitaciones || ''}
                                    onChange={(e) => handleEvapInputChange(index, e)}
                                />
                            </Grid>
                            <Grid item xs={2}>
                                <IconButton onClick={() => handleRemoveEvapRow(index)} color="error">
                                    <Delete />
                                </IconButton>
                            </Grid>
                        </Grid>
                    ))}
                    <Button 
                        onClick={handleAddEvapRow}
                        startIcon={<CloudUpload />}
                        style={{ marginTop: '20px' }}
                    >
                        Añadir Fila
                    </Button>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpenEvapDialog(false)}>Cancelar</Button>
                    <Button 
                        onClick={handleEvapMasivaSubmit} 
                        color="primary" 
                        variant="contained"
                        disabled={selectedItems.length === 0 || evapMasiva.length === 0}
                    >
                        Cargar
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog open={openTempDialog} onClose={() => setOpenTempDialog(false)} maxWidth="md" fullWidth>
                <DialogTitle>Carga Masiva de Temperatura</DialogTitle>
                <DialogContent>
                    <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                            <FormControl fullWidth margin="normal">
                                <InputLabel>Campos</InputLabel>
                                <Select
                                    multiple
                                    value={selectedTempItems}
                                    onChange={handleTempItemSelection}
                                    label="Campos"
                                    renderValue={(selected) => selected.map(id =>
                                        availableItems.find(item => item.id.toString() === id.toString())?.nombre
                                    ).join(', ')}
                                >
                                    {availableItems.map((item) => (
                                        <MenuItem key={item.id} value={item.id}>
                                            <Checkbox checked={selectedTempItems.indexOf(item.id.toString()) > -1 || selectedTempItems.indexOf(item.id) > -1} />
                                            <ListItemText primary={item.nombre} />
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                    </Grid>
                    {tempMasiva.map((item, index) => (
                        <Grid container spacing={2} key={index} alignItems="center" style={{ marginTop: '10px' }}>
                            <Grid item xs={4}>
                                <TextField
                                    fullWidth
                                    name="fecha"
                                    label="Fecha"
                                    type="date"
                                    value={item.fecha}
                                    onChange={(e) => handleTempInputChange(index, e)}
                                    InputLabelProps={{ shrink: true }}
                                    required
                                />
                            </Grid>
                            <Grid item xs={3}>
                                <TextField
                                    fullWidth
                                    name="temp_max"
                                    label="Temp. Máx (°C)"
                                    type="number"
                                    value={item.temp_max}
                                    onChange={(e) => handleTempInputChange(index, e)}
                                />
                            </Grid>
                            <Grid item xs={3}>
                                <TextField
                                    fullWidth
                                    name="temp_min"
                                    label="Temp. Mín (°C)"
                                    type="number"
                                    value={item.temp_min}
                                    onChange={(e) => handleTempInputChange(index, e)}
                                />
                            </Grid>
                            <Grid item xs={2}>
                                <IconButton onClick={() => handleRemoveTempRow(index)} color="error">
                                    <Delete />
                                </IconButton>
                            </Grid>
                        </Grid>
                    ))}
                    <Button onClick={handleAddTempRow} startIcon={<CloudUpload />} style={{ marginTop: '20px' }}>
                        Añadir Fila
                    </Button>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpenTempDialog(false)}>Cancelar</Button>
                    <Button
                        onClick={handleTempMasivaSubmit}
                        color="primary"
                        variant="contained"
                        disabled={selectedTempItems.length === 0 || tempMasiva.length === 0}
                    >
                        Cargar
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={openDialog} onClose={() => {
                setOpenDialog(false);
                setEditing(false);
                setCurrentCambio(initialCambioState);
            }}>
                <DialogTitle>{editing ? 'Editar Cambio Diario' : 'Agregar Cambio Diario'}</DialogTitle>
                <DialogContent>
                    <form onSubmit={handleSubmit}>
                        <TextField
                            fullWidth
                            margin="normal"
                            name="fecha_cambio"
                            label="Fecha de Registro"
                            type="date"
                            value={currentCambio.fecha_cambio}
                            onChange={handleInputChange}
                            InputLabelProps={{ shrink: true }}
                            required
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="riego_cantidad"
                            label="Cantidad de riego (mm)"
                            type="number"
                            value={currentCambio.riego_cantidad}
                            onChange={handleInputChange}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="riego_fecha_inicio"
                            label="Fecha de inicio de riego"
                            type="date"
                            value={currentCambio.riego_fecha_inicio || ''}
                            onChange={handleInputChange}
                            InputLabelProps={{ shrink: true }}
                            required={false}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="precipitaciones"
                            label="Precipitaciones (mm)"
                            type="number"
                            value={currentCambio.precipitaciones}
                            onChange={handleInputChange}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="correccion_agua"
                            label="Corrección de Agua (mm)"
                            type="number"
                            value={currentCambio.correccion_agua}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                            helperText={isAdmin
                                ? "Valor positivo para incrementar, negativo para reducir"
                                : "Solo los administradores pueden cargar correcciones de agua"}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="humedad"
                            label="Humedad (%)"
                            type="number"
                            value={currentCambio.humedad}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="temperatura"
                            label="Temperatura (°C)"
                            type="number"
                            value={currentCambio.temperatura}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="evapotranspiracion"
                            label="Evapotranspiración (mm)"
                            type="number"
                            value={currentCambio.evapotranspiracion}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="temp_max"
                            label="Temperatura Máxima (°C)"
                            type="number"
                            inputProps={{ step: '0.1' }}
                            value={currentCambio.temp_max ?? ''}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                            helperText="Carga manual (ej. datos no registrados por la estación)"
                        />
                        <TextField
                            fullWidth
                            margin="normal"
                            name="temp_min"
                            label="Temperatura Mínima (°C)"
                            type="number"
                            inputProps={{ step: '0.1' }}
                            value={currentCambio.temp_min ?? ''}
                            onChange={handleInputChange}
                            disabled={!isAdmin}
                            helperText="Se usa junto con la máxima para calcular grados días"
                        />
                    </form>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => {
                        setOpenDialog(false);
                        setEditing(false);
                    }}>
                        Cancelar
                    </Button>
                    <Button onClick={handleSubmit} color="primary">
                        {editing ? 'Actualizar' : 'Agregar'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Container>
    );
}

export default CambiosDiarios;