#!/usr/bin/env python3
"""
Witness Validation - Log Analysis Tool

Parses JSONL log files from the Android app and generates performance reports.
Designed to work with Claude Code for iterative analysis.

Usage:
    python analyze.py <log_file.jsonl>
    python analyze.py <log_file.jsonl> --json    # Output as JSON for programmatic use
    python analyze.py <log_file.jsonl> --csv     # Output as CSV

Example:
    python analyze.py ./logs/session_2026-02-01_143022.jsonl
"""

import sys
import json
import argparse
from pathlib import Path
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, asdict
from collections import defaultdict
import statistics


@dataclass
class ChunkMetric:
    """Parsed chunk metrics from log."""
    index: int
    size_bytes: int
    encoding_ms: int
    muxing_ms: int
    encryption_ms: int
    upload_ms: Optional[int]
    total_ms: Optional[int]
    network_type: str
    signal_strength: Optional[int]
    retry_count: int
    error: Optional[str]


@dataclass
class AnalysisResult:
    """Complete analysis result."""
    session_id: str
    total_chunks: int
    successful_uploads: int
    failed_uploads: int
    total_retries: int

    # Latency stats (in ms)
    latency_min: Optional[int]
    latency_max: Optional[int]
    latency_avg: Optional[float]
    latency_p50: Optional[int]
    latency_p95: Optional[int]
    latency_p99: Optional[int]

    # Breakdown by stage
    encoding_avg_ms: Optional[float]
    muxing_avg_ms: Optional[float]
    encryption_avg_ms: Optional[float]
    upload_avg_ms: Optional[float]

    # By network type
    latency_by_network: Dict[str, Dict[str, Any]]

    # Success criteria check
    meets_2s_target: bool
    target_violations: int

    # Recommendations
    bottleneck: str
    recommendations: List[str]


def parse_jsonl(file_path: str) -> List[Dict[str, Any]]:
    """Parse JSONL file into list of events."""
    events = []
    with open(file_path, 'r') as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    events.append(json.loads(line))
                except json.JSONDecodeError as e:
                    print(f"Warning: Failed to parse line: {e}", file=sys.stderr)
    return events


def extract_chunks(events: List[Dict[str, Any]]) -> List[ChunkMetric]:
    """Extract chunk metrics from events."""
    chunks = []
    for event in events:
        if event.get('event') == 'chunk':
            chunks.append(ChunkMetric(
                index=event.get('idx', 0),
                size_bytes=event.get('size', 0),
                encoding_ms=event.get('enc_ms', 0),
                muxing_ms=event.get('mux_ms', 0),
                encryption_ms=event.get('crypt_ms', 0),
                upload_ms=event.get('up_ms'),
                total_ms=event.get('total_ms'),
                network_type=event.get('net', 'unknown'),
                signal_strength=event.get('sig'),
                retry_count=event.get('retry', 0),
                error=event.get('err'),
            ))
    return chunks


def percentile(values: List[int], p: int) -> int:
    """Calculate percentile."""
    if not values:
        return 0
    sorted_values = sorted(values)
    index = int(p / 100.0 * (len(sorted_values) - 1))
    return sorted_values[index]


def analyze_chunks(chunks: List[ChunkMetric], session_id: str = "unknown") -> AnalysisResult:
    """Analyze chunk metrics and generate report."""

    # Basic counts
    successful = [c for c in chunks if c.total_ms is not None and c.error is None]
    failed = [c for c in chunks if c.error is not None]
    total_retries = sum(c.retry_count for c in chunks)

    # Latency statistics
    latencies = [c.total_ms for c in successful if c.total_ms is not None]

    latency_stats = {}
    if latencies:
        latency_stats = {
            'min': min(latencies),
            'max': max(latencies),
            'avg': statistics.mean(latencies),
            'p50': percentile(latencies, 50),
            'p95': percentile(latencies, 95),
            'p99': percentile(latencies, 99),
        }

    # Stage breakdown
    encoding_times = [c.encoding_ms for c in chunks if c.encoding_ms]
    muxing_times = [c.muxing_ms for c in chunks if c.muxing_ms]
    encryption_times = [c.encryption_ms for c in chunks if c.encryption_ms]
    upload_times = [c.upload_ms for c in successful if c.upload_ms is not None]

    # By network type
    by_network = defaultdict(list)
    for c in successful:
        if c.total_ms is not None:
            by_network[c.network_type].append(c.total_ms)

    latency_by_network = {}
    for net_type, latency_list in by_network.items():
        if latency_list:
            latency_by_network[net_type] = {
                'count': len(latency_list),
                'avg': statistics.mean(latency_list),
                'p95': percentile(latency_list, 95),
            }

    # Success criteria: P95 < 2000ms
    target_ms = 2000
    target_violations = len([l for l in latencies if l > target_ms])
    meets_target = latency_stats.get('p95', float('inf')) < target_ms

    # Identify bottleneck
    avg_encoding = statistics.mean(encoding_times) if encoding_times else 0
    avg_muxing = statistics.mean(muxing_times) if muxing_times else 0
    avg_encryption = statistics.mean(encryption_times) if encryption_times else 0
    avg_upload = statistics.mean(upload_times) if upload_times else 0

    stages = {
        'encoding': avg_encoding,
        'muxing': avg_muxing,
        'encryption': avg_encryption,
        'upload': avg_upload,
    }
    bottleneck = max(stages, key=stages.get) if stages else 'unknown'

    # Generate recommendations
    recommendations = []

    if avg_upload > 1500:
        recommendations.append("Upload is the bottleneck. Consider: smaller chunk size, lower bitrate, or better network.")

    if avg_encryption > 50:
        recommendations.append("Encryption taking longer than expected. Verify hardware acceleration is working.")

    if target_violations > 0:
        pct = (target_violations / len(latencies)) * 100 if latencies else 0
        recommendations.append(f"{target_violations} chunks ({pct:.1f}%) exceeded 2s target.")

    if total_retries > len(chunks) * 0.1:
        recommendations.append(f"High retry rate ({total_retries} retries). Check network stability.")

    if not meets_target:
        recommendations.append("FAIL: P95 latency exceeds 2 second target.")
    else:
        recommendations.append("PASS: P95 latency meets 2 second target.")

    return AnalysisResult(
        session_id=session_id,
        total_chunks=len(chunks),
        successful_uploads=len(successful),
        failed_uploads=len(failed),
        total_retries=total_retries,
        latency_min=latency_stats.get('min'),
        latency_max=latency_stats.get('max'),
        latency_avg=latency_stats.get('avg'),
        latency_p50=latency_stats.get('p50'),
        latency_p95=latency_stats.get('p95'),
        latency_p99=latency_stats.get('p99'),
        encoding_avg_ms=avg_encoding if encoding_times else None,
        muxing_avg_ms=avg_muxing if muxing_times else None,
        encryption_avg_ms=avg_encryption if encryption_times else None,
        upload_avg_ms=avg_upload if upload_times else None,
        latency_by_network=latency_by_network,
        meets_2s_target=meets_target,
        target_violations=target_violations,
        bottleneck=bottleneck,
        recommendations=recommendations,
    )


def format_report(result: AnalysisResult) -> str:
    """Format analysis result as human-readable report."""
    lines = [
        "=" * 60,
        "WITNESS VALIDATION - LOG ANALYSIS REPORT",
        "=" * 60,
        "",
        f"Session: {result.session_id}",
        "",
        "SUMMARY",
        "-" * 40,
        f"Total chunks:      {result.total_chunks}",
        f"Successful:        {result.successful_uploads}",
        f"Failed:            {result.failed_uploads}",
        f"Total retries:     {result.total_retries}",
        "",
        "LATENCY (ms)",
        "-" * 40,
    ]

    if result.latency_min is not None:
        lines.extend([
            f"Min:               {result.latency_min}",
            f"Max:               {result.latency_max}",
            f"Average:           {result.latency_avg:.1f}" if result.latency_avg else "",
            f"P50 (median):      {result.latency_p50}",
            f"P95:               {result.latency_p95}",
            f"P99:               {result.latency_p99}",
        ])
    else:
        lines.append("No successful uploads to measure latency")

    lines.extend([
        "",
        "STAGE BREAKDOWN (avg ms)",
        "-" * 40,
    ])

    if result.encoding_avg_ms is not None:
        lines.append(f"Encoding:          {result.encoding_avg_ms:.1f}")
    if result.muxing_avg_ms is not None:
        lines.append(f"Muxing:            {result.muxing_avg_ms:.1f}")
    if result.encryption_avg_ms is not None:
        lines.append(f"Encryption:        {result.encryption_avg_ms:.1f}")
    if result.upload_avg_ms is not None:
        lines.append(f"Upload:            {result.upload_avg_ms:.1f}")

    lines.extend([
        "",
        f"Bottleneck:        {result.bottleneck.upper()}",
        "",
        "BY NETWORK TYPE",
        "-" * 40,
    ])

    for net_type, stats in result.latency_by_network.items():
        lines.append(f"{net_type}: count={stats['count']}, avg={stats['avg']:.1f}ms, p95={stats['p95']}ms")

    lines.extend([
        "",
        "SUCCESS CRITERIA (P95 < 2000ms)",
        "-" * 40,
        f"Status:            {'PASS ✓' if result.meets_2s_target else 'FAIL ✗'}",
        f"Violations:        {result.target_violations} chunks over 2s",
        "",
        "RECOMMENDATIONS",
        "-" * 40,
    ])

    for rec in result.recommendations:
        lines.append(f"• {rec}")

    lines.append("")
    lines.append("=" * 60)

    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description='Analyze Witness validation logs')
    parser.add_argument('log_file', help='Path to JSONL log file')
    parser.add_argument('--json', action='store_true', help='Output as JSON')
    parser.add_argument('--csv', action='store_true', help='Output as CSV')
    args = parser.parse_args()

    # Parse log file
    events = parse_jsonl(args.log_file)
    print(f"Loaded {len(events)} events from {args.log_file}", file=sys.stderr)

    # Extract session ID
    session_start = next((e for e in events if e.get('event') == 'session_start'), {})
    session_id = session_start.get('session_id', Path(args.log_file).stem)

    # Extract and analyze chunks
    chunks = extract_chunks(events)
    print(f"Found {len(chunks)} chunk events", file=sys.stderr)

    if not chunks:
        print("No chunk events found in log file!", file=sys.stderr)
        sys.exit(1)

    result = analyze_chunks(chunks, session_id)

    # Output
    if args.json:
        print(json.dumps(asdict(result), indent=2))
    elif args.csv:
        # Simple CSV output of per-chunk data
        print("index,size_bytes,encoding_ms,muxing_ms,encryption_ms,upload_ms,total_ms,network,signal,retries,error")
        for c in chunks:
            print(f"{c.index},{c.size_bytes},{c.encoding_ms},{c.muxing_ms},{c.encryption_ms},{c.upload_ms or ''},{c.total_ms or ''},{c.network_type},{c.signal_strength or ''},{c.retry_count},{c.error or ''}")
    else:
        print(format_report(result))


if __name__ == '__main__':
    main()
