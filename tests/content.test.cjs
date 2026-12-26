const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', process.env.SITE_DIR || '_site');
const live = JSON.parse(fs.readFileSync(path.join(root, 'live.json'), 'utf8'));
const core = require('../src/core.js');

test('every project has its own demo, in the same order on both pages', () => {
  const order = ['neri', 'vocal', 'align', 'desktop', 'ono', 'wekit', 'knhv', 'aiguard', 'kantodo', 'macsteward', 'micbypass', 'chiralgrid', 'chiralcaptcha'];
  assert.deepEqual(core.projects.map(project => project.id), order);
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const rendered = [...page.matchAll(/<article class="plate[^"]*" id="project-([\w-]+)"/g)].map(match => match[1]);
    assert.deepEqual(rendered, order, name);
    for (const marker of ['np', 'vs', 'la', 'dk', 'pb', 'wk', 'kn', 'ag', 'kt', 'fc', 'mb', 'cg', 'cc']) {
      assert.match(page, new RegExp(`class="${marker}[" ]`), `${name} ${marker}`);
    }
  }
});
test('chiral demos mark exactly the chiral carbons of their molecules', () => {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const captcha = page.slice(page.indexOf('class="cc"'), page.indexOf('class="cc-foot"'));
  // 2-溴-3-甲基戊烷只有 C2、C3 是手性碳
  assert.deepEqual([...captcha.matchAll(/data-atom="(\d)" data-chiral/g)].map(match => match[1]), ['2', '3']);
  assert.equal((captcha.match(/class="cc-atom"/g) || []).length, 6);
  const grid = page.slice(page.indexOf('class="cg"'), page.indexOf('class="cg-caption"'));
  assert.equal((grid.match(/class="cg-ring"/g) || []).length, 2);
});
test('new projects link to their repositories in both pages', () => {
  const urls = { vocal: 'https://github.com/cwuom/neri-vocal-separation', align: 'https://github.com/cwuom/neri-lyric-alignment', kantodo: 'https://github.com/cwuom/Kantodo', aiguard: 'https://github.com/cwuom/AIGuard', macsteward: 'https://github.com/cwuom/MacSteward', micbypass: 'https://github.com/cwuom/MicBypass' };
  for (const [id, url] of Object.entries(urls)) {
    const project = core.projects.find(item => item.id === id);
    assert.equal(project.url, url);
    for (const locale of ['zh', 'en']) {
      const detail = core.getProject(id, locale);
      assert.ok(detail.features.length >= 4, `${id}.${locale} features`);
      assert.ok(detail.note && detail.summary && detail.tagline);
    }
  }
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    for (const [id, url] of Object.entries(urls)) {
      assert.ok(page.includes(`href="${url}"`), `${name} ${url}`);
    }
    assert.ok(page.includes('class="ag-trip"') && page.includes('data-profile="library"'));
  }
});
test('MicBypass demo contrasts the dropped SCO request with the HFP fallback', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const demo = page.slice(page.indexOf('<div class="mb"'), page.indexOf('class="mb-foot"'));
    assert.ok(demo.includes('data-mode="on"') && demo.includes('device → null') && demo.includes('route → SCO'), name);
    assert.ok(demo.includes('AudioDeviceBroker') && demo.includes('startBluetoothSco()'), name);
    // 32 根频谱柱各占 625 Hz，8 kHz 的截止线正好落在 40%
    assert.equal((demo.match(/<i><\/i>/g) || []).length, 32, name);
    assert.ok(demo.includes('8 kHz') && demo.includes('20 kHz'), name);
    assert.ok(page.includes('class="mb-modes" role="group"') && page.includes('data-mode="off" aria-pressed="false"'), name);
  }
  for (const locale of ['zh', 'en']) {
    const detail = core.getProject('micbypass', locale);
    assert.ok(detail.features.some(([, text]) => text.includes('setCommunicationRouteForClient')), locale);
    assert.ok(detail.features.some(([, text]) => text.includes('MODE_NORMAL')), locale);
  }
});
test('MacSteward replaces FansCtrl and demos the Finder context menu', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(!page.includes('FansCtrl</a>') && !page.includes('cwuom/FansCtrl') && !page.includes('fanctl '), name);
    assert.ok(page.includes('steward set <span class="fc-cmd">'), name);
    const demo = page.slice(page.indexOf('<div class="fc"'), page.indexOf('<div class="mb"'));
    assert.deepEqual([...demo.matchAll(/role="tab" data-tab="(\w+)"/g)].map(match => match[1]), ['fan', 'proc', 'clean', 'finder'], name);
    assert.equal((demo.match(/class="fc-pane[^"]*" data-pane=/g) || []).length, 4, name);
    for (const scene of ['img', 'bg']) {
      assert.ok(demo.includes(`class="fc-ctx" data-for="${scene}"`) && demo.includes(`class="fc-hud" data-for="${scene}"`), `${name} ${scene}`);
    }
    assert.equal((demo.match(/class="fc-pick"/g) || []).length, 2, name);
  }
  for (const locale of ['zh', 'en']) {
    const detail = core.getProject('macsteward', locale);
    // 改名后详情里仍要交代旧名，方便从 FansCtrl 找过来的人
    assert.ok(detail.description.includes('FansCtrl'), locale);
    assert.ok(detail.features.some(([, text]) => text.includes('Mach')), locale);
    assert.ok(detail.features.some(([, text]) => text.includes('Vite')), locale);
  }
});
test('stack sources use the blog copy of the research notes', () => {
  const data = require('../src/content.json');
  const sources = data.stacks.flatMap(group => group.sources.map(source => source.url));
  assert.ok(!sources.some(url => url.includes('reverse-docs/blob/')));
});
test('the latest section is built from the synced feed, newest first', () => {
  const dates = live.posts.map(post => post.at);
  assert.deepEqual(dates, [...dates].sort().reverse());
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const section = page.slice(page.indexOf('id="blog"'), page.indexOf('id="work"'));
    const shown = [...section.matchAll(/href="(https:\/\/blog\.kano\.kim\/posts\/[^"]+)"/g)].map(match => match[1]);
    assert.deepEqual([...new Set(shown)], live.posts.slice(0, new Set(shown).size).map(post => post.url), name);
    assert.ok(new Set(shown).size >= 4, name);
    assert.ok(!page.includes('github.com/cwuom/blog'), `${name} drops the old GitHub blog`);
    assert.ok(page.includes('href="https://blog.kano.kim/archive/"'), `${name} all posts`);
    assert.ok((page.match(/href="https:\/\/blog\.kano\.kim\/"/g) || []).length >= 2, `${name} blog links`);
  }
  assert.ok(core.searchCommands('文章', 'zh').some(item => item.id === 'blog'));
  assert.ok(core.searchCommands('essays', 'en').some(item => item.id === 'blog'));
  assert.ok(core.searchCommands('博客', 'zh').some(item => item.id === 'blog-site'));
  assert.ok(core.searchCommands('TPM', 'en').some(item => item.id === 'blog'));
});
test('numbers on the page come from the snapshot', () => {
  const total = live.days.counts.reduce((sum, count) => sum + count, 0).toLocaleString('en-US');
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(page.includes(`<strong>${total}</strong>`), `${name} contributions`);
    for (const key of ['stars', 'followers']) {
      assert.match(page, new RegExp(`data-live="${key}"[^]{0,60}<strong>${live.github[key].toLocaleString('en-US')}</strong>`), `${name} ${key}`);
    }
  }
});
test('both locales contain the same keys and localized project details', () => {
  assert.ok(core.locales);
  assert.deepEqual(Object.keys(core.locales.zh).sort(), Object.keys(core.locales.en).sort());
  for (const locale of ['zh', 'en']) {
    for (const project of core.projects) {
      const item = core.getProject(project.id, locale);
      assert.ok(item.description && item.features.length >= 2);
    }
  }
});
test('the hero keeps the x-ray layer behind the wordmark', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('class="lens"') && html.includes('class="lens-label"'));
  // 透镜层里每个字母下标的是它的 ASCII 十六进制
  for (const code of ['49', '4E', '54', '45', '4F']) assert.ok(html.includes(`>${code}</text>`), code);
});
test('english entry is a complete page and not a redirect', () => {
  const html = fs.readFileSync(path.join(root, 'en.html'), 'utf8');
  assert.ok(html.includes('lang="en"'));
  assert.ok(html.includes(`<h2 id="about-title">${core.locales.en.aboutTitle}</h2>`));
  assert.ok(html.includes(core.locales.en.heroDesc));
  assert.ok(!html.includes(core.locales.zh.heroDesc), 'English page does not inline Chinese copy');
  assert.ok(html.includes('NeriPlayer Desktop'));
});
test('all pages are free of floating notifications, obsolete links and private details', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.doesNotMatch(page, /toast\s*\(|id=["']toast|class=["']toast|drag-label|ono-toggle/i);
    // 绑定域名以后，网址只该出现在 canonical、hreflang 和 og 标签里
    const body = page.replace(/<link rel="(?:canonical|alternate)"[^>]*>|<meta property="og:(?:url|image)"[^>]*>/g, '');
    assert.doesNotMatch(body, /(?<!blog\.|neri\.)kano\.kim|学校|学院|selfUid|groupCard|"uin"|"nickname"/);
  }
});
test('filters stay bounded and the rendered counts match the data', () => {
  assert.equal(core.filterProjects('all').length, core.projects.length);
  assert.deepEqual(core.filterProjects('ml').map(p => p.id), ['vocal', 'align']);
  assert.deepEqual(core.filterProjects('early').map(p => p.id), ['chiralgrid', 'chiralcaptcha']);
  assert.deepEqual(core.filterProjects('systems').map(p => p.id), ['knhv', 'aiguard', 'macsteward']);
  assert.equal(core.filterProjects('invalid').length, 0);
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const key of ['all', 'ml', 'systems', 'desktop', 'android', 'xposed', 'early']) {
    const match = page.match(new RegExp(`data-filter="${key}"[^>]*>[^<]*<small>(\\d+)</small>`));
    assert.ok(match, key);
    assert.equal(Number(match[1]), core.filterProjects(key).length, key);
  }
});
test('English search finds projects and contact without removed setup', () => {
  assert.ok(core.searchCommands('WeKit', 'en').some(item => item.id === 'project:wekit'));
  assert.ok(core.searchCommands('  CONTACT  ', 'en').some(item => item.id === 'contact'));
  for (const locale of ['zh', 'en']) {
    for (const query of ['', 'setup', 'hardware', '工作台', '设备']) {
      assert.ok(!core.searchCommands(query, locale).some(item => item.id === 'setup'));
    }
  }
  assert.equal(core.searchCommands('zzzz-no-match', 'en').length, 0);
});

test('Telegram contact is included in both pages', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok((page.match(/href="https:\/\/t.me\/ouom_bot"/g) || []).length >= 2);
    assert.ok(page.includes('@ouom_bot'));
  }
});

test('Xposed is a first-class filter without losing Android membership', () => {
  assert.deepEqual(core.filterProjects('xposed').map(p => p.id), ['ono', 'wekit', 'micbypass']);
  assert.deepEqual(core.filterProjects('android').map(p => p.id), ['neri', 'ono', 'wekit', 'aiguard', 'kantodo', 'micbypass', 'chiralcaptcha']);
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(page.includes('data-filter="xposed"'));
  }
});

test('search accepts Chinese and English section synonyms', () => {
  assert.ok(core.searchCommands('安全', 'zh').some(item => item.id === 'research'));
  assert.ok(core.searchCommands('email', 'en').some(item => item.id === 'contact'));
  assert.ok(core.searchCommands('技术栈', 'zh').some(item => item.id === 'tech-stack' && item.label === '调用栈'));
  assert.ok(core.searchCommands('skills', 'en').some(item => item.id === 'tech-stack' && item.label === 'Call stack'));
  assert.deepEqual(core.searchCommands('xposed', 'en').map(item => item.id), ['project:ono', 'project:wekit', 'project:micbypass']);
});

test('the breakpoint command stays hidden until it is typed in full', () => {
  for (const locale of ['zh', 'en']) {
    for (const query of ['', 'int', 'i', '断']) assert.ok(!core.searchCommands(query, locale).some(item => item.id === 'int3'), `${locale} ${query}`);
    for (const query of ['int3', 'INT3', '断点']) assert.deepEqual(core.searchCommands(query, locale).map(item => item.id), ['int3'], `${locale} ${query}`);
  }
});
test('every project says what was hard and how it was solved', () => {
  for (const [name, hard, how] of [['index.html', '难在', '做法'], ['en.html', 'Hard part', 'Approach']]) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const plates = page.split('<article class="plate').slice(1);
    assert.equal(plates.length, core.projects.length, name);
    for (const plate of plates) {
      const id = plate.match(/id="project-([\w-]+)"/)[1];
      // NeriPlayer 一张概览加五个难点，用自己的版式
      if (id === 'neri') assert.equal((plate.match(/<h4 class="hl"/g) || []).length, 7, name);
      else {
        const own = plate.slice(0, plate.indexOf('</article>'));
        assert.ok(own.includes(`<dt>${hard}</dt>`) && own.includes(`<dt>${how}</dt>`), `${name} ${id}`);
      }
    }
  }
});
test('every project fills a whole screen, scrolls its own demo and lists four details', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    for (const { id } of core.projects) {
      const tag = page.match(new RegExp(`<article class="plate[^>]*id="project-${id}"[^>]*>\\s*<div class="plate-card">`));
      assert.ok(tag, `${name} ${id}`);
      assert.ok(Number(tag[0].match(/data-run style="--run:(\d+)"/)[1]) >= 60, `${name} ${id}`);
      // NeriPlayer 的细节写在七张卡片里，其余作品底下各有四条
      const from = page.indexOf(tag[0]), next = page.indexOf('<article class="plate', from + 10), own = page.slice(from, next < 0 ? page.indexOf('class="work-end"') : next);
      const points = own.match(/<dl class="plate-points">(.*?)<\/dl>/s);
      if (id === 'neri') assert.ok(!points && own.includes('np-spec')); else assert.equal(points[1].match(/<dt>/g).length, 4, `${name} ${id}`);
    }
  }
  // 停屏只在能放下整张卡片、允许动效的窗口里生效
  const css = fs.readFileSync(path.join(__dirname, '../src/stage.css'), 'utf8');
  assert.match(css, /@media \(min-width:1001px\) and \(min-height:700px\) and \(prefers-reduced-motion:no-preference\)\{\n \.js:not\(\.paused\) \.plate\[data-run\]/);
});
test('the iPhone chapter says it is a preview that only ran in the simulator', () => {
  const words = { 'index.html': ['还是预览版', '目前只在模拟器里试过'], 'en.html': ['Still a preview', 'Only tried in the simulator'] };
  for (const [name, terms] of Object.entries(words)) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const chapter = page.slice(page.indexOf('np-ios'), page.indexOf('class="np-usb"'));
    for (const term of terms) assert.ok(chapter.includes(term), `${name} ${term}`);
    assert.equal((page.match(/href="https:\/\/neri\.kano\.kim"/g) || []).length, 2, `${name} official site`);
  }
});
test('the full-screen names only run where the cards pin, and step aside for the keyboard', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/stage.css'), 'utf8');
  assert.match(css, /\.plate-big\{display:none\}/);
  const block = css.slice(css.indexOf('.pb-line i{'), css.indexOf('@keyframes big-land'));
  assert.match(block, /@supports \(animation-timeline:view\(\)\)\{\n @media \(min-width:1001px\) and \(min-height:700px\) and \(prefers-reduced-motion:no-preference\)/);
  assert.match(block, /:has\(\.plate-card :focus-visible\) \.plate-big\{display:none\}/);
  for (const line of block.split('\n').filter(line => /animation:/.test(line))) assert.ok(line.includes('not(.paused)'), line);
});
test('the sound section marks what was not verified', () => {
  const words = { 'index.html': ['盲听只有我一个人', '没有做过正式的听音测试', '没有在设备上测'], 'en.html': ['no formal listening test', 'not measured on a device'] };
  for (const [name, terms] of Object.entries(words)) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const section = page.slice(page.indexOf('id="sound"'), page.indexOf('id="about"'));
    for (const term of terms) assert.ok(section.includes(term), `${name} ${term}`);
  }
});
test('reversing comes first, and the footer letters carry their own bytes', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const order = ['home', 'research', 'blog', 'work', 'route', 'sound', 'about', 'tech-stack', 'contact'].map(id => page.indexOf(` id="${id}"`));
    assert.ok(order.every(at => at > 0), name);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), name);
    const letters = [...page.matchAll(/class="fl" data-char="(\w)"[^]*?class="fl-byte">(\w\w)</g)];
    assert.equal(letters.map(match => match[1]).join(''), 'INTENTION', name);
    for (const [, char, byte] of letters) assert.equal(parseInt(byte, 16), char.charCodeAt(0), char);
    assert.doesNotMatch(page, /github\.com\/cwuom\/reverse-docs"/, name);
  }
});
test('page contains channels and the stack, and needs no server', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    for (const term of ['neriplayer_ci', 'wekit_ci', 'ono_ci', 'id="route"', 'id="research"']) assert.ok(page.includes(term), `${name} ${term}`);
    assert.doesNotMatch(page, /\.php|\/api\/metrics/);
  }
});
test('every local file a page refers to exists, and addresses are relative', () => {
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const refs = [...page.matchAll(/<(?:a|link|img|script|use)\b[^>]*?\b(?:href|src)="([^"#][^"]*)"/g)].map(match => match[1]).filter(ref => !/^(https:|mailto:|data:)/.test(ref));
    assert.ok(refs.length > 5, name);
    for (const ref of refs) {
      assert.ok(!ref.startsWith('/'), `${name} ${ref} would break under a sub-path`);
      assert.ok(fs.existsSync(path.join(root, ref.split('#')[0])), `${name} ${ref}`);
    }
    const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
    for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(id), `${name} #${id}`);
  }
  const css = fs.readdirSync(path.join(root, 'assets')).filter(file => file.endsWith('.css'));
  assert.equal(css.length, 2);
  for (const file of css) for (const [, url] of fs.readFileSync(path.join(root, 'assets', file), 'utf8').matchAll(/url\("?([^")]+)"?\)/g)) {
    if (!url.startsWith('data:')) assert.ok(fs.existsSync(path.join(root, 'assets', url)), `${file} ${url}`);
  }
});

test('sponsorship is removed from both pages and quick navigation', () => {
  for (const locale of ['zh', 'en']) {
    assert.ok(!core.searchCommands('', locale).some(item => item.id === 'sponsor'));
    assert.ok(!Object.keys(core.locales[locale]).some(key => key.startsWith('sponsor')));
  }
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    assert.doesNotMatch(page, /id="sponsor"|data-copy-address|wallet-address|ifdian\.net/);
    assert.ok(page.includes('id="contact"'));
    assert.ok(page.includes('id="copy-profile"'));
  }
});

test('desktop demo and gallery use the current screenshots and draw no fake title bar', () => {
  const template = fs.readFileSync(path.join(__dirname, '../src/visuals/desktop.html'), 'utf8');
  assert.ok(template.includes('assets/desk-home-{{shot}}.webp') && template.includes('assets/desk-karaoke-{{shot}}.webp'));
  assert.ok(!template.includes('dk-bar') && !template.includes('desktop-now-playing'));
  const page = fs.readFileSync(path.join(__dirname, '../src/index.template.html'), 'utf8');
  const files = fs.readdirSync(path.join(root, 'assets'));
  for (const name of ['home', 'karaoke', 'sound']) {
    assert.ok(page.includes(`assets/desk-${name}-{{shot}}.webp`), name);
    for (const language of ['zh', 'en']) assert.ok(files.some(file => file.startsWith(`desk-${name}-${language}.`)), `${name} ${language}`);
  }
});
test('the ONO sample is a real message before and after the edit', () => {
  // 只有变长整数和子消息两种字段，按长度一层层拆，拆完要正好用光
  const read = (bytes, nested) => {
    let at = 0;
    const int = () => { let value = 0, shift = 0, byte; do { byte = bytes[at++]; assert.notEqual(byte, undefined); value += (byte & 127) * 2 ** shift; shift += 7; } while (byte > 127); return value; };
    const out = {};
    while (at < bytes.length) {
      const tag = int(), value = int();
      if (tag % 8 === 0) { out[tag >> 3] = value; continue; }
      assert.equal(tag % 8, 2);
      assert.ok(at + value <= bytes.length);
      nested.push(value);
      out[tag >> 3] = read(bytes.slice(at, at + value), nested);
      at += value;
    }
    return out;
  };
  for (const name of ['index.html', 'en.html']) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    const cells = [...page.slice(page.indexOf('class="pb-bytes"'), page.indexOf('class="pb-nest"')).matchAll(/<span data-f="(\d)"(?: data-new="(\w*)")?>(\w\w)<\/span>/g)];
    const before = cells.map(cell => parseInt(cell[3], 16)), after = cells.map(cell => cell[2] ?? cell[3]).filter(Boolean).map(byte => parseInt(byte, 16));
    const was = [], now = [], message = seq => ({ 1: { 2: { 1: 528, 2: 138 }, 3: { 2: { 1: { 20: seq } } } } });
    assert.deepEqual(read(before, was), message(48213), name);
    assert.deepEqual(read(after, now), message(1), name);
    // 图上写的长度就是报文里的长度
    const shown = [...page.matchAll(/class="pb-len">\S+ (\d+)<em> → (\d+)<\/em>/g)];
    assert.deepEqual(shown.map(item => Number(item[1])), was.filter(size => size !== 6), name);
    assert.deepEqual(shown.map(item => Number(item[2])), now.filter(size => size !== 6), name);
  }
});
test('WeKit is explained by its architecture and ONO by the protocol', () => {
  const words = { 'index.html': { wekit: ['框架', '每件只写一次', '编译时'], ono: ['协议', '长度都要重算', '重新编码'] }, 'en.html': { wekit: ['framework', 'each written once', 'build time'], ono: ['protocol', 'length must be recomputed', 'encode again'] } };
  for (const [name, plates] of Object.entries(words)) {
    const page = fs.readFileSync(path.join(root, name), 'utf8');
    for (const [id, terms] of Object.entries(plates)) {
      const from = page.indexOf(`id="project-${id}"`), plate = page.slice(from, page.indexOf('</article>', from));
      for (const term of terms) assert.ok(plate.includes(term), `${name} ${id} ${term}`);
    }
    // 六个功能，升级前后各找到六个和五个
    const host = page.slice(page.indexOf('class="wk-host"'), page.indexOf('class="wk-caption"'));
    assert.equal((host.match(/ data-a="\d"/g) || []).length, 6);
    assert.equal((host.match(/ data-b="\d"/g) || []).length, 5);
    assert.equal((host.match(/data-miss/g) || []).length, 1);
    const spans = [...host.matchAll(/data-old="([^"]+)">([^<]+)</g)].flatMap(item => [item[1], item[2]]);
    assert.equal(new Set(spans).size, 48);
  }
});
