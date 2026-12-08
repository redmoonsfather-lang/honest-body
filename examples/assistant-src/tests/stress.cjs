const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const {chromium, launchOptions, demo} = require('./runtime.cjs');

async function checkWidth(page, label) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const { viewport, content } = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  }));
  assert.ok(content <= viewport + 1, `${label} has horizontal overflow: ${content} > ${viewport}`);
}

async function detailContains(page, ...parts) {
  await page.waitForFunction(parts => {
    const text = document.querySelector('#nb-stress-detail')?.innerText || '';
    return parts.every(part => text.includes(part));
  }, parts);
}

async function playClip(page, detail, clip) {
  const control = detail.locator(`[data-play="${clip}"]:visible`);
  await control.click();
  await page.waitForFunction(() => {
    const audio = document.querySelector('#nb-audio');
    return audio && !audio.paused && !audio.error && audio.currentTime > 0.05;
  });
  const source = await page.locator('#nb-audio').evaluate(audio => audio.currentSrc);
  assert.ok(source, `Missing source for ${clip}`);
  await control.click();
  await page.waitForFunction(() => document.querySelector('#nb-audio').paused);
  return source;
}

async function check(browser, width, height) {
  const context = await browser.newContext({
    viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block', offline:true
  });
  const external = new Set();
  const errors = [];
  await context.route(/^https?:\/\//i, route => {
    external.add(route.request().url());
    return route.abort();
  });
  await context.routeWebSocket(/^wss?:\/\//i, socket => {
    external.add(socket.url());
    socket.close();
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(demo).href);

    const stress = page.locator('#nb-stress');
    const detail = page.locator('#nb-stress-detail');
    const select = id => stress.locator(`[data-episode="${id}"]:visible`).click();
    const navigate = id => page.locator(`#nb-companion [data-nav="${id}"]:visible`).first().click();
    await stress.waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);

    await detailContains(page, '10:12', '录音导入');
    const meeting = await playClip(page, detail, 'meeting');
    await checkWidth(page, 'meeting');
    await select('morning');
    await detailContains(page, '08:42', '随身语音');
    const walk = await playClip(page, detail, 'walk');
    assert.ok(meeting !== walk, 'Meeting and morning point to the same recording');
    await checkWidth(page, 'morning');

    await select('quiet');
    const quietText = await detail.innerText();
    const missing = /缺少|没有|暂无|未找到|未发现|未记录|无记录|无同期|无匹配/;
    assert.match(quietText, missing, 'Quiet period does not explain the missing record');
    assert.match(quietText, /同期|同时段|生活记录|生活片段/);
    assert.equal(await detail.locator('[data-play]:visible, audio[controls]:visible').count(), 0,
      'Quiet period offers an unrelated audio clip');
    await checkWidth(page, 'quiet');

    const note = `仅供离线验收：这个时段我在整理笔记（${width}）。`;
    await page.locator('#nb-stress-note:visible').click();
    const field = page.locator('#nb-companion textarea:visible');
    await field.fill(note);
    await checkWidth(page, 'note entry');
    await page.getByRole('button', { name: /保存/ }).filter({ visible: true }).click();

    await navigate('life');
    // 生活记录可保留上次筛选，因此明确检查“我的记录”。
    await page.locator('#nb-companion [data-filter="self"]:visible').click();
    await page.locator('#nb-timeline').getByText(note, { exact: false }).first().waitFor({ state: 'visible' });
    await checkWidth(page, 'life record');
    await navigate('assistant');
    await select('quiet');
    await detailContains(page, note);
    assert.equal(await detail.locator('[data-play]:visible').count(), 0);
    await checkWidth(page, 'quiet with note');
    await select('meeting');
    await detailContains(page, '10:12', '录音导入');
    assert.ok(!(await detail.innerText()).includes(note), 'The quiet-period note leaked into the meeting period');
    assert.deepEqual(errors, [], 'Browser errors');
    assert.deepEqual([...external], [], 'External requests from offline demo');
    console.log(`PASS ${width}×${height} — three episodes, two audio clips, quiet-period note round trip, layout and offline checks`);
  } finally {
    await context.close();
  }
}

async function main() {
  assert.ok(fs.existsSync(demo), `Demo not found: ${demo}`);
  const browser = await chromium.launch(launchOptions);
  try {
    await check(browser, 1440, 960);
    await check(browser, 320, 740);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
