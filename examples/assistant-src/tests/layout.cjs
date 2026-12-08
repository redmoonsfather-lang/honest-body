const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const {chromium, launchOptions, demo:html} = require('./runtime.cjs');

async function checkWidth(page, width, view) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const sizes = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  assert.ok(Math.max(sizes.page, sizes.body) <= sizes.viewport + 1,
    `${width}px ${view} overflows horizontally: ${JSON.stringify(sizes)}`);
}

async function show(page, name) {
  await page.locator(`#nb-companion [data-nav="${name}"]:visible`).first().click();
}

async function waitForVisibleText(page, phrase, excludeControls = false) {
  await page.waitForFunction(({ phrase, excludeControls }) => {
    const root = document.querySelector('#nb-companion');
    if (!root) return false;
    if (!excludeControls) return root.innerText.includes(phrase);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent.includes(phrase)) continue;
      if (node.parentElement.closest('nav, [data-filter], [data-nav]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (range.getBoundingClientRect().width && node.parentElement.checkVisibility({ visibilityProperty: true })) return true;
    }
    return false;
  }, { phrase, excludeControls });
}

async function exercise(browser, width, height) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block', offline:true, reducedMotion: 'reduce'
  });
  const network = new Set();
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await context.route(/^https?:\/\//i, async route => {
    network.add(route.request().url());
    await route.abort();
  });
  await context.routeWebSocket(/^wss?:\/\//i, socket => {
    network.add(socket.url());
    socket.close();
  });

  try {
    await page.goto(pathToFileURL(path.resolve(html)).href);
    await page.locator('#nb-companion').waitFor({ state: 'visible' });
    await show(page, 'assistant');
    const add = page.locator('#nb-companion #suggest-add');
    await add.waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await checkWidth(page, width, 'assistant');

    await page.locator('#nb-companion #suggest-evidence').click();
    await waitForVisibleText(page, '随身语音');
    await checkWidth(page, width, 'evidence');
    await page.reload();
    await show(page, 'assistant');
    await add.click();
    await show(page, 'schedule');
    await waitForVisibleText(page, '访谈整理');
    await checkWidth(page, width, 'schedule');

    await show(page, 'life');
    const filter = page.locator('#nb-companion [data-filter="wearable"]:visible').first();
    await filter.click();
    await waitForVisibleText(page, '穿戴记录', true);
    await checkWidth(page, width, 'life (穿戴记录 filter)');

    assert.deepEqual(errors, [], 'Page raised a JavaScript error');
    assert.deepEqual([...network], [], 'Offline demo attempted network requests');
    console.log(`PASS ${width}×${height}: navigation, schedule, 穿戴记录 filter, evidence, overflow, offline`);
  } finally {
    await context.close();
  }
}

async function main() {
  assert.ok(fs.existsSync(html), `Missing demo: ${html}`);
  const browser = await chromium.launch(launchOptions);
  try {
    for (const [width, height] of [[1440, 960], [1024, 900], [390, 844], [320, 740]]) {
      await exercise(browser, width, height);
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
