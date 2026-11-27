#!/usr/bin/env python3
"""
Witness Validation - Chunk Verification Tool

Downloads encrypted chunks from R2, decrypts them using the video key,
concatenates into a single video, and verifies playback.

Usage:
    python verify.py <video_id> <worker_url> <key_file>

Example:
    python verify.py abc123def456 https://witness-validation.example.workers.dev ./keys/abc123def456.key
"""

import sys
import os
import json
import base64
import hashlib
import tempfile
import subprocess
from pathlib import Path
from typing import List, Tuple, Optional

try:
    import requests
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDFExpand
    from cryptography.hazmat.backends import default_backend
except ImportError:
    print("Required packages: pip install requests cryptography")
    sys.exit(1)


NONCE_SIZE = 12  # 96 bits for GCM
KEY_SIZE = 32    # 256 bits
HKDF_INFO_PREFIX = b"witness-chunk-"


def load_video_key(key_file: str) -> bytes:
    """Load the video key from file."""
    with open(key_file, 'r') as f:
        key_b64 = f.read().strip()
    return base64.b64decode(key_b64)


def derive_chunk_key(video_key: bytes, chunk_index: int) -> bytes:
    """Derive chunk-specific key using HKDF."""
    info = HKDF_INFO_PREFIX + str(chunk_index).encode()
    hkdf = HKDFExpand(
        algorithm=hashes.SHA256(),
        length=KEY_SIZE,
        info=info,
        backend=default_backend()
    )
    return hkdf.derive(video_key)


def decrypt_chunk(encrypted_data: bytes, video_key: bytes, chunk_index: int) -> bytes:
    """Decrypt a single chunk."""
    # Extract nonce (first 12 bytes)
    nonce = encrypted_data[:NONCE_SIZE]
    ciphertext = encrypted_data[NONCE_SIZE:]

    # Derive chunk key
    chunk_key = derive_chunk_key(video_key, chunk_index)

    # Decrypt
    aesgcm = AESGCM(chunk_key)
    plaintext = aesgcm.decrypt(nonce, ciphertext, None)

    return plaintext


def verify_hash(data: bytes, expected_hash: str) -> bool:
    """Verify SHA-256 hash of data."""
    actual_hash = base64.b64encode(hashlib.sha256(data).digest()).decode()
    return actual_hash == expected_hash


def fetch_chunk_list(worker_url: str, video_id: str) -> List[dict]:
    """Fetch list of chunks for a video."""
    url = f"{worker_url}/list/{video_id}"
    response = requests.get(url)
    response.raise_for_status()
    data = response.json()
    return data.get('chunks', [])


def download_chunk(worker_url: str, video_id: str, chunk_index: int) -> Tuple[bytes, dict]:
    """Download a single encrypted chunk."""
    url = f"{worker_url}/chunk/{video_id}/{chunk_index}"
    response = requests.get(url)
    response.raise_for_status()

    metadata = {
        'nonce': response.headers.get('X-Chunk-Nonce', ''),
        'hash': response.headers.get('X-Chunk-Hash', ''),
        'index': response.headers.get('X-Chunk-Index', ''),
    }

    return response.content, metadata


def concatenate_mp4s(input_files: List[str], output_file: str) -> bool:
    """Concatenate MP4 files using ffmpeg."""
    # Create file list for ffmpeg
    list_file = tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False)
    try:
        for f in input_files:
            list_file.write(f"file '{f}'\n")
        list_file.close()

        # Run ffmpeg
        cmd = [
            'ffmpeg', '-y',
            '-f', 'concat',
            '-safe', '0',
            '-i', list_file.name,
            '-c', 'copy',
            output_file
        ]

        result = subprocess.run(cmd, capture_output=True, text=True)

        if result.returncode != 0:
            print(f"ffmpeg error: {result.stderr}")
            return False

        return True
    finally:
        os.unlink(list_file.name)


def verify_playback(video_file: str) -> bool:
    """Verify video is playable using ffprobe."""
    cmd = [
        'ffprobe',
        '-v', 'error',
        '-show_entries', 'format=duration,size',
        '-of', 'json',
        video_file
    ]

    result = subprocess.run(cmd, capture_output=True, text=True)

    if result.returncode != 0:
        print(f"ffprobe error: {result.stderr}")
        return False

    try:
        info = json.loads(result.stdout)
        duration = float(info['format'].get('duration', 0))
        size = int(info['format'].get('size', 0))
        print(f"Video duration: {duration:.2f}s, size: {size} bytes")
        return duration > 0
    except (json.JSONDecodeError, KeyError) as e:
        print(f"Failed to parse ffprobe output: {e}")
        return False


def main():
    if len(sys.argv) != 4:
        print(__doc__)
        sys.exit(1)

    video_id = sys.argv[1]
    worker_url = sys.argv[2].rstrip('/')
    key_file = sys.argv[3]

    print(f"Verifying video: {video_id}")
    print(f"Worker URL: {worker_url}")
    print(f"Key file: {key_file}")
    print()

    # Load video key
    print("Loading video key...")
    video_key = load_video_key(key_file)
    print(f"Video key loaded ({len(video_key)} bytes)")

    # Fetch chunk list
    print("\nFetching chunk list...")
    chunks = fetch_chunk_list(worker_url, video_id)
    print(f"Found {len(chunks)} chunks")

    if not chunks:
        print("No chunks found!")
        sys.exit(1)

    # Create temp directory for decrypted chunks
    with tempfile.TemporaryDirectory() as temp_dir:
        decrypted_files = []

        # Download and decrypt each chunk
        for i, chunk_info in enumerate(sorted(chunks, key=lambda c: int(c.get('chunkIndex', 0)))):
            chunk_index = int(chunk_info.get('chunkIndex', i))
            print(f"\nProcessing chunk {chunk_index}...")

            # Download
            encrypted_data, metadata = download_chunk(worker_url, video_id, chunk_index)
            print(f"  Downloaded: {len(encrypted_data)} bytes")

            # Verify hash
            expected_hash = metadata.get('hash') or chunk_info.get('hash', '')
            if expected_hash:
                if verify_hash(encrypted_data, expected_hash):
                    print(f"  Hash verified ✓")
                else:
                    print(f"  Hash MISMATCH ✗")

            # Decrypt
            try:
                decrypted_data = decrypt_chunk(encrypted_data, video_key, chunk_index)
                print(f"  Decrypted: {len(decrypted_data)} bytes")
            except Exception as e:
                print(f"  Decryption FAILED: {e}")
                continue

            # Save decrypted chunk
            output_file = os.path.join(temp_dir, f"chunk_{chunk_index:05d}.mp4")
            with open(output_file, 'wb') as f:
                f.write(decrypted_data)
            decrypted_files.append(output_file)

        print(f"\n\nDecrypted {len(decrypted_files)} chunks successfully")

        if not decrypted_files:
            print("No chunks decrypted!")
            sys.exit(1)

        # Concatenate into single video
        output_video = f"verified_{video_id}.mp4"
        print(f"\nConcatenating into {output_video}...")

        if concatenate_mp4s(decrypted_files, output_video):
            print("Concatenation successful ✓")

            # Verify playback
            print("\nVerifying playback...")
            if verify_playback(output_video):
                print("\n✓ Video verification PASSED")
                print(f"Output saved to: {output_video}")
            else:
                print("\n✗ Video verification FAILED - file may be corrupted")
                sys.exit(1)
        else:
            print("Concatenation failed!")
            sys.exit(1)


if __name__ == '__main__':
    main()
