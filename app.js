"use strict";

const tela = document.getElementById("tela");
const campoBusca = document.querySelector("#busca input");
const ESTANTES = { README: "README", decisoes: "Decisões", aprendizados: "Aprendizados", pendencias: "Pendências" };
let cerebro = { projetos: [], notas: [] };

/* De onde vêm as notas: deste PC ou, no celular, do GitHub (celular/github.js). */
const fonte = window.fonteCerebro || {
  async ler() {
    const r = await fetch("/api/notas");
    if (!r.ok) throw new Error(r.status);
    return r.json();
  },
  async novidades() {
    const r = await fetch("/api/novidades", { headers: { "X-Painel": "1" } });
    return r.ok ? (await r.json()).estado : "sem-acesso";
  },
  avisos: {
    novas: "Novidades do GitHub baixadas",
    igual: "Em dia com o GitHub",
    "sem-acesso": "Sem acesso ao GitHub: mostrando as notas deste PC",
    conflito: "Há mudanças a juntar: peça ao Claude “atualize o Cerebro”",
  },
  falhou: () => "<h1>O painel está desligado</h1><p>Abra o atalho “Painel do Cerebro” na Área de Trabalho e recarregue esta página.</p>",
};

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const linkNota = (caminho) => `#/nota/${encodeURIComponent(caminho)}`;
const linkSala = (id) => `#/sala/${encodeURIComponent(id)}`;

/* ---------- Markdown: tudo é escapado antes de virar HTML ---------- */

function emLinha(texto) {
  const codigos = [];
  let t = texto.replace(/\u0000/g, "").replace(/`([^`]+)`/g, (_, c) => `\u0000${codigos.push(c) - 1}\u0000`);
  t = esc(t)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\[([^\]]+)\]\(([^\s):]+\.md)\)/g, (_, nome, alvo) => `<a href="${linkNota(alvo)}">${nome}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codigos[i])}</code>`);
}

const celulas = (linha) =>
  linha.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => emLinha(c.trim().replace(/\\\|/g, "|")));

function lista(linhas) {
  const ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  const base = linhas[0].match(ITEM)[1].length;
  const tag = /\d/.test(linhas[0].match(ITEM)[2]) ? "ol" : "ul";
  const itens = [];
  for (const linha of linhas) {
    const m = linha.match(ITEM);
    if (m && m[1].length <= base) itens.push({ texto: m[3], filhos: [] });
    else if (m || itens.at(-1).filhos.length) itens.at(-1).filhos.push(linha);
    else itens.at(-1).texto += " " + linha.trim();
  }
  const html = itens.map(({ texto, filhos }) => {
    const tarefa = texto.match(/^\[([ xX])\]\s+(.*)$/);
    const dentro = filhos.length ? lista(filhos) : "";
    if (!tarefa) return `<li>${emLinha(texto)}${dentro}</li>`;
    const feita = tarefa[1] !== " ";
    return `<li class="tarefa${feita ? " feita" : ""}"><span class="caixa" role="img" aria-label="${feita ? "Feita" : "Aberta"}"></span><div>${emLinha(tarefa[2])}${dentro}</div></li>`;
  });
  return `<${tag}>${html.join("")}</${tag}>`;
}

function markdown(texto) {
  const linhas = texto.replace(/\r/g, "").split("\n");
  const saida = [];
  const ehItem = (l) => /^\s*([-*]|\d+\.)\s+/.test(l);
  const ehBloco = (l) => !l.trim() || /^(#{1,6} |```|>|\|)/.test(l) || ehItem(l);
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("```")) {
      const bloco = [];
      while (++i < linhas.length && !linhas[i].startsWith("```")) bloco.push(linhas[i]);
      i++;
      saida.push(`<pre><code>${esc(bloco.join("\n"))}</code></pre>`);
    } else if (l.startsWith("<!--")) {
      while (i < linhas.length && !linhas[i].includes("-->")) i++;
      i++;
    } else if (/^#{1,6} /.test(l)) {
      const [, marca, t] = l.match(/^(#{1,6}) (.*)$/);
      const nivel = Math.min(marca.length + 1, 6);
      saida.push(`<h${nivel}>${emLinha(t)}</h${nivel}>`);
      i++;
    } else if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) {
      saida.push("<hr>");
      i++;
    } else if (l.startsWith("|") && /^\|[\s:|-]+\|?\s*$/.test(linhas[i + 1] || "")) {
      const cab = celulas(l);
      const corpo = [];
      i += 2;
      while (i < linhas.length && linhas[i].startsWith("|")) corpo.push(celulas(linhas[i++]));
      saida.push(`<div class="rolagem"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${corpo.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else if (ehItem(l)) {
      const bloco = [];
      while (i < linhas.length && linhas[i].trim() && (ehItem(linhas[i]) || /^\s+/.test(linhas[i]) || !ehBloco(linhas[i]))) bloco.push(linhas[i++]);
      saida.push(lista(bloco));
    } else if (l.startsWith(">")) {
      const bloco = [];
      while (i < linhas.length && linhas[i].startsWith(">")) bloco.push(linhas[i++].replace(/^>\s?/, ""));
      saida.push(`<blockquote>${markdown(bloco.join("\n"))}</blockquote>`);
    } else {
      const bloco = [linhas[i++]];
      while (i < linhas.length && !ehBloco(linhas[i])) bloco.push(linhas[i++]);
      saida.push(`<p>${emLinha(bloco.join(" "))}</p>`);
    }
  }
  return saida.join("");
}

/* ---------- Telas ---------- */

function luz(dias) {
  if (dias === null) return ["apagada", "Sem data de atualização"];
  const quando = dias <= 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`;
  if (dias <= 14) return ["acesa", `Atualizado ${quando}`];
  if (dias <= 45) return ["meia-luz", `Atualizado ${quando}`];
  return ["apagada", `Parado ${quando}`];
}

const notasInbox = () => cerebro.notas.filter((n) => n.caminho.startsWith("inbox/")).sort((a, b) => b.data.localeCompare(a.data));

const salas = () => [...cerebro.projetos].sort((a, b) => (a.diasParado ?? Infinity) - (b.diasParado ?? Infinity) || a.nome.localeCompare(b.nome, "pt-BR"));
const registros = (p) => p.marcos.filter((m) => m.tipo !== "início");
const textoPendencias = (n) => (n ? plural(n, "pendência", "pendências") : "sem pendências");

function cabecalho(aqui) {
  const abertas = cerebro.projetos.reduce((s, p) => s + p.abertas.length, 0);
  const opcao = (rota, nome) => `<a href="#/${rota}"${rota === aqui ? ' aria-current="page"' : ""}>${nome}</a>`;
  return `<div class="chegada"><div><h1>Palácio</h1>
    <p class="resumo">${plural(cerebro.projetos.length, "projeto", "projetos")}, ${plural(abertas, "pendência aberta", "pendências abertas")}</p></div>
    <div class="vistas" role="group" aria-label="Ver o palácio">${opcao("", "Por fora")}${opcao("dentro", "Por dentro")}</div></div>`;
}

/* Uma pendência de cada projeto por vez, para nenhum tomar a lista toda. */
function proximos() {
  const filas = salas().map((p) => p.abertas.map((texto) => ({ texto, p })));
  const lista = [];
  for (let i = 0; filas.some((f) => i < f.length); i++) for (const f of filas) if (f[i]) lista.push(f[i]);
  const itens = lista.slice(0, 6).map(({ texto, p }) => `<li><a href="${linkSala(p.id)}"><span class="caixa"></span><span class="passo">${esc(texto.replace(/[`*]/g, ""))}</span><small>${esc(p.nome)}</small></a></li>`).join("");
  return `<section class="proximos"><h2>Próximos passos</h2>${itens ? `<ul>${itens}</ul>` : '<p class="vazio">Nenhuma pendência aberta.</p>'}</section>`;
}

/* Por fora: cada ala é um projeto, e cada janela é um registro ou uma pendência. */
const COLUNAS = 4;
const MAX_ANDARES = 7;

function ala(p) {
  const [classe, quando] = luz(p.diasParado);
  const janelas = [
    ...registros(p).map((m) => ["registro", `${m.data}: ${m.titulo}`]),
    ...p.abertas.map((t) => ["pendencia", `Pendência: ${t.replace(/[`*]/g, "")}`]),
  ];
  const andares = Math.min(MAX_ANDARES, Math.max(3, Math.ceil(janelas.length / COLUNAS) + 1));
  const alto = andares * 60 + 24;
  let desenho = "";
  for (let i = 0; i < andares * COLUNAS; i++) {
    const x = 30 + (i % COLUNAS) * 49;
    const y = alto + 12 - 60 * (Math.floor(i / COLUNAS) + 1);
    const [tipo, dica] = janelas[i] || ["vazia", ""];
    desenho += `<path class="${tipo}" d="M${x} ${y + 42}V${y + 13}a13 13 0 0 1 26 0V${y + 42}Z">${dica ? `<title>${esc(dica)}</title>` : ""}</path>`;
  }
  return `<a class="ala ${classe}" href="${linkSala(p.id)}">
    <svg viewBox="0 0 233 ${alto + 12}" aria-hidden="true"><path class="muro" d="M0 ${alto - 78}H233V${alto + 12}H0Z"/><path class="corpo" d="M12 12H221V${alto + 12}H12Z"/><path class="cornija" d="M4 0H229V12H4Z"/>${desenho}</svg>
    <span class="legenda"><strong>${esc(p.nome)}</strong><span>${textoPendencias(p.abertas.length)}</span><small>${esc(quando)}</small></span></a>`;
}

function fachada() {
  const alas = salas().map(ala);
  const n = notasInbox().length;
  const porta = `<a class="ala porta" href="#/dentro">
    <svg viewBox="0 0 233 178" aria-hidden="true"><path class="muro" d="M0 88H233V178H0Z"/><path class="corpo" d="M44 12H189V178H44Z"/><path class="cornija" d="M36 0H197V12H36Z"/><path class="luz" d="M82 178V82a34.5 34.5 0 0 1 69 0V178Z"/><path class="fresta" d="M116.5 48V178"/></svg>
    <span class="legenda"><strong>Entrar</strong><span>${n ? plural(n, "nota na inbox", "notas na inbox") : "inbox vazia"}</span><small>Ver por dentro</small></span></a>`;
  alas.splice(Math.ceil(alas.length / 2), 0, porta);
  return ["Palácio", `${cabecalho("")}<div class="fachada">${alas.join("")}</div>
    <p class="chave"><span class="registro"></span>Decisão ou aprendizado <span class="pendencia"></span>Pendência aberta</p>${proximos()}`];
}

/* Por dentro: fileiras de salas, com um corredor entre cada duas. */
const porFileira = () => (innerWidth < 640 ? 1 : innerWidth < 1000 ? 2 : 3);
const PORTA = '<span class="vao"></span><svg class="folha" viewBox="0 0 64 64" aria-hidden="true"><path d="M1 64V1A63 63 0 0 1 64 64"/></svg>';

function comodo(p) {
  const [classe, quando] = luz(p.diasParado);
  const r = registros(p).length;
  return `<a class="comodo ${classe}" href="${linkSala(p.id)}">${PORTA}<span class="feixe"></span>
    <h2>${esc(p.nome)}</h2><span class="quando">${esc(quando)}</span>
    <p>${esc(p.descricao)}</p>
    <span class="conta">${textoPendencias(p.abertas.length)}</span><small>${r ? plural(r, "registro", "registros") : "nenhum registro"}, ${esc(p.status || "sem status")}</small></a>`;
}

function planta() {
  const n = notasInbox().length;
  const folhas = Array.from({ length: Math.min(n, 4) }, (_, i) => `<path d="M${2 + i * 22} ${2 + i * 8}h44v58h-44z"/>`).join("");
  const comodos = [...salas().map(comodo), `<a class="comodo inbox" href="#/inbox">${PORTA}
    <h2>Inbox</h2><span class="quando">Notas sem lugar</span>
    <svg class="folhas" viewBox="0 0 116 88" aria-hidden="true">${folhas}</svg>
    <span class="conta">${n ? `${plural(n, "nota espera", "notas esperam")} um lugar` : "Nenhuma nota solta"}</span></a>`];
  const c = porFileira();
  let html = "";
  for (let i = 0, f = 0; i < comodos.length; i += c, f++) {
    const acima = f % 2 === 0;
    html += `<div class="fileira ${acima ? "acima" : "abaixo"}">${comodos.slice(i, i + c).join("")}</div>${acima ? '<div class="corredor"></div>' : ""}`;
  }
  return ["Palácio", `${cabecalho("dentro")}<div class="planta">${html}</div>${proximos()}`];
}

function sala(id) {
  const p = cerebro.projetos.find((x) => x.id === id);
  if (!p) return perdido();
  const [classe, quando] = luz(p.diasParado);
  const estantes = Object.entries(ESTANTES).map(([chave, nome]) => {
    let texto = (p.estantes[chave] || "").replace(/^# .*$/m, "");
    if (chave === "README") texto = texto.replace(/^(Caminho|Início|Última atualização|Status|Descrição):.*$/gm, "");
    const html = markdown(texto);
    return `<section class="estante"><h2>${nome}</h2><div class="md">${html || '<p class="vazio">Nada anotado aqui ainda.</p>'}</div></section>`;
  }).join("");
  return [p.nome, `<a class="volta" href="${vista}">Voltar ao palácio</a>
    <header class="cabeca ${classe}">
      <h1>${esc(p.nome)}</h1>
      <p class="resumo">${esc(p.descricao)}</p>
      <p class="ficha">${esc(p.status || "?")} · início ${esc(p.inicio || "?")} · ${esc(quando.toLowerCase())} · ${plural(p.abertas.length, "pendência aberta", "pendências abertas")}${p.depois ? `, ${p.depois} para depois` : ""}</p>
      <div class="caminho"><code>${esc(p.caminho || "Sem pasta no computador")}</code>${p.caminho ? `<button type="button" data-copiar="${esc(p.caminho)}">Copiar caminho</button>` : ""}</div>
    </header>
    <div class="estantes">${estantes}</div>`];
}

function tempo() {
  const marcos = cerebro.projetos.flatMap((p) => p.marcos.map((m) => ({ ...m, projeto: p })));
  const dias = [...new Set(marcos.map((m) => m.data))].sort().reverse();
  const html = dias.map((d) => `<li><time datetime="${esc(d)}">${esc(d)}</time><ul>${marcos.filter((m) => m.data === d).map((m) =>
    `<li><a href="${linkSala(m.projeto.id)}">${esc(m.projeto.nome)}</a><span>${esc(m.titulo || "Sem título")}</span><small>${esc(m.tipo)}</small></li>`).join("")}</ul></li>`).join("");
  return ["Linha do tempo", `<h1>Linha do tempo</h1>${html ? `<ol class="tempo">${html}</ol>` : '<p class="vazio">Nenhuma data registrada ainda.</p>'}`];
}

function inbox() {
  const html = notasInbox().map((n) => `<li><a href="${linkNota(n.caminho)}"><time datetime="${esc(n.data)}">${esc(n.data)}</time><span>${esc(n.titulo)}</span></a></li>`).join("");
  return ["Inbox", `<h1>Inbox</h1>
    <p class="resumo">Notas soltas, ainda sem lugar. Para arrumar, peça ao Claude: “organize a inbox do Cerebro”.</p>
    ${html ? `<ul class="notas">${html}</ul>` : '<p class="vazio">A inbox está vazia.</p>'}`];
}

function nota(caminho) {
  const n = cerebro.notas.find((x) => x.caminho === caminho);
  if (!n) return perdido();
  const projeto = caminho.match(/^projetos\/([^/]+)\//);
  const volta = projeto ? [linkSala(projeto[1]), "Ir para a sala"] : caminho.startsWith("inbox/") ? ["#/inbox", "Voltar à inbox"] : ["#/", "Voltar ao palácio"];
  return [n.titulo, `<a class="volta" href="${volta[0]}">${volta[1]}</a>
    <p class="ficha"><code>${esc(n.caminho)}</code></p>
    <article class="md leitura">${markdown(n.texto)}</article>`];
}

function marcar(linha, termos) {
  // Compara sem acento, letra por letra, para destacar o trecho original.
  const letras = [...linha];
  const simples = letras.map((c) => semAcento(c));
  const inicio = [];
  let junto = "";
  simples.forEach((c, i) => { for (let k = 0; k < c.length; k++) inicio.push(i); junto += c; });
  const aceso = new Set();
  for (const t of termos)
    for (let p = junto.indexOf(t); p >= 0; p = junto.indexOf(t, p + t.length))
      for (let k = p; k < p + t.length; k++) aceso.add(inicio[k]);
  const primeiro = aceso.size ? Math.min(...aceso) : 0;
  const de = Math.max(0, primeiro - 80);
  const ate = Math.min(letras.length, de + 260);
  let html = de ? "…" : "";
  for (let i = de; i < ate; i++) {
    if (aceso.has(i) && (i === de || !aceso.has(i - 1))) html += "<mark>";
    html += esc(letras[i]);
    if (aceso.has(i) && (i === ate - 1 || !aceso.has(i + 1))) html += "</mark>";
  }
  return html + (ate < letras.length ? "…" : "");
}

function busca(consulta) {
  const termos = semAcento(consulta).split(/\s+/).filter(Boolean);
  if (!termos.length) return ["Busca", '<h1>Busca</h1><p class="vazio">Escreva algo na caixa de busca.</p>'];
  const quantos = (t) => { const s = semAcento(t); return termos.filter((x) => s.includes(x)).length; };
  // Sem nota com todas as palavras, mostra as que têm mais delas.
  const pontos = cerebro.notas.map((n) => [quantos(`${n.caminho}\n${n.texto}`), n]);
  const melhor = Math.max(0, ...pontos.map(([q]) => q));
  const achados = pontos.filter(([q]) => q && q === melhor).map(([, n]) => {
    const linhas = n.texto.split("\n").map((l) => l.trim()).filter(quantos);
    linhas.sort((a, b) => quantos(b) - quantos(a));
    return `<li><a href="${linkNota(n.caminho)}">${esc(n.titulo)}</a><code>${esc(n.caminho)}</code>${linhas.slice(0, 3).map((l) => `<p>${marcar(l, termos)}</p>`).join("")}</li>`;
  });
  const total = plural(achados.length, "nota", "notas");
  const aviso = !achados.length ? `Nenhuma nota com “${esc(consulta)}”. Tente outra palavra.`
    : melhor < termos.length ? `Nenhuma nota tem todas as palavras de “${esc(consulta)}”. ${total} com parte delas.`
    : `${total} com “${esc(consulta)}”.`;
  return [`Busca: ${consulta}`, `<h1>Busca</h1>
    <p class="resumo">${aviso}</p>
    <ul class="achados">${achados.join("")}</ul>`];
}

const perdido = () => ["Não encontrado", '<h1>Esta nota não está aqui</h1><p>Ela pode ter sido movida ou apagada. <a href="#/">Voltar ao palácio</a></p>'];

/* ---------- Navegação ---------- */

const ROTAS = { "": fachada, dentro: planta, sala, tempo, inbox, nota, busca };
let pedido = 0;
let naTela = ""; // evita redesenhar, e repetir a animação, quando nada mudou
let vista = "#/"; // por onde a pessoa entrou: por fora ou por dentro

async function abrir(aoNavegar) {
  const meu = ++pedido;
  try {
    const dados = montarCerebro(await fonte.ler());
    if (meu !== pedido) return;
    cerebro = dados;
  } catch (erro) {
    if (meu === pedido) tela.innerHTML = naTela = fonte.falhou(erro);
    return;
  }
  const [, rota = "", resto = ""] = location.hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
  let valor = "";
  try { valor = decodeURIComponent(resto); } catch { /* endereço inválido: cai em "não encontrado" */ }
  if (rota === "" || rota === "dentro") vista = `#/${rota}`;
  const [titulo, html] = (Object.hasOwn(ROTAS, rota) ? ROTAS[rota] : perdido)(valor);
  document.title = `${titulo} · Cerebro`;
  if (aoNavegar || html !== naTela) tela.innerHTML = naTela = html;
  if (rota !== "busca") campoBusca.value = "";
  else if (document.activeElement !== campoBusca) campoBusca.value = valor;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === `#/${rota === "dentro" ? "" : rota}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (aoNavegar) {
    scrollTo(0, 0);
    if (document.activeElement !== campoBusca) tela.focus({ preventScroll: true });
  }
}

document.getElementById("busca").addEventListener("submit", (e) => {
  e.preventDefault();
  location.hash = `#/busca/${encodeURIComponent(campoBusca.value.trim())}`;
});

tela.addEventListener("click", async (e) => {
  const botao = e.target.closest("[data-copiar]");
  if (!botao) return;
  try {
    await navigator.clipboard.writeText(botao.dataset.copiar);
    botao.textContent = "Copiado";
  } catch {
    botao.textContent = "Não deu para copiar";
  }
  setTimeout(() => { botao.textContent = "Copiar caminho"; }, 2000);
});

let fileira = porFileira();
addEventListener("resize", () => {
  if (fileira === porFileira()) return;
  fileira = porFileira();
  if (location.hash === "#/dentro") abrir(false);
});
addEventListener("hashchange", () => abrir(true));

/* Mostra logo as notas que já estão aqui e, em seguida, busca as novidades. */
async function buscarNovidades() {
  const aviso = document.getElementById("aviso");
  aviso.textContent = "Buscando novidades…";
  const estado = await fonte.novidades().catch(() => "sem-acesso");
  aviso.textContent = fonte.avisos[estado] || "";
  aviso.classList.toggle("atencao", estado === "conflito" || estado === "sem-acesso");
  // Outra aba pode ter baixado antes, então relê as notas em qualquer caso.
  abrir(false);
}

abrir(false).then(buscarNovidades);
