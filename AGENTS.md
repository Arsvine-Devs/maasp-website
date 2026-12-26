# MaaSilverPalace Website

Static download portal for `maasp.arsvine.com`, plugged into Arsvine Platform (`site.yaml`, `cdn.arsvine.com`, `@arsvine/config`, `@arsvine/sdk`, `@arsvine/web-kit`). See [INDEX.md](INDEX.md) for the module ownership map.

## Module Boundaries

- `src/App.tsx`: thin shell wiring `useDeckNavigation`, `WebGLStage`, `DeckChrome`, and `SceneSections`.
- `src/lib/scenes.ts`: single source of truth for the 4-scene deck order (`hero`, `modules`, `interface`, `download`) and opacity flags.
- `src/hooks/useDeckNavigation.ts`: GSAP transitions, hash sync, wheel/touch/keyboard navigation, and `.magnetic` interactions.
- `src/components/PrimaryAction.tsx`, `src/components/DeckChrome.tsx`, `src/components/SceneSections.tsx`: reusable CTA gating, shared chrome/links, and individual scene views.
- `src/styles/{index.css, tokens.css, chrome.css, scenes.css}`: modular stylesheets keeping flat tokens and zero native scrollbars.
- `src/scene/`: live Three.js halftone stage and rig (isolated from UI chrome).

## Invariants

- **Licenses**: This `maasp-website` repository stays **MIT**. The linked upstream **MaaSilverPalace** desktop application described in `src/i18n.ts` is **AGPL-3.0** (`MITNC` references are forbidden).
- **Zero CSS gradients**: `linear-gradient`, `radial-gradient`, `conic-gradient`, and `repeating-*-gradient` are forbidden across all `src/**/*.css` and built `dist/assets/*.css` files.
- **Windows-only download gating**: Only desktop Windows clients may render `data-testid="windows-download-btn"` (`src/lib/platform.ts`, SSR defaults to `'other'`). Non-Windows clients see only the GitHub link.
- Keep `pnpm-lock.yaml` synchronized and run `pnpm check` before committing.
- Never commit `dist/`, `node_modules/`, `__pycache__/`, `*.pyc`, or `.winc/`.
