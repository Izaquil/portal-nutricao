// js/modules/auth.js
import { 
  auth,
  db,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  where,
  onSnapshot,
  updateProfile,
  updatePassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  sendEmailVerification
} from "./firebase-config.js";

// Elementos da Interface
const modalAuth = document.getElementById("modal-auth");
const btnAbrirAuth = document.getElementById("btn-abrir-auth");
const btnFecharModal = document.getElementById("btn-fechar-modal");
const tabBtnLogin = document.getElementById("tab-btn-login");
const tabBtnCadastro = document.getElementById("tab-btn-cadastro");
const formLogin = document.getElementById("form-login");
const formCadastro = document.getElementById("form-cadastro");
const authMensagem = document.getElementById("auth-mensagem");
const userInfo = document.getElementById("user-info");
const authGuest = document.getElementById("auth-guest");
const userEmailDisplay = document.getElementById("user-email-display");
const btnLogout = document.getElementById("btn-logout");

// Função para exibir alertas dentro do modal
function exibirMensagem(texto, tipo = "erro") {
  if (!authMensagem) return;
  authMensagem.textContent = texto;
  authMensagem.className = `auth-alerta ${tipo}`;
  authMensagem.classList.remove("hidden");
}

function limparMensagem() {
  if (!authMensagem) return;
  authMensagem.textContent = "";
  authMensagem.classList.add("hidden");
}

// Abrir e Fechar Modal
if (btnAbrirAuth) {
  btnAbrirAuth.addEventListener("click", () => {
    limparMensagem();
    modalAuth.classList.remove("hidden");
  });
}

if (btnFecharModal) {
  btnFecharModal.addEventListener("click", () => {
    modalAuth.classList.add("hidden");
  });
}

// Alternar entre Login e Cadastro
if (tabBtnLogin && tabBtnCadastro) {
  tabBtnLogin.addEventListener("click", () => {
    tabBtnLogin.classList.add("active");
    tabBtnCadastro.classList.remove("active");
    formLogin.classList.remove("hidden");
    formCadastro.classList.add("hidden");
    limparMensagem();
  });

  tabBtnCadastro.addEventListener("click", () => {
    tabBtnCadastro.classList.add("active");
    tabBtnLogin.classList.remove("active");
    formCadastro.classList.remove("hidden");
    formLogin.classList.add("hidden");
    limparMensagem();
  });
}

// Submissão do Formulário de Registo (Criar Conta)
if (formCadastro) {
  formCadastro.addEventListener("submit", async (e) => {
    e.preventDefault();
    limparMensagem();

    const email = document.getElementById("cad-email").value.trim();
    const senha = document.getElementById("cad-senha").value;

try {
      const credencial = await createUserWithEmailAndPassword(auth, email, senha);
      await sendEmailVerification(credencial.user);

      // Desconecta de imediato para não entrar sem validar o e-mail
      await signOut(auth);

      exibirMensagem("Conta criada com sucesso! Enviámos um link de confirmação para o seu e-mail. Valide a sua conta antes de entrar.", "sucesso");
      
      // 5000 milissegundos (5 segundos) para dar tempo de ler tranquilamente
      setTimeout(() => {
        modalAuth.classList.add("hidden");
        formCadastro.reset();
        limparMensagem();
      }, 5000);
    } catch (erro) {
      if (erro.code === "auth/email-already-in-use") {
        exibirMensagem("Este e-mail já se encontra registado.", "erro");
      } else if (erro.code === "auth/weak-password") {
        exibirMensagem("A palavra-passe deve ter pelo menos 6 caracteres.", "erro");
      } else {
        exibirMensagem("Erro ao criar conta: " + erro.message, "erro");
      }
    }
  });
}

// Submissão do Formulário de Login (Entrar)
if (formLogin) {
  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    limparMensagem();

    const email = document.getElementById("login-email").value.trim();
    const senha = document.getElementById("login-senha").value;

    try {
      await signInWithEmailAndPassword(auth, email, senha);
      exibirMensagem("Sessão iniciada com sucesso!", "sucesso");
      setTimeout(() => {
        modalAuth.classList.add("hidden");
        formLogin.reset();
      }, 1000);
    } catch (erro) {
      if (erro.code === "auth/invalid-credential" || erro.code === "auth/user-not-found" || erro.code === "auth/wrong-password") {
        exibirMensagem("E-mail ou palavra-passe incorretos.");
      } else {
        exibirMensagem("Erro ao iniciar sessão: " + erro.message);
      }
    }
  });
}

// Terminar Sessão (Logout)
if (btnLogout) {
  btnLogout.addEventListener("click", async () => {
    await signOut(auth);
  });
}

// Ponte de sincronização do Perfil (Nome + Foto) com Firebase Auth e Firestore
window.__nlFirebasePerfil = {
  async salvarNome(novoNome) {
    const user = auth.currentUser;
    if (!user) return { ok: false, motivo: "sem-usuario" };

    const nomeLimpo = String(novoNome || "").trim();
    await updateProfile(user, { displayName: nomeLimpo });
    await setDoc(
      doc(db, "usuarios", user.uid),
      { nomeExibicao: nomeLimpo, email: user.email || "", atualizadoEm: new Date().toISOString() },
      { merge: true }
    );
    return { ok: true };
  },

  async salvarFoto(fotoBase64) {
    const user = auth.currentUser;
    if (!user) return { ok: false, motivo: "sem-usuario" };

    await setDoc(
      doc(db, "usuarios", user.uid),
      { fotoPerfil: fotoBase64 || "", atualizadoEm: new Date().toISOString() },
      { merge: true }
    );
    return { ok: true };
  }
};

// API unificada de sincronização em nuvem (Site + Futuro App Mobile)
window.__nlCloudSync = {
  getUid() {
    return auth.currentUser ? auth.currentUser.uid : null;
  },

  async salvarEstadoCompleto(pacote) {
    const uid = this.getUid();
    if (!uid || !pacote) return false;

    // 1. Grava perfil metabólico, orçamento semanal, alimentos customizados e cache estruturado
    await setDoc(
      doc(db, "usuarios", uid),
      {
        dietaAtivaPerfil: pacote.dietaAtivaPerfil || null,
        orcamentoSemanal: pacote.orcamentoSemanal || null,
        alimentosPersonalizados: pacote.alimentosPersonalizados || [],
        dadosProfissionalCrn: pacote.dadosProfissionalCrn || null,
        pacientesNutri: pacote.pacientesNutri || [],
        storagePessoal: pacote.storagePessoal || {},
        storagePacientes: pacote.storagePacientes || {},
        globaisUsuario: pacote.globaisUsuario || {},
        atualizadoEm: new Date().toISOString()
      },
      { merge: true }
    );

    // 2. Grava cada dia alterado do Diário como documento individual (ideal para o App Mobile)
    const diasAlterados = pacote.diasDiarioAlterados || {};
    const datas = Object.keys(diasAlterados);
    for (const dataIso of datas) {
      const reg = diasAlterados[dataIso];
      if (!reg) continue;
      await setDoc(
        doc(db, "usuarios", uid, "diarios", dataIso),
        {
          data: dataIso,
          qtdRefeicoes: Number(reg.qtdRefeicoes) || 4,
          refeicoes: Array.isArray(reg.refeicoes) ? reg.refeicoes : [],
          atualizadoEm: new Date().toISOString()
        },
        { merge: true }
      );
    }

    return true;
  },

  async carregarEstadoCompleto() {
    const uid = this.getUid();
    if (!uid) return null;
    const snap = await getDoc(doc(db, "usuarios", uid));
    return snap.exists() ? snap.data() : null;
  }
};

// Observador do Estado de Sessão (Login / Logout em tempo real)
export let usuarioAtual = null;

onAuthStateChanged(auth, async (user) => {
  usuarioAtual = user;
  if (user) {
    if (userEmailDisplay) userEmailDisplay.textContent = user.displayName || user.email;
    if (userInfo) userInfo.classList.remove("hidden");
    if (authGuest) authGuest.classList.add("hidden");

    await carregarPerfilNuvem(user);
    const estadoNuvem = await window.__nlCloudSync.carregarEstadoCompleto();
  if (estadoNuvem) {
    window.dispatchEvent(
      new CustomEvent("dadosNuvemCarregados", { detail: estadoNuvem })
    );
  }
    window.dispatchEvent(new CustomEvent("usuarioMudou", { detail: user }));
  } else {
    const apagar = window.rawRemoveItem || ((k) => localStorage.removeItem(k));
    Object.keys(localStorage)
      .filter((chave) =>
        chave.startsWith("nl_") ||
        chave.startsWith("v3_iso__pessoal__") ||
        chave.startsWith("v3_iso__pac_") ||
        chave === "nutricaoLivre_alimentosCustom_v1" ||
        chave === "nutricao_pacientes_cadastrados_v1" ||
        chave === "nutricao_dados_profissional_crn_v1"
      )
      .forEach((chave) => apagar(chave));

    if (userInfo) userInfo.classList.add("hidden");
    if (authGuest) authGuest.classList.remove("hidden");

    window.dispatchEvent(
      new CustomEvent("perfilFirebaseAtualizado", {
        detail: { nome: "", foto: "", email: "" }
      })
    );
    window.dispatchEvent(new CustomEvent("usuarioMudou", { detail: null }));
  }
});
// =========================================================
// AÇÕES DA ABA SEGURANÇA (SENHA, LOGOUT E EXCLUSÃO TOTAL)
// =========================================================
async function reautenticarUsuarioAtual(mensagemPrompt) {
  const user = auth.currentUser;
  if (!user || !user.email) return false;

  const senhaAtual = window.prompt(mensagemPrompt);
  if (!senhaAtual) return false;

  const credencial = EmailAuthProvider.credential(user.email, senhaAtual);
  await reauthenticateWithCredential(user, credencial);
  return true;
}

async function apagarTodosDadosFirestore(uid) {
  const subcolecoes = ["diarios", "avaliacoes"];
  for (const sub of subcolecoes) {
    const snap = await getDocs(collection(db, "usuarios", uid, sub));
    if (!snap.empty) {
      await Promise.all(snap.docs.map((item) => deleteDoc(item.ref)));
    }
  }
  await deleteDoc(doc(db, "usuarios", uid));
}

function exibirFeedbackSenha(texto, tipo) {
  const el = document.getElementById("feedback-senha-perfil");
  if (!el) {
    alert(texto);
    return;
  }
  el.textContent = texto;
  el.className = `nl-seg-feedback ${tipo}`;
  if (tipo === "sucesso") {
    setTimeout(() => el.classList.add("hidden"), 3500);
  }
}

// 1. Alterar Senha
const formAlterarSenha = document.getElementById("form-alterar-senha");
if (formAlterarSenha) {
  formAlterarSenha.addEventListener("submit", async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const user = auth.currentUser;
    if (!user) {
      exibirFeedbackSenha("⚠️ Você precisa estar logado para alterar a senha.", "erro");
      return;
    }

    const inputNova = document.getElementById("nova-senha-conta");
    const inputConfirma = document.getElementById("confirmar-senha-conta");
    const novaSenha = inputNova ? inputNova.value : "";

    if (novaSenha.length < 6) {
      exibirFeedbackSenha("⚠️ A nova senha deve ter no mínimo 6 caracteres.", "erro");
      return;
    }

    exibirFeedbackSenha("⏳ Atualizando senha na sua conta...", "sucesso");

    try {
      await updatePassword(user, novaSenha);
      if (inputNova) inputNova.value = "";
      if (inputConfirma) inputConfirma.value = "";
      exibirFeedbackSenha("✓ Senha atualizada com sucesso!", "sucesso");
    } catch (erro) {
      if (erro.code === "auth/requires-recent-login") {
        try {
          const ok = await reautenticarUsuarioAtual(
            "Por segurança, digite sua SENHA ATUAL para confirmar a troca:"
          );
          if (!ok) {
            exibirFeedbackSenha("⚠️ Alteração cancelada.", "erro");
            return;
          }
          await updatePassword(user, novaSenha);
          if (inputNova) inputNova.value = "";
          if (inputConfirma) inputConfirma.value = "";
          exibirFeedbackSenha("✓ Senha atualizada com sucesso!", "sucesso");
        } catch (erroReauth) {
          exibirFeedbackSenha("⚠️ Senha atual incorreta ou falha na verificação.", "erro");
        }
      } else {
        exibirFeedbackSenha("⚠️ Erro ao atualizar senha: " + erro.message, "erro");
      }
    }
  });
}

// 2. Sair da Conta (Botão da aba Segurança)
const btnPainelLogout = document.getElementById("btn-painel-logout");
if (btnPainelLogout) {
  btnPainelLogout.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    await signOut(auth);
  }, true);
}

// 3. Excluir Conta e Apagar Dados na Nuvem
const btnPainelExcluir = document.getElementById("btn-painel-excluir");
if (btnPainelExcluir) {
  btnPainelExcluir.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const user = auth.currentUser;
    if (!user) {
      alert("Nenhuma sessão ativa para excluir.");
      return;
    }

    const confirmou = window.confirm(
      "Tem certeza que deseja excluir permanentemente sua conta e todos os seus dados (diário, metas, avaliações e perfil)? Essa ação não pode ser desfeita."
    );
    if (!confirmou) return;

    btnPainelExcluir.disabled = true;
    const textoOriginal = btnPainelExcluir.textContent;
    btnPainelExcluir.textContent = "Excluindo conta...";

    try {
      // Se o login tiver mais de 4 minutos, reautentica antes de apagar os dados
      const ultimoLoginMs = user.metadata?.lastSignInTime
        ? new Date(user.metadata.lastSignInTime).getTime()
        : 0;
      if (Date.now() - ultimoLoginMs > 4 * 60 * 1000) {
        const reautenticado = await reautenticarUsuarioAtual(
          "Por segurança, digite sua senha atual para confirmar a exclusão permanente da conta:"
        );
        if (!reautenticado) {
          btnPainelExcluir.disabled = false;
          btnPainelExcluir.textContent = textoOriginal;
          return;
        }
      }

      const uid = user.uid;
      await apagarTodosDadosFirestore(uid);
      await deleteUser(user);

      alert("Sua conta e todos os dados foram excluídos permanentemente.");
      window.location.reload();
    } catch (erro) {
      if (erro.code === "auth/requires-recent-login") {
        try {
          const ok = await reautenticarUsuarioAtual(
            "Digite sua senha atual para confirmar a exclusão da conta:"
          );
          if (ok) {
            const uid = user.uid;
            await apagarTodosDadosFirestore(uid);
            await deleteUser(user);
            alert("Sua conta e todos os dados foram excluídos permanentemente.");
            window.location.reload();
            return;
          }
        } catch (_) {
          alert("Senha atual incorreta. A conta não foi excluída.");
        }
      } else {
        alert("Não foi possível excluir a conta: " + erro.message);
      }
      btnPainelExcluir.disabled = false;
      btnPainelExcluir.textContent = textoOriginal;
    }
  }, true);
}
// =========================================================
// CONEXÃO EM TEMPO REAL: PACIENTE <-> ÁREA DO NUTRICIONISTA
// =========================================================
let unsubListenerProprioUsuario = null;

function normalizarCodigoNutri(codigo) {
  const limpo = String(codigo || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!limpo) return "";
  const sufixo = limpo.startsWith("NUTRI") ? limpo.slice(5) : limpo;
  return sufixo ? `NUTRI-${sufixo}` : "";
}

window.__nlVinculoNutri = {
  getUid() {
    return auth.currentUser ? auth.currentUser.uid : null;
  },

  async garantirCodigoNutricionista() {
    const user = auth.currentUser;
    if (!user) return { ok: false, erro: "nao-logado" };

    try {
      const userRef = doc(db, "usuarios", user.uid);
      const snap = await getDoc(userRef);
      const dados = snap.exists() ? snap.data() : {};

      let codigo = dados.codigoNutricionista || "";
      const nomeProf =
        (dados.nomeExibicao || user.displayName || "").trim() ||
        (user.email ? user.email.split("@")[0] : "Nutricionista");
      const fotoProf = dados.fotoPerfil || "";

      if (!codigo) {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        for (let tentativa = 0; tentativa < 8; tentativa++) {
          let sufixo = "";
          for (let i = 0; i < 4; i++) {
            sufixo += chars[Math.floor(Math.random() * chars.length)];
          }
          const candidato = `NUTRI-${sufixo}`;
          const check = await getDoc(doc(db, "codigosNutricionistas", candidato));
          if (!check.exists()) {
            codigo = candidato;
            break;
          }
        }
        if (!codigo) codigo = `NUTRI-${user.uid.slice(0, 5).toUpperCase()}`;

        await setDoc(
          userRef,
          { codigoNutricionista: codigo, atualizadoEm: new Date().toISOString() },
          { merge: true }
        );
      }

      await setDoc(
        doc(db, "codigosNutricionistas", codigo),
        {
          codigo,
          nutricionistaUid: user.uid,
          nomeProfissional: nomeProf,
          fotoPerfil: fotoProf,
          email: user.email || "",
          atualizadoEm: new Date().toISOString()
        },
        { merge: true }
      );

      return { ok: true, codigo };
    } catch (erro) {
      console.error("Erro ao gerar/ler código do nutricionista:", erro);
      return { ok: false, erro: erro.code || erro.message || "erro-firestore" };
    }
  },

  async buscarNutricionistaPorCodigo(codigoDigitado) {
    const user = auth.currentUser;
    if (!user) return { ok: false, erro: "Faça login primeiro." };

    const codigo = normalizarCodigoNutri(codigoDigitado);
    if (!codigo || codigo.length < 8) {
      return { ok: false, erro: "Digite um código válido (ex: NUTRI-8492)." };
    }

    const snap = await getDoc(doc(db, "codigosNutricionistas", codigo));
    if (!snap.exists()) {
      return { ok: false, erro: "Nenhum nutricionista encontrado com esse código." };
    }

    const info = snap.data();
    if (info.nutricionistaUid === user.uid) {
      return { ok: false, erro: "Você não pode vincular sua conta ao seu próprio código." };
    }

    return {
      ok: true,
      codigo,
      nutricionistaUid: info.nutricionistaUid,
      nomeProfissional: info.nomeProfissional || "Nutricionista",
      fotoPerfil: info.fotoPerfil || "",
      email: info.email || ""
    };
  },

  async conectarAoNutricionista(dadosNutri) {
    const user = auth.currentUser;
    if (!user || !dadosNutri?.nutricionistaUid) return { ok: false };

    const vinculo = {
      uid: dadosNutri.nutricionistaUid,
      codigo: dadosNutri.codigo,
      nome: dadosNutri.nomeProfissional || "Nutricionista",
      foto: dadosNutri.fotoPerfil || "",
      vinculadoEm: new Date().toISOString()
    };

    await setDoc(
      doc(db, "usuarios", user.uid),
      {
        nutricionistaVinculadoUid: dadosNutri.nutricionistaUid,
        nutricionistaVinculadoInfo: vinculo,
        atualizadoEm: new Date().toISOString()
      },
      { merge: true }
    );

    window.dispatchEvent(new CustomEvent("vinculoNutriAtualizado", { detail: vinculo }));
    return { ok: true, vinculo };
  },

  async desvincularNutricionista() {
    const user = auth.currentUser;
    if (!user) return { ok: false };

    await setDoc(
      doc(db, "usuarios", user.uid),
      {
        nutricionistaVinculadoUid: "",
        nutricionistaVinculadoInfo: null,
        atualizadoEm: new Date().toISOString()
      },
      { merge: true }
    );

    window.dispatchEvent(new CustomEvent("vinculoNutriAtualizado", { detail: null }));
    return { ok: true };
  },

  async obterVinculoAtual() {
    const user = auth.currentUser;
    if (!user) return null;
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return d.nutricionistaVinculadoUid ? d.nutricionistaVinculadoInfo || { uid: d.nutricionistaVinculadoUid } : null;
  },

  observarPacientesConectados(callback) {
    const user = auth.currentUser;
    if (!user) return () => {};

    const q = query(
      collection(db, "usuarios"),
      where("nutricionistaVinculadoUid", "==", user.uid)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const lista = snapshot.docs.map((d) => ({
          uid: d.id,
          ...d.data()
        }));
        callback(lista);
      },
      (erro) => {
        console.warn("Aviso ao observar pacientes conectados:", erro);
      }
    );
  },

  observarDiarioRemotoPaciente(pacienteUid, dataIso, callback) {
    if (!pacienteUid || !dataIso) return () => {};
    return onSnapshot(
      doc(db, "usuarios", pacienteUid, "diarios", String(dataIso)),
      (snap) => {
        callback(snap.exists() ? snap.data() : null);
      }
    );
  },

  async salvarDiarioRemotoPaciente(pacienteUid, dataIso, registroDia, metasOpcionais = null) {
    const nutri = auth.currentUser;
    if (!nutri || !pacienteUid || !dataIso) return false;

    const nomeNutri =
      (nutri.displayName || "").trim() ||
      (localStorage.getItem("nl_usuario_nome_perfil_v1") || "").trim() ||
      "Nutricionista";

    const refeicoesPrescritas = (registroDia.refeicoes || []).map((r) => ({
      ...r,
      prescritoPorNutri: true
    }));

    const payloadDia = {
      data: String(dataIso),
      qtdRefeicoes: Number(registroDia.qtdRefeicoes) || refeicoesPrescritas.length || 4,
      refeicoes: refeicoesPrescritas,
      prescritoPorNutri: true,
      editadoPorUid: nutri.uid,
      editadoPorNome: nomeNutri,
      atualizadoEm: new Date().toISOString()
    };

    // 1. Grava no documento diário da subcoleção (tempo real para site e app mobile)
    await setDoc(
      doc(db, "usuarios", pacienteUid, "diarios", String(dataIso)),
      payloadDia,
      { merge: true }
    );

    // 2. Sincroniza também o espelho de storagePessoal do paciente para manter consistência
    const pacSnap = await getDoc(doc(db, "usuarios", pacienteUid));
    const pacDados = pacSnap.exists() ? pacSnap.data() : {};
    const storagePessoal = { ...(pacDados.storagePessoal || {}) };

    let mapaDias = {};
    try {
      mapaDias = JSON.parse(storagePessoal["v3_iso__pessoal__diario_alimentar_dias"] || "{}");
    } catch (_) {}

    mapaDias[String(dataIso)] = {
      qtdRefeicoes: payloadDia.qtdRefeicoes,
      refeicoes: refeicoesPrescritas,
      prescritoPorNutri: true,
      editadoPorNome: nomeNutri
    };
    storagePessoal["v3_iso__pessoal__diario_alimentar_dias"] = JSON.stringify(mapaDias);

    const updatePaciente = {
      storagePessoal,
      ultimaPrescricaoEm: new Date().toISOString(),
      ultimaPrescricaoPor: nomeNutri
    };

    if (metasOpcionais && Number(metasOpcionais.kcal) > 0) {
      storagePessoal["v3_iso__pessoal__dieta_ativa_perfil"] = JSON.stringify(metasOpcionais);
      updatePaciente.dietaAtivaPerfil = metasOpcionais;
    }

    await setDoc(doc(db, "usuarios", pacienteUid), updatePaciente, { merge: true });
    return true;
  },
  observarPerfilRemotoPaciente(pacienteUid, callback) {
    if (!pacienteUid) return () => {};
    return onSnapshot(doc(db, "usuarios", pacienteUid), (snap) => {
      callback(snap.exists() ? snap.data() : null);
    });
  },

  async salvarStorageRemotoPaciente(pacienteUid, mapaChavesPessoal) {
    const nutri = auth.currentUser;
    if (!nutri || !pacienteUid || !mapaChavesPessoal) return false;

    const pacSnap = await getDoc(doc(db, "usuarios", pacienteUid));
    const pacDados = pacSnap.exists() ? pacSnap.data() : {};
    const storagePessoal = { ...(pacDados.storagePessoal || {}) };

    Object.keys(mapaChavesPessoal).forEach((k) => {
      if (typeof mapaChavesPessoal[k] === "string") {
        storagePessoal[k] = mapaChavesPessoal[k];
      }
    });

    const payloadUpdate = {
      storagePessoal,
      atualizadoEm: new Date().toISOString()
    };

    if (mapaChavesPessoal["v3_iso__pessoal__dieta_ativa_perfil"]) {
      try {
        payloadUpdate.dietaAtivaPerfil = JSON.parse(
          mapaChavesPessoal["v3_iso__pessoal__dieta_ativa_perfil"]
        );
      } catch (_) {}
    }

    if (
      mapaChavesPessoal["v3_iso__pessoal__ciclo_semanal_inicio"] ||
      mapaChavesPessoal["v3_iso__pessoal__orcamentos_semanais_ciclos"]
    ) {
      try {
        payloadUpdate.orcamentoSemanal = {
          cicloInicio: storagePessoal["v3_iso__pessoal__ciclo_semanal_inicio"] || null,
          ciclos: storagePessoal["v3_iso__pessoal__orcamentos_semanais_ciclos"]
            ? JSON.parse(storagePessoal["v3_iso__pessoal__orcamentos_semanais_ciclos"])
            : null
        };
      } catch (_) {}
    }

    await setDoc(doc(db, "usuarios", pacienteUid), payloadUpdate, { merge: true });
    return true;
  },
};

// Escuta em tempo real na conta do paciente (recebe dietas montadas pelo nutricionista ao vivo)
onAuthStateChanged(auth, (user) => {
  if (unsubListenerProprioUsuario) {
    unsubListenerProprioUsuario();
    unsubListenerProprioUsuario = null;
  }
  if (!user) return;

  let primeiraLeitura = true;
  unsubListenerProprioUsuario = onSnapshot(doc(db, "usuarios", user.uid), (snap) => {
    if (primeiraLeitura) {
      primeiraLeitura = false;
      return;
    }
    if (!snap.exists()) return;
    const dados = snap.data();
    window.dispatchEvent(
      new CustomEvent("vinculoNutriAtualizado", {
        detail: dados.nutricionistaVinculadoUid ? dados.nutricionistaVinculadoInfo || null : null
      })
    );
    window.dispatchEvent(new CustomEvent("dadosNuvemCarregados", { detail: dados }));
  });
});
// =========================================================
// CORREÇÃO DO BOTÃO ENTRAR / CRIAR CONTA + AVATAR PADRÃO SEU JUCA
// =========================================================
const AVATAR_PADRAO_SEU_JUCA = "seu-juca.jfif";

function aplicarAvatarPadraoSeuJuca(fotoPersonalizada) {
  const srcFinal =
    fotoPersonalizada &&
    String(fotoPersonalizada).trim() &&
    !String(fotoPersonalizada).includes("favicon.svg")
      ? fotoPersonalizada
      : AVATAR_PADRAO_SEU_JUCA;

  const seletoresAvatar = [
    "#avatar-foto-img",
    "#user-avatar",
    "#perfil-avatar-preview",
    "#seguranca-foto-preview",
    ".sidebar-avatar"
  ];

  document.querySelectorAll(seletoresAvatar.join(", ")).forEach((img) => {
    if (img && img.tagName === "IMG") {
      img.src = srcFinal;
      img.onerror = () => {
        img.src = AVATAR_PADRAO_SEU_JUCA;
      };
    }
  });
}

function abrirModalAutenticacao() {
  const modal = document.getElementById("modal-auth");
  if (!modal) {
    console.warn("Elemento #modal-auth não encontrado no index.html.");
    return;
  }

  modal.hidden = false;
  modal.classList.remove("hidden");
  modal.classList.add("active");
  modal.style.setProperty("display", "flex", "important");
  modal.style.setProperty("opacity", "1", "important");
  modal.style.setProperty("pointer-events", "auto", "important");
  modal.style.setProperty("z-index", "99999", "important");

  const primeiroInput = modal.querySelector("input[type='email'], input");
  if (primeiroInput) setTimeout(() => primeiroInput.focus(), 50);
}

function fecharModalAutenticacao() {
  const modal = document.getElementById("modal-auth");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.classList.remove("active");
  modal.style.setProperty("display", "none", "important");
}

document.addEventListener(
  "click",
  (e) => {
    const alvo = e.target;
    if (!(alvo instanceof Element)) return;

    const btnAbrir = alvo.closest("#btn-abrir-auth, button");
    if (btnAbrir) {
      const textoBtn = (btnAbrir.textContent || "").trim().toLowerCase();
      if (btnAbrir.id === "btn-abrir-auth" || textoBtn === "entrar / criar conta") {
        e.preventDefault();
        e.stopPropagation();
        abrirModalAutenticacao();
        return;
      }
    }

    const modal = document.getElementById("modal-auth");
    if (alvo.closest("#btn-fechar-modal") || (modal && alvo === modal)) {
      e.preventDefault();
      fecharModalAutenticacao();
    }
  },
  true
);

window.addEventListener("perfilFirebaseAtualizado", (e) => {
  const foto = e.detail?.foto || "";
  aplicarAvatarPadraoSeuJuca(foto);
  setTimeout(() => aplicarAvatarPadraoSeuJuca(foto), 60);
});

aplicarAvatarPadraoSeuJuca(localStorage.getItem("nl_usuario_foto_perfil_v1") || "");
// =========================================================
// ENVIO DOS FORMULÁRIOS DE LOGIN E CADASTRO (MODAL AUTH)
// =========================================================
function mostrarAlertaModalAuth(texto, tipo = "erro") {
  const box = document.getElementById("auth-mensagem");
  if (!box) {
    alert(texto);
    return;
  }
  box.textContent = texto;
  box.classList.remove("hidden");
  box.style.display = "block";
  if (tipo === "sucesso") {
    box.style.background = "rgba(16, 185, 129, 0.16)";
    box.style.border = "1px solid rgba(16, 185, 129, 0.45)";
    box.style.color = "#6ee7b7";
  } else {
    box.style.background = "rgba(239, 68, 68, 0.16)";
    box.style.border = "1px solid rgba(239, 68, 68, 0.45)";
    box.style.color = "#fca5a5";
  }
}

function traduzirErroFirebaseAuth(codigo) {
  switch (codigo) {
    case "auth/email-already-in-use":
      return "Este e-mail já está cadastrado. Clique na aba 'Entrar' acima.";
    case "auth/invalid-email":
      return "Digite um endereço de e-mail válido.";
    case "auth/weak-password":
      return "A senha deve ter pelo menos 6 caracteres.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "E-mail ou senha incorretos.";
    case "auth/too-many-requests":
      return "Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.";
    default:
      return "Não foi possível concluir a operação (" + (codigo || "erro") + ").";
  }
}

// Intercepta o envio do Cadastro (#form-cadastro)
document.addEventListener(
  "submit",
  async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;

    if (form.id === "form-cadastro") {
      e.preventDefault();
      e.stopImmediatePropagation();

      const nome = (document.getElementById("cadastro-nome")?.value || "").trim();
      const email = (document.getElementById("cadastro-email")?.value || "").trim();
      const senha = document.getElementById("cadastro-senha")?.value || "";
      const btnSubmit = form.querySelector("button[type='submit']");

      if (!email || senha.length < 6) {
        mostrarAlertaModalAuth("⚠️ Preencha um e-mail válido e uma senha com no mínimo 6 caracteres.", "erro");
        return;
      }

      const textoOrig = btnSubmit ? btnSubmit.textContent : "";
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = "Criando conta...";
      }
      mostrarAlertaModalAuth("⏳ Criando sua conta...", "sucesso");

      try {
        const cred = await createUserWithEmailAndPassword(auth, email, senha);
        const nomeFinal = nome || email.split("@")[0];

        await updateProfile(cred.user, { displayName: nomeFinal }).catch(() => {});
        await setDoc(
          doc(db, "usuarios", cred.user.uid),
          {
            nomeExibicao: nomeFinal,
            email,
            atualizadoEm: new Date().toISOString()
          },
          { merge: true }
        ).catch(() => {});

        sendEmailVerification(cred.user).catch(() => {});

        mostrarAlertaModalAuth("✓ Conta criada com sucesso!", "sucesso");
        form.reset();
        setTimeout(() => {
          fecharModalAutenticacao();
          const box = document.getElementById("auth-mensagem");
          if (box) box.classList.add("hidden");
        }, 700);
      } catch (erro) {
        mostrarAlertaModalAuth("⚠️ " + traduzirErroFirebaseAuth(erro.code), "erro");
      } finally {
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = textoOrig || "Criar Minha Conta";
        }
      }
      return;
    }

    if (form.id === "form-login") {
      e.preventDefault();
      e.stopImmediatePropagation();

      const email = (document.getElementById("login-email")?.value || "").trim();
      const senha = document.getElementById("login-senha")?.value || "";
      const btnSubmit = form.querySelector("button[type='submit']");

      if (!email || !senha) {
        mostrarAlertaModalAuth("⚠️ Informe seu e-mail e sua senha.", "erro");
        return;
      }

      const textoOrig = btnSubmit ? btnSubmit.textContent : "";
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = "Entrando...";
      }
      mostrarAlertaModalAuth("⏳ Conectando...", "sucesso");

      try {
        await signInWithEmailAndPassword(auth, email, senha);
        mostrarAlertaModalAuth("✓ Login realizado com sucesso!", "sucesso");
        form.reset();
        setTimeout(() => {
          fecharModalAutenticacao();
          const box = document.getElementById("auth-mensagem");
          if (box) box.classList.add("hidden");
        }, 600);
      } catch (erro) {
        mostrarAlertaModalAuth("⚠️ " + traduzirErroFirebaseAuth(erro.code), "erro");
      } finally {
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = textoOrig || "Entrar na Conta";
        }
      }
    }
  },
  true
);
// =========================================================
// BANCO COLABORATIVO GLOBAL DE ALIMENTOS (COMUNIDADE)
// =========================================================
(function iniciarServicoComunidadeAlimentos() {
  const KEY_CACHE_COMUNIDADE = "nl_comunidade_alimentos_cache_v1";
  const KEY_SYNC_COMUNIDADE = "nl_comunidade_alimentos_last_sync_v1";
  let sincronizando = false;

  function normTextoAlim(txt) {
    return String(txt || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function lerCacheLocal() {
    try {
      const raw = localStorage.getItem(KEY_CACHE_COMUNIDADE);
      const lista = raw ? JSON.parse(raw) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (_) {
      return [];
    }
  }

  function salvarCacheLocal(lista) {
    try {
      localStorage.setItem(KEY_CACHE_COMUNIDADE, JSON.stringify(lista));
    } catch (_) {}
  }

  function detectarSeloNutri() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || "";
        if (k.includes("crn") || k.includes("profissional")) {
          const val = localStorage.getItem(k) || "";
          if (/\d{3,}/.test(val)) return true;
        }
      }
    } catch (_) {}
    return false;
  }

  async function sincronizarComunidade(forcarCompleto = false) {
    if (sincronizando) return lerCacheLocal();
    sincronizando = true;

    try {
      const cacheAtual = lerCacheLocal();
      let ultimoTimestamp = 0;

      if (!forcarCompleto && cacheAtual.length > 0) {
        const maiorCriadoEm = cacheAtual.reduce(
          (max, it) => Math.max(max, Number(it?.criadoEm) || 0),
          0
        );
        // Margem de 30s evita perder alimentos caso o relógio de outro aparelho esteja levemente atrasado
        ultimoTimestamp = maiorCriadoEm > 30000 ? maiorCriadoEm - 30000 : 0;
      }

      const colRef = collection(db, "alimentos_comunidade");
      const q =
        ultimoTimestamp > 0
          ? query(colRef, where("criadoEm", ">", ultimoTimestamp), orderBy("criadoEm", "asc"))
          : query(colRef, orderBy("criadoEm", "asc"));

      const snap = await getDocs(q);

      if (snap.empty && !forcarCompleto) {
        localStorage.setItem(KEY_SYNC_COMUNIDADE, String(Date.now()));
        return cacheAtual;
      }

      const mapaPorId = new Map();
      if (!forcarCompleto) {
        cacheAtual.forEach((it) => {
          if (it && it.id) mapaPorId.set(it.id, it);
        });
      }

      snap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        if ((d.denuncias || 0) >= 3) {
          mapaPorId.delete(docSnap.id);
          return;
        }
        const porcao = Math.max(1, Number(d.porcaoGramas) || 100);
        const pPorcao = Number(d.protPorcao ?? d.prot100 ?? 0);
        const gPorcao = Number(d.gordPorcao ?? d.gord100 ?? 0);
        const cPorcao = Number(d.carbPorcao ?? d.carb100 ?? 0);
        const kPorcao = Number(
          d.kcalPorcao ?? Math.round(pPorcao * 4 + gPorcao * 9 + cPorcao * 4)
        );

        mapaPorId.set(docSnap.id, {
          id: docSnap.id,
          nome: String(d.nome || "").trim(),
          nomeNormalizado: normTextoAlim(d.nome || ""),
          porcaoGramas: porcao,
          medidaPadrao: String(d.medidaPadrao || "").trim(),
          protPorcao: pPorcao,
          gordPorcao: gPorcao,
          carbPorcao: cPorcao,
          kcalPorcao: kPorcao,
          prot100: Number(d.prot100 ?? ((pPorcao * 100) / porcao).toFixed(4)),
          gord100: Number(d.gord100 ?? ((gPorcao * 100) / porcao).toFixed(4)),
          carb100: Number(d.carb100 ?? ((cPorcao * 100) / porcao).toFixed(4)),
          kcal100: Number(d.kcal100 ?? Math.round((kPorcao * 100) / porcao)),
          seloNutri: Boolean(d.seloNutri),
          origem: "comunidade",
          criadoEm: Number(d.criadoEm) || 0
        });
      });

      const listaFinal = Array.from(mapaPorId.values()).sort(
        (a, b) => (b.criadoEm || 0) - (a.criadoEm || 0)
      );
      salvarCacheLocal(listaFinal);
      localStorage.setItem(KEY_SYNC_COMUNIDADE, String(Date.now()));
      window.dispatchEvent(new CustomEvent("comunidadeAlimentosAtualizada", { detail: listaFinal }));
      return listaFinal;
    } catch (err) {
      console.warn("[Comunidade Alimentos] Usando cache local:", err?.message || err);
      return lerCacheLocal();
    } finally {
      sincronizando = false;
    }
  }

  async function publicarAlimentoNaComunidade(item) {
    const porcao = Math.max(1, Number(item.porcaoGramas) || 100);
    const pPorcao = Math.max(0, Number(item.protPorcao) || 0);
    const gPorcao = Math.max(0, Number(item.gordPorcao) || 0);
    const cPorcao = Math.max(0, Number(item.carbPorcao) || 0);
    const kPorcao = Math.round(pPorcao * 4 + gPorcao * 9 + cPorcao * 4);
    const nomeLimpo = String(item.nome || "").trim();
    const nomeNorm = normTextoAlim(nomeLimpo);
    const medidaLimpa = String(item.medidaPadrao || "").trim();

    const payload = {
      nome: nomeLimpo,
      nomeNormalizado: nomeNorm,
      porcaoGramas: porcao,
      medidaPadrao: medidaLimpa,
      protPorcao: Number(pPorcao.toFixed(2)),
      gordPorcao: Number(gPorcao.toFixed(2)),
      carbPorcao: Number(cPorcao.toFixed(2)),
      kcalPorcao: kPorcao,
      prot100: Number(((pPorcao * 100) / porcao).toFixed(4)),
      gord100: Number(((gPorcao * 100) / porcao).toFixed(4)),
      carb100: Number(((cPorcao * 100) / porcao).toFixed(4)),
      kcal100: Math.round((kPorcao * 100) / porcao),
      criadoPorUid: auth.currentUser?.uid || "anonimo",
      seloNutri: detectarSeloNutri(),
      criadoEm: Date.now(),
      denuncias: 0
    };

    // Evita publicar duplicata exata (mesmo nome + mesma porção + mesmos macros)
    const cacheAtual = lerCacheLocal();
    const duplicado = cacheAtual.find(
      (ex) =>
        normTextoAlim(ex.nome) === nomeNorm &&
        Number(ex.porcaoGramas) === porcao &&
        Math.abs(Number(ex.protPorcao) - payload.protPorcao) < 0.2 &&
        Math.abs(Number(ex.carbPorcao) - payload.carbPorcao) < 0.2
    );
    if (duplicado) {
      return { ok: true, duplicado: true, item: duplicado };
    }

    // Atualiza o cache local imediatamente para aparecer sem demora
    const tempItem = { ...payload, id: "local_" + Date.now(), origem: "comunidade" };
    salvarCacheLocal([tempItem, ...cacheAtual]);
    window.dispatchEvent(new CustomEvent("comunidadeAlimentosAtualizada"));

    if (!auth.currentUser) {
      return { ok: false, motivo: "nao-autenticado", item: tempItem };
    }

    try {
      const docRef = await addDoc(collection(db, "alimentos_comunidade"), payload);
      const salvoNuvem = { ...payload, id: docRef.id, origem: "comunidade" };
      const atualizado = [
        salvoNuvem,
        ...lerCacheLocal().filter((x) => x.id !== tempItem.id)
      ];
      salvarCacheLocal(atualizado);
      window.dispatchEvent(new CustomEvent("comunidadeAlimentosAtualizada", { detail: atualizado }));
      return { ok: true, item: salvoNuvem };
    } catch (err) {
      console.error("[Comunidade Alimentos] Falha ao enviar para nuvem:", err);
      return { ok: false, motivo: err?.code || "erro-firestore", item: tempItem };
    }
  }

  window.__nlComunidadeAlimentos = {
    obterCache: lerCacheLocal,
    sincronizar: sincronizarComunidade,
    publicar: publicarAlimentoNaComunidade
  };

  setTimeout(() => sincronizarComunidade(false), 600);
  window.addEventListener("usuarioMudou", () => sincronizarComunidade(false));
})();
// =========================================================
// PONTE DE AUTENTICAÇÃO E VERIFICAÇÃO PARA INICIAR CONSULTA
// =========================================================
(function iniciarPonteAuthConsulta() {
  window.__nlAuthConsulta = {
    obterUsuario() {
      return auth.currentUser || null;
    },
    async recarregarEVerificar() {
      const user = auth.currentUser;
      if (!user) return { logado: false, verificado: false, email: "" };
      await user.reload();
      const atualizado = auth.currentUser;
      return {
        logado: true,
        verificado: Boolean(atualizado && atualizado.emailVerified),
        email: (atualizado && atualizado.email) || ""
      };
    },
    async reenviarEmail() {
      const user = auth.currentUser;
      if (!user) throw new Error("Usuário não autenticado.");
      await sendEmailVerification(user);
      return true;
    },
    abrirModalAuth() {
      const btnAbrir = document.getElementById("btn-abrir-auth");
      if (btnAbrir) {
        btnAbrir.click();
        return;
      }
      const modal = document.getElementById("modal-auth");
      if (modal) modal.classList.remove("hidden");
    }
  };

  onAuthStateChanged(auth, (user) => {
    window.dispatchEvent(
      new CustomEvent("nlAuthConsultaMudou", {
        detail: {
          logado: Boolean(user),
          verificado: Boolean(user && user.emailVerified),
          email: (user && user.email) || ""
        }
      })
    );
  });
})();
// =========================================================
// OLHO DE VISIBILIDADE DE SENHA E RECUPERAÇÃO DE SENHA
// =========================================================
(function iniciarRecursosLoginSenha() {
  const SVG_OLHO_ABERTO = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
      <circle cx="12" cy="12" r="3"></circle>
    </svg>`;

  const SVG_OLHO_FECHADO = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
      <line x1="1" y1="1" x2="23" y2="23"></line>
    </svg>`;

  function injetarOlhoNoInputSenha(inputSenha) {
    if (!inputSenha || inputSenha.dataset.olhoInjetado === "true") return;
    inputSenha.dataset.olhoInjetado = "true";

    const wrapper = document.createElement("div");
    wrapper.style.cssText = "position:relative; display:flex; align-items:center; width:100%;";

    inputSenha.parentNode.insertBefore(wrapper, inputSenha);
    wrapper.appendChild(inputSenha);

    inputSenha.style.paddingRight = "40px";
    inputSenha.style.width = "100%";
    inputSenha.style.boxSizing = "border-box";

    const btnOlho = document.createElement("button");
    btnOlho.type = "button";
    btnOlho.title = "Mostrar ou ocultar senha";
    btnOlho.setAttribute("aria-label", "Mostrar ou ocultar senha");
    btnOlho.innerHTML = SVG_OLHO_ABERTO;
    btnOlho.style.cssText = [
      "position:absolute",
      "right:10px",
      "top:50%",
      "transform:translateY(-50%)",
      "background:transparent",
      "border:none",
      "color:#9ca3af",
      "cursor:pointer",
      "padding:4px",
      "display:inline-flex",
      "align-items:center",
      "justify-content:center",
      "line-height:1",
      "transition:color 0.15s ease"
    ].join(";");

    btnOlho.addEventListener("mouseenter", () => {
      btnOlho.style.color = "#34d399";
    });
    btnOlho.addEventListener("mouseleave", () => {
      btnOlho.style.color = inputSenha.type === "text" ? "#34d399" : "#9ca3af";
    });

    btnOlho.addEventListener("click", (e) => {
      e.preventDefault();
      const visivel = inputSenha.type === "text";
      inputSenha.type = visivel ? "password" : "text";
      btnOlho.innerHTML = visivel ? SVG_OLHO_ABERTO : SVG_OLHO_FECHADO;
      btnOlho.style.color = visivel ? "#9ca3af" : "#34d399";
      inputSenha.focus();
    });

    wrapper.appendChild(btnOlho);
  }

  function exibirAvisoModalAuth(texto, tipo) {
    const box = document.getElementById("auth-mensagem");
    if (!box) {
      alert(texto);
      return;
    }
    box.classList.remove("hidden");
    box.style.display = "block";
    box.textContent = texto;

    if (tipo === "sucesso") {
      box.style.background = "rgba(16, 185, 129, 0.15)";
      box.style.border = "1px solid rgba(16, 185, 129, 0.45)";
      box.style.color = "#6ee7b7";
    } else if (tipo === "aviso") {
      box.style.background = "rgba(245, 158, 11, 0.15)";
      box.style.border = "1px solid rgba(245, 158, 11, 0.45)";
      box.style.color = "#fde68a";
    } else {
      box.style.background = "rgba(239, 68, 68, 0.16)";
      box.style.border = "1px solid rgba(239, 68, 68, 0.45)";
      box.style.color = "#fca5a5";
    }
  }

  function configurarModalLogin() {
    const fLogin = document.getElementById("form-login");
    const fCadastro = document.getElementById("form-cadastro");

    if (fLogin) {
      fLogin.querySelectorAll('input[type="password"]').forEach(injetarOlhoNoInputSenha);
    }
    if (fCadastro) {
      fCadastro.querySelectorAll('input[type="password"]').forEach(injetarOlhoNoInputSenha);
    }

    if (fLogin && !document.getElementById("btn-nl-recuperar-senha")) {
      const btnSubmit = fLogin.querySelector('button[type="submit"]');
      if (!btnSubmit) return;

      const linhaRecuperar = document.createElement("div");
      linhaRecuperar.style.cssText = "display:flex; justify-content:flex-end; margin:-2px 0 10px 0;";

      const btnRecuperar = document.createElement("button");
      btnRecuperar.type = "button";
      btnRecuperar.id = "btn-nl-recuperar-senha";
      btnRecuperar.textContent = "🔑 Recuperar senha";
      btnRecuperar.style.cssText = [
        "background:transparent",
        "border:none",
        "color:#34d399",
        "font-size:0.78rem",
        "font-weight:700",
        "cursor:pointer",
        "padding:2px 4px",
        "text-decoration:underline",
        "text-underline-offset:3px"
      ].join(";");

      btnRecuperar.addEventListener("click", async (e) => {
        e.preventDefault();
        const inputEmail = fLogin.querySelector('input[type="email"]');
        const email = (inputEmail ? inputEmail.value : "").trim();

        if (!email || !email.includes("@")) {
          exibirAvisoModalAuth("⚠️ Digite seu e-mail no campo acima e clique novamente em Recuperar senha.", "aviso");
          if (inputEmail) inputEmail.focus();
          return;
        }

        btnRecuperar.disabled = true;
        const textoOriginal = btnRecuperar.textContent;
        btnRecuperar.textContent = "Enviando link...";

        try {
          await sendPasswordResetEmail(auth, email);
          exibirAvisoModalAuth(
            "✅ Link de redefinição enviado para " + email + "! Verifique sua caixa de entrada e a pasta de spam.",
            "sucesso"
          );
        } catch (err) {
          const code = err && err.code ? err.code : "";
          if (code === "auth/invalid-email") {
            exibirAvisoModalAuth("⚠️ O endereço de e-mail informado é inválido.", "erro");
          } else if (code === "auth/too-many-requests") {
            exibirAvisoModalAuth("⚠️ Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.", "erro");
          } else {
            exibirAvisoModalAuth("⚠️ Não foi possível enviar o link agora. Confira o e-mail e tente novamente.", "erro");
          }
        } finally {
          btnRecuperar.disabled = false;
          btnRecuperar.textContent = textoOriginal;
        }
      });

      linhaRecuperar.appendChild(btnRecuperar);
      btnSubmit.parentNode.insertBefore(linhaRecuperar, btnSubmit);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", configurarModalLogin);
  } else {
    configurarModalLogin();
  }
})();