import { dayKey, files, type FileNode } from '@rt/sdk';
import { toText } from './schema';
import { TEMPLATES } from './templates';
export async function createDoc(template = 'blank', folderId?: string): Promise<FileNode> {
  const t = TEMPLATES.find((x) => x.id === template) ?? TEMPLATES[0]; const parent = folderId || (await files.ensure('/Documents')).id; const blank = t.id === 'blank';
  const node = await files.create(parent, `${blank ? t.name : `${t.name} ${dayKey()}`}.doc`, toText(t.make())); return blank ? files.update(node.id, { meta: { ...node.meta, autoName: true } }) : node;
}
