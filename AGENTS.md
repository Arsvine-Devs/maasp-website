# MaaSilverPalace Website

Static download portal for `maasp.arsvine.com`, deployed inside the Arsvine Web platform (`site.yaml`, `cdn.arsvine.com`, `@arsvine/site-config`).

- Keep the visual system flat and gradient-free (`linear-gradient`, `radial-gradient`, and `conic-gradient` are forbidden and checked during build and tests).
- Only desktop Windows clients may render a download button (`src/lib/platform.ts`, SSR defaults to `'other'`). Non-Windows clients see only the GitHub link.
- Keep `pnpm-lock.yaml` synchronized and run `pnpm check` before committing.
- Never commit `dist/` or `node_modules/`.
