// Types of repeat.js for the page.
export interface Rule {
  every: 'day' | 'week' | 'month' | 'year'; step?: number; days?: number[]; dates?: number[]; nth?: { n: number; day: number }[]; months?: number[]; pos?: number[];
  until?: string; count?: number; short?: 'last' | 'skip'; weekStart?: 0 | 1;
}
export interface RepeatEvent { id?: string; start?: number; end?: number; allDay?: boolean; day?: string; endDay?: string; zone?: string; repeat?: Rule | null; except?: string[]; remind?: number[]; title?: string }
export interface Occurrence { id: string; on: string; start: number; end: number; allDay: boolean; day: string; endDay: string }
export interface Clock { zone: string; n: number; day: string; min: number; span: number; endMin: number; endDay: string; length: number }
export const DAY: number;
export function isDay(k: unknown): boolean;
export function dayNum(key: string): number;
export function dayKeyOf(n: number): string;
export function weekdayOf(n: number): number;
export function shiftDay(key: string, by: number): string;
export function daysBetween(a: string, b: string): number;
export function daysInMonth(y: number, m: number): number;
export function isZone(z: unknown): z is string;
export function localZone(): string;
export function offsetAt(ms: number, zone: string): number;
export function wallOf(ms: number, zone: string): { n: number; day: string; min: number };
export function momentOf(n: number, min: number, zone: string): number;
export function midnight(key: string, zone: string): number;
export function ruleDays(rule: Rule, s: number, from: number, to: number, max?: number): number[];
export function hits(rule: Rule, startDay: string, day: string): boolean;
export function countBefore(rule: Rule, startDay: string, day: string): number;
export function alignStart(rule: Rule, startDay: string): string;
export function splitRule(rule: Rule, startDay: string, day: string): { before: Rule; after: Rule; done: number };
export function moveRule(rule: Rule, from: string, to: string): Rule;
export function clockOf(ev: RepeatEvent, zone?: string): Clock;
export function startDayOf(ev: RepeatEvent, zone: string): string;
export function timesOn(clock: Clock, n: number): { start: number; end: number };
export function expand(ev: RepeatEvent, from: number, to: number, zone: string, max?: number): Occurrence[];
export function expandAll<E extends RepeatEvent>(events: E[], from: number, to: number, zone: string): (Occurrence & { event: E })[];
export function occurrence(ev: RepeatEvent, on: string, zone: string): Occurrence | null;
export function nextAfter(ev: RepeatEvent, ms: number, zone: string): Occurrence | null;
export function lastBefore(ev: RepeatEvent, ms: number, zone: string): Occurrence | null;
export function reminders(ev: RepeatEvent, from: number, to: number, zone: string): { at: number; minutes: number; on: string; start: number; allDay: boolean; day: string }[];
export const WEEKDAYS: string[];
export const MONTHS: string[];
export function ordinal(n: number): string;
export function sayRule(rule: Rule | null | undefined, startDay?: string): string;
