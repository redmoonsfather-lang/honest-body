const {chromium, launchOptions, demo:pagePath}=require('./runtime.cjs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(launchOptions);
 try{
 const p=await browser.newPage({viewport:{width:1000,height:850},colorScheme:'dark',serviceWorkers:'block',offline:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(pagePath).href);
 await p.locator('#suggest-evidence').click();
 for(const id of ['meeting','walk']){
   await p.locator('#nb-sheet [data-play='+id+']').click();
   await p.waitForFunction(()=>{const a=document.querySelector('audio');return !a.paused&&a.currentTime>.05});
 }
 await p.locator('#nb-sheet select').selectOption('45');
 await p.locator('#nb-sheet input[type=checkbox]').check();
 await p.getByRole('button',{name:'确认并加入日程'}).click();
 assert.match(await p.locator('#nb-agenda-mini').innerText(),/15:45/);
 await p.reload();
 assert.match(await p.locator('#nb-recommend-body').innerText(),/偏好留 45 分钟/);
 await p.locator('[data-nav=schedule]').click();
 await p.locator('#nb-new-event').click();
 await p.locator('#nb-sheet input:not([type])').fill('试读方案');
 const times=p.locator('#nb-sheet input[type=time]');
 await times.nth(0).fill('15:00');await times.nth(1).fill('15:30');await p.getByRole('button',{name:'保存日程'}).click();
 assert.match(await p.locator('.nb-error').innerText(),/已有安排/);
 await times.nth(0).fill('17:00');await times.nth(1).fill('17:30');await p.getByRole('button',{name:'保存日程'}).click();
 assert.match(await p.locator('#nb-agenda-full').innerText(),/试读方案/);
 await p.locator('[data-nav=life]').click();await p.locator('[data-filter=band]').click();
 await p.locator('#nb-timeline .nb-log').click();
 await p.getByRole('button',{name:/补充我当时的想法/}).click();
 await p.locator('#nb-sheet textarea').fill('只在客户访谈后需要整理。');
 await p.getByRole('button',{name:'保存记录'}).click();
 assert.match(await p.locator('#nb-timeline').innerText(),/晨间|散步时想到的事/);
 await p.locator('[data-nav=assistant]').click();await p.locator('#suggest-evidence').click();
 assert.match(await p.locator('#nb-sheet').innerText(),/只在客户访谈后需要整理/);
 await p.getByRole('button',{name:'关闭详情'}).click();await p.locator('#suggest-add').click();
 assert.doesNotMatch(await p.locator('#nb-agenda-mini').innerText(),/访谈整理/);
 await p.locator('#nb-open-health').click();assert.match(await p.locator('#nb-sheet').innerText(),/HRV 54 ms/);
 assert.deepEqual(errors,[]);
 console.log('PASS two synthetic audio sources, correction and opt-in memory, persistent plan, conflicts, daily note, same-episode context, undo, 穿戴记录 nightly detail, dark mode');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
