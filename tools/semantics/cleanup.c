#include <stdint.h>
#ifdef NDEBUG
#error "cleanup audit requires active assertions"
#endif
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

extern void audit_job(void *, uint64_t);
extern void audit_fill(void *, uint64_t);

int audit_input(void *jobs, void *results) {
    const char *mode = getenv("SCENARIO");
    if (!strcmp(mode, "sendFailure")) return 0;
    if (!strcmp(mode, "full")) audit_fill(results, 0);
    if (!strcmp(mode, "key")) audit_job(jobs, 7); // Quit
    if (!strcmp(mode, "state")) audit_job(jobs, 0); // Left
    if (!strcmp(mode, "full") || !strcmp(mode, "io") || !strcmp(mode, "eof"))
        audit_job(jobs, 6); // New
    return 1;
}

int audit_stop(int id) { return id == atoi(getenv("FAULT")); }
uint64_t audit_mask(int id) { return audit_stop(id); }
uint64_t audit_live(uint64_t mask) { return mask && atoi(getenv("KEEP_POLICY")); }

// One small pipe write per event, including when the pool worker runs
// concurrently with the desktop. Do not use the game's logging path.
void audit_done(int id, uint64_t before, uint64_t after) {
    char buf[96];
    int n = snprintf(buf, sizeof buf, "audit:%d:%llu:%llu\n", id,
                     (unsigned long long)before, (unsigned long long)after);
    if (write(2, buf, n) != n) _exit(89);
}

void audit_exchange(int id, const uint64_t *original, const uint64_t *sent,
                    const uint64_t *prior, const uint64_t *result,
                    const uint64_t *live, const uint64_t *restored) {
    assert(sent[0] <= 1 && original[0] <= 1);
    assert(!memcmp(prior, result, 16));
    assert(!memcmp(live, sent[0] ? sent+1 : prior, 16));
    assert(!memcmp(restored, original[0] ? original+1 : prior, 16));
    if (audit_stop(id) && sent[0]) assert(!sent[1] && !sent[2]);
    audit_done(id, 0, sent[0]);
}

void audit_scope(int id, uint64_t initial, uint64_t unit, uint64_t policy,
                 uint64_t cancelled) {
    assert(initial == 0 && unit == 0 && policy <= 1);
    assert(cancelled == 1-policy);
    audit_done(id, 0, policy);
}
