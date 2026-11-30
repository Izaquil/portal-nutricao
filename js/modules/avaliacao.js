// js/modules/avaliacao.js
import { 
  db, 
  collection, 
  addDoc, 
  getDocs, 
  deleteDoc, 
  doc, 
  query, 
  orderBy 
} from "./firebase-config.js";
import { auth } from "./firebase-config.js";

const STORAGE_KEY = "historico_avaliacoes";
let historicoLocal = [];

// Obter histórico (Firestore se autenticado; localStorage como fallback)
export async function obterHistorico() {
  const user = auth.currentUser;

  if (user) {
    try {
      const colRef = collection(db, "usuarios", user.uid, "avaliacoes");
      const q = query(colRef, orderBy("dataTimestamp", "asc"));
      const snapshot = await getDocs(q);
      
      historicoLocal = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
    } catch (erro) {
      console.error("Erro ao obter dados do Firestore:", erro);
      historicoLocal = [];
    }
  } else {
    const dados = localStorage.getItem(STORAGE_KEY);
    historicoLocal = dados ? JSON.parse(dados) : [];
  }

  return historicoLocal;
}

// Salvar nova avaliação
export async function salvarAvaliacao(avaliacao) {
  const user = auth.currentUser;
  const dataTimestamp = new Date(avaliacao.data).getTime() || Date.now();
  const registro = { ...avaliacao, dataTimestamp };

  if (user) {
    try {
      const colRef = collection(db, "usuarios", user.uid, "avaliacoes");
      const docRef = await addDoc(colRef, registro);
      registro.id = docRef.id;
      historicoLocal.push(registro);
    } catch (erro) {
      console.error("Erro ao guardar no Firestore:", erro);
    }
  } else {
    registro.id = Date.now().toString();
    historicoLocal.push(registro);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(historicoLocal));
  }

  await atualizarInterface();
  return registro;
}

// Remover registo específico
export async function removerRegistro(id) {
  const user = auth.currentUser;

  if (user) {
    try {
      await deleteDoc(doc(db, "usuarios", user.uid, "avaliacoes", id));
    } catch (erro) {
      console.error("Erro ao apagar no Firestore:", erro);
    }
  }

  historicoLocal = historicoLocal.filter(item => item.id !== id);

  if (!user) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(historicoLocal));
  }

  await atualizarInterface();
}

// Limpar todo o histórico
export async function limparTudo() {
  const user = auth.currentUser;

  if (user) {
    try {
      const colRef = collection(db, "usuarios", user.uid, "avaliacoes");
      const snapshot = await getDocs(colRef);
      const exclusoes = snapshot.docs.map(d => deleteDoc(d.ref));
      await Promise.all(exclusoes);
    } catch (erro) {
      console.error("Erro ao limpar dados no Firestore:", erro);
    }
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }

  historicoLocal = [];
  await atualizarInterface();
}

// ==========================================
// RENDERIZAÇÃO DO GRÁFICO (Chart.js)
// ==========================================
let graficoInstancia = null;

export function renderizarGrafico(canvasIdOuDados, dadosOpcional) {
  // Suporta tanto renderizarGrafico('graficoEvolucao', dados) quanto renderizarGrafico(dados)
  let historico = Array.isArray(canvasIdOuDados) ? canvasIdOuDados : dadosOpcional;
  if (!historico && typeof historicoLocal !== 'undefined') {
    historico = historicoLocal;
  }

  const canvas = document.getElementById('graficoEvolucao') || document.getElementById('grafico-evolucao');
  if (!canvas || typeof Chart === 'undefined') return;

  // Se não houver medições, destrói o gráfico
  if (!historico || historico.length === 0) {
    if (graficoInstancia) {
      graficoInstancia.destroy();
      graficoInstancia = null;
    }
    return;
  }

  // Prepara as datas formatadas para o eixo X
  const labels = historico.map(item => {
    if (!item.data) return '';
    const partes = item.data.split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}` : item.data;
  });

  const dadosMassaMagra = historico.map(item => item.massaMagraKg || item.massaMagra || 0);
  const dadosMassaGorda = historico.map(item => item.massaGordaKg || item.massaGorda || 0);

  // Destrói a versão anterior antes de recriar
  if (graficoInstancia) {
    graficoInstancia.destroy();
  }

  const ctx = canvas.getContext('2d');
  graficoInstancia = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Massa Muscular / Magra (kg)',
          data: dadosMassaMagra,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          borderWidth: 3,
          tension: 0.3,
          fill: true,
          // pointRadius garante que 1 medição desenha um ponto nítido
          pointRadius: 6,
          pointHoverRadius: 8,
          pointBackgroundColor: '#10b981'
        },
        {
          label: 'Massa Gorda (kg)',
          data: dadosMassaGorda,
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245, 158, 11, 0.1)',
          borderWidth: 3,
          tension: 0.3,
          fill: true,
          pointRadius: 6,
          pointHoverRadius: 8,
          pointBackgroundColor: '#f59e0b'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#94a3b8', font: { weight: '600' } }
        },
        tooltip: {
          backgroundColor: '#0f172a',
          borderColor: '#334155',
          borderWidth: 1
        }
      },
      scales: {
        y: {
          beginAtZero: false,
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#94a3b8' }
        },
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#94a3b8' }
        }
      }
    }
  });

  // Atualiza as métricas da barra lateral direita
  atualizarBalancoLateral(historico);
}

// Preenche o quadro Balanço Geral
function atualizarBalancoLateral(historico) {
  const elPeso = document.getElementById("delta-peso");
  const elBf = document.getElementById("delta-bf");
  const elMagra = document.getElementById("delta-massa-magra");
  const elGorda = document.getElementById("delta-massa-gorda");

  if (!elPeso || !historico || historico.length === 0) return;

  const atual = historico[historico.length - 1];

  // Caso exista apenas 1 registo, exibe os valores atuais de referência
  if (historico.length === 1) {
    elPeso.textContent = `${atual.peso} kg`;
    elBf.textContent = `${atual.bf} %`;
    elMagra.textContent = `${atual.massaMagraKg || atual.massaMagra} kg`;
    elGorda.textContent = `${atual.massaGordaKg || atual.massaGorda} kg`;
    return;
  }

  // Com 2 ou mais registos, calcula a diferença comparativa face ao primeiro
  const base = historico[0];
  const diffPeso = (atual.peso - base.peso).toFixed(1);
  const diffBf = (atual.bf - base.bf).toFixed(1);
  const diffMagra = ((atual.massaMagraKg || atual.massaMagra) - (base.massaMagraKg || base.massaMagra)).toFixed(1);
  const diffGorda = ((atual.massaGordaKg || atual.massaGorda) - (base.massaGordaKg || base.massaGorda)).toFixed(1);

  const formatar = (el, val, unid, inverter = false) => {
    if (!el) return;
    const num = parseFloat(val);
    el.textContent = `${num > 0 ? '+' : ''}${val} ${unid}`;
    if (num > 0) el.style.color = inverter ? "#f59e0b" : "#10b981";
    else if (num < 0) el.style.color = inverter ? "#10b981" : "#ef4444";
    else el.style.color = "#94a3b8";
  };

  formatar(elPeso, diffPeso, "kg");
  formatar(elBf, diffBf, "%", true);
  formatar(elMagra, diffMagra, "kg");
  formatar(elGorda, diffGorda, "kg", true);
}

// ==========================================
// ATUALIZAÇÃO DA INTERFACE E TABELA
// ==========================================
export async function atualizarInterface() {
  const dados = await obterHistorico();
  const tbody = document.getElementById("lista-avaliacoes");

  if (tbody) {
    tbody.innerHTML = "";
    dados.forEach((item, index) => {
      const partes = item.data ? item.data.split("-") : [];
      const dataFormatada = partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : item.data;
      const magra = item.massaMagraKg ?? item.massaMagra ?? 0;
      const gorda = item.massaGordaKg ?? item.massaGorda ?? 0;
      const idRegistro = item.id !== undefined ? item.id : index;

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${dataFormatada}</td>
        <td><strong>${item.peso} kg</strong></td>
        <td>${item.bf}%</td>
        <td class="col-magra-val">${magra} kg</td>
        <td class="col-gorda-val">${gorda} kg</td>
        <td>
          <button type="button" class="btn-del-item btn-del-registro" data-id="${idRegistro}" title="Excluir medição">✕</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  const elMassaMagra = document.getElementById("resumo-massa-magra");
  const elBfAtual = document.getElementById("resumo-bf");
  const ultimo = dados.length > 0 ? dados[dados.length - 1] : null;

  if (elMassaMagra) {
    elMassaMagra.textContent = ultimo
      ? `${ultimo.massaMagraKg ?? ultimo.massaMagra} kg`
      : "0.0 kg";
  }

  if (elBfAtual) {
    elBfAtual.textContent = ultimo ? `${ultimo.bf}%` : "0.0%";
  }

  const resumoAtual = document.getElementById("resumo-atual");
  if (resumoAtual) {
    if (dados.length > 0) {
      resumoAtual.classList.remove("hidden");
    } else {
      resumoAtual.classList.add("hidden");
    }
  }

  renderizarGrafico("graficoEvolucao", dados);
}

// Atualiza o gráfico se o estado de login mudar
window.addEventListener("usuarioMudou", async () => {
  await obterHistorico();
  await atualizarInterface();
});