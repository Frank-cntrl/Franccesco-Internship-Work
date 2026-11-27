/**
 * Library Shares API Types Contract
 *
 * TypeScript interfaces for all request/response shapes in the library sharing system.
 * Android agents reference this for field names (snake_case in JSON, camelCase in Kotlin).
 *
 * Convention: JSON wire format uses snake_case throughout.
 */

// ============================================================================
// Shared Types
// ============================================================================

/** Standard error response format for all library-shares endpoints */
export interface ErrorResponse {
  error: string;
  error_code?: string;
}

// ============================================================================
// POST /api/library-shares — Create Share
// ============================================================================

export interface CreateShareRequest {
  /** Base64-encoded encrypted blob containing library key wrapped with share secret */
  encrypted_blob: string;
}

export interface CreateShareResponse {
  /** 64-character hex token (32 random bytes) */
  token: string;
  /** ISO 8601 expiry timestamp (7 days from creation) */
  expires_at: string;
}

// ============================================================================
// GET /api/library-shares/:token — Get Share (for claiming)
// ============================================================================

export interface GetShareResponse {
  /** Base64-encoded encrypted blob */
  encrypted_blob: string;
  /** Whether this share has been claimed */
  claimed: boolean;
}

// ============================================================================
// POST /api/library-shares/:token/claim — Claim Share
// ============================================================================

export interface ClaimShareRequest {
  /** Base64-encoded SHA-256 hash of the access credential */
  credential_hash: string;
}

export interface ClaimShareResponse {
  success: boolean;
}

// ============================================================================
// POST /api/library-shares/:token/push — Register Push Token
// ============================================================================

export interface RegisterPushTokenRequest {
  /** Base64-encoded raw access credential (server will hash and compare) */
  credential: string;
  /** FCM or APNs push token */
  push_token: string;
}

export interface RegisterPushTokenResponse {
  success: boolean;
}

// ============================================================================
// GET /api/library-shares/access — Access Shared Videos
// ============================================================================

// Authorization header: ShareCredential <base64-encoded-credential>

export interface SharedVideoInfo {
  /** Server-assigned video UUID */
  id: string;
  /** Client-generated video ID (for key matching) */
  client_id: string | null;
  /** ISO 8601 creation timestamp */
  created_at: string;
  /** Number of chunks in the video */
  total_chunks: number | null;
  /** Video key wrapped with the owner's library key (Base64) */
  wrapped_video_key: string | null;
}

export interface SharedLibraryInfo {
  /** Owner's user ID */
  owner_id: string;
  /** Owner's display name (may be email) */
  owner_name: string;
  /** Whether this share has been revoked */
  revoked: boolean;
  /** Videos available in this shared library */
  videos: SharedVideoInfo[];
}

export interface AccessSharedVideosResponse {
  shares: SharedLibraryInfo[];
}

// ============================================================================
// GET /api/library-shares/mine — List My Shares
// ============================================================================

export interface ShareSummary {
  /** 64-character hex token */
  token: string;
  /** Whether this share has been claimed */
  claimed: number;
  /** Whether this share has been revoked */
  revoked: number;
  /** Number of push tokens registered for notifications */
  push_token_count: number;
  /** ISO 8601 creation timestamp */
  created_at: string;
  /** ISO 8601 expiry timestamp */
  expires_at: string | null;
}

export interface ListMySharesResponse {
  shares: ShareSummary[];
}

// ============================================================================
// PUT /api/library-shares/:token/revoke — Revoke Share
// ============================================================================

export interface RevokeShareResponse {
  success: boolean;
}

// ============================================================================
// DELETE /api/library-shares/:token — Delete Share
// ============================================================================

export interface DeleteShareResponse {
  success: boolean;
}

// ============================================================================
// PUT /api/account/manifest — Upload Manifest
// ============================================================================

export interface UploadManifestRequest {
  /** Base64-encoded encrypted manifest blob */
  encrypted_manifest: string;
}

export interface UploadManifestResponse {
  success: boolean;
}

// ============================================================================
// GET /api/account/manifest — Download Manifest
// ============================================================================

export interface DownloadManifestResponse {
  /** Base64-encoded encrypted manifest blob, or null if none exists */
  encrypted_manifest: string | null;
}

// ============================================================================
// POST /videos/:videoId/complete — Complete Video (amended)
// ============================================================================

export interface CompleteVideoRequest {
  total_chunks?: number;
}
