import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { takePairingCode } from './services/connect.js';
import './styles.css';

createRoot(document.getElementById('root')).render(<App pairingCode={takePairingCode()} />);
