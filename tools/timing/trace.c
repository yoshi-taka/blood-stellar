/* Atari800 5.2.0 headless frontend. The CPU hook observes Altirra BASIC
 * statement dispatch; it never writes emulated memory or registers. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "atari.h"
#include "antic.h"
#include "pokey.h"
#include "libatari800/libatari800.h"

static const UBYTE *ram;
static int title_frame = -1;
static int instructions;
static int playing;
static int in_wave_tune;

static int word(int address)
{
	return ram[address] + 256 * ram[address + 1];
}

/* These game scalars are nonnegative integers in Atari's six-byte BCD
 * format. Read just these scalars, for trace labels and joystick input. */
static int integer_variable(int index)
{
	const UBYTE *value = ram + word(0x86) + 8 * index + 2;
	if (!value[0] || value[0] < 0x40 || value[0] > 0x42)
		return 0;
	int integer = 0;
	for (int i = 1; i <= value[0] - 0x40 + 1; ++i)
		integer = 100 * integer + 10 * (value[i] >> 4) + (value[i] & 15);
	return integer;
}

void stellar_trace(void)
{
	if (!ram)
		return;
	int address = word(0x8a); /* Altirra BASIC stmcur */
	if (address < word(0x88) || address >= word(0x8c))
		return;
	int line = word(address);
	int offset = ram[0x92]; /* Altirra BASIC exLineOffset */
	if (line >= 32768)
		return;

	if (line == 2005 && title_frame == -1)
		title_frame = Atari800_nframes;
	if (line == 700)
		instructions = 1;
	if (line == 2008 || line == 2010)
		instructions = 0;
	if (line == 100)
		playing = 1;
	if (line == 600 || line == 800)
		playing = 0;

	/* Record the total tune duration, without logging individual notes. */
	if (line == 900 && in_wave_tune)
		return;
	if (line == 900)
		in_wave_tune = 1;
	if (line == 910)
		in_wave_tune = 0;

	int y = integer_variable(4);
	int x = line >= 450 ? integer_variable(3) : integer_variable(2);
	int cell = word(0x58) + 40*y + x;
	if (line < 400 || line > 510 || y > 22 || x > 39 || cell < 1 || cell > 65494)
		cell = 1;
	printf("%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d\n",
	       Atari800_nframes, ANTIC_ypos, ANTIC_XPOS, line, offset,
	       ram[address + offset - 1], integer_variable(2),
	       integer_variable(3), integer_variable(4), integer_variable(6),
	       integer_variable(9), integer_variable(16),
	       ram[cell-1],ram[cell],ram[cell+1],ram[cell+40],
	       ram[709],ram[710],ram[712],POKEY_AUDF[0],POKEY_AUDC[0],POKEY_AUDF[1],POKEY_AUDC[1]);
}

int main(int argc, char **argv)
{
	if (argc != 5) {
		fprintf(stderr, "usage: %s START|INSTRUCTIONS|TIMEOUT IDLE|LEFT|RIGHT|FIRE|AIM|EDGE FRAMES FILE.BAS\n", argv[0]);
		return 2;
	}
	char command[64];
	int command_length = snprintf(command, sizeof(command), "RUN \"H1:%s\"\n", argv[4]);
	if (command_length < 0 || (size_t)command_length >= sizeof(command))
		return 2;
	char *options[] = {
		"atari800", "-config", "atari800.cfg", "-no-autosave-config",
		"-atari", "-ntsc", "-800-rev", "altirra", "-basic-rev", "altirra",
		"-basic", "-H1", ".", NULL
	};
	if (!libatari800_init(sizeof(options) / sizeof(*options) - 1, options)) {
		fprintf(stderr, "%s\n", libatari800_error_message());
		return 1;
	}
	ram = libatari800_get_main_memory_ptr();
	printf("frame,scanline,cycle,line,offset,token,gun,enemy_x,enemy_y,shots,hits,humans,left,cell,right,below,color1,color2,color4,f0,c0,f1,c1\n");
	fprintf(stderr, "NTSC fps: %.6f\n", libatari800_get_fps());
	input_template_t input;
	int instruction_frames = 0;
	int aim_middle = strcmp(argv[2], "AIM") == 0;
	int aim_edge = strcmp(argv[2], "EDGE") == 0;
	long frame_limit = strtol(argv[3], NULL, 10);
	for (long frame = 0; frame < frame_limit; ++frame) {
		libatari800_clear_input_array(&input);
		/* Allow key debounce to release repeated letters between presses. */
		long key_frame = frame - 120;
		if (key_frame >= 0 && key_frame % 4 == 0 && key_frame / 4 < command_length)
			input.keychar = command[key_frame / 4];
		if (title_frame >= 0 && frame >= title_frame + 2 && !playing) {
			if (strcmp(argv[1], "START") == 0 && frame < title_frame + 5)
				input.start = 1;
			if (strcmp(argv[1], "INSTRUCTIONS") == 0 &&
			    (frame < title_frame + 5 || instruction_frames >= 35))
				input.trig0 = 1;
		}
		if (instructions)
			++instruction_frames;
		else if (playing)
			instruction_frames = 0;
		if (playing) {
			if (strcmp(argv[2], "LEFT") == 0)
				input.joy0 = 4;
			if (strcmp(argv[2], "RIGHT") == 0)
				input.joy0 = 8;
			if (strcmp(argv[2], "FIRE") == 0)
				input.trig0 = 1;
			if (aim_middle || aim_edge) {
				int gun = integer_variable(2);
				int target = integer_variable(3);
				int y = integer_variable(4);
				if (target >= 12 && gun >= 11) {
					if (target < gun)
						input.joy0 = 4;
					else if (target > gun)
						input.joy0 = 8;
					int target_row = aim_middle ? (y >= 2 && y <= 18)
					                           : (y <= 1 || y == 19 || y == 20);
					input.trig0 = abs(target - gun) <= 1 && target_row;
				}
			}
		}
		if (!libatari800_next_frame(&input)) {
			/* A cold 400/800 has not initialized ANTIC on its first frames. */
			if (libatari800_error_code == LIBATARI800_DLIST_ERROR &&
			    frame < 120 && title_frame < 0)
				continue;
			fprintf(stderr, "frame %ld: %s\n", frame, libatari800_error_message());
			return 1;
		}
	}
	libatari800_exit();
	if (title_frame < 0) {
		fprintf(stderr, "STELLAR.BAS did not reach the title loop\n");
		return 1;
	}
	return 0;
}
