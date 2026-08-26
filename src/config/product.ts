/** Product identity and release metadata. Manifests are generated, not hand-edited. */

export const RELEASE_VERSION = '1.2.0';

export const MINIMUM_CHROME_VERSION = '120';

export const PRODUCT = {
  name: '__MSG_extName__',
  shortName: '__MSG_extShortName__',
  /** Chrome caps description at 132 chars. */
  description: '__MSG_extDesc__',
  homepage: 'https://onemillionlines.com',
} as const;

export type BuildTarget = 'chrome' | 'edge';
