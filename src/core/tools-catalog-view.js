import './tools-catalog.css';
import { toolsCatalogMarkup } from './tools-catalog.js';

let root = null;

export function closeToolsCatalog() {
  root = null;
}

export function renderToolsCatalog(host) {
  host.root.innerHTML = toolsCatalogMarkup();
  root = host.root.querySelector('.tools-catalog-page');
  return root;
}
