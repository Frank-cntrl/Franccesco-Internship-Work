/**
 * Witness Backend - k6 Stress Test
 *
 * This script tests the Witness API under extreme load to find breaking points.
 * Unlike the standard load test, this pushes the system beyond normal capacity
 * to identify failure modes and maximum throughput.
 *
 * Usage:
 *   k6 run tests/load/stress-test.js
 *
 * WARNING: This test generates significant load. Do not run against production.
 *
 * Environment variables:
 *   BASE_URL - API base URL (default: http://localhost:8787)
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('error_rate');
const requestCount = new Counter('total_requests');

// Configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8787';

// Stress test configuration - ramps up to find breaking point
export const options = {
  stages: [
    { duration: '30s', target: 50 },    // Warm up
    { duration: '1m', target: 100 },    // Moderate load
    { duration: '1m', target: 200 },    // Heavy load
    { duration: '1m', target: 300 },    // Extreme load
    { duration: '30s', target: 400 },   // Breaking point search
    { duration: '1m', target: 100 },    // Recovery
    { duration: '30s', target: 0 },     // Ramp down
  ],
  thresholds: {
    // Stress test has relaxed thresholds - we expect some failures
    http_req_duration: ['p(95)<2000'],  // 95% under 2s
    http_req_failed: ['rate<0.10'],     // Less than 10% errors
    'error_rate': ['rate<0.15'],        // Overall error rate under 15%
  },
};

// Generate unique test user
function generateTestUser() {
  const uniqueId = `${__VU}-${__ITER}-${Date.now()}`;
  return {
    email: `stress+${uniqueId}@example.com`,
    password: 'StressTest123!@#',
  };
}

export default function () {
  const user = generateTestUser();

  // Health check - lightweight request
  group('Health Endpoint Stress', () => {
    const res = http.get(`${BASE_URL}/health`);
    requestCount.add(1);

    const success = check(res, {
      'health returns 200 or 503': (r) => r.status === 200 || r.status === 503,
    });
    errorRate.add(!success);
  });

  sleep(0.1);

  // Auth endpoint stress - heaviest operation (password hashing)
  group('Auth Endpoint Stress', () => {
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
    requestCount.add(1);

    // Accept 201 (created), 409 (conflict), or 429 (rate limited)
    const success = check(signupRes, {
      'signup returns expected status': (r) =>
        r.status === 201 || r.status === 409 || r.status === 429,
    });
    errorRate.add(!success);

    // If signup succeeded, try to hit authenticated endpoints
    if (signupRes.status === 201) {
      const token = signupRes.json().access_token;
      if (token) {
        // Hit video list endpoint
        const listRes = http.get(`${BASE_URL}/videos`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        requestCount.add(1);

        const listSuccess = check(listRes, {
          'video list returns expected status': (r) =>
            r.status === 200 || r.status === 429,
        });
        errorRate.add(!listSuccess);
      }
    }
  });

  // Random sleep to distribute load
  sleep(Math.random() * 0.5);
}

export function setup() {
  const healthCheck = http.get(`${BASE_URL}/health`);
  if (healthCheck.status !== 200) {
    throw new Error(`API not available: ${healthCheck.status}`);
  }
  console.log(`Stress test starting against ${BASE_URL}`);
  console.log('WARNING: This test generates significant load!');
  return { startTime: Date.now() };
}

export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`Stress test completed in ${duration.toFixed(2)}s`);
}
