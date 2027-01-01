import { site } from '../config/site.mjs';

export type Locale = 'zh-CN' | 'en';

export interface ModuleItem {
  readonly index: string;
  readonly title: string;
  readonly tag: string;
  readonly summary: string;
}

export interface SiteCopy {
  readonly menuLabel: string;
  readonly closeLabel: string;
  readonly switchLocale: string;
  readonly switchThemeLight: string;
  readonly switchThemeDark: string;
  readonly headerDownload: string;
  readonly headerGithub: string;
  readonly menuLinks: readonly { id: string; label: string; meta: string }[];
  readonly heroHeadline: string;
  readonly heroBody: string;
  readonly heroCtaDownload: string;
  readonly heroCtaGithub: string;
  readonly ctaMirrorChyan: string;
  readonly heroNonWinNote: string;
  readonly copySha: string;
  readonly copiedSha: string;
  readonly sumsLabel: string;
  readonly splitTopTitle: string;
  readonly splitTopSteps: readonly { num: string; text: string }[];
  readonly splitBottomTitle: string;
  readonly splitBottomGuards: readonly string[];
  readonly previewTabZh: string;
  readonly previewTabEn: string;
  readonly previewAltZh: string;
  readonly previewAltEn: string;
  readonly previewBadge: string;
  readonly modulesLabel: string;
  readonly modulesTitle: string;
  readonly modules: readonly ModuleItem[];
  readonly footerTitle: string;
  readonly footerDownload: string;
  readonly footerGithub: string;
  readonly footerColProject: string;
  readonly footerColEcosystem: string;
  readonly footerMirrorChyan: string;
  readonly footerMirrorChyanUrl: string;
  readonly footerReleases: string;
  readonly footerIssues: string;
  readonly footerLicense: string;
  readonly footerDisclaimer: string;
  readonly footerNote: string;
  readonly prevSceneLabel: string;
  readonly nextSceneLabel: string;
}

export const copy: Record<Locale, SiteCopy> = {
  'zh-CN': {
    menuLabel: '菜单',
    closeLabel: '关闭',
    switchLocale: 'EN',
    switchThemeLight: '切换至浅色界面',
    switchThemeDark: '切换至深色界面',
    headerDownload: '下载安装版',
    headerGithub: 'GitHub',
    menuLinks: [
      { id: 'hero', label: '概览', meta: '01' },
      { id: 'modules', label: '核心玩法', meta: '02' },
      { id: 'interface', label: '上手与保障', meta: '03' },
      { id: 'download', label: '获取与社区', meta: '04' },
    ],
    heroHeadline: '《白银之城》挂机助手，\n日常、小游戏与开荒一站搞定。',
    heroBody:
      '下载安装即用，官服、B 服与国际服全支持；日常清体、红藤打牌、咖啡出餐与主线开荒全都内置。',
    heroCtaDownload: '下载',
    heroCtaGithub: '查看 GitHub',
    ctaMirrorChyan: 'Mirror酱 CDK 下载',
    heroNonWinNote:
      '官网直链默认提供 Windows 安装版；Linux、macOS 与离线完整包可前往 GitHub Releases 或 Mirror酱 获取。',
    copySha: '复制 SHA-256',
    copiedSha: '已复制',
    sumsLabel: '校验文件',
    splitTopTitle: '下载安装即用，\n三步开始挂机。',
    splitTopSteps: [
      {
        num: '01',
        text: '解压到不含中文的路径（如 D:\\MaaSilverPalace），运行 MaaSilverPalace-Setup.exe',
      },
      { num: '02', text: '把《白银之城》设为 16:9 窗口模式（推荐 720p / 1080p）' },
      {
        num: '03',
        text: '安装完成后，右键管理员打开 MaaSilverPalace.exe，选一套预设点击开始即可',
      },
    ],
    splitBottomTitle: '后台安静运行，\n不碰充值抽卡与回体药。',
    splitBottomGuards: [
      '内置「日常一条龙 / 小游戏专刷 / 开荒辅助」三套预设，官服、B 服、国际服通用。',
      '不改游戏内存，屏蔽充值、礼包与抽卡界面；补体力与补空闲行程默认关闭。',
      '菜单日常与小游戏全程后台不抢鼠标；3D 战斗结束自动归还窗口焦点。',
      '支持 Mirror酱 一键自动更新，AGPL-3.0 开源免费，交流 QQ 群 1125166753。',
    ],
    previewTabZh: '简体中文',
    previewTabEn: 'English',
    previewAltZh: 'MaaSilverPalace 简体中文桌面界面预览',
    previewAltEn: 'MaaSilverPalace 英文桌面界面预览',
    previewBadge: '桌面图形界面',
    modulesLabel: '核心玩法',
    modulesTitle: '日常到小游戏，按需自由勾选。',
    modules: [
      {
        index: '01',
        title: '日常一条龙',
        tag: '开箱即用',
        summary:
          '自动进游、B 服登录暂停等待、领月卡、签到、邮件、产业、漫游 20–100、行令免费档位与探索成就。',
      },
      {
        index: '02',
        title: '发报 · 赠礼 · 商港',
        tag: '免费资源',
        summary: '每日发报领银币、自动给同谋送喜欢礼物、按白名单与银币保底线兑换银河商港素材。',
      },
      {
        index: '03',
        title: '红藤秘弈',
        tag: '自动打牌推图',
        summary: '覆盖难度 I–VIII、6 角色与红藤之末；自动选最高难度，支持全角色连续推图。',
      },
      {
        index: '04',
        title: '咖啡工坊',
        tag: '日常 + 峰值',
        summary: '自动选最高已解锁关卡，配料、控火候与打奶泡一气呵成，可选不领奖只刷活跃。',
      },
      {
        index: '05',
        title: '历练清体力',
        tag: '24 座副本',
        summary: '支持培养目标、体力保留下限与双倍自动降单倍，打完自动还原原有游戏设置。',
      },
      {
        index: '06',
        title: '悬赏缉录',
        tag: '零体力',
        summary: '公契栏自动接单、清前置战斗与线索观察，打完大悬赏领奖返回大世界。',
      },
      {
        index: '07',
        title: '希尔伯特旅馆',
        tag: '肉鸽周常',
        summary: '自动入馆清房、选催化剂与礼宾卡，完成目标房间数后按「保留进度」安全离开。',
      },
      {
        index: '08',
        title: '一键开荒辅助',
        tag: '电脑 + 手机',
        summary: '中英文自动跳过剧情与翻页教程，Windows 端额外支持自动钩索、按 F 交互与战斗辅助。',
      },
    ],
    footerTitle: '挂上日常，\n腾出时间玩游戏。',
    footerDownload: '下载 Windows 安装版',
    footerGithub: '在 GitHub 查看',
    footerColProject: '项目',
    footerColEcosystem: 'Arsvine 站点',
    footerMirrorChyan: 'Mirror酱高速下载',
    footerMirrorChyanUrl: site.mirrorChyanZhUrl,
    footerReleases: '发布页',
    footerIssues: '问题反馈',
    footerLicense: 'AGPL-3.0',
    footerDisclaimer: '非官方开源项目，与《白银之城》官方无隶属关系。',
    footerNote: '支持 Windows / Linux / macOS；官网直链默认提供 Windows 安装版。',
    prevSceneLabel: '上一页',
    nextSceneLabel: '下一页',
  },
  en: {
    menuLabel: 'Menu',
    closeLabel: 'Close',
    switchLocale: '中文',
    switchThemeLight: 'Switch to light surface',
    switchThemeDark: 'Switch to dark surface',
    headerDownload: 'Download',
    headerGithub: 'GitHub',
    menuLinks: [
      { id: 'hero', label: 'Overview', meta: '01' },
      { id: 'modules', label: 'Features', meta: '02' },
      { id: 'interface', label: 'Setup & Safety', meta: '03' },
      { id: 'download', label: 'Get MaaSP', meta: '04' },
    ],
    heroHeadline: 'Silver Palace automation,\nquietly on autopilot.',
    heroBody:
      'Download, install, and run on Official CN, Bilibili CN, and Global — dailies, Scarlet Gambit, Coffeehouse, combat, and story assist built in.',
    heroCtaDownload: 'Download',
    heroCtaGithub: 'View GitHub',
    ctaMirrorChyan: 'MirrorChyan CDK',
    heroNonWinNote:
      'Direct download serves the Windows online installer; grab Linux, macOS, and offline archives on GitHub Releases or MirrorChyan.',
    copySha: 'Copy SHA-256',
    copiedSha: 'Copied',
    sumsLabel: 'Checksums',
    splitTopTitle: 'Install and run\nin three quick steps.',
    splitTopSteps: [
      {
        num: '01',
        text: 'Extract to a short path such as D:\\MaaSilverPalace and run MaaSilverPalace-Setup.exe',
      },
      { num: '02', text: 'Keep Silver Palace in a 16:9 window (720p / 1080p)' },
      {
        num: '03',
        text: 'Once installed, run MaaSilverPalace.exe as Administrator, pick a preset, and click Start',
      },
    ],
    splitBottomTitle: 'Quiet background runs,\nzero top-ups or gacha clicks.',
    splitBottomGuards: [
      'Ships with Daily Routine, Minigames, and Prologue Assist presets for Official CN, Bilibili, and Global.',
      'Never modifies game memory; blocks top-ups, bundles, and gacha with refill items off by default.',
      'Menus and minigames run in the background without stealing your mouse; 3D combat restores focus afterward.',
      'One-click incremental updates via MirrorChyan; free and open source under AGPL-3.0.',
    ],
    previewTabZh: '简体中文',
    previewTabEn: 'English',
    previewAltZh: 'MaaSilverPalace Simplified Chinese desktop GUI',
    previewAltEn: 'MaaSilverPalace English desktop GUI',
    previewBadge: 'Desktop GUI',
    modulesLabel: 'Features',
    modulesTitle: 'From dailies to minigames, toggle what you need.',
    modules: [
      {
        index: '01',
        title: 'Daily Routine',
        tag: 'Ready',
        summary:
          'Client start, Bilibili login wait, monthly card, check-ins, mail, estate, Roam Todo, free pass, and milestones.',
      },
      {
        index: '02',
        title: 'Newspaper · Gift · Trade',
        tag: 'Free Silver',
        summary:
          'Daily Newspaper, liked-gift Accomplice Gifting, and whitelisted Silver-only Trade Port exchange.',
      },
      {
        index: '03',
        title: 'Scarlet Gambit',
        tag: 'Auto Solver',
        summary:
          'Difficulties I–VIII, 6 character decks, and Finale with Auto MAX difficulty and all-character climb.',
      },
      {
        index: '04',
        title: 'Coffeehouse',
        tag: 'Daily + Peak',
        summary:
          'Auto MAX stage selection, automatic serving and Heat/Foam QTE, with optional Skip Rewards.',
      },
      {
        index: '05',
        title: 'Trials Combat',
        tag: '24 Stages',
        summary:
          'Build Target, stamina reserve floor, 2x-to-1x fallback, and restores in-game settings on exit.',
      },
      {
        index: '06',
        title: 'Bounties',
        tag: '0 Stamina',
        summary:
          'Takes board posters, clears combat and clue-observation sub-nodes, defeats the Big Bounty, and claims rewards.',
      },
      {
        index: '07',
        title: 'Hilbert Hotel',
        tag: 'Roguelike',
        summary:
          'Enters directly, clears rooms, picks catalysts & courtesy cards, and exits via Save Progress.',
      },
      {
        index: '08',
        title: 'Prologue Assist',
        tag: 'PC + Mobile',
        summary:
          'Bilingual CN/EN story skip and tutorial turning across platforms, plus Windows grapple, interact, and combat.',
      },
    ],
    footerTitle: 'Put dailies\non autopilot.',
    footerDownload: 'Download for Windows',
    footerGithub: 'View on GitHub',
    footerColProject: 'Project',
    footerColEcosystem: 'Arsvine Sites',
    footerMirrorChyan: 'MirrorChyan',
    footerMirrorChyanUrl: site.mirrorChyanEnUrl,
    footerReleases: 'Releases',
    footerIssues: 'Issues',
    footerLicense: 'AGPL-3.0',
    footerDisclaimer: 'Unofficial open-source project, not affiliated with Silver Palace.',
    footerNote:
      'Windows / Linux / macOS supported; direct download serves the Windows online installer.',
    prevSceneLabel: 'Previous scene',
    nextSceneLabel: 'Next scene',
  },
};
