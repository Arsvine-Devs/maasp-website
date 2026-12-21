export type Locale = 'zh-CN' | 'en';

export interface CapabilityItem {
  index: string;
  title: string;
  tag: string;
  summary: string;
}

export interface SiteCopy {
  brandSub: string;
  nav: {
    capabilities: string;
    preview: string;
    start: string;
    guardrails: string;
    github: string;
  };
  switchThemeLight: string;
  switchThemeDark: string;
  switchLocale: string;
  eyebrow: string;
  heroTitle: string;
  heroTitleAccent: string;
  heroLead: string;
  downloadBtn: string;
  downloadSub: string;
  githubBtn: string;
  githubPrimaryBtn: string;
  nonWindowsNote: string;
  mirrorNote: string;
  copySha: string;
  copiedSha: string;
  sumsLabel: string;
  plateCaption: string;
  plateMeta: readonly [string, string, string];
  previewEyebrow: string;
  previewTitle: string;
  previewLead: string;
  previewTabZh: string;
  previewTabEn: string;
  previewAltZh: string;
  previewAltEn: string;
  previewBadge: string;
  capabilitiesEyebrow: string;
  capabilitiesTitle: string;
  capabilitiesLead: string;
  capabilities: readonly CapabilityItem[];
  startEyebrow: string;
  startTitle: string;
  steps: readonly { num: string; title: string; detail: string }[];
  guardEyebrow: string;
  guardTitle: string;
  guards: readonly { title: string; detail: string }[];
  footerNote: string;
  footerEcosystem: string;
  footerProject: string;
  footerIssues: string;
  footerReleases: string;
  footerLicense: string;
  footerRights: string;
}

export const copy: Record<Locale, SiteCopy> = {
  'zh-CN': {
    brandSub: 'Arsvine',
    nav: {
      capabilities: '功能',
      preview: '界面',
      start: '上手',
      guardrails: '护栏',
      github: 'GitHub',
    },
    switchThemeLight: '切换到浅色模式',
    switchThemeDark: '切换到深色模式',
    switchLocale: 'EN',
    eyebrow: '《白银之城》自动化 · 实验性正式版',
    heroTitle: '白银城里的日常，',
    heroTitleAccent: '交给工具。',
    heroLead:
      '基于 MaaFramework 6.0 与图像识别的非侵入式开源助手。解压即用，无需安装 Python，一键托管日常、小游戏与有界战斗。',
    downloadBtn: '下载 Windows 便携版',
    downloadSub: 'Win x64 · 便携免安装',
    githubBtn: '查看 GitHub',
    githubPrimaryBtn: '在 GitHub 查看项目',
    nonWindowsNote: '当前版本仅提供 Windows x64 便携版图形界面；请在 Windows 电脑下载运行。',
    mirrorNote: '由 Arsvine VPS 镜像直连 · 仅保留最新版本',
    copySha: '复制 SHA-256',
    copiedSha: '已复制',
    sumsLabel: '校验文件',
    plateCaption: 'SILVER PALACE · ARCHIVAL EDITION',
    plateMeta: ['MaaFramework 6.0', 'MXU GUI', 'MITNC-1.0'],
    previewEyebrow: '01 · 图形界面',
    previewTitle: '单语界面，开箱即选。',
    previewLead:
      '基于 MXU 构建，支持纯简体中文与纯英文独立切换，零双语混排。所有常用任务提供预设标签页、拖拽排序与独立开关。',
    previewTabZh: '简体中文界面',
    previewTabEn: 'English UI',
    previewAltZh: 'MaaSilverPalace 简体中文图形界面预览',
    previewAltEn: 'MaaSilverPalace 英文图形界面预览',
    previewBadge: '零环境便携版',
    capabilitiesEyebrow: '02 · 核心能力',
    capabilitiesTitle: '日常与玩法模块一览。',
    capabilitiesLead: '从日常收取到小游戏求解，每项能力按域隔离、按需勾选。',
    capabilities: [
      {
        index: '01',
        title: '日常一条龙',
        tag: '默认开启',
        summary:
          '启动进游（含月卡弹窗）、邮件一键领取、产业收益、城中漫游活跃与 20 至 100 档位、侦探行令免费档位奖励。',
      },
      {
        index: '02',
        title: '悬赏缉录',
        tag: '零精力 · 可选',
        summary: '经万事公契栏自动接取前置子节点、解锁大悬赏、战斗领奖后干净返回大世界。',
      },
      {
        index: '03',
        title: '希尔伯特旅馆',
        tag: '零精力 · 可选',
        summary: '自动登记入住、以简化战斗清理房间、选择催化剂与礼宾卡并安全保存进度退出。',
      },
      {
        index: '04',
        title: '红藤秘弈',
        tag: '默认跳过领奖',
        summary:
          '完整对局求解器，覆盖难度 I 至 VIII、多角色卡组及「红藤之末」，默认零空闲行程消耗。',
      },
      {
        index: '05',
        title: '咖啡工坊',
        tag: '默认跳过领奖',
        summary: '零 OCR 高速模板匹配配料，自动完成目标局数营业后返回大世界，默认零空闲行程消耗。',
      },
      {
        index: '06',
        title: '历练清体力',
        tag: '显式开启',
        summary:
          '覆盖 5 大分类 24 座精力副本；进战前自动快照设置并切换简化模式与锁定方向小地图，退出后自动还原。',
      },
    ],
    startEyebrow: '03 · 三步上手',
    startTitle: '解压、开窗、运行。',
    steps: [
      {
        num: '01',
        title: '解压到简短路径',
        detail:
          '下载便携包后解压到如 D:\\MaaSilverPalace 等英文短路径，无需安装 Python 或额外依赖。',
      },
      {
        num: '02',
        title: '保持 16:9 窗口化',
        detail: '启动《白银之城》PC 客户端（推荐 1280×720 或 1920×1080 窗口），运行期间勿最小化。',
      },
      {
        num: '03',
        title: '以管理员运行',
        detail:
          '右键以管理员身份启动 MaaSilverPalace.exe，保持「后台窗口（推荐）」，选择窗口并点击开始任务。',
      },
    ],
    guardEyebrow: '04 · 安全护栏',
    guardTitle: '克制且透明的默认行为。',
    guards: [
      {
        title: '零精力与零空闲行程默认',
        detail:
          '历练清体力默认关闭，红藤秘弈与咖啡工坊默认设为「跳过并退出」，资源消耗须显式确认。',
      },
      {
        title: '物理隔离付费入口',
        detail: '严格避开删除邮件、付费解锁行令、右上角 + 充值按钮及补体确认弹窗。',
      },
      {
        title: '后台优先，不锁置顶',
        detail:
          '日常收取与小游戏全程后台截图点击不抢鼠标；3D 战斗短暂接管前景后自动归还并解除窗口置顶。',
      },
      {
        title: 'MITNC-1.0 开源协议',
        detail:
          '保留 MIT 自由使用条款并排除 Anthropic / Claude 参与或使用；上游组件保留各自原许可。',
      },
    ],
    footerNote: '基于图像识别与非侵入式后台交互，仅提供 Windows x64 便携版图形界面。',
    footerEcosystem: 'Arsvine 站点',
    footerProject: '项目',
    footerIssues: '问题反馈',
    footerReleases: 'GitHub 发布页',
    footerLicense: 'MITNC-1.0 协议',
    footerRights: '非官方开源项目，与《白银之城》官方无隶属关系。',
  },
  en: {
    brandSub: 'Arsvine',
    nav: {
      capabilities: 'Features',
      preview: 'Interface',
      start: 'Setup',
      guardrails: 'Safety',
      github: 'GitHub',
    },
    switchThemeLight: 'Switch to light mode',
    switchThemeDark: 'Switch to dark mode',
    switchLocale: '中文',
    eyebrow: 'SILVER PALACE AUTOMATION · EXPERIMENTAL RELEASE',
    heroTitle: 'Daily work in Silver Palace,',
    heroTitleAccent: 'quietly handled.',
    heroLead:
      'Open-source automation powered by MaaFramework 6.0 and computer vision. Extract and run with zero Python setup across dailies, minigames, and bounded combat.',
    downloadBtn: 'Download for Windows',
    downloadSub: 'Win x64 · Portable GUI',
    githubBtn: 'View on GitHub',
    githubPrimaryBtn: 'View on GitHub',
    nonWindowsNote:
      'This build targets Windows x64 portable GUI only. Open this page on a Windows PC to download.',
    mirrorNote: 'Direct Arsvine VPS mirror · Latest build only',
    copySha: 'Copy SHA-256',
    copiedSha: 'Copied',
    sumsLabel: 'Checksums',
    plateCaption: 'SILVER PALACE · ARCHIVAL EDITION',
    plateMeta: ['MaaFramework 6.0', 'MXU GUI', 'MITNC-1.0'],
    previewEyebrow: '01 · INTERFACE',
    previewTitle: 'Single-language UI, ready out of the box.',
    previewLead:
      'Built on MXU with pure Simplified Chinese and English interfaces—no mixed bilingual labels. Includes preset tabs, drag-and-drop ordering, and per-task toggles.',
    previewTabZh: 'Simplified Chinese',
    previewTabEn: 'English UI',
    previewAltZh: 'MaaSilverPalace Simplified Chinese desktop GUI preview',
    previewAltEn: 'MaaSilverPalace English desktop GUI preview',
    previewBadge: 'Zero-setup portable',
    capabilitiesEyebrow: '02 · CAPABILITIES',
    capabilitiesTitle: 'Built for dailies and core modes.',
    capabilitiesLead:
      'Isolated modules with explicit opt-in controls for every stamina or Free Time action.',
    capabilities: [
      {
        index: '01',
        title: 'Daily Routine',
        tag: 'Enabled',
        summary:
          'Start game with monthly card handling, claim mail, estate income, roam todo tasks & 20–100 milestones, and free Detective Pass rewards.',
      },
      {
        index: '02',
        title: 'Bounties',
        tag: '0 Stamina · Opt-in',
        summary:
          'Navigates the bounty board, clears prerequisite sub-nodes, defeats the main bounty, claims rewards, and returns to the world.',
      },
      {
        index: '03',
        title: 'Hilbert Hotel',
        tag: '0 Stamina · Opt-in',
        summary:
          'Checks in, clears rooms using fast simplified combat, picks catalysts and courtesy cards, saves progress, and exits cleanly.',
      },
      {
        index: '04',
        title: 'Scarlet Gambit',
        tag: 'Skip rewards default',
        summary:
          'Full strategy solver covering Difficulties I–VIII, 6 character decks, and Scarlet Finale with 0 Free Time spent by default.',
      },
      {
        index: '05',
        title: 'Coffeehouse',
        tag: 'Skip rewards default',
        summary:
          'Zero-OCR template matching for fast order serving that returns cleanly and defaults to skipping Free Time rewards.',
      },
      {
        index: '06',
        title: 'Trials Combat',
        tag: 'Explicit opt-in',
        summary:
          'Covers 24 stamina stages across 5 categories; snapshots game settings, enables Simplified Mode & North-up Minimap, and restores them on exit.',
      },
    ],
    startEyebrow: '03 · QUICK START',
    startTitle: 'Extract, window, run.',
    steps: [
      {
        num: '01',
        title: 'Extract to a short path',
        detail:
          'Unzip the portable bundle to a simple path such as D:\\MaaSilverPalace. No Python or runtime installation required.',
      },
      {
        num: '02',
        title: 'Keep a 16:9 window',
        detail:
          'Launch Silver Palace in 16:9 windowed mode (1280×720 or 1920×1080 recommended) and avoid minimizing it.',
      },
      {
        num: '03',
        title: 'Run as Administrator',
        detail:
          'Start MaaSilverPalace.exe elevated (required by Windows UIPI), select Win32 Background, choose the window, and click Start.',
      },
    ],
    guardEyebrow: '04 · SAFETY',
    guardTitle: 'Conservative defaults by design.',
    guards: [
      {
        title: 'Zero stamina & Free Time defaults',
        detail:
          'Trials Combat ships unchecked; Scarlet Gambit and Coffeehouse default to Skip & Exit until you explicitly opt in.',
      },
      {
        title: 'Paid triggers isolated',
        detail:
          'Hard separation from Delete Mail, paid pass unlocks, top-right + top-up buttons, and stamina refill confirmations.',
      },
      {
        title: 'Background first, no stuck topmost',
        detail:
          'Menus and minigames run in non-intrusive background mode. 3D combat briefly acquires foreground and clears TOPMOST on exit.',
      },
      {
        title: 'MITNC-1.0 License',
        detail:
          'Preserves MIT permissions while excluding Anthropic / Claude participation or use. Upstream libraries keep their original licenses.',
      },
    ],
    footerNote:
      'Powered by image recognition and non-intrusive background control. Windows x64 portable GUI only.',
    footerEcosystem: 'Arsvine Sites',
    footerProject: 'Project',
    footerIssues: 'Issues',
    footerReleases: 'GitHub Releases',
    footerLicense: 'MITNC-1.0 License',
    footerRights: 'Unofficial open-source project, not affiliated with Silver Palace.',
  },
};
