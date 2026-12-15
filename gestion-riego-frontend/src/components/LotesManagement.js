import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import axios from '../axiosConfig';
import {
    Container, Typography, TextField, Button, List, ListItem, ListItemText,
    Select, MenuItem, FormControl, InputLabel, IconButton, Grid,
    FormControlLabel, Checkbox
} from '@mui/material';
import { Edit, Delete, WaterDrop } from '@mui/icons-material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import EstadoFenologicoDialog from './EstadoFenologicoDialog';
import AguaUtilDialog from './AguaUtilDialog';
import LoteWizard from './LoteWizard';

function LotesManagement() {
    const { campoId } = useParams();
    const [nombreCampo, setNombreCampo] = useState('');
    const [lotes, setLotes] = useState([]);
    const [cultivos, setCultivos] = useState([]);
    const [openDialog, setOpenDialog] = useState(false);
    const [openAguaUtilDialog, setOpenAguaUtilDialog] = useState(false);
    const [editingLote, setEditingLote] = useState(null);
    const [openEstadoFenologicoDialog, setOpenEstadoFenologicoDialog] = useState(false);
    const [selectedLoteId, setSelectedLoteId] = useState(null);
    const [selectedLote, setSelectedLote] = useState(null);
    const [isAdmin, setIsAdmin] = useState(false);
    
    // Filtros
    const [filtroNombre, setFiltroNombre] = useState('');
    const [filtroCampaña, setFiltroCampaña] = useState('');
    const [filtroCultivo, setFiltroCultivo] = useState('');
    const [filtroActivo, setFiltroActivo] = useState('todos');
    
    useEffect(() => {
        if (campoId) {
            fetchLotes();
            fetchCultivos(); // Cargar cultivos al inicio
            checkAdminStatus();
        }
    }, [campoId]);
    
    const checkAdminStatus = () => {
        const userRole = localStorage.getItem('role');
        setIsAdmin(userRole && userRole.toLowerCase() === 'admin');
    };

    useEffect(() => {
        if (openDialog) {
            fetchCultivos(); // Recargar cultivos cuando se abre el diálogo
        }
    }, [openDialog]);

    const fetchLotes = async () => {
        try {
            const response = await axios.get(`/lotes/campo/${campoId}`);
            setNombreCampo(response.data.nombre_campo);
            setLotes(response.data.lotes);
        } catch (error) {
            console.error('Error al obtener lotes:', error);
        }
    };

    const fetchCultivos = async () => {
        try {
            const response = await axios.get('/cultivos');
            //console.log('Cultivos obtenidos:', response.data);
            if (Array.isArray(response.data)) {
                setCultivos(response.data.map(cultivo => ({
                    id: cultivo.id,
                    nombre_cultivo: cultivo.nombre_cultivo,
                    indice_capacidad_extraccion: cultivo.indice_capacidad_extraccion
                })));
            } else {
                console.error('La respuesta no es un array:', response.data);
                setCultivos([]);
            }
        } catch (error) {
            console.error('Error al obtener cultivos:', error);
            setCultivos([]);
        }
    };


    const handleEdit = (lote) => {
        console.log('Lote a editar:', lote);
        // Establecer explícitamente el cultivo_id del lote
        const loteToEdit = {
            ...lote,
            cultivo_id: lote.cultivo_id
        };
        
        setEditingLote(loteToEdit);
        setOpenDialog(true);
    };


    
    const handleWizardSave = async (loteData, loteId) => {
        try {
            const dataToSend = {
                ...loteData,
                campo_id: parseInt(campoId),
            };

            if (loteId) {
                await axios.put(`/lotes/${loteId}`, dataToSend);
            } else {
                await axios.post('/lotes', dataToSend);
            }

            fetchLotes();
            setOpenDialog(false);
            setEditingLote(null);
        } catch (error) {
            console.error('Error al guardar lote:', error);
            alert('Error al guardar el lote: ' + (error.response?.data?.error || error.message));
        }
    };

    
    const handleDelete = async (loteId) => {
        if (window.confirm('¿Estás seguro de que quieres eliminar este lote?')) {
            try {
                await axios.delete(`/lotes/${loteId}`);
                fetchLotes();
            } catch (error) {
                console.error('Error al eliminar lote:', error);
            }
        }
    };
    
    const handleActivoChange = async (lote) => {
        try {
            await axios.put(`/lotes/${lote.id}`, { ...lote, activo: !lote.activo });
            fetchLotes();
        } catch (error) {
            console.error('Error al actualizar estado activo del lote:', error);
        }
    };
    
    const handleEstadoFenologicoClick = (lote) => {
        //console.log("Abriendo diálogo de estado fenológico para lote:", lote);
        setSelectedLote(lote);
        setOpenEstadoFenologicoDialog(true);
    };


    const handleAguaUtilClick = (loteId) => {
        setSelectedLoteId(loteId);
        setOpenAguaUtilDialog(true);
    };

    const handleCloseDialog = () => {
        setOpenDialog(false);
        setEditingLote(null);
    };

    const filteredLotes = lotes.filter(lote => {
        const matchNombre = lote.nombre_lote.toLowerCase().includes(filtroNombre.toLowerCase());
        const matchCampaña = (lote.campaña || '').toLowerCase().includes(filtroCampaña.toLowerCase());
        const matchCultivo = filtroCultivo ? (lote.nombre_cultivo || '') === filtroCultivo : true;
        const matchActivo = filtroActivo === 'todos' ? true :
                            filtroActivo === 'activos' ? lote.activo === true :
                            lote.activo === false;
        
        return matchNombre && matchCampaña && matchCultivo && matchActivo;
    });

    return (
        <Container maxWidth="md">
            <Typography variant="h4" gutterBottom>Lotes del Campo: {nombreCampo}</Typography>
            {isAdmin && (
                <Button variant="contained" color="primary" onClick={() => setOpenDialog(true)}>
                    Agregar Nuevo Lote
                </Button>
            )}

            <Grid container spacing={2} style={{ marginTop: '20px', marginBottom: '20px' }}>
                <Grid item xs={12} sm={6} md={3}>
                    <TextField
                        fullWidth
                        label="Buscar por Nombre"
                        value={filtroNombre}
                        onChange={(e) => setFiltroNombre(e.target.value)}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <TextField
                        fullWidth
                        label="Buscar por Campaña"
                        value={filtroCampaña}
                        onChange={(e) => setFiltroCampaña(e.target.value)}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <FormControl fullWidth>
                        <InputLabel id="filtro-cultivo-label">Cultivo</InputLabel>
                        <Select
                            labelId="filtro-cultivo-label"
                            value={filtroCultivo}
                            onChange={(e) => setFiltroCultivo(e.target.value)}
                            label="Cultivo"
                        >
                            <MenuItem value=""><em>Todos</em></MenuItem>
                            {cultivos.map(c => (
                                <MenuItem key={c.id} value={c.nombre_cultivo}>{c.nombre_cultivo}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <FormControl fullWidth>
                        <InputLabel id="filtro-activo-label">Estado</InputLabel>
                        <Select
                            labelId="filtro-activo-label"
                            value={filtroActivo}
                            onChange={(e) => setFiltroActivo(e.target.value)}
                            label="Estado"
                        >
                            <MenuItem value="todos">Todos</MenuItem>
                            <MenuItem value="activos">Activos</MenuItem>
                            <MenuItem value="inactivos">Inactivos</MenuItem>
                        </Select>
                    </FormControl>
                </Grid>
            </Grid>

            <List>
                {filteredLotes.map((lote) => (
                    <ListItem key={lote.id}>
                        <ListItemText
                            primary={lote.nombre_lote}
                            secondary={`Cultivo: ${lote.nombre_cultivo} | Especie: ${lote.especie} | Variedad: ${lote.variedad} | Fecha de siembra: ${lote.fecha_siembra} | Campaña: ${lote.campaña}`}
                        />
                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={lote.activo}
                                    onChange={() => handleActivoChange(lote)}
                                    color="primary"
                                />
                            }
                            label="Activo"
                        />
                        <IconButton onClick={() => handleEstadoFenologicoClick(lote)} color="secondary">
                            <AssessmentIcon />
                        </IconButton>
                        <IconButton 
                            onClick={() => handleAguaUtilClick(lote.id)} 
                            style={{ color: '#87CEEB' }} //Celeste claro
                        >
                            <WaterDrop />
                        </IconButton>
                        {isAdmin && (    
                            <>
                                <IconButton onClick={() => handleEdit(lote)} color="primary">
                                    <Edit />
                                </IconButton>
                                <IconButton onClick={() => handleDelete(lote.id)} color="error">
                                    <Delete />
                                </IconButton>
                            </>
                        )}
                    </ListItem>
                ))}
            </List>

            <LoteWizard
                open={openDialog}
                onClose={handleCloseDialog}
                onSave={handleWizardSave}
                editingLote={editingLote}
                cultivos={cultivos}
                lotes={lotes}
            />
            <AguaUtilDialog
                open={openAguaUtilDialog}
                onClose={() => setOpenAguaUtilDialog(false)}
                loteId={selectedLoteId}
                onSave={() => {
                    setOpenAguaUtilDialog(false);
                    fetchLotes();
                }}
            />
            {selectedLote && (
                <EstadoFenologicoDialog
                    open={openEstadoFenologicoDialog}
                    onClose={() => {
                        //console.log("Cerrando diálogo de estado fenológico");
                        setOpenEstadoFenologicoDialog(false);
                        setSelectedLote(null);
                    }}
                    loteId={selectedLote.id}
                    cultivoNombre={selectedLote.nombre_cultivo}
                    especie={selectedLote.especie}
                    onSave={() => {
                        //console.log("Guardando estado fenológico");
                        setOpenEstadoFenologicoDialog(false);
                        setSelectedLote(null);
                        fetchLotes();
                    }}
                />
            )}
        </Container>
    );
}

export default LotesManagement;