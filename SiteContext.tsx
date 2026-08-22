import React, { createContext, useContext } from 'react';
import { SiteCopy } from './types';
import { DEFAULT_SITE } from './siteDefaults';

/**
 * Site copy, by context rather than by prop.
 *
 * PhotoCard is the reason. It is mounted a hundred-odd times, recycled between
 * cells rather than remounted, and re-renders on every frame of a drag — threading
 * two label strings down through the cell list to reach it would put them in the
 * dependency array of the hottest path in the app. The copy is fetched once and
 * never changes afterwards, so as a context value it is stable and costs nothing
 * after the first paint.
 */
const SiteContext = createContext<SiteCopy>(DEFAULT_SITE);

export const SiteProvider = SiteContext.Provider;

export const useSite = (): SiteCopy => useContext(SiteContext);
