import subprocess, sys, json
import numpy as np
RATE = 48000
video, out, music_db, game_db = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
folder = sys.argv[5]
game = np.fromfile(f'{folder}/game.f32', dtype='<f4').reshape(-1, 2).astype(np.float64)
raw = subprocess.run(['nice', '-n', '10', 'ffmpeg', '-nostdin', '-v', 'error', '-i', sys.argv[8], '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
track = np.frombuffer(raw, dtype='<f4').reshape(-1, 2).astype(np.float64)
total, card_at = float(sys.argv[6]), float(sys.argv[7])
length = int(total * RATE)
music = np.zeros((length, 2)); have = min(length, len(track)); music[:have] = track[:have]
fade = int(0.35 * RATE); music[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None]
game = np.vstack([game, np.zeros((max(0, length - len(game)), 2))])[:length]
rms = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
level = lambda x, db: x * 10 ** ((db - rms(x)) / 20)
card = int(card_at * RATE); quiet = np.ones(length); n = int(0.9 * RATE); quiet[card:card + n] = np.linspace(1, 0.16, n); quiet[card + n:] = 0.16
music, game = level(music, music_db), level(game, game_db) * quiet[:, None]
mix = music + game
print('music', round(rms(music), 1), 'game', round(rms(game), 1), 'peak', round(20 * np.log10(np.abs(mix).max()), 1))
mix = np.tanh(mix * 0.9) / 0.9 if np.abs(mix).max() > 1 else mix
mix.astype('<f4').tofile(f'{folder}/mix.f32')
source = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', f'{folder}/mix.f32']
report = subprocess.run(['nice', '-n', '10', 'ffmpeg', '-nostdin', '-hide_banner', *source, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], capture_output=True, text=True, check=True).stderr
m = json.loads(report[report.rindex('{'):report.rindex('}') + 1])
print({k: m[k] for k in ('input_i', 'input_tp', 'input_lra')})
norm = f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample={RATE}"
subprocess.run(['nice', '-n', '10', 'ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', video, *source, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', norm, '-c:a', 'aac', '-b:a', '256k', '-t', str(total), '-movflags', '+faststart', out], check=True)
