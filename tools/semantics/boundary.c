#include "service.c"

uint64_t boundary_live(uint64_t mask) {
    return mask && !strcmp(getenv("MODE"),"disabled");
}

// Blood Option<str> reserves capacity -1 for None. Emit exact bytes
// in hex so embedded newlines cannot contribute extra records.
void boundary_string(int id, struct text *s, uint64_t other, int result) {
    if (s->capacity == UINT64_MAX) {
        service_done(id,0,0,NULL);
        return;
    }
    // arm64 little-endian Blood 0.0.26 small string layout.
    unsigned tag=s->capacity>>56;
    int small=(tag & 0xe0)==0x80;
    uint64_t change=result && service_mask(id);
    if (change) {
        if (small) s->capacity-=UINT64_C(1)<<56;
        else s->len--;
        tag=s->capacity>>56;
    }
    uint64_t len=small ? tag & 31 : s->len;
    if (len > (small ? 23u : 65536u)) _exit(96);
    const char *data=small ? (const char *)s : s->data;
    fprintf(stderr,"service:%d:1:%llu:",id,(unsigned long long)other);
    for (uint64_t i=0; i<len; i++)
        fprintf(stderr,"%02x",(unsigned char)data[i]);
    fputc('\n',stderr);
    if (fflush(stderr)) _exit(97);
    if (change) {
        if (small) s->capacity+=UINT64_C(1)<<56;
        else s->len++;
    }
}
