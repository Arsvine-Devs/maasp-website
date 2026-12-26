# Repository map

| Boundary                                                                       | Owner                                                        |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| App shell, theme/locale state, SSR-safe OS gating                              | `src/App.tsx`, `src/main.tsx`, `src/entry-server.tsx`        |
| Shared 4-scene metadata and opacity definitions                                | `src/lib/scenes.ts`                                          |
| Platform detection, release manifest validation                                | `src/lib/platform.ts`, `src/lib/release.ts`                  |
| Copy and bilingual strings (describes upstream AGPL-3.0 MaaSilverPalace app)   | `src/i18n.ts`                                                |
| Deck navigation, GSAP transitions, wheel/touch/keyboard, magnetic micro-follow | `src/hooks/useDeckNavigation.ts`                             |
| Windows-only download vs GitHub action button                                  | `src/components/PrimaryAction.tsx`                           |
| Shared chrome (`CustomCursor`, header, rail, pager, menu, shared links)        | `src/components/DeckChrome.tsx`                              |
| Scene markup (`HeroScene`, `ModulesScene`, `InterfaceScene`, `DownloadScene`)  | `src/components/SceneSections.tsx`                           |
| Modular gradient-free stylesheets                                              | `src/styles/{index.css, tokens.css, chrome.css, scenes.css}` |
| Live 3D WebGL halftone stage and character rig                                 | `src/scene/`                                                 |
| Site config, offline 3D asset conversion, and font subsetting                  | `config/`, `scripts/`                                        |
| Contract and static invariant tests                                            | `tests/site.test.mjs`                                        |

This website repository (`maasp-website`) stays licensed under **MIT**; the linked upstream **MaaSilverPalace** desktop application is licensed under **AGPL-3.0**. The website build writes `dist/`.
