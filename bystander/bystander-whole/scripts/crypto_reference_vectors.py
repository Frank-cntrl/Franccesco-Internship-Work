#!/usr/bin/env python3
"""
Crypto Reference Vectors
Computes cryptographic test vectors using cryptography library and standard library.
"""

import struct
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.backends import default_backend

# Initialize backend
backend = default_backend()


def bytes_to_hex(data):
    """Convert bytes to hex string."""
    return data.hex()


def hex_to_bytes(hex_str):
    """Convert hex string to bytes."""
    return bytes.fromhex(hex_str)


# ============================================================================
# Operation 1: HKDF-SHA256 Chunk Key Derivation
# ============================================================================

def op1_hkdf_chunk_keys():
    """Compute HKDF-SHA256 for chunk key derivation."""
    ikm = b'\x01' * 32
    salt = b'test-video-id-123'

    # Chunk 0
    info_0 = b'witness-chunk-0'
    hkdf_0 = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=info_0,
        backend=backend
    )
    chunk_key_0 = hkdf_0.derive(ikm)

    # Chunk 1
    info_1 = b'witness-chunk-1'
    hkdf_1 = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=info_1,
        backend=backend
    )
    chunk_key_1 = hkdf_1.derive(ikm)

    return {
        'chunk_key_0': bytes_to_hex(chunk_key_0),
        'chunk_key_1': bytes_to_hex(chunk_key_1),
    }


# ============================================================================
# Operation 2: HKDF-SHA256 Recovery Code Derivations
# ============================================================================

def op2_hkdf_recovery():
    """Compute HKDF-SHA256 for recovery code derivations."""
    ikm = b'\xAB' * 32
    salt = b'witness-recovery-code-v1'

    # Reset token
    info_reset = b'reset-token'
    hkdf_reset = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=info_reset,
        backend=backend
    )
    reset_token = hkdf_reset.derive(ikm)

    # Blob auth token
    info_blob = b'blob-auth-token'
    hkdf_blob = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=info_blob,
        backend=backend
    )
    blob_auth_token = hkdf_blob.derive(ikm)

    tokens_differ = reset_token != blob_auth_token

    return {
        'reset_token': bytes_to_hex(reset_token),
        'blob_auth_token': bytes_to_hex(blob_auth_token),
        'tokens_differ': tokens_differ,
    }


# ============================================================================
# Operation 3: AES-256-GCM Encryption
# ============================================================================

def op3_aes_gcm():
    """Test AES-256-GCM encryption."""

    # Test 1: All zeros key and nonce
    key_1 = b'\x00' * 32
    nonce_1 = b'\x00' * 12
    plaintext_1 = b'test'

    cipher_1 = AESGCM(key_1)
    ciphertext_1 = cipher_1.encrypt(nonce_1, plaintext_1, None)

    # Output format: nonce + ciphertext + tag concatenated as hex
    full_1 = nonce_1 + ciphertext_1

    # Test 2: Sequential nonce
    key_2 = b'\x01' * 32
    nonce_2 = bytes(range(12))  # 0x00 to 0x0b
    plaintext_2 = b'hello world'

    cipher_2 = AESGCM(key_2)
    ciphertext_2 = cipher_2.encrypt(nonce_2, plaintext_2, None)

    full_2 = nonce_2 + ciphertext_2

    return {
        'test1_full': bytes_to_hex(full_1),
        'test2_full': bytes_to_hex(full_2),
    }


# ============================================================================
# Operation 4: Plaintext Wire Format
# ============================================================================

def op4_wire_format():
    """Test plaintext wire format encoding."""

    # Test 1: sig=DEADBEEF, json={"test":true}, video=010203
    version = b'\x01'
    sig_1 = bytes.fromhex('DEADBEEF')
    json_1 = b'{"test":true}'
    video_1 = bytes.fromhex('010203')

    # Build: version(1) | sig_len(4 LE) | signature | json_len(4 LE) | json | video
    wire_1 = version
    wire_1 += struct.pack('<I', len(sig_1))
    wire_1 += sig_1
    wire_1 += struct.pack('<I', len(json_1))
    wire_1 += json_1
    wire_1 += video_1

    # Test 2: sig=64 bytes 0xAA, json={"session_id":"abc","chunk_index":0}, video=00010203
    sig_2 = b'\xAA' * 64
    json_2 = b'{"session_id":"abc","chunk_index":0}'
    video_2 = bytes.fromhex('00010203')

    wire_2 = version
    wire_2 += struct.pack('<I', len(sig_2))
    wire_2 += sig_2
    wire_2 += struct.pack('<I', len(json_2))
    wire_2 += json_2
    wire_2 += video_2

    return {
        'test1': bytes_to_hex(wire_1),
        'test2': bytes_to_hex(wire_2),
    }


# ============================================================================
# Operation 5: RFC 5869 HKDF-SHA256 Test Vectors
# ============================================================================

def op5_rfc5869():
    """RFC 5869 test vectors for HKDF-SHA256."""

    # Test Case 1
    tc1_ikm = b'\x0b' * 22
    tc1_salt = bytes.fromhex('000102030405060708090a0b0c')
    tc1_info = bytes.fromhex('f0f1f2f3f4f5f6f7f8f9')
    tc1_l = 42

    hkdf_tc1 = HKDF(
        algorithm=hashes.SHA256(),
        length=tc1_l,
        salt=tc1_salt,
        info=tc1_info,
        backend=backend
    )
    tc1_okm = hkdf_tc1.derive(tc1_ikm)

    # Test Case 2
    tc2_ikm = bytes(range(0x00, 0x50))  # 0x00 to 0x4f (80 bytes)
    tc2_salt = bytes(range(0x60, 0xb0))  # 0x60 to 0xaf (80 bytes)
    tc2_info = bytes(range(0xb0, 0x100))  # 0xb0 to 0xff (80 bytes)
    tc2_l = 82

    hkdf_tc2 = HKDF(
        algorithm=hashes.SHA256(),
        length=tc2_l,
        salt=tc2_salt,
        info=tc2_info,
        backend=backend
    )
    tc2_okm = hkdf_tc2.derive(tc2_ikm)

    # Test Case 3
    tc3_ikm = b'\x0b' * 22
    tc3_salt = b''
    tc3_info = b''
    tc3_l = 42

    hkdf_tc3 = HKDF(
        algorithm=hashes.SHA256(),
        length=tc3_l,
        salt=tc3_salt,
        info=tc3_info,
        backend=backend
    )
    tc3_okm = hkdf_tc3.derive(tc3_ikm)

    return {
        'TC1_OKM': bytes_to_hex(tc1_okm),
        'TC2_OKM': bytes_to_hex(tc2_okm),
        'TC3_OKM': bytes_to_hex(tc3_okm),
    }


# ============================================================================
# Main
# ============================================================================

def main():
    """Compute and print all test vectors."""

    print("=== HKDF Chunk Key Derivation ===")
    op1 = op1_hkdf_chunk_keys()
    print(f"chunk_key_0: {op1['chunk_key_0']}")
    print(f"chunk_key_1: {op1['chunk_key_1']}")
    print()

    print("=== HKDF Recovery Derivations ===")
    op2 = op2_hkdf_recovery()
    print(f"reset_token: {op2['reset_token']}")
    print(f"blob_auth_token: {op2['blob_auth_token']}")
    print(f"tokens_differ: {op2['tokens_differ']}")
    print()

    print("=== AES-256-GCM Encryption ===")
    op3 = op3_aes_gcm()
    print(f"test1_full: {op3['test1_full']}")
    print(f"test2_full: {op3['test2_full']}")
    print()

    print("=== Plaintext Wire Format ===")
    op4 = op4_wire_format()
    print(f"test1: {op4['test1']}")
    print(f"test2: {op4['test2']}")
    print()

    print("=== RFC 5869 Test Vectors ===")
    op5 = op5_rfc5869()
    print(f"TC1_OKM: {op5['TC1_OKM']}")
    print(f"TC2_OKM: {op5['TC2_OKM']}")
    print(f"TC3_OKM: {op5['TC3_OKM']}")


if __name__ == '__main__':
    main()
