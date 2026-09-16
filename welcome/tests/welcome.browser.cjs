const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = process.env.WELCOME_TEST_URL || 'http://localhost:8791/welcome/';
const goal = 'club_first_payment';
const paymentKey = 'topcheese.club-first-payment';
const tagUrl = 'https://mc.yandex.ru/metrika/tag.js?id=112548973';
async function mockMetrika(target, blocked = false) {
  await target.route(tagUrl, route => blocked ? route.abort() : route.fulfill({
    contentType: 'application/javascript',
    body: `window.__ymCalls = []; window.ym = (...args) => window.__ymCalls.push(args);`,
  }));
}
async function commands(page) {
  // Дождаться завершения защиты от одновременной отправки из разных вкладок.
  await page.evaluate(key => navigator.locks.request(key, () => {}), paymentKey);
  return page.evaluate(() => window.__ymCalls || []);
}
async function goals(page) { return (await commands(page)).filter(call => call[1] === 'reachGoal'); }


// Exercise empty and configured states independently of the published videos.
async function mockVideoConfig(page, embedUrl = '') {
  await page.route('**/config.js*', async route => {
    const response = await route.fetch();
    const body = await response.text() +
      `\nwindow.CLUB_WELCOME.video.embedUrl = ${JSON.stringify(embedUrl)};`;
    await route.fulfill({ response, body });
  });
}

test('footer documents and cookie settings are shared with the club with consent-controlled analytics', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mockMetrika(page);
    await mockVideoConfig(page);
    page.setDefaultTimeout(5000);
    const external = [], errors = [];
    page.on('request', request => { if (!request.url().startsWith(new URL(url).origin)) external.push(request.url()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    const footer = page.getByRole('contentinfo');
    assert.equal(await footer.getByRole('link', { name: 'Публичная оферта' }).getAttribute('href'), 'https://topcheese.online/oferta');
    assert.equal(await footer.getByRole('link', { name: 'Политика конфиденциальности' }).getAttribute('href'), 'https://topcheese.online/politconf');
    assert.match(await footer.innerText(), /ИП Ильченко Денис Юрьевич/);
    assert.match(await footer.innerText(), /237300809600/);
    await footer.getByRole('button', { name: 'Настройки cookie' }).click();
    const dialog = page.getByRole('dialog');
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await dialog.getByRole('switch', { name: 'Аналитика' }).isChecked(), true);
    await dialog.getByRole('switch', { name: 'Аналитика' }).uncheck();
    await dialog.getByRole('switch', { name: 'Маркетинг' }).uncheck();
    await dialog.getByRole('button', { name: 'СОХРАНИТЬ', exact: true }).click();
    assert.equal(await dialog.isVisible(), false);
    await page.reload();
    await footer.getByRole('button', { name: 'Настройки cookie' }).click();
    assert.equal(await dialog.getByRole('switch', { name: 'Аналитика' }).isChecked(), false);
    assert.equal(await dialog.getByRole('switch', { name: 'Маркетинг' }).isChecked(), false);
    await page.keyboard.press('Escape');
    assert.equal(await footer.getByRole('button', { name: 'Настройки cookie' }).evaluate(el => el === document.activeElement), true);
    assert.deepEqual(external, [tagUrl]);
    assert.deepEqual(errors, []);

    // A choice made on /welcome must apply to the existing landing too.
    await page.route('**/*', route => route.request().url().startsWith(new URL(url).origin) ? route.continue() : route.abort());
    await page.goto(new URL('/club-prototype/', url).href);
    assert.equal(await page.locator('[data-cookie-banner]').isVisible(), false);
    await page.locator('[data-cookie-settings]').click();
    assert.equal(await page.getByRole('switch', { name: 'Аналитика' }).isChecked(), false);
    assert.equal(await page.getByRole('switch', { name: 'Маркетинг' }).isChecked(), false);
    await page.close();
  } finally { await browser.close(); }
});

test('responsive onboarding defaults, links and placeholders work with the existing analytics integration', async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320,360,390,430,768,1280,1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await mockMetrika(page);
      await mockVideoConfig(page);
      const errors=[], external=[];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => { if (!request.url().startsWith(new URL(url).origin)) external.push(request.url()); });
      await page.goto(url);
      assert.equal(await page.getByRole('tab').count(),0);
      assert.equal(await page.locator('#video-panel iframe').count(),0);
      assert.match(await page.locator('[data-video-placeholder]').innerText(),/скоро появится/);
      assert.equal(await page.getByRole('link',{name:'Перейти на платформу',exact:false}).getAttribute('href'),'https://academy.topcheese.online/teach/control/stream/view/id/934948905');
      assert.equal(await page.getByRole('link',{name:'Telegram',exact:false}).getAttribute('href'),'https://t.me/m/xGGOPzJHZThi');
      assert.equal(await page.getByRole('link',{name:'MAX',exact:false}).getAttribute('href'),'https://max.ru/u/f9LHodD0cOJP9xMJkSbSB6DIUO79u6SOhoXZV4aCTSPxULF6PUfu1sam21Y');
      assert.equal(await page.locator('.steps > li').count(),4);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(errors,[]);assert.deepEqual(external,[tagUrl]);
      await page.close();
    }
  } finally { await browser.close(); }
});

test('the same configured video appears on every screen and resizing keeps the player', async () => {
  const browser = await chromium.launch();
  const videoUrl = 'https://vkvideo.ru/video_ext.php?oid=-212599640&id=456239050&hash=b13bdf82db234533&hd=3&autoplay=1';
  try {
    for (const width of [320, 360, 390, 430, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await mockMetrika(page);
      let loads = 0;
      await page.route('https://vkvideo.ru/**', route => {
        loads++;
        return route.fulfill({ contentType: 'text/html', body: '<p>Video fixture</p>' });
      });
      await page.goto(url);
      assert.equal(await page.getByRole('tab').count(), 0);
      const frame = page.locator('#video-panel iframe');
      assert.equal(await frame.count(), 1);
      assert.equal(await frame.getAttribute('src'), videoUrl);
      assert.equal(await frame.getAttribute('title'), 'Как войти на платформу и начать работу');
      assert.equal(await page.locator('[data-video-placeholder]').isVisible(), false);
      assert.equal(await frame.getAttribute('allowfullscreen'), '');
      const box = await frame.boundingBox();
      assert.ok(Math.abs(box.width / box.height - 1920 / 1002) < .02);
      await page.setViewportSize({ width: width < 700 ? 1440 : 390, height: 900 });
      assert.equal(await frame.count(), 1);
      assert.equal(loads, 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.close();
    }
  } finally { await browser.close(); }
});


test('первая цель отправляется после инициализации и не повторяется после обновлений, переходов и новых вкладок', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await mockMetrika(context);
  await context.route('https://vkvideo.ru/**', route => route.fulfill({body: ''}));
  try {
    const page = await context.newPage();
    await page.goto(url);
    assert.deepEqual(await goals(page), [[112548973, 'reachGoal', goal]]);
    assert.equal((await commands(page))[0][1], 'init');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), paymentKey), '1');
    await page.reload();
    assert.deepEqual(await goals(page), []);
    await page.goto(new URL('/club-prototype/', url).href);
    assert.deepEqual(await goals(page), []);
    await page.goto(url + '?repeat=1');
    assert.deepEqual(await goals(page), []);
    const next = await context.newPage();
    await next.goto(url);
    assert.deepEqual(await goals(next), []);
    await page.getByRole('button',{name:'Настройки cookie'}).click();
    await page.getByRole('dialog').getByRole('button',{name:'ПРИНЯТЬ',exact:true}).click();
    assert.deepEqual(await goals(page), []);
  } finally { await browser.close(); }
});

test('две одновременно открытые страницы дают одну цель', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await mockMetrika(context);
  await context.route('https://vkvideo.ru/**', route => route.fulfill({body: ''}));
  try {
    const pages = await Promise.all([context.newPage(), context.newPage()]);
    await Promise.all(pages.map(page => page.goto(url)));
    const all = (await Promise.all(pages.map(goals))).flat();
    assert.deepEqual(all, [[112548973, 'reachGoal', goal]]);
  } finally { await browser.close(); }
});

test('отказ от аналитики не отправляет цель; последующее согласие отправляет её один раз', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await mockMetrika(page);
  await mockVideoConfig(page);
  await page.addInitScript(() => localStorage.setItem('topcheese.cookie-consent', JSON.stringify({version:1,necessary:true,analytics:false,marketing:false})));
  try {
    await page.goto(url);
    assert.equal(await page.locator('script[src*="mc.yandex.ru"]').count(), 0);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), paymentKey), null);
    await page.getByRole('button',{name:'Настройки cookie'}).click();
    await page.getByRole('dialog').getByRole('switch',{name:'Аналитика'}).check();
    await page.getByRole('button',{name:'СОХРАНИТЬ',exact:true}).click();
    await page.waitForFunction(() => window.__ymCalls?.some(call => call[1] === 'reachGoal'));
    assert.deepEqual(await goals(page), [[112548973, 'reachGoal', goal]]);
    assert.equal((await commands(page)).filter(call => call[1] === 'init').length, 1);
  } finally { await browser.close(); }
});

test('блокировщик счётчика не ставит отметку и не ломает страницу', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await mockMetrika(page, true);
  await mockVideoConfig(page);
  try {
    await page.goto(url);
    assert.deepEqual(await goals(page), []);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), paymentKey), null);
    assert.equal(await page.getByRole('link',{name:'Перейти на платформу',exact:false}).isVisible(), true);
    await page.unroute(tagUrl);
    await mockMetrika(page);
    await page.reload();
    assert.deepEqual(await goals(page), [[112548973, 'reachGoal', goal]]);
  } finally { await browser.close(); }
});

test('недоступное хранилище не вызывает ошибку страницы и не отправляет неповторяемую цель без защиты', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await mockMetrika(page);
  await mockVideoConfig(page);
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('storage unavailable'); }; });
  try {
    await page.goto(url);
    assert.deepEqual(await goals(page), []);
    assert.deepEqual(errors, []);
    assert.equal(await page.getByRole('link',{name:'Перейти на платформу',exact:false}).isVisible(), true);
  } finally { await browser.close(); }
});
