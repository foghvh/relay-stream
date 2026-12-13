import { expect, test } from '@playwright/test';

test('keeps one Rave video mounted and moves through Host and Watch entry screens', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('video#stage')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Watch together.' }),
  ).toBeVisible();

  await page.getByRole('button', { name: /Host Share your screen/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Enter your PIN.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();

  await page.getByRole('button', { name: /Watch Join a room/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Enter the room code.' }),
  ).toBeVisible();
  await page.getByRole('textbox', { name: 'Room code' }).fill('abc-234');
  await expect(page.getByRole('button', { name: 'Join room' })).toBeEnabled();
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Could not connect to the room. Check your connection.',
  );
});

test('shows the deployed Rave compatibility test without adding another video element', async ({
  page,
}) => {
  await page.goto('/?rave-test=1');
  await expect(
    page.getByRole('heading', { name: 'Rave player test' }),
  ).toBeVisible();
  await expect(page.locator('video#stage')).toHaveCount(1);
  await expect(page.locator('video#stage')).toHaveAttribute(
    'src',
    '/rave-test-v3.webm',
  );
});
