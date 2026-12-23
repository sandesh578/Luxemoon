import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@luxemoonnepal.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LuxeMoon@Nepal2026!';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function loginAdmin() {
  const res = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.250',
    },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(res.status, 200, `Admin login failed: ${res.status}`);
  const cookieHeader = res.headers.get('set-cookie') || '';
  const match = cookieHeader.match(/session=([^;]+)/);
  assert.ok(match, 'Admin session cookie missing');
  return `session=${match[1]}`;
}

async function runStage(concurrency, totalRequests, adminCookie) {
  const endpoints = [
    { path: '/', weight: 20, admin: false },
    { path: '/shop?page=2&sort=price_asc', weight: 18, admin: false },
    { path: '/api/products?suggest=1&q=Scale', weight: 12, admin: false },
    { path: '/api/products?paginated=1&page=10&q=Scale', weight: 12, admin: false },
    { path: '/products/anti-hair-fall-shampoo', weight: 10, admin: false },
    { path: '/admin', weight: 8, admin: true },
    { path: '/api/admin/orders?page=20&source=WHATSAPP', weight: 8, admin: true },
    { path: '/api/admin/orders?search=SCALE10K_Order_999', weight: 4, admin: true },
    { path: '/admin/inventory?page=5', weight: 4, admin: true },
    { path: '/admin/audit?page=5', weight: 2, admin: true },
    { path: '/admin/users?page=10', weight: 2, admin: true },
  ];

  const pool = [];
  for (const ep of endpoints) {
    for (let i = 0; i < ep.weight; i++) pool.push(ep);
  }

  let nextIdx = 0;
  const latencies = [];
  let errors = 0;
  const statusCounts = {};
  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRequests) break;
      const target = pool[idx % pool.length];
      const reqStart = performance.now();
      try {
        const res = await fetch(`${BASE}${target.path}`, {
          headers: target.admin ? { cookie: adminCookie } : {},
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        statusCounts[res.status] = (statusCounts[res.status] || 0) + 1;
        if (res.status >= 400) errors++;
      } catch {
        errors++;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalDurationMs = performance.now() - startedAt;
  latencies.sort((a, b) => a - b);

  const avgMs =
    latencies.length > 0
      ? latencies.reduce((sum, v) => sum + v, 0) / latencies.length
      : 0;
  const rps = totalRequests / (totalDurationMs / 1000);

  return {
    concurrency,
    totalRequests,
    totalDurationMs: Math.round(totalDurationMs),
    rps: Number(rps.toFixed(1)),
    avgMs: Number(avgMs.toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    p99Ms: Number(percentile(latencies, 99).toFixed(1)),
    errors,
    errorPct: Number(((errors / totalRequests) * 100).toFixed(2)),
    statusCounts,
  };
}

async function runSingleEndpointChecks(adminCookie) {
  const checks = [
    ['GET /', '/', false],
    ['GET /shop (10K products page 1)', '/shop', false],
    ['GET /shop?page=25&q=Keratin (10K search)', '/shop?page=25&q=Keratin', false],
    ['GET /api/products?suggest=1&q=Scale', '/api/products?suggest=1&q=Scale', false],
    ['GET /admin (10K orders dashboard)', '/admin', true],
    ['GET /api/admin/orders?page=40&source=WHATSAPP', '/api/admin/orders?page=40&source=WHATSAPP', true],
    ['GET /api/admin/orders?search=SCALE10K_Order_9999', '/api/admin/orders?search=SCALE10K_Order_9999', true],
    ['GET /api/admin/orders/export (10K+ streamed CSV)', '/api/admin/orders/export', true],
    ['GET /admin/products?page=20', '/admin/products?page=20', true],
    ['GET /admin/inventory?page=20', '/admin/inventory?page=20', true],
    ['GET /admin/inventory?tab=ledger&page=20', '/admin/inventory?tab=ledger&page=20', true],
    ['GET /admin/users?page=20', '/admin/users?page=20', true],
    ['GET /admin/audit?page=20', '/admin/audit?page=20', true],
    ['GET /admin/coupons', '/admin/coupons', true],
    ['GET /admin/transformations', '/admin/transformations', true],
  ];

  const results = [];
  for (const [label, path, isAdmin] of checks) {
    const start = performance.now();
    const res = await fetch(`${BASE}${path}`, {
      headers: isAdmin ? { cookie: adminCookie } : {},
    });
    const text = await res.text();
    const durationMs = Number((performance.now() - start).toFixed(1));
    assert.equal(res.status, 200, `${label} returned ${res.status}`);
    results.push({ label, status: res.status, durationMs, bytes: text.length });
  }
  return results;
}

async function main() {
  console.log(`Running 10K Admin + Concurrency Benchmark against ${BASE}...`);
  const adminCookie = await loginAdmin();

  console.log('\n--- 1. Single-Request 10K Endpoint Latencies ---');
  const singleResults = await runSingleEndpointChecks(adminCookie);
  for (const r of singleResults) {
    console.log(`  ✓ ${r.label}: HTTP ${r.status} in ${r.durationMs}ms (${(r.bytes / 1024).toFixed(1)} KB)`);
  }

  console.log('\n--- 2. Progressive Concurrent User Load Test ---');
  const levels = [
    { concurrency: 10, requests: 100 },
    { concurrency: 50, requests: 250 },
    { concurrency: 100, requests: 400 },
    { concurrency: 250, requests: 500 },
    { concurrency: 500, requests: 500 },
  ];

  const stages = [];
  for (const lvl of levels) {
    const res = await runStage(lvl.concurrency, lvl.requests, adminCookie);
    stages.push(res);
    console.log(
      `  • ${res.concurrency} concurrent (${res.totalRequests} reqs): ${res.rps} req/s | avg ${res.avgMs}ms | P50 ${res.p50Ms}ms | P95 ${res.p95Ms}ms | P99 ${res.p99Ms}ms | err ${res.errorPct}%`
    );
  }

  console.log('\nJSON_SUMMARY=' + JSON.stringify({ singleResults, stages }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
