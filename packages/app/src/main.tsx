import '@fontsource-variable/hanken-grotesk';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { demarrer } from './etat';
import './style.css';

createRoot(document.getElementById('racine')!).render(<App />);
void demarrer();
