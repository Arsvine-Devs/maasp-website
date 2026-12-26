import { ArsvineMark } from '@arsvine/web-kit/surface';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { site } from '../../config/site.mjs';
import type { SiteCopy } from '../i18n';
import { formatBytes, shortSha } from '../lib/platform';
import type { ReleaseMetadata } from '../lib/release';
import { ECOSYSTEM_LINKS, getProjectLinks } from './DeckChrome';
import { PrimaryAction } from './PrimaryAction';

interface BaseSceneProps {
  active: boolean;
  sceneRef: (el: HTMLElement | null) => void;
  t: SiteCopy;
}

interface HeroSceneProps extends BaseSceneProps {
  isWindows: boolean;
  release: ReleaseMetadata;
}

export function HeroScene({ active, sceneRef, t, isWindows, release }: HeroSceneProps) {
  return (
    <section
      id="hero"
      ref={sceneRef}
      className={`scene scene-hero ${active ? 'is-active' : ''}`}
      inert={!active}
      aria-hidden={!active}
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
              <div className="hero-cta-actions">
                <PrimaryAction variant="hero" isWindows={isWindows} release={release} t={t} />
                <a
                  href={t.footerMirrorChyanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hero-cta-pill hero-cta-secondary magnetic"
                >
                  <span>{t.ctaMirrorChyan}</span>
                  <span className="hero-cta-icon" data-icon="arrow" aria-hidden="true">
                    <ArrowUpRight size={16} />
                  </span>
                </a>
              </div>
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
  );
}

export function ModulesScene({ active, sceneRef, t }: BaseSceneProps) {
  return (
    <section
      id="modules"
      ref={sceneRef}
      className={`scene scene-modules ${active ? 'is-active' : ''}`}
      inert={!active}
      aria-hidden={!active}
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
  );
}

interface InterfaceSceneProps extends BaseSceneProps {
  isWindows: boolean;
  release: ReleaseMetadata;
  previewLang: 'zh' | 'en';
  copied: boolean;
  onSelectPreviewLang: (lang: 'zh' | 'en') => void;
  onCopySha: () => void;
}

export function InterfaceScene({
  active,
  sceneRef,
  t,
  isWindows,
  release,
  previewLang,
  copied,
  onSelectPreviewLang,
  onCopySha,
}: InterfaceSceneProps) {
  const previewSrc = previewLang === 'en' ? '/preview/gui-en.png' : '/preview/gui-zh.png';
  const previewAlt = previewLang === 'en' ? t.previewAltEn : t.previewAltZh;

  return (
    <section
      id="interface"
      ref={sceneRef}
      className={`scene scene-interface ${active ? 'is-active' : ''}`}
      inert={!active}
      aria-hidden={!active}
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
                <div className="seg-tabs" role="tablist" aria-label="Interface preview language">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewLang === 'zh'}
                    className={`seg-tab ${previewLang === 'zh' ? 'is-active' : ''}`}
                    onClick={() => onSelectPreviewLang('zh')}
                  >
                    {t.previewTabZh}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewLang === 'en'}
                    className={`seg-tab ${previewLang === 'en' ? 'is-active' : ''}`}
                    onClick={() => onSelectPreviewLang('en')}
                  >
                    {t.previewTabEn}
                  </button>
                </div>
              </div>
              <div className="gui-stage" data-reveal>
                <div className="gui-frame">
                  <img src={previewSrc} alt={previewAlt} width={1792} height={1154} />
                </div>
              </div>
              <div className="verify-bar" data-reveal>
                <span className="verify-strong">
                  BUILD {release.version} / {formatBytes(release.sizeBytes)}
                </span>
                <span title={release.sha256}>SHA-256 {shortSha(release.sha256)}</span>
                <div className="verify-actions">
                  <button type="button" className="verify-btn" onClick={onCopySha}>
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
  );
}

interface DownloadSceneProps extends BaseSceneProps {
  isWindows: boolean;
  release: ReleaseMetadata;
}

export function DownloadScene({ active, sceneRef, t, isWindows, release }: DownloadSceneProps) {
  const projectLinks = getProjectLinks(t);
  return (
    <footer
      id="download"
      ref={sceneRef}
      className={`scene scene-download ${active ? 'is-active' : ''}`}
      inert={!active}
      aria-hidden={!active}
    >
      <div className="scene-scroll">
        <div className="finale-footer">
          <div className="finale-cta-block">
            <h2 className="finale-title" data-reveal>
              {t.footerTitle}
            </h2>
            <div className="finale-cta-actions" data-reveal>
              <PrimaryAction variant="finale" isWindows={isWindows} release={release} t={t} />
              <a
                href={t.footerMirrorChyanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hero-cta-pill hero-cta-secondary magnetic"
              >
                <span>{t.ctaMirrorChyan}</span>
                <span className="hero-cta-icon" data-icon="arrow" aria-hidden="true">
                  <ArrowUpRight size={16} />
                </span>
              </a>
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
                  {projectLinks.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} target="_blank" rel="noopener noreferrer">
                        <span>{link.label}</span>
                        <ArrowUpRight size={12} />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="finale-col">
                <h3>{t.footerColEcosystem}</h3>
                <ul>
                  {ECOSYSTEM_LINKS.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} target="_blank" rel="noopener noreferrer">
                        <span>{link.label}</span>
                        <ArrowUpRight size={12} />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="finale-legal">
              <span>{t.footerDisclaimer}</span>
              <span className="finale-legal-origin">
                <ArsvineMark size={14} />
                <span>maasp.arsvine.com / {release.version}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
