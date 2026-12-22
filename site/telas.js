// Monta o HTML de cada tela a partir do estado. Nao muda nada: quem age e o app.js
import { icone } from './icones.js';
import {
  DIAS, MESES, TIPOS, administra, comData, comLinks, contar, cuidaDe, dataCurta, dataLonga, diaDaSemana, diasDoMes,
  emUso, esc, faltam, grupos, horario, iniciais, mesDe, ondePublica, outroMes, quando, semanas
} from './logica.js';

const PAPEIS = { dono: 'Dono', admin: 'Administrador', membro: '' };
const rota = (s, ...partes) => `#/t/${esc(s.d.turma.codigo)}/${partes.join('/')}`;
const canalDe = (s, id) => s.d.canais.find(c => c.id === id);
const feito = (s, p) => s.feitos.has(p.id);
const cobra = p => p.tipo === 'prova' || p.tipo === 'trabalho';
const meta = partes => partes.filter(Boolean).join('<i class="sep"></i>');
const dot = c => `<i class="dot cor-${c.cor}"></i>`;
const vazio = (texto, acao = '') => `<div class="vazio"><p>${texto}</p>${acao}</div>`;

// ---------- pecas ----------
function folhinha(data, cor) {
  return `<span class="folhinha cor-${cor}" aria-hidden="true"><b>${MESES[mesDe(data)].slice(0, 3)}</b>` +
    `<span>${+data.slice(8)}</span></span>`;
}

function linhaDeData(s, p, comCanal = true) {
  const c = canalDe(s, p.canal), ok = feito(s, p);
  return `<li class="linha${ok ? ' ok' : ''}">
    <a class="linha-abre" href="${rota(s, 'p', p.id)}">
      ${folhinha(p.data, c.cor)}
      <span class="linha-texto"><strong>${s.novo(p) ? '<i class="novo"></i>' : ''}${esc(p.titulo)}</strong>
        <small>${meta([TIPOS[p.tipo].nome, comCanal && c.tipo !== 'geral' && esc(c.nome),
          `<span class="cap">${DIAS[diaDaSemana(p.data)].slice(0, 3)}</span>${p.hora ? ` ${p.hora}` : ''}`,
          p.local && esc(p.local)])}</small></span>
      <span class="falta">${faltam(p.data, s.hoje)}</span>
    </a>
    ${cobra(p) ? `<button class="tick" data-acao="feito" data-id="${p.id}" aria-pressed="${ok}"
      aria-label="Marcar ${esc(p.titulo)} como feito" title="${ok ? 'Feito' : 'Marcar como feito'}">` +
      `<span>${icone('check')}</span></button>` : ''}
  </li>`;
}

function cartaoDeAviso(s, p, comCanal = true) {
  const c = canalDe(s, p.canal);
  return `<li><a class="aviso" href="${rota(s, 'p', p.id)}">
    <small>${meta([comCanal && `${dot(c)}${esc(c.nome)}`, quando(p.criado), p.fixado && `${icone('fixado')}Fixado`])}
    </small>
    <strong>${s.novo(p) ? '<i class="novo"></i><span class="so-leitor">Novo: </span>' : ''}${esc(p.titulo)}</strong>
    ${p.texto ? `<p>${esc(p.texto)}</p>` : ''}</a></li>`;
}

const avisosEmOrdem = posts => posts.filter(p => p.tipo === 'aviso').sort((a, b) => b.fixado - a.fixado);

/** O quadro verde: o que vem primeiro e onde as provas se juntam no semestre. */
export function quadro(s, comLink = true) {
  const { turma } = s.d, posts = emUso(s.d);
  const prox = comData(posts).find(p => p.data >= s.hoje && cobra(p) && !feito(s, p));
  const c = prox && canalDe(s, prox.canal);
  const cols = semanas(turma.inicio, turma.fim, posts, s.hoje).map(w => {
    const marcas = w.posts.slice(0, 5).map(p => `<i class="m ${p.tipo}"></i>`).join('');
    const nome = `Semana de ${dataCurta(w.de)} a ${dataCurta(w.ate)}: ${contar(w.posts) || 'nada marcado'}`;
    const cls = `semana${w.passou ? ' passou' : ''}${w.atual ? ' atual' : ''}`;
    const dentro = `<span class="pilha">${marcas}</span><span class="mes">${w.mes}</span>`;
    return comLink ? `<a class="${cls}" href="${rota(s, 'calendario', w.ate.slice(0, 7))}" title="${nome}"
      aria-label="${nome}">${dentro}</a>` : `<span class="${cls}">${dentro}</span>`;
  }).join('');
  return `<section class="quadro" aria-label="O semestre">
    <div class="quadro-topo">
      ${prox ? `<p>${prox.tipo === 'prova' ? 'Próxima prova' : 'Próxima entrega'}</p>
        <h2>${esc(c.tipo === 'geral' ? prox.titulo : c.nome)} <b>${faltam(prox.data, s.hoje)}</b></h2>
        <p>${meta([c.tipo !== 'geral' && esc(prox.titulo), `<span class="cap">${dataLonga(prox.data)}</span>`,
          prox.hora])}</p>`
      : `<p>${esc(turma.semestre)}</p><h2>Nenhuma prova ou entrega pela frente</h2>
        <p>As próximas aparecem aqui assim que forem publicadas</p>`}
    </div>
    <div class="semanas">${cols}</div>
    <p class="legenda"><span><i class="m prova"></i>Prova</span><span><i class="m trabalho"></i>Entrega</span>
      <span><i class="m evento"></i>Evento</span><span><i class="m hoje"></i>Esta semana</span></p>
  </section>`;
}

export function proximas(s, posts, limite = 8) {
  let resta = limite;
  return grupos(posts, s.hoje).map(([nome, ps]) => {
    const mostra = ps.slice(0, Math.max(0, resta));
    resta -= mostra.length;
    return mostra.length ? `<h3>${nome}</h3><ul class="linhas">${mostra.map(p => linhaDeData(s, p)).join('')}</ul>` : '';
  }).join('');
}

const cabeca = (titulo, sub, acoes = '') => `<header class="cabeca"><div><h1 tabindex="-1">${titulo}</h1>
  ${sub ? `<p>${sub}</p>` : ''}</div>${acoes ? `<div class="acoes">${acoes}</div>` : ''}</header>`;
const botaoPublicar = (s, canal = '') => ondePublica(s.d).length && (!canal || cuidaDe(s.d, canal))
  ? `<button class="btn principal" data-acao="publicar" data-canal="${canal}">${icone('mais')}Publicar</button>` : '';

// ---------- telas da turma ----------
function telaInicio(s) {
  const { d } = s, posts = emUso(d), datas = proximas(s, posts), avisos = avisosEmOrdem(posts);
  const falta = comData(posts).filter(p => p.data >= s.hoje).length;
  const passo = administra(d) && !posts.length ? `<section class="comeco"><h2>Falta pouco para a turma usar</h2><ol>
    ${d.canais.length > 1 ? '' : '<li><button class="link" data-acao="materias">Adicione as matérias</button> do semestre</li>'}
    <li><button class="link" data-acao="publicar">Publique</button> a primeira prova ou aviso</li>
    <li><button class="link" data-acao="convite">Mande o link</button> no grupo da turma</li></ol></section>` : '';
  return cabeca(esc(d.turma.nome), meta([esc(d.turma.curso), esc(d.turma.semestre)]),
    `${s.exemplo ? '' : '<button class="btn" data-acao="convite">Convidar</button>'}${botaoPublicar(s)}`) + passo + quadro(s) +
  `<div class="duas">
    <section><div class="secao"><h2>Próximas datas</h2>${falta
      ? '<button class="link" data-acao="resumo">Copiar a semana</button>' : ''}</div>
      ${datas || vazio('Nada marcado daqui para a frente')}
      ${falta > 8 ? `<a class="btn" href="${rota(s, 'calendario')}">Ver as ${falta} datas</a>` : ''}</section>
    <section><div class="secao"><h2>Avisos</h2>${posts.some(s.novo)
      ? '<button class="link" data-acao="lidos">Marcar tudo como lido</button>' : ''}</div>
      ${avisos.length ? `<ul class="avisos">${avisos.slice(0, 12).map(p => cartaoDeAviso(s, p)).join('')}</ul>`
        : vazio('Nenhum aviso ainda')}</section>
  </div>`;
}

function telaCalendario(s) {
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(s.arg) ? s.arg : s.hoje.slice(0, 7);
  const posts = comData(emUso(s.d)), doMes = posts.filter(p => p.data.startsWith(mes));
  const dias = diasDoMes(mes).map(dia => {
    const ps = posts.filter(p => p.data === dia);
    return `<div class="dia${dia.startsWith(mes) ? '' : ' fora'}${dia === s.hoje ? ' hoje' : ''}">
      <span class="num">${+dia.slice(8)}</span>${ps.slice(0, 3).map(p => {
        const c = canalDe(s, p.canal);
        return `<a class="ficha cor-${c.cor}${feito(s, p) ? ' ok' : ''}" href="${rota(s, 'p', p.id)}"
          title="${esc(`${TIPOS[p.tipo].nome}: ${p.titulo} (${c.nome})`)}"><span>${esc(p.titulo)}</span></a>`;
      }).join('')}${ps.length > 3 ? `<small>mais ${ps.length - 3}</small>` : ''}</div>`;
  }).join('');
  return cabeca(`<span class="cap">${MESES[+mes.slice(5) - 1]}</span> de ${mes.slice(0, 4)}`,
    contar(doMes) || 'Nada marcado', `<div class="passos">
      <a class="btn so-icone" href="${rota(s, 'calendario', outroMes(mes, -1))}" aria-label="Mês anterior">
        ${icone('esquerda')}</a>
      <a class="btn" href="${rota(s, 'calendario')}">Hoje</a>
      <a class="btn so-icone" href="${rota(s, 'calendario', outroMes(mes, 1))}" aria-label="Próximo mês">
        ${icone('direita')}</a></div>
      ${s.d.turma.agenda ? '<button class="btn" data-acao="agenda">Pôr no meu celular</button>' : ''}
      ${botaoPublicar(s)}`) +
  `<div class="mes-grade" aria-hidden="true">${DIAS.map(d => `<b>${d.slice(0, 3)}</b>`).join('')}</div>
  <div class="mes-grade dias">${dias}</div>
  <section class="lista-mes"><h2>Lista do mês</h2>${doMes.length
    ? `<ul class="linhas">${doMes.map(p => linhaDeData(s, p)).join('')}</ul>`
    : vazio('Nada marcado neste mês')}</section>`;
}

function telaHorario(s) {
  const dias = horario(s.d.canais).filter(x => x.dia < 6 || x.blocos.length);
  const tem = dias.some(x => x.blocos.length), hoje = diaDaSemana(s.hoje);
  return cabeca('Horário', 'As aulas da semana, com professor e sala') + (tem ? `<div class="semana-aulas">
    ${dias.map(({ dia, blocos }) => `<section class="${dia === hoje ? 'hoje' : ''}">
      <h2><span class="cap">${DIAS[dia]}</span>${dia === hoje ? ' <small>hoje</small>' : ''}</h2>
      ${blocos.map(b => `<a class="aula cor-${b.canal.cor}" href="${rota(s, 'canal', b.canal.id)}">
        <small>${b.inicio} às ${b.fim}</small><strong>${esc(b.canal.nome)}</strong>
        ${b.canal.professor || b.canal.sala ? `<small>${meta([esc(b.canal.professor),
          b.canal.sala && esc(/^\d+$/.test(b.canal.sala) ? `Sala ${b.canal.sala}` : b.canal.sala)])}</small>` : ''}
        ${b.choque ? '<small class="choque">Bate com outra aula</small>' : ''}</a>`).join('') || '<p>Sem aula</p>'}
    </section>`).join('')}</div>`
    : vazio('Nenhuma matéria tem horário ainda', administra(s.d)
      ? '<button class="btn" data-acao="materias">Adicionar matérias</button>' : ''));
}

function telaCanal(s) {
  const c = canalDe(s, +s.arg);
  if (!c) return cabeca('Canal não encontrado', 'Ele pode ter sido apagado');
  const mexe = cuidaDe(s.d, c.id), posts = s.d.posts.filter(p => p.canal === c.id), datados = comData(posts);
  const frente = datados.filter(p => p.data >= s.hoje), atras = datados.filter(p => p.data < s.hoje).reverse();
  const avisos = avisosEmOrdem(posts);
  const donos = s.d.pessoas.filter(p => p.cuida.includes(c.id)).map(p => esc(p.nome.split(' ')[0]));
  const lista = ps => `<ul class="linhas">${ps.map(p => linhaDeData(s, p, false)).join('')}</ul>`;
  const fatos = [['Professor', esc(c.professor)], ['Sala', esc(c.sala)],
    ['Aulas', c.aulas.map(([d, i, f]) => `<span class="cap">${DIAS[d]}</span>, ${i} às ${f}`).join('<br>')],
    ['Material', c.link && `<a href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">Abrir o link</a>`],
    ['Quem publica', donos.join(', ')]].filter(([, v]) => v);
  return cabeca(`<i class="dot grande cor-${c.cor}"></i>${esc(c.nome)}`,
    c.arquivado ? 'Arquivado: fora do início, do calendário e do horário' : '',
    `${mexe ? `<button class="btn" data-acao="canal-editar" data-id="${c.id}">Editar canal</button>` : ''}
     ${c.arquivado ? '' : botaoPublicar(s, c.id)}`) +
  `<div class="duas">
    <section><div class="secao"><h2>Datas</h2></div>
      ${frente.length ? lista(frente) : vazio('Nada marcado daqui para a frente')}
      ${atras.length ? `<details><summary>Já passaram (${atras.length})</summary>${lista(atras)}</details>` : ''}
      <div class="secao"><h2>Avisos</h2></div>
      ${avisos.length ? `<ul class="avisos">${avisos.map(p => cartaoDeAviso(s, p, false)).join('')}</ul>`
        : vazio('Nenhum aviso neste canal')}</section>
    <section><div class="secao"><h2>Informações</h2>${mexe
      ? `<button class="link" data-acao="info" data-canal="${c.id}">Adicionar</button>` : ''}</div>
      ${fatos.length ? `<dl class="fatos">${fatos.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
        </dl>` : ''}
      ${c.infos.map(i => `<article class="info"><h3>${esc(i.titulo)}</h3><p>${comLinks(i.texto)}</p>${mexe
        ? `<button class="link" data-acao="info" data-canal="${c.id}" data-id="${i.id}">Editar</button>` : ''}
        </article>`).join('')}
      ${fatos.length || c.infos.length ? '' : vazio(c.tipo === 'geral'
        ? 'Regras, contatos e como as coisas funcionam ficam aqui' : 'Critérios de nota, bibliografia e contatos')}
    </section></div>`;
}

function telaPost(s) {
  const p = s.d.posts.find(x => x.id === +s.arg);
  if (!p) return cabeca('Publicação não encontrada', 'Ela pode ter sido apagada');
  const c = canalDe(s, p.canal), mexe = cuidaDe(s.d, c.id), ok = feito(s, p);
  const fatos = [['Quando', p.data && `<span class="cap">${dataLonga(p.data)}</span>${p.hora ? `, ${p.hora}` : ''}`],
    ['Local', esc(p.local)], ['Valor', esc(p.valor)],
    ['Link', p.link && `<a href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${esc(p.link)}</a>`]]
    .filter(([, v]) => v);
  return `<article class="post"><a class="volta" href="${rota(s, 'canal', c.id)}">${icone('esquerda')}${esc(c.nome)}</a>
    <div class="post-topo">${p.data ? folhinha(p.data, c.cor) : ''}<div>
      <p>${meta([TIPOS[p.tipo].nome, p.data && faltam(p.data, s.hoje), p.fixado && 'Fixado'])}</p>
      <h1 tabindex="-1">${esc(p.titulo)}</h1></div></div>
    ${fatos.length ? `<dl class="fatos">${fatos.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
      : ''}
    ${p.texto ? `<p class="corpo">${comLinks(p.texto)}</p>` : ''}
    <p class="suave">${meta([p.autor && `Por ${esc(p.autor)}`, quando(p.criado),
      p.editado && `editado ${quando(p.editado)}`])}</p>
    <div class="acoes">
      ${cobra(p) ? `<button class="btn${ok ? '' : ' principal'}" data-acao="feito" data-id="${p.id}"
        aria-pressed="${ok}">${ok ? `${icone('check')}Feito` : 'Marcar como feito'}</button>` : ''}
      <button class="btn" data-acao="compartilhar" data-id="${p.id}">Mandar no grupo</button>
      ${mexe ? `<button class="btn" data-acao="publicar" data-id="${p.id}">Editar</button>
        <button class="btn perigo" data-acao="post-apagar" data-id="${p.id}">Apagar</button>` : ''}
    </div></article>`;
}

function telaPessoas(s) {
  const { d } = s, adm = administra(d);
  if (!d.eu) return cabeca('Pessoas') + vazio('A lista aparece só para quem entrou na turma com uma conta');
  const linha = p => {
    const cuida = p.cuida.map(i => canalDe(s, i)).filter(Boolean).map(c => `${dot(c)}${esc(c.nome)}`);
    const pode = adm && (p.papel === 'membro' || p.id === d.eu.id || d.eu.papel === 'dono');
    return `<li class="pessoa"><span class="avatar" aria-hidden="true">${esc(iniciais(p.nome))}</span>
      <div><strong>${esc(p.nome)}${p.id === d.eu.id ? ' (você)' : ''}</strong>
      <small>${meta([PAPEIS[p.papel], esc(p.titulo), ...cuida]) || 'Acompanha'}</small></div>
      ${pode ? `<button class="btn" data-acao="pessoa" data-id="${p.id}">Dar cargo</button>` : ''}</li>`;
  };
  return cabeca('Pessoas', `${d.pessoas.length} ${d.pessoas.length === 1 ? 'conta' : 'contas'} na turma` +
    (d.turma.aberta ? '. Quem só abre o link não aparece aqui' : ''),
  '<button class="btn" data-acao="convite">Convidar</button>') +
  (adm ? `<p class="explica">Administradores cuidam da turma inteira. Para alguém publicar só em algumas matérias, use
    “Dar cargo” e escolha os canais.</p>` : '') + `<ul class="pessoas">${d.pessoas.map(linha).join('')}</ul>`;
}

function telaAjustes(s) {
  const { turma, canais, eu } = s.d, adm = administra(s.d), arq = canais.filter(c => c.arquivado);
  if (!eu) return cabeca('Ajustes') + vazio('Entre na turma com uma conta para ver os ajustes');
  const bloco = (titulo, texto, botoes) =>
    `<section class="ajuste"><div><h2>${titulo}</h2><p>${texto}</p></div><div class="acoes">${botoes}</div></section>`;
  return cabeca('Ajustes', esc(turma.nome)) + (adm ? bloco('Turma e semestre',
    `${esc(turma.semestre)}, de ${dataCurta(turma.inicio)} a ${dataCurta(turma.fim)}. ${turma.aberta
      ? 'Quem tem o link vê sem criar conta.' : 'Só entra quem cria uma conta.'}`,
    '<button class="btn" data-acao="turma-editar">Editar</button>') +
  bloco('Link da turma', 'Trocar o link corta o acesso de quem só tem o antigo. Quem já entrou com conta continua.',
    `<button class="btn" data-acao="convite">Ver o link</button>
     <button class="btn" data-acao="turma-codigo">Trocar o link</button>`) +
  bloco('Canais', 'Um canal por matéria, ou para qualquer assunto da turma.',
    `<button class="btn" data-acao="canal-editar">Novo canal</button>
     <button class="btn" data-acao="materias">Adicionar matérias</button>`) : '') +
  (arq.length ? `<section class="ajuste"><div><h2>Canais arquivados</h2><p class="arquivados">${arq.map(c =>
    `<a href="${rota(s, 'canal', c.id)}">${dot(c)}${esc(c.nome)}</a>`).join('')}</p></div></section>` : '') +
  (eu.papel === 'dono'
    ? bloco('Apagar a turma', 'Apaga canais, provas e avisos para todo mundo. Não dá para desfazer.',
      '<button class="btn perigo" data-acao="turma-apagar">Apagar</button>')
    : bloco('Sair da turma', 'Você perde seus cargos. Para voltar, use o link.',
      '<button class="btn perigo" data-acao="turma-sair">Sair</button>'));
}

// ---------- menu ----------
function menu(s) {
  const { d } = s, novos = new Map();
  for (const p of emUso(d)) if (s.novo(p)) novos.set(p.canal, (novos.get(p.canal) || 0) + 1);
  const item = (v, nome, ic, cls = '') => `<a class="${cls}" href="${rota(s, v)}"${s.tela === v ? ' aria-current="page"' : ''}>
    ${icone(ic)}<span>${nome}</span></a>`;
  const canal = c => `<a href="${rota(s, 'canal', c.id)}"${s.tela === 'canal' && +s.arg === c.id
    ? ' aria-current="page"' : ''}>${dot(c)}<span>${esc(c.nome)}</span>${novos.has(c.id)
    ? `<b aria-label="${novos.get(c.id)} novos">${novos.get(c.id)}</b>` : ''}</a>`;
  const convite = s.exemplo ? `<p>Esta turma é inventada. Clique à vontade.</p>
      <a class="btn principal" href="#/turmas">Criar a minha</a>`
    : !d.eu ? `<p>${s.conta ? 'Entre na turma para ter um cargo e salvar o que já fez.'
      : 'Você está vendo como convidado.'}</p><button class="btn" data-acao="entrar-turma">Entrar na turma</button>` : '';
  return `<nav class="itens" aria-label="Turma">
      ${item('inicio', 'Início', 'inicio', 'so-lado')}${item('calendario', 'Calendário', 'calendario', 'so-lado')}
      ${item('horario', 'Horário', 'horario', 'so-lado')}
      ${d.eu ? item('pessoas', 'Pessoas', 'pessoas') + item('ajustes', 'Ajustes', 'ajustes') : ''}
      <a class="so-solto" href="#/turmas">${icone('trocar')}<span>Trocar de turma</span></a></nav>
    <div class="secao-menu"><h2>Canais</h2>${administra(d)
      ? `<button class="mini" data-acao="canal-editar" aria-label="Novo canal">${icone('mais')}</button>` : ''}</div>
    <nav class="itens" aria-label="Canais">${d.canais.filter(c => !c.arquivado).map(canal).join('')}</nav>
    <div class="pe">${convite}
      ${s.conta ? `<button class="quem" data-acao="conta">${icone('conta')}<span>${esc(s.conta.nome)}</span></button>`
        : s.exemplo ? '' : '<button class="link" data-acao="entrar">Já tenho conta</button>'}</div>`;
}

export function telaTurma(s) {
  const telas = {
    inicio: telaInicio, calendario: telaCalendario, horario: telaHorario, canal: telaCanal, p: telaPost,
    pessoas: telaPessoas, ajustes: telaAjustes,
    canais: x => cabeca('Canais') + `<div class="menu solto">${menu(x)}</div>`
  };
  const aba = (v, nome, ic, junto = []) => `<a href="${rota(s, v)}"${[v, ...junto].includes(s.tela)
    ? ' aria-current="page"' : ''}>${icone(ic)}${nome}</a>`;
  const { turma } = s.d;
  return `<a class="pular" href="#conteudo" data-acao="pular">Pular para o conteúdo</a>
  <div class="casca"><aside class="lado">
      <a class="turma" href="#/turmas" title="Trocar de turma"><span><strong>${esc(turma.nome)}</strong>
        <small>${esc(turma.semestre)}</small></span>${icone('trocar')}</a>
      <div class="menu">${menu(s)}</div></aside>
    <main id="conteudo">${s.semRede ? `<p class="faixa" role="status">Sem conexão. Esta é a cópia guardada neste
      aparelho.</p>` : ''}${(telas[s.tela] || telaInicio)(s)}</main>
    <nav class="abas" aria-label="Turma">${aba('inicio', 'Início', 'inicio')}
      ${aba('calendario', 'Calendário', 'calendario')}${aba('horario', 'Horário', 'horario')}
      ${aba('canais', 'Canais', 'canais', ['canal', 'pessoas', 'ajustes'])}</nav></div>`;
}

// ---------- fora da turma ----------
const topo = s => `<header class="topo"><a class="marca" href="#/turmas"><img src="icone.svg" alt="" width="28"
  height="28">Mural da Turma</a>${s.conta
  ? `<button class="btn" data-acao="conta">${icone('conta')}${esc(s.conta.nome.split(' ')[0])}</button>`
  : '<button class="btn" data-acao="entrar">Entrar</button>'}</header>`;
const rodape = `<footer class="rodape"><a href="https://github.com/gabrielhpoliveira/mural-da-turma">Código no
  GitHub</a></footer>`;

export function telaApresentacao(s) {
  return `${topo(s)}<main class="apresenta"><div class="fala">
    <h1>As provas, entregas e avisos da turma em um lugar só</h1>
    <p>Quem organiza publica. O resto da turma abre o link e vê o que vem pela frente, sem precisar de conta.</p>
    <div class="acoes"><button class="btn principal grande" data-acao="turma-criar">Criar uma turma</button>
      <a class="btn grande" href="#/t/exemplo/inicio">Ver um exemplo</a></div></div>
    <div class="amostra" inert>${quadro(s.amostra, false)}
      <div class="papel">${proximas(s.amostra, emUso(s.amostra.d), 2)}</div></div></main>${rodape}`;
}

export function telaTurmas(s) {
  return `${topo(s)}<main class="escolha">${cabeca('Suas turmas', '',
    `<button class="btn principal" data-acao="turma-criar">${icone('mais')}Criar turma</button>`)}
    ${s.turmas.length ? `<ul class="turmas">${s.turmas.map(t => `<li><a href="#/t/${esc(t.codigo)}/inicio">
      <strong>${esc(t.nome)}</strong><small>${meta([esc(t.curso), esc(t.semestre), PAPEIS[t.papel]])}</small></a></li>`)
      .join('')}</ul>` : vazio('Você ainda não entrou em nenhuma turma. Abra o link que recebeu ou crie a sua.',
      '<a class="btn" href="#/t/exemplo/inicio">Ver um exemplo</a>')}</main>${rodape}`;
}

export function telaRecado(s, titulo, texto, botoes = '') {
  return `${topo(s)}<main class="escolha">${cabeca(titulo, texto)}<div class="acoes">${botoes}</div></main>${rodape}`;
}
