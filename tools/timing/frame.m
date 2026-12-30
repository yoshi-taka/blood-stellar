// Test process only. Read the app's own presented drawable, never the desktop.
#import <QuartzCore/CAMetalLayer.h>
#import <Metal/Metal.h>
#import <objc/runtime.h>
#include <stdio.h>
#include <stdlib.h>

static id<CAMetalDrawable> (*next)(id,SEL);
static id<CAMetalDrawable> capture(CAMetalLayer *layer, SEL sel) {
    layer.framebufferOnly = NO;
    id<CAMetalDrawable> d = next(layer,sel);
    static int frames;
    if (d && ++frames == 8) {
        id<MTLTexture> t = d.texture;
        [d addPresentedHandler:^(id<MTLDrawable> shown) {
            NSUInteger stride = t.width * 4;
            if (t.pixelFormat != MTLPixelFormatBGRA8Unorm &&
                t.pixelFormat != MTLPixelFormatBGRA8Unorm_sRGB) exit(3);
            id<MTLBuffer> b = [t.device newBufferWithLength:stride*t.height options:MTLResourceStorageModeShared];
            id<MTLCommandBuffer> cmd = [[t.device newCommandQueue] commandBuffer];
            id<MTLBlitCommandEncoder> blit = [cmd blitCommandEncoder];
            [blit copyFromTexture:t sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0,0,0)
                sourceSize:MTLSizeMake(t.width,t.height,1) toBuffer:b destinationOffset:0
                destinationBytesPerRow:stride destinationBytesPerImage:stride*t.height];
            [blit endEncoding];
            [cmd commit];
            [cmd waitUntilCompleted];
            if (cmd.status != MTLCommandBufferStatusCompleted) exit(4);
            FILE *out = fopen("frame.bgra","wb");
            if (!out || fwrite(b.contents,stride,t.height,out) != t.height) exit(5);
            fclose(out);
            fprintf(stderr,"Captured %lu x %lu\n",t.width,t.height);
            _Exit(0);
        }];
    }
    return d;
}
void stellar_capture(void) {
    Method m = class_getInstanceMethod([CAMetalLayer class],@selector(nextDrawable));
    next = (void *)method_setImplementation(m,(IMP)capture);
}
