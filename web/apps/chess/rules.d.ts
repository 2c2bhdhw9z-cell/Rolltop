export const START: string;
export const P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6;
export const DOUBLE: 1, EP: 2, SHORT: 3, LONG: 4;
export type Side = 0 | 1;
export type Move = number;
export type Result = '1-0' | '0-1' | '1/2-1/2' | '*';
export interface Verdict { result: Result; reason: string }
export const from: (m: Move) => number, to: (m: Move) => number, taken: (m: Move) => number, promo: (m: Move) => number, flag: (m: Move) => number;
export const SQUARES: number[];
export const name: (s: number) => string;
export const square: (n: string) => number;
export class Position {
  constructor(fen?: string);
  sq: Uint8Array; kings: [number, number]; past: number[]; side: Side; castle: number; ep: number; half: number; full: number; ha: number; hb: number;
  load(fen: string): this; copy(): Position; fen(): string; attacked(s: number, by: number): boolean; inCheck(side?: number): boolean;
  pseudo(out?: Move[], onlyTakes?: boolean): Move[]; make(m: Move): boolean; unmake(): void; pass(): void; unpass(): void; moves(): Move[]; anyMove(): boolean; key(): string;
}
export function problem(fen: string): string | null;
export function insufficient(pos: Position): boolean;
export function canWin(pos: Position, side: number): boolean;
export function verdict(pos: Position, keys?: string[]): Verdict | null;
export const uci: (m: Move) => string;
export const fromUci: (pos: Position, text: string) => Move;
export function san(pos: Position, m: Move): string;
export function fromSan(pos: Position, text: string): Move;
export function perft(pos: Position, depth: number): number;
