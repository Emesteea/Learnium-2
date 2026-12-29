import { getAll, getById, put } from '../db.js';
import { getChallengeModuleId, getModule } from '../modules.js';
import { getConnection, beginConnection } from '../sync/auth.js';
import { getCommunityConnection } from '../session.js';
import { openDialog, closeDialog, showToast } from '../dom.js';
import { getCurrentProfileId, getWorkspaceId } from '../profiles.js';
import { dateNow } from '../utils.js';
import { api, post, assertAccount } from './api.js';
import { track } from '../analytics.js';
import { identityFields, bindIdentity, readIdentity, applyIdentity } from './identity.js';
import { hasPublishingPermission, uploadPublication, makePrivate, readPublication } from './drive.js';
import { defaultSelection, exportChallenge, loadPublishableChallenge, validatePackage, MAX_PACKAGE_BYTES } from './package.js';
import {
  esc, discipline, options, tree, typeLabel, mountPreview, size, requireSignIn,
  listingPath, detailFields, readDetails, toastError,
} from './shared.js';

const DRAFT = 'learnium-community-publish-draft';
let publishing = false;

export function isPublishing() { return publishing; }

export function clearPublishDraft() {
  try { sessionStorage.removeItem(DRAFT); } catch { /* Optional draft. */ }
}

export function takePublishDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
    if (!draft) return null;
    clearPublishDraft();
    if (Date.now() - draft.savedAt > 60 * 60 * 1000) return null;
    if (draft.workspace !== getWorkspaceId() || draft.profile !== getCurrentProfileId()) return null;
    return draft;
  } catch {
    clearPublishDraft();
    return null;
  }
}

export async function revokeFiles(fileIds, accountId) {
  if (!fileIds?.length) return true;
  const failed = await makePrivate(fileIds, accountId);
  if (failed.length) {
    showToast('Community was updated, but some files in Google Drive could not be made private. Open the Learnium Published Challenges folder in Google Drive and remove link sharing.', 'error');
    return false;
  }
  return true;
}

async function rememberPublication(challengeId, listing, user) {
  try {
    const challenge = await getById('challenges', challengeId);
    if (!challenge || challenge.deletedAt) return;
    await put('challenges', {
      ...challenge,
      communityPublication: { listingId: listing.id, publisherId: user.id },
      updatedAt: dateNow(),
      version: (challenge.version || 0) + 1,
    });
  } catch (error) {
    console.warn('Could not remember the published challenge:', error);
  }
}

function defaultCategory(moduleId) {
  return ({ chess: 'Games and puzzles', 'rubiks-cube': 'Games and puzzles', 'web-development': 'Programming' })[moduleId] || 'Other';
}

function restricted(challenge, user) {
  const source = challenge.community;
  if (!source?.listingId) return false;
  const original = source.attribution || source;
  return original.creatorId !== user.id && original.allowRepublish !== true;
}

export async function startPublishing(ctx, { challengeId = '', listingId = '', official = false, draft = null } = {}) {
  try {
    if (publishing) {
      showToast('A challenge is being published. Please wait for it to finish.', 'info');
      return;
    }
    if (!await requireSignIn('Sign in with Google to publish a challenge. The published content is stored in your Google Drive.')) return;
    const identity = await getCommunityConnection();
    const connection = await getConnection();
    if (!connection) {
      const { showAccountSetup } = await import('../account-status.js');
      showAccountSetup({ drive: true, message: 'Connect Google Drive to publish challenges. Published challenges are stored in your Google Drive.' });
      return;
    }
    const accountId = identity.account.id;
    if (draft && draft.accountId !== accountId) throw new Error('Your Google account changed. Start publishing again.');
    const [{ user }, { items: mine }] = await Promise.all([api('/me'), api('/mine')]);
    if (user.suspended) throw new Error('Your Community account is suspended.');
    const challenges = (await getAll('challenges')).filter((c) => !c.deletedAt && getModule(getChallengeModuleId(c))?.community);
    let listing = null;
    if (listingId) {
      listing = mine.find((item) => item.id === listingId);
      if (!listing) throw new Error('This publication is no longer available in your account.');
    } else if (challengeId && !official) {
      const challenge = challenges.find((c) => c.id === challengeId);
      const previous = challenge?.communityPublication;
      if (previous) listing = mine.find((item) => item.id === previous.listingId) || null;
    }
    if (listing?.status === 'hidden') throw new Error('This challenge was hidden by a moderator and cannot be updated.');

    if (draft) {
      await openWizard(ctx, {
        challengeId: draft.challengeId, listing, official: draft.official, user, accountId, draft,
      });
      return;
    }
    if (challengeId) {
      await openWizard(ctx, { challengeId, listing, official, user, accountId });
      return;
    }
    chooseChallenge(ctx, { challenges, listing, official, user, accountId });
  } catch (error) {
    toastError(error);
  }
}

function chooseChallenge(ctx, { challenges, listing, official, user, accountId }) {
  const available = challenges.filter((c) => !listing || getChallengeModuleId(c) === listing.moduleId);
  const preferred = listing
    ? available.find((c) => c.communityPublication?.listingId === listing.id)?.id || available.find((c) => c.title === listing.title)?.id
    : '';
  const body = openDialog({
    title: listing ? (listing.status === 'unpublished' || listing.status === 'rejected' ? 'Republish challenge' : 'Publish an update')
      : official ? 'Publish an official challenge' : 'Publish a challenge',
    body: `<form class="community-form">
      ${listing ? `<p class="dialog-copy">Choose the challenge in your current profile to publish as the new version of <strong>${esc(listing.title)}</strong>. Learners who already added it keep their existing copies.</p>` : '<p class="dialog-copy">Choose one of your challenges. You can review exactly what will be shared before publishing.</p>'}
      ${available.length ? `<label class="field"><span>Challenge</span><select name="challenge">${options(available.map((c) => [c.id, `${c.title} · ${discipline(getChallengeModuleId(c))}${restricted(c, user) ? ' · personal use only' : ''}`]), preferred || available[0].id)}</select></label>`
        : `<p class="dialog-copy">${listing ? `Your current profile has no ${esc(discipline(listing.moduleId))} challenges.` : 'Create a challenge and add some content before publishing.'}</p>`}
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-cancel>Cancel</button>
        ${listing && ['unpublished', 'rejected'].includes(listing.status) ? '<button type="button" class="button button-secondary" data-saved>Use previously published content</button>' : ''}
        ${available.length ? '<button type="submit" class="button button-primary">Continue</button>' : ''}
      </div></form>`,
  });
  const form = body.querySelector('form');
  body.querySelector('[data-cancel]').onclick = closeDialog;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const id = form.elements.challenge.value;
    const challenge = available.find((c) => c.id === id);
    try {
      let target = listing;
      if (!target && !official && challenge?.communityPublication) {
        const { items } = await api('/mine');
        target = items.find((item) => item.id === challenge.communityPublication.listingId) || null;
        if (target?.status === 'hidden') throw new Error('This challenge was hidden by a moderator and cannot be updated.');
      }
      await openWizard(ctx, { challengeId: id, listing: target, official, user, accountId });
    } catch (error) {
      if (body.isConnected) body.querySelector('[data-error]').textContent = error.message;
      else toastError(error);
    }
  };
  body.querySelector('[data-saved]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (!await hasPublishingPermission()) {
        await beginConnection({ publishing: true });
        return;
      }
      const saved = await readPublication(listing.driveFileId, accountId);
      const pack = await validatePackage(saved);
      await openWizard(ctx, { challengeId: '', listing, official, user, accountId, savedPack: pack });
    } catch (error) {
      if (body.isConnected) body.querySelector('[data-error]').textContent = error.message;
      button.disabled = false;
    }
  });
}

async function openWizard(ctx, { challengeId, listing, official, user, accountId, draft = null, savedPack = null }) {
  const loaded = savedPack ? null : await loadPublishableChallenge(challengeId);
  if (loaded?.challenge?.community?.listingId) {
    const source = loaded.challenge.community;
    const original = source.attribution || source;
    if (String(original.creatorId || '').startsWith('anonymous-')) {
      try {
        const { items } = await api('/mine');
        if (items.some((item) => item.id === original.listingId)) {
          // The original creator may republish their own anonymous challenge.
          loaded.challenge = {
            ...loaded.challenge,
            community: { ...source, creatorId: user.id, attribution: { ...original, creatorId: user.id } },
          };
        }
      } catch { /* The server checks republishing permission. */ }
    }
  }
  if (loaded && restricted(loaded.challenge, user)) {
    throw new Error('The original creator shared this challenge for personal learning only. You cannot republish it to Community.');
  }
  const moduleId = savedPack ? savedPack.moduleId : loaded.module.id;
  if (listing && listing.moduleId !== moduleId) throw new Error('An update must use the same discipline as the original challenge.');
  const module = getModule(moduleId);
  const entries = savedPack ? savedPack.entries : loaded.data.entries;
  const state = {
    step: 1,
    details: listing ? { ...listing } : {
      title: loaded.challenge.title || '',
      description: loaded.challenge.description || loaded.challenge.objective || '',
      category: defaultCategory(moduleId),
      difficulty: 'beginner',
      language: 'English',
      tags: [],
      commentsEnabled: true,
      allowRepublish: false,
    },
    official: Boolean(official),
    selected: savedPack ? new Set(entries.map((e) => e.id)) : defaultSelection(entries),
    options: {},
    pack: null,
    identity: listing && listing.isMine ? { anonymous: Boolean(listing.anonymous), profileId: listing.authorProfileId || '', name: null } : { anonymous: false, profileId: '', name: null },
  };
  if (draft) {
    state.details = draft.details || state.details;
    state.official = Boolean(draft.official);
    if (Array.isArray(draft.selected)) state.selected = new Set(draft.selected);
    state.options = draft.options || {};
    if (draft.identity) state.identity = draft.identity;
    state.step = 3;
  }

  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const children = new Map();
  for (const entry of entries) {
    const key = entry.parentId || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(entry.id);
  }
  const descendants = (id, seen = new Set()) => {
    for (const child of children.get(id) || []) {
      if (seen.has(child)) continue;
      seen.add(child);
      descendants(child, seen);
    }
    return seen;
  };
  const effective = () => {
    const result = new Set();
    for (const entry of entries) {
      let current = entry;
      let include = true;
      const seen = new Set();
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (!state.selected.has(current.id)) { include = false; break; }
        current = current.parentId ? byId.get(current.parentId) : null;
      }
      if (include) result.add(entry.id);
    }
    return result;
  };

  const title = listing ? (['unpublished', 'rejected'].includes(listing.status) ? 'Republish challenge' : 'Publish an update') : 'Publish to Community';
  const body = openDialog({ title, wide: true, body: '<div class="community-wizard"></div>' });
  const root = body.querySelector('.community-wizard');

  const errorBox = () => root.querySelector('[data-error]');
  const showError = (error) => {
    const box = errorBox();
    if (box) box.textContent = error.message || String(error);
    else toastError(error);
  };

  function capture() {
    const form = root.querySelector('form');
    if (!form) return;
    if (state.step === 1) {
      state.details = readDetails(form);
      if (form.elements.official) state.official = form.elements.official.checked;
    }
  }

  async function prepare() {
    if (savedPack) {
      const included = effective();
      if (!included.size) throw new Error('Select at least one content entry to publish.');
      const chosen = savedPack.entries.filter((entry) => included.has(entry.id));
      state.pack = {
        ...savedPack,
        challenge: { ...savedPack.challenge, title: state.details.title, description: state.details.description },
        entries: chosen,
        assets: savedPack.assets.filter((asset) => included.has(asset.entryId)),
        annotations: savedPack.annotations.filter((annotation) => included.has(annotation.entryId)),
      };
    } else {
      state.pack = await exportChallenge(loaded, {
        selected: state.selected,
        options: state.options,
        details: { title: state.details.title, description: state.details.description },
        publisherId: user.id,
      });
    }
    if (state.pack.attribution?.listingId) {
      try {
        const { listing: original } = await api(listingPath(state.pack.attribution.listingId), { anonymous: true });
        state.pack = {
          ...state.pack,
          attribution: {
            ...state.pack.attribution,
            creatorName: original.creator.name,
            creatorId: original.creator.id,
          },
        };
      } catch { /* Keep the saved attribution if the original is no longer public. */ }
    }
    const bytes = new TextEncoder().encode(JSON.stringify(state.pack)).length;
    if (bytes > MAX_PACKAGE_BYTES) throw new Error('This challenge is larger than 15 MB. Exclude some files or other content and try again.');
  }

  async function draw() {
    const permitted = await hasPublishingPermission();
    if (!body.isConnected) return;
    const steps = ['Details', 'Choose content', 'Preview and publish'];
    let content = '';
    if (state.step === 1) {
      content = `<form class="community-form" data-step>
        <p class="small-muted">Discipline: <strong>${esc(discipline(moduleId))}</strong></p>
        ${detailFields(state.details, { official: state.official, showOfficial: Boolean(ctx.admin) && !listing && ['owner', 'administrator', 'developer'].includes(user.role) })}
        <div class="form-error" data-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Next: choose content</button></div>
      </form>`;
    } else if (state.step === 2) {
      const included = effective();
      content = `<form class="community-form" data-step>
        <p class="dialog-copy">Choose the content to share. Your practice history, completion marks, and personal answers are never published. Notes are excluded unless you select them.</p>
        <div class="community-actions"><button type="button" class="button button-secondary button-small" data-all>Select all</button><button type="button" class="button button-secondary button-small" data-default>Reset selection</button><button type="button" class="button button-quiet button-small" data-none>Clear selection</button><span class="small-muted" data-count role="status">${included.size} of ${entries.length} selected</span></div>
        <div class="community-selection">${entries.length ? tree(entries).map(({ entry, depth }) => `<label class="community-check community-selection-row" style="--depth:${Math.min(depth, 6)}"><input type="checkbox" data-select="${esc(entry.id)}" ${included.has(entry.id) ? 'checked' : ''}><span>${esc(entry.title)}</span><small>${esc(typeLabel(moduleId, entry.type))}</small></label>`).join('') : '<p class="small-muted">This challenge has no content. Add content to the challenge before publishing it.</p>'}</div>
        ${!savedPack && module?.community?.options?.length ? `<fieldset class="community-fieldset"><legend>Additional options</legend>${module.community.options.map((option) => `<label class="community-check"><input type="checkbox" data-option="${esc(option.id)}" ${state.options[option.id] ? 'checked' : ''}><span><strong>${esc(option.label)}</strong><small>${esc(option.description || '')}</small></span></label>`).join('')}</fieldset>` : ''}
        <div class="form-error" data-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-back>Back</button><button type="submit" class="button button-primary">Next: preview</button></div>
      </form>`;
    } else {
      const pack = state.pack;
      const d = state.details;
      const bytes = new TextEncoder().encode(JSON.stringify(pack)).length;
      content = `<form class="community-form" data-step>
        <div class="community-panel">
          <div class="eyebrow">${esc(discipline(moduleId))}${state.official || listing?.source === 'official' ? ' · Official' : ''}</div>
          <h3>${esc(d.title)}</h3>
          <p class="community-text">${esc(d.description)}</p>
          ${pack.challenge.objective ? `<p class="community-text"><strong>Objective:</strong> ${esc(pack.challenge.objective)}</p>` : ''}
          <p class="small-muted">${esc(d.category)} · ${esc(({ beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', all: 'All levels' })[d.difficulty])} · ${esc(d.language)} · ${pack.entries.length} entries · ${pack.assets.length} attached files · ${size(bytes)}</p>
          ${pack.attribution ? `<p class="small-muted">Based on “${esc(pack.attribution.title)}” by ${esc(pack.attribution.creatorName)}</p>` : ''}
        </div>
        <div data-preview-root></div>
        ${!state.official && listing?.source !== 'official' ? identityFields(user, state.identity) : ''}
        <div class="community-notice">The selected content will be saved in the <strong>Learnium Published Challenges</strong> folder in your Google Drive and shared publicly. Anyone with the file link can read it. Learners who add this challenge keep their own copy, even if you later unpublish or delete it.</div>
        <label class="community-check"><input type="checkbox" name="consent" required><span>I have reviewed this content, it contains no private information, and I have permission to share it. I agree to the <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a>.</span></label>
        ${!permitted ? '<p class="small-muted">Google will ask for permission to create and manage files that Learnium publishes. Your selections will be kept when you return.</p>' : ''}
        <div class="form-error" data-error role="alert"></div>
        <p class="small-muted" data-progress role="status"></p>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-back>Back</button><button type="submit" class="button button-primary">${permitted ? (listing ? 'Publish update' : 'Publish challenge') : 'Allow publishing with Google'}</button></div>
      </form>`;
    }
    root.innerHTML = `<ol class="community-steps" aria-label="Publishing steps">${steps.map((s, i) => `<li class="${state.step === i + 1 ? 'is-active' : ''}" ${state.step === i + 1 ? 'aria-current="step"' : ''}><span>${i + 1}</span>${s}</li>`).join('')}</ol>${content}`;
    const form = root.querySelector('form');
    root.querySelector('[data-cancel]')?.addEventListener('click', closeDialog);
    root.querySelector('[data-back]')?.addEventListener('click', () => {
      if (publishing) return;
      captureIdentity(form);
      state.step -= 1;
      draw().catch(showError);
    });

    if (state.step === 2) {
      const sync = () => {
        const included = effective();
        root.querySelectorAll('[data-select]').forEach((input) => { input.checked = included.has(input.dataset.select); });
        root.querySelector('[data-count]').textContent = `${included.size} of ${entries.length} selected`;
      };
      root.querySelectorAll('[data-select]').forEach((input) => input.addEventListener('change', () => {
        const id = input.dataset.select;
        const included = effective();
        const group = [id, ...descendants(id)];
        if (input.checked) {
          group.forEach((key) => included.add(key));
          let parent = byId.get(id)?.parentId;
          while (parent && !included.has(parent)) {
            included.add(parent);
            parent = byId.get(parent)?.parentId;
          }
        } else {
          group.forEach((key) => included.delete(key));
        }
        state.selected = included;
        sync();
      }));
      root.querySelector('[data-default]').onclick = () => {
        state.selected = savedPack ? new Set(entries.map((e) => e.id)) : defaultSelection(entries);
        sync();
      };
      root.querySelector('[data-all]').onclick = () => { state.selected = new Set(entries.map((e) => e.id)); sync(); };
      root.querySelector('[data-none]').onclick = () => { state.selected.clear(); sync(); };
      root.querySelectorAll('[data-option]').forEach((input) => input.addEventListener('change', () => {
        state.options[input.dataset.option] = input.checked;
      }));
    }
    if (state.step === 3) {
      mountPreview(root.querySelector('[data-preview-root]'), state.pack);
      bindIdentity(form);
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (publishing) return;
      errorBox().textContent = '';
      const submit = form.querySelector('[type=submit]');
      submit.disabled = true;
      try {
        capture();
        if (state.step === 1) {
          state.step = 2;
          await draw();
        } else if (state.step === 2) {
          await prepare();
          state.step = 3;
          await draw();
        } else {
          const identity = readIdentity(form);
          await assertAccount(accountId);
          if (!await hasPublishingPermission()) {
            if (savedPack) throw new Error('Allow publishing with Google, then republish this challenge again.');
            captureIdentity(form);
            try {
              sessionStorage.setItem(DRAFT, JSON.stringify({
                savedAt: Date.now(), workspace: getWorkspaceId(), profile: getCurrentProfileId(),
                accountId, challengeId, listingId: listing?.id || '', official: state.official, fromAdmin: Boolean(ctx.admin),
                details: state.details, selected: [...state.selected], options: state.options,
                identity: state.identity,
              }));
            } catch {
              throw new Error('Your browser could not save this publishing draft. Allow browser storage and try again.');
            }
            await beginConnection({ publishing: true });
            return;
          }
          await publish(form, identity);
        }
      } catch (error) {
        if (body.isConnected) {
          showError(error);
          submit.disabled = false;
        } else toastError(error);
      }
    });
  }

  function captureIdentity(form) {
    const box = form.querySelector('[data-identity]');
    if (!box) return;
    state.identity = {
      anonymous: box.querySelector('[name=anonymous]').checked,
      profileId: box.dataset.profileId,
      name: box.querySelector('[name=identityName]').value,
    };
  }

  async function publish(form, identity) {
    publishing = true;
    const progress = (message) => {
      const node = form.querySelector('[data-progress]');
      if (node) node.textContent = message;
    };
    const controls = [...form.querySelectorAll('button, input')];
    controls.forEach((control) => { control.disabled = true; });
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    let fileId = null;
    let result = null;
    try {
      await assertAccount(accountId);
      await applyIdentity(identity);
      const author = identity ? { identity } : {};
      progress('Saving the challenge to Google Drive…');
      fileId = await uploadPublication(state.pack, accountId);
      await assertAccount(accountId);
      progress('Publishing to Community…');
      const d = state.details;
      const details = {
        title: d.title, description: d.description, category: d.category, difficulty: d.difficulty,
        language: d.language, tags: d.tags, commentsEnabled: d.commentsEnabled, allowRepublish: d.allowRepublish,
      };
      try {
        if (!listing) {
          result = await post('/listings', { ...details, fileId, official: state.official, ...author });
        } else if (['unpublished', 'rejected'].includes(listing.status)) {
          result = await post(`${listingPath(listing.id)}/republish`, { fileId, ...author });
        } else {
          result = await post(`${listingPath(listing.id)}/content`, { fileId, expectedVersion: listing.version, ...author });
        }
      } catch (error) {
        let registered = null;
        try {
          registered = (await api(`/me/files/${encodeURIComponent(fileId)}`)).registered;
        } catch { /* The result is unknown; check below. */ }
        if (registered === false) {
          await revokeFiles([fileId], accountId);
          throw error;
        }
        if (registered === true) {
          const { items } = await api('/mine');
          const found = items.find((item) => item.driveFileId === fileId || (listing && item.id === listing.id));
          if (found) result = { listing: found };
        }
        if (!result) {
          throw new Error(`${error.message} Check My published before trying again. The uploaded file is in your Learnium Published Challenges folder in Google Drive.`);
        }
      }
      let published = result.listing;
      let warning = '';
      if (listing) {
        try {
          published = (await post(`${listingPath(listing.id)}/details`, { ...details, ...author })).listing;
        } catch (error) {
          warning = `The content was published, but the details could not be saved. ${error.message}`;
        }
      }
      if (challengeId) await rememberPublication(challengeId, published, user);
      if (result.previousFileIds?.length) await revokeFiles(result.previousFileIds, accountId);
      clearPublishDraft();
      if (body.isConnected) closeDialog();
      const pending = published.status === 'pending' || published.pendingUpdate;
      showToast(warning || (pending ? 'Challenge submitted for review.' : listing ? 'Published challenge updated.' : 'Challenge published to Community.'), warning ? 'error' : 'success');
      await ctx.localChanged?.();
      ctx.openListing(published.id);
    } catch (error) {
      track('publish_failed', error?.code || 'unknown');
      throw error;
    } finally {
      publishing = false;
      window.removeEventListener('beforeunload', warn);
      if (form.isConnected) controls.forEach((control) => { control.disabled = false; });
    }
  }

  if (state.step === 3) {
    try { await prepare(); }
    catch (error) {
      state.step = 2;
      await draw();
      showError(error);
      return;
    }
  }
  await draw();
}
