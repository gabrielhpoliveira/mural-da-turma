// Regras de datas, textos e permissoes. Nao acessa a pagina, a rede nem o armazenamento.
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
  'outubro', 'novembro', 'dezembro'];
export const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const TIPOS = {
  aviso: { nome: 'Aviso', varios: 'avisos' },
  prova: { nome: 'Prova', varios: 'provas' },
  trabalho: { nome: 'Entrega', varios: 'entregas' },
  evento: { nome: 'Evento', varios: 'eventos' }
};
const DIA = 86400000;

// ---------- datas (sempre AAAA-MM-DD, sem fuso) ----------
const dois = n => String(n).padStart(2, '0');
const utc = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const deUtc = n => new Date(n).toISOString().slice(0, 10);
export const hojeLocal = (a = new Date()) => `${a.getFullYear()}-${dois(a.getMonth() + 1)}-${dois(a.getDate())}`;
export const somar = (d, dias) => deUtc(utc(d) + dias * DIA);
export const entre = (de, ate) => Math.round((utc(ate) - utc(de)) / DIA);
export const diaDaSemana = d => new Date(utc(d)).getUTCDay();
export const segundaDe = d => somar(d, -((diaDaSemana(d) + 6) % 7));
export const mesDe = d => +d.slice(5, 7) - 1;
export const dataLonga = d => `${DIAS[diaDaSemana(d)]}, ${+d.slice(8)} de ${MESES[mesDe(d)]}`;
export const dataCurta = d => `${d.slice(8)}/${d.slice(5, 7)}`;

export function faltam(data, hoje) {
  const n = entre(hoje, data);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

export function quando(segundos, agora = Date.now()) {
  const min = Math.floor((agora / 1000 - segundos) / 60);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const d = hojeLocal(new Date(segundos * 1000)), n = entre(d, hojeLocal(new Date(agora)));
  if (n === 0) return `há ${Math.floor(min / 60)} h`;
  if (n === 1) return 'ontem';
  return n < 7 ? `há ${n} dias` : dataCurta(d);
}

// ---------- listas ----------
export const porData = (a, b) =>
  a.data.localeCompare(b.data) || (a.hora || '').localeCompare(b.hora || '') || a.id - b.id;

/** Publicacoes dos canais em uso. As de canal arquivado so aparecem dentro dele. */
export function emUso(d) {
  const ativos = new Set(d.canais.filter(c => !c.arquivado).map(c => c.id));
  return d.posts.filter(p => ativos.has(p.canal));
}

export const comData = posts => posts.filter(p => p.data).sort(porData);

/** Separa o que vem pela frente do jeito que a pessoa planeja. */
export function grupos(posts, hoje) {
  const domingo = somar(segundaDe(hoje), 6);
  const g = [['Hoje', []], ['Esta semana', []], ['Semana que vem', []], ['Depois', []]];
  for (const p of comData(posts)) {
    if (p.data < hoje) continue;
    const i = p.data === hoje ? 0 : p.data <= domingo ? 1 : p.data <= somar(domingo, 7) ? 2 : 3;
    g[i][1].push(p);
  }
  return g.filter(([, ps]) => ps.length);
}

/** Uma coluna por semana, de segunda a domingo, com o que cai nela. */
export function semanas(inicio, fim, posts, hoje) {
  const r = [], datados = comData(posts);
  let mes = -1;
  for (let s = segundaDe(inicio); s <= fim && r.length < 60; s = somar(s, 7)) {
    const ate = somar(s, 6);
    // O nome do mes aparece na primeira semana em que ele tem a maior parte dos dias
    const m = mesDe(somar(s, 3));
    r.push({
      de: s, ate, mes: m === mes ? '' : MESES[m].slice(0, 3), passou: ate < hoje, atual: s <= hoje && hoje <= ate,
      posts: datados.filter(p => p.data >= s && p.data <= ate)
    });
    mes = m;
  }
  return r;
}

export function contar(posts) {
  const n = {};
  for (const p of posts) n[p.tipo] = (n[p.tipo] || 0) + 1;
  return Object.keys(TIPOS).filter(t => n[t])
    .map(t => `${n[t]} ${n[t] === 1 ? TIPOS[t].nome.toLowerCase() : TIPOS[t].varios}`).join(', ');
}

/** Os dias do mes em semanas de domingo a sabado, com as sobras dos meses vizinhos. */
export function diasDoMes(anoMes) {
  const um = `${anoMes}-01`, r = [];
  for (let d = somar(um, -diaDaSemana(um)); r.length < 42; d = somar(d, 1)) {
    if (r.length % 7 === 0 && r.length && d.slice(0, 7) > anoMes) break;
    r.push(d);
  }
  return r;
}

export function outroMes(anoMes, passo) {
  const n = +anoMes.slice(0, 4) * 12 + +anoMes.slice(5, 7) - 1 + passo;
  return `${Math.floor(n / 12)}-${dois(n % 12 + 1)}`;
}

export function semestreAtual(hoje) {
  const ano = +hoje.slice(0, 4), m = mesDe(hoje);
  // No fim do ano quem cria uma turma ja esta pensando na proxima
  // Datas da UEMG em 2027: Resolucao COEPE 582/2026, das aulas dos veteranos ate o exame especial
  const a = m === 11 ? ano + 1 : ano;
  return m < 6 || m === 11 ? { semestre: `${a}/1`, inicio: `${a}-03-01`, fim: `${a}-07-17` }
    : { semestre: `${a}/2`, inicio: `${a}-08-02`, fim: `${a}-12-17` };
}

/** Linhas do horario: um bloco por aula, com os dias em colunas. */
export function horario(canais) {
  const blocos = canais.filter(c => !c.arquivado)
    .flatMap(c => c.aulas.map(([dia, inicio, fim]) => ({ canal: c, dia, inicio, fim })))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
  for (const b of blocos) {
    b.choque = blocos.some(o => o !== b && o.dia === b.dia && o.inicio < b.fim && b.inicio < o.fim);
  }
  return [1, 2, 3, 4, 5, 6].map(dia => ({ dia, blocos: blocos.filter(b => b.dia === dia) }));
}

// ---------- permissoes (o servidor confere tudo de novo) ----------
export const administra = d => !!d.eu && d.eu.papel !== 'membro';
export const cuidaDe = (d, canal) => administra(d) || !!d.eu && d.eu.cuida.includes(canal);
export const ondePublica = d => d.canais.filter(c => !c.arquivado && cuidaDe(d, c.id));

// ---------- textos ----------
const TROCAS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = t => String(t ?? '').replace(/[&<>"']/g, x => TROCAS[x]);
export const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Texto da pessoa com os enderecos clicaveis. Tudo passa por esc antes de virar HTML. */
export function comLinks(t) {
  return String(t).split(/(https?:\/\/[^\s<>"']+)/).map((parte, i) => {
    if (i % 2 === 0) return esc(parte);
    const fim = parte.match(/[.,;:!?)\]]+$/)?.[0] || '';
    const url = fim ? parte.slice(0, -fim.length) : parte;
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(fim)}`;
  }).join('');
}

/** Mensagem pronta para o grupo do WhatsApp, onde asterisco vira negrito. */
export function mensagem(p, canal, link) {
  const quandoE = p.data && dataLonga(p.data) + (p.hora ? `, ${p.hora}` : '');
  return [
    `*${TIPOS[p.tipo].nome}: ${p.titulo}*`, canal.tipo === 'geral' ? '' : canal.nome, quandoE,
    p.local && `Local: ${p.local}`, p.valor && `Valor: ${p.valor}`, p.texto && `\n${p.texto}`, p.link, `\n${link}`
  ].filter(Boolean).join('\n');
}

export function resumoDaSemana(d, hoje, link) {
  const nomes = new Map(d.canais.map(c => [c.id, c]));
  const ps = comData(emUso(d)).filter(p => p.data >= hoje && p.data <= somar(hoje, 7));
  const linhas = ps.map(p => {
    const c = nomes.get(p.canal);
    return `• ${dataCurta(p.data)} (${DIAS[diaDaSemana(p.data)]})${p.hora ? ` ${p.hora}` : ''}: ` +
      `${TIPOS[p.tipo].nome}, ${p.titulo}${c.tipo === 'geral' ? '' : ` (${c.nome})`}`;
  });
  return [`*${d.turma.nome}: próximos 7 dias*`, ...(linhas.length ? linhas : ['Nada marcado.']), '', link].join('\n');
}

export function iniciais(nome) {
  const p = nome.trim().split(/\s+/);
  return (p[0][0] + (p.length > 1 ? p.at(-1)[0] : '')).toUpperCase();
}
