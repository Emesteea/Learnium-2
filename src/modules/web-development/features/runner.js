import { languageOf, resolvePath, uid, validateFiles } from '../utils/index.js';

const CHANNEL = 'learnium-web-development';
const jsonForScript = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function isModule(code) {
  return /(?:^|[;\n])\s*(?:import\s*(?:[\w*{'" ]|$)|export\s+(?:default\b|const\b|let\b|var\b|function\b|class\b|async\b|\{|\*))/m.test(code)
    && /(?:^|[;\n])\s*(?:import\s*(?:[\w*{'" ]|$)|export\s+)/m.test(code);
}

// This function is serialised into the sandbox. It must remain self-contained.
function sandboxRuntime(config) {
  const logs = [];
  let count = 0;
  let finished = false;
  const moduleExports = Object.create(null);
  const send = (type, payload = {}) => parent.postMessage({ channel: config.channel, runId: config.runId, type, ...payload }, '*');

  function format(value, seen = new WeakSet(), depth = 0) {
    try {
      if (typeof value === 'string') return value;
      if (value === undefined) return 'undefined';
      if (value === null) return 'null';
      if (typeof value === 'bigint') return `${value}n`;
      if (typeof value === 'symbol') return value.toString();
      if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
      if (value instanceof Error) return `${value.name}: ${value.message}`;
      if (typeof Element !== 'undefined' && value instanceof Element) return `<${value.tagName.toLowerCase()}${value.id ? ` id="${value.id}"` : ''}>`;
      if (typeof value === 'object') {
        if (seen.has(value)) return '[Circular]';
        if (depth > 4) return Array.isArray(value) ? '[Array]' : '[Object]';
        seen.add(value);
        let result;
        if (Array.isArray(value)) {
          result = `[${value.slice(0, 100).map((item) => typeof item === 'string' ? JSON.stringify(item) : format(item, seen, depth + 1)).join(', ')}${value.length > 100 ? ', …' : ''}]`;
        } else if (value instanceof Map) {
          result = `Map(${value.size}) ${format([...value.entries()], seen, depth + 1)}`;
        } else if (value instanceof Set) {
          result = `Set(${value.size}) ${format([...value.values()], seen, depth + 1)}`;
        } else {
          result = `{${Object.keys(value).slice(0, 100).map((key) => {
            const item = value[key];
            return `${key}: ${typeof item === 'string' ? JSON.stringify(item) : format(item, seen, depth + 1)}`;
          }).join(', ')}}`;
        }
        seen.delete(value);
        return result;
      }
      return String(value);
    } catch {
      return '[Unable to display value]';
    }
  }

  function output(level, args) {
    const text = args.map((arg) => format(arg)).join(' ').slice(0, 4000);
    if (count >= config.consoleLimit) {
      if (count === config.consoleLimit) {
        count++;
        send('console', { level: 'warn', text: 'Console output limit reached. Further messages are hidden.' });
      }
      return;
    }
    count++;
    if (level === 'log' || level === 'info') logs.push(text);
    send('console', { level, text });
  }

  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => output(level === 'debug' ? 'log' : level, args);
  }
  console.table = (value) => output('log', [value]);
  console.clear = () => send('clear');
  console.assert = (condition, ...args) => { if (!condition) output('error', ['Assertion failed:', ...args]); };

  window.addEventListener('error', (event) => {
    const file = String(event.filename || '').split('/').pop();
    output('error', [`${event.message || 'Script error'}${file && !file.startsWith('data:') ? ` (${file}${event.lineno ? `:${event.lineno}` : ''})` : ''}`]);
  });
  window.addEventListener('unhandledrejection', (event) => {
    output('error', ['Unhandled promise rejection:', event.reason]);
  });
  document.addEventListener('securitypolicyviolation', (event) => {
    output('warn', [`Blocked by preview security policy: ${event.blockedURI || event.violatedDirective}. Enable external network access if this experiment needs it.`]);
  });

  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) {
    try { Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch { /* Unsupported in this browser. */ }
  }

  const inputs = config.inputs || {};
  window.inputs = inputs;
  const inputValues = Object.values(inputs);
  let inputIndex = 0;
  window.prompt = (message = '') => {
    if (Object.prototype.hasOwnProperty.call(inputs, message)) return String(inputs[message]);
    if (inputIndex < inputValues.length) return String(inputValues[inputIndex++]);
    output('warn', ['No input is available for prompt(). Add inputs in Studio.']);
    return null;
  };
  window.alert = (message) => output('info', [message]);
  window.confirm = (message) => {
    output('warn', [`confirm() is unavailable in the preview: ${message || ''}`]);
    return false;
  };

  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[href]');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#')) {
      const target = document.getElementById(href.slice(1));
      target?.scrollIntoView();
    } else {
      output('info', [`Link navigation is disabled in the preview: ${href}`]);
    }
  });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
  });

  function resolve(from, reference) {
    const ref = String(reference).split(/[?#]/)[0];
    const parts = ref.startsWith('/') ? [] : from.split('/').slice(0, -1);
    for (const part of ref.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') parts.pop();
      else parts.push(part);
    }
    return parts.join('/');
  }

  const files = new Map(config.files.map((file) => [file.path, file.content]));
  const moduleNames = new Map();
  const imports = {};

  function moduleName(path) {
    if (moduleNames.has(path)) return moduleNames.get(path);
    const name = `learnium-module/${moduleNames.size}/${path}`;
    moduleNames.set(path, name);
    const code = files.get(path) || '';
    const rewrite = (specifier) => {
      if (/^(?:https?:|data:|blob:)/i.test(specifier)) return specifier;
      const target = resolve(path, specifier);
      if (files.has(target)) return moduleName(target);
      if (files.has(`${target}.js`)) return moduleName(`${target}.js`);
      throw new Error(`Cannot find module "${specifier}" imported by ${path}.`);
    };
    let rewritten = code.replace(
      /(^|[;\n])(\s*(?:import\s*(?:(?:[\w$*{}\s,]+?)\s*from\s*)?|export\s*(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*))(["'])([^"']+)\3/g,
      (match, before, prefix, quote, specifier) => `${before}${prefix}${quote}${rewrite(specifier)}${quote}`,
    );
    rewritten = rewritten.replace(
      /\bimport\s*\(\s*(["'])([^"']+)\1\s*\)/g,
      (match, quote, specifier) => `import(${quote}${rewrite(specifier)}${quote})`,
    );
    if (path.endsWith('.json')) rewritten = `export default ${code};`;
    imports[name] = `data:text/javascript;charset=utf-8,${encodeURIComponent(`${rewritten}\n//# sourceURL=${path}`)}`;
    return name;
  }

  function loadModule(specifier) {
    return new Promise((resolveLoad) => {
      const collector = `learnium-entry/${Object.keys(imports).length}/${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      script.type = 'module';
      // The import map is installed before any module is loaded.
      script.textContent = `import * as values from ${JSON.stringify(specifier)};\nwindow.__learniumCollect(values);\nwindow.__learniumModuleDone(${JSON.stringify(collector)}, true);`;
      pendingModules.set(collector, resolveLoad);
      script.onerror = () => {
        pendingModules.delete(collector);
        resolveLoad(false);
      };
      pendingScripts.push(script);
    });
  }

  const pendingModules = new Map();
  const pendingScripts = [];
  window.__learniumCollect = (values) => Object.assign(moduleExports, values);
  window.__learniumModuleDone = (key) => {
    const done = pendingModules.get(key);
    pendingModules.delete(key);
    done?.(true);
  };

  function runClassic(code, path) {
    try {
      // Check syntax first so syntax errors are reported with the file name.
      new Function(code);
    } catch (error) {
      output('error', [`${error.name}: ${error.message} (${path})`]);
      return;
    }
    const script = document.createElement('script');
    script.textContent = `${code}\n//# sourceURL=${path}`;
    document.body.append(script);
    script.remove();
  }

  function lookup(name) {
    if (Object.prototype.hasOwnProperty.call(moduleExports, name)) return moduleExports[name];
    try { return (0, eval)(name); } catch { return undefined; }
  }

  function equal(a, b) {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    return ak.length === bk.length && ak.every((key) => Object.prototype.hasOwnProperty.call(b, key) && equal(a[key], b[key]));
  }

  async function runTests() {
    const results = [];
    for (const test of config.tests || []) {
      let passed = false;
      let actual = '';
      let expected = test.expected ?? '';
      let error = '';
      try {
        if (test.click) {
          const target = document.querySelector(test.click);
          if (!target) throw new Error(`Cannot click ${test.click}: element not found.`);
          target.click();
          await new Promise((resolveWait) => setTimeout(resolveWait, 0));
        }
        if (test.type === 'function') {
          const fn = lookup(test.functionName);
          if (typeof fn !== 'function') throw new Error(`Function "${test.functionName}" was not found.`);
          const args = JSON.parse(test.args || '[]');
          const value = await fn(...args);
          const wanted = JSON.parse(test.expected ?? 'null');
          passed = equal(value, wanted);
          actual = format(value);
          expected = format(wanted);
        } else if (test.type === 'console') {
          const text = logs.join('\n').trim();
          const wanted = String(test.expected || '').replace(/\r\n/g, '\n').trim();
          passed = test.check === 'contains' ? text.includes(wanted) : text === wanted;
          actual = text;
        } else if (test.type === 'dom') {
          const elements = [...document.querySelectorAll(test.selector)];
          const element = elements[0];
          const check = test.check || 'exists';
          if (check === 'exists') {
            passed = elements.length > 0;
            actual = passed ? 'Element found' : 'Element not found';
            expected = 'Element found';
          } else if (check === 'count') {
            actual = String(elements.length);
            passed = actual === String(expected).trim();
          } else if (!element) {
            actual = 'Element not found';
          } else if (check === 'attribute') {
            actual = element.getAttribute(test.property || '') ?? '';
            passed = actual === expected;
          } else if (check === 'value') {
            actual = String(element.value ?? '');
            passed = actual === expected;
          } else {
            actual = element.textContent.trim();
            passed = check === 'contains' ? actual.includes(expected) : actual === String(expected).trim();
          }
        } else if (test.type === 'style') {
          const element = document.querySelector(test.selector);
          if (!element) actual = 'Element not found';
          else {
            const property = String(test.property || '').replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
            actual = getComputedStyle(element).getPropertyValue(property).trim();
            const probe = document.createElement('div');
            probe.style.setProperty(property, expected);
            document.body.append(probe);
            const normalized = getComputedStyle(probe).getPropertyValue(property).trim();
            probe.remove();
            passed = actual === String(expected).trim() || (Boolean(normalized) && actual === normalized && probe !== null);
          }
        }
      } catch (err) {
        error = format(err);
      }
      results.push({
        label: String(test.label || describe(test)).slice(0, 500),
        passed: Boolean(passed),
        actual: String(actual).slice(0, 2000),
        expected: String(expected).slice(0, 2000),
        error: String(error).slice(0, 2000),
      });
    }
    return results;
  }

  function describe(test) {
    if (test.type === 'function') return `${test.functionName}(${test.args || '[]'})`;
    if (test.type === 'console') return 'Console output';
    if (test.type === 'style') return `${test.selector}: ${test.property}`;
    return `${test.selector}`;
  }

  async function start() {
    try {
      for (const warning of config.warnings || []) output('warn', [warning]);
      const modules = [];
      for (const script of config.scripts) {
        if (script.module) modules.push(script);
        else runClassic(script.code, script.path);
      }

      if (modules.length) {
        const entries = [];
        for (const script of modules) {
          try {
            let path = script.path;
            if (script.inline) {
              path = script.path;
              files.set(path, script.code);
            }
            entries.push(moduleName(path));
          } catch (error) {
            output('error', [error]);
          }
        }
        const map = document.createElement('script');
        map.type = 'importmap';
        map.textContent = JSON.stringify({ imports });
        document.head.append(map);
        const loads = entries.map((entry) => loadModule(entry));
        for (const script of pendingScripts) document.body.append(script);
        await Promise.race([
          Promise.all(loads),
          new Promise((resolveWait) => setTimeout(resolveWait, 1500)),
        ]);
        if (pendingModules.size) output('error', ['A JavaScript module did not finish loading. Check its syntax and imports.']);
      }

      await new Promise((resolveWait) => setTimeout(resolveWait, 30));
      const results = config.tests ? await runTests() : null;
      finished = true;
      send('done', { results });
    } catch (error) {
      output('error', [error]);
      if (!finished) send('done', { results: config.tests ? [] : null });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

export function buildPreview(workspace, { runId = uid(), tests = null } = {}) {
  validateFiles(workspace.files);
  const fileList = workspace.files;
  const byPath = new Map(fileList.map((file) => [file.path, file]));
  const entry = byPath.get('index.html') || fileList.find((file) => languageOf(file.path) === 'html');
  const doc = new DOMParser().parseFromString(entry ? entry.content : '<!doctype html><html><head></head><body></body></html>', 'text/html');
  const warnings = [];
  const usedCss = new Set();
  const usedJs = new Set();
  const scripts = [];
  const network = Boolean(workspace.network);

  doc.querySelectorAll('base, meta[http-equiv]').forEach((node) => node.remove());

  function cssContent(file, stack = new Set()) {
    usedCss.add(file.path);
    if (stack.has(file.path)) return '';
    const next = new Set(stack).add(file.path);
    return file.content.replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*;/g, (match, ref) => {
      const path = resolvePath(file.path, ref);
      const target = path && byPath.get(path);
      return target && languageOf(target.path) === 'css' ? cssContent(target, next) : match;
    });
  }

  for (const link of [...doc.querySelectorAll('link[href]')]) {
    if (!String(link.getAttribute('rel') || '').toLowerCase().split(/\s+/).includes('stylesheet')) continue;
    const path = resolvePath(entry?.path || '', link.getAttribute('href'));
    const target = path && byPath.get(path);
    if (target) {
      const style = doc.createElement('style');
      style.textContent = cssContent(target);
      link.replaceWith(style);
    } else if (path) {
      warnings.push(`Stylesheet "${link.getAttribute('href')}" was not found.`);
      link.remove();
    }
  }

  for (const style of doc.querySelectorAll('style')) {
    style.textContent = style.textContent.replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*;/g, (match, ref) => {
      const path = resolvePath(entry?.path || '', ref);
      const target = path && byPath.get(path);
      return target && languageOf(target.path) === 'css' ? cssContent(target) : match;
    });
  }

  for (const file of fileList) {
    if (languageOf(file.path) === 'css' && !usedCss.has(file.path)) {
      const style = doc.createElement('style');
      style.textContent = cssContent(file);
      doc.head.append(style);
    }
  }

  let inlineIndex = 0;
  for (const script of [...doc.querySelectorAll('script')]) {
    const type = String(script.getAttribute('type') || '').trim().toLowerCase();
    const src = script.getAttribute('src');
    if (type && !['module', 'text/javascript', 'application/javascript'].includes(type)) {
      if (type === 'importmap') script.remove();
      continue;
    }
    if (src) {
      const path = resolvePath(entry?.path || '', src);
      const target = path && byPath.get(path);
      if (target) {
        usedJs.add(target.path);
        scripts.push({ path: target.path, code: target.content, module: type === 'module' || isModule(target.content) });
      } else if (path) {
        warnings.push(`Script "${src}" was not found.`);
      } else if (network) {
        warnings.push(`External script "${src}" is not loaded by Studio. Copy the code into a workspace file to use it.`);
      } else {
        warnings.push(`External script "${src}" was blocked.`);
      }
    } else {
      inlineIndex++;
      scripts.push({
        path: `${entry?.path || 'index.html'}.inline-${inlineIndex}.js`,
        code: script.textContent,
        module: type === 'module',
        inline: true,
      });
    }
    script.remove();
  }

  // Files imported by modules are loaded as dependencies, not as separate entry points.
  const dependencies = new Set();
  for (const file of fileList) {
    if (languageOf(file.path) !== 'javascript') continue;
    const pattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g;
    let match;
    while ((match = pattern.exec(file.content))) {
      const path = resolvePath(file.path, match[1]);
      if (path) {
        dependencies.add(path);
        dependencies.add(`${path}.js`);
      }
    }
  }
  for (const file of fileList) {
    if (languageOf(file.path) === 'javascript' && !usedJs.has(file.path) && !dependencies.has(file.path)) {
      scripts.push({ path: file.path, code: file.content, module: isModule(file.content) });
    }
  }

  for (const image of doc.querySelectorAll('img[src]')) {
    const path = resolvePath(entry?.path || '', image.getAttribute('src'));
    const target = path && byPath.get(path);
    if (target && languageOf(target.path) === 'svg') {
      image.setAttribute('src', `data:image/svg+xml;charset=utf-8,${encodeURIComponent(target.content)}`);
    }
  }

  let inputs = {};
  if (workspace.inputs && workspace.inputs.trim()) {
    try { inputs = JSON.parse(workspace.inputs); } catch { throw new Error('Inputs must be valid JSON, for example {"name": "Sam"}.'); }
    if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) throw new Error('Inputs must be a JSON object, for example {"name": "Sam"}.');
  }

  // Show the value of a single expression in a JavaScript-only experiment.
  let resultExpression = '';
  if (!entry && fileList.filter((file) => languageOf(file.path) === 'javascript').length === 1) {
    const code = fileList.find((file) => languageOf(file.path) === 'javascript').content.trim().replace(/;\s*$/, '');
    if (code && !/[\n;]/.test(code) && !/^(?:const|let|var|function|class|import|export|if|for|while|return|throw|\/\/)/.test(code) && !/^console\s*\./.test(code)) {
      try {
        new Function(`return (${code}\n);`);
        resultExpression = `(${code}\n)`;
      } catch { /* Not a single expression. */ }
    }
  }

  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' blob: data:`,
    `style-src 'unsafe-inline' blob: data:${network ? ' https:' : ''}`,
    `img-src data: blob:${network ? ' https:' : ''}`,
    `font-src data:${network ? ' https:' : ''}`,
    `media-src data: blob:${network ? ' https:' : ''}`,
    `connect-src ${network ? 'https:' : "'none'"}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  const config = {
    channel: CHANNEL,
    runId,
    files: fileList.map(({ path, content }) => ({ path, content })),
    scripts,
    warnings,
    inputs,
    tests,
    consoleLimit: 200,
    showResult: Boolean(resultExpression),
    resultExpression,
  };
  const bootstrap = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp.replace(/"/g, '&quot;')}"><meta name="viewport" content="width=device-width, initial-scale=1"><script>(${sandboxRuntime.toString()})(${jsonForScript(config)});<\/script>`;
  return `<!doctype html><html><head>${bootstrap}${doc.head.innerHTML}</head>${doc.body.outerHTML}</html>`;
}

export function createRunner() {
  let frame = null;
  let listener = null;
  let timer = null;
  let rejectPending = null;

  function stop() {
    clearTimeout(timer);
    timer = null;
    if (listener) window.removeEventListener('message', listener);
    listener = null;
    frame?.remove();
    frame = null;
    if (rejectPending) {
      const reject = rejectPending;
      rejectPending = null;
      reject(new Error('Execution stopped.'));
    }
  }

  function run(container, workspace, { tests = null, onConsole = () => {}, onClear = () => {} } = {}) {
    stop();
    const runId = uid();
    let html;
    try {
      html = buildPreview(workspace, { runId, tests });
    } catch (error) {
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.setAttribute('title', 'Code preview');
      iframe.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
      iframe.className = 'wd-preview-frame';
      frame = iframe;
      rejectPending = reject;
      listener = (event) => {
        if (event.source !== iframe.contentWindow || frame !== iframe) return;
        const message = event.data;
        if (!message || message.channel !== CHANNEL || message.runId !== runId) return;
        if (message.type === 'console') {
          onConsole({
            level: ['log', 'info', 'warn', 'error', 'result'].includes(message.level) ? message.level : 'log',
            text: String(message.text ?? '').slice(0, 4000),
          });
        } else if (message.type === 'clear') {
          onClear();
        } else if (message.type === 'done') {
          clearTimeout(timer);
          rejectPending = null;
          const results = Array.isArray(message.results) ? message.results.slice(0, 30).map((result) => ({
            label: String(result?.label ?? '').slice(0, 500),
            passed: result?.passed === true,
            actual: String(result?.actual ?? '').slice(0, 2000),
            expected: String(result?.expected ?? '').slice(0, 2000),
            error: String(result?.error ?? '').slice(0, 2000),
          })) : [];
          resolve({ results });
        }
      };
      window.addEventListener('message', listener);
      timer = setTimeout(() => {
        onConsole({ level: 'error', text: 'The preview did not finish within 8 seconds. Execution was stopped. Check for infinite loops or unfinished asynchronous code.' });
        stop();
      }, 8000);
      iframe.srcdoc = html;
      container.replaceChildren(iframe);
    });
  }

  return { run, stop };
}

export function standaloneHtml(workspace) {
  // Download a single HTML document containing the workspace's HTML, CSS, and classic scripts.
  const byPath = new Map(workspace.files.map((file) => [file.path, file]));
  const entry = byPath.get('index.html') || workspace.files.find((file) => languageOf(file.path) === 'html');
  const doc = new DOMParser().parseFromString(entry?.content || '<!doctype html><html><head></head><body></body></html>', 'text/html');
  for (const link of [...doc.querySelectorAll('link[href]')]) {
    const path = resolvePath(entry?.path || '', link.getAttribute('href'));
    if (path && byPath.has(path) && languageOf(path) === 'css') link.remove();
  }
  for (const script of [...doc.querySelectorAll('script[src]')]) {
    const path = resolvePath(entry?.path || '', script.getAttribute('src'));
    if (path && byPath.has(path)) script.remove();
  }
  for (const file of workspace.files.filter((item) => languageOf(item.path) === 'css')) {
    const style = doc.createElement('style');
    style.textContent = file.content.replace(/<\/style/gi, '<\\/style');
    doc.head.append(style);
  }
  const js = workspace.files.filter((file) => languageOf(file.path) === 'javascript');
  if (js.some((file) => isModule(file.content))) {
    throw new Error('This workspace uses JavaScript modules. Download its individual files to keep the module structure.');
  }
  for (const file of js) {
    const script = doc.createElement('script');
    script.textContent = file.content.replace(/<\/script/gi, '<\\/script');
    doc.body.append(script);
  }
  if (!doc.querySelector('meta[charset]')) {
    const meta = doc.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    doc.head.prepend(meta);
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}
