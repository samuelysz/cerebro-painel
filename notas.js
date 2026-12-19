"use strict";

/* Transforma os .md em projetos. Usado no painel do PC e no do celular. */

const DATA = /^\d{4}-\d{2}-\d{2}/;
const NOMES_ESTANTES = ["README", "decisoes", "aprendizados", "pendencias"];

/* Tira comentários e blocos de código, que não contam como conteúdo. */
const limpar = (t) => t.replace(/<!--[\s\S]*?-->/g, "").replace(/^```[\s\S]*?^```/gm, "");
const campo = (t, nome) => (t.match(new RegExp(`^${nome}:[ \\t]*(.+)$`, "m")) || ["", ""])[1].trim();
const tituloDe = (t, reserva) => (t.match(/^# (.+)$/m) || ["", reserva])[1].trim();

function diasDesde(texto) {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(texto) ? Date.parse(texto) : NaN;
  if (Number.isNaN(dia)) return null;
  const hoje = new Date();
  return Math.round((Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - dia) / 864e5);
}

/* Separa as tarefas abertas: as de agora e as que estão sob um título "Para depois". */
function tarefas(texto) {
  const agora = [];
  const depois = [];
  let destino = agora;
  for (const linha of limpar(texto).split("\n")) {
    if (linha.startsWith("## ")) destino = /^para depois/i.test(linha.slice(3).trim()) ? depois : agora;
    const m = linha.match(/^[ \t]*[-*] \[ \][ \t]*(.*?)[ \t]*$/);
    if (m) destino.push(m[1]);
  }
  return { agora, depois };
}

function montarProjeto(id, textos) {
  const readme = textos.README;
  const marcos = [["decisão", "decisoes"], ["aprendizado", "aprendizados"]].flatMap(([tipo, estante]) =>
    [...limpar(textos[estante]).matchAll(/^## (\d{4}-\d{2}-\d{2}):?[ \t]*(.*)$/gm)].map((m) => ({ data: m[1], titulo: m[2].trim(), tipo })));
  const inicio = campo(readme, "Início");
  if (diasDesde(inicio) !== null) marcos.push({ data: inicio, titulo: "Início do projeto", tipo: "início" });
  const atualizado = campo(readme, "Última atualização");
  const { agora, depois } = tarefas(textos.pendencias);
  return {
    id, inicio, atualizado, marcos,
    nome: tituloDe(readme, id),
    descricao: campo(readme, "Descrição"),
    status: campo(readme, "Status"),
    caminho: campo(readme, "Caminho"),
    diasParado: diasDesde(atualizado),
    abertas: agora,
    depois: depois.length,
    estantes: textos,
  };
}

/* Recebe [{ caminho, texto, data? }] e devolve { projetos, notas }. */
function montarCerebro(arquivos) {
  const notas = arquivos.map(({ caminho, texto: bruto, data }) => {
    const texto = bruto.replace(/\r/g, "");
    const arquivo = caminho.split("/").at(-1);
    return {
      caminho, texto,
      titulo: tituloDe(texto, arquivo.replace(/\.md$/, "")),
      data: (arquivo.match(DATA) || [data || campo(texto, "Data")])[0],
    };
  });
  const textoDe = new Map(notas.map((n) => [n.caminho, n.texto]));
  const projetos = notas
    .map((n) => (n.caminho.match(/^projetos\/([^/]+)\/README\.md$/) || [])[1])
    .filter(Boolean)
    .map((id) => montarProjeto(id, Object.fromEntries(NOMES_ESTANTES.map((e) => [e, textoDe.get(`projetos/${id}/${e}.md`) || ""]))));
  return { projetos, notas };
}
