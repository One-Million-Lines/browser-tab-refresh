/** Product identity and release metadata. Manifests are generated, not hand-edited. */

export const RELEASE_VERSION = '1.1.1';

export const MINIMUM_CHROME_VERSION = '120';

export const PRODUCT = {
  name: 'AutoRefreshPage – Tab Refresh & Page Monitor',
  shortName: 'AutoRefreshPage',
  /** Chrome caps description at 132 chars. */
  description:
    'Auto refresh tabs, monitor page changes, and get local alerts when text, numbers, prices, or elements change.',
  homepage: 'https://onemillionlines.com',
} as const;

export type BuildTarget = 'chrome' | 'edge';
