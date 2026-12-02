import "./modules/auth.js";

import {
  obterHistorico,
  salvarAvaliacao,
  removerRegistro,
  limparTudo,
  renderizarGrafico
} from './modules/avaliacao.js';

import { calcularTMB, calcularGET, calcularMacros } from './modules/macros.js';
import { calcularGorduraNavy } from './modules/navy.js';

// ============================================================================
// 1. ISOLAMENTO DE CONTEXTO NO LOCALSTORAGE (PESSOAL VS PACIENTES)
// ============================================================================
const rawGetItem = Storage.prototype.getItem.bind(localStorage);
const rawSetItem = Storage.prototype.setItem.bind(localStorage);
const rawRemoveItem = Storage.prototype.removeItem.bind(localStorage);

const KEY_CUSTOM_ALIMENTOS = 'nutricaoLivre_alimentosCustom_v1';
const KEY_PACIENTES_NUTRI = 'nutricao_pacientes_cadastrados_v1';
const KEY_DADOS_PROFISSIONAL = 'nutricao_dados_profissional_crn_v1';

window.rawGetItem = rawGetItem;
window.rawSetItem = rawSetItem;
window.rawRemoveItem = rawRemoveItem;
window.KEY_CUSTOM_ALIMENTOS = KEY_CUSTOM_ALIMENTOS;
window.KEY_PACIENTES_NUTRI = KEY_PACIENTES_NUTRI;
window.KEY_DADOS_PROFISSIONAL = KEY_DADOS_PROFISSIONAL;

const PREFIXO_ISO = 'v3_iso__';
window.__forcarContextoStorage = null;

const CHAVES_GLOBAIS = new Set([
  KEY_CUSTOM_ALIMENTOS,
  KEY_PACIENTES_NUTRI,
  KEY_DADOS_PROFISSIONAL,
  'nutricao_area_nutri_pro_ativa',
  'nutricaoLivre_pacientes_v1',
  'nutricaoLivre_pacienteAtivo_v1',
  'nutricaoLivre_perfilProfissional_v1',
  'tema_sistema'
]);

function normalizarSlugPaciente(txt) {
  return String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function obterContextoAtivoGlobal() {
  if (window.__forcarContextoStorage) {
    return window.__forcarContextoStorage;
  }
  const tabNutri = document.getElementById('tab-nutricionista');
  const hubPac = document.getElementById('nutri-paciente-hub-view');
  const naAbaNutri = !!(
    tabNutri &&
    !tabNutri.classList.contains('hidden') &&
    (tabNutri.classList.contains('active') ||
      tabNutri.classList.contains('ativa') ||
      window.getComputedStyle(tabNutri).display !== 'none')
  );

  if (naAbaNutri && hubPac && !hubPac.classList.contains('hidden')) {
    const nomePac = (document.getElementById('prontuario-pac-nome')?.textContent || '').trim();
    const slug = normalizarSlugPaciente(nomePac);
    if (slug) return `pac_${slug}`;
  }
  return 'pessoal';
}

window.obterContextoAtivoGlobal = obterContextoAtivoGlobal;
window.obterContextoStorage = obterContextoAtivoGlobal;

(function configurarIsolamentoStorageNativo() {
  if (window.__storageIsoladoConfiguradoV3) return;
  window.__storageIsoladoConfiguradoV3 = true;

  function resolverChaveContextual(chave) {
    const strChave = String(chave || '');
    if (!strChave || strChave.startsWith(PREFIXO_ISO) || CHAVES_GLOBAIS.has(strChave)) {
      return strChave;
    }
    return `${PREFIXO_ISO}${obterContextoAtivoGlobal()}__${strChave}`;
  }

  Storage.prototype.getItem = function (chave) {
    if (this === localStorage) {
      return rawGetItem(resolverChaveContextual(chave));
    }
    return rawGetItem(chave);
  };

  Storage.prototype.setItem = function (chave, valor) {
    if (this === localStorage) {
      return rawSetItem(resolverChaveContextual(chave), valor);
    }
    return rawSetItem(chave, valor);
  };

  Storage.prototype.removeItem = function (chave) {
    if (this === localStorage) {
      return rawRemoveItem(resolverChaveContextual(chave));
    }
    return rawRemoveItem(chave);
  };
})();

// =========================================================
// 2. NAVEGAÇÃO PRINCIPAL (SIDEBAR) E CALCULADORAS
// =========================================================
const navButtons = document.querySelectorAll('.nav-tab-btn');
const tabViews = document.querySelectorAll('.tab-view');

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    navButtons.forEach((b) => b.classList.remove('active'));
    tabViews.forEach((v) => v.classList.remove('active'));

    btn.classList.add('active');
    const alvo = document.getElementById(btn.dataset.tab);
    if (alvo) alvo.classList.add('active');
  });
});

const subCalcButtons = document.querySelectorAll('.sub-calc-btn');
const calcViews = document.querySelectorAll('.calc-view');

subCalcButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    subCalcButtons.forEach((b) => b.classList.remove('active'));
    calcViews.forEach((v) => v.classList.remove('active'));

    btn.classList.add('active');
    const alvoCalc = document.getElementById(btn.dataset.calc);
    if (alvoCalc) alvoCalc.classList.add('active');
  });
});

const selectSexoNavy = document.getElementById('sexo-navy');
const grupoQuadril = document.getElementById('grupo-quadril');

if (selectSexoNavy && grupoQuadril) {
  selectSexoNavy.addEventListener('change', (e) => {
    grupoQuadril.style.display = e.target.value === 'f' ? 'flex' : 'none';
  });
}

const formNavy = document.getElementById('form-navy');
if (formNavy) {
  formNavy.addEventListener('submit', (e) => {
    e.preventDefault();
    const sexo = document.getElementById('sexo-navy').value;
    const altura = parseFloat(document.getElementById('altura-navy').value);
    const pescoco = parseFloat(document.getElementById('pescoco-navy').value);
    const cintura = parseFloat(document.getElementById('cintura-navy').value);
    const quadril = parseFloat(document.getElementById('quadril-navy')?.value || 0);

    const bf = calcularGorduraNavy(sexo, altura, pescoco, cintura, quadril);
    document.getElementById('val-bf').textContent = `${bf.toFixed(1)}%`;
    document.getElementById('resultado-navy').classList.remove('hidden');
  });
}

// =========================================================
// 3. AVALIAÇÃO FÍSICA (ABA EVOLUÇÃO) & AVATAR LATERAL
// =========================================================
const btnAbrirModalAval = document.getElementById('btn-abrir-modal-aval');
const btnFecharModalAval = document.getElementById('btn-fechar-modal-aval');
const modalAvaliacao = document.getElementById('modal-avaliacao');
const formAvaliacao = document.getElementById('form-avaliacao');
const listaAvaliacoes = document.getElementById('lista-avaliacoes');
const inputData = document.getElementById('aval-data');
const resumoAtual = document.getElementById('resumo-atual');

const KEY_MEDIDAS_EXTRAS_EVOLUCAO = 'nutricao_livre_medidas_extras_evolucao';
const estadoFiltroPeriodoEvolucaoGratuito = {
  modo: 'todo',
  idxInicio: 0,
  idxFim: -1
};
let graficoEvolucaoInstancia = null;
let isSincronizandoTabelaEvolucao = false;
let rascunhoMedidasModalAtual = { braco: null, coxa: null };

function arrumarBotaoEModalRegistrarAvaliacao() {
  const btnAbrir = document.getElementById('btn-abrir-modal-aval');
  if (btnAbrir) {
    btnAbrir.innerHTML = '➕ Registrar Nova Avaliação';
    btnAbrir.style.display = 'inline-flex';
    btnAbrir.style.alignItems = 'center';
    btnAbrir.style.justifyContent = 'center';
    btnAbrir.style.gap = '8px';
    btnAbrir.style.fontWeight = '700';
  }

  const modal = document.getElementById('modal-avaliacao');
  if (modal) {
    const tituloModal = modal.querySelector('h2, h3');
    if (tituloModal && /registar/i.test(tituloModal.textContent || '')) {
      tituloModal.textContent = tituloModal.textContent.replace(/registar/i, 'Registrar');
    }
  }
}

function lerMapaMedidasExtrasEvolucao() {
  try {
    return JSON.parse(localStorage.getItem(KEY_MEDIDAS_EXTRAS_EVOLUCAO) || '{}');
  } catch (e) {
    return {};
  }
}

function gerarChaveRegistroMedidas(item) {
  if (item && item.id !== undefined && item.id !== null) {
    return `id_${item.id}`;
  }
  const iso = normalizarDataIsoEvolucao(item?.data);
  return `${iso}_${Number(item?.peso || 0)}_${Number(item?.bf || 0)}`;
}

function salvarMedidasExtrasEvolucao(dataIso, peso, bf, braco, coxa, itemId) {
  const mapa = lerMapaMedidasExtrasEvolucao();
  const payload = {
    braco: braco !== null && !isNaN(braco) && braco > 0 ? Number(braco.toFixed(1)) : null,
    coxa: coxa !== null && !isNaN(coxa) && coxa > 0 ? Number(coxa.toFixed(1)) : null
  };

  if (itemId !== undefined && itemId !== null) {
    mapa[`id_${itemId}`] = payload;
  }
  if (dataIso) {
    const iso = normalizarDataIsoEvolucao(dataIso);
    mapa[`${iso}_${Number(peso || 0)}_${Number(bf || 0)}`] = payload;
    if (peso) {
      mapa[`${iso}_${Number(peso)}`] = payload;
    }
  }
  localStorage.setItem(KEY_MEDIDAS_EXTRAS_EVOLUCAO, JSON.stringify(mapa));
}

function garantirCamposMedidasModalEvolucao() {
  arrumarBotaoEModalRegistrarAvaliacao();
  if (!formAvaliacao) return;

  if (!document.getElementById('grupo-medidas-braco-coxa-modal')) {
    const inputBf = document.getElementById('aval-bf');
    const grupoRef = inputBf ? (inputBf.closest('.form-group') || inputBf.parentElement) : null;
    if (!grupoRef || !grupoRef.parentNode) return;

    const classeInput = inputBf ? inputBf.className : '';
    const estiloBaseInput = 'width:100%; min-width:0; max-width:100%; box-sizing:border-box; display:block;';

    const rowMedidas = document.createElement('div');
    rowMedidas.id = 'grupo-medidas-braco-coxa-modal';
    rowMedidas.style.cssText = 'display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1fr); gap:12px; width:100%; box-sizing:border-box; margin-top:12px; margin-bottom:16px;';
    rowMedidas.innerHTML = `
      <div class="form-group" style="margin:0; min-width:0; width:100%; box-sizing:border-box;">
        <label for="aval-braco" style="display:block; margin-bottom:6px; font-size:0.82rem; color:#d1d5db; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          Bíceps (cm) <small style="color:#9ca3af; font-weight:400;">(opcional)</small>
        </label>
        <input type="number" id="aval-braco" class="${classeInput}" style="${estiloBaseInput}" step="0.1" min="0" placeholder="Ex: 37.5">
      </div>
      <div class="form-group" style="margin:0; min-width:0; width:100%; box-sizing:border-box;">
        <label for="aval-coxa" style="display:block; margin-bottom:6px; font-size:0.82rem; color:#d1d5db; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          Coxa (cm) <small style="color:#9ca3af; font-weight:400;">(opcional)</small>
        </label>
        <input type="number" id="aval-coxa" class="${classeInput}" style="${estiloBaseInput}" step="0.1" min="0" placeholder="Ex: 56.0">
      </div>
    `;

    grupoRef.parentNode.insertBefore(rowMedidas, grupoRef.nextSibling);
  }
}

garantirCamposMedidasModalEvolucao();

// Captura em tempo real o que for digitado em Bíceps e Coxa antes de qualquer reset
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'aval-braco') {
    const v = parseFloat(String(e.target.value || '').replace(',', '.'));
    rascunhoMedidasModalAtual.braco = !isNaN(v) && v > 0 ? Number(v.toFixed(1)) : null;
  } else if (e.target && e.target.id === 'aval-coxa') {
    const v = parseFloat(String(e.target.value || '').replace(',', '.'));
    rascunhoMedidasModalAtual.coxa = !isNaN(v) && v > 0 ? Number(v.toFixed(1)) : null;
  }
}, true);

if (inputData) {
  inputData.value = new Date().toISOString().split('T')[0];
}

if (btnAbrirModalAval && modalAvaliacao) {
  btnAbrirModalAval.addEventListener('click', (e) => {
    e.preventDefault();
    garantirCamposMedidasModalEvolucao();
    rascunhoMedidasModalAtual = { braco: null, coxa: null };
    if (document.getElementById('aval-braco')) document.getElementById('aval-braco').value = '';
    if (document.getElementById('aval-coxa')) document.getElementById('aval-coxa').value = '';

    const campoData = document.getElementById('aval-data');
    if (campoData && !campoData.value) {
      campoData.value = new Date().toISOString().split('T')[0];
    }
    modalAvaliacao.classList.remove('hidden');
    setTimeout(() => {
      document.getElementById('aval-peso')?.focus();
    }, 30);
  });
}

if (btnFecharModalAval && modalAvaliacao) {
  btnFecharModalAval.addEventListener('click', () => modalAvaliacao.classList.add('hidden'));
}

if (modalAvaliacao) {
  modalAvaliacao.addEventListener('click', (e) => {
    if (e.target === modalAvaliacao) modalAvaliacao.classList.add('hidden');
  });
}

function normalizarDataIsoEvolucao(dataStr) {
  if (!dataStr || typeof dataStr !== 'string') return '';
  const limpa = dataStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(limpa)) return limpa.slice(0, 10);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpa)) {
    const p = limpa.split('/');
    return `${p[2]}-${p[1]}-${p[0]}`;
  }
  return limpa;
}

function formatarDataCurtaEvolucao(dataStr) {
  const iso = normalizarDataIsoEvolucao(dataStr);
  if (iso && iso.includes('-')) {
    const p = iso.split('-');
    return `${p[2]}/${p[1]}`;
  }
  return dataStr || '--/--';
}

function formatarDataCompletaEvolucao(dataStr) {
  const iso = normalizarDataIsoEvolucao(dataStr);
  if (iso && iso.includes('-')) {
    const p = iso.split('-');
    return `${p[2]}/${p[1]}/${p[0]}`;
  }
  return dataStr || '--/--/----';
}

function normalizarIndicesCustomEvolucao(total) {
  if (total <= 1) {
    estadoFiltroPeriodoEvolucaoGratuito.idxInicio = 0;
    estadoFiltroPeriodoEvolucaoGratuito.idxFim = 0;
    return { ini: 0, fim: 0 };
  }

  let i1 = Number(estadoFiltroPeriodoEvolucaoGratuito.idxInicio);
  let i2 = Number(estadoFiltroPeriodoEvolucaoGratuito.idxFim);

  if (isNaN(i1) || i1 < 0 || i1 >= total) i1 = 0;
  if (isNaN(i2) || i2 < 0 || i2 >= total) i2 = total - 1;

  if (i1 === i2) {
    if (i1 < total - 1) {
      i2 = total - 1;
    } else {
      i1 = 0;
    }
  }

  const ini = Math.min(i1, i2);
  const fim = Math.max(i1, i2);
  estadoFiltroPeriodoEvolucaoGratuito.idxInicio = ini;
  estadoFiltroPeriodoEvolucaoGratuito.idxFim = fim;
  return { ini, fim };
}

function filtrarHistoricoPorPeriodoGratuito(avals) {
  const total = avals.length;
  if (total === 0) return [];

  const modo = estadoFiltroPeriodoEvolucaoGratuito.modo || 'todo';
  if (modo === 'todo' || total === 1) return avals.slice();
  if (modo === 'ultima') return avals.slice(-2);

  if (modo === 'custom') {
    const { ini, fim } = normalizarIndicesCustomEvolucao(total);
    return avals.slice(ini, fim + 1);
  }

  const diasJanela = parseInt(modo, 10);
  if (!isNaN(diasJanela) && diasJanela > 0) {
    const ultimaIso = normalizarDataIsoEvolucao(avals[total - 1].data);
    const dataRef = ultimaIso && ultimaIso.includes('-')
      ? new Date(`${ultimaIso}T12:00:00`)
      : new Date();
    const limiteMs = dataRef.getTime() - (diasJanela * 24 * 60 * 60 * 1000);

    const dentroJanela = avals.filter((a) => {
      const iso = normalizarDataIsoEvolucao(a.data);
      if (!iso || !iso.includes('-')) return true;
      return new Date(`${iso}T12:00:00`).getTime() >= limiteMs;
    });

    if (dentroJanela.length >= 2) return dentroJanela;
    return avals.slice(-2);
  }

  return avals.slice();
}

// Mantém a curva contínua caso alguma avaliação intermediária/final não tenha medida registrada
function construirSerieComContinuidade(avalsFiltradas, campo) {
  let ultimoValido = null;
  const valores = [];
  const ehEstimado = [];

  avalsFiltradas.forEach((a) => {
    const v = parseFloat(a[campo]);
    if (!isNaN(v) && v > 0) {
      ultimoValido = Number(v.toFixed(1));
      valores.push(ultimoValido);
      ehEstimado.push(false);
    } else if (ultimoValido !== null) {
      valores.push(ultimoValido);
      ehEstimado.push(true);
    } else {
      valores.push(null);
      ehEstimado.push(false);
    }
  });

  return { valores, ehEstimado };
}

function renderizarGraficoEvolucaoComMedidas(avalsFiltradas) {
  const canvas = document.getElementById('graficoEvolucao');
  if (!canvas || typeof Chart === 'undefined') return;

  const wrapper = canvas.closest('.canvas-wrapper') || canvas.parentElement;
  if (wrapper) {
    wrapper.style.height = '380px';
    wrapper.style.minHeight = '380px';
  }

  const cardGrafico = canvas.closest('.grafico-box') || canvas.closest('.painel-card');
  const badgeTopo = cardGrafico ? cardGrafico.querySelector('.badge-status') : null;
  if (badgeTopo) {
    badgeTopo.textContent = 'Composição & Medidas (Bíceps / Coxa)';
  }

  if (typeof Chart.getChart === 'function') {
    const anterior = Chart.getChart(canvas);
    if (anterior) anterior.destroy();
  }
  if (graficoEvolucaoInstancia) {
    try { graficoEvolucaoInstancia.destroy(); } catch (e) {}
    graficoEvolucaoInstancia = null;
  }

  const labels = avalsFiltradas.map((a, i) => formatarDataCurtaEvolucao(a.data) || `#${i + 1}`);
  const serieMagra = avalsFiltradas.map((a) => {
    const v = parseFloat(a.massaMagraKg ?? a.massaMagra);
    return !isNaN(v) && v > 0 ? Number(v.toFixed(1)) : null;
  });
  const serieGorda = avalsFiltradas.map((a) => {
    const v = parseFloat(a.massaGordaKg ?? a.massaGorda);
    return !isNaN(v) && v >= 0 ? Number(v.toFixed(1)) : null;
  });

  const infoBraco = construirSerieComContinuidade(avalsFiltradas, 'braco');
  const infoCoxa = construirSerieComContinuidade(avalsFiltradas, 'coxa');
  const serieBraco = infoBraco.valores;
  const serieCoxa = infoCoxa.valores;

  const todosValores = [...serieMagra, ...serieGorda, ...serieBraco, ...serieCoxa]
    .filter((v) => v !== null && !isNaN(v));

  let yMin = 0;
  let yMax = 70;
  if (todosValores.length > 0) {
    const menor = Math.min(...todosValores);
    const maior = Math.max(...todosValores);
    yMin = Math.max(0, Math.floor((menor - 2) / 2) * 2);
    yMax = Math.ceil((maior + 2) / 2) * 2;
    if (yMax - yMin < 8) {
      yMax = yMin + 8;
    }
  }

  const datasets = [
    {
      label: 'Massa Muscular / Magra (kg)',
      data: serieMagra,
      borderColor: '#00c462',
      backgroundColor: 'rgba(0, 196, 98, 0.12)',
      borderWidth: 2.5,
      pointRadius: 5,
      pointHoverRadius: 7,
      pointBackgroundColor: '#00c462',
      tension: 0.3,
      fill: true,
      spanGaps: true
    },
    {
      label: 'Massa Gorda (kg)',
      data: serieGorda,
      borderColor: '#f59e0b',
      backgroundColor: 'rgba(245, 158, 11, 0.10)',
      borderWidth: 2.5,
      pointRadius: 5,
      pointHoverRadius: 7,
      pointBackgroundColor: '#f59e0b',
      tension: 0.3,
      fill: true,
      spanGaps: true
    },
    {
      label: 'Bíceps (cm)',
      data: serieBraco,
      borderColor: '#38bdf8',
      backgroundColor: 'rgba(56, 189, 248, 0.12)',
      borderWidth: 2.4,
      pointRadius: infoBraco.ehEstimado.map((est) => (est ? 3 : 5)),
      pointHoverRadius: 7,
      pointBackgroundColor: infoBraco.ehEstimado.map((est) => (est ? '#111317' : '#38bdf8')),
      pointBorderColor: '#38bdf8',
      pointBorderWidth: 2,
      segment: {
        borderDash: (ctx) => (infoBraco.ehEstimado[ctx.p1DataIndex] ? [5, 5] : undefined)
      },
      tension: 0.3,
      fill: false,
      spanGaps: true
    },
    {
      label: 'Coxa (cm)',
      data: serieCoxa,
      borderColor: '#a855f7',
      backgroundColor: 'rgba(168, 85, 247, 0.12)',
      borderWidth: 2.4,
      pointRadius: infoCoxa.ehEstimado.map((est) => (est ? 3 : 5)),
      pointHoverRadius: 7,
      pointBackgroundColor: infoCoxa.ehEstimado.map((est) => (est ? '#111317' : '#a855f7')),
      pointBorderColor: '#a855f7',
      pointBorderWidth: 2,
      segment: {
        borderDash: (ctx) => (infoCoxa.ehEstimado[ctx.p1DataIndex] ? [5, 5] : undefined)
      },
      tension: 0.3,
      fill: false,
      spanGaps: true
    }
  ];

  graficoEvolucaoInstancia = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: '#d1d5db',
            boxWidth: 22,
            boxHeight: 8,
            padding: 12,
            font: { size: 11, weight: '600' }
          }
        },
        tooltip: {
          backgroundColor: '#111317',
          borderColor: 'rgba(255,255,255,0.14)',
          borderWidth: 1,
          titleColor: '#ffffff',
          bodyColor: '#e5e7eb',
          padding: 10,
          callbacks: {
            label: function (ctx) {
              const val = ctx.parsed.y;
              if (val === null || val === undefined) return null;
              let sufixo = '';
              if (ctx.dataset.label.includes('Bíceps') && infoBraco.ehEstimado[ctx.dataIndex]) {
                sufixo = ' (mantido)';
              } else if (ctx.dataset.label.includes('Coxa') && infoCoxa.ehEstimado[ctx.dataIndex]) {
                sufixo = ' (mantida)';
              }
              return ` ${ctx.dataset.label}: ${val}${sufixo}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#9ca3af', font: { size: 11 } }
        },
        y: {
          min: yMin,
          max: yMax,
          grid: { color: 'rgba(255, 255, 255, 0.07)' },
          ticks: {
            stepSize: 2,
            autoSkip: false,
            precision: 0,
            color: '#9ca3af',
            font: { size: 10 }
          }
        }
      }
    }
  });
}

function renderizarCardProgressoEvolucaoGratuita(avalsTodas, avalsFiltradas) {
  const painelProgresso = document.querySelector('#tab-evolucao .barra-deltas');
  if (!painelProgresso) return;

  const modo = estadoFiltroPeriodoEvolucaoGratuito.modo || 'todo';
  const { ini: iniIdx, fim: fimIdx } = normalizarIndicesCustomEvolucao(avalsTodas.length);

  const avInicial = avalsFiltradas.length >= 2 ? avalsFiltradas[0] : null;
  const avFinal = avalsFiltradas.length >= 2 ? avalsFiltradas[avalsFiltradas.length - 1] : null;

  const formatarDelta = (valIni, valFim, unidade, inverterCorPositiva, corNeutraPeso) => {
    const nIni = parseFloat(valIni);
    const nFim = parseFloat(valFim);
    if (!avInicial || !avFinal || isNaN(nIni) || isNaN(nFim) || (nIni === 0 && nFim === 0)) {
      return { texto: `0.0 ${unidade}`, cor: '#9ca3af' };
    }
    const diff = Number((nFim - nIni).toFixed(1));
    const sinal = diff > 0 ? '+' : '';
    let cor = '#9ca3af';

    if (diff !== 0) {
      if (corNeutraPeso) {
        cor = diff < 0 ? '#ef4444' : '#00c462';
      } else if (inverterCorPositiva) {
        cor = diff < 0 ? '#00c462' : '#ef4444';
      } else {
        cor = diff > 0 ? '#00c462' : '#ef4444';
      }
    }

    return { texto: `${sinal}${diff.toFixed(1)} ${unidade}`, cor };
  };

  // Busca primeira e última medida válida do período para Bíceps e Coxa
  const obterPrimeiroEUltimoValidos = (campo) => {
    const validos = avalsFiltradas
      .map((a) => parseFloat(a[campo]))
      .filter((v) => !isNaN(v) && v > 0);
    if (validos.length < 2) return { ini: null, fim: null };
    return { ini: validos[0], fim: validos[validos.length - 1] };
  };

  const bracoPar = obterPrimeiroEUltimoValidos('braco');
  const coxaPar = obterPrimeiroEUltimoValidos('coxa');

  const dPeso = formatarDelta(avInicial?.peso, avFinal?.peso, 'kg', false, true);
  const dBf = formatarDelta(avInicial?.bf, avFinal?.bf, '%', true, false);
  const dMagra = formatarDelta(
    avInicial?.massaMagraKg ?? avInicial?.massaMagra,
    avFinal?.massaMagraKg ?? avFinal?.massaMagra,
    'kg',
    false,
    false
  );
  const dGorda = formatarDelta(
    avInicial?.massaGordaKg ?? avInicial?.massaGorda,
    avFinal?.massaGordaKg ?? avFinal?.massaGorda,
    'kg',
    true,
    false
  );
  const dBraco = formatarDelta(bracoPar.ini, bracoPar.fim, 'cm', false, false);
  const dCoxa = formatarDelta(coxaPar.ini, coxaPar.fim, 'cm', false, false);

  const opcoesIniHtml = avalsTodas.map((a, idx) =>
    `<option value="${idx}" ${idx === iniIdx ? 'selected' : ''}>${idx + 1}ª (${formatarDataCurtaEvolucao(a.data)})</option>`
  ).join('');

  const opcoesFimHtml = avalsTodas.map((a, idx) =>
    `<option value="${idx}" ${idx === fimIdx ? 'selected' : ''}>${idx + 1}ª (${formatarDataCurtaEvolucao(a.data)})</option>`
  ).join('');

  const linhaItemHtml = (corPonto, rotulo, objDelta) => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 13px; border-radius:10px; background:#111317; border:1px solid rgba(255,255,255,0.06);">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="width:7px; height:7px; border-radius:50%; background:${corPonto}; display:inline-block;"></span>
        <span style="color:#e5e7eb; font-size:0.83rem; font-weight:500;">${rotulo}</span>
      </div>
      <strong style="color:${objDelta.cor}; font-size:0.95rem; font-weight:800;">${objDelta.texto}</strong>
    </div>
  `;

  painelProgresso.innerHTML = `
    <div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
        <h3 style="margin:0; font-size:1.05rem; color:#ffffff; font-weight:800;">Progresso</h3>
        <select id="evolucao-select-periodo-progresso" style="padding:5px 8px; border-radius:7px; background:#111317; border:1px solid rgba(255,255,255,0.14); color:#e5e7eb; font-size:0.74rem; cursor:pointer; max-width:195px;">
          <option value="todo" ${modo === 'todo' ? 'selected' : ''}>Todo o período (1ª vs. Última)</option>
          <option value="ultima" ${modo === 'ultima' ? 'selected' : ''}>Última avaliação (Ant. vs. Atual)</option>
          <option value="30" ${modo === '30' ? 'selected' : ''}>Últimos 30 dias</option>
          <option value="60" ${modo === '60' ? 'selected' : ''}>Últimos 60 dias</option>
          <option value="90" ${modo === '90' ? 'selected' : ''}>Últimos 90 dias</option>
          <option value="180" ${modo === '180' ? 'selected' : ''}>Últimos 6 meses</option>
          <option value="custom" ${modo === 'custom' ? 'selected' : ''}>Escolher datas (De → Até)</option>
        </select>
      </div>

      <div id="evolucao-box-datas-custom-progresso" style="display:${modo === 'custom' ? 'grid' : 'none'}; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
        <select id="evolucao-prog-data-ini" style="padding:4px 6px; border-radius:6px; background:#111317; border:1px solid rgba(255,255,255,0.12); color:#d1d5db; font-size:0.72rem;">${opcoesIniHtml}</select>
        <select id="evolucao-prog-data-fim" style="padding:4px 6px; border-radius:6px; background:#111317; border:1px solid rgba(255,255,255,0.12); color:#d1d5db; font-size:0.72rem;">${opcoesFimHtml}</select>
      </div>

      <small style="display:block; color:#9ca3af; font-size:0.73rem; margin-bottom:12px;">
        ${avInicial && avFinal ? `Período: ${formatarDataCurtaEvolucao(avInicial.data)} → ${formatarDataCurtaEvolucao(avFinal.data)}` : 'Registre ao menos 2 avaliações'}
      </small>
    </div>

    <div class="delta-lista" style="display:flex; flex-direction:column; gap:8px;">
      ${linhaItemHtml('#f4f4f5', 'Peso Corporal', dPeso)}
      ${linhaItemHtml('#e5e7eb', 'Gordura Corporal', dBf)}
      ${linhaItemHtml('#00c462', 'Massa Muscular / Magra', dMagra)}
      ${linhaItemHtml('#f59e0b', 'Massa Gorda', dGorda)}
      ${linhaItemHtml('#38bdf8', 'Braço / Bíceps', dBraco)}
      ${linhaItemHtml('#a855f7', 'Coxa', dCoxa)}
    </div>
  `;

  const selPeriodo = document.getElementById('evolucao-select-periodo-progresso');
  const selIni = document.getElementById('evolucao-prog-data-ini');
  const selFim = document.getElementById('evolucao-prog-data-fim');

  if (selPeriodo) {
    selPeriodo.addEventListener('change', () => {
      estadoFiltroPeriodoEvolucaoGratuito.modo = selPeriodo.value;
      if (selPeriodo.value === 'custom') {
        estadoFiltroPeriodoEvolucaoGratuito.idxInicio = 0;
        estadoFiltroPeriodoEvolucaoGratuito.idxFim = Math.max(0, avalsTodas.length - 1);
      }
      atualizarTabelaEHistorico();
    });
  }

  if (selIni) {
    selIni.addEventListener('change', () => {
      const novoIni = parseInt(selIni.value, 10) || 0;
      estadoFiltroPeriodoEvolucaoGratuito.idxInicio = novoIni;
      if (avalsTodas.length >= 2 && novoIni === estadoFiltroPeriodoEvolucaoGratuito.idxFim) {
        estadoFiltroPeriodoEvolucaoGratuito.idxFim = novoIni < avalsTodas.length - 1 ? avalsTodas.length - 1 : 0;
      }
      atualizarTabelaEHistorico();
    });
  }

  if (selFim) {
    selFim.addEventListener('change', () => {
      const novoFim = parseInt(selFim.value, 10) || 0;
      estadoFiltroPeriodoEvolucaoGratuito.idxFim = novoFim;
      if (avalsTodas.length >= 2 && novoFim === estadoFiltroPeriodoEvolucaoGratuito.idxInicio) {
        estadoFiltroPeriodoEvolucaoGratuito.idxInicio = novoFim > 0 ? 0 : avalsTodas.length - 1;
      }
      atualizarTabelaEHistorico();
    });
  }
}

async function atualizarTabelaEHistorico() {
  if (isSincronizandoTabelaEvolucao) return;
  isSincronizandoTabelaEvolucao = true;

  try {
    arrumarBotaoEModalRegistrarAvaliacao();
    const bruto = await obterHistorico();
    const mapaExtras = lerMapaMedidasExtrasEvolucao();

    const historico = (Array.isArray(bruto) ? bruto : [])
      .map((item) => {
        const isoData = normalizarDataIsoEvolucao(item.data);
        const extra = (item.id !== undefined && item.id !== null ? mapaExtras[`id_${item.id}`] : null) ||
          mapaExtras[`${isoData}_${Number(item.peso)}_${Number(item.bf || 0)}`] ||
          mapaExtras[`${isoData}_${Number(item.peso)}`] || {};
        const bracoVal = item.braco !== undefined && item.braco !== null ? item.braco : extra.braco;
        const coxaVal = item.coxa !== undefined && item.coxa !== null ? item.coxa : extra.coxa;
        return Object.assign({}, item, {
          dataIso: isoData,
          braco: bracoVal || null,
          coxa: coxaVal || null
        });
      })
      .sort((a, b) => String(a.dataIso || '').localeCompare(String(b.dataIso || '')));

    const tabelaHist = listaAvaliacoes ? listaAvaliacoes.closest('table') : null;
    const theadTr = tabelaHist ? tabelaHist.querySelector('thead tr') : null;
    if (theadTr && !theadTr.querySelector('.th-evol-braco')) {
      const thAcoes = theadTr.querySelector('.col-acoes') || theadTr.lastElementChild;
      const thBraco = document.createElement('th');
      thBraco.className = 'th-evol-braco';
      thBraco.textContent = 'Bíceps';

      const thCoxa = document.createElement('th');
      thCoxa.className = 'th-evol-coxa';
      thCoxa.textContent = 'Coxa';

      theadTr.insertBefore(thBraco, thAcoes);
      theadTr.insertBefore(thCoxa, thAcoes);
    }

    const historicoFiltrado = filtrarHistoricoPorPeriodoGratuito(historico);
    renderizarCardProgressoEvolucaoGratuita(historico, historicoFiltrado);
    renderizarGraficoEvolucaoComMedidas(historicoFiltrado);

    if (!listaAvaliacoes) return;
    listaAvaliacoes.innerHTML = '';

    if (historico.length === 0) {
      listaAvaliacoes.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #94a3b8;">Nenhuma avaliação cadastrada ainda.</td></tr>`;
      if (resumoAtual) resumoAtual.classList.add('hidden');
      return;
    }

    if (resumoAtual) resumoAtual.classList.remove('hidden');

    const ultimo = historico[historico.length - 1];
    const elMassaMagra = document.getElementById('resumo-massa-magra');
    const elMassaGorda = document.getElementById('resumo-massa-gorda');
    const elBfAtual = document.getElementById('resumo-bf');

    if (elMassaMagra) {
      elMassaMagra.textContent = `${ultimo.massaMagraKg || ultimo.massaMagra || '0.0'} kg`;
    }
    if (elMassaGorda) {
      elMassaGorda.textContent = `${ultimo.massaGordaKg || ultimo.massaGorda || '0.0'} kg`;
    }
    if (elBfAtual) {
      elBfAtual.textContent = `${ultimo.bf || '0'}%`;
    }

    historico.forEach((item) => {
      const dataFormatada = formatarDataCompletaEvolucao(item.data);
      const bracoTxt = item.braco ? `${Number(item.braco).toFixed(1)} cm` : '—';
      const coxaTxt = item.coxa ? `${Number(item.coxa).toFixed(1)} cm` : '—';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${dataFormatada}</td>
        <td>${item.peso} kg</td>
        <td>${item.bf}%</td>
        <td style="color:#10b981;">${item.massaMagraKg || item.massaMagra || '0.0'} kg</td>
        <td style="color:#f59e0b;">${item.massaGordaKg || item.massaGorda || '0.0'} kg</td>
        <td class="celula-medida-editavel" data-campo="braco" data-id="${item.id ?? ''}" data-data="${item.dataIso}" data-peso="${item.peso}" data-bf="${item.bf || 0}" data-valor="${item.braco || ''}" title="Clique para informar ou editar Bíceps (cm)" style="color:#38bdf8; font-weight:600; cursor:pointer;">${bracoTxt}</td>
        <td class="celula-medida-editavel" data-campo="coxa" data-id="${item.id ?? ''}" data-data="${item.dataIso}" data-peso="${item.peso}" data-bf="${item.bf || 0}" data-valor="${item.coxa || ''}" title="Clique para informar ou editar Coxa (cm)" style="color:#c084fc; font-weight:600; cursor:pointer;">${coxaTxt}</td>
        <td><button class="btn-del-item" data-id="${item.id}">&times;</button></td>
      `;
      listaAvaliacoes.appendChild(tr);
    });
  } finally {
    setTimeout(() => {
      isSincronizandoTabelaEvolucao = false;
    }, 30);
  }
}

if (listaAvaliacoes && typeof MutationObserver !== 'undefined') {
  const obsListaAvaliacoes = new MutationObserver(() => {
    if (!isSincronizandoTabelaEvolucao) {
      atualizarTabelaEHistorico();
    }
  });
  obsListaAvaliacoes.observe(listaAvaliacoes, { childList: true });
}

if (formAvaliacao) {
  // Captura os valores antes de qualquer outro listener limpar o formulário
  formAvaliacao.addEventListener('submit', async (e) => {
    e.preventDefault();
    garantirCamposMedidasModalEvolucao();

    const data = document.getElementById('aval-data').value;
    const peso = parseFloat(document.getElementById('aval-peso').value);
    const bf = parseFloat(document.getElementById('aval-bf').value);

    const domBraco = parseFloat(String(document.getElementById('aval-braco')?.value || '').replace(',', '.'));
    const domCoxa = parseFloat(String(document.getElementById('aval-coxa')?.value || '').replace(',', '.'));

    const braco = !isNaN(domBraco) && domBraco > 0
      ? Number(domBraco.toFixed(1))
      : rascunhoMedidasModalAtual.braco;
    const coxa = !isNaN(domCoxa) && domCoxa > 0
      ? Number(domCoxa.toFixed(1))
      : rascunhoMedidasModalAtual.coxa;

    const massaGordaKg = parseFloat(((peso * bf) / 100).toFixed(2));
    const massaMagraKg = parseFloat((peso - massaGordaKg).toFixed(2));

    salvarMedidasExtrasEvolucao(data, peso, bf, braco, coxa, null);
    const salvo = await salvarAvaliacao({ data, peso, bf, massaMagraKg, massaGordaKg, braco, coxa });
    if (salvo && salvo.id !== undefined) {
      salvarMedidasExtrasEvolucao(data, peso, bf, braco, coxa, salvo.id);
    }

    rascunhoMedidasModalAtual = { braco: null, coxa: null };
    await atualizarTabelaEHistorico();
    if (modalAvaliacao) modalAvaliacao.classList.add('hidden');

    document.getElementById('aval-peso').value = '';
    document.getElementById('aval-bf').value = '';
    if (document.getElementById('aval-braco')) document.getElementById('aval-braco').value = '';
    if (document.getElementById('aval-coxa')) document.getElementById('aval-coxa').value = '';
  }, true);
}

if (listaAvaliacoes) {
  listaAvaliacoes.addEventListener('click', async (e) => {
    if (e.target.classList.contains('btn-del-item')) {
      const id = e.target.dataset.id;
      if (id) {
        await removerRegistro(id);
        await atualizarTabelaEHistorico();
      }
      return;
    }

    // Edição rápida ao clicar em Bíceps ou Coxa na tabela
    const celMedida = e.target.closest('.celula-medida-editavel');
    if (celMedida) {
      const campo = celMedida.dataset.campo;
      const nomeCampo = campo === 'braco' ? 'Bíceps (cm)' : 'Coxa (cm)';
      const atual = celMedida.dataset.valor || '';
      const entrada = prompt(`Informe a medida de ${nomeCampo} para ${formatarDataCompletaEvolucao(celMedida.dataset.data)}:`, atual);
      if (entrada === null) return;

      const novoNum = parseFloat(String(entrada).replace(',', '.'));
      const valorFinal = !isNaN(novoNum) && novoNum > 0 ? Number(novoNum.toFixed(1)) : null;

      const mapa = lerMapaMedidasExtrasEvolucao();
      const idReg = celMedida.dataset.id;
      const chaveId = idReg ? `id_${idReg}` : null;
      const chaveComp = `${celMedida.dataset.data}_${Number(celMedida.dataset.peso)}_${Number(celMedida.dataset.bf)}`;
      const regAtual = (chaveId && mapa[chaveId]) || mapa[chaveComp] || { braco: null, coxa: null };
      regAtual[campo] = valorFinal;

      if (chaveId) mapa[chaveId] = regAtual;
      mapa[chaveComp] = regAtual;
      localStorage.setItem(KEY_MEDIDAS_EXTRAS_EVOLUCAO, JSON.stringify(mapa));

      await atualizarTabelaEHistorico();
    }
  });
}

const btnLimpar = document.getElementById('btn-limpar-historico');
if (btnLimpar) {
  btnLimpar.addEventListener('click', async () => {
    if (confirm('Deseja apagar todas as avaliações registradas?')) {
      localStorage.removeItem(KEY_MEDIDAS_EXTRAS_EVOLUCAO);
      await limparTudo();
      await atualizarTabelaEHistorico();
    }
  });
}

atualizarTabelaEHistorico();

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tab="tab-evolucao"]')) {
    setTimeout(() => {
      atualizarTabelaEHistorico();
    }, 50);
  }
});

const btnEnviarAvaliacao = document.getElementById('btn-enviar-avaliacao');
if (btnEnviarAvaliacao) {
  btnEnviarAvaliacao.addEventListener('click', () => {
    garantirCamposMedidasModalEvolucao();
    rascunhoMedidasModalAtual = { braco: null, coxa: null };
    const bfTexto = document.getElementById('val-bf')?.textContent || '';
    const bfValor = parseFloat(bfTexto);
    if (isNaN(bfValor)) return;

    const btnAbaEvolucao = document.querySelector('[data-tab="tab-evolucao"]');
    if (btnAbaEvolucao) btnAbaEvolucao.click();
    if (modalAvaliacao) modalAvaliacao.classList.remove('hidden');

    const inputAvalBf = document.getElementById('aval-bf');
    if (inputAvalBf) inputAvalBf.value = bfValor.toFixed(1);
    if (inputData && !inputData.value) inputData.value = new Date().toISOString().split('T')[0];

    const inputPesoMacro = document.getElementById('peso-macro');
    const inputAvalPeso = document.getElementById('aval-peso');
    if (inputPesoMacro && inputAvalPeso && inputPesoMacro.value) {
      inputAvalPeso.value = inputPesoMacro.value;
    }
  });
}

const inputFoto = document.getElementById('upload-foto-perfil');
const imgAvatar = document.getElementById('avatar-foto-img');
const fotoSalva = localStorage.getItem('usuario_avatar');
if (fotoSalva && imgAvatar) imgAvatar.src = fotoSalva;

if (inputFoto && imgAvatar) {
  inputFoto.addEventListener('change', (e) => {
    const arquivo = e.target.files[0];
    if (arquivo) {
      const leitor = new FileReader();
      leitor.onload = function (evento) {
        const base64Img = evento.target.result;
        imgAvatar.src = base64Img;
        localStorage.setItem('usuario_avatar', base64Img);
      };
      leitor.readAsDataURL(arquivo);
    }
  });
}

// =========================================================
// 4. CALCULADORA DE GASTO ENERGÉTICO (MINHA DIETA)
// =========================================================
const formMacros = document.getElementById('form-macros');
const btnSalvarDieta = document.getElementById('btn-salvar-dieta-ativa');
const selectFormulaTmb = document.getElementById('select-formula-tmb');
const boxMassaMagraTmb = document.getElementById('box-massa-magra-tmb');
const inputMassaMagraTmb = document.getElementById('input-massa-magra-tmb');
const badgeOrigemMm = document.getElementById('badge-origem-mm');
const btnSincronizarMm = document.getElementById('btn-sincronizar-mm');

function obterUltimaMassaMagraEvolucao() {
  const elResumoMm = document.getElementById('resumo-massa-magra');
  if (elResumoMm) {
    const match = elResumoMm.textContent.replace(',', '.').match(/[\d.]+/);
    if (match) {
      const mmResumo = parseFloat(match[0]);
      if (!isNaN(mmResumo) && mmResumo > 0) return mmResumo;
    }
  }

  const linhasTabela = document.querySelectorAll('#tab-evolucao tbody tr');
  if (linhasTabela.length > 0) {
    const ultimaLinha = linhasTabela[linhasTabela.length - 1];
    const celulaMagra = ultimaLinha.cells?.[3];
    if (celulaMagra) {
      const match = celulaMagra.textContent.replace(',', '.').match(/[\d.]+/);
      if (match) {
        const mmTabela = parseFloat(match[0]);
        if (!isNaN(mmTabela) && mmTabela > 0) return mmTabela;
      }
    }
  }

  const historico = JSON.parse(localStorage.getItem('historico_avaliacoes') || '[]');
  if (Array.isArray(historico) && historico.length > 0) {
    const ultimo = historico[historico.length - 1];
    const mm = parseFloat(ultimo.massaMagraKg ?? ultimo.massaMagra ?? ultimo.leanMass);
    if (!isNaN(mm) && mm > 0) return mm;
  }
  return null;
}

function sincronizarMassaMagraDaEvolucao(forcarSobrescrita = false) {
  if (!inputMassaMagraTmb) return;
  const mmEvolucao = obterUltimaMassaMagraEvolucao();
  if (mmEvolucao) {
    if (forcarSobrescrita || !inputMassaMagraTmb.value) {
      inputMassaMagraTmb.value = mmEvolucao.toFixed(1);
    }
    if (badgeOrigemMm) badgeOrigemMm.textContent = `• Evolução: ${mmEvolucao.toFixed(1)} kg`;
  } else if (badgeOrigemMm) {
    badgeOrigemMm.textContent = '• Sem registo na Evolução';
  }
}

function atualizarCalculoDieta() {
  if (!formMacros) return;

  const formula = selectFormulaTmb?.value || 'mifflin';
  const sexo = document.getElementById('sexo-macro').value;
  const idade = parseFloat(document.getElementById('idade-macro').value) || 0;
  const peso = parseFloat(document.getElementById('peso-macro').value) || 0;
  const altura = parseFloat(document.getElementById('altura-macro').value) || 0;
  const atividade = parseFloat(document.getElementById('atividade-macro').value) || 1.2;
  const objetivo = parseFloat(document.getElementById('objetivo-macro').value) || 0;
  const protGKg = parseFloat(document.getElementById('slider-protein').value) || 2.0;
  const gordGKg = parseFloat(document.getElementById('slider-fat').value) || 1.0;

  if (peso >= 25) {
    localStorage.setItem('nutricao_peso_pessoal_cache_kg', String(peso));
  }

  const lblProt = document.getElementById('val-protein');
  const lblGord = document.getElementById('val-fat');
  if (lblProt) lblProt.textContent = protGKg.toFixed(1);
  if (lblGord) lblGord.textContent = gordGKg.toFixed(1);

  const ehKatch = formula === 'katch';
  if (boxMassaMagraTmb) boxMassaMagraTmb.classList.toggle('hidden', !ehKatch);

  ['sexo-macro', 'idade-macro', 'altura-macro', 'peso-macro'].forEach((idCampo) => {
    const campoWrap = document.getElementById(idCampo)?.closest('.campo-calc');
    if (campoWrap) campoWrap.classList.toggle('campo-inativo-formula', ehKatch);
  });

  if (ehKatch && inputMassaMagraTmb && !inputMassaMagraTmb.value) {
    sincronizarMassaMagraDaEvolucao(true);
  }

  let tmb = 0;
  let basePesoMacros = peso;

  if (ehKatch) {
    const massaMagra = parseFloat(inputMassaMagraTmb?.value) || 0;
    if (massaMagra <= 0) return;
    tmb = Math.round(370 + (21.6 * massaMagra));
    basePesoMacros = massaMagra;
  } else {
    if (peso <= 0 || altura <= 0 || idade <= 0) return;
    tmb = Math.round(
      sexo === 'm'
        ? (10 * peso) + (6.25 * altura) - (5 * idade) + 5
        : (10 * peso) + (6.25 * altura) - (5 * idade) - 161
    );
  }

  const tdee = Math.round(tmb * atividade);
  const metaKcal = Math.round(tdee + objetivo);
  const protG = Math.round(basePesoMacros * protGKg);
  const protKcal = protG * 4;
  const gordG = Math.round(basePesoMacros * gordGKg);
  const gordKcal = gordG * 9;
  const carbKcal = Math.max(0, metaKcal - (protKcal + gordKcal));
  const carbG = Math.round(carbKcal / 4);

  document.getElementById('val-tmb').textContent = `${tmb} kcal`;
  document.getElementById('val-tdee').textContent = `${tdee} kcal`;
  document.getElementById('val-meta').textContent = `${metaKcal} kcal`;
  document.getElementById('val-prot').textContent = `${protG}g`;
  document.getElementById('val-prot-kcal').textContent = `${protKcal} kcal`;
  document.getElementById('val-gord').textContent = `${gordG}g`;
  document.getElementById('val-gord-kcal').textContent = `${gordKcal} kcal`;
  document.getElementById('val-carb').textContent = `${carbG}g`;
  document.getElementById('val-carb-kcal').textContent = `${carbKcal} kcal`;
}

if (selectFormulaTmb) {
  selectFormulaTmb.addEventListener('change', () => {
    if (selectFormulaTmb.value === 'katch') sincronizarMassaMagraDaEvolucao(true);
    atualizarCalculoDieta();
  });
}
if (inputMassaMagraTmb) inputMassaMagraTmb.addEventListener('input', atualizarCalculoDieta);
if (btnSincronizarMm) {
  btnSincronizarMm.addEventListener('click', () => {
    sincronizarMassaMagraDaEvolucao(true);
    atualizarCalculoDieta();
  });
}

function aplicarNoPlaneamentoAtivo(dieta) {
  if (!dieta) return;
  const elMeta = document.getElementById('perfil-meta-kcal');
  const elProt = document.getElementById('perfil-prot');
  const elProtK = document.getElementById('perfil-prot-kcal');
  const elGord = document.getElementById('perfil-gord');
  const elGordK = document.getElementById('perfil-gord-kcal');
  const elCarb = document.getElementById('perfil-carb');
  const elCarbK = document.getElementById('perfil-carb-kcal');
  const elData = document.getElementById('perfil-data-calculo');

  if (elMeta) elMeta.textContent = dieta.metaKcal || `${dieta.kcal} kcal`;
  if (elProt) elProt.textContent = dieta.protG || `${dieta.prot} g`;
  if (elProtK) elProtK.textContent = dieta.protKcal || `${Math.round(parseFloat(dieta.prot || 0) * 4)} kcal`;
  if (elGord) elGord.textContent = dieta.gordG || `${dieta.gord} g`;
  if (elGordK) elGordK.textContent = dieta.gordKcal || `${Math.round(parseFloat(dieta.gord || 0) * 9)} kcal`;
  if (elCarb) elCarb.textContent = dieta.carbG || `${dieta.carb} g`;
  if (elCarbK) elCarbK.textContent = dieta.carbKcal || `${Math.round(parseFloat(dieta.carb || 0) * 4)} kcal`;
  if (elData) elData.textContent = dieta.dataCalculo || '--/--/----';
}

if (formMacros) {
  formMacros.addEventListener('input', atualizarCalculoDieta);
  formMacros.addEventListener('change', atualizarCalculoDieta);
  formMacros.addEventListener('submit', (e) => {
    e.preventDefault();
    atualizarCalculoDieta();
  });
  atualizarCalculoDieta();
}

const dietaSalvaInicial = JSON.parse(localStorage.getItem('dieta_ativa_perfil') || 'null');
if (dietaSalvaInicial) {
  aplicarNoPlaneamentoAtivo(dietaSalvaInicial);
}

if (btnSalvarDieta) {
  btnSalvarDieta.addEventListener('click', () => {
    const dietaAtual = {
      dataCalculo: new Date().toLocaleDateString('pt-BR'),
      metaKcal: document.getElementById('val-meta').textContent,
      protG: document.getElementById('val-prot').textContent.replace('g', ' g'),
      protKcal: document.getElementById('val-prot-kcal').textContent,
      gordG: document.getElementById('val-gord').textContent.replace('g', ' g'),
      gordKcal: document.getElementById('val-gord-kcal').textContent,
      carbG: document.getElementById('val-carb').textContent.replace('g', ' g'),
      carbKcal: document.getElementById('val-carb-kcal').textContent
    };

    aplicarNoPlaneamentoAtivo(dietaAtual);
    localStorage.setItem('dieta_ativa_perfil', JSON.stringify(dietaAtual));

    const textoOriginal = btnSalvarDieta.textContent;
    btnSalvarDieta.textContent = '✓ Dieta Gravada no Planejamento Ativo!';
    setTimeout(() => {
      btnSalvarDieta.textContent = textoOriginal;
    }, 2000);
  });
}

// =========================================================
// 5. BANCO DE ALIMENTOS TACO + FRUTAS (P, M, G) + DIÁRIO
// =========================================================
const selectQtdRefeicoes = document.getElementById('select-qtd-refeicoes');
const btnDistribuirIgual = document.getElementById('btn-distribuir-igual');
const listaRefeicoesBody = document.getElementById('lista-refeicoes-body');

// Tabela de Frutas com variações P, M e G
const TABELA_FRUTAS_PMG = [
  { chave: 'banana_prata', nome: 'Banana Prata', regex: /banana/i, prot100: 1.3, gord100: 0.1, carb100: 26.0, kcal100: 98, tipoUnidade: 'unid.', tamanhos: { P: 55, M: 75, G: 100 } },
  { chave: 'maca_fuji', nome: 'Maçã com Casca', regex: /ma[çc][ãa]/i, prot100: 0.3, gord100: 0.2, carb100: 15.2, kcal100: 56, tipoUnidade: 'unid.', tamanhos: { P: 90, M: 130, G: 170 } },
  { chave: 'pera_williams', nome: 'Pêra Crua', regex: /\bp[êe]ra\b/i, prot100: 0.6, gord100: 0.2, carb100: 14.0, kcal100: 53, tipoUnidade: 'unid.', tamanhos: { P: 100, M: 140, G: 185 } },
  { chave: 'laranja_pera', nome: 'Laranja Pera', regex: /laranja/i, prot100: 1.0, gord100: 0.1, carb100: 8.9, kcal100: 37, tipoUnidade: 'unid.', tamanhos: { P: 110, M: 150, G: 195 } },
  { chave: 'abacate_fresco', nome: 'Abacate', regex: /abacate|avocado/i, prot100: 1.2, gord100: 8.4, carb100: 6.0, kcal100: 96, tipoUnidade: 'porção/fatia', tamanhos: { P: 45, M: 75, G: 115 } },
  { chave: 'mamao_papaia', nome: 'Mamão Papaia', regex: /mam[ãa]o/i, prot100: 0.5, gord100: 0.1, carb100: 10.4, kcal100: 40, tipoUnidade: 'fatia', tamanhos: { P: 100, M: 140, G: 185 } },
  { chave: 'tangerina_ponkan', nome: 'Tangerina / Mexerica Ponkan', regex: /tangerina|mexerica|ponkan/i, prot100: 0.8, gord100: 0.1, carb100: 9.6, kcal100: 38, tipoUnidade: 'unid.', tamanhos: { P: 100, M: 135, G: 175 } },
  { chave: 'goiaba_vermelha', nome: 'Goiaba Vermelha com Casca', regex: /goiaba/i, prot100: 1.1, gord100: 0.4, carb100: 13.0, kcal100: 54, tipoUnidade: 'unid.', tamanhos: { P: 95, M: 135, G: 175 } },
  { chave: 'kiwi_fresco', nome: 'Kiwi Fresco', regex: /kiwi/i, prot100: 1.3, gord100: 0.6, carb100: 11.5, kcal100: 51, tipoUnidade: 'unid.', tamanhos: { P: 60, M: 80, G: 105 } },
  { chave: 'manga_palmer', nome: 'Manga Palmer', regex: /\bmanga\b/i, prot100: 0.4, gord100: 0.2, carb100: 19.4, kcal100: 72, tipoUnidade: 'unid./porção', tamanhos: { P: 85, M: 130, G: 175 } },
  { chave: 'pessego_fresco', nome: 'Pêssego Fresco', regex: /p[êe]ssego|ameixa/i, prot100: 0.8, gord100: 0.0, carb100: 9.3, kcal100: 36, tipoUnidade: 'unid.', tamanhos: { P: 65, M: 90, G: 120 } },
  { chave: 'abacaxi_perola', nome: 'Abacaxi Pérola', regex: /abacaxi|mel[ãa]o|melancia/i, prot100: 0.9, gord100: 0.1, carb100: 12.3, kcal100: 48, tipoUnidade: 'fatia', tamanhos: { P: 75, M: 110, G: 150 } }
];

const BASE_ALIMENTOS_RAPIDOS = [
  // Cereais, Tubérculos, Pães e Massas
  { nome: 'Arroz Branco Cozido', prot: 2.5, gord: 0.2, carb: 28.1, aliases: ['arroz', 'arroz branco'] },
  { nome: 'Arroz Integral Cozido', prot: 2.6, gord: 1.0, carb: 25.8, aliases: ['arroz integral'] },
  { nome: 'Aveia em Flocos', prot: 13.9, gord: 8.5, carb: 66.6, aliases: ['aveia', 'farelo de aveia'] },
  { nome: 'Batata-Doce Cozida', prot: 0.6, gord: 0.1, carb: 18.4, aliases: ['batata doce', 'batata-doce'] },
  { nome: 'Batata Inglesa Cozida', prot: 1.2, gord: 0.1, carb: 18.5, aliases: ['batata', 'batata inglesa'] },
  { nome: 'Batata Baroa / Mandioquinha Cozida', prot: 0.9, gord: 0.2, carb: 18.9, aliases: ['mandioquinha', 'batata baroa'] },
  { nome: 'Mandioca / Aipim Cozida', prot: 0.6, gord: 0.3, carb: 30.1, aliases: ['mandioca', 'aipim', 'macaxeira'] },
  { nome: 'Inhame / Cará Cozido', prot: 1.5, gord: 0.2, carb: 23.2, aliases: ['inhame', 'cara'] },
  { nome: 'Cuscuz de Milho Cozido', prot: 2.2, gord: 0.7, carb: 25.3, aliases: ['cuscuz', 'flocao'] },
  { nome: 'Macarrão Cozido', prot: 3.4, gord: 0.5, carb: 26.5, aliases: ['macarrao', 'massa'] },
  { nome: 'Pão Francês', prot: 8.0, gord: 3.1, carb: 58.6, aliases: ['pao', 'pao frances', 'pao de sal'] },
  { nome: 'Pão de Forma Integral', prot: 9.4, gord: 3.7, carb: 49.9, aliases: ['pao integral', 'pao de forma integral'] },
  { nome: 'Pão de Forma Tradicional', prot: 8.3, gord: 3.5, carb: 51.5, aliases: ['pao de forma'] },
  { nome: 'Goma de Tapioca', prot: 0.0, gord: 0.0, carb: 88.0, aliases: ['tapioca', 'goma de tapioca'] },
  { nome: 'Farinha de Mandioca', prot: 1.6, gord: 0.3, carb: 87.9, aliases: ['farinha de mandioca', 'farofa'] },
  { nome: 'Granola Tradicional', prot: 10.2, gord: 12.6, carb: 67.3, aliases: ['granola'] },
  { nome: 'Milho Verde Cozido', prot: 3.2, gord: 1.0, carb: 21.0, aliases: ['milho', 'milho verde'] },

  // Leguminosas
  { nome: 'Feijão Carioca Cozido', prot: 4.8, gord: 0.5, carb: 13.6, aliases: ['feijao', 'feijao carioca'] },
  { nome: 'Feijão Preto Cozido', prot: 4.5, gord: 0.5, carb: 14.0, aliases: ['feijao preto'] },
  { nome: 'Lentilha Cozida', prot: 6.3, gord: 0.5, carb: 16.3, aliases: ['lentilha'] },
  { nome: 'Grão-de-Bico Cozido', prot: 7.5, gord: 2.6, carb: 21.2, aliases: ['grao de bico', 'grao-de-bico'] },
  { nome: 'Ervilha Cozida', prot: 4.6, gord: 0.4, carb: 11.2, aliases: ['ervilha'] },
  { nome: 'Soja Cozida', prot: 14.1, gord: 6.4, carb: 11.1, aliases: ['soja'] },

  // Carnes, Aves, Peixes e Ovos
  { nome: 'Peito de Frango Grelhado', prot: 32.0, gord: 2.5, carb: 0.0, aliases: ['frango', 'peito de frango', 'file de frango'] },
  { nome: 'Peito de Frango Desfiado Cozido', prot: 31.5, gord: 2.5, carb: 0.0, aliases: ['frango desfiado'] },
  { nome: 'Sobrecoxa de Frango sem Pele Assada', prot: 25.5, gord: 9.8, carb: 0.0, aliases: ['sobrecoxa', 'sobrecoxa de frango'] },
  { nome: 'Coxa de Frango sem Pele Assada', prot: 24.8, gord: 6.5, carb: 0.0, aliases: ['coxa de frango'] },
  { nome: 'Patinho Moído Grelhado', prot: 35.9, gord: 7.3, carb: 0.0, aliases: ['patinho', 'carne moida', 'carne'] },
  { nome: 'Coxão Mole Grelhado', prot: 32.4, gord: 8.9, carb: 0.0, aliases: ['coxao mole', 'bife'] },
  { nome: 'Alcatra Grelhada', prot: 31.9, gord: 11.6, carb: 0.0, aliases: ['alcatra'] },
  { nome: 'Filé Mignon Grelhado', prot: 32.8, gord: 8.8, carb: 0.0, aliases: ['file mignon'] },
  { nome: 'Acém Moído Cozido', prot: 26.7, gord: 10.9, carb: 0.0, aliases: ['acem'] },
  { nome: 'Lombo Suíno Assado', prot: 35.7, gord: 6.4, carb: 0.0, aliases: ['lombo', 'lombo suino', 'porco'] },
  { nome: 'Filé de Tilápia Grelhado', prot: 26.0, gord: 2.7, carb: 0.0, aliases: ['tilapia', 'peixe', 'file de tilapia'] },
  { nome: 'Salmão Grelhado', prot: 23.9, gord: 14.5, carb: 0.0, aliases: ['salmao'] },
  { nome: 'Atum Sólido em Água', prot: 26.2, gord: 1.0, carb: 0.0, aliases: ['atum'] },
  { nome: 'Sardinha Assada', prot: 32.2, gord: 9.6, carb: 0.0, aliases: ['sardinha'] },
  { nome: 'Ovo Inteiro Cozido/Mexido', prot: 13.0, gord: 9.5, carb: 1.1, aliases: ['ovo', 'ovos', 'ovo inteiro'] },
  { nome: 'Clara de Ovo Cozida', prot: 11.0, gord: 0.2, carb: 0.7, aliases: ['clara', 'clara de ovo'] },
  { nome: 'Whey Protein Concentrado', prot: 80.0, gord: 5.0, carb: 8.0, aliases: ['whey', 'whey protein'] },

  // Laticínios e Queijos
  { nome: 'Leite Desnatado', prot: 3.1, gord: 0.1, carb: 4.9, aliases: ['leite desnatado', 'leite'] },
  { nome: 'Leite Integral', prot: 3.0, gord: 3.2, carb: 4.7, aliases: ['leite integral'] },
  { nome: 'Leite Semidesnatado', prot: 3.1, gord: 1.6, carb: 4.7, aliases: ['leite semidesnatado'] },
  { nome: 'Iogurte Natural Desnatado', prot: 4.1, gord: 0.3, carb: 5.7, aliases: ['iogurte', 'iogurte desnatado', 'iogurte natural'] },
  { nome: 'Iogurte Natural Integral', prot: 4.1, gord: 3.0, carb: 4.6, aliases: ['iogurte integral'] },
  { nome: 'Queijo Minas Frescal', prot: 17.4, gord: 20.2, carb: 3.2, aliases: ['queijo', 'queijo minas', 'minas frescal'] },
  { nome: 'Queijo Cottage', prot: 12.4, gord: 4.3, carb: 3.4, aliases: ['cottage', 'queijo cottage'] },
  { nome: 'Queijo Muçarela', prot: 22.6, gord: 25.2, carb: 3.0, aliases: ['mucarela', 'mussarela'] },
  { nome: 'Ricota Fresca', prot: 12.6, gord: 8.1, carb: 3.8, aliases: ['ricota'] },
  { nome: 'Requeijão Cremoso Tradicional', prot: 9.6, gord: 23.4, carb: 2.4, aliases: ['requeijao'] },
  { nome: 'Requeijão Light', prot: 11.5, gord: 11.0, carb: 3.5, aliases: ['requeijao light'] },

  // Frutas
  { nome: 'Banana Prata', prot: 1.3, gord: 0.1, carb: 26.0, aliases: ['banana', 'banana prata'] },
  { nome: 'Banana Nanica', prot: 1.4, gord: 0.1, carb: 23.8, aliases: ['banana nanica', 'banana caturra'] },
  { nome: 'Maçã com Casca', prot: 0.3, gord: 0.2, carb: 15.2, aliases: ['maca', 'maca fuji'] },
  { nome: 'Pêra Crua', prot: 0.6, gord: 0.2, carb: 14.0, aliases: ['pera', 'pera crua'] },
  { nome: 'Laranja Pera', prot: 1.0, gord: 0.1, carb: 8.9, aliases: ['laranja', 'laranja pera'] },
  { nome: 'Abacate', prot: 1.2, gord: 8.4, carb: 6.0, aliases: ['abacate', 'avocado'] },
  { nome: 'Mamão Papaia', prot: 0.5, gord: 0.1, carb: 10.4, aliases: ['mamao', 'mamao papaia'] },
  { nome: 'Mamão Formosa', prot: 0.8, gord: 0.1, carb: 11.6, aliases: ['mamao formosa'] },
  { nome: 'Tangerina / Mexerica Ponkan', prot: 0.8, gord: 0.1, carb: 9.6, aliases: ['tangerina', 'mexerica', 'ponkan'] },
  { nome: 'Goiaba Vermelha com Casca', prot: 1.1, gord: 0.4, carb: 13.0, aliases: ['goiaba'] },
  { nome: 'Kiwi Fresco', prot: 1.3, gord: 0.6, carb: 11.5, aliases: ['kiwi'] },
  { nome: 'Manga Palmer', prot: 0.4, gord: 0.2, carb: 19.4, aliases: ['manga'] },
  { nome: 'Pêssego Fresco', prot: 0.8, gord: 0.0, carb: 9.3, aliases: ['pessego', 'ameixa'] },
  { nome: 'Abacaxi Pérola', prot: 0.9, gord: 0.1, carb: 12.3, aliases: ['abacaxi'] },
  { nome: 'Melancia', prot: 0.9, gord: 0.0, carb: 8.1, aliases: ['melancia'] },
  { nome: 'Melão', prot: 0.7, gord: 0.0, carb: 7.5, aliases: ['melao'] },
  { nome: 'Mel', prot: 0.0, gord: 0.0, carb: 84.0 },
  { nome: 'Morango', prot: 0.9, gord: 0.3, carb: 6.8, aliases: ['morango'] },
  { nome: 'Uva Vitória', prot: 0.7, gord: 0.2, carb: 13.6, aliases: ['uva'] },

  // Gorduras, Oleaginosas e Sementes
  { nome: 'Azeite de Oliva Extra Virgem', prot: 0.0, gord: 100.0, carb: 0.0, aliases: ['azeite', 'azeite de oliva', 'oleo'] },
  { nome: 'Manteiga sem Sal', prot: 0.4, gord: 82.4, carb: 0.1, aliases: ['manteiga'] },
  { nome: 'Pasta de Amendoim Integral', prot: 25.0, gord: 50.0, carb: 15.0, aliases: ['pasta de amendoim', 'manteiga de amendoim'] },
  { nome: 'Amendoim Torrado', prot: 27.2, gord: 43.9, carb: 20.3, aliases: ['amendoim'] },
  { nome: 'Castanha-do-Pará', prot: 14.5, gord: 63.5, carb: 15.1, aliases: ['castanha do para', 'castanha-do-para'] },
  { nome: 'Castanha-de-Caju Torrada', prot: 18.5, gord: 46.3, carb: 29.1, aliases: ['castanha', 'castanha de caju'] },
  { nome: 'Nozes', prot: 14.0, gord: 59.4, carb: 18.4, aliases: ['nozes'] },
  { nome: 'Semente de Chia', prot: 16.5, gord: 30.7, carb: 42.1, aliases: ['chia'] },
  { nome: 'Semente de Linhaça', prot: 14.1, gord: 32.3, carb: 43.3, aliases: ['linhaca'] },
  { nome: 'Coco Ralado Seco', prot: 6.3, gord: 64.5, carb: 23.7, aliases: ['coco', 'coco ralado'] },

  // Vegetais e Hortaliças (Base TACO com preparo explícito: Cru / Cozido)
  { nome: 'Alface Crespa Crua', prot: 1.3, gord: 0.2, carb: 1.7, aliases: ['alface', 'alface crespa', 'salada'] },
  { nome: 'Alface Americana Crua', prot: 0.6, gord: 0.1, carb: 1.7, aliases: ['alface americana'] },
  { nome: 'Alface Lisa Crua', prot: 1.7, gord: 0.1, carb: 2.4, aliases: ['alface lisa'] },
  { nome: 'Rúcula Crua', prot: 1.8, gord: 0.1, carb: 2.2, aliases: ['rucula', 'salada de rucula'] },
  { nome: 'Agrião Cru', prot: 2.7, gord: 0.2, carb: 2.3, aliases: ['agriao'] },
  { nome: 'Acelga Crua', prot: 1.4, gord: 0.1, carb: 4.6, aliases: ['acelga'] },
  { nome: 'Couve-Manteiga Crua', prot: 2.9, gord: 0.5, carb: 4.3, aliases: ['couve', 'couve manteiga', 'couve-manteiga'] },
  { nome: 'Espinafre Cru', prot: 2.0, gord: 0.2, carb: 2.6, aliases: ['espinafre'] },
  { nome: 'Repolho Branco Cru', prot: 0.9, gord: 0.1, carb: 3.9, aliases: ['repolho', 'repolho branco'] },
  { nome: 'Repolho Roxo Cru', prot: 1.9, gord: 0.1, carb: 7.2, aliases: ['repolho roxo'] },
  { nome: 'Brócolis Cozido', prot: 2.1, gord: 0.5, carb: 4.4, aliases: ['brocolis'] },
  { nome: 'Couve-Flor Cozida', prot: 1.2, gord: 0.3, carb: 3.9, aliases: ['couve flor', 'couve-flor'] },
  { nome: 'Tomate Cru', prot: 1.1, gord: 0.2, carb: 3.1, aliases: ['tomate', 'tomate salada'] },
  { nome: 'Tomate Cereja Cru', prot: 1.1, gord: 0.2, carb: 3.9, aliases: ['tomate cereja'] },
  { nome: 'Pepino Cru', prot: 0.9, gord: 0.0, carb: 2.0, aliases: ['pepino'] },
  { nome: 'Abobrinha Italiana Cozida', prot: 1.1, gord: 0.2, carb: 3.0, aliases: ['abobrinha', 'abobrinha italiana'] },
  { nome: 'Chuchu Cozido', prot: 0.4, gord: 0.0, carb: 4.8, aliases: ['chuchu'] },
  { nome: 'Berinjela Cozida', prot: 0.7, gord: 0.1, carb: 4.5, aliases: ['berinjela'] },
  { nome: 'Cenoura Cozida', prot: 0.8, gord: 0.2, carb: 6.7, aliases: ['cenoura', 'cenoura cozida'] },
  { nome: 'Cenoura Crua', prot: 1.3, gord: 0.2, carb: 7.7, aliases: ['cenoura crua', 'cenoura ralada'] },
  { nome: 'Beterraba Cozida', prot: 1.3, gord: 0.1, carb: 7.2, aliases: ['beterraba', 'beterraba cozida'] },
  { nome: 'Beterraba Crua', prot: 1.9, gord: 0.1, carb: 11.1, aliases: ['beterraba crua', 'beterraba ralada'] },
  { nome: 'Vagem Cozida', prot: 1.8, gord: 0.2, carb: 5.3, aliases: ['vagem'] },
  { nome: 'Quiabo Cozido', prot: 1.9, gord: 0.3, carb: 6.4, aliases: ['quiabo'] },
  { nome: 'Abóbora Cabotiá Cozida', prot: 1.4, gord: 0.7, carb: 10.8, aliases: ['abobora', 'abobora cabotia', 'moranga'] },
  { nome: 'Pimentão Verde Cru', prot: 1.1, gord: 0.2, carb: 4.9, aliases: ['pimentao', 'pimentao verde'] },
  { nome: 'Pimentão Vermelho Cru', prot: 1.0, gord: 0.1, carb: 5.5, aliases: ['pimentao vermelho'] },
  { nome: 'Rabanete Cru', prot: 1.4, gord: 0.1, carb: 2.7, aliases: ['rabanete'] },
  { nome: 'Palmito Pupunha em Conserva', prot: 2.5, gord: 0.5, carb: 4.3, aliases: ['palmito'] },
  { nome: 'Aspargo Cozido', prot: 2.4, gord: 0.2, carb: 4.1, aliases: ['aspargo', 'aspargos'] }
];

// Limpa eventuais entradas corrompidas antigas (com NaN) no catálogo customizado
(function limparCustomizadosCorrompidos() {
  try {
    const raw = rawGetItem(KEY_CUSTOM_ALIMENTOS);
    if (!raw) return;
    const lista = JSON.parse(raw);
    if (!Array.isArray(lista)) return;
    const limpa = lista.filter((it) => it && it.id && !String(it.id).startsWith('fruta_taco_') && !isNaN(Number(it.prot100)));
    rawSetItem(KEY_CUSTOM_ALIMENTOS, JSON.stringify(limpa));
  } catch (e) {}
})();

let estadoRefeicoes = [];

function normalizarTextoTaco(txt) {
  return String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function identificarFrutaPMGGlobal(nomeAlimento) {
  const limpo = String(nomeAlimento || '').replace(/\s*\(.*?\)/g, '').trim();
  if (!limpo || /suco|geleia|doce|bolo|vitamina|sec[oa]|desidratad/i.test(limpo)) return null;
  for (let i = 0; i < TABELA_FRUTAS_PMG.length; i++) {
    if (TABELA_FRUTAS_PMG[i].regex.test(limpo)) return TABELA_FRUTAS_PMG[i];
  }
  return null;
}
function obterMedidaCaseiraVegetaisETuberculos(nomeAlimento, gramas) {
    var g = Number(gramas) || 0;
    if (g <= 0) return null;

    var norm = String(nomeAlimento || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    function fmtNum(v) {
      var arred = Math.round(v * 2) / 2;
      if (arred < 0.5) arred = 0.5;
      return String(arred).replace('.', ',');
    }

    function calcularFatiasPMG(pesoG, pesos) {
      var portes = [
        { sigla: 'G', peso: pesos.G },
        { sigla: 'M', peso: pesos.M },
        { sigla: 'P', peso: pesos.P }
      ];
      // 1º tenta quantidade inteira natural (1 a 6 fatias)
      for (var i = 0; i < portes.length; i++) {
        var q = pesoG / portes[i].peso;
        var qInt = Math.round(q);
        if (qInt >= 1 && qInt <= 6 && Math.abs(q - qInt) <= 0.14) {
          return qInt + (qInt === 1 ? ' fatia ' : ' fatias ') + portes[i].sigla;
        }
      }
      // 2º escolhe o porte com menor erro em passos de 0,5 fatia
      var melhor = portes[1];
      var menorErro = Infinity;
      portes.forEach(function (p) {
        var qMeio = Math.max(0.5, Math.round((pesoG / p.peso) * 2) / 2);
        var erro = Math.abs(qMeio * p.peso - pesoG);
        if (erro < menorErro) {
          menorErro = erro;
          melhor = p;
        }
      });
      var qtdFinal = Math.max(0.5, Math.round((pesoG / melhor.peso) * 2) / 2);
      return fmtNum(qtdFinal) + (qtdFinal <= 1 ? ' fatia ' : ' fatias ') + melhor.sigla;
    }

    // 1. Tomate em fatias P (10g), M (15g) ou G (20g) -> ex: 80g = 4 fatias G
    if (/tomate/.test(norm) && !/cereja/.test(norm)) {
      return calcularFatiasPMG(g, { P: 10, M: 15, G: 20 });
    }
    if (/tomate\s+cereja/.test(norm)) {
      var unidCereja = Math.max(1, Math.round(g / 10));
      return unidCereja + (unidCereja === 1 ? ' unid.' : ' unid.');
    }

    // 2. Tubérculos e Berinjela em fatias P, M ou G
    if (/batata[\s-]*doce/.test(norm)) {
      return calcularFatiasPMG(g, { P: 30, M: 45, G: 60 });
    }
    if (/batata/.test(norm) && !/baroa|mandioquinha/.test(norm)) {
      return calcularFatiasPMG(g, { P: 25, M: 35, G: 50 });
    }
    if (/mandioca|aipim|macaxeira/.test(norm)) {
      return calcularFatiasPMG(g, { P: 30, M: 45, G: 60 });
    }
    if (/inhame|\bcara\b/.test(norm)) {
      return calcularFatiasPMG(g, { P: 25, M: 35, G: 50 });
    }
    if (/berinjela/.test(norm)) {
      return calcularFatiasPMG(g, { P: 15, M: 20, G: 30 });
    }

    // 3. Verduras folhosas e hortaliças
    if (/alface/.test(norm)) {
      var folhas = Math.max(1, Math.round((g / 10) * 2) / 2);
      return fmtNum(folhas) + (folhas <= 1 ? ' folha' : ' folhas');
    }
    if (/rucula|agriao/.test(norm)) {
      var pires = Math.max(0.5, Math.round((g / 25) * 2) / 2);
      return fmtNum(pires) + ' pires chá';
    }
    if (/acelga|couve[\s-]*manteiga|espinafre|repolho/.test(norm) && !/couve[\s-]*flor/.test(norm)) {
      return fmtNum(g / 20) + ' col. sopa';
    }
    if (/brocolis|couve[\s-]*flor/.test(norm)) {
      var floretes = Math.max(1, Math.round(g / 20));
      return floretes + (floretes === 1 ? ' florete' : ' floretes');
    }
    if (/pepino/.test(norm)) {
      var fatPepino = Math.max(1, Math.round(g / 10));
      return fatPepino + (fatPepino === 1 ? ' fatia' : ' fatias');
    }
    if (/cenoura|beterraba/.test(norm)) {
      return fmtNum(g / 20) + ' col. sopa';
    }
    if (/abobrinha|chuchu|vagem|quiabo|abobora|moranga|mandioquinha|batata\s+baroa/.test(norm)) {
      return fmtNum(g / 25) + ' col. sopa';
    }
    if (/pimentao/.test(norm)) {
      var rodelas = Math.max(1, Math.round((g / 10) * 2) / 2);
      return fmtNum(rodelas) + (rodelas <= 1 ? ' rodela' : ' rodelas');
    }
    if (/rabanete/.test(norm)) {
      return fmtNum(g / 20) + ' unid. M';
    }
    if (/palmito/.test(norm)) {
      var toletes = Math.max(1, Math.round(g / 15));
      return toletes + (toletes === 1 ? ' rodela' : ' rodelas');
    }
    if (/aspargo/.test(norm)) {
      var talos = Math.max(1, Math.round(g / 15));
      return talos + (talos === 1 ? ' talo' : ' talos');
    }

    // 4. Queijos cremosos -> colheres de sopa (TBCA: ~25g/col. sopa)
    if (/requeijao|cream\s*cheese|creme\s+de\s+ricota|cheddar|cottage/.test(norm)) {
      return fmtNum(g / 25) + ' col. sopa';
    }

    // 5. Queijos fatiados -> 1 fatia, 1,5 fatias, 2 fatias... (TBCA: ~20g/fatia)
    if (/mucarela|mussarela|queijo\s+prato|provolone|estepe|gouda|suico/.test(norm)) {
      var fatiasCom = Math.max(0.5, Math.round((g / 20) * 2) / 2);
      return fmtNum(fatiasCom) + (fatiasCom <= 1 ? ' fatia' : ' fatias');
    }

    // 6. Queijos em pedaço ou rodela (Minas Frescal, Ricota, Gorgonzola, Coalho, etc.) -> Fatias P, M ou G
    if (/queijo\s+minas|minas\s+frescal|ricota|gorgonzola|coalho|meia\s+cura|brie|camembert|parmesao|\bqueijo\b/.test(norm)) {
      var pesosQueijo = /gorgonzola|meia\s+cura|brie|camembert|parmesao/.test(norm)
        ? { P: 15, M: 25, G: 40 }
        : { P: 20, M: 30, G: 50 };
      return calcularFatiasPMG(g, pesosQueijo);
    }

    // 7. Macarrão cozido -> Prato raso (110g), Prato médio (160g) e Prato fundo (250g) - TBCA
    if (/macarrao|espaguete|penne|parafuso|talharim|fusilli/.test(norm)) {
      var pratos = [
        { sing: 'prato raso', plur: 'pratos rasos', peso: 110 },
        { sing: 'prato médio', plur: 'pratos médios', peso: 160 },
        { sing: 'prato fundo', plur: 'pratos fundos', peso: 250 }
      ];
      var melhorPrato = pratos[1];
      var melhorQtd = 1;
      var menorDif = Infinity;

      pratos.forEach(function (pr) {
        var q = Math.max(0.5, Math.round((g / pr.peso) * 2) / 2);
        var dif = Math.abs(q * pr.peso - g) - (q === 1 ? 2 : 0);
        if (dif < menorDif) {
          menorDif = dif;
          melhorPrato = pr;
          melhorQtd = q;
        }
      });

      return fmtNum(melhorQtd) + ' ' + (melhorQtd <= 1 ? melhorPrato.sing : melhorPrato.plur);
    }

    // 8. Goma de Tapioca -> colheres de sopa (~20g/col. sopa)
    if (/tapioca/.test(norm)) {
      return fmtNum(g / 20) + ' col. sopa';
    }

    return null;
  }

function formatarMedidaCaseiraGlobal(nome, gramas) {
  var medidaVeg = obterMedidaCaseiraVegetaisETuberculos(nome, gramas);
  if (medidaVeg) return medidaVeg;

  const g = Math.max(1, Math.round(Number(gramas) || 0));
  const n = normalizarTextoTaco(nome);

  // 1. Frutas com tamanhos P, M e G
  const frutaDef = identificarFrutaPMGGlobal(nome);
  if (frutaDef) {
    const t = frutaDef.tamanhos;
    const u = frutaDef.tipoUnidade || 'unid.';
    const plural = u === 'fatia' ? 'fatias' : (u === 'porção/fatia' ? 'porções' : u);
    if (g < t.P * 0.7) return `1/2 ${u} M`;
    const opcoes = [
      { g: t.P, txt: `1 ${u} P` },
      { g: t.M, txt: `1 ${u} M` },
      { g: t.G, txt: `1 ${u} G` },
      { g: t.P * 2, txt: `2 ${plural} P` },
      { g: t.M * 2, txt: `2 ${plural} M` },
      { g: t.G * 2, txt: `2 ${plural} G` }
    ];
    let melhor = opcoes[0];
    opcoes.forEach((op) => {
      if (Math.abs(g - op.g) < Math.abs(g - melhor.g)) melhor = op;
    });
    return melhor.txt;
  }

  // 2. Carnes: Filé (P/M/G), Bife (P/M/G) ou Colher de sopa (moída/desfiada)
  if (/moid[oa]|desfiad[oa]|picadinh[oa]|atum|sardinha/.test(n)) {
    const col = Math.max(0.5, Math.round((g / 20) * 2) / 2);
    return `${String(col).replace('.', ',')} col. sopa`;
  }
  if (/peito de frango|file de frango|frango grelhado|tilapia|salmao|merluza|peixe/.test(n)) {
    if (g <= 45) return '1/2 filé P';
    if (g <= 85) return '1 filé P';
    if (g <= 125) return '1 filé M';
    if (g <= 165) return '1 filé G';
    if (g <= 215) return '2 filés M';
    return '2 filés G';
  }
  if (/carne|patinho|alcatra|coxao|file mignon|bife|lombo|suino/.test(n)) {
    if (g <= 45) return '1/2 bife P';
    if (g <= 85) return '1 bife P';
    if (g <= 125) return '1 bife M';
    if (g <= 165) return '1 bife G';
    if (g <= 215) return '2 bifes M';
    return '2 bifes G';
  }

  // 3. Ovos, Pães, Líquidos, Leguminosas, Cereais e Azeite
  if (/\bovo\b/.test(n)) return `${Math.max(1, Math.round(g / 50))} unid.`;
  if (/pao frances/.test(n)) return `${Math.max(1, Math.round(g / 50))} unid.`;
  if (/pao/.test(n)) return `${Math.max(1, Math.round(g / 25))} fatia(s)`;
  if (/\b(leite|iogurte|suco|agua)\b/.test(n)) return `${g} ml`;
  if (/feijao|lentilha|grao/.test(n)) {
    const c = Math.max(0.5, Math.round((g / 80) * 2) / 2);
    return `${String(c).replace('.', ',')} ${c <= 1 ? 'concha' : 'conchas'}`;
  }
  if (/arroz|macarrao|cuscuz|farofa/.test(n)) {
    const col = Math.max(1, Math.round((g / 25) * 2) / 2);
    return `${String(col).replace('.', ',')} col. sopa`;
  }
  if (/aveia|granola|whey|pasta de amendoim|requeijao/.test(n)) {
    const col = Math.max(0.5, Math.round((g / 15) * 2) / 2);
    return `${String(col).replace('.', ',')} col. sopa`;
  }
  if (/azeite/.test(n)) {
    const col = Math.max(0.5, Math.round((g / 8) * 2) / 2);
    return `${String(col).replace('.', ',')} col. sopa`;
  }
  return `${g}g`;
}

function encontrarAlimentoTaco(termoUsuario) {
  const busca = normalizarTextoTaco(termoUsuario);
  if (!busca) return null;

  for (const item of BASE_ALIMENTOS_RAPIDOS) {
    const nomeNorm = normalizarTextoTaco(item.nome);
    if (nomeNorm === busca) return item;
    if (Array.isArray(item.aliases) && item.aliases.some((a) => normalizarTextoTaco(a) === busca)) {
      return item;
    }
  }
  for (const item of BASE_ALIMENTOS_RAPIDOS) {
    const nomeNorm = normalizarTextoTaco(item.nome);
    if (nomeNorm.includes(busca)) return item;
    if (Array.isArray(item.aliases) && item.aliases.some((a) => normalizarTextoTaco(a).includes(busca))) {
      return item;
    }
  }
  return null;
}

function calcularPorcoesEquilibradasTaco(alimentosEscolhidos, alvoP, alvoG, alvoC) {
  const n = alimentosEscolhidos.length;
  if (n === 0) return [];

  const MIN_GRAMAS_AVEIA = 23; // Mínimo prático (~1,5 col. sopa): evita 0,5 ou 1 col. sopa avulsa
  const wP = 4, wG = 9, wC = 4;
  const alvoKcal = Math.round((alvoP * 4) + (alvoG * 9) + (alvoC * 4));

  const termosLeguminosas = ['feijao', 'lentilha', 'grao-de-bico', 'grao de bico', 'ervilha', 'soja'];
  const termosBaseCarbo = ['arroz', 'macarrao', 'massa', 'batata', 'mandioca', 'aipim', 'inhame', 'cuscuz', 'pao', 'tapioca', 'aveia', 'granola', 'mandioquinha', 'milho'];
  const termosVegetais = [
    'alface', 'rucula', 'agriao', 'acelga', 'couve', 'espinafre', 'repolho',
    'brocolis', 'tomate', 'pepino', 'abobrinha', 'chuchu', 'berinjela',
    'cenoura', 'beterraba', 'vagem', 'quiabo', 'abobora', 'moranga',
    'pimentao', 'rabanete', 'palmito', 'aspargo', 'salada'
  ];

  // Evita desperdício de gemas caso "clara de ovo" venha junto com outros alimentos
  let listaBase = alimentosEscolhidos.slice();
  if (listaBase.length > 1) {
    const semClaraAvulsa = listaBase.filter((a) => !normalizarTextoTaco(a.nome).includes('clara'));
    if (semClaraAvulsa.length > 0) listaBase = semClaraAvulsa;
  }

  const totalItens = listaBase.length;
  const categorias = listaBase.map((a) => {
    const nomeNorm = normalizarTextoTaco(a.nome);
    const ehPaoForma = nomeNorm.includes('pao') && (
      nomeNorm.includes('forma') ||
      nomeNorm.includes('integral') ||
      nomeNorm.includes('centeio') ||
      nomeNorm.includes('light') ||
      nomeNorm.includes('bisnaguinha')
    );
    const ehPaoUnidade = !ehPaoForma && (
      nomeNorm.includes('pao frances') ||
      nomeNorm.includes('pao de sal') ||
      nomeNorm === 'pao' ||
      nomeNorm.startsWith('pao ')
    );
    const ehOvoInteiro = (nomeNorm.includes('ovo') || nomeNorm.includes('omelete')) && !nomeNorm.includes('clara');
    const ehAveiaGranola = !ehPaoForma && (nomeNorm.includes('aveia') || nomeNorm.includes('granola'));
    const ehRequeijao = nomeNorm.includes('requeijao') || nomeNorm.includes('cream cheese');
    const defFruta = identificarFrutaPMGGlobal(a.nome);
    const ehLiquido = nomeNorm.includes('leite') || nomeNorm.includes('iogurte') || nomeNorm.includes('bebida');
    const ehVegetal = !defFruta && termosVegetais.some((t) => nomeNorm.includes(t));
    const ehLeguminosa = !ehVegetal && termosLeguminosas.some((t) => nomeNorm.includes(t));
    const ehBaseCarbo = !ehVegetal && !ehLeguminosa && termosBaseCarbo.some((t) => nomeNorm.includes(t));
    const ehGordura = !ehVegetal && a.gord >= 40 && a.prot < 30 && a.carb < 25;
    const ehProteina = !ehVegetal && !ehLeguminosa && !ehGordura && !ehOvoInteiro && a.prot >= 15;

    return {
      ehPaoForma,
      ehPaoUnidade,
      ehOvoInteiro,
      ehAveiaGranola,
      ehRequeijao,
      defFruta,
      ehLiquido,
      ehVegetal,
      ehLeguminosa,
      ehBaseCarbo,
      ehGordura,
      ehProteina
    };
  });

  const temPao = categorias.some((c) => c.ehPaoForma || c.ehPaoUnidade);
  const indicesLeguminosas = categorias.map((c, idx) => (c.ehLeguminosa ? idx : -1)).filter((idx) => idx !== -1);
  const indicesBaseCarbo = categorias.map((c, idx) => (c.ehBaseCarbo ? idx : -1)).filter((idx) => idx !== -1);
  const temBaseCarbo = indicesBaseCarbo.length > 0;

  const xMin = listaBase.map((a, i) => {
    const cat = categorias[i];
    const densidadeMacros = a.prot + a.gord + a.carb;
    if (cat.ehPaoForma) return 0.50; // Mínimo obrigatório de 2 fatias (50g)
    if (cat.ehPaoUnidade) return 0.50; // Mínimo obrigatório de 1 unidade (50g)
    if (cat.ehOvoInteiro) return 0.50; // Mínimo de 1 ovo inteiro (50g)
    if (cat.ehVegetal) return 0.50; // Piso mínimo de 50g para verduras e legumes
    if (cat.ehAveiaGranola) return temPao ? 0.0 : 0.25;
    if (cat.defFruta) return cat.defFruta.tamanhos.P / 100;
    if (cat.ehGordura) return 0.05;
    if (cat.ehLeguminosa) return 0.45;
    if (cat.ehBaseCarbo) return 0.60;
    if (densidadeMacros <= 15) return 0.50;
    if (cat.ehProteina) return 0.40;
    return 0.30;
  });

  const xMax = listaBase.map((a, i) => {
    if (totalItens === 1) return 6.0;
    const cat = categorias[i];
    if (cat.ehPaoForma) return 1.50; // Até 6 fatias (150g)
    if (cat.ehPaoUnidade) return 1.50; // Até 3 unidades (150g)
    if (cat.ehOvoInteiro) return 2.00; // Até 4 ovos inteiros (200g)
    if (cat.ehVegetal) return 1.00; // Teto máximo de 100g para verduras e legumes
    if (cat.ehAveiaGranola) return 0.75; // Até 75g
    if (cat.ehRequeijao) return 0.30; // Até 30g (2 col. sopa)
    if (cat.defFruta) return cat.defFruta.tamanhos.G / 100;
    if (cat.ehGordura) return 0.40;
    if (cat.ehLeguminosa) return temBaseCarbo ? 1.60 : 2.50;
    if (cat.ehProteina) return 3.50;
    return 4.50;
  });

  const prior = listaBase.map((_, i) => {
    const cat = categorias[i];
    if (cat.ehPaoForma) return 0.50; // Começa garantindo 2 fatias (50g)
    if (cat.ehPaoUnidade) return 0.50;
    if (cat.ehOvoInteiro) return 1.00;
    if (cat.ehVegetal) return 0.75; // Porção habitual inicial de 75g
    if (cat.ehAveiaGranola) return temPao ? 0.0 : 0.30;
    if (cat.defFruta) return categorias[i].defFruta.tamanhos.M / 100;
    if (cat.ehGordura) return 0.10;
    if (cat.ehLeguminosa) return 0.85;
    if (cat.ehBaseCarbo) return 1.30;
    if (cat.ehProteina) return 1.10;
    return 0.80;
  });

  // Escala mínimos apenas dos itens flexíveis, preservando o piso de pão e de 50g dos vegetais
  let minP = 0, minG = 0, minC = 0;
  listaBase.forEach((a, i) => {
    minP += a.prot * xMin[i];
    minG += a.gord * xMin[i];
    minC += a.carb * xMin[i];
  });

  let escalaMin = 1;
  if (minP > 0 && alvoP > 0) escalaMin = Math.min(escalaMin, (alvoP * 0.85) / minP);
  if (minG > 0 && alvoG > 0) escalaMin = Math.min(escalaMin, (alvoG * 0.85) / minG);
  if (minC > 0 && alvoC > 0) escalaMin = Math.min(escalaMin, (alvoC * 0.85) / minC);
  escalaMin = Math.max(0.20, Math.min(1, escalaMin));

  for (let i = 0; i < totalItens; i++) {
    if (!categorias[i].ehPaoForma && !categorias[i].ehPaoUnidade && !categorias[i].ehVegetal) {
      xMin[i] *= escalaMin;
    }
  }

  // Etapa 1: Otimização contínua inicial
  const x = prior.map((p, i) => Math.max(xMin[i], Math.min(xMax[i], p)));
  const lambda = 24;

  for (let iter = 0; iter < 500; iter++) {
    for (let i = 0; i < totalItens; i++) {
      const a = listaBase[i];
      let somaP = 0, somaG = 0, somaC = 0;

      for (let j = 0; j < totalItens; j++) {
        if (i === j) continue;
        somaP += listaBase[j].prot * x[j];
        somaG += listaBase[j].gord * x[j];
        somaC += listaBase[j].carb * x[j];
      }

      const rP = alvoP - somaP;
      const rG = alvoG - somaG;
      const rC = alvoC - somaC;

      const num = (wP * wP * a.prot * rP) + (wG * wG * a.gord * rG) + (wC * wC * a.carb * rC) + (lambda * prior[i]);
      const den = (wP * wP * a.prot * a.prot) + (wG * wG * a.gord * a.gord) + (wC * wC * a.carb * a.carb) + lambda;

      let val = den > 0 ? num / den : prior[i];
      val = Math.max(xMin[i], Math.min(xMax[i], val));

      if (categorias[i].ehBaseCarbo && !categorias[i].ehPaoForma && !categorias[i].ehPaoUnidade && indicesLeguminosas.length > 0) {
        const maiorLeguminosa = Math.max(...indicesLeguminosas.map((idxL) => x[idxL]));
        const fatorProporcao = indicesBaseCarbo.length === 1 ? 1.0 : 0.6;
        val = Math.max(val, Math.min(xMax[i], maiorLeguminosa * fatorProporcao));
      }
      x[i] = val;
    }
  }

  // Etapa 2: Conversão para porções reais do dia a dia (fatias, unidades inteiras, frutas P/M/G, vegetais 50–100g e granel)
  const itens = listaBase.map((alimento, i) => {
    const cat = categorias[i];
    const gBruta = x[i] * 100;
    let gramas = 0;

    if (cat.ehPaoForma) {
      const fatias = Math.max(2, Math.min(6, Math.round(gBruta / 25)));
      gramas = fatias * 25;
    } else if (cat.ehPaoUnidade) {
      const unids = Math.max(1, Math.min(3, Math.round(gBruta / 50)));
      gramas = unids * 50;
    } else if (cat.ehOvoInteiro) {
      const unids = Math.max(1, Math.min(4, Math.round(gBruta / 50)));
      gramas = unids * 50;
    } else if (cat.ehVegetal) {
      const tetoVeg = totalItens === 1 ? 400 : 100;
      gramas = Math.max(50, Math.min(tetoVeg, Math.round(gBruta / 5) * 5));
    } else if (cat.defFruta) {
      const t = cat.defFruta.tamanhos;
      const candidatos = totalItens === 1 ? [t.P, t.M, t.G, t.P * 2, t.M * 2] : [t.P, t.M, t.G];
      let melhor = t.M;
      candidatos.forEach((c) => {
        if (Math.abs(gBruta - c) < Math.abs(gBruta - melhor)) melhor = c;
      });
      gramas = melhor;
    } else if (cat.ehAveiaGranola) {
      if (totalItens > 1 && gBruta < MIN_GRAMAS_AVEIA) {
        gramas = 0;
      } else {
        gramas = Math.max(5, Math.round(gBruta / 5) * 5);
      }
    } else {
      gramas = gBruta < 20
        ? Math.max(1, Math.round(gBruta))
        : Math.max(5, Math.round(gBruta / 5) * 5);
    }

    return {
      alimento,
      cat,
      gramas,
      minG: Math.round(xMin[i] * 100),
      maxG: Math.round(xMax[i] * 100)
    };
  });

  function calcularErroMacros(lista) {
    let tP = 0, tG = 0, tC = 0;
    lista.forEach((it) => {
      const f = it.gramas / 100;
      tP += it.alimento.prot * f;
      tG += it.alimento.gord * f;
      tC += it.alimento.carb * f;
    });
    const dP = tP - alvoP;
    const dG = tG - alvoG;
    const dC = tC - alvoC;
    const dK = ((tP * 4) + (tG * 9) + (tC * 4)) - alvoKcal;
    return (dP * dP * (dP > 0.4 ? 45 : 8)) +
           (dG * dG * (dG > 0.4 ? 65 : 10)) +
           (dC * dC * (dC > 0.4 ? 45 : 7)) +
           (dK * dK * (dK > 3 ? 8 : 0.4));
  }

  function refinarPorcoesReais(permitirAveia) {
    [10, 5, 1].forEach((passo) => {
      for (let iter = 0; iter < 140; iter++) {
        let melhorou = false;
        let errAtual = calcularErroMacros(itens);

        for (let i = 0; i < itens.length; i++) {
          const it = itens[i];
          const cat = it.cat;

          if (cat.ehAveiaGranola && !permitirAveia) continue;

          // Pão de Forma: passos de 25g (1 fatia), mínimo 50g (2 fatias), aceitando 2, 3, 4, 5, 6 fatias
          if (cat.ehPaoForma) {
            if (it.gramas + 25 <= 150) {
              it.gramas += 25;
              if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
              it.gramas -= 25;
            }
            if (it.gramas - 25 >= 50) {
              it.gramas -= 25;
              if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
              it.gramas += 25;
            }
            continue;
          }

          // Pão Francês ou Ovo Inteiro: passos de 50g (1 unidade inteira)
          if (cat.ehPaoUnidade || cat.ehOvoInteiro) {
            const maxUnidG = cat.ehOvoInteiro ? 200 : 150;
            if (it.gramas + 50 <= maxUnidG) {
              it.gramas += 50;
              if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
              it.gramas -= 50;
            }
            if (it.gramas - 50 >= 50) {
              it.gramas -= 50;
              if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
              it.gramas += 50;
            }
            continue;
          }

          // Fruta P/M/G: alterna entre os tamanhos naturais P, M e G
          if (cat.defFruta) {
            const t = cat.defFruta.tamanhos;
            const opcoes = totalItens === 1 ? [t.P, t.M, t.G, t.P * 2, t.M * 2] : [t.P, t.M, t.G];
            let gOrig = it.gramas;
            for (let k = 0; k < opcoes.length; k++) {
              if (opcoes[k] === it.gramas) continue;
              it.gramas = opcoes[k];
              if (calcularErroMacros(itens) + 0.001 < errAtual) {
                errAtual = calcularErroMacros(itens);
                gOrig = it.gramas;
                melhorou = true;
              } else {
                it.gramas = gOrig;
              }
            }
            continue;
          }

          // Alimentos a granel, vegetais (travados entre 50g e 100g) e líquidos
          let pisoG = 5;
          if (cat.ehVegetal) {
            pisoG = 50;
          } else if (cat.ehLeguminosa) {
            pisoG = alvoC >= 20 ? 40 : 15;
          } else if (cat.ehAveiaGranola) {
            pisoG = totalItens > 1 ? MIN_GRAMAS_AVEIA : 5;
          } else if (cat.ehGordura) {
            pisoG = 1;
          }

          const tetoG = cat.ehVegetal
            ? (totalItens === 1 ? 400 : 100)
            : Math.max(pisoG, it.maxG);

          if (it.gramas + passo <= tetoG) {
            it.gramas += passo;
            if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
            it.gramas -= passo;
          }
          if (it.gramas - passo >= pisoG) {
            it.gramas -= passo;
            if (calcularErroMacros(itens) + 0.001 < errAtual) { errAtual = calcularErroMacros(itens); melhorou = true; continue; }
            it.gramas += passo;
          }
        }

        if (!melhorou) break;
      }
    });
  }

  // 1ª Passada de equilíbrio discreto
  refinarPorcoesReais(true);

  // Etapa 3: Remove aveia/granola insignificante (< 23g) e redistribui nos demais alimentos
  let removeuAveiaPequena = false;
  itens.forEach((it) => {
    if (it.cat.ehAveiaGranola && totalItens > 1 && it.gramas > 0 && it.gramas < MIN_GRAMAS_AVEIA) {
      it.gramas = 0;
      removeuAveiaPequena = true;
    }
    if (it.cat.ehPaoForma && it.gramas < 50) {
      it.gramas = 50;
      removeuAveiaPequena = true;
    }
    if (it.cat.ehVegetal && it.gramas < 50) {
      it.gramas = 50;
      removeuAveiaPequena = true;
    }
  });

  if (removeuAveiaPequena) {
    refinarPorcoesReais(false);
  }

  return itens
    .filter((it) => {
      if (it.cat.ehAveiaGranola && totalItens > 1) return Math.round(it.gramas) >= MIN_GRAMAS_AVEIA;
      return Math.round(it.gramas) >= 1;
    })
    .map((it) => {
      const gramas = Math.round(it.gramas);
      const fator = gramas / 100;
      const prot = it.alimento.prot * fator;
      const gord = it.alimento.gord * fator;
      const carb = it.alimento.carb * fator;
      const kcal = (prot * 4) + (gord * 9) + (carb * 4);

      return {
        nome: it.alimento.nome,
        gramas,
        medidaCaseira: formatarMedidaCaseiraGlobal(it.alimento.nome, gramas),
        prot,
        gord,
        carb,
        kcal
      };
    });
}

  const btnDiaAnterior = document.getElementById('btn-dia-anterior');
const btnDiaProximo = document.getElementById('btn-dia-proximo');
const btnVoltarHoje = document.getElementById('btn-voltar-hoje');
const diarioSlideConteudo = document.getElementById('diario-slide-conteudo');

const NOMES_DIAS_CURTOS = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado'
];

function obterDataZeroHoras(data = new Date()) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate());
}

function formatarChaveData(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

let dataAtivaDiario = obterDataZeroHoras();
let contextoMemoriaDiario = 'pessoal';

function obterContextoRealDiario() {
  if (window.__forcarContextoStorage) {
    return window.__forcarContextoStorage;
  }
  const hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');
  const cardDiario = document.getElementById('card-diario-refeicoes');
  // Se o card do Diário está fisicamente dentro do prontuário do paciente, o contexto é do paciente
  if (hospedeiro && cardDiario && hospedeiro.contains(cardDiario)) {
    const nomePac = (document.getElementById('prontuario-pac-nome')?.textContent || '').trim();
    const slug = String(nomePac || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (slug) return `pac_${slug}`;
  }
  return 'pessoal';
}

function lerDiarioAlimentarDiasContexto() {
  const ctxAlvo = obterContextoRealDiario();
  const anterior = window.__forcarContextoStorage;
  window.__forcarContextoStorage = ctxAlvo;
  try {
    return JSON.parse(localStorage.getItem('diario_alimentar_dias') || '{}');
  } catch (e) {
    return {};
  } finally {
    window.__forcarContextoStorage = anterior;
  }
}

function salvarDiaAtualNoDiario() {
  // Salva SEMPRE no contexto onde o Diário está fisicamente montado no momento do salvamento
  const ctxAlvo = contextoMemoriaDiario || obterContextoRealDiario();
  const anterior = window.__forcarContextoStorage;
  window.__forcarContextoStorage = ctxAlvo;

  try {
    const chave = formatarChaveData(dataAtivaDiario);
    const mapaDias = JSON.parse(localStorage.getItem('diario_alimentar_dias') || '{}');
    mapaDias[chave] = {
      qtdRefeicoes: estadoRefeicoes.length || parseInt(selectQtdRefeicoes?.value || '4', 10),
      refeicoes: estadoRefeicoes
    };
    localStorage.setItem('diario_alimentar_dias', JSON.stringify(mapaDias));
  } catch (e) {
  } finally {
    window.__forcarContextoStorage = anterior;
  }

  atualizarCabecalhoDiaDiario();
  if (typeof renderizarTabelaOrcamentoSemanal === 'function') {
    renderizarTabelaOrcamentoSemanal();
  }
}

function atualizarCabecalhoDiaDiario() {
  const elTitulo = document.getElementById('diario-dia-titulo');
  const elSub = document.getElementById('diario-dia-subtitulo');
  const elStatus = document.getElementById('diario-dia-status');

  const hoje = obterDataZeroHoras();
  const diffDias = Math.round((dataAtivaDiario - hoje) / (1000 * 60 * 60 * 24));

  const diaNum = String(dataAtivaDiario.getDate()).padStart(2, '0');
  const mesNum = String(dataAtivaDiario.getMonth() + 1).padStart(2, '0');
  const nomeSemana = NOMES_DIAS_CURTOS[dataAtivaDiario.getDay()];

  let rotuloPrincipal = `Dia ${dataAtivaDiario.getDate()}`;
  if (diffDias === 0) rotuloPrincipal = 'Hoje';
  else if (diffDias === -1) rotuloPrincipal = 'Ontem';
  else if (diffDias === 1) rotuloPrincipal = 'Amanhã';

  if (elTitulo) elTitulo.textContent = rotuloPrincipal;
  if (elSub) elSub.textContent = `${diaNum}/${mesNum} • ${nomeSemana}`;
  if (btnVoltarHoje) btnVoltarHoje.classList.toggle('hidden', diffDias === 0);

  const temAnotacoes = estadoRefeicoes.some((r) => (r.alimentos && r.alimentos.length > 0) || r.concluida);
  if (elStatus) elStatus.classList.toggle('hidden', !temAnotacoes);
}

function obterMetasBasePerfil() {
  const ctxAtual = obterContextoRealDiario();
  const anterior = window.__forcarContextoStorage;
  window.__forcarContextoStorage = ctxAtual;

  try {
    const dietaSalva = JSON.parse(localStorage.getItem('dieta_ativa_perfil') || 'null');
    if (dietaSalva && Number(parseFloat(dietaSalva.metaKcal ?? dietaSalva.kcal)) > 0) {
      return {
        prot: parseFloat(dietaSalva.protG ?? dietaSalva.prot) || 0,
        gord: parseFloat(dietaSalva.gordG ?? dietaSalva.gord) || 0,
        carb: parseFloat(dietaSalva.carbG ?? dietaSalva.carb) || 0,
        kcal: parseFloat(dietaSalva.metaKcal ?? dietaSalva.kcal) || 0
      };
    }
  } catch (e) {
  } finally {
    window.__forcarContextoStorage = anterior;
  }

  const protTxt = document.getElementById('perfil-prot')?.textContent || '0';
  const gordTxt = document.getElementById('perfil-gord')?.textContent || '0';
  const carbTxt = document.getElementById('perfil-carb')?.textContent || '0';
  const kcalTxt = document.getElementById('perfil-meta-kcal')?.textContent || '0';

  return {
    prot: parseFloat(protTxt) || 0,
    gord: parseFloat(gordTxt) || 0,
    carb: parseFloat(carbTxt) || 0,
    kcal: parseFloat(kcalTxt) || 0
  };
}

function obterMetasPlaneamentoAtivo(dataAlvo = dataAtivaDiario) {
  const ctxAtual = obterContextoRealDiario();
  const anterior = window.__forcarContextoStorage;
  window.__forcarContextoStorage = ctxAtual;

  try {
    const base = obterMetasBasePerfil();
    const dataRef = dataAlvo instanceof Date ? obterDataZeroHoras(dataAlvo) : obterDataZeroHoras();
    const chaveAlvo = formatarChaveData(dataRef);

    const chaveAncora = localStorage.getItem('ciclo_semanal_inicio') || formatarChaveData(obterDataZeroHoras());
    const partes = chaveAncora.split('-').map(Number);
    const ancora = partes.length === 3 ? new Date(partes[0], partes[1] - 1, partes[2]) : obterDataZeroHoras();
    const diffDias = Math.round((dataRef - ancora) / (1000 * 60 * 60 * 24));
    const deslocamentoCiclo = Math.floor(diffDias / 7) * 7;
    const inicioCiclo = new Date(ancora.getFullYear(), ancora.getMonth(), ancora.getDate() + deslocamentoCiclo);
    const chaveCiclo = formatarChaveData(inicioCiclo);

    const ciclosSalvos = JSON.parse(localStorage.getItem('orcamentos_semanais_ciclos') || 'null');
    if (ciclosSalvos && Array.isArray(ciclosSalvos[chaveCiclo])) {
      const diaEncontrado = ciclosSalvos[chaveCiclo].find((d) => d.chaveData === chaveAlvo);
      if (diaEncontrado && Number(diaEncontrado.kcal) > 0) {
        return {
          prot: Number(diaEncontrado.prot) || 0,
          gord: Number(diaEncontrado.gord) || 0,
          carb: Number(diaEncontrado.carb) || 0,
          kcal: Number(diaEncontrado.kcal) || 0
        };
      }
    }
    return base;
  } finally {
    window.__forcarContextoStorage = anterior;
  }
}

function criarRefeicoesBaseDoPlano(qtd) {
  const meta = obterMetasPlaneamentoAtivo();
  const protBase = Math.floor(meta.prot / qtd);
  const gordBase = Math.floor(meta.gord / qtd);
  const carbBase = Math.floor(meta.carb / qtd);

  const lista = [];
  for (let i = 0; i < qtd; i++) {
    const ehUltima = i === qtd - 1;
    lista.push({
      nome: `Refeição ${i + 1}`,
      prot: ehUltima ? Math.round(meta.prot - protBase * (qtd - 1)) : protBase,
      gord: ehUltima ? Math.round(meta.gord - gordBase * (qtd - 1)) : gordBase,
      carb: ehUltima ? Math.round(meta.carb - carbBase * (qtd - 1)) : carbBase,
      fixo_prot: false,
      fixo_gord: false,
      fixo_carb: false,
      tituloTradicional: '',
      aberta: false,
      concluida: false,
      ajusteAplicado: null,
      painelEquilibradoAberto: false,
      alimentos: []
    });
  }
  return lista;
}

function carregarDiaNoDiario(dataAlvo = dataAtivaDiario, direcaoSlide = null) {
  contextoMemoriaDiario = obterContextoRealDiario();
  dataAtivaDiario = obterDataZeroHoras(dataAlvo);
  const chave = formatarChaveData(dataAtivaDiario);
  const mapaDias = lerDiarioAlimentarDiasContexto();
  const registro = mapaDias[chave];

  if (registro && Array.isArray(registro.refeicoes) && registro.refeicoes.length > 0) {
    if (selectQtdRefeicoes) selectQtdRefeicoes.value = String(registro.refeicoes.length);
    const metaDia = obterMetasPlaneamentoAtivo(dataAtivaDiario);
    const somaAtualDia = registro.refeicoes.reduce(
      (acc, r) => acc + (Number(r.prot) * 4) + (Number(r.gord) * 9) + (Number(r.carb) * 4),
      0
    );
    const nenhumaConcluida = registro.refeicoes.every((r) => !r.concluida);
    const temAlgumaTravaManual = registro.refeicoes.some(
      (r) => r.fixo_prot || r.fixo_gord || r.fixo_carb
    );

    // IMPORTANTE: Só recalcula metas se NÃO houver travas manuais 🔒 naquele dia!
    if (metaDia.kcal > 0 && nenhumaConcluida && !temAlgumaTravaManual && Math.abs(somaAtualDia - metaDia.kcal) > 16) {
      const novasMetas = criarRefeicoesBaseDoPlano(registro.refeicoes.length);
      const mescladas = registro.refeicoes.map((r, i) => ({
        ...r,
        prot: novasMetas[i].prot,
        gord: novasMetas[i].gord,
        carb: novasMetas[i].carb
      }));
      renderizarLinhasRefeicoes(mescladas);
      salvarDiaAtualNoDiario();
    } else {
      renderizarLinhasRefeicoes(registro.refeicoes);
    }
  } else {
    const qtdPadrao = parseInt(selectQtdRefeicoes?.value || '4', 10);
    renderizarLinhasRefeicoes(criarRefeicoesBaseDoPlano(qtdPadrao));
  }

  atualizarCabecalhoDiaDiario();

  if (typeof dataVisualizacaoOrcamento !== 'undefined') {
    dataVisualizacaoOrcamento = new Date(dataAtivaDiario.getTime());
  }
  if (typeof renderizarTabelaOrcamentoSemanal === 'function') {
    renderizarTabelaOrcamentoSemanal();
  }
  if (typeof atualizarBarraOrcamentoNoPlanejamento === 'function') {
    atualizarBarraOrcamentoNoPlanejamento();
  }

  if (diarioSlideConteudo && direcaoSlide) {
    diarioSlideConteudo.classList.remove('slide-from-right', 'slide-from-left');
    void diarioSlideConteudo.offsetWidth;
    diarioSlideConteudo.classList.add(direcaoSlide > 0 ? 'slide-from-right' : 'slide-from-left');
  }
}

function navegarDiaDiario(deltaDias) {
  salvarDiaAtualNoDiario();
  const novaData = new Date(
    dataAtivaDiario.getFullYear(),
    dataAtivaDiario.getMonth(),
    dataAtivaDiario.getDate() + deltaDias
  );
  carregarDiaNoDiario(novaData, deltaDias);
}

function calcularTotaisConsumidosRefeicao(ref) {
  return (ref.alimentos || []).reduce(
    (acc, item) => {
      acc.prot += Number(item.prot ?? item.proteina) || 0;
      acc.gord += Number(item.gord ?? item.gordura) || 0;
      acc.carb += Number(item.carb ?? item.carboidrato) || 0;
      acc.kcal += Number(item.kcal ?? item.calorias) || 0;
      return acc;
    },
    { prot: 0, gord: 0, carb: 0, kcal: 0 }
  );
}

// =========================================================
// 6. REDISTRIBUIÇÃO DE MACROS, CADEADO 🔒 E CONCLUSÃO
// =========================================================
function redistribuirColunaMacroComTrava(idxEditado, campoMacro, novoValor) {
  if (!Array.isArray(estadoRefeicoes) || !estadoRefeicoes[idxEditado]) return;

  const metasDia = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  const metaTotalMacro = Math.max(0, Math.round(Number(metasDia[campoMacro]) || 0));
  const valorLimpo = Math.max(0, Math.round(Number(novoValor) || 0));
  const flagFixo = 'fixo_' + campoMacro;

  estadoRefeicoes[idxEditado][campoMacro] = valorLimpo;
  estadoRefeicoes[idxEditado][flagFixo] = true;
  estadoRefeicoes._ultimaRefEditada = { campo: campoMacro, idx: idxEditado };

  const indicesLivres = [];
  let somaComprometida = 0;

  estadoRefeicoes.forEach((ref, i) => {
    if (ref.concluida) {
      const usado = calcularTotaisConsumidosRefeicao(ref);
      somaComprometida += Math.round(usado[campoMacro]);
    } else if (i === idxEditado || ref[flagFixo]) {
      somaComprometida += Math.max(0, Math.round(Number(ref[campoMacro]) || 0));
    } else {
      indicesLivres.push(i);
    }
  });

  if (indicesLivres.length > 0) {
    const restante = Math.max(0, metaTotalMacro - somaComprometida);
    const base = Math.floor(restante / indicesLivres.length);
    const sobra = restante - (base * indicesLivres.length);

    indicesLivres.forEach((idxLivre, pos) => {
      const extra = pos >= (indicesLivres.length - sobra) ? 1 : 0;
      estadoRefeicoes[idxLivre][campoMacro] = Math.max(0, base + extra);
    });
  }

  renderizarLinhasRefeicoes(estadoRefeicoes);
  salvarDiaAtualNoDiario();
}

function recalcularSobrasAposConclusao() {
  const metasDia = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  ['prot', 'gord', 'carb'].forEach((campo) => {
    const metaTotal = Math.max(0, Math.round(Number(metasDia[campo]) || 0));
    const flagFixo = 'fixo_' + campo;
    let somaComprometida = 0;
    const abertasLivres = [];

    estadoRefeicoes.forEach((ref, i) => {
      if (ref.concluida) {
        const usado = calcularTotaisConsumidosRefeicao(ref);
        somaComprometida += Math.round(usado[campo]);
      } else if (ref[flagFixo]) {
        somaComprometida += Math.max(0, Math.round(Number(ref[campo]) || 0));
      } else {
        abertasLivres.push(i);
      }
    });

    if (abertasLivres.length > 0) {
      const restante = Math.max(0, metaTotal - somaComprometida);
      const base = Math.floor(restante / abertasLivres.length);
      const sobra = restante - (base * abertasLivres.length);
      abertasLivres.forEach((idxL, pos) => {
        const extra = pos >= (abertasLivres.length - sobra) ? 1 : 0;
        estadoRefeicoes[idxL][campo] = Math.max(0, base + extra);
      });
    }
  });
}

function concluirOuReabrirRefeicao(idx) {
  const ref = estadoRefeicoes[idx];
  if (!ref) return;

  ref.concluida = !ref.concluida;
  if (ref.concluida) {
    ref.aberta = false;
  }
  recalcularSobrasAposConclusao();
  renderizarLinhasRefeicoes(estadoRefeicoes);
  salvarDiaAtualNoDiario();
}

function gerarRefeicaoEquilibradaParaIndice(idx) {
  const ref = estadoRefeicoes[idx];
  if (!ref || !listaRefeicoesBody) return;

  const trDrawer = listaRefeicoesBody.querySelector(`tr.linha-drawer-alimentos[data-idx="${idx}"]`);
  const inputTexto = trDrawer?.querySelector('.input-alimentos-disponiveis');
  const feedbackEl = trDrawer?.querySelector('.feedback-equilibrada');
  if (!inputTexto) return;

  const termos = inputTexto.value.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean);
  if (termos.length === 0) {
    if (feedbackEl) {
      feedbackEl.textContent = 'Escreva pelo menos um alimento disponível (ex: frango, arroz, azeite).';
      feedbackEl.style.color = '#f59e0b';
    }
    return;
  }

  const encontrados = [];
  const naoEncontrados = [];

  termos.forEach((termo) => {
    const alimento = encontrarAlimentoTaco(termo);
    if (alimento) {
      if (!encontrados.some((e) => e.nome === alimento.nome)) encontrados.push(alimento);
    } else {
      naoEncontrados.push(termo);
    }
  });

  if (encontrados.length === 0) {
    if (feedbackEl) {
      feedbackEl.textContent = `Nenhum alimento reconhecido na Tabela TACO para: "${naoEncontrados.join(', ')}".`;
      feedbackEl.style.color = '#ef4444';
    }
    return;
  }

  const usado = calcularTotaisConsumidosRefeicao(ref);
  const faltaP = Math.max(0, ref.prot - usado.prot);
  const faltaG = Math.max(0, ref.gord - usado.gord);
  const faltaC = Math.max(0, ref.carb - usado.carb);

  const itensGerados = calcularPorcoesEquilibradasTaco(encontrados, faltaP, faltaG, faltaC);
  ref.alimentos.push(...itensGerados);
  ref.painelEquilibradoAberto = false;
  inputTexto.value = '';

  atualizarSaldoRefeicoes();
  salvarDiaAtualNoDiario();
}

function atualizarSaldoRefeicoes() {
  if (!listaRefeicoesBody) return;

  const meta = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  let somaProtMeta = 0, somaGordMeta = 0, somaCarbMeta = 0;
  let somaProtCons = 0, somaGordCons = 0, somaCarbCons = 0, somaKcalConsumidas = 0;

  estadoRefeicoes.forEach((ref, idx) => {
    const usado = calcularTotaisConsumidosRefeicao(ref);
    somaKcalConsumidas += usado.kcal;
    somaProtCons += usado.prot;
    somaGordCons += usado.gord;
    somaCarbCons += usado.carb;

    somaProtMeta += Number(ref.prot) || 0;
    somaGordMeta += Number(ref.gord) || 0;
    somaCarbMeta += Number(ref.carb) || 0;
    atualizarPainelAlimentosRefeicao(idx);
  });

  const elKcalCons = document.getElementById('saldo-kcal-consumidas');
  const elKcalMeta = document.getElementById('saldo-kcal-meta');
  const totalConsArred = Math.round(somaKcalConsumidas);
  const metaKcalArred = Math.round(meta.kcal);

  if (elKcalCons) {
    const excDiaKcal = totalConsArred - metaKcalArred;
    if (totalConsArred === 0) {
      elKcalCons.textContent = '0 kcal';
      elKcalCons.style.color = '#94a3b8';
    } else if (metaKcalArred > 0 && excDiaKcal > 15) {
      elKcalCons.textContent = `${totalConsArred} kcal (+${excDiaKcal} kcal)`;
      elKcalCons.style.color = '#ef4444';
    } else {
      elKcalCons.textContent = `${totalConsArred} kcal`;
      elKcalCons.style.color = '#00c462';
    }
  }

  if (elKcalMeta) {
    elKcalMeta.textContent = `${metaKcalArred} kcal`;
  }

  const refP = totalConsArred > 0 ? Math.round(somaProtCons) : Math.round(somaProtMeta);
  const refG = totalConsArred > 0 ? Math.round(somaGordCons) : Math.round(somaGordMeta);
  const refC = totalConsArred > 0 ? Math.round(somaCarbCons) : Math.round(somaCarbMeta);

  const restProt = Math.round(meta.prot - refP);
  const restGord = Math.round(meta.gord - refG);
  const restCarb = Math.round(meta.carb - refC);

  const formatarSaldo = (el, valor, unid, corPadrao) => {
    if (!el) return;
    if (meta.kcal === 0) {
      el.textContent = `-- ${unid}`;
      el.style.color = '#94a3b8';
      return;
    }
    if (Math.abs(valor) <= 2) {
      el.textContent = `0 ${unid} ✓`;
      el.style.color = '#00c462';
    } else if (valor > 2) {
      el.textContent = `Faltam ${valor} ${unid}`;
      el.style.color = corPadrao;
    } else {
      el.textContent = `+${Math.abs(valor)} ${unid} (Excesso)`;
      el.style.color = '#ef4444';
    }
  };

  formatarSaldo(document.getElementById('saldo-prot'), restProt, 'g', '#38bdf8');
  formatarSaldo(document.getElementById('saldo-gord'), restGord, 'g', '#f59e0b');
  formatarSaldo(document.getElementById('saldo-carb'), restCarb, 'g', '#c084fc');
}

function atualizarPainelAlimentosRefeicao(idx) {
  const ref = estadoRefeicoes[idx];
  if (!ref || !listaRefeicoesBody) return;

  const trMain = listaRefeicoesBody.querySelector(`tr.linha-refeicao-principal[data-idx="${idx}"]`);
  const trDrawer = listaRefeicoesBody.querySelector(`tr.linha-drawer-alimentos[data-idx="${idx}"]`);
  if (!trMain || !trDrawer) return;

  const usado = calcularTotaisConsumidosRefeicao(ref);

  if (ref.concluida) {
    const pAlvo = Math.round(usado.prot);
    const gAlvo = Math.round(usado.gord);
    const cAlvo = Math.round(usado.carb);
    ref.prot = pAlvo;
    ref.gord = gAlvo;
    ref.carb = cAlvo;

    const inpP = trMain.querySelector('.input-macro-ref.ref-prot');
    const inpG = trMain.querySelector('.input-macro-ref.ref-gord');
    const inpC = trMain.querySelector('.input-macro-ref.ref-carb');
    if (inpP) inpP.value = pAlvo;
    if (inpG) inpG.value = gAlvo;
    if (inpC) inpC.value = cAlvo;
  }

  const atualizarCaixaMacro = (seletor, valorUsado, valorMeta) => {
    const el = trMain.querySelector(seletor);
    if (!el) return;
    const uArred = Math.round(valorUsado);
    const excesso = uArred - Math.round(valorMeta);

    el.textContent = `${uArred}g`;

    if (ref.alimentos.length > 0 && excesso > 2) {
      el.style.color = '#f87171';
      el.style.fontWeight = '800';
    } else {
      el.style.color = uArred > 0 ? '#00c462' : '#9ca3af';
      el.style.fontWeight = uArred > 0 ? '700' : '600';
    }
  };

  atualizarCaixaMacro('.prot-usado', usado.prot, ref.prot);
  atualizarCaixaMacro('.gord-usado', usado.gord, ref.gord);
  atualizarCaixaMacro('.carb-usado', usado.carb, ref.carb);

  const metaKcalLinha = Math.round((ref.prot * 4) + (ref.gord * 9) + (ref.carb * 4));
  const kcalUsadoArred = ref.alimentos.length > 0 ? Math.round(usado.kcal) : 0;
  const excKcal = kcalUsadoArred - metaKcalLinha;

  const tdKcal = trMain.children[4];
  if (tdKcal) {
    if (ref.alimentos.length > 0 && excKcal > 15) {
      tdKcal.innerHTML = `<span style="color:#f87171 !important; font-weight:800;">${kcalUsadoArred} / ${metaKcalLinha} kcal <small style="color:#fca5a5;">(+${excKcal})</small></span>`;
    } else {
      const corK = kcalUsadoArred > 0 ? '#00c462' : '#9ca3af';
      tdKcal.innerHTML = `<span style="color:${corK}; font-weight:700;">${kcalUsadoArred} / ${metaKcalLinha} kcal</span>`;
    }
  }

  const btnToggle = trMain.querySelector('.btn-toggle-alimentos');
  if (btnToggle) {
    btnToggle.textContent = `Alimentos (${ref.alimentos.length})`;
    btnToggle.classList.toggle('ativo', Boolean(ref.aberta));
  }

  trDrawer.classList.toggle('hidden', !ref.aberta);
  trMain.classList.toggle('refeicao-aberta-selecionada', Boolean(ref.aberta));
  trDrawer.classList.toggle('refeicao-aberta-selecionada', Boolean(ref.aberta));

  const btnGerar = trDrawer.querySelector('.btn-gerar-equilibrada');
  const painelGerar = trDrawer.querySelector('.painel-gerar-equilibrada');
  if (btnGerar) btnGerar.classList.toggle('ativo', Boolean(ref.painelEquilibradoAberto));
  if (painelGerar) painelGerar.classList.toggle('hidden', !ref.painelEquilibradoAberto);

  const listaEl = trDrawer.querySelector('.lista-itens-alimentos');
  if (listaEl) {
    if (ref.alimentos.length === 0) {
      listaEl.innerHTML = `<span class="txt-suave" style="font-size:0.8rem; padding: 2px 4px;">Nenhum alimento adicionado.</span>`;
    } else {
      listaEl.innerHTML = ref.alimentos
        .map((item, foodIdx) => {
          const gItem = Math.round(Number(item.gramas || item.quantidade || 100));
          const medTxt = item.medidaCaseira || formatarMedidaCaseiraGlobal(item.nome, gItem);
          const tagPref = item.preferidoAnamnese
            ? `<span class="badge-item-preferido-anamnese" title="Alimento priorizado da Anamnese">★ Preferido</span>`
            : '';

          return `
            <div class="item-alimento-row item-alimento-editavel" data-alimento-idx="${foodIdx}">
              <span class="item-alimento-nome nome-alimento-clicavel" title="Clique para editar a quantidade">
                ${item.nome} <small class="txt-suave">(${gItem}g)</small>
                <span class="badge-medida-diario">${medTxt}</span>
                ${tagPref}
              </span>
              <div class="item-alimento-macros">
                <span style="color:#38bdf8;">P ${Number(item.prot || 0).toFixed(1)}g</span>
                <span style="color:#f59e0b;">G ${Number(item.gord || 0).toFixed(1)}g</span>
                <span style="color:#c084fc;">C ${Number(item.carb || 0).toFixed(1)}g</span>
                <strong style="color:#00c462;">${Math.round(Number(item.kcal || 0))} kcal</strong>
                <button type="button" class="btn-rem-alimento" data-idx="${idx}" data-food="${foodIdx}" title="Remover">✕</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }
  if (ref.concluida && trMain.children[4]) {
    const kcalFinal = Math.round(usado.kcal);
    const corKcal = kcalFinal > 0 ? '#00c462' : '#9ca3af';
    trMain.children[4].innerHTML = `<span style="color:${corKcal}; font-weight:700;">${kcalFinal} / ${kcalFinal} kcal</span>`;
  }
}

function renderizarLinhasRefeicoes(refeicoes) {
  if (!listaRefeicoesBody) return;

  const ultimaEdicao = estadoRefeicoes._ultimaRefEditada || null;

  estadoRefeicoes = refeicoes.map((r, idx) => ({
    nome: r.nome || `Refeição ${idx + 1}`,
    prot: Math.max(0, Math.round(Number(r.prot ?? r.metaProt) || 0)),
    gord: Math.max(0, Math.round(Number(r.gord ?? r.metaGord) || 0)),
    carb: Math.max(0, Math.round(Number(r.carb ?? r.metaCarb) || 0)),
    fixo_prot: Boolean(r.fixo_prot),
    fixo_gord: Boolean(r.fixo_gord),
    fixo_carb: Boolean(r.fixo_carb),
    tituloTradicional: r.tituloTradicional || '',
    aberta: Boolean(r.aberta),
    concluida: Boolean(r.concluida),
    ajusteAplicado: r.ajusteAplicado || null,
    painelEquilibradoAberto: Boolean(r.painelEquilibradoAberto),
    alimentos: Array.isArray(r.alimentos) ? r.alimentos : []
  }));
  estadoRefeicoes._ultimaRefEditada = ultimaEdicao;

  const metasDia = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  const somasColuna = {
    prot: estadoRefeicoes.reduce((acc, r) => acc + r.prot, 0),
    gord: estadoRefeicoes.reduce((acc, r) => acc + r.gord, 0),
    carb: estadoRefeicoes.reduce((acc, r) => acc + r.carb, 0)
  };

  let customizados = [];
  try {
    customizados = JSON.parse(rawGetItem(KEY_CUSTOM_ALIMENTOS) || '[]');
  } catch (e) {}

  const opcoesCustomHtml = (Array.isArray(customizados) ? customizados : [])
    .map((c) => `<option value="${c.id}" data-custom="true">${c.nome} (100g: P ${Number(c.prot100 || 0).toFixed(1)}g | G ${Number(c.gord100 || 0).toFixed(1)}g | C ${Number(c.carb100 || 0).toFixed(1)}g)</option>`)
    .join('');

  const opcoesTacoHtml = BASE_ALIMENTOS_RAPIDOS.map(
    (a, i) => `<option value="${i}">${a.nome} (100g: P ${a.prot}g | G ${a.gord}g | C ${a.carb}g)</option>`
  ).join('');

  const opcoesHtml = opcoesCustomHtml + opcoesTacoHtml;
  listaRefeicoesBody.innerHTML = '';

  estadoRefeicoes.forEach((ref, idx) => {
    const kcal = Math.round((ref.prot * 4) + (ref.gord * 9) + (ref.carb * 4));

    const montarCelulaMacro = (campo, classeInput, classeUsado) => {
      const travado = Boolean(ref['fixo_' + campo]);
      const diffColuna = somasColuna[campo] - Math.round(metasDia[campo] || 0);
      const mostrarDesvio = diffColuna !== 0 &&
        ultimaEdicao &&
        ultimaEdicao.campo === campo &&
        ultimaEdicao.idx === idx;

      const clsTd = [
        travado ? 'celula-macro-travada' : '',
        mostrarDesvio ? (diffColuna > 0 ? 'celula-macro-excesso' : 'celula-macro-falta') : ''
      ].filter(Boolean).join(' ');

      const badgeDesvioHtml = mostrarDesvio
        ? `<span class="badge-desvio-macro ${diffColuna > 0 ? 'excesso' : 'falta'}">${diffColuna > 0 ? '+' + diffColuna : diffColuna}g</span>`
        : '';

      const badgeCadeadoHtml = travado
        ? `<span class="badge-cadeado-macro" data-destravar-ref-idx="${idx}" data-destravar-macro-key="${campo}" title="Macro travado manualmente. Clique para destravar.">🔒</span>`
        : '';

      return `
        <td class="${clsTd}">
          <div class="macro-pill-box">
            <span class="macro-usado-val ${classeUsado}">0g</span>
            <span class="macro-sep">/</span>
            <input type="number" class="input-macro-ref ${classeInput}" data-idx="${idx}" min="0" step="1" value="${ref[campo]}">
            <div class="macro-spin-btns">
              <button type="button" class="btn-macro-step" data-spin-dir="up" data-step="1" title="Aumentar +1g">▲</button>
              <button type="button" class="btn-macro-step" data-spin-dir="down" data-step="-1" title="Diminuir -1g">▼</button>
            </div>
            <span class="macro-unit">g</span>
          </div>
          ${badgeDesvioHtml}
          ${badgeCadeadoHtml}
        </td>
      `;
    };

    const trMain = document.createElement('tr');
    trMain.className = `linha-refeicao-principal ${ref.concluida ? 'linha-refeicao-concluida' : ''}`;
    trMain.dataset.idx = idx;
    trMain.innerHTML = `
      <td style="text-align: left; white-space: nowrap;">
        <input type="text" class="input-nome-refeicao" data-idx="${idx}" value="${ref.nome}" style="max-width: 120px;">
        ${ref.tituloTradicional ? `<span class="badge-tipo-refeicao-tradicional">${ref.tituloTradicional}</span>` : ''}
        ${ref.concluida ? '<span class="badge-ref-concluida">Concluída ✓</span>' : ''}
      </td>
      ${montarCelulaMacro('prot', 'ref-prot', 'prot-usado')}
      ${montarCelulaMacro('gord', 'ref-gord', 'gord-usado')}
      ${montarCelulaMacro('carb', 'ref-carb', 'carb-usado')}
      <td style="white-space: nowrap;">
        <span style="color:#9ca3af; font-weight:700;">0 / ${kcal} kcal</span>
      </td>
      <td>
        <button type="button" class="btn-toggle-alimentos" data-idx="${idx}">
          Alimentos (${ref.alimentos.length})
        </button>
      </td>
    `;

    const trDrawer = document.createElement('tr');
    trDrawer.className = `linha-drawer-alimentos ${ref.aberta ? '' : 'hidden'}`;
    trDrawer.dataset.idx = idx;
    trDrawer.innerHTML = `
      <td colspan="6">
        <div class="drawer-alimentos-box">
          <div class="drawer-add-bar" data-busca-aprimorada="true">
            <div class="diario-busca-wrap">
              <span class="icone-busca-alimento">&#128269;</span>
              <input type="text" class="input-busca-alimento-clean" placeholder="Buscar alimento (ex: arroz, frango, ovo)..." autocomplete="off">
            </div>
            <button type="button" class="btn-criar-alimento-drawer" title="Cadastrar um alimento personalizado ou montar uma receita">+ Novo</button>
            <select class="select-alimento-ref" style="display:none;">${opcoesHtml}</select>
            <div class="input-gramas-wrap" style="display:none;">
              <input type="number" class="input-gramas-alimento" min="1" step="5" value="100">
              <span class="txt-suave" style="font-size:0.82rem;">g</span>
            </div>
            <button type="button" class="btn-acao primario btn-add-alimento" data-idx="${idx}" style="display:none;">+ Adicionar</button>
            <button type="button" class="btn-gerar-equilibrada ${ref.painelEquilibradoAberto ? 'ativo' : ''}" data-idx="${idx}">
              ✨ Gerar Refeição Equilibrada
            </button>
            <button type="button" class="btn-excluir-alimentos-refeicao" data-idx="${idx}" title="Remove todos os alimentos registrados nesta refeição">
              🗑️ Excluir Refeições
            </button>
            <button type="button" class="btn-concluir-refeicao ${ref.concluida ? 'reabrir' : ''}" data-idx="${idx}">
              ${ref.concluida ? '↺ Reabrir Refeição' : '✓ Concluir Refeição'}
            </button>
          </div>

          <div class="painel-gerar-equilibrada ${ref.painelEquilibradoAberto ? '' : 'hidden'}">
            <label>Escreva os alimentos disponíveis separados por vírgula (Tabela TACO):</label>
            <div class="gerar-equilibrada-row">
              <input type="text" class="input-alimentos-disponiveis" data-idx="${idx}" placeholder="Ex: peito de frango, arroz branco, feijão, azeite">
              <button type="button" class="btn-acao primario btn-confirmar-equilibrada" data-idx="${idx}" style="height: 36px; padding: 0 14px;">
                Calcular Pesos
              </button>
            </div>
            <span class="feedback-equilibrada">Os pesos em gramas serão ajustados automaticamente para fechar os macros desta refeição.</span>
          </div>

          <div class="lista-itens-alimentos"></div>
        </div>
      </td>
    `;

    listaRefeicoesBody.appendChild(trMain);
    listaRefeicoesBody.appendChild(trDrawer);
  });

  injetarBotoesCabecalhoDiario();
  atualizarSaldoRefeicoes();
}

function distribuirMacrosIgualmente() {
  const meta = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  const qtd = parseInt(selectQtdRefeicoes?.value || '4', 10);

  if (meta.kcal === 0) {
    alert('Grave primeiro uma dieta no "Planejamento Calórico Ativo" acima antes de distribuir.');
    return;
  }

  const protBase = Math.floor(meta.prot / qtd);
  const gordBase = Math.floor(meta.gord / qtd);
  const carbBase = Math.floor(meta.carb / qtd);

  const lista = [];
  for (let i = 0; i < qtd; i++) {
    const ehUltima = i === qtd - 1;
    const antigo = estadoRefeicoes[i];
    lista.push({
      nome: antigo?.nome || `Refeição ${i + 1}`,
      prot: ehUltima ? Math.round(meta.prot - protBase * (qtd - 1)) : protBase,
      gord: ehUltima ? Math.round(meta.gord - gordBase * (qtd - 1)) : gordBase,
      carb: ehUltima ? Math.round(meta.carb - carbBase * (qtd - 1)) : carbBase,
      fixo_prot: false,
      fixo_gord: false,
      fixo_carb: false,
      tituloTradicional: antigo?.tituloTradicional || '',
      aberta: antigo?.aberta || false,
      concluida: false,
      ajusteAplicado: null,
      painelEquilibradoAberto: false,
      alimentos: antigo?.alimentos || []
    });
  }

  estadoRefeicoes._ultimaRefEditada = null;
  renderizarLinhasRefeicoes(lista);
  salvarDiaAtualNoDiario();
}

function limparTodosOsAlimentosDoDia() {
  estadoRefeicoes.forEach((ref) => {
    if (!ref) return;
    ref.alimentos = [];
    ref.concluida = false;
  });
  renderizarLinhasRefeicoes(estadoRefeicoes);
  salvarDiaAtualNoDiario();
}

function injetarBotoesCabecalhoDiario() {
  const cardDiario = listaRefeicoesBody ? listaRefeicoesBody.closest('.painel-card') : null;
  if (!cardDiario || !btnDistribuirIgual || !btnDistribuirIgual.parentElement) return;

  const container = btnDistribuirIgual.parentElement;

  let btnLimpar = document.getElementById('btn-limpar-dieta-dia');
  if (!btnLimpar) {
    btnLimpar = document.createElement('button');
    btnLimpar.type = 'button';
    btnLimpar.id = 'btn-limpar-dieta-dia';
    btnLimpar.className = 'btn-limpar-dieta-dia';
    btnLimpar.title = 'Remove todos os alimentos de todas as refeições deste dia';
    btnLimpar.innerHTML = '🗑️ Limpar Dieta';
    container.insertBefore(btnLimpar, btnDistribuirIgual);
  }

  let btnGerarDia = document.getElementById('btn-gerar-dieta-equilibrada-dia');
  if (!btnGerarDia) {
    btnGerarDia = document.createElement('button');
    btnGerarDia.type = 'button';
    btnGerarDia.id = 'btn-gerar-dieta-equilibrada-dia';
    btnGerarDia.className = 'btn-gerar-dieta-equilibrada';
    btnGerarDia.title = 'Exclusivo PRO: Gera Café da Manhã, Almoço, Café da Tarde e Jantar batendo os macros do paciente';
    btnGerarDia.innerHTML = '⚡ Gerar Dieta Equilibrada';
    container.insertBefore(btnGerarDia, btnDistribuirIgual);
  }
}

if (btnDiaAnterior) btnDiaAnterior.addEventListener('click', () => navegarDiaDiario(-1));
if (btnDiaProximo) btnDiaProximo.addEventListener('click', () => navegarDiaDiario(1));

if (btnVoltarHoje) {
  btnVoltarHoje.addEventListener('click', () => {
    const hoje = obterDataZeroHoras();
    const direcao = hoje > dataAtivaDiario ? 1 : -1;
    salvarDiaAtualNoDiario();
    carregarDiaNoDiario(hoje, direcao);
  });
}

if (btnDistribuirIgual) btnDistribuirIgual.addEventListener('click', distribuirMacrosIgualmente);

if (selectQtdRefeicoes) {
  selectQtdRefeicoes.addEventListener('change', () => {
    if (obterMetasPlaneamentoAtivo().kcal > 0) {
      distribuirMacrosIgualmente();
    }
  });
}

if (listaRefeicoesBody) {
  listaRefeicoesBody.addEventListener('change', (e) => {
    const idx = parseInt(e.target.dataset.idx, 10);
    if (isNaN(idx) || !estadoRefeicoes[idx]) return;

    if (e.target.classList.contains('input-nome-refeicao')) {
      estadoRefeicoes[idx].nome = e.target.value;
      salvarDiaAtualNoDiario();
    } else if (e.target.classList.contains('ref-prot')) {
      redistribuirColunaMacroComTrava(idx, 'prot', e.target.value);
    } else if (e.target.classList.contains('ref-gord')) {
      redistribuirColunaMacroComTrava(idx, 'gord', e.target.value);
    } else if (e.target.classList.contains('ref-carb')) {
      redistribuirColunaMacroComTrava(idx, 'carb', e.target.value);
    }
  });

  listaRefeicoesBody.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('input-alimentos-disponiveis')) {
      e.preventDefault();
      const idx = parseInt(e.target.dataset.idx, 10);
      gerarRefeicaoEquilibradaParaIndice(idx);
    }
  });

  listaRefeicoesBody.addEventListener('click', (e) => {
    // 1. Clique nas setas grandes ▲ / ▼ de ajuste de macro
    const btnStep = e.target.closest('.btn-macro-step');
    if (btnStep) {
      e.stopPropagation();
      const caixa = btnStep.closest('.macro-pill-box');
      const input = caixa ? caixa.querySelector('.input-macro-ref') : null;
      if (!input) return;

      const idx = parseInt(input.dataset.idx, 10);
      const delta = btnStep.dataset.spinDir === 'down' ? -1 : 1;
      const campo = input.classList.contains('ref-prot')
        ? 'prot'
        : input.classList.contains('ref-gord')
          ? 'gord'
          : 'carb';

      const novoVal = Math.max(0, (Math.round(parseFloat(input.value) || 0)) + delta);
      redistribuirColunaMacroComTrava(idx, campo, novoVal);
      return;
    }

    // 2. Clique no cadeado 🔒 para destravar
    const btnCadeado = e.target.closest('.badge-cadeado-macro');
    if (btnCadeado) {
      e.stopPropagation();
      const rIdx = parseInt(btnCadeado.dataset.destravarRefIdx, 10);
      const macroKey = btnCadeado.dataset.destravarMacroKey;
      if (estadoRefeicoes[rIdx]) {
        estadoRefeicoes[rIdx]['fixo_' + macroKey] = false;
      }
      const outraTravada = estadoRefeicoes.findIndex((r, i) => i !== rIdx && r['fixo_' + macroKey]);
      if (outraTravada !== -1) {
        redistribuirColunaMacroComTrava(outraTravada, macroKey, estadoRefeicoes[outraTravada][macroKey]);
      } else {
        recalcularSobrasAposConclusao();
        renderizarLinhasRefeicoes(estadoRefeicoes);
        salvarDiaAtualNoDiario();
      }
      return;
    }

    // 3. Clique em "Alimentos (N)" ou direto na linha da refeição para abrir/fechar gaveta
    const btnToggle = e.target.closest('.btn-toggle-alimentos');
    if (btnToggle) {
      const idx = parseInt(btnToggle.dataset.idx, 10);
      estadoRefeicoes[idx].aberta = !estadoRefeicoes[idx].aberta;
      atualizarPainelAlimentosRefeicao(idx);
      return;
    }
    if (!window.__nlAjusteAlvoConcluirRefeicaoAtivo) {
  window.__nlAjusteAlvoConcluirRefeicaoAtivo = true;

  document.addEventListener('click', function (e) {
    const btnConcluir = e.target.closest('.btn-concluir-refeicao');
    if (!btnConcluir) return;

    const idx = parseInt(btnConcluir.dataset.idx, 10);
    if (isNaN(idx) || !Array.isArray(estadoRefeicoes) || !estadoRefeicoes[idx]) return;

    const ref = estadoRefeicoes[idx];

    if (!ref.concluida) {
      // Ao concluir: guarda a meta anterior e assume os macros reais consumidos na refeição
      if (!ref.metaOriginalAntesConcluir) {
        ref.metaOriginalAntesConcluir = {
          prot: Number(ref.prot) || 0,
          gord: Number(ref.gord) || 0,
          carb: Number(ref.carb) || 0
        };
      }
      const usado = calcularTotaisConsumidosRefeicao(ref);
      ref.prot = Math.round(usado.prot);
      ref.gord = Math.round(usado.gord);
      ref.carb = Math.round(usado.carb);
    } else if (ref.metaOriginalAntesConcluir) {
      // Ao reabrir: restaura os alvos originais para voltar a alertar caso haja excesso
      ref.prot = ref.metaOriginalAntesConcluir.prot;
      ref.gord = ref.metaOriginalAntesConcluir.gord;
      ref.carb = ref.metaOriginalAntesConcluir.carb;
      delete ref.metaOriginalAntesConcluir;
    }
  }, true);
}

    const trMainClick = e.target.closest('tr.linha-refeicao-principal');
    if (trMainClick && !e.target.closest('input, button, select, a, label, .macro-pill-box')) {
      const idx = parseInt(trMainClick.dataset.idx, 10);
      if (!isNaN(idx) && estadoRefeicoes[idx]) {
        estadoRefeicoes[idx].aberta = !estadoRefeicoes[idx].aberta;
        atualizarPainelAlimentosRefeicao(idx);
        return;
      }
    }

    // 4. Botão "🗑️ Excluir Refeições" (limpa alimentos daquela refeição)
    const btnExcluirRef = e.target.closest('.btn-excluir-alimentos-refeicao');
    if (btnExcluirRef) {
      const idx = parseInt(btnExcluirRef.dataset.idx, 10);
      if (!isNaN(idx) && estadoRefeicoes[idx]) {
        estadoRefeicoes[idx].alimentos = [];
        atualizarSaldoRefeicoes();
        salvarDiaAtualNoDiario();
      }
      return;
    }

    const btnGerar = e.target.closest('.btn-gerar-equilibrada');
    if (btnGerar) {
      const idx = parseInt(btnGerar.dataset.idx, 10);
      estadoRefeicoes[idx].painelEquilibradoAberto = !estadoRefeicoes[idx].painelEquilibradoAberto;
      atualizarPainelAlimentosRefeicao(idx);
      if (estadoRefeicoes[idx].painelEquilibradoAberto) {
        const inputEl = listaRefeicoesBody.querySelector(`tr.linha-drawer-alimentos[data-idx="${idx}"] .input-alimentos-disponiveis`);
        if (inputEl) inputEl.focus();
      }
      return;
    }

    const btnConfirmarEquilibrada = e.target.closest('.btn-confirmar-equilibrada');
    if (btnConfirmarEquilibrada) {
      const idx = parseInt(btnConfirmarEquilibrada.dataset.idx, 10);
      gerarRefeicaoEquilibradaParaIndice(idx);
      return;
    }

    const btnConcluir = e.target.closest('.btn-concluir-refeicao');
    if (btnConcluir) {
      const idx = parseInt(btnConcluir.dataset.idx, 10);
      concluirOuReabrirRefeicao(idx);
      return;
    }

    const btnAdd = e.target.closest('.btn-add-alimento');
    if (btnAdd) {
      const idx = parseInt(btnAdd.dataset.idx, 10);
      const trDrawer = listaRefeicoesBody.querySelector(`tr.linha-drawer-alimentos[data-idx="${idx}"]`);
      const foodVal = trDrawer.querySelector('.select-alimento-ref').value;
      const gramas = parseFloat(trDrawer.querySelector('.input-gramas-alimento').value) || 0;
      if (gramas <= 0) return;

      let base = BASE_ALIMENTOS_RAPIDOS[parseInt(foodVal, 10)];
      if (!base && String(foodVal).startsWith('custom_')) {
        const customizados = JSON.parse(rawGetItem(KEY_CUSTOM_ALIMENTOS) || '[]');
        const cItem = customizados.find((c) => c.id === foodVal);
        if (cItem) base = { nome: cItem.nome, prot: cItem.prot100, gord: cItem.gord100, carb: cItem.carb100 };
      }
      if (!base) return;

      const fator = gramas / 100;
      const prot = base.prot * fator;
      const gord = base.gord * fator;
      const carb = base.carb * fator;
      const kcal = (prot * 4) + (gord * 9) + (carb * 4);

      estadoRefeicoes[idx].alimentos.push({
        nome: base.nome,
        gramas,
        medidaCaseira: formatarMedidaCaseiraGlobal(base.nome, gramas),
        prot,
        gord,
        carb,
        kcal
      });

      atualizarSaldoRefeicoes();
      salvarDiaAtualNoDiario();
      return;
    }

    const btnRem = e.target.closest('.btn-rem-alimento');
    if (btnRem) {
      const idx = parseInt(btnRem.dataset.idx, 10);
      const foodIdx = parseInt(btnRem.dataset.food, 10);
      estadoRefeicoes[idx].alimentos.splice(foodIdx, 1);
      atualizarSaldoRefeicoes();
      salvarDiaAtualNoDiario();
    }
  });
}

// =========================================================
// 7. CALCULADORA DE IG, CARGA GLICÊMICA E DENSIDADE CALÓRICA
// =========================================================
const formGlicemico = document.getElementById('form-glicemico');
const presetAlimentoIg = document.getElementById('preset-alimento-ig');
const inputIgPorcao = document.getElementById('ig-porcao');
const inputIgCarb = document.getElementById('ig-carboidratos');
const inputIgValor = document.getElementById('ig-valor');
const inputIgKcal = document.getElementById('ig-calorias');
let baseAlimento100g = null;

function calcularIndicesAlimento() {
  if (!formGlicemico) return;
  const porcao = parseFloat(inputIgPorcao.value) || 0;
  const carb = parseFloat(inputIgCarb.value) || 0;
  const ig = parseFloat(inputIgValor.value) || 0;
  const kcal = parseFloat(inputIgKcal.value) || 0;
  if (porcao <= 0) return;

  let classIg = 'Baixo IG (≤ 55)', corIg = '#00c462';
  if (ig >= 70) { classIg = 'Alto IG (≥ 70)'; corIg = '#ef4444'; }
  else if (ig >= 56) { classIg = 'Médio IG (56 a 69)'; corIg = '#f59e0b'; }

  const cg = (ig * carb) / 100;
  let classCg = 'Baixa Carga (≤ 10)', corCg = '#00c462';
  if (cg >= 20) { classCg = 'Alta Carga (≥ 20)'; corCg = '#ef4444'; }
  else if (cg >= 11) { classCg = 'Média Carga (11 a 19)'; corCg = '#f59e0b'; }

  const dc = kcal / porcao;
  let classDc = 'Muito Baixa (< 0.6 kcal/g)', corDc = '#00c462';
  if (dc >= 4.0) { classDc = 'Alta Densidade (≥ 4.0 kcal/g)'; corDc = '#ef4444'; }
  else if (dc >= 1.6) { classDc = 'Média Densidade (1.6 a 3.9)'; corDc = '#f59e0b'; }
  else if (dc >= 0.6) { classDc = 'Baixa Densidade (0.6 a 1.5)'; corDc = '#38bdf8'; }

  const elIgVal = document.getElementById('res-ig-valor');
  const elIgClass = document.getElementById('res-ig-class');
  if (elIgVal) elIgVal.textContent = Math.round(ig);
  if (elIgClass) { elIgClass.textContent = classIg; elIgClass.style.color = corIg; }

  const elCgVal = document.getElementById('res-cg-valor');
  const elCgClass = document.getElementById('res-cg-class');
  if (elCgVal) elCgVal.textContent = cg.toFixed(1);
  if (elCgClass) { elCgClass.textContent = classCg; elCgClass.style.color = corCg; }

  const elDcVal = document.getElementById('res-dc-valor');
  const elDcClass = document.getElementById('res-dc-class');
  if (elDcVal) elDcVal.textContent = `${dc.toFixed(2)} kcal/g`;
  if (elDcClass) { elDcClass.textContent = classDc; elDcClass.style.color = corDc; }
}

if (presetAlimentoIg) {
  presetAlimentoIg.addEventListener('change', () => {
    const val = presetAlimentoIg.value;
    if (val === 'custom') {
      baseAlimento100g = null;
      if (inputIgValor) inputIgValor.readOnly = false;
      return;
    }
    const [igBase, carb100, kcal100] = val.split(',').map(Number);
    baseAlimento100g = { carb100, kcal100 };
    const porcaoAtual = parseFloat(inputIgPorcao.value) || 100;
    inputIgValor.value = igBase;
    inputIgValor.readOnly = true;
    inputIgCarb.value = ((carb100 * porcaoAtual) / 100).toFixed(1);
    inputIgKcal.value = Math.round((kcal100 * porcaoAtual) / 100);
    calcularIndicesAlimento();
  });
}

if (inputIgPorcao) {
  inputIgPorcao.addEventListener('input', () => {
    if (baseAlimento100g) {
      const porcao = parseFloat(inputIgPorcao.value) || 0;
      inputIgCarb.value = ((baseAlimento100g.carb100 * porcao) / 100).toFixed(1);
      inputIgKcal.value = Math.round((baseAlimento100g.kcal100 * porcao) / 100);
    }
    calcularIndicesAlimento();
  });
}

if (formGlicemico) {
  formGlicemico.addEventListener('input', calcularIndicesAlimento);
  formGlicemico.addEventListener('submit', (e) => {
    e.preventDefault();
    calcularIndicesAlimento();
  });
  calcularIndicesAlimento();
}

// =========================================================
// 8. ORÇAMENTO CALÓRICO SEMANAL (COM CONSUMO EM TEMPO REAL)
// =========================================================
var estadoOrcamentoSemanal = [];
var chaveCicloAtivoTabela = '';
var dataVisualizacaoOrcamento = null;

function obterDataReferenciaOrcamento() {
  if (dataVisualizacaoOrcamento instanceof Date && !isNaN(dataVisualizacaoOrcamento)) {
    return obterDataZeroHoras(dataVisualizacaoOrcamento);
  }
  if (dataAtivaDiario instanceof Date) {
    return obterDataZeroHoras(dataAtivaDiario);
  }
  return obterDataZeroHoras();
}

function obterCorpoTabelaOrcamento() {
  var tbody = document.getElementById('lista-orcamento-semanal');
  if (!tbody) {
    var tabela = document.querySelector('#card-orcamento-semanal table');
    if (tabela) {
      tbody = tabela.querySelector('tbody');
      if (!tbody) {
        tbody = document.createElement('tbody');
        tabela.appendChild(tbody);
      }
      tbody.id = 'lista-orcamento-semanal';
    }
  }
  return tbody;
}

function parseChaveDataLocal(chave) {
  if (!chave || typeof chave !== 'string') return null;
  var partes = chave.split('-').map(Number);
  if (partes.length !== 3 || partes.some(isNaN)) return null;
  return new Date(partes[0], partes[1] - 1, partes[2]);
}

function obterDataAncoraBase() {
  var hoje = obterDataZeroHoras();
  var chaveSalva = localStorage.getItem('ciclo_semanal_inicio');
  if (!chaveSalva) {
    chaveSalva = formatarChaveData(hoje);
    localStorage.setItem('ciclo_semanal_inicio', chaveSalva);
  }
  return parseChaveDataLocal(chaveSalva) || hoje;
}

function obterInicioCicloParaData(dataReferencia) {
  var ref = dataReferencia instanceof Date ? obterDataZeroHoras(dataReferencia) : obterDataZeroHoras();
  var ancora = obterDataAncoraBase();
  var diffDias = Math.round((ref - ancora) / (1000 * 60 * 60 * 24));
  var deslocamentoCiclo = Math.floor(diffDias / 7) * 7;
  return new Date(ancora.getFullYear(), ancora.getMonth(), ancora.getDate() + deslocamentoCiclo);
}

function gerarDiasCicloParaData(dataReferencia) {
  var nomesDias = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
  var inicio = obterInicioCicloParaData(dataReferencia);
  var dias = [];
  for (var i = 0; i < 7; i++) {
    var d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
    var idxSemana = (d.getDay() + 6) % 7;
    var diaNum = String(d.getDate()).padStart(2, '0');
    var mesNum = String(d.getMonth() + 1).padStart(2, '0');
    dias.push({
      chaveData: formatarChaveData(d),
      dataCurta: diaNum + '/' + mesNum,
      idxSemana: idxSemana,
      dia: nomesDias[idxSemana]
    });
  }
  return dias;
}

function obterMapaCiclosSemanal() {
  var mapa = JSON.parse(localStorage.getItem('orcamentos_semanais_ciclos') || 'null');
  if (!mapa || typeof mapa !== 'object') mapa = {};
  return mapa;
}

function salvarCicloNoMapa(chaveInicio, listaDias) {
  var mapa = obterMapaCiclosSemanal();
  mapa[chaveInicio] = listaDias;
  localStorage.setItem('orcamentos_semanais_ciclos', JSON.stringify(mapa));
  localStorage.setItem('orcamento_semanal_perfil', JSON.stringify(listaDias));
}

function calcularMacrosDiaSemanal(kcalDia, base) {
  if (!base || base.kcal <= 0 || kcalDia <= 0) return { prot: 0, gord: 0, carb: 0 };
  var diffKcal = kcalDia - base.kcal;

  if (Math.abs(diffKcal) <= 10) {
    return { prot: Math.round(base.prot), gord: Math.round(base.gord), carb: Math.round(base.carb) };
  }

  if (diffKcal < -10) {
    var intensidadeDeficit = Math.min(1, Math.abs(diffKcal) / Math.max(400, base.kcal * 0.35));
    var fatorBoostProt = 0.06 + (0.06 * intensidadeDeficit);
    var protDia = Math.round(base.prot * (1 + fatorBoostProt));
    var kcalProt = protDia * 4;
    var kcalRestantes = Math.max(0, kcalDia - kcalProt);
    var kcalGordBase = base.gord * 9;
    var kcalCarbBase = base.carb * 4;
    var somaGCBase = kcalGordBase + kcalCarbBase;
    var propGord = somaGCBase > 0 ? kcalGordBase / somaGCBase : 0.35;
    var pisoGord = Math.max(25, Math.round(base.gord * 0.55));

    var gordDia = Math.max(pisoGord, Math.round((kcalRestantes * propGord) / 9));
    if (gordDia * 9 > kcalRestantes) gordDia = Math.floor(kcalRestantes / 9);
    var carbDia = Math.round(Math.max(0, kcalRestantes - (gordDia * 9)) / 4);
    return { prot: protDia, gord: gordDia, carb: carbDia };
  }

  return {
    prot: Math.round(base.prot),
    gord: Math.round(base.gord + ((diffKcal * 0.30) / 9)),
    carb: Math.round(base.carb + ((diffKcal * 0.70) / 4))
  };
}

function obterKcalConsumidasNaDataISO(chaveDataISO) {
  const chaveAtiva = formatarChaveData(dataAtivaDiario);
  if (chaveDataISO === chaveAtiva && Array.isArray(estadoRefeicoes)) {
    let somaAoVivo = 0;
    estadoRefeicoes.forEach((r) => {
      const u = calcularTotaisConsumidosRefeicao(r);
      somaAoVivo += u.kcal;
    });
    return Math.round(somaAoVivo);
  }

  const mapaDias = lerDiarioAlimentarDiasContexto();
  const reg = mapaDias[chaveDataISO];
  if (reg && Array.isArray(reg.refeicoes)) {
    let somaSalva = 0;
    reg.refeicoes.forEach((r) => {
      const u = calcularTotaisConsumidosRefeicao(r);
      somaSalva += u.kcal;
    });
    return Math.round(somaSalva);
  }
  return 0;
}

function carregarCicloParaData(dataReferencia) {
  var ref = dataReferencia instanceof Date ? obterDataZeroHoras(dataReferencia) : obterDataZeroHoras();
  var base = obterMetasBasePerfil();
  var diasCiclo = gerarDiasCicloParaData(ref);
  var chaveInicio = diasCiclo[0].chaveData;
  var mapa = obterMapaCiclosSemanal();
  var salvo = mapa[chaveInicio];

  chaveCicloAtivoTabela = chaveInicio;

  estadoOrcamentoSemanal = diasCiclo.map(function (infoDia, i) {
    var existente = Array.isArray(salvo)
      ? (salvo.find(function (s) { return s.chaveData === infoDia.chaveData; }) || salvo[i])
      : null;

    var kcal = existente && Number(existente.kcal) > 0 ? Number(existente.kcal) : Math.round(base.kcal);
    var macros = calcularMacrosDiaSemanal(kcal, base);

    return {
      chaveData: infoDia.chaveData,
      dataCurta: infoDia.dataCurta,
      idxSemana: infoDia.idxSemana,
      dia: infoDia.dia,
      fixo: Boolean(existente && existente.fixo),
      kcal: kcal,
      prot: macros.prot,
      gord: macros.gord,
      carb: macros.carb
    };
  });

  if (!salvo && base.kcal > 0) {
    salvarCicloNoMapa(chaveInicio, estadoOrcamentoSemanal);
  }
}

function inicializarEstadoSemanal() {
  carregarCicloParaData(obterDataReferenciaOrcamento());
}

function recalcularRedistribuicaoSemanal(sincronizarDiario = true) {
  var dataRef = obterDataReferenciaOrcamento();
  var diasCiclo = gerarDiasCicloParaData(dataRef);
  var chaveInicio = diasCiclo[0].chaveData;

  if (!Array.isArray(estadoOrcamentoSemanal) || estadoOrcamentoSemanal.length !== 7 || chaveCicloAtivoTabela !== chaveInicio) {
    carregarCicloParaData(dataRef);
  }

  var base = obterMetasBasePerfil();
  if (base.kcal <= 0) {
    renderizarTabelaOrcamentoSemanal();
    return;
  }

  var totalSemanaAlvo = Math.round(base.kcal * 7);
  var somaFixos = 0;
  var qtdAutos = 0;

  estadoOrcamentoSemanal.forEach(function (d, i) {
    Object.assign(d, diasCiclo[i]);
    if (d.fixo) somaFixos += d.kcal;
    else qtdAutos += 1;
  });

  if (qtdAutos > 0) {
    var restanteSemana = Math.max(0, totalSemanaAlvo - somaFixos);
    var kcalAutoBase = Math.floor(restanteSemana / qtdAutos);
    var sobra = restanteSemana - (kcalAutoBase * qtdAutos);

    estadoOrcamentoSemanal.forEach(function (d) {
      if (!d.fixo) {
        d.kcal = kcalAutoBase + (sobra > 0 ? 1 : 0);
        if (sobra > 0) sobra -= 1;
      }
    });
  }

  estadoOrcamentoSemanal.forEach(function (d) {
    var macros = calcularMacrosDiaSemanal(d.kcal, base);
    d.prot = macros.prot;
    d.gord = macros.gord;
    d.carb = macros.carb;
  });

  salvarCicloNoMapa(chaveInicio, estadoOrcamentoSemanal);
  renderizarTabelaOrcamentoSemanal();

  var chaveCicloDiario = formatarChaveData(obterInicioCicloParaData(dataAtivaDiario));
  if (sincronizarDiario && chaveCicloDiario === chaveInicio) {
    carregarDiaNoDiario(dataAtivaDiario, null);
  }
}

function garantirEstilosCompletarDiaOrcamento() {
  if (document.getElementById('style-completar-dia-orcamento')) return;
  var st = document.createElement('style');
  st.id = 'style-completar-dia-orcamento';
  st.textContent =
    '.tabela-orcamento-wrapper-compacto {' +
      'width: 100%;' +
      'max-width: 100%;' +
      'overflow-x: auto;' +
      'padding-right: 12px;' +
      'box-sizing: border-box;' +
    '}' +
    'table.tabela-orcamento-compacta {' +
      'width: 100% !important;' +
      'table-layout: auto !important;' +
      'border-collapse: collapse;' +
    '}' +
    'table.tabela-orcamento-compacta th {' +
      'padding: 13px 6px !important;' +
      'font-size: 0.72rem !important;' +
      'line-height: 1.25 !important;' +
      'white-space: normal !important;' +
      'vertical-align: middle;' +
    '}' +
    'table.tabela-orcamento-compacta td {' +
      'padding: 17px 6px !important;' +
      'font-size: 0.86rem !important;' +
      'line-height: 1.4 !important;' +
      'vertical-align: middle;' +
    '}' +
    'table.tabela-orcamento-compacta th:first-child,' +
    'table.tabela-orcamento-compacta td:first-child {' +
      'padding-left: 10px !important;' +
    '}' +
    'table.tabela-orcamento-compacta th:last-child,' +
    'table.tabela-orcamento-compacta td:last-child {' +
      'padding-right: 10px !important;' +
    '}' +
    'table.tabela-orcamento-compacta .celula-meta-com-consumo {' +
      'display: flex;' +
      'flex-direction: column;' +
      'align-items: flex-start;' +
      'justify-content: center;' +
      'gap: 6px;' +
    '}' +
    'table.tabela-orcamento-compacta .input-kcal-semana {' +
      'width: 88px !important;' +
      'padding: 8px 9px !important;' +
      'font-size: 0.9rem !important;' +
      'font-weight: 700 !important;' +
    '}' +
    'table.tabela-orcamento-compacta .badge-consumo-vs-meta {' +
      'font-size: 0.73rem !important;' +
      'padding: 3px 8px !important;' +
      'white-space: nowrap;' +
    '}' +
    'table.tabela-orcamento-compacta .btn-modo-dia {' +
      'padding: 6px 10px !important;' +
      'font-size: 0.76rem !important;' +
    '}' +
    '.btn-completar-dia-semana {' +
      'padding: 7px 10px;' +
      'border-radius: 8px;' +
      'font-size: 0.75rem;' +
      'font-weight: 700;' +
      'cursor: pointer;' +
      'white-space: nowrap;' +
      'border: 1px solid rgba(0, 196, 98, 0.42);' +
      'background: rgba(0, 196, 98, 0.14);' +
      'color: #34d399;' +
      'transition: all 0.18s ease;' +
    '}' +
    '.btn-completar-dia-semana:hover {' +
      'background: rgba(0, 196, 98, 0.26);' +
      'transform: translateY(-1px);' +
    '}' +
    '.btn-completar-dia-semana.concluido {' +
      'background: #00c462;' +
      'border-color: #00c462;' +
      'color: #06120b;' +
      'font-weight: 800;' +
    '}' +
    'tr.linha-dia-orcamento-concluido {' +
      'background: rgba(0, 196, 98, 0.05) !important;' +
    '}' +
    'tr.linha-dia-orcamento-concluido .input-kcal-semana {' +
      'opacity: 0.75;' +
      'border-color: rgba(0, 196, 98, 0.45);' +
      'cursor: not-allowed;' +
    '}';
  document.head.appendChild(st);
}
// Sincroniza as metas redistribuídas com os dias ainda abertos no Diário Alimentar
function sincronizarMetasDiasAbertosNoDiario() {
  if (!Array.isArray(estadoOrcamentoSemanal)) return;

  var chaveDiaAtual = formatarChaveData(dataAtivaDiario);
  var mapaDias = JSON.parse(localStorage.getItem('diario_alimentar_dias') || '{}');
  var alterouMapa = false;

  estadoOrcamentoSemanal.forEach(function (d) {
    if (d.concluidoDia) return;

    // Atualiza o dia aberto na tela se não houver refeições já concluídas nele
    if (d.chaveData === chaveDiaAtual && Array.isArray(estadoRefeicoes) && estadoRefeicoes.length > 0) {
      var todasRefAbertas = estadoRefeicoes.every(function (r) { return !r.concluida; });
      if (todasRefAbertas) {
        var q = estadoRefeicoes.length;
        var pBase = Math.floor(d.prot / q);
        var gBase = Math.floor(d.gord / q);
        var cBase = Math.floor(d.carb / q);

        estadoRefeicoes.forEach(function (r, idx) {
          var ehUlt = idx === q - 1;
          r.prot = ehUlt ? Math.round(d.prot - pBase * (q - 1)) : pBase;
          r.gord = ehUlt ? Math.round(d.gord - gBase * (q - 1)) : gBase;
          r.carb = ehUlt ? Math.round(d.carb - cBase * (q - 1)) : cBase;
          r.fixo_prot = false;
          r.fixo_gord = false;
          r.fixo_carb = false;
        });

        renderizarLinhasRefeicoes(estadoRefeicoes);
        salvarDiaAtualNoDiario();
      }
      return;
    }

    // Atualiza outros dias abertos da semana que já tenham estrutura salva no Diário
    var reg = mapaDias[d.chaveData];
    if (reg && Array.isArray(reg.refeicoes) && reg.refeicoes.length > 0) {
      var diaAindaAberto = reg.refeicoes.every(function (r) { return !r.concluida; });
      if (diaAindaAberto) {
        var qtdR = reg.refeicoes.length;
        var pB = Math.floor(d.prot / qtdR);
        var gB = Math.floor(d.gord / qtdR);
        var cB = Math.floor(d.carb / qtdR);

        reg.refeicoes = reg.refeicoes.map(function (r, i) {
          var ult = i === qtdR - 1;
          return Object.assign({}, r, {
            prot: ult ? Math.round(d.prot - pB * (qtdR - 1)) : pB,
            gord: ult ? Math.round(d.gord - gB * (qtdR - 1)) : gB,
            carb: ult ? Math.round(d.carb - cB * (qtdR - 1)) : cB,
            fixo_prot: false,
            fixo_gord: false,
            fixo_carb: false
          });
        });
        alterouMapa = true;
      }
    }
  });

  if (alterouMapa) {
    localStorage.setItem('diario_alimentar_dias', JSON.stringify(mapaDias));
  }
}

function obterMapaDiasConcluidosOrcamento() {
  try {
    return JSON.parse(localStorage.getItem('nl_orcamento_dias_concluidos_v1') || '{}') || {};
  } catch (e) {
    return {};
  }
}

function salvarStatusDiaConcluidoOrcamento(chaveData, concluido) {
  if (!chaveData) return;
  try {
    var mapa = obterMapaDiasConcluidosOrcamento();
    if (concluido) {
      mapa[chaveData] = true;
    } else {
      delete mapa[chaveData];
    }
    localStorage.setItem('nl_orcamento_dias_concluidos_v1', JSON.stringify(mapa));
  } catch (e) {}
}

function alternarCompletarDiaOrcamento(idx) {
  if (!Array.isArray(estadoOrcamentoSemanal) || !estadoOrcamentoSemanal[idx]) return;
  var diaObj = estadoOrcamentoSemanal[idx];

  // Se já estava completo, reabre e devolve o dia para o balanceamento automático
  if (diaObj.concluidoDia) {
    diaObj.concluidoDia = false;
    diaObj.fixo = false;
    salvarStatusDiaConcluidoOrcamento(diaObj.chaveData, false);
    recalcularRedistribuicaoSemanal(true);
    sincronizarMetasDiasAbertosNoDiario();
    return;
  }

  // Garante que os alimentos do dia ativo estejam salvos antes de ler o total consumido
  if (typeof salvarDiaAtualNoDiario === 'function' && diaObj.chaveData === formatarChaveData(dataAtivaDiario)) {
    salvarDiaAtualNoDiario();
  }

  var consumidaKcal = Math.round(obterKcalConsumidasNaDataISO(diaObj.chaveData) || 0);
  if (consumidaKcal === 0) {
    var confirmarZero = confirm(
      'Ainda não há alimentos registrados em ' + diaObj.dia + ' (' + diaObj.dataCurta + ') — total de 0 kcal.\n\n' +
      'Deseja completar este dia com 0 kcal e redistribuir todas as calorias dele para os outros dias abertos da semana?'
    );
    if (!confirmarZero) return;
  }

  // Trava as calorias reais consumidas no dia e marca como concluído
  diaObj.kcal = consumidaKcal;
  diaObj.fixo = true;
  diaObj.concluidoDia = true;
  salvarStatusDiaConcluidoOrcamento(diaObj.chaveData, true);

  // Redistribui automaticamente o restante ou o excedente para os dias que ainda estão abertos
  recalcularRedistribuicaoSemanal(true);
  sincronizarMetasDiasAbertosNoDiario();
}

function renderizarTabelaOrcamentoSemanal() {
  garantirEstilosCompletarDiaOrcamento();
  var tbody = obterCorpoTabelaOrcamento();
  if (!tbody) return;

  var tableEl = tbody.closest('table');
  if (tableEl) {
    tableEl.classList.add('tabela-orcamento-compacta');
    if (tableEl.parentElement) {
      tableEl.parentElement.classList.add('tabela-orcamento-wrapper-compacto');
    }
  }
  var theadTr = tableEl ? tableEl.querySelector('thead tr') : null;
  if (theadTr && theadTr.children.length === 6 && !theadTr.querySelector('.th-completar-dia')) {
    var thComp = document.createElement('th');
    thComp.className = 'th-completar-dia';
    thComp.textContent = 'FECHAMENTO';
    thComp.style.textAlign = 'center';
    theadTr.appendChild(thComp);
  }

  var dataRef = obterDataReferenciaOrcamento();
  var chaveInicioEsperada = formatarChaveData(obterInicioCicloParaData(dataRef));
  var chaveInicioAtual = formatarChaveData(obterInicioCicloParaData(obterDataZeroHoras()));

  if (!Array.isArray(estadoOrcamentoSemanal) || estadoOrcamentoSemanal.length !== 7 || chaveCicloAtivoTabela !== chaveInicioEsperada) {
    carregarCicloParaData(dataRef);
  }

  var btnVoltarSem = document.getElementById('btn-voltar-semana-atual');
  if (btnVoltarSem) {
    btnVoltarSem.classList.toggle('hidden', chaveInicioEsperada === chaveInicioAtual);
  }

  var base = obterMetasBasePerfil();
  var chaveHoje = formatarChaveData(obterDataZeroHoras());
  var chaveDiaDiario = formatarChaveData(dataAtivaDiario);
  var somaSemana = 0;

  var elPeriodo = document.getElementById('badge-periodo-ciclo');
  if (elPeriodo && estadoOrcamentoSemanal.length === 7) {
    elPeriodo.textContent = 'Ciclo: ' + estadoOrcamentoSemanal[0].dataCurta + ' a ' + estadoOrcamentoSemanal[6].dataCurta;
  }
  var mapaConcluidos = obterMapaDiasConcluidosOrcamento();
  estadoOrcamentoSemanal.forEach(function (d) {
    if (d && mapaConcluidos[d.chaveData] && d.fixo) {
      d.concluidoDia = true;
    }
  });

  tbody.innerHTML = estadoOrcamentoSemanal
    .map(function (d, idx) {
      somaSemana += d.kcal;
      var ehHoje = d.chaveData === chaveHoje;
      var ehDiaSelecionado = d.chaveData === chaveDiaDiario;
      var ehConcluido = Boolean(d.concluidoDia);
      var ehDeficit = base.kcal > 0 && d.kcal < base.kcal - 10;
      var corProt = ehDeficit ? '#00c462' : '#38bdf8';
      var badgeProt = ehDeficit ? ' <small title="Proteína elevada no déficit">↑</small>' : '';

      var consumidaKcal = obterKcalConsumidasNaDataISO(d.chaveData);
      var excedeu = !ehConcluido && d.kcal > 0 && consumidaKcal > d.kcal + 25;
      var temReg = consumidaKcal > 0;
      var clsBadge = excedeu ? 'excedeu-meta' : (temReg ? 'tem-registro' : '');

      var classesLinha = [
        ehDiaSelecionado ? 'linha-orcamento-hoje' : '',
        ehConcluido ? 'linha-dia-orcamento-concluido' : ''
      ].filter(Boolean).join(' ');

      var textoModo = ehConcluido ? '🔒 Travado' : (d.fixo ? 'Fixo' : 'Auto');
      var btnCompletarHtml = ehConcluido
        ? '<button type="button" class="btn-completar-dia-semana concluido" data-idx="' + idx + '" title="Dia completo e travado no orçamento. Clique para reabrir.">✅ Dia Completo</button>'
        : '<button type="button" class="btn-completar-dia-semana" data-idx="' + idx + '" title="Trava as calorias consumidas (' + consumidaKcal + ' kcal) e redistribui o saldo nos dias abertos">✓ Completar Dia</button>';

      return (
        '<tr class="' + classesLinha + '">' +
          '<td style="text-align: left; font-weight: 600; white-space: nowrap;">' +
            d.dia +
            ' <span class="data-ciclo-sub">(' + d.dataCurta + ')</span>' +
            (ehHoje ? '<span class="badge-hoje-semana">HOJE</span>' : '') +
          '</td>' +
          '<td>' +
            '<button type="button" class="btn-modo-dia ' + (d.fixo ? 'fixado' : '') + '" data-idx="' + idx + '">' +
              textoModo +
            '</button>' +
          '</td>' +
          '<td class="celula-meta-com-consumo">' +
            '<input type="number" class="input-kcal-semana" data-idx="' + idx + '" min="0" step="10" value="' + d.kcal + '"' + (ehConcluido ? ' disabled' : '') + '>' +
            '<span class="badge-consumo-vs-meta ' + clsBadge + '" data-consumida-kcal="' + consumidaKcal + '">' +
              'Consumida: <span class="val-consumida">' + consumidaKcal + ' kcal</span> / Meta: <span class="val-meta">' + d.kcal + ' kcal</span>' +
            '</span>' +
          '</td>' +
          '<td style="color: ' + corProt + '; font-weight: 700;">' + d.prot + ' g' + badgeProt + '</td>' +
          '<td style="color: #f59e0b; font-weight: 700;">' + d.gord + ' g</td>' +
          '<td style="color: #c084fc; font-weight: 700;">' + d.carb + ' g</td>' +
          '<td style="text-align: center;">' + btnCompletarHtml + '</td>' +
        '</tr>'
      );
    })
    .join('');

  var metaSemana = Math.round(base.kcal * 7);
  var mediaDia = Math.round(somaSemana / 7);

  var elTotalSem = document.getElementById('orcamento-total-semana');
  var elMediaDia = document.getElementById('orcamento-media-diaria');
  var elStatusSem = document.getElementById('orcamento-status');

  if (elTotalSem) elTotalSem.textContent = somaSemana + ' kcal';
  if (elMediaDia) elMediaDia.textContent = mediaDia + ' kcal';

  if (elStatusSem) {
    if (metaSemana === 0) {
      elStatusSem.textContent = '--';
      elStatusSem.style.color = '#94a3b8';
    } else if (Math.abs(somaSemana - metaSemana) <= 15) {
      elStatusSem.textContent = 'Equilibrada ✓';
      elStatusSem.style.color = '#00c462';
    } else if (somaSemana > metaSemana) {
      elStatusSem.textContent = '+' + (somaSemana - metaSemana) + ' kcal acima';
      elStatusSem.style.color = '#ef4444';
    } else {
      elStatusSem.textContent = (metaSemana - somaSemana) + ' kcal abaixo';
      elStatusSem.style.color = '#38bdf8';
    }
  }

  if (typeof atualizarBarraOrcamentoNoPlanejamento === 'function') {
    atualizarBarraOrcamentoNoPlanejamento();
  }
}

var tbodyOrcamentoInit = obterCorpoTabelaOrcamento();
if (tbodyOrcamentoInit) {
  tbodyOrcamentoInit.addEventListener('change', function (e) {
    if (e.target.classList.contains('input-kcal-semana')) {
      var idx = parseInt(e.target.dataset.idx, 10);
      if (isNaN(idx) || !estadoOrcamentoSemanal[idx] || estadoOrcamentoSemanal[idx].concluidoDia) return;
      estadoOrcamentoSemanal[idx].kcal = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
      estadoOrcamentoSemanal[idx].fixo = true;
      recalcularRedistribuicaoSemanal(true);
      sincronizarMetasDiasAbertosNoDiario();
    }
  });

  tbodyOrcamentoInit.addEventListener('click', function (e) {
    var btnCompletar = e.target.closest('.btn-completar-dia-semana');
    if (btnCompletar) {
      var idxComp = parseInt(btnCompletar.dataset.idx, 10);
      if (!isNaN(idxComp)) {
        alternarCompletarDiaOrcamento(idxComp);
      }
      return;
    }

    var btnModo = e.target.closest('.btn-modo-dia');
    if (btnModo) {
      var idx = parseInt(btnModo.dataset.idx, 10);
      if (isNaN(idx) || !estadoOrcamentoSemanal[idx]) return;
      if (estadoOrcamentoSemanal[idx].concluidoDia) {
        estadoOrcamentoSemanal[idx].concluidoDia = false;
        estadoOrcamentoSemanal[idx].fixo = false;
        salvarStatusDiaConcluidoOrcamento(estadoOrcamentoSemanal[idx].chaveData, false);
      } else {
        estadoOrcamentoSemanal[idx].fixo = !estadoOrcamentoSemanal[idx].fixo;
      }
      recalcularRedistribuicaoSemanal(true);
      sincronizarMetasDiasAbertosNoDiario();
    }
  });
}

var btnIniciarCicloEl = document.getElementById('btn-iniciar-ciclo-hoje');
if (btnIniciarCicloEl) {
  btnIniciarCicloEl.addEventListener('click', function () {
    var hoje = obterDataZeroHoras();
    localStorage.setItem('ciclo_semanal_inicio', formatarChaveData(hoje));
    localStorage.removeItem('orcamentos_semanais_ciclos');
    localStorage.removeItem('orcamento_semanal_perfil');
    dataVisualizacaoOrcamento = hoje;
    inicializarEstadoSemanal();
    recalcularRedistribuicaoSemanal(true);
    sincronizarMetasDiasAbertosNoDiario();
  });
}

var btnResetarSemEl = document.getElementById('btn-resetar-semana');
if (btnResetarSemEl) {
  btnResetarSemEl.addEventListener('click', function () {
    var base = obterMetasBasePerfil();
    var dataRef = obterDataReferenciaOrcamento();
    var diasCiclo = gerarDiasCicloParaData(dataRef);
    var chaveInicio = diasCiclo[0].chaveData;

    estadoOrcamentoSemanal = diasCiclo.map(function (infoDia) {
      var kcal = Math.round(base.kcal);
      var macros = calcularMacrosDiaSemanal(kcal, base);
      return {
        chaveData: infoDia.chaveData,
        dataCurta: infoDia.dataCurta,
        idxSemana: infoDia.idxSemana,
        dia: infoDia.dia,
        fixo: false,
        concluidoDia: false,
        kcal: kcal,
        prot: macros.prot,
        gord: macros.gord,
        carb: macros.carb
      };
    });

    salvarCicloNoMapa(chaveInicio, estadoOrcamentoSemanal);
    renderizarTabelaOrcamentoSemanal();
    carregarDiaNoDiario(dataAtivaDiario, null);
  });
}

document.addEventListener('click', function (e) {
  if (e.target.closest('#btn-semana-anterior')) {
    var baseData = obterDataReferenciaOrcamento();
    dataVisualizacaoOrcamento = new Date(baseData.getFullYear(), baseData.getMonth(), baseData.getDate() - 7);
    renderizarTabelaOrcamentoSemanal();
    return;
  }
  if (e.target.closest('#btn-semana-proxima')) {
    var baseDataProx = obterDataReferenciaOrcamento();
    dataVisualizacaoOrcamento = new Date(baseDataProx.getFullYear(), baseDataProx.getMonth(), baseDataProx.getDate() + 7);
    renderizarTabelaOrcamentoSemanal();
    return;
  }
  if (e.target.closest('#btn-voltar-semana-atual')) {
    dataVisualizacaoOrcamento = obterDataZeroHoras();
    renderizarTabelaOrcamentoSemanal();
  }
});

// Barra de Orçamento Calórico Ajustado dentro do card de Planejamento Calórico Ativo
function atualizarBarraOrcamentoNoPlanejamento() {
  var elKcal = document.getElementById('perfil-meta-kcal');
  var cardPlan = elKcal ? elKcal.closest('.painel-card') : null;
  if (!cardPlan) return;

  var wrap = document.getElementById('barra-orcamento-ajustado-unificada');
  if (!wrap || !cardPlan.contains(wrap)) {
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    wrap = document.createElement('div');
    wrap.id = 'barra-orcamento-ajustado-unificada';
    wrap.className = 'planejamento-orcamento-ajustado-wrap hidden';
    wrap.innerHTML =
      '<div class="planejamento-orcamento-subtopo">' +
        '<div class="planejamento-orcamento-titulo">' +
          '<span>📅 Orçamento Calórico Ajustado</span>' +
          '<span id="orc-ajust-dia-label" style="color:#9ca3af; font-weight:600;">—</span>' +
        '</div>' +
        '<span id="orc-ajust-diff-badge" class="badge-orcamento-modificado">Ajuste Semanal Ativo</span>' +
      '</div>' +
      '<div class="planejamento-orcamento-macros-grid">' +
        '<div class="plan-orc-item"><span>Meta Ajustada</span><div><strong id="orc-ajust-kcal" class="kcal">0 kcal</strong></div></div>' +
        '<div class="plan-orc-item"><span>Proteínas</span><div><strong id="orc-ajust-prot" class="prot">0 g</strong><small id="orc-ajust-prot-kcal">0 kcal</small></div></div>' +
        '<div class="plan-orc-item"><span>Gorduras</span><div><strong id="orc-ajust-gord" class="gord">0 g</strong><small id="orc-ajust-gord-kcal">0 kcal</small></div></div>' +
        '<div class="plan-orc-item"><span>Carboidratos</span><div><strong id="orc-ajust-carb" class="carb">0 g</strong><small id="orc-ajust-carb-kcal">0 kcal</small></div></div>' +
      '</div>';
    cardPlan.appendChild(wrap);
  }

  var base = obterMetasBasePerfil();
  var metasDia = obterMetasPlaneamentoAtivo(dataAtivaDiario);
  var temModificacaoSemana = Array.isArray(estadoOrcamentoSemanal) &&
    estadoOrcamentoSemanal.some((d) => d.fixo || d.concluidoDia || Math.abs(d.kcal - base.kcal) > 5);

  if (!temModificacaoSemana && Math.abs(metasDia.kcal - base.kcal) <= 5) {
    wrap.classList.add('hidden');
    return;
  }

  wrap.classList.remove('hidden');

  var diaNum = String(dataAtivaDiario.getDate()).padStart(2, '0');
  var mesNum = String(dataAtivaDiario.getMonth() + 1).padStart(2, '0');
  var nomeSem = NOMES_DIAS_CURTOS[dataAtivaDiario.getDay()];

  var diffKcal = Math.round(metasDia.kcal - base.kcal);
  var diffTxt = diffKcal === 0
    ? 'Meta Base Mantida Hoje'
    : (diffKcal > 0 ? `+${diffKcal} kcal vs. Meta Base` : `${diffKcal} kcal vs. Meta Base`);

  document.getElementById('orc-ajust-dia-label').textContent = `(${diaNum}/${mesNum} • ${nomeSem})`;
  var badgeEl = document.getElementById('orc-ajust-diff-badge');
  if (badgeEl) {
    badgeEl.textContent = diffTxt;
    badgeEl.classList.toggle('superavit', diffKcal > 0);
  }

  document.getElementById('orc-ajust-kcal').textContent = `${Math.round(metasDia.kcal)} kcal`;
  document.getElementById('orc-ajust-prot').textContent = `${Math.round(metasDia.prot)} g`;
  document.getElementById('orc-ajust-prot-kcal').textContent = `${Math.round(metasDia.prot * 4)} kcal`;
  document.getElementById('orc-ajust-gord').textContent = `${Math.round(metasDia.gord)} g`;
  document.getElementById('orc-ajust-gord-kcal').textContent = `${Math.round(metasDia.gord * 9)} kcal`;
  document.getElementById('orc-ajust-carb').textContent = `${Math.round(metasDia.carb)} g`;
  document.getElementById('orc-ajust-carb-kcal').textContent = `${Math.round(metasDia.carb * 4)} kcal`;
}

// Inicializa Diário e Orçamento Semanal
inicializarEstadoSemanal();
recalcularRedistribuicaoSemanal(false);
carregarDiaNoDiario(obterDataZeroHoras());

if (btnSalvarDieta) {
  btnSalvarDieta.addEventListener('click', () => {
    setTimeout(() => {
      localStorage.removeItem('orcamentos_semanais_ciclos');
      inicializarEstadoSemanal();
      recalcularRedistribuicaoSemanal(true);
      atualizarSaldoRefeicoes();
    }, 60);
  });
}

// =========================================================
// 9. SUB-ABAS DA MINHA DIETA (1. GASTO / 2. DIÁRIO / 3. ORÇAMENTO)
// =========================================================
(function iniciarSubabasMinhaDieta() {
  var subtabAtual = obterMetasBasePerfil().kcal > 0 ? 1 : 0;

  var cards = document.querySelectorAll('#tab-dieta .painel-card');
  cards.forEach(function (card) {
    if (card.querySelector('#lista-refeicoes-body')) card.classList.add('card-diario-dominante');
    else if (card.textContent.indexOf('Planejamento Calórico Ativo') !== -1) card.classList.add('card-planejamento-resumido');
  });

  function aplicarSubtab(indice) {
    subtabAtual = ((indice % 3) + 3) % 3;
    var painelGasto = document.getElementById('dieta-painel-gasto');
    var painelPlan = document.getElementById('dieta-painel-planejamento');
    var btn0 = document.querySelector('.subtab-pill-btn[data-subtab="0"]');
    var btn1 = document.querySelector('.subtab-pill-btn[data-subtab="1"]');
    var btn2 = document.getElementById('btn-step-orcamento-calorico') || document.querySelector('.subtab-pill-btn[data-subtab="2"]');

    [btn0, btn1, btn2].forEach(function (b, i) {
      if (b) b.classList.toggle('ativo', i === subtabAtual);
    });

    if (painelGasto) painelGasto.classList.toggle('hidden', subtabAtual !== 0);
    if (painelPlan) painelPlan.classList.toggle('hidden', subtabAtual === 0);

    var cardOrc = document.getElementById('card-orcamento-semanal');
    var cardPlan = document.getElementById('perfil-meta-kcal')?.closest('.painel-card');
    var cardDiario = document.getElementById('lista-refeicoes-body')?.closest('.painel-card');

    // Só altera visibilidade se os cards estiverem dentro de #tab-dieta
    if (cardDiario && cardDiario.closest('#tab-dieta')) {
      if (subtabAtual === 1) {
        if (cardPlan) cardPlan.classList.remove('subaba-dieta-oculta', 'hidden');
        if (cardDiario) cardDiario.classList.remove('subaba-dieta-oculta', 'hidden');
        if (cardOrc) cardOrc.classList.add('subaba-dieta-oculta');
      } else if (subtabAtual === 2) {
        if (cardPlan) cardPlan.classList.add('subaba-dieta-oculta');
        if (cardDiario) cardDiario.classList.add('subaba-dieta-oculta');
        if (cardOrc) {
          cardOrc.classList.remove('subaba-dieta-oculta', 'hidden');
          renderizarTabelaOrcamentoSemanal();
        }
      }
    }
  }

  document.addEventListener('click', function (e) {
    var btnPill = e.target.closest('.subtab-pill-btn');
    if (btnPill) {
      var idx = btnPill.id === 'btn-step-orcamento-calorico' ? 2 : parseInt(btnPill.dataset.subtab, 10);
      if (!isNaN(idx)) aplicarSubtab(idx);
      return;
    }
    if (e.target.closest('#btn-dieta-subtab-ant')) {
      aplicarSubtab(subtabAtual - 1);
      return;
    }
    if (e.target.closest('#btn-dieta-subtab-prox')) {
      aplicarSubtab(subtabAtual + 1);
    }
  });

  if (btnSalvarDieta) {
    btnSalvarDieta.addEventListener('click', function () {
      setTimeout(function () { aplicarSubtab(1); }, 450);
    });
  }

  aplicarSubtab(subtabAtual);
})();

// =========================================================
// 10. BUSCA LIMPA, MODAL DE ALIMENTO (PORÇÃO DO RÓTULO) & REDE COMUNIDADE
// =========================================================
(function iniciarSistemaCardFlutuanteECriador() {
  var contextoModal = null;
  var modoPorcaoModal = 'gramas';
  var modoCriacaoAtual = 'alimento';
  var ingredientesReceita = [];
  var idxRefeicaoOrigem = 0;

  var dropdownEl = document.createElement('div');
  dropdownEl.id = 'dropdown-busca-alimentos-flutuante';
  dropdownEl.className = 'dropdown-busca-flutuante hidden';
  document.body.appendChild(dropdownEl);

  var inputBuscaAtivo = null;

  function normBusca(txt) {
    if (typeof normalizarTextoTaco === 'function') return normalizarTextoTaco(txt);
    return String(txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function obterAlimentosComunidadeCache() {
    if (window.__nlComunidadeAlimentos && typeof window.__nlComunidadeAlimentos.obterCache === 'function') {
      return window.__nlComunidadeAlimentos.obterCache();
    }
    try {
      var raw = localStorage.getItem('nl_comunidade_alimentos_cache_v1');
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function extrairCatalogoDoSelect(selectEl) {
    var itens = [];
    var chavesVistas = new Set();

    // 1. Alimentos da Rede Colaborativa (mantendo porção e macros exatos do rótulo)
    var listaComunidade = obterAlimentosComunidadeCache();
    listaComunidade.forEach(function (c) {
      if (!c || !c.nome) return;
      var porcao = Math.max(1, Number(c.porcaoGramas) || 100);
      var pPorcao = Number(c.protPorcao ?? c.prot100 ?? 0);
      var gPorcao = Number(c.gordPorcao ?? c.gord100 ?? 0);
      var cPorcao = Number(c.carbPorcao ?? c.carb100 ?? 0);
      var kPorcao = Number(c.kcalPorcao ?? Math.round(pPorcao * 4 + gPorcao * 9 + cPorcao * 4));

      var chaveUnica = normBusca(c.nome) + '|' + porcao + '|' + kPorcao;
      if (chavesVistas.has(chaveUnica)) return;
      chavesVistas.add(chaveUnica);

      itens.push({
        value: c.id || ('com_' + chaveUnica),
        nome: c.nome,
        origem: 'comunidade',
        seloNutri: Boolean(c.seloNutri),
        porcaoGramas: porcao,
        medidaPadrao: c.medidaPadrao || '',
        protPorcao: pPorcao,
        gordPorcao: gPorcao,
        carbPorcao: cPorcao,
        kcalPorcao: kPorcao,
        prot100: Number(c.prot100 ?? ((pPorcao * 100) / porcao).toFixed(4)),
        gord100: Number(c.gord100 ?? ((gPorcao * 100) / porcao).toFixed(4)),
        carb100: Number(c.carb100 ?? ((cPorcao * 100) / porcao).toFixed(4)),
        kcal100: Number(c.kcal100 ?? Math.round((kPorcao * 100) / porcao))
      });
    });

    // 2. Alimentos locais personalizados legados (KEY_CUSTOM_ALIMENTOS)
    try {
      var customLocais = JSON.parse((typeof rawGetItem === 'function' ? rawGetItem(KEY_CUSTOM_ALIMENTOS) : localStorage.getItem(KEY_CUSTOM_ALIMENTOS)) || '[]');
      if (Array.isArray(customLocais)) {
        customLocais.forEach(function (loc) {
          if (!loc || !loc.nome) return;
          var porcao = Math.max(1, Number(loc.porcaoGramas) || 100);
          var pPorcao = Number(loc.protPorcao ?? loc.prot100 ?? 0);
          var gPorcao = Number(loc.gordPorcao ?? loc.gord100 ?? 0);
          var cPorcao = Number(loc.carbPorcao ?? loc.carb100 ?? 0);
          var kPorcao = Number(loc.kcalPorcao ?? Math.round(pPorcao * 4 + gPorcao * 9 + cPorcao * 4));

          var chaveUnica = normBusca(loc.nome) + '|' + porcao + '|' + kPorcao;
          if (chavesVistas.has(chaveUnica)) return;
          chavesVistas.add(chaveUnica);

          itens.push({
            value: loc.id || ('loc_' + chaveUnica),
            nome: loc.nome,
            origem: 'comunidade',
            seloNutri: false,
            porcaoGramas: porcao,
            medidaPadrao: loc.medidaPadrao || '',
            protPorcao: pPorcao,
            gordPorcao: gPorcao,
            carbPorcao: cPorcao,
            kcalPorcao: kPorcao,
            prot100: Number(loc.prot100 ?? ((pPorcao * 100) / porcao).toFixed(4)),
            gord100: Number(loc.gord100 ?? ((gPorcao * 100) / porcao).toFixed(4)),
            carb100: Number(loc.carb100 ?? ((cPorcao * 100) / porcao).toFixed(4)),
            kcal100: Math.round((kPorcao * 100) / porcao)
          });
        });
      }
    } catch (_) {}

    // 3. Tabela TACO oficial do <select>
    if (selectEl) {
      Array.from(selectEl.options).forEach(function (opt) {
        var texto = opt.textContent.trim();
        var match = texto.match(/^(.*?)\s*\((\d+(?:\.\d+)?)g:\s*P\s*([\d.]+)g\s*\|\s*G\s*([\d.]+)g\s*\|\s*C\s*([\d.]+)g\)/i);
        if (match) {
          var nomeTaco = match[1].trim();
          var baseG = parseFloat(match[2]) || 100;
          var fator = 100 / baseG;
          var prot100 = (parseFloat(match[3]) || 0) * fator;
          var gord100 = (parseFloat(match[4]) || 0) * fator;
          var carb100 = (parseFloat(match[5]) || 0) * fator;
          var kcal100 = Math.round(prot100 * 4 + gord100 * 9 + carb100 * 4);

          var chaveTaco = normBusca(nomeTaco) + '|100|' + kcal100;
          if (chavesVistas.has(chaveTaco)) return;
          chavesVistas.add(chaveTaco);

          itens.push({
            value: opt.value,
            nome: nomeTaco,
            origem: 'taco',
            porcaoGramas: 100,
            medidaPadrao: '',
            protPorcao: Number(prot100.toFixed(1)),
            gordPorcao: Number(gord100.toFixed(1)),
            carbPorcao: Number(carb100.toFixed(1)),
            kcalPorcao: kcal100,
            prot100: prot100,
            gord100: gord100,
            carb100: carb100,
            kcal100: kcal100
          });
        }
      });
    }

    return itens;
  }

  function formatarSubtituloItemBusca(item) {
    if (item.origem === 'comunidade') {
      var detalheMedida = item.medidaPadrao ? ' (' + item.medidaPadrao + ')' : '';
      return (
        'Porção ' + Math.round(item.porcaoGramas) + 'g' + detalheMedida + ': ' +
        Math.round(item.kcalPorcao) + ' kcal • ' +
        'P ' + Number(item.protPorcao).toFixed(1) + 'g | ' +
        'G ' + Number(item.gordPorcao).toFixed(1) + 'g | ' +
        'C ' + Number(item.carbPorcao).toFixed(1) + 'g'
      );
    }
    return (
      '100g: ' + item.kcal100 + ' kcal • ' +
      'P ' + item.prot100.toFixed(1) + 'g | ' +
      'G ' + item.gord100.toFixed(1) + 'g | ' +
      'C ' + item.carb100.toFixed(1) + 'g'
    );
  }

  function formatarBadgeOrigemBusca(item) {
    if (item.origem !== 'comunidade') return '';
    if (item.seloNutri) {
      return '<span style="margin-left:6px; padding:1px 6px; border-radius:999px; font-size:0.65rem; font-weight:800; background:rgba(16,185,129,0.18); color:#34d399; border:1px solid rgba(16,185,129,0.4);">✓ Nutri</span>';
    }
    return '<span style="margin-left:6px; padding:1px 6px; border-radius:999px; font-size:0.65rem; font-weight:700; background:rgba(96,165,250,0.16); color:#93c5fd; border:1px solid rgba(96,165,250,0.35);">Comunidade</span>';
  }

  function posicionarDropdownBusca(inputEl) {
    if (!inputEl) return;
    var rect = inputEl.getBoundingClientRect();
    dropdownEl.style.left = rect.left + 'px';
    dropdownEl.style.top = (rect.bottom + 6) + 'px';
    dropdownEl.style.width = Math.max(rect.width, 320) + 'px';
  }

  function fecharDropdownBusca() {
    dropdownEl.classList.add('hidden');
    inputBuscaAtivo = null;
  }

  function abrirDropdownParaInput(inputEl) {
    var gaveta = inputEl.closest('tr');
    var selectEl = gaveta ? gaveta.querySelector('.select-alimento-ref') : null;
    if (!selectEl) return;

    inputBuscaAtivo = inputEl;
    var termo = normBusca(inputEl.value.trim());
    var palavras = termo ? termo.split(/\s+/).filter(Boolean) : [];
    var catalogo = extrairCatalogoDoSelect(selectEl);
    var filtrados = palavras.length
      ? catalogo.filter(function (item) {
          var n = normBusca(item.nome);
          return palavras.every(function (p) { return n.includes(p); });
        })
      : catalogo;

    if (filtrados.length === 0) {
      dropdownEl.innerHTML = '<div class="item-resultado-vazio">Nenhum alimento encontrado. Clique em <strong>+ Novo</strong> para cadastrar na rede!</div>';
    } else {
      dropdownEl.innerHTML = filtrados
        .slice(0, 60)
        .map(function (item) {
          return (
            '<button type="button" class="item-resultado-alimento" data-opt-val="' + String(item.value).replace(/"/g, '&quot;') + '">' +
              '<span class="item-resultado-nome">' + item.nome + formatarBadgeOrigemBusca(item) + '</span>' +
              '<span class="item-resultado-macros">' + formatarSubtituloItemBusca(item) + '</span>' +
            '</button>'
          );
        })
        .join('');
    }
    posicionarDropdownBusca(inputEl);
    dropdownEl.classList.remove('hidden');
  }

  function obterGramasCalculadasModal() {
    if (modoPorcaoModal === 'medida') {
      var qtdEl = document.getElementById('modal-alim-qtd-medida');
      var selEl = document.getElementById('modal-alim-unidade-medida');
      var qtd = Math.max(0, parseFloat(qtdEl ? qtdEl.value : 1) || 0);
      var optSel = selEl && selEl.selectedOptions ? selEl.selectedOptions[0] : null;
      var pesoUnitario = optSel ? (parseFloat(optSel.dataset.gramas) || 1) : 1;
      return qtd * pesoUnitario;
    }
    var inputG = document.getElementById('modal-alim-gramas');
    return Math.max(0, parseFloat(inputG ? inputG.value : 100) || 0);
  }

  function sugerirMedidaCaseiraPorAlimento(nomeAlimento, itemObj) {
    var selEl = document.getElementById('modal-alim-unidade-medida');
    var qtdEl = document.getElementById('modal-alim-qtd-medida');
    if (!selEl) return;

    Array.from(selEl.querySelectorAll('option[data-fruta-pmg="true"], option[data-rotulo-porcao="true"]')).forEach(function (o) {
      o.remove();
    });

    // Se o alimento veio da comunidade com porção/medida própria do rótulo, adiciona no topo
    if (itemObj && itemObj.origem === 'comunidade' && (itemObj.medidaPadrao || itemObj.porcaoGramas !== 100)) {
      var optRotulo = document.createElement('option');
      optRotulo.value = 'porcao_rotulo';
      optRotulo.dataset.rotuloPorcao = 'true';
      optRotulo.dataset.gramas = String(itemObj.porcaoGramas || 100);
      optRotulo.textContent = itemObj.medidaPadrao
        ? 'Porção do Rótulo - ' + itemObj.medidaPadrao + ' (' + itemObj.porcaoGramas + 'g)'
        : 'Porção Cadastrada (' + itemObj.porcaoGramas + 'g)';
      selEl.insertBefore(optRotulo, selEl.firstChild);
      selEl.value = 'porcao_rotulo';
      if (qtdEl) qtdEl.value = 1;
      return;
    }

    var frutaPMG = typeof identificarFrutaPMGGlobal === 'function' ? identificarFrutaPMGGlobal(nomeAlimento) : null;
    if (frutaPMG) {
      var t = frutaPMG.tamanhos;
      var optG = document.createElement('option');
      optG.value = 'fruta_g'; optG.dataset.frutaPmg = 'true'; optG.dataset.gramas = String(t.G);
      optG.textContent = 'Unidade Grande - G (' + t.G + 'g)';

      var optM = document.createElement('option');
      optM.value = 'fruta_m'; optM.dataset.frutaPmg = 'true'; optM.dataset.gramas = String(t.M);
      optM.textContent = 'Unidade Média - M (' + t.M + 'g)';

      var optP = document.createElement('option');
      optP.value = 'fruta_p'; optP.dataset.frutaPmg = 'true'; optP.dataset.gramas = String(t.P);
      optP.textContent = 'Unidade Pequena - P (' + t.P + 'g)';

      selEl.insertBefore(optG, selEl.firstChild);
      selEl.insertBefore(optM, selEl.firstChild);
      selEl.insertBefore(optP, selEl.firstChild);

      selEl.value = 'fruta_m';
      if (qtdEl) qtdEl.value = 1;
      return;
    }

    var n = normBusca(nomeAlimento);
    if (/\b(leite|suco|cafe|agua|iogurte|bebida|cha)\b/.test(n)) {
      selEl.value = 'ml'; if (qtdEl) qtdEl.value = 200;
    } else if (/\b(pao|queijo|presunto|bolo)\b/.test(n)) {
      selEl.value = 'fatia'; if (qtdEl) qtdEl.value = 2;
    } else if (/\bovo\b/.test(n)) {
      selEl.value = 'unidade'; if (qtdEl) qtdEl.value = 2;
    } else if (/\b(whey|creatina)\b/.test(n)) {
      selEl.value = 'scoop'; if (qtdEl) qtdEl.value = 1;
    } else if (/\b(feijao|lentilha|grao)\b/.test(n)) {
      selEl.value = 'concha'; if (qtdEl) qtdEl.value = 1;
    } else {
      selEl.value = 'colher_sopa_cheia'; if (qtdEl) qtdEl.value = 1;
    }
  }

  function atualizarQuadroMacroRefeicao(chave, usado, adicionado, meta) {
    var totalProjetado = usado + adicionado;
    var pctAlimento = meta > 0 ? Math.round((adicionado / meta) * 100) : 0;
    var larguraAtual = meta > 0 ? Math.min(100, (usado / meta) * 100) : 0;
    var larguraNovo = meta > 0 ? Math.min(100 - larguraAtual, (adicionado / meta) * 100) : 0;

    var cardEl = document.getElementById('modal-ref-card-' + chave);
    var pctEl = document.getElementById('modal-ref-' + chave + '-pct');
    var valorEl = document.getElementById('modal-ref-' + chave + '-valor');
    var fillAtualEl = document.getElementById('modal-ref-' + chave + '-fill-atual');
    var fillNovoEl = document.getElementById('modal-ref-' + chave + '-fill-novo');
    var deltaEl = document.getElementById('modal-ref-' + chave + '-delta');

    if (cardEl) cardEl.classList.toggle('excedeu', meta > 0 && totalProjetado > meta + 0.5);
    if (pctEl) pctEl.textContent = '+' + pctAlimento + '%';
    if (valorEl) valorEl.textContent = Number(totalProjetado.toFixed(1)) + ' / ' + Math.round(meta) + 'g';
    if (fillAtualEl) fillAtualEl.style.width = larguraAtual.toFixed(1) + '%';
    if (fillNovoEl) fillNovoEl.style.width = larguraNovo.toFixed(1) + '%';
    if (deltaEl) deltaEl.textContent = 'Alimento: +' + adicionado.toFixed(1) + 'g';
  }

  function atualizarCalculoModalAlimento() {
    if (!contextoModal) return;
    var gramas = obterGramasCalculadasModal();
    var fator = gramas / 100;

    var equivEl = document.getElementById('modal-alim-equiv-texto');
    if (equivEl) equivEl.innerHTML = 'Equivale a <strong>' + Math.round(gramas) + ' g</strong>';

    var item = contextoModal.item;
    var p100 = Number(item.prot100 ?? item.prot ?? 0);
    var g100 = Number(item.gord100 ?? item.gord ?? 0);
    var c100 = Number(item.carb100 ?? item.carb ?? 0);

    var prot = p100 * fator;
    var gord = g100 * fator;
    var carb = c100 * fator;
    var kcal = Math.round(prot * 4 + gord * 9 + carb * 4);
    var densidade = gramas > 0 ? (kcal / gramas).toFixed(2) : '0.00';

    document.getElementById('modal-alim-kcal').textContent = kcal + ' kcal';
    document.getElementById('modal-alim-densidade').textContent = densidade + ' kcal/g';
    document.getElementById('modal-alim-prot').textContent = prot.toFixed(1) + ' g';
    document.getElementById('modal-alim-prot-kcal').textContent = Math.round(prot * 4) + ' kcal';
    document.getElementById('modal-alim-gord').textContent = gord.toFixed(1) + ' g';
    document.getElementById('modal-alim-gord-kcal').textContent = Math.round(gord * 9) + ' kcal';
    document.getElementById('modal-alim-carb').textContent = carb.toFixed(1) + ' g';
    document.getElementById('modal-alim-carb-kcal').textContent = Math.round(carb * 4) + ' kcal';

    if (Array.isArray(estadoRefeicoes) && estadoRefeicoes[contextoModal.idxRefeicao]) {
      var ref = estadoRefeicoes[contextoModal.idxRefeicao];
      var tituloRefEl = document.getElementById('modal-ref-impacto-titulo');
      if (tituloRefEl) tituloRefEl.textContent = 'Ocupação na Meta • ' + (ref.nome || ('Refeição ' + (contextoModal.idxRefeicao + 1)));

      var usadoP = 0, usadoG = 0, usadoC = 0;
      (ref.alimentos || []).forEach(function (a, i) {
        if (contextoModal.idxAlimento !== null && i === contextoModal.idxAlimento) return;
        usadoP += Number(a.prot || 0);
        usadoG += Number(a.gord || 0);
        usadoC += Number(a.carb || 0);
      });

      atualizarQuadroMacroRefeicao('prot', usadoP, prot, Number(ref.prot) || 0);
      atualizarQuadroMacroRefeicao('gord', usadoG, gord, Number(ref.gord) || 0);
      atualizarQuadroMacroRefeicao('carb', usadoC, carb, Number(ref.carb) || 0);
    }
  }

  function alternarModoPorcaoModal(novoModo) {
    modoPorcaoModal = novoModo === 'medida' ? 'medida' : 'gramas';
    document.querySelectorAll('.porcao-modo-btn').forEach(function (btn) {
      btn.classList.toggle('ativo', btn.dataset.porcaoModo === modoPorcaoModal);
    });
    document.getElementById('painel-porcao-gramas')?.classList.toggle('hidden', modoPorcaoModal !== 'gramas');
    document.getElementById('painel-porcao-medida')?.classList.toggle('hidden', modoPorcaoModal !== 'medida');
    atualizarCalculoModalAlimento();
  }

  function abrirModalAlimento(gavetaTr, item, idxAlimentoEdicao, gramasIniciais) {
    var modal = document.getElementById('modal-alimento-nutricao');
    if (!modal || !gavetaTr || !item) return;

    var trPrincipal = gavetaTr.previousElementSibling;
    var idxRefeicao = trPrincipal && trPrincipal.dataset.idx !== undefined ? parseInt(trPrincipal.dataset.idx, 10) : 0;
    var nomeRef = estadoRefeicoes[idxRefeicao]?.nome || ('Refeição ' + (idxRefeicao + 1));
    var emEdicao = typeof idxAlimentoEdicao === 'number' && !isNaN(idxAlimentoEdicao);

    contextoModal = {
      gavetaTr: gavetaTr,
      idxRefeicao: idxRefeicao,
      item: item,
      idxAlimento: emEdicao ? idxAlimentoEdicao : null
    };

    window.__nlPonteModalAlimento = {
      atualizarItem: function (novoItem) {
        if (contextoModal && novoItem) {
          var p100 = parseFloat(novoItem.prot100 ?? novoItem.prot ?? novoItem.proteinas ?? 0) || 0;
          var g100 = parseFloat(novoItem.gord100 ?? novoItem.gord ?? novoItem.gorduras ?? 0) || 0;
          var c100 = parseFloat(novoItem.carb100 ?? novoItem.carb ?? novoItem.carboidratos ?? 0) || 0;
          var k100 = parseFloat(novoItem.kcal100 ?? novoItem.kcal ?? novoItem.energia ?? (p100 * 4 + g100 * 9 + c100 * 4)) || 0;
          contextoModal.item = Object.assign({}, novoItem, {
            prot100: p100,
            gord100: g100,
            carb100: c100,
            kcal100: k100
          });
          var inpGramas = document.getElementById('modal-alim-gramas');
          if (inpGramas && novoItem.porcaoGramas) {
            inpGramas.value = novoItem.porcaoGramas;
          }
        }
        if (novoItem && novoItem.nome) {
          sugerirMedidaCaseiraPorAlimento(novoItem.nome, novoItem);
        }
        atualizarCalculoModalAlimento();
      }
    };

    document.getElementById('modal-alim-refeicao-badge').textContent = emEdicao ? (nomeRef + ' • Editando') : nomeRef;
    document.getElementById('modal-alim-titulo').textContent = item.nome;
    var inputInline = document.getElementById('modal-alim-busca-inline');
    if (inputInline) inputInline.value = item.nome;

    var gramasPadraoItem = gramasIniciais || item.porcaoGramas || 100;
    document.getElementById('modal-alim-gramas').value = gramasPadraoItem;
    document.getElementById('btn-confirmar-modal-alimento').innerHTML = emEdicao ? '&#10003; Salvar Alteração' : '&#10003; Adicionar ao Diário';
    document.getElementById('btn-adicionar-instantaneo-modal')?.classList.toggle('hidden', emEdicao);
    document.getElementById('modal-alim-feedback-inst')?.classList.add('hidden');

    sugerirMedidaCaseiraPorAlimento(item.nome, item);
    alternarModoPorcaoModal('gramas');
    modal.classList.remove('hidden');
  }

  // Autocompletar dentro do modal de Adição Rápida (TACO + Rede Comunidade)
  (function ativarBuscaInternaModalAlimento() {
    if (window.__nlBuscaInternaModalAtiva) return;
    window.__nlBuscaInternaModalAtiva = true;

    function obterListaCompletaModal() {
      var gaveta = contextoModal ? contextoModal.gavetaTr : null;
      var selectEl = (gaveta && gaveta.querySelector('.select-alimento-ref')) || document.querySelector('.select-alimento-ref');
      return extrairCatalogoDoSelect(selectEl);
    }

    function garantirEstilosDropdownModal() {
      if (document.getElementById('style-nl-modal-busca-dropdown')) return;
      var st = document.createElement('style');
      st.id = 'style-nl-modal-busca-dropdown';
      st.textContent = `
        .nl-modal-busca-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          left: 0;
          right: 0;
          max-height: 230px;
          overflow-y: auto;
          background: #12161d;
          border: 1px solid rgba(0, 196, 98, 0.45);
          border-radius: 11px;
          box-shadow: 0 16px 36px rgba(0, 0, 0, 0.78);
          z-index: 10050;
          padding: 4px;
        }
        .nl-modal-busca-dropdown.hidden { display: none; }
        .nl-modal-busca-opcao {
          width: 100%;
          text-align: left;
          background: transparent;
          border: none;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 8px;
          padding: 9px 12px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 2px;
          transition: background 0.14s ease;
        }
        .nl-modal-busca-opcao:last-child { border-bottom: none; }
        .nl-modal-busca-opcao:hover { background: rgba(0, 196, 98, 0.16); }
        .nl-modal-busca-opcao strong { color: #f3f4f6; font-size: 0.86rem; font-weight: 700; }
        .nl-modal-busca-opcao small { color: #9ca3af; font-size: 0.74rem; }
      `;
      document.head.appendChild(st);
    }

    function obterOuCriarDropdown(inputInline) {
      garantirEstilosDropdownModal();
      var wrapper = inputInline.parentElement;
      if (!wrapper) return null;
      if (window.getComputedStyle(wrapper).position === 'static') {
        wrapper.style.position = 'relative';
      }
      var dd = wrapper.querySelector('#nl-modal-alim-sugestoes');
      if (!dd) {
        dd = document.createElement('div');
        dd.id = 'nl-modal-alim-sugestoes';
        dd.className = 'nl-modal-busca-dropdown hidden';
        wrapper.appendChild(dd);
      }
      return dd;
    }

    function selecionarNovoAlimentoNoModal(novoItem, inputInline, dropdown) {
      if (!novoItem) return;
      var tituloEl = document.getElementById('modal-alim-titulo');
      if (tituloEl) tituloEl.textContent = novoItem.nome;
      inputInline.value = novoItem.nome;
      if (dropdown) dropdown.classList.add('hidden');

      if (window.__nlPonteModalAlimento && typeof window.__nlPonteModalAlimento.atualizarItem === 'function') {
        window.__nlPonteModalAlimento.atualizarItem(novoItem);
      }
    }

    function filtrarESugerirNoModal(inputInline) {
      var dropdown = obterOuCriarDropdown(inputInline);
      if (!dropdown) return;

      var termo = normBusca(inputInline.value);
      if (termo.length < 2) {
        dropdown.classList.add('hidden');
        dropdown.innerHTML = '';
        return;
      }

      var palavras = termo.split(/\s+/).filter(Boolean);
      var base = obterListaCompletaModal();

      var resultados = base
        .filter(function (it) {
          if (!it || !it.nome) return false;
          var nomeNorm = normBusca(it.nome);
          return palavras.every(function (p) { return nomeNorm.includes(p); });
        })
        .sort(function (a, b) {
          var na = normBusca(a.nome);
          var nb = normBusca(b.nome);
          var iniA = na.startsWith(termo) ? 0 : 1;
          var iniB = nb.startsWith(termo) ? 0 : 1;
          return iniA - iniB || na.length - nb.length;
        })
        .slice(0, 22);

      if (resultados.length === 0) {
        dropdown.innerHTML = '<div style="padding:10px 12px; color:#9ca3af; font-size:0.82rem;">Nenhum alimento encontrado para "' + inputInline.value + '".</div>';
        dropdown.classList.remove('hidden');
        return;
      }

      dropdown.innerHTML = '';
      resultados.forEach(function (it) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nl-modal-busca-opcao';
        btn.innerHTML =
          '<strong>' + it.nome + formatarBadgeOrigemBusca(it) + '</strong>' +
          '<small>' + formatarSubtituloItemBusca(it) + '</small>';
        btn.addEventListener('mousedown', function (e) {
          e.preventDefault();
          selecionarNovoAlimentoNoModal(it, inputInline, dropdown);
        });
        dropdown.appendChild(btn);
      });

      dropdown.classList.remove('hidden');
    }

    document.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'modal-alim-busca-inline') {
        filtrarESugerirNoModal(e.target);
      }
    });

    document.addEventListener('click', function (e) {
      var inputInline = document.getElementById('modal-alim-busca-inline');
      if (!inputInline) return;

      var btnLimpar = e.target.closest('button');
      if (btnLimpar && inputInline.parentElement && inputInline.parentElement.contains(btnLimpar) && !btnLimpar.classList.contains('nl-modal-busca-opcao')) {
        inputInline.value = '';
        inputInline.focus();
        var dd = document.getElementById('nl-modal-alim-sugestoes');
        if (dd) dd.classList.add('hidden');
        return;
      }

      if (!e.target.closest('#modal-alim-busca-inline') && !e.target.closest('#nl-modal-alim-sugestoes')) {
        document.getElementById('nl-modal-alim-sugestoes')?.classList.add('hidden');
      }
    });
  })();

  function fecharModalAlimento() {
    document.getElementById('modal-alimento-nutricao')?.classList.add('hidden');
    document.getElementById('dropdown-modal-busca-inline')?.classList.add('hidden');
    contextoModal = null;
  }

  function gravarAlimentoDoModalNoDiario(fecharAoFinal) {
    if (!contextoModal) return;
    var idxRef = contextoModal.idxRefeicao;
    var item = contextoModal.item;
    var gramas = Math.max(1, Math.round(obterGramasCalculadasModal() || 100));
    var fator = gramas / 100;

    var p100 = Number(item.prot100 ?? item.prot ?? 0);
    var g100 = Number(item.gord100 ?? item.gord ?? 0);
    var c100 = Number(item.carb100 ?? item.carb ?? 0);

    var p = Number((p100 * fator).toFixed(1));
    var g = Number((g100 * fator).toFixed(1));
    var c = Number((c100 * fator).toFixed(1));
    var k = Math.round(p * 4 + g * 9 + c * 4);

    // Se o usuário manteve a porção exata do rótulo e informou uma medida caseira no cadastro, usa ela
    var med = '';
    if (item.origem === 'comunidade' && item.medidaPadrao && Math.round(Number(item.porcaoGramas)) === gramas) {
      med = item.medidaPadrao + ' (' + gramas + 'g)';
    } else if (typeof formatarMedidaCaseiraGlobal === 'function') {
      med = formatarMedidaCaseiraGlobal(item.nome, gramas);
    } else {
      med = gramas + 'g';
    }

    if (contextoModal.idxAlimento !== null && estadoRefeicoes[idxRef]?.alimentos?.[contextoModal.idxAlimento]) {
      Object.assign(estadoRefeicoes[idxRef].alimentos[contextoModal.idxAlimento], {
        nome: item.nome,
        gramas: gramas,
        medidaCaseira: med,
        prot: p,
        gord: g,
        carb: c,
        kcal: k
      });
    } else if (estadoRefeicoes[idxRef]) {
      estadoRefeicoes[idxRef].alimentos.push({
        nome: item.nome,
        gramas: gramas,
        medidaCaseira: med,
        prot: p,
        gord: g,
        carb: c,
        kcal: k
      });
    }

    estadoRefeicoes[idxRef].aberta = true;
    atualizarSaldoRefeicoes();
    salvarDiaAtualNoDiario();

    if (fecharAoFinal) {
      fecharModalAlimento();
    } else {
      atualizarCalculoModalAlimento();
      var pill = document.getElementById('modal-alim-feedback-inst');
      if (pill) {
        pill.innerHTML = '&#10003; +' + gramas + 'g de ' + item.nome + ' adicionado!';
        pill.classList.remove('hidden');
      }
    }
  }

  // Eventos de busca e modal de alimentos
  document.addEventListener('focusin', function (e) {
    if (e.target.classList.contains('input-busca-alimento-clean')) {
      abrirDropdownParaInput(e.target);
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.classList.contains('input-busca-alimento-clean')) {
      abrirDropdownParaInput(e.target);
    } else if (e.target.id === 'modal-alim-gramas' || e.target.id === 'modal-alim-qtd-medida') {
      atualizarCalculoModalAlimento();
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target.id === 'modal-alim-unidade-medida') {
      atualizarCalculoModalAlimento();
    }
  });

  dropdownEl.addEventListener('mousedown', function (e) {
    var itemBtn = e.target.closest('.item-resultado-alimento');
    if (!itemBtn || !inputBuscaAtivo) return;
    e.preventDefault();

    var optVal = itemBtn.dataset.optVal;
    var gavetaTr = inputBuscaAtivo.closest('tr');
    var selectEl = gavetaTr ? gavetaTr.querySelector('.select-alimento-ref') : null;
    var catalogo = extrairCatalogoDoSelect(selectEl);
    var escolhido = catalogo.find(function (c) { return String(c.value) === String(optVal); });

    inputBuscaAtivo.value = '';
    fecharDropdownBusca();
    if (escolhido) {
      abrirModalAlimento(gavetaTr, escolhido, null, escolhido.porcaoGramas || 100);
    }
  });

  // Garante o campo opcional de "Medida Caseira do Rótulo" no modal + Novo
  function prepararCamposRedeNoModalCriar() {
    var inpPorcao = document.getElementById('criar-alim-porcao');
    if (!inpPorcao) return;

    var wrapPorcao = inpPorcao.closest('div');
    if (wrapPorcao && !document.getElementById('criar-alim-medida-padrao')) {
      var divMedida = document.createElement('div');
      divMedida.style.marginTop = '8px';
      divMedida.innerHTML =
        '<label for="criar-alim-medida-padrao" style="display:block; font-size:0.78rem; color:#9ca3af; margin-bottom:4px;">Medida Caseira da Porção (opcional)</label>' +
        '<input type="text" id="criar-alim-medida-padrao" placeholder="Ex: 2 fatias, 1 unidade, 1 scoop" style="width:100%; box-sizing:border-box;">' +
        '<small style="display:block; margin-top:5px; color:#34d399; font-size:0.74rem;">🌐 Este alimento será compartilhado com todos os usuários na porção cadastrada acima.</small>';
      wrapPorcao.insertAdjacentElement('afterend', divMedida);
    }
  }

  // Modal de Criação de Alimentos e Receitas (+ Novo)
  function abrirModalCriar(gavetaTr) {
    var modal = document.getElementById('modal-criar-alimento-receita');
    if (!modal) return;
    prepararCamposRedeNoModalCriar();

    var trMain = gavetaTr ? gavetaTr.previousElementSibling : null;
    idxRefeicaoOrigem = trMain && trMain.dataset.idx !== undefined ? parseInt(trMain.dataset.idx, 10) : 0;
    ingredientesReceita = [];

    document.getElementById('criar-alim-nome').value = '';
    document.getElementById('criar-alim-porcao').value = 100;
    var inpMedida = document.getElementById('criar-alim-medida-padrao');
    if (inpMedida) inpMedida.value = '';
    document.getElementById('criar-alim-prot').value = 0;
    document.getElementById('criar-alim-gord').value = 0;
    document.getElementById('criar-alim-carb').value = 0;
    if (document.getElementById('criar-rec-nome')) document.getElementById('criar-rec-nome').value = '';
    if (document.getElementById('criar-rec-peso-pronto')) document.getElementById('criar-rec-peso-pronto').value = '';

    var selectRec = document.getElementById('criar-rec-select-ingrediente');
    var primeiroSelectRef = document.querySelector('#lista-refeicoes-body .select-alimento-ref');
    if (selectRec && primeiroSelectRef) {
      selectRec.innerHTML = primeiroSelectRef.innerHTML;
    }

    modal.classList.remove('hidden');
  }

  document.addEventListener('click', async function (e) {
    if (!e.target.closest('.diario-busca-wrap') && !e.target.closest('#dropdown-busca-alimentos-flutuante')) {
      fecharDropdownBusca();
    }

    var linhaEditavel = e.target.closest('#lista-refeicoes-body tr.linha-drawer-alimentos .item-alimento-editavel');
    if (linhaEditavel && !e.target.closest('button')) {
      var gavetaTr = linhaEditavel.closest('tr.linha-drawer-alimentos');
      var idxRef = parseInt(gavetaTr.dataset.idx, 10);
      var idxAlim = parseInt(linhaEditavel.dataset.alimentoIdx, 10);
      var alimSalvo = estadoRefeicoes[idxRef]?.alimentos?.[idxAlim];
      if (alimSalvo) {
        var gAtuais = Math.max(1, Math.round(Number(alimSalvo.gramas || 100)));
        var itemEd = {
          value: alimSalvo.nome,
          nome: alimSalvo.nome,
          porcaoGramas: gAtuais,
          prot100: (Number(alimSalvo.prot || 0) / gAtuais) * 100,
          gord100: (Number(alimSalvo.gord || 0) / gAtuais) * 100,
          carb100: (Number(alimSalvo.carb || 0) / gAtuais) * 100,
          kcal100: (Number(alimSalvo.kcal || 0) / gAtuais) * 100
        };
        abrirModalAlimento(gavetaTr, itemEd, idxAlim, gAtuais);
      }
      return;
    }

    if (e.target.closest('#btn-fechar-modal-alimento') || e.target.closest('#btn-cancelar-modal-alimento') || e.target.id === 'modal-alimento-nutricao') {
      fecharModalAlimento();
      return;
    }

    var btnPorcao = e.target.closest('.porcao-modo-btn');
    if (btnPorcao) {
      alternarModoPorcaoModal(btnPorcao.dataset.porcaoModo);
      return;
    }

    var btnStepPorcao = e.target.closest('.btn-porcao-step');
    if (btnStepPorcao) {
      var inpG = document.getElementById('modal-alim-gramas');
      var step = parseInt(btnStepPorcao.dataset.step || btnStepPorcao.textContent, 10) || 0;
      if (inpG) {
        inpG.value = Math.max(1, (parseInt(inpG.value, 10) || 100) + step);
        atualizarCalculoModalAlimento();
      }
      return;
    }

    var btnPresetG = e.target.closest('.btn-preset-gramas');
    if (btnPresetG) {
      var inpG2 = document.getElementById('modal-alim-gramas');
      if (inpG2) {
        inpG2.value = parseInt(btnPresetG.dataset.gramas || btnPresetG.textContent, 10) || 100;
        atualizarCalculoModalAlimento();
      }
      return;
    }

    if (e.target.closest('#btn-adicionar-instantaneo-modal')) {
      gravarAlimentoDoModalNoDiario(false);
      return;
    }

    if (e.target.closest('#btn-confirmar-modal-alimento')) {
      gravarAlimentoDoModalNoDiario(true);
      return;
    }

    var btnAbrirCriar = e.target.closest('.btn-criar-alimento-drawer');
    if (btnAbrirCriar) {
      abrirModalCriar(btnAbrirCriar.closest('tr.linha-drawer-alimentos'));
      return;
    }

    if (e.target.closest('#btn-fechar-modal-criar') || e.target.closest('#btn-cancelar-modal-criar') || e.target.id === 'modal-criar-alimento-receita') {
      document.getElementById('modal-criar-alimento-receita')?.classList.add('hidden');
      return;
    }

    var btnModoCriar = e.target.closest('.criar-modo-btn');
    if (btnModoCriar) {
      modoCriacaoAtual = btnModoCriar.dataset.modo;
      document.querySelectorAll('.criar-modo-btn').forEach(function (b) { b.classList.toggle('ativo', b.dataset.modo === modoCriacaoAtual); });
      document.getElementById('painel-criar-alimento')?.classList.toggle('hidden', modoCriacaoAtual !== 'alimento');
      document.getElementById('painel-criar-receita')?.classList.toggle('hidden', modoCriacaoAtual !== 'receita');
      return;
    }

    if (e.target.closest('#btn-salvar-alimento-receita')) {
      var nome = (document.getElementById('criar-alim-nome')?.value || '').trim();
      var porcao = Math.max(1, parseFloat(String(document.getElementById('criar-alim-porcao')?.value || '100').replace(',', '.')) || 100);
      var medidaPadrao = (document.getElementById('criar-alim-medida-padrao')?.value || '').trim();
      var prot = Math.max(0, parseFloat(String(document.getElementById('criar-alim-prot')?.value || '0').replace(',', '.')) || 0);
      var gord = Math.max(0, parseFloat(String(document.getElementById('criar-alim-gord')?.value || '0').replace(',', '.')) || 0);
      var carb = Math.max(0, parseFloat(String(document.getElementById('criar-alim-carb')?.value || '0').replace(',', '.')) || 0);

      if (!nome) {
        alert('Digite o nome do alimento.');
        return;
      }

      if (prot + gord + carb > porcao * 1.05) {
        alert('A soma de proteínas, gorduras e carboidratos (' + (prot + gord + carb).toFixed(1) + 'g) não pode ultrapassar o peso da porção (' + porcao + 'g).');
        return;
      }

      var fator = 100 / porcao;
      var novoItem = {
        id: 'custom_' + Date.now(),
        nome: nome,
        porcaoGramas: porcao,
        medidaPadrao: medidaPadrao,
        protPorcao: Number(prot.toFixed(2)),
        gordPorcao: Number(gord.toFixed(2)),
        carbPorcao: Number(carb.toFixed(2)),
        kcalPorcao: Math.round(prot * 4 + gord * 9 + carb * 4),
        prot100: Number((prot * fator).toFixed(4)),
        gord100: Number((gord * fator).toFixed(4)),
        carb100: Number((carb * fator).toFixed(4))
      };

      var lista = JSON.parse(rawGetItem(KEY_CUSTOM_ALIMENTOS) || '[]');
      lista.unshift(novoItem);
      rawSetItem(KEY_CUSTOM_ALIMENTOS, JSON.stringify(lista));

      // Publica na rede global para todos os usuários do site e do futuro app
      if (window.__nlComunidadeAlimentos && typeof window.__nlComunidadeAlimentos.publicar === 'function') {
        await window.__nlComunidadeAlimentos.publicar(novoItem);
      }

      document.getElementById('modal-criar-alimento-receita')?.classList.add('hidden');
      renderizarLinhasRefeicoes(estadoRefeicoes);
    }
  });

  window.addEventListener('comunidadeAlimentosAtualizada', function () {
    if (inputBuscaAtivo) {
      abrirDropdownParaInput(inputBuscaAtivo);
    }
  });
})();

// =========================================================
// 11. HIDRATAÇÃO (MÍNIMO 35 ML/KG) E SUPLEMENTAÇÃO UNIFICADA
// =========================================================
(function iniciarHidratacaoESuplementosUnificado() {
  var KEY_META_AGUA = 'nutricao_meta_agua_ml';
  var KEY_META_CUSTOM_FLAG = 'nutricao_meta_agua_custom_flag';
  var KEY_LOGS_AGUA = 'nutricao_agua_diario_logs';
  var KEY_LISTA_SUP = 'nutricao_suplementos_lista';
  var KEY_LOGS_SUP = 'nutricao_suplementos_logs';

  function obterCardDiarioGlobal() {
    return listaRefeicoesBody ? listaRefeicoesBody.closest('.painel-card') : null;
  }

  function obterPesoAtivoParaAgua() {
    const ctx = obterContextoAtivoGlobal();
    if (ctx.startsWith('pac_')) {
      const kpiPeso = document.getElementById('kpi-pac-peso')?.textContent || '';
      const m = kpiPeso.match(/(\d+(?:[.,]\d+)?)/);
      if (m) return parseFloat(m[1].replace(',', '.'));
      return 75;
    }
    const inpPeso = document.getElementById('peso-macro');
    if (inpPeso && parseFloat(inpPeso.value) >= 25) return parseFloat(inpPeso.value);
    const cache = parseFloat(rawGetItem('nutricao_peso_pessoal_cache_kg') || '72');
    return cache >= 25 ? cache : 72;
  }

  function garantirBlocoAguaESuplementos() {
    var cardDiario = obterCardDiarioGlobal();
    if (!cardDiario) return null;

    var container = document.getElementById('diario-hidratacao-suplementos-box');
    if (!container) {
      container = document.createElement('div');
      container.id = 'diario-hidratacao-suplementos-box';
      container.className = 'diario-hidratacao-suplementos-grid';
      container.innerHTML =
        '<div class="diario-extra-card agua">' +
          '<div class="diario-extra-topo">' +
            '<span class="diario-extra-titulo">💧 Meta de Água Diária</span>' +
            '<label class="agua-meta-input-wrap">Meta: <input type="number" id="input-meta-agua-diaria" min="500" max="10000" step="100" value="2520"> ml</label>' +
          '</div>' +
          '<div id="agua-minimo-peso-bar" class="agua-minimo-peso-bar"></div>' +
          '<div class="agua-status-linha">' +
            '<span id="agua-consumo-texto" class="agua-consumo-valor">0 <small>/ 2520 ml</small></span>' +
            '<span id="agua-pct-badge" class="agua-pct-badge">0%</span>' +
          '</div>' +
          '<div class="agua-barra-trilha"><div id="agua-barra-progresso" class="agua-barra-progresso"></div></div>' +
          '<div class="agua-botoes-rapidos">' +
            '<button type="button" class="btn-agua-rapido" data-agua-delta="200">+ 200 ml</button>' +
            '<button type="button" class="btn-agua-rapido" data-agua-delta="300">+ 300 ml</button>' +
            '<button type="button" class="btn-agua-rapido" data-agua-delta="500">+ 500 ml</button>' +
            '<button type="button" class="btn-agua-rapido subtrair" data-agua-delta="-200">-200</button>' +
          '</div>' +
        '</div>' +
        '<div class="diario-extra-card suplementos">' +
          '<div class="diario-extra-topo">' +
            '<span class="diario-extra-titulo">💊 Suplementação Diária</span>' +
            '<span id="suplementos-resumo-badge" class="suplementos-resumo-badge">0/1 tomados</span>' +
          '</div>' +
          '<div id="suplementos-lista-itens" class="suplementos-lista-itens"></div>' +
          '<div class="suplementos-adicionar-row">' +
            '<input type="text" id="input-novo-suplemento" placeholder="Adicionar suplemento (ex: Ômega 3, Whey)">' +
            '<button type="button" id="btn-add-suplemento" class="btn-add-suplemento">+ Incluir</button>' +
          '</div>' +
        '</div>';
      cardDiario.appendChild(container);
    } else if (!cardDiario.contains(container)) {
      cardDiario.appendChild(container);
    }
    return container;
  }

  function renderizarAguaESuplementos(forcarMinimo = false) {
    if (!garantirBlocoAguaESuplementos()) return;

    const dataISO = formatarChaveData(dataAtivaDiario);
    const peso = Number(obterPesoAtivoParaAgua().toFixed(1));
    const minimoMl = Math.round(peso * 35);
    const modoPac = obterContextoAtivoGlobal().startsWith('pac_');

    let metaSalva = parseInt(localStorage.getItem(KEY_META_AGUA) || '0', 10);
    const foiCustom = localStorage.getItem(KEY_META_CUSTOM_FLAG) === 'true';

    if (forcarMinimo || !metaSalva || !foiCustom || metaSalva < minimoMl) {
      metaSalva = minimoMl;
      localStorage.setItem(KEY_META_AGUA, String(metaSalva));
      if (forcarMinimo) localStorage.setItem(KEY_META_CUSTOM_FLAG, 'false');
    }

    const barMin = document.getElementById('agua-minimo-peso-bar');
    if (barMin) {
      barMin.innerHTML =
        `<span>💧 ${modoPac ? 'Mínimo do paciente' : 'Mínimo diário'} (<strong>35 ml/kg</strong> • ${peso} kg): <strong>${minimoMl} ml/dia</strong></span>` +
        (metaSalva > minimoMl
          ? `<button type="button" id="btn-agua-reset-35ml" class="btn-agua-aplicar-minimo">Usar ${minimoMl} ml</button>`
          : `<span style="color:#34d399; font-weight:700; font-size:0.72rem;">35 ml/kg ativo ✓</span>`);
    }

    const inpMeta = document.getElementById('input-meta-agua-diaria');
    if (inpMeta && document.activeElement !== inpMeta) {
      inpMeta.min = minimoMl;
      inpMeta.value = metaSalva;
    }

    const logsAgua = JSON.parse(localStorage.getItem(KEY_LOGS_AGUA) || '{}');
    const consumidoMl = Math.max(0, Number(logsAgua[dataISO]) || 0);
    const pct = metaSalva > 0 ? Math.round((consumidoMl / metaSalva) * 100) : 0;
    const atingida = consumidoMl >= metaSalva && metaSalva > 0;

    const consumoEl = document.getElementById('agua-consumo-texto');
    if (consumoEl) {
      consumoEl.classList.toggle('atingida', atingida);
      consumoEl.innerHTML = `${consumidoMl} <small>/ ${metaSalva} ml</small>`;
    }
    const pctEl = document.getElementById('agua-pct-badge');
    if (pctEl) {
      pctEl.classList.toggle('atingida', atingida);
      pctEl.textContent = atingida ? `${pct}% ✓` : `${pct}%`;
    }
    const barraEl = document.getElementById('agua-barra-progresso');
    if (barraEl) {
      barraEl.classList.toggle('atingida', atingida);
      barraEl.style.width = `${Math.min(100, pct)}%`;
    }

    let listaSup = JSON.parse(localStorage.getItem(KEY_LISTA_SUP) || 'null');
    if (!Array.isArray(listaSup) || listaSup.length === 0) {
      listaSup = [{ id: 'sup_creatina', nome: 'Creatina (5g)' }];
      localStorage.setItem(KEY_LISTA_SUP, JSON.stringify(listaSup));
    }
    const logsSup = JSON.parse(localStorage.getItem(KEY_LOGS_SUP) || '{}');
    const checksDia = logsSup[dataISO] || {};

    const listaEl = document.getElementById('suplementos-lista-itens');
    if (listaEl) {
      listaEl.innerHTML = listaSup.map((sup) => {
        const marcado = !!checksDia[sup.id];
        return `
          <div class="suplemento-item-row${marcado ? ' tomado' : ''}">
            <label class="suplemento-check-label">
              <input type="checkbox" class="chk-suplemento-dia" data-sup-id="${sup.id}"${marcado ? ' checked' : ''}>
              <span>${sup.nome}${marcado ? ' ✓' : ''}</span>
            </label>
            <button type="button" class="btn-remover-suplemento" data-rem-sup-id="${sup.id}">&#10005;</button>
          </div>
        `;
      }).join('');
    }

    const tomadosCount = listaSup.filter((s) => !!checksDia[s.id]).length;
    const badgeSup = document.getElementById('suplementos-resumo-badge');
    if (badgeSup) {
      const todos = listaSup.length > 0 && tomadosCount === listaSup.length;
      badgeSup.classList.toggle('concluido', todos);
      badgeSup.textContent = `${tomadosCount}/${listaSup.length}${todos ? ' tomados ✓' : ' tomados'}`;
    }
  }

  document.addEventListener('click', function (e) {
    const btnAgua = e.target.closest('.btn-agua-rapido');
    if (btnAgua) {
      const delta = parseInt(btnAgua.dataset.aguaDelta || '0', 10);
      const dataISO = formatarChaveData(dataAtivaDiario);
      const logsAgua = JSON.parse(localStorage.getItem(KEY_LOGS_AGUA) || '{}');
      logsAgua[dataISO] = Math.max(0, (Number(logsAgua[dataISO]) || 0) + delta);
      localStorage.setItem(KEY_LOGS_AGUA, JSON.stringify(logsAgua));
      renderizarAguaESuplementos(false);
      return;
    }

    if (e.target.closest('#btn-agua-reset-35ml')) {
      renderizarAguaESuplementos(true);
      return;
    }

    if (e.target.closest('#btn-add-suplemento')) {
      const inp = document.getElementById('input-novo-suplemento');
      const nome = inp ? inp.value.trim() : '';
      if (!nome) return;
      const lista = JSON.parse(localStorage.getItem(KEY_LISTA_SUP) || '[]');
      lista.push({ id: 'sup_' + Date.now(), nome });
      localStorage.setItem(KEY_LISTA_SUP, JSON.stringify(lista));
      inp.value = '';
      renderizarAguaESuplementos(false);
      return;
    }

    const btnRemSup = e.target.closest('[data-rem-sup-id]');
    if (btnRemSup) {
      const idRem = btnRemSup.dataset.remSupId;
      const lista = JSON.parse(localStorage.getItem(KEY_LISTA_SUP) || '[]').filter((s) => s.id !== idRem);
      localStorage.setItem(KEY_LISTA_SUP, JSON.stringify(lista));
      renderizarAguaESuplementos(false);
      return;
    }

    setTimeout(() => renderizarAguaESuplementos(false), 30);
  });

  document.addEventListener('change', function (e) {
    if (e.target.classList.contains('chk-suplemento-dia')) {
      const supId = e.target.dataset.supId;
      const dataISO = formatarChaveData(dataAtivaDiario);
      const logsSup = JSON.parse(localStorage.getItem(KEY_LOGS_SUP) || '{}');
      if (!logsSup[dataISO]) logsSup[dataISO] = {};
      logsSup[dataISO][supId] = e.target.checked;
      localStorage.setItem(KEY_LOGS_SUP, JSON.stringify(logsSup));
      renderizarAguaESuplementos(false);
      return;
    }

    if (e.target.id === 'input-meta-agua-diaria') {
      const minimo = Math.round(obterPesoAtivoParaAgua() * 35);
      const novaMeta = Math.max(minimo, Math.min(12000, parseInt(e.target.value, 10) || minimo));
      localStorage.setItem(KEY_META_AGUA, String(novaMeta));
      localStorage.setItem(KEY_META_CUSTOM_FLAG, novaMeta > minimo ? 'true' : 'false');
      renderizarAguaESuplementos(false);
    }
  });

  renderizarAguaESuplementos(false);
})();

// =========================================================
// 12. ÁREA DO NUTRICIONISTA (PRO), ANAMNESE, GERADOR E PDF A4
// (INTEGRADA NATIVAMENTE ÀS SEÇÕES 1 A 11 SEM CONFLITOS)
// =========================================================
(function iniciarAreaDoNutricionistaCompleta() {
  var KEY_ASSINATURA_NUTRI = 'nutricao_area_nutri_pro_ativa';
  var pacienteAtivoId = null;
  var ancorasOriginaisDiario = null;
  var contadorRotacaoDieta = 0;
  var estadoAbertoAnamnesePorPac = {};
  var graficoEvolucaoPacInstance = null;

  var estadoCalcNutri = {
    formulaTmbId: 'mifflin',
    metodoGetId: 'naf',
    simularBloqueado: false,
    ultimosMacrosCalculados: { kcal: 2450, prot: 185, gord: 65, carb: 281 }
  };

  // 1. Espelha regras CSS de #tab-dieta para #tab-nutricionista uma única vez
  function clonarRegrasCssTabDieta() {
    if (document.getElementById('style-espelho-diario-nutri')) return;
    var regrasExtras = [];
    Array.from(document.styleSheets).forEach(function (sheet) {
      var rules;
      try { rules = sheet.cssRules || sheet.rules; } catch (e) { return; }
      if (!rules) return;
      Array.from(rules).forEach(function (rule) {
        if (!rule.selectorText || !rule.cssText) return;
        if (rule.selectorText.includes('#barra-preferencias-anamnese-diario') || rule.selectorText.includes('.badge-tipo-refeicao-tradicional')) return;
        if (rule.selectorText.includes('#tab-dieta ') || rule.selectorText.includes('#tab-dieta>')) {
          var novoSeletor = rule.selectorText.split(',').map(function (s) {
            var trimS = s.trim();
            return trimS.includes('#tab-dieta') ? (trimS + ', ' + trimS.replace(/#tab-dieta/g, '#tab-nutricionista')) : trimS;
          }).join(', ');
          regrasExtras.push(novoSeletor + ' ' + rule.cssText.substring(rule.cssText.indexOf('{')));
        }
      });
    });
    if (regrasExtras.length > 0) {
      var st = document.createElement('style');
      st.id = 'style-espelho-diario-nutri';
      st.textContent = regrasExtras.join('\n');
      document.head.appendChild(st);
    }
  }

  // 2. Leitura e Gravação de Pacientes e Dados do Profissional (CRN)
  function lerPacientes() {
    try {
      var arr = JSON.parse(rawGetItem(KEY_PACIENTES_NUTRI) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function salvarPacientes(lista) {
    try { rawSetItem(KEY_PACIENTES_NUTRI, JSON.stringify(lista)); } catch (e) {}
  }

  function obterPacienteAtivo() {
    var lista = lerPacientes();
    if (pacienteAtivoId) {
      var p = lista.find(function (x) { return x.id === pacienteAtivoId; });
      if (p) return p;
    }
    var nomeHeader = ((document.getElementById('prontuario-pac-nome') || {}).textContent || '').trim();
    return lista.find(function (x) { return x.nome === nomeHeader; }) || lista[0] || null;
  }

  function carregarDadosProfissionalCRN() {
    try {
      var d = JSON.parse(rawGetItem(KEY_DADOS_PROFISSIONAL) || '{}');
      if (document.getElementById('prof-nutri-nome')) document.getElementById('prof-nutri-nome').value = d.nome || 'Dr. Izaquil Júnior';
      if (document.getElementById('prof-nutri-crn')) document.getElementById('prof-nutri-crn').value = d.crn || 'CRN-3 Ativo';
      if (document.getElementById('prof-nutri-especialidade')) document.getElementById('prof-nutri-especialidade').value = d.especialidade || 'Nutrição Clínica & Esportiva';
      if (document.getElementById('prof-nutri-contato')) document.getElementById('prof-nutri-contato').value = d.contato || '';
    } catch (e) {}
  }

  function salvarDadosProfissionalCRN() {
    var d = {
      nome: (document.getElementById('prof-nutri-nome')?.value || '').trim() || 'Dr. Izaquil Júnior',
      crn: (document.getElementById('prof-nutri-crn')?.value || '').trim() || 'CRN-3 Ativo',
      especialidade: (document.getElementById('prof-nutri-especialidade')?.value || '').trim() || 'Nutrição Clínica & Esportiva',
      contato: (document.getElementById('prof-nutri-contato')?.value || '').trim()
    };
    rawSetItem(KEY_DADOS_PROFISSIONAL, JSON.stringify(d));
    document.getElementById('nutri-dados-profissional-drawer')?.classList.add('hidden');
  }

  // 3. Transporte Limpo dos Cartões (Planejamento, Diário e Orçamento Semanal) entre Abas
  function capturarAncorasOriginaisSeNecessario() {
    if (ancorasOriginaisDiario) return;
    var painelPlan = document.getElementById('dieta-painel-planejamento');
    var cardPlan = document.getElementById('perfil-meta-kcal')?.closest('.painel-card');
    var cardDiario = document.getElementById('card-diario-refeicoes');
    var cardOrc = document.getElementById('card-orcamento-semanal');
    if (painelPlan && cardPlan && cardDiario && cardOrc) {
      ancorasOriginaisDiario = {
        container: painelPlan,
        cardPlan: cardPlan,
        cardDiario: cardDiario,
        cardOrc: cardOrc
      };
    }
  }

  function moverDiarioParaPaciente() {
    capturarAncorasOriginaisSeNecessario();
    var hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');
    if (!ancorasOriginaisDiario || !hospedeiro) return;

    if (!hospedeiro.contains(ancorasOriginaisDiario.cardDiario)) {
      // Salva o estado da aba anterior antes de mover
      salvarDiaAtualNoDiario();
      hospedeiro.appendChild(ancorasOriginaisDiario.cardPlan);
      hospedeiro.appendChild(ancorasOriginaisDiario.cardDiario);
      hospedeiro.appendChild(ancorasOriginaisDiario.cardOrc);
      ancorasOriginaisDiario.cardPlan.classList.remove('subaba-dieta-oculta', 'hidden');
      ancorasOriginaisDiario.cardDiario.classList.remove('subaba-dieta-oculta', 'hidden');
      ancorasOriginaisDiario.cardOrc.classList.remove('subaba-dieta-oculta', 'hidden');
    }

    // Carrega a dieta ativa e o diário isolado deste paciente
    var pac = obterPacienteAtivo();
    var dietaSalvaPac = JSON.parse(localStorage.getItem('dieta_ativa_perfil') || 'null');
    if (!dietaSalvaPac && pac && pac.dietaAtual) {
      dietaSalvaPac = {
        dataCalculo: pac.dietaAtual.data || new Date().toLocaleDateString('pt-BR'),
        metaKcal: pac.dietaAtual.kcal + ' kcal',
        protG: pac.dietaAtual.prot + ' g',
        protKcal: (pac.dietaAtual.prot * 4) + ' kcal',
        gordG: pac.dietaAtual.gord + ' g',
        gordKcal: (pac.dietaAtual.gord * 9) + ' kcal',
        carbG: pac.dietaAtual.carb + ' g',
        carbKcal: (pac.dietaAtual.carb * 4) + ' kcal'
      };
      localStorage.setItem('dieta_ativa_perfil', JSON.stringify(dietaSalvaPac));
    }
    if (dietaSalvaPac) aplicarNoPlaneamentoAtivo(dietaSalvaPac);

    inicializarEstadoSemanal();
    carregarDiaNoDiario(dataAtivaDiario, null);
    renderizarBarraPreferenciasAnamnese();
  }

  function devolverDiarioParaMinhaDieta() {
    capturarAncorasOriginaisSeNecessario();
    if (!ancorasOriginaisDiario) return;
    var cont = ancorasOriginaisDiario.container;
    if (!cont.contains(ancorasOriginaisDiario.cardDiario)) {
      salvarDiaAtualNoDiario();
      cont.appendChild(ancorasOriginaisDiario.cardPlan);
      cont.appendChild(ancorasOriginaisDiario.cardDiario);
      cont.appendChild(ancorasOriginaisDiario.cardOrc);
    }

    var dietaPessoal = JSON.parse(localStorage.getItem('dieta_ativa_perfil') || 'null');
    if (dietaPessoal) aplicarNoPlaneamentoAtivo(dietaPessoal);

    inicializarEstadoSemanal();
    carregarDiaNoDiario(dataAtivaDiario, null);
    renderizarBarraPreferenciasAnamnese();
  }

  // 4. Gestão de Pacientes (Lista, Paciente Exemplo, Avatar e Prontuário)
  function extrairIniciais(nome) {
    var limpo = String(nome || '').replace(/\(.*?\)/g, '').trim().split(/\s+/);
    return limpo.length > 1 ? (limpo[0][0] + limpo[limpo.length - 1][0]).toUpperCase() : (limpo[0] || 'P').slice(0, 2).toUpperCase();
  }

  function criarPacienteExemploSeNecessario(forcar) {
    var lista = lerPacientes();
    if (lista.length > 0 && !forcar) return lista;

    var pacExemplo = {
      id: 'pac_exemplo_lucas',
      nome: 'Lucas Almeida (Exemplo)',
      sexo: 'M',
      idade: 31,
      altura: 178,
      telefone: '(15) 99812-3456',
      objetivo: 'Recomposição Corporal',
      perfil: 'atleta',
      status: 'ativo',
      anamnese: 'Treina musculação 5x/semana às 18h. Sem restrições alimentares.',
      anamneseCompleta: {
        objetivoClinico: 'Reduzir gordura abdominal mantendo massa muscular e força no treino.',
        rotinaHorarios: 'Acorda 06:30 • Trabalho 08:00 às 17:30 • Treino 18:00 • Dorme 23:00.',
        preferencias: 'Pão francês, ovos, arroz, feijão, frango, banana e aveia.',
        aversoes: 'Fígado e quiabo.',
        alergias: 'Nenhuma.',
        intestinoSono: 'Intestino regular (1x/dia), sono de 7h30.'
      },
      dietaAtual: { kcal: 2775, prot: 166, gord: 66, carb: 379, data: '16/11/2026' },
      avaliacoes: [
        { id: 'av_1', data: '2026-10-01', peso: 84.5, gc: 18.2, cintura: 86, pescoco: 40, quadril: 0, obs: 'Avaliação inicial' },
        { id: 'av_2', data: '2026-11-16', peso: 82.8, gc: 15.8, cintura: 83, pescoco: 40, quadril: 0, obs: 'Ótima resposta ao protocolo' }
      ]
    };

    var idxEx = lista.findIndex(function (p) { return p.id === 'pac_exemplo_lucas'; });
    if (idxEx !== -1) lista[idxEx] = pacExemplo;
    else lista.unshift(pacExemplo);

    salvarPacientes(lista);
    return lista;
  }

  function renderizarListaDePacientes() {
    var grid = document.getElementById('nutri-grid-pacientes');
    var badgeTotal = document.getElementById('badge-total-pacientes');
    if (!grid) return;

    var lista = criarPacienteExemploSeNecessario(false);
    if (badgeTotal) badgeTotal.textContent = String(lista.length);

    var busca = normalizarTextoTaco(document.getElementById('nutri-busca-paciente')?.value || '');
    var filtroStatus = document.getElementById('nutri-filtro-status-paciente')?.value || 'todos';

    var filtrados = lista.filter(function (p) {
      var bateStatus = filtroStatus === 'todos' || p.status === filtroStatus;
      var bateBusca = !busca ||
        normalizarTextoTaco(p.nome).includes(busca) ||
        normalizarTextoTaco(p.objetivo).includes(busca) ||
        normalizarTextoTaco(p.telefone).includes(busca);
      return bateStatus && bateBusca;
    });

    if (filtrados.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:24px; color:#9ca3af;">Nenhum paciente encontrado para este filtro.</div>';
      return;
    }

    grid.innerHTML = filtrados.map(function (p) {
      var ultAval = (p.avaliacoes && p.avaliacoes.length > 0) ? p.avaliacoes[p.avaliacoes.length - 1] : null;
      var pesoTxt = ultAval ? (ultAval.peso + ' kg') : '—';
      var gcTxt = ultAval && ultAval.gc ? (ultAval.gc + '%') : '—';
      var kcalTxt = p.dietaAtual && p.dietaAtual.kcal ? (p.dietaAtual.kcal + ' kcal') : 'Sem plano';
      var avatarHtml = p.fotoPerfil
        ? '<img src="' + p.fotoPerfil + '" alt="Foto">'
        : extrairIniciais(p.nome);

      return (
        '<div class="nutri-paciente-card" data-card-pac-id="' + p.id + '">' +
          '<div class="nutri-pac-card-topo">' +
            '<div style="display:flex; align-items:center; gap:10px;">' +
              '<div class="nutri-card-mini-avatar">' + avatarHtml + '</div>' +
              '<div>' +
                '<strong>' + p.nome + '</strong>' +
                '<small>' + (p.sexo === 'F' ? 'Feminino' : 'Masculino') + ' • ' + p.idade + ' anos • ' + p.objetivo + '</small>' +
              '</div>' +
            '</div>' +
            '<span class="nutri-status-pill ' + (p.status || 'ativo') + '">' + (p.status === 'retorno' ? 'Retorno' : (p.status === 'concluido' ? 'Concluído' : 'Ativo')) + '</span>' +
          '</div>' +
          '<div class="nutri-pac-card-metricas">' +
            '<div><span>Peso Atual</span><strong>' + pesoTxt + '</strong></div>' +
            '<div><span>% Gordura</span><strong>' + gcTxt + '</strong></div>' +
            '<div><span>Meta Diária</span><strong style="color:#00c462;">' + kcalTxt + '</strong></div>' +
          '</div>' +
          '<div class="nutri-pac-card-rodape">' +
            '<small>' + (p.telefone || 'Sem telefone') + '</small>' +
            '<button type="button" class="btn-nutri-primario" data-abrir-paciente-id="' + p.id + '" style="padding:7px 14px; font-size:0.78rem;">Abrir Prontuário →</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  // Constrói o sistema de 2 Abas no formulário do paciente (1. Dados Cadastrais | 2. Anamnese Completa & Inquéritos)
  function garantirCamposAnamneseCompletaNoFormulario() {
    var formBox = document.getElementById('nutri-form-paciente-box');
    if (!formBox || document.getElementById('nutri-bloco-anamnese-estruturada')) return;

    var inputNome = document.getElementById('nutri-pac-nome');
    var gridDadosCadastrais = inputNome && inputNome.parentElement ? inputNome.parentElement.parentElement : null;
    var txtSimples = document.getElementById('nutri-pac-anamnese');

    // Na Aba 1, substitui o textarea apertado ao lado de "Status" por um botão de avanço para a Aba 2
    if (txtSimples && txtSimples.parentElement) {
      txtSimples.style.display = 'none';
      var boxAtalho = document.createElement('div');
      boxAtalho.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 14px; border-radius:8px; background:rgba(0,196,98,0.07); border:1px dashed rgba(0,196,98,0.35);';
      boxAtalho.innerHTML =
        '<div>' +
          '<strong style="display:block; color:#34d399; font-size:0.82rem;">📋 Consulta de Anamnese & Inquéritos Alimentares</strong>' +
          '<small style="color:#9ca3af; font-size:0.74rem;">Contexto familiar, rotina, R24h, Dia Habitual, QFA, preferidos e aversões ficam na Aba 2.</small>' +
        '</div>' +
        '<button type="button" id="btn-atalho-ir-aba-anamnese" style="white-space:nowrap; padding:7px 13px; border-radius:7px; background:#00c462; color:#09130e; font-weight:700; font-size:0.78rem; border:none; cursor:pointer;">Abrir Anamnese Completa →</button>';
      txtSimples.parentElement.appendChild(boxAtalho);
    }

    // Cria a barra superior de Abas (Aba 1: Dados Cadastrais | Aba 2: Anamnese & Inquéritos)
    var barraAbas = document.createElement('div');
    barraAbas.id = 'nutri-form-abas-topo';
    barraAbas.style.cssText = 'display:flex; gap:8px; margin: 10px 0 14px 0; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.08); flex-wrap:wrap;';
    barraAbas.innerHTML =
      '<button type="button" id="tab-btn-form-dados" style="padding:8px 16px; border-radius:8px; font-weight:700; font-size:0.82rem; cursor:pointer; border:1px solid #00c462; background:rgba(0,196,98,0.16); color:#34d399;">👤 1. Dados Cadastrais & Perfil</button>' +
      '<button type="button" id="tab-btn-form-anamnese" style="padding:8px 16px; border-radius:8px; font-weight:700; font-size:0.82rem; cursor:pointer; border:1px solid rgba(255,255,255,0.12); background:rgba(255,255,255,0.04); color:#d1d5db;">📋 2. Anamnese Clínica, Sociofamiliar & Inquéritos Alimentares</button>';

    if (gridDadosCadastrais && gridDadosCadastrais.parentElement) {
      gridDadosCadastrais.parentElement.insertBefore(barraAbas, gridDadosCadastrais);
    } else {
      formBox.insertBefore(barraAbas, formBox.firstChild);
    }

    var chipsAlimentosRapidos = [
      'Pão francês', 'Pão integral', 'Ovos', 'Aveia', 'Tapioca',
      'Banana', 'Maçã', 'Mamão', 'Arroz branco', 'Arroz integral',
      'Feijão', 'Peito de frango', 'Patinho / Carne', 'Tilápia / Peixe',
      'Batata-doce', 'Batata inglesa', 'Macarrão', 'Iogurte natural',
      'Queijo minas', 'Requeijão light', 'Whey Protein', 'Pasta de amendoim', 'Azeite'
    ];

    var gruposQfa = [
      { id: 'verduras', rotulo: '🥗 Verduras e Legumes' },
      { id: 'frutas', rotulo: '🍎 Frutas in Natura' },
      { id: 'carnes_ovos', rotulo: '🍗 Carnes Magras e Ovos' },
      { id: 'laticinios', rotulo: '🥛 Leite, Iogurte e Queijos' },
      { id: 'cereais_feijao', rotulo: '🌾 Arroz, Feijão e Raízes' },
      { id: 'doces', rotulo: '🍫 Doces e Açúcares' },
      { id: 'frituras', rotulo: '🍔 Frituras, Salgados e Lanches' },
      { id: 'ultraprocessados', rotulo: '🥤 Refrigerantes e Ultraprocessados' }
    ];

    var estiloInput = 'width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.12); color:#fff; font-size:0.82rem;';
    var estiloLabel = 'display:block; font-size:0.77rem; color:#d1d5db; margin-bottom:4px; font-weight:600;';

    // Container da Aba 2 com 100% da largura do formulário
    var divEstruturada = document.createElement('div');
    divEstruturada.id = 'nutri-bloco-anamnese-estruturada';
    divEstruturada.style.cssText = 'display:none; flex-direction:column; gap:14px; width:100%; margin-top:4px;';

    divEstruturada.innerHTML =
    // BLOCO 1: CONTEXTO SOCIOFAMILIAR, DOMICILIAR E COMPORTAMENTO (Grade 3x2 Alinhada)
      '<div style="padding:14px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.08); border-radius:10px;">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">' +
          '<strong style="color:#34d399; font-size:0.88rem;">🏠 1. Contexto Sociofamiliar, Domiciliar & Comportamento Alimentar</strong>' +
          '<small style="color:#9ca3af; font-size:0.74rem;">Estrutura familiar e dinâmica das refeições</small>' +
        '</div>' +
        '<div style="display:grid; grid-template-columns:repeat(3, minmax(200px, 1fr)); gap:12px; align-items:end;">' +
          '<div>' +
            '<label style="' + estiloLabel + '">Pessoas na Família / Residência</label>' +
            '<input type="text" id="nutri-anam-moradores" placeholder="Ex: 3 pessoas (casal e 1 filho) / Mora só" style="' + estiloInput + '">' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Quem Prepara as Refeições?</label>' +
            '<select id="nutri-anam-quem-cozinha" style="' + estiloInput + '">' +
              '<option value="Próprio paciente">Próprio(a) paciente</option>' +
              '<option value="Cônjuge / Parceiro(a)">Cônjuge / Parceiro(a)</option>' +
              '<option value="Mãe / Pai / Familiar">Mãe / Pai / Familiar</option>' +
              '<option value="Compartilhado na família">Compartilhado na família</option>' +
              '<option value="Funcionário(a) / Cozinheira">Funcionário(a) / Cozinheira</option>' +
              '<option value="Come fora / Marmitas / Delivery">Come fora / Marmitas / Delivery</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Quem Faz as Compras de Mercado?</label>' +
            '<select id="nutri-anam-quem-compra" style="' + estiloInput + '">' +
              '<option value="Próprio paciente">Próprio(a) paciente</option>' +
              '<option value="Cônjuge / Familiar">Cônjuge / Familiar</option>' +
              '<option value="Compartilhado">Compartilhado</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Local das Refeições Principais</label>' +
            '<select id="nutri-anam-local-refeicoes" style="' + estiloInput + '">' +
              '<option value="Em casa">Em casa</option>' +
              '<option value="Leva marmita para o trabalho">Leva marmita para o trabalho</option>' +
              '<option value="Restaurante / Self-service">Restaurante / Self-service no trabalho</option>' +
              '<option value="Misto (Casa + Rua)">Misto (Casa + Rua/Trabalho)</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Mastigação, Apetite & Comportamento</label>' +
            '<select id="nutri-anam-mastigacao" style="' + estiloInput + '">' +
              '<option value="Mastigação adequada e apetite normal">Mastigação adequada e apetite normal</option>' +
              '<option value="Come rápido / Mastiga pouco">Come rápido / Mastiga pouco</option>' +
              '<option value="Ansiedade / Beliscos à tarde ou noite">Ansiedade / Beliscos à tarde ou noite</option>' +
              '<option value="Fome emocional / Vontade de doces">Fome emocional / Vontade de doces</option>' +
              '<option value="Apetite reduzido / Saciedade precoce">Apetite reduzido / Saciedade precoce</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Consumo de Álcool & Tabagismo</label>' +
            '<input type="text" id="nutri-anam-habitos-sociais" placeholder="Ex: Álcool social 1x/sem • Não fuma" style="' + estiloInput + '">' +
          '</div>' +
        '</div>' +
      '</div>' +

      // BLOCO 2: HISTÓRICO CLÍNICO, PATOLOGIAS, ROTINA, SONO E INTESTINO (Grade 2x2 100% Alinhada)
      '<div style="padding:14px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.08); border-radius:10px;">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">' +
          '<strong style="color:#34d399; font-size:0.88rem;">🩺 2. Histórico Clínico, Rotina de Horários, Sono & Intestino</strong>' +
          '<small style="color:#9ca3af; font-size:0.74rem;">Condições clínicas e horários de treino/trabalho/sono</small>' +
        '</div>' +
        '<div style="display:grid; grid-template-columns:repeat(2, minmax(260px, 1fr)); gap:12px; align-items:end;">' +
          '<div>' +
            '<label style="' + estiloLabel + '">Patologias / Condições Clínicas Diagnosticadas</label>' +
            '<input type="text" id="nutri-anam-patologias" placeholder="Ex: Nenhuma, Gastrite, Resistência à Insulina, Hipotireoidismo, SOP..." style="' + estiloInput + '">' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">Medicamentos & Suplementos Atuais</label>' +
            '<input type="text" id="nutri-anam-medicamentos" placeholder="Ex: Creatina 5g, Whey, Ômega-3, Levotiroxina..." style="' + estiloInput + '">' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">⏰ Rotina de Horários (Acordar, Trabalho, Treino e Dormir)</label>' +
            '<input type="text" id="nutri-anam-rotina" placeholder="Ex: Acorda 06:30 • Trabalho 08h-17h30 • Treino 18h • Dorme 23h" style="' + estiloInput + '">' +
          '</div>' +
          '<div>' +
            '<label style="' + estiloLabel + '">💤 Qualidade do Sono, Hidratação & Função Intestinal</label>' +
            '<input type="text" id="nutri-anam-intestino-sono" placeholder="Ex: Intestino regular (1x/dia, Bristol 4) • Sono 7h30 • Bebe 2L água" style="' + estiloInput + '">' +
          '</div>' +
        '</div>' +
      '</div>' +

      // BLOCO 3: INQUÉRITOS ALIMENTARES (AMPLIADO E COM OPÇÃO DE OCULTAR DEIXANDO SÓ O TÍTULO)
      '<div style="padding:14px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.08); border-radius:10px;">' +
        '<div id="nutri-header-secao-inquerito" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
          '<div id="btn-titulo-toggle-inquerito" style="display:flex; align-items:center; gap:10px; cursor:pointer; user-select:none;" title="Clique para ocultar ou expandir os Inquéritos Alimentares">' +
            '<strong style="color:#34d399; font-size:0.88rem;">🍽️ 3. Inquéritos Alimentares (Avaliação do Consumo Alimentar)</strong>' +
            '<span id="badge-toggle-secao-inquerito" style="padding:3px 9px; border-radius:999px; font-size:0.72rem; font-weight:700; background:rgba(0,196,98,0.14); border:1px solid rgba(0,196,98,0.35); color:#34d399;">▲ Ocultar seção</span>' +
          '</div>' +
          '<div id="nutri-acoes-topo-inquerito" style="display:flex; gap:8px; flex-wrap:wrap;">' +
            '<button type="button" id="btn-inserir-template-inquerito" style="padding:4px 10px; border-radius:6px; background:rgba(0,196,98,0.14); border:1px solid rgba(0,196,98,0.35); color:#34d399; font-size:0.74rem; font-weight:600; cursor:pointer;">📝 Inserir Roteiro de Refeições</button>' +
            '<button type="button" id="btn-toggle-matriz-qfa" style="padding:4px 10px; border-radius:6px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.15); color:#e5e7eb; font-size:0.74rem; font-weight:600; cursor:pointer;">📊 Mostrar/Ocultar Matriz de Frequência (QFA)</button>' +
          '</div>' +
        '</div>' +

        '<div id="nutri-corpo-secao-inquerito" style="margin-top:12px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.06); display:flex; flex-direction:column; gap:12px;">' +
          '<div style="display:grid; grid-template-columns: 320px 1fr; gap:12px; align-items:center;">' +
            '<div>' +
              '<label style="' + estiloLabel + '">Selecione o Inquérito Alimentar Aplicado</label>' +
              '<select id="nutri-anam-tipo-inquerito" style="' + estiloInput + '">' +
                '<option value="Recordatório 24 Horas (R24h)">📋 Recordatório 24 Horas (R24h)</option>' +
                '<option value="Dia Alimentar Habitual (DAH)">☀️ Dia Alimentar Habitual (DAH)</option>' +
                '<option value="Diário / Registro Alimentar (3 a 7 dias)">📒 Diário / Registro Alimentar (3 a 7 dias)</option>' +
                '<option value="Frequência de Consumo Alimentar (QFA / FCA)">📊 Frequência de Consumo Alimentar (QFA / FCA)</option>' +
                '<option value="Recordatório 24h + Frequência (Combinado)">🔄 R24h + Frequência Alimentar (Combinado)</option>' +
                '<option value="História Dietética & Mapeamento de Beliscos">🔎 História Dietética & Mapeamento de Beliscos</option>' +
              '</select>' +
            '</div>' +
            '<div style="padding:9px 12px; border-radius:8px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.06);">' +
              '<small id="nutri-hint-metodo-inquerito" style="display:block; color:#9ca3af; font-size:0.76rem; line-height:1.45;">Registra todas as refeições, horários, preparações e quantidades consumidas pelo paciente nas últimas 24 horas.</small>' +
            '</div>' +
          '</div>' +

          '<div>' +
            '<label style="' + estiloLabel + '">Descrição Detalhada das Refeições / Relato Completo do Paciente (Arraste o canto inferior direito se desejar expandir ainda mais)</label>' +
            '<textarea id="nutri-anam-relato-inquerito" rows="10" placeholder="Ex:\n• Café da Manhã (07:00): 2 pães franceses com 2 ovos mexidos e café s/ açúcar\n• Colação / Lanche da Manhã (10:00): 1 maçã média\n• Almoço (12:30): 4 col. sopa de arroz branco, 1 concha média de feijão, 1 filé grande de frango grelhado (150g), salada de alface e tomate com 1 fio de azeite\n• Lanche da Tarde / Pré-Treino (16:30): 1 banana prata amassada com 2 col. sopa de aveia em flocos\n• Jantar / Pós-Treino (20:00): Mesmo padrão do almoço ou tapioca com frango desfiado\n• Ceia / Beliscos / Observações: Bebe cerca de 2L de água ao longo do dia." style="' + estiloInput + ' min-height:220px; line-height:1.55; resize:vertical;"></textarea>' +
          '</div>' +

          // Matriz Interativa de Frequência de Consumo Alimentar (QFA / FCA)
          '<div id="nutri-box-matriz-qfa" style="display:none; padding:12px; border-radius:8px; background:rgba(0,0,0,0.25); border:1px solid rgba(255,255,255,0.07);">' +
            '<strong style="display:block; font-size:0.79rem; color:#fbbf24; margin-bottom:8px;">📊 Questionário de Frequência de Consumo Alimentar (QFA / FCA por Grupos)</strong>' +
            '<div style="display:grid; grid-template-columns:repeat(4, minmax(180px, 1fr)); gap:10px; align-items:end;">' +
              gruposQfa.map(function (g) {
                return (
                  '<div>' +
                    '<label style="display:block; font-size:0.73rem; color:#d1d5db; margin-bottom:3px;">' + g.rotulo + '</label>' +
                    '<select class="select-qfa-item" data-qfa-grupo="' + g.rotulo + '" style="' + estiloInput + ' padding:6px 8px; font-size:0.77rem;">' +
                      '<option value="">Não avaliado</option>' +
                      '<option value="Diário (1-2x/dia)">Diário (1 a 2x/dia)</option>' +
                      '<option value="Frequente (3-5x/sem)">Frequente (3 a 5x/sem)</option>' +
                      '<option value="Semanal (1-2x/sem)">Semanal (1 a 2x/sem)</option>' +
                      '<option value="Quinzenal / Raro">Quinzenal / Raro</option>' +
                      '<option value="Nunca consome">Nunca consome</option>' +
                    '</select>' +
                  '</div>'
                );
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      // BLOCO 4: PREFERÊNCIAS, AVERSÕES E ALERGIAS (CONECTADOS À CALCULADORA DE DIETA)
      '<div style="padding:14px; background:rgba(0,196,98,0.03); border:1px solid rgba(0,196,98,0.22); border-radius:10px; display:flex; flex-direction:column; gap:10px;">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
          '<strong style="color:#00c462; font-size:0.88rem;">⚡ 4. Seleção de Alimentos para a Calculadora Automática de Dieta</strong>' +
          '<small style="color:#9ca3af; font-size:0.74rem;">O botão "⚡ Gerar Dieta Equilibrada" usa os alimentos preferidos e bloqueia as aversões</small>' +
        '</div>' +
        '<div>' +
          '<label style="display:block; font-size:0.78rem; color:#34d399; font-weight:700; margin-bottom:4px;">⭐ Alimentos Preferidos / Indispensáveis na Rotina do Paciente</label>' +
          '<input type="text" id="nutri-anam-preferencias" placeholder="Ex: Pão francês, ovos, arroz, feijão, frango, banana e aveia." style="' + estiloInput + ' border-color:rgba(0,196,98,0.4); margin-bottom:6px;">' +
          '<div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">' +
            '<span style="font-size:0.72rem; color:#9ca3af; margin-right:4px;">Clique para marcar/desmarcar:</span>' +
            chipsAlimentosRapidos.map(function (item) {
              return '<button type="button" class="chip-alimento-anamnese" data-chip-pref="' + item + '" style="padding:3px 9px; border-radius:999px; font-size:0.72rem; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.12); color:#d1d5db; cursor:pointer;">+ ' + item + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div style="display:grid; grid-template-columns:repeat(2, minmax(260px, 1fr)); gap:12px; align-items:end;">' +
          '<div>' +
            '<label style="display:block; font-size:0.78rem; color:#f87171; font-weight:700; margin-bottom:4px;">🚫 Aversões Alimentares (Não come — Excluídos da Dieta)</label>' +
            '<input type="text" id="nutri-anam-aversoes" placeholder="Ex: Fígado, quiabo, peixe, batata-doce..." style="' + estiloInput + ' border-color:rgba(248,113,113,0.38);">' +
          '</div>' +
          '<div>' +
            '<label style="display:block; font-size:0.78rem; color:#fbbf24; font-weight:700; margin-bottom:4px;">⚠️ Alergias e Intolerâncias Clínicas</label>' +
            '<input type="text" id="nutri-anam-alergias" placeholder="Ex: Nenhuma, Intolerância à lactose, Alergia a camarão, Glúten..." style="' + estiloInput + ' border-color:rgba(251,191,36,0.35);">' +
          '</div>' +
        '</div>' +
      '</div>';

    if (gridDadosCadastrais && gridDadosCadastrais.parentElement) {
      gridDadosCadastrais.parentElement.insertBefore(divEstruturada, gridDadosCadastrais.nextSibling);
    } else {
      formBox.appendChild(divEstruturada);
    }

    // Função de alternância entre Aba 1 (Dados) e Aba 2 (Anamnese Completa)
    window.alternarAbaFormPacienteNutri = function (abaAlvo) {
      var ehAnam = abaAlvo === 'anamnese';
      if (gridDadosCadastrais) gridDadosCadastrais.style.display = ehAnam ? 'none' : '';
      divEstruturada.style.display = ehAnam ? 'flex' : 'none';

      var btn1 = document.getElementById('tab-btn-form-dados');
      var btn2 = document.getElementById('tab-btn-form-anamnese');
      if (btn1) {
        btn1.style.borderColor = !ehAnam ? '#00c462' : 'rgba(255,255,255,0.12)';
        btn1.style.background = !ehAnam ? 'rgba(0,196,98,0.16)' : 'rgba(255,255,255,0.04)';
        btn1.style.color = !ehAnam ? '#34d399' : '#d1d5db';
      }
      if (btn2) {
        btn2.style.borderColor = ehAnam ? '#00c462' : 'rgba(255,255,255,0.12)';
        btn2.style.background = ehAnam ? 'rgba(0,196,98,0.16)' : 'rgba(255,255,255,0.04)';
        btn2.style.color = ehAnam ? '#34d399' : '#d1d5db';
      }
    };

    document.getElementById('tab-btn-form-dados')?.addEventListener('click', function () {
      window.alternarAbaFormPacienteNutri('dados');
    });
    document.getElementById('tab-btn-form-anamnese')?.addEventListener('click', function () {
      window.alternarAbaFormPacienteNutri('anamnese');
    });
    document.getElementById('btn-atalho-ir-aba-anamnese')?.addEventListener('click', function () {
      window.alternarAbaFormPacienteNutri('anamnese');
    });

    // Botão para Ocultar / Mostrar a Seção 3 (Inquéritos Alimentares) deixando apenas o título visível
    document.getElementById('btn-titulo-toggle-inquerito')?.addEventListener('click', function () {
      var corpoInq = document.getElementById('nutri-corpo-secao-inquerito');
      var acoesInq = document.getElementById('nutri-acoes-topo-inquerito');
      var badgeInq = document.getElementById('badge-toggle-secao-inquerito');
      if (!corpoInq) return;

      var vaiOcultar = corpoInq.style.display !== 'none';
      corpoInq.style.display = vaiOcultar ? 'none' : 'flex';
      if (acoesInq) acoesInq.style.display = vaiOcultar ? 'none' : 'flex';
      if (badgeInq) {
        badgeInq.textContent = vaiOcultar ? '▼ Expandir seção' : '▲ Ocultar seção';
        badgeInq.style.background = vaiOcultar ? 'rgba(255,255,255,0.06)' : 'rgba(0,196,98,0.14)';
        badgeInq.style.borderColor = vaiOcultar ? 'rgba(255,255,255,0.18)' : 'rgba(0,196,98,0.35)';
        badgeInq.style.color = vaiOcultar ? '#d1d5db' : '#34d399';
      }
    });

    // Quando o botão "Editar Preferidos" focar o input de preferências, abre automaticamente a Aba 2
    var inputPrefEl = document.getElementById('nutri-anam-preferencias');
    if (inputPrefEl) {
      var focusNativo = inputPrefEl.focus.bind(inputPrefEl);
      inputPrefEl.focus = function () {
        window.alternarAbaFormPacienteNutri('anamnese');
        focusNativo();
      };
    }

    // Explicação dinâmica e abertura automática da matriz QFA conforme o inquérito selecionado
    var selInq = document.getElementById('nutri-anam-tipo-inquerito');
    var boxQfa = document.getElementById('nutri-box-matriz-qfa');
    var hintInq = document.getElementById('nutri-hint-metodo-inquerito');
    if (selInq) {
      selInq.addEventListener('change', function () {
        var v = selInq.value;
        if (v.includes('QFA') || v.includes('Frequência')) {
          if (boxQfa) boxQfa.style.display = 'block';
        }
        if (hintInq) {
          if (v.includes('R24h') && !v.includes('Combinado')) {
            hintInq.textContent = 'Registra detalhadamente todas as refeições, horários, preparações e quantidades consumidas nas últimas 24 horas.';
          } else if (v.includes('Habitual')) {
            hintInq.textContent = 'Descreve a alimentação típica que o paciente costuma realizar em um dia comum da rotina.';
          } else if (v.includes('Diário')) {
            hintInq.textContent = 'Anotação prospectiva de 3 a 7 dias (incluindo 1 dia de fim de semana) feita no momento das refeições.';
          } else if (v.includes('Frequência')) {
            hintInq.textContent = 'Mapeia a frequência diária, semanal ou rara de consumo dos principais grupos alimentares na matriz abaixo.';
          } else {
            hintInq.textContent = 'Investiga padrões de comportamento alimentar, horários de pico de fome, beliscos e gatilhos.';
          }
        }
      });
    }

    document.getElementById('btn-toggle-matriz-qfa')?.addEventListener('click', function () {
      if (boxQfa) {
        boxQfa.style.display = boxQfa.style.display === 'none' ? 'block' : 'none';
      }
    });

    document.getElementById('btn-inserir-template-inquerito')?.addEventListener('click', function () {
      var area = document.getElementById('nutri-anam-relato-inquerito');
      if (!area) return;
      var roteiro =
        '• Café da Manhã (07:00): \n' +
        '• Lanche da Manhã / Colação (10:00): \n' +
        '• Almoço (12:30): \n' +
        '• Lanche da Tarde / Pré-Treino (16:30): \n' +
        '• Jantar / Pós-Treino (20:00): \n' +
        '• Ceia / Beliscos / Bebidas: ';
      if (!area.value.trim() || confirm('Deseja inserir o roteiro estruturado de refeições no campo de relato?')) {
        area.value = roteiro;
        area.focus();
      }
    });
  }

  function atualizarEstiloChipsPreferidos() {
    var inputPref = document.getElementById('nutri-anam-preferencias');
    if (!inputPref) return;
    var textoAtual = normalizarTextoTaco(inputPref.value || '');
    document.querySelectorAll('.chip-alimento-anamnese[data-chip-pref]').forEach(function (btn) {
      var termo = normalizarTextoTaco(btn.dataset.chipPref || '');
      var ativo = termo && textoAtual.includes(termo);
      btn.style.background = ativo ? 'rgba(0,196,98,0.22)' : 'rgba(255,255,255,0.05)';
      btn.style.borderColor = ativo ? '#00c462' : 'rgba(255,255,255,0.12)';
      btn.style.color = ativo ? '#34d399' : '#d1d5db';
      btn.textContent = (ativo ? '✓ ' : '+ ') + btn.dataset.chipPref;
    });
  }

  function preencherCamposAnamneseNoFormulario(pac) {
    garantirCamposAnamneseCompletaNoFormulario();
    if (typeof window.alternarAbaFormPacienteNutri === 'function') {
      window.alternarAbaFormPacienteNutri('dados');
    }

    var anam = (pac && pac.anamneseCompleta) ? pac.anamneseCompleta : {};

    if (document.getElementById('nutri-anam-moradores')) document.getElementById('nutri-anam-moradores').value = anam.moradoresFamilia || '';
    if (document.getElementById('nutri-anam-quem-cozinha')) document.getElementById('nutri-anam-quem-cozinha').value = anam.quemCozinha || 'Próprio paciente';
    if (document.getElementById('nutri-anam-quem-compra')) document.getElementById('nutri-anam-quem-compra').value = anam.quemCompra || 'Próprio paciente';
    if (document.getElementById('nutri-anam-local-refeicoes')) document.getElementById('nutri-anam-local-refeicoes').value = anam.localRefeicoes || 'Em casa';
    if (document.getElementById('nutri-anam-mastigacao')) document.getElementById('nutri-anam-mastigacao').value = anam.mastigacaoApetite || 'Mastigação adequada e apetite normal';
    if (document.getElementById('nutri-anam-habitos-sociais')) document.getElementById('nutri-anam-habitos-sociais').value = anam.habitosSociais || '';
    if (document.getElementById('nutri-anam-patologias')) document.getElementById('nutri-anam-patologias').value = anam.patologias || '';
    if (document.getElementById('nutri-anam-medicamentos')) document.getElementById('nutri-anam-medicamentos').value = anam.medicamentosUso || '';

    if (document.getElementById('nutri-anam-tipo-inquerito')) {
      document.getElementById('nutri-anam-tipo-inquerito').value = anam.tipoInquerito || 'Recordatório 24 Horas (R24h)';
    }
    if (document.getElementById('nutri-anam-relato-inquerito')) {
      document.getElementById('nutri-anam-relato-inquerito').value = anam.relatoInquerito || '';
    }
    if (document.getElementById('nutri-anam-preferencias')) {
      document.getElementById('nutri-anam-preferencias').value = anam.preferencias || '';
    }
    if (document.getElementById('nutri-anam-aversoes')) {
      document.getElementById('nutri-anam-aversoes').value = anam.aversoes || '';
    }
    if (document.getElementById('nutri-anam-alergias')) {
      document.getElementById('nutri-anam-alergias').value = anam.alergias || '';
    }
    if (document.getElementById('nutri-anam-rotina')) {
      document.getElementById('nutri-anam-rotina').value = anam.rotinaHorarios || (pac && pac.anamnese) || '';
    }
    if (document.getElementById('nutri-anam-intestino-sono')) {
      document.getElementById('nutri-anam-intestino-sono').value = anam.intestinoSono || '';
    }

    var mapaQfa = anam.frequenciaAlimentar || {};
    document.querySelectorAll('.select-qfa-item[data-qfa-grupo]').forEach(function (sel) {
      var chave = sel.dataset.qfaGrupo;
      sel.value = mapaQfa[chave] || '';
    });

    atualizarEstiloChipsPreferidos();
  }

  function lerCamposAnamneseDoFormulario(pacExistente) {
    var anamAntiga = (pacExistente && pacExistente.anamneseCompleta) ? pacExistente.anamneseCompleta : {};
    var mapaQfa = {};
    var resumoQfaLista = [];

    document.querySelectorAll('.select-qfa-item[data-qfa-grupo]').forEach(function (sel) {
      if (sel.value) {
        mapaQfa[sel.dataset.qfaGrupo] = sel.value;
        resumoQfaLista.push(sel.dataset.qfaGrupo.replace(/^[^\wÀ-ú]+\s*/, '') + ': ' + sel.value);
      }
    });

    return {
      moradoresFamilia: (document.getElementById('nutri-anam-moradores')?.value || '').trim() || 'Não informado',
      quemCozinha: document.getElementById('nutri-anam-quem-cozinha')?.value || 'Próprio paciente',
      quemCompra: document.getElementById('nutri-anam-quem-compra')?.value || 'Próprio paciente',
      localRefeicoes: document.getElementById('nutri-anam-local-refeicoes')?.value || 'Em casa',
      mastigacaoApetite: document.getElementById('nutri-anam-mastigacao')?.value || 'Mastigação adequada e apetite normal',
      habitosSociais: (document.getElementById('nutri-anam-habitos-sociais')?.value || '').trim() || 'Não informado',
      patologias: (document.getElementById('nutri-anam-patologias')?.value || '').trim() || 'Nenhuma',
      medicamentosUso: (document.getElementById('nutri-anam-medicamentos')?.value || '').trim() || 'Nenhum',
      tipoInquerito: document.getElementById('nutri-anam-tipo-inquerito')?.value || 'Recordatório 24 Horas (R24h)',
      relatoInquerito: (document.getElementById('nutri-anam-relato-inquerito')?.value || '').trim(),
      frequenciaAlimentar: mapaQfa,
      resumoQfaTexto: resumoQfaLista.join(' • '),
      objetivoClinico: anamAntiga.objetivoClinico || '',
      rotinaHorarios: (document.getElementById('nutri-anam-rotina')?.value || '').trim() || 'Sem observações de rotina.',
      preferencias: (document.getElementById('nutri-anam-preferencias')?.value || '').trim() || 'Pão francês, ovos, arroz, feijão, frango, banana e aveia.',
      aversoes: (document.getElementById('nutri-anam-aversoes')?.value || '').trim() || 'Nenhuma restrição informada.',
      alergias: (document.getElementById('nutri-anam-alergias')?.value || '').trim() || 'Nenhuma.',
      intestinoSono: (document.getElementById('nutri-anam-intestino-sono')?.value || '').trim() || 'Não informado.'
    };
  }

  function renderizarCardAnamneseNoProntuario(pac) {
    var stepVisao = document.getElementById('pac-step-visao-geral');
    if (!stepVisao || !pac) return;

    var card = document.getElementById('card-prontuario-anamnese-completa');
    if (!card) {
      card = document.createElement('div');
      card.id = 'card-prontuario-anamnese-completa';
      card.className = 'painel-card nutri-card-bloco';
      stepVisao.insertBefore(card, stepVisao.children[1] || null);
    }

    var anam = pac.anamneseCompleta || {};
    var aberto = !!estadoAbertoAnamnesePorPac[pac.nome];
    card.classList.toggle('anamnese-recolhida', !aberto);

    var tituloInq = anam.tipoInquerito || 'Recordatório 24 Horas (R24h)';
    var relatoInq = anam.relatoInquerito || 'Sem registro detalhado de refeições anteriores.';
    var contextoCasa = 'Família: ' + (anam.moradoresFamilia || '—') + ' • Cozinha: ' + (anam.quemCozinha || 'Próprio paciente') + ' • Local: ' + (anam.localRefeicoes || 'Em casa');
    var clinicoTxt = 'Patologias: ' + (anam.patologias || 'Nenhuma') + ' • Med/Supl: ' + (anam.medicamentosUso || 'Nenhum') + ' • ' + (anam.mastigacaoApetite || 'Apetite normal');

    card.innerHTML =
      '<div class="nutri-bloco-topo" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
        '<div>' +
          '<h3>📋 Anamnese Clínica, Sociofamiliar & ' + tituloInq + ' <span class="badge-toggle-anamnese">' + (aberto ? '▲ Ocultar informações' : '▼ Mostrar informações') + '</span></h3>' +
          '<p>Contexto familiar, rotina, histórico clínico, inquérito alimentar e preferências do paciente.</p>' +
        '</div>' +
        '<button type="button" id="btn-editar-preferencias-anamnese" class="btn-nutri-secundario" style="padding:6px 12px; font-size:0.76rem;">✏️ Editar Anamnese / Preferidos</button>' +
      '</div>' +
      '<div class="prontuario-anamnese-resumo-grid">' +
        '<div class="prontuario-anam-box"><strong>🏠 Contexto Familiar & Refeições</strong><p>' + contextoCasa + '</p></div>' +
        '<div class="prontuario-anam-box"><strong>🩺 Quadro Clínico & Comportamento</strong><p>' + clinicoTxt + '</p></div>' +
        '<div class="prontuario-anam-box"><strong>⏰ Rotina, Sono & Intestino</strong><p>' + (anam.rotinaHorarios || pac.anamnese || 'Sem observações.') + (anam.intestinoSono ? ' • ' + anam.intestinoSono : '') + '</p></div>' +
        '<div class="prontuario-anam-box"><strong>⭐ Alimentos Preferidos</strong><p>' + (anam.preferencias || 'Pão francês, ovos, arroz, feijão, frango, banana e aveia.') + '</p></div>' +
        '<div class="prontuario-anam-box"><strong>🚫 Aversões & Alergias</strong><p>' + (anam.aversoes || 'Nenhuma restrição.') + (anam.alergias && anam.alergias !== 'Nenhuma.' ? ' • Alergias: ' + anam.alergias : '') + '</p></div>' +
        '<div class="prontuario-anam-box"><strong>🍽️ ' + tituloInq + '</strong><p style="white-space:pre-line;">' + relatoInq + (anam.resumoQfaTexto ? '\n📊 QFA: ' + anam.resumoQfaTexto : '') + '</p></div>' +
      '</div>';
  }

  function atualizarCabecalhoEKpisPaciente(pac) {
    if (!pac) return;
    document.getElementById('prontuario-pac-nome').textContent = pac.nome;
    document.getElementById('prontuario-pac-dados-base').textContent =
      (pac.sexo === 'F' ? 'Feminino' : 'Masculino') + ' • ' + pac.idade + ' anos • ' + pac.altura + ' cm • Objetivo: ' + pac.objetivo + (pac.telefone ? ' • Tel: ' + pac.telefone : '');
    document.getElementById('prontuario-pac-anamnese').textContent = 'Anamnese: ' + (pac.anamnese || 'Sem observações.');

    // Avatar no cabeçalho
    var containerId = document.querySelector('#nutri-paciente-hub-view .nutri-prontuario-identidade');
    if (containerId) {
      var avExt = document.getElementById('nutri-pac-avatar-externo');
      if (!avExt) {
        avExt = document.createElement('div');
        avExt.id = 'nutri-pac-avatar-externo';
        avExt.className = 'nutri-pac-avatar-container-externo';
        avExt.innerHTML =
          '<div id="nutri-pac-avatar-trigger" class="nutri-pac-avatar-wrap" title="Clique para alterar a foto">' +
            '<span id="nutri-pac-avatar-iniciais" class="nutri-pac-avatar-iniciais">LA</span>' +
            '<img id="nutri-pac-avatar-img" class="nutri-pac-avatar-img hidden" alt="Foto">' +
            '<div class="nutri-pac-avatar-overlay"><span>📷</span><span>Foto</span></div>' +
          '</div>' +
          '<button type="button" id="btn-remover-foto-pac" class="btn-remover-foto-paciente hidden" title="Remover foto">✕</button>' +
          '<input type="file" id="input-file-foto-paciente" accept="image/*" class="hidden">';
        containerId.insertBefore(avExt, containerId.children[1] || null);
      }
      var imgEl = document.getElementById('nutri-pac-avatar-img');
      var iniEl = document.getElementById('nutri-pac-avatar-iniciais');
      var btnRem = document.getElementById('btn-remover-foto-pac');
      if (imgEl && iniEl && btnRem) {
        iniEl.textContent = extrairIniciais(pac.nome);
        if (pac.fotoPerfil) {
          imgEl.src = pac.fotoPerfil;
          imgEl.classList.remove('hidden');
          iniEl.classList.add('hidden');
          btnRem.classList.remove('hidden');
        } else {
          imgEl.classList.add('hidden');
          iniEl.classList.remove('hidden');
          btnRem.classList.add('hidden');
        }
      }
    }

    var avals = Array.isArray(pac.avaliacoes) ? pac.avaliacoes : [];
    var ult = avals.length > 0 ? avals[avals.length - 1] : null;
    var ant = avals.length > 1 ? avals[avals.length - 2] : null;

    if (ult) {
      var mlgUlt = Number((ult.peso * (1 - (ult.gc || 15) / 100)).toFixed(1));
      document.getElementById('kpi-pac-peso').textContent = ult.peso + ' kg';
      document.getElementById('kpi-pac-gc').textContent = (ult.gc || 0) + '%';
      document.getElementById('kpi-pac-mlg').textContent = mlgUlt + ' kg';

      if (ant) {
        var dPeso = (ult.peso - ant.peso).toFixed(1);
        var dGc = ((ult.gc || 0) - (ant.gc || 0)).toFixed(1);
        document.getElementById('kpi-pac-peso-delta').textContent = (dPeso > 0 ? '+' : '') + dPeso + ' kg vs. anterior';
        document.getElementById('kpi-pac-gc-delta').textContent = (dGc > 0 ? '+' : '') + dGc + '% vs. anterior';
      }
    } else {
      document.getElementById('kpi-pac-peso').textContent = '—';
      document.getElementById('kpi-pac-gc').textContent = '—';
      document.getElementById('kpi-pac-mlg').textContent = '—';
    }

    var dAt = pac.dietaAtual || { kcal: 2775, prot: 166, gord: 66, carb: 379 };
    document.getElementById('kpi-pac-kcal').textContent = dAt.kcal + ' kcal';
    document.getElementById('kpi-pac-macros').textContent = 'P: ' + dAt.prot + 'g | G: ' + dAt.gord + 'g | C: ' + dAt.carb + 'g';

    renderizarCardAnamneseNoProntuario(pac);
    renderizarHistoricoEGraficoPaciente(pac);
  }

  var estadoFiltroPeriodoEvolucao = {
    modo: 'todo',
    idxInicio: 0,
    idxFim: -1
  };

  // Garante que os campos de Braço (cm) e Coxa (cm) do formulário sejam gravados na avaliação recém-salva
  function sincronizarPerimetriaFormularioNaUltimaAvaliacao(pac) {
    if (!pac || !Array.isArray(pac.avaliacoes) || pac.avaliacoes.length === 0) return;
    var mudou = false;

    // Preenche medidas de exemplo no paciente Lucas Almeida caso ainda não existam
    if (pac.id === 'pac_exemplo_lucas') {
      pac.avaliacoes.forEach(function (av, idx) {
        if (av.braco === undefined || av.braco === null || av.braco === '') {
          av.braco = idx === 0 ? 36.5 : (idx === 1 ? 37.5 : 38);
          mudou = true;
        }
        if (av.coxa === undefined || av.coxa === null || av.coxa === '') {
          av.coxa = idx === 0 ? 55.0 : (idx === 1 ? 56.5 : 46);
          mudou = true;
        }
      });
    }

    // Se a última avaliação acabou de ser salva sem braco/coxa, lê dos inputs da tela
    var ult = pac.avaliacoes[pac.avaliacoes.length - 1];
    var inputsPerimetria = document.querySelectorAll('#pac-step-visao-geral input');
    var valBracoInput = 0;
    var valCoxaInput = 0;

    inputsPerimetria.forEach(function (inp) {
      var idOuPh = ((inp.id || '') + ' ' + (inp.previousElementSibling?.textContent || '')).toLowerCase();
      var num = parseFloat(inp.value);
      if (!isNaN(num) && num > 0) {
        if (idOuPh.includes('braço') || idOuPh.includes('braco') || idOuPh.includes('biceps')) valBracoInput = num;
        if (idOuPh.includes('coxa')) valCoxaInput = num;
      }
    });

    if (ult && !ult.braco && valBracoInput > 0) {
      ult.braco = valBracoInput;
      mudou = true;
    }
    if (ult && !ult.coxa && valCoxaInput > 0) {
      ult.coxa = valCoxaInput;
      mudou = true;
    }

    if (mudou) {
      var lista = lerPacientes().map(function (p) { return p.id === pac.id ? pac : p; });
      salvarPacientes(lista);
    }
  }

  function renderizarHistoricoEGraficoPaciente(pac) {
    sincronizarPerimetriaFormularioNaUltimaAvaliacao(pac);

    var tbody = document.getElementById('tbody-historico-avaliacoes-paciente');
    var avals = (pac && Array.isArray(pac.avaliacoes)) ? pac.avaliacoes : [];

    // 1. Renderiza a Tabela de Histórico com Cintura, Braço, Coxa e IMC
    if (tbody) {
      if (avals.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#9ca3af;">Nenhuma avaliação física registrada para este paciente.</td></tr>';
      } else {
        tbody.innerHTML = avals.map(function (a, i) {
          var ant = i > 0 ? avals[i - 1] : null;
          var diffP = ant ? (a.peso - ant.peso).toFixed(1) : null;
          var mlg = (a.peso * (1 - (a.gc || 15) / 100)).toFixed(1);
          var imc = pac.altura ? (a.peso / Math.pow(pac.altura / 100, 2)).toFixed(1) : '—';
          var pData = String(a.data || '').split('-');
          var dataFmt = pData.length === 3 ? (pData[2] + '/' + pData[1] + '/' + pData[0]) : a.data;

          var medidasPartes = [];
          if (a.cintura) medidasPartes.push('Cint: ' + a.cintura + 'cm');
          if (a.braco) medidasPartes.push('Braço: ' + a.braco + 'cm');
          if (a.coxa) medidasPartes.push('Coxa: ' + a.coxa + 'cm');
          var medidasTxt = medidasPartes.length > 0 ? medidasPartes.join(' • ') : '—';

          return (
            '<tr>' +
              '<td>' + dataFmt + '</td>' +
              '<td><strong>' + a.peso + ' kg</strong></td>' +
              '<td>' + (diffP !== null ? '<span class="delta-pill ' + (diffP <= 0 ? 'neg' : 'pos') + '">' + (diffP > 0 ? '+' : '') + diffP + ' kg</span>' : '—') + '</td>' +
              '<td>' + (a.gc || '—') + '%</td>' +
              '<td style="color:#34d399; font-weight:700;">' + mlg + ' kg</td>' +
              '<td>' + medidasTxt + ' <small style="color:#9ca3af;">(IMC ' + imc + ')</small></td>' +
              '<td>' + (pac.dietaAtual ? pac.dietaAtual.kcal + ' kcal' : '—') + '</td>' +
              '<td>' + (a.obs || '—') + '</td>' +
            '</tr>'
          );
        }).join('');
      }
    }

    // 2. Estrutura o Layout Lado a Lado: Gráfico à Esquerda + Painel "Progresso" à Direita
    var canvas = document.getElementById('canvas-evolucao-paciente');
    if (!canvas) return;

    var cardGrafico = canvas.closest('.painel-card') || canvas.parentElement.parentElement;
    var wrapperLayout = document.getElementById('nutri-evolucao-split-layout');

    if (!wrapperLayout && cardGrafico) {
      var containerCanvasOriginal = canvas.parentElement;
      containerCanvasOriginal.style.minHeight = '300px';
      containerCanvasOriginal.style.position = 'relative';

      wrapperLayout = document.createElement('div');
      wrapperLayout.id = 'nutri-evolucao-split-layout';
      wrapperLayout.style.cssText = 'display:grid; grid-template-columns: 1fr 310px; gap:18px; align-items:stretch; margin-top:10px;';

      containerCanvasOriginal.parentElement.insertBefore(wrapperLayout, containerCanvasOriginal);
      wrapperLayout.appendChild(containerCanvasOriginal);

      var painelProgresso = document.createElement('div');
      painelProgresso.id = 'nutri-painel-progresso-lateral';
      painelProgresso.style.cssText = 'background:#16191e; border:1px solid rgba(255,255,255,0.08); border-radius:14px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;';
      wrapperLayout.appendChild(painelProgresso);
    }

    // 3. Filtra as avaliações de acordo com o período selecionado pelo nutricionista
    var avalsFiltradas = avals.slice();
    var modo = estadoFiltroPeriodoEvolucao.modo || 'todo';

    if (avals.length >= 2) {
      if (modo === 'ultima') {
        avalsFiltradas = avals.slice(-2);
      } else if (modo === '30' || modo === '60' || modo === '90' || modo === '180' || modo === '365') {
        var diasLimite = parseInt(modo, 10);
        var ultDataStr = avals[avals.length - 1].data;
        var pUlt = String(ultDataStr || '').split('-').map(Number);
        var dataRefFim = pUlt.length === 3 ? new Date(pUlt[0], pUlt[1] - 1, pUlt[2]) : new Date();
        var filtradasPorDias = avals.filter(function (a) {
          var p = String(a.data || '').split('-').map(Number);
          if (p.length !== 3) return true;
          var d = new Date(p[0], p[1] - 1, p[2]);
          var diff = (dataRefFim - d) / (1000 * 60 * 60 * 24);
          return diff <= diasLimite;
        });
        avalsFiltradas = filtradasPorDias.length >= 2 ? filtradasPorDias : avals.slice(-2);
      } else if (modo === 'custom') {
        var iIni = Math.max(0, Math.min(avals.length - 1, parseInt(estadoFiltroPeriodoEvolucao.idxInicio, 10) || 0));
        var iFim = estadoFiltroPeriodoEvolucao.idxFim < 0 ? (avals.length - 1) : Math.max(iIni, Math.min(avals.length - 1, parseInt(estadoFiltroPeriodoEvolucao.idxFim, 10)));
        avalsFiltradas = avals.slice(iIni, iFim + 1);
      }
    }

    // 4. Calcula os Deltas do período selecionado para o Painel "Progresso"
    var avInicial = avalsFiltradas.length > 0 ? avalsFiltradas[0] : null;
    var avFinal = avalsFiltradas.length > 0 ? avalsFiltradas[avalsFiltradas.length - 1] : null;

    function formatarDataCurtaBr(dataIso) {
      var p = String(dataIso || '').split('-');
      return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : (dataIso || '—');
    }

    function calcularMetricasAval(av) {
      if (!av) return { peso: 0, gc: 0, mlg: 0, gorda: 0, braco: 0, coxa: 0, cintura: 0 };
      var peso = Number(av.peso) || 0;
      var gc = Number(av.gc) || 15;
      var gorda = Number((peso * (gc / 100)).toFixed(1));
      var mlg = Number((peso - gorda).toFixed(1));
      return {
        peso: peso,
        gc: gc,
        mlg: mlg,
        gorda: gorda,
        braco: Number(av.braco) || 0,
        coxa: Number(av.coxa) || 0,
        cintura: Number(av.cintura) || 0
      };
    }

    var mIni = calcularMetricasAval(avInicial);
    var mFim = calcularMetricasAval(avFinal);

    function formatarDeltaItem(valIni, valFim, unidade, inverterCorPositiva, corNeutraPeso) {
      if (!avInicial || !avFinal || avalsFiltradas.length < 2 || (!valIni && !valFim)) {
        return { texto: '0.0 ' + unidade, cor: '#9ca3af' };
      }
      var diff = Number((valFim - valIni).toFixed(1));
      var sinal = diff > 0 ? '+' : '';
      var cor = '#9ca3af';
      if (diff !== 0) {
        if (corNeutraPeso) {
          cor = diff < 0 ? '#ef4444' : '#00c462';
        } else if (inverterCorPositiva) {
          // Para % Gordura, Massa Gorda e Cintura: reduzir é verde (#00c462), subir é vermelho (#ef4444)
          cor = diff < 0 ? '#00c462' : '#ef4444';
        } else {
          // Para Massa Magra, Braço e Coxa: ganhar é verde (#00c462), perder é vermelho (#ef4444)
          cor = diff > 0 ? '#00c462' : '#ef4444';
        }
      }
      return { texto: sinal + diff.toFixed(1) + ' ' + unidade, cor: cor };
    }

    var dPeso = formatarDeltaItem(mIni.peso, mFim.peso, 'kg', false, true);
    var dGc = formatarDeltaItem(mIni.gc, mFim.gc, '%', true, false);
    var dMlg = formatarDeltaItem(mIni.mlg, mFim.mlg, 'kg', false, false);
    var dGorda = formatarDeltaItem(mIni.gorda, mFim.gorda, 'kg', true, false);
    var dBraco = formatarDeltaItem(mIni.braco, mFim.braco, 'cm', false, false);
    var dCoxa = formatarDeltaItem(mIni.coxa, mFim.coxa, 'cm', false, false);

    var painelLat = document.getElementById('nutri-painel-progresso-lateral');
    if (painelLat) {
      var opcoesDatasHtml = avals.map(function (a, idx) {
        return '<option value="' + idx + '">' + (idx + 1) + 'ª (' + formatarDataCurtaBr(a.data) + ')</option>';
      }).join('');

      var linhaItemHtml = function (corPonto, rotulo, objDelta) {
        return (
          '<div style="display:flex; justify-content:space-between; align-items:center; padding:10px 13px; border-radius:10px; background:#111317; border:1px solid rgba(255,255,255,0.06);">' +
            '<div style="display:flex; align-items:center; gap:8px;">' +
              '<span style="width:7px; height:7px; border-radius:50%; background:' + corPonto + '; display:inline-block;"></span>' +
              '<span style="color:#e5e7eb; font-size:0.82rem; font-weight:500;">' + rotulo + '</span>' +
            '</div>' +
            '<strong style="color:' + objDelta.cor + '; font-size:0.95rem; font-weight:800;">' + objDelta.texto + '</strong>' +
          '</div>'
        );
      };

      painelLat.innerHTML =
        '<div>' +
          '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">' +
            '<h4 style="margin:0; font-size:1.05rem; color:#ffffff; font-weight:800;">Progresso</h4>' +
            '<select id="nutri-select-periodo-progresso" style="padding:5px 8px; border-radius:7px; background:#111317; border:1px solid rgba(255,255,255,0.14); color:#e5e7eb; font-size:0.74rem; cursor:pointer;">' +
              '<option value="todo" ' + (modo === 'todo' ? 'selected' : '') + '>Todo o período (1ª vs. Última)</option>' +
              '<option value="ultima" ' + (modo === 'ultima' ? 'selected' : '') + '>Última consulta (Ant. vs. Atual)</option>' +
              '<option value="30" ' + (modo === '30' ? 'selected' : '') + '>Últimos 30 dias</option>' +
              '<option value="60" ' + (modo === '60' ? 'selected' : '') + '>Últimos 60 dias</option>' +
              '<option value="90" ' + (modo === '90' ? 'selected' : '') + '>Últimos 90 dias</option>' +
              '<option value="180" ' + (modo === '180' ? 'selected' : '') + '>Últimos 6 meses</option>' +
              '<option value="custom" ' + (modo === 'custom' ? 'selected' : '') + '>Escolher datas (De → Até)</option>' +
            '</select>' +
          '</div>' +

          '<div id="nutri-box-datas-custom-progresso" style="display:' + (modo === 'custom' ? 'grid' : 'none') + '; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">' +
            '<select id="nutri-prog-data-ini" style="padding:4px 6px; border-radius:6px; background:#111317; border:1px solid rgba(255,255,255,0.12); color:#d1d5db; font-size:0.72rem;">' + opcoesDatasHtml + '</select>' +
            '<select id="nutri-prog-data-fim" style="padding:4px 6px; border-radius:6px; background:#111317; border:1px solid rgba(255,255,255,0.12); color:#d1d5db; font-size:0.72rem;">' + opcoesDatasHtml + '</select>' +
          '</div>' +

          '<small style="display:block; color:#9ca3af; font-size:0.72rem; margin-bottom:10px;">' +
            (avInicial && avFinal ? ('Período: ' + formatarDataCurtaBr(avInicial.data) + ' → ' + formatarDataCurtaBr(avFinal.data)) : 'Registre ao menos 2 avaliações') +
          '</small>' +
        '</div>' +

        '<div style="display:flex; flex-direction:column; gap:8px;">' +
          linhaItemHtml('#f4f4f5', 'Peso Corporal', dPeso) +
          linhaItemHtml('#e5e7eb', 'Gordura Corporal', dGc) +
          linhaItemHtml('#00c462', 'Massa Muscular / Magra', dMlg) +
          linhaItemHtml('#f59e0b', 'Massa Gorda', dGorda) +
          linhaItemHtml('#38bdf8', 'Braço / Bíceps', dBraco) +
          linhaItemHtml('#a855f7', 'Coxa', dCoxa) +
        '</div>';

      var selPeriodo = document.getElementById('nutri-select-periodo-progresso');
      var selIni = document.getElementById('nutri-prog-data-ini');
      var selFim = document.getElementById('nutri-prog-data-fim');

      if (selIni) selIni.value = String(estadoFiltroPeriodoEvolucao.idxInicio || 0);
      if (selFim) selFim.value = String(estadoFiltroPeriodoEvolucao.idxFim < 0 ? Math.max(0, avals.length - 1) : estadoFiltroPeriodoEvolucao.idxFim);

      if (selPeriodo) {
        selPeriodo.addEventListener('change', function () {
          estadoFiltroPeriodoEvolucao.modo = selPeriodo.value;
          if (selPeriodo.value === 'custom') {
            estadoFiltroPeriodoEvolucao.idxInicio = 0;
            estadoFiltroPeriodoEvolucao.idxFim = Math.max(0, avals.length - 1);
          }
          renderizarHistoricoEGraficoPaciente(pac);
        });
      }
      if (selIni) {
        selIni.addEventListener('change', function () {
          estadoFiltroPeriodoEvolucao.idxInicio = parseInt(selIni.value, 10) || 0;
          renderizarHistoricoEGraficoPaciente(pac);
        });
      }
      if (selFim) {
        selFim.addEventListener('change', function () {
          estadoFiltroPeriodoEvolucao.idxFim = parseInt(selFim.value, 10) || 0;
          renderizarHistoricoEGraficoPaciente(pac);
        });
      }
    }

    // 5. Renderiza o Gráfico com Peso, Massa Magra, Massa Gorda, Braço/Bíceps e Coxa
    if (typeof Chart !== 'undefined') {
      if (graficoEvolucaoPacInstance) graficoEvolucaoPacInstance.destroy();

      var labels = avalsFiltradas.map(function (a) {
        var p = String(a.data || '').split('-');
        return p.length === 3 ? (p[2] + '/' + p[1]) : a.data;
      });
      var dadosPeso = avalsFiltradas.map(function (a) { return Number(a.peso) || 0; });
      var dadosMlg = avalsFiltradas.map(function (a) { return Number((a.peso * (1 - (a.gc || 15) / 100)).toFixed(1)); });
      var dadosGorda = avalsFiltradas.map(function (a) { return Number((a.peso * ((a.gc || 15) / 100)).toFixed(1)); });
      var dadosBraco = avalsFiltradas.map(function (a) { return Number(a.braco) || null; });
      var dadosCoxa = avalsFiltradas.map(function (a) { return Number(a.coxa) || null; });

      graficoEvolucaoPacInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            { label: 'Peso Total (kg)', data: dadosPeso, borderColor: '#f4f4f5', backgroundColor: '#f4f4f5', tension: 0.3, spanGaps: true },
            { label: 'Massa Magra (kg)', data: dadosMlg, borderColor: '#00c462', backgroundColor: '#00c462', tension: 0.3, spanGaps: true },
            { label: 'Massa Gorda (kg)', data: dadosGorda, borderColor: '#f59e0b', backgroundColor: '#f59e0b', tension: 0.3, spanGaps: true },
            { label: 'Braço / Bíceps (cm)', data: dadosBraco, borderColor: '#38bdf8', backgroundColor: '#38bdf8', tension: 0.3, spanGaps: true },
            { label: 'Coxa (cm)', data: dadosCoxa, borderColor: '#a855f7', backgroundColor: '#a855f7', tension: 0.3, spanGaps: true }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              labels: { color: '#d1d5db', font: { size: 11 } }
            }
          },
          scales: {
            x: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
            y: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
          }
        }
      });
    }
  }

  // 5. Suite de Cálculo TMB (7 Fórmulas) e GET (3 Métodos) do Paciente
  function atualizarCalculosTmbGetDoPaciente() {
    var sexo = document.getElementById('nutri-calc-sexo')?.value || 'M';
    var idade = parseFloat(document.getElementById('nutri-calc-idade')?.value) || 30;
    var peso = parseFloat(document.getElementById('nutri-calc-peso')?.value) || 78;
    var altura = parseFloat(document.getElementById('nutri-calc-altura')?.value) || 176;
    var gc = parseFloat(document.getElementById('nutri-calc-gc')?.value) || 16;
    var mlg = peso * (1 - gc / 100);
    var imc = peso / Math.pow(altura / 100, 2);

    var badgeImc = document.getElementById('nutri-imc-mlg-badge');
    if (badgeImc) badgeImc.textContent = 'IMC: ' + imc.toFixed(1) + ' • MLG: ' + mlg.toFixed(1) + ' kg';

    var formulas = [
      {
        id: 'mifflin', nome: 'Mifflin-St Jeor', rec: 'Padrão Ouro Geral',
        kcal: Math.round(sexo === 'M' ? (10 * peso + 6.25 * altura - 5 * idade + 5) : (10 * peso + 6.25 * altura - 5 * idade - 161))
      },
      {
        id: 'harris', nome: 'Harris-Benedict', rec: 'Clássica / Ativos',
        kcal: Math.round(sexo === 'M' ? (66.47 + 13.75 * peso + 5.0 * altura - 6.75 * idade) : (655.1 + 9.56 * peso + 1.85 * altura - 4.68 * idade))
      },
      {
        id: 'cunningham', nome: 'Cunningham (MLG)', rec: 'Atletas & Hipertrofia',
        kcal: Math.round(500 + 22 * mlg)
      },
      {
        id: 'katch', nome: 'Katch-McArdle (MLG)', rec: 'Composição Corporal',
        kcal: Math.round(370 + 21.6 * mlg)
      },
      {
        id: 'tinsley', nome: 'Tinsley (Peso)', rec: 'Treino de Força',
        kcal: Math.round(24.8 * peso + 10)
      },
      {
        id: 'fao', nome: 'FAO / OMS', rec: 'Populacional',
        kcal: Math.round(sexo === 'M' ? (15.057 * peso + 692.2) : (14.818 * peso + 486.6))
      }
    ];

    var gridTmb = document.getElementById('nutri-lista-formulas-tmb');
    var tmbEscolhida = formulas.find(function (f) { return f.id === estadoCalcNutri.formulaTmbId; }) || formulas[0];

    if (gridTmb) {
      gridTmb.innerHTML = formulas.map(function (f) {
        var sel = f.id === tmbEscolhida.id;
        return (
          '<div class="nutri-tmb-item ' + (sel ? 'selecionada' : '') + '">' +
            '<div class="nutri-tmb-item-topo"><strong>' + f.nome + '</strong><span class="badge-tmb-rec">' + f.rec + '</span></div>' +
            '<div class="nutri-tmb-item-rodape">' +
              '<span class="nutri-tmb-valor">' + f.kcal + ' kcal</span>' +
              '<button type="button" class="btn-usar-tmb ' + (sel ? 'ativo' : '') + '" data-usar-tmb-id="' + f.id + '">' + (sel ? 'Selecionada ✓' : 'Usar') + '</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var badgeTmb = document.getElementById('nutri-tmb-selecionada-badge');
    if (badgeTmb) badgeTmb.textContent = 'TMB Ativa: ' + tmbEscolhida.nome + ' (' + tmbEscolhida.kcal + ' kcal)';

    // Métodos de GET
    var naf = parseFloat(document.getElementById('nutri-get-naf')?.value) || 1.55;
    var inj = parseFloat(document.getElementById('nutri-get-injuria')?.value) || 1.0;
    var getNaf = Math.round(tmbEscolhida.kcal * naf * inj);

    var metsBase = parseFloat(document.getElementById('nutri-mets-base')?.value) || 1.2;
    var metsVal = parseFloat(document.getElementById('nutri-mets-valor')?.value) || 6.0;
    var metsMin = parseFloat(document.getElementById('nutri-mets-min')?.value) || 60;
    var metsFreq = parseFloat(document.getElementById('nutri-mets-freq')?.value) || 5;
    var gastoTreinoDia = Math.round(((metsVal * 3.5 * peso) / 200) * metsMin * (metsFreq / 7));
    var getMets = Math.round(tmbEscolhida.kcal * metsBase + gastoTreinoDia);

    var bolsoKcalKg = parseFloat(document.getElementById('nutri-bolso-kcalkg')?.value) || 32;
    var getBolso = Math.round(peso * bolsoKcalKg);

    if (document.getElementById('nutri-res-get-naf')) document.getElementById('nutri-res-get-naf').textContent = getNaf + ' kcal';
    if (document.getElementById('nutri-mets-detalhe')) document.getElementById('nutri-mets-detalhe').textContent = 'Treino: +' + gastoTreinoDia + ' kcal/dia';
    if (document.getElementById('nutri-res-get-mets')) document.getElementById('nutri-res-get-mets').textContent = getMets + ' kcal';
    if (document.getElementById('nutri-bolso-peso-usado')) document.getElementById('nutri-bolso-peso-usado').textContent = 'Base: ' + peso.toFixed(1) + ' kg';
    if (document.getElementById('nutri-res-get-bolso')) document.getElementById('nutri-res-get-bolso').textContent = getBolso + ' kcal';

    var getAtivo = estadoCalcNutri.metodoGetId === 'mets' ? getMets : (estadoCalcNutri.metodoGetId === 'bolso' ? getBolso : getNaf);
    var deltaObj = parseFloat(document.getElementById('nutri-meta-objetivo')?.value) || 0;
    var metaKcalFinal = Math.max(1000, Math.round(getAtivo + deltaObj));

    var protKg = parseFloat(document.getElementById('nutri-macro-prot-kg')?.value) || 2.0;
    var gordKg = parseFloat(document.getElementById('nutri-macro-gord-kg')?.value) || 0.8;

    var protG = Math.round(peso * protKg);
    var gordG = Math.round(peso * gordKg);
    var carbG = Math.max(0, Math.round((metaKcalFinal - (protG * 4 + gordG * 9)) / 4));

    estadoCalcNutri.ultimosMacrosCalculados = { kcal: metaKcalFinal, prot: protG, gord: gordG, carb: carbG };

    if (document.getElementById('nutri-prescricao-kcal-final')) document.getElementById('nutri-prescricao-kcal-final').textContent = metaKcalFinal + ' kcal';
    if (document.getElementById('nutri-prescricao-prot')) document.getElementById('nutri-prescricao-prot').textContent = protG + ' g';
    if (document.getElementById('nutri-prescricao-gord')) document.getElementById('nutri-prescricao-gord').textContent = gordG + ' g';
    if (document.getElementById('nutri-prescricao-carb')) document.getElementById('nutri-prescricao-carb').textContent = carbG + ' g';
  }

  function alternarAbaInternaDoPaciente(stepId) {
    document.querySelectorAll('#nutri-paciente-hub-view .nutri-pac-step-btn').forEach(function (b) {
      b.classList.toggle('ativo', b.dataset.pacStep === stepId);
    });
    document.querySelectorAll('#nutri-paciente-hub-view .nutri-pac-step-pane').forEach(function (p) {
      p.classList.toggle('hidden', p.id !== stepId);
    });

    if (stepId === 'pac-step-diario-orcamento') {
      moverDiarioParaPaciente();
    } else if (stepId === 'pac-step-calculo-dieta') {
      atualizarCalculosTmbGetDoPaciente();
    } else if (stepId === 'pac-step-prescricao-pdf') {
      salvarDiaAtualNoDiario();
      renderizarPreviaPrescricaoESubstituicoes();
    } else if (stepId === 'pac-step-proximas-consultas') {
      renderizarCalculadoraRetornoPaciente();
    }
  }

  function abrirProntuarioDoPaciente(idPac) {
    var lista = lerPacientes();
    var pac = lista.find(function (p) { return p.id === idPac; });
    if (!pac) return;

    pacienteAtivoId = pac.id;
    document.getElementById('nutri-home-pacientes-view')?.classList.add('hidden');
    document.getElementById('nutri-paciente-hub-view')?.classList.remove('hidden');

    // Sincroniza campos da aba 2 com os dados do paciente
    var ultAval = (pac.avaliacoes && pac.avaliacoes.length > 0) ? pac.avaliacoes[pac.avaliacoes.length - 1] : null;
    if (document.getElementById('nutri-calc-sexo')) document.getElementById('nutri-calc-sexo').value = pac.sexo || 'M';
    if (document.getElementById('nutri-calc-idade')) document.getElementById('nutri-calc-idade').value = pac.idade || 30;
    if (document.getElementById('nutri-calc-altura')) document.getElementById('nutri-calc-altura').value = pac.altura || 175;
    if (document.getElementById('nutri-calc-peso')) document.getElementById('nutri-calc-peso').value = ultAval ? ultAval.peso : 75;
    if (document.getElementById('nutri-calc-gc')) document.getElementById('nutri-calc-gc').value = ultAval && ultAval.gc ? ultAval.gc : 16;

    atualizarCabecalhoEKpisPaciente(pac);
    alternarAbaInternaDoPaciente('pac-step-visao-geral');
  }

  // 6. Gerador de Dieta Equilibrada (Priorizando Anamnese + Frutas P/M/G + Sincronização Instantânea)
  var CATALOGO_GERADOR = {
    pao_frances: { nome: 'Pão Francês', termos: ['pao frances', 'pao de sal', 'pao'], prot100: 8.0, gord100: 3.1, carb100: 58.6, kcal100: 300, tipo: 'inteiro', pesoUnidade: 50, minUnidades: 1, maxUnidades: 3, papel: 'carb_lanche', slots: ['cafe_manha', 'cafe_tarde'] },
    pao_integral: { nome: 'Pão de Forma Integral', termos: ['pao integral', 'pao de forma'], prot100: 9.4, gord100: 3.7, carb100: 49.9, kcal100: 253, tipo: 'inteiro', pesoUnidade: 25, minUnidades: 2, maxUnidades: 5, papel: 'carb_lanche', slots: ['cafe_manha', 'cafe_tarde', 'colacao'] },
    tapioca_goma: { nome: 'Goma de Tapioca', termos: ['tapioca', 'crepioca'], prot100: 0.0, gord100: 0.0, carb100: 54.0, kcal100: 216, tipo: 'granel', minG: 30, maxG: 140, papel: 'carb_lanche', slots: ['cafe_manha', 'cafe_tarde'] },
    cuscuz_milho: { nome: 'Cuscuz de Milho Cozido', termos: ['cuscuz'], prot100: 2.2, gord100: 0.7, carb100: 25.3, kcal100: 113, tipo: 'granel', minG: 50, maxG: 260, papel: 'carb_lanche', slots: ['cafe_manha', 'cafe_tarde'] },
    aveia_flocos: { nome: 'Aveia em Flocos', termos: ['aveia', 'farelo de aveia'], prot100: 13.9, gord100: 8.5, carb100: 66.6, kcal100: 394, tipo: 'granel', minG: 23, maxG: 75, papel: 'fibra_carb', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    granola_sem_acucar: { nome: 'Granola Tradicional', termos: ['granola'], prot100: 10.2, gord100: 12.0, carb100: 64.0, kcal100: 405, tipo: 'granel', minG: 23, maxG: 70, papel: 'fibra_carb', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    ovo_inteiro: { nome: 'Ovo Inteiro Cozido/Mexido', termos: ['ovo', 'ovos', 'omelete'], prot100: 13.0, gord100: 9.5, carb100: 1.1, kcal100: 146, tipo: 'inteiro', pesoUnidade: 50, minUnidades: 1, maxUnidades: 4, papel: 'prot_gord_lanche', slots: ['cafe_manha', 'cafe_tarde', 'ceia'] },
    queijo_minas: { nome: 'Queijo Minas Frescal', termos: ['queijo', 'queijo minas', 'mussarela'], prot100: 17.4, gord100: 20.2, carb100: 3.2, kcal100: 264, tipo: 'granel', minG: 20, maxG: 75, papel: 'prot_gord_lanche', slots: ['cafe_manha', 'cafe_tarde', 'ceia'] },
    requeijao_light: { nome: 'Requeijão Light', termos: ['requeijao', 'cottage', 'ricota'], prot100: 11.5, gord100: 11.0, carb100: 3.5, kcal100: 160, tipo: 'granel', minG: 15, maxG: 30, papel: 'gord_lanche', slots: ['cafe_manha', 'cafe_tarde', 'colacao', 'ceia'] },
    pasta_amendoim: { nome: 'Pasta de Amendoim Integral', termos: ['pasta de amendoim', 'amendoim'], prot100: 25.0, gord100: 50.0, carb100: 15.0, kcal100: 600, tipo: 'granel', minG: 10, maxG: 35, papel: 'gord_lanche', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    leite_desnatado: { nome: 'Leite Desnatado', termos: ['leite', 'leite desnatado'], prot100: 3.1, gord100: 0.1, carb100: 4.9, kcal100: 33, tipo: 'liquido', minG: 100, maxG: 260, papel: 'liquido_lacteo', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    iogurte_natural: { nome: 'Iogurte Natural Desnatado', termos: ['iogurte'], prot100: 4.1, gord100: 0.3, carb100: 5.7, kcal100: 42, tipo: 'liquido', minG: 100, maxG: 260, papel: 'liquido_lacteo', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    whey_protein: { nome: 'Whey Protein Concentrado', termos: ['whey', 'whey protein'], prot100: 80.0, gord100: 5.0, carb100: 8.0, kcal100: 397, tipo: 'granel', minG: 15, maxG: 60, papel: 'prot_magra_lanche', slots: ['cafe_manha', 'colacao', 'cafe_tarde', 'ceia'] },
    frango_desfiado: { nome: 'Peito de Frango Desfiado Cozido', termos: ['frango desfiado'], prot100: 31.5, gord100: 2.5, carb100: 0.0, kcal100: 155, tipo: 'granel', minG: 30, maxG: 180, papel: 'prot_magra_lanche', slots: ['cafe_manha', 'cafe_tarde'] },
    banana_prata: { nome: 'Banana Prata', termos: ['banana'], prot100: 1.3, gord100: 0.1, carb100: 26.0, kcal100: 98, tipo: 'fruta_pmg', tamanhos: { P: 55, M: 75, G: 100 }, papel: 'fruta', slots: ['cafe_manha', 'colacao', 'cafe_tarde'] },
    mamao_papaia: { nome: 'Mamão Papaia', termos: ['mamao'], prot100: 0.5, gord100: 0.1, carb100: 10.4, kcal100: 40, tipo: 'fruta_pmg', tamanhos: { P: 100, M: 140, G: 185 }, papel: 'fruta', slots: ['cafe_manha', 'colacao', 'cafe_tarde'] },
    maca_fuji: { nome: 'Maçã com Casca', termos: ['maca', 'pera'], prot100: 0.3, gord100: 0.2, carb100: 15.2, kcal100: 56, tipo: 'fruta_pmg', tamanhos: { P: 90, M: 130, G: 170 }, papel: 'fruta', slots: ['cafe_manha', 'colacao', 'cafe_tarde'] },
    arroz_branco: { nome: 'Arroz Branco Cozido', termos: ['arroz', 'arroz branco'], prot100: 2.5, gord100: 0.2, carb100: 28.1, kcal100: 128, tipo: 'granel', minG: 40, maxG: 450, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    batata_inglesa: { nome: 'Batata Inglesa Cozida', termos: ['batata', 'batata inglesa'], prot100: 1.2, gord100: 0.1, carb100: 18.5, kcal100: 80, tipo: 'granel', minG: 80, maxG: 520, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    batata_doce: { nome: 'Batata-Doce Cozida', termos: ['batata doce', 'batata-doce'], prot100: 0.6, gord100: 0.1, carb100: 18.4, kcal100: 77, tipo: 'granel', minG: 70, maxG: 480, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    mandioca_cozida: { nome: 'Mandioca / Aipim Cozida', termos: ['mandioca', 'aipim', 'macaxeira'], prot100: 0.6, gord100: 0.3, carb100: 30.1, kcal100: 125, tipo: 'granel', minG: 60, maxG: 360, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    inhame_cozido: { nome: 'Inhame / Cará Cozido', termos: ['inhame', 'cara'], prot100: 1.5, gord100: 0.2, carb100: 23.2, kcal100: 101, tipo: 'granel', minG: 70, maxG: 420, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    macarrao_cozido: { nome: 'Macarrão Cozido', termos: ['macarrao', 'massa'], prot100: 3.4, gord100: 0.5, carb100: 26.5, kcal100: 124, tipo: 'granel', minG: 60, maxG: 380, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    arroz_integral: { nome: 'Arroz Integral Cozido', termos: ['arroz integral'], prot100: 2.6, gord100: 1.0, carb100: 25.8, kcal100: 124, tipo: 'granel', minG: 40, maxG: 450, papel: 'carb_refeicao', slots: ['almoco', 'jantar'] },
    feijao_carioca: { nome: 'Feijão Carioca Cozido', termos: ['feijao', 'feijao carioca'], prot100: 4.8, gord100: 0.5, carb100: 13.6, kcal100: 76, tipo: 'granel', minG: 40, maxG: 220, papel: 'leguminosa', slots: ['almoco', 'jantar'] },
    feijao_preto: { nome: 'Feijão Preto Cozido', termos: ['feijao preto'], prot100: 4.5, gord100: 0.5, carb100: 14.0, kcal100: 77, tipo: 'granel', minG: 40, maxG: 220, papel: 'leguminosa', slots: ['almoco', 'jantar'] },
    lentilha_cozida: { nome: 'Lentilha Cozida', termos: ['lentilha', 'grao de bico'], prot100: 6.3, gord100: 0.5, carb100: 16.3, kcal100: 93, tipo: 'granel', minG: 40, maxG: 220, papel: 'leguminosa', slots: ['almoco', 'jantar'] },
    frango_grelhado: { nome: 'Peito de Frango Grelhado', termos: ['frango', 'peito de frango', 'file de frango'], prot100: 32.0, gord100: 2.5, carb100: 0.0, kcal100: 159, tipo: 'granel', minG: 40, maxG: 320, papel: 'prot_refeicao', slots: ['almoco', 'jantar', 'cafe_tarde'] },
    patinho_grelhado: { nome: 'Patinho Moído Grelhado', termos: ['carne', 'patinho', 'alcatra', 'bife'], prot100: 35.9, gord100: 7.3, carb100: 0.0, kcal100: 219, tipo: 'granel', minG: 40, maxG: 300, papel: 'prot_refeicao', slots: ['almoco', 'jantar'] },
    tilapia_grelhada: { nome: 'Filé de Tilápia Grelhado', termos: ['peixe', 'tilapia', 'salmao'], prot100: 26.0, gord100: 2.7, carb100: 0.0, kcal100: 128, tipo: 'granel', minG: 50, maxG: 320, papel: 'prot_refeicao', slots: ['almoco', 'jantar'] },
    azeite_oliva: { nome: 'Azeite de Oliva Extra Virgem', termos: ['azeite'], prot100: 0.0, gord100: 100.0, carb100: 0.0, kcal100: 884, tipo: 'granel', minG: 0, maxG: 30, papel: 'gord_refeicao', slots: ['almoco', 'jantar'] },

    // Vegetais e Hortaliças (TACO • piso mínimo 50g e teto 100g)
    alface_crespa: { nome: 'Alface Crespa Crua', termos: ['alface', 'alface crespa', 'salada'], prot100: 1.3, gord100: 0.2, carb100: 1.7, kcal100: 14, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    alface_americana: { nome: 'Alface Americana Crua', termos: ['alface americana'], prot100: 0.6, gord100: 0.1, carb100: 1.7, kcal100: 10, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    rucula_crua: { nome: 'Rúcula Crua', termos: ['rucula', 'salada de rucula'], prot100: 1.8, gord100: 0.1, carb100: 2.2, kcal100: 17, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    agriao_cru: { nome: 'Agrião Cru', termos: ['agriao'], prot100: 2.7, gord100: 0.2, carb100: 2.3, kcal100: 22, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    acelga_crua: { nome: 'Acelga Crua', termos: ['acelga'], prot100: 1.4, gord100: 0.1, carb100: 4.6, kcal100: 25, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    couve_manteiga: { nome: 'Couve-Manteiga Crua', termos: ['couve', 'couve manteiga', 'couve-manteiga'], prot100: 2.9, gord100: 0.5, carb100: 4.3, kcal100: 33, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    espinafre_vapor: { nome: 'Espinafre Cru', termos: ['espinafre'], prot100: 2.0, gord100: 0.2, carb100: 2.6, kcal100: 20, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    repolho_branco: { nome: 'Repolho Branco Cru', termos: ['repolho', 'repolho branco'], prot100: 0.9, gord100: 0.1, carb100: 3.9, kcal100: 20, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    repolho_roxo: { nome: 'Repolho Roxo Cru', termos: ['repolho roxo'], prot100: 1.9, gord100: 0.1, carb100: 7.2, kcal100: 37, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    brocolis_cozido: { nome: 'Brócolis Cozido', termos: ['brocolis'], prot100: 2.1, gord100: 0.5, carb100: 4.4, kcal100: 31, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    couve_flor: { nome: 'Couve-Flor Cozida', termos: ['couve flor', 'couve-flor'], prot100: 1.2, gord100: 0.3, carb100: 3.9, kcal100: 23, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    tomate_cru: { nome: 'Tomate Cru', termos: ['tomate', 'tomate salada'], prot100: 1.1, gord100: 0.2, carb100: 3.1, kcal100: 19, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    pepino_cru: { nome: 'Pepino Cru', termos: ['pepino'], prot100: 0.9, gord100: 0.0, carb100: 2.0, kcal100: 12, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    abobrinha_cozida: { nome: 'Abobrinha Italiana Cozida', termos: ['abobrinha', 'abobrinha italiana'], prot100: 1.1, gord100: 0.2, carb100: 3.0, kcal100: 18, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    chuchu_cozido: { nome: 'Chuchu Cozido', termos: ['chuchu'], prot100: 0.4, gord100: 0.0, carb100: 4.8, kcal100: 21, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    berinjela_cozida: { nome: 'Berinjela Cozida', termos: ['berinjela'], prot100: 0.7, gord100: 0.1, carb100: 4.5, kcal100: 22, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    cenoura_cozida: { nome: 'Cenoura Cozida', termos: ['cenoura', 'cenoura cozida'], prot100: 0.8, gord100: 0.2, carb100: 6.7, kcal100: 32, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    cenoura_crua: { nome: 'Cenoura Crua', termos: ['cenoura crua', 'cenoura ralada'], prot100: 1.3, gord100: 0.2, carb100: 7.7, kcal100: 38, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    beterraba_cozida: { nome: 'Beterraba Cozida', termos: ['beterraba', 'beterraba cozida'], prot100: 1.3, gord100: 0.1, carb100: 7.2, kcal100: 35, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    vagem_cozida: { nome: 'Vagem Cozida', termos: ['vagem'], prot100: 1.8, gord100: 0.2, carb100: 5.3, kcal100: 30, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    quiabo_cozido: { nome: 'Quiabo Cozido', termos: ['quiabo'], prot100: 1.9, gord100: 0.3, carb100: 6.4, kcal100: 36, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    abobora_cabotia: { nome: 'Abóbora Cabotiá Cozida', termos: ['abobora', 'abobora cabotia', 'moranga'], prot100: 1.4, gord100: 0.7, carb100: 10.8, kcal100: 55, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    pimentao_verde: { nome: 'Pimentão Verde Cru', termos: ['pimentao', 'pimentao verde'], prot100: 1.1, gord100: 0.2, carb100: 4.9, kcal100: 26, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] },
    rabanete_cru: { nome: 'Rabanete Cru', termos: ['rabanete'], prot100: 1.4, gord100: 0.1, carb100: 2.7, kcal100: 17, tipo: 'granel', minG: 50, maxG: 100, papel: 'vegetal_refeicao', slots: ['almoco', 'jantar'] }
  };

  function analisarAnamneseDoPaciente() {
    var pac = obterPacienteAtivo();
    var anam = (pac && pac.anamneseCompleta) ? pac.anamneseCompleta : {};
    var prefBruto = anam.preferencias || 'Pão francês, ovos, arroz, feijão, frango, banana e aveia.';
    var aversBruto = [anam.alergias, anam.aversoes].filter(function (x) { return x && !/nenhuma/i.test(x); }).join(' • ');

    var prefNorm = normalizarTextoTaco(prefBruto);
    var aversNorm = normalizarTextoTaco(aversBruto);
    var preferidos = [];
    var nomesPref = [];
    var bloqueados = [];

    Object.keys(CATALOGO_GERADOR).forEach(function (k) {
      var it = CATALOGO_GERADOR[k];
      var ehBloq = it.termos.some(function (t) { return aversNorm && new RegExp('\\b' + t + 's?\\b', 'i').test(aversNorm); });
      if (ehBloq) { bloqueados.push(k); return; }

      var ehPref = it.termos.some(function (t) { return prefNorm && new RegExp('\\b' + t + 's?\\b', 'i').test(prefNorm); });
      if (ehPref) {
        preferidos.push(k);
        nomesPref.push(it.nome);
      }
    });

    return {
      paciente: pac,
      textoPref: prefBruto,
      textoAvers: aversBruto,
      preferidos: preferidos,
      nomesPreferidos: nomesPref,
      bloqueados: bloqueados
    };
  }

  function renderizarBarraPreferenciasAnamnese() {
    var cardDiario = document.getElementById('card-diario-refeicoes');
    if (!cardDiario) return;

    var emNutri = !!cardDiario.closest('#tab-nutricionista');
    var barra = document.getElementById('barra-preferencias-anamnese-diario');

    if (!emNutri) {
      if (barra) barra.style.setProperty('display', 'none', 'important');
      return;
    }

    if (!barra) {
      barra = document.createElement('div');
      barra.id = 'barra-preferencias-anamnese-diario';
      barra.className = 'barra-preferencias-anamnese';
    }

    var tabelaContainer = listaRefeicoesBody ? listaRefeicoesBody.closest('.tabela-container') : null;
    if (tabelaContainer && tabelaContainer.parentNode && barra.parentNode !== tabelaContainer.parentNode) {
      tabelaContainer.parentNode.insertBefore(barra, tabelaContainer);
    }
    barra.style.setProperty('display', 'flex', 'important');

    var analise = analisarAnamneseDoPaciente();
    var pillsHtml = analise.nomesPreferidos.length > 0
      ? analise.nomesPreferidos.map(function (n) { return '<span class="pill-pref-item"><i>★</i> ' + n + '</span>'; }).join('')
      : '<span style="font-size:0.76rem; color:#9ca3af;">Nenhum alimento preferido cadastrado na anamnese.</span>';

    var aversHtml = analise.textoAvers
      ? '<span class="pill-aversao-item">🚫 Evitar: ' + analise.textoAvers + '</span>'
      : '';

    var boxAberto = document.getElementById('box-edicao-rapida-pref') &&
      !document.getElementById('box-edicao-rapida-pref').classList.contains('hidden');

    barra.innerHTML =
      '<div class="pref-anamnese-lista-wrap">' +
        '<span class="pref-anamnese-titulo">⭐ Prioridade da Anamnese:</span>' +
        pillsHtml + aversHtml +
      '</div>' +
      '<button type="button" id="btn-abrir-edicao-rapida-pref" class="btn-editar-pref-rapido">✏️ Editar Preferidos</button>' +
      '<div id="box-edicao-rapida-pref" class="box-edicao-rapida-pref' + (boxAberto ? '' : ' hidden') + '">' +
        '<input type="text" id="input-rapido-pref-anamnese" value="' + (analise.textoPref || '').replace(/"/g, '&quot;') + '">' +
        '<button type="button" id="btn-salvar-rapido-pref-anamnese" class="btn-nutri-primario" style="padding:6px 12px; font-size:0.76rem;">✓ Salvar na Anamnese</button>' +
      '</div>';
  }

  function escolherItemComRotacao(papel, slot, padroes, analise, rot) {
    var prefs = analise.preferidos.filter(function (k) {
      var it = CATALOGO_GERADOR[k];
      return it && it.papel === papel && it.slots.indexOf(slot) !== -1;
    });
    var resto = padroes.filter(function (k) {
      return analise.bloqueados.indexOf(k) === -1 && prefs.indexOf(k) === -1;
    });
    var fila = prefs.concat(resto);
    return fila.length > 0 ? fila[rot % fila.length] : padroes[0];
  }

  function montarTemplateSlot(slot, analise, rot, metaG) {
    var lista = [];
    if (slot === 'cafe_manha') {
      lista.push(escolherItemComRotacao('carb_lanche', 'cafe_manha', ['pao_frances', 'tapioca_goma', 'pao_integral', 'cuscuz_milho'], analise, rot));
      if (metaG >= 8) lista.push(escolherItemComRotacao('prot_gord_lanche', 'cafe_manha', ['ovo_inteiro', 'queijo_minas'], analise, rot));
      lista.push(escolherItemComRotacao('liquido_lacteo', 'cafe_manha', ['leite_desnatado', 'iogurte_natural'], analise, rot));
      lista.push(escolherItemComRotacao('fruta', 'cafe_manha', ['banana_prata', 'mamao_papaia', 'maca_fuji'], analise, rot));
      lista.push(escolherItemComRotacao('fibra_carb', 'cafe_manha', ['aveia_flocos', 'granola_sem_acucar'], analise, rot));
      lista.push(escolherItemComRotacao('prot_magra_lanche', 'cafe_manha', ['whey_protein', 'frango_desfiado'], analise, rot));
    } else if (slot === 'cafe_tarde' || slot === 'colacao') {
      lista.push(escolherItemComRotacao('carb_lanche', 'cafe_tarde', ['pao_frances', 'pao_integral', 'tapioca_goma', 'cuscuz_milho'], analise, rot));
      if (metaG >= 9) lista.push(escolherItemComRotacao('prot_gord_lanche', 'cafe_tarde', ['ovo_inteiro', 'queijo_minas'], analise, rot));
      lista.push(escolherItemComRotacao('prot_magra_lanche', 'cafe_tarde', ['frango_desfiado', 'whey_protein'], analise, rot));
      lista.push(escolherItemComRotacao('fruta', 'cafe_tarde', ['banana_prata', 'maca_fuji', 'mamao_papaia'], analise, rot));
      lista.push(escolherItemComRotacao('fibra_carb', 'cafe_tarde', ['aveia_flocos', 'granola_sem_acucar'], analise, rot));
      if (metaG >= 10) lista.push(escolherItemComRotacao('gord_lanche', 'cafe_tarde', ['requeijao_light', 'pasta_amendoim'], analise, rot));
    } else if (slot === 'almoco' || slot === 'jantar') {
      var protP = escolherItemComRotacao('prot_refeicao', slot, ['frango_grelhado', 'patinho_grelhado', 'tilapia_grelhada'], analise, rot);
      if (metaG <= 7 && protP === 'patinho_grelhado') protP = 'frango_grelhado';

      var listaVegetais = [
        'brocolis_cozido',
        'alface_crespa',
        'cenoura_cozida',
        'tomate_cru',
        'abobrinha_cozida',
        'couve_manteiga',
        'couve_flor',
        'pepino_cru',
        'beterraba_cozida',
        'chuchu_cozido',
        'vagem_cozida',
        'rucula_crua',
        'acelga_crua',
        'repolho_branco',
        'berinjela_cozida',
        'quiabo_cozido',
        'abobora_cabotia',
        'espinafre_vapor'
      ];

      lista.push(escolherItemComRotacao('carb_refeicao', slot, ['arroz_branco', 'batata_inglesa', 'macarrao_cozido', 'arroz_integral'], analise, rot));
      lista.push(escolherItemComRotacao('leguminosa', slot, ['feijao_carioca', 'feijao_preto', 'lentilha_cozida'], analise, rot));
      lista.push(protP);
      lista.push(escolherItemComRotacao('vegetal_refeicao', slot, listaVegetais, analise, rot));
      lista.push('azeite_oliva');
    } else {
      lista.push(escolherItemComRotacao('liquido_lacteo', 'ceia', ['iogurte_natural', 'leite_desnatado'], analise, rot));
      lista.push(escolherItemComRotacao('fibra_carb', 'ceia', ['aveia_flocos', 'granola_sem_acucar'], analise, rot));
      lista.push(escolherItemComRotacao('prot_magra_lanche', 'ceia', ['whey_protein'], analise, rot));
      if (metaG >= 8) lista.push(escolherItemComRotacao('gord_lanche', 'ceia', ['pasta_amendoim', 'requeijao_light'], analise, rot));
    }
    return lista.filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  }

  function calcularGramaturasRefeicao(chaves, metaP, metaG, metaC, analise) {
    var metaKcal = Math.round(metaP * 4 + metaG * 9 + metaC * 4);
    var MIN_GRAMAS_AVEIA = 23; // Mínimo prático (~1,5 col. sopa): evita 0,5 ou 1 col. sopa avulsa

    var itens = chaves.map(function (k) {
      return Object.assign({ chave: k, gramas: 0, ehPreferido: analise.preferidos.indexOf(k) !== -1 }, CATALOGO_GERADOR[k]);
    });

    var pRest = metaP, gRest = metaG, cRest = metaC;
    var itemPaoIntegral = itens.find(function (it) { return it.chave === 'pao_integral'; });

    // 1. Aloca primeiro os itens inteiros (mínimo 2 fatias = 50g de Pão de Forma), frutas, líquidos e porção habitual de vegetais
    itens.forEach(function (it) {
      if (it.tipo === 'inteiro') {
        var unids = 1;
        if (it.chave === 'ovo_inteiro') {
          var gOvo = (it.pesoUnidade / 100) * it.gord100;
          unids = Math.max(0, Math.min(3, Math.floor((gRest * 0.82) / gOvo)));
        } else if (it.chave === 'pao_frances') {
          unids = cRest >= 95 ? 2 : 1;
        } else if (it.chave === 'pao_integral') {
          if (cRest >= 85) unids = 3;
          else unids = 2;
        }
        it.gramas = unids * it.pesoUnidade;
        pRest -= (it.gramas / 100) * it.prot100;
        gRest -= (it.gramas / 100) * it.gord100;
        cRest -= (it.gramas / 100) * it.carb100;
      } else if (it.tipo === 'fruta_pmg') {
        if (cRest <= 18) it.gramas = it.tamanhos.P;
        else if (cRest <= 34) it.gramas = it.tamanhos.M;
        else it.gramas = it.tamanhos.G;
        pRest -= (it.gramas / 100) * it.prot100;
        gRest -= (it.gramas / 100) * it.gord100;
        cRest -= (it.gramas / 100) * it.carb100;
      } else if (it.tipo === 'liquido') {
        it.gramas = (cRest >= 28 && gRest >= 2) ? 160 : 120;
        pRest -= (it.gramas / 100) * it.prot100;
        gRest -= (it.gramas / 100) * it.gord100;
        cRest -= (it.gramas / 100) * it.carb100;
      } else if (it.papel === 'vegetal_refeicao') {
        var porcaoHab = Math.round(((it.minG || 50) + (it.maxG || 80)) / 2);
        it.gramas = porcaoHab;
        pRest -= (it.gramas / 100) * it.prot100;
        gRest -= (it.gramas / 100) * it.gord100;
        cRest -= (it.gramas / 100) * it.carb100;
      }
    });

    // 2. Aloca itens a granel com base nos macros restantes (já descontando o vegetal)
    itens.forEach(function (it) {
      if (it.tipo !== 'granel' || it.papel === 'vegetal_refeicao') return;
      if (it.papel === 'leguminosa') {
        it.gramas = Math.max(0, Math.min(130, Math.round(Math.max(0, cRest * 0.22) / (it.carb100 / 100))));
      } else if (it.papel === 'fibra_carb') {
        var gIdealFibra = Math.round(Math.max(0, cRest * 0.7) / Math.max(0.05, it.carb100 / 100));
        if (itemPaoIntegral && gIdealFibra < MIN_GRAMAS_AVEIA) {
          it.gramas = 0;
        } else {
          it.gramas = gIdealFibra >= MIN_GRAMAS_AVEIA ? Math.min(it.maxG, gIdealFibra) : 0;
        }
      } else if (it.papel === 'carb_refeicao' || it.papel === 'carb_lanche') {
        it.gramas = Math.max(0, Math.min(it.maxG, Math.round(Math.max(0, cRest * 0.65) / Math.max(0.05, it.carb100 / 100))));
      } else if (it.papel === 'prot_refeicao' || it.papel === 'prot_magra_lanche') {
        it.gramas = Math.max(0, Math.min(it.maxG, Math.round(Math.max(0, pRest * 0.78) / Math.max(0.1, it.prot100 / 100))));
      } else {
        it.gramas = Math.max(0, Math.min(it.maxG, Math.round(Math.max(0, gRest * 0.5) / Math.max(0.1, it.gord100 / 100))));
      }
    });

    function custo(lista) {
      var tP = 0, tG = 0, tC = 0;
      lista.forEach(function (it) {
        var f = it.gramas / 100;
        tP += f * it.prot100; tG += f * it.gord100; tC += f * it.carb100;
      });
      var dP = tP - metaP, dG = tG - metaG, dC = tC - metaC;
      var dK = (tP * 4 + tG * 9 + tC * 4) - metaKcal;
      return (dP * dP * (dP > 0.4 ? 45 : 8)) +
             (dG * dG * (dG > 0.4 ? 65 : 10)) +
             (dC * dC * (dC > 0.4 ? 45 : 7)) +
             (dK * dK * (dK > 3 ? 8 : 0.4));
    }

    // Otimizador que equilibra granel/líquidos, fatias de pão de forma (2, 3, 4, 5 fatias) e porte da fruta (P, M, G), mantendo a porção habitual do vegetal
    function refinarEquilibrioMacros(permitirAveia) {
      var ajustaveis = itens.filter(function (it) {
        if (it.papel === 'vegetal_refeicao') return false;
        if (!permitirAveia && it.papel === 'fibra_carb') return false;
        return it.tipo === 'granel' || it.tipo === 'liquido';
      });
      var frutas = itens.filter(function (it) { return it.tipo === 'fruta_pmg'; });
      var paesFatia = itens.filter(function (it) { return it.chave === 'pao_integral'; });

      [10, 5, 1].forEach(function (passo) {
        for (var iter = 0; iter < 140; iter++) {
          var melhorou = false;
          var errAtual = custo(itens);

          // 1. Testa ajustar fatias de Pão de Forma (garantindo mínimo de 2 fatias = 50g, permitindo 2, 3, 4, 5 fatias)
          for (var pIdx = 0; pIdx < paesFatia.length; pIdx++) {
            var pao = paesFatia[pIdx];
            var passoFatia = pao.pesoUnidade;
            var minG = (pao.minUnidades || 2) * passoFatia;
            var maxG = (pao.maxUnidades || 5) * passoFatia;

            if (pao.gramas + passoFatia <= maxG) {
              pao.gramas += passoFatia;
              if (custo(itens) + 0.001 < errAtual) { errAtual = custo(itens); melhorou = true; continue; }
              pao.gramas -= passoFatia;
            }
            if (pao.gramas - passoFatia >= minG) {
              pao.gramas -= passoFatia;
              if (custo(itens) + 0.001 < errAtual) { errAtual = custo(itens); melhorou = true; continue; }
              pao.gramas += passoFatia;
            }
          }

          // 2. Testa alternar o porte da Fruta entre P, M e G para absorver sobras de carboidratos
          for (var fIdx = 0; fIdx < frutas.length; fIdx++) {
            var fr = frutas[fIdx];
            var opcoesPorte = [fr.tamanhos.P, fr.tamanhos.M, fr.tamanhos.G];
            var gOriginalFruta = fr.gramas;
            for (var tIdx = 0; tIdx < opcoesPorte.length; tIdx++) {
              if (opcoesPorte[tIdx] === fr.gramas) continue;
              fr.gramas = opcoesPorte[tIdx];
              if (custo(itens) + 0.001 < errAtual) {
                errAtual = custo(itens);
                gOriginalFruta = fr.gramas;
                melhorou = true;
              } else {
                fr.gramas = gOriginalFruta;
              }
            }
          }

          // 3. Ajusta alimentos a granel e líquidos
          for (var i = 0; i < ajustaveis.length; i++) {
            var item = ajustaveis[i];
            var maxItemG = item.maxG || 350;
            var minItemG = 0;

            if (item.gramas + passo <= maxItemG) {
              item.gramas += passo;
              if (custo(itens) + 0.001 < errAtual) { errAtual = custo(itens); melhorou = true; continue; }
              item.gramas -= passo;
            }
            if (item.gramas - passo >= minItemG) {
              item.gramas -= passo;
              if (custo(itens) + 0.001 < errAtual) { errAtual = custo(itens); melhorou = true; continue; }
              item.gramas += passo;
            }
          }
          if (!melhorou) break;
        }
      });
    }

    // 1ª Passada de equilíbrio
    refinarEquilibrioMacros(true);

    // Verifica se a Aveia/Granola ficou em quantidade insignificante (< 23g / < 1,5 col. sopa)
    var cortouAveiaPequena = false;
    itens.forEach(function (it) {
      if (it.papel === 'fibra_carb' && it.gramas > 0 && it.gramas < MIN_GRAMAS_AVEIA) {
        it.gramas = 0;
        cortouAveiaPequena = true;
      }
      if (it.chave === 'pao_integral' && it.gramas < 50) {
        it.gramas = 50;
        cortouAveiaPequena = true;
      }
    });

    if (cortouAveiaPequena) {
      refinarEquilibrioMacros(false);
    }

    return itens
      .filter(function (it) {
        if (it.papel === 'fibra_carb') return Math.round(it.gramas) >= MIN_GRAMAS_AVEIA;
        return Math.round(it.gramas) >= 3;
      })
      .map(function (it) {
        var gFinal = Math.round(it.gramas);
        var f = gFinal / 100;
        var p = Number((it.prot100 * f).toFixed(1));
        var g = Number((it.gord100 * f).toFixed(1));
        var c = Number((it.carb100 * f).toFixed(1));
        var kcal = Math.round(p * 4 + g * 9 + c * 4);
        return {
          nome: it.nome,
          gramas: gFinal,
          medidaCaseira: formatarMedidaCaseiraGlobal(it.nome, gFinal),
          preferidoAnamnese: it.ehPreferido,
          prot: p,
          gord: g,
          carb: c,
          kcal: kcal
        };
      });
  }

  function gerarDietaCompletaDoDia() {
    if (!Array.isArray(estadoRefeicoes) || estadoRefeicoes.length === 0) return;

    // Respeita 100% os macros travados (fixo_prot, fixo_gord, fixo_carb) e redistribui apenas os livres
    recalcularSobrasAposConclusao();

    var analise = analisarAnamneseDoPaciente();
    var qtd = estadoRefeicoes.length;
    var mapaSlots = qtd === 4
      ? [
          { titulo: 'Café da Manhã', slot: 'cafe_manha' },
          { titulo: 'Almoço', slot: 'almoco' },
          { titulo: 'Café da Tarde', slot: 'cafe_tarde' },
          { titulo: 'Jantar', slot: 'jantar' }
        ]
      : [
          { titulo: 'Café da Manhã', slot: 'cafe_manha' },
          { titulo: 'Colação / Lanche da Manhã', slot: 'colacao' },
          { titulo: 'Almoço', slot: 'almoco' },
          { titulo: 'Café da Tarde', slot: 'cafe_tarde' },
          { titulo: 'Jantar', slot: 'jantar' },
          { titulo: 'Ceia / Lanche Noturno', slot: 'ceia' }
        ];

    estadoRefeicoes.forEach(function (ref, idx) {
      var mP = Math.max(5, Number(ref.prot) || 35);
      var mG = Math.max(3, Number(ref.gord) || 10);
      var mC = Math.max(5, Number(ref.carb) || 50);

      var info = mapaSlots[idx] || { titulo: 'Refeição ' + (idx + 1), slot: 'cafe_tarde' };
      var chaves = montarTemplateSlot(info.slot, analise, contadorRotacaoDieta + (info.slot === 'jantar' ? 1 : 0), mG);

      ref.alimentos = calcularGramaturasRefeicao(chaves, mP, mG, mC, analise);
      ref.tituloTradicional = info.titulo;
    });

    contadorRotacaoDieta += 1;

    // Renderiza nativamente e chama salvarDiaAtualNoDiario() -> atualiza o Orçamento Semanal na mesma hora!
    renderizarLinhasRefeicoes(estadoRefeicoes);
    salvarDiaAtualNoDiario();
    renderizarBarraPreferenciasAnamnese();
  }
  
  // Ponte oficial para o Assistente Seu Juca (Área Gratuita) usar o mesmo motor nutricional e salvar no Diário
  window.__nlMotorDietaInteligente = {
    getEstadoRefeicoes: function () {
      return Array.isArray(estadoRefeicoes) ? estadoRefeicoes : [];
    },
    gerarRefeicaoIsolada: function (mealIndex, slot, tituloTradicional, rotacao) {
      if ((!Array.isArray(estadoRefeicoes) || estadoRefeicoes.length === 0) && typeof inicializarEstadoSemanal === 'function') {
        inicializarEstadoSemanal();
      }
      if (!Array.isArray(estadoRefeicoes) || !estadoRefeicoes[mealIndex]) return null;

      var ref = estadoRefeicoes[mealIndex];
      if ((Number(ref.prot) || 0) <= 0 && (Number(ref.gord) || 0) <= 0 && (Number(ref.carb) || 0) <= 0) {
        recalcularSobrasAposConclusao();
      }

      var mP = Math.max(5, Number(ref.prot) || 35);
      var mG = Math.max(3, Number(ref.gord) || 10);
      var mC = Math.max(5, Number(ref.carb) || 50);

      var analiseNeutra = { preferidos: [], bloqueados: [] };
      var chaves = montarTemplateSlot(slot, analiseNeutra, rotacao || 0, mG);
      var alimentosCalculados = calcularGramaturasRefeicao(chaves, mP, mG, mC, analiseNeutra);

      ref.alimentos = alimentosCalculados;
      if (tituloTradicional) ref.tituloTradicional = tituloTradicional;

      renderizarLinhasRefeicoes(estadoRefeicoes);
      salvarDiaAtualNoDiario();
      return alimentosCalculados;
    },
    calcularRefeicaoComAlimentosUsuario: function (mealIndex, slot, tituloTradicional, textoDigitado) {
      if ((!Array.isArray(estadoRefeicoes) || estadoRefeicoes.length === 0) && typeof inicializarEstadoSemanal === 'function') {
        inicializarEstadoSemanal();
      }
      if (!Array.isArray(estadoRefeicoes) || !estadoRefeicoes[mealIndex]) return null;

      var ref = estadoRefeicoes[mealIndex];
      if ((Number(ref.prot) || 0) <= 0 && (Number(ref.gord) || 0) <= 0 && (Number(ref.carb) || 0) <= 0) {
        recalcularSobrasAposConclusao();
      }

      var mP = Math.max(5, Number(ref.prot) || 35);
      var mG = Math.max(3, Number(ref.gord) || 10);
      var mC = Math.max(5, Number(ref.carb) || 50);

      var termosUsuario = String(textoDigitado || '')
        .split(/[,;\n+]+|\be\b/i)
        .map(function (s) { return normalizarTextoTaco(s); })
        .filter(function (s) { return s.length >= 2; });

      var chavesEncontradas = [];
      var extrasNaoCatalogados = [];
      var todasChaves = Object.keys(CATALOGO_GERADOR);

      termosUsuario.forEach(function (termo) {
        var chaveMatch = null;

        if (/\bfrango\b/.test(termo) && !/grelhado/.test(termo) && (slot === 'cafe_manha' || slot === 'cafe_tarde' || slot === 'colacao')) {
          chaveMatch = 'frango_desfiado';
        } else if (/cafe\s+com\s+leite/.test(termo)) {
          chaveMatch = 'leite_desnatado';
        } else {
          // 1º tenta correspondência exata (ex: "pao integral" antes de "pao")
          todasChaves.forEach(function (k) {
            if (chaveMatch) return;
            if (CATALOGO_GERADOR[k].termos.indexOf(termo) !== -1) chaveMatch = k;
          });
          // 2º tenta correspondência parcial
          if (!chaveMatch) {
            todasChaves.forEach(function (k) {
              if (chaveMatch) return;
              var bateu = CATALOGO_GERADOR[k].termos.some(function (t) {
                return termo.indexOf(t) !== -1 || t.indexOf(termo) !== -1;
              });
              if (bateu) chaveMatch = k;
            });
          }
        }

        if (chaveMatch) {
          if (chavesEncontradas.indexOf(chaveMatch) === -1) {
            chavesEncontradas.push(chaveMatch);
          }
        } else {
          var nomeCap = termo.charAt(0).toUpperCase() + termo.slice(1);
          extrasNaoCatalogados.push({
            nome: nomeCap,
            gramas: 80,
            medidaCaseira: formatarMedidaCaseiraGlobal(nomeCap, 80),
            preferidoAnamnese: false,
            prot: 4.0,
            gord: 2.0,
            carb: 14.0,
            kcal: 90
          });
        }
      });

      if (chavesEncontradas.length === 0 && extrasNaoCatalogados.length === 0) {
        return null;
      }

      var analiseNeutra = { preferidos: [], bloqueados: [] };
      var alimentosCalculados = chavesEncontradas.length > 0
        ? calcularGramaturasRefeicao(chavesEncontradas, mP, mG, mC, analiseNeutra)
        : [];

      var listaFinal = alimentosCalculados.concat(extrasNaoCatalogados);
      ref.alimentos = listaFinal;
      if (tituloTradicional) ref.tituloTradicional = tituloTradicional;

      renderizarLinhasRefeicoes(estadoRefeicoes);
      salvarDiaAtualNoDiario();
      return listaFinal;
    },
    isRefeicaoConcluida: function (mealIndex) {
      if (!Array.isArray(estadoRefeicoes) || !estadoRefeicoes[mealIndex]) return false;
      return Boolean(estadoRefeicoes[mealIndex].concluida);
    },
    concluirRefeicaoIsolada: function (mealIndex) {
      if (!Array.isArray(estadoRefeicoes) || !estadoRefeicoes[mealIndex]) return false;
      var ref = estadoRefeicoes[mealIndex];

      // Se já estiver concluída, reabre a refeição, destrava os macros e redistribui o saldo
      if (ref.concluida) {
        ref.concluida = false;
        ref.fixo_prot = false;
        ref.fixo_gord = false;
        ref.fixo_carb = false;

        if (typeof recalcularSobrasAposConclusao === 'function') {
          recalcularSobrasAposConclusao();
        }
        renderizarLinhasRefeicoes(estadoRefeicoes);
        salvarDiaAtualNoDiario();
        return false;
      }

      // Caso contrário, conclui, trava os macros consumidos e redistribui a diferença
      var somaP = 0, somaG = 0, somaC = 0;
      (ref.alimentos || []).forEach(function (it) {
        somaP += Number(it.prot) || 0;
        somaG += Number(it.gord) || 0;
        somaC += Number(it.carb) || 0;
      });

      ref.prot = Math.round(somaP);
      ref.gord = Math.round(somaG);
      ref.carb = Math.round(somaC);
      ref.concluida = true;
      ref.fixo_prot = true;
      ref.fixo_gord = true;
      ref.fixo_carb = true;

      if (typeof recalcularSobrasAposConclusao === 'function') {
        recalcularSobrasAposConclusao();
      }
      renderizarLinhasRefeicoes(estadoRefeicoes);
      salvarDiaAtualNoDiario();
      return true;
    },
    todasRefeicoesConcluidas: function () {
      if (!Array.isArray(estadoRefeicoes) || estadoRefeicoes.length === 0) return false;
      return estadoRefeicoes.every(function (r) {
        return Boolean(r && r.concluida);
      });
    },
    capturarSnapshotConcluidas: function () {
      if (!Array.isArray(estadoRefeicoes)) return [];
      var lista = [];
      estadoRefeicoes.forEach(function (r, idx) {
        if (r && r.concluida) {
          lista.push({
            index: idx,
            prot: Math.round(Number(r.prot) || 0),
            gord: Math.round(Number(r.gord) || 0),
            carb: Math.round(Number(r.carb) || 0),
            alimentos: Array.isArray(r.alimentos) ? JSON.parse(JSON.stringify(r.alimentos)) : [],
            nome: r.nome,
            titulo: r.titulo,
            tituloTradicional: r.tituloTradicional
          });
        }
      });
      return lista;
    },
    restaurarConcluidasAposMudancaQtd: function (snapshot) {
      if (!Array.isArray(estadoRefeicoes)) return;

      // Corrige eventuais nomes numéricos residuais ("37", "26", "29" -> "Refeição 1", etc.)
      estadoRefeicoes.forEach(function (r, idx) {
        if (!r) return;
        if (r.nome && /^\s*\d+\s*$/.test(String(r.nome))) r.nome = 'Refeição ' + (idx + 1);
        if (r.titulo && /^\s*\d+\s*$/.test(String(r.titulo))) r.titulo = 'Refeição ' + (idx + 1);
      });

      if (Array.isArray(snapshot) && snapshot.length > 0) {
        var mapa = {};
        snapshot.forEach(function (item) { mapa[item.index] = item; });

        estadoRefeicoes.forEach(function (r, idx) {
          if (!r) return;
          var salvo = mapa[idx];
          if (salvo) {
            r.prot = salvo.prot;
            r.gord = salvo.gord;
            r.carb = salvo.carb;
            r.alimentos = salvo.alimentos;
            r.concluida = true;
            r.fixo_prot = true;
            r.fixo_gord = true;
            r.fixo_carb = true;
            if (salvo.nome && !/^\s*\d+\s*$/.test(String(salvo.nome))) r.nome = salvo.nome;
            if (salvo.titulo && !/^\s*\d+\s*$/.test(String(salvo.titulo))) r.titulo = salvo.titulo;
            if (salvo.tituloTradicional) r.tituloTradicional = salvo.tituloTradicional;
          } else {
            r.concluida = false;
            r.fixo_prot = false;
            r.fixo_gord = false;
            r.fixo_carb = false;
          }
        });

        // Recalcula e divide SOMENTE o saldo restante entre as refeições destravadas
        if (typeof recalcularSobrasAposConclusao === 'function') {
          recalcularSobrasAposConclusao();
        }
      }

      renderizarLinhasRefeicoes(estadoRefeicoes);
      salvarDiaAtualNoDiario();
    },
    completarDiaNoOrcamentoSemanal: function (onConcluidoCallback) {
      salvarDiaAtualNoDiario();

      var tabDieta = document.getElementById('tab-dieta');
      if (!tabDieta) return;

      // Captura a data (dd/mm) atualmente aberta no cabeçalho do Diário Alimentar (ex: "21/11")
      var cardDiario = document.getElementById('card-diario-refeicoes') || tabDieta;
      var matchData = (cardDiario.textContent || '').match(/(\d{2}\/\d{2})/);
      var dataAlvo = matchData ? matchData[1] : null;

      // Navega para a aba "3. Orçamento Calórico"
      var btnAbaOrcamento = Array.from(
        tabDieta.querySelectorAll('button, .step-pill, .tab-pill, [data-step]')
      ).find(function (el) {
        return /orçamento\s+calórico/i.test(el.textContent || '');
      });

      if (btnAbaOrcamento) {
        btnAbaOrcamento.click();
      }

      // Aguarda a renderização da tabela semanal, localiza o dia e aciona o botão nativo "✓ Completar Dia"
      setTimeout(function () {
        var linhasSemana = Array.from(tabDieta.querySelectorAll('table tbody tr'));
        var linhaDia = null;

        if (dataAlvo) {
          linhaDia = linhasSemana.find(function (tr) {
            return (tr.textContent || '').indexOf(dataAlvo) !== -1;
          });
        }
        if (!linhaDia) {
          linhaDia = linhasSemana.find(function (tr) {
            return /\bHOJE\b/i.test(tr.textContent || '');
          });
        }

        if (linhaDia) {
          var btnCompletarDia = Array.from(linhaDia.querySelectorAll('button')).find(function (b) {
            return /completar\s+dia/i.test(b.textContent || '');
          });
          if (btnCompletarDia) {
            btnCompletarDia.click();
          }
        }

        if (typeof onConcluidoCallback === 'function') {
          onConcluidoCallback();
        }
      }, 90);
    }
  };

  // 7. Aba 4: Prévia da Prescrição, Lista de Substituição Ampla (TACO) e Impressão PDF A4
  var GRUPOS_SUBSTITUICAO_TACO = [
    {
      id: 'carb_almoco_jantar',
      tituloGrupo: 'Carboidratos (Almoço & Jantar)',
      macroBase: 'carb',
      rotuloMacro: 'Carboidratos',
      padraoNome: 'Arroz Branco Cozido',
      padraoGramas: 120,
      regexDetector: /arroz|macarr[ãa]o|massa|espaguete|batata|mandioca|aipim|macaxeira|inhame|car[áa]|mandioquinha|baroa|polenta|milho/i,
      opcoes: [
        { nome: 'Arroz Branco Cozido', prot100: 2.5, gord100: 0.2, carb100: 28.1, kcal100: 128 },
        { nome: 'Arroz Integral Cozido', prot100: 2.6, gord100: 1.0, carb100: 25.8, kcal100: 124 },
        { nome: 'Batata Inglesa Cozida', prot100: 1.2, gord100: 0.1, carb100: 18.5, kcal100: 80 },
        { nome: 'Batata-Doce Cozida', prot100: 0.6, gord100: 0.1, carb100: 18.4, kcal100: 77 },
        { nome: 'Macarrão Cozido', prot100: 3.4, gord100: 0.5, carb100: 26.5, kcal100: 124 },
        { nome: 'Mandioca / Aipim Cozido', prot100: 0.6, gord100: 0.3, carb100: 30.1, kcal100: 125 },
        { nome: 'Batata Baroa / Mandioquinha', prot100: 0.9, gord100: 0.2, carb100: 18.9, kcal100: 80 },
        { nome: 'Inhame / Cará Cozido', prot100: 1.5, gord100: 0.2, carb100: 23.2, kcal100: 97 },
        { nome: 'Milho Verde Cozido', prot100: 3.2, gord100: 1.0, carb100: 21.0, kcal100: 106 }
      ]
    },
    {
      id: 'paes_matinais_lanches',
      tituloGrupo: 'Pães, Tapioca & Base de Lanches',
      macroBase: 'carb',
      rotuloMacro: 'Carboidratos',
      padraoNome: 'Pão Francês',
      padraoGramas: 50,
      regexDetector: /p[ãa]o|tapioca|crepioca|cuscuz|torrada|bisnaguinha|rap10|wrap/i,
      opcoes: [
        { nome: 'Pão Francês', prot100: 8.0, gord100: 3.1, carb100: 58.6, kcal100: 300 },
        { nome: 'Pão de Forma Integral', prot100: 9.4, gord100: 3.7, carb100: 49.9, kcal100: 253 },
        { nome: 'Pão de Forma Tradicional', prot100: 8.3, gord100: 3.5, carb100: 51.5, kcal100: 269 },
        { nome: 'Goma de Tapioca Hidratada', prot100: 0.1, gord100: 0.0, carb100: 54.0, kcal100: 216 },
        { nome: 'Cuscuz de Milho Cozido', prot100: 2.2, gord100: 0.7, carb100: 25.3, kcal100: 113 },
        { nome: 'Aveia em Flocos', prot100: 13.9, gord100: 8.5, carb100: 66.6, kcal100: 394 }
      ]
    },
    {
      id: 'cereais_fibras',
      tituloGrupo: 'Cereais & Fibras Matinais',
      macroBase: 'carb',
      rotuloMacro: 'Carboidratos',
      padraoNome: 'Aveia em Flocos',
      padraoGramas: 30,
      regexDetector: /aveia|granola|farelo|cereal|flocos de milho/i,
      opcoes: [
        { nome: 'Aveia em Flocos', prot100: 13.9, gord100: 8.5, carb100: 66.6, kcal100: 394 },
        { nome: 'Granola Tradicional sem Açúcar', prot100: 10.2, gord100: 12.0, carb100: 64.0, kcal100: 405 },
        { nome: 'Cuscuz de Milho Cozido', prot100: 2.2, gord100: 0.7, carb100: 25.3, kcal100: 113 },
        { nome: 'Pão de Forma Integral', prot100: 9.4, gord100: 3.7, carb100: 49.9, kcal100: 253 },
        { nome: 'Banana Prata', prot100: 1.3, gord100: 0.1, carb100: 26.0, kcal100: 98 }
      ]
    },
    {
      id: 'leguminosas_graos',
      tituloGrupo: 'Leguminosas (Feijões & Grãos)',
      macroBase: 'carb',
      rotuloMacro: 'Carboidratos',
      padraoNome: 'Feijão Carioca Cozido',
      padraoGramas: 100,
      regexDetector: /feij[ãa]o|lentilha|gr[ãa]o[- ]de[- ]bico|ervilha|soja/i,
      opcoes: [
        { nome: 'Feijão Carioca Cozido', prot100: 4.8, gord100: 0.5, carb100: 13.6, kcal100: 76 },
        { nome: 'Feijão Preto Cozido', prot100: 4.5, gord100: 0.5, carb100: 14.0, kcal100: 77 },
        { nome: 'Lentilha Cozida', prot100: 6.3, gord100: 0.5, carb100: 16.3, kcal100: 93 },
        { nome: 'Grão-de-Bico Cozido', prot100: 7.5, gord100: 2.6, carb100: 21.2, kcal100: 130 },
        { nome: 'Ervilha Cozida', prot100: 4.6, gord100: 0.4, carb100: 11.2, kcal100: 67 }
      ]
    },
    {
      id: 'carnes_proteinas_principais',
      tituloGrupo: 'Carnes, Aves & Peixes (Almoço & Jantar)',
      macroBase: 'prot',
      rotuloMacro: 'Proteínas',
      padraoNome: 'Peito de Frango Grelhado',
      padraoGramas: 120,
      regexDetector: /frango grelhado|peito de frango|fil[ée] de frango|sobrecoxa|coxa de frango|patinho|carne|alcatra|cox[ãa]o|mignon|ac[ée]m|bife|lombo|su[íi]no|til[áa]pia|peixe|salm[ãa]o|merluza|sardinha/i,
      opcoes: [
        { nome: 'Peito de Frango Grelhado', prot100: 32.0, gord100: 2.5, carb100: 0.0, kcal100: 159 },
        { nome: 'Patinho Moído Grelhado', prot100: 35.9, gord100: 7.3, carb100: 0.0, kcal100: 219 },
        { nome: 'Coxão Mole / Alcatra Grelhada', prot100: 32.4, gord100: 8.9, carb100: 0.0, kcal100: 210 },
        { nome: 'Filé de Tilápia Grelhado', prot100: 26.0, gord100: 2.7, carb100: 0.0, kcal100: 128 },
        { nome: 'Lombo Suíno Assado Magro', prot100: 35.7, gord100: 6.4, carb100: 0.0, kcal100: 210 },
        { nome: 'Sobrecoxa de Frango sem Pele', prot100: 25.5, gord100: 9.8, carb100: 0.0, kcal100: 190 },
        { nome: 'Atum Sólido em Água', prot100: 26.2, gord100: 1.0, carb100: 0.0, kcal100: 114 },
        { nome: 'Ovo Inteiro Cozido/Mexido', prot100: 13.0, gord100: 9.5, carb100: 1.1, kcal100: 146 }
      ]
    },
    {
      id: 'ovos_queijos_prot_lanche',
      tituloGrupo: 'Ovos, Queijos & Proteínas de Lanche',
      macroBase: 'prot',
      rotuloMacro: 'Proteínas',
      padraoNome: 'Ovo Inteiro Cozido/Mexido',
      padraoGramas: 100,
      regexDetector: /\bovo\b|\bovos\b|omelete|clara|queijo|minas|cottage|ricota|mu[çc]arela|mussarela|frango desfiado|atum|whey/i,
      opcoes: [
        { nome: 'Ovo Inteiro Cozido/Mexido', prot100: 13.0, gord100: 9.5, carb100: 1.1, kcal100: 146 },
        { nome: 'Clara de Ovo Cozida', prot100: 11.0, gord100: 0.2, carb100: 0.7, kcal100: 49 },
        { nome: 'Peito de Frango Desfiado', prot100: 31.5, gord100: 2.5, carb100: 0.0, kcal100: 155 },
        { nome: 'Queijo Minas Frescal', prot100: 17.4, gord100: 20.2, carb100: 3.2, kcal100: 264 },
        { nome: 'Queijo Cottage / Ricota Fresca', prot100: 12.5, gord100: 6.0, carb100: 3.6, kcal100: 118 },
        { nome: 'Atum Sólido em Água', prot100: 26.2, gord100: 1.0, carb100: 0.0, kcal100: 114 },
        { nome: 'Whey Protein Concentrado', prot100: 80.0, gord100: 5.0, carb100: 8.0, kcal100: 397 }
      ]
    },
    {
      id: 'laticinios_leites_iogurtes',
      tituloGrupo: 'Leites & Iogurtes',
      macroBase: 'kcal',
      rotuloMacro: 'Equivalência Energética',
      padraoNome: 'Leite Desnatado',
      padraoGramas: 200,
      regexDetector: /\bleite\b|iogurte|coalhada|kefir/i,
      opcoes: [
        { nome: 'Leite Desnatado', prot100: 3.1, gord100: 0.1, carb100: 4.9, kcal100: 33 },
        { nome: 'Iogurte Natural Desnatado', prot100: 4.1, gord100: 0.3, carb100: 5.7, kcal100: 42 },
        { nome: 'Leite Semidesnatado', prot100: 3.1, gord100: 1.6, carb100: 4.7, kcal100: 46 },
        { nome: 'Iogurte Natural Integral', prot100: 4.1, gord100: 3.0, carb100: 4.6, kcal100: 62 },
        { nome: 'Leite Integral', prot100: 3.0, gord100: 3.2, carb100: 4.7, kcal100: 60 }
      ]
    },
    {
      id: 'frutas_frescas_pmg',
      tituloGrupo: 'Frutas Frescas (Unidades P / M / G)',
      macroBase: 'carb',
      rotuloMacro: 'Carboidratos',
      padraoNome: 'Banana Prata',
      padraoGramas: 75,
      regexDetector: /banana|ma[çc][ãa]|p[êe]ra|laranja|mam[ãa]o|tangerina|mexerica|ponkan|goiaba|kiwi|manga|p[êe]ssego|ameixa|abacaxi|melancia|mel[ãa]o|morango|uva/i,
      opcoes: [
        { nome: 'Banana Prata', prot100: 1.3, gord100: 0.1, carb100: 26.0, kcal100: 98 },
        { nome: 'Maçã com Casca', prot100: 0.3, gord100: 0.2, carb100: 15.2, kcal100: 56 },
        { nome: 'Mamão Papaia', prot100: 0.5, gord100: 0.1, carb100: 10.4, kcal100: 40 },
        { nome: 'Pêra Crua', prot100: 0.6, gord100: 0.2, carb100: 14.0, kcal100: 53 },
        { nome: 'Laranja Pera', prot100: 1.0, gord100: 0.1, carb100: 8.9, kcal100: 37 },
        { nome: 'Tangerina / Mexerica Ponkan', prot100: 0.8, gord100: 0.1, carb100: 9.6, kcal100: 38 },
        { nome: 'Goiaba Vermelha com Casca', prot100: 1.1, gord100: 0.4, carb100: 13.0, kcal100: 54 },
        { nome: 'Kiwi Fresco', prot100: 1.3, gord100: 0.6, carb100: 11.5, kcal100: 51 },
        { nome: 'Manga Palmer', prot100: 0.4, gord100: 0.2, carb100: 19.4, kcal100: 72 },
        { nome: 'Abacaxi Pérola', prot100: 0.9, gord100: 0.1, carb100: 12.3, kcal100: 48 },
        { nome: 'Melancia / Melão', prot100: 0.8, gord100: 0.0, carb100: 8.0, kcal100: 32 },
        { nome: 'Morango Fresco', prot100: 0.9, gord100: 0.3, carb100: 6.8, kcal100: 30 }
      ]
    },
    {
      id: 'gorduras_oleaginosas',
      tituloGrupo: 'Gorduras Boas, Azeite & Oleaginosas',
      macroBase: 'gord',
      rotuloMacro: 'Gorduras',
      padraoNome: 'Azeite de Oliva Extra Virgem',
      padraoGramas: 8,
      regexDetector: /azeite|manteiga|pasta de amendoim|amendoim|castanha|nozes|abacate|avocado|requeij[ãa]o|chia|linha[çc]a|coco/i,
      opcoes: [
        { nome: 'Azeite de Oliva Extra Virgem', prot100: 0.0, gord100: 100.0, carb100: 0.0, kcal100: 884 },
        { nome: 'Pasta de Amendoim Integral', prot100: 25.0, gord100: 50.0, carb100: 15.0, kcal100: 600 },
        { nome: 'Castanha-de-Caju / Pará', prot100: 16.5, gord100: 54.0, carb100: 22.0, kcal100: 600 },
        { nome: 'Abacate Fresco', prot100: 1.2, gord100: 8.4, carb100: 6.0, kcal100: 96 },
        { nome: 'Requeijão Light', prot100: 11.5, gord100: 11.0, carb100: 3.5, kcal100: 160 },
        { nome: 'Semente de Chia / Linhaça', prot100: 15.0, gord100: 31.0, carb100: 42.0, kcal100: 490 },
        { nome: 'Manteiga sem Sal', prot100: 0.4, gord100: 82.4, carb100: 0.1, kcal100: 726 }
      ]
    }
  ];

  function construirCardsSubstituicaoCompleta() {
    var analise = analisarAnamneseDoPaciente();
    var aversNorm = normalizarTextoTaco(analise.textoAvers || '');

    // 1. Coleta todos os alimentos reais prescritos no Diário do paciente
    var itensPrescritosPorGrupo = {};
    if (Array.isArray(estadoRefeicoes)) {
      estadoRefeicoes.forEach(function (ref) {
        (ref.alimentos || []).forEach(function (alim) {
          if (!alim || !alim.nome) return;
          var g = Math.max(1, Math.round(Number(alim.gramas || alim.quantidade || 100)));

          for (var i = 0; i < GRUPOS_SUBSTITUICAO_TACO.length; i++) {
            var grp = GRUPOS_SUBSTITUICAO_TACO[i];
            if (grp.regexDetector.test(alim.nome)) {
              var chaveUnica = grp.id + '__' + normalizarTextoTaco(alim.nome);
              // Mantém a maior porção prescrita daquele alimento como referência do card
              if (!itensPrescritosPorGrupo[chaveUnica] || g > itensPrescritosPorGrupo[chaveUnica].gramas) {
                itensPrescritosPorGrupo[chaveUnica] = {
                  grupo: grp,
                  nome: alim.nome,
                  gramas: g,
                  prot: Number(alim.prot || 0),
                  gord: Number(alim.gord || 0),
                  carb: Number(alim.carb || 0),
                  kcal: Number(alim.kcal || 0),
                  doDiario: true
                };
              }
              break;
            }
          }
        });
      });
    }

    // 2. Garante que todos os 9 grupos alimentares estejam representados na Lista de Substituições
    var listaBaseCards = Object.values(itensPrescritosPorGrupo);
    GRUPOS_SUBSTITUICAO_TACO.forEach(function (grp) {
      var jaTemGrupo = listaBaseCards.some(function (c) { return c.grupo.id === grp.id; });
      if (!jaTemGrupo) {
        var opPadrao = grp.opcoes.find(function (o) { return o.nome === grp.padraoNome; }) || grp.opcoes[0];
        var f = grp.padraoGramas / 100;
        listaBaseCards.push({
          grupo: grp,
          nome: opPadrao.nome,
          gramas: grp.padraoGramas,
          prot: opPadrao.prot100 * f,
          gord: opPadrao.gord100 * f,
          carb: opPadrao.carb100 * f,
          kcal: opPadrao.kcal100 * f,
          doDiario: false
        });
      }
    });

    // 3. Calcula as gramaturas equivalentes e medidas caseiras para cada opção do grupo
    return listaBaseCards.map(function (itemRef) {
      var grp = itemRef.grupo;
      var mKey = grp.macroBase; // 'carb', 'prot', 'gord' ou 'kcal'
      var valorAlvo = Math.max(2, Number(itemRef[mKey]) || 10);

      // Se por algum motivo o item tiver 0 no macro principal, calcula pela opção padrão do grupo
      if (valorAlvo <= 2) {
        var opRefCat = grp.opcoes.find(function (o) {
          return normalizarTextoTaco(o.nome) === normalizarTextoTaco(itemRef.nome);
        }) || grp.opcoes[0];
        valorAlvo = Math.max(3, (opRefCat[mKey + '100'] * itemRef.gramas) / 100);
      }

      var unidadeMacro = mKey === 'kcal' ? ' kcal' : 'g ' + (mKey === 'prot' ? 'Prot' : (mKey === 'gord' ? 'Gord' : 'Carb'));
      var medRef = formatarMedidaCaseiraGlobal(itemRef.nome, itemRef.gramas);

      var equivalentes = grp.opcoes
        .filter(function (op) {
          if (normalizarTextoTaco(op.nome) === normalizarTextoTaco(itemRef.nome)) return false;
          // Filtra alergias / aversões cadastradas na Anamnese
          if (aversNorm) {
            var pal = normalizarTextoTaco(op.nome).split(/\s+/)[0];
            if (pal.length >= 3 && new RegExp('\\b' + pal + 's?\\b', 'i').test(aversNorm)) return false;
          }
          return true;
        })
        .map(function (op) {
          var densidade100 = Number(op[mKey + '100']) || 10;
          var gramasBrutas = (valorAlvo / densidade100) * 100;

          // Arredondamento prático nutricional (5g em 5g, ou 1g para azeite/gorduras concentradas)
          var gramasEq = gramasBrutas < 18
            ? Math.max(2, Math.round(gramasBrutas))
            : Math.max(5, Math.round(gramasBrutas / 5) * 5);

          // Se for fruta com tamanhos P, M e G, exibe o peso real e a classificação P/M/G
          var medEq = formatarMedidaCaseiraGlobal(op.nome, gramasEq);
          var kcalEq = Math.round((op.kcal100 * gramasEq) / 100);

          return {
            nome: op.nome,
            gramas: gramasEq,
            medida: medEq,
            kcal: kcalEq
          };
        });

      return {
        tituloGrupo: grp.tituloGrupo,
        doDiario: itemRef.doDiario,
        cabecalhoItem: itemRef.gramas + 'g de ' + itemRef.nome + ' (' + medRef + ' • ~' + Math.round(valorAlvo) + unidadeMacro + ')',
        opcoes: equivalentes
      };
    });
  }

  function renderizarPreviaPrescricaoESubstituicoes() {
    var stackEl = document.getElementById('nutri-previa-refeicoes-pdf');
    var subsGrid = document.getElementById('presc-lista-substituicoes-grid');
    if (!stackEl) return;

    if (!Array.isArray(estadoRefeicoes) || estadoRefeicoes.every(function (r) { return !r.alimentos || r.alimentos.length === 0; })) {
      stackEl.innerHTML = '<div class="presc-previa-ref-card"><p class="txt-suave">Nenhum alimento adicionado ainda. Gere ou monte o cardápio na Aba 3 (Diário & Orçamento Semanal).</p></div>';
    } else {
      stackEl.innerHTML = estadoRefeicoes.map(function (r, idx) {
        var u = calcularTotaisConsumidosRefeicao(r);
        var itensHtml = (r.alimentos || []).map(function (a) {
          var med = a.medidaCaseira || formatarMedidaCaseiraGlobal(a.nome, a.gramas);
          return (
            '<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.05); font-size:0.84rem;">' +
              '<span><strong>' + Math.round(a.gramas) + 'g</strong> — ' + a.nome + ' <span style="color:#34d399; font-size:0.75rem;">(' + med + ')</span></span>' +
              '<span style="color:#9ca3af; font-size:0.8rem;">' + Math.round(a.kcal) + ' kcal (P ' + Math.round(a.prot) + 'g | G ' + Math.round(a.gord) + 'g | C ' + Math.round(a.carb) + 'g)</span>' +
            '</div>'
          );
        }).join('');

        return (
          '<div class="presc-previa-ref-card">' +
            '<div class="presc-previa-ref-topo">' +
              '<strong>' + (r.nome || ('Refeição ' + (idx + 1))) + (r.tituloTradicional ? ' • ' + r.tituloTradicional : '') + '</strong>' +
              '<span>' + Math.round(u.kcal) + ' kcal • P: ' + Math.round(u.prot) + 'g | G: ' + Math.round(u.gord) + 'g | C: ' + Math.round(u.carb) + 'g</span>' +
            '</div>' +
            '<div>' + (itensHtml || '<span class="txt-suave">Sem alimentos nesta refeição.</span>') + '</div>' +
          '</div>'
        );
      }).join('');
    }

    if (subsGrid) {
      var cardsSubs = construirCardsSubstituicaoCompleta();
      subsGrid.innerHTML = cardsSubs.map(function (card) {
        var badgeOrigem = card.doDiario
          ? '<span class="presc-sub-grupo-tag" style="background:rgba(0,196,98,0.15); color:#34d399;">' + card.tituloGrupo + ' • Do Diário</span>'
          : '<span class="presc-sub-grupo-tag">' + card.tituloGrupo + '</span>';

        var linhasOpcoes = card.opcoes.map(function (op) {
          return (
            '<li>' +
              '<span>• ' + op.nome + '</span>' +
              '<strong>' + op.gramas + 'g <small style="color:#9ca3af; font-weight:500;">(' + op.medida + ')</small></strong>' +
            '</li>'
          );
        }).join('');

        return (
          '<div class="presc-sub-card">' +
            '<div class="presc-sub-card-topo">' +
              '<strong>Para substituir: ' + card.cabecalhoItem + '</strong>' +
              badgeOrigem +
            '</div>' +
            '<ul class="presc-sub-opcoes-lista">' + linhasOpcoes + '</ul>' +
          '</div>'
        );
      }).join('');
    }
  }

  function imprimirPrescricaoPDF() {
    var areaPrint = document.getElementById('nutri-area-impressao-pdf');
    if (!areaPrint) return;
    if (areaPrint.parentElement !== document.body) document.body.appendChild(areaPrint);

    areaPrint.classList.remove('hidden');
    areaPrint.classList.add('ativo-impressao');

    var pac = obterPacienteAtivo() || { nome: 'Paciente', objetivo: 'Recomposição Corporal' };
    var prof = JSON.parse(rawGetItem(KEY_DADOS_PROFISSIONAL) || '{}');
    var metas = obterMetasPlaneamentoAtivo(dataAtivaDiario);
    var ultAval = (pac.avaliacoes && pac.avaliacoes.length > 0) ? pac.avaliacoes[pac.avaliacoes.length - 1] : null;
    var pesoPac = ultAval ? ultAval.peso : 75;
    var aguaMin = Math.round(pesoPac * 35);
    var obsClinica = (document.getElementById('presc-orientacoes-texto')?.value || '').trim();
    var incluirSubs = document.getElementById('chk-incluir-substituicoes-pdf')?.checked !== false;
    var incluirOrc = document.getElementById('chk-incluir-orcamento-pdf')?.checked !== false;

    var refHtml = estadoRefeicoes.filter(function (r) { return r.alimentos && r.alimentos.length > 0; }).map(function (r, idx) {
      var u = calcularTotaisConsumidosRefeicao(r);
      var linhas = r.alimentos.map(function (a) {
        var med = a.medidaCaseira || formatarMedidaCaseiraGlobal(a.nome, a.gramas);
        return '<tr><td><strong>' + Math.round(a.gramas) + 'g</strong> — ' + a.nome + ' (' + med + ')</td>' +
          '<td class="pdf-item-macros">' + Math.round(a.kcal) + ' kcal (P ' + Math.round(a.prot) + 'g | G ' + Math.round(a.gord) + 'g | C ' + Math.round(a.carb) + 'g)</td></tr>';
      }).join('');
      return (
        '<div class="pdf-refeicao-card">' +
          '<div class="pdf-refeicao-header">' +
            '<strong>' + (r.nome || ('Refeição ' + (idx + 1))) + (r.tituloTradicional ? ' • ' + r.tituloTradicional : '') + '</strong>' +
            '<span>' + Math.round(u.kcal) + ' kcal • P: ' + Math.round(u.prot) + 'g | G: ' + Math.round(u.gord) + 'g | C: ' + Math.round(u.carb) + 'g</span>' +
          '</div>' +
          '<table class="pdf-tabela-itens"><tbody>' + linhas + '</tbody></table>' +
        '</div>'
      );
    }).join('');

    // Bloco da Lista de Substituição Completa no PDF A4
    var subsPdfHtml = '';
    if (incluirSubs) {
      var cardsSubs = construirCardsSubstituicaoCompleta();
      var boxesHtml = cardsSubs.map(function (c) {
        var itensTxt = c.opcoes.map(function (op) {
          return '<div style="display:flex; justify-content:space-between; border-bottom:1px dotted #e5e7eb; padding:2px 0;"><span>• ' + op.nome + '</span><strong>' + op.gramas + 'g (' + op.medida + ')</strong></div>';
        }).join('');
        return (
          '<div style="border:1px solid #d1d5db; border-radius:6px; padding:7px 9px; background:#ffffff; page-break-inside:avoid;">' +
            '<div style="font-weight:800; font-size:8.5pt; color:#065f46; border-bottom:1px solid #a7f3d0; padding-bottom:3px; margin-bottom:4px;">' +
              c.tituloGrupo + '<br><span style="font-weight:600; color:#374151;">Base: ' + c.cabecalhoItem + '</span>' +
            '</div>' +
            '<div style="font-size:8pt; color:#1f2937;">' + itensTxt + '</div>' +
          '</div>'
        );
      }).join('');

      subsPdfHtml =
        '<div class="pdf-secao-extra" style="background:#ffffff !important;">' +
          '<h4>🔄 Lista de Substituição Alimentar Equivalente (Tabela TACO)</h4>' +
          '<div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:8px;">' + boxesHtml + '</div>' +
        '</div>';
    }

    // Bloco do Orçamento Semanal no PDF (se houver variação semanal configurada)
    var orcPdfHtml = '';
    if (incluirOrc && Array.isArray(estadoOrcamentoSemanal) && estadoOrcamentoSemanal.some(function (d) { return d.fixo; })) {
      var linhasSem = estadoOrcamentoSemanal.map(function (d) {
        return '<tr><td><strong>' + d.dia + '</strong> (' + d.dataCurta + ')</td><td>' + d.kcal + ' kcal</td><td>P: ' + d.prot + 'g | G: ' + d.gord + 'g | C: ' + d.carb + 'g</td></tr>';
      }).join('');
      orcPdfHtml =
        '<div class="pdf-secao-extra">' +
          '<h4>📅 Planejamento de Orçamento Calórico Semanal</h4>' +
          '<table class="pdf-tabela-itens"><tbody>' + linhasSem + '</tbody></table>' +
        '</div>';
    }

    areaPrint.innerHTML =
      '<div class="pdf-doc-header">' +
        '<div>' +
          '<h1 class="pdf-doc-titulo-principal">PRESCRIÇÃO DIETÉTICA & PLANO ALIMENTAR</h1>' +
          '<p class="pdf-doc-subtitulo">Paciente: <strong>' + pac.nome + '</strong> • Objetivo: ' + (pac.objetivo || 'Saúde') + ' • Emissão: ' + new Date().toLocaleDateString('pt-BR') + '</p>' +
        '</div>' +
        '<div class="pdf-nutri-credenciais">' +
          '<strong>' + (prof.nome || 'Nutricionista Responsável') + '</strong>' +
          '<span>' + (prof.crn || 'CRN Ativo') + ' • ' + (prof.especialidade || 'Nutrição Clínica & Esportiva') + '</span>' +
          (prof.contato ? '<br><span>' + prof.contato + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="pdf-paciente-resumo-box">' +
        '<div class="pdf-pac-kpi"><span>Peso / Composição</span><strong>' + pesoPac + ' kg' + (ultAval && ultAval.gc ? ' (' + ultAval.gc + '% GC)' : '') + '</strong></div>' +
        '<div class="pdf-pac-kpi"><span>Meta Calórica</span><strong>' + Math.round(metas.kcal) + ' kcal</strong></div>' +
        '<div class="pdf-pac-kpi"><span>Macros Diários</span><strong>P:' + Math.round(metas.prot) + 'g G:' + Math.round(metas.gord) + 'g C:' + Math.round(metas.carb) + 'g</strong></div>' +
        '<div class="pdf-pac-kpi"><span>Meta Hídrica (35ml/kg)</span><strong>' + aguaMin + ' ml/dia</strong></div>' +
      '</div>' +
      refHtml +
      orcPdfHtml +
      subsPdfHtml +
      (obsClinica ? '<div class="pdf-secao-extra"><h4>📋 Orientações Nutricionais & Conduta Clínica</h4><p style="margin:0; white-space:pre-line;">' + obsClinica + '</p></div>' : '') +
      '<div class="pdf-assinatura-rodape"><div class="pdf-assinatura-linha"></div><strong>' + (prof.nome || 'Nutricionista Responsável') + '</strong><br><span>' + (prof.crn || 'CRN Ativo') + '</span></div>';

    // Altera temporariamente o título da página para não exibir "NUTRIÇÃO LIVRE | Izaquil Junior"
    // e para que o arquivo PDF salvo já venha com o nome do paciente
    var tituloOriginal = document.title;
    document.title = 'Prescrição Dietética - ' + (pac.nome || 'Paciente');

    setTimeout(function () {
      window.print();
      setTimeout(function () {
        document.title = tituloOriginal;
      }, 500);
    }, 60);
  }

  // 8. Aba 5: Próximas Consultas, Reajuste Calórico & Central de Agendamentos e Retornos
  var estadoAbaHomeNutri = 'pacientes'; // 'pacientes' | 'agendamentos'
  var filtroStatusAgendamentosHome = 'todos';

  function obterDataIsoHojeLocal() {
    var d = new Date();
    var ano = d.getFullYear();
    var mes = String(d.getMonth() + 1).padStart(2, '0');
    var dia = String(d.getDate()).padStart(2, '0');
    return ano + '-' + mes + '-' + dia;
  }

  function somarDiasDataIso(dataIsoBase, dias) {
    var p = String(dataIsoBase || obterDataIsoHojeLocal()).split('-').map(Number);
    var d = p.length === 3 ? new Date(p[0], p[1] - 1, p[2]) : new Date();
    d.setDate(d.getDate() + (Number(dias) || 0));
    var ano = d.getFullYear();
    var mes = String(d.getMonth() + 1).padStart(2, '0');
    var dia = String(d.getDate()).padStart(2, '0');
    return ano + '-' + mes + '-' + dia;
  }

  function formatarDataIsoParaBr(dataIso) {
    if (!dataIso) return '—';
    var limpa = String(dataIso).trim();
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpa)) return limpa;
    var p = limpa.split('-');
    return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : limpa;
  }

  function normalizarParaIso(valorData) {
    if (!valorData) return '';
    var s = String(valorData).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    return s;
  }

  function calcularDiffDiasAteDataIso(dataIsoAlvo) {
    var iso = normalizarParaIso(dataIsoAlvo);
    var p = iso.split('-').map(Number);
    if (p.length !== 3) return null;
    var hoje = new Date();
    var dHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    var dAlvo = new Date(p[0], p[1] - 1, p[2]);
    return Math.round((dAlvo - dHoje) / (1000 * 60 * 60 * 24));
  }

 // Localiza com segurança os campos e botões da Aba 5 (#pac-step-proximas-consultas)
  function obterDomAbaProximasConsultas() {
    var pane = document.getElementById('pac-step-proximas-consultas');
    if (!pane) return null;

    var allButtons = Array.from(pane.querySelectorAll('button'));
    var btnSalvarAgenda = allButtons.find(function (b) {
      return b.id === 'btn-nutri-salvar-agendamento' ||
        b.id === 'btn-salvar-agendamento-retorno' ||
        /salvar\s+agendamento/i.test(b.textContent || '');
    }) || null;

    var blocos = Array.from(pane.querySelectorAll('.painel-card, .nutri-card-bloco'));
    var cardCalc = blocos.find(function (el) {
      return /calculadora\s+de\s+pr[oó]ximas\s+dietas/i.test(el.textContent || '');
    }) || blocos[0] || pane;

    var cardAgenda = btnSalvarAgenda
      ? (btnSalvarAgenda.closest('.painel-card, .nutri-card-bloco') || btnSalvarAgenda.parentElement.parentElement)
      : (blocos.find(function (el) {
          return el !== cardCalc && /agendamento\s*&\s*metas/i.test(el.textContent || '');
        }) || blocos[1] || pane);

    var inputsCalc = Array.from(cardCalc.querySelectorAll('input'));
    var acharInputPorLabel = function (lista, regex, fallbackIdx) {
      var encontrado = lista.find(function (inp) {
        var wrap = inp.closest('div, label') || inp.parentElement;
        var lbl = wrap ? (wrap.querySelector('label, small, span')?.textContent || wrap.textContent || '') : '';
        return regex.test((inp.id || '') + ' ' + (inp.name || '') + ' ' + lbl);
      });
      return encontrado || lista[fallbackIdx] || null;
    };

    var inpDietaAnterior = acharInputPorLabel(inputsCalc, /dieta\s+anterior/i, 0);
    var inpReajuste = acharInputPorLabel(inputsCalc, /reajuste/i, 1);
    var inpNovaMeta = acharInputPorLabel(inputsCalc, /nova\s+meta/i, 2);

    var inputsAgenda = cardAgenda !== cardCalc
      ? Array.from(cardAgenda.querySelectorAll('input'))
      : Array.from(pane.querySelectorAll('input')).slice(3);

    var inpDataAgenda = cardAgenda.querySelector('input[type="date"]') || inputsAgenda[0] || pane.querySelector('input[type="date"]') || null;
    var inpMetaPesoAgenda = inputsAgenda.find(function (inp) {
      return inp !== inpDataAgenda && (inp.type === 'number' || /meta|peso/i.test((inp.id || '') + ' ' + (inp.placeholder || '') + ' ' + (inp.previousElementSibling?.textContent || '')));
    }) || inputsAgenda[1] || null;
    var inpFocoAgenda = inputsAgenda.find(function (inp) {
      return inp !== inpDataAgenda && inp !== inpMetaPesoAgenda;
    }) || inputsAgenda[2] || null;

    // Localiza o visor "P: 166g | G: 66g | C: 211g" mesmo se houver <span> ou <strong> internos
    var elMacrosSugeridos = document.getElementById('nutri-retorno-macros-sugeridos') ||
      document.getElementById('nutri-ret-novos-macros');
    if (!elMacrosSugeridos) {
      var candidatosMacros = Array.from(cardCalc.querySelectorAll('strong, span, div, p')).filter(function (el) {
        var txt = (el.textContent || '').trim();
        return /P:\s*\d+\s*g\s*\|\s*G:\s*\d+\s*g\s*\|\s*C:\s*\d+\s*g/i.test(txt) && !/novos\s+macros/i.test(txt);
      });
      if (candidatosMacros.length > 0) {
        elMacrosSugeridos = candidatosMacros[candidatosMacros.length - 1];
      }
    }

    return {
      pane: pane,
      cardCalc: cardCalc,
      cardAgenda: cardAgenda,
      inpDietaAnterior: inpDietaAnterior,
      inpReajuste: inpReajuste,
      inpNovaMeta: inpNovaMeta,
      elMacrosSugeridos: elMacrosSugeridos,
      inpDataAgenda: inpDataAgenda,
      inpMetaPesoAgenda: inpMetaPesoAgenda,
      inpFocoAgenda: inpFocoAgenda,
      btnSalvarAgenda: btnSalvarAgenda
    };
  }

  function recalcularMacrosDaNovaMetaRetorno(origemCampo) {
    var dom = obterDomAbaProximasConsultas();
    var pac = obterPacienteAtivo();
    if (!dom || !pac) return null;

    var avals = Array.isArray(pac.avaliacoes) ? pac.avaliacoes : [];
    var ult = avals.length > 0 ? avals[avals.length - 1] : null;
    var pesoRef = ult && Number(ult.peso) > 0 ? Number(ult.peso) : 75;

    var rawAnt = dom.inpDietaAnterior ? String(dom.inpDietaAnterior.value).replace(',', '.').trim() : '';
    var kcalAnt = rawAnt !== '' && !isNaN(parseFloat(rawAnt))
      ? parseFloat(rawAnt)
      : (pac.dietaAtual && Number(pac.dietaAtual.kcal) > 0 ? Number(pac.dietaAtual.kcal) : 2300);

    var rawReaj = dom.inpReajuste ? String(dom.inpReajuste.value).replace(',', '.').trim() : '';
    var reajuste = (rawReaj !== '' && rawReaj !== '-' && rawReaj !== '+' && !isNaN(parseFloat(rawReaj)))
      ? parseFloat(rawReaj)
      : 0;

    var rawNova = dom.inpNovaMeta ? String(dom.inpNovaMeta.value).replace(',', '.').trim() : '';
    var novaMeta = (rawNova !== '' && !isNaN(parseFloat(rawNova)))
      ? parseFloat(rawNova)
      : Math.max(800, Math.round(kcalAnt + reajuste));

    if (origemCampo === 'novaMeta') {
      if (rawNova !== '' && !isNaN(parseFloat(rawNova))) {
        novaMeta = Math.max(800, Math.round(parseFloat(rawNova)));
        reajuste = Math.round(novaMeta - kcalAnt);
        if (dom.inpReajuste) dom.inpReajuste.value = String(reajuste);
      }
    } else if (origemCampo === 'leituraDireta') {
      if (rawNova === '' || isNaN(parseFloat(rawNova))) {
        novaMeta = Math.max(800, Math.round(kcalAnt + reajuste));
      }
    } else {
      novaMeta = Math.max(800, Math.round(kcalAnt + reajuste));
      if (dom.inpNovaMeta) dom.inpNovaMeta.value = String(novaMeta);
    }

    // Mantém Proteína e Gordura baseadas no paciente e ajusta o Carboidrato para fechar a Nova Meta Calórica
    var protG = Math.round(pesoRef * 2.1);
    var gordG = Math.round(pesoRef * 0.8);
    if (pac.dietaAtual && Number(pac.dietaAtual.prot) > 0 && Number(pac.dietaAtual.gord) > 0) {
      protG = Math.round(Number(pac.dietaAtual.prot));
      gordG = Math.round(Number(pac.dietaAtual.gord));
    }

    // Se a nova meta for muito baixa, reduz levemente a gordura (piso 0.5g/kg) para manter carboidratos mínimos viáveis
    var kcalProtGord = (protG * 4) + (gordG * 9);
    if (novaMeta - kcalProtGord < 100) {
      var gordMin = Math.round(pesoRef * 0.5);
      gordG = Math.max(gordMin, Math.floor((novaMeta - (protG * 4) - 100) / 9));
    }

    var kcalRestanteCarb = Math.max(80, novaMeta - (protG * 4 + gordG * 9));
    var carbG = Math.round(kcalRestanteCarb / 4);

    if (dom.elMacrosSugeridos) {
      dom.elMacrosSugeridos.textContent = 'P: ' + protG + 'g | G: ' + gordG + 'g | C: ' + carbG + 'g';
    }

    return {
      kcalAnterior: Math.round(kcalAnt),
      reajuste: Math.round(reajuste),
      kcal: Math.round(novaMeta),
      prot: protG,
      gord: gordG,
      carb: carbG
    };
  }

  // Ouvinte em tempo real para qualquer edição nos campos da Calculadora de Próximas Dietas
  if (!window.__listenerCalcRetornoTempoRealAtivo) {
    window.__listenerCalcRetornoTempoRealAtivo = true;
    var manipularEdicaoCalcRetorno = function (e) {
      var target = e.target;
      if (!target || !target.closest('#pac-step-proximas-consultas')) return;
      var dom = obterDomAbaProximasConsultas();
      if (!dom) return;

      if (target === dom.inpNovaMeta) {
        recalcularMacrosDaNovaMetaRetorno('novaMeta');
      } else if (target === dom.inpDietaAnterior || target === dom.inpReajuste) {
        recalcularMacrosDaNovaMetaRetorno('reajuste');
      }
    };
    document.addEventListener('input', manipularEdicaoCalcRetorno, true);
    document.addEventListener('change', manipularEdicaoCalcRetorno, true);
  }

  // Recalcula proporcionalmente as gramas e macros de alimentos manuais quando a meta da refeição muda
  function reescalarGramasAlimentosManuaisRefeicao(ref) {
    if (!ref || !Array.isArray(ref.alimentos) || ref.alimentos.length === 0) return;

    var kcalMetaRef = (Number(ref.prot) * 4) + (Number(ref.gord) * 9) + (Number(ref.carb) * 4);
    var kcalAtualRef = ref.alimentos.reduce(function (acc, it) {
      return acc + (Number(it.kcal ?? it.calorias) || 0);
    }, 0);

    if (kcalAtualRef <= 0 || kcalMetaRef <= 0) return;
    var fator = kcalMetaRef / kcalAtualRef;

    ref.alimentos = ref.alimentos.map(function (it) {
      var gramasAntigas = Number(it.gramas ?? it.qtd ?? it.quantidade) || 100;
      var novasGramas = Math.max(5, Math.round((gramasAntigas * fator) / 5) * 5);
      var razaoReal = novasGramas / gramasAntigas;

      var novoProt = Number(((Number(it.prot ?? it.proteina) || 0) * razaoReal).toFixed(1));
      var novoGord = Number(((Number(it.gord ?? it.gordura) || 0) * razaoReal).toFixed(1));
      var novoCarb = Number(((Number(it.carb ?? it.carboidrato) || 0) * razaoReal).toFixed(1));
      var novoKcal = Math.round((novoProt * 4) + (novoGord * 9) + (novoCarb * 4));

      var copia = Object.assign({}, it, {
        gramas: novasGramas,
        prot: novoProt,
        gord: novoGord,
        carb: novoCarb,
        kcal: novoKcal
      });
      if (copia.qtd !== undefined) copia.qtd = novasGramas;
      if (copia.quantidade !== undefined) copia.quantidade = novasGramas;
      if (copia.proteina !== undefined) copia.proteina = novoProt;
      if (copia.gordura !== undefined) copia.gordura = novoGord;
      if (copia.carboidrato !== undefined) copia.carboidrato = novoCarb;
      if (copia.calorias !== undefined) copia.calorias = novoKcal;

      // Atualiza o texto de gramas na medida caseira se houver padrão "(100g)"
      if (typeof copia.medida === 'string' && /\d+\s*g\b/i.test(copia.medida)) {
        copia.medida = copia.medida.replace(/\d+\s*g\b/i, novasGramas + 'g');
      }
      return copia;
    });
  }

  function aplicarNovaMetaRetornoNoDiarioDoPaciente() {
    var pac = obterPacienteAtivo();
    if (!pac) return;

    // 1. Lê os valores exatos exibidos na Calculadora de Próximas Dietas (Aba 5) ANTES de trocar de aba
    var calc = recalcularMacrosDaNovaMetaRetorno('leituraDireta');
    if (!calc || !calc.kcal) return;

    var dataHojeBr = new Date().toLocaleDateString('pt-BR');
    pac.dietaAtual = {
      kcal: calc.kcal,
      prot: calc.prot,
      gord: calc.gord,
      carb: calc.carb,
      data: dataHojeBr
    };

    estadoCalcNutri.ultimosMacrosCalculados = {
      kcal: calc.kcal,
      prot: calc.prot,
      gord: calc.gord,
      carb: calc.carb
    };

    var lista = lerPacientes().map(function (p) {
      return p.id === pac.id ? pac : p;
    });
    salvarPacientes(lista);

    // 2. Muda PRIMEIRO para a aba 3 (para que moverDiarioParaPaciente monte os cartões no prontuário)
    alternarAbaInternaDoPaciente('pac-step-diario-orcamento');

    // 3. Aplica a Nova Meta no Planejamento, Ciclo Semanal, Refeições e recalcula as gramas dos alimentos
    var slugPac = typeof obterContextoRealDiario === 'function'
      ? obterContextoRealDiario()
      : ('pac_' + normalizarTextoTaco(pac.nome).replace(/[^a-z0-9]+/g, '_'));

    var anteriorForcado = window.__forcarContextoStorage;
    window.__forcarContextoStorage = slugPac;

    try {
      var novaDietaPerfil = {
        dataCalculo: dataHojeBr,
        metaKcal: calc.kcal + ' kcal',
        protG: calc.prot + ' g',
        protKcal: (calc.prot * 4) + ' kcal',
        gordG: calc.gord + ' g',
        gordKcal: (calc.gord * 9) + ' kcal',
        carbG: calc.carb + ' g',
        carbKcal: (calc.carb * 4) + ' kcal',
        kcal: calc.kcal,
        prot: calc.prot,
        gord: calc.gord,
        carb: calc.carb
      };

      localStorage.setItem('dieta_ativa_perfil', JSON.stringify(novaDietaPerfil));
      localStorage.removeItem('orcamentos_semanais_ciclos');

      if (typeof aplicarNoPlaneamentoAtivo === 'function') {
        aplicarNoPlaneamentoAtivo(novaDietaPerfil);
      }

      if (document.getElementById('perfil-meta-kcal')) document.getElementById('perfil-meta-kcal').textContent = calc.kcal + ' kcal';
      if (document.getElementById('perfil-prot')) document.getElementById('perfil-prot').textContent = calc.prot + ' g';
      if (document.getElementById('perfil-gord')) document.getElementById('perfil-gord').textContent = calc.gord + ' g';
      if (document.getElementById('perfil-carb')) document.getElementById('perfil-carb').textContent = calc.carb + ' g';
      if (document.getElementById('perfil-prot-kcal')) document.getElementById('perfil-prot-kcal').textContent = (calc.prot * 4) + ' kcal';
      if (document.getElementById('perfil-gord-kcal')) document.getElementById('perfil-gord-kcal').textContent = (calc.gord * 9) + ' kcal';
      if (document.getElementById('perfil-carb-kcal')) document.getElementById('perfil-carb-kcal').textContent = (calc.carb * 4) + ' kcal';

      if (typeof inicializarEstadoSemanal === 'function') {
        inicializarEstadoSemanal();
      }

      var chaveDiaAtivo = formatarChaveData(dataAtivaDiario);
      var mapaDias = JSON.parse(localStorage.getItem('diario_alimentar_dias') || '{}');
      var qtdRefPadrao = (Array.isArray(estadoRefeicoes) && estadoRefeicoes.length > 0)
        ? estadoRefeicoes.length
        : parseInt(selectQtdRefeicoes?.value || '4', 10);

      // Redistribui as novas metas de macros em cada refeição e reescala gramas se houver alimentos manuais
      Object.keys(mapaDias).forEach(function (ch) {
        var reg = mapaDias[ch];
        if (reg && Array.isArray(reg.refeicoes) && reg.refeicoes.length > 0) {
          var todasAbertas = reg.refeicoes.every(function (r) { return !r.concluida; });
          if (todasAbertas || ch === chaveDiaAtivo) {
            var q = reg.refeicoes.length;
            var pB = Math.floor(calc.prot / q);
            var gB = Math.floor(calc.gord / q);
            var cB = Math.floor(calc.carb / q);
            reg.refeicoes = reg.refeicoes.map(function (r, idx) {
              var ehUlt = idx === q - 1;
              var refAtualizada = Object.assign({}, r, {
                prot: ehUlt ? Math.round(calc.prot - pB * (q - 1)) : pB,
                gord: ehUlt ? Math.round(calc.gord - gB * (q - 1)) : gB,
                carb: ehUlt ? Math.round(calc.carb - cB * (q - 1)) : cB,
                fixo_prot: false,
                fixo_gord: false,
                fixo_carb: false
              });
              reescalarGramasAlimentosManuaisRefeicao(refAtualizada);
              return refAtualizada;
            });
          }
        }
      });

      if (!mapaDias[chaveDiaAtivo] || !Array.isArray(mapaDias[chaveDiaAtivo].refeicoes) || mapaDias[chaveDiaAtivo].refeicoes.length === 0) {
        mapaDias[chaveDiaAtivo] = {
          qtdRefeicoes: qtdRefPadrao,
          refeicoes: criarRefeicoesBaseDoPlano(qtdRefPadrao)
        };
      }

      localStorage.setItem('diario_alimentar_dias', JSON.stringify(mapaDias));

      contextoMemoriaDiario = slugPac;
      renderizarLinhasRefeicoes(mapaDias[chaveDiaAtivo].refeicoes);
      salvarDiaAtualNoDiario();

      // Se o dia estava vazio ou foi gerado pelo Gerador Automático, recalcula o cardápio exato em gramas para a nova meta
      var tinhaAlimentosNoDia = mapaDias[chaveDiaAtivo].refeicoes.some(function (r) {
        return Array.isArray(r.alimentos) && r.alimentos.length > 0;
      });

      if (typeof gerarDietaCompletaDoDia === 'function' && (!tinhaAlimentosNoDia || contadorRotacaoDieta > 0)) {
        if (contadorRotacaoDieta > 0) contadorRotacaoDieta--;
        gerarDietaCompletaDoDia();
      }

      if (typeof renderizarTabelaOrcamentoSemanal === 'function') {
        renderizarTabelaOrcamentoSemanal();
      }
      if (typeof atualizarBarraOrcamentoNoPlanejamento === 'function') {
        atualizarBarraOrcamentoNoPlanejamento();
      }
    } finally {
      window.__forcarContextoStorage = anteriorForcado;
    }

    // 4. Atualiza os KPIs do cabeçalho do paciente ("Dieta Atual Vigente")
    atualizarCabecalhoEKpisPaciente(pac);
  }

  function exibirToastConfirmacaoNutri(mensagem) {
    var toast = document.getElementById('nutri-toast-confirmacao-global');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'nutri-toast-confirmacao-global';
      toast.style.cssText = 'position:fixed; top:22px; right:22px; z-index:99999; padding:13px 18px; border-radius:10px; background:#00c462; color:#06120b; font-weight:800; font-size:0.86rem; box-shadow:0 10px 28px rgba(0,0,0,0.45); display:flex; align-items:center; gap:9px; transition:opacity 0.25s ease;';
      document.body.appendChild(toast);
    }
    toast.innerHTML = '<span>✅</span><span>' + mensagem + '</span>';
    toast.style.opacity = '1';
    toast.style.display = 'flex';

    clearTimeout(toast._timerOcultar);
    toast._timerOcultar = setTimeout(function () {
      toast.style.opacity = '0';
      setTimeout(function () {
        toast.style.display = 'none';
      }, 260);
    }, 3200);
  }

  function salvarAgendamentoDoPacienteAtual(dataForcadaIso) {
    var pac = obterPacienteAtivo();
    var dom = obterDomAbaProximasConsultas();
    if (!pac || !dom) return;

    var dataIso = dataForcadaIso || normalizarParaIso(dom.inpDataAgenda ? dom.inpDataAgenda.value : '');
    if (!dataIso) {
      alert('Selecione a data da próxima consulta.');
      if (dom.inpDataAgenda) dom.inpDataAgenda.focus();
      return;
    }

    var metaPeso = dom.inpMetaPesoAgenda ? parseFloat(String(dom.inpMetaPesoAgenda.value).replace(',', '.')) : null;
    var foco = (dom.inpFocoAgenda ? dom.inpFocoAgenda.value : '').trim() || 'Avaliar evolução corporal e aderência à dieta';

    pac.proximoAgendamento = {
      id: 'ag_' + Date.now(),
      data: dataIso,
      metaPeso: !isNaN(metaPeso) && metaPeso > 0 ? metaPeso : null,
      foco: foco,
      status: 'agendado',
      atualizadoEm: new Date().toISOString()
    };

    var lista = lerPacientes().map(function (p) {
      return p.id === pac.id ? pac : p;
    });
    salvarPacientes(lista);

    if (dom.inpDataAgenda) dom.inpDataAgenda.value = dataIso;
    var dataBrFormatada = formatarDataIsoParaBr(dataIso);

    // 1. Dispara PRIMEIRO os 3 avisos visuais de confirmação (antes de qualquer re-renderização)
    exibirToastConfirmacaoNutri('Agendamento salvo para ' + dataBrFormatada + '!');

    if (dom.btnSalvarAgenda) {
      var textoOriginal = dom.btnSalvarAgenda.dataset.textoOriginal || dom.btnSalvarAgenda.innerHTML;
      dom.btnSalvarAgenda.dataset.textoOriginal = textoOriginal;
      dom.btnSalvarAgenda.innerHTML = '✅ Agendamento Salvo!';
      dom.btnSalvarAgenda.style.setProperty('background', '#00c462', 'important');
      dom.btnSalvarAgenda.style.setProperty('color', '#07120c', 'important');
      dom.btnSalvarAgenda.style.setProperty('border-color', '#00c462', 'important');

      clearTimeout(dom.btnSalvarAgenda._timerFeedback);
      dom.btnSalvarAgenda._timerFeedback = setTimeout(function () {
        dom.btnSalvarAgenda.innerHTML = textoOriginal;
        dom.btnSalvarAgenda.style.removeProperty('background');
        dom.btnSalvarAgenda.style.removeProperty('color');
        dom.btnSalvarAgenda.style.removeProperty('border-color');
      }, 3200);
    }

    if (dom.cardAgenda) {
      var bannerAviso = document.getElementById('nutri-banner-confirmacao-agendamento');
      if (!bannerAviso) {
        bannerAviso = document.createElement('div');
        bannerAviso.id = 'nutri-banner-confirmacao-agendamento';
      }
      // Insere logo no topo visível do card de agendamento
      var primeiroBloco = dom.cardAgenda.firstElementChild;
      if (primeiroBloco && primeiroBloco.nextSibling) {
        dom.cardAgenda.insertBefore(bannerAviso, primeiroBloco.nextSibling);
      } else {
        dom.cardAgenda.appendChild(bannerAviso);
      }

      bannerAviso.style.cssText = 'margin:10px 0 12px 0; padding:10px 14px; border-radius:8px; background:rgba(0,196,98,0.18); border:1px solid #00c462; color:#34d399; font-size:0.83rem; font-weight:700; display:flex; align-items:center; justify-content:space-between; gap:10px;';
      bannerAviso.innerHTML = '<span>✅ Agendamento confirmado para <strong>' + dataBrFormatada + '</strong> e sincronizado com "Agendamentos e Retornos"!</span>';

      clearTimeout(bannerAviso._timerBanner);
      bannerAviso._timerBanner = setTimeout(function () {
        if (bannerAviso) bannerAviso.style.display = 'none';
      }, 4500);
    }

    // 2. Atualiza os painéis de resumo e a aba inicial de forma isolada
    try { renderizarResumoAgendamentoNoPaciente(pac); } catch (e1) { console.warn(e1); }
    try { renderizarPainelAgendamentosHome(); } catch (e2) { console.warn(e2); }
    try { renderizarListaDePacientes(); } catch (e3) { console.warn(e3); }
  }

  // Intercepta em fase de captura o clique em "💾 Salvar Agendamento" para impedir conflitos com ouvintes antigos
  if (!window.__listenerSalvarAgendamentoCapturaAtivo) {
    window.__listenerSalvarAgendamentoCapturaAtivo = true;
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('#pac-step-proximas-consultas button, #btn-nutri-salvar-agendamento, #btn-salvar-agendamento-retorno');
      if (!btn) return;
      var ehSalvarAgendamento = btn.id === 'btn-nutri-salvar-agendamento' ||
        btn.id === 'btn-salvar-agendamento-retorno' ||
        /salvar\s+agendamento/i.test(btn.textContent || '');
      if (!ehSalvarAgendamento) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      salvarAgendamentoDoPacienteAtual();
    }, true);
  }

  // Constrói a 2ª Aba "📅 Agendamentos e Retornos" na tela inicial da Área do Nutricionista
  function garantirAbasHomeNutricionista() {
    var homeView = document.getElementById('nutri-home-pacientes-view');
    if (!homeView) return;

    var barraTabs = document.getElementById('nutri-home-tabs-switcher');
    if (!barraTabs) {
      barraTabs = document.createElement('div');
      barraTabs.id = 'nutri-home-tabs-switcher';
      barraTabs.style.cssText = 'display:flex; gap:10px; margin-bottom:14px; flex-wrap:wrap; align-items:center;';
      barraTabs.innerHTML =
        '<button type="button" id="btn-home-tab-pacientes" data-home-nutri-tab="pacientes" style="padding:10px 18px; border-radius:10px; font-weight:800; font-size:0.86rem; cursor:pointer; border:1px solid #00c462; background:rgba(0,196,98,0.16); color:#34d399; display:flex; align-items:center; gap:8px;">' +
          '<span>👥 Meus Pacientes</span>' +
          '<span id="badge-tab-home-pacientes" style="padding:2px 8px; border-radius:999px; font-size:0.74rem; background:rgba(0,196,98,0.25); color:#fff;">1</span>' +
        '</button>' +
        '<button type="button" id="btn-home-tab-agendamentos" data-home-nutri-tab="agendamentos" style="padding:10px 18px; border-radius:10px; font-weight:800; font-size:0.86rem; cursor:pointer; border:1px solid rgba(255,255,255,0.12); background:rgba(255,255,255,0.03); color:#d1d5db; display:flex; align-items:center; gap:8px;">' +
          '<span>📅 Agendamentos e Retornos</span>' +
          '<span id="badge-tab-home-agendamentos" style="padding:2px 8px; border-radius:999px; font-size:0.74rem; background:rgba(56,189,248,0.2); color:#38bdf8;">0</span>' +
        '</button>';
      homeView.insertBefore(barraTabs, homeView.firstChild);
    }

    var painelAgenda = document.getElementById('nutri-home-agendamentos-panel');
    if (!painelAgenda) {
      painelAgenda = document.createElement('div');
      painelAgenda.id = 'nutri-home-agendamentos-panel';
      painelAgenda.className = 'painel-card nutri-card-bloco hidden';
      painelAgenda.style.cssText = 'padding:18px; display:flex; flex-direction:column; gap:16px;';
      homeView.appendChild(painelAgenda);
    }
  }

  function alternarAbaHomeNutricionista(abaAlvo) {
    estadoAbaHomeNutri = abaAlvo === 'agendamentos' ? 'agendamentos' : 'pacientes';
    garantirAbasHomeNutricionista();

    var homeView = document.getElementById('nutri-home-pacientes-view');
    var painelAgenda = document.getElementById('nutri-home-agendamentos-panel');
    var gridPac = document.getElementById('nutri-grid-pacientes');
    var cardPacientes = gridPac ? gridPac.closest('.painel-card') : null;
    var formBox = document.getElementById('nutri-form-paciente-box');

    var ehAgenda = estadoAbaHomeNutri === 'agendamentos';
    if (cardPacientes) cardPacientes.classList.toggle('hidden', ehAgenda);
    if (ehAgenda && formBox) formBox.classList.add('hidden');
    if (painelAgenda) {
      painelAgenda.classList.toggle('hidden', !ehAgenda);
      painelAgenda.style.display = ehAgenda ? 'flex' : 'none';
    }

    var btn1 = document.getElementById('btn-home-tab-pacientes');
    var btn2 = document.getElementById('btn-home-tab-agendamentos');
    if (btn1) {
      btn1.style.borderColor = !ehAgenda ? '#00c462' : 'rgba(255,255,255,0.12)';
      btn1.style.background = !ehAgenda ? 'rgba(0,196,98,0.16)' : 'rgba(255,255,255,0.03)';
      btn1.style.color = !ehAgenda ? '#34d399' : '#d1d5db';
    }
    if (btn2) {
      btn2.style.borderColor = ehAgenda ? '#00c462' : 'rgba(255,255,255,0.12)';
      btn2.style.background = ehAgenda ? 'rgba(0,196,98,0.16)' : 'rgba(255,255,255,0.03)';
      btn2.style.color = ehAgenda ? '#34d399' : '#d1d5db';
    }

    if (ehAgenda || homeView) {
      renderizarPainelAgendamentosHome();
    }
  }

  function estilizarAbasHomeNutricionista(abaForcada) {
    if (!document.getElementById('style-abas-home-nutri-escuras')) {
      var stAbas = document.createElement('style');
      stAbas.id = 'style-abas-home-nutri-escuras';
      stAbas.textContent =
        '[data-home-nutri-tab] {' +
          'background: #14171c !important;' +
          'border: 1px solid rgba(255, 255, 255, 0.14) !important;' +
          'color: #e5e7eb !important;' +
          'box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35) !important;' +
          'transition: all 0.18s ease !important;' +
        '}' +
        '[data-home-nutri-tab]:hover {' +
          'background: #1b2028 !important;' +
          'border-color: rgba(255, 255, 255, 0.28) !important;' +
          'color: #ffffff !important;' +
        '}' +
        '[data-home-nutri-tab].aba-home-nutri-ativa {' +
          'background: #101c17 !important;' +
          'border: 1.5px solid #00c462 !important;' +
          'color: #34d399 !important;' +
          'box-shadow: 0 4px 14px rgba(0, 196, 98, 0.18) !important;' +
        '}';
      document.head.appendChild(stAbas);
    }

    var botoes = Array.from(document.querySelectorAll('[data-home-nutri-tab]'));
    if (botoes.length === 0) return;

    var painelAg = document.getElementById('nutri-home-agendamentos-panel');
    var abaAtiva = abaForcada || window.__abaHomeNutriAtiva ||
      ((painelAg && !painelAg.classList.contains('hidden')) ? 'agendamentos' : botoes[0].dataset.homeNutriTab);

    window.__abaHomeNutriAtiva = abaAtiva;

    botoes.forEach(function (btn) {
      var ehAtivo = btn.dataset.homeNutriTab === abaAtiva;
      btn.classList.toggle('aba-home-nutri-ativa', ehAtivo);
    });
  }

  function renderizarPainelAgendamentosHome() {
    garantirAbasHomeNutricionista();
    estilizarAbasHomeNutricionista();
    var painel = document.getElementById('nutri-home-agendamentos-panel');
    var lista = lerPacientes();

    // Garante o agendamento demonstrativo apenas na 1ª vez e reativa a exibição se um novo retorno for agendado
    var mudouEstadoAgenda = false;
    lista.forEach(function (p) {
      if (p.id === 'pac_exemplo_lucas' && !p.proximoAgendamento && !p.agendamentoExemploExcluido) {
        p.proximoAgendamento = {
          id: 'ag_exemplo_lucas',
          data: obterDataIsoHojeLocal(),
          metaPeso: 75,
          foco: 'Avaliar resposta ao novo ajuste calórico e medidas corporais',
          status: 'agendado'
        };
        mudouEstadoAgenda = true;
      }
      if (p.proximoAgendamento && p.proximoAgendamento.data && p.ocultarAgenda) {
        p.ocultarAgenda = false;
        mudouEstadoAgenda = true;
      }
    });
    if (mudouEstadoAgenda) salvarPacientes(lista);

    var badgePac = document.getElementById('badge-tab-home-pacientes');
    if (badgePac) badgePac.textContent = String(lista.length);

    // Exibe na agenda apenas pacientes com agendamento ativo/concluído ou sugestão não excluída
    var registros = lista
      .filter(function (p) {
        var temAg = !!(p.proximoAgendamento && p.proximoAgendamento.data);
        return temAg || !p.ocultarAgenda;
      })
      .map(function (p) {
        var avals = Array.isArray(p.avaliacoes) ? p.avaliacoes : [];
        var ult = avals.length > 0 ? avals[avals.length - 1] : null;
        var ant = avals.length > 1 ? avals[avals.length - 2] : null;
        var pesoAtual = ult ? Number(ult.peso) : null;
        var gcAtual = ult && ult.gc ? Number(ult.gc) : null;
        var dataUltimaAval = ult && ult.data ? normalizarParaIso(ult.data) : obterDataIsoHojeLocal();
        var dataSugerida30d = somarDiasDataIso(dataUltimaAval, 30);

        var ag = p.proximoAgendamento || null;
        var temAgendamento = !!(ag && ag.data);
        var dataRefIso = temAgendamento ? normalizarParaIso(ag.data) : dataSugerida30d;
        var diffDias = calcularDiffDiasAteDataIso(dataRefIso);

        var categoria = 'proximos';
        if (!temAgendamento) {
          categoria = 'sugerido';
        } else if (ag.status === 'concluido') {
          categoria = 'concluido';
        } else if (diffDias === 0) {
          categoria = 'hoje';
        } else if (diffDias < 0) {
          categoria = 'atrasado';
        } else if (diffDias <= 7) {
          categoria = 'semana';
        }

        return {
          paciente: p,
          pesoAtual: pesoAtual,
          gcAtual: gcAtual,
          deltaUltimaAval: (ult && ant) ? Number((ult.peso - ant.peso).toFixed(1)) : null,
          dataUltimaAval: dataUltimaAval,
          dataSugerida30d: dataSugerida30d,
          agendamento: ag,
          temAgendamento: temAgendamento,
          dataRefIso: dataRefIso,
          diffDias: diffDias,
          categoria: categoria
        };
      });

    var qtdHoje = registros.filter(function (r) { return r.categoria === 'hoje'; }).length;
    var qtdSemana = registros.filter(function (r) { return r.categoria === 'hoje' || r.categoria === 'semana'; }).length;
    var qtdAtrasados = registros.filter(function (r) { return r.categoria === 'atrasado'; }).length;
    var qtdAtivos = registros.filter(function (r) { return r.temAgendamento && r.agendamento.status !== 'concluido'; }).length;

    var badgeAg = document.getElementById('badge-tab-home-agendamentos');
    if (badgeAg) badgeAg.textContent = String(qtdAtivos);

    if (!painel) return;

    var filtrados = registros.filter(function (r) {
      if (filtroStatusAgendamentosHome === 'todos') return true;
      if (filtroStatusAgendamentosHome === 'hoje') return r.categoria === 'hoje';
      if (filtroStatusAgendamentosHome === 'semana') return r.categoria === 'hoje' || r.categoria === 'semana';
      if (filtroStatusAgendamentosHome === 'atrasado') return r.categoria === 'atrasado';
      if (filtroStatusAgendamentosHome === 'sugerido') return r.categoria === 'sugerido';
      if (filtroStatusAgendamentosHome === 'concluido') return r.categoria === 'concluido';
      return true;
    });

    // Ordena por prioridade clínica (Hoje -> Atrasados -> Próximos -> Sugeridos -> Concluídos)
    filtrados.sort(function (a, b) {
      return (a.diffDias || 0) - (b.diffDias || 0);
    });

    var opcoesPacientesSelect = lista.map(function (p) {
      return '<option value="' + p.id + '">' + p.nome + ' (' + (p.objetivo || 'Consulta') + ')</option>';
    }).join('');

    var cardsHtml = filtrados.length === 0
      ? '<div style="text-align:center; padding:26px; color:#9ca3af; background:rgba(255,255,255,0.02); border-radius:10px;">Nenhum agendamento na lista. Use a barra acima para agendar um novo retorno.</div>'
      : filtrados.map(function (r) {
          var p = r.paciente;
          var ag = r.agendamento || {};
          var badgeHtml = '';

          if (r.categoria === 'hoje') {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(251,191,36,0.2); color:#fbbf24;">🟢 Consulta Hoje (' + formatarDataIsoParaBr(r.dataRefIso) + ')</span>';
          } else if (r.categoria === 'atrasado') {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(248,113,113,0.2); color:#f87171;">⚠️ Retorno Atrasado há ' + Math.abs(r.diffDias) + ' dia(s) (' + formatarDataIsoParaBr(r.dataRefIso) + ')</span>';
          } else if (r.categoria === 'semana') {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(56,189,248,0.18); color:#38bdf8;">⏳ Em ' + r.diffDias + ' dia(s) (' + formatarDataIsoParaBr(r.dataRefIso) + ')</span>';
          } else if (r.categoria === 'concluido') {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(0,196,98,0.2); color:#34d399;">✓ Retorno Realizado (' + formatarDataIsoParaBr(r.dataRefIso) + ')</span>';
          } else if (r.categoria === 'sugerido') {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(255,255,255,0.08); color:#d1d5db;">🤖 Retorno Sugerido (30d): ' + formatarDataIsoParaBr(r.dataSugerida30d) + '</span>';
          } else {
            badgeHtml = '<span style="padding:4px 10px; border-radius:999px; font-size:0.73rem; font-weight:800; background:rgba(0,196,98,0.15); color:#34d399;">📅 Agendado p/ ' + formatarDataIsoParaBr(r.dataRefIso) + ' (em ' + r.diffDias + 'd)</span>';
          }

          var btnExcluirAgendamentoHtml = '<button type="button" data-acao-agendamento-pac="cancelar" data-pac-id="' + p.id + '" title="Remover da agenda" style="width:28px; height:28px; border-radius:8px; background:rgba(248,113,113,0.14); border:1px solid rgba(248,113,113,0.38); color:#f87171; font-size:0.85rem; font-weight:800; line-height:1; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;">✕</button>';

          var metaPesoTxt = 'Não definida';
          var distanciaPesoHtml = '—';
          if (ag.metaPeso) {
            metaPesoTxt = ag.metaPeso + ' kg';
            if (r.pesoAtual) {
              var diffMeta = Number((ag.metaPeso - r.pesoAtual).toFixed(1));
              distanciaPesoHtml = (diffMeta === 0)
                ? '<span style="color:#34d399;">Meta Atingida! ✓</span>'
                : '<span style="color:#38bdf8;">' + (diffMeta > 0 ? 'Faltam +' : 'Ajustar ') + diffMeta + ' kg</span>';
            }
          }

          var kcalAtiva = (p.dietaAtual && p.dietaAtual.kcal) ? (p.dietaAtual.kcal + ' kcal') : 'Sem dieta';

          return (
            '<div style="padding:14px 16px; border-radius:12px; background:#14171c; border:1px solid rgba(255,255,255,0.08); display:flex; flex-direction:column; gap:12px;">' +
              '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
                '<div style="display:flex; align-items:center; gap:10px;">' +
                  '<div class="nutri-card-mini-avatar">' + (p.fotoPerfil ? '<img src="' + p.fotoPerfil + '" alt="Foto">' : extrairIniciais(p.nome)) + '</div>' +
                  '<div>' +
                    '<strong style="color:#fff; font-size:0.95rem;">' + p.nome + '</strong>' +
                    '<small style="display:block; color:#9ca3af; font-size:0.76rem;">' + (p.objetivo || 'Recomposição Corporal') + ' • Última avaliação: ' + formatarDataIsoParaBr(r.dataUltimaAval) + '</small>' +
                  '</div>' +
                '</div>' +
                '<div style="display:flex; align-items:center; gap:8px;">' +
                  badgeHtml +
                  btnExcluirAgendamentoHtml +
                '</div>' +
              '</div>' +

              '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px; padding:10px 12px; border-radius:9px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05);">' +
                '<div><small style="color:#9ca3af; font-size:0.72rem; display:block;">Peso & %GC Atual</small><strong style="color:#fff; font-size:0.86rem;">' + (r.pesoAtual ? r.pesoAtual + ' kg' : '—') + (r.gcAtual ? ' (' + r.gcAtual + '%)' : '') + '</strong></div>' +
                '<div><small style="color:#9ca3af; font-size:0.72rem; display:block;">Meta de Peso no Retorno</small><strong style="color:#34d399; font-size:0.86rem;">' + metaPesoTxt + '</strong></div>' +
                '<div><small style="color:#9ca3af; font-size:0.72rem; display:block;">Progresso Automático</small><strong style="font-size:0.86rem;">' + distanciaPesoHtml + '</strong></div>' +
                '<div><small style="color:#9ca3af; font-size:0.72rem; display:block;">Dieta Vigente</small><strong style="color:#fbbf24; font-size:0.86rem;">' + kcalAtiva + '</strong></div>' +
                '<div style="grid-column: 1 / -1;"><small style="color:#9ca3af; font-size:0.72rem; display:block;">🎯 Foco Clínico / Combinados para a Consulta</small><strong style="color:#e5e7eb; font-size:0.82rem; font-weight:600;">' + (ag.foco || 'Realizar nova antropometria, avaliar adesão ao cardápio e recalcular meta calórica.') + '</strong></div>' +
              '</div>' +

              '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                '<small style="color:#9ca3af; font-size:0.75rem;">📞 ' + (p.telefone || 'Sem telefone cadastrado') + '</small>' +
                '<div style="display:flex; gap:8px; flex-wrap:wrap;">' +
                  (r.categoria === 'sugerido'
                    ? '<button type="button" data-home-agenda-acao="confirmar-sugestao" data-pac-id="' + p.id + '" data-sug-iso="' + r.dataSugerida30d + '" style="padding:6px 12px; border-radius:7px; background:rgba(0,196,98,0.18); border:1px solid rgba(0,196,98,0.45); color:#34d399; font-size:0.76rem; font-weight:700; cursor:pointer;">⚡ Confirmar Retorno 30d</button>'
                    : '') +
                  '<button type="button" data-acao-agendamento-pac="whatsapp" data-pac-id="' + p.id + '" style="padding:6px 12px; border-radius:7px; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.14); color:#e5e7eb; font-size:0.76rem; font-weight:600; cursor:pointer;">📲 WhatsApp</button>' +
                  '<button type="button" data-home-agenda-acao="abrir-aba-retorno" data-pac-id="' + p.id + '" style="padding:6px 12px; border-radius:7px; background:rgba(56,189,248,0.15); border:1px solid rgba(56,189,248,0.35); color:#38bdf8; font-size:0.76rem; font-weight:700; cursor:pointer;">🔄 Ajustar Dieta / Reagendar</button>' +
                  (r.temAgendamento && ag.status !== 'concluido'
                    ? '<button type="button" data-acao-agendamento-pac="concluir" data-pac-id="' + p.id + '" style="padding:6px 12px; border-radius:7px; background:#00c462; border:none; color:#06120b; font-size:0.76rem; font-weight:800; cursor:pointer;">✓ Concluir Consulta</button>'
                    : '') +
                  '<button type="button" data-abrir-paciente-id="' + p.id + '" style="padding:6px 12px; border-radius:7px; background:rgba(0,196,98,0.16); border:1px solid rgba(0,196,98,0.4); color:#34d399; font-size:0.76rem; font-weight:700; cursor:pointer;">Abrir Prontuário →</button>' +
                '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');

    var btnFiltroStyle = function (idF) {
      var ativo = filtroStatusAgendamentosHome === idF;
      return 'padding:6px 12px; border-radius:999px; font-size:0.76rem; font-weight:700; cursor:pointer; border:1px solid ' +
        (ativo ? '#00c462' : 'rgba(255,255,255,0.12)') + '; background:' +
        (ativo ? 'rgba(0,196,98,0.18)' : 'rgba(255,255,255,0.04)') + '; color:' +
        (ativo ? '#34d399' : '#d1d5db') + ';';
    };

    painel.innerHTML =
      '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; border-bottom:1px solid rgba(255,255,255,0.07); padding-bottom:12px;">' +
        '<div>' +
          '<h3 style="margin:0; font-size:1.05rem; color:#fff;">📅 Central Automática de Agendamentos & Retornos Nutricionais</h3>' +
          '<p style="margin:3px 0 0 0; font-size:0.78rem; color:#9ca3af;">Monitoramento automático de consultas agendadas, metas de peso acordadas e sugestões de retorno a cada 30 dias.</p>' +
        '</div>' +
      '</div>' +

      // 4 KPIs Automáticos
      '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:12px;">' +
        '<div style="padding:12px 14px; border-radius:10px; background:#14171c; border:1px solid rgba(251,191,36,0.3);"><small style="color:#9ca3af; font-size:0.74rem; display:block;">🟢 Consultas Hoje</small><strong style="color:#fbbf24; font-size:1.3rem;">' + qtdHoje + '</strong><small style="display:block; color:#9ca3af; font-size:0.71rem;">Pacientes agendados para hoje</small></div>' +
        '<div style="padding:12px 14px; border-radius:10px; background:#14171c; border:1px solid rgba(56,189,248,0.3);"><small style="color:#9ca3af; font-size:0.74rem; display:block;">⏳ Próximos 7 Dias</small><strong style="color:#38bdf8; font-size:1.3rem;">' + qtdSemana + '</strong><small style="display:block; color:#9ca3af; font-size:0.71rem;">Retornos previstos na semana</small></div>' +
        '<div style="padding:12px 14px; border-radius:10px; background:#14171c; border:1px solid rgba(248,113,113,0.3);"><small style="color:#9ca3af; font-size:0.74rem; display:block;">⚠️ Retornos Atrasados</small><strong style="color:#f87171; font-size:1.3rem;">' + qtdAtrasados + '</strong><small style="display:block; color:#9ca3af; font-size:0.71rem;">Passaram da data prevista</small></div>' +
        '<div style="padding:12px 14px; border-radius:10px; background:#14171c; border:1px solid rgba(0,196,98,0.3);"><small style="color:#9ca3af; font-size:0.74rem; display:block;">✅ Total Monitorado</small><strong style="color:#34d399; font-size:1.3rem;">' + registros.length + '</strong><small style="display:block; color:#9ca3af; font-size:0.71rem;">Com controle automático de retorno</small></div>' +
      '</div>' +

      // Barra de Agendamento Rápido Direto pela Tela Inicial
      '<div style="padding:14px; border-radius:10px; background:rgba(0,196,98,0.04); border:1px solid rgba(0,196,98,0.22);">' +
        '<strong style="display:block; color:#34d399; font-size:0.83rem; margin-bottom:10px;">⚡ Agendar ou Atualizar Retorno Rápido</strong>' +
        '<div style="display:grid; grid-template-columns: 1.3fr 150px 130px 1.5fr auto; gap:10px; align-items:end;">' +
          '<div><label style="display:block; font-size:0.73rem; color:#d1d5db; margin-bottom:4px;">Paciente</label><select id="nutri-home-rapido-pac" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.8rem;">' + opcoesPacientesSelect + '</select></div>' +
          '<div><label style="display:block; font-size:0.73rem; color:#d1d5db; margin-bottom:4px;">Data do Retorno</label><input type="date" id="nutri-home-rapido-data" value="' + somarDiasDataIso(obterDataIsoHojeLocal(), 30) + '" style="width:100%; padding:7px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.8rem;"></div>' +
          '<div><label style="display:block; font-size:0.73rem; color:#d1d5db; margin-bottom:4px;">Meta de Peso (kg)</label><input type="number" step="0.1" id="nutri-home-rapido-peso" placeholder="Ex: 74.0" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.8rem;"></div>' +
          '<div><label style="display:block; font-size:0.73rem; color:#d1d5db; margin-bottom:4px;">Foco Clínico / Combinados</label><input type="text" id="nutri-home-rapido-foco" placeholder="Ex: Reavaliar dobras/perimetria e ajustar carboidratos" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.8rem;"></div>' +
          '<button type="button" id="btn-nutri-home-salvar-agendamento-rapido" style="padding:9px 16px; border-radius:8px; background:#00c462; border:none; color:#06120b; font-weight:800; font-size:0.8rem; cursor:pointer; white-space:nowrap;">💾 Salvar Retorno</button>' +
        '</div>' +
      '</div>' +

      // Filtros de Status
      '<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
        '<span style="font-size:0.76rem; color:#9ca3af; margin-right:4px;">Filtrar agenda:</span>' +
        '<button type="button" data-filtro-home-agenda="todos" style="' + btnFiltroStyle('todos') + '">Todos (' + registros.length + ')</button>' +
        '<button type="button" data-filtro-home-agenda="hoje" style="' + btnFiltroStyle('hoje') + '">🟢 Hoje (' + qtdHoje + ')</button>' +
        '<button type="button" data-filtro-home-agenda="semana" style="' + btnFiltroStyle('semana') + '">⏳ Próximos 7 dias (' + qtdSemana + ')</button>' +
        '<button type="button" data-filtro-home-agenda="atrasado" style="' + btnFiltroStyle('atrasado') + '">⚠️ Atrasados (' + qtdAtrasados + ')</button>' +
        '<button type="button" data-filtro-home-agenda="sugerido" style="' + btnFiltroStyle('sugerido') + '">🤖 Sugestão 30 dias</button>' +
        '<button type="button" data-filtro-home-agenda="concluido" style="' + btnFiltroStyle('concluido') + '">✓ Realizadas</button>' +
      '</div>' +

      // Lista de Consultas
      '<div style="display:flex; flex-direction:column; gap:10px;">' + cardsHtml + '</div>';
  }

  // Inicializa as abas da Home assim que a Área do Nutricionista carrega
  setTimeout(function () {
    garantirAbasHomeNutricionista();
    renderizarPainelAgendamentosHome();
  }, 60);

  // Tratador prioritário para Concluir Consulta, Lembrete WhatsApp e Excluir Agendamento
  if (!window.__listenerAcoesAgendamentoCapturaAtivo) {
    window.__listenerAcoesAgendamentoCapturaAtivo = true;
    document.addEventListener('click', function (e) {
      var btnAcaoAgPac = e.target.closest('[data-acao-agendamento-pac]');
      if (!btnAcaoAgPac) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      var tipoAcao = btnAcaoAgPac.dataset.acaoAgendamentoPac;
      var idPacAcao = btnAcaoAgPac.dataset.pacId;
      var listaAtual = lerPacientes();
      var pacAlvo = listaAtual.find(function (p) { return String(p.id) === String(idPacAcao); }) || obterPacienteAtivo();
      if (!pacAlvo) return;

      if (tipoAcao === 'whatsapp') {
        var agW = pacAlvo.proximoAgendamento || {};
        var dataBrW = formatarDataIsoParaBr(agW.data || somarDiasDataIso(obterDataIsoHojeLocal(), 30));
        var msg = 'Olá, ' + pacAlvo.nome.replace(/\s*\(Exemplo\)/i, '') + '! Tudo bem? Passando para confirmar nossa próxima consulta nutricional agendada para *' + dataBrW + '*.' +
          (agW.metaPeso ? (' Nossa meta acordada para este retorno é *' + agW.metaPeso + ' kg*.') : '') +
          ' Qualquer dúvida estou à disposição!';
        var foneLimpo = String(pacAlvo.telefone || '').replace(/\D/g, '');
        var urlWhats = 'https://wa.me/' + (foneLimpo ? ('55' + foneLimpo) : '') + '?text=' + encodeURIComponent(msg);
        window.open(urlWhats, '_blank');
      } else if (tipoAcao === 'concluir') {
        if (!pacAlvo.proximoAgendamento) {
          pacAlvo.proximoAgendamento = {
            id: 'ag_' + Date.now(),
            data: obterDataIsoHojeLocal(),
            metaPeso: null,
            foco: 'Consulta nutricional realizada',
            status: 'concluido',
            concluidoEm: new Date().toISOString()
          };
        } else {
          pacAlvo.proximoAgendamento.status = 'concluido';
          pacAlvo.proximoAgendamento.concluidoEm = new Date().toISOString();
        }
        pacAlvo.ocultarAgenda = false;
        salvarPacientes(listaAtual);

        if (typeof exibirToastConfirmacaoNutri === 'function') {
          exibirToastConfirmacaoNutri('Consulta de ' + pacAlvo.nome.replace(/\s*\(Exemplo\)/i, '') + ' marcada como concluída!');
        }
        try { renderizarResumoAgendamentoNoPaciente(pacAlvo); } catch (err1) { console.warn(err1); }
        try { renderizarPainelAgendamentosHome(); } catch (err2) { console.warn(err2); }
        try { renderizarListaDePacientes(); } catch (err3) { console.warn(err3); }
      } else if (tipoAcao === 'cancelar') {
        var nomeLimpo = pacAlvo.nome.replace(/\s*\(Exemplo\)/i, '');
        if (!window.confirm('Deseja realmente excluir o agendamento de ' + nomeLimpo + '?')) return;

        pacAlvo.proximoAgendamento = null;
        pacAlvo.ocultarAgenda = true;
        if (pacAlvo.id === 'pac_exemplo_lucas') {
          pacAlvo.agendamentoExemploExcluido = true;
        }
        salvarPacientes(listaAtual);

        if (typeof exibirToastConfirmacaoNutri === 'function') {
          exibirToastConfirmacaoNutri('Agendamento de ' + nomeLimpo + ' removido da agenda.');
        }
        try { renderizarResumoAgendamentoNoPaciente(pacAlvo); } catch (err4) { console.warn(err4); }
        try { renderizarPainelAgendamentosHome(); } catch (err5) { console.warn(err5); }
        try { renderizarListaDePacientes(); } catch (err6) { console.warn(err6); }
      }
    }, true);
  }

  // 9. Ouvinte Único de Cliques e Eventos da Área do Nutricionista (Sem bloquear a Seção 6)
  document.addEventListener('click', function (e) {
  // Alternância entre as 2 abas da Tela Inicial ("👥 Meus Pacientes" vs "📅 Agendamentos e Retornos")
    var btnHomeTab = e.target.closest('[data-home-nutri-tab]');
    if (btnHomeTab) {
      alternarAbaHomeNutricionista(btnHomeTab.dataset.homeNutriTab);
      estilizarAbasHomeNutricionista(btnHomeTab.dataset.homeNutriTab);
      return;
    }

    // Filtro de status dentro da aba "📅 Agendamentos e Retornos"
    var btnFiltroAgenda = e.target.closest('[data-filtro-home-agenda]');
    if (btnFiltroAgenda) {
      filtroStatusAgendamentosHome = btnFiltroAgenda.dataset.filtroHomeAgenda;
      renderizarPainelAgendamentosHome();
      return;
    }

    // Salvar Agendamento Rápido direto pela aba "📅 Agendamentos e Retornos"
    if (e.target.closest('#btn-nutri-home-salvar-agendamento-rapido')) {
      var idPacRapido = document.getElementById('nutri-home-rapido-pac')?.value;
      var dataRapida = normalizarParaIso(document.getElementById('nutri-home-rapido-data')?.value || '');
      var pesoRapido = parseFloat(document.getElementById('nutri-home-rapido-peso')?.value);
      var focoRapido = (document.getElementById('nutri-home-rapido-foco')?.value || '').trim() || 'Reavaliação antropométrica e ajuste do plano alimentar';

      if (!idPacRapido || !dataRapida) {
        alert('Selecione o paciente e a data do retorno.');
        return;
      }
      var listaAg = lerPacientes().map(function (p) {
        if (p.id === idPacRapido) {
          p.proximoAgendamento = {
            id: 'ag_' + Date.now(),
            data: dataRapida,
            metaPeso: !isNaN(pesoRapido) && pesoRapido > 0 ? pesoRapido : null,
            foco: focoRapido,
            status: 'agendado',
            atualizadoEm: new Date().toISOString()
          };
        }
        return p;
      });
      salvarPacientes(listaAg);
      renderizarPainelAgendamentosHome();
      renderizarListaDePacientes();
      return;
    }

    // Ações rápidas dos cards de Agendamento (Confirmar sugestão 30d ou Abrir direto na Aba 5 do Paciente)
    var btnHomeAgendaAcao = e.target.closest('[data-home-agenda-acao]');
    if (btnHomeAgendaAcao) {
      var acaoHome = btnHomeAgendaAcao.dataset.homeAgendaAcao;
      var idAlvo = btnHomeAgendaAcao.dataset.pacId;
      if (acaoHome === 'confirmar-sugestao') {
        var dataSug = btnHomeAgendaAcao.dataset.sugIso || somarDiasDataIso(obterDataIsoHojeLocal(), 30);
        var listaConf = lerPacientes().map(function (p) {
          if (p.id === idAlvo) {
            p.proximoAgendamento = {
              id: 'ag_' + Date.now(),
              data: dataSug,
              metaPeso: null,
              foco: 'Retorno de 30 dias — Reavaliar composição corporal e dieta',
              status: 'agendado'
            };
          }
          return p;
        });
        salvarPacientes(listaConf);
        renderizarPainelAgendamentosHome();
      } else if (acaoHome === 'abrir-aba-retorno') {
        abrirProntuarioDoPaciente(idAlvo);
        alternarAbaInternaDoPaciente('pac-step-proximas-consultas');
      }
      return;
    }

    // Ações de Agendamento (WhatsApp, Concluir Consulta, Cancelar) tratadas pelo ouvinte de captura abaixo
    if (e.target.closest('[data-acao-agendamento-pac]')) {
      return;
    }

    // Botão de agendar rapidamente na data sugerida de 30 dias dentro da Aba 5
    var btnSugPac = e.target.closest('#btn-nutri-usar-data-sugerida-pac');
    if (btnSugPac) {
      salvarAgendamentoDoPacienteAtual(btnSugPac.dataset.sugIso);
      return;
    }

    // Botão Verde "⚡ Utilizar Nova Meta Calórica no Diário do Paciente" (Aba 5)
    var btnAplicarMetaRetorno = e.target.closest('#btn-nutri-aplicar-meta-retorno, #btn-utilizar-nova-meta-diario') ||
      (e.target.closest('#pac-step-proximas-consultas button') && /utilizar\s+nova\s+meta/i.test(e.target.closest('#pac-step-proximas-consultas button').textContent || ''));
    if (btnAplicarMetaRetorno) {
      e.preventDefault();
      aplicarNovaMetaRetornoNoDiarioDoPaciente();
      return;
    }

    // Botão "💾 Salvar Agendamento" (Aba 5)
    var btnSalvarAgendamentoPac = e.target.closest('#btn-nutri-salvar-agendamento, #btn-salvar-agendamento-retorno') ||
      (e.target.closest('#pac-step-proximas-consultas button') && /salvar\s+agendamento/i.test(e.target.closest('#pac-step-proximas-consultas button').textContent || ''));
    if (btnSalvarAgendamentoPac) {
      e.preventDefault();
      salvarAgendamentoDoPacienteAtual();
      return;
    }

    // Troca entre abas principais da Sidebar ("Minha Dieta" vs "Área do Nutricionista")
    var btnNavSidebar = e.target.closest('.nav-tab-btn[data-tab]');
    if (btnNavSidebar) {
      var tabAlvo = btnNavSidebar.dataset.tab;
      if (tabAlvo === 'tab-dieta') {
        devolverDiarioParaMinhaDieta();
      } else if (tabAlvo === 'tab-nutricionista') {
        renderizarListaDePacientes();
        renderizarPainelAgendamentosHome();
        var hubVisivel = document.getElementById('nutri-paciente-hub-view') && !document.getElementById('nutri-paciente-hub-view').classList.contains('hidden');
        var stepDiarioAtivo = document.getElementById('pac-step-diario-orcamento') && !document.getElementById('pac-step-diario-orcamento').classList.contains('hidden');
        if (hubVisivel && stepDiarioAtivo) {
          moverDiarioParaPaciente();
        }
      }
      return;
    }

    // Botão "⚡ Gerar Dieta Equilibrada"
    if (e.target.closest('#btn-gerar-dieta-equilibrada-dia')) {
      e.preventDefault();
      gerarDietaCompletaDoDia();
      return;
    }

    // Botão "🗑️ Limpar Dieta"
    if (e.target.closest('#btn-limpar-dieta-dia')) {
      e.preventDefault();
      limparTodosOsAlimentosDoDia();
      return;
    }

    // Botões de Identificação CRN e Paywall Preview
    if (e.target.closest('#btn-nutri-dados-crn')) {
      carregarDadosProfissionalCRN();
      document.getElementById('nutri-dados-profissional-drawer')?.classList.toggle('hidden');
      return;
    }
    if (e.target.closest('#btn-nutri-salvar-crn')) {
      salvarDadosProfissionalCRN();
      return;
    }
    if (e.target.closest('#btn-nutri-alternar-preview')) {
      estadoCalcNutri.simularBloqueado = !estadoCalcNutri.simularBloqueado;
      document.getElementById('nutri-paywall-view')?.classList.toggle('hidden', !estadoCalcNutri.simularBloqueado);
      document.getElementById('nutri-pro-workspace')?.classList.toggle('hidden', estadoCalcNutri.simularBloqueado);
      return;
    }
    if (e.target.closest('#btn-assinar-nutri-pro') || e.target.closest('#btn-ativar-chave-teste')) {
      estadoCalcNutri.simularBloqueado = false;
      rawSetItem(KEY_ASSINATURA_NUTRI, 'true');
      document.getElementById('nutri-paywall-view')?.classList.add('hidden');
      document.getElementById('nutri-pro-workspace')?.classList.remove('hidden');
      return;
    }

    // Interação com os chips rápidos de Alimentos Preferidos na Anamnese
    var btnChipPref = e.target.closest('.chip-alimento-anamnese[data-chip-pref]');
    if (btnChipPref) {
      var inputPref = document.getElementById('nutri-anam-preferencias');
      if (inputPref) {
        var itemNome = btnChipPref.dataset.chipPref;
        var partes = inputPref.value
          .split(/[,;]+/)
          .map(function (s) { return s.trim(); })
          .filter(Boolean);
        var idxExistente = partes.findIndex(function (p) {
          return normalizarTextoTaco(p) === normalizarTextoTaco(itemNome);
        });
        if (idxExistente !== -1) {
          partes.splice(idxExistente, 1);
        } else {
          partes.push(itemNome);
        }
        inputPref.value = partes.join(', ');
        atualizarEstiloChipsPreferidos();
      }
      return;
    }

    // Ações da Lista de Pacientes e Cadastro
    if (e.target.closest('#btn-nutri-paciente-exemplo')) {
      criarPacienteExemploSeNecessario(true);
      renderizarListaDePacientes();
      return;
    }

    var btnNovoPac = e.target.closest('#btn-nutri-abrir-form-paciente, #btn-nutri-novo-paciente') ||
      (e.target.closest('#nutri-home-pacientes-view button') && /novo\s+paciente/i.test(e.target.closest('#nutri-home-pacientes-view button').textContent || ''));
    if (btnNovoPac) {
      var formBoxNovo = document.getElementById('nutri-form-paciente-box');
      var homeView = document.getElementById('nutri-home-pacientes-view');
      var gridPac = document.getElementById('nutri-grid-pacientes');

      if (formBoxNovo) {
        if (gridPac && gridPac.parentElement) {
          gridPac.parentElement.insertBefore(formBoxNovo, gridPac);
        } else if (homeView) {
          homeView.insertBefore(formBoxNovo, homeView.firstChild);
        }

        if (document.getElementById('nutri-pac-id')) document.getElementById('nutri-pac-id').value = '';
        if (document.getElementById('nutri-pac-nome')) document.getElementById('nutri-pac-nome').value = '';
        if (document.getElementById('nutri-pac-sexo')) document.getElementById('nutri-pac-sexo').value = 'F';
        if (document.getElementById('nutri-pac-idade')) document.getElementById('nutri-pac-idade').value = '';
        if (document.getElementById('nutri-pac-altura')) document.getElementById('nutri-pac-altura').value = '';
        if (document.getElementById('nutri-pac-telefone')) document.getElementById('nutri-pac-telefone').value = '';
        if (document.getElementById('nutri-pac-anamnese')) document.getElementById('nutri-pac-anamnese').value = '';
        if (document.getElementById('nutri-form-paciente-titulo')) {
          document.getElementById('nutri-form-paciente-titulo').textContent = 'Cadastrar Novo Paciente';
        }

        preencherCamposAnamneseNoFormulario(null);
        formBoxNovo.classList.remove('hidden');
        formBoxNovo.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }

    if (e.target.closest('#btn-nutri-fechar-form-paciente')) {
      document.getElementById('nutri-form-paciente-box')?.classList.add('hidden');
      return;
    }

    if (e.target.closest('#btn-nutri-salvar-paciente')) {
      var nomeP = (document.getElementById('nutri-pac-nome')?.value || '').trim();
      if (!nomeP) { alert('Informe o nome completo do paciente.'); return; }
      var idEdit = document.getElementById('nutri-pac-id')?.value;
      var lista = lerPacientes();
      var pacAntigo = idEdit ? lista.find(function (p) { return p.id === idEdit; }) : null;

      var anamneseCompletaNova = lerCamposAnamneseDoFormulario(pacAntigo);
      var resumoRotina = anamneseCompletaNova.rotinaHorarios || (document.getElementById('nutri-pac-anamnese')?.value || '').trim();

      var dadosPac = {
        id: idEdit || ('pac_' + Date.now()),
        nome: nomeP,
        sexo: document.getElementById('nutri-pac-sexo')?.value || 'F',
        idade: parseInt(document.getElementById('nutri-pac-idade')?.value, 10) || 29,
        altura: parseInt(document.getElementById('nutri-pac-altura')?.value, 10) || 165,
        telefone: document.getElementById('nutri-pac-telefone')?.value || '',
        objetivo: document.getElementById('nutri-pac-objetivo')?.value || 'Recomposição Corporal',
        perfil: document.getElementById('nutri-pac-perfil')?.value || 'geral',
        status: document.getElementById('nutri-pac-status')?.value || 'ativo',
        anamnese: resumoRotina,
        anamneseCompleta: anamneseCompletaNova,
        avaliacoes: pacAntigo && Array.isArray(pacAntigo.avaliacoes) ? pacAntigo.avaliacoes : []
      };

      if (idEdit) {
        lista = lista.map(function (p) {
          return p.id === idEdit
            ? Object.assign({}, p, dadosPac, { avaliacoes: p.avaliacoes || [] })
            : p;
        });
      } else {
        lista.unshift(dadosPac);
      }
      salvarPacientes(lista);
      document.getElementById('nutri-form-paciente-box')?.classList.add('hidden');
      renderizarListaDePacientes();

      // Se estava editando dentro do prontuário aberto, atualiza o cabeçalho, cálculos e barra do Diário na hora
      var hubAberto = document.getElementById('nutri-paciente-hub-view') && !document.getElementById('nutri-paciente-hub-view').classList.contains('hidden');
      if (idEdit && hubAberto) {
        var pacAtualizado = lista.find(function (p) { return p.id === idEdit; });
        if (pacAtualizado) {
          if (document.getElementById('nutri-calc-sexo')) document.getElementById('nutri-calc-sexo').value = pacAtualizado.sexo || 'M';
          if (document.getElementById('nutri-calc-idade')) document.getElementById('nutri-calc-idade').value = pacAtualizado.idade || 30;
          if (document.getElementById('nutri-calc-altura')) document.getElementById('nutri-calc-altura').value = pacAtualizado.altura || 175;
          atualizarCabecalhoEKpisPaciente(pacAtualizado);
          atualizarCalculosTmbGetDoPaciente();
          if (typeof renderizarBarraPreferenciasAnamnese === 'function') {
            renderizarBarraPreferenciasAnamnese();
          }
        }
      }
      return;
    }

    var btnAbrirPac = e.target.closest('[data-abrir-paciente-id]');
    if (btnAbrirPac) {
      abrirProntuarioDoPaciente(btnAbrirPac.dataset.abrirPacienteId);
      return;
    }

    if (e.target.closest('#btn-nutri-voltar-lista-pacientes')) {
      salvarDiaAtualNoDiario();
      document.getElementById('nutri-form-paciente-box')?.classList.add('hidden');
      document.getElementById('nutri-paciente-hub-view')?.classList.add('hidden');
      document.getElementById('nutri-home-pacientes-view')?.classList.remove('hidden');
      renderizarListaDePacientes();
      return;
    }

    // Botão "✏️ Editar Paciente" dentro do Prontuário ou "✏️ Editar Preferidos" no Diário
    var btnEditarPac = e.target.closest('#btn-nutri-editar-pac-atual, #btn-nutri-editar-paciente, #btn-editar-paciente, #btn-editar-preferencias-anamnese') ||
      (e.target.closest('#nutri-paciente-hub-view button') && /editar\s+(paciente|preferidos)/i.test(e.target.closest('#nutri-paciente-hub-view button').textContent || ''));
    if (btnEditarPac) {
      var pacEd = obterPacienteAtivo();
      if (!pacEd) return;

      var formBox = document.getElementById('nutri-form-paciente-box');
      var hubView = document.getElementById('nutri-paciente-hub-view');
      if (formBox && hubView) {
        // Move o formulário para logo abaixo do cabeçalho do prontuário para ficar visível
        if (!hubView.contains(formBox)) {
          hubView.insertBefore(formBox, hubView.children[1] || hubView.firstChild);
        }
        if (document.getElementById('nutri-pac-id')) document.getElementById('nutri-pac-id').value = pacEd.id;
        if (document.getElementById('nutri-form-paciente-titulo')) {
          document.getElementById('nutri-form-paciente-titulo').textContent = '✏️ Editar Paciente & Anamnese: ' + pacEd.nome;
        }
        if (document.getElementById('nutri-pac-nome')) document.getElementById('nutri-pac-nome').value = pacEd.nome || '';
        if (document.getElementById('nutri-pac-sexo')) document.getElementById('nutri-pac-sexo').value = pacEd.sexo || 'M';
        if (document.getElementById('nutri-pac-idade')) document.getElementById('nutri-pac-idade').value = pacEd.idade || 30;
        if (document.getElementById('nutri-pac-altura')) document.getElementById('nutri-pac-altura').value = pacEd.altura || 170;
        if (document.getElementById('nutri-pac-telefone')) document.getElementById('nutri-pac-telefone').value = pacEd.telefone || '';
        if (document.getElementById('nutri-pac-objetivo')) document.getElementById('nutri-pac-objetivo').value = pacEd.objetivo || 'Recomposição Corporal';
        if (document.getElementById('nutri-pac-perfil')) document.getElementById('nutri-pac-perfil').value = pacEd.perfil || 'geral';
        if (document.getElementById('nutri-pac-status')) document.getElementById('nutri-pac-status').value = pacEd.status || 'ativo';
        if (document.getElementById('nutri-pac-anamnese')) document.getElementById('nutri-pac-anamnese').value = pacEd.anamnese || '';

        preencherCamposAnamneseNoFormulario(pacEd);

        formBox.classList.remove('hidden');
        formBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (/preferidos/i.test(btnEditarPac.textContent || '')) {
          document.getElementById('nutri-anam-preferencias')?.focus();
        }
      }
      return;
    }

    if (e.target.closest('#btn-nutri-excluir-pac-atual')) {
      var pacEx = obterPacienteAtivo();
      if (pacEx && confirm('Deseja excluir o prontuário de ' + pacEx.nome + '?')) {
        salvarPacientes(lerPacientes().filter(function (p) { return p.id !== pacEx.id; }));
        document.getElementById('nutri-paciente-hub-view')?.classList.add('hidden');
        document.getElementById('nutri-home-pacientes-view')?.classList.remove('hidden');
        renderizarListaDePacientes();
      }
      return;
    }

    // Navegação entre as 5 etapas internas do paciente
    var btnStepPac = e.target.closest('.nutri-pac-step-btn[data-pac-step]');
    if (btnStepPac) {
      alternarAbaInternaDoPaciente(btnStepPac.dataset.pacStep);
      return;
    }
    var btnIrStep = e.target.closest('[data-ir-pac-step]');
    if (btnIrStep) {
      alternarAbaInternaDoPaciente(btnIrStep.dataset.irPacStep);
      return;
    }
    if (e.target.closest('#btn-nutri-ir-para-pdf')) {
      alternarAbaInternaDoPaciente('pac-step-prescricao-pdf');
      return;
    }

    // Alternância de visualização na Aba 3 (Ambos / Apenas Diário / Apenas Orçamento)
    var btnVistaDiario = e.target.closest('.btn-nutri-vista-diario[data-vista-diario-pac]');
    if (btnVistaDiario) {
      var modoVista = btnVistaDiario.dataset.vistaDiarioPac;
      document.querySelectorAll('.btn-nutri-vista-diario').forEach(function (b) {
        b.classList.toggle('ativo', b === btnVistaDiario);
      });
      if (ancorasOriginaisDiario) {
        ancorasOriginaisDiario.cardDiario.classList.toggle('hidden', modoVista === 'orcamento');
        ancorasOriginaisDiario.cardOrc.classList.toggle('hidden', modoVista === 'diario');
      }
      return;
    }

    // Salvar Nova Avaliação Física do Paciente (Aba 1)
    if (e.target.closest('#btn-nutri-salvar-avaliacao')) {
      var pacAv = obterPacienteAtivo();
      var pesoAv = parseFloat(document.getElementById('aval-pac-peso')?.value);
      if (!pacAv || isNaN(pesoAv) || pesoAv <= 0) { alert('Informe o peso corporal da avaliação.'); return; }
      var gcAv = parseFloat(document.getElementById('aval-pac-gc')?.value) || 16;
      var novaAv = {
        id: 'av_' + Date.now(),
        data: document.getElementById('aval-pac-data')?.value || new Date().toISOString().split('T')[0],
        peso: pesoAv,
        gc: gcAv,
        cintura: parseFloat(document.getElementById('aval-circ-cintura')?.value) || 0,
        pescoco: parseFloat(document.getElementById('aval-circ-pescoco')?.value) || 0,
        quadril: parseFloat(document.getElementById('aval-circ-quadril')?.value) || 0,
        obs: document.getElementById('aval-pac-obs')?.value || ''
      };
      var listaAv = lerPacientes().map(function (p) {
        if (p.id !== pacAv.id) return p;
        if (!Array.isArray(p.avaliacoes)) p.avaliacoes = [];
        p.avaliacoes.push(novaAv);
        return p;
      });
      salvarPacientes(listaAv);
      atualizarCabecalhoEKpisPaciente(obterPacienteAtivo());
      return;
    }
    // Excluir Avaliação Física do Histórico do Paciente (Aba 1)
    var btnExcluirAv = e.target.closest('.btn-excluir-avaliacao-historico');
    if (btnExcluirAv) {
      var pacAvDel = obterPacienteAtivo();
      if (!pacAvDel) return;

      var dataBrDel = btnExcluirAv.dataset.avDataBr || '';
      var pesoDel = btnExcluirAv.dataset.avPeso || '';
      var resumoDel = dataBrDel + (pesoDel ? ' (' + pesoDel + ' kg)' : '');

      if (!confirm('Deseja realmente excluir a avaliação de ' + resumoDel + '?')) {
        return;
      }

      var avIdDel = btnExcluirAv.dataset.avId || '';
      var avIdxDel = parseInt(btnExcluirAv.dataset.avIdx, 10);

      var listaAtualizada = lerPacientes().map(function (p) {
        if (p.id !== pacAvDel.id) return p;
        if (!Array.isArray(p.avaliacoes)) return p;

        if (avIdDel) {
          p.avaliacoes = p.avaliacoes.filter(function (av) {
            return String(av.id || '') !== avIdDel;
          });
        } else if (!isNaN(avIdxDel) && avIdxDel >= 0 && avIdxDel < p.avaliacoes.length) {
          p.avaliacoes.splice(avIdxDel, 1);
        } else {
          var dataIsoDel = btnExcluirAv.dataset.avData || '';
          var posFallback = p.avaliacoes.findIndex(function (av) {
            var mesmoDia = normalizarParaIso(av.data) === dataIsoDel;
            var mesmoPeso = !pesoDel || Math.abs(Number(av.peso) - parseFloat(pesoDel)) < 0.05;
            return mesmoDia && mesmoPeso;
          });
          if (posFallback !== -1) p.avaliacoes.splice(posFallback, 1);
        }

        return p;
      });

      salvarPacientes(listaAtualizada);
      atualizarCabecalhoEKpisPaciente(obterPacienteAtivo());
      injetarBotoesFotoNoHistoricoAvaliacoes();
      setTimeout(injetarBotoesFotoNoHistoricoAvaliacoes, 50);
      return;
    }

    // Seleção de Fórmula TMB, Método GET e botão "Utilizar Macros no Diário do Paciente" (Aba 2)
    var btnUsarTmb = e.target.closest('[data-usar-tmb-id]');
    if (btnUsarTmb) {
      estadoCalcNutri.formulaTmbId = btnUsarTmb.dataset.usarTmbId;
      atualizarCalculosTmbGetDoPaciente();
      return;
    }
    var btnMetodoGet = e.target.closest('.btn-selecionar-metodo-get[data-metodo-get]');
    if (btnMetodoGet) {
      estadoCalcNutri.metodoGetId = btnMetodoGet.dataset.metodoGet;
      document.querySelectorAll('.nutri-get-metodo-card').forEach(function (c) {
        c.classList.toggle('ativo', c.dataset.metodoGet === estadoCalcNutri.metodoGetId);
      });
      document.querySelectorAll('.btn-selecionar-metodo-get').forEach(function (b) {
        var ativo = b.dataset.metodoGet === estadoCalcNutri.metodoGetId;
        b.classList.toggle('ativo', ativo);
        b.textContent = ativo ? 'Selecionado ✓' : 'Usar este';
      });
      atualizarCalculosTmbGetDoPaciente();
      return;
    }
    if (e.target.closest('#btn-nutri-utilizar-macros')) {
      atualizarCalculosTmbGetDoPaciente();
      var m = estadoCalcNutri.ultimosMacrosCalculados;
      var pacM = obterPacienteAtivo();
      if (pacM) {
        var dataHj = new Date().toLocaleDateString('pt-BR');
        var listaM = lerPacientes().map(function (p) {
          if (p.id !== pacM.id) return p;
          p.dietaAtual = { kcal: m.kcal, prot: m.prot, gord: m.gord, carb: m.carb, data: dataHj };
          return p;
        });
        salvarPacientes(listaM);
        atualizarCabecalhoEKpisPaciente(obterPacienteAtivo());
      }
      alternarAbaInternaDoPaciente('pac-step-diario-orcamento');
      var novaDietaObj = {
        dataCalculo: new Date().toLocaleDateString('pt-BR'),
        metaKcal: m.kcal + ' kcal',
        protG: m.prot + ' g',
        protKcal: (m.prot * 4) + ' kcal',
        gordG: m.gord + ' g',
        gordKcal: (m.gord * 9) + ' kcal',
        carbG: m.carb + ' g',
        carbKcal: (m.carb * 4) + ' kcal'
      };
      localStorage.setItem('dieta_ativa_perfil', JSON.stringify(novaDietaObj));
      localStorage.removeItem('orcamentos_semanais_ciclos');
      aplicarNoPlaneamentoAtivo(novaDietaObj);
      inicializarEstadoSemanal();
      recalcularRedistribuicaoSemanal(true);
      distribuirMacrosIgualmente();
      return;
    }

    // Acordeão da Anamnese & Edição Rápida de Preferidos
    if (e.target.closest('#card-prontuario-anamnese-completa .nutri-bloco-topo')) {
      var pacAn = obterPacienteAtivo();
      if (pacAn) {
        estadoAbertoAnamnesePorPac[pacAn.nome] = !estadoAbertoAnamnesePorPac[pacAn.nome];
        renderizarCardAnamneseNoProntuario(pacAn);
      }
      return;
    }
    if (e.target.closest('#btn-abrir-edicao-rapida-pref')) {
      document.getElementById('box-edicao-rapida-pref')?.classList.toggle('hidden');
      return;
    }
    if (e.target.closest('#btn-salvar-rapido-pref-anamnese')) {
      var novoTxt = (document.getElementById('input-rapido-pref-anamnese')?.value || '').trim();
      var pacPref = obterPacienteAtivo();
      if (pacPref) {
        var listaPref = lerPacientes().map(function (p) {
          if (p.id !== pacPref.id) return p;
          if (!p.anamneseCompleta) p.anamneseCompleta = {};
          p.anamneseCompleta.preferencias = novoTxt;
          return p;
        });
        salvarPacientes(listaPref);
      }
      contadorRotacaoDieta = 0;
      renderizarBarraPreferenciasAnamnese();
      return;
    }

    // Foto do Paciente no Prontuário
    if (e.target.closest('#nutri-pac-avatar-trigger')) {
      document.getElementById('input-file-foto-paciente')?.click();
      return;
    }
    if (e.target.closest('#btn-remover-foto-pac')) {
      var pacFoto = obterPacienteAtivo();
      if (pacFoto) {
        salvarPacientes(lerPacientes().map(function (p) {
          if (p.id === pacFoto.id) delete p.fotoPerfil;
          return p;
        }));
        atualizarCabecalhoEKpisPaciente(obterPacienteAtivo());
        renderizarListaDePacientes();
      }
      return;
    }

    // Impressão PDF A4
    if (e.target.closest('#btn-presc-imprimir-pdf')) {
      e.preventDefault();
      imprimirPrescricaoPDF();
    }
  });

  // Recalcula TMB/GET em tempo real ao alterar qualquer campo na Aba 2 do paciente
  document.getElementById('pac-step-calculo-dieta')?.addEventListener('input', atualizarCalculosTmbGetDoPaciente);
  document.getElementById('pac-step-calculo-dieta')?.addEventListener('change', atualizarCalculosTmbGetDoPaciente);
  document.getElementById('nutri-busca-paciente')?.addEventListener('input', renderizarListaDePacientes);
  document.getElementById('nutri-filtro-status-paciente')?.addEventListener('change', renderizarListaDePacientes);

  // Upload de foto do paciente
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'input-file-foto-paciente' && e.target.files && e.target.files[0]) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var cv = document.createElement('canvas'); cv.width = 240; cv.height = 240;
          var m = Math.min(img.width, img.height);
          cv.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 240, 240);
          var b64 = cv.toDataURL('image/jpeg', 0.84);
          var pacAt = obterPacienteAtivo();
          if (pacAt) {
            salvarPacientes(lerPacientes().map(function (p) {
              if (p.id === pacAt.id) p.fotoPerfil = b64;
              return p;
            }));
            atualizarCabecalhoEKpisPaciente(obterPacienteAtivo());
            renderizarListaDePacientes();
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(e.target.files[0]);
    }
  });

  // =========================================================================
  // 10. Ferramenta "Antes x Depois" (Álbum de Evolução + Integração Histórico)
  // =========================================================================
  var estadoAntesDepois = {
    abaAtiva: 'curva', // 'curva' | 'fotos'
    filtroAngulo: 'todos',
    fotoAntesId: null,
    fotoDepoisId: null,
    slotDestinoUpload: 'antes', // 'antes' | 'depois'
    ultimoPacId: null,
    rascunhoAvaliacao: null // { data, peso, gc, obs } vindo do Histórico de Avaliações
  };

  function comprimirImagemEvolucao(file, callback) {
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var maxDim = 720;
        var w = img.width;
        var h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        var cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        callback(cv.toDataURL('image/jpeg', 0.80));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function localizarCardCurvaEvolucao() {
    var stepVisao = document.getElementById('pac-step-visao-geral') || document.getElementById('nutri-paciente-hub-view');
    if (!stepVisao) return null;

    var cards = Array.from(stepVisao.querySelectorAll('.painel-card, .nutri-card-bloco'));
    return cards.find(function (c) {
      return /curva\s+de\s+evolu/i.test(c.textContent || '');
    }) || null;
  }

  function prepararEstruturaCardEvolucaoEAntesDepois() {
    var card = localizarCardCurvaEvolucao();
    if (!card) return null;

    card.style.position = 'relative';

    // Garante que nenhuma seta lateral exista fora da aba Antes x Depois
    var oldPrev = document.getElementById('btn-nav-lateral-evolucao-prev');
    var oldNext = document.getElementById('btn-nav-lateral-evolucao-next');
    if (oldPrev) oldPrev.remove();
    if (oldNext) oldNext.remove();

    var wrapCurva = document.getElementById('nutri-view-curva-evolucao');
    var wrapFotos = document.getElementById('nutri-view-antes-depois');

    if (!wrapCurva) {
      wrapCurva = document.createElement('div');
      wrapCurva.id = 'nutri-view-curva-evolucao';
      while (card.firstChild) {
        wrapCurva.appendChild(card.firstChild);
      }
      card.appendChild(wrapCurva);
    }

    if (!wrapFotos) {
      wrapFotos = document.createElement('div');
      wrapFotos.id = 'nutri-view-antes-depois';
      wrapFotos.className = 'hidden';
      card.appendChild(wrapFotos);
    }

    // Barra exclusiva no topo para alternar entre Curva Corporal e Antes x Depois
    if (!document.getElementById('nutri-badge-atalho-antes-depois')) {
      var topoCurva = wrapCurva.firstElementChild;
      if (topoCurva) {
        topoCurva.style.display = 'flex';
        topoCurva.style.justifyContent = 'space-between';
        topoCurva.style.alignItems = 'center';
        topoCurva.style.flexWrap = 'wrap';
        topoCurva.style.gap = '10px';

        var pillSwitch = document.createElement('div');
        pillSwitch.id = 'nutri-badge-atalho-antes-depois';
        pillSwitch.style.cssText = 'display:inline-flex; align-items:center; gap:6px; background:rgba(255,255,255,0.03); padding:4px; border-radius:9px; border:1px solid rgba(255,255,255,0.08);';
        pillSwitch.innerHTML =
          '<button type="button" data-alternar-view-evolucao="curva" style="padding:5px 11px; border-radius:6px; background:#00c462; border:none; color:#06120b; font-size:0.75rem; font-weight:800; cursor:pointer;">📈 Curva Corporal</button>' +
          '<button type="button" data-alternar-view-evolucao="fotos" style="padding:5px 11px; border-radius:6px; background:transparent; border:none; color:#d1d5db; font-size:0.75rem; font-weight:700; cursor:pointer;">📸 Antes x Depois</button>';
        topoCurva.appendChild(pillSwitch);
      }
    }

    return { card: card, wrapCurva: wrapCurva, wrapFotos: wrapFotos };
  }

  // Injeta os botões "📸 Usar na Foto" e "🗑️ Excluir" em cada registro do "Histórico de Avaliações do Paciente"
  function injetarBotoesFotoNoHistoricoAvaliacoes() {
    if (window.__nlExecutandoInjecaoHist) return;
    window.__nlExecutandoInjecaoHist = true;

    try {
      var stepVisao = document.getElementById('pac-step-visao-geral') || document.getElementById('nutri-paciente-hub-view');
      if (!stepVisao) return;

      var cards = Array.from(stepVisao.querySelectorAll('.painel-card, .nutri-card-bloco'));
      var cardHistorico = cards.find(function (c) {
        return /hist[oó]rico\s+de\s+avalia[cç][oõ]es/i.test(c.textContent || '');
      });
      if (!cardHistorico) return;

      var tabela = cardHistorico.querySelector('table');
      if (!tabela) return;

      var theadRow = tabela.querySelector('thead tr');
      if (theadRow) {
        var thAcao = theadRow.querySelector('.th-acao-foto-evolucao');
        if (!thAcao) {
          thAcao = document.createElement('th');
          thAcao.className = 'th-acao-foto-evolucao';
          thAcao.style.textAlign = 'right';
          thAcao.textContent = 'AÇÕES';
          theadRow.appendChild(thAcao);
        } else if (thAcao.textContent !== 'AÇÕES') {
          thAcao.textContent = 'AÇÕES';
        }
      }

      var pac = obterPacienteAtivo();
      var avals = (pac && Array.isArray(pac.avaliacoes)) ? pac.avaliacoes : [];
      var rows = Array.from(tabela.querySelectorAll('tbody tr'));
      var indicesJaUsados = new Set();

      rows.forEach(function (tr, rowIndex) {
        var tds = Array.from(tr.querySelectorAll('td'));
        if (tds.length < 4) return;

        var dataTxt = (tds[0].textContent || '').trim();
        var pesoTxt = (tds[1].textContent || '').replace(/[^\d.,]/g, '').replace(',', '.');
        var gcTxt = (tds[3].textContent || '').replace(/[^\d.,]/g, '').replace(',', '.');
        var medidasTxt = tds[5] ? (tds[5].textContent || '').trim() : '';
        var obsTxt = tds[7] ? (tds[7].textContent || '').trim() : '';

        var avIndex = -1;
        for (var i = 0; i < avals.length; i++) {
          if (indicesJaUsados.has(i)) continue;
          var av = avals[i];
          var dBr = formatarDataIsoParaBr(av.data);
          var mesmoDia = dBr === dataTxt;
          var mesmoPeso = !pesoTxt || Math.abs(Number(av.peso) - parseFloat(pesoTxt)) < 0.05;
          var mesmoGc = !gcTxt || Math.abs(Number(av.gc || av.bf || 0) - parseFloat(gcTxt)) < 0.15;
          var mesmaCoxa = !av.coxa || !medidasTxt.includes('Coxa:') || medidasTxt.includes('Coxa: ' + av.coxa + 'cm');
          var mesmaCint = !av.cintura || !medidasTxt.includes('Cint:') || medidasTxt.includes('Cint: ' + av.cintura + 'cm');

          if (mesmoDia && mesmoPeso && mesmoGc && mesmaCoxa && mesmaCint) {
            avIndex = i;
            break;
          }
        }

        if (avIndex === -1) {
          for (var j = 0; j < avals.length; j++) {
            if (indicesJaUsados.has(j)) continue;
            if (formatarDataIsoParaBr(avals[j].data) === dataTxt) {
              avIndex = j;
              break;
            }
          }
        }

        if (avIndex === -1 && rowIndex < avals.length && !indicesJaUsados.has(rowIndex)) {
          avIndex = rowIndex;
        }

        if (avIndex !== -1) {
          indicesJaUsados.add(avIndex);
        }

        var avMatch = avIndex !== -1 ? avals[avIndex] : null;
        var avId = avMatch && avMatch.id ? String(avMatch.id) : '';
        var dataIso = avMatch && avMatch.data ? normalizarParaIso(avMatch.data) : normalizarParaIso(dataTxt);
        var pesoFinal = avMatch && avMatch.peso ? avMatch.peso : pesoTxt;
        var gcFinal = avMatch && (avMatch.gc || avMatch.bf) ? (avMatch.gc || avMatch.bf) : gcTxt;
        var obsFinal = (avMatch && avMatch.obs ? avMatch.obs : obsTxt) || ('Avaliação de ' + dataTxt);

        var tdAcao = tr.querySelector('.td-acao-foto-evolucao');
        if (!tdAcao) {
          tdAcao = document.createElement('td');
          tdAcao.className = 'td-acao-foto-evolucao';
          tdAcao.style.textAlign = 'right';
          tdAcao.style.whiteSpace = 'nowrap';
          tr.appendChild(tdAcao);
        }

        var btnFoto = tdAcao.querySelector('.btn-usar-avaliacao-na-foto');
        var btnExcluir = tdAcao.querySelector('.btn-excluir-avaliacao-historico');

        if (!btnFoto || !btnExcluir) {
          tdAcao.innerHTML =
            '<div style="display:inline-flex; align-items:center; justify-content:flex-end; gap:6px;">' +
              '<button type="button" class="btn-usar-avaliacao-na-foto" ' +
                'data-av-data="' + (dataIso || '') + '" ' +
                'data-av-peso="' + (pesoFinal || '') + '" ' +
                'data-av-gc="' + (gcFinal || '') + '" ' +
                'data-av-obs="' + String(obsFinal).replace(/"/g, '&quot;') + '" ' +
                'title="Preencher automaticamente o comparativo visual Antes x Depois com os dados desta avaliação" ' +
                'style="padding:5px 10px; border-radius:7px; background:rgba(0,196,98,0.14); border:1px solid rgba(0,196,98,0.42); color:#34d399; font-size:0.73rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.16s ease;">' +
                '📸 Usar na Foto' +
              '</button>' +
              '<button type="button" class="btn-excluir-avaliacao-historico" ' +
                'data-av-id="' + avId + '" ' +
                'data-av-idx="' + avIndex + '" ' +
                'data-av-data-br="' + dataTxt + '" ' +
                'data-av-data="' + (dataIso || '') + '" ' +
                'data-av-peso="' + (pesoFinal || '') + '" ' +
                'title="Excluir esta avaliação do histórico do paciente" ' +
                'style="padding:5px 9px; border-radius:7px; background:rgba(239,68,68,0.14); border:1px solid rgba(239,68,68,0.42); color:#f87171; font-size:0.73rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px; transition:all 0.16s ease;">' +
                '🗑️ Excluir' +
              '</button>' +
            '</div>';
        } else {
          if (btnFoto.dataset.avData !== (dataIso || '')) btnFoto.dataset.avData = dataIso || '';
          if (btnFoto.dataset.avPeso !== String(pesoFinal || '')) btnFoto.dataset.avPeso = String(pesoFinal || '');
          if (btnFoto.dataset.avGc !== String(gcFinal || '')) btnFoto.dataset.avGc = String(gcFinal || '');
          if (btnFoto.dataset.avObs !== String(obsFinal)) btnFoto.dataset.avObs = String(obsFinal);

          if (btnExcluir.dataset.avId !== avId) btnExcluir.dataset.avId = avId;
          if (btnExcluir.dataset.avIdx !== String(avIndex)) btnExcluir.dataset.avIdx = String(avIndex);
          if (btnExcluir.dataset.avDataBr !== dataTxt) btnExcluir.dataset.avDataBr = dataTxt;
          if (btnExcluir.dataset.avData !== (dataIso || '')) btnExcluir.dataset.avData = dataIso || '';
          if (btnExcluir.dataset.avPeso !== String(pesoFinal || '')) btnExcluir.dataset.avPeso = String(pesoFinal || '');
        }
      });
    } finally {
      window.__nlExecutandoInjecaoHist = false;
    }
  }

  function obterListaFotosAlbumFiltrada(pac) {
    var fotos = (pac && Array.isArray(pac.fotosEvolucao)) ? pac.fotosEvolucao.slice() : [];
    fotos.sort(function (a, b) {
      return String(a.data || '').localeCompare(String(b.data || ''));
    });
    if (estadoAntesDepois.filtroAngulo === 'todos') return fotos;
    var filtradas = fotos.filter(function (f) {
      return normalizarTextoTaco(f.angulo || 'frente') === normalizarTextoTaco(estadoAntesDepois.filtroAngulo);
    });
    return filtradas.length > 0 ? filtradas : fotos;
  }

  // Navega pelas fotos registradas no álbum de evolução (setas laterais ◀ e ▶)
  function navegarAlbumEvolucaoPaciente(direcao) {
    var pac = obterPacienteAtivo();
    var lista = obterListaFotosAlbumFiltrada(pac);
    if (!lista || lista.length === 0) {
      if (typeof exibirToastConfirmacaoNutri === 'function') {
        exibirToastConfirmacaoNutri('Adicione fotos nos quadros ANTES e DEPOIS para navegar pelo álbum.');
      }
      return;
    }
    if (lista.length === 1) {
      if (typeof exibirToastConfirmacaoNutri === 'function') {
        exibirToastConfirmacaoNutri('Apenas 1 foto registrada no álbum. Adicione novas fotos futuras para navegar entre elas.');
      }
      return;
    }

    var idxAntes = lista.findIndex(function (f) { return f.id === estadoAntesDepois.fotoAntesId; });
    if (idxAntes === -1) idxAntes = 0;

    var idxAtual = lista.findIndex(function (f) { return f.id === estadoAntesDepois.fotoDepoisId; });
    if (idxAtual === -1) idxAtual = lista.length - 1;

    var total = lista.length;
    var proximoIdx = (idxAtual + direcao + total) % total;

    // Se houver 3 ou mais fotos, evita repetir a mesma foto que está fixada no quadro ANTES
    if (total > 2 && proximoIdx === idxAntes) {
      proximoIdx = (proximoIdx + direcao + total) % total;
    }

    estadoAntesDepois.fotoDepoisId = lista[proximoIdx].id;
    renderizarPainelAntesDepoisPaciente();
  }

  function alternarModoCurvaOuAntesDepois(modoDestino) {
    var est = prepararEstruturaCardEvolucaoEAntesDepois();
    if (!est) return;

    estadoAntesDepois.abaAtiva = modoDestino === 'fotos' ? 'fotos' : 'curva';

    var mostrarFotos = estadoAntesDepois.abaAtiva === 'fotos';
    est.wrapCurva.classList.toggle('hidden', mostrarFotos);
    est.wrapFotos.classList.toggle('hidden', !mostrarFotos);

    if (mostrarFotos) {
      renderizarPainelAntesDepoisPaciente();
    }
  }

  function renderizarPainelAntesDepoisPaciente() {
    var est = prepararEstruturaCardEvolucaoEAntesDepois();
    var pac = obterPacienteAtivo();
    if (!est || !pac) return;

    var fotos = Array.isArray(pac.fotosEvolucao) ? pac.fotosEvolucao.slice() : [];
    fotos.sort(function (a, b) {
      return String(a.data || '').localeCompare(String(b.data || ''));
    });

    if (estadoAntesDepois.ultimoPacId !== pac.id) {
      estadoAntesDepois.ultimoPacId = pac.id;
      estadoAntesDepois.filtroAngulo = 'todos';
      estadoAntesDepois.fotoAntesId = fotos.length > 0 ? fotos[0].id : null;
      estadoAntesDepois.fotoDepoisId = fotos.length > 1 ? fotos[fotos.length - 1].id : null;
      estadoAntesDepois.rascunhoAvaliacao = null;
    }

    var listaComparacao = obterListaFotosAlbumFiltrada(pac);

    var fotoAntes = listaComparacao.find(function (f) { return f.id === estadoAntesDepois.fotoAntesId; }) || listaComparacao[0] || null;
    var fotoDepois = listaComparacao.find(function (f) { return f.id === estadoAntesDepois.fotoDepoisId; }) ||
      (listaComparacao.length > 1 ? listaComparacao[listaComparacao.length - 1] : null);

    if (fotoAntes) estadoAntesDepois.fotoAntesId = fotoAntes.id;
    if (fotoDepois) estadoAntesDepois.fotoDepoisId = fotoDepois.id;

    var idxAlbumDepois = fotoDepois ? listaComparacao.findIndex(function (f) { return f.id === fotoDepois.id; }) : -1;
    var indicadorAlbumTxt = listaComparacao.length > 0 && idxAlbumDepois !== -1
      ? ('📖 Álbum de Evolução • Foto ' + (idxAlbumDepois + 1) + ' de ' + listaComparacao.length)
      : '📖 Álbum de Evolução';

    var avals = Array.isArray(pac.avaliacoes) ? pac.avaliacoes : [];
    var ultAval = avals.length > 0 ? avals[avals.length - 1] : null;
    var rasc = estadoAntesDepois.rascunhoAvaliacao;

    var dataFormDefault = (rasc && rasc.data) ? rasc.data : obterDataIsoHojeLocal();
    var pesoFormDefault = (rasc && rasc.peso !== null && rasc.peso !== undefined && rasc.peso !== '')
      ? rasc.peso
      : (ultAval && ultAval.peso ? ultAval.peso : '');
    var gcFormDefault = (rasc && rasc.gc !== null && rasc.gc !== undefined && rasc.gc !== '')
      ? rasc.gc
      : (ultAval && ultAval.gc ? ultAval.gc : '');
    var obsFormDefault = (rasc && rasc.obs) ? String(rasc.obs).replace(/"/g, '&quot;') : '';

    var badgeDeltaHtml = '';
    if (fotoAntes && fotoDepois && fotoAntes.id !== fotoDepois.id) {
      var partesDelta = [];
      if (fotoAntes.peso && fotoDepois.peso) {
        var dP = Number((Number(fotoDepois.peso) - Number(fotoAntes.peso)).toFixed(1));
        partesDelta.push((dP > 0 ? '+' : '') + dP + ' kg');
      }
      if (fotoAntes.gc && fotoDepois.gc) {
        var dG = Number((Number(fotoDepois.gc) - Number(fotoAntes.gc)).toFixed(1));
        partesDelta.push((dG > 0 ? '+' : '') + dG + '% GC');
      }
      if (partesDelta.length > 0) {
        badgeDeltaHtml = '<span style="padding:3px 9px; border-radius:999px; background:rgba(0,196,98,0.2); border:1px solid rgba(0,196,98,0.45); color:#34d399; font-size:0.72rem; font-weight:800;">' + partesDelta.join(' • ') + '</span>';
      }
    }

    var montarOpcoesSelect = function (idSelecionado) {
      if (listaComparacao.length === 0) return '<option value="">Nenhuma foto registrada</option>';
      return listaComparacao.map(function (f, i) {
        var sel = f.id === idSelecionado ? ' selected' : '';
        var infoExtra = [
          formatarDataIsoParaBr(f.data),
          f.angulo || 'Frente',
          f.peso ? (f.peso + ' kg') : ''
        ].filter(Boolean).join(' • ');
        return '<option value="' + f.id + '"' + sel + '>#' + (i + 1) + ' — ' + infoExtra + '</option>';
      }).join('');
    };

    var btnFiltroAnguloHtml = function (idAng, rotulo) {
      var ativo = estadoAntesDepois.filtroAngulo === idAng;
      return '<button type="button" data-filtro-angulo-foto="' + idAng + '" style="padding:5px 11px; border-radius:999px; font-size:0.74rem; font-weight:700; cursor:pointer; border:1px solid ' +
        (ativo ? '#00c462' : 'rgba(255,255,255,0.12)') + '; background:' +
        (ativo ? 'rgba(0,196,98,0.18)' : 'rgba(255,255,255,0.03)') + '; color:' +
        (ativo ? '#34d399' : '#d1d5db') + ';">' + rotulo + '</button>';
    };

    var renderCardFotoSlot = function (tipo, fotoObj, badgeExtraTopo) {
      var ehAntes = tipo === 'antes';
      var tituloSlot = ehAntes ? 'ANTES (INÍCIO / REFERÊNCIA)' : 'DEPOIS (EVOLUÇÃO / ATUAL)';
      var corTag = ehAntes ? '#9ca3af' : '#34d399';
      var bgTag = ehAntes ? 'rgba(255,255,255,0.12)' : 'rgba(0,196,98,0.22)';

      if (!fotoObj) {
        return (
          '<div style="background:#12151a; border:1px dashed rgba(0,196,98,0.35); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:10px;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center;">' +
              '<span style="font-size:0.76rem; font-weight:800; color:' + corTag + '; text-transform:uppercase;">' + tituloSlot + '</span>' +
            '</div>' +
            '<div data-abrir-upload-slot="' + tipo + '" style="height:330px; border-radius:10px; background:rgba(255,255,255,0.02); display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:20px; cursor:pointer; gap:8px; transition:background 0.2s ease;">' +
              '<span style="font-size:2.1rem;">📷</span>' +
              '<strong style="color:#ffffff; font-size:0.9rem;">Adicionar Foto ' + (ehAntes ? 'ANTES' : 'DEPOIS') + '</strong>' +
              '<small style="color:#9ca3af; font-size:0.76rem;">Clique aqui para selecionar a foto do paciente e registrar com os dados acima</small>' +
            '</div>' +
          '</div>'
        );
      }

      var detalhesRodape = [
        fotoObj.peso ? ('Peso: <strong>' + fotoObj.peso + ' kg</strong>') : '',
        fotoObj.gc ? ('%GC: <strong>' + fotoObj.gc + '%</strong>') : '',
        'Ângulo: <strong>' + (fotoObj.angulo || 'Frente') + '</strong>'
      ].filter(Boolean).join(' • ');

      return (
        '<div style="background:#12151a; border:1px solid ' + (ehAntes ? 'rgba(255,255,255,0.1)' : 'rgba(0,196,98,0.35)') + '; border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:10px;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">' +
            '<span style="padding:3px 9px; border-radius:6px; background:' + bgTag + '; color:' + corTag + '; font-size:0.73rem; font-weight:800;">' + tituloSlot + '</span>' +
            '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
              (badgeExtraTopo || '') +
              '<button type="button" data-abrir-upload-slot="' + tipo + '" style="padding:4px 9px; border-radius:6px; background:rgba(0,196,98,0.16); border:1px solid rgba(0,196,98,0.4); color:#34d399; font-size:0.71rem; font-weight:700; cursor:pointer;">📷 + Nova Foto</button>' +
            '</div>' +
          '</div>' +
          '<select data-select-comparacao-foto="' + tipo + '" style="width:100%; padding:7px 10px; border-radius:8px; background:#181c22; border:1px solid rgba(255,255,255,0.12); color:#fff; font-size:0.78rem;">' +
            montarOpcoesSelect(fotoObj.id) +
          '</select>' +
          '<div style="position:relative; height:350px; border-radius:10px; background:#0b0d10; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid rgba(255,255,255,0.06);">' +
            '<img src="' + fotoObj.imagem + '" alt="' + tituloSlot + '" style="max-width:100%; max-height:100%; object-fit:contain; display:block;">' +
            '<span style="position:absolute; top:10px; left:10px; padding:4px 9px; border-radius:6px; background:rgba(11,13,16,0.82); color:#fff; font-size:0.73rem; font-weight:700; border:1px solid rgba(255,255,255,0.12);">📅 ' + formatarDataIsoParaBr(fotoObj.data) + '</span>' +
          '</div>' +
          '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.76rem; color:#d1d5db;">' +
            '<span>' + detalhesRodape + '</span>' +
            (fotoObj.obs ? '<small style="color:#9ca3af;">📝 ' + fotoObj.obs + '</small>' : '') +
          '</div>' +
        '</div>'
      );
    };

    var galeriaMiniaturasHtml = fotos.length === 0
      ? ''
      : '<div style="margin-top:6px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.08);">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">' +
            '<strong style="font-size:0.8rem; color:#d1d5db;">🗂️ Linha do Tempo Fotográfica (' + fotos.length + ' registro' + (fotos.length > 1 ? 's' : '') + ')</strong>' +
            '<small style="font-size:0.73rem; color:#9ca3af;">Clique para definir no comparativo acima</small>' +
          '</div>' +
          '<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(155px, 1fr)); gap:10px;">' +
            fotos.map(function (f) {
              var ehA = fotoAntes && fotoAntes.id === f.id;
              var ehD = fotoDepois && fotoDepois.id === f.id;
              return (
                '<div style="background:#12151a; border:1px solid ' + (ehD ? '#00c462' : (ehA ? '#38bdf8' : 'rgba(255,255,255,0.08)')) + '; border-radius:9px; padding:8px; display:flex; flex-direction:column; gap:6px;">' +
                  '<div style="position:relative; height:115px; border-radius:6px; background:#0b0d10; overflow:hidden; display:flex; align-items:center; justify-content:center;">' +
                    '<img src="' + f.imagem + '" alt="Registro" style="max-width:100%; max-height:100%; object-fit:cover;">' +
                    '<button type="button" data-excluir-foto-evolucao="' + f.id + '" title="Excluir foto" style="position:absolute; top:4px; right:4px; width:22px; height:22px; border-radius:6px; background:rgba(239,68,68,0.85); border:none; color:#fff; font-size:0.7rem; font-weight:800; cursor:pointer;">✕</button>' +
                  '</div>' +
                  '<div style="font-size:0.72rem; color:#e5e7eb; line-height:1.3;">' +
                    '<strong>' + formatarDataIsoParaBr(f.data) + '</strong> • ' + (f.angulo || 'Frente') +
                    (f.peso ? '<span style="display:block; color:#34d399;">' + f.peso + ' kg' + (f.gc ? ' (' + f.gc + '%)' : '') + '</span>' : '') +
                  '</div>' +
                  '<div style="display:flex; gap:4px;">' +
                    '<button type="button" data-definir-slot-foto="antes" data-foto-id="' + f.id + '" style="flex:1; padding:4px; border-radius:5px; font-size:0.68rem; font-weight:700; cursor:pointer; border:1px solid rgba(56,189,248,0.4); background:' + (ehA ? 'rgba(56,189,248,0.22)' : 'transparent') + '; color:#38bdf8;">Antes</button>' +
                    '<button type="button" data-definir-slot-foto="depois" data-foto-id="' + f.id + '" style="flex:1; padding:4px; border-radius:5px; font-size:0.68rem; font-weight:700; cursor:pointer; border:1px solid rgba(0,196,98,0.4); background:' + (ehD ? 'rgba(0,196,98,0.22)' : 'transparent') + '; color:#34d399;">Depois</button>' +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>';

    var estiloSetaAlbum = 'position:absolute; top:50%; transform:translateY(-50%); z-index:25; width:36px; height:64px; border-radius:10px; background:#14181e; border:1px solid rgba(0,196,98,0.5); color:#34d399; font-size:1.05rem; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; box-shadow:0 6px 20px rgba(0,0,0,0.55); transition:all 0.18s ease;';

    est.wrapFotos.innerHTML =
      '<div style="display:flex; flex-direction:column; gap:14px;">' +
        // Cabeçalho com alternância exclusiva pelos botões superiores
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
          '<div>' +
            '<h3 style="margin:0; font-size:1.02rem; color:#fff;">📸 Comparativo Visual: Antes x Depois do Paciente</h3>' +
            '<p style="margin:3px 0 0 0; font-size:0.78rem; color:#9ca3af;">Compare registros fotográficos do início do acompanhamento com consultas futuras lado a lado.</p>' +
          '</div>' +
          '<div style="display:inline-flex; align-items:center; gap:4px; background:rgba(255,255,255,0.03); padding:4px; border-radius:9px; border:1px solid rgba(255,255,255,0.08);">' +
            '<button type="button" data-alternar-view-evolucao="curva" style="padding:5px 11px; border-radius:6px; background:transparent; border:none; color:#d1d5db; font-size:0.75rem; font-weight:700; cursor:pointer;">📈 Curva Corporal</button>' +
            '<button type="button" data-alternar-view-evolucao="fotos" style="padding:5px 11px; border-radius:6px; background:#00c462; border:none; color:#06120b; font-size:0.75rem; font-weight:800; cursor:pointer;">📸 Antes x Depois</button>' +
          '</div>' +
        '</div>' +

        // Quadro de Dados do Registro
        '<div id="box-form-nova-foto-evolucao" style="padding:14px; border-radius:10px; background:rgba(0,196,98,0.05); border:1px solid rgba(0,196,98,0.28); transition:box-shadow 0.3s ease;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">' +
            '<strong style="color:#34d399; font-size:0.83rem;">📷 Dados do Registro Fotográfico de Evolução</strong>' +
            (rasc
              ? '<span style="padding:3px 9px; border-radius:999px; background:rgba(0,196,98,0.18); color:#34d399; font-size:0.72rem; font-weight:700;">✓ Preenchido com a avaliação de ' + formatarDataIsoParaBr(rasc.data) + '</span>'
              : '<span style="font-size:0.73rem; color:#9ca3af;">Ajuste os dados abaixo e clique em <strong>Adicionar Foto ANTES</strong> ou <strong>DEPOIS</strong></span>') +
          '</div>' +
          '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:10px; align-items:end;">' +
            '<div><label style="display:block; font-size:0.72rem; color:#d1d5db; margin-bottom:4px;">Data da Foto</label><input type="date" id="nutri-foto-data" value="' + dataFormDefault + '" style="width:100%; padding:7px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.79rem;"></div>' +
            '<div><label style="display:block; font-size:0.72rem; color:#d1d5db; margin-bottom:4px;">Posição / Ângulo</label><select id="nutri-foto-angulo" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.79rem;"><option value="Frente">Frente</option><option value="Perfil">Perfil (Lado)</option><option value="Costas">Costas</option></select></div>' +
            '<div><label style="display:block; font-size:0.72rem; color:#d1d5db; margin-bottom:4px;">Peso no Dia (kg)</label><input type="number" step="0.1" id="nutri-foto-peso" value="' + pesoFormDefault + '" placeholder="Ex: 82.5" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.79rem;"></div>' +
            '<div><label style="display:block; font-size:0.72rem; color:#d1d5db; margin-bottom:4px;">% Gordura (opcional)</label><input type="number" step="0.1" id="nutri-foto-gc" value="' + gcFormDefault + '" placeholder="Ex: 16.5" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.79rem;"></div>' +
            '<div><label style="display:block; font-size:0.72rem; color:#d1d5db; margin-bottom:4px;">Observação</label><input type="text" id="nutri-foto-obs" value="' + obsFormDefault + '" placeholder="Ex: Consulta inicial / 30 dias" style="width:100%; padding:8px 10px; border-radius:8px; background:#121519; border:1px solid rgba(255,255,255,0.14); color:#fff; font-size:0.79rem;"></div>' +
          '</div>' +
          '<input type="file" id="nutri-foto-arquivo-oculto" accept="image/*" style="display:none;">' +
        '</div>' +

        // Barra de Filtro por Ângulo + Contador do Álbum de Evolução
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
          '<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
            '<span style="font-size:0.75rem; color:#9ca3af;">Filtrar ângulo:</span>' +
            btnFiltroAnguloHtml('todos', 'Todas (' + fotos.length + ')') +
            btnFiltroAnguloHtml('Frente', 'Frente') +
            btnFiltroAnguloHtml('Perfil', 'Perfil (Lado)') +
            btnFiltroAnguloHtml('Costas', 'Costas') +
          '</div>' +
          '<span style="font-size:0.75rem; font-weight:700; color:#34d399; background:rgba(0,196,98,0.1); border:1px solid rgba(0,196,98,0.28); padding:4px 10px; border-radius:999px;">' + indicadorAlbumTxt + '</span>' +
        '</div>' +

        // Palco Lado a Lado (ANTES x DEPOIS) com Setas Laterais Exclusivas do Álbum de Evolução
        '<div id="nutri-album-evolucao-stage" style="position:relative; padding:0 14px;">' +
          '<button type="button" id="btn-album-evolucao-prev" title="Foto anterior no Álbum de Evolução" style="' + estiloSetaAlbum + ' left:-6px;">◀</button>' +
          '<button type="button" id="btn-album-evolucao-next" title="Próxima foto no Álbum de Evolução" style="' + estiloSetaAlbum + ' right:-6px;">▶</button>' +
          '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px;">' +
            renderCardFotoSlot('antes', fotoAntes, '') +
            renderCardFotoSlot('depois', fotoDepois, badgeDeltaHtml) +
          '</div>' +
        '</div>' +

        galeriaMiniaturasHtml +
      '</div>';
  }

  // Eventos da Ferramenta Antes x Depois + Álbum de Evolução + Histórico de Avaliações
  document.addEventListener('click', function (e) {
    // Botão "📸 Usar na Foto" ao lado de cada avaliação no Histórico
    var btnUsarAvFoto = e.target.closest('.btn-usar-avaliacao-na-foto');
    if (btnUsarAvFoto) {
      var dataAv = btnUsarAvFoto.dataset.avData || obterDataIsoHojeLocal();
      var pesoAv = btnUsarAvFoto.dataset.avPeso || '';
      var gcAv = btnUsarAvFoto.dataset.avGc || '';
      var obsAv = btnUsarAvFoto.dataset.avObs || '';

      estadoAntesDepois.rascunhoAvaliacao = {
        data: dataAv,
        peso: pesoAv,
        gc: gcAv,
        obs: obsAv
      };
      alternarModoCurvaOuAntesDepois('fotos');

      var boxForm = document.getElementById('box-form-nova-foto-evolucao');
      if (boxForm) {
        boxForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        boxForm.style.boxShadow = '0 0 0 2px #00c462, 0 8px 24px rgba(0,196,98,0.25)';
        setTimeout(function () {
          if (boxForm) boxForm.style.boxShadow = 'none';
        }, 1800);
      }

      if (typeof exibirToastConfirmacaoNutri === 'function') {
        exibirToastConfirmacaoNutri('Dados da avaliação de ' + formatarDataIsoParaBr(dataAv) + ' preenchidos! Clique em ANTES ou DEPOIS para escolher a foto.');
      }
      return;
    }

    // Setas laterais exclusivas do Álbum de Evolução (navegam entre as fotos registradas)
    if (e.target.closest('#btn-album-evolucao-prev')) {
      navegarAlbumEvolucaoPaciente(-1);
      return;
    }
    if (e.target.closest('#btn-album-evolucao-next')) {
      navegarAlbumEvolucaoPaciente(1);
      return;
    }

    // Botões superiores de alternância (Curva Corporal / Antes x Depois)
    var btnSwitchEv = e.target.closest('[data-alternar-view-evolucao]');
    if (btnSwitchEv) {
      alternarModoCurvaOuAntesDepois(btnSwitchEv.dataset.alternarViewEvolucao);
      return;
    }

    // Clique nos quadros ANTES ou DEPOIS para abrir diretamente o seletor de fotos
    var slotUpload = e.target.closest('[data-abrir-upload-slot]');
    if (slotUpload) {
      estadoAntesDepois.slotDestinoUpload = slotUpload.dataset.abrirUploadSlot || 'antes';
      var inpOculto = document.getElementById('nutri-foto-arquivo-oculto');
      if (inpOculto) {
        inpOculto.value = '';
        inpOculto.click();
      }
      return;
    }

    // Filtro de ângulo
    var btnAng = e.target.closest('[data-filtro-angulo-foto]');
    if (btnAng) {
      estadoAntesDepois.filtroAngulo = btnAng.dataset.filtroAnguloFoto;
      renderizarPainelAntesDepoisPaciente();
      return;
    }

    // Definir foto da galeria como ANTES ou DEPOIS
    var btnSlot = e.target.closest('[data-definir-slot-foto]');
    if (btnSlot) {
      if (btnSlot.dataset.definirSlotFoto === 'antes') {
        estadoAntesDepois.fotoAntesId = btnSlot.dataset.fotoId;
      } else {
        estadoAntesDepois.fotoDepoisId = btnSlot.dataset.fotoId;
      }
      renderizarPainelAntesDepoisPaciente();
      return;
    }

    // Excluir foto da evolução
    var btnExcFoto = e.target.closest('[data-excluir-foto-evolucao]');
    if (btnExcFoto) {
      var idExc = btnExcFoto.dataset.excluirFotoEvolucao;
      var pacExF = obterPacienteAtivo();
      if (pacExF && confirm('Deseja remover esta foto do histórico do paciente?')) {
        var listaF = lerPacientes().map(function (p) {
          if (p.id !== pacExF.id) return p;
          p.fotosEvolucao = (p.fotosEvolucao || []).filter(function (f) { return f.id !== idExc; });
          return p;
        });
        salvarPacientes(listaF);
        if (estadoAntesDepois.fotoAntesId === idExc) estadoAntesDepois.fotoAntesId = null;
        if (estadoAntesDepois.fotoDepoisId === idExc) estadoAntesDepois.fotoDepoisId = null;
        renderizarPainelAntesDepoisPaciente();
      }
      return;
    }

    // Atualiza painel ao abrir um paciente
    if (e.target.closest('[data-abrir-paciente-id]')) {
      setTimeout(function () {
        prepararEstruturaCardEvolucaoEAntesDepois();
        injetarBotoesFotoNoHistoricoAvaliacoes();
        if (estadoAntesDepois.abaAtiva === 'fotos') {
          renderizarPainelAntesDepoisPaciente();
        }
      }, 40);
    }
  });

  document.addEventListener('change', function (e) {
    // Processa e salva a foto assim que selecionada pelo quadro ANTES ou DEPOIS
    if (e.target && e.target.id === 'nutri-foto-arquivo-oculto' && e.target.files && e.target.files[0]) {
      var pac = obterPacienteAtivo();
      if (!pac) return;

      var dataFoto = document.getElementById('nutri-foto-data')?.value || obterDataIsoHojeLocal();
      var anguloFoto = document.getElementById('nutri-foto-angulo')?.value || 'Frente';
      var pesoFoto = parseFloat(String(document.getElementById('nutri-foto-peso')?.value || '').replace(',', '.'));
      var gcFoto = parseFloat(String(document.getElementById('nutri-foto-gc')?.value || '').replace(',', '.'));
      var obsFoto = (document.getElementById('nutri-foto-obs')?.value || '').trim();
      var slotAlvo = estadoAntesDepois.slotDestinoUpload || 'antes';

      comprimirImagemEvolucao(e.target.files[0], function (base64Comprimido) {
        var novaFoto = {
          id: 'foto_' + Date.now(),
          data: dataFoto,
          angulo: anguloFoto,
          peso: !isNaN(pesoFoto) && pesoFoto > 0 ? pesoFoto : null,
          gc: !isNaN(gcFoto) && gcFoto > 0 ? gcFoto : null,
          obs: obsFoto,
          imagem: base64Comprimido
        };

        var lista = lerPacientes().map(function (p) {
          if (p.id !== pac.id) return p;
          if (!Array.isArray(p.fotosEvolucao)) p.fotosEvolucao = [];
          p.fotosEvolucao.push(novaFoto);
          return p;
        });
        salvarPacientes(lista);

        if (slotAlvo === 'depois') {
          estadoAntesDepois.fotoDepoisId = novaFoto.id;
        } else {
          estadoAntesDepois.fotoAntesId = novaFoto.id;
        }

        if (estadoAntesDepois.filtroAngulo !== 'todos' && normalizarTextoTaco(estadoAntesDepois.filtroAngulo) !== normalizarTextoTaco(anguloFoto)) {
          estadoAntesDepois.filtroAngulo = 'todos';
        }

        estadoAntesDepois.rascunhoAvaliacao = null;
        renderizarPainelAntesDepoisPaciente();

        if (typeof exibirToastConfirmacaoNutri === 'function') {
          exibirToastConfirmacaoNutri('Foto salva no quadro ' + (slotAlvo === 'depois' ? 'DEPOIS' : 'ANTES') + '!');
        }
      });
      return;
    }

    if (e.target && e.target.dataset && e.target.dataset.selectComparacaoFoto) {
      var tipoSel = e.target.dataset.selectComparacaoFoto;
      if (tipoSel === 'antes') {
        estadoAntesDepois.fotoAntesId = e.target.value;
      } else {
        estadoAntesDepois.fotoDepoisId = e.target.value;
      }
      renderizarPainelAntesDepoisPaciente();
    }
  });

  // Observa atualizações na tabela de Histórico de Avaliações para manter o botão sempre presente
  var alvoObsHist = document.getElementById('pac-step-visao-geral') || document.getElementById('nutri-paciente-hub-view');
  if (alvoObsHist && typeof MutationObserver !== 'undefined') {
    var obsHistAvaliacoes = new MutationObserver(function () {
      injetarBotoesFotoNoHistoricoAvaliacoes();
    });
    obsHistAvaliacoes.observe(alvoObsHist, { childList: true, subtree: true });
  }

  setTimeout(function () {
    prepararEstruturaCardEvolucaoEAntesDepois();
    injetarBotoesFotoNoHistoricoAvaliacoes();
  }, 80);

  function aplicarSimboloNutricaoNaAbaLateral() {
    var btnAbaNutri = document.querySelector('.nav-tab-btn[data-tab="tab-nutricionista"]');
    if (!btnAbaNutri) return;

    // Remove o emblema circular anterior (SVG)
    var iconeExistente = btnAbaNutri.querySelector('.icone-simbolo-nutricao, svg, i');
    if (iconeExistente) {
      iconeExistente.remove();
    }

    // Aplica o ícone de coroa alinhado com o estilo das demais abas
    if (/🩺/.test(btnAbaNutri.innerHTML)) {
      btnAbaNutri.innerHTML = btnAbaNutri.innerHTML.replace(/🩺/g, '👑');
    } else if (!/👑/.test(btnAbaNutri.innerHTML)) {
      btnAbaNutri.insertAdjacentHTML('afterbegin', '<span>👑</span> ');
    }
  }

  function injetarEstilosCabecalhoProntuarioEsmeralda() {
    var antigo = document.getElementById('style-nl-prontuario-esmeralda');
    if (antigo) antigo.remove();

    var st = document.createElement('style');
    st.id = 'style-nl-prontuario-esmeralda';
    st.textContent =
      '#nl-prontuario-voltar-bar {' +
        'display: flex;' +
        'align-items: center;' +
        'justify-content: flex-start;' +
        'margin-bottom: 12px;' +
      '}' +
      '#nl-prontuario-voltar-bar #btn-nutri-voltar-lista-pacientes {' +
        'background: #14171c !important;' +
        'border: 1px solid rgba(255, 255, 255, 0.14) !important;' +
        'color: #e5e7eb !important;' +
        'padding: 8px 15px !important;' +
        'border-radius: 10px !important;' +
        'font-size: 0.84rem !important;' +
        'font-weight: 700 !important;' +
        'display: inline-flex !important;' +
        'align-items: center !important;' +
        'gap: 6px !important;' +
        'cursor: pointer !important;' +
        'box-shadow: 0 3px 10px rgba(0, 0, 0, 0.28) !important;' +
        'transition: all 0.18s ease !important;' +
      '}' +
      '#nl-prontuario-voltar-bar #btn-nutri-voltar-lista-pacientes:hover {' +
        'background: #1b2028 !important;' +
        'border-color: #00c462 !important;' +
        'color: #ffffff !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda {' +
        'background: #191c22 !important;' +
        'border: 1.5px solid #00c462 !important;' +
        'box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35), 0 0 18px rgba(0, 196, 98, 0.24), inset 0 0 12px rgba(0, 196, 98, 0.05) !important;' +
        'border-radius: 16px !important;' +
        'padding: 20px 24px !important;' +
        'margin-bottom: 18px !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda #nutri-pac-avatar-trigger {' +
        'width: 72px !important;' +
        'height: 72px !important;' +
        'min-width: 72px !important;' +
        'min-height: 72px !important;' +
        'border-radius: 50% !important;' +
        'border: 2.5px solid #00c462 !important;' +
        'background: #102419 !important;' +
        'color: #34d399 !important;' +
        'font-size: 1.5rem !important;' +
        'font-weight: 900 !important;' +
        'box-shadow: 0 0 14px rgba(0, 196, 98, 0.2) !important;' +
        'overflow: hidden !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda #nutri-pac-avatar-trigger img {' +
        'width: 100% !important;' +
        'height: 100% !important;' +
        'object-fit: cover !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda .nl-pac-nome-destaque {' +
        'color: #ffffff !important;' +
        'font-size: 1.5rem !important;' +
        'font-weight: 800 !important;' +
        'letter-spacing: -0.01em !important;' +
        'margin: 0 !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda .nl-pac-meta-limpa {' +
        'color: #9ca3af !important;' +
        'font-size: 0.88rem !important;' +
        'font-weight: 500 !important;' +
        'margin: 6px 0 0 0 !important;' +
        'display: block !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda #btn-nutri-editar-pac-atual,' +
      '.nl-prontuario-card-esmeralda #btn-nutri-excluir-pac-atual,' +
      '.nl-prontuario-card-esmeralda #btn-remover-foto-pac {' +
        'background: #111318 !important;' +
        'border: 1px solid rgba(255, 255, 255, 0.12) !important;' +
        'color: #e5e7eb !important;' +
      '}' +
      '.nl-prontuario-card-esmeralda #btn-nutri-editar-pac-atual:hover,' +
      '.nl-prontuario-card-esmeralda #btn-nutri-excluir-pac-atual:hover,' +
      '.nl-prontuario-card-esmeralda #btn-remover-foto-pac:hover {' +
        'background: #1f242d !important;' +
        'border-color: rgba(0, 196, 98, 0.45) !important;' +
        'color: #ffffff !important;' +
      '}' +
      '.nl-prontuario-tabs-leves {' +
        'display: flex !important;' +
        'flex-wrap: wrap !important;' +
        'gap: 6px !important;' +
        'margin-top: 16px !important;' +
        'padding: 5px !important;' +
        'border-radius: 12px !important;' +
        'background: #111318 !important;' +
        'border: 1px solid rgba(255, 255, 255, 0.07) !important;' +
      '}' +
      '.nl-prontuario-tabs-leves .nutri-pac-step-btn {' +
        'background: transparent !important;' +
        'border: 1px solid transparent !important;' +
        'color: #9ca3af !important;' +
        'font-size: 0.81rem !important;' +
        'font-weight: 600 !important;' +
        'padding: 7px 13px !important;' +
        'border-radius: 9px !important;' +
        'box-shadow: none !important;' +
        'transition: all 0.18s ease !important;' +
      '}' +
      '.nl-prontuario-tabs-leves .nutri-pac-step-btn:hover {' +
        'background: rgba(255, 255, 255, 0.05) !important;' +
        'color: #f3f4f6 !important;' +
      '}' +
      '.nl-prontuario-tabs-leves .nutri-pac-step-btn.active,' +
      '.nl-prontuario-tabs-leves .nutri-pac-step-btn.ativo {' +
        'background: #102419 !important;' +
        'border-color: rgba(0, 196, 98, 0.55) !important;' +
        'color: #34d399 !important;' +
        'font-weight: 700 !important;' +
      '}';
    document.head.appendChild(st);
  }

  function estilizarCabecalhoProntuarioEsmeralda(pac) {
    injetarEstilosCabecalhoProntuarioEsmeralda();

    var hub = document.getElementById('nutri-paciente-hub-view');
    if (!hub) return;

    var primeiraAba = hub.querySelector('.nutri-pac-step-btn');
    if (!primeiraAba) return;

    var headerCard = primeiraAba.closest('.painel-card, .nutri-card-bloco, .nutri-pac-header-card') ||
      primeiraAba.parentElement.parentElement;
    if (!headerCard) return;

    headerCard.classList.add('nl-prontuario-card-esmeralda');

    // 1. Mantém o botão "← Meus Pacientes" acima do quadro
    var btnVoltar = hub.querySelector('#btn-nutri-voltar-lista-pacientes');
    if (btnVoltar) {
      var topBar = document.getElementById('nl-prontuario-voltar-bar');
      if (!topBar) {
        topBar = document.createElement('div');
        topBar.id = 'nl-prontuario-voltar-bar';
        headerCard.parentNode.insertBefore(topBar, headerCard);
      }
      if (btnVoltar.parentNode !== topBar) {
        topBar.appendChild(btnVoltar);
      }
    }

    // 2. Exibe apenas Sexo, Idade, Objetivo e Telefone logo abaixo do nome
    var pacAtual = pac || obterPacienteAtivo();
    var tituloNome = headerCard.querySelector('h2, h3, h4');
    if (tituloNome) {
      tituloNome.classList.add('nl-pac-nome-destaque');

      var linhaTitulo = tituloNome.parentElement;
      var colunaTexto = linhaTitulo ? linhaTitulo.parentElement : null;

      if (linhaTitulo) {
        linhaTitulo.querySelectorAll('.nl-pac-meta-limpa').forEach(function (el) { el.remove(); });
      }

      if (colunaTexto && pacAtual) {
        var sexoTxt = pacAtual.sexo === 'M'
          ? 'Masculino'
          : (pacAtual.sexo === 'F' ? 'Feminino' : (pacAtual.sexo || ''));
        var idadeTxt = pacAtual.idade ? (pacAtual.idade + ' anos') : '';
        var objTxt = pacAtual.objetivo ? ('Objetivo: ' + pacAtual.objetivo) : '';
        var telTxt = pacAtual.telefone ? ('Tel: ' + pacAtual.telefone) : '';
        var linhaLimpa = [sexoTxt, idadeTxt, objTxt, telTxt].filter(Boolean).join(' • ');

        Array.from(colunaTexto.children).forEach(function (filho) {
          if (filho !== linhaTitulo && !filho.classList.contains('nl-pac-meta-limpa')) {
            filho.style.display = 'none';
          }
        });

        var pMeta = colunaTexto.querySelector('.nl-pac-meta-limpa');
        if (!pMeta) {
          pMeta = document.createElement('p');
          pMeta.className = 'nl-pac-meta-limpa';
          colunaTexto.insertBefore(pMeta, linhaTitulo.nextSibling);
        }
        pMeta.textContent = linhaLimpa;
      }
    }

    // 3. Barra leve das 5 abas de navegação
    var barraAbas = primeiraAba.parentElement;
    if (barraAbas) {
      barraAbas.classList.add('nl-prontuario-tabs-leves');
    }
  }

  if (typeof atualizarCabecalhoEKpisPaciente === 'function') {
    var _origAtualizarCabecalhoEKpisPaciente = atualizarCabecalhoEKpisPaciente;
    atualizarCabecalhoEKpisPaciente = function (pac) {
      _origAtualizarCabecalhoEKpisPaciente(pac);
      estilizarCabecalhoProntuarioEsmeralda(pac);
    };
  }

  // Inicialização
  aplicarSimboloNutricaoNaAbaLateral();
  clonarRegrasCssTabDieta();
  carregarDadosProfissionalCRN();
  renderizarListaDePacientes();
  if (document.getElementById('aval-pac-data')) {
    document.getElementById('aval-pac-data').value = new Date().toISOString().split('T')[0];
  }
})();
// =========================================================
// CABEÇALHO GLOBAL "NUTRIÇÃO LIVRE" + CENTRAL DE NOTIFICAÇÕES
// =========================================================
(function iniciarCabecalhoGlobalENotificacoes() {
  // -------------------------------------------------------
  // LISTA DE NOTIFICAÇÕES PARA OS USUÁRIOS DO SITE
  // Sempre que quiser enviar um novo aviso, adicione um item
  // com um "id" diferente no topo desta lista:
  // -------------------------------------------------------
  const NOTIFICACOES_GLOBAIS_SITE = [
    {
      id: 'aviso-boas-vindas-v1',
      tag: 'Novidade',
      titulo: 'Bem-vindo ao Nutrição Livre!',
      mensagem: 'Acompanhe sua dieta, evolução de medidas (Bíceps e Coxa) e metas semanais em um só lugar.',
      data: 'Hoje'
    }
  ];

  const KEY_NOTIF_LIDAS = 'nutricao_livre_notificacoes_lidas_v1';
  const KEY_NOTIF_EXTRAS = 'nutricao_livre_notificacoes_extras_v1';

  function obterTodasNotificacoes() {
    let extras = [];
    try {
      extras = JSON.parse(localStorage.getItem(KEY_NOTIF_EXTRAS) || '[]');
    } catch (e) {}
    return [...(Array.isArray(extras) ? extras : []), ...NOTIFICACOES_GLOBAIS_SITE];
  }

  function obterIdsLidas() {
    try {
      return JSON.parse(localStorage.getItem(KEY_NOTIF_LIDAS) || '[]');
    } catch (e) {
      return [];
    }
  }

  function salvarIdsLidas(ids) {
    localStorage.setItem(KEY_NOTIF_LIDAS, JSON.stringify(ids));
  }

  function injetarEstilosCabecalhoGlobal() {
    const antigo = document.getElementById('style-nl-global-topbar');
    if (antigo) antigo.remove();

    const st = document.createElement('style');
    st.id = 'style-nl-global-topbar';
    st.textContent = `
      html, body {
        overflow-x: hidden;
      }

      .nl-global-topbar {
        height: 82px;
        min-height: 82px;
        background: #14171c !important;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        align-self: flex-start !important;
        flex-shrink: 0 !important;
        padding: 0 32px !important;
        box-sizing: border-box !important;
        position: relative !important;
        z-index: 900;
        margin-top: 0 !important;
        margin-bottom: 24px !important;
      }

      .nl-topbar-brand {
        position: absolute !important;
        left: 50% !important;
        transform: translateX(-50%) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        user-select: none;
        pointer-events: none;
        z-index: 1;
      }

      /* Remove o símbolo/emblema ao lado do nome */
      .nl-topbar-brand > *:not(.nl-topbar-title) {
        display: none !important;
      }

      .nl-topbar-title {
        margin: 0 !important;
        font-size: 2.35rem !important;
        font-weight: 900 !important;
        letter-spacing: 2.5px !important;
        text-transform: uppercase;
        white-space: nowrap !important;
        background: linear-gradient(180deg, #ffffff 0%, #ffffff 58%, #fef08a 100%) !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
        filter: drop-shadow(0 0 14px rgba(255, 255, 255, 0.35)) drop-shadow(0 2px 10px rgba(254, 240, 138, 0.28)) !important;
        line-height: 1.1 !important;
      }

      @media (max-width: 900px) {
        .nl-topbar-title {
          font-size: 1.55rem !important;
          letter-spacing: 1.5px !important;
        }
      }

      .nl-topbar-actions {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-left: auto !important;
        position: relative;
        z-index: 2;
      }

      .nl-btn-notificacoes {
        position: relative;
        width: 42px;
        height: 42px;
        border-radius: 11px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.09);
        color: #d1d5db;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.18s ease;
      }

      .nl-btn-notificacoes:hover {
        background: rgba(255, 255, 255, 0.08);
        border-color: rgba(255, 255, 255, 0.22);
        color: #ffffff;
      }

      .nl-notif-dot {
        position: absolute;
        top: 8px;
        right: 9px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ef4444;
        box-shadow: 0 0 0 2px #14171c;
      }

      .nl-notif-dot.hidden {
        display: none !important;
      }

      .nl-topbar-apple-badge {
        width: 42px;
        height: 42px;
        border-radius: 50%;
        background: #102419;
        border: 1.8px solid #00c462;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 14px rgba(0, 196, 98, 0.2);
        flex-shrink: 0;
      }

      .nl-notif-dropdown {
        position: absolute;
        top: 54px;
        right: 0;
        width: 350px;
        max-width: calc(100vw - 32px);
        background: #161920;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 14px;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
        overflow: hidden;
        z-index: 1200;
      }

      .nl-notif-dropdown.hidden {
        display: none !important;
      }

      .nl-notif-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 15px;
        background: #111318;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }

      .nl-notif-header strong {
        color: #ffffff;
        font-size: 0.88rem;
        font-weight: 700;
      }

      .nl-btn-marcar-lidas {
        background: transparent;
        border: none;
        color: #34d399;
        font-size: 0.74rem;
        font-weight: 600;
        cursor: pointer;
        padding: 2px 4px;
      }

      .nl-btn-marcar-lidas:hover {
        text-decoration: underline;
      }

      .nl-notif-lista {
        max-height: 310px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
      }

      .nl-notif-item {
        padding: 12px 15px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        cursor: pointer;
        transition: background 0.15s ease;
      }

      .nl-notif-item:last-child {
        border-bottom: none;
      }

      .nl-notif-item:hover {
        background: rgba(255, 255, 255, 0.04);
      }

      .nl-notif-item.nao-lida {
        background: rgba(0, 196, 98, 0.06);
        border-left: 3px solid #00c462;
      }

      .nl-notif-item-topo {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }

      .nl-notif-tag {
        font-size: 0.66rem;
        font-weight: 700;
        text-transform: uppercase;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(0, 196, 98, 0.14);
        color: #34d399;
      }

      .nl-notif-data {
        font-size: 0.7rem;
        color: #9ca3af;
      }

      .nl-notif-titulo {
        display: block;
        color: #f3f4f6;
        font-size: 0.83rem;
        font-weight: 700;
        margin-bottom: 3px;
      }

      .nl-notif-msg {
        margin: 0;
        color: #9ca3af;
        font-size: 0.77rem;
        line-height: 1.4;
      }
    `;
    document.head.appendChild(st);
  }

  function construirHtmlCabecalhoGlobal() {
    const svgEscudo3D = `
      <svg width="46" height="46" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.5));">
        <defs>
          <linearGradient id="nl-topbar-ouro" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#fff4d0" />
            <stop offset="35%" stop-color="#e3a322" />
            <stop offset="75%" stop-color="#9a6500" />
            <stop offset="100%" stop-color="#fcd34d" />
          </linearGradient>
        </defs>
        <circle cx="24" cy="24" r="22.5" fill="#15361b" stroke="url(#nl-topbar-ouro)" stroke-width="1.2" />
        <path d="M24 6.5 C31.8 6.5 35.8 9.4 35.8 17 C35.8 25.8 30.8 31.8 24 35.5 C17.2 31.8 12.2 25.8 12.2 17 C12.2 9.4 16.2 6.5 24 6.5 Z" fill="#112915" stroke="url(#nl-topbar-ouro)" stroke-width="1.7" />
        <line x1="17" y1="12.5" x2="31" y2="12.5" stroke="url(#nl-topbar-ouro)" stroke-width="1.4" stroke-linecap="round" />
        <path d="M17 12.5 L15 20 M17 12.5 L19 20" stroke="url(#nl-topbar-ouro)" stroke-width="0.8" />
        <path d="M14.2 20.2 C14.2 21.3 19.8 21.3 19.8 20.2 Z" fill="url(#nl-topbar-ouro)" />
        <path d="M31 12.5 L29 20 M31 12.5 L33 20" stroke="url(#nl-topbar-ouro)" stroke-width="0.8" />
        <path d="M28.2 20.2 C28.2 21.3 33.8 21.3 33.8 20.2 Z" fill="url(#nl-topbar-ouro)" />
        <line x1="24" y1="10.2" x2="24" y2="28" stroke="url(#nl-topbar-ouro)" stroke-width="1.6" />
        <path d="M20.8 28.6 L27.2 28.6 C26.7 27.2 21.3 27.2 20.8 28.6 Z" fill="url(#nl-topbar-ouro)" />
        <path d="M24.2 28.4 C25.8 27.1 26 25 24 23.5 C22 22 22.2 20 24 18.5 C25.8 17 25.8 15.5 24.2 14.2 L24.8 13 C26.8 14.5 27 17.5 25.2 19.5 C23.2 21.2 23.2 23.2 25.2 25 C27 26.8 26.5 29 24.2 29.5 Z" fill="url(#nl-topbar-ouro)" />
        <path d="M11 20.5 C9.5 24 12 28.5 17.5 32.5" fill="none" stroke="url(#nl-topbar-ouro)" stroke-width="1.3" />
        <path d="M37 20.5 C38.5 24 36 28.5 30.5 32.5" fill="none" stroke="url(#nl-topbar-ouro)" stroke-width="1.3" />
        <text x="24" y="41.2" fill="url(#nl-topbar-ouro)" font-family="Arial, Helvetica, sans-serif" font-size="5.2" font-weight="900" text-anchor="middle" letter-spacing="0.3">NUTRIÇÃO</text>
      </svg>
    `;

    const svgSino = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
      </svg>
    `;

    const svgMacaVerde = `
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M12.5 6.5C12.5 4.5 14 3 16 3C16 5 14.5 6.5 12.5 6.5Z" fill="#00c462"/>
        <path d="M12 7.5C9.5 7.5 7 9.2 7 13C7 17.2 9.8 20.5 12 20.5C14.2 20.5 17 17.2 17 13C17 9.2 14.5 7.5 12 7.5Z" fill="#00c462"/>
      </svg>
    `;

    return `
      <div class="nl-topbar-brand">
        ${svgEscudo3D}
        <h1 class="nl-topbar-title">NUTRIÇÃO LIVRE</h1>
      </div>

      <div class="nl-topbar-actions">
        <button type="button" id="nl-btn-notificacoes" class="nl-btn-notificacoes" title="Notificações e Avisos" aria-label="Notificações">
          ${svgSino}
          <span id="nl-notif-dot" class="nl-notif-dot hidden"></span>
        </button>

        <div class="nl-topbar-apple-badge" title="Nutrição Livre">
          ${svgMacaVerde}
        </div>

        <div id="nl-notif-dropdown" class="nl-notif-dropdown hidden">
          <div class="nl-notif-header">
            <strong>Notificações & Avisos</strong>
            <button type="button" id="nl-btn-marcar-lidas" class="nl-btn-marcar-lidas">Marcar como lidas</button>
          </div>
          <div id="nl-notif-lista" class="nl-notif-lista"></div>
        </div>
      </div>
    `;
  }

  function renderizarListaNotificacoes() {
    const listaEl = document.getElementById('nl-notif-lista');
    const dotEl = document.getElementById('nl-notif-dot');
    if (!listaEl) return;

    const todas = obterTodasNotificacoes();
    const lidas = obterIdsLidas();
    const temNaoLidas = todas.some((n) => !lidas.includes(n.id));

    if (dotEl) {
      dotEl.classList.toggle('hidden', !temNaoLidas);
    }

    if (todas.length === 0) {
      listaEl.innerHTML = `<div style="padding:18px; text-align:center; color:#9ca3af; font-size:0.8rem;">Nenhuma notificação no momento.</div>`;
      return;
    }

    listaEl.innerHTML = todas.map((item) => {
      const naoLida = !lidas.includes(item.id);
      return `
        <div class="nl-notif-item ${naoLida ? 'nao-lida' : ''}" data-notif-id="${item.id}">
          <div class="nl-notif-item-topo">
            <span class="nl-notif-tag">${item.tag || 'Aviso'}</span>
            <span class="nl-notif-data">${item.data || ''}</span>
          </div>
          <span class="nl-notif-titulo">${item.titulo}</span>
          <p class="nl-notif-msg">${item.mensagem}</p>
        </div>
      `;
    }).join('');
  }

  function ajustarLarguraBarraTopo() {
    const mainArea = document.querySelector('.conteudo-principal, main, .main-content');
    const headerAlvo = document.getElementById('nl-global-topbar');
    if (!mainArea || !headerAlvo) return;

    mainArea.style.setProperty('padding-top', '0px', 'important');
    mainArea.style.setProperty('overflow-x', 'visible', 'important');

    headerAlvo.style.setProperty('margin-left', '0px', 'important');
    headerAlvo.style.setProperty('margin-right', '0px', 'important');

    const sidebar = document.querySelector('.sidebar-fixa, aside');
    const sidebarRect = sidebar ? sidebar.getBoundingClientRect() : null;
    const sidebarVisivel = sidebarRect && sidebarRect.width > 0 && sidebarRect.left < 50 && window.innerWidth > 768;

    const inicioX = sidebarVisivel ? Math.round(sidebarRect.right) : 0;
    const naturalLeft = headerAlvo.getBoundingClientRect().left;
    const deslocamentoEsquerda = Math.round(inicioX - naturalLeft);
    const larguraExata = Math.max(300, document.documentElement.clientWidth - inicioX);

    headerAlvo.style.setProperty('margin-left', `${deslocamentoEsquerda}px`, 'important');
    headerAlvo.style.setProperty('width', `${larguraExata}px`, 'important');
    headerAlvo.style.setProperty('max-width', 'none', 'important');
  }

  function aplicarCabecalhoGlobal() {
    injetarEstilosCabecalhoGlobal();

    const mainArea = document.querySelector('.conteudo-principal, main, .main-content');
    if (!mainArea) return;

    const headerAlvo = document.getElementById('nl-global-topbar') ||
      Array.from(mainArea.querySelectorAll('header')).find((h) => !h.closest('aside, .sidebar-fixa'));

    if (!headerAlvo) return;

    headerAlvo.id = 'nl-global-topbar';
    headerAlvo.className = 'nl-global-topbar';
    headerAlvo.innerHTML = construirHtmlCabecalhoGlobal();

    ajustarLarguraBarraTopo();
    requestAnimationFrame(ajustarLarguraBarraTopo);
    setTimeout(ajustarLarguraBarraTopo, 80);
    window.addEventListener('resize', ajustarLarguraBarraTopo);

    renderizarListaNotificacoes();

    const btnSino = document.getElementById('nl-btn-notificacoes');
    const dropdown = document.getElementById('nl-notif-dropdown');
    const btnMarcarLidas = document.getElementById('nl-btn-marcar-lidas');
    const listaEl = document.getElementById('nl-notif-lista');

    if (btnSino && dropdown) {
      btnSino.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdown.classList.toggle('hidden');
      });
    }

    if (btnMarcarLidas) {
      btnMarcarLidas.addEventListener('click', (e) => {
        e.stopPropagation();
        const todosIds = obterTodasNotificacoes().map((n) => n.id);
        salvarIdsLidas(todosIds);
        renderizarListaNotificacoes();
      });
    }

    if (listaEl) {
      listaEl.addEventListener('click', (e) => {
        const itemEl = e.target.closest('.nl-notif-item');
        if (!itemEl) return;
        const id = itemEl.dataset.notifId;
        const lidas = obterIdsLidas();
        if (id && !lidas.includes(id)) {
          lidas.push(id);
          salvarIdsLidas(lidas);
          renderizarListaNotificacoes();
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (dropdown && !dropdown.classList.contains('hidden')) {
        if (!e.target.closest('#nl-notif-dropdown') && !e.target.closest('#nl-btn-notificacoes')) {
          dropdown.classList.add('hidden');
        }
      }
    });
  }

  window.adicionarNotificacaoSite = function ({ id, tag = 'Atualização', titulo, mensagem, data = 'Agora' }) {
    if (!titulo || !mensagem) return;
    let extras = [];
    try {
      extras = JSON.parse(localStorage.getItem(KEY_NOTIF_EXTRAS) || '[]');
    } catch (e) {}
    extras.unshift({
      id: id || `notif_${Date.now()}`,
      tag,
      titulo,
      mensagem,
      data
    });
    localStorage.setItem(KEY_NOTIF_EXTRAS, JSON.stringify(extras));
    renderizarListaNotificacoes();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicarCabecalhoGlobal);
  } else {
    aplicarCabecalhoGlobal();
  }
})();
// =========================================================
// ASSISTENTE VIRTUAL EXCLUSIVO: "SEU JUCA" + ABA INÍCIO
// =========================================================
(function iniciarAssistenteSeuJuca() {
  const KEY_SEU_JUCA_MINIMIZADO = 'nutricao_livre_seu_juca_minimizado_v1';

  const ROTEIROS_DIDATICOS = {
    'dieta-orcamento': [
      {
        titulo: 'Refeições livres sem sair da dieta 🍕',
        texto: 'Se você gosta de comer de forma mais livre nos fins de semana ou em algum dia específico, você pode marcar um dia com um <strong>teor calórico mais alto</strong> no orçamento calórico, que eu vou redistribuir as calorias nos outros dias da semana — assim você mantém seus objetivos, seja <em>déficit</em> ou <em>superávit moderado</em>, sem prejudicar momentos que você considera importantes!'
      },
      {
        titulo: 'Como usar o Orçamento Semanal 📅',
        texto: '<strong>1.</strong> Clique em <em>"Iniciar Ciclo Hoje"</em> para que sua semana seja calculada a partir de hoje.<br><strong>2.</strong> Clique na <em>caixa de calorias diárias</em> para alterar a quantidade calórica daquele dia — a diferença será redistribuída igualmente nos outros dias que não sofreram alteração.<br><strong>3.</strong> Clique em <em>"Distribuir Igualmente"</em> para redistribuir todas as calorias igualmente durante a semana.'
      }
    ],
    'calculadoras': [
      {
        titulo: 'Calculadoras Grátis 🧮',
        texto: 'Use nossas calculadoras para descobrir seu <strong>% de Gordura</strong>, consultar <strong>Índice e Carga Glicêmica</strong>, calcular o <strong>Valor da Dieta Mensal</strong> ou comparar o <strong>Custo-Benefício de Suplementos</strong>!'
      }
    ],
    'seguranca': [
      {
        titulo: 'Tudo protegido por aqui 🔒',
        texto: 'Nesta aba você gerencia os dados de acesso da sua conta. Quando quiser voltar a ajustar suas refeições, clique em <strong>Minha Dieta</strong> no menu!'
      }
    ]
  };

  const DUVIDAS_FREQUENTES = [
    {
      pergunta: 'O que é TMB, GET e Meta Diária?',
      palavras: ['tmb', 'get', 'tdee', 'meta', 'caloria', 'calorias', 'basal'],
      resposta: '<strong>TMB</strong> é o que seu corpo gasta parado só para viver. <strong>GET</strong> é a TMB + seus treinos e rotina. Já a <strong>Meta Diária</strong> é o quanto você deve comer por dia para atingir seu objetivo!'
    },
    {
      pergunta: 'Qual Estratégia Calórica devo escolher?',
      palavras: ['estrategia', 'déficit', 'deficit', 'superavit', 'emagrecer', 'secar', 'ganhar', 'massa', 'hipertrofia'],
      resposta: 'Quer <strong>perder gordura</strong>? Escolha <em>Déficit Moderado (-400 kcal)</em>. Quer <strong>ganhar massa muscular</strong>? Escolha <em>Superávit</em>. Quer manter o peso melhorando o corpo? Vá de <em>Manutenção / Recomposição</em>.'
    },
    {
      pergunta: 'Quanto de Proteína e Gordura colocar?',
      palavras: ['proteina', 'gordura', 'carboidrato', 'macro', 'macros', 'g/kg'],
      resposta: 'Uma regra prática e segura: deixe <strong>Proteína entre 1.8 e 2.0 g/kg</strong> (segura a massa magra e dá saciedade) e <strong>Gordura entre 0.8 e 1.0 g/kg</strong> (hormônios). O restante vira <strong>Carboidrato</strong> para dar energia!'
    },
    {
      pergunta: 'Como funciona o Orçamento Calórico Semanal?',
      palavras: ['orcamento', 'orçamento', 'semanal', 'pizza', 'doce', 'livre', 'fim de semana', 'ciclo'],
      resposta: 'Clique em <strong>Iniciar Ciclo Hoje</strong>, altere as calorias do dia em que deseja comer mais livremente e o sistema redistribui a diferença automaticamente entre os outros dias livres. Se quiser zerar as diferenças, clique em <strong>Distribuir Igualmente</strong>!'
    }
  ];

  let contextoAtual = 'inicio';
  let indicePassoAtual = 0;
  let modoDuvidasAberto = false;
  let mensagemPersonalizada = null;
  let minimizado = localStorage.getItem(KEY_SEU_JUCA_MINIMIZADO) === 'true';

  // Estado da Condução de Avaliação Física ("Evolução")
  const estadoAssistenteEvolucao = {
    etapa: 'intro-medidas', // 'intro-medidas' | 'preencher-campos' | 'concluida'
    dadosUltimaMedicao: null,
    erroValidacao: ''
  };

  // Estado do Gasto Energético ("1. Gasto Energético & Divisão de Macros")
  const estadoAssistenteGasto = {
    etapa: 'formula', // 'formula' | 'dados-corporais' | 'atividade-estrategia' | 'macros' | 'finish-save'
    erroValidacao: ''
  };

  // Estado do Assistente de Refeições ("2. Planejamento Alimentar")
  const estadoAssistenteRefeicao = {
    etapa: 'ask-help',
    qtdRefeicoes: 4,
    mealIndex: 0,
    mealNome: 'Café da Manhã',
    mealSlot: 'cafe_manha',
    rotacaoSugestao: 0,
    ultimoResultado: null,
    erroValidacao: ''
  };

  function normalizarStr(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  // =========================================================
  // REMOÇÃO DE FUNDO BRANCO + AUTO-RECORTE PARA IMAGENS 2D
  // =========================================================
  function aplicarTransparenciaERecorte(img, listaArquivos, maxH) {
    if (!img) return;
    let idxTentativa = 0;

    img.onerror = function () {
      idxTentativa++;
      if (idxTentativa < listaArquivos.length) {
        img.src = listaArquivos[idxTentativa];
      }
    };

    img.onload = function () {
      if (img.dataset.fundoRemovido === 'true') return;
      try {
        const escala = img.naturalHeight > maxH ? maxH / img.naturalHeight : 1;
        const w = Math.max(1, Math.round(img.naturalWidth * escala));
        const h = Math.max(1, Math.round(img.naturalHeight * escala));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const ehBrancoFundo = (idx) => {
          const p = idx * 4;
          return data[p] >= 232 && data[p + 1] >= 232 && data[p + 2] >= 232;
        };

        for (let x = 0; x < w; x++) {
          if (ehBrancoFundo(x)) { visited[x] = 1; queue[tail++] = x; }
        }
        for (let y = 1; y < h; y++) {
          const esq = y * w;
          if (!visited[esq] && ehBrancoFundo(esq)) { visited[esq] = 1; queue[tail++] = esq; }
          const dir = y * w + (w - 1);
          if (!visited[dir] && ehBrancoFundo(dir)) { visited[dir] = 1; queue[tail++] = dir; }
        }

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % w;
          const cy = (curr - cx) / w;

          if (cx > 0) {
            const n = curr - 1;
            if (!visited[n] && ehBrancoFundo(n)) { visited[n] = 1; queue[tail++] = n; }
          }
          if (cx < w - 1) {
            const n = curr + 1;
            if (!visited[n] && ehBrancoFundo(n)) { visited[n] = 1; queue[tail++] = n; }
          }
          if (cy > 0) {
            const n = curr - w;
            if (!visited[n] && ehBrancoFundo(n)) { visited[n] = 1; queue[tail++] = n; }
          }
          if (cy < h - 1) {
            const n = curr + w;
            if (!visited[n] && ehBrancoFundo(n)) { visited[n] = 1; queue[tail++] = n; }
          }
        }

        for (let i = 0; i < w * h; i++) {
          const p = i * 4;
          if (visited[i]) {
            data[p + 3] = 0;
          } else {
            const x = i % w;
            const y = (i - x) / w;
            const tocaFundo =
              (x > 0 && visited[i - 1]) ||
              (x < w - 1 && visited[i + 1]) ||
              (y > 0 && visited[i - w]) ||
              (y < h - 1 && visited[i + w]);

            if (tocaFundo && data[p] > 165 && data[p + 1] > 165 && data[p + 2] > 165) {
              const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
              data[p + 3] = Math.max(0, Math.min(255, Math.round((255 - lum) * 2.6)));
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);

        let minX = w, minY = h, maxX = 0, maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        img.dataset.fundoRemovido = 'true';
        if (maxX > minX && maxY > minY) {
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const cropCanvas = document.createElement('canvas');
          cropCanvas.width = cropW;
          cropCanvas.height = cropH;
          cropCanvas.getContext('2d').drawImage(canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
          img.src = cropCanvas.toDataURL('image/png');
        } else {
          img.src = canvas.toDataURL('image/png');
        }
      } catch (err) {}
    };

    if (img.complete && img.naturalWidth > 0) {
      img.onload();
    }
  }

  // =========================================================
  // ABA "INÍCIO" (BOAS-VINDAS, SEU JUCA CORPO INTEIRO E CARDS)
  // =========================================================
  function construirAbaInicio() {
    const btnDieta = document.querySelector('.nav-tab-btn[data-tab="tab-dieta"]');
    const tabDieta = document.getElementById('tab-dieta');
    if (!btnDieta || !tabDieta) return;

    if (!document.querySelector('.nav-tab-btn[data-tab="tab-inicio"]')) {
      const btnInicio = document.createElement('button');
      btnInicio.type = 'button';
      btnInicio.className = 'nav-tab-btn active';
      btnInicio.dataset.tab = 'tab-inicio';
      btnInicio.innerHTML = '<span>🏠</span> <span>Início</span>';
      btnDieta.parentNode.insertBefore(btnInicio, btnDieta);
    }

    if (!document.getElementById('tab-inicio')) {
      const secInicio = document.createElement('section');
      secInicio.id = 'tab-inicio';
      secInicio.className = 'tab-content active';
      secInicio.innerHTML = `
        <div class="nl-inicio-container nl-inicio-3col">
          <!-- Coluna Esquerda: Seu Juca de corpo inteiro + Boas-vindas -->
          <div class="nl-inicio-esquerda">
            <div class="nl-inicio-fala-juca">
              <div class="nl-inicio-fala-topo">
                <span class="sr-maca-badge-nome">🧡 Seu Juca • Seu Guia Nutricional</span>
              </div>
              <h2 class="nl-inicio-titulo">Bem-vindo ao Nutrição Livre!</h2>
              <p class="nl-inicio-texto">
                Olá! Eu sou o <strong>Seu Juca</strong> e vou ajudar você a <strong>montar uma dieta personalizada</strong> para o seu objetivo e <strong>acompanhar todo o seu progresso juntos</strong>, passo a passo!
              </p>
              <button type="button" id="btn-nl-iniciar-consulta" class="nl-inicio-cta-btn">
                📋 Iniciar Consulta ▶
              </button>
            </div>

            <div class="nl-inicio-juca-palco">
              <img
                id="seu-juca-corpo-img"
                src="seu-juca-corpo.png"
                alt="Seu Juca - Assistente Nutricional"
              />
            </div>
          </div>

          <!-- Coluna Central: 4 ferramentas principais com alturas equilibradas -->
          <div class="nl-inicio-direita nl-inicio-centro-tools">
            <div class="nl-inicio-header-cards">
              <h3>Explore as ferramentas da plataforma</h3>
              <p>Tudo o que você precisa para planejar sua alimentação e acompanhar seus resultados em um só lugar:</p>
            </div>

            <div class="nl-inicio-cards-grid nl-inicio-cards-4">
              <div class="nl-feature-card card-borda-laranja" data-atalho-tab="tab-dieta" data-atalho-step="gasto">
                <div class="nl-feature-icon">🔥</div>
                <div class="nl-feature-info">
                  <h4>Calcule seu Gasto Energético</h4>
                  <p>Descubra sua Taxa Metabólica Basal (TMB), Gasto Energético Total (GET) e a divisão ideal de proteínas, gorduras e carboidratos para secar, manter ou ganhar massa.</p>
                </div>
              </div>

              <div class="nl-feature-card card-borda-verde" data-atalho-tab="tab-dieta" data-atalho-step="planejamento">
                <div class="nl-feature-icon">🥗</div>
                <div class="nl-feature-info">
                  <h4>Monte sua Dieta de Forma Fácil</h4>
                  <p>Transforme suas metas em refeições reais usando os alimentos que você já tem em casa, sugestões equilibradas e o <strong>Orçamento Calórico Semanal</strong> para encaixar refeições livres.</p>
                </div>
              </div>

              <div class="nl-feature-card card-borda-azul" data-atalho-tab="tab-evolucao">
                <div class="nl-feature-icon">📈</div>
                <div class="nl-feature-info">
                  <h4>Acompanhe sua Evolução</h4>
                  <p>Registre seu peso, percentual de gordura e medidas corporais com gráficos automáticos para acompanhar a evolução da sua massa magra e redução de medidas.</p>
                </div>
              </div>

              <div class="nl-feature-card card-borda-roxa" data-atalho-tab="tab-calculadoras">
                <div class="nl-feature-icon">🧮</div>
                <div class="nl-feature-info">
                  <h4>Calculadoras Grátis</h4>
                  <p>Acesse ferramentas rápidas de <strong>BF% (Percentual de Gordura)</strong>, <strong>Índice e Carga Glicêmica</strong>, <strong>Valor da Dieta Mensal</strong> e <strong>Custo-Benefício de Suplementos</strong>.</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Coluna Direita: Painel Vertical de Destaque - Área do Nutricionista PRO -->
          <div class="nl-feature-card card-borda-dourada nl-pro-showcase-card" data-atalho-tab="tab-nutricionista">
            <div class="nl-pro-showcase-top">
              <div class="nl-pro-showcase-badge-row">
                <span class="nl-pro-showcase-crown">👑</span>
                <span class="nl-pro-tag">PRO</span>
                <span class="nl-pro-showcase-kicker">Consultório Digital</span>
              </div>
              <h4>Área do Nutricionista</h4>
              <p class="nl-pro-showcase-lead">
                Atenda seus pacientes com agilidade clínica e gere prescrições profissionais em segundos.
              </p>
            </div>

            <ul class="nl-pro-showcase-list">
              <li>
                <span class="nl-pro-check">⚡</span>
                <div>
                  <strong>Planos Diários e Semanais Instantâneos</strong>
                  <small>Adaptados às preferências alimentares e rotina habitual de cada paciente.</small>
                </div>
              </li>
              <li>
                <span class="nl-pro-check">📄</span>
                <div>
                  <strong>PDF & Substituições em 1 Clique</strong>
                  <small>Exporte a prescrição alimentar completa com uma vasta lista de substituições.</small>
                </div>
              </li>
              <li>
                <span class="nl-pro-check">🎯</span>
                <div>
                  <strong>Próximos Ajustes em 1 Clique</strong>
                  <small>Recalcule metas calóricas e evolução antropométrica de forma automática.</small>
                </div>
              </li>
              <li>
                <span class="nl-pro-check">📅</span>
                <div>
                  <strong>Agendamentos & Retornos Fáceis</strong>
                  <small>Controle consultas, metas de peso acordadas e lembretes de retorno.</small>
                </div>
              </li>
            </ul>

            <button type="button" class="nl-pro-showcase-cta">
              👑 Acessar Área do Nutricionista →
            </button>
          </div>
        </div>
      `;

      tabDieta.parentNode.insertBefore(secInicio, tabDieta);

      aplicarTransparenciaERecorte(
        document.getElementById('seu-juca-corpo-img'),
        ['seu-juca-corpo.png', 'seu-juca-corpo.jpg', 'seu-juca-corpo.jfif', 'seu-juca.jfif', 'seu-juca.png', 'seu-juca.jpg'],
        900
      );
    }
    let stInicio3Col = document.getElementById('style-nl-inicio-layout-final');
    if (!stInicio3Col) {
      stInicio3Col = document.createElement('style');
      stInicio3Col.id = 'style-nl-inicio-layout-final';
      document.head.appendChild(stInicio3Col);
    }
    stInicio3Col.textContent = `
      html body .app-layout .conteudo-principal #tab-inicio:not(.active) {
        display: none !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio.active {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        margin: 0 !important;
        padding: 0 32px 28px 54px !important;
        box-sizing: border-box !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-container.nl-inicio-3col {
        display: grid !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        grid-template-columns: minmax(330px, 1fr) minmax(440px, 1.38fr) minmax(370px, 1.15fr) !important;
        gap: 36px !important;
        align-items: stretch !important;
        box-sizing: border-box !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-esquerda,
      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-fala-juca,
      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-centro-tools,
      html body .app-layout .conteudo-principal #tab-inicio .nl-pro-showcase-card {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        box-sizing: border-box !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-juca-palco {
        width: 100% !important;
        display: flex !important;
        justify-content: center !important;
        align-items: flex-end !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-cards-4 .nl-feature-card {
        width: 100% !important;
        max-width: 100% !important;
        padding: 18px 22px !important;
      }

      html body .app-layout .conteudo-principal #tab-inicio .nl-pro-showcase-card {
        padding: 26px 24px !important;
      }

      @media (max-width: 1200px) {
        html body .app-layout .conteudo-principal #tab-inicio,
        html body .app-layout .conteudo-principal #tab-inicio.tab-content,
        html body .app-layout .conteudo-principal #tab-inicio.active {
          padding: 0 20px 24px 20px !important;
        }
        html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-container.nl-inicio-3col {
          grid-template-columns: 310px 1fr !important;
          gap: 24px !important;
        }
        html body .app-layout .conteudo-principal #tab-inicio .nl-pro-showcase-card {
          grid-column: 1 / -1 !important;
        }
      }

      @media (max-width: 860px) {
        html body .app-layout .conteudo-principal #tab-inicio .nl-inicio-container.nl-inicio-3col {
          grid-template-columns: 1fr !important;
        }
      }
    `;

    ativarAbaNavegacao('tab-inicio');
  }

  function ativarAbaNavegacao(tabId) {
    document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });

    const container = document.getElementById('tab-dieta')?.parentElement;
    if (container) {
      Array.from(container.children).forEach((el) => {
        if (el.id && el.id.startsWith('tab-')) {
          const ativo = el.id === tabId;
          el.classList.toggle('active', ativo);
          if (ativo) {
            el.classList.remove('hidden');
            el.style.removeProperty('display');
          } else {
            el.style.display = 'none';
          }
        }
      });
    }

    renderizarSrMaca();
  }

  // =========================================================
  // SINCRONIZAÇÃO COM OS CAMPOS DA ABA 1 (GASTO ENERGÉTICO)
  // =========================================================
  function obterElementosGastoEnergetico() {
    const tabDieta = document.getElementById('tab-dieta');
    if (!tabDieta) return {};

    const selects = Array.from(tabDieta.querySelectorAll('select'));
    const inputs = Array.from(tabDieta.querySelectorAll('input'));

    const encontrarPorLabel = (lista, regex) =>
      lista.find((el) => {
        const grp = el.closest('.form-group, .campo-grupo, .input-box, div');
        const lbl = grp ? grp.querySelector('label, span, small') : null;
        return lbl && regex.test(lbl.textContent || '');
      });

    const selFormula =
      encontrarPorLabel(selects, /f[oó]rmula|taxa\s+metab[oó]lica/i) ||
      selects.find((s) => Array.from(s.options).some((o) => /mifflin|cunningham|tinsley|harris/i.test(o.textContent || '')));

    const selSexo =
      encontrarPorLabel(selects, /sexo/i) ||
      selects.find((s) => Array.from(s.options).some((o) => /masculino|feminino/i.test(o.textContent || '')));

    const selAtividade =
      encontrarPorLabel(selects, /atividade/i) ||
      selects.find((s) => Array.from(s.options).some((o) => /sedent[aá]rio|moderado|intenso|treino/i.test(o.textContent || '')));

    const selEstrategia =
      encontrarPorLabel(selects, /estrat[eé]gia/i) ||
      selects.find((s) => Array.from(s.options).some((o) => /d[eé]ficit|super[aá]vit|manuten[cç][aã]o/i.test(o.textContent || '')));

    const inputsNumericos = inputs.filter((i) => i.type !== 'range' && i.type !== 'hidden' && i.type !== 'checkbox');
    const inpAltura = encontrarPorLabel(inputsNumericos, /altura/i) || inputsNumericos[0];
    const inpIdade = encontrarPorLabel(inputsNumericos, /idade/i) || inputsNumericos[1];
    const inpPeso = encontrarPorLabel(inputsNumericos, /peso/i) || inputsNumericos[2];

    const ranges = inputs.filter((i) => i.type === 'range');
    const rangeProt = encontrarPorLabel(ranges, /prote[ií]na/i) || ranges[0];
    const rangeGord = encontrarPorLabel(ranges, /gordura/i) || ranges[1];

    const btnGravar = Array.from(tabDieta.querySelectorAll('button')).find((b) =>
      /gravar\s+dieta\s+no\s+perfil/i.test(b.textContent || '')
    );

    return {
      tabDieta,
      selFormula,
      selSexo,
      selAtividade,
      selEstrategia,
      inpAltura,
      inpIdade,
      inpPeso,
      rangeProt,
      rangeGord,
      btnGravar
    };
  }

  function atualizarCampoNativo(el, valor) {
    if (!el) return;
    el.value = String(valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function lerResumoCalculadoGasto() {
    const els = obterElementosGastoEnergetico();
    const tabDieta = els.tabDieta;
    let tmb = '--';
    let get = '--';
    let meta = '--';
    let prot = '--';
    let gord = '--';
    let carb = '--';

    if (tabDieta) {
      const rotulosVisiveis = Array.from(tabDieta.querySelectorAll('span, p, div, small, strong, label, h4, h5')).filter(
        (el) => el.offsetParent !== null && el.children.length === 0
      );

      rotulosVisiveis.forEach((el) => {
        const rotulo = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const card = el.parentElement;
        if (!card) return;

        const txtCard = Array.from(card.children)
          .map((c) => (c.textContent || '').trim())
          .join(' ');
        const mKcal = txtCard.match(/(\d[\d.,]*)\s*kcal/i);
        const mG = txtCard.match(/(\d[\d.,]*)\s*g(?![a-zA-ZÀ-ÿ])/i);

        if (/^TMB$/i.test(rotulo) && mKcal) tmb = `${mKcal[1]} kcal`;
        else if (/^GET(\s*\/\s*TDEE)?$/i.test(rotulo) && mKcal) get = `${mKcal[1]} kcal`;
        else if (/^Meta\s+Di[aá]ri[ao]$/i.test(rotulo) && mKcal) meta = `${mKcal[1]} kcal`;
        else if (/^Prote[ií]nas$/i.test(rotulo) && mG) prot = `${mG[1]}g`;
        else if (/^Gorduras$/i.test(rotulo) && mG) gord = `${mG[1]}g`;
        else if (/^Carboidratos$/i.test(rotulo) && mG) carb = `${mG[1]}g`;
      });
    }

    return { tmb, get, meta, prot, gord, carb };
  }

  function validarFormularioGastoEnergetico() {
    const els = obterElementosGastoEnergetico();
    const lerNum = (el) => (el ? parseFloat(String(el.value || '').replace(',', '.')) : NaN);

    const destacarCampoGasto = (elPrincipal, idInputBalao, mensagem) => {
      minimizado = false;
      localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
      contextoAtual = 'dieta-gasto';
      modoDuvidasAberto = false;
      mensagemPersonalizada = null;
      estadoAssistenteGasto.erroValidacao = mensagem;
      estadoAssistenteGasto.etapa = 'dados-corporais';
      renderizarSrMaca();

      if (elPrincipal) {
        elPrincipal.style.borderColor = '#ef4444';
        setTimeout(() => elPrincipal.style.removeProperty('border-color'), 2600);
      }

      setTimeout(() => {
        const inpBalao = document.getElementById(idInputBalao);
        if (inpBalao) {
          inpBalao.style.borderColor = '#ef4444';
          inpBalao.focus();
          setTimeout(() => inpBalao.style.removeProperty('border-color'), 2600);
        } else if (elPrincipal) {
          elPrincipal.focus();
        }
      }, 40);
    };

    const idade = lerNum(els.inpIdade);
    if (isNaN(idade) || idade <= 0) {
      destacarCampoGasto(
        els.inpIdade,
        'sr-maca-gasto-idade',
        'Informe sua <strong>Idade (anos)</strong> antes de gravar a dieta!'
      );
      return false;
    }

    const altura = lerNum(els.inpAltura);
    if (isNaN(altura) || altura <= 0) {
      destacarCampoGasto(
        els.inpAltura,
        'sr-maca-gasto-altura',
        'Informe sua <strong>Altura (cm)</strong> antes de gravar a dieta!'
      );
      return false;
    }

    const peso = lerNum(els.inpPeso);
    if (isNaN(peso) || peso <= 0) {
      destacarCampoGasto(
        els.inpPeso,
        'sr-maca-gasto-peso',
        'Informe seu <strong>Peso Atual (kg)</strong> antes de gravar a dieta!'
      );
      return false;
    }

    estadoAssistenteGasto.erroValidacao = '';
    return true;
  }

  // =========================================================
  // MODAL DE AVALIAÇÃO FÍSICA + REDIRECIONAMENTOS DE CONSULTA
  // =========================================================
  function obterElementosModalAvaliacao() {
    const btnGuardar = Array.from(document.querySelectorAll('button')).find((b) =>
      /guardar\s+medi[cç][aã]o/i.test(b.textContent || '')
    );
    if (!btnGuardar) return {};

    const modalCard =
      btnGuardar.closest('.modal-card, .modal-content, .painel-card, form') ||
      btnGuardar.parentElement;

    let overlay = null;
    let atual = btnGuardar.parentElement;
    while (atual && atual !== document.body && atual !== document.documentElement && atual.id !== 'tab-evolucao') {
      const st = window.getComputedStyle(atual);
      if (st.position === 'fixed' || /overlay|backdrop|modal/i.test(`${atual.id} ${atual.className}`)) {
        overlay = atual;
      }
      atual = atual.parentElement;
    }

    return { btnGuardar, modalCard, overlay: overlay || modalCard };
  }

  function capturarDadosModalAvaliacao() {
    const { modalCard } = obterElementosModalAvaliacao();
    if (!modalCard) return null;

    const inputs = Array.from(modalCard.querySelectorAll('input'));
    const inpPeso = inputs.find((i) => /peso\s+corporal/i.test(i.closest('div')?.textContent || ''));
    const inpBf = inputs.find((i) => /percentual\s+de\s+gordura|bf\s*\(%\)/i.test(i.closest('div')?.textContent || ''));

    const peso = inpPeso ? parseFloat(String(inpPeso.value || '').replace(',', '.')) : NaN;
    const bf = inpBf ? parseFloat(String(inpBf.value || '').replace(',', '.')) : NaN;

    const btnSexoAtivo = modalCard.querySelector('[data-nl-bf-sexo].ativo');
    const sexo = btnSexoAtivo ? btnSexoAtivo.dataset.nlBfSexo : null;

    return {
      peso: !isNaN(peso) && peso > 0 ? peso : null,
      bf: !isNaN(bf) && bf > 0 ? bf : null,
      sexo
    };
  }

  function validarFormularioAvaliacaoFisica() {
    const { modalCard } = obterElementosModalAvaliacao();
    if (!modalCard) return false;

    const inputs = Array.from(modalCard.querySelectorAll('input'));
    const inpPeso = inputs.find((i) => /peso\s+corporal/i.test(i.closest('div')?.textContent || ''));
    const inpBf = inputs.find((i) => /percentual\s+de\s+gordura|bf\s*\(%\)/i.test(i.closest('div')?.textContent || ''));
    const inpPescoco = modalCard.querySelector('#nl-bf-pescoco');
    const inpCintura = modalCard.querySelector('#nl-bf-cintura');
    const inpQuadril = modalCard.querySelector('#nl-bf-quadril');

    const lerNum = (el) => (el ? parseFloat(String(el.value || '').replace(',', '.')) : NaN);
    const destacarCampo = (el, mensagem) => {
      estadoAssistenteEvolucao.erroValidacao = mensagem;
      estadoAssistenteEvolucao.etapa = 'preencher-campos';
      renderizarSrMaca();
      if (el) {
        el.style.borderColor = '#ef4444';
        el.focus();
        setTimeout(() => {
          el.style.removeProperty('border-color');
        }, 2500);
      }
    };

    const peso = lerNum(inpPeso);
    if (isNaN(peso) || peso <= 0) {
      destacarCampo(inpPeso, 'Informe seu <strong>Peso Corporal (kg)</strong> antes de guardar a avaliação!');
      return false;
    }

    const bf = lerNum(inpBf);
    const pescoco = lerNum(inpPescoco);
    const cintura = lerNum(inpCintura);
    const quadril = lerNum(inpQuadril);
    const ehFeminino = modalCard.querySelector('[data-nl-bf-sexo="F"]')?.classList.contains('ativo');

    // Se o BF% ainda não foi preenchido/calculado, exige as medidas de circunferência
    if (isNaN(bf) || bf <= 0) {
      if (isNaN(pescoco) || pescoco <= 0) {
        destacarCampo(inpPescoco, 'Preencha a medida do <strong>Pescoço (cm)</strong> (ou informe o BF%) antes de salvar!');
        return false;
      }
      if (isNaN(cintura) || cintura <= 0) {
        destacarCampo(inpCintura, 'Preencha a medida da <strong>Cintura (cm)</strong> (ou informe o BF%) antes de salvar!');
        return false;
      }
      if (ehFeminino && (isNaN(quadril) || quadril <= 0)) {
        destacarCampo(inpQuadril, 'Preencha a medida do <strong>Quadril (cm)</strong> para calcular o BF% feminino antes de salvar!');
        return false;
      }
    }

    estadoAssistenteEvolucao.erroValidacao = '';
    return true;
  }

  function abrirModalAvaliacaoFisica() {
    const { overlay, modalCard } = obterElementosModalAvaliacao();
    if (overlay) {
      overlay.classList.remove('hidden');
      overlay.style.removeProperty('display');
      if (window.getComputedStyle(overlay).display === 'none') {
        overlay.style.display = 'flex';
      }
    }
    if (modalCard) {
      modalCard.classList.remove('hidden');
      modalCard.style.removeProperty('display');
    }
  }

  function fecharModalAvaliacaoFisica() {
    const { modalCard, overlay } = obterElementosModalAvaliacao();
    if (!modalCard && !overlay) return;

    const raizBusca = overlay || modalCard;
    const btnFecharX = Array.from(raizBusca.querySelectorAll('button, span')).find((el) =>
      /^[×xX]$/.test((el.textContent || '').trim()) || /fechar|close/i.test(`${el.id} ${el.className}`)
    );

    if (btnFecharX) {
      btnFecharX.click();
    }

    if (overlay && overlay !== document.body && overlay.id !== 'tab-evolucao') {
      overlay.classList.add('hidden');
      if (window.getComputedStyle(overlay).display !== 'none') {
        overlay.style.display = 'none';
      }
    }

    if (modalCard && modalCard !== overlay) {
      modalCard.classList.remove('hidden');
      modalCard.style.removeProperty('display');
    }
  }

  function iniciarConsultaNaEvolucao() {
    minimizado = false;
    localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
    ativarAbaNavegacao('tab-evolucao');

    setTimeout(() => {
      contextoAtual = 'evolucao';
      modoDuvidasAberto = false;
      mensagemPersonalizada = null;
      estadoAssistenteEvolucao.etapa = 'intro-medidas';
      renderizarSrMaca();
    }, 60);
  }

  function redirecionarParaCalculoDieta() {
    fecharModalAvaliacaoFisica();
    minimizado = false;
    localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
    ativarAbaNavegacao('tab-dieta');

    setTimeout(() => {
      const tabDieta = document.getElementById('tab-dieta');
      if (tabDieta) {
        const btnGasto = Array.from(
          tabDieta.querySelectorAll('button, .step-pill, .tab-pill, [data-step]')
        ).find((b) => /gasto\s+energ[eé]tico/i.test(b.textContent || ''));

        if (btnGasto) {
          btnGasto.click();
        }
      }

      setTimeout(() => {
        const dados = estadoAssistenteEvolucao.dadosUltimaMedicao;
        const els = obterElementosGastoEnergetico();
        if (dados && dados.peso && els.inpPeso) {
          atualizarCampoNativo(els.inpPeso, dados.peso);
        }
        if (dados && dados.sexo && els.selSexo) {
          const optSexo = Array.from(els.selSexo.options).find((o) =>
            dados.sexo === 'F' ? /fem|^f$/i.test(o.textContent.trim()) || /^f$/i.test(o.value) : /masc|^m$/i.test(o.textContent.trim()) || /^m$/i.test(o.value)
          );
          if (optSexo) atualizarCampoNativo(els.selSexo, optSexo.value);
        }

        contextoAtual = 'dieta-gasto';
        modoDuvidasAberto = false;
        mensagemPersonalizada = null;
        estadoAssistenteGasto.etapa = 'formula';
        renderizarSrMaca();
      }, 90);
    }, 60);
  }

  function redirecionarParaPlanejamentoAlimentar() {
    fecharModalAvaliacaoFisica();
    minimizado = false;
    localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
    ativarAbaNavegacao('tab-dieta');

    setTimeout(() => {
      const tabDieta = document.getElementById('tab-dieta');
      if (tabDieta) {
        const btnPlanejamento = Array.from(
          tabDieta.querySelectorAll('button, .step-pill, .tab-pill, [data-step]')
        ).find((b) => /planejamento\s+alimentar/i.test(b.textContent || ''));

        if (btnPlanejamento) {
          btnPlanejamento.click();
        }
      }

      setTimeout(() => {
        contextoAtual = 'dieta-planejamento';
        modoDuvidasAberto = false;
        mensagemPersonalizada = null;
        estadoAssistenteRefeicao.etapa = 'ask-help';
        estadoAssistenteRefeicao.qtdRefeicoes = lerQuantidadeRefeicoesAtualNoDiario();
        renderizarSrMaca();
      }, 90);
    }, 60);
  }

  // =========================================================
  // HELPERS DA ABA 2 (PLANEJAMENTO ALIMENTAR)
  // =========================================================
  function obterListaRefeicoesConfig(qtd) {
    const n = parseInt(qtd, 10) || 4;
    if (n === 1) return [{ index: 0, titulo: 'Refeição Única (Principal)', slot: 'almoco' }];
    if (n === 2) {
      return [
        { index: 0, titulo: 'Almoço (1ª Refeição)', slot: 'almoco' },
        { index: 1, titulo: 'Jantar (2ª Refeição)', slot: 'jantar' }
      ];
    }
    if (n === 3) {
      return [
        { index: 0, titulo: 'Café da Manhã', slot: 'cafe_manha' },
        { index: 1, titulo: 'Almoço', slot: 'almoco' },
        { index: 2, titulo: 'Jantar', slot: 'jantar' }
      ];
    }
    if (n === 5) {
      return [
        { index: 0, titulo: 'Café da Manhã', slot: 'cafe_manha' },
        { index: 1, titulo: 'Colação / Lanche da Manhã', slot: 'colacao' },
        { index: 2, titulo: 'Almoço', slot: 'almoco' },
        { index: 3, titulo: 'Café da Tarde', slot: 'cafe_tarde' },
        { index: 4, titulo: 'Jantar', slot: 'jantar' }
      ];
    }
    if (n >= 6) {
      return [
        { index: 0, titulo: 'Café da Manhã', slot: 'cafe_manha' },
        { index: 1, titulo: 'Colação / Lanche da Manhã', slot: 'colacao' },
        { index: 2, titulo: 'Almoço', slot: 'almoco' },
        { index: 3, titulo: 'Café da Tarde', slot: 'cafe_tarde' },
        { index: 4, titulo: 'Jantar', slot: 'jantar' },
        { index: 5, titulo: 'Ceia / Lanche Noturno', slot: 'ceia' }
      ];
    }
    return [
      { index: 0, titulo: 'Café da Manhã', slot: 'cafe_manha' },
      { index: 1, titulo: 'Almoço', slot: 'almoco' },
      { index: 2, titulo: 'Café da Tarde', slot: 'cafe_tarde' },
      { index: 3, titulo: 'Jantar', slot: 'jantar' }
    ];
  }

  function lerQuantidadeRefeicoesAtualNoDiario() {
    if (window.__nlMotorDietaInteligente) {
      const refs = window.__nlMotorDietaInteligente.getEstadoRefeicoes();
      if (refs.length >= 1 && refs.length <= 6) return refs.length;
    }
    const cardDiario = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (!cardDiario) return 4;
    const selRef = Array.from(cardDiario.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((opt) => /refeiç/i.test(opt.textContent || '') || ['1', '2', '3', '4', '5', '6'].includes(opt.value))
    );
    if (selRef) {
      const num = parseInt(selRef.value || selRef.options[selRef.selectedIndex]?.textContent, 10);
      if (!isNaN(num) && num >= 1 && num <= 6) return num;
    }
    return 4;
  }

  function existeRefeicaoIniciadaNoDiario() {
    const qtd = lerQuantidadeRefeicoesAtualNoDiario();
    if (window.__nlMotorDietaInteligente) {
      for (let i = 0; i < qtd; i++) {
        if (window.__nlMotorDietaInteligente.isRefeicaoConcluida(i)) return true;
      }
    }
    const cardDiario = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (cardDiario) {
      const temAlimentos = Array.from(cardDiario.querySelectorAll('button')).some((b) =>
        /Alimentos\s*\(\s*[1-9]\d*\s*\)/i.test(b.textContent || '')
      );
      if (temAlimentos) return true;
    }
    return false;
  }

  function capturarSnapshotRefeicoesTravadas() {
    const motor = window.__nlMotorDietaInteligente;
    if (motor && typeof motor.capturarSnapshotConcluidas === 'function') {
      return motor.capturarSnapshotConcluidas();
    }
    return [];
  }

  function reaplicarSaldoRestanteNasRefeicoesAbertas(novaQtd, travadas) {
    const motor = window.__nlMotorDietaInteligente;
    if (motor && typeof motor.restaurarConcluidasAposMudancaQtd === 'function') {
      motor.restaurarConcluidasAposMudancaQtd(travadas);
    }
  }

  // Protege alterações feitas tanto pelo Seu Juca quanto pelo <select> da tabela
  (function instalarProtecaoSelectRefeicoes() {
    if (window.__protecaoSelectRefeicoesAtiva) return;
    window.__protecaoSelectRefeicoesAtiva = true;
    let qtdAnteriorValida = null;

    document.addEventListener('focusin', (e) => {
      if (e.target && e.target.id === 'select-qtd-refeicoes') {
        qtdAnteriorValida = parseInt(e.target.value, 10) || lerQuantidadeRefeicoesAtualNoDiario();
      }
    }, true);

    document.addEventListener('change', (e) => {
      const sel = e.target;
      if (!sel || sel.id !== 'select-qtd-refeicoes') return;

      const novaQtd = parseInt(sel.value, 10) || 4;
      const travadas = capturarSnapshotRefeicoesTravadas();
      if (travadas.length === 0) {
        qtdAnteriorValida = novaQtd;
        return;
      }

      const maiorIndiceTravado = Math.max(...travadas.map((t) => t.index));
      if (novaQtd <= maiorIndiceTravado) {
        e.stopImmediatePropagation();
        sel.value = String(qtdAnteriorValida || maiorIndiceTravado + 1);
        window.alert(`A Refeição ${maiorIndiceTravado + 1} já está concluída. Reabra-a antes de reduzir para ${novaQtd} refeições.`);
        return;
      }

      qtdAnteriorValida = novaQtd;
      // Aguarda o listener nativo recriar a grade e restaura as concluídas + saldo restante
      setTimeout(() => {
        reaplicarSaldoRestanteNasRefeicoesAbertas(novaQtd, travadas);
      }, 0);
    }, true);
  })();

  function definirQuantidadeRefeicoesNoDiario(qtd) {
    const cardDiario = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (!cardDiario) return false;
    const selRef = Array.from(cardDiario.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((opt) => /refeiç/i.test(opt.textContent || '') || ['1', '2', '3', '4', '5', '6'].includes(opt.value))
    );
    if (!selRef) return false;

    const travadas = capturarSnapshotRefeicoesTravadas();
    if (travadas.length > 0) {
      const maiorIndiceTravado = Math.max(...travadas.map((t) => t.index));
      if (qtd <= maiorIndiceTravado) {
        window.alert(`A Refeição ${maiorIndiceTravado + 1} já está concluída. Reabra-a antes de reduzir para ${qtd} refeições.`);
        return false;
      }
    }

    const alvoStr = String(qtd);
    let optMatch = Array.from(selRef.options).find(
      (o) => o.value === alvoStr || new RegExp(`^\\s*${alvoStr}\\b`).test(o.textContent || '')
    );

    if (!optMatch && (qtd === 1 || qtd === 2)) {
      optMatch = document.createElement('option');
      optMatch.value = alvoStr;
      optMatch.textContent = qtd === 1 ? '1 Refeição' : '2 Refeições';
      selRef.insertBefore(optMatch, selRef.firstChild);
    }

    if (optMatch) {
      selRef.value = optMatch.value;
      selRef.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  function lerMetasDaRefeicaoNoDiario(mealIndex) {
    if (window.__nlMotorDietaInteligente) {
      const refs = window.__nlMotorDietaInteligente.getEstadoRefeicoes();
      const ref = refs[mealIndex];
      if (ref) {
        const prot = Math.round(Number(ref.prot) || 0);
        const gord = Math.round(Number(ref.gord) || 0);
        const carb = Math.round(Number(ref.carb) || 0);
        const kcal = prot * 4 + gord * 9 + carb * 4;
        if (kcal > 0) return { prot, gord, carb, kcal };
      }
    }
    return { prot: 36, gord: 18, carb: 65, kcal: 566 };
  }

  function obterInputsMacrosDaRefeicaoNoDiario(mealIndex) {
    const raiz = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (!raiz) return [];
    const linhas = Array.from(raiz.querySelectorAll('tbody tr, tr')).filter(
      (tr) => tr.querySelectorAll('input[type="number"]').length >= 3
    );
    const linhaAlvo = linhas[mealIndex];
    return linhaAlvo ? Array.from(linhaAlvo.querySelectorAll('input[type="number"]')) : [];
  }

  function atualizarMacroRefeicaoNoDiario(mealIndex, indiceMacro, valor) {
    const inputs = obterInputsMacrosDaRefeicaoNoDiario(mealIndex);
    const inpAlvo = inputs[indiceMacro];
    if (!inpAlvo) return;
    const num = Math.max(0, Math.round(Number(valor) || 0));
    inpAlvo.value = String(num);
    inpAlvo.dispatchEvent(new Event('input', { bubbles: true }));
    inpAlvo.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function clicarDistribuirIgualmenteNoDiario() {
    const raiz = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (!raiz) return;
    const btnDistribuir = Array.from(raiz.querySelectorAll('button')).find((b) =>
      /distribuir\s+igualmente/i.test(b.textContent || '')
    );
    if (btnDistribuir) {
      btnDistribuir.click();
    }
  }

  function resumirAlimentosGerados(alimentos) {
    let prot = 0;
    let gord = 0;
    let carb = 0;
    let kcal = 0;
    (alimentos || []).forEach((it) => {
      prot += Number(it.prot) || 0;
      gord += Number(it.gord) || 0;
      carb += Number(it.carb) || 0;
      kcal += Number(it.kcal) || 0;
    });
    return {
      itens: alimentos || [],
      totais: {
        prot: Math.round(prot),
        gord: Math.round(gord),
        carb: Math.round(carb),
        kcal: Math.round(kcal)
      }
    };
  }

  // =========================================================
  // ESTILOS (ABA INÍCIO + BORDAS MESCLADAS LARANJA & VERMELHO)
  // =========================================================
  function injetarEstilosSrMaca() {
    const antigo = document.getElementById('style-sr-maca-assistente');
    if (antigo) antigo.remove();

    const st = document.createElement('style');
    st.id = 'style-sr-maca-assistente';
    st.textContent = `
      /* --- ABA INÍCIO --- */
      .nl-inicio-container {
        display: grid;
        grid-template-columns: minmax(320px, 1.05fr) minmax(360px, 1.35fr);
        gap: 26px;
        align-items: stretch;
        padding: 10px 6px 24px 6px;
      }

      @media (max-width: 1080px) {
        .nl-inicio-container {
          grid-template-columns: 1fr;
        }
      }

      .nl-inicio-esquerda {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        background: radial-gradient(circle at 50% 72%, rgba(249, 115, 22, 0.14), rgba(220, 38, 38, 0.05) 55%, transparent 80%);
        border-radius: 22px;
        padding: 18px 18px 0 18px;
        border: 1px solid rgba(255, 255, 255, 0.07);
        overflow: hidden;
      }

      .nl-inicio-fala-juca {
        width: 100%;
        box-sizing: border-box;
        background:
          linear-gradient(#161a21, #161a21) padding-box,
          linear-gradient(135deg, #dc2626 0%, #ef4444 35%, #f97316 72%, #fb923c 100%) border-box;
        border: 2.5px solid transparent;
        border-radius: 20px;
        padding: 20px 22px;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65), 0 0 24px rgba(249, 115, 22, 0.2);
        position: relative;
      }

      .nl-inicio-fala-juca::after {
        content: '';
        position: absolute;
        bottom: -11px;
        left: 50%;
        width: 20px;
        height: 20px;
        background: #161a21;
        border-right: 2.5px solid #f97316;
        border-bottom: 2.5px solid #ef4444;
        transform: translateX(-50%) rotate(45deg);
      }

      .nl-inicio-fala-topo {
        margin-bottom: 10px;
      }

      .nl-inicio-titulo {
        margin: 0 0 8px 0;
        font-size: 1.42rem;
        font-weight: 800;
        color: #ffffff;
      }

      .nl-inicio-texto {
        margin: 0 0 16px 0;
        font-size: 0.98rem;
        line-height: 1.55;
        color: #e5e7eb;
      }

      .nl-inicio-texto strong {
        color: #fb923c;
      }

      .nl-inicio-cta-btn {
        width: 100%;
        padding: 13px 18px;
        border: none;
        border-radius: 12px;
        background: linear-gradient(135deg, #ea580c 0%, #f97316 50%, #00c462 125%);
        background: linear-gradient(135deg, #dc2626 0%, #f97316 100%);
        color: #ffffff;
        font-size: 1.02rem;
        font-weight: 800;
        letter-spacing: 0.3px;
        cursor: pointer;
        box-shadow: 0 10px 24px rgba(234, 88, 12, 0.38);
        transition: transform 0.16s ease, filter 0.16s ease;
      }

      .nl-inicio-cta-btn:hover {
        transform: translateY(-2px);
        filter: brightness(1.08);
      }

      .nl-inicio-juca-palco {
        margin-top: 14px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        width: 100%;
      }

      #seu-juca-corpo-img {
        width: clamp(250px, 24vw, 340px) !important;
        max-height: 54vh !important;
        height: auto !important;
        object-fit: contain !important;
        display: block !important;
        filter: drop-shadow(0 14px 28px rgba(0, 0, 0, 0.75));
      }

      .nl-inicio-direita {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .nl-inicio-header-cards h3 {
        margin: 0 0 4px 0;
        font-size: 1.25rem;
        font-weight: 800;
        color: #ffffff;
      }

      .nl-inicio-header-cards p {
        margin: 0;
        font-size: 0.92rem;
        color: #9ca3af;
      }

      .nl-inicio-cards-grid {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .nl-feature-card {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        background: #161a21;
        border-radius: 16px;
        padding: 15px 18px;
        border: 2px solid rgba(255, 255, 255, 0.12);
        cursor: pointer;
        transition: transform 0.16s ease, box-shadow 0.16s ease;
      }

      .nl-feature-card:hover {
        transform: translateX(4px);
      }

      .nl-feature-card.card-borda-laranja {
        border-color: #f97316;
        box-shadow: 0 6px 20px rgba(249, 115, 22, 0.12);
      }

      .nl-feature-card.card-borda-verde {
        border-color: #00c462;
        box-shadow: 0 6px 20px rgba(0, 196, 98, 0.12);
      }

      .nl-feature-card.card-borda-azul {
        border-color: #38bdf8;
        box-shadow: 0 6px 20px rgba(56, 189, 248, 0.12);
      }

      .nl-feature-card.card-borda-roxa {
        border-color: #a855f7;
        box-shadow: 0 6px 20px rgba(168, 85, 247, 0.12);
      }

      .nl-feature-card.card-borda-dourada {
        border-color: #eab308;
        box-shadow: 0 6px 20px rgba(234, 179, 8, 0.14);
      }

      .nl-feature-icon {
        font-size: 1.55rem;
        line-height: 1;
        padding-top: 2px;
      }

      .nl-feature-info h4 {
        margin: 0 0 5px 0;
        font-size: 1.02rem;
        font-weight: 800;
        color: #ffffff;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .nl-feature-info p {
        margin: 0;
        font-size: 0.87rem;
        line-height: 1.48;
        color: #d1d5db;
      }

      .nl-pro-tag {
        font-size: 0.68rem;
        font-weight: 800;
        background: #eab308;
        color: #18181b;
        padding: 2px 7px;
        border-radius: 6px;
        letter-spacing: 0.5px;
      }

      /* --- WIDGET FLUTUANTE DO SEU JUCA (BORDAS MESCLADAS LARANJA E VERMELHO) --- */
      #sr-maca-widget {
        position: fixed;
        right: 12px;
        bottom: 0px;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0px;
        pointer-events: none;
        font-family: inherit;
      }

      #sr-maca-widget.sr-maca-widget-minimizado {
        align-items: flex-end;
        bottom: 14px;
        gap: 8px;
      }

      #sr-maca-widget.hidden {
        display: none !important;
      }

      .sr-maca-balao {
        pointer-events: auto;
        z-index: 2;
        width: 390px;
        max-width: calc(100vw - 32px);
        background:
          linear-gradient(#161a21, #161a21) padding-box,
          linear-gradient(135deg, #dc2626 0%, #ef4444 35%, #f97316 72%, #fb923c 100%) border-box;
        border: 2.5px solid transparent;
        border-radius: 18px;
        padding: 17px 19px 14px 19px;
        box-shadow: 0 20px 46px rgba(0, 0, 0, 0.74), 0 0 28px rgba(249, 115, 22, 0.24);
        color: #f3f4f6;
        position: relative;
        animation: srMacaPopIn 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }

      .sr-maca-balao::after {
        content: '';
        position: absolute;
        bottom: -11px;
        left: 50%;
        width: 20px;
        height: 20px;
        background: #161a21;
        border-right: 2.5px solid #f97316;
        border-bottom: 2.5px solid #ef4444;
        transform: translateX(-50%) rotate(45deg);
      }

      .sr-maca-balao-topo {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
      }

      .sr-maca-badge-nome {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.78rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.6px;
        color: #fb923c;
        background: linear-gradient(135deg, rgba(220, 38, 38, 0.2), rgba(249, 115, 22, 0.22));
        border: 1px solid rgba(249, 115, 22, 0.35);
        padding: 4px 11px;
        border-radius: 999px;
      }

      .sr-maca-btn-min {
        background: rgba(255, 255, 255, 0.07);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #e5e7eb;
        width: 30px;
        height: 30px;
        border-radius: 9px;
        font-size: 0.95rem;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: all 0.15s ease;
      }

      .sr-maca-btn-min:hover {
        background: rgba(249, 115, 22, 0.22);
        border-color: #f97316;
        color: #ffffff;
      }

      .sr-maca-titulo {
        margin: 0 0 8px 0;
        font-size: 1.13rem;
        font-weight: 800;
        color: #ffffff;
        line-height: 1.32;
      }

      .sr-maca-texto {
        margin: 0;
        font-size: 0.93rem;
        line-height: 1.52;
        color: #e5e7eb;
      }

      .sr-maca-texto strong {
        color: #ffffff;
        font-weight: 700;
      }

      .sr-maca-texto em {
        color: #fb923c;
        font-style: normal;
        font-weight: 700;
      }

      .sr-maca-opcoes-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-top: 12px;
      }

      .sr-maca-opcoes-grid-3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        margin-top: 10px;
      }

      .sr-maca-opcoes-lista {
        display: flex;
        flex-direction: column;
        gap: 7px;
        margin-top: 11px;
        max-height: 220px;
        overflow-y: auto;
      }

      .sr-maca-opcao-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        text-align: left;
        background: #111318;
        border: 1.5px solid rgba(255, 255, 255, 0.12);
        color: #f3f4f6;
        padding: 9px 12px;
        border-radius: 11px;
        font-size: 0.86rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.16s ease;
      }

      .sr-maca-opcao-card:hover,
      .sr-maca-opcao-card.ativo {
        background: rgba(249, 115, 22, 0.14);
        border-color: #f97316;
        color: #ffffff;
      }

      .sr-maca-opcao-sub {
        font-size: 0.74rem;
        font-weight: 700;
        color: #fb923c;
        white-space: nowrap;
      }

      .sr-maca-campo-bloco {
        margin-top: 10px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .sr-maca-campo-label {
        font-size: 0.76rem;
        font-weight: 700;
        color: #9ca3af;
        text-transform: uppercase;
        letter-spacing: 0.4px;
      }

      .sr-maca-input-box,
      .sr-maca-select-box {
        width: 100%;
        box-sizing: border-box;
        background: #111318;
        border: 1.5px solid rgba(255, 255, 255, 0.16);
        border-radius: 10px;
        padding: 8px 10px;
        color: #ffffff;
        font-size: 0.89rem;
        font-weight: 700;
        outline: none;
      }

      .sr-maca-input-box:focus,
      .sr-maca-select-box:focus {
        border-color: #f97316;
      }

      .sr-maca-macro-stepper {
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: #111318;
        border: 1.5px solid rgba(255, 255, 255, 0.12);
        border-radius: 11px;
        padding: 8px 12px;
        margin-top: 8px;
      }

      .sr-maca-stepper-controles {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sr-maca-step-mini {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        background: #1f242d;
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #ffffff;
        font-weight: 800;
        font-size: 0.95rem;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .sr-maca-step-mini:hover {
        background: #f97316;
        border-color: #f97316;
        color: #ffffff;
      }

      .sr-maca-divisor-ou {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 12px 0;
        color: #9ca3af;
        font-size: 0.76rem;
        font-weight: 700;
        text-transform: uppercase;
      }

      .sr-maca-divisor-ou::before,
      .sr-maca-divisor-ou::after {
        content: '';
        flex: 1;
        height: 1px;
        background: rgba(255, 255, 255, 0.12);
      }

      .sr-maca-resumo-itens {
        margin-top: 10px;
        background: #111318;
        border: 1px solid rgba(249, 115, 22, 0.35);
        border-radius: 12px;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 195px;
        overflow-y: auto;
      }

      .sr-maca-resumo-linha {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        font-size: 0.84rem;
        color: #e5e7eb;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        padding-bottom: 5px;
      }

      .sr-maca-resumo-linha:last-child {
        border-bottom: none;
        padding-bottom: 0;
      }

      .sr-maca-rodape {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 14px;
        padding-top: 11px;
        border-top: 1px solid rgba(255, 255, 255, 0.1);
      }

      .sr-maca-nav-grupo {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .sr-maca-btn {
        background: #1f242d;
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f3f4f6;
        font-size: 0.84rem;
        font-weight: 700;
        padding: 8px 13px;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.16s ease;
      }

      .sr-maca-btn:hover:not(:disabled) {
        background: #282f3b;
        border-color: rgba(249, 115, 22, 0.45);
        color: #ffffff;
      }

      .sr-maca-btn:disabled {
        opacity: 0.4;
        cursor: default;
      }

      .sr-maca-btn.primario {
        background: linear-gradient(135deg, #dc2626 0%, #f97316 100%);
        border-color: #f97316;
        color: #ffffff;
      }

      .sr-maca-btn.primario:hover {
        filter: brightness(1.1);
      }

      .sr-maca-btn.larg-total {
        width: 100%;
        justify-content: center;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 10px 14px;
        font-size: 0.89rem;
        margin-top: 10px;
      }

      .sr-maca-btn.concluir {
        background: rgba(0, 196, 98, 0.16);
        border: 1.5px solid #00c462;
        color: #34d399;
        margin-top: 10px;
      }

      .sr-maca-btn.concluir:hover:not(:disabled) {
        background: #00c462;
        color: #052e16;
      }

      .sr-maca-btn.concluir.concluida {
        background: rgba(16, 185, 129, 0.12);
        border-color: rgba(52, 211, 153, 0.45);
        color: #6ee7b7;
        cursor: pointer;
      }

      .sr-maca-btn.duvida {
        background: rgba(249, 115, 22, 0.14);
        border-color: rgba(249, 115, 22, 0.45);
        color: #fb923c;
      }

      .sr-maca-btn.duvida:hover {
        background: rgba(249, 115, 22, 0.25);
        color: #ffffff;
      }

      .sr-maca-indicador {
        font-size: 0.77rem;
        color: #9ca3af;
        font-weight: 600;
      }

      .sr-maca-faq-box {
        margin-top: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 240px;
        overflow-y: auto;
        padding-right: 4px;
      }

      .sr-maca-faq-item {
        text-align: left;
        background: #111318;
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #f3f4f6;
        padding: 10px 12px;
        border-radius: 10px;
        font-size: 0.87rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .sr-maca-faq-item:hover {
        border-color: #f97316;
        background: rgba(249, 115, 22, 0.14);
        color: #ffffff;
      }

      .sr-maca-pergunta-form {
        display: flex;
        gap: 8px;
        margin-top: 10px;
      }

      .sr-maca-pergunta-input {
        flex: 1;
        min-width: 0;
        background: #111318;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 10px;
        padding: 9px 12px;
        color: #ffffff;
        font-size: 0.87rem;
        outline: none;
      }

      .sr-maca-pergunta-input:focus {
        border-color: #f97316;
      }

      .sr-maca-personagem-btn {
        pointer-events: auto;
        background: transparent;
        border: none;
        padding: 0;
        cursor: pointer;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        filter: drop-shadow(0 12px 24px rgba(0, 0, 0, 0.72));
        transition: transform 0.2s ease;
      }

      .sr-maca-personagem-btn:hover {
        transform: scale(1.03);
      }

      #seu-juca-avatar-img {
        width: 365px !important;
        max-width: 90vw !important;
        height: auto !important;
        max-height: none !important;
        display: block !important;
        object-fit: contain !important;
        pointer-events: none;
        user-select: none;
      }

      #sr-maca-widget.sr-maca-widget-minimizado #seu-juca-avatar-img {
        width: 120px !important;
      }

      .sr-maca-widget-minimizado .sr-maca-balao {
        display: none !important;
      }

      .sr-maca-pill-minimizado {
        pointer-events: auto;
        display: none;
        align-items: center;
        gap: 8px;
        background:
          linear-gradient(#161a21, #161a21) padding-box,
          linear-gradient(135deg, #dc2626 0%, #f97316 100%) border-box;
        border: 2px solid transparent;
        color: #ffffff;
        padding: 9px 15px;
        border-radius: 999px;
        font-size: 0.85rem;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6);
      }

      .sr-maca-widget-minimizado .sr-maca-pill-minimizado {
        display: inline-flex;
      }

      @keyframes srMacaPopIn {
        from { opacity: 0; transform: translateY(10px) scale(0.96); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
    `;
    document.head.appendChild(st);
  }

  function construirAvatarSeuJucaFlutuante() {
    return `
      <img
        id="seu-juca-avatar-img"
        src="seu-juca.jfif"
        alt="Seu Juca"
      />
    `;
  }

  function detectarContextoAtual() {
    const btnAbaAtiva = document.querySelector('.nav-tab-btn.active');
    const tabId = btnAbaAtiva ? btnAbaAtiva.dataset.tab : 'tab-inicio';

    if (tabId === 'tab-inicio') return 'inicio';
    if (tabId === 'tab-nutricionista') return 'pro-oculto';
    if (tabId === 'tab-evolucao') return 'evolucao';
    if (tabId === 'tab-calculadoras') return 'calculadoras';
    if (tabId === 'tab-seguranca') return 'seguranca';

    const tabDieta = document.getElementById('tab-dieta');
    if (tabDieta) {
      const botoesSub = Array.from(tabDieta.querySelectorAll('button, .step-pill, .tab-pill'));
      const ativoSub = botoesSub.find((b) =>
        (b.classList.contains('active') || b.classList.contains('ativo')) &&
        /(gasto|planejamento|orçamento|orcamento)/i.test(b.textContent || '')
      );

      if (ativoSub) {
        const txt = ativoSub.textContent || '';
        if (/planejamento/i.test(txt)) return 'dieta-planejamento';
        if (/orçamento|orcamento/i.test(txt)) return 'dieta-orcamento';
        return 'dieta-gasto';
      }

      const textoVisivel = Array.from(tabDieta.querySelectorAll('h2, h3'))
        .filter((el) => el.offsetParent !== null)
        .map((el) => el.textContent || '')
        .join(' ');

      if (/diário alimentar|refeições/i.test(textoVisivel)) return 'dieta-planejamento';
      if (/orçamento calórico/i.test(textoVisivel)) return 'dieta-orcamento';
    }

    return 'dieta-gasto';
  }

  function responderPerguntaUsuario(perguntaTexto) {
    const q = normalizarStr(perguntaTexto);
    if (!q) return;

    const encontrada = DUVIDAS_FREQUENTES.find((item) =>
      item.palavras.some((p) => q.includes(p))
    );

    if (encontrada) {
      mensagemPersonalizada = {
        titulo: encontrada.pergunta,
        texto: encontrada.resposta
      };
    } else {
      mensagemPersonalizada = {
        titulo: 'Boa pergunta! 🧡',
        texto: 'Siga nosso roteiro simples: <strong>1)</strong> Registre suas medidas em <em>Evolução</em>, <strong>2)</strong> Calcule suas metas em <em>Gasto Energético</em>, <strong>3)</strong> Monte seus pratos em <em>Planejamento Alimentar</em> e <strong>4)</strong> Ajuste seus dias livres no <em>Orçamento Calórico</em>!'
      };
    }

    modoDuvidasAberto = false;
    renderizarSrMaca();
  }

  // =========================================================
  // BALÃO DA ABA "EVOLUÇÃO" (PASSO A PASSO DAS MEDIDAS + INTERPRETAÇÃO)
  // =========================================================
  function renderizarBalaoAssistenteEvolucao(balao) {
    const etapa = estadoAssistenteEvolucao.etapa;

    if (etapa === 'intro-medidas') {
      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Avaliação Física</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Antes de calcularmos uma dieta adaptada para você...</h4>
        <p class="sr-maca-texto">Precisamos fazer algumas medidas para entender sua <strong>composição corporal</strong> e para acompanharmos sua <strong>evolução corporal</strong> ao longo das semanas!</p>

        <div class="sr-maca-resumo-itens">
          <div class="sr-maca-resumo-linha">
            <span><strong>⚖️ Peso:</strong> pese-se pela manhã, em jejum e com roupas leves.</span>
          </div>
          <div class="sr-maca-resumo-linha">
            <span><strong>📏 Fita Métrica:</strong> meça o <em>pescoço</em> (abaixo do pomo de Adão), a <em>cintura</em> (na altura do umbigo) e o <em>quadril</em> (na parte mais larga, para mulheres).</span>
          </div>
        </div>

        <button type="button" class="sr-maca-btn primario larg-total" id="sr-maca-evol-abrir-modal">
          📏 Preencher Minhas Medidas Agora ▶
        </button>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-evol-ir-calcular-dieta">Pular para Dieta ▶</button>
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;
      return;
    }

    if (etapa === 'preencher-campos') {
      const alertaHtml = estadoAssistenteEvolucao.erroValidacao
        ? `<div style="margin-top:9px; padding:8px 11px; border-radius:10px; background:rgba(220,38,38,0.18); border:1px solid #ef4444; color:#fecaca; font-size:0.83rem; line-height:1.4;">⚠️ ${estadoAssistenteEvolucao.erroValidacao}</div>`
        : '';

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo a Passo</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Preencha seus dados na ficha ao lado ✍️</h4>
        <div class="sr-maca-resumo-itens">
          <div class="sr-maca-resumo-linha">
            <span><strong>1. Data e Peso (kg):</strong> informe a data de hoje e seu peso atual.</span>
          </div>
          <div class="sr-maca-resumo-linha">
            <span><strong>2. Cálculo Automático de BF%:</strong> digite pescoço, cintura (e quadril para mulheres) que eu calculo seu % de gordura na hora!</span>
          </div>
          <div class="sr-maca-resumo-linha">
            <span><strong>3. Finalizar:</strong> clique em <em>Guardar Medição</em> para salvar no seu histórico.</span>
          </div>
        </div>
        ${alertaHtml}

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-evol-voltar-intro">◀ Voltar</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-evol-concluir-e-ir">Salvar Medição ✓</button>
        </div>
      `;
      return;
    }

    if (etapa === 'concluida') {
      const dados = estadoAssistenteEvolucao.dadosUltimaMedicao;
      let detalhesResumo = '';
      if (dados && dados.peso && dados.bf) {
        const mGorda = Number(((dados.peso * dados.bf) / 100).toFixed(1));
        const mMagra = Number((dados.peso - mGorda).toFixed(1));
        detalhesResumo = `
          <div class="sr-maca-resumo-itens">
            <div class="sr-maca-resumo-linha">
              <span>⚖️ Peso: <strong>${dados.peso} kg</strong> • BF: <strong>${dados.bf}%</strong></span>
              <span style="color:#fb923c; font-weight:700;">Magra: ${mMagra} kg | Gorda: ${mGorda} kg</span>
            </div>
          </div>
        `;
      }

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Interpretação</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Como interpretar seu gráfico e futuras marcações 📊</h4>
        <p class="sr-maca-texto">A cada 15 a 30 dias faremos um novo registro aqui. No gráfico ao lado, o mais importante não é só o peso da balança, mas ver a <strong>Massa Magra</strong> subir ou se manter enquanto o <strong>% de Gordura</strong> e a cintura diminuem.</p>
        ${detalhesResumo}
        <p class="sr-maca-texto" style="margin-top:10px;"><strong>Agora chegou a hora de montar sua dieta na prática!</strong></p>

        <button type="button" class="sr-maca-btn primario larg-total" id="sr-maca-evol-ir-calcular-dieta">
          🍽️ Montar Dieta ▶
        </button>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-evol-abrir-modal">➕ Nova medição</button>
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;
    }
  }

  // =========================================================
  // BALÃO DA ABA 1 ("1. GASTO ENERGÉTICO & DIVISÃO DE MACROS")
  // =========================================================
  function renderizarBalaoAssistenteGasto(balao) {
    const etapa = estadoAssistenteGasto.etapa;
    const els = obterElementosGastoEnergetico();

    if (etapa === 'formula') {
      const selF = els.selFormula;
      const temBfAvaliacao = Boolean(estadoAssistenteEvolucao.dadosUltimaMedicao?.bf);
      const opcoesHtml = selF
        ? Array.from(selF.options).map((opt) => {
            const ativo = opt.value === selF.value;
            const ehKatch = /katch/i.test(opt.textContent || '');
            const nomeCurto = (opt.textContent || '').split('(')[0].trim();
            const tagSub = ehKatch
              ? (temBfAvaliacao ? '★ Usa seu BF%' : 'Massa Magra')
              : 'Peso Total';
            return `
              <button type="button" class="sr-maca-opcao-card ${ativo ? 'ativo' : ''}" data-sr-maca-formula-val="${opt.value}">
                <span>📐 ${nomeCurto}</span>
                <span class="sr-maca-opcao-sub">${tagSub}</span>
              </button>
            `;
          }).join('')
        : '';

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo 1 de 5</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Escolha a Fórmula da TMB 📐</h4>
        <p class="sr-maca-texto">Como já temos seu % de gordura da avaliação, escolha a base do seu cálculo: a <strong>Mifflin-St Jeor</strong> usa seu <em>peso total</em> (ótima referência geral), enquanto a <strong>Katch-McArdle</strong> calcula direto pela sua <em>massa magra</em> — ideal se você já treina e quer maior precisão!</p>
        <div class="sr-maca-opcoes-lista">${opcoesHtml}</div>
        <div class="sr-maca-rodape">
          <span class="sr-maca-indicador">Gasto Energético</span>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-gasto-ir-dados">Próximo ▶</button>
        </div>
      `;
      return;
    }

    if (etapa === 'dados-corporais') {
      const sexoVal = els.selSexo ? els.selSexo.value : 'M';
      const opcoesSexo = els.selSexo
        ? Array.from(els.selSexo.options).map((opt) => {
            const ativo = opt.value === sexoVal;
            const icone = /masc/i.test(opt.textContent || '') ? '👨' : '👩';
            return `
              <button type="button" class="sr-maca-opcao-card ${ativo ? 'ativo' : ''}" data-sr-maca-sexo-val="${opt.value}">
                <span>${icone} ${opt.textContent.trim()}</span>
                <span class="sr-maca-opcao-sub">${ativo ? '✓' : ''}</span>
              </button>
            `;
          }).join('')
        : '';

      const idadeVal = els.inpIdade ? els.inpIdade.value : '';
      const alturaVal = els.inpAltura ? els.inpAltura.value : '';
      const pesoVal = els.inpPeso ? els.inpPeso.value : '';
      const alertaHtml = estadoAssistenteGasto.erroValidacao
        ? `<div style="margin-top:9px; padding:8px 11px; border-radius:10px; background:rgba(220,38,38,0.18); border:1px solid #ef4444; color:#fecaca; font-size:0.83rem; line-height:1.4;">⚠️ ${estadoAssistenteGasto.erroValidacao}</div>`
        : '';

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo 2 de 5</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Confira seu Sexo, Idade, Altura e Peso 📏</h4>
        <p class="sr-maca-texto">Esses dados calculam o quanto seu corpo gasta em repouso (atualiza a tabela ao lado em tempo real):</p>
        <div class="sr-maca-opcoes-grid">${opcoesSexo}</div>
        <div class="sr-maca-opcoes-grid-3">
          <div class="sr-maca-campo-bloco">
            <span class="sr-maca-campo-label">Idade (anos)</span>
            <input type="number" id="sr-maca-gasto-idade" class="sr-maca-input-box" value="${idadeVal}" min="12" max="100" />
          </div>
          <div class="sr-maca-campo-bloco">
            <span class="sr-maca-campo-label">Altura (cm)</span>
            <input type="number" id="sr-maca-gasto-altura" class="sr-maca-input-box" value="${alturaVal}" min="120" max="230" />
          </div>
          <div class="sr-maca-campo-bloco">
            <span class="sr-maca-campo-label">Peso (kg)</span>
            <input type="number" id="sr-maca-gasto-peso" class="sr-maca-input-box" value="${pesoVal}" min="30" max="250" step="0.1" />
          </div>
        </div>
        ${alertaHtml}
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-gasto-voltar-formula">◀ Fórmula</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-gasto-ir-estrategia">Próximo ▶</button>
        </div>
      `;
      return;
    }

    if (etapa === 'atividade-estrategia') {
      const selAtiv = els.selAtividade;
      const opcoesAtiv = selAtiv
        ? Array.from(selAtiv.options).map((opt) =>
            `<option value="${opt.value}" ${opt.value === selAtiv.value ? 'selected' : ''}>${opt.textContent.trim()}</option>`
          ).join('')
        : '';

      const selEst = els.selEstrategia;
      const opcoesEstHtml = selEst
        ? Array.from(selEst.options).map((opt) => {
            const ativo = opt.value === selEst.value;
            const txt = opt.textContent.trim();
            let dica = 'Ajuste';
            if (/d[eé]ficit/i.test(txt)) dica = 'Secar gordura';
            else if (/super[aá]vit/i.test(txt)) dica = 'Ganhar massa';
            else if (/manuten|recomp/i.test(txt)) dica = 'Manter peso';
            return `
              <button type="button" class="sr-maca-opcao-card ${ativo ? 'ativo' : ''}" data-sr-maca-estrategia-val="${opt.value}">
                <span>🎯 ${txt}</span>
                <span class="sr-maca-opcao-sub">${dica}</span>
              </button>
            `;
          }).join('')
        : '';

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo 3 de 5</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Sua rotina de treinos e objetivo 🎯</h4>
        <div class="sr-maca-campo-bloco">
          <span class="sr-maca-campo-label">Nível de Atividade Física</span>
          <select id="sr-maca-gasto-atividade" class="sr-maca-select-box">${opcoesAtiv}</select>
        </div>
        <div class="sr-maca-campo-bloco">
          <span class="sr-maca-campo-label">Estratégia Calórica (Seu Objetivo)</span>
          <div class="sr-maca-opcoes-lista" style="margin-top:4px; max-height:145px;">${opcoesEstHtml}</div>
        </div>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-gasto-voltar-dados">◀ Dados</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-gasto-ir-macros">Ajustar Macros ▶</button>
        </div>
      `;
      return;
    }

    if (etapa === 'macros') {
      const protVal = els.rangeProt ? Number(els.rangeProt.value).toFixed(1) : '2.0';
      const gordVal = els.rangeGord ? Number(els.rangeGord.value).toFixed(1) : '1.0';

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo 4 de 5</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Divisão de Proteínas e Gorduras 💪</h4>
        <p class="sr-maca-texto">Escolha um perfil pronto conforme sua meta ou ajuste nos botões (o restante vira <strong>Carboidrato</strong>):</p>

        <div class="sr-maca-opcoes-grid-3">
          <button type="button" class="sr-maca-opcao-card" data-sr-maca-preset-p="2.0" data-sr-maca-preset-g="0.8" style="flex-direction:column; align-items:flex-start; padding:8px 9px;">
            <span>🔥 Secar</span>
            <span class="sr-maca-opcao-sub">2.0P / 0.8G</span>
          </button>
          <button type="button" class="sr-maca-opcao-card" data-sr-maca-preset-p="1.8" data-sr-maca-preset-g="0.9" style="flex-direction:column; align-items:flex-start; padding:8px 9px;">
            <span>⚖️ Equilibrado</span>
            <span class="sr-maca-opcao-sub">1.8P / 0.9G</span>
          </button>
          <button type="button" class="sr-maca-opcao-card" data-sr-maca-preset-p="2.0" data-sr-maca-preset-g="1.0" style="flex-direction:column; align-items:flex-start; padding:8px 9px;">
            <span>💪 Massa</span>
            <span class="sr-maca-opcao-sub">2.0P / 1.0G</span>
          </button>
        </div>

        <div class="sr-maca-macro-stepper">
          <span>🥩 <strong>Proteína:</strong> <em style="color:#38bdf8;">${protVal} g/kg</em></span>
          <div class="sr-maca-stepper-controles">
            <button type="button" class="sr-maca-step-mini" data-sr-maca-delta-p="-0.1">−</button>
            <button type="button" class="sr-maca-step-mini" data-sr-maca-delta-p="0.1">+</button>
          </div>
        </div>

        <div class="sr-maca-macro-stepper">
          <span>🥑 <strong>Gordura:</strong> <em style="color:#fb923c;">${gordVal} g/kg</em></span>
          <div class="sr-maca-stepper-controles">
            <button type="button" class="sr-maca-step-mini" data-sr-maca-delta-g="-0.1">−</button>
            <button type="button" class="sr-maca-step-mini" data-sr-maca-delta-g="0.1">+</button>
          </div>
        </div>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-gasto-voltar-estrategia">◀ Objetivo</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-gasto-ir-final">Finalizar Cálculo ▶</button>
        </div>
      `;
      return;
    }

    if (etapa === 'finish-save') {
      const res = lerResumoCalculadoGasto();

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo Final</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Pronto para transformar números em alimento! 🥗</h4>
        <p class="sr-maca-texto">Clique em <strong>"Gravar Dieta no Perfil"</strong> para salvar suas metas e ir direto montar suas refeições:</p>

        <div class="sr-maca-resumo-itens">
          <div class="sr-maca-resumo-linha">
            <span>🔥 <strong>Meta Diária:</strong></span>
            <span style="color:#00c462; font-weight:800; font-size:0.95rem;">${res.meta}</span>
          </div>
          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; padding-top:4px; text-align:center;">
            <div style="background:rgba(255,255,255,0.04); border-radius:8px; padding:6px 4px;">
              <div style="font-size:0.72rem; color:#9ca3af;">🥩 Proteínas</div>
              <div style="font-size:0.95rem; font-weight:800; color:#38bdf8; margin-top:2px;">${res.prot}</div>
            </div>
            <div style="background:rgba(255,255,255,0.04); border-radius:8px; padding:6px 4px;">
              <div style="font-size:0.72rem; color:#9ca3af;">🥑 Gorduras</div>
              <div style="font-size:0.95rem; font-weight:800; color:#fb923c; margin-top:2px;">${res.gord}</div>
            </div>
            <div style="background:rgba(255,255,255,0.04); border-radius:8px; padding:6px 4px;">
              <div style="font-size:0.72rem; color:#9ca3af;">🍚 Carbos</div>
              <div style="font-size:0.95rem; font-weight:800; color:#34d399; margin-top:2px;">${res.carb}</div>
            </div>
          </div>
        </div>

        <button type="button" class="sr-maca-btn primario larg-total" id="sr-maca-gasto-gravar-e-avancar">
          💾 Gravar Dieta no Perfil ▶
        </button>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-gasto-voltar-macros">◀ Ajustar Macros</button>
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;
    }
  }

  // =========================================================
  // BALÃO DA ABA 2 ("2. PLANEJAMENTO ALIMENTAR & DIÁRIO")
  // =========================================================
  function renderizarBalaoAssistenteRefeicoes(balao) {
    if (!document.getElementById('style-nl-sr-maca-cards-inicio')) {
      const stCards = document.createElement('style');
      stCards.id = 'style-nl-sr-maca-cards-inicio';
      stCards.textContent = `
        .sr-maca-menu-quadros {
          display: flex;
          flex-direction: column;
          gap: 9px;
          margin: 10px 0 4px 0;
        }
        .sr-maca-quadro-opcao {
          width: 100%;
          text-align: left;
          background: #10141b;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 12px;
          padding: 11px 13px;
          display: flex;
          align-items: center;
          gap: 11px;
          cursor: pointer;
          transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease;
        }
        .sr-maca-quadro-opcao:hover {
          transform: translateY(-1px);
          background: #171d27;
        }
        .sr-maca-quadro-opcao.guia {
          border-color: rgba(56, 189, 248, 0.45);
        }
        .sr-maca-quadro-opcao.guia:hover {
          border-color: #38bdf8;
        }
        .sr-maca-quadro-opcao.rapido {
          border-color: rgba(251, 146, 60, 0.52);
        }
        .sr-maca-quadro-opcao.rapido:hover {
          border-color: #fb923c;
        }
        .sr-maca-quadro-icone {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.06);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.15rem;
          flex-shrink: 0;
        }
        .sr-maca-quadro-corpo {
          flex: 1;
        }
        .sr-maca-quadro-corpo strong {
          display: block;
          font-size: 0.86rem;
          font-weight: 800;
          color: #ffffff;
          margin-bottom: 2px;
        }
        .sr-maca-quadro-corpo span {
          display: block;
          font-size: 0.76rem;
          color: #cbd5e1;
          line-height: 1.38;
        }
        .sr-maca-quadro-seta {
          font-size: 0.85rem;
          font-weight: 800;
          color: #9ca3af;
        }
      `;
      document.head.appendChild(stCards);
    }

    const etapa = estadoAssistenteRefeicao.etapa;

    if (etapa === 'ask-help') {
      if (!document.getElementById('nl-juca-quadros-style')) {
        const st = document.createElement('style');
        st.id = 'nl-juca-quadros-style';
        st.textContent = `
          .nl-juca-grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin: 12px 0 6px 0;
          }
          .nl-juca-box-btn {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 16px 10px;
            border-radius: 14px;
            cursor: pointer;
            text-align: center;
            transition: transform 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
          }
          .nl-juca-box-btn:hover {
            transform: translateY(-2px);
          }
          .nl-juca-box-azul {
            background: rgba(59, 130, 246, 0.10);
            border: 1.5px solid #3b82f6;
            color: #dbeafe;
          }
          .nl-juca-box-azul:hover {
            background: rgba(59, 130, 246, 0.18);
            box-shadow: 0 8px 20px rgba(59, 130, 246, 0.22);
          }
          .nl-juca-box-laranja {
            background: rgba(249, 115, 22, 0.10);
            border: 1.5px solid #f97316;
            color: #ffedd5;
          }
          .nl-juca-box-laranja:hover {
            background: rgba(249, 115, 22, 0.18);
            box-shadow: 0 8px 20px rgba(249, 115, 22, 0.22);
          }
          .nl-juca-box-icone {
            font-size: 1.85rem;
            line-height: 1;
          }
          .nl-juca-box-titulo {
            font-size: 0.86rem;
            font-weight: 800;
            letter-spacing: 0.01em;
            color: #ffffff;
          }
        `;
        document.head.appendChild(st);
      }

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Diário Alimentar</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo" style="margin-bottom: 4px;">Como posso te ajudar hoje?</h4>

        <div class="nl-juca-grid-2">
          <button type="button" class="nl-juca-box-btn nl-juca-box-azul" id="sr-maca-card-como-usar">
            <span class="nl-juca-box-icone">📔</span>
            <span class="nl-juca-box-titulo">Como usar</span>
          </button>

          <button type="button" class="nl-juca-box-btn nl-juca-box-laranja" id="sr-maca-ref-sim">
            <span class="nl-juca-box-icone">🍽️</span>
            <span class="nl-juca-box-titulo">Criar refeição</span>
          </button>
        </div>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;

      balao.querySelector('#sr-maca-card-como-usar')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'tutorial-diario-1';
        renderizarSrMaca();
      });

      balao.querySelector('#sr-maca-ref-sim')?.addEventListener('click', () => {
        setTimeout(() => {
          if (estadoAssistenteRefeicao.etapa === 'ask-help') {
            estadoAssistenteRefeicao.qtdRefeicoes = lerQuantidadeRefeicoesAtualNoDiario();
            estadoAssistenteRefeicao.etapa = 'select-count';
            renderizarSrMaca();
          }
        }, 0);
      });
      return;
    }

    if (etapa === 'tutorial-diario-1') {
      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">📔 Como usar o Diário (1/3)</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">1. Suas metas divididas por refeição 🎯</h4>
        <p class="sr-maca-texto">Cada linha da tabela é uma refeição do seu dia. O sistema pega suas metas diárias de <strong>Proteína, Gordura e Carboidrato</strong> e divide tudo automaticamente entre as refeições escolhidas no topo.</p>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-tutorial-voltar-menu">◀ Opções</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-tutorial-p2">Próximo (2/3) ▶</button>
        </div>
      `;
      balao.querySelector('#sr-maca-tutorial-voltar-menu')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'ask-help';
        renderizarSrMaca();
      });
      balao.querySelector('#sr-maca-tutorial-p2')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'tutorial-diario-2';
        renderizarSrMaca();
      });
      return;
    }

    if (etapa === 'tutorial-diario-2') {
      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">📔 Como usar o Diário (2/3)</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">2. Ajuste fino entre refeições ⚖️</h4>
        <p class="sr-maca-texto">Quer comer mais carboidrato no almoço e menos à noite? Use as <strong>setas ao lado das gramas</strong> em qualquer coluna — a diferença é redistribuída sozinha nas outras refeições. Para zerar os ajustes, clique em <strong>"Distribuir Igualmente"</strong>.</p>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-tutorial-voltar-p1">◀ Anterior</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-tutorial-p3">Próximo (3/3) ▶</button>
        </div>
      `;
      balao.querySelector('#sr-maca-tutorial-voltar-p1')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'tutorial-diario-1';
        renderizarSrMaca();
      });
      balao.querySelector('#sr-maca-tutorial-p3')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'tutorial-diario-3';
        renderizarSrMaca();
      });
      return;
    }

    if (etapa === 'tutorial-diario-3') {
      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">📔 Como usar o Diário (3/3)</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">3. Montando alimentos e concluindo ✅</h4>
        <p class="sr-maca-texto">Você pode pedir para eu montar a refeição com os pesos exatos ou clicar em <strong>"Alimentos (0)"</strong> na linha para buscar manualmente. Ao finalizar cada refeição, marque como <strong>Concluída</strong> para travar os macros dela!</p>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-tutorial-voltar-p2">◀ Anterior</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-ref-sim">🍽️ Criar refeição</button>
        </div>
      `;
      balao.querySelector('#sr-maca-tutorial-voltar-p2')?.addEventListener('click', () => {
        estadoAssistenteRefeicao.etapa = 'tutorial-diario-2';
        renderizarSrMaca();
      });
      balao.querySelector('#sr-maca-ref-sim')?.addEventListener('click', () => {
        setTimeout(() => {
          if (estadoAssistenteRefeicao.etapa === 'tutorial-diario-3') {
            estadoAssistenteRefeicao.qtdRefeicoes = lerQuantidadeRefeicoesAtualNoDiario();
            estadoAssistenteRefeicao.etapa = 'select-count';
            renderizarSrMaca();
          }
        }, 0);
      });
      return;
    }

    if (etapa === 'select-count') {
      const atualQtd = lerQuantidadeRefeicoesAtualNoDiario();
      const opcoesQtd = [1, 2, 3, 4, 5, 6].map((n) => `
        <button type="button" class="sr-maca-opcao-card ${n === atualQtd ? 'ativo' : ''}" data-sr-maca-qtd-ref="${n}">
          <span>🍽️ ${n} ${n === 1 ? 'Refeição' : 'Refeições'}</span>
          <span class="sr-maca-opcao-sub">${n === atualQtd ? 'Atual' : 'Selecionar'}</span>
        </button>
      `).join('');

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Passo 1 de 3</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Quantas refeições você consegue fazer no dia?</h4>
        <p class="sr-maca-texto">Selecione abaixo para ajustar automaticamente a quantidade de refeições no seu Diário Alimentar:</p>
        <div class="sr-maca-opcoes-grid">${opcoesQtd}</div>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-ref-voltar-inicio">◀ Voltar</button>
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;
      return;
    }

    if (etapa === 'select-meal') {
      const listaRefeicoes = obterListaRefeicoesConfig(estadoAssistenteRefeicao.qtdRefeicoes);
      const botoesRefeicoes = listaRefeicoes.map((ref) => {
        const metas = lerMetasDaRefeicaoNoDiario(ref.index);
        const jaConcluida = window.__nlMotorDietaInteligente
          ? window.__nlMotorDietaInteligente.isRefeicaoConcluida(ref.index)
          : false;
        return `
          <button type="button" class="sr-maca-opcao-card ${jaConcluida ? 'ativo' : ''}" data-sr-maca-escolher-ref="${ref.index}" data-sr-maca-ref-nome="${ref.titulo}" data-sr-maca-ref-slot="${ref.slot}">
            <span><strong>Refeição ${ref.index + 1}</strong> • ${ref.titulo} ${jaConcluida ? '<small style="color:#34d399; font-weight:700;">(🔒 Concluída)</small>' : ''}</span>
            <span class="sr-maca-opcao-sub">${Math.round(metas.kcal)} kcal</span>
          </button>
        `;
      }).join('');

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Escolha a Refeição</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Certo! Agora, em qual refeição estamos?</h4>
        <p class="sr-maca-texto">Escolha qual das <strong>${estadoAssistenteRefeicao.qtdRefeicoes} refeições</strong> do dia você quer montar agora:</p>
        <div class="sr-maca-opcoes-lista">${botoesRefeicoes}</div>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-ref-voltar-qtd">◀ Alterar nº de refeições</button>
          <button type="button" class="sr-maca-btn" id="sr-maca-ir-orcamento-semanal">Orçamento Semanal 📅</button>
        </div>
      `;
      return;
    }

    if (etapa === 'choose-foods') {
      const placeholderExemplo =
        estadoAssistenteRefeicao.mealSlot === 'cafe_manha'
          ? 'Ex: ovo, pão francês, banana, leite'
          : (estadoAssistenteRefeicao.mealSlot === 'almoco' || estadoAssistenteRefeicao.mealSlot === 'jantar'
            ? 'Ex: frango, arroz, feijão, azeite'
            : 'Ex: iogurte, aveia, banana, pasta de amendoim');

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Refeição ${estadoAssistenteRefeicao.mealIndex + 1} • Passo 3 de 3</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Quer me dizer os alimentos que você possui ou prefere que eu monte uma refeição pra você?</h4>
        <p class="sr-maca-texto">Escreva seus alimentos separados por <strong>,</strong></p>

        <form class="sr-maca-pergunta-form" id="sr-maca-form-alimentos-usuario">
          <input type="text" id="sr-maca-input-alimentos" class="sr-maca-pergunta-input" placeholder="${placeholderExemplo}" />
          <button type="submit" class="sr-maca-btn primario">Calcular ⚡</button>
        </form>

        <div class="sr-maca-divisor-ou">ou gere automaticamente</div>

        <button type="button" class="sr-maca-btn primario larg-total" id="sr-maca-btn-sugestao-equilibrada">
          ✨ Sugestão Equilibrada (para esta refeição)
        </button>

        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-ref-voltar-lista">◀ Trocar refeição</button>
          <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
        </div>
      `;
      return;
    }

    if (etapa === 'meal-done' && estadoAssistenteRefeicao.ultimoResultado) {
      const res = estadoAssistenteRefeicao.ultimoResultado;
      const jaConcluida = window.__nlMotorDietaInteligente
        ? window.__nlMotorDietaInteligente.isRefeicaoConcluida(estadoAssistenteRefeicao.mealIndex)
        : false;
      const todasConcluidas = window.__nlMotorDietaInteligente
        ? window.__nlMotorDietaInteligente.todasRefeicoesConcluidas()
        : false;

      if (jaConcluida) {
        estadoAssistenteRefeicao.erroValidacao = '';
      }

      const alertaHtml = estadoAssistenteRefeicao.erroValidacao
        ? `<div style="margin-top:9px; padding:8px 11px; border-radius:10px; background:rgba(220,38,38,0.18); border:1px solid #ef4444; color:#fecaca; font-size:0.83rem; line-height:1.4;">⚠️ ${estadoAssistenteRefeicao.erroValidacao}</div>`
        : '';

      const listaItensHtml = res.itens.map((it) => `
        <div class="sr-maca-resumo-linha">
          <span><strong>${it.gramas}g</strong> ${it.nome}<small style="color:#9ca3af;">${it.medidaCaseira ? ' (' + it.medidaCaseira + ')' : ''}</small></span>
          <span style="color:#fb923c; font-weight:700; white-space:nowrap;">${it.kcal} kcal</span>
        </div>
      `).join('');

      const temProxima = estadoAssistenteRefeicao.mealIndex + 1 < estadoAssistenteRefeicao.qtdRefeicoes;
      const mostrarCompletarDia = jaConcluida && todasConcluidas;

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">${jaConcluida ? '🔒' : '🧡'} Refeição ${estadoAssistenteRefeicao.mealIndex + 1} • ${jaConcluida ? 'Concluída e Travada!' : 'Aplicada no Diário!'}</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">${estadoAssistenteRefeicao.mealNome} ${jaConcluida ? 'concluído! 🔒' : 'calculado! ✅'}</h4>
        <p class="sr-maca-texto">${mostrarCompletarDia
          ? 'Todas as refeições do dia foram concluídas! Clique em <strong>Completar Dia</strong> para ir ao Orçamento Semanal e redistribuir a diferença na semana.'
          : (jaConcluida
            ? 'Veja sua refeição clicando em <strong>Alimentos</strong> no seu diário!'
            : 'Clique em <strong>concluir refeição</strong>')}</p>
        <div class="sr-maca-resumo-itens">${listaItensHtml}</div>

        <button type="button" class="sr-maca-btn concluir larg-total ${jaConcluida ? 'concluida' : ''}" id="sr-maca-btn-concluir-refeicao">
          ${jaConcluida ? '🔓 Refeição Concluída (clique para reabrir)' : '✓ Concluir Refeição (travar e redistribuir)'}
        </button>
        ${alertaHtml}

        <div class="sr-maca-rodape">
          <div class="sr-maca-nav-grupo">
            <button type="button" class="sr-maca-btn" id="sr-maca-ref-outra-sugestao">↻ Outra opção</button>
            <button type="button" class="sr-maca-btn" id="sr-maca-ref-voltar-lista">◀ Refeições</button>
          </div>
          ${mostrarCompletarDia
            ? `<button type="button" class="sr-maca-btn primario" id="sr-maca-btn-completar-dia">✓ Completar Dia</button>`
            : (temProxima
              ? `<button type="button" class="sr-maca-btn primario" id="sr-maca-ref-proxima" ${!jaConcluida ? 'style="opacity:0.72;"' : ''}>Próxima refeição ▶</button>`
              : `<button type="button" class="sr-maca-btn primario" id="sr-maca-ir-orcamento-semanal" ${!jaConcluida ? 'style="opacity:0.72;"' : ''}>Orçamento Semanal ▶</button>`)}
        </div>
      `;
    }
  }

  function renderizarSrMaca() {
    const widget = document.getElementById('sr-maca-widget');
    if (!widget) return;

    const novoContexto = detectarContextoAtual();
    if (novoContexto === 'pro-oculto' || novoContexto === 'inicio') {
      widget.classList.add('hidden');
      return;
    }

    widget.classList.remove('hidden');
    widget.classList.toggle('sr-maca-widget-minimizado', minimizado);

    if (novoContexto !== contextoAtual) {
      contextoAtual = novoContexto;
      indicePassoAtual = 0;
      modoDuvidasAberto = false;
      mensagemPersonalizada = null;
      if (novoContexto === 'evolucao') {
        estadoAssistenteEvolucao.etapa = 'intro-medidas';
      } else if (novoContexto === 'dieta-gasto') {
        estadoAssistenteGasto.etapa = 'formula';
      } else if (novoContexto === 'dieta-planejamento') {
        estadoAssistenteRefeicao.etapa = 'ask-help';
        estadoAssistenteRefeicao.qtdRefeicoes = lerQuantidadeRefeicoesAtualNoDiario();
      }
    }

    const balao = document.getElementById('sr-maca-balao');
    if (!balao) return;

    if (modoDuvidasAberto) {
      const listaFaqHtml = DUVIDAS_FREQUENTES.map((d, idx) =>
        `<button type="button" class="sr-maca-faq-item" data-sr-maca-faq="${idx}">💡 ${d.pergunta}</button>`
      ).join('');

      balao.innerHTML = `
        <div class="sr-maca-balao-topo">
          <span class="sr-maca-badge-nome">🧡 Seu Juca • Tira-Dúvidas</span>
          <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
        </div>
        <h4 class="sr-maca-titulo">Qual é a sua dúvida sobre dieta?</h4>
        <p class="sr-maca-texto">Escolha uma pergunta abaixo ou digite o que você quer entender:</p>
        <div class="sr-maca-faq-box">${listaFaqHtml}</div>
        <form class="sr-maca-pergunta-form" id="sr-maca-form-pergunta">
          <input type="text" id="sr-maca-input-duvida" class="sr-maca-pergunta-input" placeholder="Ex: Como encaixar uma refeição livre?" />
          <button type="submit" class="sr-maca-btn primario">Perguntar</button>
        </form>
        <div class="sr-maca-rodape">
          <button type="button" class="sr-maca-btn" id="sr-maca-voltar-guia">◀ Voltar</button>
          <span class="sr-maca-indicador">Modo didático</span>
        </div>
      `;
      return;
    }

    // Aba "Evolução" (Avaliação Física)
    if (contextoAtual === 'evolucao' && !mensagemPersonalizada) {
      renderizarBalaoAssistenteEvolucao(balao);
      return;
    }

    // Aba 1: "1. Gasto Energético"
    if (contextoAtual === 'dieta-gasto' && !mensagemPersonalizada) {
      renderizarBalaoAssistenteGasto(balao);
      return;
    }

    // Aba 2: "2. Planejamento Alimentar"
    if (contextoAtual === 'dieta-planejamento' && !mensagemPersonalizada) {
      renderizarBalaoAssistenteRefeicoes(balao);
      return;
    }

    // Roteiros Didáticos (ex: 3. Orçamento Calórico, Calculadoras, Segurança)
    const listaPassos = ROTEIROS_DIDATICOS[contextoAtual] || ROTEIROS_DIDATICOS['dieta-orcamento'];
    if (indicePassoAtual >= listaPassos.length) indicePassoAtual = 0;
    const passo = listaPassos[indicePassoAtual];

    const tituloExibir = mensagemPersonalizada ? mensagemPersonalizada.titulo : passo.titulo;
    const textoExibir = mensagemPersonalizada ? mensagemPersonalizada.texto : passo.texto;
    const ehUltimo = indicePassoAtual >= listaPassos.length - 1;

    balao.innerHTML = `
      <div class="sr-maca-balao-topo">
        <span class="sr-maca-badge-nome">🧡 Seu Juca • Guia Prático</span>
        <button type="button" class="sr-maca-btn-min" id="sr-maca-btn-minimizar" title="Minimizar assistente">—</button>
      </div>
      <h4 class="sr-maca-titulo">${tituloExibir}</h4>
      <p class="sr-maca-texto">${textoExibir}</p>
      <div class="sr-maca-rodape">
        <div class="sr-maca-nav-grupo">
          <button type="button" class="sr-maca-btn" id="sr-maca-prev" ${!mensagemPersonalizada && indicePassoAtual === 0 ? 'disabled' : ''}>◀</button>
          <button type="button" class="sr-maca-btn primario" id="sr-maca-next">
            ${mensagemPersonalizada ? 'Continuar' : (ehUltimo ? 'Rever passos ↻' : 'Como usar ▶')}
          </button>
        </div>
        <button type="button" class="sr-maca-btn duvida" id="sr-maca-abrir-duvidas">❓ Tirar dúvida</button>
      </div>
    `;
  }

  function gerarSugestaoEquilibradaParaRefeicaoAtual() {
    if (!window.__nlMotorDietaInteligente) return;
    const alimentosCalculados = window.__nlMotorDietaInteligente.gerarRefeicaoIsolada(
      estadoAssistenteRefeicao.mealIndex,
      estadoAssistenteRefeicao.mealSlot,
      estadoAssistenteRefeicao.mealNome,
      estadoAssistenteRefeicao.rotacaoSugestao
    );
    estadoAssistenteRefeicao.rotacaoSugestao++;

    if (alimentosCalculados) {
      estadoAssistenteRefeicao.ultimoResultado = resumirAlimentosGerados(alimentosCalculados);
      estadoAssistenteRefeicao.etapa = 'meal-done';
      renderizarSrMaca();
    }
  }

  function finalizarRegistroAvaliacaoNaAba() {
    if (contextoAtual !== 'evolucao') return;
    minimizado = false;
    localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
    modoDuvidasAberto = false;
    mensagemPersonalizada = null;
    estadoAssistenteEvolucao.etapa = 'concluida';
    renderizarSrMaca();
  }

  function montarWidgetSrMaca() {
    injetarEstilosSrMaca();
    construirAbaInicio();

    if (document.getElementById('sr-maca-widget')) return;

    const widget = document.createElement('div');
    widget.id = 'sr-maca-widget';
    widget.innerHTML = `
      <div id="sr-maca-balao" class="sr-maca-balao"></div>
      <button type="button" id="sr-maca-pill-expandir" class="sr-maca-pill-minimizado">
        🧡 Falar com o Seu Juca
      </button>
      <button type="button" id="sr-maca-avatar-btn" class="sr-maca-personagem-btn" title="Clique para falar com o Seu Juca">
        ${construirAvatarSeuJucaFlutuante()}
      </button>
    `;

    document.body.appendChild(widget);

    aplicarTransparenciaERecorte(
      document.getElementById('seu-juca-avatar-img'),
      ['seu-juca.jfif', 'seu-juca.png', 'seu-juca.jpg', 'img/seu-juca.png', 'img/seu-juca.jpg'],
      980
    );

    renderizarSrMaca();

    widget.addEventListener('click', (e) => {
      if (e.target.closest('#sr-maca-btn-minimizar')) {
        minimizado = true;
        localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'true');
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-pill-expandir') || e.target.closest('#sr-maca-avatar-btn')) {
        if (minimizado) {
          minimizado = false;
          localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
          renderizarSrMaca();
        } else if (!e.target.closest('#sr-maca-balao')) {
          if (contextoAtual === 'evolucao') {
            estadoAssistenteEvolucao.etapa = 'intro-medidas';
            mensagemPersonalizada = null;
            modoDuvidasAberto = false;
          } else if (contextoAtual === 'dieta-gasto') {
            estadoAssistenteGasto.etapa = 'formula';
            mensagemPersonalizada = null;
            modoDuvidasAberto = false;
          } else if (contextoAtual === 'dieta-planejamento') {
            estadoAssistenteRefeicao.etapa = 'ask-help';
            mensagemPersonalizada = null;
            modoDuvidasAberto = false;
          } else {
            const lista = ROTEIROS_DIDATICOS[contextoAtual] || ROTEIROS_DIDATICOS['dieta-orcamento'];
            mensagemPersonalizada = null;
            indicePassoAtual = (indicePassoAtual + 1) % lista.length;
          }
          renderizarSrMaca();
        }
        return;
      }

      // --- Eventos da Aba "Evolução" (Avaliação Física) ---
      if (e.target.closest('#sr-maca-evol-abrir-modal')) {
        const btnModal = document.getElementById('btn-abrir-modal-aval');
        if (btnModal) btnModal.click();
        abrirModalAvaliacaoFisica();
        estadoAssistenteEvolucao.etapa = 'preencher-campos';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-evol-voltar-intro')) {
        estadoAssistenteEvolucao.etapa = 'intro-medidas';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-evol-concluir-e-ir')) {
        if (!validarFormularioAvaliacaoFisica()) return;

        estadoAssistenteEvolucao.dadosUltimaMedicao = capturarDadosModalAvaliacao();
        const { btnGuardar } = obterElementosModalAvaliacao();
        if (btnGuardar) {
          btnGuardar.click();
        }
        setTimeout(() => {
          fecharModalAvaliacaoFisica();
          finalizarRegistroAvaliacaoNaAba();
        }, 120);
        return;
      }

      if (e.target.closest('#sr-maca-evol-ir-calcular-dieta')) {
        redirecionarParaCalculoDieta();
        return;
      }

      // --- Eventos da Aba 1 ("Gasto Energético & Divisão de Macros") ---
      if (e.target.closest('#sr-maca-gasto-voltar-formula')) {
        estadoAssistenteGasto.etapa = 'formula';
        renderizarSrMaca();
        return;
      }

      const btnFormula = e.target.closest('[data-sr-maca-formula-val]');
      if (btnFormula) {
        const els = obterElementosGastoEnergetico();
        atualizarCampoNativo(els.selFormula, btnFormula.dataset.srMacaFormulaVal);
        estadoAssistenteGasto.etapa = 'dados-corporais';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-gasto-ir-dados') || e.target.closest('#sr-maca-gasto-voltar-dados')) {
        estadoAssistenteGasto.etapa = 'dados-corporais';
        renderizarSrMaca();
        return;
      }

      const btnSexo = e.target.closest('[data-sr-maca-sexo-val]');
      if (btnSexo) {
        const els = obterElementosGastoEnergetico();
        atualizarCampoNativo(els.selSexo, btnSexo.dataset.srMacaSexoVal);
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-gasto-ir-estrategia')) {
        if (!validarFormularioGastoEnergetico()) return;
        estadoAssistenteGasto.etapa = 'atividade-estrategia';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-gasto-voltar-estrategia')) {
        estadoAssistenteGasto.etapa = 'atividade-estrategia';
        renderizarSrMaca();
        return;
      }

      const btnEstrategia = e.target.closest('[data-sr-maca-estrategia-val]');
      if (btnEstrategia) {
        const els = obterElementosGastoEnergetico();
        atualizarCampoNativo(els.selEstrategia, btnEstrategia.dataset.srMacaEstrategiaVal);
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-gasto-ir-macros') || e.target.closest('#sr-maca-gasto-voltar-macros')) {
        estadoAssistenteGasto.etapa = 'macros';
        renderizarSrMaca();
        return;
      }

      const btnPresetMacro = e.target.closest('[data-sr-maca-preset-p]');
      if (btnPresetMacro) {
        const els = obterElementosGastoEnergetico();
        atualizarCampoNativo(els.rangeProt, btnPresetMacro.dataset.srMacaPresetP);
        atualizarCampoNativo(els.rangeGord, btnPresetMacro.dataset.srMacaPresetG);
        renderizarSrMaca();
        return;
      }

      const btnDeltaP = e.target.closest('[data-sr-maca-delta-p]');
      if (btnDeltaP) {
        const els = obterElementosGastoEnergetico();
        if (els.rangeProt) {
          const min = parseFloat(els.rangeProt.min) || 1.0;
          const max = parseFloat(els.rangeProt.max) || 3.2;
          const novo = Math.max(min, Math.min(max, Number((parseFloat(els.rangeProt.value) + parseFloat(btnDeltaP.dataset.srMacaDeltaP)).toFixed(1))));
          atualizarCampoNativo(els.rangeProt, novo);
          renderizarSrMaca();
        }
        return;
      }

      const btnDeltaG = e.target.closest('[data-sr-maca-delta-g]');
      if (btnDeltaG) {
        const els = obterElementosGastoEnergetico();
        if (els.rangeGord) {
          const min = parseFloat(els.rangeGord.min) || 0.4;
          const max = parseFloat(els.rangeGord.max) || 2.0;
          const novo = Math.max(min, Math.min(max, Number((parseFloat(els.rangeGord.value) + parseFloat(btnDeltaG.dataset.srMacaDeltaG)).toFixed(1))));
          atualizarCampoNativo(els.rangeGord, novo);
          renderizarSrMaca();
        }
        return;
      }

      if (e.target.closest('#sr-maca-gasto-ir-final')) {
        estadoAssistenteGasto.etapa = 'finish-save';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-gasto-gravar-e-avancar')) {
        if (!validarFormularioGastoEnergetico()) return;
        const els = obterElementosGastoEnergetico();
        if (els.btnGravar) {
          els.btnGravar.click();
        }
        setTimeout(redirecionarParaPlanejamentoAlimentar, 120);
        return;
      }

      // --- Eventos da Aba 2 ("Planejamento Alimentar") ---
      if (e.target.closest('#sr-maca-ref-sim')) {
        estadoAssistenteRefeicao.qtdRefeicoes = lerQuantidadeRefeicoesAtualNoDiario();
        estadoAssistenteRefeicao.etapa = existeRefeicaoIniciadaNoDiario() ? 'select-meal' : 'select-count';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-ref-voltar-inicio')) {
        estadoAssistenteRefeicao.etapa = 'ask-help';
        renderizarSrMaca();
        return;
      }

      const btnQtdRef = e.target.closest('[data-sr-maca-qtd-ref]');
      if (btnQtdRef) {
        const qtd = parseInt(btnQtdRef.dataset.srMacaQtdRef, 10) || 4;
        estadoAssistenteRefeicao.qtdRefeicoes = qtd;
        definirQuantidadeRefeicoesNoDiario(qtd);
        estadoAssistenteRefeicao.etapa = 'select-meal';
        setTimeout(renderizarSrMaca, 40);
        return;
      }

      if (e.target.closest('#sr-maca-ref-voltar-qtd')) {
        estadoAssistenteRefeicao.etapa = 'select-count';
        renderizarSrMaca();
        return;
      }

      const btnEscolherRef = e.target.closest('[data-sr-maca-escolher-ref]');
      if (btnEscolherRef) {
        estadoAssistenteRefeicao.mealIndex = parseInt(btnEscolherRef.dataset.srMacaEscolherRef, 10) || 0;
        estadoAssistenteRefeicao.mealNome = btnEscolherRef.dataset.srMacaRefNome || 'Café da Manhã';
        estadoAssistenteRefeicao.mealSlot = btnEscolherRef.dataset.srMacaRefSlot || 'cafe_manha';
        estadoAssistenteRefeicao.etapa = 'choose-foods';
        renderizarSrMaca();
        setTimeout(() => document.getElementById('sr-maca-input-alimentos')?.focus(), 40);
        return;
      }

      if (e.target.closest('#sr-maca-ref-voltar-lista')) {
        estadoAssistenteRefeicao.erroValidacao = '';
        estadoAssistenteRefeicao.etapa = 'select-meal';
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-btn-concluir-refeicao')) {
        if (window.__nlMotorDietaInteligente) {
          estadoAssistenteRefeicao.erroValidacao = '';
          window.__nlMotorDietaInteligente.concluirRefeicaoIsolada(estadoAssistenteRefeicao.mealIndex);
          renderizarSrMaca();
        }
        return;
      }

      if (e.target.closest('#sr-maca-btn-completar-dia')) {
        if (window.__nlMotorDietaInteligente) {
          estadoAssistenteRefeicao.erroValidacao = '';
          window.__nlMotorDietaInteligente.completarDiaNoOrcamentoSemanal(function () {
            contextoAtual = 'dieta-orcamento';
            indicePassoAtual = 0;
            modoDuvidasAberto = false;
            mensagemPersonalizada = null;
            renderizarSrMaca();
          });
        }
        return;
      }

      if (e.target.closest('#sr-maca-ir-orcamento-semanal')) {
        if (estadoAssistenteRefeicao.etapa === 'meal-done') {
          const jaConcluida = window.__nlMotorDietaInteligente
            ? window.__nlMotorDietaInteligente.isRefeicaoConcluida(estadoAssistenteRefeicao.mealIndex)
            : true;

          if (!jaConcluida) {
            estadoAssistenteRefeicao.erroValidacao =
              'Trave esta refeição clicando em <strong>"✓ Concluir Refeição (travar e redistribuir)"</strong> acima antes de avançar!';
            renderizarSrMaca();
            const btnTravar = document.getElementById('sr-maca-btn-concluir-refeicao');
            if (btnTravar) {
              btnTravar.style.boxShadow = '0 0 0 2px #ef4444, 0 0 16px rgba(239, 68, 68, 0.55)';
              setTimeout(() => btnTravar.style.removeProperty('box-shadow'), 2200);
            }
            return;
          }
        }

        estadoAssistenteRefeicao.erroValidacao = '';
        const tabDieta = document.getElementById('tab-dieta');
        if (tabDieta) {
          const btnOrc = Array.from(tabDieta.querySelectorAll('button, .step-pill, .tab-pill, [data-step]')).find((b) =>
            /orçamento\s+calórico/i.test(b.textContent || '')
          );
          if (btnOrc) btnOrc.click();
        }
        setTimeout(() => {
          contextoAtual = 'dieta-orcamento';
          indicePassoAtual = 0;
          modoDuvidasAberto = false;
          mensagemPersonalizada = null;
          renderizarSrMaca();
        }, 80);
        return;
      }

      if (e.target.closest('#sr-maca-btn-sugestao-equilibrada') || e.target.closest('#sr-maca-ref-outra-sugestao')) {
        estadoAssistenteRefeicao.erroValidacao = '';
        gerarSugestaoEquilibradaParaRefeicaoAtual();
        return;
      }

      if (e.target.closest('#sr-maca-ref-proxima')) {
        const jaConcluida = window.__nlMotorDietaInteligente
          ? window.__nlMotorDietaInteligente.isRefeicaoConcluida(estadoAssistenteRefeicao.mealIndex)
          : true;

        if (!jaConcluida) {
          estadoAssistenteRefeicao.erroValidacao =
            'Trave esta refeição clicando em <strong>"✓ Concluir Refeição (travar e redistribuir)"</strong> acima antes de ir para a próxima refeição!';
          renderizarSrMaca();
          const btnTravar = document.getElementById('sr-maca-btn-concluir-refeicao');
          if (btnTravar) {
            btnTravar.style.boxShadow = '0 0 0 2px #ef4444, 0 0 16px rgba(239, 68, 68, 0.55)';
            setTimeout(() => btnTravar.style.removeProperty('box-shadow'), 2200);
          }
          return;
        }

        estadoAssistenteRefeicao.erroValidacao = '';
        estadoAssistenteRefeicao.etapa = 'select-meal';
        renderizarSrMaca();
        return;
      }

      // --- Eventos Gerais ---
      if (e.target.closest('#sr-maca-prev')) {
        if (mensagemPersonalizada) {
          mensagemPersonalizada = null;
        } else if (indicePassoAtual > 0) {
          indicePassoAtual--;
        }
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-next')) {
        const lista = ROTEIROS_DIDATICOS[contextoAtual] || ROTEIROS_DIDATICOS['dieta-orcamento'];
        if (mensagemPersonalizada) {
          mensagemPersonalizada = null;
        } else {
          indicePassoAtual = (indicePassoAtual + 1) % lista.length;
        }
        renderizarSrMaca();
        return;
      }

      if (e.target.closest('#sr-maca-abrir-duvidas')) {
        modoDuvidasAberto = true;
        renderizarSrMaca();
        setTimeout(() => document.getElementById('sr-maca-input-duvida')?.focus(), 40);
        return;
      }

      if (e.target.closest('#sr-maca-voltar-guia')) {
        modoDuvidasAberto = false;
        mensagemPersonalizada = null;
        renderizarSrMaca();
        return;
      }

      const faqBtn = e.target.closest('[data-sr-maca-faq]');
      if (faqBtn) {
        const idx = parseInt(faqBtn.dataset.srMacaFaq, 10);
        const item = DUVIDAS_FREQUENTES[idx];
        if (item) {
          mensagemPersonalizada = { titulo: item.pergunta, texto: item.resposta };
          modoDuvidasAberto = false;
          renderizarSrMaca();
        }
      }
    });

    widget.addEventListener('input', (e) => {
      if (e.target.id === 'sr-maca-gasto-idade') {
        atualizarCampoNativo(obterElementosGastoEnergetico().inpIdade, e.target.value);
      } else if (e.target.id === 'sr-maca-gasto-altura') {
        atualizarCampoNativo(obterElementosGastoEnergetico().inpAltura, e.target.value);
      } else if (e.target.id === 'sr-maca-gasto-peso') {
        atualizarCampoNativo(obterElementosGastoEnergetico().inpPeso, e.target.value);
      }
    });

    widget.addEventListener('change', (e) => {
      if (e.target.id === 'sr-maca-gasto-atividade') {
        atualizarCampoNativo(obterElementosGastoEnergetico().selAtividade, e.target.value);
      }
    });

    widget.addEventListener('submit', (e) => {
      if (e.target && e.target.id === 'sr-maca-form-pergunta') {
        e.preventDefault();
        const inp = document.getElementById('sr-maca-input-duvida');
        if (inp && inp.value.trim()) {
          responderPerguntaUsuario(inp.value);
        }
        return;
      }

      if (e.target && e.target.id === 'sr-maca-form-alimentos-usuario') {
        e.preventDefault();
        const inpAlim = document.getElementById('sr-maca-input-alimentos');
        const texto = (inpAlim?.value || '').trim();
        if (!texto) {
          inpAlim?.focus();
          return;
        }

        if (!window.__nlMotorDietaInteligente) return;
        const alimentosCalculados = window.__nlMotorDietaInteligente.calcularRefeicaoComAlimentosUsuario(
          estadoAssistenteRefeicao.mealIndex,
          estadoAssistenteRefeicao.mealSlot,
          estadoAssistenteRefeicao.mealNome,
          texto
        );

        if (alimentosCalculados) {
          estadoAssistenteRefeicao.ultimoResultado = resumirAlimentosGerados(alimentosCalculados);
          estadoAssistenteRefeicao.etapa = 'meal-done';
          renderizarSrMaca();
        }
      }
    });
    var aguardandoAuthParaConsulta = false;

  function fecharModalJucaAuthGate() {
    var el = document.getElementById('nl-juca-auth-gate');
    if (el) el.remove();
  }

  function abrirModalJucaAuthGate(estado) {
    fecharModalJucaAuthGate();

    var overlay = document.createElement('div');
    overlay.id = 'nl-juca-auth-gate';
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'background:rgba(7,10,15,0.82)',
      'backdrop-filter:blur(5px)',
      'z-index:10060',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px'
    ].join(';');

    var ehVerificacaoEmail = estado && estado.logado && !estado.verificado;
    var titulo = ehVerificacaoEmail
      ? 'Confirme seu e-mail para continuar'
      : 'Entre na sua conta para iniciar a consulta';

    var mensagem = ehVerificacaoEmail
      ? 'Olá! Eu sou o <strong>Seu Juca</strong>. Enviamos um link de confirmação para <strong>' + (estado.email || 'seu e-mail') + '</strong>. Confirme seu cadastro na caixa de entrada (ou spam) para liberarmos sua <strong>Triagem, Avaliação Física, Cálculo da TMB, Diário Alimentar e Orçamento Calórico</strong>.'
      : 'Olá! Eu sou o <strong>Seu Juca</strong>. Antes de começarmos sua <strong>Triagem → Avaliação Física → Cálculo da TMB → Diário Alimentar → Orçamento Calórico</strong>, faça login ou crie sua conta e confirme seu e-mail para que todo o seu progresso fique salvo.';

    var botoesHtml = ehVerificacaoEmail
      ? '<button type="button" id="btn-juca-ja-confirmei" style="width:100%; padding:11px 16px; border-radius:10px; border:none; background:linear-gradient(135deg,#00c462,#059669); color:#04130b; font-weight:800; font-size:0.9rem; cursor:pointer;">✅ Já confirmei meu e-mail, continuar</button>' +
        '<button type="button" id="btn-juca-reenviar-email" style="width:100%; padding:10px 14px; border-radius:10px; border:1px solid rgba(255,122,26,0.45); background:rgba(255,122,26,0.12); color:#fdba74; font-weight:700; font-size:0.84rem; cursor:pointer;">📩 Reenviar link de confirmação</button>'
      : '<button type="button" id="btn-juca-abrir-login" style="width:100%; padding:12px 16px; border-radius:10px; border:none; background:linear-gradient(135deg,#ff7a1a,#ea580c); color:#fff; font-weight:800; font-size:0.92rem; cursor:pointer;">🔐 Fazer Login ou Criar Conta</button>';

    overlay.innerHTML =
      '<div style="width:100%; max-width:460px; background:#131720; border:1px solid rgba(255,122,26,0.42); border-radius:16px; padding:22px; box-shadow:0 24px 60px rgba(0,0,0,0.75); color:#f3f4f6; position:relative;">' +
        '<button type="button" id="btn-juca-gate-fechar" title="Fechar" style="position:absolute; top:12px; right:12px; width:30px; height:30px; border-radius:8px; border:1px solid rgba(255,255,255,0.12); background:rgba(255,255,255,0.05); color:#9ca3af; font-size:1rem; cursor:pointer;">✕</button>' +
        '<div style="display:flex; align-items:center; gap:12px; margin-bottom:14px;">' +
          '<img src="seu-juca-corpo.png" alt="Seu Juca" style="width:58px; height:58px; object-fit:contain; border-radius:12px; background:rgba(255,122,26,0.12); border:1px solid rgba(255,122,26,0.35); padding:4px;">' +
          '<div>' +
            '<span style="display:inline-block; font-size:0.68rem; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; color:#fb923c; background:rgba(255,122,26,0.14); border:1px solid rgba(255,122,26,0.35); padding:2px 8px; border-radius:999px; margin-bottom:4px;">🧡 Seu Juca • Etapa Obrigatória</span>' +
            '<h3 style="margin:0; font-size:1.08rem; line-height:1.25; color:#fff;">' + titulo + '</h3>' +
          '</div>' +
        '</div>' +
        '<p style="margin:0 0 14px 0; font-size:0.87rem; line-height:1.55; color:#d1d5db;">' + mensagem + '</p>' +
        '<div id="nl-juca-gate-feedback" style="display:none; margin-bottom:12px; padding:9px 12px; border-radius:9px; font-size:0.8rem; background:rgba(59,130,246,0.14); border:1px solid rgba(59,130,246,0.35); color:#bfdbfe;"></div>' +
        '<div style="display:flex; flex-direction:column; gap:8px;">' + botoesHtml + '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    overlay.addEventListener('click', async function (ev) {
      if (ev.target === overlay || ev.target.closest('#btn-juca-gate-fechar')) {
        aguardandoAuthParaConsulta = false;
        fecharModalJucaAuthGate();
        return;
      }

      if (ev.target.closest('#btn-juca-abrir-login')) {
        aguardandoAuthParaConsulta = true;
        fecharModalJucaAuthGate();
        if (window.__nlAuthConsulta && typeof window.__nlAuthConsulta.abrirModalAuth === 'function') {
          window.__nlAuthConsulta.abrirModalAuth();
        }
        return;
      }

      var fb = document.getElementById('nl-juca-gate-feedback');

      if (ev.target.closest('#btn-juca-ja-confirmei')) {
        var btnConf = ev.target.closest('#btn-juca-ja-confirmei');
        btnConf.disabled = true;
        btnConf.textContent = 'Verificando confirmação...';
        try {
          var res = await window.__nlAuthConsulta.recarregarEVerificar();
          if (res.logado && res.verificado) {
            aguardandoAuthParaConsulta = false;
            fecharModalJucaAuthGate();
            iniciarConsultaNaEvolucao();
            return;
          }
          if (fb) {
            fb.style.display = 'block';
            fb.style.background = 'rgba(245,158,11,0.15)';
            fb.style.borderColor = 'rgba(245,158,11,0.4)';
            fb.style.color = '#fde68a';
            fb.textContent = 'Ainda não identificamos a confirmação do e-mail. Abra o link enviado para sua caixa de entrada e clique novamente.';
          }
        } catch (_) {
          if (fb) {
            fb.style.display = 'block';
            fb.textContent = 'Não foi possível verificar agora. Tente novamente em instantes.';
          }
        } finally {
          btnConf.disabled = false;
          btnConf.textContent = '✅ Já confirmei meu e-mail, continuar';
        }
        return;
      }

      if (ev.target.closest('#btn-juca-reenviar-email')) {
        var btnReenv = ev.target.closest('#btn-juca-reenviar-email');
        btnReenv.disabled = true;
        try {
          await window.__nlAuthConsulta.reenviarEmail();
          if (fb) {
            fb.style.display = 'block';
            fb.style.background = 'rgba(16,185,129,0.15)';
            fb.style.borderColor = 'rgba(16,185,129,0.4)';
            fb.style.color = '#a7f3d0';
            fb.textContent = 'Novo e-mail de confirmação enviado! Verifique sua caixa de entrada e spam.';
          }
        } catch (err) {
          if (fb) {
            fb.style.display = 'block';
            fb.style.background = 'rgba(239,68,68,0.15)';
            fb.style.borderColor = 'rgba(239,68,68,0.4)';
            fb.style.color = '#fecaca';
            fb.textContent = 'Aguarde alguns segundos antes de solicitar outro envio.';
          }
        } finally {
          setTimeout(function () {
            if (btnReenv) btnReenv.disabled = false;
          }, 15000);
        }
      }
    });
  }

  function verificarAcessoEIniciarConsulta() {
    var ponte = window.__nlAuthConsulta;
    var user = ponte && typeof ponte.obterUsuario === 'function' ? ponte.obterUsuario() : null;

    if (!user) {
      aguardandoAuthParaConsulta = true;
      abrirModalJucaAuthGate({ logado: false, verificado: false, email: '' });
      return;
    }

    if (!user.emailVerified) {
      aguardandoAuthParaConsulta = true;
      abrirModalJucaAuthGate({ logado: true, verificado: false, email: user.email || '' });
      return;
    }

    aguardandoAuthParaConsulta = false;
    fecharModalJucaAuthGate();
    iniciarConsultaNaEvolucao();
  }

  window.addEventListener('nlAuthConsultaMudou', function (ev) {
    if (!aguardandoAuthParaConsulta) return;
    var det = ev.detail || {};
    if (!det.logado) return;

    if (det.verificado) {
      aguardandoAuthParaConsulta = false;
      fecharModalJucaAuthGate();
      iniciarConsultaNaEvolucao();
    } else {
      abrirModalJucaAuthGate(det);
    }
  });

    // Navegação da aba Início, Sidebar e eventos do fluxo
    document.addEventListener('click', (e) => {
      if (e.target.closest('#sr-maca-widget')) return;

      // Botão "Iniciar Consulta" na aba Início (exige login + e-mail confirmado com o Seu Juca)
      if (e.target.closest('#btn-nl-iniciar-consulta')) {
        verificarAcessoEIniciarConsulta();
        return;
      }

      // Cards explicativos clicáveis na aba Início
      const cardAtalho = e.target.closest('[data-atalho-tab]');
      if (cardAtalho) {
        const destinoTab = cardAtalho.dataset.atalhoTab;
        const destinoStep = cardAtalho.dataset.atalhoStep;
        ativarAbaNavegacao(destinoTab);
        if (destinoTab === 'tab-dieta' && destinoStep === 'planejamento') {
          setTimeout(redirecionarParaPlanejamentoAlimentar, 60);
        } else if (destinoTab === 'tab-dieta' && destinoStep === 'gasto') {
          setTimeout(redirecionarParaCalculoDieta, 60);
        }
        return;
      }

      // Cliques no menu lateral esquerdo (.nav-tab-btn)
      const navBtn = e.target.closest('.nav-tab-btn');
      if (navBtn && navBtn.dataset.tab) {
        ativarAbaNavegacao(navBtn.dataset.tab);
        return;
      }

      // Botão "Registrar Avaliação Física" na aba Evolução
      if (e.target.closest('#btn-abrir-modal-aval')) {
        abrirModalAvaliacaoFisica();
        contextoAtual = 'evolucao';
        estadoAssistenteEvolucao.etapa = 'preencher-campos';
        renderizarSrMaca();
        return;
      }

      // Salvar medição dentro do modal da aba Evolução
      const btnClicado = e.target.closest('button');
      if (contextoAtual === 'evolucao' && btnClicado) {
        const txtBtn = btnClicado.textContent || '';
        const dentroModalOuFormAval = btnClicado.closest('[id*="aval"], [class*="modal"], form');
        if (dentroModalOuFormAval && /guardar|salvar|regist(r)?ar|gravar|confirmar/i.test(txtBtn) && !/nova\s+avalia/i.test(txtBtn)) {
          if (!validarFormularioAvaliacaoFisica()) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          estadoAssistenteEvolucao.dadosUltimaMedicao = capturarDadosModalAvaliacao();
          setTimeout(() => {
            fecharModalAvaliacaoFisica();
            finalizarRegistroAvaliacaoNaAba();
          }, 140);
          return;
        }
      }

      // Botão "Gravar Dieta no Perfil"
      if (btnClicado && /gravar\s+dieta\s+no\s+perfil/i.test(btnClicado.textContent || '')) {
        if (!validarFormularioGastoEnergetico()) return;
        minimizado = false;
        localStorage.setItem(KEY_SEU_JUCA_MINIMIZADO, 'false');
        setTimeout(redirecionarParaPlanejamentoAlimentar, 120);
        return;
      }

      setTimeout(renderizarSrMaca, 60);
    });

    document.addEventListener('submit', (e) => {
      if (e.target.closest('#sr-maca-widget')) return;
      if (contextoAtual === 'evolucao') {
        estadoAssistenteEvolucao.dadosUltimaMedicao = capturarDadosModalAvaliacao();
        setTimeout(() => {
          fecharModalAvaliacaoFisica();
          finalizarRegistroAvaliacaoNaAba();
        }, 140);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montarWidgetSrMaca);
  } else {
    montarWidgetSrMaca();
  }
  // Impede o salvamento nativo se Idade, Altura ou Peso estiverem vazios
    document.addEventListener('click', (e) => {
      const btnGravarNativo = e.target.closest('button');
      if (btnGravarNativo && /gravar\s+dieta\s+no\s+perfil/i.test(btnGravarNativo.textContent || '')) {
        if (!validarFormularioGastoEnergetico()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    }, true);
})();
// =========================================================
// CALCULADORA AUTOMÁTICA DE BF% NA JANELA DE AVALIAÇÃO FÍSICA
// =========================================================
(function iniciarCalculadoraBfModalAvaliacao() {
  function injetarEstilosCalcBfModal() {
    if (document.getElementById('style-nl-calc-bf-modal')) return;
    const st = document.createElement('style');
    st.id = 'style-nl-calc-bf-modal';
    st.textContent = `
      .nl-modal-bf-box {
        margin: 12px 0 14px 0;
        padding: 13px 14px;
        border-radius: 12px;
        background: #11151c;
        border: 1px solid rgba(0, 196, 98, 0.38);
        box-shadow: inset 0 0 14px rgba(0, 196, 98, 0.05);
      }

      .nl-modal-bf-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }

      .nl-modal-bf-titulo {
        font-size: 0.8rem;
        font-weight: 800;
        color: #34d399;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .nl-modal-bf-sexo-toggle {
        display: inline-flex;
        background: #181d26;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 8px;
        padding: 2px;
        gap: 2px;
      }

      .nl-modal-bf-sexo-btn {
        background: transparent;
        border: none;
        color: #9ca3af;
        font-size: 0.72rem;
        font-weight: 700;
        padding: 4px 9px;
        border-radius: 6px;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .nl-modal-bf-sexo-btn.ativo {
        background: #00c462;
        color: #052e16;
      }

      .nl-modal-bf-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
      }

      .nl-modal-bf-grid.com-quadril {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .nl-modal-bf-campo {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .nl-modal-bf-campo.hidden {
        display: none !important;
      }

      .nl-modal-bf-campo label {
        font-size: 0.74rem !important;
        font-weight: 600 !important;
        color: #9ca3af !important;
        margin: 0 !important;
      }

      .nl-modal-bf-campo input {
        width: 100%;
        box-sizing: border-box;
        background: #181d26 !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        border-radius: 8px !important;
        padding: 8px 10px !important;
        color: #ffffff !important;
        font-size: 0.86rem !important;
        outline: none !important;
      }

      .nl-modal-bf-campo input:focus {
        border-color: #00c462 !important;
      }

      .nl-modal-bf-status {
        margin-top: 9px;
        padding: 7px 10px;
        border-radius: 8px;
        background: rgba(0, 196, 98, 0.09);
        border: 1px dashed rgba(0, 196, 98, 0.35);
        font-size: 0.77rem;
        color: #d1d5db;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .nl-modal-bf-status strong {
        color: #34d399;
        font-weight: 800;
      }
    `;
    document.head.appendChild(st);
  }

  function obterSexoEAlturaDoPerfil() {
    let sexo = 'M';
    let altura = 175;

    const tabDieta = document.getElementById('tab-dieta');
    if (tabDieta) {
      const selSexo = Array.from(tabDieta.querySelectorAll('select')).find((s) =>
        Array.from(s.options).some((o) => /masculino|feminino/i.test(o.textContent || ''))
      );
      if (selSexo) {
        const txtOpt = selSexo.options[selSexo.selectedIndex]?.textContent || selSexo.value || '';
        sexo = /fem|^f$/i.test(txtOpt.trim()) || /^f$/i.test(selSexo.value) ? 'F' : 'M';
      }

      const inpAltura = Array.from(tabDieta.querySelectorAll('input[type="number"]')).find((inp) => {
        const grp = inp.closest('div');
        return grp && /altura/i.test(grp.textContent || '');
      });
      if (inpAltura && parseFloat(inpAltura.value) > 100) {
        altura = parseFloat(inpAltura.value);
      }
    }

    return { sexo, altura };
  }

  function localizarModalAvaliacao() {
    const btnGuardar = Array.from(document.querySelectorAll('button')).find((b) =>
      /guardar\s+medi[cç][aã]o/i.test(b.textContent || '')
    );
    if (!btnGuardar) return null;

    const modalCard =
      btnGuardar.closest('.modal-card, .modal-content, .painel-card, form') ||
      btnGuardar.parentElement;
    if (!modalCard) return null;

    const inputs = Array.from(modalCard.querySelectorAll('input'));
    const inpPeso = inputs.find((i) => {
      const p = i.closest('div');
      return p && /peso\s+corporal/i.test(p.textContent || '');
    });
    const inpBf = inputs.find((i) => {
      const p = i.closest('div');
      return p && /percentual\s+de\s+gordura|bf\s*\(%\)/i.test(p.textContent || '');
    });

    if (!inpBf) return null;
    return { modalCard, inpPeso, inpBf, btnGuardar };
  }

  function injetarCalculadoraNoModal() {
    const encontrado = localizarModalAvaliacao();
    if (!encontrado) return;

    const { modalCard, inpPeso, inpBf } = encontrado;
    if (modalCard.querySelector('#nl-modal-bf-box')) return;

    injetarEstilosCalcBfModal();

    // Garante rolagem suave caso a tela tenha altura menor
    modalCard.style.maxHeight = '92vh';
    modalCard.style.overflowY = 'auto';

    const perfil = obterSexoEAlturaDoPerfil();
    let sexoSelecionado = perfil.sexo;

    const box = document.createElement('div');
    box.id = 'nl-modal-bf-box';
    box.className = 'nl-modal-bf-box';
    box.innerHTML = `
      <div class="nl-modal-bf-header">
        <span class="nl-modal-bf-titulo">📏 Calcular BF% por Medidas</span>
        <div class="nl-modal-bf-sexo-toggle">
          <button type="button" class="nl-modal-bf-sexo-btn ${sexoSelecionado === 'M' ? 'ativo' : ''}" data-nl-bf-sexo="M">Masculino</button>
          <button type="button" class="nl-modal-bf-sexo-btn ${sexoSelecionado === 'F' ? 'ativo' : ''}" data-nl-bf-sexo="F">Feminino</button>
        </div>
      </div>

      <div id="nl-modal-bf-grid" class="nl-modal-bf-grid ${sexoSelecionado === 'F' ? 'com-quadril' : ''}">
        <div class="nl-modal-bf-campo">
          <label for="nl-bf-altura">Altura (cm)</label>
          <input type="number" id="nl-bf-altura" step="0.5" min="120" max="230" value="${perfil.altura}" placeholder="Ex: 175" />
        </div>
        <div class="nl-modal-bf-campo">
          <label for="nl-bf-pescoco">Pescoço (cm)</label>
          <input type="number" id="nl-bf-pescoco" step="0.1" min="20" max="70" placeholder="Ex: 38.0" />
        </div>
        <div class="nl-modal-bf-campo">
          <label for="nl-bf-cintura">Cintura (cm)</label>
          <input type="number" id="nl-bf-cintura" step="0.1" min="40" max="200" placeholder="Ex: 82.0" />
        </div>
        <div id="nl-bf-campo-quadril" class="nl-modal-bf-campo ${sexoSelecionado === 'F' ? '' : 'hidden'}">
          <label for="nl-bf-quadril">Quadril (cm) • Mulheres</label>
          <input type="number" id="nl-bf-quadril" step="0.1" min="50" max="200" placeholder="Ex: 98.0" />
        </div>
      </div>

      <div id="nl-modal-bf-status" class="nl-modal-bf-status">
        <span>Preencha pescoço e cintura${sexoSelecionado === 'F' ? ' e quadril' : ''} para calcular o BF% automaticamente.</span>
      </div>
    `;

    const grupoBf = inpBf.closest('.form-group, .campo-grupo, div') || inpBf;
    grupoBf.parentNode.insertBefore(box, grupoBf.nextSibling);

    const inpAltura = box.querySelector('#nl-bf-altura');
    const inpPescoco = box.querySelector('#nl-bf-pescoco');
    const inpCintura = box.querySelector('#nl-bf-cintura');
    const inpQuadril = box.querySelector('#nl-bf-quadril');
    const campoQuadril = box.querySelector('#nl-bf-campo-quadril');
    const statusEl = box.querySelector('#nl-modal-bf-status');

    function recalcularBfAutomatico() {
      const altura = parseFloat(String(inpAltura.value || '').replace(',', '.'));
      const pescoco = parseFloat(String(inpPescoco.value || '').replace(',', '.'));
      const cintura = parseFloat(String(inpCintura.value || '').replace(',', '.'));
      const quadril = parseFloat(String(inpQuadril.value || '').replace(',', '.'));
      const peso = inpPeso ? parseFloat(String(inpPeso.value || '').replace(',', '.')) : NaN;

      if (sexoSelecionado === 'M') {
        if (!altura || !pescoco || !cintura) {
          statusEl.innerHTML = '<span>Preencha <strong>Altura, Pescoço e Cintura</strong> para calcular o BF% automaticamente.</span>';
          return;
        }
        const diff = cintura - pescoco;
        if (diff <= 0 || altura <= 0) {
          statusEl.innerHTML = '<span style="color:#fbbf24;">A medida da cintura deve ser maior que a do pescoço.</span>';
          return;
        }
        const densidade = 1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(altura);
        const bfBruto = 495 / densidade - 450;
        const bfFinal = Math.max(2, Math.min(65, Number(bfBruto.toFixed(1))));

        inpBf.value = bfFinal.toFixed(1);
        inpBf.dispatchEvent(new Event('input', { bubbles: true }));
        inpBf.dispatchEvent(new Event('change', { bubbles: true }));

        let extraPeso = '';
        if (!isNaN(peso) && peso > 0) {
          const massaGorda = Number(((peso * bfFinal) / 100).toFixed(1));
          const massaMagra = Number((peso - massaGorda).toFixed(1));
          extraPeso = `<span>Magra: <strong>${massaMagra} kg</strong> • Gorda: <strong>${massaGorda} kg</strong></span>`;
        }
        statusEl.innerHTML = `<span>BF% Calculado: <strong>${bfFinal.toFixed(1)}%</strong></span>${extraPeso}`;
      } else {
        if (!altura || !pescoco || !cintura || !quadril) {
          statusEl.innerHTML = '<span>Preencha <strong>Altura, Pescoço, Cintura e Quadril</strong> para calcular o BF% automaticamente.</span>';
          return;
        }
        const soma = cintura + quadril - pescoco;
        if (soma <= 0 || altura <= 0) {
          statusEl.innerHTML = '<span style="color:#fbbf24;">Verifique as medidas informadas (cintura + quadril deve superar o pescoço).</span>';
          return;
        }
        const densidade = 1.29579 - 0.35004 * Math.log10(soma) + 0.22100 * Math.log10(altura);
        const bfBruto = 495 / densidade - 450;
        const bfFinal = Math.max(5, Math.min(65, Number(bfBruto.toFixed(1))));

        inpBf.value = bfFinal.toFixed(1);
        inpBf.dispatchEvent(new Event('input', { bubbles: true }));
        inpBf.dispatchEvent(new Event('change', { bubbles: true }));

        let extraPeso = '';
        if (!isNaN(peso) && peso > 0) {
          const massaGorda = Number(((peso * bfFinal) / 100).toFixed(1));
          const massaMagra = Number((peso - massaGorda).toFixed(1));
          extraPeso = `<span>Magra: <strong>${massaMagra} kg</strong> • Gorda: <strong>${massaGorda} kg</strong></span>`;
        }
        statusEl.innerHTML = `<span>BF% Calculado: <strong>${bfFinal.toFixed(1)}%</strong></span>${extraPeso}`;
      }
    }

    box.addEventListener('click', (e) => {
      const btnSexo = e.target.closest('[data-nl-bf-sexo]');
      if (!btnSexo) return;
      sexoSelecionado = btnSexo.dataset.nlBfSexo;
      box.querySelectorAll('[data-nl-bf-sexo]').forEach((b) =>
        b.classList.toggle('ativo', b.dataset.nlBfSexo === sexoSelecionado)
      );
      campoQuadril.classList.toggle('hidden', sexoSelecionado !== 'F');
      recalcularBfAutomatico();
    });

    [inpAltura, inpPescoco, inpCintura, inpQuadril].forEach((el) => {
      el.addEventListener('input', recalcularBfAutomatico);
    });
    if (inpPeso) {
      inpPeso.addEventListener('input', recalcularBfAutomatico);
    }
  }

  // Sincroniza sexo/altura atualizados sempre que o modal for aberto
  document.addEventListener('click', (e) => {
    if (e.target.closest('#btn-abrir-modal-aval') || e.target.closest('#sr-maca-evol-abrir-modal')) {
      setTimeout(() => {
        injetarCalculadoraNoModal();
        const perfil = obterSexoEAlturaDoPerfil();
        const box = document.getElementById('nl-modal-bf-box');
        if (box) {
          const inpAlt = box.querySelector('#nl-bf-altura');
          if (inpAlt && perfil.altura) inpAlt.value = perfil.altura;
          const btnSexo = box.querySelector(`[data-nl-bf-sexo="${perfil.sexo}"]`);
          if (btnSexo && !btnSexo.classList.contains('ativo')) btnSexo.click();
        }
      }, 40);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injetarCalculadoraNoModal);
  } else {
    injetarCalculadoraNoModal();
  }
})();
// =========================================================
// DESTAQUE VERDE ESMERALDA NO CABEÇALHO DO DIÁRIO ALIMENTAR
// =========================================================
(() => {
  function estilizarCabecalhoDiarioEsmeralda() {
    const raizDiario = document.getElementById('card-diario-refeicoes') || document.getElementById('tab-dieta');
    if (!raizDiario) return;

    const itemNavDieta = Array.from(document.querySelectorAll('aside button, aside a, nav button, nav a, .nav-item')).find(
      (el) => /minha\s+dieta/i.test(el.textContent || '')
    );
    const corSidebar = itemNavDieta ? getComputedStyle(itemNavDieta).backgroundColor : '';
    const verdeEsmeralda =
      corSidebar && corSidebar !== 'rgba(0, 0, 0, 0)' && corSidebar !== 'transparent'
        ? corSidebar
        : '#00c462';

    if (!document.getElementById('nl-estilo-cabecalho-diario')) {
      const style = document.createElement('style');
      style.id = 'nl-estilo-cabecalho-diario';
      style.textContent = `
        .nl-cabecalho-diario-esmeralda {
          background: var(--nl-verde-esmeralda, #00c462) !important;
          color: #ffffff !important;
          border-radius: 8px !important;
          box-shadow: 0 4px 12px rgba(0, 196, 98, 0.22);
        }
        .nl-cabecalho-diario-esmeralda th,
        .nl-cabecalho-diario-esmeralda td,
        .nl-cabecalho-diario-esmeralda > div,
        .nl-cabecalho-diario-esmeralda > span {
          background: transparent !important;
          color: #ffffff !important;
          font-weight: 700 !important;
          letter-spacing: 0.03em;
        }
        .nl-cabecalho-diario-esmeralda th:first-child {
          border-top-left-radius: 8px;
          border-bottom-left-radius: 8px;
        }
        .nl-cabecalho-diario-esmeralda th:last-child {
          border-top-right-radius: 8px;
          border-bottom-right-radius: 8px;
        }
      `;
      document.head.appendChild(style);
    }

    let linhaCabecalho = raizDiario.querySelector('thead tr');
    if (!linhaCabecalho) {
      linhaCabecalho = Array.from(raizDiario.querySelectorAll('tr, div')).find((el) => {
        if (el.children.length < 5 || el.children.length > 7) return false;
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        return (
          /refei[çc][ãa]o/i.test(txt) &&
          /prote[ií]nas/i.test(txt) &&
          /carboidratos/i.test(txt) &&
          txt.length < 130
        );
      });
    }

    if (linhaCabecalho && !linhaCabecalho.classList.contains('nl-cabecalho-diario-esmeralda')) {
      linhaCabecalho.style.setProperty('--nl-verde-esmeralda', verdeEsmeralda);
      linhaCabecalho.classList.add('nl-cabecalho-diario-esmeralda');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', estilizarCabecalhoDiarioEsmeralda);
  } else {
    estilizarCabecalhoDiarioEsmeralda();
  }

  const observerDiario = new MutationObserver(() => estilizarCabecalhoDiarioEsmeralda());
  observerDiario.observe(document.documentElement, { childList: true, subtree: true });
})();

// =========================================================================
// CALCULADORA: CUSTO DIÁRIO & MENSAL DA DIETA (CONVERSÃO INVERSA CRU/COZIDO)
// =========================================================================
(function iniciarCalculadoraCustoDietaMensal() {
  if (window.__nlCalcCustoDietaInstalada) return;
  window.__nlCalcCustoDietaInstalada = true;

  const STORAGE_KEY_PRECOS = 'nl_calc_custo_precos_mercado_v1';

  // Base de fatores culinários (IC = Índice de Cocção, FC = Fator de Correção) e preços médios (R$)
  const BASE_ALIMENTOS_MERCADO = [
    // Açougue, Aves, Peixes & Ovos
    { id: 'frango_peito', termos: ['peito de frango', 'frango desfiado', 'frango grelhado', 'file de frango', 'frango'], setor: 'Açougue & Ovos', ic: 0.72, fc: 1.00, precoUnit: 22.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Perde ~28% na cocção' },
    { id: 'frango_coxa', termos: ['coxa', 'sobrecoxa'], setor: 'Açougue & Ovos', ic: 0.75, fc: 1.15, precoUnit: 16.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + aparas' },
    { id: 'carne_bovina', termos: ['patinho', 'carne moida', 'alcatra', 'coxao mole', 'file mignon', 'contrafile', 'bife', 'carne bovina', 'carne'], setor: 'Açougue & Ovos', ic: 0.70, fc: 1.00, precoUnit: 39.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Perde ~30% na cocção' },
    { id: 'carne_suina', termos: ['lombo', 'bisteca', 'pernil', 'suina', 'porco'], setor: 'Açougue & Ovos', ic: 0.72, fc: 1.00, precoUnit: 24.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Perde ~28% na cocção' },
    { id: 'peixe', termos: ['tilapia', 'peixe', 'merluza', 'salmao', 'pescada'], setor: 'Açougue & Ovos', ic: 0.78, fc: 1.00, precoUnit: 42.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Perde ~22% na cocção' },
    { id: 'atum_sardinha', termos: ['atum', 'sardinha'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 8.90, qtdUnidG: 120, labelUnid: 'lata 120g', obs: 'Peso drenado' },
    { id: 'ovo', termos: ['ovo', 'ovos', 'clara de ovo'], setor: 'Açougue & Ovos', ic: 1.00, fc: 1.00, precoUnit: 13.00, qtdUnidG: 600, labelUnid: 'dúzia (12 un)', obs: '1 ovo ≈ 50g comestível' },

    // Cereais, Grãos, Massas & Farinhas
    { id: 'arroz', termos: ['arroz'], setor: 'Mercearia & Grãos', ic: 2.50, fc: 1.00, precoUnit: 6.50, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Rende 2,5x cozido' },
    { id: 'feijao', termos: ['feijao'], setor: 'Mercearia & Grãos', ic: 2.60, fc: 1.00, precoUnit: 8.50, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Rende 2,6x cozido' },
    { id: 'lentilha_grao', termos: ['lentilha', 'grao de bico', 'ervilha'], setor: 'Mercearia & Grãos', ic: 2.40, fc: 1.00, precoUnit: 14.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Rende 2,4x cozido' },
    { id: 'macarrao', termos: ['macarrao', 'espaguete', 'penne', 'massa'], setor: 'Mercearia & Grãos', ic: 2.25, fc: 1.00, precoUnit: 6.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Rende 2,25x cozido' },
    { id: 'cuscuz', termos: ['cuscuz', 'flocao'], setor: 'Mercearia & Grãos', ic: 2.00, fc: 1.00, precoUnit: 5.50, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Rende 2,0x hidratado' },
    { id: 'tapioca', termos: ['tapioca', 'goma de tapioca'], setor: 'Mercearia & Grãos', ic: 0.90, fc: 1.00, precoUnit: 9.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Perde ~10% na chapa' },
    { id: 'aveia_granola', termos: ['aveia', 'granola'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 14.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Consumo direto' },

    // Tubérculos & Raízes
    { id: 'batata_inglesa', termos: ['batata inglesa', 'batata cozida', 'pure de batata', 'batata'], setor: 'Hortifrúti', ic: 0.95, fc: 1.15, precoUnit: 6.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + 15% casca' },
    { id: 'batata_doce', termos: ['batata doce'], setor: 'Hortifrúti', ic: 0.95, fc: 1.12, precoUnit: 5.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + 12% casca' },
    { id: 'mandioca', termos: ['mandioca', 'aipim', 'macaxeira'], setor: 'Hortifrúti', ic: 1.05, fc: 1.25, precoUnit: 6.50, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + 25% casca' },
    { id: 'inhame_mandioquinha', termos: ['inhame', 'mandioquinha', 'cara'], setor: 'Hortifrúti', ic: 0.95, fc: 1.18, precoUnit: 9.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + 18% casca' },

    // Pães & Padaria
    { id: 'pao_frances', termos: ['pao frances', 'pao de sal'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 16.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Pronto para consumo' },
    { id: 'pao_forma', termos: ['pao integral', 'pao de forma', 'pao'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 9.50, qtdUnidG: 500, labelUnid: 'pct 500g', obs: 'Pronto para consumo' },
    { id: 'torrada_biscoito', termos: ['torrada', 'biscoito de arroz', 'biscoito'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 6.50, qtdUnidG: 150, labelUnid: 'pct 150g', obs: 'Pronto para consumo' },

    // Laticínios & Queijos
    { id: 'leite', termos: ['leite'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 5.50, qtdUnidG: 1000, labelUnid: 'Litro', obs: '1 ml ≈ 1g' },
    { id: 'iogurte', termos: ['iogurte'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 3.80, qtdUnidG: 170, labelUnid: 'pote 170g', obs: 'Consumo direto' },
    { id: 'queijo_minas', termos: ['queijo minas', 'minas frescal', 'ricota', 'cottage'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 36.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Consumo direto' },
    { id: 'queijo_mussarela', termos: ['mussarela', 'queijo prato', 'queijo'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 44.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Consumo direto' },
    { id: 'requeijao', termos: ['requeijao', 'cream cheese'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 7.90, qtdUnidG: 200, labelUnid: 'copo 200g', obs: 'Consumo direto' },

    // Frutas
    { id: 'banana', termos: ['banana'], setor: 'Hortifrúti', ic: 1.00, fc: 1.45, precoUnit: 6.90, qtdUnidG: 1000, labelUnid: 'kg', obs: '+45% peso de casca' },
    { id: 'mamao', termos: ['mamao'], setor: 'Hortifrúti', ic: 1.00, fc: 1.42, precoUnit: 6.50, qtdUnidG: 1000, labelUnid: 'kg', obs: '+42% casca/sementes' },
    { id: 'maca_pera', termos: ['maca', 'pera'], setor: 'Hortifrúti', ic: 1.00, fc: 1.15, precoUnit: 11.90, qtdUnidG: 1000, labelUnid: 'kg', obs: '+15% miolo/casca' },
    { id: 'laranja_mexerica', termos: ['laranja', 'mexerica', 'tangerina'], setor: 'Hortifrúti', ic: 1.00, fc: 1.45, precoUnit: 5.90, qtdUnidG: 1000, labelUnid: 'kg', obs: '+45% casca/bagaço' },
    { id: 'abacate', termos: ['abacate'], setor: 'Hortifrúti', ic: 1.00, fc: 1.50, precoUnit: 9.90, qtdUnidG: 1000, labelUnid: 'kg', obs: '+50% casca/caroço' },
    { id: 'melancia_melao_abacaxi', termos: ['melancia', 'melao', 'abacaxi'], setor: 'Hortifrúti', ic: 1.00, fc: 1.75, precoUnit: 5.50, qtdUnidG: 1000, labelUnid: 'kg', obs: '+75% casca' },
    { id: 'morango_uva', termos: ['morango', 'uva'], setor: 'Hortifrúti', ic: 1.00, fc: 1.06, precoUnit: 24.00, qtdUnidG: 1000, labelUnid: 'kg', obs: '+6% cabinhos' },

    // Gorduras, Oleaginosas & Hortaliças
    { id: 'azeite', termos: ['azeite'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 42.90, qtdUnidG: 500, labelUnid: 'vd 500ml', obs: 'Consumo direto' },
    { id: 'pasta_amendoim', termos: ['pasta de amendoim', 'amendoim'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 26.00, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Consumo direto' },
    { id: 'castanhas', termos: ['castanha', 'nozes', 'amendoa'], setor: 'Mercearia & Grãos', ic: 1.00, fc: 1.00, precoUnit: 79.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Consumo direto' },
    { id: 'manteiga', termos: ['manteiga', 'margarina'], setor: 'Padaria & Laticínios', ic: 1.00, fc: 1.00, precoUnit: 11.50, qtdUnidG: 200, labelUnid: 'pote 200g', obs: 'Consumo direto' },
    { id: 'brocolis_couveflor', termos: ['brocolis', 'couve flor', 'couve-flor'], setor: 'Hortifrúti', ic: 0.92, fc: 1.45, precoUnit: 14.90, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + talos' },
    { id: 'folhas_salada', termos: ['alface', 'rucula', 'agriao', 'espinafre', 'couve', 'salada'], setor: 'Hortifrúti', ic: 1.00, fc: 1.25, precoUnit: 14.00, qtdUnidG: 1000, labelUnid: 'kg', obs: '+25% limpeza' },
    { id: 'legumes_gerais', termos: ['tomate', 'cenoura', 'pepino', 'abobrinha', 'chuchu', 'beterraba', 'legumes'], setor: 'Hortifrúti', ic: 0.95, fc: 1.12, precoUnit: 8.50, qtdUnidG: 1000, labelUnid: 'kg', obs: 'Cocção + aparas' },

    // Suplementos
    { id: 'whey', termos: ['whey'], setor: 'Suplementos', ic: 1.00, fc: 1.00, precoUnit: 125.00, qtdUnidG: 900, labelUnid: 'pote 900g', obs: 'Consumo direto' },
    { id: 'creatina', termos: ['creatina'], setor: 'Suplementos', ic: 1.00, fc: 1.00, precoUnit: 69.90, qtdUnidG: 300, labelUnid: 'pote 300g', obs: 'Consumo direto' },
    { id: 'albumina', termos: ['albumina'], setor: 'Suplementos', ic: 1.00, fc: 1.00, precoUnit: 79.90, qtdUnidG: 1000, labelUnid: 'pct 1kg', obs: 'Consumo direto' }
  ];

  function normalizarStr(txt) {
    return String(txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function carregarPrecosSalvos() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_PRECOS) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function salvarPrecoEditado(chaveItem, valor) {
    try {
      const atual = carregarPrecosSalvos();
      atual[chaveItem] = valor;
      localStorage.setItem(STORAGE_KEY_PRECOS, JSON.stringify(atual));
    } catch (_) {}
  }

  function formatarBRL(val) {
    return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function formatarPesoCompra(gramas, itemRef) {
    if (itemRef && itemRef.id === 'ovo') {
      const ovos = Math.ceil(gramas / 50);
      return `${ovos} ${ovos === 1 ? 'ovo' : 'ovos'} (${Math.round(gramas)}g)`;
    }
    if (gramas >= 1000) {
      return `${(gramas / 1000).toFixed(2).replace('.', ',')} kg`;
    }
    return `${Math.round(gramas)} g`;
  }

  function identificarFichaMercado(nomeAlimento) {
    const norm = normalizarStr(nomeAlimento);
    const jaEstaCru = /\bcru(a|s|as)?\b/.test(norm);

    let melhor = null;
    let maiorTamanhoTermo = 0;

    BASE_ALIMENTOS_MERCADO.forEach((ficha) => {
      ficha.termos.forEach((t) => {
        if (norm.includes(t) && t.length > maiorTamanhoTermo) {
          melhor = ficha;
          maiorTamanhoTermo = t.length;
        }
      });
    });

    if (!melhor) {
      return {
        chavePreco: 'custom_' + norm.replace(/\s+/g, '_'),
        setor: 'Outros Itens',
        ic: 1.00,
        fc: 1.00,
        precoUnit: 18.00,
        qtdUnidG: 1000,
        labelUnid: 'kg',
        obs: 'Estimativa padrão (edite o valor)'
      };
    }

    return {
      chavePreco: melhor.id,
      id: melhor.id,
      setor: melhor.setor,
      ic: jaEstaCru ? 1.00 : melhor.ic,
      fc: melhor.fc,
      precoUnit: melhor.precoUnit,
      qtdUnidG: melhor.qtdUnidG,
      labelUnid: melhor.labelUnid,
      obs: jaEstaCru ? 'Já registrado cru (IC 1,00)' : melhor.obs
    };
  }

  function coletarItensConsolidadosDoDiario(incluirSuplementos) {
    const mapa = new Map();

    // 1. Lê todas as refeições do dia atual
    const refs = window.__nlMotorDietaInteligente && typeof window.__nlMotorDietaInteligente.getEstadoRefeicoes === 'function'
      ? window.__nlMotorDietaInteligente.getEstadoRefeicoes()
      : [];

    refs.forEach((ref) => {
      (ref.alimentos || []).forEach((it) => {
        const nome = String(it.nome || '').trim();
        const gramasConsumidas = Number(it.gramas) || 0;
        if (!nome || gramasConsumidas <= 0) return;

        const key = normalizarStr(nome);
        if (!mapa.has(key)) {
          mapa.set(key, { nome, gramasDiario: 0, qtdRefeicoes: 0 });
        }
        const reg = mapa.get(key);
        reg.gramasDiario += gramasConsumidas;
        reg.qtdRefeicoes += 1;
      });
    });

    // 2. Lê suplementos ativos no Diário (ex: Creatina 5g) ignorando o contador "0/1 tomados"
    if (incluirSuplementos) {
      const tabDieta = document.getElementById('tab-dieta');
      if (tabDieta) {
        const candidatosSup = Array.from(tabDieta.querySelectorAll('label, li, span, div')).filter((el) => {
          if (el.children.length > 1) return false;
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (!txt || txt.length > 50 || /tomados/i.test(txt)) return false;
          return /\(\s*\d+(?:[.,]\d+)?\s*g\s*\)/i.test(txt);
        });

        const vistosSup = new Set();
        candidatosSup.forEach((el) => {
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          const m = txt.match(/^([A-Za-zÀ-ÿ\s\-]+?)\s*\(\s*(\d+(?:[.,]\d+)?)\s*g\s*\)/i);
          if (!m) return;

          const nomeSup = m[1].trim();
          const gSup = parseFloat(m[2].replace(',', '.')) || 0;
          const kSup = normalizarStr(nomeSup);
          if (!kSup || gSup <= 0 || vistosSup.has(kSup)) return;
          vistosSup.add(kSup);

          const jaExisteNoMapa = Array.from(mapa.keys()).some(
            (k) => k === kSup || k.includes(kSup) || kSup.includes(k)
          );
          if (!jaExisteNoMapa) {
            mapa.set(kSup, { nome: nomeSup, gramasDiario: gSup, qtdRefeicoes: 1 });
          }
        });
      }
    }

    const precosSalvos = carregarPrecosSalvos();
    const listaFinal = [];

    mapa.forEach((reg) => {
      const ficha = identificarFichaMercado(reg.nome);
      const precoComercial = precosSalvos[ficha.chavePreco] !== undefined
        ? Number(precosSalvos[ficha.chavePreco])
        : ficha.precoUnit;

      // Fórmula inversa de cocção + fator de limpeza: PB = (Peso_Cozido / IC) * FC
      const pesoCompraDiarioG = (reg.gramasDiario / ficha.ic) * ficha.fc;
      const pesoCompraMensalG = pesoCompraDiarioG * 30;
      const custoPorGrama = precoComercial / ficha.qtdUnidG;
      const custoDiario = pesoCompraDiarioG * custoPorGrama;
      const custoMensal = custoDiario * 30;

      listaFinal.push({
        ...reg,
        ...ficha,
        precoComercial,
        pesoCompraDiarioG,
        pesoCompraMensalG,
        custoDiario,
        custoMensal
      });
    });

    return listaFinal.sort((a, b) => b.custoMensal - a.custoMensal);
  }

  function injetarEstilosCalcCusto() {
    if (document.getElementById('style-nl-calc-custo-dieta')) return;
    const st = document.createElement('style');
    st.id = 'style-nl-calc-custo-dieta';
    st.textContent = `
      .nl-custo-card {
        margin-top: 24px;
        background: #14171c;
        border: 1px solid rgba(0, 196, 98, 0.28);
        border-radius: 16px;
        padding: 24px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
        color: #f3f4f6;
      }
      .nl-custo-topo {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        margin-bottom: 18px;
        padding-bottom: 14px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .nl-custo-titulo-box h3 {
        margin: 0 0 4px 0;
        font-size: 1.25rem;
        font-weight: 800;
        color: #ffffff;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .nl-custo-titulo-box p {
        margin: 0;
        font-size: 0.84rem;
        color: #9ca3af;
      }
      .nl-custo-acoes {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .nl-custo-btn {
        padding: 9px 14px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.05);
        color: #e5e7eb;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.16s ease;
      }
      .nl-custo-btn:hover {
        background: rgba(255, 255, 255, 0.1);
        color: #ffffff;
      }
      .nl-custo-btn.verde {
        background: #00c462;
        border-color: #00c462;
        color: #07190f;
      }
      .nl-custo-btn.verde:hover {
        filter: brightness(1.07);
      }
      .nl-custo-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
        gap: 14px;
        margin-bottom: 18px;
      }
      .nl-custo-kpi {
        background: #101318;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 12px;
        padding: 14px 16px;
      }
      .nl-custo-kpi.destaque {
        border-color: rgba(0, 196, 98, 0.45);
        background: linear-gradient(145deg, rgba(0, 196, 98, 0.11), #101318);
      }
      .nl-custo-kpi span {
        display: block;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #9ca3af;
        margin-bottom: 4px;
      }
      .nl-custo-kpi strong {
        font-size: 1.5rem;
        font-weight: 900;
        color: #ffffff;
      }
      .nl-custo-kpi.destaque strong {
        color: #34d399;
      }
      .nl-custo-kpi small {
        display: block;
        font-size: 0.75rem;
        color: #9ca3af;
        margin-top: 3px;
      }
      .nl-custo-insight {
        padding: 11px 15px;
        border-radius: 10px;
        background: rgba(251, 146, 60, 0.1);
        border: 1px solid rgba(251, 146, 60, 0.32);
        color: #fed7aa;
        font-size: 0.83rem;
        margin-bottom: 16px;
        line-height: 1.45;
      }
      .nl-custo-tabela-wrap {
        overflow-x: auto;
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.08);
      }
      .nl-custo-tabela {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.84rem;
      }
      .nl-custo-tabela th {
        background: #00c462;
        color: #06180e;
        font-weight: 800;
        text-transform: uppercase;
        font-size: 0.74rem;
        letter-spacing: 0.03em;
        padding: 11px 12px;
        text-align: left;
      }
      .nl-custo-tabela td {
        padding: 11px 12px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        vertical-align: middle;
      }
      .nl-custo-tabela tr:hover td {
        background: rgba(255, 255, 255, 0.02);
      }
      .nl-custo-badge-conv {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 6px;
        font-size: 0.72rem;
        font-weight: 700;
        background: rgba(56, 189, 248, 0.14);
        color: #7dd3fc;
      }
      .nl-custo-input-preco {
        width: 82px;
        padding: 6px 8px;
        border-radius: 7px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: #0d1015;
        color: #ffffff;
        font-weight: 700;
        font-size: 0.84rem;
        text-align: right;
      }
      .nl-custo-input-preco:focus {
        outline: none;
        border-color: #00c462;
      }
      .nl-custo-modal-overlay {
        position: fixed;
        inset: 0;
        background: rgba(5, 8, 12, 0.78);
        backdrop-filter: blur(4px);
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      .nl-custo-modal-overlay.hidden {
        display: none;
      }
      .nl-custo-modal-janela {
        width: 100%;
        max-width: 880px;
        max-height: 85vh;
        background: #14171c;
        border: 1px solid rgba(0, 196, 98, 0.42);
        border-radius: 16px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .nl-custo-modal-topo {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 16px 20px;
        background: #101318;
        border-bottom: 1px solid rgba(255, 255, 255, 0.09);
      }
      .nl-custo-modal-corpo {
        padding: 18px 20px 22px;
        overflow-y: auto;
      }
      .nl-custo-compras-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 14px;
        margin-top: 12px;
      }
      .nl-custo-setor-card {
        background: #151921;
        border: 1px solid rgba(255, 255, 255, 0.07);
        border-radius: 10px;
        padding: 12px 14px;
      }
      .nl-custo-setor-card h5 {
        margin: 0 0 8px 0;
        font-size: 0.82rem;
        color: #34d399;
        text-transform: uppercase;
      }
      .nl-custo-setor-card ul {
        margin: 0;
        padding-left: 16px;
        font-size: 0.81rem;
        color: #d1d5db;
        line-height: 1.55;
      }
    `;
    document.head.appendChild(st);
  }

  let estadoUI = {
    incluirSuplementos: true,
    mostrarListaCompras: false
  };

  function obterPaineisOutrasCalculadoras(tabCalc, barraSubTabs, containerCusto) {
    return Array.from(tabCalc.children).filter(
      (el) => el !== barraSubTabs && el !== containerCusto && !el.contains(barraSubTabs)
    );
  }

  function gerenciarVisibilidadeSeuJucaFlutuante(ocultarNoHub) {
    const btnMin = document.getElementById('sr-maca-btn-minimizar');
    const balao = btnMin ? btnMin.closest('[id*="sr-maca"], [class*="sr-maca"]') : null;
    let raizFlutuante = balao;
    while (raizFlutuante && raizFlutuante.parentElement && raizFlutuante.parentElement !== document.body) {
      const st = window.getComputedStyle(raizFlutuante);
      if (st.position === 'fixed') break;
      raizFlutuante = raizFlutuante.parentElement;
    }
    if (raizFlutuante && raizFlutuante !== document.body) {
      raizFlutuante.style.display = ocultarNoHub ? 'none' : '';
    }
  }

  function atualizarComparadorSuplementos() {
    const boxRes = document.getElementById('resultado-suplementos');
    if (!boxRes) return;

    const lerOpcao = (prefixo, fallbackNome) => {
      const nome = (document.getElementById(`sup-${prefixo}-nome`)?.value || fallbackNome).trim();
      const preco = Math.max(0, parseFloat(document.getElementById(`sup-${prefixo}-preco`)?.value) || 0);
      const peso = Math.max(1, parseFloat(document.getElementById(`sup-${prefixo}-peso`)?.value) || 1);
      const dose = Math.max(0.1, parseFloat(document.getElementById(`sup-${prefixo}-dose`)?.value) || 1);
      const ativo = Math.max(0.1, parseFloat(document.getElementById(`sup-${prefixo}-ativo`)?.value) || 0.1);

      const qtdDoses = peso / dose;
      const totalAtivoG = qtdDoses * ativo;
      const precoPorDose = preco / qtdDoses;
      const precoPorGramaAtivo = preco / totalAtivoG;
      const concentracaoPct = Math.min(100, Math.round((ativo / dose) * 100));

      return { nome, preco, qtdDoses, totalAtivoG, precoPorDose, precoPorGramaAtivo, concentracaoPct };
    };

    const opA = lerOpcao('a', 'Opção A');
    const opB = lerOpcao('b', 'Opção B');
    const venceuA = opA.precoPorGramaAtivo <= opB.precoPorGramaAtivo;
    const vencedor = venceuA ? opA : opB;
    const perdedor = venceuA ? opB : opA;
    const economiaPct = perdedor.precoPorGramaAtivo > 0
      ? Math.round(((perdedor.precoPorGramaAtivo - vencedor.precoPorGramaAtivo) / perdedor.precoPorGramaAtivo) * 100)
      : 0;

    boxRes.innerHTML = `
      <div style="text-align:center; margin-bottom:14px;">
        <span class="navy-badge">🏆 MELHOR CUSTO-BENEFÍCIO: ${vencedor.nome.toUpperCase()} (${economiaPct}% MAIS ECONÔMICO POR GRAMA ATIVA)</span>
      </div>
      <div class="grid-resumo-macros" style="grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));">
        <div class="macro-box" style="${vencedor === opA ? 'border:1px solid #00c462;' : ''}">
          <span>${opA.nome} (${opA.concentracaoPct}% pureza)</span>
          <strong>${formatarBRL(opA.precoPorGramaAtivo * 10)} / 10g ativo</strong>
          <small>${formatarBRL(opA.precoPorDose)} por dose (${Math.floor(opA.qtdDoses)} doses)</small>
        </div>
        <div class="macro-box" style="${vencedor === opB ? 'border:1px solid #00c462;' : ''}">
          <span>${opB.nome} (${opB.concentracaoPct}% pureza)</span>
          <strong>${formatarBRL(opB.precoPorGramaAtivo * 10)} / 10g ativo</strong>
          <small>${formatarBRL(opB.precoPorDose)} por dose (${Math.floor(opB.qtdDoses)} doses)</small>
        </div>
      </div>
    `;
  }

  function ativarCalculadoraEspecifica(calcId) {
    const tabCalc = document.getElementById('tab-calculadoras');
    if (!tabCalc) return;

    tabCalc.classList.remove('nl-hub-ativo');

    const hub = document.getElementById('calc-hub-inicial');
    const subNav = document.getElementById('nav-sub-calculadoras');
    if (hub) hub.style.display = 'none';
    if (subNav) subNav.classList.remove('hidden');

    gerenciarVisibilidadeSeuJucaFlutuante(false);

    tabCalc.querySelectorAll('.sub-calc-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.calc === calcId);
    });

    tabCalc.querySelectorAll('.calc-view').forEach((view) => {
      const ativo = view.id === calcId;
      view.classList.toggle('active', ativo);
      view.style.display = ativo ? 'block' : 'none';
    });

    if (calcId === 'nl-calc-custo-dieta-container') {
      renderizarCalculadoraCustoDieta();
    } else if (calcId === 'calc-suplementos') {
      atualizarComparadorSuplementos();
    }
  }

  function mostrarHubInicialCalculadoras() {
    const tabCalc = document.getElementById('tab-calculadoras');
    if (!tabCalc) return;

    tabCalc.classList.add('nl-hub-ativo');

    const hub = document.getElementById('calc-hub-inicial');
    const subNav = document.getElementById('nav-sub-calculadoras');
    if (hub) hub.style.display = 'grid';
    if (subNav) subNav.classList.add('hidden');

    tabCalc.querySelectorAll('.calc-view').forEach((view) => {
      view.classList.remove('active');
      view.style.display = 'none';
    });

    const abaCalcVisivel = tabCalc.classList.contains('active') || window.getComputedStyle(tabCalc).display !== 'none';
    gerenciarVisibilidadeSeuJucaFlutuante(abaCalcVisivel);
  }

  function configurarSubAbaCustoMensal(tabCalc, container) {
    container.classList.add('calc-view');

    if (!tabCalc.dataset.nlHubCalculadorasBound) {
      tabCalc.dataset.nlHubCalculadorasBound = '1';

      tabCalc.querySelectorAll('[data-abrir-calc]').forEach((cardBtn) => {
        cardBtn.addEventListener('click', () => {
          ativarCalculadoraEspecifica(cardBtn.dataset.abrirCalc);
        });
      });

      document.getElementById('btn-voltar-hub-calculadoras')?.addEventListener('click', () => {
        mostrarHubInicialCalculadoras();
      });

      document.getElementById('nav-sub-calculadoras')?.addEventListener('click', (e) => {
        const btnSub = e.target.closest('.sub-calc-btn');
        if (btnSub && btnSub.dataset.calc) {
          ativarCalculadoraEspecifica(btnSub.dataset.calc);
        }
      });

      ['a', 'b'].forEach((p) => {
        ['nome', 'preco', 'peso', 'dose', 'ativo'].forEach((campo) => {
          document.getElementById(`sup-${p}-${campo}`)?.addEventListener('input', atualizarComparadorSuplementos);
        });
      });

      mostrarHubInicialCalculadoras();
    }
  }

  function renderizarCalculadoraCustoDieta() {
    const tabCalc = document.getElementById('tab-calculadoras');
    if (!tabCalc) return;

    injetarEstilosCalcCusto();

    if (!document.getElementById('style-nl-calc-hub')) {
      const stHub = document.createElement('style');
      stHub.id = 'style-nl-calc-hub';
      stHub.textContent = `
        #tab-calculadoras.nl-hub-ativo {
          width: 100% !important;
          max-width: 100% !important;
          padding-right: 0 !important;
          margin-right: 0 !important;
        }
        .nl-calc-hub-grid {
          display: grid;
          grid-template-columns: minmax(340px, 415px) 1fr;
          gap: 28px;
          align-items: stretch;
          width: 100%;
        }
        @media (max-width: 980px) {
          .nl-calc-hub-grid { grid-template-columns: 1fr; }
        }
        .nl-calc-hub-juca-card {
          background: linear-gradient(180deg, #3c3733 0%, #2f2a26 55%, #26221f 100%);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 20px;
          padding: 22px 22px 0 22px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          overflow: hidden;
          box-shadow: 0 14px 34px rgba(0, 0, 0, 0.38);
        }
        .nl-calc-hub-balao {
          position: relative;
          background: #141820;
          border: 1.5px solid #e86826;
          border-radius: 16px;
          padding: 18px 20px 20px;
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.42);
          margin-bottom: 16px;
        }
        .nl-calc-hub-balao::after {
          content: '';
          position: absolute;
          left: 50%;
          bottom: -9px;
          width: 16px;
          height: 16px;
          background: #141820;
          border-right: 1.5px solid #e86826;
          border-bottom: 1.5px solid #e86826;
          transform: translateX(-50%) rotate(45deg);
        }
        .nl-calc-hub-badge {
          display: inline-block;
          background: rgba(232, 104, 38, 0.18);
          border: 1px solid rgba(232, 104, 38, 0.32);
          border-radius: 999px;
          padding: 5px 13px;
          font-size: 0.74rem;
          font-weight: 800;
          letter-spacing: 0.04em;
          color: #fb923c;
          margin-bottom: 10px;
        }
        .nl-calc-hub-balao h3 {
          margin: 0 0 8px 0;
          font-size: 1.42rem;
          font-weight: 800;
          color: #ffffff;
        }
        .nl-calc-hub-balao p {
          margin: 0;
          font-size: 0.94rem;
          color: #e5e7eb;
          line-height: 1.55;
        }
        .nl-calc-hub-mascote-wrap {
          display: flex;
          justify-content: center;
          align-items: flex-end;
          margin-top: 10px;
        }
        .nl-calc-hub-mascote-wrap img {
          width: 85%;
          max-width: 290px;
          height: auto;
          object-fit: contain;
          display: block;
        }
        .nl-calc-hub-opcoes-card {
          background: #14171c;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 20px;
          padding: 28px 32px;
          display: flex;
          flex-direction: column;
          gap: 20px;
          box-shadow: 0 14px 34px rgba(0, 0, 0, 0.35);
        }
        .nl-calc-hub-opcoes-topo h3 {
          margin: 0 0 6px 0;
          font-size: 1.45rem;
          font-weight: 800;
          color: #ffffff;
        }
        .nl-calc-hub-opcoes-topo p {
          margin: 0;
          font-size: 0.96rem;
          color: #cbd5e1;
          line-height: 1.5;
        }
        .nl-calc-hub-lista {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .nl-calc-selecao-item {
          width: 100%;
          text-align: left;
          background: #101318;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 15px;
          padding: 22px 26px;
          display: flex;
          align-items: center;
          gap: 20px;
          cursor: pointer;
          transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
        }
        .nl-calc-selecao-item:hover {
          transform: translateY(-2px);
          background: #171c25;
        }
        .nl-calc-selecao-item.borda-laranja { border-color: rgba(251, 146, 60, 0.52); }
        .nl-calc-selecao-item.borda-verde { border-color: rgba(0, 196, 98, 0.52); }
        .nl-calc-selecao-item.borda-azul { border-color: rgba(56, 189, 248, 0.52); }
        .nl-calc-selecao-item.borda-roxa { border-color: rgba(192, 132, 252, 0.52); }
        .nl-calc-selecao-icone {
          font-size: 1.85rem;
          width: 56px;
          height: 56px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.06);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .nl-calc-selecao-info {
          flex: 1;
        }
        .nl-calc-selecao-info strong {
          display: block;
          font-size: 1.14rem;
          font-weight: 800;
          color: #ffffff;
          margin-bottom: 6px;
        }
        .nl-calc-selecao-info span {
          display: block;
          font-size: 0.94rem;
          color: #cbd5e1;
          line-height: 1.5;
        }
        .nl-calc-selecao-seta {
          font-size: 0.88rem;
          font-weight: 800;
          color: #34d399;
          background: rgba(0, 196, 98, 0.14);
          border: 1px solid rgba(0, 196, 98, 0.34);
          padding: 8px 14px;
          border-radius: 9px;
          white-space: nowrap;
        }
        #tab-calculadoras .painel-card {
          padding: 28px 32px;
        }
        #tab-calculadoras .painel-card h3 {
          font-size: 1.38rem;
        }
        #tab-calculadoras .painel-card label {
          font-size: 0.92rem;
          color: #e2e8f0;
        }
        #tab-calculadoras .painel-card input,
        #tab-calculadoras .painel-card select {
          font-size: 0.98rem;
          padding: 11px 14px;
        }
        .sub-calc-btn-voltar {
          padding: 10px 16px;
          border-radius: 9px;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: #14171c;
          color: #f3f4f6;
          font-size: 0.86rem;
          font-weight: 700;
          cursor: pointer;
        }
        .sub-calc-btn-voltar:hover {
          background: #1e232b;
          color: #ffffff;
        }
      `;
      document.head.appendChild(stHub);
    }

    // Remove o fundo branco externo da imagem do Seu Juca mantendo jaleco e olhos brancos
    const imgHubJuca = tabCalc.querySelector('.nl-calc-hub-mascote-wrap img');
    if (imgHubJuca && !imgHubJuca.dataset.fundoRemovido) {
      const aplicarRecorteFundoBranco = () => {
        if (imgHubJuca.dataset.fundoRemovido) return;
        const imgHome = document.querySelector('#tab-inicio img');
        if (imgHome && imgHome.src && imgHome.src.startsWith('data:image/png')) {
          imgHubJuca.src = imgHome.src;
          imgHubJuca.dataset.fundoRemovido = '1';
          return;
        }
        if (!imgHubJuca.naturalWidth) return;
        try {
          const w = imgHubJuca.naturalWidth;
          const h = imgHubJuca.naturalHeight;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(imgHubJuca, 0, 0);
          const imgData = ctx.getImageData(0, 0, w, h);
          const data = imgData.data;
          const visitado = new Uint8Array(w * h);
          const fila = new Int32Array(w * h);
          let ini = 0, fim = 0;

          const ehFundoBranco = (idx) => {
            const p = idx * 4;
            return data[p] > 235 && data[p + 1] > 235 && data[p + 2] > 235;
          };

          const enfileirar = (x, y) => {
            if (x < 0 || x >= w || y < 0 || y >= h) return;
            const idx = y * w + x;
            if (!visitado[idx] && ehFundoBranco(idx)) {
              visitado[idx] = 1;
              fila[fim++] = idx;
            }
          };

          for (let x = 0; x < w; x++) { enfileirar(x, 0); enfileirar(x, h - 1); }
          for (let y = 0; y < h; y++) { enfileirar(0, y); enfileirar(w - 1, y); }

          while (ini < fim) {
            const idx = fila[ini++];
            data[idx * 4 + 3] = 0;
            const x = idx % w;
            const y = (idx - x) / w;
            enfileirar(x + 1, y);
            enfileirar(x - 1, y);
            enfileirar(x, y + 1);
            enfileirar(x, y - 1);
          }

          ctx.putImageData(imgData, 0, 0);
          imgHubJuca.dataset.fundoRemovido = '1';
          imgHubJuca.src = canvas.toDataURL('image/png');
        } catch (_) {}
      };

      if (imgHubJuca.complete) aplicarRecorteFundoBranco();
      else imgHubJuca.addEventListener('load', aplicarRecorteFundoBranco, { once: true });
    }

    let container = document.getElementById('nl-calc-custo-dieta-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'nl-calc-custo-dieta-container';
      container.className = 'nl-custo-card calc-view';
      container.style.marginTop = '16px';
      tabCalc.appendChild(container);
    }

    configurarSubAbaCustoMensal(tabCalc, container);

    const itens = coletarItensConsolidadosDoDiario(estadoUI.incluirSuplementos);
    const refs = window.__nlMotorDietaInteligente && typeof window.__nlMotorDietaInteligente.getEstadoRefeicoes === 'function'
      ? window.__nlMotorDietaInteligente.getEstadoRefeicoes()
      : [];
    const qtdRefeicoesDia = Math.max(1, refs.length || 4);

    if (itens.length === 0) {
      container.innerHTML = `
        <div class="nl-custo-topo">
          <div class="nl-custo-titulo-box">
            <h3>💰 Valor da Dieta Mensal (Base Mercado Cru)</h3>
            <p>Converte automaticamente alimentos cozidos do seu Diário Alimentar para o peso cru de compra no supermercado.</p>
          </div>
          <button type="button" class="nl-custo-btn verde" id="nl-btn-ir-montar-dieta">🥗 Ir para Minha Dieta</button>
        </div>
        <div style="padding: 20px; text-align: center; background: #101318; border-radius: 12px; border: 1px dashed rgba(255,255,255,0.14);">
          <p style="margin: 0 0 8px 0; color: #e5e7eb; font-weight: 700;">Nenhuma refeição com alimentos encontrada no Diário Alimentar de hoje.</p>
          <p style="margin: 0; color: #9ca3af; font-size: 0.84rem;">Monte pelo menos uma refeição na aba <strong>Minha Dieta → Planejamento Alimentar</strong> e volte aqui para calcular o custo diário, mensal e a lista de compras.</p>
        </div>
      `;
      container.querySelector('#nl-btn-ir-montar-dieta')?.addEventListener('click', () => {
        document.querySelector('.nav-tab-btn[data-tab="tab-dieta"]')?.click();
      });
      return;
    }

    const totalDiario = itens.reduce((acc, it) => acc + it.custoDiario, 0);
    const totalMensal = totalDiario * 30;
    const custoPorRefeicao = totalDiario / qtdRefeicoesDia;
    const maisCaro = itens[0];
    const pctMaisCaro = totalMensal > 0 ? Math.round((maisCaro.custoMensal / totalMensal) * 100) : 0;

    const linhasHtml = itens.map((it) => {
      const fatorTexto = it.ic !== 1 || it.fc !== 1
        ? `IC ${it.ic.toFixed(2).replace('.', ',')} • FC ${it.fc.toFixed(2).replace('.', ',')}`
        : 'Direto (1,00)';

      return `
        <tr>
          <td>
            <strong style="color:#ffffff; display:block;">${it.nome}</strong>
            <small style="color:#9ca3af;">${it.setor} • ${it.obs}</small>
          </td>
          <td><strong>${Math.round(it.gramasDiario)} g</strong></td>
          <td>
            <span class="nl-custo-badge-conv">${fatorTexto}</span>
            <div style="margin-top:4px; color:#e5e7eb; font-weight:700;">
              ${formatarPesoCompra(it.pesoCompraDiarioG, it)}/dia
              <small style="color:#9ca3af; font-weight:400;">(${formatarPesoCompra(it.pesoCompraMensalG, it)}/mês)</small>
            </div>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:5px;">
              <span style="color:#9ca3af;">R$</span>
              <input
                type="number"
                step="0.10"
                min="0"
                class="nl-custo-input-preco"
                data-chave-preco="${it.chavePreco}"
                value="${it.precoComercial.toFixed(2)}"
              />
              <span style="color:#9ca3af; font-size:0.76rem;">/ ${it.labelUnid}</span>
            </div>
          </td>
          <td><strong style="color:#e5e7eb;">${formatarBRL(it.custoDiario)}</strong></td>
          <td><strong style="color:#34d399;">${formatarBRL(it.custoMensal)}</strong></td>
        </tr>
      `;
    }).join('');

    const porSetor = {};
    itens.forEach((it) => {
      if (!porSetor[it.setor]) porSetor[it.setor] = [];
      porSetor[it.setor].push(`<strong>${formatarPesoCompra(it.pesoCompraMensalG, it)}</strong> de ${it.nome} <span style="color:#9ca3af;">(${formatarBRL(it.custoMensal)})</span>`);
    });

    const setoresHtml = Object.keys(porSetor).map((setor) => `
      <div class="nl-custo-setor-card">
        <h5>${setor}</h5>
        <ul>${porSetor[setor].map((li) => `<li>${li}</li>`).join('')}</ul>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="nl-custo-topo">
        <div class="nl-custo-titulo-box">
          <h3>💰 Valor da Dieta Mensal <span style="font-size:0.72rem; background:rgba(0,196,98,0.16); color:#34d399; padding:3px 8px; border-radius:999px;">Conversão Cru/Cozido Ativa</span></h3>
          <p>Valores calculados pelo peso real de compra no mercado (revertendo perda ou ganho de água na cocção e cascas). Edite qualquer preço abaixo para adaptar à sua cidade.</p>
        </div>
        <div class="nl-custo-acoes">
          <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.8rem; color:#d1d5db; cursor:pointer;">
            <input type="checkbox" id="nl-chk-incluir-suplementos" ${estadoUI.incluirSuplementos ? 'checked' : ''} />
            Incluir Suplementos
          </label>
          <button type="button" class="nl-custo-btn" id="nl-btn-toggle-lista-compras">🛒 Lista de Compras Mensal</button>
          <button type="button" class="nl-custo-btn" id="nl-btn-resetar-precos">↻ Restaurar Preços</button>
          <button type="button" class="nl-custo-btn verde" id="nl-btn-atualizar-custo-diario">🔄 Sincronizar Diário</button>
        </div>
      </div>

      <div class="nl-custo-kpis">
        <div class="nl-custo-kpi">
          <span>Custo Diário da Dieta</span>
          <strong>${formatarBRL(totalDiario)}</strong>
          <small>Baseado nos alimentos anotados hoje</small>
        </div>
        <div class="nl-custo-kpi destaque">
          <span>Custo Mensal Estimado (30 dias)</span>
          <strong>${formatarBRL(totalMensal)}</strong>
          <small>Considerando peso cru de supermercado</small>
        </div>
        <div class="nl-custo-kpi">
          <span>Custo Médio por Refeição</span>
          <strong>${formatarBRL(custoPorRefeicao)}</strong>
          <small>Média entre ${qtdRefeicoesDia} refeições/dia</small>
        </div>
      </div>

      <div class="nl-custo-insight">
        🧡 <strong>Dica do Seu Juca:</strong> O item que mais pesa no seu orçamento mensal é <strong>${maisCaro.nome}</strong> (<strong>${formatarBRL(maisCaro.custoMensal)}/mês</strong> — ${pctMaisCaro}% do total). Se quiser economizar sem perder proteína ou calorias, use a <strong>Tabela de Substituições</strong> para alternar com opções mais acessíveis.
      </div>

      <div class="nl-custo-tabela-wrap">
        <table class="nl-custo-tabela">
          <thead>
            <tr>
              <th>Alimento (Consolidado)</th>
              <th>Diário (Pronto)</th>
              <th>Equivalente Compra (Cru)</th>
              <th>Preço Mercado (Editável)</th>
              <th>Custo/Dia</th>
              <th>Custo/Mês</th>
            </tr>
          </thead>
          <tbody>${linhasHtml}</tbody>
        </table>
      </div>

      <div class="nl-custo-modal-overlay ${estadoUI.mostrarListaCompras ? '' : 'hidden'}" id="nl-modal-lista-compras">
        <div class="nl-custo-modal-janela" role="dialog" aria-modal="true" aria-label="Lista de Compras Mensal">
          <div class="nl-custo-modal-topo">
            <div>
              <strong style="color:#ffffff; font-size:1rem; display:block;">🛒 Lista de Compras para 30 Dias (Peso Cru de Mercado)</strong>
              <small style="color:#9ca3af;">Total estimado do carrinho: <strong style="color:#34d399;">${formatarBRL(totalMensal)}</strong></small>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button type="button" class="nl-custo-btn verde" id="nl-btn-copiar-lista-compras">📋 Copiar Lista</button>
              <button type="button" class="nl-custo-btn" id="nl-btn-fechar-modal-compras" title="Fechar janela">✕ Fechar</button>
            </div>
          </div>
          <div class="nl-custo-modal-corpo">
            <div class="nl-custo-compras-grid" style="margin-top:0;">${setoresHtml}</div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#nl-chk-incluir-suplementos')?.addEventListener('change', (e) => {
      estadoUI.incluirSuplementos = e.target.checked;
      renderizarCalculadoraCustoDieta();
    });

    const fecharModalCompras = () => {
      estadoUI.mostrarListaCompras = false;
      container.querySelector('#nl-modal-lista-compras')?.classList.add('hidden');
    };

    container.querySelector('#nl-btn-toggle-lista-compras')?.addEventListener('click', () => {
      estadoUI.mostrarListaCompras = true;
      container.querySelector('#nl-modal-lista-compras')?.classList.remove('hidden');
    });

    container.querySelector('#nl-btn-fechar-modal-compras')?.addEventListener('click', fecharModalCompras);

    container.querySelector('#nl-modal-lista-compras')?.addEventListener('click', (e) => {
      if (e.target.id === 'nl-modal-lista-compras') {
        fecharModalCompras();
      }
    });

    container.querySelector('#nl-btn-copiar-lista-compras')?.addEventListener('click', (e) => {
      const btnCopiar = e.currentTarget;
      const linhasTexto = ['🛒 *LISTA DE COMPRAS MENSAL (PESO CRU)*', `Estimativa: ${formatarBRL(totalMensal)}`, ''];
      Object.keys(porSetor).forEach((setor) => {
        linhasTexto.push(`*${setor.toUpperCase()}*`);
        itens
          .filter((it) => it.setor === setor)
          .forEach((it) => {
            linhasTexto.push(`• ${formatarPesoCompra(it.pesoCompraMensalG, it)} de ${it.nome} (${formatarBRL(it.custoMensal)})`);
          });
        linhasTexto.push('');
      });

      navigator.clipboard?.writeText(linhasTexto.join('\n')).then(() => {
        btnCopiar.textContent = '✅ Lista Copiada!';
        setTimeout(() => {
          btnCopiar.textContent = '📋 Copiar Lista';
        }, 2000);
      });
    });

    container.querySelector('#nl-btn-resetar-precos')?.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY_PRECOS);
      renderizarCalculadoraCustoDieta();
    });

    container.querySelector('#nl-btn-atualizar-custo-diario')?.addEventListener('click', () => {
      renderizarCalculadoraCustoDieta();
    });

    container.querySelectorAll('.nl-custo-input-preco').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const chave = e.target.dataset.chavePreco;
        const novoVal = Math.max(0, parseFloat(String(e.target.value).replace(',', '.')) || 0);
        salvarPrecoEditado(chave, novoVal);
        renderizarCalculadoraCustoDieta();
      });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && estadoUI.mostrarListaCompras) {
      estadoUI.mostrarListaCompras = false;
      document.getElementById('nl-modal-lista-compras')?.classList.add('hidden');
    }
  });

  document.addEventListener('click', (e) => {
    const btnNav = e.target.closest('.nav-tab-btn, [data-atalho-tab]');
    if (!btnNav) return;

    const alvoTab = btnNav.dataset.tab || btnNav.dataset.atalhoTab;
    if (alvoTab === 'tab-calculadoras') {
      setTimeout(() => {
        renderizarCalculadoraCustoDieta();
        mostrarHubInicialCalculadoras();
      }, 50);
    } else if (alvoTab) {
      gerenciarVisibilidadeSeuJucaFlutuante(false);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarCalculadoraCustoDieta);
  } else {
    setTimeout(renderizarCalculadoraCustoDieta, 150);
  }
})();
// =========================================================
  // REPAGINAÇÃO ABA SEGURANÇA (FOTO, NOME, DUPLA SENHA E CONTA)
  // =========================================================
  (function inicializarPainelSegurancaPerfil() {
    if (window.__nlPainelSegurancaAtivo) return;
    window.__nlPainelSegurancaAtivo = true;

    const STORAGE_FOTO_KEY = 'nl_usuario_foto_perfil_v1';
    const STORAGE_NOME_KEY = 'nl_usuario_nome_perfil_v1';

    function injetarEstilosSeguranca() {
      if (document.getElementById('style-nl-aba-seguranca')) return;
      const st = document.createElement('style');
      st.id = 'style-nl-aba-seguranca';
      st.textContent = `
        .nl-seguranca-wrapper {
          display: flex;
          flex-direction: column;
          gap: 18px;
          max-width: 780px;
          width: 100%;
        }
        .nl-seg-card {
          padding: 24px 26px !important;
          border-radius: 16px;
        }
        .nl-seg-card-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 18px;
          padding-bottom: 12px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        }
        .nl-seg-card-header h3,
        .nl-seg-card-header h4 {
          margin: 0 0 4px 0;
          font-size: 1.12rem;
          font-weight: 800;
        }
        .nl-seg-sessao-pill {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          padding: 6px 12px;
          border-radius: 999px;
          font-size: 0.8rem;
          color: #cbd5e1;
        }
        .nl-seg-foto-row {
          display: flex;
          align-items: center;
          gap: 22px;
          flex-wrap: wrap;
        }
        .nl-seg-avatar-preview-wrap {
          width: 92px;
          height: 92px;
          border-radius: 50%;
          border: 3px solid #00c462;
          background: #101318;
          overflow: hidden;
          flex-shrink: 0;
          box-shadow: 0 6px 20px rgba(0, 196, 98, 0.22);
        }
        .nl-seg-avatar-preview-wrap img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .nl-seg-foto-controles {
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex: 1;
          min-width: 220px;
        }
        .nl-seg-foto-botoes {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .nl-seg-senhas-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 16px;
        }
        .nl-seg-senha-input-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }
        .nl-seg-senha-input-wrap input {
          width: 100%;
          padding-right: 42px !important;
        }
        .nl-btn-ver-senha {
          position: absolute;
          right: 10px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-size: 1rem;
          opacity: 0.72;
          padding: 4px;
        }
        .nl-btn-ver-senha:hover {
          opacity: 1;
        }
        .nl-seg-acoes-linha {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
          margin-top: 6px;
        }
        .nl-seg-feedback {
          font-size: 0.84rem;
          font-weight: 700;
          padding: 8px 12px;
          border-radius: 9px;
        }
        .nl-seg-feedback.hidden {
          display: none;
        }
        .nl-seg-feedback.sucesso {
          background: rgba(0, 196, 98, 0.14);
          border: 1px solid rgba(0, 196, 98, 0.38);
          color: #34d399;
        }
        .nl-seg-feedback.erro {
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.42);
          color: #fca5a5;
        }
        .nl-seg-card-critico {
          border: 1px solid rgba(239, 68, 68, 0.28) !important;
          background: linear-gradient(180deg, rgba(127, 29, 29, 0.14) 0%, #14171c 100%) !important;
        }
        #nl-sidebar-nome-exibicao {
          font-size: 0.92rem;
          font-weight: 800;
          color: #ffffff;
          text-align: center;
          margin: 6px 0 2px 0;
          line-height: 1.25;
          word-break: break-word;
        }
      `;
      document.head.appendChild(st);
    }

    function mostrarFeedback(el, texto, tipo) {
      if (!el) return;
      el.textContent = texto;
      el.className = `nl-seg-feedback ${tipo}`;
      if (tipo === 'sucesso') {
        setTimeout(() => el.classList.add('hidden'), 3200);
      }
    }

    function obterImgSidebar() {
      return document.querySelector('aside img, .sidebar img, .menu-lateral img');
    }

    function aplicarFotoPerfilNaInterface(dataUrl) {
      const preview = document.getElementById('preview-foto-perfil');
      const sidebarImg = obterImgSidebar();

      if (sidebarImg && !sidebarImg.dataset.srcOriginal) {
        sidebarImg.dataset.srcOriginal = sidebarImg.src;
      }

      if (dataUrl) {
        if (preview) preview.src = dataUrl;
        if (sidebarImg) {
          sidebarImg.src = dataUrl;
          sidebarImg.style.objectFit = 'cover';
        }
      } else {
        const padrao = (sidebarImg && sidebarImg.dataset.srcOriginal) || 'seu-caju-corpo.png';
        if (preview) preview.src = padrao;
        if (sidebarImg) sidebarImg.src = padrao;
      }
    }

    function localizarElementoEmailSidebar() {
      const jaMarcado = document.querySelector('[data-nl-sidebar-email="true"]');
      if (jaMarcado) return jaMarcado;

      const candidatos = Array.from(document.querySelectorAll('p, span, div, strong, small, h3, h4, a'));
      const encontrado = candidatos.find((el) => {
        if (el.children.length > 0) return false;
        const txt = (el.textContent || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(txt)) return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.left < 320 && rect.top < 280;
      });

      if (encontrado) {
        encontrado.dataset.nlSidebarEmail = 'true';
        if (!encontrado.dataset.emailOriginal) {
          encontrado.dataset.emailOriginal = encontrado.textContent.trim();
        }
      }
      return encontrado || null;
    }

    function aplicarNomePerfilNaInterface(nome) {
      const nomeLimpo = String(nome || '').trim();
      const inputNome = document.getElementById('input-nome-perfil');
      if (inputNome && document.activeElement !== inputNome) {
        inputNome.value = nomeLimpo;
      }

      const elPerfil = localizarElementoEmailSidebar();
      if (!elPerfil) {
        if (!window.__nlAguardandoEmailSidebar) {
          window.__nlAguardandoEmailSidebar = true;
          const obsBody = new MutationObserver(() => {
            const achado = localizarElementoEmailSidebar();
            if (achado) {
              obsBody.disconnect();
              aplicarNomePerfilNaInterface(localStorage.getItem(STORAGE_NOME_KEY) || '');
            }
          });
          obsBody.observe(document.body, { childList: true, subtree: true });
          setTimeout(() => obsBody.disconnect(), 10000);
        }
        return;
      }

      if (!elPerfil.dataset.observadorNomeAtivo) {
        elPerfil.dataset.observadorNomeAtivo = 'true';
        const obs = new MutationObserver(() => {
          const textoAtual = (elPerfil.textContent || '').trim();
          const nomeSalvo = (localStorage.getItem(STORAGE_NOME_KEY) || '').trim();
          if (/@/.test(textoAtual)) {
            elPerfil.dataset.emailOriginal = textoAtual;
          }
          if (nomeSalvo && textoAtual !== nomeSalvo) {
            elPerfil.textContent = nomeSalvo;
          }
        });
        obs.observe(elPerfil, { childList: true, characterData: true, subtree: true });
      }

      if (nomeLimpo) {
        elPerfil.textContent = nomeLimpo;
      } else if (elPerfil.dataset.emailOriginal) {
        elPerfil.textContent = elPerfil.dataset.emailOriginal;
      }
    }

    function processarImagemRecortada(file, callback) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const tamanho = 240;
          const canvas = document.createElement('canvas');
          canvas.width = tamanho;
          canvas.height = tamanho;
          const ctx = canvas.getContext('2d');

          const lado = Math.min(img.width, img.height);
          const sx = (img.width - lado) / 2;
          const sy = (img.height - lado) / 2;

          ctx.drawImage(img, sx, sy, lado, lado, 0, 0, tamanho, tamanho);
          callback(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }

    function configurarEventosSeguranca() {
      injetarEstilosSeguranca();

      const fotoSalva = localStorage.getItem(STORAGE_FOTO_KEY);
      const nomeSalvo = localStorage.getItem(STORAGE_NOME_KEY);
      if (fotoSalva) aplicarFotoPerfilNaInterface(fotoSalva);
      if (nomeSalvo) aplicarNomePerfilNaInterface(nomeSalvo);

      // 1. Troca e remoção de foto (Local + Firebase)
      const btnEscolherFoto = document.getElementById('btn-escolher-foto-perfil');
      const inputFoto = document.getElementById('input-foto-perfil');
      const btnRemoverFoto = document.getElementById('btn-remover-foto-perfil');
      const fbFoto = document.getElementById('feedback-foto-perfil');

      btnEscolherFoto?.addEventListener('click', () => inputFoto?.click());

      inputFoto?.addEventListener('change', (e) => {
        const arquivo = e.target.files && e.target.files[0];
        if (!arquivo) return;
        processarImagemRecortada(arquivo, async (dataUrl) => {
          try {
            localStorage.setItem(STORAGE_FOTO_KEY, dataUrl);
            aplicarFotoPerfilNaInterface(dataUrl);
            mostrarFeedback(fbFoto, '⏳ Salvando foto na sua conta...', 'sucesso');

            if (window.__nlFirebasePerfil?.salvarFoto) {
              const res = await window.__nlFirebasePerfil.salvarFoto(dataUrl);
              if (res?.ok) {
                mostrarFeedback(fbFoto, '✓ Foto salva e sincronizada na sua conta!', 'sucesso');
                return;
              }
            }
            mostrarFeedback(fbFoto, '✓ Foto atualizada neste navegador!', 'sucesso');
          } catch (_) {
            mostrarFeedback(fbFoto, '⚠️ Foto aplicada localmente, mas houve falha ao sincronizar na nuvem.', 'erro');
          }
        });
      });

      btnRemoverFoto?.addEventListener('click', async () => {
        localStorage.removeItem(STORAGE_FOTO_KEY);
        if (inputFoto) inputFoto.value = '';
        aplicarFotoPerfilNaInterface(null);

        try {
          if (window.__nlFirebasePerfil?.salvarFoto) {
            await window.__nlFirebasePerfil.salvarFoto('');
          }
          mostrarFeedback(fbFoto, '✓ Foto padrão restaurada na conta.', 'sucesso');
        } catch (_) {
          mostrarFeedback(fbFoto, '✓ Foto padrão restaurada localmente.', 'sucesso');
        }
      });

      // 2. Salvar nome do perfil (Local + Firebase)
      const formNome = document.getElementById('form-alterar-nome-perfil');
      const inputNome = document.getElementById('input-nome-perfil');
      const fbNome = document.getElementById('feedback-nome-perfil');

      formNome?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const novoNome = (inputNome?.value || '').trim();
        if (!novoNome) {
          mostrarFeedback(fbNome, '⚠️ Digite um nome válido.', 'erro');
          return;
        }

        localStorage.setItem(STORAGE_NOME_KEY, novoNome);
        aplicarNomePerfilNaInterface(novoNome);
        mostrarFeedback(fbNome, '⏳ Salvando nome na conta...', 'sucesso');

        try {
          if (window.__nlFirebasePerfil?.salvarNome) {
            const res = await window.__nlFirebasePerfil.salvarNome(novoNome);
            if (res?.ok) {
              mostrarFeedback(fbNome, '✓ Nome salvo e sincronizado na sua conta!', 'sucesso');
              return;
            }
          }
          mostrarFeedback(fbNome, '✓ Nome salvo neste navegador!', 'sucesso');
        } catch (_) {
          mostrarFeedback(fbNome, '⚠️ Nome salvo localmente, mas houve falha ao enviar ao Firebase.', 'erro');
        }
      });

      // Atualiza automaticamente quando o Firebase terminar de carregar o perfil no login
      window.addEventListener('perfilFirebaseAtualizado', (e) => {
        const dados = e.detail || {};
        aplicarFotoPerfilNaInterface(dados.foto || null);
        aplicarNomePerfilNaInterface(dados.nome || '');
      });

      // 3. Validação de dupla confirmação na troca de senha
      const formSenha = document.getElementById('form-alterar-senha');
      const inputNovaSenha = document.getElementById('nova-senha-conta');
      const inputConfirmarSenha = document.getElementById('confirmar-senha-conta');
      const fbSenha = document.getElementById('feedback-senha-perfil');

      formSenha?.addEventListener('submit', (e) => {
        const s1 = inputNovaSenha ? inputNovaSenha.value : '';
        const s2 = inputConfirmarSenha ? inputConfirmarSenha.value : '';

        if (s1.length < 6) {
          e.preventDefault();
          e.stopImmediatePropagation();
          mostrarFeedback(fbSenha, '⚠️ A nova senha deve ter no mínimo 6 caracteres.', 'erro');
          inputNovaSenha?.focus();
          return;
        }

        if (s1 !== s2) {
          e.preventDefault();
          e.stopImmediatePropagation();
          mostrarFeedback(fbSenha, '⚠️ As senhas digitadas não coincidem. Confirme a mesma senha nos dois campos.', 'erro');
          inputConfirmarSenha?.focus();
          return;
        }

        fbSenha?.classList.add('hidden');
        setTimeout(() => {
          if (inputConfirmarSenha) inputConfirmarSenha.value = '';
        }, 400);
      }, true);

      // Mostrar/ocultar senha nos campos
      document.querySelectorAll('.nl-btn-ver-senha').forEach((btnOlho) => {
        btnOlho.addEventListener('click', () => {
          const alvo = document.getElementById(btnOlho.dataset.alvoSenha);
          if (!alvo) return;
          alvo.type = alvo.type === 'password' ? 'text' : 'password';
        });
      });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', configurarEventosSeguranca);
    } else {
      configurarEventosSeguranca();
    }
  })();
  // =========================================================
  // SINCRONIZAÇÃO AUTOMÁTICA EM NUVEM (DIÁRIO, METAS E DADOS)
  // =========================================================
  (function inicializarSincronizacaoNuvemApp() {
    if (window.__nlSyncNuvemAppAtivo) return;
    window.__nlSyncNuvemAppAtivo = true;

    const CHAVES_GLOBAIS_USUARIO = [
      'nutricaoLivre_alimentosCustom_v1',
      'nutricao_pacientes_cadastrados_v1',
      'nutricao_dados_profissional_crn_v1',
      'nutricao_area_nutri_pro_ativa',
      'nutricaoLivre_pacientes_v1',
      'nutricaoLivre_pacienteAtivo_v1',
      'nutricaoLivre_perfilProfissional_v1'
    ];

    let timerDebounceSync = null;
    let ultimoSnapshotEnviado = '';
    let snapshotDiarioAnterior = {};
    let aplicandoDadosDaNuvem = false;

    function coletarPacoteSincronizacao() {
      const storagePessoal = {};
      const storagePacientes = {};
      const globaisUsuario = {};

      for (let i = 0; i < localStorage.length; i++) {
        const chave = localStorage.key(i);
        if (!chave) continue;
        const valor = rawGetItem(chave);
        if (valor === null) continue;

        if (chave.startsWith('v3_iso__pessoal__')) {
          storagePessoal[chave] = valor;
        } else if (chave.startsWith('v3_iso__pac_')) {
          storagePacientes[chave] = valor;
        } else if (CHAVES_GLOBAIS_USUARIO.includes(chave)) {
          globaisUsuario[chave] = valor;
        }
      }

      let dietaAtivaPerfil = null;
      let orcamentoSemanal = null;
      let alimentosPersonalizados = [];
      let dadosProfissionalCrn = null;
      let pacientesNutri = [];
      const diasDiarioAtual = {};

      try {
        if (storagePessoal['v3_iso__pessoal__dieta_ativa_perfil']) {
          dietaAtivaPerfil = JSON.parse(storagePessoal['v3_iso__pessoal__dieta_ativa_perfil']);
        }
      } catch (_) {}

      try {
        const inicio = storagePessoal['v3_iso__pessoal__ciclo_semanal_inicio'] || null;
        const ciclos = storagePessoal['v3_iso__pessoal__orcamentos_semanais_ciclos']
          ? JSON.parse(storagePessoal['v3_iso__pessoal__orcamentos_semanais_ciclos'])
          : null;
        if (inicio || ciclos) {
          orcamentoSemanal = { cicloInicio: inicio, ciclos };
        }
      } catch (_) {}

      try {
        if (globaisUsuario['nutricaoLivre_alimentosCustom_v1']) {
          alimentosPersonalizados = JSON.parse(globaisUsuario['nutricaoLivre_alimentosCustom_v1']);
        }
      } catch (_) {}

      try {
        if (globaisUsuario['nutricao_dados_profissional_crn_v1']) {
          dadosProfissionalCrn = JSON.parse(globaisUsuario['nutricao_dados_profissional_crn_v1']);
        }
      } catch (_) {}

      try {
        if (globaisUsuario['nutricao_pacientes_cadastrados_v1']) {
          pacientesNutri = JSON.parse(globaisUsuario['nutricao_pacientes_cadastrados_v1']);
        }
      } catch (_) {}

      try {
        if (storagePessoal['v3_iso__pessoal__diario_alimentar_dias']) {
          const mapa = JSON.parse(storagePessoal['v3_iso__pessoal__diario_alimentar_dias']);
          Object.assign(diasDiarioAtual, mapa);
        }
      } catch (_) {}

      // Identifica apenas os dias modificados desde o último envio
      const diasDiarioAlterados = {};
      Object.keys(diasDiarioAtual).forEach((dataIso) => {
        const serialNovo = JSON.stringify(diasDiarioAtual[dataIso]);
        if (snapshotDiarioAnterior[dataIso] !== serialNovo) {
          diasDiarioAlterados[dataIso] = diasDiarioAtual[dataIso];
        }
      });

      return {
        dietaAtivaPerfil,
        orcamentoSemanal,
        alimentosPersonalizados,
        dadosProfissionalCrn,
        pacientesNutri,
        storagePessoal,
        storagePacientes,
        globaisUsuario,
        diasDiarioAtual,
        diasDiarioAlterados
      };
    }

    async function executarEnvioNuvem() {
      if (aplicandoDadosDaNuvem) return;
      if (!window.__nlCloudSync || !window.__nlCloudSync.getUid()) return;

      const pacote = coletarPacoteSincronizacao();
      const assinaturaAtual = JSON.stringify({
        p: pacote.storagePessoal,
        pac: pacote.storagePacientes,
        g: pacote.globaisUsuario
      });

      if (assinaturaAtual === ultimoSnapshotEnviado) return;

      try {
        const ok = await window.__nlCloudSync.salvarEstadoCompleto(pacote);
        if (ok) {
          ultimoSnapshotEnviado = assinaturaAtual;
          Object.keys(pacote.diasDiarioAtual).forEach((d) => {
            snapshotDiarioAnterior[d] = JSON.stringify(pacote.diasDiarioAtual[d]);
          });
        }
      } catch (erro) {
        console.warn('Falha temporária ao sincronizar dados com Firestore:', erro);
      }
    }

    function agendarSyncNuvem() {
      if (aplicandoDadosDaNuvem) return;
      clearTimeout(timerDebounceSync);
      timerDebounceSync = setTimeout(executarEnvioNuvem, 900);
    }

    // Intercepta alterações no localStorage feitas pelo app após o isolamento de contexto
    const setItemAnterior = Storage.prototype.setItem;
    Storage.prototype.setItem = function (chave, valor) {
      setItemAnterior.apply(this, arguments);
      agendarSyncNuvem();
    };

    const removeItemAnterior = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (chave) {
      removeItemAnterior.apply(this, arguments);
      agendarSyncNuvem();
    };

    // Garante envio imediato ao minimizar/fechar o navegador ou app no celular
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && timerDebounceSync) {
        clearTimeout(timerDebounceSync);
        timerDebounceSync = null;
        executarEnvioNuvem();
      }
    });

    // Restaura dados vindos do Firestore quando o usuário faz login ou troca de dispositivo
    window.addEventListener('dadosNuvemCarregados', (e) => {
      const dados = e.detail;
      if (!dados) return;

      aplicandoDadosDaNuvem = true;
      try {
        const pessoal = dados.storagePessoal || {};
        Object.keys(pessoal).forEach((k) => {
          if (typeof pessoal[k] === 'string') rawSetItem(k, pessoal[k]);
        });

        const pacientes = dados.storagePacientes || {};
        Object.keys(pacientes).forEach((k) => {
          if (typeof pacientes[k] === 'string') rawSetItem(k, pacientes[k]);
        });

        const globais = dados.globaisUsuario || {};
        Object.keys(globais).forEach((k) => {
          if (typeof globais[k] === 'string') rawSetItem(k, globais[k]);
        });

        // Atualiza baseline para não reenviar o que acabou de baixar
        const pacoteAtual = coletarPacoteSincronizacao();
        ultimoSnapshotEnviado = JSON.stringify({
          p: pacoteAtual.storagePessoal,
          pac: pacoteAtual.storagePacientes,
          g: pacoteAtual.globaisUsuario
        });
        Object.keys(pacoteAtual.diasDiarioAtual).forEach((d) => {
          snapshotDiarioAnterior[d] = JSON.stringify(pacoteAtual.diasDiarioAtual[d]);
        });

        // Re-renderiza o Diário, Orçamento Semanal e Metas na tela com os dados da nuvem
     if (typeof carregarDiaNoDiario === 'function') {
       carregarDiaNoDiario(dataAtivaDiario);
     }
     if (typeof renderizarTabelaOrcamentoSemanal === 'function') {
       renderizarTabelaOrcamentoSemanal();
     }
     if (typeof atualizarBarraOrcamentoNoPlanejamento === 'function') {
       atualizarBarraOrcamentoNoPlanejamento();
     }
      } finally {
        aplicandoDadosDaNuvem = false;
      }
    });
  })();
  // =========================================================
  // INTERFACE DE CONEXÃO EM TEMPO REAL, LAYOUT E CRN (NUTRI)
  // =========================================================
  (function inicializarConexaoTempoRealNutri() {
    if (window.__nlConexaoNutriUiAtiva) return;
    window.__nlConexaoNutriUiAtiva = true;

    let unsubPacientesConectados = null;
    let unsubDiarioPacienteAtivo = null;
    let unsubPerfilPacienteAtivo = null;
    let pacienteCloudAtivoUid = null;
    let aoVivoAtivo = false;
    let dataObservadaAtual = '';
    let aplicandoRemotoNutri = false;
    let listaPacientesCloudCache = [];
    let nutriEncontradoPreview = null;

    function normalizarTextoSimples(txt) {
      return String(txt || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function injetarEstilosConexaoNutri() {
      if (document.getElementById('nl-conexao-nutri-styles')) return;
      const st = document.createElement('style');
      st.id = 'nl-conexao-nutri-styles';
      st.textContent = `
        /* 1. Corrige largura da tabela do Diário no Prontuário para não cortar "Alimentos" */
        #nutri-hospedeiro-diario-paciente,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes .tabela-refeicoes-wrap,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes .table-responsive,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes > div {
          max-width: 100%;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes table {
          width: 100% !important;
          table-layout: auto !important;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes th,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes td {
          padding-left: 6px !important;
          padding-right: 6px !important;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes td:first-child {
          white-space: normal !important;
          min-width: 112px;
          max-width: 145px;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes td:first-child > div,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes .refeicao-col-nome {
          display: flex !important;
          flex-wrap: wrap !important;
          align-items: center;
          gap: 4px !important;
        }
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes td:last-child,
        #nutri-hospedeiro-diario-paciente #card-diario-refeicoes th:last-child {
          white-space: nowrap !important;
          text-align: right;
          padding-right: 8px !important;
        }

        /* 2. Gaveta expansível e ocultável do Código App */
        .nl-conn-drawer {
          background: #161b18;
          border: 1px solid #26302a;
          border-radius: 14px;
          padding: 16px 20px;
          margin-bottom: 16px;
        }
        .nl-conn-topo {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .nl-conn-badge-live {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 0.78rem;
          font-weight: 700;
          background: rgba(16, 185, 129, 0.14);
          color: #34d399;
          border: 1px solid rgba(16, 185, 129, 0.35);
        }
        .nl-conn-codigo-pill {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          background: #0f1311;
          border: 1px dashed #10b981;
          padding: 7px 14px;
          border-radius: 10px;
          font-family: monospace;
          font-size: 1.02rem;
          font-weight: 700;
          color: #34d399;
        }
        .nl-conn-grid-pacs {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: 10px;
          margin-top: 12px;
        }
        .nl-conn-pac-card {
          background: #101412;
          border: 1px solid #28332c;
          border-radius: 10px;
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .nl-conn-pac-header {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .nl-conn-avatar {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          object-fit: cover;
          border: 2px solid #10b981;
          background: #1e2621;
          flex-shrink: 0;
        }

        /* 3. Barra enxuta dos 4 botões do Diário no Prontuário */
        .nl-barra-4-botoes-prontuario {
          display: flex !important;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px !important;
        }
        .nl-btn-ao-vivo-prontuario {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 14px;
          border-radius: 8px;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
          border: 1px solid #334139;
          background: #141916;
          color: #cbd5e1;
          transition: all 0.2s ease;
        }
        .nl-btn-ao-vivo-prontuario:hover {
          border-color: #10b981;
          color: #f3f4f6;
        }
        .nl-btn-ao-vivo-prontuario.ativo {
          background: rgba(16, 185, 129, 0.18);
          border-color: #10b981;
          color: #34d399;
        }
        .nl-dot-live {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #64748b;
          display: inline-block;
        }
        .nl-btn-ao-vivo-prontuario.ativo .nl-dot-live {
          background: #10b981;
          box-shadow: 0 0 8px #10b981;
        }
        .nl-barra-aovivo-prontuario {
          background: linear-gradient(90deg, rgba(16,185,129,0.18), rgba(6,78,59,0.22));
          border: 1px solid #10b981;
          color: #a7f3d0;
          padding: 10px 14px;
          border-radius: 10px;
          margin-bottom: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          font-size: 0.85rem;
        }
        .nl-banner-prescrito-nutri {
          background: linear-gradient(90deg, rgba(16,185,129,0.16), rgba(5,150,105,0.08));
          border: 1px solid rgba(16,185,129,0.35);
          color: #6ee7b7;
          padding: 8px 14px;
          border-radius: 10px;
          font-size: 0.85rem;
          font-weight: 600;
          margin-bottom: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
      `;
      document.head.appendChild(st);
    }

    // ---------------------------------------------------------
    // A. AJUSTA PREDEFINIÇÕES DE "MEUS DADOS / CRN (PDF)"
    // ---------------------------------------------------------
    function limparPredefinicoesCrnProfissional() {
      const tabNutri = document.getElementById('tab-nutricionista');
      if (!tabNutri) return;

      const chaveCrn = window.KEY_DADOS_PROFISSIONAL || 'nutricao_dados_profissional_crn_v1';
      let dadosSalvos = null;
      try {
        dadosSalvos = JSON.parse(rawGetItem(chaveCrn) || 'null');
      } catch (_) {}

      // Remove predefinições antigas salvas automaticamente se ainda forem as padrão
      if (dadosSalvos && typeof dadosSalvos === 'object') {
        let mudou = false;
        if (dadosSalvos.nome === 'Dr. Izaquil Júnior' || dadosSalvos.nomeProfissional === 'Dr. Izaquil Júnior') {
          dadosSalvos.nome = '';
          dadosSalvos.nomeProfissional = '';
          mudou = true;
        }
        if (dadosSalvos.crn === 'CRN-3 Ativo' || dadosSalvos.registroCrn === 'CRN-3 Ativo') {
          dadosSalvos.crn = '';
          dadosSalvos.registroCrn = '';
          mudou = true;
        }
        if (dadosSalvos.especialidade === 'Nutrição Clínica & Esportiva') {
          dadosSalvos.especialidade = '';
          mudou = true;
        }
        if (mudou) {
          rawSetItem(chaveCrn, JSON.stringify(dadosSalvos));
        }
      }

      const inputs = Array.from(tabNutri.querySelectorAll('input'));
      inputs.forEach((inp) => {
        const val = (inp.value || '').trim();
        const ph = (inp.placeholder || '').trim();
        const labelTxt = normalizarTextoSimples(
          inp.closest('div')?.querySelector('label')?.textContent || inp.name || inp.id || ''
        );

        if (labelTxt.includes('nome profissional') || val === 'Dr. Izaquil Júnior') {
          inp.placeholder = 'Nome';
          if (val === 'Dr. Izaquil Júnior') inp.value = '';
        } else if (labelTxt.includes('registro crn') || labelTxt.includes('crn') || val === 'CRN-3 Ativo') {
          inp.placeholder = 'CRN ATIVO';
          if (val === 'CRN-3 Ativo') inp.value = '';
        } else if (labelTxt.includes('especialidade') || val === 'Nutrição Clínica & Esportiva') {
          inp.placeholder = 'Especialidade';
          if (val === 'Nutrição Clínica & Esportiva') inp.value = '';
        } else if (labelTxt.includes('contato') || ph.includes('99999')) {
          inp.placeholder = 'Contato / WhatsApp / Rede Social';
        }
      });
    }

    // ---------------------------------------------------------
    // B. BOTÃO EXPANSÍVEL "CÓDIGO APP" AO LADO DE "MEUS DADOS / CRN"
    // ---------------------------------------------------------
    function montarBotaoEGavetaCodigoApp() {
      const tabNutri = document.getElementById('tab-nutricionista');
      if (!tabNutri) return;

      // Remove o quadro grande antigo do topo caso exista
      document.getElementById('painel-nutri-pacientes-conectados')?.remove();

      const btnCrn = Array.from(tabNutri.querySelectorAll('button')).find((b) =>
        normalizarTextoSimples(b.textContent).includes('meus dados / crn')
      );
      if (!btnCrn) return;

      const barraTopo = btnCrn.closest('.nl-nutri-pro-bar, div[style*="justify-content"]') || btnCrn.parentElement?.parentElement;

      if (!document.getElementById('btn-toggle-codigo-app-nutri')) {
        const btnCodigo = document.createElement('button');
        btnCodigo.type = 'button';
        btnCodigo.id = 'btn-toggle-codigo-app-nutri';
        btnCodigo.className = btnCrn.className || 'nl-btn nl-btn-neutro';
        btnCodigo.innerHTML = '📡 Código App';
        btnCrn.insertAdjacentElement('beforebegin', btnCodigo);

        btnCodigo.addEventListener('click', () => {
          const gaveta = document.getElementById('gaveta-codigo-app-nutri');
          if (!gaveta) return;
          const vaiAbrir = gaveta.classList.contains('hidden');
          gaveta.classList.toggle('hidden', !vaiAbrir);
          btnCodigo.classList.toggle('active', vaiAbrir);
        });
      }

      if (!document.getElementById('gaveta-codigo-app-nutri')) {
        const gaveta = document.createElement('div');
        gaveta.id = 'gaveta-codigo-app-nutri';
        gaveta.className = 'nl-conn-drawer hidden';
        gaveta.innerHTML = `
          <div class="nl-conn-topo">
            <div>
              <strong style="color:#f3f4f6; font-size:0.95rem;">📡 Conexão em Tempo Real com o App do Paciente</strong>
              <p style="margin:3px 0 0; font-size:0.82rem; color:#9ca3af;">Envie seu código para o paciente inserir na aba <strong>Segurança</strong> do app. Depois abra a ficha dele em <strong>Meus Pacientes</strong> e clique em <strong>Ao Vivo</strong>.</p>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <div class="nl-conn-codigo-pill">
                <span id="nutri-meu-codigo-vinculo">Gerando...</span>
                <button type="button" id="btn-copiar-codigo-nutri" class="nl-btn nl-btn-verde" style="padding:4px 10px; font-size:0.78rem;">Copiar</button>
              </div>
              <button type="button" id="btn-fechar-gaveta-codigo-app" class="nl-btn nl-btn-neutro" style="padding:6px 10px; font-size:0.8rem;">✕</button>
            </div>
          </div>
          <div id="lista-pacientes-conectados-grid" class="nl-conn-grid-pacs"></div>
        `;

        if (barraTopo && barraTopo.parentElement) {
          barraTopo.insertAdjacentElement('afterend', gaveta);
        } else {
          tabNutri.insertBefore(gaveta, tabNutri.firstChild);
        }

        document.getElementById('btn-fechar-gaveta-codigo-app')?.addEventListener('click', () => {
          gaveta.classList.add('hidden');
          document.getElementById('btn-toggle-codigo-app-nutri')?.classList.remove('active');
        });

        document.getElementById('btn-copiar-codigo-nutri')?.addEventListener('click', async () => {
          const codigo = document.getElementById('nutri-meu-codigo-vinculo')?.textContent || '';
          if (!codigo || codigo.includes('...')) return;
          try {
            await navigator.clipboard.writeText(codigo);
            const btn = document.getElementById('btn-copiar-codigo-nutri');
            btn.textContent = '✓ Copiado!';
            setTimeout(() => {
              btn.textContent = 'Copiar';
            }, 2000);
          } catch (_) {
            window.prompt('Copie seu código de nutricionista:', codigo);
          }
        });
      }
    }

    // ---------------------------------------------------------
    // C. BARRA ENXUTA COM APENAS 4 BOTÕES NO DIÁRIO DO PRONTUÁRIO
    // ---------------------------------------------------------
    function obterContextoStoragePacienteAtual() {
      if (window.__forcarContextoStorage) return window.__forcarContextoStorage;
      const info = obterPacienteAbertoNoProntuario();
      if (info?.pacCloud?.uid) return `pac_cloud_${info.pacCloud.uid}`;
      if (info?.pacLocal?.id) return `pac_${info.pacLocal.id}`;
      return 'pessoal';
    }

    // Técnica Dietética: converte Peso Pronto -> Peso Líquido Cru (/ icCoccao) -> Peso Bruto Mercado (* fc)
    function obterFatoresTecnicaDietetica(nomeAlimento) {
      const n = normalizarTextoSimples(nomeAlimento);

      // Ovos
      if (n.includes('ovo')) {
        const ehCozidoOuMexido = n.includes('cozido') || n.includes('mexido') || n.includes('omelete') || n.includes('frito');
        return { fc: 1.12, icCoccao: ehCozidoOuMexido ? 0.90 : 1.00, preco: 0.85, unidade: 'un', gramasPorUn: 50 };
      }

      // Carnes, Aves e Peixes
      if (n.includes('frango') || n.includes('peito')) {
        const ehPronto = n.includes('grelhado') || n.includes('cozido') || n.includes('desfiado') || n.includes('assado') || n.includes('frito');
        return { fc: 1.05, icCoccao: ehPronto ? (n.includes('desfiado') ? 0.75 : 0.72) : 1.00, preco: 22.90, unidade: 'kg' };
      }
      if (n.includes('patinho') || n.includes('carne') || n.includes('alcatra') || n.includes('acem') || n.includes('coxao') || n.includes('file') || n.includes('bife') || n.includes('moida') || n.includes('moido')) {
        const ehPronto = n.includes('grelhado') || n.includes('grelhada') || n.includes('cozido') || n.includes('cozida') || n.includes('assado') || n.includes('refogado') || n.includes('refogada');
        return { fc: 1.04, icCoccao: ehPronto ? 0.70 : 1.00, preco: 39.90, unidade: 'kg' };
      }
      if (n.includes('tilapia') || n.includes('peixe') || n.includes('salmao') || n.includes('merluza') || n.includes('atum')) {
        const ehPronto = n.includes('grelhado') || n.includes('grelhada') || n.includes('cozido') || n.includes('assado');
        return { fc: 1.05, icCoccao: ehPronto ? 0.75 : 1.00, preco: 44.90, unidade: 'kg' };
      }

      // Cereais, Leguminosas e Massas
      if (n.includes('arroz')) {
        const ehCozido = n.includes('cozido') || n.includes('pronto');
        const ehIntegral = n.includes('integral');
        return { fc: 1.00, icCoccao: ehCozido ? (ehIntegral ? 2.60 : 2.50) : 1.00, preco: ehIntegral ? 8.50 : 6.50, unidade: 'kg' };
      }
      if (n.includes('feijao') || n.includes('lentilha') || n.includes('grao de bico') || n.includes('ervilha')) {
        const ehCozido = n.includes('cozido') || n.includes('cozida') || n.includes('pronto');
        return { fc: 1.00, icCoccao: ehCozido ? 2.20 : 1.00, preco: 8.50, unidade: 'kg' };
      }
      if (n.includes('macarrao') || n.includes('espaguete') || n.includes('massa')) {
        const ehCozido = n.includes('cozido') || n.includes('cozida');
        return { fc: 1.00, icCoccao: ehCozido ? 2.30 : 1.00, preco: 7.50, unidade: 'kg' };
      }
      if (n.includes('aveia') || n.includes('granola') || n.includes('cuscuz') || n.includes('tapioca')) {
        const ehPronto = n.includes('cozido') || n.includes('hidratado');
        return { fc: 1.00, icCoccao: ehPronto ? 1.80 : 1.00, preco: 14.00, unidade: 'kg' };
      }
      if (n.includes('pao')) {
        return { fc: 1.00, icCoccao: 1.00, preco: 16.00, unidade: 'kg' };
      }

      // Tubérculos e Raízes
      if (n.includes('batata doce')) {
        const ehPronta = n.includes('cozida') || n.includes('assada');
        return { fc: 1.18, icCoccao: ehPronta ? (n.includes('assada') ? 0.82 : 0.96) : 1.00, preco: 6.50, unidade: 'kg' };
      }
      if (n.includes('batata')) {
        const ehPronta = n.includes('cozida') || n.includes('assada') || n.includes('pure');
        return { fc: 1.15, icCoccao: ehPronta ? 0.95 : 1.00, preco: 5.90, unidade: 'kg' };
      }
      if (n.includes('mandioca') || n.includes('aipim') || n.includes('macaxeira')) {
        const ehCozida = n.includes('cozida') || n.includes('cozido');
        return { fc: 1.35, icCoccao: ehCozida ? 1.05 : 1.00, preco: 7.50, unidade: 'kg' };
      }

      // Hortaliças e Verduras
      if (n.includes('brocolis') || n.includes('couve-flor') || n.includes('couve flor')) {
        const ehCozido = n.includes('cozido') || n.includes('cozida') || n.includes('vapor');
        return { fc: 1.45, icCoccao: ehCozido ? 0.92 : 1.00, preco: 12.00, unidade: 'kg' };
      }
      if (n.includes('alface') || n.includes('rucula') || n.includes('agriao') || n.includes('espinafre') || n.includes('couve')) {
        const ehRefogada = n.includes('refogada') || n.includes('cozida');
        return { fc: 1.25, icCoccao: ehRefogada ? 0.75 : 1.00, preco: 10.00, unidade: 'kg' };
      }
      if (n.includes('cenoura') || n.includes('abobrinha') || n.includes('chuchu') || n.includes('beterraba') || n.includes('vagem')) {
        const ehCozida = n.includes('cozida') || n.includes('cozido');
        return { fc: 1.18, icCoccao: ehCozida ? 0.92 : 1.00, preco: 6.90, unidade: 'kg' };
      }
      if (n.includes('tomate') || n.includes('pepino') || n.includes('cebola') || n.includes('pimentao')) {
        return { fc: 1.12, icCoccao: 1.00, preco: 7.90, unidade: 'kg' };
      }

      // Frutas
      if (n.includes('banana')) {
        return { fc: 1.48, icCoccao: 1.00, preco: 6.90, unidade: 'kg' };
      }
      if (n.includes('laranja') || n.includes('mexerica') || n.includes('tangerina')) {
        return { fc: 1.42, icCoccao: 1.00, preco: 5.50, unidade: 'kg' };
      }
      if (n.includes('mamao') || n.includes('melao') || n.includes('melancia') || n.includes('abacaxi') || n.includes('manga')) {
        return { fc: 1.50, icCoccao: 1.00, preco: 6.50, unidade: 'kg' };
      }
      if (n.includes('maca') || n.includes('pera') || n.includes('morango') || n.includes('uva')) {
        return { fc: 1.14, icCoccao: 1.00, preco: 11.90, unidade: 'kg' };
      }
      if (n.includes('abacate')) {
        return { fc: 1.45, icCoccao: 1.00, preco: 9.90, unidade: 'kg' };
      }

      // Laticínios, Óleos e Suplementos
      if (n.includes('leite')) return { fc: 1.00, icCoccao: 1.00, preco: 5.50, unidade: 'L' };
      if (n.includes('iogurte')) return { fc: 1.00, icCoccao: 1.00, preco: 14.00, unidade: 'kg' };
      if (n.includes('requeijao')) return { fc: 1.00, icCoccao: 1.00, preco: 28.00, unidade: 'kg' };
      if (n.includes('queijo') || n.includes('mussarela') || n.includes('ricota') || n.includes('cottage')) {
        return { fc: 1.00, icCoccao: 1.00, preco: 42.00, unidade: 'kg' };
      }
      if (n.includes('azeite')) return { fc: 1.00, icCoccao: 1.00, preco: 68.00, unidade: 'L' };
      if (n.includes('manteiga') || n.includes('pasta de amendoim')) return { fc: 1.00, icCoccao: 1.00, preco: 32.00, unidade: 'kg' };
      if (n.includes('whey')) return { fc: 1.00, icCoccao: 1.00, preco: 120.00, unidade: 'kg' };
      if (n.includes('creatina')) return { fc: 1.00, icCoccao: 1.00, preco: 110.00, unidade: 'kg' };

      return { fc: 1.00, icCoccao: 1.00, preco: 18.00, unidade: 'kg' };
    }

    function extrairItensDoDiarioAtivo() {
      const mapaItens = new Map();
      const refeicoes = Array.isArray(estadoRefeicoes) ? estadoRefeicoes : [];

      refeicoes.forEach((ref) => {
        const listaAlimentos = ref.alimentos || ref.itens || [];
        listaAlimentos.forEach((al) => {
          const nome = (al.nome || al.alimento || '').trim();
          if (!nome) return;
          const gramasPronto = parseFloat(al.gramas ?? al.quantidade ?? al.peso ?? 0) || 0;
          if (gramasPronto <= 0) return;

          const chave = normalizarTextoSimples(nome);
          if (mapaItens.has(chave)) {
            mapaItens.get(chave).gramasDia += gramasPronto;
          } else {
            const td = obterFatoresTecnicaDietetica(nome);
            mapaItens.set(chave, {
              nome,
              gramasDia: gramasPronto,
              fc: td.fc,
              icCoccao: td.icCoccao,
              precoUnitario: td.preco,
              unidade: td.unidade,
              gramasPorUn: td.gramasPorUn || 1000
            });
          }
        });
      });

      return Array.from(mapaItens.values());
    }

    function carregarConfigCustoPaciente() {
      const ctx = obterContextoStoragePacienteAtual();
      const chave = `v3_iso__${ctx}__custo_dieta_mensal_v1`;
      try {
        const salvo = JSON.parse(rawGetItem(chave) || 'null');
        if (salvo && Array.isArray(salvo.itens)) {
          // Migra itens antigos que ainda não tinham FC e Índice de Cocção
          salvo.itens = salvo.itens.map((it) => {
            if (it.fc === undefined || it.icCoccao === undefined) {
              const td = obterFatoresTecnicaDietetica(it.nome);
              return {
                ...it,
                fc: it.fc ?? td.fc,
                icCoccao: it.icCoccao ?? td.icCoccao
              };
            }
            return it;
          });
          return salvo;
        }
      } catch (_) {}
      return {
        itens: extrairItensDoDiarioAtivo(),
        incluirNoPdf: true
      };
    }

    function salvarConfigCustoPaciente(dados) {
      const ctx = obterContextoStoragePacienteAtual();
      const chave = `v3_iso__${ctx}__custo_dieta_mensal_v1`;
      rawSetItem(chave, JSON.stringify(dados));
      injetarListaComprasNaPrescricaoPdf();
    }

    function calcularTotaisCustoDieta(itens) {
      let custoDia = 0;
      const linhas = (itens || []).map((item) => {
        const gProntoDia = parseFloat(item.gramasDia) || 0;
        const fc = Math.max(0.1, parseFloat(item.fc) || 1);
        const icCoccao = Math.max(0.1, parseFloat(item.icCoccao) || 1);
        const preco = parseFloat(item.precoUnitario) || 0;

        // 1. Peso Líquido Cru (remove efeito de absorção/perda de água na cocção)
        const gLiquidoCruDia = gProntoDia / icCoccao;
        // 2. Peso Bruto de Compra no Mercado (aplica perda na limpeza / casca / aparas)
        const gBrutoCruDia = gLiquidoCruDia * fc;

        const gCruSem = gBrutoCruDia * 7;
        const gCruMes = gBrutoCruDia * 30;

        let qtdSemFormatada = `${(gCruSem / 1000).toFixed(2)} kg`;
        let qtdMesFormatada = `${(gCruMes / 1000).toFixed(2)} kg`;
        let custoItemMes = (gCruMes / 1000) * preco;

        if (item.unidade === 'un') {
          const gUn = item.gramasPorUn || 50;
          const unSem = Math.ceil(gLiquidoCruDia * 7 / gUn);
          const unMes = Math.ceil(gLiquidoCruDia * 30 / gUn);
          qtdSemFormatada = `${unSem} un`;
          qtdMesFormatada = `${unMes} un`;
          custoItemMes = unMes * preco;
        } else if (item.unidade === 'L') {
          qtdSemFormatada = `${(gCruSem / 1000).toFixed(2)} L`;
          qtdMesFormatada = `${(gCruMes / 1000).toFixed(2)} L`;
          custoItemMes = (gCruMes / 1000) * preco;
        }

        custoDia += custoItemMes / 30;
        return {
          ...item,
          fc,
          icCoccao,
          gLiquidoCruDia,
          gBrutoCruDia,
          qtdSemFormatada,
          qtdMesFormatada,
          custoItemMes
        };
      });

      return {
        linhas,
        custoDia,
        custoSemana: custoDia * 7,
        custoMes: custoDia * 30
      };
    }

    function fecharPainelCustoDietaPaciente() {
      const painel = document.getElementById('painel-custo-dieta-prontuario');
      const btnCusto = document.getElementById('btn-custo-dieta-prontuario');
      const hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');

      if (painel) painel.classList.add('hidden');
      if (btnCusto) {
        btnCusto.classList.remove('active', 'ativo');
        btnCusto.style.borderColor = '#334139';
        btnCusto.style.color = '#cbd5e1';
      }
      if (hospedeiro) hospedeiro.classList.remove('hidden');
    }

    function abrirPainelCustoDietaPaciente() {
      const hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');
      if (!hospedeiro || !hospedeiro.parentElement) return;

      const btnCusto = document.getElementById('btn-custo-dieta-prontuario');
      const painelExistente = document.getElementById('painel-custo-dieta-prontuario');

      if (painelExistente && !painelExistente.classList.contains('hidden')) {
        fecharPainelCustoDietaPaciente();
        return;
      }

      hospedeiro.classList.add('hidden');
      if (btnCusto) {
        btnCusto.classList.add('active');
        btnCusto.style.borderColor = '#10b981';
        btnCusto.style.color = '#34d399';
      }

      let painel = painelExistente;
      if (!painel) {
        painel = document.createElement('div');
        painel.id = 'painel-custo-dieta-prontuario';
        painel.className = 'nl-conn-drawer';
        painel.style.marginTop = '12px';
        hospedeiro.insertAdjacentElement('afterend', painel);
      }
      painel.classList.remove('hidden');

      let estadoCusto = carregarConfigCustoPaciente();
      if (!estadoCusto.itens.length) {
        estadoCusto.itens = extrairItensDoDiarioAtivo();
      }

      function renderizarConteudoCusto() {
        const calc = calcularTotaisCustoDieta(estadoCusto.itens);
        const linhasHtml = calc.linhas.length
          ? calc.linhas
              .map(
                (it, idx) => `
              <tr data-idx="${idx}" style="border-bottom:1px solid #222b26;">
                <td style="padding:8px 6px;">
                  <input type="text" class="inp-custo-nome" value="${it.nome.replace(/"/g, '&quot;')}" style="width:100%; min-width:135px; padding:6px 8px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#f3f4f6;">
                </td>
                <td style="padding:8px 6px; white-space:nowrap;">
                  <input type="number" class="inp-custo-gramas" value="${Math.round(it.gramasDia)}" min="0" step="5" style="width:68px; padding:6px 6px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#f3f4f6;">
                  <span style="font-size:0.75rem; color:#9ca3af;">g</span>
                </td>
                <td style="padding:8px 6px; white-space:nowrap;">
                  <input type="number" class="inp-custo-fc" value="${Number(it.fc).toFixed(2)}" min="0.5" max="3" step="0.05" title="Fator de Correção (perda de casca/limpeza)" style="width:62px; padding:6px 5px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#fbbf24;">
                </td>
                <td style="padding:8px 6px; white-space:nowrap;">
                  <input type="number" class="inp-custo-ic" value="${Number(it.icCoccao).toFixed(2)}" min="0.3" max="4" step="0.05" title="Índice de Cocção (peso pronto / peso cru)" style="width:62px; padding:6px 5px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#60a5fa;">
                </td>
                <td style="padding:8px 6px; color:#a7f3d0; font-weight:600; font-size:0.83rem; white-space:nowrap;">
                  ${Math.round(it.gBrutoCruDia)} g
                </td>
                <td style="padding:8px 6px; color:#9ca3af; font-size:0.83rem; white-space:nowrap;">${it.qtdSemFormatada}</td>
                <td style="padding:8px 6px; color:#cbd5e1; font-size:0.83rem; white-space:nowrap;">${it.qtdMesFormatada}</td>
                <td style="padding:8px 6px; white-space:nowrap;">
                  <div style="display:inline-flex; align-items:center; gap:3px;">
                    <span style="color:#9ca3af; font-size:0.78rem;">R$</span>
                    <input type="number" class="inp-custo-preco" value="${Number(it.precoUnitario).toFixed(2)}" min="0" step="0.5" style="width:72px; padding:6px 5px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#f3f4f6;">
                    <select class="sel-custo-unid" style="padding:6px 3px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#9ca3af;">
                      <option value="kg" ${it.unidade === 'kg' ? 'selected' : ''}>/kg</option>
                      <option value="un" ${it.unidade === 'un' ? 'selected' : ''}>/un</option>
                      <option value="L" ${it.unidade === 'L' ? 'selected' : ''}>/L</option>
                    </select>
                  </div>
                </td>
                <td style="padding:8px 6px; font-weight:700; color:#34d399; white-space:nowrap;">R$ ${it.custoItemMes.toFixed(2).replace('.', ',')}</td>
                <td style="padding:8px 6px; text-align:center;">
                  <button type="button" class="btn-rem-custo-item" style="background:transparent; border:none; color:#f87171; cursor:pointer; font-size:1rem;" title="Remover item">✕</button>
                </td>
              </tr>`
              )
              .join('')
          : `<tr><td colspan="10" style="padding:16px; text-align:center; color:#9ca3af;">Nenhum alimento no diário deste dia ainda. Adicione alimentos no diário ou clique em <strong>+ Adicionar Item</strong>.</td></tr>`;

        painel.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
            <div>
              <h3 style="margin:0; color:#f3f4f6; font-size:1.05rem;">🛒 Calculadora de Custo da Dieta & Lista de Compras (Peso Cru)</h3>
              <p style="margin:3px 0 0; font-size:0.82rem; color:#9ca3af;">Converte automaticamente o peso pronto consumido para <strong>peso bruto cru de mercado</strong> considerando perda na limpeza (<strong>FC</strong>) e modificação por cocção (<strong>IC</strong>).</p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="btn-importar-diario-custo" class="nl-btn nl-btn-neutro" style="padding:6px 12px; font-size:0.82rem;">🔄 Recalcular do Diário</button>
              <button type="button" id="btn-add-item-custo" class="nl-btn nl-btn-verde" style="padding:6px 12px; font-size:0.82rem;">+ Adicionar Item</button>
            </div>
          </div>

          <div style="overflow-x:auto; border:1px solid #26302a; border-radius:10px; margin-bottom:16px;">
            <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
              <thead>
                <tr style="background:#101412; color:#9ca3af; text-align:left; border-bottom:1px solid #26302a;">
                  <th style="padding:9px 6px;">Alimento</th>
                  <th style="padding:9px 6px;">Pronto/Dia</th>
                  <th style="padding:9px 6px;" title="Fator de Correção (perda na limpeza/casca)">FC</th>
                  <th style="padding:9px 6px;" title="Índice de Cocção (peso pronto / peso cru)">Cocção</th>
                  <th style="padding:9px 6px;" title="Peso Bruto Cru a comprar por dia">Cru/Dia</th>
                  <th style="padding:9px 6px;">Semanal (Cru)</th>
                  <th style="padding:9px 6px;">Mensal (Cru)</th>
                  <th style="padding:9px 6px;">Preço Cru</th>
                  <th style="padding:9px 6px;">Custo/Mês</th>
                  <th style="padding:9px 6px; text-align:center;">Ação</th>
                </tr>
              </thead>
              <tbody>${linhasHtml}</tbody>
            </table>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px; margin-bottom:16px;">
            <div style="background:#101412; border:1px solid #26302a; border-radius:10px; padding:12px;">
              <span style="display:block; font-size:0.78rem; color:#9ca3af;">Investimento Diário (Cru)</span>
              <strong style="font-size:1.15rem; color:#f3f4f6;">R$ ${calc.custoDia.toFixed(2).replace('.', ',')}</strong>
            </div>
            <div style="background:#101412; border:1px solid #26302a; border-radius:10px; padding:12px;">
              <span style="display:block; font-size:0.78rem; color:#9ca3af;">Lista Semanal (7 dias)</span>
              <strong style="font-size:1.15rem; color:#6ee7b7;">R$ ${calc.custoSemana.toFixed(2).replace('.', ',')}</strong>
            </div>
            <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; border-radius:10px; padding:12px;">
              <span style="display:block; font-size:0.78rem; color:#a7f3d0;">Custo Mensal Estimado (30d)</span>
              <strong style="font-size:1.25rem; color:#34d399;">R$ ${calc.custoMes.toFixed(2).replace('.', ',')}</strong>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; padding-top:10px; border-top:1px solid #26302a;">
            <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; color:#e5e7eb; font-size:0.88rem; font-weight:600;">
              <input type="checkbox" id="chk-incluir-custo-pdf" ${estadoCusto.incluirNoPdf !== false ? 'checked' : ''} style="width:17px; height:17px; accent-color:#10b981;">
              Incluir Lista de Compras (Peso Cru) e Custo Mensal na Prescrição PDF
            </label>
            <button type="button" id="btn-ir-prescricao-com-custo" class="nl-btn nl-btn-verde">📄 Aplicar e Abrir Prescrição PDF</button>
          </div>
        `;

        salvarConfigCustoPaciente(estadoCusto);

        painel.querySelectorAll('tbody tr[data-idx]').forEach((tr) => {
          const idx = Number(tr.getAttribute('data-idx'));
          tr.querySelector('.inp-custo-nome')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].nome = ev.target.value;
            const td = obterFatoresTecnicaDietetica(ev.target.value);
            estadoCusto.itens[idx].fc = td.fc;
            estadoCusto.itens[idx].icCoccao = td.icCoccao;
            estadoCusto.itens[idx].precoUnitario = td.preco;
            estadoCusto.itens[idx].unidade = td.unidade;
            renderizarConteudoCusto();
          });
          tr.querySelector('.inp-custo-gramas')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].gramasDia = parseFloat(ev.target.value) || 0;
            renderizarConteudoCusto();
          });
          tr.querySelector('.inp-custo-fc')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].fc = Math.max(0.1, parseFloat(ev.target.value) || 1);
            renderizarConteudoCusto();
          });
          tr.querySelector('.inp-custo-ic')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].icCoccao = Math.max(0.1, parseFloat(ev.target.value) || 1);
            renderizarConteudoCusto();
          });
          tr.querySelector('.inp-custo-preco')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].precoUnitario = parseFloat(ev.target.value) || 0;
            renderizarConteudoCusto();
          });
          tr.querySelector('.sel-custo-unid')?.addEventListener('change', (ev) => {
            estadoCusto.itens[idx].unidade = ev.target.value;
            if (ev.target.value === 'un' && !estadoCusto.itens[idx].gramasPorUn) {
              estadoCusto.itens[idx].gramasPorUn = 50;
            }
            renderizarConteudoCusto();
          });
          tr.querySelector('.btn-rem-custo-item')?.addEventListener('click', () => {
            estadoCusto.itens.splice(idx, 1);
            renderizarConteudoCusto();
          });
        });

        document.getElementById('btn-importar-diario-custo')?.addEventListener('click', () => {
          estadoCusto.itens = extrairItensDoDiarioAtivo();
          renderizarConteudoCusto();
        });

        document.getElementById('btn-add-item-custo')?.addEventListener('click', () => {
          estadoCusto.itens.push({
            nome: 'Novo Alimento',
            gramasDia: 100,
            fc: 1.00,
            icCoccao: 1.00,
            precoUnitario: 15.0,
            unidade: 'kg',
            gramasPorUn: 1000
          });
          renderizarConteudoCusto();
        });

        document.getElementById('chk-incluir-custo-pdf')?.addEventListener('change', (ev) => {
          estadoCusto.incluirNoPdf = ev.target.checked;
          salvarConfigCustoPaciente(estadoCusto);
        });

        document.getElementById('btn-ir-prescricao-com-custo')?.addEventListener('click', () => {
          salvarConfigCustoPaciente(estadoCusto);
          fecharPainelCustoDietaPaciente();
          document.getElementById('btn-atalho-prescricao-pdf')?.click();
        });
      }

      renderizarConteudoCusto();
    }

    function injetarListaComprasNaPrescricaoPdf() {
      const tabNutri = document.getElementById('tab-nutricionista');
      if (!tabNutri) return;

      const folhaPdf =
        document.getElementById('nutri-prescricao-folha') ||
        document.getElementById('prescricao-preview-box') ||
        tabNutri.querySelector('.prescricao-folha, .folha-prescricao, [id*="prescricao-preview"]');

      if (!folhaPdf) return;

      const existente = document.getElementById('nl-bloco-lista-compras-pdf');
      const estadoCusto = carregarConfigCustoPaciente();

      if (!estadoCusto.incluirNoPdf || !estadoCusto.itens || estadoCusto.itens.length === 0) {
        existente?.remove();
        return;
      }

      const calc = calcularTotaisCustoDieta(estadoCusto.itens);
      const linhasPdf = calc.linhas
        .map(
          (it) => `
          <tr>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2);">${it.nome}</td>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2); text-align:center;">${Math.round(it.gramasDia)} g pronto</td>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2); text-align:center;">${Math.round(it.gBrutoCruDia)} g cru</td>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2); text-align:center;">${it.qtdSemFormatada}</td>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2); text-align:center;">${it.qtdMesFormatada}</td>
            <td style="padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.2); text-align:right; font-weight:600;">R$ ${it.custoItemMes.toFixed(2).replace('.', ',')}</td>
          </tr>`
        )
        .join('');

      const bloco = existente || document.createElement('div');
      bloco.id = 'nl-bloco-lista-compras-pdf';
      bloco.style.cssText =
        'margin-top:18px; padding:14px 16px; border:1px solid rgba(16,185,129,0.35); border-radius:10px; background:rgba(16,185,129,0.05);';

      bloco.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <strong style="font-size:0.96rem; color:#10b981;">🛒 Lista de Compras (Peso Bruto Cru) & Estimativa de Custo</strong>
          <span style="font-size:0.84rem; font-weight:700; color:#34d399;">Semanal: R$ ${calc.custoSemana.toFixed(2).replace('.', ',')} • Mensal (30d): R$ ${calc.custoMes.toFixed(2).replace('.', ',')}</span>
        </div>
        <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
          <thead>
            <tr style="border-bottom:1px solid rgba(148,163,184,0.35); opacity:0.85;">
              <th style="padding:6px 8px; text-align:left;">Alimento</th>
              <th style="padding:6px 8px; text-align:center;">Consumo/Dia</th>
              <th style="padding:6px 8px; text-align:center;">Compra Cru/Dia</th>
              <th style="padding:6px 8px; text-align:center;">Semanal (Cru)</th>
              <th style="padding:6px 8px; text-align:center;">Mensal (Cru)</th>
              <th style="padding:6px 8px; text-align:right;">Custo Mensal Est.</th>
            </tr>
          </thead>
          <tbody>${linhasPdf}</tbody>
        </table>
      `;

      if (!existente) {
        folhaPdf.appendChild(bloco);
      }
    }

    function simplificarBotoesDiarioProntuario() {
      const tabNutri = document.getElementById('tab-nutricionista');
      if (!tabNutri) return;

      const botoes = Array.from(tabNutri.querySelectorAll('button'));

      const btnAmbos = botoes.find((b) => {
        const t = normalizarTextoSimples(b.textContent);
        return t.includes('ver diario') && t.includes('orcamento semanal');
      });

      const btnSoDiario = botoes.find((b) => {
        const t = normalizarTextoSimples(b.textContent);
        return (t.includes('diario alimentar') || t.includes('ver diario')) && !t.includes('orcamento');
      });

      const btnSoOrc = botoes.find((b) => {
        const t = normalizarTextoSimples(b.textContent);
        return t.includes('orcamento semanal') && !t.includes('diario');
      });

      const btnAvancarRedundante = botoes.find((b) =>
        normalizarTextoSimples(b.textContent).includes('avancar para prescricao')
      );

      const btnAba4Prescricao = botoes.find((b) => {
        const t = normalizarTextoSimples(b.textContent);
        return t.startsWith('4.') && t.includes('prescricao');
      });

      if (!btnSoDiario || !btnSoOrc) return;

      const barra = btnSoDiario.parentElement;
      if (barra && !barra.classList.contains('nl-barra-4-botoes-prontuario')) {
        barra.classList.add('nl-barra-4-botoes-prontuario');
      }

      if (btnAmbos && btnAmbos.style.display !== 'none') {
        const estavaAtivo =
          btnAmbos.classList.contains('active') || btnAmbos.classList.contains('ativo');
        btnAmbos.style.setProperty('display', 'none', 'important');
        if (estavaAtivo) {
          btnSoDiario.click();
        }
      }

      if (btnAvancarRedundante) {
        btnAvancarRedundante.style.setProperty('display', 'none', 'important');
      }

      const btnAba5 = botoes.find((b) => normalizarTextoSimples(b.textContent).startsWith('5.'));
      if (btnAba4Prescricao && btnAba5 && barra && barra.contains(btnAba4Prescricao)) {
        btnAba5.insertAdjacentElement('beforebegin', btnAba4Prescricao);
      }

      if (!btnSoDiario.dataset.nlRenomeado) {
        btnSoDiario.dataset.nlRenomeado = '1';
        btnSoDiario.innerHTML = '🥗 Ver Diário';
        btnSoDiario.addEventListener('click', fecharPainelCustoDietaPaciente);
      }
      if (!btnSoOrc.dataset.nlRenomeado) {
        btnSoOrc.dataset.nlRenomeado = '1';
        btnSoOrc.innerHTML = '📅 Ver Orçamento Semanal';
        btnSoOrc.addEventListener('click', fecharPainelCustoDietaPaciente);
      }

      let btnAoVivo = document.getElementById('btn-toggle-diario-ao-vivo');
      if (!btnAoVivo && barra) {
        btnAoVivo = document.createElement('button');
        btnAoVivo.type = 'button';
        btnAoVivo.id = 'btn-toggle-diario-ao-vivo';
        btnAoVivo.className = 'nl-btn-ao-vivo-prontuario';
        btnAoVivo.innerHTML = `<span class="nl-dot-live"></span><span id="txt-btn-diario-ao-vivo">${aoVivoAtivo ? 'Ao Vivo (Ativo)' : 'Ao Vivo'}</span>`;
        if (aoVivoAtivo) btnAoVivo.classList.add('ativo');

        btnAoVivo.addEventListener('click', () => {
          if (aoVivoAtivo) {
            desativarModoAoVivo(true);
            return;
          }
          const info = obterPacienteAbertoNoProntuario();
          if (!info) {
            alert('Abra a ficha de um paciente primeiro.');
            return;
          }
          if (info.pacCloud && info.pacCloud.uid) {
            ativarModoAoVivoParaPaciente(info.pacCloud);
          } else {
            abrirSeletorContaAppNoProntuario(info.pacLocal);
          }
        });
      }
      if (btnAoVivo && btnSoOrc.nextElementSibling !== btnAoVivo) {
        btnSoOrc.insertAdjacentElement('afterend', btnAoVivo);
      }

      let btnCusto = document.getElementById('btn-custo-dieta-prontuario');
      if (!btnCusto && barra) {
        btnCusto = document.createElement('button');
        btnCusto.type = 'button';
        btnCusto.id = 'btn-custo-dieta-prontuario';
        btnCusto.className = 'nl-btn-ao-vivo-prontuario';
        btnCusto.innerHTML = '🛒 Custo da Dieta';
        btnCusto.addEventListener('click', abrirPainelCustoDietaPaciente);
      }
      const ancoraCusto = btnAoVivo || btnSoOrc;
      if (btnCusto && ancoraCusto.nextElementSibling !== btnCusto) {
        ancoraCusto.insertAdjacentElement('afterend', btnCusto);
      }

      let btnPdfUnico = document.getElementById('btn-atalho-prescricao-pdf');
      if (!btnPdfUnico && barra) {
        btnPdfUnico = document.createElement('button');
        btnPdfUnico.type = 'button';
        btnPdfUnico.id = 'btn-atalho-prescricao-pdf';
        btnPdfUnico.className = 'nl-btn-ao-vivo-prontuario';
        btnPdfUnico.innerHTML = '📄 Prescrição PDF';
        btnPdfUnico.addEventListener('click', () => {
          fecharPainelCustoDietaPaciente();
          injetarListaComprasNaPrescricaoPdf();
          if (btnAba4Prescricao) {
            btnAba4Prescricao.click();
          } else if (btnAvancarRedundante) {
            btnAvancarRedundante.click();
          }
          setTimeout(injetarListaComprasNaPrescricaoPdf, 80);
        });
      }
      if (btnPdfUnico && btnCusto && btnCusto.nextElementSibling !== btnPdfUnico) {
        btnCusto.insertAdjacentElement('afterend', btnPdfUnico);
      }

      injetarListaComprasNaPrescricaoPdf();
    }

    // ---------------------------------------------------------
    // D. SINCRONIZAÇÃO DE PACIENTES E MODO AO VIVO (DIÁRIO + ORÇAMENTO)
    // ---------------------------------------------------------
    function sincronizarPacientesAppComMeusPacientes(listaCloud) {
      if (!Array.isArray(listaCloud)) return;
      const chaveLista = window.KEY_PACIENTES_NUTRI || 'nutricao_pacientes_cadastrados_v1';
      let atuais = [];
      try {
        atuais = JSON.parse(rawGetItem(chaveLista) || '[]');
        if (!Array.isArray(atuais)) atuais = [];
      } catch (_) {
        atuais = [];
      }

      let houveAlteracao = false;

      listaCloud.forEach((pacCloud) => {
        if (!pacCloud || !pacCloud.uid) return;
        const nomeCloud = (pacCloud.nomeExibicao || pacCloud.email?.split('@')[0] || 'Paciente App').trim();
        const emailCloud = (pacCloud.email || '').trim().toLowerCase();
        const kcalNum = parseFloat(pacCloud.dietaAtivaPerfil?.kcal ?? pacCloud.dietaAtivaPerfil?.metaKcal) || 2000;

        let existente = atuais.find((p) => p.cloudUid === pacCloud.uid);
        if (!existente && emailCloud) {
          existente = atuais.find((p) => (p.email || '').trim().toLowerCase() === emailCloud);
        }
        if (!existente) {
          existente = atuais.find((p) => normalizarTextoSimples(p.nome) === normalizarTextoSimples(nomeCloud));
        }

        if (existente) {
          if (existente.cloudUid !== pacCloud.uid) {
            existente.cloudUid = pacCloud.uid;
            houveAlteracao = true;
          }
          if (!existente.email && emailCloud) {
            existente.email = emailCloud;
            houveAlteracao = true;
          }
        } else {
          atuais.unshift({
            id: `pac_app_${pacCloud.uid}`,
            cloudUid: pacCloud.uid,
            nome: nomeCloud,
            email: emailCloud,
            sexo: 'Masculino',
            idade: 30,
            peso: 70,
            altura: 170,
            bf: 15,
            objetivo: 'Acompanhamento App',
            status: 'Ativo',
            telefone: 'Conectado via App',
            metaKcal: Math.round(kcalNum),
            kcal: Math.round(kcalNum),
            origemApp: true
          });
          houveAlteracao = true;
        }
      });

      if (houveAlteracao) {
        rawSetItem(chaveLista, JSON.stringify(atuais));
        const inputBusca = document.querySelector('#tab-nutricionista input[placeholder*="Buscar paciente"]');
        if (inputBusca) inputBusca.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    function obterPacienteAbertoNoProntuario() {
      const nomeEl = document.getElementById('prontuario-pac-nome');
      const nomeAberto = (nomeEl?.textContent || '').trim();
      if (!nomeAberto) return null;

      const chaveLista = window.KEY_PACIENTES_NUTRI || 'nutricao_pacientes_cadastrados_v1';
      let listaLocal = [];
      try {
        listaLocal = JSON.parse(rawGetItem(chaveLista) || '[]');
      } catch (_) {}

      const normAberto = normalizarTextoSimples(nomeAberto);
      const pacLocal = listaLocal.find((p) => normalizarTextoSimples(p.nome) === normAberto) || { nome: nomeAberto };

      let pacCloud = null;
      if (pacLocal.cloudUid) {
        pacCloud = listaPacientesCloudCache.find((c) => c.uid === pacLocal.cloudUid) || {
          uid: pacLocal.cloudUid,
          nomeExibicao: pacLocal.nome
        };
      }
      if (!pacCloud && pacLocal.email) {
        pacCloud = listaPacientesCloudCache.find(
          (c) => (c.email || '').trim().toLowerCase() === pacLocal.email.trim().toLowerCase()
        );
      }
      if (!pacCloud) {
        pacCloud = listaPacientesCloudCache.find(
          (c) => normalizarTextoSimples(c.nomeExibicao) === normAberto
        );
      }

      return { pacLocal, pacCloud };
    }

    function salvarVinculoCloudNaFichaLocal(nomePacienteLocal, cloudUid) {
      const chaveLista = window.KEY_PACIENTES_NUTRI || 'nutricao_pacientes_cadastrados_v1';
      try {
        const lista = JSON.parse(rawGetItem(chaveLista) || '[]');
        const alvo = lista.find(
          (p) => normalizarTextoSimples(p.nome) === normalizarTextoSimples(nomePacienteLocal)
        );
        if (alvo) {
          alvo.cloudUid = cloudUid;
          rawSetItem(chaveLista, JSON.stringify(lista));
        }
      } catch (_) {}
    }

    function abrirSeletorContaAppNoProntuario(pacLocal) {
      const hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');
      if (!hospedeiro) return;

      document.getElementById('box-seletor-vinculo-aovivo')?.remove();

      const box = document.createElement('div');
      box.id = 'box-seletor-vinculo-aovivo';
      box.className = 'nl-barra-aovivo-prontuario';
      box.style.borderColor = '#f59e0b';
      box.style.background = 'rgba(245, 158, 11, 0.12)';
      box.style.color = '#fde68a';

      if (!listaPacientesCloudCache.length) {
        box.innerHTML = `
          <span>⚠️ Nenhuma conta conectada pelo app ainda. Clique em <strong>📡 Código App</strong> no topo e peça ao paciente para inserir seu código na aba Segurança.</span>
          <button type="button" id="btn-fechar-aviso-aovivo" class="nl-btn nl-btn-neutro" style="padding:4px 10px;">Fechar</button>
        `;
        hospedeiro.prepend(box);
        document.getElementById('btn-fechar-aviso-aovivo')?.addEventListener('click', () => box.remove());
        return;
      }

      const opcoesHtml = listaPacientesCloudCache
        .map(
          (c) =>
            `<option value="${c.uid}">${c.nomeExibicao || c.email} (${c.email || c.uid.slice(0, 6)})</option>`
        )
        .join('');

      box.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span>🔗 Vincular conta do app à ficha de <strong>${pacLocal.nome}</strong>:</span>
          <select id="select-conta-app-paciente" style="padding:6px 10px; border-radius:8px; background:#0f1311; color:#f3f4f6; border:1px solid #334139;">
            ${opcoesHtml}
          </select>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-confirmar-conta-app-ficha" class="nl-btn nl-btn-verde" style="padding:5px 12px;">Conectar Ao Vivo</button>
          <button type="button" id="btn-cancelar-conta-app-ficha" class="nl-btn nl-btn-neutro" style="padding:5px 10px;">Cancelar</button>
        </div>
      `;

      hospedeiro.prepend(box);

      document.getElementById('btn-cancelar-conta-app-ficha')?.addEventListener('click', () => box.remove());
      document.getElementById('btn-confirmar-conta-app-ficha')?.addEventListener('click', () => {
        const uidEscolhido = document.getElementById('select-conta-app-paciente')?.value;
        const pacCloud = listaPacientesCloudCache.find((c) => c.uid === uidEscolhido);
        box.remove();
        if (pacCloud) {
          salvarVinculoCloudNaFichaLocal(pacLocal.nome, pacCloud.uid);
          ativarModoAoVivoParaPaciente(pacCloud);
        }
      });
    }

    function atualizarInterfaceModoAoVivo(nomePaciente = '') {
      const btn = document.getElementById('btn-toggle-diario-ao-vivo');
      const txt = document.getElementById('txt-btn-diario-ao-vivo');
      if (btn && txt) {
        btn.classList.toggle('ativo', aoVivoAtivo);
        txt.textContent = aoVivoAtivo ? 'Ao Vivo (Ativo)' : 'Ao Vivo';
      }

      const hospedeiro = document.getElementById('nutri-hospedeiro-diario-paciente');
      let barra = document.getElementById('barra-status-aovivo-prontuario');

      if (!aoVivoAtivo || !hospedeiro) {
        barra?.remove();
        return;
      }

      if (!barra) {
        barra = document.createElement('div');
        barra.id = 'barra-status-aovivo-prontuario';
        barra.className = 'nl-barra-aovivo-prontuario';
        hospedeiro.prepend(barra);
      }

      barra.innerHTML = `
        <span>🟢 <strong>Modo Ao Vivo Ativo:</strong> Diário e Orçamento Semanal de <strong>${nomePaciente}</strong> sincronizados em tempo real</span>
        <button type="button" id="btn-encerrar-aovivo-prontuario" class="nl-btn nl-btn-neutro" style="padding:5px 12px; font-size:0.8rem;">Fechar Ao Vivo</button>
      `;
      document
        .getElementById('btn-encerrar-aovivo-prontuario')
        ?.addEventListener('click', () => desativarModoAoVivo(true));
    }

    function hidratarContextoCloudDoPaciente(cloudUid, storagePessoalPaciente) {
      if (!cloudUid || !storagePessoalPaciente) return;
      const ctxCloud = `pac_cloud_${cloudUid}`;

      aplicandoRemotoNutri = true;
      try {
        Object.keys(storagePessoalPaciente).forEach((k) => {
          if (k.startsWith('v3_iso__pessoal__') && typeof storagePessoalPaciente[k] === 'string') {
            const sufixo = k.replace('v3_iso__pessoal__', '');
            rawSetItem(`v3_iso__${ctxCloud}__${sufixo}`, storagePessoalPaciente[k]);
          }
        });
      } finally {
        aplicandoRemotoNutri = false;
      }
    }

    function reRenderizarPainelPacienteAoVivo() {
      if (typeof carregarDiaNoDiario === 'function') {
        carregarDiaNoDiario(dataAtivaDiario);
      }
      if (typeof renderizarTabelaOrcamentoSemanal === 'function') {
        renderizarTabelaOrcamentoSemanal();
      }
      if (typeof atualizarBarraOrcamentoNoPlanejamento === 'function') {
        atualizarBarraOrcamentoNoPlanejamento();
      }
    }

    function assinarDiaAoVivo(cloudUid, dataIso) {
      if (!cloudUid || !dataIso || !window.__nlVinculoNutri?.observarDiarioRemotoPaciente) return;
      if (unsubDiarioPacienteAtivo && dataObservadaAtual === dataIso) return;

      if (unsubDiarioPacienteAtivo) {
        unsubDiarioPacienteAtivo();
        unsubDiarioPacienteAtivo = null;
      }

      dataObservadaAtual = dataIso;
      const ctxCloud = `pac_cloud_${cloudUid}`;

      unsubDiarioPacienteAtivo = window.__nlVinculoNutri.observarDiarioRemotoPaciente(
        cloudUid,
        dataIso,
        (dadosDiaNuvem) => {
          if (!aoVivoAtivo || pacienteCloudAtivoUid !== cloudUid) return;
          if (dadosDiaNuvem) {
            aplicandoRemotoNutri = true;
            try {
              const mapa = JSON.parse(rawGetItem(`v3_iso__${ctxCloud}__diario_alimentar_dias`) || '{}');
              mapa[dataIso] = {
                qtdRefeicoes: dadosDiaNuvem.qtdRefeicoes || 4,
                refeicoes: dadosDiaNuvem.refeicoes || []
              };
              rawSetItem(`v3_iso__${ctxCloud}__diario_alimentar_dias`, JSON.stringify(mapa));
            } finally {
              aplicandoRemotoNutri = false;
            }
          }
          reRenderizarPainelPacienteAoVivo();
        }
      );
    }

    function ativarModoAoVivoParaPaciente(pacCloud) {
      if (!pacCloud || !pacCloud.uid) return;

      document.getElementById('box-seletor-vinculo-aovivo')?.remove();
      if (unsubPerfilPacienteAtivo) {
        unsubPerfilPacienteAtivo();
        unsubPerfilPacienteAtivo = null;
      }

      aoVivoAtivo = true;
      pacienteCloudAtivoUid = pacCloud.uid;
      dataObservadaAtual = '';

      const ctxCloud = `pac_cloud_${pacCloud.uid}`;
      window.__forcarContextoStorage = ctxCloud;

      hidratarContextoCloudDoPaciente(pacCloud.uid, pacCloud.storagePessoal || {});

      const nomeExibir = pacCloud.nomeExibicao || pacCloud.email || 'Paciente';
      atualizarInterfaceModoAoVivo(nomeExibir);

      // Escuta em tempo real TODO o documento do paciente (Orçamento Semanal, Ciclo Semanal, Metas e Dias)
      if (window.__nlVinculoNutri?.observarPerfilRemotoPaciente) {
        unsubPerfilPacienteAtivo = window.__nlVinculoNutri.observarPerfilRemotoPaciente(
          pacCloud.uid,
          (dadosAtualizadosPaciente) => {
            if (!aoVivoAtivo || pacienteCloudAtivoUid !== pacCloud.uid || !dadosAtualizadosPaciente) return;
            hidratarContextoCloudDoPaciente(pacCloud.uid, dadosAtualizadosPaciente.storagePessoal || {});
            reRenderizarPainelPacienteAoVivo();
          }
        );
      }

      const dataIso = typeof formatarChaveData === 'function' ? formatarChaveData(dataAtivaDiario) : '';
      if (dataIso) {
        assinarDiaAoVivo(pacCloud.uid, dataIso);
      }

      reRenderizarPainelPacienteAoVivo();
    }

    function desativarModoAoVivo(recarregarDiario = true) {
      if (unsubDiarioPacienteAtivo) {
        unsubDiarioPacienteAtivo();
        unsubDiarioPacienteAtivo = null;
      }
      if (unsubPerfilPacienteAtivo) {
        unsubPerfilPacienteAtivo();
        unsubPerfilPacienteAtivo = null;
      }
      aoVivoAtivo = false;
      pacienteCloudAtivoUid = null;
      dataObservadaAtual = '';
      window.__forcarContextoStorage = null;

      document.getElementById('box-seletor-vinculo-aovivo')?.remove();
      atualizarInterfaceModoAoVivo('');

      if (recarregarDiario) {
        reRenderizarPainelPacienteAoVivo();
      }
    }

    // Intercepta alterações feitas pelo Nutricionista no modo Ao Vivo (Diário, Orçamento Semanal e Metas)
    const setItemPrev = Storage.prototype.setItem;
    Storage.prototype.setItem = function (chave, valor) {
      setItemPrev.apply(this, arguments);

      if (
        aplicandoRemotoNutri ||
        !aoVivoAtivo ||
        !pacienteCloudAtivoUid ||
        window.__forcarContextoStorage !== `pac_cloud_${pacienteCloudAtivoUid}`
      ) {
        return;
      }

      if (chave === 'diario_alimentar_dias' && window.__nlVinculoNutri?.salvarDiarioRemotoPaciente) {
        try {
          const mapa = JSON.parse(valor || '{}');
          const dataIso = typeof formatarChaveData === 'function' ? formatarChaveData(dataAtivaDiario) : '';
          if (dataIso && mapa[dataIso]) {
            let metas = null;
            try {
              metas = JSON.parse(
                rawGetItem(`v3_iso__pac_cloud_${pacienteCloudAtivoUid}__dieta_ativa_perfil`) || 'null'
              );
            } catch (_) {}
            window.__nlVinculoNutri.salvarDiarioRemotoPaciente(
              pacienteCloudAtivoUid,
              dataIso,
              mapa[dataIso],
              metas
            );
          }
        } catch (_) {}
      } else if (
        (chave === 'orcamentos_semanais_ciclos' ||
          chave === 'ciclo_semanal_inicio' ||
          chave === 'dieta_ativa_perfil') &&
        window.__nlVinculoNutri?.salvarStorageRemotoPaciente
      ) {
        window.__nlVinculoNutri.salvarStorageRemotoPaciente(pacienteCloudAtivoUid, {
          [`v3_iso__pessoal__${chave}`]: String(valor)
        });
      }
    };

    // ---------------------------------------------------------
    // E. CARTÃO DO PACIENTE NA ABA SEGURANÇA
    // ---------------------------------------------------------
    function montarCartaoPacienteSeguranca() {
      const containerSeg =
        document.querySelector('#tab-seguranca .nl-seg-container') || document.getElementById('tab-seguranca');
      if (!containerSeg || document.getElementById('card-conectar-nutricionista')) return;

      const card = document.createElement('div');
      card.id = 'card-conectar-nutricionista';
      card.className = 'nl-seg-card nl-conn-drawer';
      card.innerHTML = `
        <div class="nl-seg-card-header">
          <div>
            <h3>🩺 Conectar-se ao seu Nutricionista</h3>
            <p class="nl-seg-sub">Vincule sua conta ao seu nutricionista para que ele acompanhe seu diário e orçamento semanal em tempo real.</p>
          </div>
          <span id="badge-status-vinculo-nutri" class="nl-conn-badge-live hidden">● Conectado</span>
        </div>

        <div id="vinculo-nutri-desconectado">
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <input type="text" id="input-codigo-nutri-paciente" placeholder="Código do Nutricionista (ex: NUTRI-8492)" maxlength="14" style="max-width:260px; text-transform:uppercase;">
            <button type="button" id="btn-buscar-codigo-nutri" class="nl-btn nl-btn-verde">Buscar Nutricionista</button>
          </div>
          <div id="preview-nutri-encontrado" class="hidden" style="margin-top:14px; padding:12px; background:#0f1311; border:1px solid #2b3830; border-radius:10px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:12px;">
              <img id="preview-nutri-foto" class="nl-conn-avatar" src="seu-juca.jfif" alt="Nutricionista">
              <div>
                <strong id="preview-nutri-nome" style="display:block; color:#f3f4f6;">--</strong>
                <span id="preview-nutri-codigo" style="font-size:0.82rem; color:#9ca3af;">--</span>
              </div>
            </div>
            <button type="button" id="btn-confirmar-vinculo-nutri" class="nl-btn nl-btn-verde">✓ Confirmar Vínculo</button>
          </div>
        </div>

        <div id="vinculo-nutri-conectado" class="hidden" style="padding:12px; background:#0f1311; border:1px solid rgba(16,185,129,0.35); border-radius:10px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <img id="conectado-nutri-foto" class="nl-conn-avatar" src="seu-juca.jfif" alt="Nutricionista">
            <div>
              <strong id="conectado-nutri-nome" style="display:block; color:#f3f4f6;">--</strong>
              <span style="font-size:0.82rem; color:#6ee7b7;">Diário e orçamento semanal sincronizados em tempo real</span>
            </div>
          </div>
          <button type="button" id="btn-desvincular-nutri" class="nl-btn nl-btn-neutro">Desvincular</button>
        </div>

        <div id="feedback-vinculo-nutri" class="nl-seg-feedback hidden"></div>
      `;

      const cards = containerSeg.querySelectorAll('.nl-seg-card');
      if (cards.length >= 2) cards[1].insertAdjacentElement('afterend', card);
      else containerSeg.appendChild(card);

      const inputCodigo = document.getElementById('input-codigo-nutri-paciente');
      const btnBuscar = document.getElementById('btn-buscar-codigo-nutri');
      const boxPreview = document.getElementById('preview-nutri-encontrado');
      const btnConfirmar = document.getElementById('btn-confirmar-vinculo-nutri');
      const btnDesvincular = document.getElementById('btn-desvincular-nutri');
      const fb = document.getElementById('feedback-vinculo-nutri');

      function setFb(msg, tipo) {
        if (!fb) return;
        fb.textContent = msg;
        fb.className = `nl-seg-feedback ${tipo}`;
        if (tipo === 'sucesso') setTimeout(() => fb.classList.add('hidden'), 3500);
      }

      btnBuscar?.addEventListener('click', async () => {
        if (!window.__nlVinculoNutri) return;
        boxPreview.classList.add('hidden');
        nutriEncontradoPreview = null;
        setFb('⏳ Procurando nutricionista...', 'sucesso');

        const res = await window.__nlVinculoNutri.buscarNutricionistaPorCodigo(inputCodigo?.value || '');
        if (!res.ok) {
          setFb('⚠️ ' + res.erro, 'erro');
          return;
        }

        fb.classList.add('hidden');
        nutriEncontradoPreview = res;
        document.getElementById('preview-nutri-nome').textContent = res.nomeProfissional;
        document.getElementById('preview-nutri-codigo').textContent = `Código: ${res.codigo}`;
        document.getElementById('preview-nutri-foto').src = res.fotoPerfil || 'seu-juca.jfif';
        boxPreview.classList.remove('hidden');
      });

      btnConfirmar?.addEventListener('click', async () => {
        if (!nutriEncontradoPreview || !window.__nlVinculoNutri) return;
        setFb('⏳ Conectando sua conta...', 'sucesso');
        const res = await window.__nlVinculoNutri.conectarAoNutricionista(nutriEncontradoPreview);
        if (res.ok) {
          boxPreview.classList.add('hidden');
          if (inputCodigo) inputCodigo.value = '';
          atualizarInterfaceVinculoPaciente(res.vinculo);
          setFb('✓ Conectado com sucesso! Seu nutricionista já pode acompanhar sua dieta.', 'sucesso');
        }
      });

      btnDesvincular?.addEventListener('click', async () => {
        if (!window.__nlVinculoNutri) return;
        const ok = window.confirm(
          'Deseja desconectar sua conta deste nutricionista? Ele deixará de ter acesso ao seu diário.'
        );
        if (!ok) return;
        await window.__nlVinculoNutri.desvincularNutricionista();
        atualizarInterfaceVinculoPaciente(null);
        setFb('✓ Vínculo encerrado com segurança.', 'sucesso');
      });
    }

    function atualizarInterfaceVinculoPaciente(vinculo) {
      const boxDesc = document.getElementById('vinculo-nutri-desconectado');
      const boxConn = document.getElementById('vinculo-nutri-conectado');
      const badge = document.getElementById('badge-status-vinculo-nutri');
      if (!boxDesc || !boxConn) return;

      if (vinculo && vinculo.uid) {
        boxDesc.classList.add('hidden');
        boxConn.classList.remove('hidden');
        badge?.classList.remove('hidden');
        document.getElementById('conectado-nutri-nome').textContent = vinculo.nome || 'Nutricionista';
        document.getElementById('conectado-nutri-foto').src = vinculo.foto || 'seu-juca.jfif';
      } else {
        boxConn.classList.add('hidden');
        boxDesc.classList.remove('hidden');
        badge?.classList.add('hidden');
      }
    }

    function renderizarGridPacientesConectados(lista) {
      listaPacientesCloudCache = Array.isArray(lista) ? lista : [];
      sincronizarPacientesAppComMeusPacientes(listaPacientesCloudCache);

      const grid = document.getElementById('lista-pacientes-conectados-grid');
      if (!grid) return;

      if (listaPacientesCloudCache.length === 0) {
        grid.innerHTML =
          '<p style="color:#9ca3af; font-size:0.82rem; margin:0;">Nenhum paciente conectado pelo código ainda.</p>';
        return;
      }

      grid.innerHTML = '';
      listaPacientesCloudCache.forEach((pac) => {
        const nome = pac.nomeExibicao || pac.email || 'Paciente';
        const card = document.createElement('div');
        card.className = 'nl-conn-pac-card';
        card.innerHTML = `
          <div class="nl-conn-pac-header">
            <img class="nl-conn-avatar" src="${pac.fotoPerfil || 'seu-juca.jfif'}" alt="${nome}">
            <div style="min-width:0;">
              <strong style="display:block; color:#f3f4f6; font-size:0.88rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${nome}</strong>
              <span style="font-size:0.75rem; color:#34d399;">● Conectado</span>
            </div>
          </div>
          <button type="button" class="nl-btn nl-btn-neutro" style="padding:5px 10px; font-size:0.78rem; flex-shrink:0;">Ver Ficha</button>
        `;
        card.querySelector('button').addEventListener('click', () => {
          document.getElementById('gaveta-codigo-app-nutri')?.classList.add('hidden');
          document.getElementById('btn-toggle-codigo-app-nutri')?.classList.remove('active');

          const tabNutri = document.getElementById('tab-nutricionista');
          if (!tabNutri) return;
          const cards = Array.from(tabNutri.querySelectorAll('div, article'));
          const alvoCard = cards.find(
            (el) =>
              el.querySelector('button') &&
              normalizarTextoSimples(el.textContent).includes(normalizarTextoSimples(nome)) &&
              normalizarTextoSimples(el.textContent).includes('abrir prontuario')
          );
          const btnAbrir = alvoCard
            ? Array.from(alvoCard.querySelectorAll('button')).find((b) =>
                normalizarTextoSimples(b.textContent).includes('abrir prontuario')
              )
            : null;
          if (btnAbrir) btnAbrir.click();
        });
        grid.appendChild(card);
      });
    }

    function verificarBannerPrescricaoNutri() {
      const cardDiario = document.getElementById('card-diario-refeicoes');
      if (!cardDiario) return;

      let banner = document.getElementById('banner-prescrito-nutri-dia');
      const temPrescricao =
        !aoVivoAtivo &&
        Array.isArray(estadoRefeicoes) &&
        estadoRefeicoes.some((r) => r.prescritoPorNutri);

      if (!temPrescricao) {
        banner?.remove();
        return;
      }

      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'banner-prescrito-nutri-dia';
        banner.className = 'nl-banner-prescrito-nutri';
        banner.innerHTML = '<span>🩺 Este dia alimentar foi montado/ajustado pelo seu Nutricionista</span>';
        const cabecalho = cardDiario.querySelector('.diario-header, .card-header') || cardDiario.firstElementChild;
        if (cabecalho) cabecalho.insertAdjacentElement('afterend', banner);
        else cardDiario.prepend(banner);
      }
    }
    // ---------------------------------------------------------
    // F. CÁLCULO AUTOMÁTICO DE %GC (US NAVY) NA AVALIAÇÃO FÍSICA
    // ---------------------------------------------------------
    let recalculandoBfNavy = false;

    function normTxtAval(txt) {
      return String(txt || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
    }

    function lerDecimalAval(val) {
      if (val === null || val === undefined) return NaN;
      const s = String(val).trim().replace(',', '.');
      if (!s) return NaN;
      const n = parseFloat(s);
      return Number.isFinite(n) ? n : NaN;
    }

    function lerPerfilPacienteAbertoAval() {
      const elNome = document.getElementById('prontuario-pac-nome');
      const nomeAberto = (elNome?.textContent || '').trim();
      const normNome = normTxtAval(nomeAberto);

      const lerStorage = (ch) =>
        typeof rawGetItem === 'function' ? rawGetItem(ch) : localStorage.getItem(ch);

      const chaves = [
        window.KEY_PACIENTES_NUTRI || 'nutricao_pacientes_cadastrados_v1',
        'nutricao_pacientes_cadastrados_v1',
        'v3_iso__pessoal__nutricao_pacientes_cadastrados_v1'
      ];

      let pac = null;
      for (const ch of chaves) {
        try {
          const lista = JSON.parse(lerStorage(ch) || '[]');
          if (Array.isArray(lista) && normNome) {
            pac = lista.find((p) => normTxtAval(p.nome) === normNome);
            if (pac) break;
          }
        } catch (_) {}
      }

      const subtituloTxt = normTxtAval(elNome?.parentElement?.textContent || '');
      const sexoCadastro = normTxtAval(pac?.sexo || '');
      const sexo = sexoCadastro
        ? sexoCadastro.startsWith('fem')
          ? 'F'
          : 'M'
        : subtituloTxt.includes('feminino')
        ? 'F'
        : 'M';

      let alturaCm = lerDecimalAval(pac?.altura);
      if (alturaCm > 0 && alturaCm < 3) alturaCm *= 100;
      if (!alturaCm || alturaCm < 80 || alturaCm > 250) {
        alturaCm = sexo === 'F' ? 165 : 175;
      }

      return { nomeAberto, sexo, alturaCm: Math.round(alturaCm) };
    }

    function garantirBarraParametrosNavy(boxCirc) {
      if (!boxCirc) return null;

      let barra = document.getElementById('nl-navy-params-bar');
      if (!barra) {
        barra = document.createElement('div');
        barra.id = 'nl-navy-params-bar';
        barra.style.cssText =
          'display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin:8px 0 12px; padding:9px 12px; border-radius:8px; background:rgba(16,185,129,0.07); border:1px solid rgba(16,185,129,0.28);';

        barra.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span style="font-size:0.78rem; font-weight:700; color:#34d399;">⚙️ Parâmetros US Navy:</span>
            <div style="display:inline-flex; background:#0f1311; border:1px solid #2b3830; border-radius:7px; padding:2px;">
              <button type="button" id="btn-nl-navy-sexo-m" data-sexo="M" style="border:none; border-radius:5px; padding:4px 10px; font-size:0.76rem; font-weight:700; cursor:pointer;">Masculino</button>
              <button type="button" id="btn-nl-navy-sexo-f" data-sexo="F" style="border:none; border-radius:5px; padding:4px 10px; font-size:0.76rem; font-weight:700; cursor:pointer;">Feminino</button>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <label for="nl-navy-aval-altura" style="font-size:0.78rem; color:#cbd5e1; margin:0;">Altura (cm):</label>
            <input type="number" id="nl-navy-aval-altura" min="100" max="240" step="0.5" style="width:78px; padding:4px 8px; border-radius:6px; background:#0f1311; border:1px solid #2b3830; color:#f3f4f6; font-size:0.84rem; font-weight:700;">
          </div>
        `;

        const tituloDiv = boxCirc.querySelector('.nutri-circ-titulo');
        if (tituloDiv) {
          tituloDiv.insertAdjacentElement('afterend', barra);
        } else {
          boxCirc.prepend(barra);
        }

        const btnM = barra.querySelector('#btn-nl-navy-sexo-m');
        const btnF = barra.querySelector('#btn-nl-navy-sexo-f');
        const inpAlt = barra.querySelector('#nl-navy-aval-altura');

        const aplicarEstiloSexo = (sexo) => {
          barra.dataset.sexo = sexo;
          if (btnM) {
            btnM.style.background = sexo === 'M' ? '#10b981' : 'transparent';
            btnM.style.color = sexo === 'M' ? '#052e16' : '#9ca3af';
          }
          if (btnF) {
            btnF.style.background = sexo === 'F' ? '#10b981' : 'transparent';
            btnF.style.color = sexo === 'F' ? '#052e16' : '#9ca3af';
          }
        };

        barra.aplicarEstiloSexo = aplicarEstiloSexo;

        btnM?.addEventListener('click', () => {
          aplicarEstiloSexo('M');
          recalcularBfNavyAvaliacaoFisica();
        });
        btnF?.addEventListener('click', () => {
          aplicarEstiloSexo('F');
          recalcularBfNavyAvaliacaoFisica();
        });
        inpAlt?.addEventListener('input', recalcularBfNavyAvaliacaoFisica);
      }

      // Sincroniza automaticamente ao abrir outro paciente no prontuário
      const perfil = lerPerfilPacienteAbertoAval();
      if (barra.dataset.pacSincronizado !== perfil.nomeAberto) {
        barra.dataset.pacSincronizado = perfil.nomeAberto;
        if (typeof barra.aplicarEstiloSexo === 'function') {
          barra.aplicarEstiloSexo(perfil.sexo);
        }
        const inpAlt = barra.querySelector('#nl-navy-aval-altura');
        if (inpAlt) inpAlt.value = perfil.alturaCm;
      }

      return barra;
    }

    function recalcularBfNavyAvaliacaoFisica() {
      if (recalculandoBfNavy) return;

      const selMetodo = document.getElementById('aval-pac-metodo-gc');
      const inpGc = document.getElementById('aval-pac-gc');
      const boxCirc = document.getElementById('box-aval-circunferencias');
      const previewEl = document.getElementById('aval-preview-composicao');
      const lblGc = document.querySelector('label[for="aval-pac-gc"]');

      if (!selMetodo || !inpGc) return;

      const barra = garantirBarraParametrosNavy(boxCirc);
      const modoNavy = selMetodo.value === 'navy' || normTxtAval(selMetodo.value).includes('navy');

      if (barra) {
        barra.style.display = modoNavy ? 'flex' : 'none';
      }

      if (!modoNavy) {
        inpGc.disabled = false;
        inpGc.readOnly = false;
        inpGc.style.opacity = '1';
        inpGc.style.borderColor = '';
        if (lblGc) lblGc.textContent = '% Gordura Corporal';
        return;
      }

      // Garante que o campo fique visível e legível para exibir o resultado automático
      inpGc.disabled = false;
      inpGc.readOnly = true;
      inpGc.style.opacity = '1';
      if (lblGc) lblGc.textContent = '% Gordura Corporal (US Navy)';

      const peso = lerDecimalAval(document.getElementById('aval-pac-peso')?.value);
      const pescoco = lerDecimalAval(document.getElementById('aval-circ-pescoco')?.value);
      const cintura = lerDecimalAval(document.getElementById('aval-circ-cintura')?.value);
      const quadril = lerDecimalAval(document.getElementById('aval-circ-quadril')?.value);
      const abdomen = lerDecimalAval(document.getElementById('aval-circ-abdomen')?.value);

      const sexo = barra?.dataset?.sexo || 'M';
      const alturaCm = lerDecimalAval(document.getElementById('nl-navy-aval-altura')?.value) || 170;

      // Usa Cintura; se estiver vazia, aceita Abdômen como alternativa
      const cinturaEfetiva = Number.isFinite(cintura) && cintura > 0 ? cintura : abdomen;

      let bf = NaN;
      if (sexo === 'F') {
        if (pescoco > 0 && cinturaEfetiva > 0 && quadril > 0 && alturaCm > 0) {
          const soma = cinturaEfetiva + quadril - pescoco;
          if (soma > 0) {
            bf =
              495 /
                (1.29579 -
                  0.35004 * Math.log10(soma) +
                  0.221 * Math.log10(alturaCm)) -
              450;
          }
        }
      } else {
        const tronco = Number.isFinite(abdomen) && abdomen > 0 ? abdomen : cintura;
        if (pescoco > 0 && tronco > 0 && alturaCm > 0) {
          const diff = tronco - pescoco;
          if (diff > 0) {
            bf =
              495 /
                (1.0324 -
                  0.19077 * Math.log10(diff) +
                  0.15456 * Math.log10(alturaCm)) -
              450;
          }
        }
      }

      recalculandoBfNavy = true;
      try {
        if (Number.isFinite(bf) && bf >= 2 && bf <= 70) {
          const bfStr = bf.toFixed(1);
          inpGc.style.borderColor = '#10b981';
          if (inpGc.value !== bfStr) {
            inpGc.value = bfStr;
          }

          if (previewEl) {
            const altM = alturaCm / 100;
            const imcTxt =
              peso > 0 && altM > 0 ? `IMC: ${(peso / (altM * altM)).toFixed(1)} kg/m² • ` : '';
            const mmTxt =
              peso > 0 ? ` • Massa Magra: ${(peso * (1 - bf / 100)).toFixed(1)} kg` : '';
            previewEl.textContent = `${imcTxt}%GC (US Navy): ${bfStr}%${mmTxt}`;
            previewEl.style.color = '#34d399';
          }
        } else {
          inpGc.style.borderColor = '';
          if (inpGc.value !== '') inpGc.value = '';
          if (previewEl) {
            previewEl.textContent =
              sexo === 'F'
                ? 'Informe Pescoço, Cintura e Quadril para calcular o %GC (Feminino)'
                : 'Informe Pescoço e Cintura/Abdômen para calcular o %GC (Masculino)';
            previewEl.style.color = '#60a5fa';
          }
        }
      } finally {
        recalculandoBfNavy = false;
      }
    }

    [
      'aval-pac-peso',
      'aval-pac-metodo-gc',
      'aval-circ-pescoco',
      'aval-circ-cintura',
      'aval-circ-quadril',
      'aval-circ-abdomen'
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', recalcularBfNavyAvaliacaoFisica);
        el.addEventListener('change', recalcularBfNavyAvaliacaoFisica);
      }
    });

    // Garante que ao clicar em "Salvar Avaliação" o campo #aval-pac-gc esteja habilitado com o valor calculado
    document.getElementById('btn-nutri-salvar-avaliacao')?.addEventListener(
      'click',
      () => {
        recalcularBfNavyAvaliacaoFisica();
        const inpGc = document.getElementById('aval-pac-gc');
        if (inpGc) inpGc.disabled = false;
      },
      true
    );

    setTimeout(recalcularBfNavyAvaliacaoFisica, 150);

    // Guarda de isolamento e manutenção da UI
    document.addEventListener(
      'click',
      (e) => {
        const alvo = e.target;
        if (!(alvo instanceof Element)) return;

        const btnNav = alvo.closest('.nav-tab-btn');
        if (btnNav) {
          const destino = btnNav.getAttribute('data-tab');
          if (destino !== 'tab-nutricionista' && aoVivoAtivo) {
            desativarModoAoVivo(true);
          }
          if (destino === 'tab-nutricionista') {
            setTimeout(() => {
              montarBotaoEGavetaCodigoApp();
              simplificarBotoesDiarioProntuario();
              limparPredefinicoesCrnProfissional();
            }, 80);
          }
          return;
        }

        const btn = alvo.closest('button');
        if (btn) {
          const txt = normalizarTextoSimples(btn.textContent);
          if (txt.includes('abrir prontuario') || txt.includes('voltar para meus pacientes')) {
            if (aoVivoAtivo) desativarModoAoVivo(false);
            setTimeout(simplificarBotoesDiarioProntuario, 100);
          } else if (txt.includes('meus dados / crn')) {
            setTimeout(limparPredefinicoesCrnProfissional, 60);
          } else if (
            txt.includes('diario') ||
            txt.includes('orcamento') ||
            btn.id === 'btn-dia-anterior' ||
            btn.id === 'btn-dia-proximo' ||
            btn.id === 'btn-voltar-hoje'
          ) {
            setTimeout(() => {
              simplificarBotoesDiarioProntuario();
              if (aoVivoAtivo && pacienteCloudAtivoUid && typeof formatarChaveData === 'function') {
                assinarDiaAoVivo(pacienteCloudAtivoUid, formatarChaveData(dataAtivaDiario));
              }
            }, 60);
          }
        }
      },
      true
    );

    
    const tabNutriEl = document.getElementById('tab-nutricionista');
    if (tabNutriEl) {
      let timerObserverNutri = null;
      let mutandoInternamenteNutri = false;

      const observerNutri = new MutationObserver(() => {
        if (mutandoInternamenteNutri) return;
        clearTimeout(timerObserverNutri);
        timerObserverNutri = setTimeout(() => {
          mutandoInternamenteNutri = true;
          try {
            simplificarBotoesDiarioProntuario();
            limparPredefinicoesCrnProfissional();
            recalcularBfNavyAvaliacaoFisica();
          } finally {
            setTimeout(() => {
              mutandoInternamenteNutri = false;
            }, 30);
          }
        }, 60);
      });

      observerNutri.observe(tabNutriEl, { childList: true, subtree: true });
    }

    const listaRefEl = document.getElementById('lista-refeicoes') || document.getElementById('card-diario-refeicoes');
    if (listaRefEl) {
      new MutationObserver(verificarBannerPrescricaoNutri).observe(listaRefEl, { childList: true, subtree: true });
    }

    // Inicialização
    injetarEstilosConexaoNutri();
    montarCartaoPacienteSeguranca();
    montarBotaoEGavetaCodigoApp();
    simplificarBotoesDiarioProntuario();
    limparPredefinicoesCrnProfissional();

    window.addEventListener('vinculoNutriAtualizado', (e) => {
      atualizarInterfaceVinculoPaciente(e.detail || null);
    });

    let ultimoUidVinculoInicializado = null;

    async function ativarSessaoVinculoNutri(forcar = false) {
      const uid = window.__nlVinculoNutri?.getUid ? window.__nlVinculoNutri.getUid() : null;
      const elCodigo = document.getElementById('nutri-meu-codigo-vinculo');

      if (!uid) {
        ultimoUidVinculoInicializado = null;
        if (unsubPacientesConectados) {
          unsubPacientesConectados();
          unsubPacientesConectados = null;
        }
        desativarModoAoVivo(false);
        atualizarInterfaceVinculoPaciente(null);
        renderizarGridPacientesConectados([]);
        if (elCodigo) elCodigo.textContent = 'Faça login';
        return;
      }

      if (!forcar && ultimoUidVinculoInicializado === uid) return;
      ultimoUidVinculoInicializado = uid;

      if (unsubPacientesConectados) {
        unsubPacientesConectados();
        unsubPacientesConectados = null;
      }

      const vinculo = await window.__nlVinculoNutri.obterVinculoAtual();
      atualizarInterfaceVinculoPaciente(vinculo);

      const resCodigo = await window.__nlVinculoNutri.garantirCodigoNutricionista();
      if (elCodigo) {
        if (resCodigo && resCodigo.ok && resCodigo.codigo) {
          elCodigo.textContent = resCodigo.codigo;
        } else if (resCodigo?.erro === 'permission-denied') {
          elCodigo.textContent = 'Publique as Regras no Firebase';
        } else {
          elCodigo.textContent = 'Tente recarregar';
        }
      }

      unsubPacientesConectados = window.__nlVinculoNutri.observarPacientesConectados(
        renderizarGridPacientesConectados
      );
    }

    window.addEventListener('usuarioMudou', (e) => {
      if (!e.detail) desativarModoAoVivo(false);
      ativarSessaoVinculoNutri(true);
    });

    ativarSessaoVinculoNutri(false);
    let tentativasInit = 0;
    const timerInitVinculo = setInterval(() => {
      tentativasInit++;
      if (window.__nlVinculoNutri?.getUid?.()) {
        ativarSessaoVinculoNutri(false);
        clearInterval(timerInitVinculo);
      } else if (tentativasInit >= 15) {
        clearInterval(timerInitVinculo);
      }
    }, 300);
  })();