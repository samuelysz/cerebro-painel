"use strict";

/* Fonte das notas no celular: lê o repositório privado direto do GitHub.
   A chave e a última cópia das notas ficam só neste navegador. "Sair" apaga as duas. */
window.fonteCerebro = (() => {
  const REPO = "https://api.github.com/repos/samuelysz/cerebro";
  const CHAVE = "cerebro.chave";
  const COPIA = "cerebro.copia";
  const INTERVALO = 60000;
  let ultima = 0;
  let emCurso = null;
  let motivo = "";

  const chave = () => localStorage.getItem(CHAVE);
  function copia() {
    try { return JSON.parse(localStorage.getItem(COPIA)); } catch { return null; }
  }
  function sair(texto = "") {
    localStorage.removeItem(CHAVE);
    localStorage.removeItem(COPIA);
    ultima = 0;
    motivo = texto;
  }

  async function pedir(rota, tipo, usada) {
    const r = await fetch(REPO + rota, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${usada}`, Accept: tipo, "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (r.ok) return r;
    const erro = new Error(`GitHub respondeu ${r.status}`);
    if (r.status === 401) erro.chave = "A chave venceu, foi cancelada ou está incompleta. Crie outra no GitHub.";
    if (r.status === 404) erro.chave = "Esta chave não tem acesso às notas. Confira se marcou o repositório cerebro e a permissão Contents.";
    throw erro;
  }

  /* Baixa a lista de arquivos e só o conteúdo dos que mudaram. */
  async function sincronizar(usada) {
    const { tree } = await (await pedir("/git/trees/main?recursive=1", "application/vnd.github+json", usada)).json();
    const visiveis = tree.filter((a) => a.type === "blob" && a.path.endsWith(".md") && !a.path.split("/").some((p) => p.startsWith(".")));
    const antigas = copia() || [];
    const porSha = new Map(antigas.map((n) => [n.sha, n.texto]));
    const notas = await Promise.all(visiveis.map(async ({ path, sha }) => ({
      caminho: path, sha,
      texto: porSha.has(sha) ? porSha.get(sha) : await (await pedir(`/git/blobs/${sha}`, "application/vnd.github.raw+json", usada)).text(),
    })));
    if (chave() !== usada) return "igual"; // saiu ou trocou a chave no meio do caminho
    const resumo = (l) => l.map((n) => n.caminho + n.sha).join();
    if (resumo(notas) === resumo(antigas)) return "igual";
    localStorage.setItem(COPIA, JSON.stringify(notas));
    return "novas";
  }

  async function novidades() {
    if (!chave()) return "sem-chave";
    if (Date.now() - ultima < INTERVALO) return "igual";
    emCurso ||= sincronizar(chave()).finally(() => { emCurso = null; });
    try {
      const estado = await emCurso;
      ultima = Date.now();
      return estado;
    } catch (erro) {
      if (!erro.chave) return "sem-acesso";
      sair(erro.chave);
      return "sem-chave";
    }
  }

  async function ler() {
    if (chave() && !copia()) await novidades();
    document.getElementById("sair").hidden = !chave();
    if (chave() && copia()) return copia();
    throw new Error("sem notas");
  }

  function falhou() {
    if (chave()) return '<h1>Sem acesso ao GitHub</h1><p>Confira a internet e recarregue a página.</p>';
    return `<form id="entrar"><h1>Entrar no Cerebro</h1>
      <p>Cole a chave de leitura do GitHub. Ela fica guardada só neste aparelho.</p>
      <label for="chave">Chave de leitura</label>
      <input id="chave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="github_pat_…">
      <p class="erro" role="alert">${motivo}</p>
      <button type="submit">Entrar</button></form>`;
  }

  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "entrar") return;
    e.preventDefault();
    const valor = document.getElementById("chave").value.trim();
    const erro = e.target.querySelector(".erro");
    // As chaves clássicas (ghp_) abrem todos os repositórios: aqui só entra a restrita.
    if (!/^github_pat_\w+$/.test(valor)) {
      erro.textContent = "Use uma chave do tipo fine-grained, que começa com github_pat_.";
      return;
    }
    const botao = e.target.querySelector("button");
    botao.disabled = true;
    botao.textContent = "Entrando…";
    motivo = "";
    localStorage.setItem(CHAVE, valor);
    const estado = await novidades();
    if (estado === "sem-acesso") {
      sair("Sem acesso ao GitHub. Confira a internet e tente de novo.");
    }
    await abrir(true);
  });

  document.getElementById("sair").addEventListener("click", () => {
    if (!confirm("Sair apaga a chave e as notas guardadas neste aparelho. Continuar?")) return;
    sair();
    document.getElementById("aviso").textContent = "";
    abrir(true);
  });

  // No celular a página costuma ficar aberta: atualiza quando a pessoa volta para ela.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && chave() && Date.now() - ultima >= INTERVALO) buscarNovidades();
  });

  return {
    ler, novidades, falhou,
    avisos: { novas: "Notas atualizadas", igual: "Notas em dia", "sem-acesso": "Sem internet: mostrando a última cópia" },
  };
})();
