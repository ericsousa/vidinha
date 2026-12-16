import { calcFreeBalance, escapeHtml, pluralCoins, stageBadgeHtml } from './ui.js';

const REPORT_SERIES = [
  { key: 'save', label: 'Guardadas', color: '#633ccb' },
  { key: 'spent', label: 'Gastas', color: '#ed9753' },
  { key: 'donated', label: 'Doadas', color: '#26af8c' },
  { key: 'free', label: 'Disponíveis', color: '#a6c7f6' },
];

export function computeReportSummary(game) {
  const pots = game?.pots || { save: 0, need: 0, want: 0, give: 0 };
  const save = Number(pots.save) || 0;
  const spent = Number(game?.spent) || 0;
  const donated = Number(game?.donated) || 0;
  const free = calcFreeBalance(pots);
  const earned = Number(game?.earned) || 0;
  return { save, spent, donated, free, earned };
}

export function renderReportMarkup(game, { headingPrefix = '' } = {}) {
  const summary = computeReportSummary(game);
  const values = [summary.save, summary.spent, summary.donated, summary.free];
  const barSegments = values
    .map((value, idx) => (value > 0
      ? `<i style="flex:${value};background:${REPORT_SERIES[idx].color}"></i>`
      : ''))
    .join('');

  const rowsHtml = REPORT_SERIES.map((item, idx) => `
    <div class="row line">
      <span><i class="dot" style="background:${item.color}"></i>${escapeHtml(item.label)}</span>
      <b>${values[idx]}</b>
    </div>
  `).join('');

  let extraNote = '';
  if (game?.stage === 'allocate' && summary.earned > 0 && (summary.save + summary.free) === 0) {
    extraNote = `<p class="muted-note">${escapeHtml(pluralCoins(summary.earned, true))} aguardando distribuição nos potes.</p>`;
  } else if (game?.stage === 'shop' && (Number(game?.pots?.need) || 0) >= 3) {
    extraNote = '<p class="muted-note">3 moedinhas estão reservadas em Necessário para a passagem (a reserva só vira gasto ao pagar).</p>';
  }

  const activities = Array.isArray(game?.activities) ? game.activities : [];
  const activitiesHtml = activities.length
    ? activities.map((text) => `<div class="line">${escapeHtml(text)}</div>`).join('')
    : '<p class="muted-note">Nenhuma atividade registrada hoje ainda.</p>';

  const titleText = headingPrefix
    ? `${headingPrefix} · ${pluralCoins(summary.earned, true)} recebidas`
    : `${pluralCoins(summary.earned, true)} recebidas`;

  return `
    <article class="panel-card" aria-label="Resumo das moedinhas">
      <div class="row">
        <h2>${escapeHtml(titleText)}</h2>
        ${stageBadgeHtml(game?.stage)}
      </div>
      <div class="bar" aria-hidden="true">${barSegments}</div>
      ${rowsHtml}
      ${extraNote}
    </article>
    <article class="panel-card" aria-label="Escolhas de hoje">
      <h2>Escolhas de hoje</h2>
      ${activitiesHtml}
    </article>
  `;
}
