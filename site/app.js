// Estado, rotas e acoes. O endereco e #/t/CODIGO/tela/detalhe
import { Falha, buscar, enviar, esquecerCopias, guardar, lembrar } from './api.js';
import { turmaDeExemplo } from './exemplo.js';
import { administra, emUso, hojeLocal, mensagem, resumoDaSemana, semestreAtual } from './logica.js';
import * as J from './janelas.js';
import { telaApresentacao, telaRecado, telaTurma, telaTurmas } from './telas.js';

const $ = s => document.querySelector(s);
const E = {
  conta: null, turmas: [], d: null, codigo: '', tela: 'inicio', arg: '', exemplo: false, semRede: false,
  feitos: new Set(), lidos: { ate: 0, ids: [] }, hoje: hojeLocal(), novo: () => false
};
let modelos = null;
let pedidoAtual = 0; // uma resposta atrasada de outra turma nao pode cobrir a atual

// ---------- mostrar ----------
let relogio;
function avisar(texto) {
  $('#toast').textContent = texto;
  $('#toast').hidden = false;
  clearTimeout(relogio);
  relogio = setTimeout(() => { $('#toast').hidden = true; }, 5000);
}

function mostrar(html, titulo) {
  $('#app').innerHTML = html;
  document.title = titulo ? `${titulo} | Mural da Turma` : 'Mural da Turma';
}

function pintar(mudouDeTela = false) {
  E.hoje = hojeLocal();
  const foco = document.activeElement?.dataset;
  const chave = foco?.acao && `[data-acao="${foco.acao}"]${foco.id ? `[data-id="${foco.id}"]` : ''}`;
  mostrar(telaTurma(E), E.d.turma.nome);
  if (mudouDeTela) {
    scrollTo(0, 0);
    $('main h1')?.focus({ preventScroll: true });
  } else if (chave) $(chave)?.focus({ preventScroll: true });
}

function recado(titulo, texto, botoes) {
  E.d = null;
  mostrar(telaRecado(E, titulo, texto, botoes), titulo);
}

// ---------- dados da turma ----------
function receber(d, semRede = false) {
  E.d = d;
  E.semRede = semRede;
  E.exemplo = d.turma.codigo === 'exemplo';
  E.feitos = new Set(d.eu ? d.feitos : lembrar(`feitos-${d.turma.id}`, []));
  // Na primeira visita nada e novidade: so conta o que chegar depois
  E.lidos = lembrar(`lidos-${d.turma.id}`) || { ate: Math.floor(Date.now() / 1000), ids: [] };
  if (!E.exemplo) guardar(`lidos-${d.turma.id}`, E.lidos);
  const lidos = new Set(E.lidos.ids);
  E.novo = p => !E.exemplo && !p.meu && p.criado > E.lidos.ate && !lidos.has(p.id);
  if (E.exemplo || semRede) return;
  guardar(`copia-${d.turma.codigo}`, d);
  guardar('ultima', d.turma.codigo);
}

function ler(posts) {
  const novos = posts.filter(E.novo).map(p => p.id);
  if (!novos.length) return;
  E.lidos.ids.push(...novos);
  guardar(`lidos-${E.d.turma.id}`, E.lidos);
}

async function carregar(codigo) {
  const n = ++pedidoAtual;
  if (codigo === 'exemplo') return receber(turmaDeExemplo(hojeLocal()));
  try {
    const d = await buscar(`turma/${encodeURIComponent(codigo)}`);
    if (n === pedidoAtual) receber(d);
  } catch (e) {
    const copia = e.status === 0 && lembrar(`copia-${codigo}`);
    if (!copia) throw e;
    if (n === pedidoAtual) receber(copia, true);
  }
}

/** Busca so se algo mudou. Roda ao voltar para a aba e a cada minuto. */
async function atualizar() {
  if (!E.d || E.exemplo || document.hidden) return;
  const n = pedidoAtual, virou = E.hoje !== hojeLocal();
  try {
    const d = await buscar(`turma/${E.codigo}`, E.semRede ? null : E.d.turma.versao);
    if (n !== pedidoAtual) return;
    if (!d.igual) receber(d);
    if (!d.igual || virou) pintar();
  } catch (e) {
    if (n === pedidoAtual && (e.status === 403 || e.status === 404)) ir();
  }
}

/** Manda uma acao da turma aberta e mostra a resposta. */
async function agir(acao, corpo, texto) {
  if (E.exemplo) return null;
  const n = ++pedidoAtual;
  const d = await enviar(acao, { turma: E.d.turma.id, ...corpo });
  if (n === pedidoAtual && d.turma) {
    receber(d);
    E.codigo = d.turma.codigo;
    pintar();
  }
  if (texto) avisar(texto);
  return d;
}

// ---------- rotas ----------
const irPara = (...partes) => { location.hash = `#/${partes.join('/')}`; };
const naTurma = (...partes) => irPara('t', E.d.turma.codigo, ...partes);

async function ir() {
  const [onde, codigo, tela, arg] = location.hash.replace(/^#\/?/, '').split('/');
  J.fechar();
  if (onde === 'senha') {
    recado('Senha nova', 'Escolha a senha da sua conta.');
    return J.formSenhaDoLink(async c => {
      entrou(await enviar('senha-link', { token: codigo, senha: c.senha }));
      irPara('turmas');
    });
  }
  if (onde === 'assumir') {
    return recado('Esta turma é sua', 'Entre ou crie sua conta para virar o dono dela. O link vale uma vez.',
      '<button class="btn principal" data-acao="assumir">Assumir a turma</button>');
  }
  if (onde !== 't') {
    const ultima = lembrar('ultima');
    if (!onde && ultima) return location.replace(`#/t/${ultima}/inicio`);
    E.d = null;
    pedidoAtual++;
    if (E.conta) return mostrar(telaTurmas(E), 'Suas turmas');
    const d = turmaDeExemplo(E.hoje);
    E.amostra = { d, hoje: E.hoje, feitos: new Set(), novo: () => false };
    return mostrar(telaApresentacao(E));
  }
  const mesma = E.d && E.codigo === codigo;
  Object.assign(E, { codigo, tela: tela || 'inicio', arg: arg || '' });
  if (!mesma) {
    E.d = null;
    try { await carregar(codigo); } catch (e) { return falhou(e, codigo); }
    if (!E.d || E.codigo !== codigo) return;
  }
  pintar(true);
  // Marca depois de pintar: a bolinha de novo ainda aparece nesta visita
  if (E.tela === 'canal') ler(E.d.posts.filter(p => p.canal === +E.arg));
  if (E.tela === 'p') ler(E.d.posts.filter(p => p.id === +E.arg));
}

function falhou(e, codigo) {
  if (E.codigo !== codigo) return;
  if (e.corpo?.fechada) {
    recado('Esta turma pede uma conta', 'Entre ou crie a sua para acompanhar.',
      '<button class="btn principal" data-acao="entrar-turma">Entrar na turma</button>');
  } else if (e.status === 404) {
    if (lembrar('ultima') === codigo) guardar('ultima', null);
    recado('Link inválido', e.message, '<a class="btn" href="#/turmas">Ir para o começo</a>');
  } else recado('Não deu para abrir', e.message, '<button class="btn" data-acao="de-novo">Tentar de novo</button>');
}

// ---------- conta ----------
function entrou(r) {
  E.conta = r.conta;
  E.turmas = r.turmas;
}

async function lerConta() {
  try { entrou(await buscar('eu')); } catch { /* sem rede: segue como convidado com a copia */ }
}

/** Pede a conta se precisar e so entao segue. */
function comConta(aviso, depois, criando = true) {
  if (E.conta) return depois();
  J.formEntrar({
    criando, aviso, aoTrocar: () => comConta(aviso, depois, !criando),
    aoEnviar: async c => {
      entrou(await enviar(criando ? 'criar' : 'entrar', c));
      setTimeout(depois); // a janela fecha antes de a proxima abrir
    }
  });
}

async function entrarNaTurma() {
  try {
    const n = ++pedidoAtual;
    const d = await enviar('turma-entrar', { codigo: E.codigo });
    if (n !== pedidoAtual) return;
    receber(d);
    await lerConta();
    pintar();
    avisar('Você entrou na turma.');
  } catch (e) { avisar(e.message); }
}

async function lerModelos() {
  if (!modelos) {
    const r = await fetch('dados/modelos.json').catch(() => null);
    if (!r?.ok) throw new Falha(0, { erro: 'Não deu para buscar as matérias. Tente de novo.' });
    modelos = await r.json();
  }
  return modelos;
}

async function copiar(texto, dito) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(dito);
  } catch { throw new Error('O navegador não deixou copiar. Selecione o texto e copie.'); }
}

async function mandar(texto) {
  // No celular abre a lista de apps; no computador copia
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { return await navigator.share({ text: texto }); } catch (e) { if (e.name === 'AbortError') return null; }
  }
  return copiar(texto, 'Copiado. Agora é só colar no grupo.');
}

// ---------- acoes ----------
const base = () => location.origin + location.pathname;
const linkDa = (...partes) => `${base()}#/t/${[E.d.turma.codigo, ...partes].join('/')}`;
const canal = id => E.d.canais.find(c => c.id === +id);
const post = id => E.d.posts.find(p => p.id === +id);

const ACOES = {
  'de-novo': () => ir(),
  pular: () => $('main h1')?.focus(),
  entrar: () => comConta('', async () => {
    if (!E.d) return irPara('turmas') || ir();
    await carregar(E.codigo);
    pintar();
  }, false),
  'entrar-turma': () => comConta('Com a conta você pode receber um cargo e ver o que já fez em qualquer aparelho.',
    entrarNaTurma),
  conta: () => J.formConta(E.conta, {
    sair: async () => {
      try { await enviar('sair'); } catch (e) { return avisar(e.message); }
      esquecerCopias();
      entrou({ conta: null, turmas: [] });
      J.fechar();
      E.d = null;
      if (location.hash === '#/turmas') ir(); else irPara('turmas');
    },
    senha: () => J.formTrocarSenha(async c => { await enviar('senha', c); avisar('Senha trocada.'); }),
    apagar: () => J.formApagarConta(async c => {
      await enviar('apagar-conta', c);
      esquecerCopias();
      entrou({ conta: null, turmas: [] });
      E.d = null;
      avisar('Conta apagada.');
      if (location.hash === '#/turmas') ir(); else irPara('turmas');
    })
  }),

  assumir: () => comConta('Com a sua conta você passa a ser o dono da turma.', async () => {
    const token = location.hash.split('/')[2];
    try {
      const d = await enviar('turma-assumir', { token });
      await lerConta();
      location.replace(`#/t/${d.turma.codigo}/inicio`);
      avisar('Pronto, a turma é sua.');
    } catch (e) { avisar(e.message); }
  }),
  'turma-criar': () => comConta('Quem cria a turma precisa de uma conta. A turma só precisa do link.', async () => {
    const ms = await lerModelos();
    J.formTurma({
      turma: { nome: '', curso: '', ...semestreAtual(hojeLocal()) }, modelos: ms,
      aoEnviar: async c => {
        const d = await enviar('turma-criar', c);
        lerConta();
        irPara('t', d.turma.codigo, 'inicio');
      }
    });
  }),
  'turma-editar': () => J.formTurma({ turma: E.d.turma, aoEnviar: c => agir('turma-editar', c, 'Turma atualizada.') }),
  'turma-codigo': () => J.formConfirmar('Trocar o link', `O link antigo e o calendário assinado no celular param de
    funcionar para todo mundo. Depois, mande o novo no grupo.`, 'Trocar o link', async () => {
    const velho = E.codigo;
    await agir('turma-codigo', {}, 'Link trocado.');
    guardar(`copia-${velho}`, null);
    lerConta();
    history.replaceState(null, '', `#/t/${E.codigo}/ajustes`);
  }),
  'turma-apagar': () => J.formDigitarNome(E.d.turma.nome, c => largar('turma-apagar', c, 'Turma apagada.')),
  'turma-sair': () => J.formConfirmar('Sair da turma', 'Você perde seus cargos nela. Para voltar, use o link.', 'Sair',
    () => largar('turma-sair', {}, 'Você saiu da turma.')),
  convite: () => J.formConvite({
    link: linkDa(), aberta: E.d.turma.aberta, aoCopiar: () => copiar(linkDa(), 'Link copiado.')
  }),
  agenda: () => {
    const link = new URL(`api/agenda/${E.d.turma.agenda}.ics`, base()).href;
    J.formAgenda({ link, aoCopiar: () => copiar(link, 'Endereço copiado.') });
  },

  pessoa: b => {
    const pessoa = E.d.pessoas.find(p => p.id === +b.dataset.id);
    J.formPessoa({
      pessoa, eu: E.d.eu, canais: E.d.canais,
      aoEnviar: c => agir('pessoa-editar', { pessoa: pessoa.id, ...c }, 'Cargo salvo.'),
      aoTirar: () => J.formConfirmar('Tirar da turma', `A pessoa perde os cargos.${E.d.turma.aberta
        ? ' Ela ainda vê a turma se tiver o link: para impedir, troque o link em Ajustes.' : ''}`, 'Tirar',
      () => agir('pessoa-tirar', { pessoa: pessoa.id }, 'Pessoa tirada da turma.'))
    });
  },

  materias: async () => {
    const ms = await lerModelos();
    J.formMaterias({
      modelos: ms, aoUma: () => ACOES['canal-editar'](),
      aoEnviar: materias => agir('materias-importar', { materias }, 'Matérias adicionadas.')
    });
  },
  'canal-editar': b => {
    const c = b?.dataset.id ? canal(b.dataset.id) : null;
    J.formCanal({
      canal: c, admin: administra(E.d),
      aoEnviar: v => agir('canal-salvar', { ...v, canal: c?.id }, c ? 'Canal salvo.' : 'Canal criado.'),
      aoArquivar: async () => {
        try {
          await agir('canal-arquivar', { canal: c.id, arquivado: !c.arquivado }, c.arquivado ? 'Canal reativado.'
            : 'Canal arquivado. Ele fica guardado em Ajustes.');
          J.fechar();
        } catch (e) { avisar(e.message); }
      },
      aoApagar: () => J.formConfirmar('Apagar o canal', `As datas, os avisos e as informações dele somem para todo mundo.
        Para guardar, use Arquivar.`, 'Apagar para sempre', async () => {
        await agir('canal-apagar', { canal: c.id }, 'Canal apagado.');
        naTurma('inicio');
      })
    });
  },
  info: b => {
    const c = canal(b.dataset.canal), info = c.infos.find(i => i.id === +b.dataset.id);
    J.formInfo({
      info, aoEnviar: v => agir('info-salvar', { ...v, canal: c.id, info: info?.id }, 'Informação salva.'),
      aoApagar: () => J.formConfirmar('Apagar a informação', 'Ela some para todo mundo.', 'Apagar',
        () => agir('info-apagar', { info: info.id }, 'Informação apagada.'))
    });
  },

  publicar: b => {
    const p = post(b.dataset.id);
    J.formPost({
      d: E.d, post: p, canal: +b.dataset.canal || (E.tela === 'canal' ? +E.arg : 0),
      aoEnviar: c => agir('post-salvar', { ...c, post: p?.id }, p ? 'Publicação salva.' : 'Publicado para a turma.')
    });
  },
  'post-apagar': b => {
    const p = post(b.dataset.id);
    J.formConfirmar('Apagar a publicação', 'Ela some para todo mundo, inclusive do calendário.', 'Apagar', async () => {
      await agir('post-apagar', { post: p.id }, 'Publicação apagada.');
      naTurma('canal', p.canal);
    });
  },
  feito: async b => {
    const id = +b.dataset.id, vai = !E.feitos.has(id);
    if (E.d.eu) return agir('post-feito', { post: id, feito: vai });
    if (vai) E.feitos.add(id); else E.feitos.delete(id);
    if (!E.exemplo) guardar(`feitos-${E.d.turma.id}`, [...E.feitos]);
    return pintar();
  },
  compartilhar: b => {
    const p = post(b.dataset.id);
    return mandar(mensagem(p, canal(p.canal), linkDa('p', p.id)));
  },
  resumo: () => mandar(resumoDaSemana(E.d, E.hoje, linkDa())),
  lidos: () => { ler(emUso(E.d)); receber(E.d, E.semRede); pintar(); }
};

async function largar(acao, corpo, texto) {
  const codigo = E.codigo;
  await agir(acao, corpo);
  guardar(`copia-${codigo}`, null);
  guardar('ultima', null);
  E.d = null;
  await lerConta();
  irPara('turmas');
  avisar(texto);
}

document.addEventListener('click', async e => {
  if (e.target.closest('[data-fechar]') || e.target === $('#janela')) return J.fechar();
  const b = e.target.closest('[data-acao]');
  if (!b || !ACOES[b.dataset.acao]) return;
  e.preventDefault();
  try { await ACOES[b.dataset.acao](b); } catch (x) { avisar(x.message); }
});
addEventListener('hashchange', ir);
addEventListener('visibilitychange', atualizar);
addEventListener('online', atualizar);
setInterval(atualizar, 60000);

await lerConta();
await ir();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('servico.js');
