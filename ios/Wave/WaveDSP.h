#import <AVFoundation/AVFoundation.h>
NS_ASSUME_NONNULL_BEGIN
@interface WaveDSP : NSObject
- (void)setBands:(NSArray<NSNumber *> *)bands preamp:(float)preamp boost:(float)boost NS_SWIFT_NAME(update(_:preamp:boost:));
- (void)setBass:(float)bass lowpass:(float)lowpass highpass:(float)highpass NS_SWIFT_NAME(transition(_:lowpass:highpass:));
@property (nonatomic, readonly) float visualLevel;
@property (nonatomic, readonly) float silentSeconds;
- (void)enableNormalization:(BOOL)enabled;
- (BOOL)attachTo:(AVPlayerItem *)item track:(AVAssetTrack *)track NS_SWIFT_NAME(attach(_:track:));
@end
NS_ASSUME_NONNULL_END
