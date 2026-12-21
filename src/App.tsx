import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, ArrowUpRight, Check, Copy, Download, Menu, Moon, Sun, X } from 'lucide-react';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>('light');
  const [locale, setLocale] = useState<Locale>('zh-CN');
  const [previewLang, setPreviewLang] = useState<'zh' | 'en'>('zh');
  const [release, setRelease] = useState<ReleaseMetadata>(site.fallbackRelease);
  const [copied, setCopied] = useState(false);
  const [headerTheme, setHeaderTheme] = useState<BandTheme>('dark');
  const [activeSection, setActiveSection] = useState<number>(0);

  const progressRef = useRef<number>(0);
  const heroRef = useRef<HTMLElement>(null);
  const editorialRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMounted(true);
    const initialTheme = getClientTheme();
    const initialLocale = getClientLocale();
    setTheme(initialTheme);
    setLocale(initialLocale);
    setPreviewLang(initialLocale === 'en' ? 'en' : 'zh');

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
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
    let raf = 0;
    const updateScroll = () => {
      raf = 0;
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      progressRef.current = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);

      const edEl = editorialRef.current;
      const probeY = 48;
      if (edEl) {
        const rect = edEl.getBoundingClientRect();
        const overEditorial = rect.top <= probeY && rect.bottom >= probeY;
        const effectiveLight = overEditorial && theme === 'light';
        setHeaderTheme(effectiveLight ? 'light' : 'dark');
        if (rect.top > window.innerHeight * 0.4) setActiveSection(0);
        else if (rect.bottom > window.innerHeight * 0.35) setActiveSection(1);
        else setActiveSection(2);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(updateScroll);
    };
    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [theme]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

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
  const effectiveHeaderTheme: BandTheme = menuOpen ? 'dark' : headerTheme;
  const previewSrc = previewLang === 'en' ? '/preview/gui-en.png' : '/preview/gui-zh.png';
  const previewAlt = previewLang === 'en' ? t.previewAltEn : t.previewAltZh;

  return (
    <div className="app-shell">
      <div className={`preloader ${preloaderDone ? 'is-done' : ''}`} aria-hidden="true">
        <span className="preloader-dot" />
        <span>MaaSilverPalace</span>
      </div>

      <div className="webgl-wrap">
        {mounted ? (
          <Suspense fallback={null}>
            <WebGLStage progressRef={progressRef} />
          </Suspense>
        ) : null}
      </div>

      <header className="floating-header" data-header-theme={effectiveHeaderTheme}>
        <div className="header-group">
          <a href="#hero" className="pill pill-circle" aria-label="MaaSilverPalace Home">
            <img src="/brand/logo-512.png" alt="MaaSilverPalace" />
          </a>
          <button
            type="button"
            className="pill"
            onClick={() => setMenuOpen((prev) => !prev)}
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
              className="pill pill-solid hide-xs"
            >
              <Download size={13} />
              <span>{t.headerDownload}</span>
            </a>
          ) : (
            <a
              href={site.githubRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pill pill-solid hide-xs"
            >
              <span>{t.headerGithub}</span>
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </header>

      <aside className="scroll-rail" data-header-theme={headerTheme} aria-hidden="true">
        {[0, 1, 2].map((idx) => (
          <span key={idx} className={`rail-dot ${activeSection === idx ? 'is-active' : ''}`} />
        ))}
      </aside>

      <nav id="site-menu" className={`menu-overlay ${menuOpen ? 'is-open' : ''}`} aria-label="Menu">
        <ul className="menu-list">
          {t.menuLinks.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} onClick={() => setMenuOpen(false)}>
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

      <main className="site-content">
        {/* Act 1: Full-Bleed Obsidian Ashley Halftone Hero Stage */}
        <section id="hero" ref={heroRef} className="hero-stage">
          <div className="hero-top">
            <p className="hero-eyebrow">
              <span>BUILD {release.version}</span>
              <span aria-hidden="true">/</span>
              <span>MAAFRAMEWORK 6.0</span>
            </p>
            <h2 className="hero-headline">{t.heroHeadline}</h2>
            <p className="hero-lead">{t.heroBody}</p>
          </div>

          <div className="hero-bottom">
            <div className="hero-lockup">
              <h1 className="hero-wordmark">MaaSilverPalace</h1>
              {isWindows ? (
                <a
                  href={release.downloadUrl}
                  download={release.filename}
                  className="hero-cta-pill"
                  data-testid="windows-download-btn"
                >
                  <span>{t.heroCtaDownload}</span>
                  <span className="hero-cta-icon" aria-hidden="true">
                    <Download size={16} />
                  </span>
                </a>
              ) : (
                <a
                  href={site.githubRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hero-cta-pill"
                  data-testid="github-link-btn"
                >
                  <span>{t.heroCtaGithub}</span>
                  <span className="hero-cta-icon" aria-hidden="true">
                    <ArrowRight size={16} />
                  </span>
                </a>
              )}
            </div>
            {!isWindows ? (
              <p className="hero-nonwin-note" data-testid="non-windows-note">
                {t.heroNonWinNote}
              </p>
            ) : null}
          </div>
        </section>

        {/* Act 2: High-Contrast Polarity-Flip Editorial Band */}
        <section id="interface" ref={editorialRef} className="editorial-band">
          <div className="split-shell">
            <div className="split-frame">
              <div className="split-copy">
                <div className="split-block">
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
                <div className="split-block">
                  <h2 className="split-title">{t.splitBottomTitle}</h2>
                  <ul className="guard-list">
                    {t.splitBottomGuards.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="split-visual">
                <div className="preview-controls">
                  <span className="preview-badge">
                    {t.previewBadge} / {release.version}
                  </span>
                  <div className="seg-tabs" role="tablist" aria-label="Interface preview language">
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
                <div className="gui-stage">
                  <div className="gui-frame">
                    <img src={previewSrc} alt={previewAlt} width={1792} height={1153} />
                  </div>
                </div>
                <div className="verify-bar">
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

          <div id="modules" className="modules-shell">
            <div className="modules-head">
              <div>
                <p className="modules-eyebrow">{t.modulesLabel}</p>
                <h2 className="modules-title">{t.modulesTitle}</h2>
              </div>
            </div>
            <div className="modules-grid">
              {t.modules.map((item) => (
                <article className="module-cell" key={item.index}>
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
        </section>

        {/* Act 3: Dark 3D Finale Footer */}
        <footer id="download" ref={footerRef} className="finale-footer">
          <div className="finale-cta-block">
            <h2 className="finale-title">{t.footerTitle}</h2>
            {isWindows ? (
              <a href={release.downloadUrl} download={release.filename} className="hero-cta-pill">
                <span>{t.footerDownload}</span>
                <span className="hero-cta-icon" aria-hidden="true">
                  <Download size={16} />
                </span>
              </a>
            ) : (
              <a
                href={site.githubRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hero-cta-pill"
              >
                <span>{t.footerGithub}</span>
                <span className="hero-cta-icon" aria-hidden="true">
                  <ArrowRight size={16} />
                </span>
              </a>
            )}
          </div>

          <div className="finale-bottom">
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
        </footer>
      </main>
    </div>
  );
}
