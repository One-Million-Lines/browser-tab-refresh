import { OVERLAY_HOST_ID } from '../shared/constants';

/**
 * In-page overlay UI (spec 6.13 security): rendered inside a shadow root with
 * isolated styles and a bounded high z-index. All text is inserted as text nodes
 * — never as page-provided HTML — and the page is never permanently modified.
 */

interface Overlay {
  root: ShadowRoot;
  outline: HTMLDivElement;
  tooltip: HTMLDivElement;
  toasts: HTMLDivElement;
}

let overlay: Overlay | null = null;

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const STYLES = `
:host { all: initial; }
.arp-outline {
  position: fixed; z-index: 2147483646; pointer-events: none;
  border: 2px solid #2563eb; border-radius: 4px;
  box-shadow: 0 0 0 2px rgba(37,99,235,.35), 0 0 0 9999px rgba(0,0,0,.04);
  transition: all .05s ease-out; display: none;
}
.arp-tooltip {
  position: fixed; z-index: 2147483647; pointer-events: none; display: none;
  max-width: 320px; background: #111827; color: #fff;
  font: 12px/1.4 -apple-system, system-ui, sans-serif;
  padding: 6px 8px; border-radius: 6px; box-shadow: 0 2px 12px rgba(0,0,0,.35);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.arp-tooltip b { color: #93c5fd; }
.arp-toasts {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  display: flex; flex-direction: column; gap: 8px; pointer-events: none;
}
.arp-toast {
  background: #111827; color: #fff; font: 13px/1.4 -apple-system, system-ui, sans-serif;
  padding: 10px 14px; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.35);
  max-width: 320px; pointer-events: auto; border-left: 3px solid #2563eb;
}
.arp-flash {
  position: fixed; z-index: 2147483646; pointer-events: none;
  border: 3px solid #f59e0b; border-radius: 6px;
  box-shadow: 0 0 0 3px rgba(245,158,11,.4);
}
@keyframes arp-pulse { 0%,100% { opacity: 1 } 50% { opacity: .3 } }
`;

function ensureOverlay(): Overlay {
  if (overlay && document.getElementById(OVERLAY_HOST_ID)) return overlay;
  const host = document.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.setAttribute('aria-hidden', 'true');
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLES;
  const outline = document.createElement('div');
  outline.className = 'arp-outline';
  const tooltip = document.createElement('div');
  tooltip.className = 'arp-tooltip';
  const toasts = document.createElement('div');
  toasts.className = 'arp-toasts';
  root.append(style, outline, tooltip, toasts);
  (document.documentElement || document.body).appendChild(host);
  overlay = { root, outline, tooltip, toasts };
  return overlay;
}

export function showHoverOutline(rect: DOMRect, tag: string, label: string, selector: string): void {
  const o = ensureOverlay();
  Object.assign(o.outline.style, {
    display: 'block',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  // Tooltip: text nodes only.
  o.tooltip.textContent = '';
  const strong = document.createElement('b');
  strong.textContent = `<${tag}>`;
  o.tooltip.append(strong, document.createTextNode(` ${label} · ${selector}`));
  o.tooltip.style.display = 'block';
  const tx = Math.min(rect.left, window.innerWidth - 330);
  const ty = rect.top > 30 ? rect.top - 28 : rect.bottom + 6;
  o.tooltip.style.left = `${Math.max(4, tx)}px`;
  o.tooltip.style.top = `${ty}px`;
}

export function hideHoverOutline(): void {
  if (!overlay) return;
  overlay.outline.style.display = 'none';
  overlay.tooltip.style.display = 'none';
}

export function showToast(message: string, ms = 4000): void {
  const o = ensureOverlay();
  const toast = document.createElement('div');
  toast.className = 'arp-toast';
  toast.textContent = message; // text node only
  o.toasts.appendChild(toast);
  setTimeout(() => toast.remove(), ms);
}

/** Brief highlight + scroll to a matched element. Never persists. */
export function flashElement(el: Element): void {
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
  const o = ensureOverlay();
  const flash = document.createElement('div');
  flash.className = 'arp-flash';
  const rect = el.getBoundingClientRect();
  Object.assign(flash.style, {
    left: `${rect.left - 3}px`,
    top: `${rect.top - 3}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    animation: reducedMotion() ? 'none' : 'arp-pulse 0.6s ease-in-out 3',
  });
  o.root.appendChild(flash);
  setTimeout(() => flash.remove(), reducedMotion() ? 1200 : 2000);
}

export function removeOverlay(): void {
  const host = document.getElementById(OVERLAY_HOST_ID);
  if (host) host.remove();
  overlay = null;
}
