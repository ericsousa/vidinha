import { computeReportSummary, renderReportMarkup } from './report.js';
import {
  POT_META,
  calcCurrentCoins,
  escapeHtml,
  neighborhoodSceneSvg,
  pluralCoins,
  potSvg,
  starSvg,
} from './ui.js';

const TRANSPORT_COST = 3;

const MISSION_COPY = {
  task: {
    text: 'Arrume a mochila na Casinha para ganhar 10 moedinhas.',
    cta: 'Arrumar mochila →',
    subtitle: 'Vamos começar o dia?',
  },
  allocate: {
    text: 'Divida suas 10 moedinhas nos quatro potes. Reserve 3 para a passagem.',
    cta: 'Dividir moedas →',
    subtitle: 'Hora de organizar seus potes!',
  },
  shop: {
    text: 'Passe no Mercadinho para comparar os lanches ou pular a compra.',
    cta: 'Ir ao mercadinho →',
    subtitle: 'Vamos explorar o bairro?',
  },
  transport: {
    text: 'Pague a passagem de 3 moedas para ir à Escola.',
    cta: 'Pagar passagem →',
    subtitle: 'Sua reserva está pronta!',
  },
  donate: {
    text: 'Um colega esqueceu o lanche na Escola. Escolha quanto quer doar.',
    cta: 'Ir à escola →',
    subtitle: 'Última parada do dia!',
  },
  done: {
    text: 'Dia concluído! Veja o resumo das suas escolhas de hoje.',
    cta: 'Ver resumo do dia',
    subtitle: 'Você concluiu o dia!',
  },
};

function stopState(stage, stopIndex) {
  if (stage === 'done') return 'completed';
  if (stopIndex === 0) {
    return (stage === 'task' || stage === 'allocate') ? 'current' : 'completed';
  }
  if (stopIndex === 1) {
    if (stage === 'shop') return 'current';
    if (stage === 'transport' || stage === 'donate') return 'completed';
    return 'upcoming';
  }
  return (stage === 'transport' || stage === 'donate') ? 'current' : 'upcoming';
}

export function createChildView({
  api,
  user,
  mainEl,
  dialog,
  setHeaderBalance,
  showStatus,
  clearStatus,
}) {
  let game = null;
  let inFlight = false;
  let destroyed = false;

  async function loadGame() {
    mainEl.innerHTML = '<section class="loading-card"><p>Carregando seu bairro...</p></section>';
    try {
      game = await api.getGame();
      if (!destroyed) render();
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      mainEl.innerHTML = `
        <section class="panel-card">
          <h1>Não foi possível carregar o jogo</h1>
          <p class="muted-note">${escapeHtml(err.message)}</p>
          <div class="done-actions">
            <button type="button" class="action" id="retry-game">Tentar novamente</button>
          </div>
        </section>
      `;
      mainEl.querySelector('#retry-game')?.addEventListener('click', () => loadGame());
    }
  }

  async function submitAction(payload, { onSuccess = null } = {}) {
    if (inFlight || !game) return false;
    inFlight = true;
    dialog.clearError();
    clearStatus();

    const modalButtons = Array.from(dialog.actionsEl.querySelectorAll('button'));
    const bodyButtons = Array.from(dialog.bodyEl.querySelectorAll('button'));
    const mainActionBtn = mainEl.querySelector('#mission-go');
    const restartBtn = mainEl.querySelector('#restart-day');
    const allTracked = [...modalButtons, ...bodyButtons, mainActionBtn, restartBtn].filter(Boolean);
    const prevDisabled = new Map(allTracked.map((btn) => [btn, btn.disabled]));
    allTracked.forEach((btn) => {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    });

    try {
      const nextGame = await api.postGame({ version: game.version, ...payload });
      if (destroyed) return false;
      game = nextGame;
      render();
      if (typeof onSuccess === 'function') {
        onSuccess(game);
      }
      return true;
    } catch (err) {
      if (destroyed || err?.status === 401) return false;

      if (err?.status === 409) {
        try {
          game = await api.getGame();
        } catch {
          // Keep current view if reload also fails; status banner informs user.
        }
        if (destroyed) return false;
        dialog.close();
        render();
        showStatus('Seu progresso foi atualizado com a versão mais recente. Confira a missão e tente de novo.');
        return false;
      }

      if (dialog.isOpen) {
        dialog.showError(err.message);
      } else {
        showStatus(err.message, true);
      }
      return false;
    } finally {
      inFlight = false;
      allTracked.forEach((btn) => {
        if (btn.isConnected) {
          btn.disabled = Boolean(prevDisabled.get(btn));
          btn.removeAttribute('aria-busy');
        }
      });
    }
  }

  function openTaskModal() {
    dialog.open({
      title: 'Arrumar a mochila',
      hint: 'Você arruma sua mochila antes de sair de casa e ganha 10 moedinhas para organizar o dia.',
      bodyHtml: `
        <div class="helper-box">
          Recompensa da tarefa: <strong>10 moedinhas</strong>.
        </div>
      `,
      actions: [
        {
          id: 'confirm-task',
          label: 'Arrumar mochila e ganhar 10 moedinhas',
          className: 'action',
          onClick: () => submitAction({ action: 'task' }, {
            onSuccess: () => {
              dialog.close();
              showStatus('Mochila arrumada! Agora divida suas 10 moedinhas nos potes.');
            },
          }),
        },
      ],
    });
  }

  function openAllocateModal(focusPotIndex = null) {
    const totalToAllocate = Math.max(10, Number(game.earned) || 10);
    const currentPots = game.pots || { save: 0, need: 0, want: 0, give: 0 };
    const draft = {
      save: Number(currentPots.save) || 0,
      need: Number(currentPots.need) || 0,
      want: Number(currentPots.want) || 0,
      give: Number(currentPots.give) || 0,
    };

    const focusedMeta = focusPotIndex !== null ? POT_META[focusPotIndex] : null;
    const isRedistribute = game.stage === 'shop';
    const title = focusedMeta
      ? `${focusedMeta.name} · Dividir moedas`
      : (isRedistribute ? 'Mudar meus potes' : 'Vamos dividir as moedas?');
    const hint = focusedMeta
      ? `${focusedMeta.hint} Você pode ajustar todos os potes antes de confirmar.`
      : (isRedistribute
        ? 'Antes de comprar no mercadinho, você pode reorganizar suas 10 moedinhas mantendo pelo menos 3 em Necessário.'
        : 'Distribua suas 10 moedinhas entre os quatro potes. A reserva em Necessário só vira gasto quando você pagar a passagem.');

    const countersHtml = POT_META.map((pot) => `
      <div class="counter" data-pot="${pot.key}">
        <div class="counter-label">
          <b>${escapeHtml(pot.icon)} ${escapeHtml(pot.name)}</b>
          <small>${escapeHtml(pot.hint)}</small>
        </div>
        <button type="button" class="counter-btn" data-dir="-1" aria-label="Retirar 1 moeda de ${escapeHtml(pot.name)}">−</button>
        <span class="counter-val" data-val="${pot.key}">0</span>
        <button type="button" class="counter-btn" data-dir="1" aria-label="Adicionar 1 moeda em ${escapeHtml(pot.name)}">+</button>
      </div>
    `).join('');

    dialog.open({
      title,
      hint,
      bodyHtml: `${countersHtml}<p id="allocate-status" class="helper-box" aria-live="polite"></p>`,
      actions: [
        {
          id: 'confirm-allocate',
          label: isRedistribute ? 'Salvar nova divisão' : 'Confirmar divisão',
          className: 'action',
          onClick: () => submitAction({ action: 'allocate', pots: { ...draft } }, {
            onSuccess: () => {
              dialog.close();
              showStatus(isRedistribute
                ? 'Potes atualizados! Agora você pode decidir sobre o lanche no mercadinho.'
                : 'Potes prontos! 3 moedas reservadas para a passagem. Vamos ao mercadinho!');
            },
          }),
        },
      ],
    });

    const statusEl = dialog.bodyEl.querySelector('#allocate-status');
    const confirmBtn = dialog.actionsEl.querySelector('#confirm-allocate');

    function syncDraftUi() {
      const assigned = draft.save + draft.need + draft.want + draft.give;
      const left = totalToAllocate - assigned;

      dialog.bodyEl.querySelectorAll('.counter').forEach((row) => {
        const key = row.getAttribute('data-pot');
        const minusBtn = row.querySelector('[data-dir="-1"]');
        const plusBtn = row.querySelector('[data-dir="1"]');
        const valEl = row.querySelector('.counter-val');
        valEl.textContent = String(draft[key]);
        minusBtn.disabled = draft[key] <= 0;
        plusBtn.disabled = left <= 0;
      });

      if (left > 0) {
        statusEl.textContent = `Faltam ${pluralCoins(left)} para dividir nos potes.`;
      } else if (draft.need < TRANSPORT_COST) {
        statusEl.textContent = 'A passagem custa 3 moedas. Coloque pelo menos 3 no pote Necessário.';
      } else {
        statusEl.textContent = 'Tudo pronto! A reserva da passagem continua com você até a hora de pagar.';
      }

      confirmBtn.disabled = left !== 0 || draft.need < TRANSPORT_COST;
    }

    dialog.bodyEl.querySelectorAll('.counter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.counter');
        const key = row.getAttribute('data-pot');
        const dir = Number(btn.getAttribute('data-dir'));
        const assigned = draft.save + draft.need + draft.want + draft.give;
        const left = totalToAllocate - assigned;
        if (dir < 0 && draft[key] > 0) draft[key] -= 1;
        if (dir > 0 && left > 0) draft[key] += 1;
        syncDraftUi();
      });
    });

    syncDraftUi();
  }

  function openShopModal() {
    const wantBalance = Number(game.pots?.want) || 0;
    const canBuy2 = wantBalance >= 2;
    const canBuy4 = wantBalance >= 4;

    const optionsHtml = `
      <div class="helper-box">
        No pote <strong>Desejo</strong> você tem <strong>${escapeHtml(pluralCoins(wantBalance))}</strong>. Apenas o pote Desejo paga o lanche.
      </div>
      <div class="choice-list" style="margin-top:14px">
        <button type="button" class="choice-btn" data-price="2" ${canBuy2 ? '' : 'disabled'}>
          <span>
            <strong>Lanche simples</strong>
            <small>${canBuy2 ? `Usa 2 moedas e sobram ${wantBalance - 2} no pote Desejo.` : 'Precisa de 2 moedas no pote Desejo.'}</small>
          </span>
          <span class="choice-price">2 moedas</span>
        </button>
        <button type="button" class="choice-btn" data-price="4" ${canBuy4 ? '' : 'disabled'}>
          <span>
            <strong>Lanche especial</strong>
            <small>${canBuy4 ? `Usa 4 moedas e sobram ${wantBalance - 4} no pote Desejo.` : 'Precisa de 4 moedas no pote Desejo.'}</small>
          </span>
          <span class="choice-price">4 moedas</span>
        </button>
        <button type="button" class="choice-btn" data-price="0">
          <span>
            <strong>Pular o lanche hoje</strong>
            <small>Não gasta moedas e mantém tudo o que está no pote Desejo.</small>
          </span>
          <span class="choice-price">0 moedas</span>
        </button>
      </div>
    `;

    dialog.open({
      title: 'No mercadinho',
      hint: 'Compare os preços com calma. Se quiser ajustar seus potes antes da compra, você ainda pode mudar.',
      bodyHtml: optionsHtml,
      actions: [
        {
          id: 'shop-redistribute',
          label: 'Mudar meus potes antes de comprar',
          className: 'btn-soft',
          onClick: () => openAllocateModal(),
        },
      ],
    });

    dialog.bodyEl.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const price = Number(btn.getAttribute('data-price'));
        submitAction({ action: 'shop', price }, {
          onSuccess: () => {
            dialog.close();
            if (price === 0) {
              showStatus('Você escolheu pular o lanche e manteve o pote Desejo. Agora pague a passagem para a Escola.');
            } else {
              showStatus(`Lanche de ${pluralCoins(price)} escolhido! Agora pague a passagem de 3 moedas para ir à Escola.`);
            }
          },
        });
      });
    });
  }

  function openTransportModal() {
    const needBalance = Number(game.pots?.need) || 0;
    dialog.open({
      title: 'Transporte para a escola',
      hint: 'Chegou a hora de usar a reserva do pote Necessário para pagar a passagem.',
      bodyHtml: `
        <div class="helper-box">
          Pote Necessário atual: <strong>${escapeHtml(pluralCoins(needBalance))}</strong>.<br>
          Valor da passagem: <strong>3 moedas</strong>. Ao pagar, a reserva vira gasto.
        </div>
      `,
      actions: [
        {
          id: 'confirm-transport',
          label: 'Pagar 3 moedas da passagem',
          className: 'action',
          disabled: needBalance < TRANSPORT_COST,
          onClick: () => submitAction({ action: 'transport' }, {
            onSuccess: () => {
              dialog.close();
              showStatus('Passagem paga! Você chegou à Escola.');
            },
          }),
        },
      ],
    });
  }

  function openDonateModal() {
    const giveBalance = Number(game.pots?.give) || 0;
    let amount = giveBalance > 0 ? 1 : 0;

    const bodyHtml = giveBalance > 0
      ? `
        <div class="counter">
          <div class="counter-label">
            <b>♥ Quanto doar hoje</b>
            <small>Disponível no pote Doar: ${escapeHtml(pluralCoins(giveBalance))}</small>
          </div>
          <button type="button" class="counter-btn" id="donate-minus" aria-label="Diminuir doação">−</button>
          <span class="counter-val" id="donate-val">${amount}</span>
          <button type="button" class="counter-btn" id="donate-plus" aria-label="Aumentar doação">+</button>
        </div>
        <p id="donate-note" class="helper-box" aria-live="polite"></p>
      `
      : `
        <div class="helper-box">
          Você está com 0 moedas no pote Doar hoje. Tudo bem — você pode concluir o dia escolhendo doar 0 moedas.
        </div>
      `;

    dialog.open({
      title: 'Na escola',
      hint: 'Um colega esqueceu o lanche hoje. Você escolhe quanto quer doar do pote Doar, inclusive zero.',
      bodyHtml,
      actions: [
        {
          id: 'confirm-donate',
          label: amount > 0 ? `Doar ${pluralCoins(amount)} e fechar o dia` : 'Concluir o dia sem doar (0)',
          className: 'action',
          onClick: () => submitAction({ action: 'donate', amount }, {
            onSuccess: (finishedGame) => {
              openSummaryModal(finishedGame);
            },
          }),
        },
        ...(giveBalance > 0 ? [{
          id: 'donate-zero',
          label: 'Escolher não doar hoje (0 moedas)',
          className: 'btn-outline',
          onClick: () => submitAction({ action: 'donate', amount: 0 }, {
            onSuccess: (finishedGame) => {
              openSummaryModal(finishedGame);
            },
          }),
        }] : []),
      ],
    });

    if (giveBalance > 0) {
      const minusBtn = dialog.bodyEl.querySelector('#donate-minus');
      const plusBtn = dialog.bodyEl.querySelector('#donate-plus');
      const valEl = dialog.bodyEl.querySelector('#donate-val');
      const noteEl = dialog.bodyEl.querySelector('#donate-note');
      const confirmBtn = dialog.actionsEl.querySelector('#confirm-donate');

      function syncDonateUi() {
        valEl.textContent = String(amount);
        minusBtn.disabled = amount <= 0;
        plusBtn.disabled = amount >= giveBalance;
        if (amount === 0) {
          noteEl.textContent = 'Tudo bem escolher 0 hoje! As moedas do pote Doar continuam disponíveis com você.';
          confirmBtn.textContent = 'Concluir o dia sem doar (0)';
        } else {
          noteEl.textContent = `Você ajuda seu colega com ${pluralCoins(amount)} e sobram ${pluralCoins(giveBalance - amount)} no pote Doar.`;
          confirmBtn.textContent = `Doar ${pluralCoins(amount)} e fechar o dia`;
        }
      }

      minusBtn.addEventListener('click', () => {
        if (amount > 0) {
          amount -= 1;
          syncDonateUi();
        }
      });

      plusBtn.addEventListener('click', () => {
        if (amount < giveBalance) {
          amount += 1;
          syncDonateUi();
        }
      });

      syncDonateUi();
    }
  }

  function openSummaryModal(currentGame = game) {
    const summary = computeReportSummary(currentGame);
    dialog.open({
      title: 'Resumo do seu dia!',
      hint: 'Cada escolha ensina algo novo. Veja como ficaram suas moedinhas hoje:',
      bodyHtml: `
        <div class="helper-box">
          Guardadas: <strong>${summary.save}</strong> ·
          Gastas: <strong>${summary.spent}</strong> ·
          Doadas: <strong>${summary.donated}</strong> ·
          Disponíveis: <strong>${summary.free}</strong>
        </div>
      `,
      actions: [
        {
          id: 'summary-close',
          label: 'Ver detalhes na tela',
          className: 'btn-soft',
          onClick: () => dialog.close(),
        },
        {
          id: 'summary-restart',
          label: 'Começar um novo dia',
          className: 'action',
          onClick: () => submitAction({ action: 'restart' }, {
            onSuccess: () => {
              dialog.close();
              showStatus('Novo dia iniciado! Arrume a mochila para ganhar 10 moedinhas.');
            },
          }),
        },
      ],
    });
  }

  function openPotInfoModal(potIndex) {
    const meta = POT_META[potIndex];
    const value = Number(game.pots?.[meta.key]) || 0;
    const isTask = game.stage === 'task';
    const extra = isTask
      ? 'Primeiro arrume a mochila na Casinha para receber 10 moedinhas.'
      : `Neste momento você tem ${pluralCoins(value)} no pote ${meta.name}.`;

    dialog.open({
      title: `${meta.icon} Pote ${meta.name}`,
      hint: meta.hint,
      bodyHtml: `<div class="helper-box">${escapeHtml(extra)}</div>`,
      actions: [
        {
          id: 'pot-continue',
          label: isTask ? 'Arrumar a mochila agora' : 'Continuar missão do dia',
          className: 'action',
          onClick: () => {
            dialog.close();
            openCurrentStep();
          },
        },
      ],
    });
  }

  function openCurrentStep() {
    if (!game) return;
    if (game.stage === 'task') return openTaskModal();
    if (game.stage === 'allocate') return openAllocateModal();
    if (game.stage === 'shop') return openShopModal();
    if (game.stage === 'transport') return openTransportModal();
    if (game.stage === 'donate') return openDonateModal();
    return openSummaryModal(game);
  }

  function visitStop(stopIndex) {
    if (!game) return;
    if (game.stage === 'done') {
      openSummaryModal(game);
      return;
    }

    if (stopIndex === 0) {
      if (game.stage === 'task') return openTaskModal();
      if (game.stage === 'allocate' || game.stage === 'shop') return openAllocateModal();
      dialog.open({
        title: 'Casinha',
        hint: 'Você já arrumou a mochila e organizou seus potes hoje!',
        actions: [{
          label: 'Ir para a próxima missão',
          className: 'action',
          onClick: () => {
            dialog.close();
            openCurrentStep();
          },
        }],
      });
      return;
    }

    if (stopIndex === 1) {
      if (game.stage === 'shop') return openShopModal();
      if (game.stage === 'task' || game.stage === 'allocate') {
        dialog.open({
          title: 'Mercadinho',
          hint: game.stage === 'task'
            ? 'Antes de passar no mercadinho, arrume a mochila na Casinha para ganhar 10 moedinhas!'
            : 'Antes de escolher um lanche, divida suas 10 moedinhas nos quatro potes!',
          actions: [{
            label: game.stage === 'task' ? 'Ir para a Casinha' : 'Dividir moedas',
            className: 'action',
            onClick: () => {
              dialog.close();
              openCurrentStep();
            },
          }],
        });
        return;
      }
      dialog.open({
        title: 'Mercadinho',
        hint: game.snack === 0
          ? 'Você decidiu pular o lanche no mercadinho hoje.'
          : `Você já escolheu um lanche de ${pluralCoins(game.snack)} no mercadinho.`,
        actions: [{
          label: 'Continuar para a Escola',
          className: 'action',
          onClick: () => {
            dialog.close();
            openCurrentStep();
          },
        }],
      });
      return;
    }

    if (stopIndex === 2) {
      if (game.stage === 'transport') return openTransportModal();
      if (game.stage === 'donate') return openDonateModal();
      dialog.open({
        title: 'Escola',
        hint: game.stage === 'shop'
          ? 'Passe primeiro pelo Mercadinho para decidir sobre o lanche!'
          : 'Comece pela Casinha antes de seguir para a Escola!',
        actions: [{
          label: 'Ir para a missão atual',
          className: 'action',
          onClick: () => {
            dialog.close();
            openCurrentStep();
          },
        }],
      });
    }
  }

  function render() {
    if (!game) return;
    const currentCoins = calcCurrentCoins(game);
    setHeaderBalance(currentCoins);

    const copy = MISSION_COPY[game.stage] || MISSION_COPY.task;
    const canAllocate = game.stage === 'allocate' || game.stage === 'shop';

    const stopsMeta = [
      { cls: 'home', num: '1', label: 'Casinha' },
      { cls: 'shop', num: '2', label: 'Mercadinho' },
      { cls: 'school', num: '3', label: 'Escola' },
    ];

    const stopsHtml = stopsMeta.map((stop, idx) => {
      const state = stopState(game.stage, idx);
      const stateClass = state === 'current' ? ' current' : (state === 'completed' ? ' completed' : '');
      const currentAttr = state === 'current' ? ' aria-current="step"' : '';
      const badge = state === 'completed' ? '✓' : stop.num;
      return `<button type="button" class="stop ${stop.cls}${stateClass}" data-stop="${idx}"${currentAttr}><b>${badge}</b>${stop.label}</button>`;
    }).join('');

    const potsHtml = POT_META.map((pot, idx) => {
      const val = Number(game.pots?.[pot.key]) || 0;
      const showReserve = pot.key === 'need' && game.stage === 'shop' && val >= TRANSPORT_COST;
      const noteHtml = showReserve ? '<span class="pot-note">3 reservadas</span>' : '';
      return `
        <button type="button" class="pot" data-pot-idx="${idx}" style="--bg-pot:${pot.bg};--edge:${pot.edge};--color:${pot.color}">
          ${potSvg(pot.icon)}
          <span class="pot-info">
            ${escapeHtml(pot.name)}
            <small>${escapeHtml(pluralCoins(val))}</small>
            ${noteHtml}
          </span>
        </button>
      `;
    }).join('');

    const doneSectionHtml = game.stage === 'done'
      ? `
        <section class="done-banner" aria-label="Resumo do dia concluído">
          ${renderReportMarkup(game, { headingPrefix: 'Resumo do dia' })}
          <div class="done-actions">
            <button type="button" class="action" id="restart-day">Começar novo dia</button>
          </div>
        </section>
      `
      : '';

    mainEl.innerHTML = `
      <section class="map" aria-label="Mapa do meu bairro">
        <div class="welcome">
          <h1>Oi, ${escapeHtml(user.name)}!</h1>
          <p>${escapeHtml(copy.subtitle)}</p>
        </div>
        ${neighborhoodSceneSvg()}
        ${stopsHtml}
      </section>

      <section class="mission" aria-label="Missão do dia">
        ${starSvg()}
        <div>
          <strong>MISSÃO DO DIA</strong>
          <p id="mission-text">${escapeHtml(copy.text)}</p>
        </div>
        <button type="button" class="action" id="mission-go">${escapeHtml(copy.cta)}</button>
      </section>

      <div class="row pots-header">
        <h2>Meus quatro potes</h2>
        ${canAllocate ? `<button type="button" class="btn-soft" id="btn-allocate">${game.stage === 'shop' ? 'Mudar meus potes' : 'Dividir moedas'}</button>` : ''}
      </div>
      <div class="pots">${potsHtml}</div>
      ${doneSectionHtml}
    `;

    mainEl.querySelectorAll('.stop').forEach((btn) => {
      btn.addEventListener('click', () => visitStop(Number(btn.getAttribute('data-stop'))));
    });

    mainEl.querySelector('#mission-go')?.addEventListener('click', () => openCurrentStep());
    mainEl.querySelector('#btn-allocate')?.addEventListener('click', () => openAllocateModal());

    mainEl.querySelectorAll('.pot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-pot-idx'));
        if (canAllocate) {
          openAllocateModal(idx);
        } else {
          openPotInfoModal(idx);
        }
      });
    });

    mainEl.querySelector('#restart-day')?.addEventListener('click', () => {
      submitAction({ action: 'restart' }, {
        onSuccess: () => {
          showStatus('Novo dia iniciado! Arrume a mochila para ganhar 10 moedinhas.');
        },
      });
    });
  }

  return {
    mount: loadGame,
    getState: () => game,
    destroy() {
      destroyed = true;
    },
  };
}
