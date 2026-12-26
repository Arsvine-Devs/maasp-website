import { ArrowRight, ArrowUpRight, Download } from 'lucide-react';
import { site } from '../../config/site.mjs';
import type { SiteCopy } from '../i18n';
import type { ReleaseMetadata } from '../lib/release';
import { resolveDownloadHref } from '../lib/release';

export type PrimaryActionVariant = 'header' | 'hero' | 'finale';

interface PrimaryActionProps {
  variant: PrimaryActionVariant;
  isWindows: boolean;
  release: ReleaseMetadata;
  t: SiteCopy;
}

export function PrimaryAction({ variant, isWindows, release, t }: PrimaryActionProps) {
  const downloadHref = resolveDownloadHref(release, { useGate: true });

  if (variant === 'header') {
    return isWindows ? (
      <a
        href={downloadHref}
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
    );
  }

  const isHero = variant === 'hero';
  return isWindows ? (
    <a
      href={downloadHref}
      download={release.filename}
      className="hero-cta-pill magnetic"
      data-testid={isHero ? 'windows-download-btn' : undefined}
    >
      <span>{isHero ? t.heroCtaDownload : t.footerDownload}</span>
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
      data-testid={isHero ? 'github-link-btn' : undefined}
    >
      <span>{isHero ? t.heroCtaGithub : t.footerGithub}</span>
      <span className="hero-cta-icon" data-icon="arrow" aria-hidden="true">
        <ArrowRight size={16} />
      </span>
    </a>
  );
}
