import { queryRows } from './sql.js';

const fake = (result: unknown) => ({ query: () => Promise.resolve(result) }) as never;

describe('queryRows', () => {
  it('SELECT и INSERT: строки как есть', async () => {
    expect(await queryRows(fake([{ id: 1 }, { id: 2 }]), 'SELECT')).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('UPDATE ... RETURNING: из пары [строки, количество] берёт строки', async () => {
    expect(await queryRows(fake([[{ id: 1 }], 1]), 'UPDATE')).toEqual([{ id: 1 }]);
    expect(await queryRows(fake([[], 0]), 'UPDATE')).toEqual([]);
  });

  it('пустой результат', async () => {
    expect(await queryRows(fake([]), 'SELECT')).toEqual([]);
  });
});
