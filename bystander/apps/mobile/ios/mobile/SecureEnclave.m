#import "SecureEnclave.h"
#import <Security/Security.h>

static NSString *const kApplicationTag = @"video.bystander.witness.deviceKey";
static NSString *const kKeyId = @"video.bystander.witness.deviceKey";
static NSString *const kBackend = @"secure-enclave";

@implementation SecureEnclave

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup { return NO; }

#pragma mark - Helpers

static NSData *kApplicationTagData(void) {
  return [kApplicationTag dataUsingEncoding:NSUTF8StringEncoding];
}

static NSDictionary *baseQuery(void) {
  return @{
    (id)kSecClass:              (id)kSecClassKey,
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrApplicationTag: kApplicationTagData(),
  };
}

static NSString *hexFromData(NSData *data) {
  NSMutableString *hex = [NSMutableString stringWithCapacity:data.length * 2];
  const unsigned char *bytes = data.bytes;
  for (NSUInteger i = 0; i < data.length; i++) {
    [hex appendFormat:@"%02x", bytes[i]];
  }
  return hex;
}

static NSDictionary *publicKeyDictFromPrivateKey(SecKeyRef privateKey, NSError **outError) {
  SecKeyRef pub = SecKeyCopyPublicKey(privateKey);
  if (!pub) {
    if (outError) {
      *outError = [NSError errorWithDomain:@"SecureEnclave" code:-1
                                  userInfo:@{NSLocalizedDescriptionKey: @"SecKeyCopyPublicKey returned NULL"}];
    }
    return nil;
  }
  CFErrorRef cfErr = NULL;
  CFDataRef rep = SecKeyCopyExternalRepresentation(pub, &cfErr);
  CFRelease(pub);
  if (!rep) {
    if (outError && cfErr) {
      *outError = (__bridge_transfer NSError *)cfErr;
    } else if (outError) {
      *outError = [NSError errorWithDomain:@"SecureEnclave" code:-2
                                  userInfo:@{NSLocalizedDescriptionKey: @"SecKeyCopyExternalRepresentation returned NULL"}];
    }
    return nil;
  }
  NSString *hex = hexFromData((__bridge NSData *)rep);
  CFRelease(rep);
  return @{ @"backend": kBackend, @"keyId": kKeyId, @"publicKey": hex };
}

static SecKeyRef copyExistingPrivateKey(OSStatus *outStatus) {
  NSMutableDictionary *q = [baseQuery() mutableCopy];
  q[(id)kSecReturnRef] = @YES;
  SecKeyRef ref = NULL;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)q, (CFTypeRef *)&ref);
  if (outStatus) *outStatus = status;
  return (status == errSecSuccess) ? ref : NULL;
}

#pragma mark - Exports

RCT_EXPORT_METHOD(generateKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus lookupStatus = errSecSuccess;
  SecKeyRef existing = copyExistingPrivateKey(&lookupStatus);
  if (existing) {
    NSError *err = nil;
    NSDictionary *dict = publicKeyDictFromPrivateKey(existing, &err);
    CFRelease(existing);
    if (dict) { resolve(dict); return; }
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"Failed to extract existing public key: %@", err.localizedDescription],
           err);
    return;
  }
  if (lookupStatus != errSecItemNotFound) {
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"SecItemCopyMatching failed (OSStatus=%d)", (int)lookupStatus],
           nil);
    return;
  }

  CFErrorRef acErr = NULL;
  SecAccessControlRef access = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      kSecAccessControlPrivateKeyUsage,
      &acErr);
  if (!access) {
    NSError *err = (__bridge_transfer NSError *)acErr;
    reject(@"SE_GENERATION_FAILED",
           [NSString stringWithFormat:@"SecAccessControlCreateWithFlags failed: %@", err.localizedDescription],
           err);
    return;
  }

  NSDictionary *attrs = @{
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrKeySizeInBits:  @256,
    (id)kSecAttrTokenID:        (id)kSecAttrTokenIDSecureEnclave,
    (id)kSecPrivateKeyAttrs: @{
      (id)kSecAttrIsPermanent:    @YES,
      (id)kSecAttrApplicationTag: kApplicationTagData(),
      (id)kSecAttrAccessControl:  (__bridge id)access,
    },
  };

  CFErrorRef genErr = NULL;
  SecKeyRef privateKey = SecKeyCreateRandomKey((__bridge CFDictionaryRef)attrs, &genErr);
  CFRelease(access);
  if (!privateKey) {
    NSError *err = (__bridge_transfer NSError *)genErr;
    NSString *msg = err.localizedDescription ?: @"SecKeyCreateRandomKey returned NULL";
    reject(@"SE_UNAVAILABLE",
           [NSString stringWithFormat:@"Secure Enclave key generation failed: %@", msg],
           err);
    return;
  }

  NSError *pubErr = nil;
  NSDictionary *dict = publicKeyDictFromPrivateKey(privateKey, &pubErr);
  CFRelease(privateKey);
  if (!dict) {
    reject(@"SE_GENERATION_FAILED",
           [NSString stringWithFormat:@"Public-key extraction failed: %@", pubErr.localizedDescription],
           pubErr);
    return;
  }
  resolve(dict);
}

RCT_EXPORT_METHOD(getKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status = errSecSuccess;
  SecKeyRef existing = copyExistingPrivateKey(&status);
  if (!existing) {
    if (status == errSecItemNotFound) { resolve((id)kCFNull); return; }
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"SecItemCopyMatching failed (OSStatus=%d)", (int)status],
           nil);
    return;
  }
  NSError *err = nil;
  NSDictionary *dict = publicKeyDictFromPrivateKey(existing, &err);
  CFRelease(existing);
  if (!dict) {
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"Public-key extraction failed: %@", err.localizedDescription],
           err);
    return;
  }
  resolve(dict);
}

RCT_EXPORT_METHOD(deleteKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status = SecItemDelete((__bridge CFDictionaryRef)baseQuery());
  if (status == errSecSuccess || status == errSecItemNotFound) {
    resolve((id)kCFNull);
    return;
  }
  reject(@"SE_DELETE_FAILED",
         [NSString stringWithFormat:@"SecItemDelete failed (OSStatus=%d)", (int)status],
         nil);
}

@end
