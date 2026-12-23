import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './web/App';
import './index.css';
import './web/studio.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
