// Проверка алгоритма ПИНФЛ на настоящем номере — локально, без вывода номера.
//   pnpm --filter @employee-registry/shared build
//   node packages/shared/scripts/check-pinfl.mjs
// Вместо цифр на экране звёздочки; номер никуда не сохраняется и не печатается.
import { analyzePinfl, PINFL_PROBLEM_MESSAGES, pinflCheckDigit } from '../dist/index.js';

const yes = (v) => (v ? 'да' : 'НЕТ');

function validDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Разбор по частям: показывает, какая гипотеза о структуре номера не подтвердилась. */
function diagnose(p) {
  console.log('\nДиагностика (номер не выводится; даты сверьте со своей датой рождения):');
  const first = Number(p[0]);
  console.log(`  1. Первая цифра от 1 до 6 (век и пол): ${yes(first >= 1 && first <= 6)}`);
  const century = { 1: 1800, 2: 1800, 3: 1900, 4: 1900, 5: 2000, 6: 2000 }[first] ?? 1900;
  const n = (i, len) => Number(p.slice(i, i + len));

  const variants = [
    ['ДДММГГ (цифры 2–7)', n(1, 2), n(3, 2), century + n(5, 2)],
    ['ГГММДД (цифры 2–7)', n(5, 2), n(3, 2), century + n(1, 2)],
    ['ММДДГГ (цифры 2–7)', n(3, 2), n(1, 2), century + n(5, 2)],
  ];
  variants.forEach(([name, d, m, y], i) => {
    const ok = validDate(y, m, d);
    const shown = ok
      ? `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`
      : 'несуществующая дата';
    console.log(`  ${i + 2}. Дата по схеме ${name}: ${shown}`);
  });
  console.log(
    `  5. Контрольная цифра по весам 7-3-1: ${yes(pinflCheckDigit(p.slice(0, 13)) === Number(p[13]))}`,
  );
  if (first >= 1 && first <= 6) {
    console.log(`  6. Пол по первой цифре: ${first % 2 === 1 ? 'мужской' : 'женский'}`);
  }
}

function report(raw) {
  const digits = raw.replace(/\D/g, '');
  const result = analyzePinfl(digits);
  if (result.ok) {
    const [y, m, d] = result.info.birthDate.split('-');
    console.log('Алгоритм подтверждён: контрольная цифра совпала.');
    console.log(
      `Дата рождения из ПИНФЛ: ${d}.${m}.${y}; пол: ${result.info.gender === 'M' ? 'мужской' : 'женский'}.`,
    );
  } else {
    console.log(`Не прошло проверку: ${PINFL_PROBLEM_MESSAGES[result.problem]}.`);
    if (digits.length === 14) diagnose(digits);
  }
}

const stdin = process.stdin;

if (!stdin.isTTY) {
  // Ввод из канала: echo 31503951234567 | node check-pinfl.mjs
  let data = '';
  stdin.setEncoding('utf8');
  stdin.on('data', (chunk) => (data += chunk));
  stdin.on('end', () => report(data));
} else {
  process.stdout.write('Введите ПИНФЛ (14 цифр): ');
  let value = '';
  const finish = () => {
    stdin.setRawMode(false);
    stdin.pause();
    process.stdout.write('\n');
    report(value);
    process.exit(0);
  };
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  stdin.on('data', (chunk) => {
    for (const ch of chunk) {
      if (ch === '\u0003' || ch === '\u001b') {
        // Ctrl+C или Esc
        stdin.setRawMode(false);
        process.stdout.write('\nОтменено.\n');
        process.exit(130);
      } else if (ch === '\r' || ch === '\n') {
        finish();
      } else if (ch === '\u007f' || ch === '\b') {
        // Backspace
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else if (/\d/.test(ch) && value.length < 14) {
        value += ch;
        process.stdout.write('*');
        // После 14-й цифры результат выводится сразу, Enter не нужен.
        if (value.length === 14) finish();
      }
    }
  });
}
