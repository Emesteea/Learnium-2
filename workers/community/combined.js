import auth from '../google-drive-auth/worker.js';
import community, { initializeCommunityDatabase, accountDeletionPlan } from './worker.js';
import { accountFetch, completeIdentity } from './accounts.js';

export default {
  async fetch(request, env = {}, ctx) {
    env = env || {};
    const path = new URL(request.url).pathname;
    if (path === '/community' || path.startsWith('/community/')) return community.fetch(request, env, ctx);
    if (path === '/account' || path.startsWith('/account/')) return accountFetch(request, env, initializeCommunityDatabase, accountDeletionPlan);
    const response = await auth.fetch(request, env, ctx);
    if (path === '/auth/complete' && request.method === 'POST' && response.ok) {
      const data = await response.clone().json();
      if (data.identity) return completeIdentity(request, env, data.identity, initializeCommunityDatabase);
    }
    return response;
  },
};
