import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource/chivo-mono/400.css';
import '@fontsource/chivo-mono/600.css';
import '@fontsource/chivo-mono/700.css';
import '@fontsource/chivo-mono/800.css';
import './tokens.css';
import './base.css';
import './styles.css';
import './explain.css';
import './overview.css';

createRoot(document.getElementById('root')).render(<App />);
