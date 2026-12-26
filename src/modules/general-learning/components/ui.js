import {
  appRoot,
  closeDialog,
  confirmAction,
  openDialog as coreOpenDialog,
  setAppContent as coreSetAppContent,
  showToast,
} from '../../../core/dom.js';

export { appRoot, closeDialog, confirmAction, showToast };

export function openDialog(options) {
  const body = coreOpenDialog(options);
  body.classList.add('general-learning');
  return body;
}

export function setAppContent(html) {
  coreSetAppContent(html);
}
