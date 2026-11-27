#import "SegmentedRecorderViewManager.h"
#import "mobile-Swift.h"

@implementation SegmentedRecorderViewManager

RCT_EXPORT_MODULE(SegmentedRecorderView)

- (UIView *)view {
  return [[SegmentedRecorderPreviewView alloc] initWithFrame:CGRectZero];
}

+ (BOOL)requiresMainQueueSetup { return YES; }

@end
