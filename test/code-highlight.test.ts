import { describe, expect, it } from 'vitest';
import { createHighlighter, type Token } from '../src/code-highlight';

/** The pieces of each line as "kind:text", so a test reads like the code. */
function run(lang: string, code: string): string[][] {
  const h = createHighlighter(lang)!;
  return code.split('\n').map((l) => h.line(l).map((t: Token) => `${t.kind}:${l.slice(t.from, t.to)}`));
}

describe('createHighlighter', () => {
  it('knows the common languages and their other names, and nothing else', () => {
    for (const l of ['sql', 'SQL', 'tsql', 'json', 'js', 'typescript', 'tsx', 'py', 'python', 'bash', 'sh', 'yaml', 'yml'])
      expect(createHighlighter(l), l).toBeDefined();
    for (const l of ['', 'brainfuck', 'markdown', 'text']) expect(createHighlighter(l), l).toBeUndefined();
  });
});

describe('SQL', () => {
  it('colours keywords whatever their case, strings, numbers and comments', () => {
    expect(run('sql', "SELECT id, name FROM t where x = 'a b' AND n >= 10 -- note")[0]).toEqual([
      'keyword:SELECT',
      'keyword:FROM',
      'keyword:where',
      "string:'a b'",
      'keyword:AND',
      'number:10',
      'comment:-- note',
    ]);
  });

  it('a doubled quote stays inside the string, and a backslash is not an escape', () => {
    expect(run('sql', "SELECT 'it''s' , 'a\\'")[0]).toEqual(['keyword:SELECT', "string:'it''s'", "string:'a\\'"]);
  });

  it('a block comment can span lines', () => {
    expect(run('sql', 'a /* one\ntwo\nthree */ SELECT 1')).toEqual([['comment:/* one'], ['comment:two'], ['comment:three */', 'keyword:SELECT', 'number:1']]);
  });

  it('does not colour a keyword or number inside a longer name, or after a dot', () => {
    expect(run('sql', 'selected col1 t2.from v2 id_3')[0]).toEqual([]);
    expect(run('sql', 'x.select 5x')[0]).toEqual([]);
  });
});

describe('other languages', () => {
  it('JSON: strings, numbers and the three words', () => {
    expect(run('json', '{"a": [1, 2.5e3, true, null, "x\\"y"]}')[0]).toEqual([
      'string:"a"',
      'number:1',
      'number:2.5e3',
      'keyword:true',
      'keyword:null',
      'string:"x\\"y"',
    ]);
  });

  it('JavaScript: comments, template strings across lines, and a keyword after a dot is not one', () => {
    expect(run('ts', 'const a = `one\ntwo ${x}` // done\nobj.delete(1)')).toEqual([
      ['keyword:const', 'string:`one'],
      ['string:two ${x}`', 'comment:// done'],
      ['number:1'],
    ]);
  });

  it('Python: # comments and triple-quoted strings that span lines', () => {
    expect(run('python', 'def f(): # hi\n    """doc\n    more"""\n    return 1')).toEqual([
      ['keyword:def', 'comment:# hi'],
      ['string:"""doc'],
      ['string:    more"""'],
      ['keyword:return', 'number:1'],
    ]);
  });

  it('shell and YAML: a # starts a comment only at the start or after a space', () => {
    expect(run('bash', 'echo a#b # real\nif x; then')).toEqual([
      ['keyword:echo', 'comment:# real'],
      ['keyword:if', 'keyword:then'],
    ]);
    expect(run('yaml', 'name: "x" # c\nok: true')).toEqual([['string:"x"', 'comment:# c'], ['keyword:true']]);
  });

  it('an unclosed plain string ends with its line and does not colour the next one', () => {
    expect(run('json', '"open\n"next"')).toEqual([['string:"open'], ['string:"next"']]);
  });

  it('is the same however many times a block is read', () => {
    const code = "SELECT 1 /* a\nb */ -- c\n'x'";
    expect(run('sql', code)).toEqual(run('sql', code));
  });
});
