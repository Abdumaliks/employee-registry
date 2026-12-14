import { describe, expect, it } from 'vitest';
import { makeValidEmployee } from '../testing/fixtures.js';
import { validateEmployee } from './validate.js';
import { ctx, errorsOf, messagesOf } from './test-helpers.js';

const doc = makeValidEmployee().document;
const address = makeValidEmployee().registrationAddress;

describe('анкета: эталон', () => {
  it('корректная анкета проходит все проверки без ошибок и предупреждений', () => {
    const result = validateEmployee(makeValidEmployee(), ctx);
    expect(result).toMatchObject({ ok: true, warnings: [] });
  });

  it('нормализует значения перед сохранением', () => {
    const result = validateEmployee(
      makeValidEmployee({
        lastName: '  каримов ',
        mobilePhone: '90 123 45 67',
        personalEmail: ' Aziz.Karimov@Example.COM ',
        salary: '25 000 000,5',
        inn: '512 345 678',
        note: '   ',
      }),
      ctx,
    );
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.data).toMatchObject({
      lastName: 'Каримов',
      mobilePhone: '+998901234567',
      personalEmail: 'aziz.karimov@example.com',
      salary: '25000000.50',
      inn: '512345678',
      note: null,
    });
  });

  it('отклоняет неизвестные поля (защита от подмены служебных полей)', () => {
    const input = { ...makeValidEmployee(), personnelNumber: '000001', id: 'x' };
    const result = validateEmployee(input, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.map((e) => e.code)).toContain('unrecognized_keys');
  });

  it('логические правила не запускаются, пока поля не прошли проверку формата', () => {
    // 30 февраля не должно доходить до сравнения дат в правилах.
    expect(errorsOf({ birthDate: '1995-02-30', hireDate: '2026-13-01' })).toEqual([
      'custom@birthDate',
      'custom@hireDate',
    ]);
  });

  it('все сообщения об ошибках — на русском', () => {
    const result = validateEmployee({}, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThan(20);
      for (const e of result.errors) expect(e.message).toMatch(/[А-Яа-яЁё]/);
    }
  });
});

describe('реквизитный контроль', () => {
  it.each([
    [{ lastName: '' }, 'custom@lastName'],
    [{ lastName: 'К' }, 'too_small@lastName'],
    [{ lastName: 'Каримов2' }, 'custom@lastName'],
    [{ lastName: 'Kaримов' }, 'custom@lastName'],
    [{ firstName: 'А'.repeat(51) }, 'too_big@firstName'],
    [{ birthDate: '1995-02-30' }, 'custom@birthDate'],
    [{ birthDate: '15.03.1995' }, 'custom@birthDate'],
    [{ pinfl: '123' }, 'custom@pinfl'],
    [{ inn: '12345' }, 'invalid_format@inn'],
    [{ mobilePhone: '123' }, 'custom@mobilePhone'],
    [{ personalEmail: 'не почта' }, 'invalid_format@personalEmail'],
    [{ childrenCount: -1 }, 'too_small@childrenCount'],
    [{ childrenCount: 1.5 }, 'invalid_type@childrenCount'],
    [{ salary: '0' }, 'custom@salary'],
    [{ salary: 'много' }, 'invalid_format@salary'],
    [{ probationMonths: 7 }, 'too_big@probationMonths'],
    [{ genderId: 0 }, 'too_small@genderId'],
    [{ managerId: 'не-uuid' }, 'invalid_format@managerId'],
    [{ document: { ...doc, series: 'А А' } }, 'invalid_format@document.series'],
    [{ document: { ...doc, issueDate: '2020-13-01' } }, 'custom@document.issueDate'],
    [
      { registrationAddress: { ...address, postalCode: '1000' } },
      'invalid_format@registrationAddress.postalCode',
    ],
    [{ bank: { bankId: 1, accountNumber: '123' } }, 'custom@bank.accountNumber'],
    [{ education: [] }, 'too_small@education'],
    [{ emergencyContacts: [] }, 'too_small@emergencyContacts'],
  ])('%j -> %s', (overrides, expected) => {
    expect(errorsOf(overrides)).toContain(expected);
  });

  it('называет поле в сообщении', () => {
    expect(messagesOf({ birthPlace: '' })).toContain('Заполните поле «Место рождения»');
    expect(messagesOf({ genderId: undefined })).toContain('Выберите значение в поле «Пол»');
  });

  it('пустая строка в необязательном поле — это «не заполнено», а не ошибка', () => {
    expect(errorsOf({ extraPhone: '', workEmail: '', inn: '' })).toEqual([]);
  });
});
