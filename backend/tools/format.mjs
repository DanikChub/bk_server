import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import prettier from 'prettier';
import ts from 'typescript';

const checkOnly = process.argv.includes('--check');
const files = [];

for (const directory of ['src', 'test', 'tools', 'docs']) {
  for (const name of await readdir(directory, { recursive: true })) {
    if (name.endsWith('.ts') || name.endsWith('.mjs') || name.endsWith('.md')) {
      files.push(resolve(directory, name));
    }
  }
}

for (const name of await readdir('.')) {
  if (name.endsWith('.json') || name.endsWith('.md')) {
    files.push(resolve(name));
  }
}

// Prettier preserves existing line breaks between property decorators, but
// keeps compact decorators compact. Normalize those breaks and class spacing
// first so the same readable style is enforced by both --write and --check.
function normalizeTypeScript(source) {
  const ast = ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true);
  const edits = [];

  for (let index = 1; index < ast.statements.length; index++) {
    const previous = ast.statements[index - 1];
    const current = ast.statements[index];
    const needsSeparation =
      ts.isClassDeclaration(current) ||
      ts.isInterfaceDeclaration(current) ||
      ts.isFunctionDeclaration(current);
    const spacing = source.slice(previous.end, current.getStart(ast));

    if (needsSeparation && !/\n\s*\n/.test(spacing)) {
      edits.push({ start: previous.end, end: previous.end, text: '\n' });
    }
  }

  function visit(node) {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      for (let index = 1; index < node.members.length; index++) {
        const previous = node.members[index - 1];
        const current = node.members[index];
        const spacing = source.slice(previous.end, current.getStart(ast));

        if (!/\n\s*\n/.test(spacing)) {
          edits.push({ start: previous.end, end: previous.end, text: '\n' });
        }
      }
    }

    if (ts.isPropertyDeclaration(node)) {
      for (const decorator of ts.getDecorators(node) ?? []) {
        const spacing = source.slice(decorator.end).match(/^[ \t]*/)[0];
        const nextPosition = decorator.end + spacing.length;

        if (!['\n', '\r'].includes(source[nextPosition])) {
          edits.push({
            start: decorator.end,
            end: nextPosition,
            text: '\n',
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(ast);

  for (const edit of edits.sort((first, second) => second.start - first.start)) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }

  return source;
}

let mismatches = 0;

for (const file of files.sort()) {
  const info = await prettier.getFileInfo(file, { ignorePath: '.prettierignore' });

  if (info.ignored) {
    continue;
  }

  const original = await readFile(file, 'utf8');
  const normalized = file.endsWith('.ts') ? normalizeTypeScript(original) : original;
  const options = await prettier.resolveConfig(file);
  const formatted = await prettier.format(normalized, { ...options, filepath: file });

  if (formatted === original) {
    continue;
  }

  if (checkOnly) {
    console.error(`Formatting required: ${file}`);
    mismatches++;
  } else {
    await writeFile(file, formatted);
  }
}

if (mismatches > 0) {
  process.exitCode = 1;
} else {
  console.log(checkOnly ? 'Code style checks passed.' : 'Backend formatting complete.');
}
