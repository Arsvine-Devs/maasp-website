import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, Check, Code2, Copy, Download, Moon, Sun } from 'lucide-react';
import { site } from '../config/site.mjs';
import { copy, type Locale } from './i18n';
import { type ClientOs, formatBytes, shortSha } from './lib/platform';
import { fetchLatestRelease, type ReleaseMetadata } from './lib/release';
import './styles.css';

type Theme = 'light' | 'dark';

function noopSubscribe(): () => void {
  return () => {};
}

function getClientOs(): ClientOs {
  const value = document.documentElement.dataset.os;
  return value === 'windows' ? 'windows' : 'other';
}

function getClientTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function getClientLocale(): Locale {
  return document.documentElement.lang === 'en' ? 'en' : 'zh-CN';
}

export function App() {
  const os = useSyncExternalStore<ClientOs>(noopSubscribe, getClientOs, () => 'other');
  const [theme, setTheme] = useState<Theme>('light');
  const [locale, setLocale] = useState<Locale>('zh-CN');
  const [previewLang, setPreviewLang] = useState<'zh' | 'en'>('zh');
  const [release, setRelease] = useState<ReleaseMetadata>(site.fallbackRelease);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const initialTheme = getClientTheme();
    const initialLocale = getClientLocale();
    setTheme(initialTheme);
    setLocale(initialLocale);
    setPreviewLang(initialLocale === 'en' ? 'en' : 'zh');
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
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#0E1014' : '#F6F4EF');
    try {
      localStorage.setItem('maasp-theme', next);
    } catch {
      // Ignore storage failures in private browsing.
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
      // Ignore storage failures in private browsing.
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
  const previewSrc = previewLang === 'en' ? '/preview/gui-en.png' : '/preview/gui-zh.png';
  const previewAlt = previewLang === 'en' ? t.previewAltEn : t.previewAltZh;

  return (
    <div className="page">
      <header className="site-header">
        <div className="container header-inner">
          <div className="brand">
            <img src="/brand/logo-512.png" alt="MaaSilverPalace" className="brand-logo" />
            <div className="brand-text">
              <a href="#top" className="brand-name">
                {site.name}
              </a>
              <span className="brand-divider" aria-hidden="true">
                /
              </span>
              <a
                href={site.realmOrigin}
                target="_blank"
                rel="noopener noreferrer"
                className="brand-sub"
              >
                {t.brandSub}
              </a>
            </div>
          </div>

          <nav className="header-nav" aria-label="Primary">
            <a href="#preview">{t.nav.preview}</a>
            <a href="#capabilities">{t.nav.capabilities}</a>
            <a href="#start">{t.nav.start}</a>
            <a href="#guardrails">{t.nav.guardrails}</a>
          </nav>

          <div className="header-controls">
            <button
              type="button"
              className="locale-btn"
              onClick={toggleLocale}
              aria-label={`Switch language to ${t.switchLocale}`}
            >
              {t.switchLocale}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
              title={theme === 'dark' ? t.switchThemeLight : t.switchThemeDark}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <a
              href={site.githubRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              aria-label={t.nav.github}
              title={t.nav.github}
            >
              <Code2 size={16} />
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <p className="eyebrow">
                <span className="eyebrow-mark" aria-hidden="true" />
                <span>{t.eyebrow}</span>
                <span className="eyebrow-ver">{release.version}</span>
              </p>

              <h1 className="hero-title">
                {t.heroTitle}
                <span className="hero-title-accent">{t.heroTitleAccent}</span>
              </h1>

              <p className="hero-lead">{t.heroLead}</p>

              <div className="cta-row">
                {isWindows ? (
                  <>
                    <a
                      href={release.downloadUrl}
                      className="btn btn-primary"
                      download={release.filename}
                      data-testid="windows-download-btn"
                    >
                      <Download size={17} />
                      <span>{t.downloadBtn}</span>
                      <span className="btn-meta">
                        {release.version} · {formatBytes(release.sizeBytes)}
                      </span>
                    </a>
                    <a
                      href={site.githubRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                      data-testid="github-link-btn"
                    >
                      <span>{t.githubBtn}</span>
                      <ArrowUpRight size={16} />
                    </a>
                  </>
                ) : (
                  <a
                    href={site.githubRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                    data-testid="github-link-btn"
                  >
                    <span>{t.githubPrimaryBtn}</span>
                    <ArrowUpRight size={16} />
                  </a>
                )}
              </div>

              {isWindows ? (
                <div className="release-strip">
                  <div className="release-strip-row">
                    <span className="release-tag">{t.downloadSub}</span>
                    <span className="release-sep">|</span>
                    <span>{t.mirrorNote}</span>
                  </div>
                  <div className="sha-row">
                    <span className="sha-label">SHA-256</span>
                    <code className="sha-value" title={release.sha256}>
                      {shortSha(release.sha256)}
                    </code>
                    <button type="button" className="sha-action" onClick={handleCopySha}>
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copied ? t.copiedSha : t.copySha}</span>
                    </button>
                    <a
                      href={release.checksumsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sha-action"
                    >
                      <span>{t.sumsLabel}</span>
                      <ArrowUpRight size={12} />
                    </a>
                  </div>
                </div>
              ) : (
                <p className="non-win-note" data-testid="non-windows-note">
                  {t.nonWindowsNote}
                </p>
              )}
            </div>

            <aside className="plate-card" aria-label={t.plateCaption}>
              <div className="plate-media">
                <img
                  src="/art/silver-plate.webp"
                  alt="Silver Palace architectural plate illustration"
                  className="plate-image"
                />
              </div>
              <div className="plate-caption">
                <span>{t.plateCaption}</span>
                <span className="plate-build">BUILD {release.version}</span>
              </div>
              <div className="plate-meta">
                <span>{t.plateMeta[0]}</span>
                <span>{t.plateMeta[1]}</span>
                <span>{t.plateMeta[2]}</span>
              </div>
            </aside>
          </div>
        </section>

        <section id="preview" className="section section-tint">
          <div className="container">
            <div className="section-head">
              <div>
                <p className="section-eyebrow">{t.previewEyebrow}</p>
                <h2 className="section-title">{t.previewTitle}</h2>
                <p className="section-lead">{t.previewLead}</p>
              </div>
              <div className="preview-tabs" role="tablist" aria-label="Interface language preview">
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewLang === 'zh'}
                  className={`preview-tab ${previewLang === 'zh' ? 'is-active' : ''}`}
                  onClick={() => setPreviewLang('zh')}
                >
                  {t.previewTabZh}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewLang === 'en'}
                  className={`preview-tab ${previewLang === 'en' ? 'is-active' : ''}`}
                  onClick={() => setPreviewLang('en')}
                >
                  {t.previewTabEn}
                </button>
              </div>
            </div>

            <div className="window-frame">
              <div className="window-bar">
                <div className="window-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span>MaaSilverPalace {release.version}</span>
                <span>{t.previewBadge}</span>
              </div>
              <div className="window-body">
                <img src={previewSrc} alt={previewAlt} width={1792} height={1153} />
              </div>
            </div>
          </div>
        </section>

        <section id="capabilities" className="section">
          <div className="container">
            <div className="section-head">
              <div>
                <p className="section-eyebrow">{t.capabilitiesEyebrow}</p>
                <h2 className="section-title">{t.capabilitiesTitle}</h2>
                <p className="section-lead">{t.capabilitiesLead}</p>
              </div>
            </div>

            <div className="cap-grid">
              {t.capabilities.map((item) => (
                <article className="cap-cell" key={item.index}>
                  <div className="cap-top">
                    <span className="cap-index">{item.index}</span>
                    <span className="cap-tag">{item.tag}</span>
                  </div>
                  <h3 className="cap-title">{item.title}</h3>
                  <p className="cap-summary">{item.summary}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="section section-tint">
          <div className="container split-grid">
            <div>
              <p className="section-eyebrow">{t.startEyebrow}</p>
              <h2 className="section-title">{t.startTitle}</h2>
              <ol className="step-list">
                {t.steps.map((step) => (
                  <li className="step-item" key={step.num}>
                    <span className="step-num">{step.num}</span>
                    <div>
                      <h3 className="step-title">{step.title}</h3>
                      <p className="step-detail">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div id="guardrails">
              <p className="section-eyebrow">{t.guardEyebrow}</p>
              <h2 className="section-title">{t.guardTitle}</h2>
              <ul className="guard-list">
                {t.guards.map((guard) => (
                  <li className="guard-item" key={guard.title}>
                    <h3 className="guard-title">
                      <span className="guard-dot" aria-hidden="true" />
                      <span>{guard.title}</span>
                    </h3>
                    <p className="guard-detail">{guard.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand">
              <div className="footer-seal">
                <img src="/art/silver-seal.webp" alt="MaaSilverPalace colophon seal" />
              </div>
              <div>
                <h2 className="footer-title">{site.name}</h2>
                <p className="footer-note">{t.footerNote}</p>
              </div>
            </div>

            <div className="footer-col">
              <h3>{t.footerProject}</h3>
              <ul className="footer-links">
                <li>
                  <a href={site.githubRepoUrl} target="_blank" rel="noopener noreferrer">
                    <span>GitHub</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
                <li>
                  <a href={site.githubReleasesUrl} target="_blank" rel="noopener noreferrer">
                    <span>{t.footerReleases}</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
                <li>
                  <a href={site.githubIssuesUrl} target="_blank" rel="noopener noreferrer">
                    <span>{t.footerIssues}</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
                <li>
                  <a href={site.licenseUrl} target="_blank" rel="noopener noreferrer">
                    <span>{t.footerLicense}</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
              </ul>
            </div>

            <div className="footer-col">
              <h3>{t.footerEcosystem}</h3>
              <ul className="footer-links">
                <li>
                  <a href={site.realmOrigin} target="_blank" rel="noopener noreferrer">
                    <span>arsvine.com</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
                <li>
                  <a href={site.rippleOrigin} target="_blank" rel="noopener noreferrer">
                    <span>ripple.arsvine.com</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
                <li>
                  <a href={site.cdnOrigin} target="_blank" rel="noopener noreferrer">
                    <span>cdn.arsvine.com</span>
                    <ArrowUpRight size={13} />
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>{t.footerRights}</span>
            <span>maasp.arsvine.com · {release.version}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
