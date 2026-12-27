import './styles.css';
import './profile.css';
import './community.css';
import './core/info-links.js';

const { openSessionGate } = await import('./core/welcome.js');
if (await openSessionGate()) {
  const [{ startApp }, { default: modules }] = await Promise.all([
    import('./core/controller.js'),
    import('./modules/registry.js'),
  ]);
  startApp(modules);
}
