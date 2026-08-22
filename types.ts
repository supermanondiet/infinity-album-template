export interface Memory {
  id: string;
  /** Derived from position in the album, not stored. See content.ts. */
  index: string; // e.g., "001"
  title: string;
  subtitle: string; // the caption written under the photograph
  date: string;
  location: string;
  description: string;
  primaryImageUrl: string;
  /** What is actually in the photograph, for screen readers. */
  alt: string;
  galleryUrls: string[];
  /** Parallel to galleryUrls. */
  galleryAlts: string[];
  tags: string[];
  /** A YouTube or Vimeo embed URL, rebuilt from an id. Empty when there is none. */
  videoUrl: string;
}

/**
 * Every word on the site that is not a caption.
 *
 * The album is sold as a template and set up by its owner, so none of this can
 * stay in the components. What is deliberately *not* here: anything derivable
 * from the photographs themselves. The year range and the count used to be
 * typed into four places — including the meta description — and went stale the
 * first time anyone added a photograph.
 */
export interface SiteCopy {
  siteName: string;
  /** The wordmark on the splash. Shorter than siteName; it is set letter by letter. */
  shortName: string;
  tagline: string;
  metaDescription: string;
  /**
   * Where this album lives, e.g. https://vance-album.com — no trailing slash.
   *
   * Set once at handover. It is the only value here that cannot be derived, and
   * the only one a visitor never reads: it exists so the build can turn the
   * sharing picture into an absolute URL, which is the difference between a link
   * in a group chat having a picture and not.
   */
  siteUrl: string;
  ogImage: string;
  themeColor: string;
  /** The line offered to a visitor who has not worked out that the wall drags. */
  hint: string;
  views: {
    album: string;
    chronological: string;
  };
  nav: {
    orderAria: string;
    jumpAria: string;
  };
  card: {
    idLabel: string;
    missingLabel: string;
  };
  record: {
    plateLabel: string;
    detailFragmentLabel: string;
    artifactLabel: string;
    quote: string;
    epochLabel: string;
    epochFallback: string;
    cataloguedLabel: string;
    refLabel: string;
    refPrefix: string;
    endLabel: string;
    closeLabel: string;
    closeLabelLong: string;
    closeAria: string;
  };
  /** The year band for photographs whose date could not be read. */
  undatedLabel: string;
}
