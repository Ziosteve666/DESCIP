import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, Globe, LogOut, Moon, Shield, Sun, User } from 'lucide-react';
import { tDict } from '../../i18n/translations';
import type { MainNavTab } from '../../types/domain';
import { DescipLogo } from '../ui/IngredientIllustration';
import { LiquidNavbar } from '../ui/LiquidNavbar';

interface FrameProps {
  lang: 'id' | 'en';
  dark: boolean;
  activeTab: MainNavTab;
  isSubViewActive: boolean;
  releasedCatalogAvailable: boolean;
  owner: boolean;
  busy: boolean;
  onSelectTab(tab: MainNavTab): void;
  onPlanner(): void;
  onOwner(): void;
  onSignOut(): void;
  onToggleLang(): void;
  onToggleTheme(): void;
  children: ReactNode;
}

/** The original three-zone Garden Kitchen chrome, without demo state or legacy I/O.
 * A verified connected workspace owns every supplied action and child. */
export function ConnectedWorkspaceFrame({
  lang,dark,activeTab,isSubViewActive,releasedCatalogAvailable,owner,busy,onSelectTab,
  onPlanner,onOwner,onSignOut,onToggleLang,onToggleTheme,children,
}: FrameProps) {
  const t=tDict(lang);
  const l=lang==='id' ? { account:'Akun', menu:'Menu akun', unavailable:'Belum tersedia', theme:'Ganti tema', language:'Ganti bahasa' }
    : { account:'Account', menu:'Account menu', unavailable:'Not available yet', theme:'Toggle theme', language:'Change language' };
  const [menuOpen,setMenuOpen]=useState(false);
  const menu=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const labels={home:t.nav.home,explore:t.nav.explore,kitchen:t.nav.kitchen,studio:t.nav.studio,community:t.nav.community};
  // An unavailable destination retains its original place and icon, not a fake page.
  const disabled={home:l.unavailable,community:l.unavailable,...(!releasedCatalogAvailable ? {explore:l.unavailable} : {})};
  const nav={activeTab,isSubViewActive,labels,disabledTabs:disabled,onSelectTab};
  const menuRow='w-full px-3 py-2 rounded-2xl text-xs font-medium flex items-center gap-2.5 hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-left';

  useEffect(()=>{
    if (!menuOpen) return;
    const outside=(e:MouseEvent)=>{ if (!menu.current?.contains(e.target as Node)) setMenuOpen(false); };
    const escape=(e:KeyboardEvent)=>{ if(e.key==='Escape'){setMenuOpen(false);trigger.current?.focus();} };
    document.addEventListener('mousedown',outside);
    window.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('mousedown',outside);window.removeEventListener('keydown',escape);};
  },[menuOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] dark:bg-[#111914] text-[#1E2E24] dark:text-[#EDF2EC]">
      <header className="sticky top-0 z-30 border-b border-[#304B3B]/10 dark:border-[#DDE7D5]/10 bg-[#FAF8F2]/88 dark:bg-[#111914]/88 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button type="button" onClick={()=>onSelectTab(releasedCatalogAvailable ? 'explore' : 'studio')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left">
            <DescipLogo size={36} />
            <span className="font-display text-xl font-semibold tracking-tight text-[#304B3B] dark:text-[#EDF2EC]">Descip</span>
          </button>
          <nav className="hidden lg:block"><LiquidNavbar {...nav} variant="desktop" /></nav>
          <div className="relative shrink-0" ref={menu}>
            <button ref={trigger} type="button" aria-label={l.menu} aria-expanded={menuOpen}
              onClick={()=>setMenuOpen(v=>!v)}
              className="flex items-center gap-2 p-1 pr-2.5 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 hover:border-[#73967B] transition-colors whitespace-nowrap shrink-0">
              <span className="w-8 h-8 rounded-2xl flex items-center justify-center bg-[#304B3B] text-[#FAF8F2]"><User className="w-4 h-4" /></span>
              <span className="hidden sm:inline text-xs font-semibold max-w-[110px] truncate">{l.account}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#586B5E]" />
            </button>
            {menuOpen && <div className="absolute right-0 mt-2 w-60 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/15 shadow-2xl p-2 space-y-1 z-50">
              <button type="button" aria-disabled="true" title={l.unavailable} className={menuRow}>
                <User className="w-4 h-4 text-[#73967B]" />{t.nav.profile}
              </button>
              <button type="button" className={menuRow} onClick={()=>{setMenuOpen(false);onPlanner();}}>
                <CalendarDays className="w-4 h-4 text-[#73967B]" />{t.nav.planner}
              </button>
              {owner && <button type="button" onClick={()=>{setMenuOpen(false);onOwner();}}
                className="w-full px-3 py-2 rounded-2xl text-xs font-semibold flex items-center gap-2.5 bg-[#DDE7D5]/60 dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] text-left">
                <Shield className="w-4 h-4" />{t.nav.owner}
              </button>}
              <div className="pt-1 border-t border-[#304B3B]/10 flex items-center gap-1 px-1">
                <button type="button" aria-label={l.language} onClick={onToggleLang}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold hover:bg-[#FAF8F2] dark:hover:bg-[#111914] flex items-center justify-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-[#73967B]" />{lang.toUpperCase()}
                </button>
                <button type="button" aria-label={l.theme} onClick={onToggleTheme}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold hover:bg-[#FAF8F2] dark:hover:bg-[#111914] flex items-center justify-center gap-1">
                  {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button type="button" disabled={busy} onClick={()=>{setMenuOpen(false);onSignOut();}}
                className="w-full px-3 py-2 rounded-2xl text-xs font-semibold text-[#C65243] hover:bg-[#C65243]/10 flex items-center gap-2.5 text-left">
                <LogOut className="w-4 h-4" />{t.common.logout}
              </button>
            </div>}
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 lg:pb-10">{children}</main>
      <nav className="lg:hidden fixed bottom-3 left-3 right-3 z-40"><LiquidNavbar {...nav} variant="mobile" /></nav>
    </div>
  );
}
