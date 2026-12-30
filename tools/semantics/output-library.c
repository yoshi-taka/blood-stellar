// Only dlsym on this private test image calls these zero-argument stubs.
// The returned IDs are consumed by the headless AudioHost implementation.
#define ENTRY(name, id) int name(void) { return id; } int alias_##name(void) { return id; }
ENTRY(alcOpenDevice,1)
ENTRY(alcCreateContext,2)
ENTRY(alcCloseDevice,3)
ENTRY(alcMakeContextCurrent,4)
ENTRY(alcDestroyContext,5)
ENTRY(alGenBuffers,6)
ENTRY(alGenSources,7)
ENTRY(alBufferData,8)
ENTRY(alSourcei,9)
ENTRY(alGetError,10)
ENTRY(alSourcePlay,11)
ENTRY(alSourceStop,12)
