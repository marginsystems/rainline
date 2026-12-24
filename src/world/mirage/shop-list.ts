export type SignKind = 'board' | 'box' | 'letters';
export type ShopNight = 'open' | 'display' | 'shutter';

export interface ShopSign {
  readonly name: string;
  readonly ground: string;
  readonly ink: string;
  readonly face: string;
  readonly kind: SignKind;
  readonly room: number;
  readonly night: ShopNight;
  readonly awning?: readonly [string, string];
}

const SERIF = "'Times New Roman', Georgia, serif", PLAIN = "'Helvetica Neue', Arial, sans-serif", HAND = "italic 'Times New Roman', Georgia, serif";

export const SHOPS: readonly ShopSign[] = [
  { name: 'BAR TRAMONTO', ground: '#6a120c', ink: '#ffe0a8', face: SERIF, kind: 'letters', room: 4, night: 'open' },
  { name: 'Farmacia', ground: '#0c6a38', ink: '#f2fff0', face: PLAIN, kind: 'box', room: 7, night: 'display' },
  { name: 'TABACCHI', ground: '#1a2f45', ink: '#fbf2d8', face: PLAIN, kind: 'board', room: 6, night: 'shutter' },
  { name: 'Pizzeria Luna', ground: '#f2d692', ink: '#a01b10', face: HAND, kind: 'board', room: 5, night: 'open', awning: ['#6d1f18', '#d9cdb2'] },
  { name: 'HOTEL MAREA', ground: '#14161a', ink: '#ffd793', face: SERIF, kind: 'letters', room: 9, night: 'display' },
  { name: 'Gelateria', ground: '#f0cf9e', ink: '#b3202c', face: HAND, kind: 'box', room: 0, night: 'open', awning: ['#b9a88f', '#e2dac8'] },
  { name: 'LIBRERIA', ground: '#123f2e', ink: '#f6e3b0', face: SERIF, kind: 'letters', room: 3, night: 'display' },
  { name: 'ottica viva', ground: '#e8cf94', ink: '#17483a', face: PLAIN, kind: 'box', room: 2, night: 'open' },
  { name: 'PANIFICIO', ground: '#8f4c10', ink: '#ffeabf', face: SERIF, kind: 'board', room: 7, night: 'display', awning: ['#4b3a26', '#4b3a26'] },
  { name: 'Enoteca', ground: '#4d0d16', ink: '#f6c47c', face: HAND, kind: 'letters', room: 4, night: 'open', awning: ['#3a1419', '#3a1419'] },
  { name: 'FERRAMENTA', ground: '#8f2715', ink: '#f8ead2', face: PLAIN, kind: 'board', room: 8, night: 'shutter' },
  { name: 'Trattoria Golfo', ground: '#133b34', ink: '#fae2ae', face: SERIF, kind: 'letters', room: 5, night: 'open', awning: ['#22343a', '#cfc6b0'] },
  { name: 'EDICOLA', ground: '#e09a1c', ink: '#1c130a', face: PLAIN, kind: 'box', room: 6, night: 'display' },
  { name: 'Fiori', ground: '#eceecb', ink: '#1c6a31', face: HAND, kind: 'board', room: 1, night: 'display', awning: ['#2f4634', '#d8d4c0'] },
  { name: 'CINEMA AURORA', ground: '#7a1410', ink: '#ffd894', face: SERIF, kind: 'letters', room: 13, night: 'open' },
  { name: 'autofficina', ground: '#23272a', ink: '#e2e0d8', face: PLAIN, kind: 'box', room: 8, night: 'shutter' },
  { name: 'ANTICHITÀ', ground: '#3b2a14', ink: '#f0cf8e', face: SERIF, kind: 'letters', room: 2, night: 'open' },
  { name: 'Merceria Elda', ground: '#74232c', ink: '#fae6cb', face: HAND, kind: 'board', room: 7, night: 'display', awning: ['#5a3031', '#d7c9b0'] },
  { name: 'CAFFÈ PONENTE', ground: '#14422a', ink: '#ffe4a6', face: SERIF, kind: 'letters', room: 1, night: 'open', awning: ['#27332b', '#27332b'] },
  { name: 'Alimentari', ground: '#e6d79c', ink: '#235c1c', face: PLAIN, kind: 'box', room: 6, night: 'display', awning: ['#4a5a34', '#dcd5bf'] },
];
