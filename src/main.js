import { isBackgroundProfile } from './core/profiles.js';

if (isBackgroundProfile()) {
  import('./core/profile-bridge.js').then(({ startProfileBridge }) => startProfileBridge());
} else {
  import('./start.js');
}
