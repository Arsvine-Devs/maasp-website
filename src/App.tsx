import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { site } from '../config/site.mjs';
import {
  type BandTheme,
  CustomCursor,
  FloatingHeader,
  MenuOverlay,
  ScenePager,
  ScrollRail,
  type Theme,
} from './components/DeckChrome';
import { DownloadScene, HeroScene, InterfaceScene, ModulesScene } from './components/SceneSections';
import { useDeckNavigation } from './hooks/useDeckNavigation';
import { copy, type Locale } from './i18n';
import type { ClientOs } from './lib/platform';
import { fetchLatestRelease, type ReleaseMetadata } from './lib/release';
import { getSceneDef } from './lib/scenes';
import './styles/index.css';

const WebGLStage = lazy(() =>
  import('./scene/WebGLStage').then((mod) => ({ default: mod.WebGLStage })),
);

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

export function App() {
  const os = useSyncExternalStore<ClientOs>(noopSubscribe, getClientOs, () => 'other');
  const [mounted, setMounted] = useState(false);
  const [preloaderDone, setPreloaderDone] = useState(true);
  const [theme, setTheme] = useState<Theme>('light');
  const [locale, setLocale] = useState<Locale>('zh-CN');
  const [previewLang, setPreviewLang] = useState<'zh' | 'en'>('zh');
  const [release, setRelease] = useState<ReleaseMetadata>(site.fallbackRelease);
  const [copied, setCopied] = useState(false);

  const {
    activeScene,
    transitionTick,
    menuOpen,
    menuButtonRef,
    setSceneRef,
    setMenuState,
    goToScene,
    handleNavigate,
  } = useDeckNavigation({ ready: mounted && preloaderDone, magneticKey: os });

  useEffect(() => {
    setMounted(true);
    const initialTheme = getClientTheme();
    const initialLocale = getClientLocale();
    setTheme(initialTheme);
    setLocale(initialLocale);
    setPreviewLang(initialLocale === 'en' ? 'en' : 'zh');

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
    : getSceneDef(activeScene).isOpaque && theme === 'light'
      ? 'light'
      : 'dark';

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

      <FloatingHeader
        headerTheme={effectiveHeaderTheme}
        menuOpen={menuOpen}
        menuButtonRef={menuButtonRef}
        theme={theme}
        isWindows={isWindows}
        release={release}
        t={t}
        onNavigateHome={() => handleNavigate(0)}
        onToggleMenu={() => setMenuState(!menuOpen)}
        onToggleLocale={toggleLocale}
        onToggleTheme={toggleTheme}
      />

      <ScrollRail
        activeScene={activeScene}
        headerTheme={effectiveHeaderTheme}
        hidden={menuOpen}
        menuLinks={t.menuLinks}
        onSelect={goToScene}
      />

      <MenuOverlay open={menuOpen} t={t} onNavigate={handleNavigate} />

      <main className="site-content" inert={menuOpen}>
        <HeroScene
          active={activeScene === 0}
          sceneRef={setSceneRef(0)}
          t={t}
          isWindows={isWindows}
          release={release}
        />
        <ModulesScene active={activeScene === 1} sceneRef={setSceneRef(1)} t={t} />
        <InterfaceScene
          active={activeScene === 2}
          sceneRef={setSceneRef(2)}
          t={t}
          isWindows={isWindows}
          release={release}
          previewLang={previewLang}
          copied={copied}
          onSelectPreviewLang={setPreviewLang}
          onCopySha={handleCopySha}
        />
        <DownloadScene
          active={activeScene === 3}
          sceneRef={setSceneRef(3)}
          t={t}
          isWindows={isWindows}
          release={release}
        />
      </main>

      <ScenePager
        activeScene={activeScene}
        headerTheme={effectiveHeaderTheme}
        hidden={menuOpen}
        t={t}
        onSelect={goToScene}
      />
    </div>
  );
}
