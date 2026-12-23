import DOMPurify from 'isomorphic-dompurify';

const ALLOWED_TAGS = [
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4',
  'hr', 'i', 'li', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup',
  'u', 'ul',
];

const ALLOWED_ATTR = ['href', 'target', 'rel', 'class'];
const SAFE_HREF_RE = /^(?:https?:|mailto:|tel:|\/|#)/i;

/**
 * Sanitize admin-authored rich-text HTML with DOMPurify allowlists.
 * Blocks scripts, event handlers, style injection, SVG/Math payloads, and javascript:/data: URIs.
 */
export function sanitizeAdminHtml(input: string): string {
  if (!input) return '';

  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName === 'href' && !SAFE_HREF_RE.test((data.attrValue || '').trim())) {
      data.attrValue = '#';
    }
  });

  try {
    return DOMPurify.sanitize(input, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|\/|#)/i,
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input'],
      FORBID_ATTR: ['style', 'srcdoc'],
    });
  } finally {
    DOMPurify.removeHook('uponSanitizeAttribute');
  }
}
