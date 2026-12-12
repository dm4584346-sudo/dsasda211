#ifndef WAVE_FILTERS_H
#define WAVE_FILTERS_H
#include <math.h>
#include <string.h>
#define WAVE_BANDS 10
#define WAVE_STAGES 13
typedef struct { double b0,b1,b2,a1,a2; } WaveCoefficients;
typedef struct { double z1,z2; } WaveDelay;
static inline WaveCoefficients waveFilter(int kind,double hz,double gain,double rate) {
    WaveCoefficients identity={1,0,0,0,0};
    if (rate<=0 || (kind<2 && fabs(gain)<0.0001) || (kind>=2 && hz<=0)) return identity;
    const double w=6.283185307179586*fmin(hz,rate*.47)/rate,c=cos(w),s=sin(w);
    const double A=pow(10,gain/40),alpha=s*.7071067811865476;
    double b0,b1,b2,a0,a1,a2;
    if(kind==0){b0=1+alpha*A;b1=-2*c;b2=1-alpha*A;a0=1+alpha/A;a1=-2*c;a2=1-alpha/A;}
    else if(kind==1){double u=A+1,v=A-1,t=2*sqrt(A)*alpha;b0=A*(u-v*c+t);b1=2*A*(v-u*c);b2=A*(u-v*c-t);a0=u+v*c+t;a1=-2*(v+u*c);a2=u+v*c-t;}
    else {double sign=kind==2?1:-1;b0=(1-sign*c)/2;b1=2*sign*b0;b2=b0;a0=1+alpha;a1=-2*c;a2=1-alpha;}
    return (WaveCoefficients){b0/a0,b1/a0,b2/a0,a1/a0,a2/a0};
}
static inline double waveFilterSample(double x,WaveCoefficients c,WaveDelay *d) {
    double y=c.b0*x+d->z1;d->z1=c.b1*x-c.a1*y+d->z2;d->z2=c.b2*x-c.a2*y;
    return y;
}
static inline double waveLimit(double peak,double release,double *gain) {
    double target=peak>0.98?0.98/peak:1;
    *gain=fmin(target,1-((1-*gain)*release));return *gain;
}
#endif
