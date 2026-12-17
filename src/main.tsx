import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installRuntimeDiagnostics } from './core/runtimeDiagnostics';

installRuntimeDiagnostics(window);
createRoot(document.getElementById('root')!).render(<App />);
