# MaaSilverPalace Website (`maasp.arsvine.com`)

Arsvine 站点体系下的 **MaaSilverPalace** 单页面官网与便携版下载站。

- 线上域名：`https://maasp.arsvine.com`
- 统一字体 CDN：`https://cdn.arsvine.com`
- 安装包分发：`https://dl.arsvine.com/maasp/`（私有 Cloudflare R2 桶 `arsvine-releases`，仅保留最新版本，由限流网关 Worker `worker/src/index.mjs` 统一对外服务）
- 月度配额状态：`https://dl.arsvine.com/maasp/quota`
- 免费档熔断：D1 库 `arsvine-release-quota` 按 UTC 月累计出站字节与请求数；达到 **8 GiB** 或 **50 万次请求**（或 D1 不可用时 fail-closed）立即停止读取 R2，`/maasp/latest.json` 返回 `503` 使前端自动回退至 GitHub Releases，`.zip` / `SHA256SUMS.txt` 直接 `302` 重定向至 GitHub Releases。
- 技术栈：Vite 8、React 19、TypeScript、SSR 预渲染、`@arsvine/site-config`

## 本地开发与校验

```bash
pnpm install
pnpm dev
pnpm check
```

## 同步最新版本到 Cloudflare R2

方式一：通过 Worker 网关 `POST https://dl.arsvine.com/_admin/sync`（需先在 Worker secrets 设置 `SYNC_TOKEN`，默认未设置即锁定关闭）直接从 GitHub Releases 流式写入 R2。

方式二：配置环境变量 `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`（可选 `R2_BUCKET`、`R2_PUBLIC_ORIGIN`、`R2_PREFIX`）后运行：

```bash
node scripts/sync-r2-release.mjs \
  --zip path/to/MaaSilverPalace-win-x86_64-YYYYMMDD.zip \
  --sums path/to/SHA256SUMS.txt \
  --version YYYYMMDD
```

脚本会校验存储上限（8 GiB）、通过 R2 S3 API（AWS SigV4）上传新归档、`SHA256SUMS.txt` 与 `latest.json`，并清理同前缀下的旧版本压缩包。
