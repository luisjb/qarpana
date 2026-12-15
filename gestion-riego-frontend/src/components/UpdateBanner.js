import React, { useState, useEffect } from 'react';
import { Snackbar, Button, Alert } from '@mui/material';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';

export default function UpdateBanner() {
    const [updateAvailable, setUpdateAvailable] = useState(false);

    useEffect(() => {
        // Listen for SW update event dispatched from index.js
        const onUpdate = () => setUpdateAvailable(true);
        window.addEventListener('sw-update-available', onUpdate);

        // Also poll version.json to catch updates on browsers without SW
        let storedBuild = null;
        const checkVersion = async () => {
            try {
                const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
                if (!res.ok) return;
                const { buildTime } = await res.json();
                if (storedBuild === null) {
                    storedBuild = buildTime;
                } else if (buildTime !== storedBuild) {
                    setUpdateAvailable(true);
                }
            } catch { /* network unavailable, ignore */ }
        };

        checkVersion();
        const interval = setInterval(checkVersion, 5 * 60_000); // every 5 minutes

        return () => {
            window.removeEventListener('sw-update-available', onUpdate);
            clearInterval(interval);
        };
    }, []);

    const handleUpdate = () => {
        // Tell the waiting SW to take over immediately, then reload
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.ready.then(reg => {
                reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
            });
        }
        // Small delay to let the SW activate before reload
        setTimeout(() => window.location.reload(), 300);
    };

    return (
        <Snackbar
            open={updateAvailable}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            sx={{ mb: 2 }}
        >
            <Alert
                icon={<SystemUpdateAltIcon />}
                severity="info"
                variant="filled"
                action={
                    <Button color="inherit" size="small" onClick={handleUpdate} sx={{ fontWeight: 700 }}>
                        Actualizar
                    </Button>
                }
            >
                Hay una nueva versión disponible
            </Alert>
        </Snackbar>
    );
}
