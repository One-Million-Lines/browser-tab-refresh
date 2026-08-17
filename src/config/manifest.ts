import { MINIMUM_CHROME_VERSION, PRODUCT, RELEASE_VERSION, type BuildTarget } from './product';

/**
 * Generates the Manifest V3 document. Host access is requested at runtime via
 * optional_host_permissions — never declared as required host_permissions — so
 * a refresh-only job needs no page access (spec 3.3, 6.4).
 */

export interface ManifestReport {
  target: BuildTarget;
  version: string;
  permissions: string[];
  optionalHostPermissions: string[];
}

const ICONS = {
  '16': 'icons/icon-16.png',
  '32': 'icons/icon-32.png',
  '48': 'icons/icon-48.png',
  '128': 'icons/icon-128.png',
};

/** Minimum permissions that map 1:1 to implemented functionality. */
const PERMISSIONS = [
  'activeTab',
  'alarms',
  'contextMenus',
  'notifications',
  'offscreen',
  'scripting',
  'storage',
  'tabs',
  'webNavigation',
];

export function buildManifest(_target: BuildTarget = 'chrome'): Record<string, unknown> {
  const manifest: Record<string, unknown> = {
    manifest_version: 3,
    minimum_chrome_version: MINIMUM_CHROME_VERSION,
    name: PRODUCT.name,
    short_name: PRODUCT.shortName,
    version: RELEASE_VERSION,
    description: trimDescription(PRODUCT.description, 132),
    homepage_url: PRODUCT.homepage,
    icons: ICONS,
    permissions: PERMISSIONS,
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    background: {
      service_worker: 'service-worker.js',
    },
    action: {
      default_popup: 'popup/index.html',
      default_title: 'AutoRefreshPage — auto refresh & monitor',
      default_icon: ICONS,
    },
    options_page: 'dashboard/index.html',
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
    web_accessible_resources: [
      {
        resources: ['sounds/*.wav'],
        matches: ['<all_urls>'],
      },
    ],
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+R' },
        description: 'Open AutoRefreshPage',
      },
      'toggle-current': {
        description: 'Start / pause auto refresh for the current tab',
      },
      'stop-current': {
        description: 'Stop auto refresh for the current tab',
      },
      'refresh-now': {
        description: 'Refresh the current tab now',
      },
      'pick-element': {
        description: 'Select an element to monitor',
      },
    },
  };

  return manifest;
}

export function manifestReport(target: BuildTarget = 'chrome'): ManifestReport {
  const m = buildManifest(target) as any;
  return {
    target,
    version: RELEASE_VERSION,
    permissions: m.permissions,
    optionalHostPermissions: m.optional_host_permissions,
  };
}

/** Chrome caps the manifest description at 132 chars; trim on a word boundary. */
function trimDescription(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max - 24 ? cut.slice(0, lastSpace) : cut).replace(/[\s—–-]+$/, '') + '…';
}
