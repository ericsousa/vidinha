export const TASK_REWARD = 10;
export const TRANSPORT_COST = 3;
export const VALID_SNACK_PRICES = new Set([0, 2, 4]);
export const VALID_ACTIONS = new Set([
  'task',
  'allocate',
  'shop',
  'transport',
  'donate',
  'restart',
]);

export function createInitialGameState(version = 1) {
  return {
    version,
    stage: 'task',
    earned: 0,
    pots: {
      save: 0,
      need: 0,
      want: 0,
      give: 0,
    },
    snack: null,
    spent: 0,
    donated: 0,
    activities: [],
  };
}

export function serializeGameState(game) {
  return {
    version: game.version,
    stage: game.stage,
    earned: game.earned,
    pots: {
      save: game.pots.save,
      need: game.pots.need,
      want: game.pots.want,
      give: game.pots.give,
    },
    snack: game.snack,
    spent: game.spent,
    donated: game.donated,
    activities: [...game.activities],
  };
}

export function computeFreeBalance(game) {
  return game.pots.need + game.pots.want + game.pots.give;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatCoins(amount) {
  return amount === 1 ? '1 moeda' : `${amount} moedas`;
}

export function applyGameAction(currentGame, payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }

  const { version, action } = payload;

  if (!Number.isInteger(version) || version < 1) {
    return { ok: false, status: 400, error: 'Informe uma versão inteira válida da partida.' };
  }

  if (typeof action !== 'string' || !VALID_ACTIONS.has(action)) {
    return { ok: false, status: 400, error: 'Ação de jogo inválida.' };
  }

  if (version !== currentGame.version) {
    return {
      ok: false,
      status: 409,
      error: 'A partida foi atualizada por outra ação. Recarregue o estado atual.',
    };
  }

  const next = serializeGameState(currentGame);

  switch (action) {
    case 'task': {
      if (currentGame.stage !== 'task') {
        return {
          ok: false,
          status: 409,
          error: 'A tarefa de arrumar a mochila já foi concluída neste dia.',
        };
      }
      next.earned = TASK_REWARD;
      next.stage = 'allocate';
      next.version = currentGame.version + 1;
      next.activities.push(`Arrumou a mochila e ganhou ${formatCoins(TASK_REWARD)}.`);
      return { ok: true, game: next };
    }

    case 'allocate': {
      if (currentGame.stage !== 'allocate' && currentGame.stage !== 'shop') {
        return {
          ok: false,
          status: 409,
          error: 'A distribuição nos potes só pode ser feita antes da compra do lanche.',
        };
      }

      if (!isPlainObject(payload.pots)) {
        return { ok: false, status: 400, error: 'Informe os valores dos quatro potes.' };
      }

      const { save, need, want, give } = payload.pots;
      const values = [save, need, want, give];
      if (!values.every((value) => Number.isInteger(value) && value >= 0)) {
        return {
          ok: false,
          status: 400,
          error: 'Cada pote deve receber um número inteiro maior ou igual a zero.',
        };
      }

      const total = save + need + want + give;
      if (total !== currentGame.earned) {
        return {
          ok: false,
          status: 400,
          error: `Distribua exatamente ${formatCoins(currentGame.earned)} entre os quatro potes.`,
        };
      }

      if (need < TRANSPORT_COST) {
        return {
          ok: false,
          status: 400,
          error: `Reserve pelo menos ${formatCoins(TRANSPORT_COST)} no pote Necessário para a passagem.`,
        };
      }

      next.pots = { save, need, want, give };
      next.stage = 'shop';
      next.version = currentGame.version + 1;

      const label =
        currentGame.stage === 'shop'
          ? 'Redistribuiu os potes antes da compra'
          : 'Distribuiu as moedas nos potes';
      next.activities.push(
        `${label}: Guardar ${save}, Necessário ${need}, Desejo ${want} e Doar ${give}.`
      );
      return { ok: true, game: next };
    }

    case 'shop': {
      if (currentGame.stage !== 'shop') {
        return {
          ok: false,
          status: 409,
          error: 'A escolha do lanche não está disponível nesta etapa.',
        };
      }

      const { price } = payload;
      if (!Number.isInteger(price) || !VALID_SNACK_PRICES.has(price)) {
        return {
          ok: false,
          status: 400,
          error: 'Escolha um preço de lanche válido: 0 (pular), 2 ou 4.',
        };
      }

      if (price > currentGame.pots.want) {
        return {
          ok: false,
          status: 400,
          error:
            'Moedas insuficientes no pote Desejo para este lanche. Você pode redistribuir os potes ou pular a compra.',
        };
      }

      next.pots.want -= price;
      next.spent += price;
      next.snack = price;
      next.stage = 'transport';
      next.version = currentGame.version + 1;

      if (price === 0) {
        next.activities.push('Pulou a compra do lanche e preservou o saldo do pote Desejo.');
      } else {
        next.activities.push(`Comprou um lanche de ${formatCoins(price)} usando o pote Desejo.`);
      }
      return { ok: true, game: next };
    }

    case 'transport': {
      if (currentGame.stage !== 'transport') {
        return {
          ok: false,
          status: 409,
          error: 'O pagamento do transporte não está disponível nesta etapa.',
        };
      }

      if (currentGame.pots.need < TRANSPORT_COST) {
        return {
          ok: false,
          status: 400,
          error: `Moedas insuficientes no pote Necessário para pagar ${formatCoins(TRANSPORT_COST)} da passagem.`,
        };
      }

      next.pots.need -= TRANSPORT_COST;
      next.spent += TRANSPORT_COST;
      next.stage = 'donate';
      next.version = currentGame.version + 1;
      next.activities.push(
        `Pagou ${formatCoins(TRANSPORT_COST)} da passagem usando o pote Necessário.`
      );
      return { ok: true, game: next };
    }

    case 'donate': {
      if (currentGame.stage !== 'donate') {
        return {
          ok: false,
          status: 409,
          error: 'A etapa de doação não está disponível agora.',
        };
      }

      const { amount } = payload;
      if (!Number.isInteger(amount) || amount < 0) {
        return {
          ok: false,
          status: 400,
          error: 'Informe um valor inteiro maior ou igual a zero para doação.',
        };
      }

      if (amount > currentGame.pots.give) {
        return {
          ok: false,
          status: 400,
          error: 'O valor escolhido é maior do que o saldo disponível no pote Doar.',
        };
      }

      next.pots.give -= amount;
      next.donated += amount;
      next.stage = 'done';
      next.version = currentGame.version + 1;

      if (amount === 0) {
        next.activities.push('Escolheu não doar hoje e manteve o saldo livre no pote Doar.');
      } else {
        next.activities.push(`Doou ${formatCoins(amount)} do pote Doar para ajudar colegas.`);
      }
      return { ok: true, game: next };
    }

    case 'restart': {
      if (currentGame.stage !== 'done') {
        return {
          ok: false,
          status: 409,
          error: 'O dia só pode ser reiniciado após concluir a etapa final.',
        };
      }
      return {
        ok: true,
        game: createInitialGameState(currentGame.version + 1),
      };
    }

    default:
      return { ok: false, status: 400, error: 'Ação de jogo inválida.' };
  }
}
