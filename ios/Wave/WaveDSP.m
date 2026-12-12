#import "WaveDSP.h"
#import <MediaToolbox/MediaToolbox.h>
#import <stdatomic.h>
#include <stdbool.h>
#import "WaveFilters.h"

enum { MaxChannels=8 };
typedef struct {
    _Atomic(float) bands[WAVE_BANDS], preamp, boost, bass, lp, hp;
    _Atomic(unsigned) version;
    unsigned applied;
    double rate, gain, limiter, release, measuredPower, normalizedGain;
    _Atomic(bool) normalization;
    BOOL supported, limited;
    WaveCoefficients coeff[WAVE_STAGES];
    WaveDelay delay[MaxChannels][WAVE_STAGES];
} ProcessingState;

@implementation WaveDSP {
    @public ProcessingState state;
}
- (instancetype)init {
    if ((self=[super init])) {state.boost=1;state.version=1;}
    return self;
}
- (void)setBands:(NSArray<NSNumber *> *)bands preamp:(float)preamp boost:(float)boost {
    for(int i=0;i<WAVE_BANDS;i++)state.bands[i]=(i<bands.count)?fmaxf(-24,fminf(24,bands[i].floatValue)):0;
    state.preamp=fmaxf(-24,fminf(24,preamp));state.boost=fmaxf(1,fminf(4,boost));atomic_fetch_add(&state.version,1);
}
- (void)setBass:(float)bass lowpass:(float)lp highpass:(float)hp {
    state.bass=bass;state.lp=lp;state.hp=hp;atomic_fetch_add(&state.version,1);
}
- (void)enableNormalization:(BOOL)enabled { atomic_store(&state.normalization,enabled != NO); }
static void tapInit(MTAudioProcessingTapRef tap,void *info,void **storage){*storage=(void *)CFBridgingRetain((__bridge id)info);}
static void tapFinalize(MTAudioProcessingTapRef tap){CFRelease(MTAudioProcessingTapGetStorage(tap));}
static ProcessingState *getState(MTAudioProcessingTapRef tap){
    WaveDSP *obj=(__bridge WaveDSP *)MTAudioProcessingTapGetStorage(tap);return &obj->state;
}
static void prepare(MTAudioProcessingTapRef tap,CMItemCount frames,const AudioStreamBasicDescription *fmt){
    ProcessingState *s=getState(tap);s->rate=fmt->mSampleRate;s->limiter=1;s->applied=0;s->measuredPower=0;s->normalizedGain=1;
    s->supported=fmt->mFormatID==kAudioFormatLinearPCM && (fmt->mFormatFlags&kAudioFormatFlagIsFloat) && fmt->mBitsPerChannel==32 && fmt->mChannelsPerFrame<=MaxChannels && s->rate>0;
    s->release=exp(-1/(.080*fmax(1,s->rate)));memset(s->delay,0,sizeof(s->delay));
}
static void process(MTAudioProcessingTapRef tap,CMItemCount count,MTAudioProcessingTapFlags flags,AudioBufferList *abl,CMItemCount *frames,MTAudioProcessingTapFlags *outFlags){
    *frames=0;
    if(MTAudioProcessingTapGetSourceAudio(tap,count,abl,outFlags,NULL,frames)!=noErr || *frames<=0)return;
    ProcessingState *s=getState(tap);if(!s->supported)return;
    unsigned v=atomic_load(&s->version);
    if(v!=s->applied){
        static const double hz[]={60,170,310,600,1000,3000,6000,12000,14000,16000};
        s->gain=pow(10,s->preamp/20.)*s->boost;s->limited=s->gain>1.0001;
        for(int i=0;i<WAVE_BANDS;i++){float g=s->bands[i];s->coeff[i]=waveFilter(0,hz[i],g,s->rate);s->limited|=g>0;}
        s->coeff[10]=waveFilter(1,180,s->bass,s->rate);
        s->coeff[11]=waveFilter(2,s->lp,0,s->rate);s->coeff[12]=waveFilter(3,s->hp,0,s->rate);
        s->applied=v;
    }
    // Buffers may be interleaved or planar. Link the peak gain across channels.
    float *channel[MaxChannels];unsigned stride[MaxChannels],channels=0;
    for(unsigned b=0;b<abl->mNumberBuffers;b++){
        AudioBuffer buf=abl->mBuffers[b];unsigned n=buf.mNumberChannels;
        if(!buf.mData || channels+n>MaxChannels || buf.mDataByteSize/(sizeof(float)*(n?n:1))<(size_t)*frames)return;
        for(unsigned c=0;c<n;c++){channel[channels]=(float*)buf.mData+c;stride[channels++]=n;}
    }
    if (!channels) return;
    const BOOL normalize=atomic_load(&s->normalization);
    const double duration=(double)*frames/s->rate;
    const double initialGain=s->normalizedGain;
    double desired=1.0;
    if (normalize) {
        double power=0;
        for (CMItemCount f=0; f<*frames; ++f)
            for (unsigned c=0; c<channels; ++c) {
                double x=channel[c][f*stride[c]];
                power += x*x;
            }
        power /= (double)*frames*channels;
        // Hold the estimate during silence and keep the correction within ±6 dB.
        if (power > 0.0001) {
            double weight=1-exp(-duration/2.5);
            s->measuredPower=s->measuredPower>0 ? s->measuredPower+(power-s->measuredPower)*weight : power;
        }
        if (s->measuredPower>0) desired=fmax(0.5,fmin(2.0,0.16/sqrt(s->measuredPower)));
    }
    const double rate=desired<initialGain ? 0.20 : 2.0;
    s->normalizedGain=initialGain+(desired-initialGain)*(1-exp(-duration/rate));
    if (!normalize && fabs(s->normalizedGain-1.0)<0.001) s->normalizedGain=1;
    const double gainStep=(s->normalizedGain-initialGain)/(double)*frames;
    for(CMItemCount f=0;f<*frames;f++){
        double samples[MaxChannels],peak=0;
        for(unsigned c=0;c<channels;c++){
            double x=channel[c][f*stride[c]]*s->gain*(initialGain+gainStep*(f+1));
            for(int j=0;j<WAVE_STAGES;j++)x=waveFilterSample(x,s->coeff[j],&s->delay[c][j]);
            samples[c]=x;peak=fmax(peak,fabs(x));
        }
        double gain=(s->limited||normalize||initialGain>1.0)?waveLimit(peak,s->release,&s->limiter):1;
        for(unsigned c=0;c<channels;c++)channel[c][f*stride[c]]=(float)(samples[c]*gain);
    }
}
- (BOOL)attachTo:(AVPlayerItem *)item track:(AVAssetTrack *)track {
    MTAudioProcessingTapCallbacks cb={kMTAudioProcessingTapCallbacksVersion_0,(__bridge void*)self,tapInit,tapFinalize,prepare,NULL,process};
    MTAudioProcessingTapRef tap=NULL;
    if(MTAudioProcessingTapCreate(kCFAllocatorDefault,&cb,kMTAudioProcessingTapCreationFlag_PostEffects,&tap)!=noErr)return NO;
    AVMutableAudioMixInputParameters *params=[AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
    params.audioTapProcessor=tap;CFRelease(tap);
    AVMutableAudioMix *mix=[AVMutableAudioMix audioMix];mix.inputParameters=@[params];item.audioMix=mix;return YES;
}
@end
