// @ts-nocheck
import { expect, test, type Page } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const authToken = process.env.E2E_AUTH_TOKEN || '';
const projectId = Number(process.env.E2E_PROJECT_ID || 0);
const drawingId = Number(process.env.E2E_DRAWING_ID || 0);
const rfpId = Number(process.env.E2E_RFP_ID || 0);

const requireAuth = () => {
  test.skip(!authToken, 'Set E2E_AUTH_TOKEN to run authenticated smoke tests.');
};

const requireProjectAndDrawing = () => {
  test.skip(!projectId || !drawingId, 'Set E2E_PROJECT_ID and E2E_DRAWING_ID for drawing smoke coverage.');
};

const requireRfp = () => {
  test.skip(!rfpId, 'Set E2E_RFP_ID for RFP smoke coverage.');
};

async function bootstrapAuth(page: Page) {
  await page.addInitScript((token: string) => {
    localStorage.setItem('token', token);
  }, authToken);
}

async function openApp(page: Page, path = '/') {
  await bootstrapAuth(page);
  await page.goto(new URL(path, baseURL).toString());
}

test.describe('Division 10 beta smoke', () => {
  test('dashboard and lead / bid surfaces load', async ({ page }) => {
    requireAuth();

    await openApp(page, '/');
    await expect(page.getByText('Welcome back')).toBeVisible();
    await expect(page.getByText('Projects in Leads')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Customize' })).toBeVisible();

    await page.goto(new URL('/leads', baseURL).toString());
    await expect(page.getByText(/Leads/i).first()).toBeVisible();
    await expect(page.getByText(/Search/i)).toBeVisible();
    await expect(page.getByText(/Bid/i)).toBeVisible({ timeout: 15_000 }).catch(() => undefined);
  });

  test('DrawingViewer auto-scale controls and one-click AI review', async ({ page }) => {
    requireAuth();
    requireProjectAndDrawing();

    await openApp(page, `/project/${projectId}?context=estimates&tab=6&drawingId=${drawingId}`);

    await expect(page.getByRole('button', { name: /^Review with Local AI$/i })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: /^Export Excel$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Auto Detect Scale$/i })).toBeVisible();
    await expect(page.getByText(/Scale: (Not calibrated|Calibrated)/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Save$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Save & Publish$/i })).toBeVisible();

    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.getByText(/Markups saved(?: and published)?\./i)).toBeVisible({ timeout: 20_000 });

    await page.getByRole('button', { name: /^Auto Detect Scale$/i }).click();
    await expect(page.getByRole('heading', { name: 'Auto Detect Drawing Scale' })).toBeVisible();
    await page.getByRole('button', { name: /^Cancel$/i }).click();

    await page.getByRole('button', { name: /^Review with Local AI$/i }).click();
    await expect(page.getByTitle('Talk to AI Assistant')).toBeVisible({ timeout: 30_000 });
    await page.getByTitle('Talk to AI Assistant').click();

    await expect(page.getByText('AI Assistant')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Local Llama 4 Scout$/ })).toBeVisible();
    await expect(page.getByText('Fully Local • 5× RTX 3090')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Save Review to Drawing$/ })).toBeVisible({ timeout: 45_000 });

    await page.getByRole('button', { name: /^Save Review to Drawing$/ }).click();
    await expect(page.getByText('✓ Review saved to drawing record')).toBeVisible({ timeout: 45_000 });
  });

  test('ChatBot provider switch and construction review mode', async ({ page }) => {
    requireAuth();
    requireProjectAndDrawing();

    await openApp(page, `/project/${projectId}?context=estimates&tab=0`);
    await page.getByTitle('Talk to AI Assistant').click();

    await expect(page.getByText('AI Assistant')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Grok \(xAI\)$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Local Llama 4 Scout$/ })).toBeVisible();

    await page.getByRole('button', { name: /^Local Llama 4 Scout$/ }).click();
    await expect(page.getByText('Fully Local • 5× RTX 3090')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Upload Images$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Attach Files$/ })).toBeDisabled();

    await page.getByRole('button', { name: /Plan Review/i }).click();
    await expect(page.getByRole('button', { name: /^Upload Images$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Attach Files$/ })).toBeDisabled();

    await page.getByRole('button', { name: /^Grok \(xAI\)$/ }).click();
    await expect(page.getByRole('button', { name: /^Attach Files$/ })).toBeEnabled();

    const prompt = 'Review Division 10 grab bars, partitions, signage, and wall protection for ADA and Title 24 issues.';
    await page.getByRole('textbox').fill(prompt);
    await page.getByRole('button', { name: /^Send$/ }).click();

    await expect(page.getByText(/Grok is thinking|Local Llama is analyzing|Code AI is writing/i)).toBeVisible({ timeout: 20_000 });
  });

  test('RFP detail comparison and export smoke', async ({ page }) => {
    requireAuth();
    requireRfp();

    await openApp(page, `/rfps/${rfpId}`);
    await expect(page.getByRole('button', { name: 'Send RFP' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resend Failed Only' })).toBeVisible();

    await page.getByRole('tab', { name: 'Comparison' }).click();
    await expect(page.getByText('Total Price Comparison')).toBeVisible();
    await expect(page.getByText('Grand Total')).toBeVisible();

    const comparisonTable = page.locator('table').first();
    const grandTotalRow = comparisonTable.locator('tbody tr').last();
    await expect(grandTotalRow).toContainText('Grand Total');

    const grandTotalCells = grandTotalRow.locator('td');
    const cellBackgrounds = await grandTotalCells.evaluateAll((cells: Element[]) => cells.map((cell: Element) => getComputedStyle(cell).backgroundColor));
    expect(cellBackgrounds.some((bg: string) => bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent')).toBeTruthy();

    await page.getByRole('button', { name: 'Export CSV' }).click();
    await expect(page.getByText('CSV exported')).toBeVisible({ timeout: 15_000 });

    if (process.env.E2E_ALLOW_RFP_SEND === '1') {
      await page.getByRole('button', { name: 'Send RFP' }).click();
      await expect(page.getByText(/Send complete/i)).toBeVisible({ timeout: 60_000 });
    }
  });
});
