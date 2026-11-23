// End-to-end check of a running backend and its database (Neon or local).
//
//   npm start                 # in one terminal: the backend with the variables from .env.local
//   npm run smoke             # in another: read-only checks
//   npm run smoke -- --write  # also writes: two test players, games, ratings, a correction.
//                             # Use it on a throwaway Neon branch (`neon checkout smoke-test`), not production.
//
// SMOKE_URL (default http://localhost:8080). --write needs an admin login that does not have to change its
// password: SMOKE_ADMIN_USERNAME and SMOKE_ADMIN_PASSWORD.

const base = process.env.SMOKE_URL ?? 'http://localhost:8080';
const write = process.argv.includes('--write');
let token = null;
let failures = 0;

async function call(method, path, body) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${typeof json === 'object' && json ? json.code ?? '' : ''} ${typeof json === 'object' && json ? json.detail ?? json.title ?? '' : ''}`.trim());
  return json;
}

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    console.log(`ok    ${name}${detail ? ` (${detail})` : ''} ${Date.now() - started} ms`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

async function waitForApp() {
  const deadline = Date.now() + 120_000;   // a scaled-to-zero database or a cold host can take a while
  for (;;) {
    try {
      const response = await fetch(base + '/api/ping');
      if (response.status === 204) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`no answer from ${base}/api/ping within 2 minutes`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

await check('the app answers', async () => { await waitForApp(); return base; });
await check('health, including the database connection', async () => {
  const health = await call('GET', '/actuator/health');
  if (health.status !== 'UP') throw new Error(`status ${health.status}`);
  return 'UP';
});

if (write) {
  const tag = `smoke${Date.now().toString(36)}`;
  let white, black, gameIds = [];
  await check('admin login', async () => {
    const result = await call('POST', '/api/auth/login', { username: process.env.SMOKE_ADMIN_USERNAME, password: process.env.SMOKE_ADMIN_PASSWORD });
    token = result.accessToken;
    if (!token) throw new Error('no access token');
  });
  await check('create two players', async () => {
    white = await call('POST', '/api/admin/players', { username: `${tag}w`, displayName: `Smoke ${tag} A` });
    black = await call('POST', '/api/admin/players', { username: `${tag}b`, displayName: `Smoke ${tag} B` });
    return `${white.id}, ${black.id}`;
  });
  await check('register 12 rated games (each a transaction with row locks)', async () => {
    for (let i = 0; i < 12; i++) {
      const game = await call('POST', '/api/games', { whiteId: i % 2 ? black.id : white.id, blackId: i % 2 ? white.id : black.id,
        result: ['WHITE_WIN', 'BLACK_WIN', 'DRAW'][i % 3], rated: true, timeControl: '5+3' });
      gameIds.push(game.id);
    }
    return `${gameIds.length} games`;
  });
  await check('ratings and statistics read back', async () => {
    const stats = await call('GET', `/api/users/${white.id}/stats`);
    if (stats.games !== 12) throw new Error(`expected 12 games, got ${stats.games}`);
    return `${stats.user.displayName}: ${stats.ratings.BLITZ.rating} blitz`;
  });
  await check('correct a result (recomputes the category under table locks)', async () => {
    const before = (await call('GET', `/api/users/${white.id}/stats`)).ratings.BLITZ.rating;
    await call('POST', `/api/admin/games/${gameIds[0]}/correct`, { result: 'BLACK_WIN', reason: 'Smoke test' });
    const after = (await call('GET', `/api/users/${white.id}/stats`)).ratings.BLITZ.rating;
    if (after >= before) throw new Error(`rating did not fall: ${before} → ${after}`);
    return `${before} → ${after}`;
  });
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
