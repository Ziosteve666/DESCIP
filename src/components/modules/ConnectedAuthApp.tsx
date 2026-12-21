import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Eye, EyeOff, Globe, KeyRound, Moon, Sun } from 'lucide-react';
import { DescipLogo, RecipeImage } from '../ui/IngredientIllustration';
import { LiquidButton } from '../ui/MotionPrimitives';
import { armRecovery, discardRecovery, type AuthStartup, type PublicAuthConfig } from '../../services/auth/bootstrapPolicy';
import { OwnerMembershipQueueCard } from './OwnerMembershipQueueCard';
import { OwnerCatalogPilotCard } from './OwnerCatalogPilotCard';
import { PrivateDraftStudioCard } from './PrivateDraftStudioCard';
import { ConnectedPlannerShoppingCard } from './ConnectedPlannerShoppingCard';
import { ConnectedWorkspaceFrame } from './ConnectedWorkspaceFrame';
import type { MainNavTab } from '../../types/domain';
import { tDict } from '../../i18n/translations';
import type { AuthScope } from '../../services/auth/sessionController';
import type { BrowserAuthRuntime } from '../../services/auth/browserAuthRuntime';

const ConnectedPantryCard = lazy(() => import('./ConnectedPantryCard'));
const ConnectedCatalogExpansionCard = lazy(() => import('./ConnectedCatalogExpansionCard'));
const ReleasedCatalogCard = lazy(() => import('./ConnectedReleasedCatalogCard'));

type Locale = 'id' | 'en';
const copy = {
  id: {
    welcome: 'Selamat datang di Descip', subtitle: 'Simpan resep, rencanakan hidangan, dan temukan inspirasi dapur.',
    login: 'Masuk', email: 'Alamat email', password: 'Kata sandi', show: 'Lihat kata sandi', hide: 'Sembunyikan kata sandi',
    signOut: 'Keluar', theme: 'Ganti tema', loading: 'Memeriksa sesi…', invalid: 'Tidak bisa masuk. Periksa email dan kata sandi, lalu coba lagi.',
    unavailable: 'Login belum tersedia', unavailableCopy: 'Akses tetap tertutup. Coba lagi nanti.',
    pending: 'Keanggotaan menunggu persetujuan', rejected: 'Keanggotaan belum disetujui', suspended: 'Keanggotaan ditangguhkan',
    studio: 'Studio Resep', pantry: 'Dapur Saya', catalogPilot: 'Pilot Katalog', planner: 'Rencana & Belanja', workspaceSections: 'Bagian ruang kerja',
    recovery: 'Pemulihan akun belum aktif', recoveryCopy: 'Tautan tidak membuka ruang kerja. Kembali untuk masuk dengan akun yang sudah ada.',
    back: 'Kembali ke login', retry: 'Coba lagi',
  },
  en: {
    welcome: 'Welcome to Descip', subtitle: 'Save recipes, plan meals, and find kitchen inspiration.',
    login: 'Sign in', email: 'Email address', password: 'Password', show: 'Show password', hide: 'Hide password',
    signOut: 'Sign out', theme: 'Toggle theme', loading: 'Checking your session…', invalid: 'Could not sign in. Check your email and password, then try again.',
    unavailable: 'Sign-in is unavailable', unavailableCopy: 'Access stays closed. Please try again later.',
    pending: 'Membership is pending approval', rejected: 'Membership was not approved', suspended: 'Membership is suspended',
    studio: 'Recipe Studio', pantry: 'My Kitchen', catalogPilot: 'Catalog Pilot', planner: 'Plan & Shopping', workspaceSections: 'Workspace sections',
    recovery: 'Account recovery is not active', recoveryCopy: 'This link cannot open the workspace. Go back to sign in with an existing account.',
    back: 'Back to sign-in', retry: 'Try again',
  },
} as const;

const getStorage = () => window.sessionStorage;
const replaceLocation = (path: string) => window.history.replaceState(null, '', path);
const navigate = (path: string) => window.location.replace(path);

function StatusCard({ title, details, children }: { title: string; details?: string; children?: ReactNode }) {
  return (
    <div className="p-8 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 shadow-xl space-y-4">
      <h2 className="text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]" role="status">{title}</h2>
      {details && <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{details}</p>}
      {children}
    </div>
  );
}

function RecoveryCard({ lang, beforeDiscard }: { lang: Locale; beforeDiscard?: () => Promise<boolean> }) {
  const t = copy[lang];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  async function exit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if ((beforeDiscard && !await beforeDiscard()) || !discardRecovery(getStorage, navigate)) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <StatusCard title={t.recovery} details={t.recoveryCopy}>
      {failed && <p role="alert" className="text-sm text-[#C65243]">{t.unavailableCopy}</p>}
      <LiquidButton variant="primary" disabled={busy} onClick={() => void exit()} className="w-full">{t.back}</LiquidButton>
    </StatusCard>
  );
}

type ChromeState = {
  lang: Locale; dark: boolean; onToggleLang(): void; onToggleTheme(): void;
};
type AuthChrome = ChromeState & { wrapAuth(content: ReactNode): ReactNode };
type WorkspaceView = 'explore' | 'studio' | 'pantry' | 'headquarter' | 'catalog' | 'planner';

function ApprovedWorkspace({ scope, runtime, lang, dark, onToggleLang, onToggleTheme, busy, signOut }: ChromeState & {
  scope: AuthScope;
  runtime: BrowserAuthRuntime;
  busy: boolean;
  signOut: () => Promise<boolean>;
}) {
  const t = copy[lang];
  const owner = scope.role === 'owner';
  const [active, setActive] = useState<WorkspaceView>(runtime.releasedCatalog ? 'explore' : owner ? 'headquarter' : 'studio');
  const [studioVisited, setStudioVisited] = useState(!runtime.releasedCatalog && !owner);
  const [plannerVisited, setPlannerVisited] = useState(false);
  const navTab: MainNavTab = active === 'explore' ? 'explore' : active === 'pantry' ? 'kitchen' : 'studio';
  const isSubView = active === 'headquarter' || active === 'catalog' || active === 'planner';

  function selectTab(tab: MainNavTab) {
    if (tab === 'explore' && runtime.releasedCatalog) setActive('explore');
    if (tab === 'kitchen') setActive('pantry');
    if (tab === 'studio') { setStudioVisited(true); setActive('studio'); }
  }

  return (
    <ConnectedWorkspaceFrame lang={lang} dark={dark} owner={owner} busy={busy} activeTab={navTab}
      releasedCatalogAvailable={!!runtime.releasedCatalog} isSubViewActive={isSubView} onSelectTab={selectTab}
      onPlanner={() => { setPlannerVisited(true); setActive('planner'); }}
      onOwner={() => { if (owner) setActive('headquarter'); }}
      onSignOut={() => void signOut()} onToggleLang={onToggleLang} onToggleTheme={onToggleTheme}>
      {active === 'pantry' && <Suspense fallback={<p role="status">{t.loading}</p>}>
        <ConnectedPantryCard scope={scope} pantry={runtime.pantry} lang={lang} />
      </Suspense>}
      {owner && <section hidden={active !== 'headquarter'} className="space-y-4">
        <h1 className="font-display text-3xl font-semibold">{tDict(lang).nav.owner}</h1>
        <OwnerMembershipQueueCard scope={scope} queue={runtime.ownerMembership} lang={lang} />
        <LiquidButton type="button" size="sm" variant="secondary" onClick={() => setActive('catalog')}>{t.catalogPilot}</LiquidButton>
      </section>}
      {owner && active === 'catalog' && <section className="space-y-4">
        <OwnerCatalogPilotCard scope={scope} reader={runtime.ownerCatalogPilot} editor={runtime.ownerCatalogTextEditor} lang={lang} />
        {runtime.ownerCatalogExpansion && <Suspense fallback={<p role="status">{t.loading}</p>}>
          <ConnectedCatalogExpansionCard scope={scope} create={runtime.ownerCatalogExpansion} lang={lang} />
        </Suspense>}
      </section>}
      {studioVisited && <div hidden={active !== 'studio'}><PrivateDraftStudioCard scope={scope} studio={runtime.privateDraftStudio} lang={lang} /></div>}
      {active === 'explore' && runtime.releasedCatalog && <Suspense fallback={<p role="status">{t.loading}</p>}>
        <ReleasedCatalogCard scope={scope} create={runtime.releasedCatalog} lang={lang} embedded />
      </Suspense>}
      {plannerVisited && <div hidden={active !== 'planner'}><ConnectedPlannerShoppingCard scope={scope} planner={runtime.plannerShopping} lang={lang} /></div>}
    </ConnectedWorkspaceFrame>
  );
}

function RuntimeCard({ runtime, lang, dark, onToggleLang, onToggleTheme, wrapAuth }: AuthChrome & { runtime: BrowserAuthRuntime }) {
  const t = copy[lang];
  const { controller, adapter } = runtime;
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const inFlight = useRef(false);
  const recoveryArmed = useRef(false);

  useEffect(() => {
    void controller.start();
    return () => controller.stop();
  }, [controller]);

  useEffect(() => {
    if (snapshot.kind === 'recovery' && !recoveryArmed.current) {
      recoveryArmed.current = true;
      armRecovery(getStorage, replaceLocation);
    }
  }, [snapshot.kind]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || controller.getSnapshot().kind !== 'signed-out') return;
    const data = new FormData(event.currentTarget);
    const email = data.get('email');
    const password = data.get('password');
    event.currentTarget.reset();
    if (typeof email !== 'string' || typeof password !== 'string') return;
    inFlight.current = true;
    setBusy(true);
    setInvalid(false);
    setShowPassword(false);
    try {
      await adapter.signInWithPassword({ email, password });
      await controller.refresh();
    } catch {
      setInvalid(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function signOut(): Promise<boolean> {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      await controller.signOut();
      return controller.getSnapshot().kind === 'signed-out';
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (recoveryArmed.current || snapshot.kind === 'recovery') {
    return wrapAuth(<RecoveryCard lang={lang} beforeDiscard={signOut} />);
  }
  if (snapshot.kind === 'checking') return wrapAuth(<StatusCard title={t.loading} />);
  if (snapshot.kind === 'approved') {
    return <ApprovedWorkspace key={snapshot.scope.uid + ':' + snapshot.scope.epoch}
      scope={snapshot.scope} runtime={runtime} lang={lang} dark={dark} onToggleLang={onToggleLang} onToggleTheme={onToggleTheme} busy={busy} signOut={signOut} />;
  }
  if (snapshot.kind === 'blocked') {
    return wrapAuth(
      <StatusCard title={t[snapshot.status]}>
        <LiquidButton variant="primary" disabled={busy} onClick={() => void signOut()} className="w-full">{t.signOut}</LiquidButton>
      </StatusCard>
    );
  }
  if (snapshot.kind === 'unavailable') {
    return wrapAuth(
      <StatusCard title={t.unavailable} details={t.unavailableCopy}>
        <LiquidButton variant="secondary" disabled={busy}
          onClick={() => { if (snapshot.reason === 'sign-out') void signOut(); else if (snapshot.reason === 'transport') void controller.start(); else void controller.refresh(); }}>
          {t.retry}
        </LiquidButton>
      </StatusCard>
    );
  }

  const label = 'block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]';
  const input = 'w-full px-3.5 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-sm';
  return wrapAuth(
    <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 shadow-xl space-y-6">
      <h2 className="font-display text-2xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">{t.login}</h2>
      <form onSubmit={event => void submit(event)} className="space-y-4">
        <label className="space-y-2 block"><span className={label}>{t.email}</span>
          <input name="email" type="email" autoComplete="username" disabled={busy} required className={input} />
        </label>
        <label className="space-y-2 block"><span className={label}>{t.password}</span>
          <span className="flex relative">
            <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" disabled={busy} required className={input + ' pr-12'} />
            <button type="button" disabled={busy} onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? t.hide : t.show}
              className="absolute inset-y-0 right-0 px-3 text-[#586B5E] dark:text-[#A1B3A6]">
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </span>
        </label>
        {invalid && <p role="alert" className="text-sm text-[#C65243] flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{t.invalid}</p>}
        <LiquidButton type="submit" variant="primary" size="lg" disabled={busy} className="w-full"><KeyRound className="w-4 h-4" />{t.login}</LiquidButton>
      </form>
    </div>
  );
}

function ConnectedCard({ config, ...chrome }: AuthChrome & { config: PublicAuthConfig }) {
  const [runtime, setRuntime] = useState<BrowserAuthRuntime | null>(null);
  const [failed, setFailed] = useState(false);
  const t = copy[chrome.lang];

  useEffect(() => {
    let active = true;
    void import('../../services/auth/browserAuthRuntime').then(module => {
      if (active) setRuntime(module.createBrowserAuthRuntime(config));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [config]);

  if (failed) return chrome.wrapAuth(<StatusCard title={t.unavailable} details={t.unavailableCopy} />);
  return runtime ? <RuntimeCard runtime={runtime} {...chrome} /> : chrome.wrapAuth(<StatusCard title={t.loading} />);
}

export default function ConnectedAuthApp({ startup }: { startup: AuthStartup }) {
  const [lang, setLang] = useState<Locale>('id');
  const [dark, setDark] = useState(false);
  const t = copy[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle('dark', dark);
  }, [lang, dark]);

  const onToggleLang = () => setLang(v => v === 'id' ? 'en' : 'id');
  const onToggleTheme = () => setDark(v => !v);
  const control = 'min-h-[40px] px-3 rounded-xl border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 flex items-center justify-center gap-2';
  const wrapAuth = (content: ReactNode) => (
    <main className="min-h-screen bg-[#FAF8F2] dark:bg-[#111914] text-[#304B3B] dark:text-[#EDF2EC] flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5"><DescipLogo size={40} /><span className="font-display text-xl font-semibold">Descip</span></div>
        <div className="flex items-center gap-2">
          <button type="button" className={control} onClick={onToggleLang}><Globe className="w-3.5 h-3.5" />{lang.toUpperCase()}</button>
          <button type="button" className={control} aria-label={t.theme} onClick={onToggleTheme}>
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>
      <div className="max-w-6xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-6 relative rounded-3xl overflow-hidden min-h-[340px] lg:min-h-[min(580px,calc(100vh-220px))] border border-[#304B3B]/10 shadow-xl">
          <RecipeImage src="/src/assets/images/hero_garden_kitchen_1796958127204.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#16221B]/90 via-[#16221B]/35 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-7 sm:p-9 text-[#FAF8F2] space-y-3">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight">{t.welcome}</h1>
            <p className="text-sm text-[#FAF8F2]/85 max-w-md leading-relaxed">{t.subtitle}</p>
          </div>
        </section>
        <section className="lg:col-span-6 flex flex-col justify-center gap-6">
          {content}
        </section>
      </div>
      <footer className="max-w-6xl w-full mx-auto" />
    </main>
  );
  if (startup.kind === 'connected') {
    return <ConnectedCard config={startup.config} lang={lang} dark={dark}
      onToggleLang={onToggleLang} onToggleTheme={onToggleTheme} wrapAuth={wrapAuth} />;
  }
  return wrapAuth(startup.kind === 'recovery' ? <RecoveryCard lang={lang} />
    : <StatusCard title={t.unavailable} details={t.unavailableCopy} />);
}
