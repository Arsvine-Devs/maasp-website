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
    headerDownload: '下载便携版',
    headerGithub: 'GitHub',
    menuLinks: [
      { id: 'hero', label: '概览', meta: '01' },
      { id: 'modules', label: '核心模块', meta: '02' },
      { id: 'interface', label: '界面与护栏', meta: '03' },
      { id: 'download', label: '获取与致谢', meta: '04' },
    ],
    heroHeadline: '《白银之城》自动化助手，\n一键接管日常。',
    heroBody: '基于 MaaFramework 6.0 与非侵入式后台交互。解压即用，零 Python 环境配置。',
    heroCtaDownload: '下载',
    heroCtaGithub: '查看 GitHub',
    heroNonWinNote: '当前版本仅提供 Windows x64 便携版图形界面。',
    copySha: '复制 SHA-256',
    copiedSha: '已复制',
    sumsLabel: '校验文件',
    splitTopTitle: '解压即用，\n零 Python 环境。',
    splitTopSteps: [
      { num: '01', text: '解压便携包至简短英文路径（如 D:\\MaaSilverPalace）' },
      { num: '02', text: '保持《白银之城》16:9 窗口化运行（推荐 720p / 1080p）' },
      { num: '03', text: '以管理员身份启动 MaaSilverPalace.exe，首次运行自动补全组件后开始任务' },
    ],
    splitBottomTitle: '默认零付费触碰，\n按需掌控精力与日程。',
    splitBottomGuards: [
      '原生支持官服、B 服与国际服，提供日常一条龙、快捷领奖与战斗预设。',
      '物理隔离删除邮件、付费解锁行令、右上角 + 充值与补体弹窗。',
      '菜单与小游戏全程后台不抢鼠标；3D 战斗结束自动解除置顶。',
      '采用 AGPL-3.0 协议开源，欢迎查阅源码、反馈问题与参与共建。',
    ],
    previewTabZh: '简体中文',
    previewTabEn: 'English',
    previewAltZh: 'MaaSilverPalace 简体中文 MXU 图形界面预览',
    previewAltEn: 'MaaSilverPalace 英文 MXU 图形界面预览',
    previewBadge: 'MXU 便携图形界面',
    modulesLabel: '核心模块',
    modulesTitle: '按域隔离，按需勾选。',
    modules: [
      {
        index: '01',
        title: '日常一条龙',
        tag: '默认开启',
        summary: '启动进游与月卡弹窗、邮件一键领取、产业收益、漫游活跃 20–100 与行令免费档位。',
      },
      {
        index: '02',
        title: '悬赏缉录',
        tag: '零精力 / 可选',
        summary: '经万事公契栏自动接取前置子节点、解锁大悬赏并战斗领奖返回。',
      },
      {
        index: '03',
        title: '希尔伯特旅馆',
        tag: '零精力 / 可选',
        summary: '自动登记入住、以简化战斗清理房间、选择催化剂并保存进度退出。',
      },
      {
        index: '04',
        title: '红藤秘弈',
        tag: '默认领奖',
        summary: '高速求解与实时状态追踪，覆盖难度 I–VIII、多角色卡组与红藤之末。',
      },
      {
        index: '05',
        title: '咖啡工坊',
        tag: '默认领奖',
        summary: '零 OCR 高速模板匹配配料，完成营业后自动返回大世界。',
      },
      {
        index: '06',
        title: '历练清体力',
        tag: '按需开启',
        summary: '覆盖 24 座精力副本；进战快照并切换简化模式与小地图方向，退出自动还原。',
      },
    ],
    footerTitle: '一键托管，\n即刻启程。',
    footerDownload: '下载 Windows 便携版',
    footerGithub: '在 GitHub 查看',
    footerColProject: '项目',
    footerColEcosystem: 'Arsvine 站点',
    footerReleases: '发布页',
    footerIssues: '问题反馈',
    footerLicense: 'AGPL-3.0',
    footerDisclaimer: '非官方开源项目，与《白银之城》官方无隶属关系。',
    footerNote: '仅提供 Windows x64 便携版图形界面。',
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
      { id: 'modules', label: 'Modules', meta: '02' },
      { id: 'interface', label: 'Interface & Safety', meta: '03' },
      { id: 'download', label: 'Get MaaSP', meta: '04' },
    ],
    heroHeadline: 'Silver Palace automation,\nquietly on autopilot.',
    heroBody:
      'Built on MaaFramework 6.0 and non-intrusive background control. Extract and run with zero Python setup.',
    heroCtaDownload: 'Download',
    heroCtaGithub: 'View GitHub',
    heroNonWinNote: 'This build ships as a Windows x64 portable GUI only.',
    copySha: 'Copy SHA-256',
    copiedSha: 'Copied',
    sumsLabel: 'Checksums',
    splitTopTitle: 'Extract and run.\nZero Python setup.',
    splitTopSteps: [
      { num: '01', text: 'Unzip to a short path such as D:\\MaaSilverPalace' },
      { num: '02', text: 'Keep Silver Palace in a 16:9 window (720p / 1080p)' },
      {
        num: '03',
        text: 'Run MaaSilverPalace.exe as Administrator; online build fetches runtime automatically',
      },
    ],
    splitBottomTitle: 'Zero paid clicks,\nfull control over stamina & dailies.',
    splitBottomGuards: [
      'Supports Official CN, Bilibili CN, and Global with ready-to-run presets.',
      'Hard isolation from Delete Mail, paid pass unlocks, and top-up + icons.',
      'Background input for menus & minigames; clears TOPMOST after combat.',
      'Open source under AGPL-3.0; inspect the source, report issues, or contribute.',
    ],
    previewTabZh: '简体中文',
    previewTabEn: 'English',
    previewAltZh: 'MaaSilverPalace Simplified Chinese MXU desktop GUI',
    previewAltEn: 'MaaSilverPalace English MXU desktop GUI',
    previewBadge: 'MXU Portable GUI',
    modulesLabel: 'Modules',
    modulesTitle: 'Isolated domains, explicit opt-in.',
    modules: [
      {
        index: '01',
        title: 'Daily Routine',
        tag: 'Enabled',
        summary: 'Start game, monthly card, mail, estate income, todo milestones, and free pass.',
      },
      {
        index: '02',
        title: 'Bounties',
        tag: '0 Stamina',
        summary: 'Clears prerequisite sub-nodes, defeats the main bounty, and claims rewards.',
      },
      {
        index: '03',
        title: 'Hilbert Hotel',
        tag: '0 Stamina',
        summary: 'Checks in, clears rooms with simplified combat, saves progress, and exits.',
      },
      {
        index: '04',
        title: 'Scarlet Gambit',
        tag: 'Claim default',
        summary:
          'Fast solver & live tracker across Difficulties I–VIII, 6 character decks, and Finale.',
      },
      {
        index: '05',
        title: 'Coffeehouse',
        tag: 'Claim default',
        summary: 'Zero-OCR template matching for fast serving with clean world return.',
      },
      {
        index: '06',
        title: 'Trials Combat',
        tag: 'Opt-in',
        summary: '24 stamina stages; snapshots settings & restores Simplified/Minimap on exit.',
      },
    ],
    footerTitle: 'Put dailies\non autopilot.',
    footerDownload: 'Download for Windows',
    footerGithub: 'View on GitHub',
    footerColProject: 'Project',
    footerColEcosystem: 'Arsvine Sites',
    footerReleases: 'Releases',
    footerIssues: 'Issues',
    footerLicense: 'AGPL-3.0',
    footerDisclaimer: 'Unofficial open-source project, not affiliated with Silver Palace.',
    footerNote: 'Windows x64 portable GUI only.',
    prevSceneLabel: 'Previous scene',
    nextSceneLabel: 'Next scene',
  },
};
