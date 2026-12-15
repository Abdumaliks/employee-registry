import { describe, expect, it } from 'vitest';
import { dictionaryOptions, fieldId, formatPhoneInput } from './field-utils.ts';

describe('formatPhoneInput', () => {
  it.each([
    ['', ''],
    ['9', '+998 9'],
    ['901', '+998 90 1'],
    ['901234567', '+998 90 123-45-67'],
    ['+998 90 123 45 67', '+998 90 123-45-67'],
    ['998901234567', '+998 90 123-45-67'],
    ['90123456789999', '+998 90 123-45-67'],
  ])('«%s» -> «%s»', (input, expected) => {
    expect(formatPhoneInput(input)).toBe(expected);
  });
});

describe('dictionaryOptions', () => {
  const items = [
    { id: 1, code: 'A', name: 'Активный', isActive: true, sortOrder: 1 },
    { id: 2, code: 'B', name: 'Старый', isActive: false, sortOrder: 2 },
  ];

  it('неактивные значения не предлагаются', () => {
    expect(dictionaryOptions(items).map((o) => o.value)).toEqual([1]);
  });

  it('но текущее значение анкеты показывается с пометкой', () => {
    expect(dictionaryOptions(items, 2)).toEqual([
      { value: 1, label: 'Активный' },
      { value: 2, label: 'Старый (не используется)' },
    ]);
  });
});

describe('fieldId', () => {
  it('путь поля -> id элемента для перехода из сводки ошибок', () => {
    expect(fieldId('document.series')).toBe('field-document-series');
    expect(fieldId('education.0.levelId')).toBe('field-education-0-levelId');
  });
});
