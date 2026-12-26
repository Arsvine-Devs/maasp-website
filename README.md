# MaaSilverPalace Website (`maasp.arsvine.com`)

Arsvine 站点体系下的 **MaaSilverPalace** 单页面官网与便携版下载站，作为静态插件挂载在 Arsvine Platform 之上。

- 线上域名：`https://maasp.arsvine.com`
- 统一资源 CDN：`https://cdn.arsvine.com`
- 安装包分发：`https://dl.arsvine.com/maasp/`（由 `site.yaml` `resources.releases` 声明，Platform 统一同步 `stable` 与 `nightly` 通道至 R2 Custom Domain 并在超限时自动回退至 GitHub Releases）
- 平台表面层：`/_a/theme.css` 与 `@arsvine/web-kit/surface`（`<ArsvineMark />`）
- 技术栈：Vite 8、React 19、TypeScript、SSR 预渲染（`arsvine-site build` `vite-ssr`）、`@arsvine/{config,sdk,web-kit}`

## 本地开发与校验

```bash
pnpm install
pnpm dev
pnpm check
pnpm build
pnpm test
```
