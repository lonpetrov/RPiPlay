/* Host-side test: compile against FFmpeg/openssl, no TV or real song needed. */
#include <assert.h>
#include <stdio.h>
#include "../music_webos.c"

int webos_launch_music(const char *token) { (void)token; return 1; }

int main(void) {
    music_stream_t *stream = calloc(1, sizeof(*stream));
    assert(stream);
    strcpy(stream->token, "test");
    active_stream = stream;
    unsigned char response[WEBOS_MUSIC_RESPONSE_SIZE];
    /* Simulate RTP wrapping near 2^32, a gap and a pause. */
    uint32_t start = UINT32_MAX - 10;
    webos_alac_progress(stream, start, start + 5, start + 44100 * 30U);
    stream->count = 4;
    stream->pcm_rtp[0] = start + 5;
    stream->pcm_rtp[1] = start + 6;
    stream->pcm_rtp[2] = start + 100;
    stream->pcm_rtp[3] = start + 101;
    stream->pcm[0][0] = 42;
    stream->pcm[0][1] = -42;
    assert(webos_music_read("test", response) == WEBOS_MUSIC_HEADER_SIZE + 8);
    assert(AV_RL32(response + 4) == 5);
    assert(AV_RL32(response + 8) == 44100 * 30U);
    assert((int16_t)AV_RL16(response + WEBOS_MUSIC_HEADER_SIZE) == 42);
    assert((int16_t)AV_RL16(response + WEBOS_MUSIC_HEADER_SIZE + 2) == -42);
    assert(webos_music_read("test", response) == WEBOS_MUSIC_HEADER_SIZE + 8);
    assert(AV_RL32(response + 4) == 100);
    assert(webos_music_read("test", response) == WEBOS_MUSIC_HEADER_SIZE);
    assert(AV_RL32(response + 4) == UINT32_MAX);
    assert(webos_music_read("wrong", response) == -1);
    webos_alac_progress(stream, 10, 20, 15); // inconsistent progress
    stream->count = 1;
    assert(webos_music_read("test", response) == WEBOS_MUSIC_HEADER_SIZE + 4);
    assert(AV_RL32(response + 4) == UINT32_MAX);
    assert(AV_RL32(response + 8) == 0);
    active_stream = NULL;
    free(stream);
    puts("Lyrics clock: RTP rollover, discontinuity, PCM and unknown-position checks passed");
    return 0;
}
