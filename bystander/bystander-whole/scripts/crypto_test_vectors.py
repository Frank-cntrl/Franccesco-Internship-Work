#!/usr/bin/env python3
"""
Cryptographic Test Vectors Generator

Computes test vectors for Witness crypto operations using only the cryptography library.
Usage: python3 crypto_test_vectors.py
"""

import struct
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def hkdf_sha256(ikm: bytes, salt: bytes, info: bytes, length: int) -> bytes:
    """Derive key material using HKDF-SHA256."""
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=length,
        salt=salt,
        info=info,
    )
    return hkdf.derive(ikm)


def aes_gcm_encrypt(key: bytes, nonce: bytes, plaintext: bytes, aad: bytes = b'') -> bytes:
    """Encrypt with AES-256-GCM and return nonce + ciphertext + tag."""
    aesgcm = AESGCM(key)
    ciphertext_with_tag = aesgcm.encrypt(nonce, plaintext, aad)
    # Return nonce + ciphertext + tag concatenated
    return nonce + ciphertext_with_tag


def compose_plaintext_wire_format(signature: bytes, provenance_json: bytes, video_bytes: bytes) -> bytes:
    """
    Compose plaintext wire format:
    [version(1)] [sig_len(4LE)] [sig] [prov_len(4LE)] [prov] [video]
    """
    version = b'\x01'
    sig_len = struct.pack('<I', len(signature))  # Little-endian uint32
    prov_len = struct.pack('<I', len(provenance_json))

    return version + sig_len + signature + prov_len + provenance_json + video_bytes


def main():
    print("=== HKDF Chunk Key Derivation ===")
    ikm_chunk = bytes([0x01] * 32)
    salt_chunk = b"test-video-id-123"

    chunk_key_0 = hkdf_sha256(ikm_chunk, salt_chunk, b"witness-chunk-0", 32)
    chunk_key_1 = hkdf_sha256(ikm_chunk, salt_chunk, b"witness-chunk-1", 32)

    print(f"chunk_key_0: {chunk_key_0.hex()}")
    print(f"chunk_key_1: {chunk_key_1.hex()}")
    print()

    print("=== HKDF Recovery Derivations ===")
    ikm_recovery = bytes([0xAB] * 32)
    salt_recovery = b"witness-recovery-code-v1"

    reset_token = hkdf_sha256(ikm_recovery, salt_recovery, b"reset-token", 32)
    blob_auth_token = hkdf_sha256(ikm_recovery, salt_recovery, b"blob-auth-token", 32)

    print(f"reset_token: {reset_token.hex()}")
    print(f"blob_auth_token: {blob_auth_token.hex()}")
    print(f"tokens_differ: {reset_token != blob_auth_token}")
    print()

    print("=== AES-256-GCM Encryption ===")
    # Test 1: all zeros
    key1 = bytes([0x00] * 32)
    nonce1 = bytes([0x00] * 12)
    plaintext1 = bytes([0x74, 0x65, 0x73, 0x74])  # "test"

    test1_full = aes_gcm_encrypt(key1, nonce1, plaintext1)
    print(f"test1_full (nonce+ct+tag): {test1_full.hex()}")

    # Test 2: key all 0x01, nonce sequential, plaintext "hello world"
    key2 = bytes([0x01] * 32)
    nonce2 = bytes([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b])
    plaintext2 = b"hello world"

    test2_full = aes_gcm_encrypt(key2, nonce2, plaintext2)
    print(f"test2_full (nonce+ct+tag): {test2_full.hex()}")
    print()

    print("=== Plaintext Wire Format ===")
    # Test 1: small inputs
    sig1 = bytes([0xDE, 0xAD, 0xBE, 0xEF])
    prov1 = b'{"test":true}'
    video1 = bytes([0x01, 0x02, 0x03])

    wire1 = compose_plaintext_wire_format(sig1, prov1, video1)
    print(f"test1: {wire1.hex()}")

    # Test 2: larger signature
    sig2 = bytes([0xAA] * 64)
    prov2 = b'{"session_id":"abc","chunk_index":0}'
    video2 = bytes([0x00, 0x01, 0x02, 0x03])

    wire2 = compose_plaintext_wire_format(sig2, prov2, video2)
    print(f"test2: {wire2.hex()}")
    print()

    print("=== RFC 5869 Test Vectors ===")
    # Test Case 1
    ikm_tc1 = bytes.fromhex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b")
    salt_tc1 = bytes.fromhex("000102030405060708090a0b0c")
    info_tc1 = bytes.fromhex("f0f1f2f3f4f5f6f7f8f9")

    okm_tc1 = hkdf_sha256(ikm_tc1, salt_tc1, info_tc1, 42)
    print(f"TC1 OKM: {okm_tc1.hex()}")

    # Test Case 2
    ikm_tc2 = bytes.fromhex(
        "000102030405060708090a0b0c0d0e0f"
        "101112131415161718191a1b1c1d1e1f"
        "202122232425262728292a2b2c2d2e2f"
        "303132333435363738393a3b3c3d3e3f"
        "404142434445464748494a4b4c4d4e4f"
    )
    salt_tc2 = bytes.fromhex(
        "606162636465666768696a6b6c6d6e6f"
        "707172737475767778797a7b7c7d7e7f"
        "808182838485868788898a8b8c8d8e8f"
        "909192939495969798999a9b9c9d9e9f"
        "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf"
    )
    info_tc2 = bytes.fromhex(
        "b0b1b2b3b4b5b6b7b8b9babbbcbdbebf"
        "c0c1c2c3c4c5c6c7c8c9cacbcccdcecf"
        "d0d1d2d3d4d5d6d7d8d9dadbdcdddedf"
        "e0e1e2e3e4e5e6e7e8e9eaebecedeeef"
        "f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff"
    )

    okm_tc2 = hkdf_sha256(ikm_tc2, salt_tc2, info_tc2, 82)
    print(f"TC2 OKM: {okm_tc2.hex()}")

    # Test Case 3
    ikm_tc3 = bytes.fromhex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b")
    salt_tc3 = b""  # empty salt
    info_tc3 = b""  # empty info

    okm_tc3 = hkdf_sha256(ikm_tc3, salt_tc3, info_tc3, 42)
    print(f"TC3 OKM: {okm_tc3.hex()}")
    print()

    print("=== All test vectors computed successfully ===")


if __name__ == "__main__":
    main()
