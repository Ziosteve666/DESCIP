import { createContext, useContext } from 'react';

/**
 * QA07: state of the released catalogue load, so pages can tell loading, error and an honest empty result apart.
 * 'ready' also covers builds without a server catalogue (demo), where recipes come from local seeds.
 */
export type CatalogStatus = 'loading' | 'ready' | 'error';
export type CatalogStatusValue = Readonly<{ status: CatalogStatus; retry: () => void }>;
export const CatalogStatusContext = createContext<CatalogStatusValue>({ status: 'ready', retry: () => undefined });
export const useCatalogStatus = () => useContext(CatalogStatusContext);
