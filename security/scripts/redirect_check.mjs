import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync("/home/user/dog-ear/.env.security","utf8").split("\n").filter(Boolean).map(l=>l.split(/=(.*)/).slice(0,2)));
const EMAIL = env.SEC_OUTB_EMAIL, PW = env.SEC_PASSWORD;
const wait = (ms) => new Promise(r=>setTimeout(r,ms));
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
async function run(nextVal) {
  const ctx = await b.newContext({ hostResolverRules: "MAP evil.example.com 127.0.0.1:3000" });
  const q = await ctx.newPage();
  let reachedEvil = false;
  q.on("framenavigated", (f) => { if (f === q.mainFrame() && new URL(f.url()).hostname === "evil.example.com") reachedEvil = true; });
  await q.goto("http://localhost:3000/signin?next=" + encodeURIComponent(nextVal));
  await q.waitForSelector("#email"); await q.fill("#email", EMAIL); await q.fill('input[type=password]', PW);
  await q.click("form button[type=submit]"); await wait(4500);
  const finalHost = new URL(q.url()).hostname, finalPath = new URL(q.url()).pathname;
  await ctx.close();
  return { nextVal, finalHost, finalPath, reachedEvil };
}
for (const n of ["/\\evil.example.com", "/shelf"]) console.log(JSON.stringify(await run(n)));
await b.close();
