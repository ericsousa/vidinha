import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGameAction,
  computeFreeBalance,
  createInitialGameState,
} from '../src/game.js';

function step(game, payload) {
  const result = applyGameAction(game, payload);
  assert.equal(result.ok, true, `Ação ${payload.action} deveria ter sucesso: ${result.error}`);
  return result.game;
}

test('Cenário 1 (aceite A): potes 2/3/4/1, lanche 2 e doação 1 => 2 guardadas, 5 gastas, 1 doada, 2 livres', () => {
  let game = createInitialGameState(1);
  assert.equal(game.stage, 'task');
  assert.equal(game.version, 1);

  game = step(game, { version: 1, action: 'task' });
  assert.equal(game.stage, 'allocate');
  assert.equal(game.earned, 10);
  assert.equal(game.spent, 0);

  game = step(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  assert.equal(game.stage, 'shop');
  // Reserva de 3 para passagem NÃO vira gasto antes do pagamento
  assert.equal(game.spent, 0);
  assert.deepEqual(game.pots, { save: 2, need: 3, want: 4, give: 1 });

  game = step(game, { version: 3, action: 'shop', price: 2 });
  assert.equal(game.stage, 'transport');
  assert.equal(game.snack, 2);
  assert.equal(game.spent, 2);
  assert.deepEqual(game.pots, { save: 2, need: 3, want: 2, give: 1 });

  game = step(game, { version: 4, action: 'transport' });
  assert.equal(game.stage, 'donate');
  assert.equal(game.spent, 5);
  assert.deepEqual(game.pots, { save: 2, need: 0, want: 2, give: 1 });

  game = step(game, { version: 5, action: 'donate', amount: 1 });
  assert.equal(game.stage, 'done');
  assert.equal(game.version, 6);
  assert.equal(game.pots.save, 2);
  assert.equal(game.spent, 5);
  assert.equal(game.donated, 1);
  assert.equal(computeFreeBalance(game), 2);
  assert.deepEqual(game.pots, { save: 2, need: 0, want: 2, give: 0 });
  assert.equal(game.activities.length, 5);
});

test('Cenário 2 (aceite A): potes 2/3/4/1, lanche 4 e doação 0 => 2 guardadas, 7 gastas, 0 doada, 1 livre', () => {
  let game = createInitialGameState(1);

  game = step(game, { version: 1, action: 'task' });
  game = step(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  game = step(game, { version: 3, action: 'shop', price: 4 });
  assert.equal(game.snack, 4);
  assert.equal(game.spent, 4);
  assert.deepEqual(game.pots, { save: 2, need: 3, want: 0, give: 1 });

  game = step(game, { version: 4, action: 'transport' });
  assert.equal(game.spent, 7);
  assert.deepEqual(game.pots, { save: 2, need: 0, want: 0, give: 1 });

  game = step(game, { version: 5, action: 'donate', amount: 0 });
  assert.equal(game.stage, 'done');
  assert.equal(game.pots.save, 2);
  assert.equal(game.spent, 7);
  assert.equal(game.donated, 0);
  assert.equal(computeFreeBalance(game), 1);
  assert.deepEqual(game.pots, { save: 2, need: 0, want: 0, give: 1 });
});

test('Redistribuição em shop, pular lanche (price 0) e reinício com versão crescente', () => {
  let game = createInitialGameState(1);
  game = step(game, { version: 1, action: 'task' });
  game = step(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 5, need: 3, want: 1, give: 1 },
  });

  // Lanche de 2 não cabe no pote want (1)
  const failShop = applyGameAction(game, { version: 3, action: 'shop', price: 2 });
  assert.equal(failShop.ok, false);
  assert.equal(failShop.status, 400);

  // Redistribuir ainda na etapa shop é permitido
  game = step(game, {
    version: 3,
    action: 'allocate',
    pots: { save: 3, need: 3, want: 2, give: 2 },
  });
  assert.equal(game.stage, 'shop');
  assert.equal(game.version, 4);

  // Pular compra (price: 0)
  game = step(game, { version: 4, action: 'shop', price: 0 });
  assert.equal(game.snack, 0);
  assert.equal(game.spent, 0);
  assert.equal(game.pots.want, 2);

  // Tentar reiniciar antes de done => 409
  const earlyRestart = applyGameAction(game, { version: 5, action: 'restart' });
  assert.equal(earlyRestart.ok, false);
  assert.equal(earlyRestart.status, 409);

  game = step(game, { version: 5, action: 'transport' });
  game = step(game, { version: 6, action: 'donate', amount: 2 });
  assert.equal(game.stage, 'done');
  assert.equal(game.version, 7);

  // Reiniciar após done mantém versão crescente (7 -> 8)
  game = step(game, { version: 7, action: 'restart' });
  assert.equal(game.version, 8);
  assert.equal(game.stage, 'task');
  assert.equal(game.earned, 0);
  assert.equal(game.spent, 0);
  assert.equal(game.donated, 0);
  assert.equal(game.snack, null);
  assert.deepEqual(game.pots, { save: 0, need: 0, want: 0, give: 0 });
  assert.deepEqual(game.activities, []);
});

test('Validações de regra: reserva mínima de 3 em need, soma exata, preço válido, doação válida e 409 em versão obsoleta', () => {
  let game = createInitialGameState(1);
  game = step(game, { version: 1, action: 'task' });

  // need < 3 => 400
  const lowNeed = applyGameAction(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 4, need: 2, want: 3, give: 1 },
  });
  assert.equal(lowNeed.ok, false);
  assert.equal(lowNeed.status, 400);

  // soma != 10 => 400
  const wrongSum = applyGameAction(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 3, give: 1 },
  });
  assert.equal(wrongSum.ok, false);
  assert.equal(wrongSum.status, 400);

  // valores não inteiros ou negativos => 400
  const badFloat = applyGameAction(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 2.5, need: 3, want: 3.5, give: 1 },
  });
  assert.equal(badFloat.ok, false);
  assert.equal(badFloat.status, 400);

  // versão obsoleta => 409
  const stale = applyGameAction(game, { version: 1, action: 'task' });
  assert.equal(stale.ok, false);
  assert.equal(stale.status, 409);

  game = step(game, {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });

  // preço inválido => 400
  const badPrice = applyGameAction(game, { version: 3, action: 'shop', price: 3 });
  assert.equal(badPrice.ok, false);
  assert.equal(badPrice.status, 400);

  // etapa errada (transport antes de shop) => 409
  const wrongStage = applyGameAction(game, { version: 3, action: 'transport' });
  assert.equal(wrongStage.ok, false);
  assert.equal(wrongStage.status, 409);

  game = step(game, { version: 3, action: 'shop', price: 2 });
  game = step(game, { version: 4, action: 'transport' });

  // doação acima do pote give => 400
  const overDonate = applyGameAction(game, { version: 5, action: 'donate', amount: 2 });
  assert.equal(overDonate.ok, false);
  assert.equal(overDonate.status, 400);

  // doação negativa => 400
  const negDonate = applyGameAction(game, { version: 5, action: 'donate', amount: -1 });
  assert.equal(negDonate.ok, false);
  assert.equal(negDonate.status, 400);
});
