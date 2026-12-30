// Linked only into the disposable macOS benchmark executable.
#import <QuartzCore/CAMetalLayer.h>
#import <AppKit/AppKit.h>
#import <Metal/Metal.h>
#import <objc/runtime.h>
#include <stdio.h>
#include <stdlib.h>

static id<CAMetalDrawable> (*original)(id,SEL);
static id<CAMetalDrawable> observe(id layer, SEL selector) {
    double entered = CACurrentMediaTime();
    id<CAMetalDrawable> d = original(layer,selector);
    double requested = CACurrentMediaTime();
    fprintf(stderr,"drawable %.9f %.9f %d %d\n",entered,requested,
        (int)[NSThread isMainThread],d != nil);
    [d addPresentedHandler:^(id<MTLDrawable> shown) {
        fprintf(stderr,"present %.9f %.9f\n",requested,shown.presentedTime);
    }];
    return d;
}
void stellar_mark(uint64_t code, uint64_t row) {
    if (!original) {
        Method m = class_getInstanceMethod([CAMetalLayer class],@selector(nextDrawable));
        original = (void *)method_setImplementation(m,(IMP)observe);
        if (getenv("STELLAR_CORNER")) {
            [[NSNotificationCenter defaultCenter]
                addObserverForName:NSWindowDidBecomeKeyNotification
                object:nil queue:nil usingBlock:^(NSNotification *event) {
                    NSWindow *w = event.object;
                    NSRect area = w.screen.visibleFrame;
                    [w setFrameOrigin:NSMakePoint(NSMaxX(area)-NSWidth(w.frame), NSMinY(area))];
                    w.ignoresMouseEvents = YES;
                    w.level = NSFloatingWindowLevel;
                }];
        }
        [[NSNotificationCenter defaultCenter]
            addObserverForName:NSWindowDidChangeOcclusionStateNotification
            object:nil queue:nil usingBlock:^(NSNotification *event) {
                NSWindow *window = event.object;
                fprintf(stderr,"visible %.9f %d\n", CACurrentMediaTime(),
                    !!(window.occlusionState & NSWindowOcclusionStateVisible));
            }];
    }
    fprintf(stderr,"mark %.9f %llu %llu\n",CACurrentMediaTime(),code,row);
    static BOOL stalled = NO;
    if (code == 68 && !stalled && getenv("STELLAR_STALL")) {
        stalled = YES;
        [NSThread sleepForTimeInterval:0.21666];
        fprintf(stderr,"mark %.9f 69 0\n",CACurrentMediaTime());
    }
}
