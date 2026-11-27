/**
 * Argon2id Memory Ceiling Spike — Cloudflare Workers
 *
 * Purpose: Determine the practical maximum Argon2id memory parameter (m)
 * that Cloudflare Workers (paid plan, 128MB isolate) can handle.
 *
 * Tests increasing memory sizes and reports success/failure + timing.
 *
 * Endpoints:
 *   GET /           — Run the full benchmark suite (all memory levels)
 *   GET /test/:kb   — Test a single memory size (in KB)
 *   GET /health     — Simple health check
 *
 * IMPORTANT: This is a spike/test worker. Delete after testing.
 *   npx wrangler delete
 */

import { argon2id, setWASMModules } from 'argon2-wasm-edge';

// @ts-expect-error - Cloudflare Workers WASM import
import argon2WASM from 'argon2-wasm-edge/wasm/argon2.wasm';
// @ts-expect-error - Cloudflare Workers WASM import
import blake2bWASM from 'argon2-wasm-edge/wasm/blake2b.wasm';

let wasmInitialized = false;
let initPromise: Promise<void> | null = null;

async function ensureWASM(): Promise<void> {
  if (wasmInitialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      await setWASMModules({ argon2WASM, blake2bWASM });
      wasmInitialized = true;
    })();
  }
  await initPromise;
}

/**
 * Memory levels to test, in KB.
 *
 * Reference points:
 *   19456 KB  = ~19 MB  (current production param, OWASP lighter)
 *   32768 KB  = ~32 MB  (2x current)
 *   47104 KB  = ~46 MB  (OWASP "first recommendation")
 *   65536 KB  = ~64 MB  (OWASP primary recommendation)
 *   98304 KB  = ~96 MB  (aggressive — likely OOM on 128MB isolate)
 */
const MEMORY_LEVELS_KB = [19456, 32768, 47104, 65536, 98304];

// Fixed parameters (same as production)
const FIXED_PARAMS = {
  parallelism: 1,      // Workers are single-threaded
  iterations: 3,       // Time cost (OWASP minimum for Argon2id)
  hashLength: 32,      // 256-bit output
  outputType: 'encoded' as const,
};

// A fixed test password and salt (deterministic for benchmarking only)
const TEST_PASSWORD = 'spike-test-password-not-real';

interface TestResult {
  memoryKB: number;
  memoryMB: string;
  success: boolean;
  durationMs: number | null;
  error: string | null;
  hashPrefix: string | null;
}

async function testMemoryLevel(memoryKB: number): Promise<TestResult> {
  const salt = new Uint8Array(16);
  // Fill with deterministic bytes for reproducibility
  for (let i = 0; i < 16; i++) {
    salt[i] = (memoryKB + i) & 0xFF;
  }

  const memoryMB = (memoryKB / 1024).toFixed(1);

  try {
    await ensureWASM();

    const start = performance.now();
    const hash = await argon2id({
      ...FIXED_PARAMS,
      memorySize: memoryKB,
      password: TEST_PASSWORD,
      salt,
    });
    const durationMs = Math.round(performance.now() - start);

    return {
      memoryKB,
      memoryMB: `${memoryMB} MB`,
      success: true,
      durationMs,
      error: null,
      // Show first 60 chars of hash to confirm it ran
      hashPrefix: typeof hash === 'string' ? hash.substring(0, 60) + '...' : '[non-string]',
    };
  } catch (err: unknown) {
    const durationMs = null; // Failed — no meaningful timing
    const errorMsg = err instanceof Error ? err.message : String(err);

    return {
      memoryKB,
      memoryMB: `${memoryMB} MB`,
      success: false,
      durationMs,
      error: errorMsg.substring(0, 200),
      hashPrefix: null,
    };
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({
        status: 'ok',
        worker: 'argon2-memory-ceiling-spike',
        timestamp: new Date().toISOString(),
      }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Test a single memory level: GET /test/32768
    if (url.pathname.startsWith('/test/')) {
      const kbStr = url.pathname.split('/test/')[1];
      const kb = parseInt(kbStr, 10);

      if (isNaN(kb) || kb < 1024 || kb > 200000) {
        return new Response(JSON.stringify({
          error: 'Invalid memory parameter. Provide KB between 1024 and 200000.',
          example: '/test/32768',
        }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }

      const result = await testMemoryLevel(kb);
      return new Response(JSON.stringify(result, null, 2), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Full benchmark suite: GET /
    if (url.pathname === '/' || url.pathname === '/benchmark') {
      const results: TestResult[] = [];
      let lastSuccessfulKB = 0;

      // Run tests sequentially (each one is memory-intensive)
      for (const memoryKB of MEMORY_LEVELS_KB) {
        const result = await testMemoryLevel(memoryKB);
        results.push(result);

        if (result.success) {
          lastSuccessfulKB = memoryKB;
        }

        // If this level failed, still try the next one
        // (failure might be transient, and we want complete data)
      }

      // Analysis
      const successfulTests = results.filter(r => r.success);
      const failedTests = results.filter(r => !r.success);

      const analysis = {
        currentProduction: '19456 KB (19 MB), t=3, p=1',
        highestSuccessful: lastSuccessfulKB > 0
          ? `${lastSuccessfulKB} KB (${(lastSuccessfulKB / 1024).toFixed(1)} MB)`
          : 'NONE — all levels failed',
        recommendation: '',
        notes: [] as string[],
      };

      // Determine recommendation
      if (lastSuccessfulKB >= 65536) {
        analysis.recommendation =
          'Can use OWASP primary recommendation: m=65536 (64MB), t=3, p=1';
        analysis.notes.push(
          'Worker handled 64MB+ — significant headroom above current 19MB.',
          'Consider m=47104 (46MB) as a conservative production choice with safety margin.',
        );
      } else if (lastSuccessfulKB >= 47104) {
        analysis.recommendation =
          'Can use OWASP first recommendation: m=47104 (46MB), t=3, p=1';
        analysis.notes.push(
          '64MB failed but 46MB works — use 46MB for safety margin.',
          'Monitor Worker memory usage in production dashboard.',
        );
      } else if (lastSuccessfulKB >= 32768) {
        analysis.recommendation =
          'Safe to increase to m=32768 (32MB), t=3, p=1';
        analysis.notes.push(
          '46MB is risky — stick with 32MB.',
          'Still a meaningful upgrade from current 19MB.',
        );
      } else if (lastSuccessfulKB >= 19456) {
        analysis.recommendation =
          'Keep current production params: m=19456 (19MB), t=3, p=1';
        analysis.notes.push(
          'Higher memory levels failed — current setting is near the ceiling.',
          'Consider increasing iterations (t) instead of memory for more work factor.',
        );
      } else {
        analysis.recommendation =
          'WARNING: Even current production params failed. Investigate WASM loading.';
      }

      // Add timing analysis
      if (successfulTests.length > 0) {
        const timings = successfulTests
          .map(t => `${t.memoryMB}: ${t.durationMs}ms`)
          .join(', ');
        analysis.notes.push(`Timings: ${timings}`);

        // Check if any are over the 30s CPU limit
        const overLimit = successfulTests.filter(
          t => t.durationMs !== null && t.durationMs > 25000
        );
        if (overLimit.length > 0) {
          analysis.notes.push(
            'WARNING: Some levels approach the 30s CPU time limit. ' +
            'Workers paid plan allows 30s CPU time per request.'
          );
        }
      }

      const response = {
        spike: 'Argon2id Memory Ceiling on Cloudflare Workers',
        timestamp: new Date().toISOString(),
        environment: {
          workerMemoryLimit: '128 MB (paid plan)',
          cpuTimeLimit: '30 seconds (paid plan)',
          package: 'argon2-wasm-edge ^1.0.23',
          fixedParams: 'iterations=3, parallelism=1, hashLength=32',
        },
        results,
        summary: {
          tested: results.length,
          succeeded: successfulTests.length,
          failed: failedTests.length,
        },
        analysis,
      };

      return new Response(JSON.stringify(response, null, 2), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      error: 'Not found',
      usage: {
        benchmark: 'GET /',
        singleTest: 'GET /test/{memoryKB}',
        health: 'GET /health',
        examples: [
          'GET /test/19456  — current production (19 MB)',
          'GET /test/32768  — 32 MB',
          'GET /test/47104  — 46 MB (OWASP first rec)',
          'GET /test/65536  — 64 MB (OWASP primary rec)',
          'GET /test/98304  — 96 MB (likely OOM)',
        ],
      },
    }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  },
};
