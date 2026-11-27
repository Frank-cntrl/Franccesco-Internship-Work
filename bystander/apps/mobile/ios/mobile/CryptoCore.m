#import "CryptoCore.h"
#import "mobile-Swift.h"

@implementation CryptoCore

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_METHOD(encryptFile:(NSString *)plaintextPath
                  ciphertextPath:(NSString *)ciphertextPath
                  recipients:(NSArray<NSDictionary *> *)recipients
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] encryptFileWithPlaintextPath:plaintextPath
                                         ciphertextPath:ciphertextPath
                                             recipients:recipients
                                               resolver:resolve
                                               rejecter:reject];
}

RCT_EXPORT_METHOD(decryptFile:(NSString *)ciphertextPath
                  plaintextPath:(NSString *)plaintextPath
                  metadataJson:(NSString *)metadataJson
                  recipientLabel:(NSString *)recipientLabel
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] decryptFileWithCiphertextPath:ciphertextPath
                                           plaintextPath:plaintextPath
                                            metadataJson:metadataJson
                                          recipientLabel:recipientLabel
                                                resolver:resolve
                                                rejecter:reject];
}

RCT_EXPORT_METHOD(selfRoundTrip:(NSUInteger)plaintextSizeBytes
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] selfRoundTripWithPlaintextSizeBytes:plaintextSizeBytes
                                                      resolver:resolve
                                                      rejecter:reject];
}

RCT_EXPORT_METHOD(uploadFile:(NSString *)filePath
                  url:(NSString *)url
                  contentType:(NSString *)contentType
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] uploadFileWithFilePath:filePath
                                              url:url
                                      contentType:contentType
                                         resolver:resolve
                                         rejecter:reject];
}

RCT_EXPORT_METHOD(downloadFile:(NSString *)url
                  destPath:(NSString *)destPath
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] downloadFileWithUrl:url
                                      destPath:destPath
                                      resolver:resolve
                                      rejecter:reject];
}

RCT_EXPORT_METHOD(writeRandomFile:(NSString *)path
                  bytes:(NSUInteger)bytes
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] writeRandomFileWithPath:path
                                             bytes:bytes
                                          resolver:resolve
                                          rejecter:reject];
}

RCT_EXPORT_METHOD(sha256File:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] sha256FileWithPath:path
                                     resolver:resolve
                                     rejecter:reject];
}

RCT_EXPORT_METHOD(deleteFile:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] deleteFileWithPath:path
                                     resolver:resolve
                                     rejecter:reject];
}

RCT_EXPORT_METHOD(tempPath:(NSString *)suffix
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] tempPathWithSuffix:suffix
                                     resolver:resolve
                                     rejecter:reject];
}

RCT_EXPORT_METHOD(writeTextFile:(NSString *)path
                  contents:(NSString *)contents
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] writeTextFileWithPath:path
                                        contents:contents
                                        resolver:resolve
                                        rejecter:reject];
}

RCT_EXPORT_METHOD(readTextFile:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] readTextFileWithPath:path
                                       resolver:resolve
                                       rejecter:reject];
}

RCT_EXPORT_METHOD(concatFiles:(NSArray<NSString *> *)paths
                  destPath:(NSString *)destPath
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] concatFilesWithPaths:paths
                                       destPath:destPath
                                       resolver:resolve
                                       rejecter:reject];
}

RCT_EXPORT_METHOD(unwrapKeyWithRawPriv:(NSString *)privHex
                  peerPubHex:(NSString *)peerPubHex
                  wrapNonceB64:(NSString *)wrapNonceB64
                  wrappedKeyB64:(NSString *)wrappedKeyB64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] unwrapKeyWithRawPrivWithPrivHex:privHex
                                                peerPubHex:peerPubHex
                                              wrapNonceB64:wrapNonceB64
                                             wrappedKeyB64:wrappedKeyB64
                                                  resolver:resolve
                                                  rejecter:reject];
}

RCT_EXPORT_METHOD(saveMnemonicToKeychain:(NSString *)mnemonic
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] saveMnemonicToKeychainWithMnemonic:mnemonic
                                                     resolver:resolve
                                                     rejecter:reject];
}

RCT_EXPORT_METHOD(decryptFileWithKey:(NSString *)ciphertextPath
                  plaintextPath:(NSString *)plaintextPath
                  keyB64:(NSString *)keyB64
                  chunkSize:(nonnull NSNumber *)chunkSize
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] decryptFileWithKeyWithCiphertextPath:ciphertextPath
                                                  plaintextPath:plaintextPath
                                                         keyB64:keyB64
                                                      chunkSize:chunkSize
                                                       resolver:resolve
                                                       rejecter:reject];
}

RCT_EXPORT_METHOD(generateContentKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] generateContentKeyWithResolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(encryptSegmentWithKey:(NSString *)plaintextPath
                  ciphertextPath:(NSString *)ciphertextPath
                  keyB64:(NSString *)keyB64
                  segmentIndex:(nonnull NSNumber *)segmentIndex
                  isInit:(BOOL)isInit
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] encryptSegmentWithKeyWithPlaintextPath:plaintextPath
                                                   ciphertextPath:ciphertextPath
                                                           keyB64:keyB64
                                                     segmentIndex:segmentIndex
                                                           isInit:isInit
                                                         resolver:resolve
                                                         rejecter:reject];
}

RCT_EXPORT_METHOD(decryptSegmentWithKey:(NSString *)ciphertextPath
                  plaintextPath:(NSString *)plaintextPath
                  keyB64:(NSString *)keyB64
                  segmentIndex:(nonnull NSNumber *)segmentIndex
                  isInit:(BOOL)isInit
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] decryptSegmentWithKeyWithCiphertextPath:ciphertextPath
                                                     plaintextPath:plaintextPath
                                                            keyB64:keyB64
                                                      segmentIndex:segmentIndex
                                                            isInit:isInit
                                                          resolver:resolve
                                                          rejecter:reject];
}

@end
