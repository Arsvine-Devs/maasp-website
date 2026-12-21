# MaaSilverPalace Website (`maasp.arsvine.com`)

Arsvine 站点体系下的 **MaaSilverPalace** 单页面官网与便携版下载站。

- 线上域名：`https://maasp.arsvine.com`
- 统一下载与字体 CDN：`https://cdn.arsvine.com/media/maasp/`（仅保留最新版本镜像）
- 技术栈：Vite 8、React 19、TypeScript、SSR 预渲染、`@arsvine/site-config`

## 本地开发与校验

```bash
pnpm install
pnpm dev
pnpm check
```

## 同步最新版本到 VPS CDN

```bash
node scripts/sync-vps-release.mjs \
  --zip path/to/MaaSilverPalace-win-x86_64-YYYYMMDD.zip \
  --sums path/to/SHA256SUMS.txt \
  --version YYYYMMDD
```

脚本会原子替换 `latest.json`、`SHA256SUMS.txt` 与对应压缩包，并清理旧版本归档。
