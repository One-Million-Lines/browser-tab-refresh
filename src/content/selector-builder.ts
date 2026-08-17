import type { ElementDescriptor } from '../shared/models';
import { OVERLAY_HOST_ID, PICKER_HOST_ID } from '../shared/constants';

/**
 * Builds a robust ElementDescriptor for a selected element (spec 4.5). Prefers
 * stable ids and attributes over brittle nth-child chains, records fallbacks and
 * fingerprints for later recovery, and never references the extension overlay.
 */

const STABLE_ATTRS = [
  'data-testid',
  'data-test',
  'data-qa',
  'data-cy',
  'aria-label',
  'name',
  'role',
  'itemprop',
  'title',
];

function isMachineGeneratedId(id: string): boolean {
  if (!id) return true;
  if (id.length > 40) return true;
  if (/[:\\/]/.test(id)) return true; // e.g. React ":r1:"
  if (/\d{4,}/.test(id)) return true; // long digit runs
  if (/^[0-9a-f]{8,}$/i.test(id)) return true; // hashes
  if (/(ember|svelte|css|sc|jsx)-?\d+/i.test(id)) return true;
  return false;
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c);
}

function isExtensionNode(el: Element): boolean {
  return !!el.closest(`#${OVERLAY_HOST_ID}, #${PICKER_HOST_ID}`);
}

function matchCount(selector: string): number {
  try {
    return document.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
}

function meaningfulClasses(el: Element): string[] {
  return Array.from(el.classList).filter(
    (c) => c.length > 1 && c.length < 40 && !/\d{3,}/.test(c),
  );
}

function tagOf(el: Element): string {
  return el.tagName.toLowerCase();
}

function nthOfTypeIndex(el: Element): number {
  let i = 1;
  let sib = el.previousElementSibling;
  while (sib) {
    if (sib.tagName === el.tagName) i++;
    sib = sib.previousElementSibling;
  }
  return i;
}

function selectorForStableAttr(el: Element): string | null {
  const tag = tagOf(el);
  for (const attr of STABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (val && val.length < 80) {
      const sel = `${tag}[${attr}="${cssEscape(val)}"]`;
      if (matchCount(sel) === 1) return sel;
    }
  }
  // Meaningful class combination.
  const classes = meaningfulClasses(el).slice(0, 3);
  if (classes.length) {
    const sel = tag + classes.map((c) => `.${cssEscape(c)}`).join('');
    if (matchCount(sel) === 1) return sel;
  }
  return null;
}

/** Short ancestor-anchored path with nth-of-type only where required. */
function ancestorPath(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  let depth = 0;
  while (node && node.nodeType === 1 && depth < 5) {
    if (node.id && !isMachineGeneratedId(node.id)) {
      parts.unshift(`#${cssEscape(node.id)}`);
      break;
    }
    let part = tagOf(node);
    const attrSel = firstStableAttr(node);
    if (attrSel) {
      part += attrSel;
    } else {
      const idx = nthOfTypeIndex(node);
      const sameType = node.parentElement
        ? Array.from(node.parentElement.children).filter((c) => c.tagName === node!.tagName).length
        : 1;
      if (sameType > 1) part += `:nth-of-type(${idx})`;
    }
    parts.unshift(part);
    node = node.parentElement;
    depth++;
    if (node && matchCount(parts.join(' > ')) === 1) break;
  }
  return parts.join(' > ');
}

function firstStableAttr(el: Element): string | null {
  for (const attr of STABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (val && val.length < 80) return `[${attr}="${cssEscape(val)}"]`;
  }
  return null;
}

function textFingerprint(el: Element): string {
  const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return t.slice(0, 80);
}

function ancestorFingerprint(el: Element): string {
  const parts: string[] = [];
  let node = el.parentElement;
  let depth = 0;
  while (node && depth < 3) {
    parts.push(tagOf(node) + (node.id && !isMachineGeneratedId(node.id) ? `#${node.id}` : ''));
    node = node.parentElement;
    depth++;
  }
  return parts.join('>');
}

export function buildDescriptor(el: Element): ElementDescriptor {
  const tagName = tagOf(el);
  const stableAttributes: Record<string, string> = {};
  for (const attr of STABLE_ATTRS) {
    const v = el.getAttribute(attr);
    if (v) stableAttributes[attr] = v;
  }

  const candidates: string[] = [];

  // 1. Stable id.
  let primary: string | null = null;
  if (el.id && !isMachineGeneratedId(el.id) && matchCount(`#${cssEscape(el.id)}`) === 1) {
    primary = `#${cssEscape(el.id)}`;
  }
  // 2. Stable attribute / class selector.
  const attrSel = selectorForStableAttr(el);
  if (attrSel) candidates.push(attrSel);
  // 3. Ancestor path.
  const pathSel = ancestorPath(el);
  if (pathSel) candidates.push(pathSel);

  if (!primary) {
    primary = candidates.find((c) => matchCount(c) === 1) ?? pathSel ?? tagName;
  }

  const fallbackSelectors = Array.from(
    new Set(candidates.filter((c) => c !== primary)),
  ).slice(0, 3);

  return {
    cssSelector: primary,
    fallbackSelectors,
    tagName,
    stableId: el.id && !isMachineGeneratedId(el.id) ? el.id : undefined,
    stableAttributes,
    textFingerprint: textFingerprint(el),
    ancestorFingerprint: ancestorFingerprint(el),
    originalMatchCount: matchCount(primary),
    frame: 'top',
  };
}

export { isExtensionNode, cssEscape };
