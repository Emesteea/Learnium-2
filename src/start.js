import './styles.css';
import './profile.css';
import './community.css';
import './challenge-tiles.css';
import './studio.css';
import './views.css';
import './core/mobile-mode.css';
import './core/info-links.js';
import { loadBranding } from './core/branding.js';

await loadBranding();
const { openSessionGate } = await import('./core/welcome.js');
if (await openSessionGate()) {
  const [{ startApp }, { default: modules }] = await Promise.all([
    import('./core/controller.js'),
    import('./modules/registry.js'),
  ]);
  startApp(modules);
}
