// Run against a fresh disposable local Wrangler instance only.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:8787';
const config = { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true };
const code = 'graph TD\nAlpha --> Beta';
const input = { title: 'First %_ diagram', tags: ['one', 'a"b'], code, config };
const post = body => fetch(origin + '/api/diagrams', {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
async function read(path) {
  const response = await fetch(origin + '/api/' + path);
  assert.equal(response.status, 200);
  return response.json();
}
assert.deepEqual((await read('gallery')).items, []);
assert.equal((await post({ ...input, config: { ...config, securityLevel: 'loose' } })).status, 400);
assert.equal((await post({ ...input, code: '%%{init:{}}%%' })).status, 400);
assert.equal((await post({ ...input, code: 'x'.repeat(200000) })).status, 413);
assert.deepEqual((await read('gallery')).items, []);
const first = await post(input);
assert.equal(first.status, 201);
const { id, shareUrl } = await first.json();
assert.equal(shareUrl, origin + '/d/' + id);
assert.deepEqual((await read('diagrams/' + id)).item.config, config);
assert.equal((await post({ ...input, title: 'Second ABC diagram', tags: ['someone'] })).status, 201);
const page1 = await read('gallery?limit=1');
assert.equal(page1.hasMore, true);
const page2 = await read('gallery?limit=1&page=2');
assert.equal(page2.hasMore, false);
assert.notEqual(page1.items[0].id, page2.items[0].id);
for (const filter of ['q=%25_', 'tag=ONE', 'tag=a%22b']) {
  assert.deepEqual((await read('gallery?' + filter)).items.map(item => item.id), [id]);
}
console.log('D1 validation, round trip, pagination and filtering passed');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  page.on('dialog', dialog => dialog.accept(dialog.message().includes('Gallery title') ? 'Browser publish' : dialog.defaultValue()));
  await page.goto(origin);
  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  await editor.fill(code);
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'Publish Diagram' }).click();
  await page.getByRole('heading', { name: 'Browser publish' }).waitFor();
  await page.goto(shareUrl);
  await page.waitForFunction(source => document.querySelector('textarea')?.value === source, code);
  await editor.fill(code + ' --> Gamma');
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(source => document.querySelector('textarea')?.value === source, code + ' --> Gamma');
  console.log('Built SPA publish, gallery, permalink and working copy passed');
} finally {
  await browser.close();
}
for (let i = 0; i < 12; i++) {
  const response = await post(input);
  if (response.status === 429) {
    assert.equal(response.headers.get('Retry-After'), '60');
    console.log('Native local rate limit passed');
    break;
  }
  assert.equal(response.status, 201);
  assert.ok(i < 11, 'Expected 429');
}
