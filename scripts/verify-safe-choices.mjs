// Verification script for safeChoices reform
import { generateQuestionSet } from '../server/game-logic.mjs';

const SUBJECTS = ['math', 'english', 'chinese', 'science', 'logic'];
const USERS = Number(process.env.VERIFY_USERS || 30);
const DAYS = Number(process.env.VERIFY_DAYS || 5);
const GRADES = (process.env.VERIFY_GRADES || '1,2,3,4,5,6').split(',').map(Number);
const DIFFICULTIES = (process.env.VERIFY_DIFFS || '1,2,3').split(',').map(Number);
const COUNT = Number(process.env.VERIFY_COUNT || 5);

function pad(s, n) { return String(s).padEnd(n); }

const today = new Date('2026-05-23');
const stats = {};
const examples = {};
for (const subject of SUBJECTS) {
  stats[subject] = { total: 0, four: 0, three: 0, two: 0, other: 0, errors: 0 };
  examples[subject] = [];
}

for (let u = 0; u < USERS; u++) {
  const userId = 'verify-user-' + u;
  for (let d = 0; d < DAYS; d++) {
    const dt = new Date(today);
    dt.setDate(today.getDate() + d);
    const date = dt.toISOString().slice(0, 10);
    for (const grade of GRADES) {
      for (const difficulty of DIFFICULTIES) {
        for (const subject of SUBJECTS) {
          try {
            const set = generateQuestionSet({ userId, grade, age: grade + 6, subject, difficulty, count: COUNT, date });
            for (const q of set) {
              const len = q.choices.length;
              stats[subject].total++;
              if (len === 4) stats[subject].four++;
              else if (len === 3) stats[subject].three++;
              else if (len === 2) stats[subject].two++;
              else stats[subject].other++;
              if (len < 4 && examples[subject].length < 3) {
                examples[subject].push({ id: q.id, prompt: q.prompt, choices: q.choices, answer: q.answer, kp: q.knowledgePoint });
              }
            }
          } catch (err) {
            stats[subject].errors++;
          }
        }
      }
    }
  }
}

console.log('='.repeat(78));
console.log('safeChoices Verification — Choice Count Distribution');
console.log('USERS=' + USERS + ' DAYS=' + DAYS + ' GRADES=' + GRADES.join(',') + ' DIFFS=' + DIFFICULTIES.join(',') + ' COUNT=' + COUNT);
console.log('='.repeat(78));
console.log(pad('Subject', 12), pad('Total', 8), pad('=4', 8), pad('=3', 6), pad('=2', 6), pad('other', 6), pad('errors', 7), pad('4-pct', 8));
for (const subject of SUBJECTS) {
  const s = stats[subject];
  const pct = s.total ? ((s.four / s.total) * 100).toFixed(2) + '%' : 'n/a';
  console.log(pad(subject, 12), pad(s.total, 8), pad(s.four, 8), pad(s.three, 6), pad(s.two, 6), pad(s.other, 6), pad(s.errors, 7), pad(pct, 8));
}
console.log('='.repeat(78));
console.log('Examples of <4-choice questions (up to 3 per subject):');
for (const subject of SUBJECTS) {
  if (!examples[subject].length) continue;
  console.log('\n[' + subject + ']');
  for (const ex of examples[subject]) {
    console.log('  kp=' + ex.kp + ', len=' + ex.choices.length);
    console.log('    prompt: ' + ex.prompt);
    console.log('    choices: ' + JSON.stringify(ex.choices));
    console.log('    answer: ' + ex.answer);
  }
}
