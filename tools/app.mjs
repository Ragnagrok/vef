// Drives apps/tasks, a page and its server, in a browser: the calls of Api
// go to the server and back. check.sh runs it with the server it started:
// node tools/app.mjs http://localhost:PORT
import { chromium } from 'playwright';

const url = process.argv[2];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));

const soon = async (holds, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) if (await holds()) return true;
  return false;
};
const items = () => page.locator('li').allInnerTexts();
const problem = () => page.locator('.problem').innerText();
let good = false;
try {
  await page.goto(url);
  await page.waitForSelector('input[placeholder]');
  const add = async (title) => { await page.fill('input[placeholder]', title); await page.click('text=Add'); };
  await add('Learn Hago');
  const one = await soon(async () => (await items()).join() === ' Learn Hago');
  await add('Write a page');
  const two = await soon(async () => (await items()).length === 2);
  // what the server refuses comes back as a value
  await add('');
  const refused = await soon(async () => (await problem()) === 'a task needs a title');
  await page.locator('li input').first().click();
  const toggled = await soon(async () => await page.locator('li input').first().isChecked());
  await page.click('text=Clear the done ones');
  const cleared = await soon(async () => (await items()).join() === ' Write a page');
  // the server kept them: another page sees the same
  const other = await browser.newPage();
  await other.goto(url);
  const kept = await soon(async () => (await other.locator('li').allInnerTexts()).join() === ' Write a page');
  good = one && two && refused && toggled && cleared && kept && problems.length === 0;
  if (!good) console.log({ one, two, refused, toggled, cleared, kept, problems });
} catch (e) {
  console.log(e.message.split('\n')[0]);
}
console.log((good ? 'ok   ' : 'FAIL ') + 'apps/tasks, a page and its server, in a browser');
await browser.close();
process.exit(good ? 0 : 1);
