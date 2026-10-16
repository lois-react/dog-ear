// Open-redirect test: drive the real login with various ?next= values and
// record the final URL + any off-site navigation attempt.
import pw from '/opt/node-tools/node_modules/playwright/index.js';
const { chromium } = pw;
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync('/home/user/dog-ear/.env.security','utf8')
  .split('\n').filter(Boolean).map(l=>l.split('=').map(s=>s.trim())).filter(a=>a.length===2));
const EMAIL = env.SEC_OUTB_EMAIL, PASS = env.SEC_PASSWORD;

const payloads = [
  '/\\evil.example.com',     // backslash trick: passes startsWith('/') && !startsWith('//')
  '//evil.example.com',       // protocol-relative
  'https://evil.example.com', // absolute
  '/@evil.example.com',       // path-like
  'javascript:alert(1)',      // scheme
  '/book/whatever',           // normal control
];

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
for (const nextVal of payloads) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const offsite = [];
  page.on('framenavigated', f => { try { const h = new URL(f.url()).host; if (h && !/^(localhost|127\.0\.0\.1)(:|$)/.test(h)) offsite.push(f.url()); } catch{} });
  const target = `http://localhost:3000/signin?next=${encodeURIComponent(nextVal)}`;
  try {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 20000 });
    // RememberNext stores next in localStorage on mount
    await page.waitForTimeout(500);
    const stored = await page.evaluate(() => { try { return localStorage.getItem('dogear-next'); } catch { return null; } });
    await page.fill('#email', EMAIL).catch(()=>{});
    await page.fill('#password', PASS).catch(()=>{});
    await Promise.all([
      page.waitForTimeout(4000),
      page.click('button[type="submit"]').catch(()=>{}),
    ]);
    await page.waitForTimeout(2500);
    let finalUrl = 'n/a'; try { finalUrl = page.url(); } catch {}
    console.log(`next=${JSON.stringify(nextVal)}`);
    console.log(`  stored dogear-next: ${JSON.stringify(stored)}`);
    console.log(`  final url: ${finalUrl}`);
    console.log(`  offsite navigations: ${JSON.stringify(offsite)}`);
    const wentOffsite = offsite.length>0 || /evil\.example\.com/.test(finalUrl);
    console.log(`  VERDICT: ${wentOffsite ? 'OPEN REDIRECT (BAD)' : 'stayed on-site (GOOD)'}`);
  } catch (e) {
    console.log(`next=${JSON.stringify(nextVal)} -> error: ${e.message}`);
    // a navigation error to evil.example.com host still proves the redirect was attempted
    console.log(`  offsite navigations: ${JSON.stringify(offsite)}`);
  }
  await ctx.close();
}
await browser.close();
