import { chromium } from '@playwright/test';
import fs from 'node:fs';
const mode = process.argv[2] || 'start';
const runId = process.argv[3] || '';
const dispatchAt = Number(process.argv[4] || Date.now());
const APP = 'https://mohamedabdelkhalik.github.io/harness-phone/';
const hosts = fs.readFileSync(process.env.HOME + '/.config/gh/hosts.yml', 'utf8');
const token = (hosts.match(/oauth_token:\s*(\S+)/) || [])[1];
if (!token) throw new Error('no token');
const cfg = {
  token,
  repo: 'mohamedabdelkhalik/harness-kira-system',
  url: 'https://curasyshealth.dpdns.org',
  username: 'Mostafa',
  cycles: ['reception', 'doctor'],
  ...(mode === 'resume' ? { pending: { at: dispatchAt, runId } } : {}),
};
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-EG', isMobile: true, hasTouch: true });
await ctx.addInitScript((c) => localStorage.setItem('harnessKira.v1', JSON.stringify(c)), cfg);
const p = await ctx.newPage();
await p.goto(APP, { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2500);

if (mode === 'start') {
  await p.screenshot({ path: '/downloads/ui/pwa-01-form.png', fullPage: true });
  await p.fill('#password', 'wrong-pass-check-123');
  await p.click('#runBtn');
  await p.waitForTimeout(14000);
  await p.screenshot({ path: '/downloads/ui/pwa-02-running.png', fullPage: true });
  console.log('state=', await p.locator('#runState').innerText().catch(()=>''), '| meta=', await p.locator('#runMeta').innerText().catch(()=>''));
} else {
  for (let i = 0; i < 10; i++) {
    await p.waitForTimeout(6000);
    const done = await p.locator('#screen-results:not(.hidden)').count();
    if (done) break;
  }
  await p.screenshot({ path: '/downloads/ui/pwa-03-results.png', fullPage: true });
  console.log('summary=', await p.locator('#summary').innerText().catch(()=>''));
  console.log('rows=', await p.locator('#results tr').count());
}
await b.close();
