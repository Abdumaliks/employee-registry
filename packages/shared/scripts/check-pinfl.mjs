// Проверка алгоритма ПИНФЛ на настоящем номере — локально, без вывода номера.
//   pnpm --filter @employee-registry/shared build
//   node packages/shared/scripts/check-pinfl.mjs
// Номер вводится скрыто, никуда не сохраняется и не печатается.
import { createInterface } from 'node:readline';
import { analyzePinfl, PINFL_PROBLEM_MESSAGES } from '../dist/index.js';

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const write = rl._writeToOutput.bind(rl);
let hidden = false;
rl._writeToOutput = (s) => (hidden ? undefined : write(s));

process.stdout.write('Введите ПИНФЛ (ввод скрыт): ');
hidden = true;
rl.question('', (answer) => {
  hidden = false;
  rl.close();
  process.stdout.write('\n');
  const result = analyzePinfl(answer.replace(/\D/g, ''));
  if (result.ok) {
    const [y, m, d] = result.info.birthDate.split('-');
    console.log('Алгоритм подтверждён: контрольная цифра совпала.');
    console.log(
      `Дата рождения из ПИНФЛ: ${d}.${m}.${y}; пол: ${result.info.gender === 'M' ? 'мужской' : 'женский'}.`,
    );
  } else {
    console.log(`Не прошло проверку: ${PINFL_PROBLEM_MESSAGES[result.problem]}.`);
  }
});
