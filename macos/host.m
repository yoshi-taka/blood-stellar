// macOS adapters for held joystick buttons and non-musical arcade effects.
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>

static bool down(CGKeyCode code) {
    return CGEventSourceKeyState(kCGEventSourceStateCombinedSessionState, code);
}

uint32_t stellar_stick(void) {
    if (!NSApp.active || !NSApp.keyWindow) return 8;
    return (down(123) || down(0)) | ((down(124) || down(2)) << 1) | (down(49) << 2);
}

static NSSound *sweep(double from, double to, double seconds, double volume) {
    const unsigned rate = 22050, count = rate * seconds;
    NSMutableData *wav = [NSMutableData dataWithLength:44 + 2 * count];
    uint32_t header[] = {
        0x46464952, 36 + 2 * count, 0x45564157, 0x20746d66, 16,
        0x00010001, rate, 2 * rate, 0x00100002, 0x61746164, 2 * count
    };
    memcpy(wav.mutableBytes, header, 44);
    int16_t *pcm = (int16_t *)wav.mutableBytes + 22;
    double phase = 0;
    for (unsigned i = 0; i < count; ++i) {
        double t = (double)i / count;
        phase += (from + (to - from) * t) / rate;
        phase -= floor(phase);
        pcm[i] = (phase < .5 ? 1 : -1) * 3200 * volume * (1 - t) * fmin(1, i / 50.);
    }
    return [[NSSound alloc] initWithData:wav];
}

void stellar_fx(uint32_t cue) {
    static NSSound *sounds[8];
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        sounds[1] = sweep(90, 1600, .6, .55);
        sounds[2] = sweep(460, 210, .036, .2);
        sounds[3] = sweep(1600, 110, .21, .55);
        sounds[4] = sweep(210, 1850, .24, .65);
        sounds[5] = sweep(1250, 52, .67, .65);
        sounds[6] = sweep(160, 2250, 1.1, .65);
        sounds[7] = sweep(250, 30, 1.2, .85);
    });
    if (cue >= 8) return;
    if (!cue) { for (unsigned i = 1; i < 8; i++) [sounds[i] stop]; return; }
    [sounds[cue] stop];
    [sounds[cue] play];
}
