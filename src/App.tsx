import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import gsap from 'gsap';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { site } from '../config/site.mjs';
import { copy, type Locale } from './i18n';
import { type ClientOs, formatBytes, shortSha } from './lib/platform';
import { fetchLatestRelease, type ReleaseMetadata } from './lib/release';
import './styles.css';

const WebGLStage = lazy(() =>
  import('./scene/WebGLStage').then((mod) => ({ default: mod.WebGLStage })),
);

type Theme = 'light' | 'dark';
type BandTheme = 'dark' | 'light';

const SCENE_IDS = ['hero', 'modules', 'interface', 'download'] as const;
const SCENE_COUNT = SCENE_IDS.length;
const WHEEL_THRESHOLD = 48;
const WHEEL_RESET_MS = 160;
const SCENE_COOLDOWN_MS = 780;
const TOUCH_THRESHOLD = 48;
const BOUNDARY_EPS = 2;

function noopSubscribe(): () => void {
  return () => {};
}

function getClientOs(): ClientOs {
  return document.documentElement.dataset.os === 'windows' ? 'windows' : 'other';
}

function getClientTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function getClientLocale(): Locale {
  return document.documentElement.lang === 'en' ? 'en' : 'zh-CN';
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isScrollAtTop(el: HTMLElement | null): boolean {
  if (!el || el.scrollHeight <= el.clientHeight + BOUNDARY_EPS) return true;
  return el.scrollTop <= BOUNDARY_EPS;
}

function isScrollAtBottom(el: HTMLElement | null): boolean {
  if (!el || el.scrollHeight <= el.clientHeight + BOUNDARY_EPS) return true;
  return el.scrollTop + el.clientHeight >= el.scrollHeight - BOUNDARY_EPS;
}

function getSceneIndexFromHash(): number {
  const hash = window.location.hash.slice(1);
  return SCENE_IDS.indexOf(hash as (typeof SCENE_IDS)[number]);
}

function CustomCursor() {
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

export function App() {
  const os = useSyncExternalStore<ClientOs>(noopSubscribe, getClientOs, () => 'other');
  const [mounted, setMounted] = useState(false);
  const [preloaderDone, setPreloaderDone] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>('light');
  const [locale, setLocale] = useState<Locale>('zh-CN');
  const [previewLang, setPreviewLang] = useState<'zh' | 'en'>('zh');
  const [release, setRelease] = useState<ReleaseMetadata>(site.fallbackRelease);
  const [copied, setCopied] = useState(false);
  const [activeScene, setActiveScene] = useState(0);
  const [transitionTick, setTransitionTick] = useState(0);

  const sceneRefs = useRef<(HTMLElement | null)[]>([null, null, null, null]);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const activeSceneRef = useRef(0);
  const previousSceneRef = useRef(0);
  const initializedRef = useRef(false);
  const menuOpenRef = useRef(false);
  const busyUntilRef = useRef(0);

  const setMenuState = useCallback((next: boolean) => {
    if (menuOpenRef.current === next) return;
    menuOpenRef.current = next;
    setMenuOpen(next);
    setTransitionTick((tick) => tick + 1);
  }, []);

  const goToScene = useCallback((index: number, syncHash = true) => {
    const clamped = Math.min(Math.max(index, 0), SCENE_COUNT - 1);
    if (clamped === activeSceneRef.current) return;
    activeSceneRef.current = clamped;
    setActiveScene(clamped);
    setTransitionTick((tick) => tick + 1);
    if (syncHash) {
      history.replaceState(null, '', `#${SCENE_IDS[clamped]}`);
    }
    busyUntilRef.current = performance.now() + (prefersReducedMotion() ? 0 : SCENE_COOLDOWN_MS);
  }, []);

  const handleNavigate = useCallback(
    (index: number) => {
      setMenuState(false);
      goToScene(index);
    },
    [goToScene, setMenuState],
  );

  useEffect(() => {
    gsap.ticker.lagSmoothing(1200, 16);
    setMounted(true);
    const initialTheme = getClientTheme();
    const initialLocale = getClientLocale();
    setTheme(initialTheme);
    setLocale(initialLocale);
    setPreviewLang(initialLocale === 'en' ? 'en' : 'zh');

    const hashIdx = getSceneIndexFromHash();
    if (hashIdx >= 0 && hashIdx !== activeSceneRef.current) {
      activeSceneRef.current = hashIdx;
      previousSceneRef.current = hashIdx;
      setActiveScene(hashIdx);
    }

    if (!prefersReducedMotion()) {
      setPreloaderDone(false);
      const timer = window.setTimeout(() => setPreloaderDone(true), 280);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchLatestRelease(controller.signal).then((latest) => {
      if (!controller.signal.aborted) setRelease(latest);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const idx = getSceneIndexFromHash();
      if (idx >= 0) goToScene(idx, false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [goToScene]);

  useEffect(() => {
    if (!mounted || !preloaderDone) return;
    const allScenes = sceneRefs.current.filter((el): el is HTMLElement => el !== null);
    const nextEl = sceneRefs.current[activeScene];
    if (!nextEl) return;

    const allReveals = allScenes.flatMap((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]')),
    );
    const reduced = prefersReducedMotion();

    if (!initializedRef.current || reduced) {
      gsap.killTweensOf([...allScenes, ...allReveals]);
      allScenes.forEach((el, idx) => {
        gsap.set(el, {
          autoAlpha: idx === activeScene ? 1 : 0,
          opacity: idx === activeScene ? 1 : 0,
          zIndex: idx === activeScene ? 12 : 10,
          yPercent: 0,
          scale: 1,
          borderRadius: '0px',
        });
      });

      if (!initializedRef.current && !reduced) {
        const initialReveals = nextEl.querySelectorAll<HTMLElement>('[data-reveal]');
        gsap.set(allReveals, { opacity: 1, y: 0 });
        if (initialReveals.length > 0) {
          gsap.fromTo(
            initialReveals,
            { y: 34, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              stagger: 0.08,
              duration: 0.72,
              ease: 'power3.out',
            },
          );
        }
      } else {
        gsap.set(allReveals, { opacity: 1, y: 0 });
      }

      if (reduced) busyUntilRef.current = 0;
      previousSceneRef.current = activeScene;
      initializedRef.current = true;
      return;
    }

    const oldIndex = previousSceneRef.current;
    if (oldIndex === activeScene) return;

    const oldEl = sceneRefs.current[oldIndex];
    const dir = activeScene >= oldIndex ? 1 : -1;
    const oldIsOpaque = oldIndex === 2;
    const nextIsOpaque = activeScene === 2;

    gsap.killTweensOf([...allScenes, ...allReveals]);

    allScenes.forEach((el, idx) => {
      if (idx !== activeScene && idx !== oldIndex) {
        gsap.set(el, {
          autoAlpha: 0,
          opacity: 0,
          zIndex: 10,
          yPercent: 0,
          scale: 1,
          borderRadius: '0px',
        });
      }
    });

    const scrollContainer = nextEl.querySelector<HTMLElement>('.scene-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 0;

    if (oldEl) {
      gsap.set(oldEl, { zIndex: 11 });
      gsap.to(oldEl, {
        yPercent: -dir * 16,
        scale: 0.92,
        opacity: 0,
        borderRadius: oldIsOpaque ? '32px' : '0px',
        duration: 0.66,
        ease: 'power3.inOut',
        onComplete: () => {
          if (activeSceneRef.current !== oldIndex) {
            gsap.set(oldEl, {
              autoAlpha: 0,
              opacity: 0,
              zIndex: 10,
              yPercent: 0,
              scale: 1,
              borderRadius: '0px',
            });
          }
        },
      });
    }

    gsap.set(nextEl, {
      autoAlpha: 1,
      opacity: 1,
      zIndex: 13,
      yPercent: dir * 100,
      scale: 1,
      borderRadius: nextIsOpaque ? '36px' : '0px',
    });
    gsap.to(nextEl, {
      yPercent: 0,
      borderRadius: '0px',
      duration: 0.72,
      ease: 'power4.inOut',
      onComplete: () => {
        if (activeSceneRef.current === activeScene) {
          gsap.set(nextEl, { zIndex: 12 });
        }
      },
    });

    const incomingReveals = nextEl.querySelectorAll<HTMLElement>('[data-reveal]');
    if (incomingReveals.length > 0) {
      gsap.fromTo(
        incomingReveals,
        { y: 34, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          stagger: 0.08,
          duration: 0.56,
          delay: 0.18,
          ease: 'power3.out',
        },
      );
    }

    previousSceneRef.current = activeScene;
  }, [activeScene, mounted, preloaderDone]);

  useEffect(() => {
    let wheel = 0;
    let wheelTimer = 0;
    let touchStartY = 0;
    let touchStartX = 0;
    let touchCanGoPrev = false;
    let touchCanGoNext = false;
    let touchActive = false;

    const getActiveScroller = (): HTMLElement | null =>
      sceneRefs.current[activeSceneRef.current]?.querySelector<HTMLElement>('.scene-scroll') ??
      null;

    const onWheel = (ev: WheelEvent) => {
      if (menuOpenRef.current || prefersReducedMotion()) return;
      if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;

      if (performance.now() < busyUntilRef.current) {
        ev.preventDefault();
        wheel = 0;
        return;
      }

      const scroller = getActiveScroller();
      if (ev.deltaY > 0 && !isScrollAtBottom(scroller)) {
        wheel = 0;
        return;
      }
      if (ev.deltaY < 0 && !isScrollAtTop(scroller)) {
        wheel = 0;
        return;
      }

      ev.preventDefault();
      wheel += ev.deltaY;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        wheel = 0;
      }, WHEEL_RESET_MS);

      if (Math.abs(wheel) > WHEEL_THRESHOLD) {
        const dir = wheel > 0 ? 1 : -1;
        wheel = 0;
        window.clearTimeout(wheelTimer);
        goToScene(activeSceneRef.current + dir);
      }
    };

    const onTouchStart = (ev: TouchEvent) => {
      if (menuOpenRef.current || prefersReducedMotion() || ev.touches.length !== 1) {
        touchActive = false;
        return;
      }
      const scroller = getActiveScroller();
      touchStartY = ev.touches[0].clientY;
      touchStartX = ev.touches[0].clientX;
      touchCanGoPrev = isScrollAtTop(scroller);
      touchCanGoNext = isScrollAtBottom(scroller);
      touchActive = true;
    };

    const onTouchEnd = (ev: TouchEvent) => {
      if (!touchActive || menuOpenRef.current || prefersReducedMotion()) return;
      touchActive = false;
      if (performance.now() < busyUntilRef.current) return;

      const touch = ev.changedTouches[0];
      if (!touch) return;
      const dy = touchStartY - touch.clientY;
      const dx = touchStartX - touch.clientX;
      if (Math.abs(dy) <= TOUCH_THRESHOLD || Math.abs(dy) <= Math.abs(dx) * 0.8) return;

      const scroller = getActiveScroller();
      if (dy > 0 && touchCanGoNext && isScrollAtBottom(scroller)) {
        goToScene(activeSceneRef.current + 1);
      } else if (dy < 0 && touchCanGoPrev && isScrollAtTop(scroller)) {
        goToScene(activeSceneRef.current - 1);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;

      if (ev.key === 'Escape') {
        if (menuOpenRef.current) {
          setMenuState(false);
          menuButtonRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      if (menuOpenRef.current) return;
      const target = ev.target instanceof Element ? ev.target : null;
      if (target?.closest('input, textarea, select')) return;

      if (ev.key === ' ' && target?.closest('a, button')) return;

      if (ev.key === 'ArrowDown' || ev.key === 'PageDown' || ev.key === ' ') {
        ev.preventDefault();
        goToScene(activeSceneRef.current + 1);
      } else if (ev.key === 'ArrowUp' || ev.key === 'PageUp') {
        ev.preventDefault();
        goToScene(activeSceneRef.current - 1);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        goToScene(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        goToScene(SCENE_COUNT - 1);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(wheelTimer);
    };
  }, [goToScene, setMenuState]);

  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches || prefersReducedMotion()) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.magnetic'));
    if (els.length === 0) return;

    const onMove = (ev: PointerEvent) => {
      const el = ev.currentTarget as HTMLElement;
      const rect = el.getBoundingClientRect();
      gsap.to(el, {
        x: (ev.clientX - rect.left - rect.width / 2) * 0.16,
        y: (ev.clientY - rect.top - rect.height / 2) * 0.16,
        duration: 0.36,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    };

    const onLeave = (ev: PointerEvent) => {
      gsap.to(ev.currentTarget as HTMLElement, {
        x: 0,
        y: 0,
        duration: 0.62,
        ease: 'elastic.out(1, 0.45)',
        overwrite: 'auto',
      });
    };

    els.forEach((el) => {
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerleave', onLeave);
    });

    return () => {
      gsap.killTweensOf(els);
      gsap.set(els, { clearProps: 'transform' });
      els.forEach((el) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerleave', onLeave);
      });
    };
  }, [os]);

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('maasp-theme', next);
    } catch {
      // Ignore storage errors in private browsing.
    }
  }

  function toggleLocale() {
    const next: Locale = locale === 'zh-CN' ? 'en' : 'zh-CN';
    setLocale(next);
    setPreviewLang(next === 'en' ? 'en' : 'zh');
    document.documentElement.lang = next;
    try {
      localStorage.setItem('maasp-locale', next);
    } catch {
      // Ignore storage errors in private browsing.
    }
  }

  async function handleCopySha() {
    try {
      await navigator.clipboard.writeText(release.sha256);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const t = copy[locale];
  const isWindows = os === 'windows';
  const effectiveHeaderTheme: BandTheme = menuOpen
    ? 'dark'
    : activeScene === 2 && theme === 'light'
      ? 'light'
      : 'dark';
  const previewSrc = previewLang === 'en' ? '/preview/gui-en.png' : '/preview/gui-zh.png';
  const previewAlt = previewLang === 'en' ? t.previewAltEn : t.previewAltZh;

  const setSceneRef = (index: number) => (el: HTMLElement | null) => {
    sceneRefs.current[index] = el;
  };

  return (
    <div className="app-shell" data-active-scene={activeScene}>
      <CustomCursor />

      <div className={`preloader ${preloaderDone ? 'is-done' : ''}`} aria-hidden="true">
        <span className="preloader-dot" />
        <span>MaaSilverPalace</span>
      </div>

      <div className="webgl-wrap">
        {mounted ? (
          <Suspense fallback={null}>
            <WebGLStage
              activeScene={activeScene}
              transitionTick={transitionTick}
              menuOpen={menuOpen}
            />
          </Suspense>
        ) : null}
      </div>

      <header className="floating-header" data-header-theme={effectiveHeaderTheme}>
        <div className="header-group">
          <a
            href="#hero"
            className="brand-logo magnetic"
            aria-label="MaaSilverPalace Home"
            onClick={(ev) => {
              ev.preventDefault();
              handleNavigate(0);
            }}
          >
            <img src="/brand/logo-512.png" alt="MaaSilverPalace" />
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            className="pill"
            onClick={() => setMenuState(!menuOpen)}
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
            onClick={toggleLocale}
            aria-label={`Switch language to ${t.switchLocale}`}
          >
            {t.switchLocale}
          </button>
          <button
            type="button"
            className="pill pill-circle"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
            title={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          {isWindows ? (
            <a
              href={release.downloadUrl}
              download={release.filename}
              className="pill pill-solid magnetic hide-xs"
            >
              <Download size={13} />
              <span>{t.headerDownload}</span>
            </a>
          ) : (
            <a
              href={site.githubRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pill pill-solid magnetic hide-xs"
            >
              <span>{t.headerGithub}</span>
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </header>

      <aside
        className={`scroll-rail ${menuOpen ? 'is-hidden' : ''}`}
        data-header-theme={effectiveHeaderTheme}
        aria-label="Section navigation"
        inert={menuOpen}
      >
        {t.menuLinks.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            className={`rail-dot ${activeScene === idx ? 'is-active' : ''}`}
            aria-label={item.label}
            aria-current={activeScene === idx ? 'true' : undefined}
            title={item.label}
            onClick={() => goToScene(idx)}
          />
        ))}
      </aside>

      <nav
        id="site-menu"
        className={`menu-overlay ${menuOpen ? 'is-open' : ''}`}
        aria-label="Menu"
        inert={!menuOpen}
      >
        <ul className="menu-list">
          {t.menuLinks.map((item, idx) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                onClick={(ev) => {
                  ev.preventDefault();
                  handleNavigate(idx);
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
            <a href={site.githubRepoUrl} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href={site.githubReleasesUrl} target="_blank" rel="noopener noreferrer">
              {t.footerReleases}
            </a>
            <a href={site.githubIssuesUrl} target="_blank" rel="noopener noreferrer">
              {t.footerIssues}
            </a>
            <a href={site.licenseUrl} target="_blank" rel="noopener noreferrer">
              {t.footerLicense}
            </a>
          </div>
          <div className="menu-foot-links">
            <a href={site.realmOrigin} target="_blank" rel="noopener noreferrer">
              arsvine.com
            </a>
            <a href={site.rippleOrigin} target="_blank" rel="noopener noreferrer">
              ripple.arsvine.com
            </a>
            <a href={site.cdnOrigin} target="_blank" rel="noopener noreferrer">
              cdn.arsvine.com
            </a>
          </div>
        </div>
      </nav>

      <main className="site-content" inert={menuOpen}>
        {/* Scene 0: Transparent Full-Bleed Obsidian Ashley Halftone Hero Stage */}
        <section
          id="hero"
          ref={setSceneRef(0)}
          className={`scene scene-hero ${activeScene === 0 ? 'is-active' : ''}`}
          inert={activeScene !== 0}
          aria-hidden={activeScene !== 0}
        >
          <div className="scene-scroll">
            <div className="hero-stage">
              <div className="hero-top">
                <p className="hero-eyebrow" data-reveal>
                  <span>BUILD {release.version}</span>
                  <span aria-hidden="true">/</span>
                  <span>MAAFRAMEWORK 6.0</span>
                </p>
                <h2 className="hero-headline" data-reveal>
                  {t.heroHeadline}
                </h2>
                <p className="hero-lead" data-reveal>
                  {t.heroBody}
                </p>
              </div>

              <div className="hero-bottom">
                <div className="hero-lockup" data-reveal>
                  <h1 className="hero-wordmark">MaaSilverPalace</h1>
                  {isWindows ? (
                    <a
                      href={release.downloadUrl}
                      download={release.filename}
                      className="hero-cta-pill magnetic"
                      data-testid="windows-download-btn"
                    >
                      <span>{t.heroCtaDownload}</span>
                      <span className="hero-cta-icon" data-icon="download" aria-hidden="true">
                        <Download size={16} />
                      </span>
                    </a>
                  ) : (
                    <a
                      href={site.githubRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hero-cta-pill magnetic"
                      data-testid="github-link-btn"
                    >
                      <span>{t.heroCtaGithub}</span>
                      <span className="hero-cta-icon" data-icon="arrow" aria-hidden="true">
                        <ArrowRight size={16} />
                      </span>
                    </a>
                  )}
                </div>
                {!isWindows ? (
                  <p className="hero-nonwin-note" data-testid="non-windows-note" data-reveal>
                    {t.heroNonWinNote}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* Scene 1: Transparent Obsidian-Glass Modules Stage */}
        <section
          id="modules"
          ref={setSceneRef(1)}
          className={`scene scene-modules ${activeScene === 1 ? 'is-active' : ''}`}
          inert={activeScene !== 1}
          aria-hidden={activeScene !== 1}
        >
          <div className="scene-scroll">
            <div className="modules-shell">
              <div className="modules-stage-spacer" aria-hidden="true" />
              <div className="modules-panel">
                <div className="modules-head" data-reveal>
                  <div>
                    <p className="modules-eyebrow">{t.modulesLabel}</p>
                    <h2 className="modules-title">{t.modulesTitle}</h2>
                  </div>
                </div>
                <div className="modules-grid">
                  {t.modules.map((item) => (
                    <article className="module-cell" key={item.index} data-reveal>
                      <div className="module-top">
                        <span className="module-idx">{item.index}</span>
                        <span className="module-tag">{item.tag}</span>
                      </div>
                      <h3 className="module-title">{item.title}</h3>
                      <p className="module-summary">{item.summary}</p>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Scene 2: Opaque High-Contrast Interface & Safety Guards */}
        <section
          id="interface"
          ref={setSceneRef(2)}
          className={`scene scene-interface ${activeScene === 2 ? 'is-active' : ''}`}
          inert={activeScene !== 2}
          aria-hidden={activeScene !== 2}
        >
          <div className="scene-scroll">
            <div className="split-shell">
              <div className="split-frame">
                <div className="split-copy">
                  <div className="split-block" data-reveal>
                    <h2 className="split-title">{t.splitTopTitle}</h2>
                    <ol className="setup-list">
                      {t.splitTopSteps.map((step) => (
                        <li key={step.num}>
                          <span className="setup-num">{step.num}</span>
                          <span>{step.text}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className="split-block" data-reveal>
                    <h2 className="split-title">{t.splitBottomTitle}</h2>
                    <ul className="guard-list">
                      {t.splitBottomGuards.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="split-visual">
                  <div className="preview-controls" data-reveal>
                    <span className="preview-badge">
                      {t.previewBadge} / {release.version}
                    </span>
                    <div
                      className="seg-tabs"
                      role="tablist"
                      aria-label="Interface preview language"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={previewLang === 'zh'}
                        className={`seg-tab ${previewLang === 'zh' ? 'is-active' : ''}`}
                        onClick={() => setPreviewLang('zh')}
                      >
                        {t.previewTabZh}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={previewLang === 'en'}
                        className={`seg-tab ${previewLang === 'en' ? 'is-active' : ''}`}
                        onClick={() => setPreviewLang('en')}
                      >
                        {t.previewTabEn}
                      </button>
                    </div>
                  </div>
                  <div className="gui-stage" data-reveal>
                    <div className="gui-frame">
                      <img src={previewSrc} alt={previewAlt} width={1792} height={1153} />
                    </div>
                  </div>
                  <div className="verify-bar" data-reveal>
                    <span className="verify-strong">
                      BUILD {release.version} / {formatBytes(release.sizeBytes)}
                    </span>
                    <span title={release.sha256}>SHA-256 {shortSha(release.sha256)}</span>
                    <div className="verify-actions">
                      <button type="button" className="verify-btn" onClick={handleCopySha}>
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copied ? t.copiedSha : t.copySha}</span>
                      </button>
                      <a
                        href={release.checksumsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="verify-btn"
                      >
                        <span>{t.sumsLabel}</span>
                        <ArrowUpRight size={12} />
                      </a>
                      <a
                        href={site.githubRepoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="verify-btn"
                        data-testid={isWindows ? 'github-link-btn' : undefined}
                      >
                        <span>GitHub</span>
                        <ArrowUpRight size={12} />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Scene 3: Transparent Dark 3D Finale Footer */}
        <footer
          id="download"
          ref={setSceneRef(3)}
          className={`scene scene-download ${activeScene === 3 ? 'is-active' : ''}`}
          inert={activeScene !== 3}
          aria-hidden={activeScene !== 3}
        >
          <div className="scene-scroll">
            <div className="finale-footer">
              <div className="finale-cta-block">
                <h2 className="finale-title" data-reveal>
                  {t.footerTitle}
                </h2>
                <div className="finale-cta-actions" data-reveal>
                  {isWindows ? (
                    <a
                      href={release.downloadUrl}
                      download={release.filename}
                      className="hero-cta-pill magnetic"
                    >
                      <span>{t.footerDownload}</span>
                      <span className="hero-cta-icon" data-icon="download" aria-hidden="true">
                        <Download size={16} />
                      </span>
                    </a>
                  ) : (
                    <a
                      href={site.githubRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hero-cta-pill magnetic"
                    >
                      <span>{t.footerGithub}</span>
                      <span className="hero-cta-icon" data-icon="arrow" aria-hidden="true">
                        <ArrowRight size={16} />
                      </span>
                    </a>
                  )}
                </div>
              </div>

              <div className="finale-bottom" data-reveal>
                <div>
                  <div className="finale-brand">
                    <img src="/brand/logo-512.png" alt="MaaSilverPalace" />
                    <span className="finale-brand-name">{site.name}</span>
                  </div>
                  <p className="finale-note">{t.footerNote}</p>
                </div>

                <div className="finale-cols">
                  <div className="finale-col">
                    <h3>{t.footerColProject}</h3>
                    <ul>
                      <li>
                        <a href={site.githubRepoUrl} target="_blank" rel="noopener noreferrer">
                          <span>GitHub</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                      <li>
                        <a href={site.githubReleasesUrl} target="_blank" rel="noopener noreferrer">
                          <span>{t.footerReleases}</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                      <li>
                        <a href={site.githubIssuesUrl} target="_blank" rel="noopener noreferrer">
                          <span>{t.footerIssues}</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                      <li>
                        <a href={site.licenseUrl} target="_blank" rel="noopener noreferrer">
                          <span>{t.footerLicense}</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                    </ul>
                  </div>

                  <div className="finale-col">
                    <h3>{t.footerColEcosystem}</h3>
                    <ul>
                      <li>
                        <a href={site.realmOrigin} target="_blank" rel="noopener noreferrer">
                          <span>arsvine.com</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                      <li>
                        <a href={site.rippleOrigin} target="_blank" rel="noopener noreferrer">
                          <span>ripple.arsvine.com</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                      <li>
                        <a href={site.cdnOrigin} target="_blank" rel="noopener noreferrer">
                          <span>cdn.arsvine.com</span>
                          <ArrowUpRight size={12} />
                        </a>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="finale-legal">
                  <span>{t.footerDisclaimer}</span>
                  <span>maasp.arsvine.com / {release.version}</span>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </main>

      <nav
        className={`scene-pager ${menuOpen ? 'is-hidden' : ''}`}
        data-header-theme={effectiveHeaderTheme}
        aria-label="Scene pager"
        inert={menuOpen}
      >
        <span className="scene-pager-count">
          {String(activeScene + 1).padStart(2, '0')} / {String(SCENE_COUNT).padStart(2, '0')}
        </span>
        <button
          type="button"
          className="scene-pager-btn"
          onClick={() => goToScene(activeScene - 1)}
          disabled={activeScene === 0}
          aria-label={t.prevSceneLabel}
        >
          <ArrowUp size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          className="scene-pager-btn"
          onClick={() => goToScene(activeScene + 1)}
          disabled={activeScene === SCENE_COUNT - 1}
          aria-label={t.nextSceneLabel}
        >
          <ArrowDown size={15} strokeWidth={1.5} />
        </button>
      </nav>
    </div>
  );
}
