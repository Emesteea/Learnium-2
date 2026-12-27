import './styles.css';
import './profile.css';
import './community.css';
import './core/info-links.js';
import { startApp } from './core/controller.js';
import modules from './modules/registry.js';

startApp(modules);
