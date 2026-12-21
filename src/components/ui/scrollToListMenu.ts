/**
 * Page change in a paginated list: jump (no animation) so the list's own top menu sits right under
 * the sticky app header. The header itself is scrolled past, never brought back into view.
 */
export function scrollToListMenu(menu: HTMLElement | null): void {
  if (!menu || typeof window === 'undefined') return;
  const header = document.querySelector<HTMLElement>('header.sticky');
  const headerH = header ? header.getBoundingClientRect().height : 0;
  const top = menu.getBoundingClientRect().top + window.scrollY - headerH - 8;
  window.scrollTo({ top: Math.max(0, top), left: 0, behavior: 'instant' as ScrollBehavior });
}
