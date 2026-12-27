import auth from '../google-drive-auth/worker.js';
import community from './worker.js';

export default {
  fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === '/community' || path.startsWith('/community/')) return community.fetch(request, env, ctx);
    return auth.fetch(request, env, ctx);
  },
};
