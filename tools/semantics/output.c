#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <dlfcn.h>

static int phase, fault, symbol, slot, injected;
uint64_t mock_variant(void) { return atoi(getenv("OUTPUT_VARIANT")); }
uint64_t out_live(uint64_t mask) { return mask && mock_variant(); }
static int alternate(uint64_t code) { return phase==4 && slot==0 && mock_variant()==code; }
static const int phases[] = {0, PHASE_MASKS};
static void check(int ok) { if (!ok) _exit(95); }
static void *image;
static const char *loaded;
static char replacement[160];
static int probing(void) { return mock_variant()>=40; }
uintptr_t out_cstr(uintptr_t original,uint64_t choice) {
    if (choice!=2) return original;
    const char *s=(const char *)original;
    int alias=mock_variant()>=50;
    if (strchr(s,'.')) return (uintptr_t)(alias ? "./alias.dylib" : "./missing.dylib");
    int len=snprintf(replacement,sizeof replacement,"%s_%s",alias?"alias":"missing",s);
    check(len>0 && (size_t)len<sizeof replacement);
    return (uintptr_t)replacement;
}
// Never load a system audio library. The normal platform paths select
// the local fixture; substituted paths go directly to the native loader.
static uint64_t open_image(const char *path,const char *normal) {
    if (!probing()) { check(!strcmp(path,normal)); return 100; }
    check(!image && (!strcmp(path,normal) || !strcmp(path,"./alias.dylib") || !strcmp(path,"./missing.dylib")));
    loaded=!strcmp(path,normal)?"./fixture.dylib":path;
    image=dlopen(loaded,RTLD_LOCAL|RTLD_NOW);
    fprintf(stderr,"%d:open:%s:%d\n",phase,path,image!=NULL);
    return image?100:0;
}
static void close_image(void) {
    if (!probing()) return;
    check(image && dlclose(image)==0);
    image=NULL;
    check(!dlopen(loaded,RTLD_NOLOAD|RTLD_NOW));
    fprintf(stderr,"%d:unloaded\n",phase);
}
void mock_finished(void) {
    check(!image);
    fprintf(stderr,"%d:finished:%d\n",phase,slot);
}
void mock_phase(uint64_t n) {
    phase=(int)n;
    fault=atoi(getenv("OUTPUT_FAULT"));
    symbol=slot=0;
}
uint8_t mock_platform(void) { return phase-4; }
uint64_t mock_open(const char *path,int flags) {
    check(flags==2);
    return open_image(path,phase==4 ? "libopenal.so.1" : "/System/Library/Frameworks/OpenAL.framework/OpenAL");
}
uint64_t mock_load(const char *path,uint64_t reserved,unsigned flags) {
    check(phase==6 && !reserved && flags==2048);
    return open_image(path,"OpenAL32.dll");
}
uint64_t mock_symbol(uint64_t lib,const char *s) {
    const char *names[]={"alcOpenDevice","alcCreateContext","alcCloseDevice","alcMakeContextCurrent",
        "alcDestroyContext","alGenBuffers","alGenSources","alBufferData","alSourcei","alGetError","alSourcePlay","alSourceStop"};
    check(lib==100 && symbol<12);
    if (probing()) {
        check(image!=NULL);
        const char *base=!strncmp(s,"alias_",6)?s+6:!strncmp(s,"missing_",8)?s+8:s;
        check(!strcmp(base,names[symbol]));
        int (*resolve)(void)=(int (*)(void))dlsym(image,s);
        int code=resolve?resolve():0;
        fprintf(stderr,"%d:lookup:%s:%d\n",phase,s,code);
        symbol++;
        return code;
    }
    check(!strcmp(names[symbol],s));
    return ++symbol;
}
uint64_t mock_proc(uint64_t lib,const char *s) { check(phase==6); return mock_symbol(lib,s); }
uint64_t mock_device(uint64_t fp,uint64_t name) { check(fp==1 && !name); return 200; }
uint64_t mock_context(uint64_t fp,uint64_t dev,uint64_t a) { check(fp==2 && dev==200 && !a); return 300; }
uint8_t mock_bind(uint64_t fp,uint64_t h) { check((fp==4 && (!h || h==300)) || (fp==3 && h==200)); return 1; }
void mock_destroy(uint64_t fp,uint64_t ctx) { check(fp==5 && (ctx==300 || ctx==301)); }
void mock_gen(uint64_t fp,int n,int *out) { check((fp==6 || fp==7) && n==1); *out=100*fp+slot; }
void mock_upload(uint64_t fp,int id,int format,const int16_t *pcm,int bytes,int rate) {
    check(fp==8 && (id&~1)==((600+slot+32*alternate(20))&~1) && format==0x1101 && pcm && bytes>0 && rate==22050);
}
void mock_attach(uint64_t fp,int id,int key,int val) { check(fp==9 && (id&~1)==((700+slot+32*alternate(21))&~1) && key==0x1009 && val==600+slot+32*alternate(20)); }
int mock_error(uint64_t fp) { check(fp==10); slot++; return 0; }
void mock_control(uint64_t fp,int id) { check((fp==11 || fp==12) && ((id>=700 && id<710) || (phase==4 && mock_variant()==21 && id==732))); }
int mock_free(uint64_t lib) { check(phase==6 && lib==100); close_image(); return 1; }
int mock_close(uint64_t lib) { check(phase!=6 && lib==100); close_image(); return 0; }

static int active(int id) { return phases[id] & (1<<phase); }
uint64_t out_begin(int id) {
    if (!active(id)) return 0;
    printf("%d:%d:begin\n",id,phase);
    if (id!=fault || injected) return 0;
    if (probing() && mock_variant()%10!=(uint64_t)phase) return 0;
    injected=1;
    return probing()?2:1;
}
void out_end(int id,uint64_t value) {
    if (!active(id)) return;
    printf("%d:%d:%llu\n",id,phase,(unsigned long long)value);
}
struct text { char *ptr; uint64_t len,cap; };
void out_text(int id,struct text *s,uint64_t change) {
    if (!active(id)) return;
    unsigned tag=s->cap>>56;
    int small=(tag&224)==128;
    uint64_t n=small ? tag&31 : s->len;
    check(n<256 && (!small || n<=23));
    if (change) {
        check(n>0);
        if (small) s->cap-=UINT64_C(1)<<56;
        else s->len--;
    }
    n=small ? (s->cap>>56)&31 : s->len;
    printf("%d:%d:s%.*s\n",id,phase,(int)n,small ? (char *)s : s->ptr);
    if (change) {
        if (small) s->cap+=UINT64_C(1)<<56;
        else s->len++;
    }
}
