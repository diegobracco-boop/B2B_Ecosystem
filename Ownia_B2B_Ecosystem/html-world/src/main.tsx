import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App, { loadLiveData } from './App';

// Primero la data del ecosystem; si falla, App abre en modo demo y lo avisa.
loadLiveData().finally(() => createRoot(document.getElementById('root')!).render(<App />));
