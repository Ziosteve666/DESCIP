import type { AuthStartup } from './auth/bootstrapPolicy';

declare const __DESCIP_LOCAL_DEMO__: boolean;

/** Compile-time constant: true only for `--mode demo` local builds; false when undefined. */
export const LOCAL_DEMO: boolean = typeof __DESCIP_LOCAL_DEMO__ !== 'undefined' && __DESCIP_LOCAL_DEMO__ === true;

export type AppStartup = AuthStartup | { kind: 'demo' };
