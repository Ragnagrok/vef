// Drives each example in a browser, as someone who tries it would: presses its
// buttons, writes, drops files, holds the arrows. check.sh runs it on the pages
// it has built: node tools/browser.mjs PAGES
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const pages = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const server = createServer(async (q, r) => {
  const path = join(pages, decodeURIComponent(q.url).replace(/\/$/, '/index.html'));
  try {
    const body = await readFile(path);
    r.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;

// WebGL without a graphics card
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;

// Opens an example, and says whether what it should do holds.
async function example(name, holds, options = {}) {
  const context = await browser.newContext({ viewport: { width: 600, height: 600 }, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('favicon') && !m.location().url.endsWith('favicon.ico') && problems.push(m.text()));
  let good = false;
  try {
    await page.goto(`http://localhost:${port}/${name}/`);
    await page.waitForFunction(() => document.querySelector('#vef')?.childNodes.length > 0, null, { timeout: 15000 });
    good = await holds(page);
  } catch (e) {
    problems.push(e.message.split('\n')[0]);
  }
  if (good !== true || problems.length) failed++;
  console.log(`${good === true && !problems.length ? 'ok  ' : 'FAIL'} ${name} in a browser`, ...problems);
  await context.close();
}

const shown = (page) => page.innerText('#vef');
const pause = (page, ms = 80) => page.waitForTimeout(ms);
// Whether something comes to hold, and within how long.
const soon = async (page, f, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(page, 30)) if (await f()) return true;
  return false;
};
const hold = async (page, keys, ms) => {
  for (const k of keys) await page.keyboard.down(k);
  await pause(page, ms);
  for (const k of keys) await page.keyboard.up(k);
  await pause(page);
};

// --- HTML ---

await example('hello', async (p) => (await shown(p)) === 'Hello!');
await example('groceries', async (p) => (await p.locator('li').count()) === 9 && (await shown(p)).includes('Quinoa'));
await example('shapes', async (p) => (await p.locator('svg > *').count()) === 5 && (await p.locator('svg text').textContent()) === 'Welcome to Shapes Club');

// --- user input ---

await example('buttons', async (p) => {
  for (let i = 0; i < 3; i++) await p.click('text=+');
  await p.click('text="-"');
  return soon(p, async () => (await shown(p)).includes('2'));
});
await example('text-fields', async (p) => {
  await p.locator('input').pressSequentially('añb');
  const reversed = await soon(p, async () => (await shown(p)).trim() === 'bña');
  // writing in the middle does not move the cursor
  await p.evaluate(() => document.querySelector('input').setSelectionRange(0, 0));
  await p.keyboard.type('xy');
  return reversed && soon(p, async () => (await p.inputValue('input')) === 'xyañb' && (await shown(p)).trim() === 'bñayx');
});
await example('forms', async (p) => {
  const empty = (await shown(p)).includes('OK');
  await p.locator('input').nth(1).fill('abc');
  const differ = await soon(p, async () => (await shown(p)).includes('do not match'));
  const red = await p.evaluate(() => getComputedStyle(document.querySelector('#vef div div')).color);
  await p.locator('input').nth(2).fill('abc');
  return empty && differ && red === 'rgb(255, 0, 0)' && soon(p, async () => (await shown(p)).includes('OK'));
});

// --- random ---

const several = async (p, read, times = 40) => {
  const seen = new Set();
  for (let i = 0; i < times; i++) {
    await p.click('button');
    await pause(p, 30);
    seen.add(await read());
  }
  return [...seen];
};
await example('numbers', async (p) => {
  const faces = await several(p, () => p.innerText('h1'));
  return faces.length >= 4 && faces.every((n) => +n >= 1 && +n <= 6);
});
await example('cards', async (p) => (await several(p, () => shown(p))).length > 4);
await example('positions', async (p) => {
  const places = await several(p, async () => JSON.stringify(await p.locator('button').boundingBox()), 5);
  return places.length > 3;
});

// --- HTTP ---

await example('book', async (p) => {
  await p.waitForSelector('pre');
  return (await p.innerText('pre')).length > 600000;
});
await example('quotes', async (p) => {
  await p.waitForSelector('blockquote');
  const quotes = await several(p, async () => (await p.waitForSelector('blockquote')).innerText(), 15);
  return quotes.length > 2 && /^— .+ by .+ \(\d{4}\)$/.test(await p.innerText('p'));
});

// --- time ---

await example('time', async (p) => {
  const first = (await soon(p, async () => /^\d\d:\d\d:\d\d$/.test(await shown(p)))) && (await shown(p));
  const hour = await p.evaluate(() => String(new Date().getHours()).padStart(2, '0'));
  return first !== false && first.startsWith(hour) && soon(p, async () => (await shown(p)) !== first);
}, { timezoneId: 'America/Argentina/Buenos_Aires' });
await example('clock', async (p) => {
  const second = () => p.locator('line').nth(2).getAttribute('x2');
  await pause(p, 200);
  const first = await second();
  return soon(p, async () => (await second()) !== first);
});

// --- files ---

const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const file = (name) => ({ name, mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') });
const choose = async (p) => {
  const chooser = p.waitForEvent('filechooser');
  await p.click('button');
  await (await chooser).setFiles([file('chosen.png')]);
};
// Whether the place says that it would take the file, and then takes it.
const drop = async (p) => {
  const send = (target, event) =>
    p.evaluate(([target, event, pixel]) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0))], 'dropped.png', { type: 'image/png' }));
      return !document.querySelector(target).dispatchEvent(new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer: data }));
    }, [target, event, pixel]);
  const over = await send('#vef > div', 'dragenter');
  const marked = await soon(p, () => p.evaluate(() => document.querySelector('#vef > div').style.border.includes('purple')));
  return over && marked && (await send('#vef button', 'drop'));
};
await example('upload', async (p) => {
  await p.setInputFiles('input', [file('a.png'), file('b.png')]);
  return soon(p, async () => (await shown(p)).includes('a.png (image/png, 70 bytes),b.png'));
});
await example('drag-and-drop', async (p) => {
  await choose(p);
  const chosen = await soon(p, async () => (await shown(p)).includes('chosen.png'));
  return chosen && (await drop(p)) && soon(p, async () => (await shown(p)).includes('dropped.png'));
});
await example('image-previews', async (p) => {
  const previews = () => p.evaluate(() => [...document.querySelectorAll('#vef div div div')].filter((e) => e.style.backgroundImage.startsWith('url("data:image/png')).length);
  await choose(p);
  return (await soon(p, async () => (await previews()) === 1)) && (await drop(p));
});

// --- WebGL ---

const seen = (p) => p.locator('canvas').screenshot();
const moves = async (p) => {
  await p.waitForSelector('canvas');
  await pause(p, 300);
  const first = await seen(p);
  return soon(p, async () => !first.equals(await seen(p)));
};
await example('triangle', moves);
await example('cube', moves);
await example('crate', moves);
await example('runestone', async (p) => {
  await p.waitForSelector('canvas');
  await p.mouse.move(80, 80);
  await pause(p, 200);
  const there = await seen(p);
  await p.mouse.move(520, 420);
  return soon(p, async () => !there.equals(await seen(p)));
});
await example('first-person', async (p) => {
  await p.waitForSelector('canvas');
  await pause(p, 400);
  const far = await seen(p);
  await hold(p, ['ArrowUp'], 600);
  return !far.equals(await seen(p));
});

// --- playground ---

const place = (p, shape) => p.locator(shape).first().getAttribute('transform');
await example('picture', async (p) => (await p.locator('svg > *').count()) === 2);
await example('animation', async (p) => {
  const first = await place(p, 'rect');
  return soon(p, async () => (await place(p, 'rect')) !== first);
});
await example('mouse', async (p) => {
  const faded = (n) => soon(p, async () => (await p.locator('ellipse').getAttribute('opacity')) === n);
  await p.mouse.move(400, 200);
  const under = await soon(p, async () => (await place(p, 'ellipse')) === 'translate(100,-100)');
  await p.mouse.down();
  const down = await faded('0.2');
  await p.mouse.up();
  return under && down && faded(null);
});
await example('keyboard', async (p) => {
  await hold(p, ['ArrowRight', 'ArrowUp'], 400);
  const there = await place(p, 'rect');
  await pause(p, 200);
  return /^translate\(\d+,-\d+\)$/.test(there) && there === (await place(p, 'rect'));
});
await example('turtle', async (p) => {
  await hold(p, ['ArrowLeft'], 500);
  await hold(p, ['ArrowUp'], 500);
  return /^translate\([\d.]+,-[\d.]+\) rotate\(-\d+\)$/.test(await place(p, 'image'));
});
await example('viking', async (p) => {
  const does = (what) => soon(p, async () => (await p.locator('image').getAttribute('href')) === `${what}.svg`);
  const stands = await does('stand-right');
  await p.keyboard.down('ArrowLeft');
  const walks = await does('walk-left');
  await p.keyboard.down('ArrowUp');
  const jumps = await does('jump-left');
  await p.keyboard.up('ArrowUp');
  const lands = await does('walk-left');
  await p.keyboard.up('ArrowLeft');
  return stands && walks && jumps && lands && does('stand-left');
});

// --- long lists ---

await example('bench', async (p) => {
  const rows = () => p.locator('tbody tr').count();
  const label = (n) => p.locator(`tbody tr:nth-child(${n}) td`).first().innerText();
  await p.click('#run');
  const made = await soon(p, async () => (await rows()) === 1000);
  // an element that changes its place is the same element
  await p.evaluate(() => { window.second = document.querySelector('tbody tr:nth-child(2)'); });
  await p.click('#swaprows');
  const swapped = (await soon(p, async () => (await label(2)) === '999')) && (await label(999)) === '2';
  const same = await p.evaluate(() => document.querySelector('tbody tr:nth-child(999)') === window.second);
  // and what is remembered still hears
  await p.click('tbody tr:nth-child(3) td:nth-child(2) a');
  const chosen = await soon(p, async () => (await p.locator('tr.danger').count()) === 1);
  await p.locator('tbody tr:nth-child(1) td:nth-child(3) a span').dispatchEvent('click'); // an icon, with no size here
  const removed = await soon(p, async () => (await rows()) === 999);
  // a browser has little room for calls inside calls
  await p.click('#runlots');
  const lots = await soon(p, async () => (await rows()) === 10000, 15000);
  await p.click('#runlots');
  const replaced = await soon(p, async () => (await label(1)) === '11001', 15000);
  await p.click('#add');
  return made && swapped && same && chosen && removed && lots && replaced && soon(p, async () => (await rows()) === 11000, 15000);
});

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
