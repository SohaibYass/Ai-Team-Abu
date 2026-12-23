"""Original 32 second instrumental and effects. Run python score.py [output.wav]."""
import sys
import wave

import numpy as np


RATE = 44100
LENGTH = 32
TAU = np.pi * 2
BEAT = 0.675


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def seconds(duration):
    return np.arange(round(duration * RATE)) / RATE


def fade(t, start, stop):
    x = np.clip((t - start) / (stop - start), 0.0, 1.0)
    return x * x * (3 - 2 * x)


def envelope(t, rise, tail):
    return fade(t, 0, rise) * fade(t, t[-1], t[-1] - tail)


def synthesize():
    rng = np.random.default_rng(2160)
    music = np.zeros((RATE * LENGTH, 2))
    foley = np.zeros_like(music)

    def place(at, track, level, pan=0, bus=music):
        i = round(at * RATE)
        end = min(i + len(track), len(bus))
        if end <= i:
            return
        angle = (pan + 1) * np.pi / 4
        x = track[:end-i] * level
        bus[i:end, 0] += x * np.cos(angle)
        bus[i:end, 1] += x * np.sin(angle)

    def air(t, center, width):
        # A smooth log-frequency band keeps the air sounds out of the low end.
        spectrum = np.fft.rfft(rng.standard_normal(len(t)))
        f = np.fft.rfftfreq(len(t), 1 / RATE)
        band = np.exp(-0.5 * (np.log2(np.maximum(1, f) / center) / width) ** 2)
        x = np.fft.irfft(spectrum * band, len(t))
        return x / max(x.std(), 1e-8)

    def key(at, pitch, velocity, pan=0):
        # Dampened electric piano, with a second string and a fleeting tine attack.
        t = seconds(3.35)
        p = TAU * hz(pitch) * t
        body = np.sin(p + 0.56 * np.exp(-5 * t) * np.sin(p * 2.001))
        body += 0.37 * np.sin(p * 1.0016)
        body += 0.23 * np.exp(-2.2 * t) * np.sin(2.001 * p)
        body += 0.095 * np.exp(-4.2 * t) * np.sin(3.004 * p)
        body += 0.046 * np.exp(-16 * t) * np.sin(5.015 * p)
        body *= (0.62 * np.exp(-2.85 * t) + 0.38 * np.exp(-1.3 * t))
        x = body * envelope(t, 0.008, 0.46)
        place(at, x, velocity, pan)
        place(at + BEAT * 0.75, x, 0.105 * velocity, -0.65 * pan)
        place(at + BEAT * 1.5, x, 0.041 * velocity, 0.48)

    def chord(at, bass, notes, strength, last=False):
        sustain = 4.45 if last else BEAT * 4
        t = seconds(sustain + 0.24)
        p = TAU * hz(bass) * t
        wave_bass = np.sin(p) + 0.33 * np.sin(2 * p) + 0.15 * np.sin(3 * p)
        wave_bass *= np.exp(-0.61 * t) * envelope(t, 0.066, 0.68)
        place(at, wave_bass, 0.097 * strength)
        t = seconds(sustain + 1.07)
        swell = envelope(t, 0.53, 1.25) * (0.8 + 0.2 * np.cos(3.4 * t))
        for i, note in enumerate(notes):
            phase = rng.uniform(0, TAU)
            for channel in (-1, 1):
                p = (TAU * hz(note) * (1 + channel * 0.0015) * t
                     + phase + 0.17 * np.sin(t * (2.1 + i * 0.25)))
                pad = np.sin(p) + 0.24 * np.sin(2.002 * p) + 0.09 * np.sin(3.004 * p)
                place(at, pad * swell, strength * 0.017, channel * 0.72)
            key(at + i * 0.038, note, (0.027 if not last else 0.039) * strength,
                (i - 1.5) * 0.19)

    # The sixth bar leads into the private call and the eleventh resolves on D add 9.
    voices = [
        (38, (50, 57, 64, 66), 0.91),
        (33, (52, 57, 62, 71), 0.66),
        (35, (54, 57, 62, 66), 0.72),
        (31, (50, 54, 59, 69), 0.80),
        (42, (50, 57, 62, 64), 0.96),
        (40, (52, 55, 62, 66), 0.92),
        (31, (50, 54, 59, 69), 1.02),
        (33, (52, 57, 61, 71), 0.94),
        (35, (54, 57, 62, 66), 0.96),
        (33, (52, 55, 62, 69), 0.97),
        (38, (50, 57, 64, 66), 1.07),
    ]
    for bar, (bass, notes, strength) in enumerate(voices):
        chord(0.10 + bar * BEAT * 4, bass, notes, strength, bar == 10)

    # Leave space for the phone and for each character's reaction.
    motif = [
        (0.5, 69, 0.063), (1.5, 76, 0.041), (2, 74, 0.072), (3, 69, 0.043),
        (7.5, 64, 0.029), (8.5, 66, 0.052), (10, 69, 0.055), (11.5, 71, 0.039),
        (12, 74, 0.062), (13.5, 71, 0.041), (14, 69, 0.042),
        (16.5, 69, 0.056), (17.5, 74, 0.037), (18.5, 76, 0.061), (19, 74, 0.036),
        (20.5, 71, 0.045), (21.5, 69, 0.035), (22, 66, 0.061), (23, 64, 0.043),
        (25, 66, 0.049), (26, 69, 0.061), (27, 71, 0.042), (27.5, 74, 0.038),
        (28, 76, 0.06), (29, 73, 0.035), (30.5, 69, 0.043),
        (32, 66, 0.049), (33, 69, 0.043), (34, 74, 0.058),
        (36, 76, 0.049), (37.5, 74, 0.059), (38, 73, 0.057), (39, 69, 0.041),
        (40, 74, 0.073), (41.5, 69, 0.048), (42, 76, 0.042), (43, 74, 0.056),
    ]
    for beat, note, level in motif:
        key(0.1 + beat * BEAT, note, level, rng.uniform(-0.31, 0.31))

    for i in range(24):
        at = 0.1 + (16 + i) * BEAT
        if i % 2 == 0:
            t = seconds(0.58)
            kick = np.sin(TAU * (50 * t + 2.7 * (1 - np.exp(-29 * t))))
            place(at, kick * envelope(t, 0.007, 0.19) * np.exp(-10 * t), 0.055)
        t = seconds(0.23)
        brush = air(t, 6100, 0.43) * envelope(t, 0.013, 0.13) * np.exp(-20 * t)
        place(at + 0.5 * BEAT, brush, 0.011 if i % 2 else 0.007, (-1) ** i * 0.4)

    def sparkle(at, note, level, pan, duration=1.35):
        t = seconds(duration)
        p = TAU * hz(note) * t
        x = np.sin(p) + 0.32 * np.sin(2.006 * p) + 0.13 * np.sin(3.99 * p)
        x *= envelope(t, 0.009, duration / 3) * np.exp(-4 * t / duration)
        place(at, x, level, pan, foley)
        place(at + 0.18, x, level * 0.13, -pan, foley)

    def sweep(at, duration, level):
        t = seconds(duration)
        for pan in (-0.6, 0.6):
            x = air(t, 470, 0.69) * (1 - t / duration)
            x += air(t, 3750, 0.72) * (t / duration) * 0.44
            x *= envelope(t, duration * 0.44, duration * 0.56)
            place(at, x, level, pan, foley)

    sweep(0.12, 1.5, 0.022)
    for i, note in enumerate([78, 81, 86, 88, 90]):
        sparkle(0.4 + i * 0.104, note, 0.031 - 0.003 * i, i * 0.28 - 0.55, 1.62)

    # Dual-pitch desk set. Repeated short hammer strikes alternate between bells.
    for at, pan in [(3.0, 0.35), (4.15, 0.14)]:
        for i in range(11):
            t = seconds(0.37)
            p = TAU * (880 if i % 2 == 0 else 1108.73) * t
            x = np.sin(p) + 0.22 * np.sin(1.508 * p) + 0.17 * np.sin(2.418 * p)
            x += 0.14 * np.sin(3.87 * p) * np.exp(-33 * t)
            x *= envelope(t, 0.002, 0.12) * np.exp(-12 * t)
            place(at + i * 0.057, x, 0.098 - i * 0.0017, pan, foley)

    def handset(at, down, gain=1.0):
        for offset, level, hz0 in ([(0, 0.21, 318), (0.048, 0.14, 523), (0.10, 0.068, 265)]
                                   if down else [(0, 0.122, 490), (0.062, 0.155, 680)]):
            t = seconds(0.16)
            x = (0.54 * np.sin(TAU * hz0 * t) + 0.35 * np.sin(TAU * hz0 * 1.593 * t))
            x *= np.exp(-43 * t)
            x += 0.64 * air(t, 2710, 1.05) * np.exp(-132 * t)
            x += 0.41 * np.sin(TAU * 169 * t) * np.exp(-32 * t)
            place(at + offset, x * envelope(t, 0.0007, 0.04), level * gain, -0.15, foley)

    handset(5.55, False)
    handset(10.55, True)
    sweep(10.76, 0.97, 0.047)
    for i, note in enumerate([74, 78, 83]):
        sparkle(12.2 + i, note, 0.079, 0.56 - 0.56 * i, 0.71)
        sparkle(12.3 + i, note + 7, 0.047, 0.36 - 0.38 * i, 0.64)
    sweep(15.91, 1.0, 0.019)
    for i, note in enumerate([71, 78, 81, 86]):
        sparkle(16.3 + i * 0.103, note, 0.083 - 0.011 * i, 0.37 * np.sin(i * 2), 1.95)
    sparkle(20.25, 83, 0.069, -0.23, 0.47)
    sparkle(20.39, 76, 0.056, -0.2, 0.64)
    sparkle(23.3, 74, 0.084, 0.18, 0.28)
    sparkle(23.375, 81, 0.059, 0.22, 0.54)
    for i, note in enumerate([69, 74, 78, 88]):
        sparkle(27.1 + i * 0.097, note, 0.052 - 0.007 * i, -0.4 + 0.28 * i, 2.29)

    # Nadim's private line uses two rising electronic doublets, distinct from Sara's bells.
    for at in (15.15, 15.58):
        for offset, note in ((0, 76), (0.145, 83)):
            t = seconds(0.295)
            p = TAU * hz(note) * t
            x = np.sin(p) + 0.27 * np.sin(2.003 * p) + 0.08 * np.sin(3 * p)
            x *= envelope(t, 0.006, 0.11) * np.exp(-7 * t)
            place(at + offset, x, 0.084, -0.23, foley)
    handset(16.40, False, 0.78)
    handset(28.50, True, 0.54)

    # Short stereo reflections on the mix. Keep the telephone sharply localized.
    room = music + foley * 0.29
    for ms, level in [(43, 0.105), (67, 0.094), (94, 0.066), (139, 0.043), (271, 0.031)]:
        offset = round(ms * RATE / 1000)
        room[offset:] += level * room[:-offset, ::-1]
    mix = room + 0.71 * foley
    mix = np.tanh(mix * 2.5)
    mix *= 0.81 / np.max(np.abs(mix))
    t = seconds(LENGTH)
    mix *= (fade(t, 0, 0.17) * fade(t, 31.7, 29.6))[:, None]
    return np.rint(mix * 32767).astype('<i2')


if __name__ == '__main__':
    data = synthesize()
    with wave.open(sys.argv[1] if len(sys.argv) > 1 else 'score.wav', 'wb') as out:
        out.setparams((2, 2, RATE, len(data), 'NONE', 'not compressed'))
        out.writeframes(data.tobytes())
