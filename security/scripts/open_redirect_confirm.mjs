// Conclusive open-redirect proof for next=/\evil.example.com :
// map evil.example.com -> 127.0.0.1:3000 so the off-site navigation actually
// completes and page.url() shows the attacker-controlled host.
import pw from '/opt/node-tools/node_modules/playwright/index.js';
const { chromium } = pw;
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('/home/user/dog-ear/.env.security','utf8')
  .split('\n').filter(Boolean).map(l=>l.split('=').map(s=>s.trim())).filter(a=>a.length===2));

const browser = await chromium.launch({
  executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  args: ['--host-resolver-rules=MAP evil.example.com 127.0.0.1:3000, MAP *.evil.example.com 127.0.0.1:3000'],
});
const ctx = await browser.newContext();
const page = await ctx.newPage();
const docRequests = [];
page.on('request', r => { if (r.resourceType()==='document') docRequests.push(r.url()); });
await page.goto(`http://localhost:3000/signin?next=${encodeURIComponent('/\\evil.example.com')}`, { waitUntil:'domcontentloaded', timeout:20000 });
await page.waitForTimeout(400);
await page.fill('#email', env.SEC_OUTB_EMAIL);
await page.fill('#password', env.SEC_PASSWORD);
await page.click('button[type="submit"]');
await page.waitForTimeout(5000);
const finalHost = (()=>{ try { return new URL(page.url()).host; } catch { return 'n/a'; }})();
console.log('document requests:', JSON.stringify(docRequests, null, 0));
console.log('final url:', page.url());
console.log('final host:', finalHost);
const offsite = docRequests.some(u=>/evil\.example\.com/.test(u)) || /evil\.example\.com/.test(page.url());
console.log('VERDICT:', offsite ? 'CONFIRMED OPEN REDIRECT to attacker host (BAD)' : 'on-site (GOOD)');
await browser.close();
