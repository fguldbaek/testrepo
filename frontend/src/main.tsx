import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './design.css';

const root = document.getElementById('root');
if (!root) throw new Error('Sidens rod mangler.');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
