import { type RefObject, useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Menu, Moon, Sun, X } from 'lucide-react';
import { site } from '../../config/site.mjs';
import type { SiteCopy } from '../i18n';
import type { ReleaseMetadata } from '../lib/release';
import { SCENE_COUNT } from '../lib/scenes';
import { PrimaryAction } from './PrimaryAction';

export type Theme = 'light' | 'dark';
export type BandTheme = 'dark' | 'light';

export interface ExternalLink {
  readonly label: string;
  readonly href: string;
}

export function getProjectLinks(t: SiteCopy): readonly ExternalLink[] {
  return [
    { label: 'GitHub', href: site.githubRepoUrl },
    { label: t.footerMirrorChyan, href: t.footerMirrorChyanUrl },
    { label: t.footerReleases, href: site.githubReleasesUrl },
    { label: t.footerIssues, href: site.githubIssuesUrl },
    { label: t.footerLicense, href: site.licenseUrl },
  ];
}

export const ECOSYSTEM_LINKS: readonly ExternalLink[] = [
  { label: 'arsvine.com', href: site.realmOrigin },
  { label: 'ripple.arsvine.com', href: site.rippleOrigin },
  { label: 'cdn.arsvine.com', href: site.cdnOrigin },
];

export function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia('(pointer: fine)');
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointer.matches || reducedQuery.matches) return;

    const node = cursorRef.current;
    if (!node) return;

    let x = -100;
    let y = -100;
    let tx = -100;
    let ty = -100;
    let rafId = 0;

    const tick = () => {
      rafId = 0;
      x += (tx - x) * 0.2;
      y += (ty - y) * 0.2;
      const moving = Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1;
      if (!moving) {
        x = tx;
        y = ty;
      }
      node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (moving) rafId = requestAnimationFrame(tick);
    };

    const hide = () => {
      cancelAnimationFrame(rafId);
      rafId = 0;
      x = -100;
      y = -100;
      tx = -100;
      ty = -100;
      node.classList.remove('is-visible', 'is-active');
      node.style.transform = 'translate3d(-100px, -100px, 0)';
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return;
      if (reducedQuery.matches) {
        hide();
        return;
      }
      const target = ev.target;
      if (!(target instanceof Element)) {
        hide();
        return;
      }
      tx = ev.clientX;
      ty = ev.clientY;
      node.classList.add('is-visible');
      node.classList.toggle('is-active', Boolean(target.closest('a, button')));
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const onLeave = (ev: PointerEvent) => {
      if (!ev.relatedTarget) hide();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerout', onLeave);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerout', onLeave);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  return (
    <div ref={cursorRef} className="custom-cursor" aria-hidden="true">
      <span />
    </div>
  );
}

interface FloatingHeaderProps {
  headerTheme: BandTheme;
  menuOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  theme: Theme;
  isWindows: boolean;
  release: ReleaseMetadata;
  t: SiteCopy;
  onNavigateHome: () => void;
  onToggleMenu: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

export function FloatingHeader({
  headerTheme,
  menuOpen,
  menuButtonRef,
  theme,
  isWindows,
  release,
  t,
  onNavigateHome,
  onToggleMenu,
  onToggleLocale,
  onToggleTheme,
}: FloatingHeaderProps) {
  return (
    <header className="floating-header" data-header-theme={headerTheme}>
      <div className="header-group">
        <a
          href="#hero"
          className="brand-logo magnetic"
          aria-label="MaaSilverPalace Home"
          onClick={(ev) => {
            ev.preventDefault();
            onNavigateHome();
          }}
        >
          <img src="/brand/logo-512.png" alt="MaaSilverPalace" />
        </a>
        <button
          ref={menuButtonRef}
          type="button"
          className="pill"
          onClick={onToggleMenu}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
        >
          {menuOpen ? <X size={14} /> : <Menu size={14} />}
          <span>{menuOpen ? t.closeLabel : t.menuLabel}</span>
        </button>
      </div>

      <div className="header-group">
        <button
          type="button"
          className="pill"
          onClick={onToggleLocale}
          aria-label={`Switch language to ${t.switchLocale}`}
        >
          {t.switchLocale}
        </button>
        <button
          type="button"
          className="pill pill-circle"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
          title={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <PrimaryAction variant="header" isWindows={isWindows} release={release} t={t} />
      </div>
    </header>
  );
}

interface ScrollRailProps {
  activeScene: number;
  headerTheme: BandTheme;
  hidden: boolean;
  menuLinks: SiteCopy['menuLinks'];
  onSelect: (index: number) => void;
}

export function ScrollRail({
  activeScene,
  headerTheme,
  hidden,
  menuLinks,
  onSelect,
}: ScrollRailProps) {
  return (
    <aside
      className={`scroll-rail ${hidden ? 'is-hidden' : ''}`}
      data-header-theme={headerTheme}
      aria-label="Section navigation"
      inert={hidden}
    >
      {menuLinks.map((item, idx) => (
        <button
          key={item.id}
          type="button"
          className={`rail-dot ${activeScene === idx ? 'is-active' : ''}`}
          aria-label={item.label}
          aria-current={activeScene === idx ? 'true' : undefined}
          title={item.label}
          onClick={() => onSelect(idx)}
        />
      ))}
    </aside>
  );
}

interface ScenePagerProps {
  activeScene: number;
  headerTheme: BandTheme;
  hidden: boolean;
  t: SiteCopy;
  onSelect: (index: number) => void;
}

export function ScenePager({ activeScene, headerTheme, hidden, t, onSelect }: ScenePagerProps) {
  return (
    <nav
      className={`scene-pager ${hidden ? 'is-hidden' : ''}`}
      data-header-theme={headerTheme}
      aria-label="Scene pager"
      inert={hidden}
    >
      <span className="scene-pager-count">
        {String(activeScene + 1).padStart(2, '0')} / {String(SCENE_COUNT).padStart(2, '0')}
      </span>
      <button
        type="button"
        className="scene-pager-btn"
        onClick={() => onSelect(activeScene - 1)}
        disabled={activeScene === 0}
        aria-label={t.prevSceneLabel}
      >
        <ArrowUp size={15} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        className="scene-pager-btn"
        onClick={() => onSelect(activeScene + 1)}
        disabled={activeScene === SCENE_COUNT - 1}
        aria-label={t.nextSceneLabel}
      >
        <ArrowDown size={15} strokeWidth={1.5} />
      </button>
    </nav>
  );
}

interface MenuOverlayProps {
  open: boolean;
  t: SiteCopy;
  onNavigate: (index: number) => void;
}

export function MenuOverlay({ open, t, onNavigate }: MenuOverlayProps) {
  const projectLinks = getProjectLinks(t);
  return (
    <nav
      id="site-menu"
      className={`menu-overlay ${open ? 'is-open' : ''}`}
      aria-label="Menu"
      inert={!open}
    >
      <ul className="menu-list">
        {t.menuLinks.map((item, idx) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={(ev) => {
                ev.preventDefault();
                onNavigate(idx);
              }}
            >
              <span>{item.label}</span>
              <span className="menu-meta">{item.meta}</span>
            </a>
          </li>
        ))}
      </ul>
      <div className="menu-foot">
        <div className="menu-foot-links">
          {projectLinks.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}
            </a>
          ))}
        </div>
        <div className="menu-foot-links">
          {ECOSYSTEM_LINKS.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </nav>
  );
}
