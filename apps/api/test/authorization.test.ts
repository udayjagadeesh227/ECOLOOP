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
  const priorCors=process.env.CORS_ALLOWED_ORIGINS;
  process.env.CORS_ALLOWED_ORIGINS='https://ecoloop.example.invalid';
  const server = createApp(async (token) => {
    if (!Object.hasOwn(profiles, token)) throw new HttpError(401, 'Invalid session.');
    return profiles[token];
  }).listen(0, '127.0.0.1');

  if(priorCors===undefined)delete process.env.CORS_ALLOWED_ORIGINS;
  else process.env.CORS_ALLOWED_ORIGINS=priorCors;
  t.after(() => server.close());
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  function request(path: string, authorization?: string) {
    return fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      headers: authorization ? { Authorization: authorization } : {},
    });
  }

  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-content-type-options'),'nosniff');
  assert.equal(health.headers.get('x-frame-options'),'DENY');
  const preflight = await fetch(`http://127.0.0.1:${address.port}/api/auth/me`,{
    method:'OPTIONS',headers:{Origin:'https://unapproved.example.invalid','Access-Control-Request-Method':'GET'},
  });
  assert.equal(preflight.status,403);
  assert.equal(preflight.headers.get('access-control-allow-origin'),null);
  const allowed = await fetch(`http://127.0.0.1:${address.port}/api/auth/me`,{
    method:'OPTIONS',headers:{Origin:'https://ecoloop.example.invalid','Access-Control-Request-Method':'GET'},
  });
  assert.equal(allowed.status,204);
  assert.equal(allowed.headers.get('access-control-allow-origin'),'https://ecoloop.example.invalid');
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

  for(let i=0;i<30;i++){
    const response=await fetch(`http://127.0.0.1:${address.port}/api/auth/portals/household`,{method:'POST'});
    assert.equal(response.status,401);
  }
  const limited=await fetch(`http://127.0.0.1:${address.port}/api/auth/portals/household`,{method:'POST'});
  assert.equal(limited.status,429);
  assert(Number(limited.headers.get('retry-after'))>0);
});
