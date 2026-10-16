// Stored XSS check: load A's public shelf (name set to <img src=x onerror=alert(1)>)
// and detect script execution (dialog) or raw unescaped HTML in the DOM.
import pw from '/opt/node-tools/node_modules/playwright/index.js';
const { chromium } = pw;

const URL = process.argv[2] || 'http://localhost:3000/@sec_out_a';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const page = await browser.newPage();
let dialogFired = false;
page.on('dialog', async (d) => { dialogFired = true; console.log('DIALOG FIRED:', d.type(), JSON.stringify(d.message())); await d.dismiss(); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));

await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);

// Did an <img onerror> element get injected as real DOM (vs escaped text)?
const injectedImg = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img')].filter(i => /onerror/i.test(i.getAttribute('src')||'') || (i.getAttribute('src')||'')==='x');
  return imgs.length;
});
const h1 = await page.evaluate(() => {
  const el = document.querySelector('h1');
  return el ? { text: el.textContent, html: el.innerHTML } : null;
});
const rawInBody = await page.evaluate(() => document.body.innerHTML.includes('<img src=x onerror'));

console.log('Final URL:', page.url());
console.log('h1:', JSON.stringify(h1));
console.log('injected onerror <img> count:', injectedImg);
console.log('raw unescaped "<img src=x onerror" present in body HTML:', rawInBody);
console.log('DIALOG FIRED:', dialogFired);
console.log('VERDICT:', (dialogFired || injectedImg>0) ? 'XSS EXECUTES (BAD)' : 'escaped, no execution (GOOD)');
await browser.close();
