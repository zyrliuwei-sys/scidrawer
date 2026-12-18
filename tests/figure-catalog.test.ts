import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  artwork,
  assemblePrompt,
  catalogPaths,
  categories,
  exampleIds,
  examples,
  findExample,
  toolIds,
  toolPath,
  tools,
} from '../src/content/figure-catalog';
import { readOrigin } from '../src/lib/figure-events';

test('published examples resolve to a real tool, local image, source and adjacent templates', () => {
  assert.equal(new Set(catalogPaths).size, catalogPaths.length);
  assert.deepEqual(
    new Set(exampleIds.flatMap((id) => [...examples[id].categories])),
    new Set(categories)
  );
  assert.ok(examples.delivery.categories.includes('drug'));
  assert.ok(examples.delivery.categories.includes('abstracts'));
  for (const id of exampleIds) {
    const item = examples[id];
    assert.equal(findExample(item.slug), id);
    assert.ok(existsSync('public' + artwork(id).src));
    assert.equal(new URL(item.source[1]).protocol, 'https:');
    assert.ok(
      tools[item.tools[0]].examples.some((i) => i === id),
      id
    );
    assert.ok(new Set(item.related).size >= 3);
    for (const related of item.related)
      assert.ok(related !== id && Object.hasOwn(examples, related));
  }
  assert.equal(findExample('not-published'), undefined);
  for (const tool of toolIds) {
    assert.ok(existsSync('src/routes' + toolPath(tool) + '.tsx'));
    assert.ok(existsSync('src/content/posts/' + tools[tool].guide + '.en.mdx'));
    assert.ok(new Set(tools[tool].examples).size >= 3);
  }
});

for (const locale of ['en', 'zh']) {
  test(
    locale + ' has distinct page copy, guided fields and reusable prompts',
    () => {
      const messages = JSON.parse(
        readFileSync('messages/' + locale + '.json', 'utf8')
      );
      const required = (key: string) => {
        assert.ok(messages[key]?.trim(), key);
        return messages[key];
      };
      const titles: string[] = [];
      for (const tool of toolIds) {
        for (const key of [
          'name',
          'description',
          'placeholder',
          'action',
          'instruction',
          'step1',
          'step2',
          'step3',
          'q1',
          'q2',
          'q3',
          'q4',
          'a1',
          'a2',
          'a3',
          'a4',
        ])
          required('fig.' + tool + '.' + key);
        for (const key of tools[tool].fields) required('fig.fields.' + key);
        titles.push(required('fig.' + tool + '.title'));
      }
      for (const id of exampleIds) {
        for (const key of ['description', 'alt', 'prompt', 'reading', 'check'])
          required('fig.case.' + id + '.' + key);
        titles.push(required('fig.case.' + id + '.name'));
      }
      assert.equal(new Set(titles).size, titles.length);
    }
  );
}

test('guided assembly omits empty entries and preserves terminology and order', () => {
  assert.equal(assemblePrompt('Draw', [['A', '  ']]), '');
  assert.equal(
    assemblePrompt('Draw', [
      ['Start', ' L-α '],
      ['Relay', ''],
      ['Output', 'F?'],
    ]),
    'Draw\nStart — L-α\nOutput — F?'
  );
});

test('only known public identifiers survive reading a draft for analytics', () => {
  assert.equal(readOrigin({ tool: 'private text' }), undefined);
  assert.deepEqual(
    readOrigin({ tool: 'drug', example: '__proto__', prompt: 'private' }),
    { tool: 'drug', example: undefined }
  );
  assert.deepEqual(
    readOrigin({ tool: 'drug', example: 'delivery', other: 'private' }),
    { tool: 'drug', example: 'delivery' }
  );
});
