import json, subprocess, sys
import numpy as np
from pathlib import Path
RATE, FPS = 48000, 60
HERE = Path.cwd()
plan = json.loads(Path(sys.argv[1]).read_text())
folder, out = Path(plan['folder']), sys.argv[2]
W, H = plan.get('size', [1920, 1080])
BAR, DESK = 108 / 1920, '0x0e0e0e'
shots = {s['name']: s['windows'] for s in json.loads((HERE / 'film/shots.json').read_text()) if 'windows' in s}
shots.update(plan.get('windows', {}))
def video_at(name, t):
    offset = 0
    for a, b in shots[name]:
        if a - 1e-6 <= t <= b + 1e-6:
            return offset + round(t * FPS) - round(a * FPS)
        offset += round(b * FPS) - round(a * FPS)
    raise SystemExit(f'{name} has no picture at {t}')
def where(name, kind):
    return folder / f"{plan.get('run', '')}{name}" / f'{name}.{kind}'
def sound(name):
    raw = where(name, 'wav').read_bytes()[44:]
    return np.frombuffer(raw, dtype='<f4').reshape(-1, 2)
cards, fade = HERE / 'film/cards', int(0.03 * RATE)
tracks, cuts, inputs, graph, at = {}, plan['cuts'], [], [], 0.0
total = sum(b - a for _, a, b in cuts)
mix = np.zeros((int(round(total * RATE)) + fade, 2), dtype=np.float64)
for i, (name, a, b) in enumerate(cuts):
    first, last = video_at(name, a), video_at(name, b)
    inputs += ['-ss', f'{first / FPS:.6f}', '-t', f'{(last - first) / FPS:.6f}', '-i', str(where(name, 'mkv'))]
    graph.append(f'[{i}:v]fps={FPS},setpts=PTS-STARTPTS,format=yuv444p[v{i}]')
    if name not in tracks:
        tracks[name] = sound(name)
    zero, whole = shots[name][0][0], tracks[name]
    start, end = int(round((a - zero) * RATE)), int(round((b - zero) * RATE))
    lead = fade if i and start >= fade else 0
    piece = whole[max(0, start - lead):min(len(whole), end)].astype(np.float64).copy()
    if lead:
        piece[:lead] *= np.sin(np.linspace(0, np.pi / 2, lead))[:, None]
    tail = min(fade, len(piece))
    last_cut = i == len(cuts) - 1
    if last_cut:
        more = whole[min(len(whole), end):min(len(whole), end + int(0.2 * RATE))].astype(np.float64)
        piece = np.concatenate([piece, more]); n = int(0.7 * RATE)
        piece[-n:] *= np.cos(np.linspace(0, np.pi / 2, n))[:, None]
    else:
        piece[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail))[:, None]
    place = int(round(at * RATE)) - lead
    mix[place:place + len(piece)] += piece[:len(mix) - place] * plan.get('gain', {}).get(name, 1.0)
    at += b - a
peak = np.abs(mix).max(); print('seconds', round(total, 2), 'peak', round(float(peak), 3))
mix *= min(1.0, 0.89 / peak) if peak > 0 else 1
temp = HERE / 'film/cut.f32'; mix.astype('<f4').tofile(temp); mix.astype('<f4').tofile(HERE / 'game.f32')
n = len(cuts)
chain = ''.join(f'[v{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=0[joined]'
graph.append(chain); body = at
opening = plan.get('opening')
if opening:
    still_for, grow, small, top = opening['still'], opening['grow'], opening['small'], opening['top']
    until, U = still_for + grow, 2 * W if W < 3000 else W
    V, bar = round(U * H / W), round(U * BAR / 2) * 2
    spring = lambda x: f'(1-(1+{opening["rate"]}*({x}))*exp(-{opening["rate"]}*({x})))'
    size = f'({small}+{1 - small}*min(1,{spring(f"max(0,t-{still_for})")}/{spring(grow)}))'
    left = f'({U}-{U}*{size})/2'
    down = f'({top}*{V}*(1-{size})/{1 - small}-{bar}*{size})'
    inputs += ['-loop', '1', '-framerate', str(FPS), '-t', f'{until + 0.1:.3f}', '-i', str(cards / 'tab.png')]
    graph.append(f'[joined]split[whole][inner]')
    graph.append(f'[whole]scale={W}:{H}[full]')
    graph.append(f'[{n}:v]scale={U}:-2,crop={U}:{bar}:0:0,format=yuv444p[bar]')
    graph.append(f'[inner]trim=0:{until:.4f},setpts=PTS-STARTPTS,scale={U}:{V},format=yuv444p[play]')
    graph.append('[bar][play]vstack=shortest=1[window]')
    graph.append(f"[window]scale=w='trunc({U}*{size}/2)*2':h='trunc({V + bar}*{size}/2)*2':eval=frame:flags=bicubic[sized]")
    graph.append(f'color=c={DESK}:s={U}x{V}:r={FPS}:d={until:.4f},format=yuv444p[desk]')
    graph.append(f"[desk][sized]overlay=x='{left}':y='{down}':eval=frame:shortest=1,scale={W}:{H}:flags=lanczos,format=yuv444p[intro]")
    graph.append(f"[full][intro]overlay=0:0:eof_action=pass:enable='lt(t,{until - 0.5 / FPS:.4f})'[base]")
    n += 1
else:
    graph.append(f'[joined]scale={W}:{H}[base]')
body = total - plan['card']
label, k = 'base', n
def layer(source, start, end, fade_in, fade_out, flat=None):
    global label, k
    until = end if end is not None else total
    inputs.extend(source); k += 1
    held = int(round((until - start) * FPS)) + 1
    chain = f"[{k - 1}:v]scale={W}:{H},format=rgba,loop=loop={held}:size=1:start=0,trim=end_frame={held},setpts=N/{FPS}/TB+{start}/TB"
    if fade_in > 0:
        chain += f",fade=t=in:st={start}:d={fade_in}:alpha=1"
    if end is not None and fade_out > 0:
        chain += f",fade=t=out:st={end - fade_out}:d={fade_out}:alpha=1"
    graph.append(f'{chain}[l{k}]')
    graph.append(f"[{label}][l{k}]overlay=format=auto:eof_action=pass:enable='between(t,{start},{until})'[o{k}]"); label = f'o{k}'
still = lambda name: ['-framerate', str(FPS), '-i', str(cards / name)]
for at_note, caption in enumerate(plan.get('captions', [])):
    layer(still(caption.get('card', f'note-{at_note}.png')), caption['from'], caption['to'], caption.get('in', 0.35), caption.get('out', 0.35))
layer(['-f', 'lavfi', '-t', f'{1 / FPS:.6f}', '-i', f'color=c=0x0a0b0c@0.56:s={W}x{H}:r={FPS},format=rgba'], round(body - 0.05, 3), None, 0.3, 0)
layer(still('end.png'), round(body, 3), None, 0.22, 0)
layer(still('built.png'), round(body + 0.5, 3), None, 0.3, 0)
graph.append(f'[{label}]format=yuv420p[v]')
command = ['ffmpeg', '-v', 'error', '-y', *inputs, '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', str(temp), '-filter_complex', ';'.join(graph), '-map', '[v]', '-map', f'{k}:a', '-af', f'loudnorm=I={plan.get("loud", -14)}:TP=-1.5:LRA=11,aresample={RATE}', '-t', f'{total:.3f}', '-r', str(FPS), '-c:v', 'libx264', '-profile:v', 'high', '-preset', plan.get('preset', 'medium'), '-b:v', plan.get('rate', '20M'), '-maxrate', '25M', '-bufsize', '40M', '-g', '120', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]
subprocess.run(command, check=True)
