/** Product identity and release metadata. Manifests are generated, not hand-edited. */

export const RELEASE_VERSION = '1.2.2';

// `chrome.offscreen`, the newest required API, shipped in Chrome 109. Keeping
// this aligned with the actual API floor lets older Linux test runners install
// the extension instead of rejecting the package before it can be exercised.
export const MINIMUM_CHROME_VERSION = '109';

export const PRODUCT = {
  name: '__MSG_extName__',
  shortName: '__MSG_extShortName__',
  /** Chrome caps description at 132 chars. */
  description: '__MSG_extDesc__',
  homepage: 'https://onemillionlines.com',
} as const;

export type BuildTarget = 'chrome' | 'edge';
