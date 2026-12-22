export interface RadioTrack {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly url: string;
}

export interface RadioStation {
  readonly id: string;
  readonly dial: string;
  readonly name: string;
  readonly tracks: readonly RadioTrack[];
}

export const RADIO_STORAGE_KEY = 'rainline.radio';

export const RADIO_STATIONS: readonly RadioStation[] = [
  {
    id: 'pothole-fm',
    dial: '98.7',
    name: 'Pothole FM',
    tracks: [
      { id: 'retrofuture-dirty', title: 'RetroFuture Dirty', artist: 'Kevin MacLeod', url: 'audio/radio/retrofuture-dirty.mp3' },
      { id: 'district-four', title: 'District Four', artist: 'Kevin MacLeod', url: 'audio/radio/district-four.mp3' },
      { id: 'cut-and-run', title: 'Cut and Run', artist: 'Kevin MacLeod', url: 'audio/radio/cut-and-run.mp3' },
    ],
  },
  {
    id: 'off',
    dial: 'OFF',
    name: 'Radio Off',
    tracks: [],
  },
];

export interface RadioState {
  stationIndex: number;
  trackIndex: number;
}

export function createRadio(savedStationId: string | null = null): RadioState {
  const index = RADIO_STATIONS.findIndex((station) => station.id === savedStationId);
  return { stationIndex: index >= 0 ? index : 0, trackIndex: 0 };
}

export function currentStation(radio: RadioState): RadioStation {
  const station = RADIO_STATIONS[radio.stationIndex] ?? RADIO_STATIONS[0];
  if (!station) throw new Error('no radio stations are defined');
  return station;
}

export function currentTrack(radio: RadioState): RadioTrack | null {
  const station = currentStation(radio);
  if (station.tracks.length === 0) return null;
  return station.tracks[radio.trackIndex % station.tracks.length] ?? null;
}

export function nextStation(radio: RadioState): RadioStation {
  radio.stationIndex = (radio.stationIndex + 1) % RADIO_STATIONS.length;
  radio.trackIndex = 0;
  return currentStation(radio);
}

export function nextTrack(radio: RadioState): RadioTrack | null {
  const station = currentStation(radio);
  if (station.tracks.length === 0) return null;
  radio.trackIndex = (radio.trackIndex + 1) % station.tracks.length;
  return currentTrack(radio);
}

export function stationDisplay(station: RadioStation): string {
  return station.tracks.length === 0 ? station.name : `${station.dial} · ${station.name}`;
}

type Player = Pick<HTMLAudioElement, 'src' | 'paused' | 'ended' | 'getAttribute' | 'removeAttribute' | 'play' | 'pause' | 'load'>;

export function syncPlayer(player: Player, track: RadioTrack | null, paused: boolean): void {
  if (!track) {
    if (player.getAttribute('src')) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
    return;
  }
  const changed = player.getAttribute('src') !== track.url;
  if (changed) player.src = track.url;
  if (paused) player.pause();
  else if (changed || (player.paused && !player.ended)) void player.play().catch(() => {});
}
