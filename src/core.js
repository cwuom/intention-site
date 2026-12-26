(function (root) {
  'use strict';
  const data = typeof module !== 'undefined' && module.exports
    ? require('./content.json') : root.IntentionData;
  const { projects, locales } = data;
  const language = value => value === 'en' ? 'en' : 'zh';
  const table = locale => locales[language(locale)] || locales.zh || locales.en;
  const t = (key, locale = 'zh') => table(locale)[key] ?? key;

  function getProject(id, locale = 'zh') {
    const project = projects.find(item => item.id === id);
    if (!project) return null;
    const result = { ...project };
    for (const field of ['status', 'tagline', 'summary', 'description', 'features', 'note']) {
      result[field] = t(`p.${id}.${field}`, locale);
    }
    return result;
  }

  function filterProjects(category) {
    return category === 'all' ? [...projects] : projects.filter(item => (item.categories || [item.category]).includes(category));
  }

  function searchCommands(query, locale = 'zh') {
    const sectionKeywords = {
      work: 'projects portfolio 作品 项目 开源',
      route: 'roadmap decisions engineering architecture vocal alignment sync quality 技术路线 路线图 架构 工程化 去人声 歌词 同步 可维护性',
      sound: 'sound listening audio quality bass resampling blind test hearing 听感 音质 低音 伴奏 重采样 盲听',
      research: 'security reverse native protocol 安全 逆向 协议 研究',
      blog: 'blog posts writing essays articles updates log AI TPM attestation 近来 动态 博客 文章 写作 闭环 证书 许愿',
      about: 'profile biography personal 个人 自我 介绍 关于',
      'tech-stack': 'tech call stack skills technologies kernel reverse native 调用栈 技术栈 技能 技术 内核 逆向',
      contact: 'telegram email contact 联系 邮箱 商业 合作 报价 方式'
    };
    const commands = [
      ...['research', 'blog', 'work', 'route', 'sound', 'about', 'tech-stack', 'contact'].map(id => ({
        id, label: t(id === 'contact' ? 'contactNav' : id === 'tech-stack' ? 'stackNav' : id, locale),
        hint: t('cmdGo', locale), keywords: sectionKeywords[id]
      })),
      { id: 'github', label: 'GitHub', hint: '@cwuom ↗', keywords: 'code source 源码' },
      { id: 'telegram', label: 'Telegram', hint: '@ouom_bot ↗', keywords: 'contact 联系' },
      { id: 'blog-site', label: 'blog.kano.kim', hint: t('blogAll', locale), keywords: 'blog posts writing 博客 文章' },
      { id: 'lab', label: t('cmdLab', locale), hint: '28 B', keywords: 'byte bytes hex inspector lab 字节 十六进制' },
      // 只有原样输入才会出现
      { id: 'int3', label: 'int3', hint: '0xCC', keywords: '', secret: ['int3', 'breakpoint', 'debugger', '断点'] },
      { id: 'theme', label: t('cmdTheme', locale), hint: '◐', keywords: 'theme dark light 明暗 主题' },
      { id: 'motion', label: t('cmdMotion', locale), hint: 'Ⅱ', keywords: 'animation motion 动画 动效 暂停' },
      { id: 'language', label: t('cmdLang', locale), hint: '中文 / EN', keywords: 'english chinese language 英文 中文 语言' },
      ...projects.map(item => ({
        id: `project:${item.id}`, label: item.name,
        hint: t(`p.${item.id}.status`, locale), keywords: `${item.category} ${item.tags.join(' ')} ${t(`p.${item.id}.tagline`, locale)}`
      }))
    ];
    const q = String(query ?? '').trim().toLowerCase();
    return commands.filter(item => item.secret ? item.secret.includes(q) : `${item.label} ${item.hint} ${item.keywords}`.toLowerCase().includes(q));
  }

  const api = { projects, locales, getProject, filterProjects, searchCommands, t };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IntentionCore = api;
})(typeof window === 'undefined' ? globalThis : window);
