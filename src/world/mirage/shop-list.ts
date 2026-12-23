export type SignKind = 'board' | 'box' | 'letters';

export interface ShopSign {
  readonly name: string;
  readonly ground: string;
  readonly ink: string;
  readonly face: string;
  readonly kind: SignKind;
  readonly room: number;
  readonly awning?: readonly [string, string];
}

const SERIF = "'Times New Roman', Georgia, serif", PLAIN = "'Helvetica Neue', Arial, sans-serif", HAND = "italic 'Times New Roman', Georgia, serif";

export const SHOPS: readonly ShopSign[] = [
  { name: 'BAR TRAMONTO', ground: '#3b1510', ink: '#f3d3a0', face: SERIF, kind: 'letters', room: 4 },
  { name: 'Farmacia', ground: '#e8ece6', ink: '#11623d', face: PLAIN, kind: 'box', room: 7 },
  { name: 'TABACCHI', ground: '#15233f', ink: '#efe9d6', face: PLAIN, kind: 'board', room: 6 },
  { name: 'Pizzeria Luna', ground: '#e2d3b2', ink: '#7c1f17', face: HAND, kind: 'board', room: 5, awning: ['#6d1f18', '#d9cdb2'] },
  { name: 'HOTEL MAREA', ground: '#14161a', ink: '#f7d9a6', face: SERIF, kind: 'letters', room: 9 },
  { name: 'Gelateria', ground: '#ddcdbf', ink: '#6e2f3c', face: HAND, kind: 'board', room: 0, awning: ['#b9a88f', '#e2dac8'] },
  { name: 'LIBRERIA', ground: '#1d332d', ink: '#e6d9b8', face: SERIF, kind: 'board', room: 3 },
  { name: 'ottica viva', ground: '#e3e5e2', ink: '#24425f', face: PLAIN, kind: 'box', room: 2 },
  { name: 'PANIFICIO', ground: '#5f3c1c', ink: '#f1dfba', face: SERIF, kind: 'board', room: 7, awning: ['#4b3a26', '#4b3a26'] },
  { name: 'Enoteca', ground: '#241016', ink: '#dfbb86', face: HAND, kind: 'letters', room: 4, awning: ['#3a1419', '#3a1419'] },
  { name: 'FERRAMENTA', ground: '#7d2b1a', ink: '#f0e4d0', face: PLAIN, kind: 'board', room: 8 },
  { name: 'Trattoria Golfo', ground: '#1b2e36', ink: '#ecdcb9', face: SERIF, kind: 'letters', room: 5, awning: ['#22343a', '#cfc6b0'] },
  { name: 'EDICOLA', ground: '#8f7327', ink: '#17130d', face: PLAIN, kind: 'board', room: 6 },
  { name: 'Fiori', ground: '#dfe0d0', ink: '#2c4d30', face: HAND, kind: 'board', room: 1, awning: ['#2f4634', '#d8d4c0'] },
  { name: 'CINEMA AURORA', ground: '#1b1512', ink: '#f5c98d', face: SERIF, kind: 'letters', room: 13 },
  { name: 'autofficina', ground: '#23272a', ink: '#e2e0d8', face: PLAIN, kind: 'box', room: 8 },
  { name: 'ANTICHITÀ', ground: '#26221c', ink: '#d9c493', face: SERIF, kind: 'board', room: 2 },
  { name: 'Merceria Elda', ground: '#4a2a2c', ink: '#eddcc4', face: HAND, kind: 'board', room: 7, awning: ['#5a3031', '#d7c9b0'] },
  { name: 'CAFFÈ PONENTE', ground: '#1c211c', ink: '#ead9ae', face: SERIF, kind: 'letters', room: 1, awning: ['#27332b', '#27332b'] },
  { name: 'Alimentari', ground: '#d8d2bd', ink: '#3a4a26', face: PLAIN, kind: 'box', room: 6, awning: ['#4a5a34', '#dcd5bf'] },
];
