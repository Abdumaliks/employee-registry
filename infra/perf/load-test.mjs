// Нагрузочный прогон через nginx: параллельные клиенты, смесь запросов кадровика.
//   node infra/perf/load-test.mjs [baseUrl] [секунд] [клиентов]
//   PERF_ONLY=<часть названия сценария> — только выбранные сценарии
// Без зависимостей: встроенный fetch Node 22.
const [base = 'http://localhost:8090', seconds = '30', clients = '20'] = process.argv.slice(2);
const user = process.env.PERF_USER ?? 'kadrovik';
const password = process.env.PERF_PASSWORD ?? 'Otdel-Kadrov-2026';

const login = await fetch(`${base}/api/v1/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: user, password }),
});
if (!login.ok) throw new Error(`Вход не удался: ${login.status}`);
const { accessToken } = await login.json();
const headers = { Authorization: `Bearer ${accessToken}` };

const ids = (
  await (
    await fetch(`${base}/api/v1/employees?limit=100&sort=createdAt&order=desc`, { headers })
  ).json()
).items.map((i) => i.id);
// Синтетические анкеты: 20 фамилий × 10 имён, каждая фамилия — 5% таблицы (худший случай).
// Редкие значения — отчества из демо-анкет (единицы совпадений, как у реальной фамилии).
const frequent = ['каримов', 'рахимова', 'юсупов азиз', 'турсунов'];
const rare = ['сергеевна', 'бахтиёровна', 'тахирович', 'абдуллаевич'];

// Смесь запросов кадровика: поиск, фильтры, открытие анкеты.
const scenarios = {
  'ФИО: редкое значение': (n) => `/api/v1/employees?q=${encodeURIComponent(rare[n % rare.length])}`,
  'ФИО: частое значение (5% таблицы)': (n) =>
    `/api/v1/employees?q=${encodeURIComponent(frequent[n % frequent.length])}`,
  'табельный номер': (n) =>
    `/api/v1/employees?q=${String(1 + ((n * 7919) % 999999)).padStart(6, '0')}`,
  'подразделение + статус': () =>
    '/api/v1/employees?departmentId=2&statusId=1&sort=hireDate&order=desc',
  'дата приёма + сортировка': () =>
    '/api/v1/employees?hireDateFrom=2015-01-01&hireDateTo=2015-12-31&sort=hireDate',
  'открытие анкеты': (n) => `/api/v1/employees/${ids[n % ids.length]}`,
};
// PERF_ONLY="табельный" — прогнать только сценарии, в названии которых есть эта строка.
const names_ = Object.keys(scenarios).filter(
  (k) => !process.env.PERF_ONLY || k.includes(process.env.PERF_ONLY),
);
const timings = Object.fromEntries(names_.map((k) => [k, []]));
let errors = 0;
let requests = 0;
const deadline = Date.now() + Number(seconds) * 1000;

async function client(id) {
  let n = id;
  while (Date.now() < deadline) {
    const name = names_[n % names_.length];
    const started = performance.now();
    const res = await fetch(base + scenarios[name](n), { headers });
    await res.arrayBuffer();
    timings[name].push(performance.now() - started);
    requests++;
    if (!res.ok) errors++;
    n++;
  }
}

const started = Date.now();
await Promise.all(Array.from({ length: Number(clients) }, (_, i) => client(i)));
const elapsed = (Date.now() - started) / 1000;

const pct = (arr, p) =>
  arr.toSorted((a, b) => a - b)[Math.min(arr.length - 1, Math.floor((arr.length * p) / 100))] ?? 0;
console.log(
  `Клиентов: ${clients}, длительность: ${elapsed.toFixed(1)} с, запросов: ${requests}, ошибок: ${errors}`,
);
console.log(`Пропускная способность: ${(requests / elapsed).toFixed(0)} запросов/с`);
console.log('| Сценарий | Запросов | p50, мс | p95, мс | p99, мс |');
console.log('|---|---|---|---|---|');
for (const name of names_) {
  const t = timings[name];
  console.log(
    `| ${name} | ${t.length} | ${pct(t, 50).toFixed(0)} | ${pct(t, 95).toFixed(0)} | ${pct(t, 99).toFixed(0)} |`,
  );
}
