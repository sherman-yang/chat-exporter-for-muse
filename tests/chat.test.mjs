// Tests of the questions to the page. Run: node --test tests/chat.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ask } from '../extension/chat.js';

// A page that gives these answers, one after the other.
function page(...answers) {
  const questions = [];
  globalThis.chrome = {
    tabs: {
      sendMessage: async (...question) => {
        questions.push(question);
        return answers[questions.length - 1];
      },
    },
  };
  return questions;
}

test('a lost answer is asked for again', async () => {
  const questions = page(undefined, undefined, { status: 'idle' });
  assert.deepEqual(await ask(7, 'part', { index: 2 }), { status: 'idle' });
  assert.deepEqual(questions, Array(3).fill([7, { type: 'part', index: 2 }, { frameId: 0 }]));
});

test('an empty answer is an answer', async () => {
  const questions = page(null);
  assert.equal(await ask(7, 'start'), null);
  assert.equal(questions.length, 1);
});

test('without an answer there is a clear message', async () => {
  const questions = page();
  await assert.rejects(ask(7, 'state'), { message: 'The Muse page didn’t answer. Nothing was saved. Please try again.' });
  assert.equal(questions.length, 3);
});
