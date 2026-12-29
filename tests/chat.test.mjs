// Tests of the questions to the page. Run: node --test tests/chat.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ask } from '../extension/chat.js';

// A page that gives these answers, one after the other. The clock runs as fast as needed.
function page(t, ...answers) {
  const questions = [];
  globalThis.chrome = {
    tabs: {
      sendMessage: async (...question) => {
        questions.push(question);
        return answers[questions.length - 1];
      },
    },
  };
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (action, ms) => {
    now += ms;
    queueMicrotask(action);
  });
  return { questions, time: () => now };
}

test('a lost answer is asked for again, with the same details', async (t) => {
  const { questions } = page(t, undefined, undefined, { id: 'a' });
  let hints = 0;
  assert.deepEqual(await ask(7, 'start', { id: 'a' }, () => (hints += 1)), { id: 'a' });
  assert.deepEqual(questions, Array(3).fill([7, { type: 'start', id: 'a' }, { frameId: 0 }]));
  assert.equal(hints, 2);
});

test('an empty answer is an answer', async (t) => {
  const { questions } = page(t, null);
  assert.equal(await ask(7, 'cancel'), null);
  assert.equal(questions.length, 1);
});

test('after 10 seconds without an answer there is a clear message', async (t) => {
  const { questions, time } = page(t);
  await assert.rejects(ask(7, 'state'), { message: 'The Muse page didn’t answer. Nothing was saved. Please try again.' });
  assert.equal(time(), 10_000);
  assert.ok(questions.length > 5 && questions.length < 15, `${questions.length} questions`);
});
