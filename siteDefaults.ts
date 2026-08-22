import { SiteCopy } from './types';

/**
 * What the site says when site.json has not been read yet, or cannot be.
 *
 * Kept in TypeScript rather than fetched so the first paint has words in it, and
 * so a client who deletes a field in the CMS gets the original label back rather
 * than a gap. The shipped public/content/site.json is a copy of this.
 */
export const DEFAULT_SITE: SiteCopy = {
  siteName: 'The Album',
  shortName: 'The Album',
  tagline: 'Family Photographs',
  metaDescription: 'A family album. An endless wall you can wander, or a timeline you can read year by year.',
  siteUrl: '',
  ogImage: '',
  themeColor: '#F9F6F1',
  hint: 'Drag to wander',
  views: {
    album: 'Album',
    chronological: 'By year',
  },
  nav: {
    orderAria: 'Order the album',
    jumpAria: 'Jump to a year',
  },
  card: {
    idLabel: 'ID:',
    missingLabel: 'Plate Missing',
  },
  record: {
    plateLabel: 'PLATE NO.',
    detailFragmentLabel: 'Detail Fragment',
    artifactLabel: 'Artifact',
    quote: 'Preservation is a defiance of gravity. Within these archives, the whispers of the past find weight once more.',
    epochLabel: 'Lineage Epoch',
    epochFallback: 'Historical Era',
    cataloguedLabel: 'Catalogued',
    refLabel: 'Ref Index',
    refPrefix: 'ARC-',
    endLabel: 'The Thread Ends',
    closeLabel: 'Return to Archive',
    closeLabelLong: 'Return to Eternal Archive',
    closeAria: 'Close this record and return to the archive',
  },
  undatedLabel: 'Undated',
};
