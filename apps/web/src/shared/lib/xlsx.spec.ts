import { describe, expect, it } from 'vitest';
import { buildXlsx, columnLetter, crc32, escapeXml, sanitizeSheetName } from './xlsx.ts';

describe('xlsx', () => {
  it('буквы столбцов', () => {
    expect(columnLetter(0)).toBe('A');
    expect(columnLetter(25)).toBe('Z');
    expect(columnLetter(26)).toBe('AA');
  });
  it('crc32 — эталонное значение', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('экранирование XML и запрещённые символы', () => {
    expect(escapeXml('a<b>&"\'\u0001')).toBe('a&lt;b&gt;&amp;&quot;&apos;');
  });
  it('имя листа по правилам Excel', () => {
    expect(sanitizeSheetName('Анкеты: отдел/кадров')).toBe('Анкеты  отдел кадров');
    expect(sanitizeSheetName('history')).toBe('history 1');
  });
  it('книга — zip с листом, шапкой, датой без времени и автофильтром', () => {
    const bytes = buildXlsx(
      [{ name: 'Иванов <Тимур>', born: new Date(2003, 2, 8), salary: 12000000 }],
      [
        { title: 'ФИО', value: (r) => r.name },
        { title: 'Дата рождения', value: (r) => r.born },
        { title: 'Оклад', value: (r) => r.salary },
      ],
      'Анкеты',
    );
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('xl/worksheets/sheet1.xml');
    expect(text).toContain('Иванов &lt;Тимур&gt;');
    expect(text).toContain('<autoFilter ref="A1:C2"/>');
    expect(text).toContain('s="4"'); // дата без времени — стиль dd.mm.yyyy
    expect(text).toContain('<v>12000000</v>');
  });
});
