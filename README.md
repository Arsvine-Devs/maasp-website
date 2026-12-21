# MaaSilverPalace Website (`maasp.arsvine.com`)

Arsvine 站点体系下的 **MaaSilverPalace** 单页面官网与便携版下载站。

- 线上域名：`https://maasp.arsvine.com`
- 统一字体 CDN：`https://cdn.arsvine.com`
- 安装包分发：`https://dl.arsvine.com/maasp/`（Cloudflare R2，仅保留最新版本），未上传前自动回退至 GitHub Releases
- 技术栈：Vite 8、React 19、TypeScript、SSR 预渲染、`@arsvine/site-config`

## 本地开发与校验

```bash
pnpm install
pnpm dev
pnpm check
```

## 同步最新版本到 Cloudflare R2

配置环境变量 `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`（可选 `R2_BUCKET`、`R2_PUBLIC_ORIGIN`、`R2_PREFIX`）后运行：

```bash
node scripts/sync-r2-release.mjs \
  --zip path/to/MaaSilverPalace-win-x86_64-YYYYMMDD.zip \
  --sums path/to/SHA256SUMS.txt \
  --version YYYYMMDD
```

脚本会通过 R2 S3 API（AWS SigV4）上传新归档、`SHA256SUMS.txt` 与 `latest.json`，并清理同前缀下的旧版本压缩包。
