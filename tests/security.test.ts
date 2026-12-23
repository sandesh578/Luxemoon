import assert from 'node:assert/strict';
import { assertSameOrigin, sanitizeExternalHref, maskEmail, maskPhone } from '../lib/security';

// 1. Origin / CSRF verification
{
  const sameOriginReq = new Request('https://luxemoonnepal.com/api/orders', {
    method: 'POST',
    headers: {
      host: 'luxemoonnepal.com',
      origin: 'https://luxemoonnepal.com',
    },
  });
  assert.equal(assertSameOrigin(sameOriginReq), null, 'Same-origin request must be allowed');

  const crossOriginReq = new Request('https://luxemoonnepal.com/api/orders', {
    method: 'POST',
    headers: {
      host: 'luxemoonnepal.com',
      origin: 'https://evil.example',
    },
  });
  const blocked = assertSameOrigin(crossOriginReq);
  assert.equal(blocked?.status, 403, 'Cross-origin request must be blocked with 403');

  const nullOriginReq = new Request('https://luxemoonnepal.com/api/orders', {
    method: 'POST',
    headers: {
      host: 'luxemoonnepal.com',
      origin: 'null',
    },
  });
  assert.equal(assertSameOrigin(nullOriginReq)?.status, 403, 'null origin must be blocked with 403');

  const crossRefererReq = new Request('https://luxemoonnepal.com/api/orders', {
    method: 'POST',
    headers: {
      host: 'luxemoonnepal.com',
      referer: 'https://phish.example/form.html',
    },
  });
  assert.equal(assertSameOrigin(crossRefererReq)?.status, 403, 'Cross-site referer must be blocked with 403');

  const cliReq = new Request('https://luxemoonnepal.com/api/orders', {
    method: 'POST',
    headers: { host: 'luxemoonnepal.com' },
  });
  assert.equal(assertSameOrigin(cliReq), null, 'Origin-free server/CLI request must remain allowed');
}

// 2. External link URL validation
assert.equal(sanitizeExternalHref('https://instagram.com/luxemoon'), 'https://instagram.com/luxemoon');
assert.equal(sanitizeExternalHref('/shop?filter=new'), '/shop?filter=new');
assert.equal(sanitizeExternalHref('//evil.example/steal'), null);
assert.equal(sanitizeExternalHref('javascript:alert(1)'), null);
assert.equal(sanitizeExternalHref('data:text/html,<script>alert(1)</script>'), null);

// 3. Log masking
assert.equal(maskEmail('sandesh@example.com'), 'sa***@example.com');
assert.equal(maskPhone('9841234567'), '******4567');

console.log('security unit tests passed.');
