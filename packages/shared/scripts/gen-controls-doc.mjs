// Генерирует docs/CONTROLS.md из каталога правил (src/employee/catalog.ts).
//   pnpm --filter @employee-registry/shared docs:controls
import { writeFileSync } from 'node:fs';
import { EMPLOYEE_RULES } from '../dist/index.js';

const LEVEL = { form: 'форма', api: 'API', db: 'БД' };
const SECTIONS = [
  [
    'L',
    'Логический контроль',
    'Согласованность реквизитов между собой. Код один для формы и API: `packages/shared/src/employee/rules.ts`.',
  ],
  [
    'S',
    'Контроль, требующий базы данных',
    'Уникальность и ссылки на другие анкеты. Проверяется сервером и ограничениями БД.',
  ],
  ['W', 'Предупреждения', 'Не блокируют сохранение, но обращают внимание на вероятную ошибку.'],
];
const esc = (s) => s.replace(/\|/g, '\\|');

let md = `# Контроль данных анкеты

> Файл создан автоматически из \`packages/shared/src/employee/catalog.ts\`.
> Не редактируйте его вручную: \`pnpm --filter @employee-registry/shared docs:controls\`.

Контроль выполняется на трёх уровнях:

1. **Форма** — мгновенная подсказка при вводе.
2. **API** — та же проверка на сервере: данные из обхода формы не пройдут.
3. **БД** — ограничения \`NOT NULL\`, \`CHECK\`, \`UNIQUE\`, \`FOREIGN KEY\`: даже прямая запись в базу не сохранит некорректные данные.

## Реквизитный контроль

Формат каждого поля (обязательность, длина, алфавит, маска, существование даты, контрольная цифра ПИНФЛ)
описан в \`packages/shared/src/employee/schema.ts\` и \`fields.ts\`. Перед проверкой значения нормализуются:
лишние пробелы, регистр ФИО, единый апостроф, телефон в формате E.164, e-mail в нижнем регистре.
`;

for (const [prefix, title, intro] of SECTIONS) {
  const rules = EMPLOYEE_RULES.filter((r) => r.id.startsWith(prefix));
  md += `\n## ${title}\n\n${intro}\n\n| № | Правило | Поля | Основание | Где проверяется |\n|---|---|---|---|---|\n`;
  for (const r of rules) {
    md += `| ${r.id} | ${esc(r.title)} | ${r.fields.map((f) => '`' + f + '`').join(', ')} | ${esc(r.basis ?? '—')} | ${r.levels.map((l) => LEVEL[l]).join(', ')} |\n`;
  }
}

md += `\nВсего правил: ${EMPLOYEE_RULES.length}. Каждое правило покрыто тестами: \`packages/shared/src/employee/rules.spec.ts\`.\n`;

const out = new URL('../../../docs/CONTROLS.md', import.meta.url);
writeFileSync(out, md);
console.log(`docs/CONTROLS.md: ${EMPLOYEE_RULES.length} правил`);
