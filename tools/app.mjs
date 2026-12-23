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
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) if (await holds().catch(() => false)) return true;
  return false;
};
const items = async (p = page) => (await p.locator('li').allInnerTexts()).map((s) => s.trim()).join();
const problem = () => page.locator('.problem').innerText();
const path = (p = page) => p.evaluate(() => location.pathname + location.hash);
const heading = (p = page) => p.locator('h1').innerText();
const steps = {};
try {
  await page.goto(url);
  await page.waitForSelector('input[placeholder]');
  // a page made by the server is seen before its program hears anything
  await page.waitForSelector('#vef:not([data-vef-nodes])');
  await page.evaluate(() => { window.same = true; }); // the page is never loaded again
  const add = async (title) => { await page.fill('input[placeholder]', title); await page.keyboard.press('Enter'); };
  await add('Learn Hago');
  steps.one = await soon(async () => (await items()) === 'Learn Hago');
  await add('Write a page');
  steps.two = await soon(async () => (await items()) === 'Learn Hago,Write a page');
  // what the server refuses comes back as a value
  await add('');
  await page.locator('nav a').first().focus();
  await page.locator('button[type=submit]').click();
  steps.refused = await soon(async () => (await problem()) === 'a task needs a title' && (await page.evaluate(() => document.activeElement.id)) === 'title');
  await page.locator('li input').first().click();
  steps.toggled = await soon(async () => await page.locator('li input').first().isChecked());

  // each link goes to its address, and the browser's buttons go back and forth
  await page.click('text=Open');
  steps.open = await soon(async () => (await path()) === '/open' && (await items()) === 'Write a page' && (await page.title()) === 'Open tasks');
  steps.here = (await page.locator('nav a[aria-current=page]').innerText()) === 'Open';
  await page.click('text=Write a page');
  steps.task = await soon(async () => (await path()) === '/tasks/2' && (await heading()) === 'Write a page' && (await page.title()) === 'Write a page');
  await page.goBack();
  steps.back = await soon(async () => (await path()) === '/open' && (await items()) === 'Write a page');
  await page.goForward();
  steps.forward = await soon(async () => (await path()) === '/tasks/2' && (await heading()) === 'Write a page');
  steps.same = await page.evaluate(() => window.same === true);
  // as a link, it opens in another tab if the key for that is held
  const [tab] = await Promise.all([page.context().waitForEvent('page'), page.click('text=Done', { modifiers: ['ControlOrMeta'] })]);
  steps.tab = await soon(async () => (await path(tab)) === '/done' && (await items(tab)) === 'Learn Hago') && (await path()) === '/tasks/2';
  await tab.close();
  // the page loaded at an address of its own, by the server
  await page.reload();
  steps.reloaded = await soon(async () => (await path()) === '/tasks/2' && (await heading()) === 'Write a page');
  await page.goto(url + '/nowhere/at/all');
  steps.nowhere = await soon(async () => (await page.innerText('body')).includes('There is nothing at this address.'));
  await page.click('text=All');
  steps.home = await soon(async () => (await path()) === '/' && (await items()) === 'Learn Hago,Write a page');

  // one further down begins at its top, and the browser goes back to where it was
  for (let i = 0; i < 40; i++) { await add('Task ' + i); await soon(async () => (await items()).endsWith('Task ' + i)); }
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(200);
  const down = await page.evaluate(() => window.scrollY);
  await page.locator('li a').nth(30).evaluate((a) => a.click());
  steps.top = down > 0 && await soon(async () => (await path()) === '/tasks/31' && (await page.evaluate(() => window.scrollY)) === 0);
  await page.goBack();
  steps.where = await soon(async () => Math.abs((await page.evaluate(() => window.scrollY)) - down) < 2);

  await page.click('text=Clear the done ones');
  steps.cleared = await soon(async () => (await items()).startsWith('Write a page'));
  // the server kept them: another page sees the same
  const other = await browser.newPage();
  await other.goto(url);
  steps.kept = await soon(async () => (await items(other)).startsWith('Write a page'));
} catch (e) {
  problems.push(e.message.split('\n')[0]);
}
const good = Object.keys(steps).length === 18 && Object.values(steps).every(Boolean) && problems.length === 0;
if (!good) console.log(steps, problems);
console.log((good ? 'ok   ' : 'FAIL ') + 'apps/tasks, a page of several addresses and its server, in a browser');
await browser.close();
process.exit(good ? 0 : 1);
