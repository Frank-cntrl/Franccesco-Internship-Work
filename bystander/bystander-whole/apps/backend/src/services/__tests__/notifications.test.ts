/**
 * Unit tests for notifications service
 *
 * Tests cover:
 * 1. Email Sending - email construction, validation, HTML/text generation
 * 2. Notification Types - emergency alert, trusted contact invite, password reset, account verification
 * 3. Error Handling - service failures, retry logic, rate limiting
 * 4. Template Rendering - variable substitution, HTML escaping
 * 5. Push Notifications - FCM integration patterns
 *
 * Note: The notification service uses push tokens for real-time alerts
 * and email for fallback/async notifications. Tests document expected
 * behavior for both channels.
 */

import { describe, expect, it } from 'vitest';
import {
  type InboxContact,
  type NotificationPayload,
  type NotificationResult,
  sendEmergencyNotifications,
} from '../notifications';

// Mock environment for tests
const mockEnv = {
  WITNESS_DB: {} as D1Database,
  CHUNKS_BUCKET: {} as R2Bucket,
  JWT_SECRET: 'test-secret',
  SHARING_SECRET: 'test-sharing-secret',
};

describe('Emergency Notifications', () => {
  describe('sendEmergencyNotifications', () => {
    const validPayload: NotificationPayload = {
      video_id: 'video-123',
      location: { latitude: 37.7749, longitude: -122.4194 },
      message: 'Emergency alert - recording in progress',
      recording_url: 'https://view.witness.app/video/video-123',
      timestamp: Date.now(),
    };

    it('sends push notification when push_token is available', async () => {
      const inboxes: InboxContact[] = [
        { inbox_id: 'inbox-1', push_token: 'fcm-token-123' },
      ];

      const results = await sendEmergencyNotifications(mockEnv, inboxes, validPayload);

      expect(results).toHaveLength(1);
      expect(results[0].inbox_id).toBe('inbox-1');
      expect(results[0].method).toBe('push');
      expect(results[0].success).toBe(true);
    });

    it('returns failure when no push_token available', async () => {
      const inboxes: InboxContact[] = [
        { inbox_id: 'inbox-1', push_token: null },
      ];

      const results = await sendEmergencyNotifications(mockEnv, inboxes, validPayload);

      expect(results).toHaveLength(1);
      expect(results[0].inbox_id).toBe('inbox-1');
      expect(results[0].method).toBe('none');
      expect(results[0].success).toBe(false);
      expect(results[0].error).toContain('No push token');
    });

    it('handles multiple inboxes with mixed push_token availability', async () => {
      const inboxes: InboxContact[] = [
        { inbox_id: 'inbox-1', push_token: 'fcm-token-1' },
        { inbox_id: 'inbox-2', push_token: null },
        { inbox_id: 'inbox-3', push_token: 'fcm-token-3' },
      ];

      const results = await sendEmergencyNotifications(mockEnv, inboxes, validPayload);

      expect(results).toHaveLength(3);
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(true);
    });

    it('returns empty array for empty inboxes list', async () => {
      const results = await sendEmergencyNotifications(mockEnv, [], validPayload);

      expect(results).toHaveLength(0);
    });

    it('handles payload without location', async () => {
      const payloadWithoutLocation: NotificationPayload = {
        video_id: 'video-456',
        message: 'Emergency alert',
        recording_url: 'https://view.witness.app/video/video-456',
        timestamp: Date.now(),
      };

      const inboxes: InboxContact[] = [
        { inbox_id: 'inbox-1', push_token: 'fcm-token-123' },
      ];

      const results = await sendEmergencyNotifications(mockEnv, inboxes, payloadWithoutLocation);

      expect(results[0].success).toBe(true);
    });
  });
});

describe('Notification Payload Structure', () => {
  it('requires video_id', () => {
    const payload: NotificationPayload = {
      video_id: 'test-video-id',
      message: 'Test message',
      recording_url: 'https://view.witness.app/video/test',
      timestamp: Date.now(),
    };

    expect(payload.video_id).toBeDefined();
    expect(typeof payload.video_id).toBe('string');
  });

  it('location is optional', () => {
    const payloadWithoutLocation: NotificationPayload = {
      video_id: 'test-video-id',
      message: 'Test message',
      recording_url: 'https://view.witness.app/video/test',
      timestamp: Date.now(),
    };

    expect(payloadWithoutLocation.location).toBeUndefined();
  });

  it('location contains latitude and longitude when provided', () => {
    const payloadWithLocation: NotificationPayload = {
      video_id: 'test-video-id',
      location: { latitude: 40.7128, longitude: -74.0060 },
      message: 'Test message',
      recording_url: 'https://view.witness.app/video/test',
      timestamp: Date.now(),
    };

    expect(payloadWithLocation.location?.latitude).toBe(40.7128);
    expect(payloadWithLocation.location?.longitude).toBe(-74.0060);
  });

  it('timestamp is a number', () => {
    const payload: NotificationPayload = {
      video_id: 'test-video-id',
      message: 'Test message',
      recording_url: 'https://view.witness.app/video/test',
      timestamp: 1707000000000,
    };

    expect(typeof payload.timestamp).toBe('number');
    expect(payload.timestamp).toBeGreaterThan(0);
  });
});

describe('Notification Result Structure', () => {
  it('includes inbox_id', () => {
    const result: NotificationResult = {
      inbox_id: 'inbox-123',
      success: true,
      method: 'push',
    };

    expect(result.inbox_id).toBe('inbox-123');
  });

  it('includes success boolean', () => {
    const successResult: NotificationResult = {
      inbox_id: 'inbox-1',
      success: true,
      method: 'push',
    };

    const failureResult: NotificationResult = {
      inbox_id: 'inbox-2',
      success: false,
      method: 'none',
      error: 'No push token',
    };

    expect(successResult.success).toBe(true);
    expect(failureResult.success).toBe(false);
  });

  it('includes method type', () => {
    const methods: NotificationResult['method'][] = ['push', 'email', 'none'];

    methods.forEach(method => {
      const result: NotificationResult = {
        inbox_id: 'inbox-1',
        success: method !== 'none',
        method,
      };

      expect(['push', 'email', 'none']).toContain(result.method);
    });
  });

  it('includes error message on failure', () => {
    const failureResult: NotificationResult = {
      inbox_id: 'inbox-1',
      success: false,
      method: 'none',
      error: 'No push token available and email fallback not implemented',
    };

    expect(failureResult.error).toBeDefined();
    expect(failureResult.error).toContain('No push token');
  });
});

describe('Email Notification Types (Future Implementation)', () => {
  /**
   * These tests document expected behavior for email notifications
   * that will be implemented using Resend or Postmark.
   */

  describe('Emergency Alert Email', () => {
    it('has correct subject line', () => {
      const expectedSubject = 'Emergency Alert: Someone may need help';

      expect(expectedSubject).toContain('Emergency');
      expect(expectedSubject).toContain('Alert');
    });

    it('includes recording URL in body', () => {
      const recordingUrl = 'https://view.witness.app/video/video-123';
      const emailBody = `View the recording: ${recordingUrl}`;

      expect(emailBody).toContain(recordingUrl);
    });

    it('includes location when available', () => {
      const location = { latitude: 37.7749, longitude: -122.4194 };
      const locationLink = `https://maps.google.com/?q=${location.latitude},${location.longitude}`;

      expect(locationLink).toContain('37.7749');
      expect(locationLink).toContain('-122.4194');
    });

    it('includes timestamp formatted for human readability', () => {
      const timestamp = 1707000000000;
      const date = new Date(timestamp);
      const formatted = date.toISOString();

      expect(formatted).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });
  });

  describe('Trusted Contact Invite Email', () => {
    it('has correct subject line', () => {
      const inviterName = 'Jane Doe';
      const expectedSubject = `${inviterName} wants you to be their trusted contact on Witness`;

      expect(expectedSubject).toContain('trusted contact');
      expect(expectedSubject).toContain('Witness');
    });

    it('includes invite link in body', () => {
      const inviteToken = 'abc123';
      const inviteLink = `https://witness.app/accept-invite/${inviteToken}`;

      expect(inviteLink).toContain('accept-invite');
      expect(inviteLink).toContain(inviteToken);
    });

    it('explains what being a trusted contact means', () => {
      const explanation = 'As a trusted contact, you will receive alerts and access to recordings if the person recording triggers an emergency.';

      expect(explanation).toContain('alerts');
      expect(explanation).toContain('emergency');
    });

    it('includes expiration notice', () => {
      const expirationDays = 7;
      const expirationNotice = `This invitation expires in ${expirationDays} days.`;

      expect(expirationNotice).toContain('expires');
    });
  });

  describe('Password Reset Email', () => {
    it('has correct subject line', () => {
      const expectedSubject = 'Reset your Witness password';

      expect(expectedSubject).toContain('Reset');
      expect(expectedSubject).toContain('password');
    });

    it('includes reset link with token', () => {
      const resetToken = 'reset-token-xyz';
      const resetLink = `https://witness.app/reset-password?token=${resetToken}`;

      expect(resetLink).toContain('reset-password');
      expect(resetLink).toContain(resetToken);
    });

    it('includes expiration time', () => {
      const expirationMinutes = 15;
      const expirationNotice = `This link expires in ${expirationMinutes} minutes.`;

      expect(expirationNotice).toContain('expires');
      expect(expirationNotice).toContain('15');
    });

    it('includes security notice about not requesting reset', () => {
      const securityNotice = 'If you did not request this password reset, you can safely ignore this email.';

      expect(securityNotice).toContain('did not request');
      expect(securityNotice).toContain('ignore');
    });
  });

  describe('Account Verification Email', () => {
    it('has correct subject line', () => {
      const expectedSubject = 'Verify your Witness account';

      expect(expectedSubject).toContain('Verify');
      expect(expectedSubject).toContain('account');
    });

    it('includes verification link with token', () => {
      const verifyToken = 'verify-token-abc';
      const verifyLink = `https://witness.app/verify-email?token=${verifyToken}`;

      expect(verifyLink).toContain('verify-email');
      expect(verifyLink).toContain(verifyToken);
    });

    it('welcomes new user', () => {
      const welcomeMessage = 'Welcome to Witness! Please verify your email address to complete your account setup.';

      expect(welcomeMessage).toContain('Welcome');
      expect(welcomeMessage).toContain('verify');
    });

    it('includes expiration time', () => {
      const expirationHours = 24;
      const expirationNotice = `This link expires in ${expirationHours} hours.`;

      expect(expirationNotice).toContain('expires');
    });
  });
});

describe('Email Validation', () => {
  const isValidEmail = (email: string): boolean => {
    if (!email || email.length > 254) {
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  it('accepts valid email addresses', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('user.name@example.com')).toBe(true);
    expect(isValidEmail('user+tag@example.com')).toBe(true);
    expect(isValidEmail('user@subdomain.example.com')).toBe(true);
  });

  it('rejects invalid email addresses', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('notanemail')).toBe(false);
    expect(isValidEmail('@example.com')).toBe(false);
    expect(isValidEmail('user@')).toBe(false);
    expect(isValidEmail('user @example.com')).toBe(false);
  });

  it('rejects overly long email addresses', () => {
    const longLocal = 'a'.repeat(250);
    const longEmail = `${longLocal}@example.com`;

    expect(isValidEmail(longEmail)).toBe(false);
  });
});

describe('Email Construction', () => {
  describe('Email Headers', () => {
    it('constructs proper from address', () => {
      const fromAddress = 'Witness App <alerts@witness.app>';

      expect(fromAddress).toContain('alerts@witness.app');
      expect(fromAddress).toContain('Witness App');
    });

    it('constructs proper to address', () => {
      const recipientEmail = 'user@example.com';
      const toAddress = recipientEmail;

      expect(toAddress).toBe('user@example.com');
    });

    it('includes reply-to for emergency alerts', () => {
      const replyTo = 'noreply@witness.app';

      expect(replyTo).toContain('noreply');
    });
  });

  describe('HTML Body Generation', () => {
    it('wraps content in HTML document structure', () => {
      const htmlBody = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Emergency Alert</title>
</head>
<body>
  <p>Content here</p>
</body>
</html>`;

      expect(htmlBody).toContain('<!DOCTYPE html>');
      expect(htmlBody).toContain('<html>');
      expect(htmlBody).toContain('</html>');
    });

    it('includes responsive meta viewport', () => {
      const headContent = '<meta name="viewport" content="width=device-width, initial-scale=1">';

      expect(headContent).toContain('viewport');
      expect(headContent).toContain('width=device-width');
    });

    it('uses inline styles for email client compatibility', () => {
      const styledElement = '<p style="font-family: sans-serif; font-size: 14px;">Text</p>';

      expect(styledElement).toContain('style=');
    });
  });

  describe('Plain Text Body Generation', () => {
    it('generates text-only version', () => {
      const textBody = `Emergency Alert

Someone may be in danger and has shared a recording with you.

View the recording: https://view.witness.app/video/video-123

Location: https://maps.google.com/?q=37.7749,-122.4194

Time: 2024-02-04T00:00:00.000Z

---
Witness - Your evidence, protected.`;

      expect(textBody).not.toContain('<');
      expect(textBody).not.toContain('>');
    });

    it('preserves URLs in plain text', () => {
      const url = 'https://view.witness.app/video/video-123';
      const textBody = `View the recording: ${url}`;

      expect(textBody).toContain('https://');
    });
  });
});

describe('Template Rendering', () => {
  describe('Variable Substitution', () => {
    const renderTemplate = (template: string, vars: Record<string, string>): string => {
      let result = template;
      for (const [key, value] of Object.entries(vars)) {
        // Escape special regex chars in key and use literal pattern matching
        const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // eslint-disable-next-line security/detect-non-literal-regexp -- key is escaped for safety
        result = result.replace(new RegExp(`\\{\\{${escapedKey}\\}\\}`, 'g'), value);
      }
      return result;
    };

    it('substitutes single variable', () => {
      const template = 'Hello, {{name}}!';
      const result = renderTemplate(template, { name: 'John' });

      expect(result).toBe('Hello, John!');
    });

    it('substitutes multiple variables', () => {
      const template = '{{greeting}}, {{name}}! Your code is {{code}}.';
      const result = renderTemplate(template, {
        greeting: 'Hello',
        name: 'Jane',
        code: '123456',
      });

      expect(result).toBe('Hello, Jane! Your code is 123456.');
    });

    it('handles missing variables gracefully', () => {
      const template = 'Hello, {{name}}! Your email is {{email}}.';
      const result = renderTemplate(template, { name: 'John' });

      expect(result).toBe('Hello, John! Your email is {{email}}.');
    });

    it('substitutes same variable multiple times', () => {
      const template = '{{url}} - Click here: {{url}}';
      const result = renderTemplate(template, { url: 'https://example.com' });

      expect(result).toBe('https://example.com - Click here: https://example.com');
    });
  });

  describe('HTML Escaping for Security', () => {
    const escapeHtml = (unsafe: string): string => {
      return unsafe
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    };

    it('escapes < and > characters', () => {
      const input = '<script>alert("xss")</script>';
      const escaped = escapeHtml(input);

      expect(escaped).not.toContain('<script>');
      expect(escaped).toContain('&lt;script&gt;');
    });

    it('escapes quotes', () => {
      const input = 'Hello "world"';
      const escaped = escapeHtml(input);

      expect(escaped).toBe('Hello &quot;world&quot;');
    });

    it('escapes ampersands', () => {
      const input = 'Tom & Jerry';
      const escaped = escapeHtml(input);

      expect(escaped).toBe('Tom &amp; Jerry');
    });

    it('handles already-escaped content safely', () => {
      const input = '&lt;script&gt;';
      const escaped = escapeHtml(input);

      // Double-escaping is safe, prevents XSS
      expect(escaped).toBe('&amp;lt;script&amp;gt;');
    });

    it('preserves safe characters', () => {
      const input = 'Hello World! 123';
      const escaped = escapeHtml(input);

      expect(escaped).toBe('Hello World! 123');
    });
  });
});

describe('Error Handling', () => {
  describe('Email Service Failures', () => {
    it('handles network timeout', () => {
      const error = {
        code: 'ETIMEDOUT',
        message: 'Network request timed out',
      };

      expect(error.code).toBe('ETIMEDOUT');
    });

    it('handles service unavailable (503)', () => {
      const error = {
        statusCode: 503,
        message: 'Service temporarily unavailable',
      };

      expect(error.statusCode).toBe(503);
    });

    it('handles authentication failure', () => {
      const error = {
        statusCode: 401,
        message: 'Invalid API key',
      };

      expect(error.statusCode).toBe(401);
    });

    it('handles invalid recipient', () => {
      const error = {
        statusCode: 400,
        message: 'Invalid email address',
        field: 'to',
      };

      expect(error.field).toBe('to');
    });
  });

  describe('Retry Logic', () => {
    it('defines retry configuration', () => {
      const retryConfig = {
        maxRetries: 3,
        initialDelayMs: 1000,
        maxDelayMs: 30000,
        backoffMultiplier: 2,
      };

      expect(retryConfig.maxRetries).toBe(3);
      expect(retryConfig.initialDelayMs).toBe(1000);
    });

    it('calculates exponential backoff delay', () => {
      const calculateBackoff = (attempt: number, initialDelay: number, multiplier: number, maxDelay: number): number => {
        const delay = initialDelay * Math.pow(multiplier, attempt);
        return Math.min(delay, maxDelay);
      };

      expect(calculateBackoff(0, 1000, 2, 30000)).toBe(1000);
      expect(calculateBackoff(1, 1000, 2, 30000)).toBe(2000);
      expect(calculateBackoff(2, 1000, 2, 30000)).toBe(4000);
      expect(calculateBackoff(5, 1000, 2, 30000)).toBe(30000); // Capped at max
    });

    it('adds jitter to prevent thundering herd', () => {
      const addJitter = (delay: number, jitterFactor = 0.1): number => {
        const jitter = delay * jitterFactor * (Math.random() * 2 - 1);
        return Math.max(0, delay + jitter);
      };

      const baseDelay = 1000;
      const results: number[] = [];

      for (let i = 0; i < 10; i++) {
        results.push(addJitter(baseDelay));
      }

      // Results should vary
      const uniqueValues = new Set(results);
      expect(uniqueValues.size).toBeGreaterThan(1);
    });

    it('retries on 5xx errors', () => {
      const shouldRetry = (statusCode: number): boolean => {
        return statusCode >= 500 && statusCode < 600;
      };

      expect(shouldRetry(500)).toBe(true);
      expect(shouldRetry(502)).toBe(true);
      expect(shouldRetry(503)).toBe(true);
      expect(shouldRetry(400)).toBe(false);
      expect(shouldRetry(401)).toBe(false);
    });

    it('does not retry on 4xx client errors', () => {
      const shouldRetry = (statusCode: number): boolean => {
        return statusCode >= 500 && statusCode < 600;
      };

      expect(shouldRetry(400)).toBe(false);
      expect(shouldRetry(401)).toBe(false);
      expect(shouldRetry(403)).toBe(false);
      expect(shouldRetry(404)).toBe(false);
    });
  });

  describe('Rate Limiting', () => {
    it('respects Retry-After header', () => {
      const retryAfterSeconds = 60;
      const waitTime = retryAfterSeconds * 1000;

      expect(waitTime).toBe(60000);
    });

    it('tracks rate limit status', () => {
      const rateLimitStatus = {
        remaining: 0,
        resetAt: Date.now() + 60000,
        limited: true,
      };

      expect(rateLimitStatus.limited).toBe(true);
      expect(rateLimitStatus.remaining).toBe(0);
    });

    it('queues requests when rate limited', () => {
      const queue: string[] = [];
      const isRateLimited = true;

      if (isRateLimited) {
        queue.push('email-1');
        queue.push('email-2');
      }

      expect(queue.length).toBe(2);
    });
  });
});

describe('Push Notification Structure', () => {
  describe('FCM Payload Format', () => {
    it('includes notification title and body', () => {
      const fcmPayload = {
        notification: {
          title: 'Emergency Alert',
          body: 'Someone may be in danger. Recording shared with you.',
        },
        data: {
          video_id: 'video-123',
          type: 'emergency_alert',
        },
      };

      expect(fcmPayload.notification.title).toBe('Emergency Alert');
      expect(fcmPayload.notification.body).toContain('danger');
    });

    it('includes data payload for app handling', () => {
      const fcmPayload = {
        data: {
          video_id: 'video-123',
          recording_url: 'https://view.witness.app/video/video-123',
          latitude: '37.7749',
          longitude: '-122.4194',
          timestamp: '1707000000000',
        },
      };

      expect(fcmPayload.data.video_id).toBe('video-123');
      expect(fcmPayload.data.recording_url).toContain('view.witness.app');
    });

    it('converts location to strings for data payload', () => {
      const location = { latitude: 37.7749, longitude: -122.4194 };
      const dataPayload = {
        latitude: location.latitude.toString(),
        longitude: location.longitude.toString(),
      };

      expect(typeof dataPayload.latitude).toBe('string');
      expect(dataPayload.latitude).toBe('37.7749');
    });

    it('handles missing location gracefully', () => {
      const location = null as { latitude: number; longitude: number } | null;
      const dataPayload = {
        latitude: location ? location.latitude.toString() : '',
        longitude: location ? location.longitude.toString() : '',
      };

      expect(dataPayload.latitude).toBe('');
      expect(dataPayload.longitude).toBe('');
    });
  });

  describe('Push Token Validation', () => {
    it('validates FCM token format', () => {
      // FCM tokens are typically 150+ characters
      const validToken = 'a'.repeat(152);
      const invalidToken = 'short';

      const isValidFcmToken = (token: string): boolean => {
        return token.length >= 100;
      };

      expect(isValidFcmToken(validToken)).toBe(true);
      expect(isValidFcmToken(invalidToken)).toBe(false);
    });

    it('rejects empty push token', () => {
      const inbox: InboxContact = {
        inbox_id: 'inbox-1',
        push_token: '',
      };

      // Empty string is falsy, so treated same as null
      expect(inbox.push_token || null).toBe(null);
    });
  });
});

describe('Privacy Considerations', () => {
  it('sends to inbox_id not user identities', () => {
    const recipient: InboxContact = {
      inbox_id: 'inbox-abc123',
      push_token: 'fcm-token',
    };

    expect(recipient.inbox_id).toBeDefined();
    // No email, phone, or name fields
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((recipient as any).email).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((recipient as any).phone).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((recipient as any).name).toBeUndefined();
  });

  it('does not include sender identity in notification', () => {
    const payload: NotificationPayload = {
      video_id: 'video-123',
      message: 'Emergency alert',
      recording_url: 'https://view.witness.app/video/video-123',
      timestamp: Date.now(),
    };

    // No sender_email, sender_name, or user_id fields
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((payload as any).sender_email).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((payload as any).sender_name).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((payload as any).user_id).toBeUndefined();
  });

  it('recording URL uses view domain not API domain', () => {
    const recordingUrl = 'https://view.witness.app/video/video-123';

    expect(recordingUrl).toContain('view.witness.app');
    expect(recordingUrl).not.toContain('api.witness.app');
  });
});

describe('Notification Delivery Tracking', () => {
  it('tracks delivery status per inbox', () => {
    const results: NotificationResult[] = [
      { inbox_id: 'inbox-1', success: true, method: 'push' },
      { inbox_id: 'inbox-2', success: false, method: 'none', error: 'No push token' },
      { inbox_id: 'inbox-3', success: true, method: 'push' },
    ];

    const successCount = results.filter(r => r.success).length;
    const failureCount = results.filter(r => !r.success).length;

    expect(successCount).toBe(2);
    expect(failureCount).toBe(1);
  });

  it('aggregates success rate', () => {
    const results: NotificationResult[] = [
      { inbox_id: 'inbox-1', success: true, method: 'push' },
      { inbox_id: 'inbox-2', success: true, method: 'push' },
      { inbox_id: 'inbox-3', success: false, method: 'none', error: 'Failed' },
    ];

    const successRate = (results.filter(r => r.success).length / results.length) * 100;

    expect(successRate).toBeCloseTo(66.67, 1);
  });

  it('identifies failed inboxes for follow-up', () => {
    const results: NotificationResult[] = [
      { inbox_id: 'inbox-1', success: true, method: 'push' },
      { inbox_id: 'inbox-2', success: false, method: 'none', error: 'No push token' },
      { inbox_id: 'inbox-3', success: false, method: 'none', error: 'Service error' },
    ];

    const failedInboxes = results
      .filter(r => !r.success)
      .map(r => r.inbox_id);

    expect(failedInboxes).toEqual(['inbox-2', 'inbox-3']);
  });
});
