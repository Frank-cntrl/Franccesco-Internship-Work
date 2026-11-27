/**
 * Witness Backend - k6 Load Test Suite
 *
 * This script tests the Witness API under load to ensure it can handle
 * expected traffic patterns for activists, journalists, and other users
 * recording and uploading video evidence.
 *
 * Usage:
 *   k6 run tests/load/api-load.js
 *   k6 run --vus 100 --duration 2m tests/load/api-load.js
 *
 * Environment variables:
 *   BASE_URL - API base URL (default: http://localhost:8787)
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// Custom metrics
const authSuccessRate = new Rate('auth_success_rate');
const uploadSuccessRate = new Rate('upload_success_rate');
const videoListSuccessRate = new Rate('video_list_success_rate');
const authDuration = new Trend('auth_duration_ms');
const uploadDuration = new Trend('upload_duration_ms');

// Configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8787';

// Test configuration with staged load
export const options = {
  stages: [
    { duration: '30s', target: 20 },   // Ramp up to 20 users
    { duration: '1m', target: 50 },    // Stay at 50 users
    { duration: '30s', target: 0 },    // Ramp down to 0
  ],
  thresholds: {
    // 95% of requests should complete under 500ms
    http_req_duration: ['p(95)<500'],
    // Less than 1% error rate
    http_req_failed: ['rate<0.01'],
    // Custom thresholds for critical endpoints
    'auth_success_rate': ['rate>0.95'],
    'upload_success_rate': ['rate>0.90'],
    'video_list_success_rate': ['rate>0.95'],
  },
};

// Generate unique test user for each VU
function generateTestUser() {
  const uniqueId = `${__VU}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  return {
    email: `loadtest+${uniqueId}@example.com`,
    password: 'LoadTest123!@#',
  };
}

// Test data: simulated encrypted chunk (small for load testing)
const MOCK_CHUNK = new Uint8Array(1024).fill(0xAB); // 1KB test chunk
const MOCK_CHUNK_HASH = 'dGVzdGhhc2g='; // Base64 "testhash"
const MOCK_CHUNK_SIGNATURE = 'dGVzdHNpZ25hdHVyZQ=='; // Base64 "testsignature"

export default function () {
  const user = generateTestUser();
  let accessToken = null;
  let videoId = null;

  // Test health endpoint (public)
  group('Health Check', () => {
    const healthRes = http.get(`${BASE_URL}/health`);
    check(healthRes, {
      'health status is 200': (r) => r.status === 200,
      'health response has status field': (r) => {
        const body = r.json();
        return body && body.status !== undefined;
      },
    });
  });

  // Test authentication flow
  group('Authentication', () => {
    // Signup
    const signupStart = Date.now();
    const signupRes = http.post(
      `${BASE_URL}/auth/signup`,
      JSON.stringify({
        email: user.email,
        password: user.password,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const signupSuccess = check(signupRes, {
      'signup status is 201': (r) => r.status === 201,
      'signup returns access token': (r) => {
        const body = r.json();
        return body && body.access_token;
      },
    });

    authDuration.add(Date.now() - signupStart);
    authSuccessRate.add(signupSuccess);

    if (signupSuccess) {
      accessToken = signupRes.json().access_token;
    }

    sleep(0.5);

    // Test login if signup failed (user might already exist)
    if (!accessToken) {
      const loginStart = Date.now();
      const loginRes = http.post(
        `${BASE_URL}/auth/login`,
        JSON.stringify({
          email: user.email,
          password: user.password,
        }),
        {
          headers: { 'Content-Type': 'application/json' },
        }
      );

      const loginSuccess = check(loginRes, {
        'login status is 200': (r) => r.status === 200,
        'login returns access token': (r) => {
          const body = r.json();
          return body && body.access_token;
        },
      });

      authDuration.add(Date.now() - loginStart);

      if (loginSuccess) {
        accessToken = loginRes.json().access_token;
      }
    }
  });

  // Skip remaining tests if auth failed
  if (!accessToken) {
    return;
  }

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${accessToken}`,
  };

  // Test video operations
  group('Video Operations', () => {
    // Create video session
    const createVideoRes = http.post(`${BASE_URL}/videos`, null, {
      headers: authHeaders,
    });

    const createSuccess = check(createVideoRes, {
      'create video status is 201': (r) => r.status === 201,
      'create video returns video_id': (r) => {
        const body = r.json();
        return body && body.video_id;
      },
    });

    if (createSuccess) {
      videoId = createVideoRes.json().video_id;
    }

    sleep(0.3);

    // Upload chunk (simulated - will fail signature verification in real test)
    // In load testing, we primarily care about endpoint responsiveness
    if (videoId) {
      const uploadStart = Date.now();
      const uploadRes = http.post(
        `${BASE_URL}/videos/${videoId}/chunks/0`,
        MOCK_CHUNK.buffer,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/octet-stream',
            'X-Chunk-Hash': MOCK_CHUNK_HASH,
            'X-Chunk-Signature': MOCK_CHUNK_SIGNATURE,
          },
        }
      );

      // Note: This will return 403 due to invalid signature, which is expected
      // We're testing that the endpoint responds, not that uploads succeed
      const uploadResponded = check(uploadRes, {
        'upload endpoint responds': (r) => r.status !== 0,
        'upload response time acceptable': (r) => r.timings.duration < 1000,
      });

      uploadDuration.add(Date.now() - uploadStart);
      // For load testing purposes, we consider a response (even 403) as "success"
      // because we're testing endpoint availability, not business logic
      uploadSuccessRate.add(uploadResponded);
    }

    sleep(0.3);

    // List videos
    const listRes = http.get(`${BASE_URL}/videos`, {
      headers: authHeaders,
    });

    const listSuccess = check(listRes, {
      'list videos status is 200': (r) => r.status === 200,
      'list videos returns array': (r) => {
        const body = r.json();
        return body && Array.isArray(body.videos);
      },
    });

    videoListSuccessRate.add(listSuccess);
  });

  // Test metrics endpoint
  group('Observability', () => {
    const metricsRes = http.get(`${BASE_URL}/metrics`);
    check(metricsRes, {
      'metrics status is 200': (r) => r.status === 200,
    });
  });

  // Small random sleep to avoid thundering herd
  sleep(Math.random() * 2);
}

// Lifecycle hooks
export function setup() {
  // Verify the API is reachable before starting
  const healthCheck = http.get(`${BASE_URL}/health`);
  if (healthCheck.status !== 200) {
    throw new Error(`API health check failed: ${healthCheck.status}`);
  }
  console.log(`Load test starting against ${BASE_URL}`);
  return { startTime: Date.now() };
}

export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`Load test completed in ${duration.toFixed(2)}s`);
}
