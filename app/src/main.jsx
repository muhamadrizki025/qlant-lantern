import React from 'react';
import { createRoot } from 'react-dom/client';
import { AsentumProvider } from '@asentum/connect';
import App from './App.jsx';
import './styles.css';
import { RPC } from './config.js';

createRoot(document.getElementById('root')).render(
  <AsentumProvider rpc={RPC} dappName="Quantum Lantern" telegramBot="AsentumBot">
    <App />
  </AsentumProvider>
);
