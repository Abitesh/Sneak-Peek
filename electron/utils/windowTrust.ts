import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WebContents } from 'electron';

export function isTrustedAppUrl(value: string, root: string, development: boolean): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === 'file:') return !url.host && path.resolve(fileURLToPath(url)) === path.join(root, 'dist', 'index.html');
    return development && url.origin === 'http://localhost:5180' && url.pathname === '/';
  } catch { return false; }
}

/** Privileged preload windows must never navigate into untrusted content. */
export function protectAppWindow(contents: WebContents, root: string, development: boolean): void {
  // Public page-capture windows do not carry the app's renderer identity.
  let appOwned = false;
  contents.on('did-start-navigation', (_event, url) => {
    if (isTrustedAppUrl(url, root, development)) appOwned = true;
  });
  const privileged = () => appOwned || isTrustedAppUrl(contents.getURL(), root, development);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (privileged() && !isTrustedAppUrl(url, root, development)) event.preventDefault();
  });
  contents.on('will-redirect', (event, url) => {
    if (privileged() && !isTrustedAppUrl(url, root, development)) event.preventDefault();
  });
  contents.on('will-attach-webview', event => event.preventDefault());
}
