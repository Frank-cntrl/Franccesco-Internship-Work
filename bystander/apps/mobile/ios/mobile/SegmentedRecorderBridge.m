#import "SegmentedRecorderBridge.h"
#import "mobile-Swift.h"

@interface SegmentedRecorderBridge () <SegmentedRecorderBridgeProtocol>
@property(nonatomic, assign) BOOL hasListeners;
@end

@implementation SegmentedRecorderBridge

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup { return NO; }

- (NSArray<NSString *> *)supportedEvents {
  return @[@"SegmentReady"];
}

- (instancetype)init {
  self = [super init];
  if (self) {
    [SegmentedRecorder shared].bridgeDelegate = self;
  }
  return self;
}

- (void)startObserving { self.hasListeners = YES; }
- (void)stopObserving { self.hasListeners = NO; }

RCT_EXPORT_METHOD(configure:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[SegmentedRecorder shared] configureWithCompletion:^(NSError * _Nullable error) {
    if (error) {
      reject(@"SR_CONFIG_FAILED", error.localizedDescription, error);
      return;
    }
    resolve((id)kCFNull);
  }];
}

RCT_EXPORT_METHOD(teardown:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[SegmentedRecorder shared] teardownWithCompletion:^{
    resolve((id)kCFNull);
  }];
}

RCT_EXPORT_METHOD(startRecording:(double)segmentInterval
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[SegmentedRecorder shared] startRecordingWithSegmentInterval:segmentInterval
                                                     completion:^(NSError * _Nullable error,
                                                                  NSString * _Nullable recordingId) {
    if (error) {
      reject(@"SR_START_FAILED", error.localizedDescription, error);
      return;
    }
    resolve(@{ @"recordingId": recordingId ?: @"" });
  }];
}

RCT_EXPORT_METHOD(stopRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[SegmentedRecorder shared] stopRecordingWithCompletion:^(NSError * _Nullable error) {
    if (error) {
      reject(@"SR_STOP_FAILED", error.localizedDescription, error);
      return;
    }
    resolve((id)kCFNull);
  }];
}

#pragma mark - SegmentedRecorderBridgeProtocol

- (void)onSegmentReadyWithRecordingId:(NSString *)recordingId
                          segmentType:(NSString *)segmentType
                                index:(NSInteger)index
                                 path:(NSString *)path
                                bytes:(NSInteger)bytes {
  if (!self.hasListeners) return;
  [self sendEventWithName:@"SegmentReady" body:@{
    @"recordingId": recordingId ?: @"",
    @"segmentType": segmentType ?: @"",
    @"index": @(index),
    @"path": path ?: @"",
    @"bytes": @(bytes),
  }];
}

@end
