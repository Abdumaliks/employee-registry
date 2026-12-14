import { describe, expect, it } from 'vitest';
import { collapseSpaces, detectScript, isValidPersonName, normalizePersonName } from './text.js';

describe('normalizePersonName', () => {
  it.each([
    ['  иванов  ', 'Иванов'],
    ['ИВАНОВ', 'Иванов'],
    ['иванов - петров', 'Иванов-Петров'],
    ['abdulla   o‘g‘li', "Abdulla O'g'li"],
    ['ma’rufov', "Ma'rufov"],
    ['МакДональд', 'МакДональд'],
    ['ўринбоев', 'Ўринбоев'],
  ])('«%s» -> «%s»', (input, expected) => {
    expect(normalizePersonName(input)).toBe(expected);
  });
});

describe('isValidPersonName', () => {
  it.each(['Иванов', 'Иванов-Петров', "O'g'li", 'Abdulla Ogli', 'Ғуломов', 'Ёлкин'])(
    '«%s» допустимо',
    (v) => {
      expect(isValidPersonName(v)).toBe(true);
    },
  );

  it.each([
    'Иванов1',
    'Ivan_ov',
    '-Иванов',
    'Иванов-',
    'Иванов--Петров',
    "Ma''ruf",
    'Ива нов!',
    '',
  ])('«%s» недопустимо', (v) => {
    expect(isValidPersonName(v)).toBe(false);
  });
});

describe('detectScript', () => {
  it('различает алфавиты', () => {
    expect(detectScript('Иванов')).toBe('cyrillic');
    expect(detectScript('Ivanov')).toBe('latin');
    expect(detectScript('---')).toBe('none');
  });

  it('ловит латинскую «c» в кириллическом слове', () => {
    expect(detectScript('Петрoв')).toBe('mixed'); // «o» — латинская
  });
});

describe('collapseSpaces', () => {
  it('схлопывает пробелы, табуляции и неразрывные пробелы', () => {
    expect(collapseSpaces(' a \t b  c ')).toBe('a b c');
  });
});
