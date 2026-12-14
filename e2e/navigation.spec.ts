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

test('supports guest avatar persistence, YouTube browser/queue, chat, and responsive Rave room on desktop and mobile', async ({
  page,
}) => {
  await page.route('**/api/youtube/feed**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        configured: true,
        items: [
          {
            videoId: 'dQw4w9WgXcQ',
            title: 'Mock YouTube Track',
            channel: 'Relay Channel',
            thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
            durationSeconds: 185,
            viewCount: '1.2M views',
          },
        ],
      }),
    });
  });

  await page.routeWebSocket('**/api/rooms/ABC234/ws', (ws) => {
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw)) as Record<string, unknown>;
      if (msg.type === 'hello') {
        ws.send(
          JSON.stringify({
            v: 1,
            type: 'welcome',
            viewerId: 'viewer_e2e_1',
            viewerToken: 't'.repeat(32),
            iceServers: [],
            roomState: {
              live: false,
              hostOnline: true,
              viewerCount: 1,
              locked: false,
              privateMode: false,
              askFirst: false,
              participants: [
                {
                  id: 'host',
                  role: 'host',
                  name: 'Host',
                  avatarId: 'spark',
                  approved: true,
                },
                {
                  id: 'viewer_e2e_1',
                  role: 'viewer',
                  name: 'Nadia',
                  avatarId: 'luna',
                  approved: true,
                },
              ],
            },
            chatHistory: [],
            queue: { seq: 0, currentIndex: -1, items: [] },
            playback: {
              seq: 0,
              mediaKind: 'none',
              mediaId: null,
              title: null,
              channel: null,
              paused: true,
              position: 0,
              rate: 1,
              serverTime: Date.now(),
              updatedBy: '',
            },
          }),
        );
      } else if (msg.type === 'chat-send') {
        ws.send(
          JSON.stringify({
            v: 1,
            type: 'chat-message',
            message: {
              seq: 1,
              id: 'msg_e2e_1',
              clientMessageId: msg.clientMessageId,
              senderId: 'viewer_e2e_1',
              senderRole: 'viewer',
              displayName: 'Nadia',
              avatarId: 'luna',
              text: msg.text,
              serverTime: Date.now(),
            },
          }),
        );
      } else if (msg.type === 'queue-add') {
        const item = {
          id: 'q_e2e_1',
          kind: 'youtube',
          videoId: msg.videoId,
          title: msg.title,
          channel: msg.channel ?? 'YouTube',
          thumbnailUrl: msg.thumbnailUrl,
          addedById: 'viewer_e2e_1',
          addedByName: 'Nadia',
          addedByAvatarId: 'luna',
          addedAt: Date.now(),
        };
        ws.send(
          JSON.stringify({
            v: 1,
            type: 'queue-state',
            queue: { seq: 1, currentIndex: 0, items: [item] },
          }),
        );
        ws.send(
          JSON.stringify({
            v: 1,
            type: 'playback-state',
            playback: {
              seq: 1,
              mediaKind: 'youtube',
              mediaId: msg.videoId,
              title: msg.title,
              channel: msg.channel ?? 'YouTube',
              paused: false,
              position: 0,
              rate: 1,
              serverTime: Date.now(),
              updatedBy: 'Nadia',
            },
          }),
        );
      }
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: /Watch Join a room/ }).click();
  await page.getByRole('textbox', { name: 'Room code' }).fill('ABC234');
  await page
    .getByRole('textbox', { name: 'Your name (optional)' })
    .fill('Nadia');
  await page.getByRole('button', { name: 'Luna' }).click();
  await page.getByRole('button', { name: 'Join room' }).click();

  await expect(page.locator('[data-ui="room-workspace"]')).toBeVisible();
  const savedProfile = await page.evaluate(() =>
    localStorage.getItem('relay:guest-profile:v1:ABC234'),
  );
  expect(savedProfile).toContain('Nadia');
  expect(savedProfile).toContain('luna');

  // Open YouTube browser & queue a video
  await page
    .getByRole('button', { name: 'YouTube', exact: true })
    .first()
    .click();
  await expect(page.locator('[data-ui="youtube-browser"]')).toBeVisible();
  await expect(page.getByText('Mock YouTube Track')).toBeVisible();
  await page.getByRole('button', { name: 'Play now' }).click();
  await expect(page.getByText('Mock YouTube Track').first()).toBeVisible();

  // Send a chat message
  const chatInput = page.getByRole('textbox', { name: 'Chat' });
  await chatInput.fill('Hello Rave room!');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Hello Rave room!')).toBeVisible();

  // Switch to mobile viewport and open Settings bottom sheet
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator('[data-ui="room-header"]')
    .getByRole('button', { name: 'Settings' })
    .click();
  await expect(page.locator('[data-ui="settings-sheet"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide Player' })).toBeVisible();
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
