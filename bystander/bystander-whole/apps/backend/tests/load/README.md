# Witness Backend - Load Testing

This directory contains k6 load testing scripts for the Witness backend API.

## Prerequisites

Install k6 locally:

```bash
# macOS
brew install k6

# Windows (winget)
winget install k6

# Windows (chocolatey)
choco install k6

# Linux (Debian/Ubuntu)
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6
```

## Running Tests

### Start the Local Server First

```bash
cd witness-validation/backend
npm run dev
```

### Standard Load Test

Tests typical usage patterns with graduated load:

```bash
# From the backend directory
npm run load-test

# Or directly with k6
k6 run tests/load/api-load.js
```

**Load Profile:**
- 30s ramp-up to 20 VUs (virtual users)
- 1 minute at 50 VUs
- 30s ramp-down

**Thresholds:**
- 95% of requests under 500ms
- Less than 1% error rate
- Auth success rate > 95%
- Video list success rate > 95%

### Stress Test

Pushes the system to find breaking points:

```bash
npm run load-test:stress

# Or directly
k6 run tests/load/stress-test.js
```

**Load Profile:**
- 30s warm-up to 50 VUs
- 1 min at 100 VUs (moderate)
- 1 min at 200 VUs (heavy)
- 1 min at 300 VUs (extreme)
- 30s at 400 VUs (breaking point)
- 1 min recovery at 100 VUs
- 30s ramp-down

**Thresholds (relaxed):**
- 95% of requests under 2000ms
- Less than 10% error rate

### Custom Test Runs

```bash
# Custom VUs and duration
k6 run --vus 100 --duration 2m tests/load/api-load.js

# Against a different server
k6 run -e BASE_URL=https://api.witness.app tests/load/api-load.js

# Output detailed JSON results
k6 run --out json=results.json tests/load/api-load.js
```

## Test Structure

### api-load.js

Standard load test covering:

1. **Health Check** - Verify API availability
2. **Authentication**
   - User signup
   - User login (fallback)
3. **Video Operations**
   - Create video session
   - Upload chunk (simulated)
   - List videos
4. **Observability**
   - Metrics endpoint

### stress-test.js

Stress test focusing on:

1. **Health endpoint** - Under extreme load
2. **Auth endpoint** - Password hashing is CPU-intensive
3. **Authenticated requests** - Token validation under load

## Interpreting Results

### Key Metrics

| Metric | Description | Good Value |
|--------|-------------|------------|
| `http_req_duration` | Request latency | p95 < 500ms |
| `http_req_failed` | Failed request rate | < 1% |
| `http_reqs` | Total requests | Higher = better throughput |
| `vus` | Virtual users | Configured in test |
| `iterations` | Completed test iterations | - |

### Custom Metrics

| Metric | Description |
|--------|-------------|
| `auth_success_rate` | Successful auth operations |
| `upload_success_rate` | Successful upload responses |
| `video_list_success_rate` | Successful video list operations |
| `auth_duration_ms` | Auth operation latency |
| `upload_duration_ms` | Upload operation latency |

### Example Output

```
          /\      |‾‾| /‾‾/   /‾‾/
     /\  /  \     |  |/  /   /  /
    /  \/    \    |     (   /   ‾‾\
   /          \   |  |\  \ |  (‾)  |
  / __________ \  |__| \__\ \_____/ .io

  execution: local
     script: tests/load/api-load.js
     output: -

  scenarios: (100.00%) 1 scenario, 50 max VUs, 2m30s max duration (incl. graceful stop):
           * default: Up to 50 looping VUs for 2m0s over 3 stages

running (2m00.0s), 00/50 VUs, 1847 complete and 0 interrupted iterations
default ✓ [======================================] 00/50 VUs  2m0s

     ✓ health status is 200
     ✓ signup status is 201
     ✓ list videos status is 200

     checks.........................: 98.23% ✓ 5412      ✗ 98
     data_received..................: 2.1 MB 18 kB/s
     data_sent......................: 892 kB 7.4 kB/s
     http_req_duration..............: avg=45.23ms min=2ms med=38ms max=412ms p(90)=89ms p(95)=124ms
     ✓ { expected_response:true }...: avg=44.12ms min=2ms med=37ms max=401ms p(90)=87ms p(95)=119ms
     http_req_failed................: 0.53%  ✓ 28        ✗ 5234
     http_reqs......................: 5262   43.85/s
     iteration_duration.............: avg=1.23s   min=512ms med=1.1s max=3.2s p(90)=1.8s p(95)=2.1s
     iterations.....................: 1847   15.39/s
     vus............................: 1      min=1       max=50
     vus_max........................: 50     min=50      max=50
```

## CI/CD Integration

Load tests run automatically:

1. **Nightly** - Scheduled at 3 AM UTC
2. **Manual** - Via workflow_dispatch

See `.github/workflows/load-test.yml` for configuration.

### Triggering Manual Run

1. Go to Actions tab in GitHub
2. Select "Load Test" workflow
3. Click "Run workflow"
4. Choose test type (load/stress)
5. Optionally specify target URL

## Best Practices

1. **Never run stress tests against production** without explicit approval
2. **Start with load tests** before running stress tests
3. **Monitor server resources** during tests (CPU, memory, connections)
4. **Review results carefully** - look for patterns in failures
5. **Run tests from similar network conditions** to production users

## Troubleshooting

### "API health check failed"

The server is not running or not accessible. Start it with `npm run dev`.

### High error rates on auth

Password hashing is CPU-intensive. The server may be overwhelmed. Consider:
- Reducing VU count
- Adding rate limiting
- Optimizing Argon2 parameters

### Tests pass locally but fail in CI

CI environments may have different resource constraints. Check:
- Server startup time (may need longer wait)
- Available memory
- Network conditions

## Related Documentation

- [k6 Documentation](https://k6.io/docs/)
- [k6 Thresholds](https://k6.io/docs/using-k6/thresholds/)
- [k6 Metrics](https://k6.io/docs/using-k6/metrics/)
