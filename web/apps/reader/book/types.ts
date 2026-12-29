export type Kind = 'pdf' | 'epub' | 'md' | 'txt';
/** Where somebody is: a page or chapter, and either a letter in it or (PDF) how far down the page. */
export interface Place { part: number; at?: number; frac?: number }
export interface TocItem { label: string; part: number; anchor?: string; frac?: number; depth: number }
/** The text of a part as one string `s` for searching, and how its places map to letters of the raw text the anchors count in. */
export interface PartText { raw: string; s: string; map: [s: number, raw: number][] }
export interface Section { root: HTMLElement }
export interface BookInfo { title: string; author: string; language?: string; pages?: number; about?: string; publisher?: string; date?: string }
interface Base { info: BookInfo; toc: TocItem[]; parts: number; weights: number[]; text(part: number): Promise<PartText>; close(): void }
export interface FlowBook extends Base { kind: 'epub' | 'md' | 'txt'; section(part: number): Promise<Section>; titleOf(part: number): string; coverImage(): Promise<Blob | null> }
export interface PdfBook extends Base { kind: 'pdf'; doc: any; sizes: ([number, number] | undefined)[]; labels: string[] | null; resolveDest(dest: any): Promise<Place | null> }
export type Book = FlowBook | PdfBook;
export interface BookRec { place?: Place; progress: number; openedAt: number; finishedAt?: number; title?: string; author?: string; zoom?: 'width' | 'page' | number; two?: boolean; turn?: number; onShelf?: boolean }
export interface CoverRec { rev: number; img: string | null; title: string; author: string; pages?: number }
export type Colour = 'yellow' | 'green' | 'blue' | 'rose';
export const COLOURS: { id: Colour; label: string }[] = [{ id: 'yellow', label: 'Yellow' }, { id: 'green', label: 'Green' }, { id: 'blue', label: 'Blue' }, { id: 'rose', label: 'Rose' }];
export interface Seg { part: number; start: number; end: number }
export interface MarkRec { fileId: string; book: string; kind: 'highlight' | 'bookmark'; segs?: Seg[]; place: Place; where: string; text: string; note?: string; colour?: Colour }
