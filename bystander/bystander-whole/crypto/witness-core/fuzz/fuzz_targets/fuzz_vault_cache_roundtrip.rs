//! Fuzz target: vault initialization from cache with arbitrary blobs.
//!
//! Feeds random bytes as cache_blob and cache_key to initialize_from_cache.
//! Also tests initialize_from_recovery with arbitrary recovery codes and blobs.
//! Neither function should ever panic — only return clean Err variants.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::vault::CryptoVault;

fuzz_target!(|data: &[u8]| {
    if data.len() < 32 {
        return;
    }

    // Split: first 32 bytes = cache key, rest = cache blob
    let cache_key = data[..32].to_vec();
    let cache_blob = data[32..].to_vec();

    // initialize_from_cache with arbitrary inputs — must never panic
    let vault = CryptoVault::new();
    let _ = vault.initialize_from_cache(cache_blob.clone(), cache_key);

    // Also test load_video_key with arbitrary wrapped key data
    // (only meaningful if vault initialized, but should not panic either way)
    let vault2 = CryptoVault::new();
    let _ = vault2.load_video_key(data.to_vec());

    // Test initialize_from_recovery with fuzz data as recovery code and blob
    let vault3 = CryptoVault::new();
    let code = String::from_utf8_lossy(data);
    let _ = vault3.initialize_from_recovery(cache_blob, &code);
});
