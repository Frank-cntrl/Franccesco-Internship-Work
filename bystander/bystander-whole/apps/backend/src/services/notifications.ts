/**
 * Notification Service
 *
 * Sends emergency alerts to trusted contacts via:
 * 1. Push notifications (if push_token available)
 * 2. Email fallback (future - requires email service integration)
 *
 * Privacy: We send to inbox_ids, not user identities.
 * We don't know who receives these notifications.
 */

import type { Env } from '../types/env';

export interface NotificationPayload {
  video_id: string;
  location?: { latitude: number; longitude: number };
  message: string;
  recording_url: string;
  timestamp: number;
}

export interface InboxContact {
  inbox_id: string;
  push_token: string | null;
}

export interface NotificationResult {
  inbox_id: string;
  success: boolean;
  method: 'push' | 'email' | 'none';
  error?: string;
}

/**
 * Send emergency notifications to multiple inboxes.
 *
 * For each inbox:
 * - If push_token exists, send push notification
 * - Otherwise, skip (email fallback not yet implemented)
 *
 * @param env Cloudflare Workers environment bindings
 * @param inboxes List of inboxes with optional push tokens
 * @param payload Notification content
 * @returns Array of results indicating success/failure per inbox
 */
export async function sendEmergencyNotifications(
  env: Env,
  inboxes: InboxContact[],
  payload: NotificationPayload
): Promise<NotificationResult[]> {
  const results: NotificationResult[] = [];

  for (const inbox of inboxes) {
    if (inbox.push_token) {
      // Send push notification
      const pushResult = await sendPushNotification(inbox.push_token, payload);
      results.push({
        inbox_id: inbox.inbox_id,
        success: pushResult.success,
        method: 'push',
        error: pushResult.error
      });
    } else {
      // No push token and email not implemented yet
      results.push({
        inbox_id: inbox.inbox_id,
        success: false,
        method: 'none',
        error: 'No push token available and email fallback not implemented'
      });
    }
  }

  return results;
}

/**
 * Send push notification via FCM (Firebase Cloud Messaging).
 *
 * Note: This is a placeholder. In production, you would:
 * 1. Use Firebase Admin SDK or FCM HTTP API
 * 2. Send to the push_token (FCM registration token)
 * 3. Include video_id, location, and message in the notification data
 *
 * For now, this logs the notification and returns success.
 * Actual FCM integration requires:
 * - Firebase project setup
 * - FCM server key in environment variables
 * - HTTP request to https://fcm.googleapis.com/v1/projects/{project_id}/messages:send
 */
async function sendPushNotification(
  pushToken: string,
  payload: NotificationPayload
): Promise<{ success: boolean; error?: string }> {
  try {
    // TODO: Implement actual FCM push notification
    // For now, we'll log the notification intent (without sensitive data)
    // PRIVACY: Do not log push_token - it's a device identifier
    // eslint-disable-next-line no-console -- placeholder logging until FCM is implemented
    console.log('Emergency push notification queued (FCM not configured)', {
      video_id: payload.video_id,
      has_push_token: true,
      has_location: !!payload.location,
      // Note: push_token, location coordinates intentionally not logged for privacy
    });

    // Simulate success for now
    // In production, this would make an HTTP request to FCM
    return { success: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Unknown error';
    console.error('Failed to send push notification:', error);
    return { success: false, error };
  }
}

/**
 * Send emergency alert via email.
 *
 * Note: This is a placeholder for future implementation.
 * Requires email service integration (e.g., Resend, Postmark, or Cloudflare Email Workers).
 *
 * The challenge: We don't store contact email addresses (privacy by design).
 * Possible solutions:
 * 1. Contact registers their own email with their inbox_id
 * 2. Use SMS instead of email (requires phone number, similar privacy issue)
 * 3. Only support push notifications (current approach)
 */
// async function sendEmailNotification(
//   email: string,
//   payload: NotificationPayload
// ): Promise<{ success: boolean; error?: string }> {
//   // TODO: Implement email notification
//   console.log('Email notification not implemented:', { email, payload });
//   return { success: false, error: 'Email notifications not implemented' };
// }
