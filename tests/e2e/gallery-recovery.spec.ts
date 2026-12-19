import { test, type Page, type Route } from '@playwright/test';
import { editor, expect, fillEditor, waitForPreview } from './editor-helpers';

// The gallery is a lazy route chunk. When it can't be fetched (offline before
// the service worker is installed, or an old tab after a deploy), the gallery
// route says so with Try again, Reload and Back to editor, instead of blanking
// the whole app. Tagged @recovery so Firefox and WebKit run it too: they keep
// a failed module fetch for the page's lifetime, unlike current Chromium.

const DRAFT_TEXT = 'flowchart TD\nKeep --> Draft';
const GALLERY_CHUNK = /\/GalleryPage[.-]/;
const block = (route: Route) => route.abort('internetdisconnected');

async function stubGalleryApi(page: Page) {
  await page.route('**/api/gallery?*', (route) => route.fulfill({ json: { items: [], page: 1, limit: 24, hasMore: false } }));
}

const failed = (page: Page) => page.getByTestId('gallery-failed');

/** The draft is on disk, so a reload or a full navigation can bring it back. */
async function expectDraftSaved(page: Page) {
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('flowcanvas.draft.v2') || 'null')?.code))
    .toBe(DRAFT_TEXT);
}

test('a gallery chunk that fails from the editor shows a retry, not a blank app @recovery', async ({ page }) => {
  await stubGalleryApi(page);
  await page.goto('/');
  await fillEditor(editor(page), DRAFT_TEXT);
  await waitForPreview(page);
  await expectDraftSaved(page);

  await page.route(GALLERY_CHUNK, block);
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByTestId('desktop-menu').getByRole('button', { name: 'Public Gallery' }).click();
  await expect(page).toHaveURL(/\/gallery$/);
  await expect(failed(page).getByRole('alert'))
    .toHaveText("The gallery couldn't open. Check your connection and try again. Your diagram is safe.");
  await expect(failed(page).getByRole('button', { name: 'Back to editor' })).toBeVisible();

  // Still blocked: the second failure offers Reload, because Firefox and
  // Safari remember a failed module fetch until the page reloads.
  await failed(page).getByRole('button', { name: 'Try again' }).click();
  await expect(failed(page).getByRole('alert'))
    .toHaveText("The gallery still couldn't open. Reload the page to load it again. Your diagram is safe.");

  await page.unroute(GALLERY_CHUNK, block);
  await failed(page).getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { name: 'Browse reusable Mermaid diagrams.' })).toBeVisible();
  await expect(failed(page)).toHaveCount(0);

  // The draft survived the failures and the reload.
  await page.getByRole('button', { name: 'Editor', exact: true }).click();
  await expect(editor(page)).toHaveEditorText(DRAFT_TEXT);
});

test('opening /gallery while its chunk fails leads back to the editor with the draft intact @recovery', async ({ page }) => {
  await stubGalleryApi(page);
  await page.goto('/');
  await fillEditor(editor(page), DRAFT_TEXT);
  await waitForPreview(page);
  await expectDraftSaved(page);

  await page.route(GALLERY_CHUNK, block);
  await page.goto('/gallery');
  await expect(failed(page).getByRole('alert')).toHaveText(/The gallery couldn't open\./);

  await failed(page).getByRole('button', { name: 'Back to editor' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(editor(page)).toHaveEditorText(DRAFT_TEXT);
  await waitForPreview(page);
});
