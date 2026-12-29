// What a command line is made of after reading it.
export type Part =
  | { t: 'lit'; v: string; q: boolean }                       // plain text, q = it was quoted
  | { t: 'dq'; parts: Part[] }                                 // "..."
  | { t: 'param'; p: Param }                                   // $x ${x...}
  | { t: 'cmd'; body: Script }                                 // $(...) `...`
  | { t: 'arith'; expr: Word }                                 // $((...))
  | { t: 'proc'; body: Script; dir: '<' | '>' };               // <(...)
export interface Param { name: string; index?: Word | '@' | '*'; len?: boolean; indirect?: boolean; keys?: boolean; prefix?: boolean; op?: string; arg?: Word; arg2?: Word }
export interface Assign { name: string; index?: Word; append: boolean; value: Word; array?: { index?: Word; value: Word }[] }
export interface Word { parts: Part[]; assign?: Assign; start: number; end: number; /** Set when the word is one piece of plain unquoted text. */ lit?: string }
export interface Redir { fd: number; op: '<' | '>' | '>>' | '>|' | '<>' | '<&' | '>&' | '&>' | '&>>' | '<<' | '<<<'; word: Word }
export type Cond = { t: 'and' | 'or'; a: Cond; b: Cond } | { t: 'not'; a: Cond } | { t: 'un'; op: string; a: Word } | { t: 'bin'; op: string; a: Word; b: Word };
export interface Base { redirs: Redir[]; line: number }
export type Cmd =
  | (Base & { t: 'simple'; assigns: Assign[]; words: Word[] })
  | (Base & { t: 'group' | 'sub'; body: Script })
  | (Base & { t: 'if'; arms: { test: Script; body: Script }[]; other?: Script })
  | (Base & { t: 'for'; name: string; words: Word[] | null; body: Script })
  | (Base & { t: 'cfor'; init: Word; test: Word; step: Word; body: Script })
  | (Base & { t: 'while'; until: boolean; test: Script; body: Script })
  | (Base & { t: 'case'; word: Word; arms: { pats: Word[]; body: Script; end: string }[] })
  | (Base & { t: 'func'; name: string; body: Cmd; text: string })
  | (Base & { t: 'cond'; expr: Cond })
  | (Base & { t: 'arith'; expr: Word });
export interface Pipeline { neg: boolean; timed: boolean; cmds: Cmd[]; both: boolean[] }
export interface AndOr { first: Pipeline; rest: { op: '&&' | '||'; p: Pipeline }[] }
export interface Script { items: { node: AndOr; bg: boolean; text: string }[] }
/** `incomplete` means: the person is not done typing (an open quote, an `if` without `fi`). */
export class SyntaxProblem extends Error { constructor(message: string, public pos: number, public incomplete = false, public line = 1) { super(message); } }
