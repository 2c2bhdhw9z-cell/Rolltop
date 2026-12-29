import type { ReactNode } from 'react';
export type Args = Record<string, any>;
export type Category = 'work' | 'make' | 'talk' | 'tools' | 'play' | 'system';
export type Tone = 'moss' | 'sky' | 'plum' | 'rust' | 'brass' | 'ink' | 'rose' | 'teal';
export interface Manifest {
  id: string; name: string; blurb: string; category: Category; icon: string; tone: Tone;
  size: { w: number; h: number; minW?: number; minH?: number };
  opens?: string[]; creates?: { label: string; args: Args }; single?: boolean; keywords?: string[]; hidden?: boolean;
}
export interface FileNode {
  id: string; parentId: string | null; name: string; kind: 'file' | 'folder'; mime: string | null; size: number; rev: number; path: string;
  starred: boolean; tags: string[]; meta: Record<string, any>; createdAt: number; modifiedAt: number; trashedAt: number | null; trashPath?: string; count?: number; snippet?: string;
}
export interface FileVersion { rev: number; size: number; savedAt: number }
export interface Win {
  id: string; appId: string; focused: boolean; width: number; height: number; state: Record<string, any>;
  setState(patch: Record<string, any>): void; setTitle(title: string): void; setBadge(n: number): void; close(): void;
  onBeforeClose(fn: () => boolean | Promise<boolean>): () => void;
}
export interface AppProps { win: Win; args: Args }
export type Rec<T = Record<string, any>> = T & { id: string; createdAt: number; updatedAt: number };
export interface User { id: string; username: string; displayName: string; colour: Tone; picture: string | null; createdAt: number; online?: boolean }
export interface Ref { type: string; id: string; title: string; app?: string; args?: Args }
export interface Tie { id: string; other: Ref; createdAt: number }
export interface Notice { id: string; title: string; body: string; app: string | null; args: Args | null; createdAt: number; readAt: number | null }
export interface ToastOptions { action?: { label: string; run: () => void }; tone?: 'plain' | 'good' | 'bad'; ms?: number }
/** What the shell gives to the apps. */
export interface DeskImpl {
  open(appId: string, args?: Args): void;
  toast(text: string, opts?: ToastOptions): void;
  confirm(o: { title: string; body?: ReactNode; action?: string; danger?: boolean; cancel?: string }): Promise<boolean>;
  prompt(o: { title: string; label?: string; value?: string; placeholder?: string; action?: string; select?: 'all' | 'stem'; check?: (v: string) => string | null }): Promise<string | null>;
  choose<T = string>(o: { title: string; body?: ReactNode; options: { value: T; label: string; hint?: string; icon?: string; danger?: boolean }[] }): Promise<T | null>;
  pickFile(o?: { title?: string; endings?: string[]; folder?: string; kind?: 'file' | 'folder'; action?: string }): Promise<FileNode | null>;
  pickSave(o: { title?: string; name: string; ending?: string; folder?: string }): Promise<{ parentId: string; name: string } | null>;
  apps(): Manifest[];
  appFor(node: Pick<FileNode, 'name' | 'kind' | 'mime'>): Manifest | null;
  appsFor(node: Pick<FileNode, 'name' | 'kind' | 'mime'>): Manifest[];
}
