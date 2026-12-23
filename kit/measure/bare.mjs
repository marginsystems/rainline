import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const root = process.argv[2], files = process.argv.slice(3), ts = createRequire(import.meta.url)(process.env.TSLIB);
const plain = new Set(['0', '1', '2', '3', '4', '0.5', '-1', '16', '8', '6', '9', '12', '255', '360', '180', '1000', '100', '60', '1e-6', '1e-9', '0x808080']);
const rows = [];
for (const file of files) {
  const text = readFileSync(join(root, file), 'utf8'), source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), found = [];
  const visit = (node, inside) => {
    const here = inside || ts.isFunctionLike(node) && node.body !== undefined;
    if (here && ts.isNumericLiteral(node) && !plain.has(node.getText())) found.push([source.getLineAndCharacterOfPosition(node.getStart()).line + 1, node.getText()]);
    if (here && (ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))) {
      for (const m of (node.text ?? '').matchAll(/(?<![\w.])(\d+\.\d+)(?![\w.])/g)) if (!['0.0', '1.0', '2.0', '0.5', '3.0', '4.0'].includes(m[1])) found.push([source.getLineAndCharacterOfPosition(node.getStart()).line + 1, `glsl ${m[1]}`]);
    }
    ts.forEachChild(node, (child) => visit(child, here));
  };
  visit(source, false);
  if (found.length) rows.push([found.length, file, found]);
}
rows.sort((a, b) => b[0] - a[0]);
for (const [n, file, found] of rows) console.log(String(n).padStart(4), file, found.slice(0, 14).map(([line, t]) => `${line}:${t}`).join(' '));
