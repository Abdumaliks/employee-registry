// Нагрузочный прогон через nginx: параллельные клиенты, смесь запросов кадровика.
//   node infra/perf/load-test.mjs [baseUrl] [секунд] [клиентов]
//   PERF_ONLY=<часть названия сценария> — только выбранные сценарии
// Без зависимостей: встроенный fetch Node 22.
const [base = 'http://localhost:8090', seconds = '30', clients = '20'] = process.argv.slice(2);
const user = process.env.PERF_USER ?? 'kadrovik';
const password = process.env.PERF_PASSWORD ?? 'Otdel-Kadrov-2026';
const clientCount = Number(clients);

const login = await fetch(`${base}/api/v1/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: user, password }),
});
if (!login.ok) throw new Error(`Вход не удался: ${login.status}`);
const { accessToken } = await login.json();
const headers = { Authorization: `Bearer ${accessToken}` };

async function getJson(path) {
  const res = await fetch(base + path, { headers });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const ids = (await getJson('/api/v1/employees?limit=100&sort=createdAt&order=desc')).items.map(
  (i) => i.id,
);
// Сохранять можно только демо-анкеты: синтетические проходят ограничения БД, но не полный
// контроль (вымышленные ПИНФЛ). Демо-анкеты — табельные номера 000001–000200.
const demoIds = [];
for (let cursor = ''; demoIds.length < 200;) {
  const page = await getJson(
    `/api/v1/employees?limit=100&sort=personnelNumber${cursor ? `&cursor=${cursor}` : ''}`,
  );
  demoIds.push(...page.items.map((i) => i.id));
  if (!page.nextCursor) break;
  cursor = page.nextCursor;
}

// Синтетические анкеты: 20 фамилий × 10 имён, каждая фамилия — 5% таблицы (худший случай).
// Редкие значения — отчества из демо-анкет (единицы совпадений, как у реальной фамилии).
const frequent = ['каримов', 'рахимова', 'юсупов азиз', 'турсунов'];
const rare = ['сергеевна', 'бахтиёровна', 'тахирович', 'абдуллаевич'];

const get = (path) => () => fetch(base + path, { headers });

/**
 * Сохранение: открыть анкету и сохранить её с номером версии (If-Match), как кадровик.
 * У каждого клиента свои анкеты — конфликтов версий между клиентами нет.
 * Замеряется только сохранение (PUT): полная проверка, транзакция, журнал с разницей.
 */
async function save(n, client) {
  const own = demoIds.filter((_, i) => i % clientCount === client);
  const id = own[n % own.length];
  const view = await getJson(`/api/v1/employees/${id}`);
  const started = performance.now();
  const res = await fetch(`${base}/api/v1/employees/${id}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': `"${view.version}"` },
    body: JSON.stringify(view.data),
  });
  return { res, started };
}

// Смесь запросов кадровика: поиск, фильтры, открытие и сохранение анкеты.
const scenarios = {
  'ФИО: редкое значение': (n) =>
    get(`/api/v1/employees?q=${encodeURIComponent(rare[n % rare.length])}`)(),
  'ФИО: частое значение (5% таблицы)': (n) =>
    get(`/api/v1/employees?q=${encodeURIComponent(frequent[n % frequent.length])}`)(),
  'табельный номер': (n) =>
    get(`/api/v1/employees?q=${String(1 + ((n * 7919) % 999999)).padStart(6, '0')}`)(),
  'подразделение + статус': get(
    '/api/v1/employees?departmentId=2&statusId=1&sort=hireDate&order=desc',
  ),
  'дата приёма + сортировка': get(
    '/api/v1/employees?hireDateFrom=2015-01-01&hireDateTo=2015-12-31&sort=hireDate',
  ),
  'открытие анкеты': (n) => get(`/api/v1/employees/${ids[n % ids.length]}`)(),
  'сохранение анкеты': save,
};
const names = Object.keys(scenarios).filter(
  (k) => !process.env.PERF_ONLY || k.includes(process.env.PERF_ONLY),
);
const timings = Object.fromEntries(names.map((k) => [k, []]));
const failures = {};
let requests = 0;
const deadline = Date.now() + Number(seconds) * 1000;

async function client(id) {
  let n = id;
  while (Date.now() < deadline) {
    const name = names[n % names.length];
    const started = performance.now();
    const result = await scenarios[name](n, id);
    const { res, started: opStarted = started } =
      result instanceof Response ? { res: result } : result;
    await res.arrayBuffer();
    timings[name].push(performance.now() - opStarted);
    requests++;
    if (!res.ok) failures[`${name}: ${res.status}`] = (failures[`${name}: ${res.status}`] ?? 0) + 1;
    n++;
  }
}

const started = Date.now();
await Promise.all(Array.from({ length: clientCount }, (_, i) => client(i)));
const elapsed = (Date.now() - started) / 1000;

const errors = Object.values(failures).reduce((a, b) => a + b, 0);
const pct = (arr, p) =>
  arr.toSorted((a, b) => a - b)[Math.min(arr.length - 1, Math.floor((arr.length * p) / 100))] ?? 0;
console.log(
  `Клиентов: ${clients}, длительность: ${elapsed.toFixed(1)} с, запросов: ${requests}, ошибок: ${errors}`,
);
if (errors > 0) console.log('Ошибки:', failures);
console.log(`Пропускная способность: ${(requests / elapsed).toFixed(0)} запросов/с`);
console.log('| Сценарий | Запросов | p50, мс | p95, мс | p99, мс |');
console.log('|---|---|---|---|---|');
for (const name of names) {
  const t = timings[name];
  console.log(
    `| ${name} | ${t.length} | ${pct(t, 50).toFixed(0)} | ${pct(t, 95).toFixed(0)} | ${pct(t, 99).toFixed(0)} |`,
  );
}
