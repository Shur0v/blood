// Run against the loopback presentation preview using temporary credentials from the studio.
// The test does not create permanent accounts, submit reports, or call real partners.
const fs = require('node:fs');
const path = require('node:path');
const credentials = ['corporate', 'government', 'fundraising', 'hospitals'].map((slug) => {
  const prefix = 'BN_DEMO_' + slug.toUpperCase();
  const id = process.env[prefix + '_ID'],
    password = process.env[prefix + '_PASSWORD'];
  if (!id || !password) throw new Error('Missing ' + prefix + ' preview credentials');
  return { slug, id, password };
});
const { chromium, expect } = require('@playwright/test');
const chapters = require('../src/connected/chapters.server.json');
const base = 'http://127.0.0.1:3189',
  dir = path.join(require('node:os').tmpdir(), 'bn2027screens');
require('fs').mkdirSync(dir, { recursive: true });
const errors = [];
async function inspect() {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--no-proxy-server', '--disable-background-networking', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.log(e.message.slice(0, 120));
    });
    page.on('request', (req) => {
      if (!req.url().startsWith(base) && req.url().startsWith('http'))
        errors.push('external: ' + new URL(req.url()).host);
    });
    page.on('console', (e) => {
      if (e.type() === 'error' && !e.text().includes('401')) errors.push(e.text().slice(0, 120));
    });
    async function snap(name) {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(770);
      await page.screenshot({ path: dir + '/' + name + '.png', fullPage: true });
    }
    const first = await page.goto(base + '/presentation');
    console.log(first.status(), first.headers()['x-robots-tag']);
    await expect(page.locator('.tiles a')).toHaveCount(5);
    await snap('portal');
    await page.getByRole('button', { name: 'বাংলা' }).click();
    await expect(page.locator('.bnx')).toHaveAttribute('lang', 'bn');
    await snap('portal-bn');
    console.log(
      'Bengali font loaded',
      await page.evaluate(() =>
        [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight),
      ),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await snap('mobile');
    for (const item of [...credentials, { slug: 'overview' }]) {
      const { slug, id, password } = item;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(base + '/presentation/' + slug);
      if (id) {
        await page.fill('[name=id]', id);
        await page.fill('[name=password]', password);
        await page.locator('form button').click();
        await page.waitForTimeout(850);
        console.log('Opening', slug);
      }
      await expect(page.locator('article h1')).toHaveText(chapters[slug][0].title);
      const isLite = slug === 'government';
      if (isLite) {
        await page.getByRole('button', { name: 'Lite' }).click();
        await expect(page.locator('.bn-map path')).toHaveCount(507);
      }
      for (let i = 0; i < chapters[slug].length; i++) {
        const c = chapters[slug][i];
        await expect(page.locator('article h1')).toHaveText(c.title);
        if (i === 0 || ['brand', 'budget', 'doctor', 'stats', 'report'].includes(c.scene))
          await snap(slug + i);
        if (c.scene === 'brand') {
          await page.locator('.chooser select').first().selectOption('1');
          await expect(page.locator('.identity')).toContainText(
            slug === 'hospitals' ? 'Greenhaven' : 'NovaLink',
          );
        }
        if (c.scene === 'budget') {
          await page.locator('input[type=range]').first().press('ArrowRight');
        }
        await page.getByRole('button', { name: 'বাংলা' }).click();
        await expect(page.locator('article h1')).toHaveText(c.bn);
        if (c.scene === 'brand' || c.scene === 'budget' || i === 0) await snap(slug + '-bn' + i);
        if (c.scene === 'brand') await expect(page.locator('.chooser select').first()).toHaveValue('1');
        for (const width of [320, 390, 768, 1024, 1366, 1440, 1920]) {
          await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
          const overflow = await page.evaluate(() =>
            [...document.querySelectorAll('.bnx,.stage,article,.demo,.panel,header,footer')]
              .filter((el) => el.scrollWidth > el.clientWidth + 3)
              .map((el) => el.className || el.tagName),
          );
          if (overflow.length) errors.push(slug + i + ' ' + width + ' ' + overflow.join(','));
        }
        await page.getByRole('button', { name: 'English' }).click();
        if (c.scene === 'stats') await expect(page.locator('.demo .panel')).toHaveCount(4);
        if (c.scene === 'report') {
          const values = page.locator('.comparison span');
          const before = await values.first().innerText();
          await page.getByRole('button', { name: 'Month 2' }).click();
          await expect(values.first()).not.toHaveText(before);
        }
        if (c.scene === 'budget') {
          const total = await page
            .locator('input[type=range]')
            .evaluateAll((xs) => xs.reduce((sum, x) => sum + +x.value, 0));
          if (total !== 100) throw Error('Budget incomplete');
        }
        if (c.scene === 'services') {
          await page.getByRole('button', { name: 'Contact reception' }).click();
          await expect(page.locator('.mock')).toContainText('No call placed');
        }
        if (c.title === 'A prescription reaches the patient.') {
          await page.getByRole('button', { name: 'Authorize and send' }).click();
          await expect(page.locator('.delivery')).toContainText('Secure email');
        }

        if (i < chapters[slug].length - 1) {
          await page.keyboard.press('ArrowRight');
          await page.waitForTimeout(110);
          await expect(page.locator('article h1')).toHaveCount(1);
        }
      }
      console.log('verified', slug, chapters[slug].length, 'chapters', errors.slice(-3));
      await page.keyboard.press('Home');
      await page.waitForTimeout(120);
      await page.getByRole('button', { name: 'Chapters' }).click();
      await page.keyboard.press('Escape');
      await expect(page.locator('nav')).toHaveCount(0);
      if (isLite) {
        await page.getByRole('button', { name: 'Lite' }).click();
        await page.locator('canvas').first().waitFor({ timeout: 20000 });
        await page.waitForTimeout(3800);
        await snap('government-map');
      }
    }
    console.log('issues', errors.length, errors.slice(0, 10));
    fs.writeFileSync(dir + '/issues.json', JSON.stringify(errors));
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}
inspect()
  .then(run)
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--no-proxy-server', '--disable-background-networking'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      reducedMotion: 'reduce',
      hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/presentation/overview?lang=bn');
    const heading = page.locator('article h1');
    await heading.waitFor();
    await expect(page.locator('.bnx')).toHaveAttribute('data-lite', 'true');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.bnx')).toHaveAttribute('data-lite', 'false');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.bnx')).toHaveAttribute('data-lite', 'true');
    console.log('reduced motion preference at startup and live preference changes passed');
    await page.waitForTimeout(1000);
    await expect(page.locator('article h1')).not.toHaveAttribute('style', /transform/);
    await page.mouse.move(240, 360);
    await page.mouse.wheel(0, 480);
    await expect(heading).toContainText('রক্তদাতা');
    await page.keyboard.press('End');
    await expect(page.locator('.demo')).toHaveAttribute('data-scene', 'end');
    await page.keyboard.press('Home');
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageUp');
    await expect(page.locator('.demo')).toHaveAttribute('data-scene', 'stats');
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    console.log('fullscreen', await page.evaluate(() => Boolean(document.fullscreenElement)));
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => Boolean(document.fullscreenElement))) await page.keyboard.press('f');
    await page.getByRole('button', { name: 'English' }).click();
    await page.getByRole('button', { name: 'Presenter notes' }).click();
    await expect(page.locator('aside')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('aside')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.screenshot({ path: dir + '/phone-320.png' });
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 259, y: 180 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 30, y: 181 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.demo')).toHaveAttribute('data-scene', 'search');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('switch').click();
    await page.getByRole('button', { name: 'বাংলা' }).click();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'আবার শুরু' }).click();
    await expect(page.locator('.demo')).toHaveAttribute('data-scene', 'stats');
    console.log('reduced motion, keyboard, scroll, touch, notes, state and restart OK', errors);
  } finally {
    await browser.close();
  }
}
