import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http.js';
import type { Profile } from '../src/services/profiles.js';

test('health, authentication and role checks at the HTTP boundary', async (t) => {
  // Simulates the authenticated profile returned by Supabase verification and Prisma.
  const profiles: Record<string, Profile> = Object.fromEntries(
    (['HOUSEHOLD', 'COLLECTOR', 'ADMIN'] as const).map((role) => [
      role, { id: role.toLowerCase(), name: role, email: `${role.toLowerCase()}@example.test`, role },
    ]),
  );
  const server = createApp(async (token) => {
    if (!Object.hasOwn(profiles, token)) throw new HttpError(401, 'Invalid session.');
    return profiles[token];
  }).listen(0, '127.0.0.1');

  t.after(() => server.close());
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  function request(path: string, authorization?: string) {
    return fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      headers: authorization ? { Authorization: authorization } : {},
    });
  }

  assert.equal((await request('/health')).status, 200);
  for (const path of ['/auth/me', '/household/me', '/collector/me', '/admin/me']) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, 'Basic invalid')).status, 401);
    assert.equal((await request(path, 'Bearer invalid')).status, 401);
  }
  assert.equal((await request('/admin/me', 'Bearer HOUSEHOLD')).status, 403);
  assert.equal((await request('/collector/me', 'Bearer HOUSEHOLD')).status, 403);
  assert.equal((await request('/household/me', 'Bearer COLLECTOR')).status, 403);
  assert.equal((await request('/admin/me', 'Bearer COLLECTOR')).status, 403);
  assert.equal((await request('/collector/me', 'Bearer ADMIN')).status, 403);

  const admin = await request('/admin/me', 'Bearer ADMIN');
  assert.equal(admin.status, 200);
  assert.equal(admin.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await admin.json(), { profile: profiles.ADMIN });

  const current = await request('/auth/me?role=ADMIN&userId=another-user', 'Bearer HOUSEHOLD');
  assert.deepEqual(await current.json(), { profile: profiles.HOUSEHOLD });
});
