import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ThemeProvider } from './ThemeContext';
import { estNatif, masquerSplash } from './native';
import ErrorBoundary from './ErrorBoundary';
import { ecouterErreurs } from './Signaler';
import { MotionConfig } from 'framer-motion';

ecouterErreurs();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    {/* `reducedMotion="user"` neutralise ressorts et déplacements dès que le
        système le demande, sans toucher aux neuf transitions de la carte.
        Les fondus d'opacité restent : ce ne sont pas des mouvements. */}
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </ThemeProvider>
    </MotionConfig>
  </React.StrictMode>
);

// Splash natif (Android) : on le retire une fois la 1re image peinte,
// pour passer au SplashScreen React sans flash blanc entre les deux.
requestAnimationFrame(() => requestAnimationFrame(masquerSplash));

// Site utilisable sans réseau. L'application Android a déjà ses fichiers sur le téléphone.
if (process.env.NODE_ENV === 'production' && !process.env.REACT_APP_EMULATEURS && !estNatif && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(e => console.warn('Mode hors ligne indisponible :', e));
  });
}
