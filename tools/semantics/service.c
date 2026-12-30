#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

struct text { const char *data; uint64_t len, capacity; };

uint64_t service_live(uint64_t mask) {
    const char *enabled=getenv("SERVICE_LIVE");
    return mask && enabled && !strcmp(enabled,"1");
}

// Inspect the destination before the game's normal TempDir cleanup.
void service_copy(const struct text *src, const struct text *dst) {
    if (src->len >= 512 || dst->len >= 512) _exit(90);
    char a[512]={0}, b[512]={0};
    memcpy(a, src->data, src->len);
    memcpy(b, dst->data, dst->len);
    const char *left=strrchr(a,'/'), *right=strrchr(b,'/');
    if (!left || !right || !strcmp(a,b) || strcmp(left,right)) _exit(91);
    FILE *x=fopen(a,"rb"), *y=fopen(b,"rb");
    if (!x || !y) _exit(92);
    int c;
    do {
        c=fgetc(x);
        if (c!=fgetc(y)) _exit(93);
    } while (c!=EOF);
    if (ferror(x) || ferror(y)) _exit(94);
    fclose(x);
    fclose(y);
}

uint64_t service_mask(int id) {
    static _Thread_local int injected;
    if (injected || id != atoi(getenv("SERVICE_FAULT"))) return 0;
    injected=1;
    return 1;
}
// Consume the native clock result across the object boundary even though
// the test uses deterministic times for the scheduling arithmetic.
uint64_t service_clock(uint64_t actual, uint64_t supplied) {
    static uint64_t last;
    if (!actual || actual < last) _exit(95);
    last = actual;
    return supplied;
}
void service_done(int id, uint64_t value, uint64_t other, const struct text *s) {
    char line[512];
    if (s && s->len > 360) _exit(88);
    int n = snprintf(line, sizeof line, "service:%d:%llu:%llu:%.*s\n", id,
                     (unsigned long long)value, (unsigned long long)other,
                     s ? (int)s->len : 0, s ? s->data : "");
    if (n < 0 || n >= (int)sizeof line || write(2, line, n) != n) _exit(89);
}
