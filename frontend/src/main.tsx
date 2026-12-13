import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { useAuthStore } from './stores/authStore';
import { initSentry } from './lib/sentry';
import { initAnalytics } from './lib/analytics';
import reportWebVitals from './lib/vitals';

// Initialize monitoring before rendering
initSentry();
initAnalytics();

// Initialize auth before rendering
useAuthStore.getState().initialize();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Start collecting Web Vitals (CLS, FID, LCP, FCP, TTFB)
reportWebVitals();