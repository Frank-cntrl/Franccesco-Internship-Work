# Security Headers

This document describes the security headers implemented in the Witness backend API to protect against common web vulnerabilities.

## Overview

The security headers middleware (`src/middleware/securityHeaders.ts`) adds comprehensive security headers to all API responses. These headers provide defense-in-depth protection against:

- Clickjacking attacks
- Cross-site scripting (XSS)
- MIME type confusion
- Man-in-the-middle attacks
- Information leakage
- Privacy-invasive tracking

## Headers Implemented

### Strict-Transport-Security (HSTS)

**Purpose:** Forces browsers to only connect via HTTPS for a specified period.

**Default Value:**
```
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

**Configuration:**
```typescript
securityHeaders({
  enableHSTS: true,           // Enable/disable HSTS
  hstsMaxAge: 31536000,       // Duration in seconds (1 year default)
  hstsIncludeSubdomains: true, // Include subdomains
  hstsPreload: false,         // HSTS preload list (requires careful consideration)
})
```

**Notes:**
- Cloudflare Workers always serve over HTTPS in production
- HSTS tells browsers to remember this preference
- Be cautious with `preload` as it's difficult to undo

---

### X-Content-Type-Options

**Purpose:** Prevents MIME type sniffing, which can lead to XSS attacks.

**Value:**
```
X-Content-Type-Options: nosniff
```

This header is always enabled and cannot be disabled.

---

### X-Frame-Options

**Purpose:** Prevents clickjacking by controlling whether the page can be embedded in frames.

**Value:**
```
X-Frame-Options: DENY
```

**Why DENY instead of SAMEORIGIN:**
- This is a pure API backend, not a web page
- No legitimate reason to frame API responses
- DENY is more restrictive and secure

---

### Content-Security-Policy (CSP)

**Purpose:** Controls which resources can be loaded and executed.

**Default Value:**
```
Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'
```

**Configuration:**
```typescript
securityHeaders({
  contentSecurityPolicy: {
    'default-src': "'self'",
    'script-src': "'self' 'unsafe-inline'",
    // ... other directives
  },
  // Or disable CSP entirely:
  contentSecurityPolicy: null,
})
```

**Default Directives:**
| Directive | Value | Purpose |
|-----------|-------|---------|
| `default-src` | `'none'` | Blocks all resource loading by default |
| `frame-ancestors` | `'none'` | Prevents embedding in frames (CSP version of X-Frame-Options) |
| `form-action` | `'none'` | Blocks form submissions |
| `base-uri` | `'none'` | Prevents `<base>` tag injection |

---

### X-XSS-Protection

**Purpose:** Enables browser's built-in XSS filter (legacy browsers).

**Value:**
```
X-XSS-Protection: 1; mode=block
```

**Configuration:**
```typescript
securityHeaders({
  enableXSSProtection: true, // Enable/disable
})
```

**Notes:**
- Deprecated in modern browsers (CSP is preferred)
- Still useful for legacy browser support
- `mode=block` is safer than filtering, which can introduce vulnerabilities

---

### Referrer-Policy

**Purpose:** Controls how much referrer information is sent with requests.

**Value:**
```
Referrer-Policy: strict-origin-when-cross-origin
```

This provides a good balance:
- Same-origin: Full referrer sent
- Cross-origin: Only origin sent (not path)
- Downgrade (HTTPS to HTTP): No referrer sent

---

### Permissions-Policy

**Purpose:** Controls which browser features are available.

**Default Value:**
```
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()
```

**Configuration:**
```typescript
securityHeaders({
  permissionsPolicy: {
    'fullscreen': '(self)',     // Allow fullscreen for same origin
    'camera': '()',             // Deny camera access
  },
})
```

**Default Restrictions:**
All browser features are disabled by default because this is an API backend with no need for:
- Sensor access (accelerometer, gyroscope, magnetometer)
- Media devices (camera, microphone)
- Location services
- Payment APIs
- USB access
- FLoC/Topics API tracking (`interest-cohort`)

---

### X-Permitted-Cross-Domain-Policies

**Purpose:** Prevents Adobe Flash/Acrobat from loading cross-domain policy files.

**Value:**
```
X-Permitted-Cross-Domain-Policies: none
```

---

### Cache-Control

**Purpose:** Prevents caching of sensitive API responses.

**Default Value:**
```
Cache-Control: no-store, no-cache, must-revalidate
```

**Configuration:**
```typescript
securityHeaders({
  cacheControl: 'private, max-age=0', // Custom value
  cacheControl: '',                    // Disable header
})
```

**Why no caching by default:**
- API responses may contain sensitive data
- Prevents stale authentication data
- Critical for authenticated endpoints

---

### X-Download-Options

**Purpose:** Prevents Internet Explorer from executing downloads in the site's context.

**Value:**
```
X-Download-Options: noopen
```

---

## Usage

### Basic Usage

```typescript
import { Hono } from 'hono';
import { securityHeaders } from './middleware/securityHeaders';

const app = new Hono();

// Apply to all routes
app.use('*', securityHeaders());
```

### Custom Configuration

```typescript
app.use('*', securityHeaders({
  // HSTS settings
  enableHSTS: true,
  hstsMaxAge: 63072000,  // 2 years
  hstsPreload: true,     // After testing on hstspreload.org

  // Custom CSP for specific needs
  contentSecurityPolicy: {
    'default-src': "'self'",
    'connect-src': "'self' https://api.example.com",
  },

  // Allow fullscreen for video features
  permissionsPolicy: {
    'fullscreen': '(self)',
  },

  // Custom cache control
  cacheControl: 'private, max-age=0',
}));
```

### Testing Headers

Use the helper function to get all headers as an object:

```typescript
import { getSecurityHeaders } from './middleware/securityHeaders';

const headers = getSecurityHeaders({ enableHSTS: true });
console.log(headers);
```

---

## Cloudflare Workers Considerations

### Headers Set by Cloudflare

Cloudflare may add or modify some headers. The middleware is designed to work alongside Cloudflare's security features:

1. **HSTS:** Cloudflare can also enable HSTS at the zone level. Our header provides an additional layer.

2. **Cache-Control:** Cloudflare's caching behavior is separate from this header. This header instructs browsers, not Cloudflare's edge.

3. **Content-Security-Policy:** Report-only mode can be enabled at Cloudflare level for testing.

### Recommended Cloudflare Settings

For maximum security, also configure in Cloudflare dashboard:

- **SSL/TLS:** Full (strict) mode
- **Always Use HTTPS:** Enabled
- **Automatic HTTPS Rewrites:** Enabled
- **Minimum TLS Version:** 1.2 or higher

---

## Testing Security Headers

### Using securityheaders.com

After deployment, test your headers at: https://securityheaders.com

Expected grade: A or A+

### Using curl

```bash
curl -I https://api.witness.app/health
```

Look for all security headers in the response.

### Automated Tests

The middleware includes comprehensive tests:

```bash
npm test -- --grep "Security Headers"
```

---

## Header Reference

| Header | Attack Prevented | Browser Support |
|--------|-----------------|-----------------|
| Strict-Transport-Security | MITM, SSL stripping | All modern |
| X-Content-Type-Options | MIME sniffing | All modern |
| X-Frame-Options | Clickjacking | All modern |
| Content-Security-Policy | XSS, injection | All modern |
| X-XSS-Protection | XSS (legacy) | IE, older Chrome |
| Referrer-Policy | Information leakage | All modern |
| Permissions-Policy | Feature abuse | Chrome, Firefox |
| X-Permitted-Cross-Domain-Policies | Flash exploits | All |
| Cache-Control | Credential caching | All |
| X-Download-Options | Download attacks | IE only |

---

## Further Reading

- [OWASP Secure Headers Project](https://owasp.org/www-project-secure-headers/)
- [MDN HTTP Headers](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers)
- [Content Security Policy Reference](https://content-security-policy.com/)
- [HSTS Preload List](https://hstspreload.org/)
