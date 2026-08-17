import { buildDescriptor, isExtensionNode } from './selector-builder';
import { showHoverOutline, hideHoverOutline, showToast, removeOverlay } from './page-overlay';
import { parseNumber } from '../shared/number-parser';
import type { PickerResult } from '../shared/messages';

/**
 * Visual element picker (spec 4.5). Hover highlights a candidate, click selects,
 * Esc cancels, and arrow keys walk to parent/child/sibling. The selection is
 * handed to the dashboard wizard (via the service worker) with a sample preview.
 */

let active = false;
let current: Element | null = null;
let pickerTabId = -1;

function semanticLabel(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria.slice(0, 40);
  const alt = el.getAttribute('alt');
  if (alt) return alt.slice(0, 40);
  const role = el.getAttribute('role');
  if (role) return role;
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text ? `“${text.slice(0, 30)}”` : '';
}

function shortSelector(sel: string): string {
  return sel.length > 48 ? sel.slice(0, 45) + '…' : sel;
}

function updateOutline(el: Element): void {
  const rect = el.getBoundingClientRect();
  const descriptor = buildDescriptor(el);
  showHoverOutline(rect, el.tagName.toLowerCase(), semanticLabel(el), shortSelector(descriptor.cssSelector));
}

function onMouseMove(e: MouseEvent): void {
  const el = e.target as Element | null;
  if (!el || isExtensionNode(el)) return;
  current = el;
  updateOutline(el);
}

function onClick(e: MouseEvent): void {
  e.preventDefault();
  e.stopPropagation();
  const el = current ?? (e.target as Element);
  if (el && !isExtensionNode(el)) select(el);
}

function onKeyDown(e: KeyboardEvent): void {
  if (!active) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    cancel();
    return;
  }
  if (!current) return;
  let next: Element | null = null;
  switch (e.key) {
    case 'ArrowUp':
      next = current.parentElement;
      break;
    case 'ArrowDown':
      next = current.firstElementChild;
      break;
    case 'ArrowLeft':
      next = current.previousElementSibling;
      break;
    case 'ArrowRight':
      next = current.nextElementSibling;
      break;
    default:
      return;
  }
  if (next && !isExtensionNode(next)) {
    e.preventDefault();
    current = next;
    updateOutline(next);
  }
}

function onScroll(): void {
  if (current) updateOutline(current);
}

function select(el: Element): void {
  const descriptor = buildDescriptor(el);
  const text = ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const parsed = parseNumber(text);
  const result: PickerResult = {
    tabId: pickerTabId,
    descriptor,
    sampleText: text.slice(0, 500),
    sampleNumber: parsed.value ?? undefined,
    matchCount: descriptor.originalMatchCount,
  };
  cleanup();
  showToast('Element captured — opening the monitor editor…', 2500);
  chrome.runtime.sendMessage({ type: 'PICKER_RESULT', payload: result }).catch(() => {});
}

function cancel(): void {
  cleanup();
  chrome.runtime.sendMessage({ type: 'PICKER_CANCELLED', tabId: pickerTabId }).catch(() => {});
}

function cleanup(): void {
  active = false;
  current = null;
  document.removeEventListener('mousemove', onMouseMove, true);
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('keydown', onKeyDown, true);
  window.removeEventListener('scroll', onScroll, true);
  hideHoverOutline();
  setTimeout(() => removeOverlay(), 2600);
}

export function startPicker(tabId: number): void {
  if (active) return;
  active = true;
  pickerTabId = tabId;
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);
  showToast('Click an element to monitor. Esc to cancel · Arrow keys to adjust selection.', 6000);
}

export function cancelPicker(): void {
  if (active) cancel();
}

export function isPickerActive(): boolean {
  return active;
}
