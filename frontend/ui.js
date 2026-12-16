export const POT_META = [
  {
    key: 'save',
    name: 'Guardar',
    bg: '#e1f6de',
    edge: '#b1dfa9',
    color: '#339766',
    icon: '◆',
    hint: 'Guarde um pouco para outro dia.',
  },
  {
    key: 'need',
    name: 'Necessário',
    bg: '#deeeff',
    edge: '#beddf7',
    color: '#337ccc',
    icon: '✓',
    hint: 'Reserve pelo menos 3 moedas para a passagem.',
  },
  {
    key: 'want',
    name: 'Desejo',
    bg: '#fff0c4',
    edge: '#ffda89',
    color: '#df911c',
    icon: '★',
    hint: 'Use este pote se quiser comprar um lanche.',
  },
  {
    key: 'give',
    name: 'Doar',
    bg: '#ffe2ec',
    edge: '#ffbdd3',
    color: '#e85785',
    icon: '♥',
    hint: 'Você escolhe quanto quer separar para ajudar.',
  },
];

export const STAGE_LABELS = {
  task: 'Tarefa inicial',
  allocate: 'Dividindo moedas',
  shop: 'No mercadinho',
  transport: 'Transporte',
  donate: 'Doação na escola',
  done: 'Dia concluído',
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function pluralCoins(amount, diminutive = false) {
  const n = Number(amount) || 0;
  if (diminutive) {
    return `${n} ${n === 1 ? 'moedinha' : 'moedinhas'}`;
  }
  return `${n} ${n === 1 ? 'moeda' : 'moedas'}`;
}

export function calcFreeBalance(pots) {
  if (!pots) return 0;
  return (Number(pots.need) || 0) + (Number(pots.want) || 0) + (Number(pots.give) || 0);
}

export function calcCurrentCoins(game) {
  if (!game) return 0;
  const fromEarned = (Number(game.earned) || 0) - (Number(game.spent) || 0) - (Number(game.donated) || 0);
  const fromPots = (Number(game.pots?.save) || 0) + calcFreeBalance(game.pots);
  return Math.max(0, fromEarned, fromPots);
}

export function stageBadgeHtml(stage) {
  const done = stage === 'done';
  const label = STAGE_LABELS[stage] || 'Em andamento';
  return `<span class="tag ${done ? 'tag--done' : 'tag--progress'}">${escapeHtml(done ? 'Dia concluído' : `Em andamento · ${label}`)}</span>`;
}

export function potSvg(icon) {
  return `<svg viewBox="0 0 74 89" aria-hidden="true">
    <ellipse cx="37" cy="83" rx="31" ry="5" fill="var(--edge)"/>
    <rect x="8" y="15" width="58" height="66" rx="17" fill="#ffffffbe" stroke="currentColor" stroke-width="3"/>
    <rect x="12" y="6" width="50" height="15" rx="6" fill="currentColor"/>
    <circle cx="37" cy="50" r="21" fill="var(--bg-pot)"/>
    <text x="37" y="60" font-size="29" fill="currentColor" text-anchor="middle">${icon}</text>
  </svg>`;
}

export function starSvg() {
  return `<svg viewBox="0 0 50 50" aria-hidden="true">
    <path d="M25 3l7 13 15 3-11 11 2 15-13-7-13 7 2-15L3 19l15-3Z" fill="#ffcf40" stroke="#eca12c" stroke-linejoin="round" stroke-width="4"/>
  </svg>`;
}

export function neighborhoodSceneSvg() {
  return `<!-- Cenário provisório substituível. Os botões do mapa permanecem em HTML. -->
<svg class="scene" viewBox="0 0 1100 440" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <g id="tree"><ellipse cy="1" rx="37" ry="9" fill="#639952" opacity=".44"/><rect x="-7" y="-72" width="14" height="74" rx="6" fill="#995b40"/><rect x="-36" y="-120" width="72" height="95" rx="36" fill="#379969"/><rect x="-36" y="-120" width="60" height="81" rx="30" fill="#60bf72"/><path d="M-23-87q0-13 10-17" stroke="#9ada7f" stroke-width="9" fill="none" stroke-linecap="round"/></g>
    <g id="cloud" fill="#fff" opacity=".86"><rect width="136" height="28" rx="14"/><circle cx="50" r="29"/><circle cx="89" r="22"/></g>
    <g id="win"><rect width="46" height="57" rx="7" fill="#78c6de" stroke="#fffaf0" stroke-width="7"/><path d="M23 0v57M0 29h46" stroke="#fffaf0" stroke-width="5"/><rect x="-8" y="56" width="62" height="8" rx="4" fill="#b76d50"/></g>
    <g id="flower"><path d="M0 1v14" stroke="#3a965b" stroke-width="4"/><circle r="8" fill="#fffdf0"/><circle r="4" fill="#ffb739"/></g>
    <g id="flowers"><use href="#flower"/><use href="#flower" x="22" y="9"/><use href="#flower" x="37" y="-5"/></g>
  </defs>
  <circle cx="930" cy="76" r="56" fill="#ffe494"/><circle cx="930" cy="76" r="45" fill="#ffce48"/>
  <path d="M915 66v4m30-4v4m-23 12q8 10 16 0" stroke="#864b2d" fill="none" stroke-width="5" stroke-linecap="round"/>
  <use href="#cloud" x="319" y="62"/><use href="#cloud" x="686" y="42"/><use href="#cloud" x="999" y="107"/>
  <path fill="#93d9af" d="M0 174Q157 80 320 175Q450 56 674 150Q811 68 1100 184V440H0"/>
  <path fill="#abe180" d="M0 184Q255 230 431 183T880 182Q944 208 1100 158V440H0"/>
  <path fill="#98d66c" d="M0 310Q270 440 579 319T1100 270V440H0"/>
  <path d="M-40 446Q70 363 204 358C379 348 379 251 552 277S738 389 888 340Q1050 302 1150 431" stroke="#f4c886" stroke-width="81" fill="none" id="road"/>
  <path d="M-40 446Q70 363 204 358C379 348 379 251 552 277S738 389 888 340Q1050 302 1150 431" stroke="#ffe3ac" stroke-width="67" fill="none"/>
  <path d="M-40 446Q70 363 204 358C379 348 379 251 552 277S738 389 888 340Q1050 302 1150 431" stroke="#fff8df" stroke-dasharray="10 20" stroke-linecap="round" stroke-width="8" fill="none"/>
  <use href="#tree" x="49" y="298"/><use href="#tree" x="340" y="248"/><use href="#tree" x="386" y="231"/><use href="#tree" x="745" y="243"/><use href="#tree" x="1050" y="300"/>
  <g transform="translate(209 318)">
    <ellipse rx="129" ry="17" fill="#76b65e"/><rect x="-92" y="-120" width="184" height="121" rx="10" fill="#ffce81"/><rect x="48" y="-177" width="29" height="71" rx="4" fill="#bb6c51"/>
    <path d="M-92-110 0-190 92-110" fill="#ffce81"/><path d="M-107-99 0-188 107-99" fill="none" stroke="#ae493d" stroke-width="28" stroke-linejoin="round" stroke-linecap="round"/><path d="M-107-107 0-196 107-107" fill="none" stroke="#fa715a" stroke-width="24" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cy="-127" r="17" fill="#89d1df" stroke="white" stroke-width="6"/><use href="#win" x="-70" y="-81"/><rect x="8" y="-90" width="60" height="90" rx="10" fill="#8256bd"/><circle cx="53" cy="-44" r="5" fill="#ffda61"/><rect x="-2" y="-7" width="80" height="12" rx="6" fill="#fff3dc"/>
  </g>
  <g transform="translate(559 243)">
    <ellipse rx="123" ry="16" fill="#76b65e"/><rect x="-98" y="-115" width="196" height="116" rx="9" fill="#ffebaf"/><rect x="-78" y="-82" width="86" height="61" rx="6" fill="#97daed" stroke="#ac7353" stroke-width="6"/><rect x="29" y="-81" width="50" height="81" rx="4" fill="#398b83"/><circle cx="39" cy="-37" r="4" fill="white"/>
    <path d="M-93-149H93L111-101H-111Z" fill="#fffbeb"/><path d="M-93-149H-66L-79-101H-111ZM-40-149H-13L-16-101H-48ZM13-149H40L48-101H16ZM66-149H93L111-101H79Z" fill="#ff7867"/><path d="M-111-101h222" stroke="#d8504c" stroke-width="11" stroke-linecap="round"/>
    <rect x="-93" y="-183" width="186" height="40" rx="13" fill="#28786b"/><text y="-156" text-anchor="middle" font-size="21" font-weight="bold" fill="white">Mercadinho</text>
  </g>
  <g transform="translate(910 300)">
    <ellipse rx="145" ry="16" fill="#76b65e"/><rect x="-129" y="-112" width="258" height="112" rx="8" fill="#ffb961"/><rect x="-138" y="-124" width="276" height="23" rx="10" fill="#4873b9"/><use href="#win" x="-106" y="-82"/><use href="#win" x="60" y="-82"/><rect x="-50" y="-147" width="100" height="147" fill="#ffebac"/><path d="M-62-135 0-170 62-135Z" fill="#4873b9" stroke="#4873b9" stroke-width="12" stroke-linejoin="round"/><text y="-97" font-size="23" font-weight="bold" text-anchor="middle" fill="#354c84">Escola</text><path d="M-31 0V-50a31 31 0 0 1 62 0V0" fill="#4370ab"/><path d="M0 0V-80" stroke="white" stroke-width="4"/>
  </g>
  <use href="#tree" x="411" y="437"/><use href="#tree" x="679" y="456"/><use href="#tree" x="1091" y="448"/><use href="#flowers" x="61" y="341"/><use href="#flowers" x="312" y="283"/><use href="#flowers" x="493" y="367"/><use href="#flowers" x="713" y="269"/><use href="#flowers" x="994" y="420"/><use href="#flowers" x="239" y="415"/>
</svg>`;
}

export function createDialogController(dialogEl, doc = document) {
  const titleEl = dialogEl.querySelector('#dialog-title');
  const hintEl = dialogEl.querySelector('#dialog-hint');
  const bodyEl = dialogEl.querySelector('#dialog-body');
  const errorEl = dialogEl.querySelector('#dialog-error');
  const actionsEl = dialogEl.querySelector('#dialog-actions');
  const closeBtn = dialogEl.querySelector('#dialog-close');

  let returnFocusTo = null;

  function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  function restoreFocus() {
    if (returnFocusTo && returnFocusTo.isConnected && typeof returnFocusTo.focus === 'function') {
      returnFocusTo.focus();
    }
    returnFocusTo = null;
  }

  function close() {
    if (dialogEl.open) {
      dialogEl.close();
    }
    clearError();
    restoreFocus();
  }

  closeBtn.addEventListener('click', close);
  dialogEl.addEventListener('cancel', () => {
    clearError();
  });
  dialogEl.addEventListener('close', () => {
    restoreFocus();
  });

  function open({ title, hint = '', bodyHtml = '', actions = [] }) {
    if (!dialogEl.open) {
      returnFocusTo = doc.activeElement;
    }
    titleEl.textContent = title;
    hintEl.textContent = hint;
    hintEl.hidden = !hint;
    bodyEl.innerHTML = bodyHtml;
    clearError();
    actionsEl.innerHTML = '';

    for (const action of actions) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = action.className || 'action';
      btn.textContent = action.label;
      if (action.id) btn.id = action.id;
      if (action.disabled) btn.disabled = true;
      btn.addEventListener('click', () => action.onClick?.(btn));
      actionsEl.appendChild(btn);
    }

    if (!dialogEl.open) {
      if (typeof dialogEl.showModal === 'function') {
        dialogEl.showModal();
      } else {
        dialogEl.open = true;
      }
    }

    const firstFocusable = dialogEl.querySelector('button:not(#dialog-close):not(:disabled), input:not(:disabled), select:not(:disabled)') || closeBtn;
    firstFocusable?.focus?.();
  }

  return {
    open,
    close,
    showError,
    clearError,
    get isOpen() {
      return Boolean(dialogEl.open);
    },
    get bodyEl() {
      return bodyEl;
    },
    get actionsEl() {
      return actionsEl;
    },
  };
}
