// Formularios. Cada um abre no mesmo <dialog>, devolve os dados e mostra o erro sem perder o que foi digitado
import { icone } from './icones.js';
import { DIAS, TIPOS, esc, ondePublica } from './logica.js';

const janela = () => document.querySelector('#janela');

export function fechar() {
  if (janela().open) janela().close();
}

/** Abre uma janela. aoEnviar recebe os campos e so fecha a janela se der certo. */
export function abrir({ titulo, corpo, botao, perigo, extra = '', aoEnviar, aoAbrir }) {
  const j = janela();
  j.innerHTML = `<form novalidate><header><h2 id="t-janela">${titulo}</h2>
      <button type="button" class="mini" data-fechar aria-label="Fechar">${icone('fechar')}</button></header>
    <div class="campos">${corpo}</div><p class="erro" role="alert" hidden></p>
    ${botao || extra ? `<footer>${extra}${botao
      ? `<button class="btn ${perigo ? 'perigo' : 'principal'}">${botao}</button>` : ''}</footer>` : ''}</form>`;
  const form = j.querySelector('form'), erro = j.querySelector('.erro');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!aoEnviar || form.dataset.indo) return;
    const falho = [...form.elements].find(x => !x.checkValidity());
    if (falho) {
      const nome = falho.labels?.[0]?.querySelector('span')?.textContent || 'campo';
      erro.textContent = `${falho.validity.valueMissing ? 'Preencha' : 'Confira'}: ${nome.toLowerCase()}.`;
      erro.hidden = false;
      falho.focus();
      return;
    }
    form.dataset.indo = '1';
    erro.hidden = true;
    const b = form.querySelector('footer .btn:last-child');
    if (b) b.disabled = true;
    try {
      await aoEnviar(Object.fromEntries(new FormData(form)), form);
      if (j.contains(form)) fechar();
    } catch (x) {
      erro.textContent = x.message;
      erro.hidden = false;
    } finally {
      delete form.dataset.indo;
      if (b) b.disabled = false;
    }
  });
  if (!j.open) j.showModal();
  aoAbrir?.(form);
}

// ---------- pecas de formulario ----------
const attrs = o => Object.entries(o).filter(([, v]) => v !== false && v != null)
  .map(([k, v]) => v === true ? k : `${k}="${esc(v)}"`).join(' ');
const campo = (nome, rotulo, o = {}) => {
  const { dica, area, classe = '', ...a } = o;
  const dentro = area ? `<textarea name="${nome}" ${attrs({ rows: 5, ...a, value: null })}>${esc(a.value)}</textarea>`
    : `<input name="${nome}" ${attrs({ type: 'text', autocomplete: 'off', ...a })}>`;
  return `<label class="campo ${classe}"><span>${rotulo}</span>${dentro}${dica ? `<small>${dica}</small>` : ''}</label>`;
};
const opcoes = (lista, atual) => lista.map(([v, t]) =>
  `<option value="${esc(v)}"${String(v) === String(atual) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const marcar = (nome, rotulo, sim) => `<label class="marcar"><input type="checkbox" name="${nome}"
  ${sim ? 'checked' : ''}><span>${rotulo}</span></label>`;

// ---------- conta ----------
export function formEntrar({ criando, aviso = '', aoEnviar, aoTrocar }) {
  abrir({
    titulo: criando ? 'Criar conta' : 'Entrar',
    corpo: `${aviso ? `<p>${esc(aviso)}</p>` : ''}
      ${criando ? campo('nome', 'Nome', { required: true, minlength: 2, maxlength: 80, autocomplete: 'name',
        dica: 'Aparece para quem está na turma e no que você publicar' }) : ''}
      ${campo('email', 'E-mail', { type: 'email', required: true, autocomplete: 'email',
        dica: criando && 'Serve só para entrar. A turma não vê' })}
      ${campo('senha', 'Senha', { type: 'password', required: true, minlength: criando ? 8 : 1,
        autocomplete: criando ? 'new-password' : 'current-password', dica: criando && 'Pelo menos 8 caracteres' })}
      <p><button type="button" class="link" data-trocar>${criando ? 'Já tenho conta' : 'Criar uma conta'}</button></p>
      ${criando ? '' : '<p class="suave">Esqueceu a senha? Peça um link novo a quem cuida do site.</p>'}`,
    botao: criando ? 'Criar conta' : 'Entrar', aoEnviar,
    aoAbrir: f => f.querySelector('[data-trocar]').addEventListener('click', aoTrocar)
  });
}

export const formSenhaDoLink = aoEnviar => abrir({
  titulo: 'Senha nova', botao: 'Salvar e entrar', aoEnviar,
  corpo: campo('senha', 'Senha nova', { type: 'password', required: true, minlength: 8,
    autocomplete: 'new-password', dica: 'Pelo menos 8 caracteres' })
});

export const formConta = (conta, { sair, senha, apagar }) => abrir({
  titulo: 'Sua conta',
  corpo: `<p><strong>${esc(conta.nome)}</strong><br>${esc(conta.email)}</p>
    <div class="acoes"><button type="button" class="btn" data-x="senha">Trocar a senha</button>
    <button type="button" class="btn" data-x="sair">Sair da conta</button>
    <button type="button" class="btn perigo" data-x="apagar">Apagar a conta</button></div>`,
  aoAbrir: f => f.addEventListener('click', e => ({ sair, senha, apagar })[e.target.dataset.x]?.())
});

export const formTrocarSenha = aoEnviar => abrir({
  titulo: 'Trocar a senha', botao: 'Trocar', aoEnviar,
  corpo: campo('senha', 'Senha atual', { type: 'password', required: true, autocomplete: 'current-password' }) +
    campo('nova', 'Senha nova', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password',
      dica: 'Pelo menos 8 caracteres. Os outros aparelhos saem da conta' })
});

export const formApagarConta = aoEnviar => abrir({
  titulo: 'Apagar a conta', botao: 'Apagar para sempre', perigo: true, aoEnviar,
  corpo: `<p>Turmas em que só você está também são apagadas. O que você publicou nas outras continua lá, sem o seu
    nome.</p>` + campo('senha', 'Sua senha', { type: 'password', required: true, autocomplete: 'current-password' })
});

export const formConfirmar = (titulo, texto, botao, aoEnviar) =>
  abrir({ titulo, corpo: `<p>${texto}</p>`, botao, perigo: true, aoEnviar });

// ---------- turma ----------
const nomeDoGrupo = g => `${g.periodo}º período${g.turno ? `, ${g.turno === 'matutino' ? 'manhã' : 'noite'}` : ''}`;

function escolherMaterias(modelos) {
  const grupos = modelos.flatMap((m, i) => m.periodos.map((g, k) => [`${i}-${k}`, nomeDoGrupo(g)]));
  const m = modelos[0];
  return `<label class="campo"><span>Matérias prontas</span><select name="modelo">
      <option value="">Vou adicionar depois</option>
      <optgroup label="${esc(m.curso)}, ${esc(m.unidade)}">${opcoes(grupos, '')}</optgroup></select>
      <small>Professor, sala e horário vêm de ${esc(m.semestre)}, quando existem. Confira e ajuste em cada canal</small>
    </label><div class="lista-marcar" data-materias></div>`;
}

function ligarMaterias(form, modelos) {
  const alvo = form.querySelector('[data-materias]');
  form.modelo.addEventListener('change', () => {
    const [i, k] = form.modelo.value.split('-');
    const ms = form.modelo.value ? modelos[i].periodos[k].materias : [];
    alvo.innerHTML = ms.map((x, n) => marcar(`m${n}`, esc(x.nome), true)).join('');
  });
}

function materiasEscolhidas(form, modelos) {
  if (!form.modelo.value) return [];
  const [i, k] = form.modelo.value.split('-');
  return modelos[i].periodos[k].materias.filter((_, n) => form[`m${n}`].checked);
}

export function formTurma({ turma, modelos, aoEnviar }) {
  const nova = !turma.id;
  abrir({
    titulo: nova ? 'Criar turma' : 'Turma e semestre', botao: nova ? 'Criar turma' : 'Salvar',
    corpo: campo('nome', 'Nome da turma', { value: turma.nome, required: true, minlength: 2, maxlength: 60,
      placeholder: 'Computação, 4º período' }) +
      campo('curso', 'Curso ou faculdade', { value: turma.curso, maxlength: 80 }) +
      `<div class="trio">${campo('semestre', 'Semestre', { value: turma.semestre, required: true, maxlength: 20 })}
        ${campo('inicio', 'Começa em', { type: 'date', value: turma.inicio, required: true })}
        ${campo('fim', 'Termina em', { type: 'date', value: turma.fim, required: true })}</div>` +
      (nova ? escolherMaterias(modelos)
        : marcar('aberta', 'Quem tem o link vê a turma sem criar conta', turma.aberta)),
    aoAbrir: f => nova && ligarMaterias(f, modelos),
    aoEnviar: (c, f) => aoEnviar({
      nome: c.nome, curso: c.curso, semestre: c.semestre, inicio: c.inicio, fim: c.fim,
      ...(nova ? { materias: materiasEscolhidas(f, modelos) } : { aberta: !!c.aberta })
    })
  });
}

export function formMaterias({ modelos, aoEnviar, aoUma }) {
  abrir({
    titulo: 'Adicionar matérias', botao: 'Adicionar', corpo: escolherMaterias(modelos) +
      '<p><button type="button" class="link" data-uma>Criar uma matéria que não está na lista</button></p>',
    aoAbrir: f => {
      ligarMaterias(f, modelos);
      f.modelo.options[0].textContent = 'Escolha o período';
      f.querySelector('[data-uma]').addEventListener('click', aoUma);
    },
    aoEnviar: (_, f) => {
      const ms = materiasEscolhidas(f, modelos);
      if (!ms.length) throw new Error('Escolha um período e pelo menos uma matéria.');
      return aoEnviar(ms);
    }
  });
}

export function formConvite({ link, aberta, aoCopiar }) {
  abrir({
    titulo: 'Convidar para a turma', botao: 'Copiar o link',
    corpo: `<p>${aberta ? 'Mande este link no grupo. Quem abrir já vê tudo, sem criar conta.'
      : 'Mande este link no grupo. Para ver a turma, a pessoa cria uma conta.'}</p>
      ${campo('link', 'Link da turma', { value: link, readonly: true })}
      <p class="suave">Para dar um cargo a alguém, a pessoa entra na turma com uma conta e aparece em Pessoas.</p>`,
    aoEnviar: aoCopiar
  });
}

export function formAgenda({ link, aoCopiar }) {
  abrir({
    titulo: 'Pôr no meu celular', botao: 'Copiar o endereço',
    corpo: `<p>As datas aparecem no calendário do celular e se atualizam sozinhas.</p>
      <p><strong>iPhone:</strong> <a href="${esc(link.replace(/^https?/, 'webcal'))}">abra a assinatura</a> e confirme.</p>
      <p><strong>Google Agenda:</strong> copie o endereço. No computador, abra o Google Agenda, clique no + ao lado de
      “Outras agendas”, escolha “Do URL” e cole. O Google pode levar algumas horas para mostrar mudanças.</p>
      ${campo('link', 'Endereço do calendário', { value: link, readonly: true })}`,
    aoEnviar: aoCopiar
  });
}

export function formDigitarNome(nome, aoEnviar) {
  abrir({
    titulo: 'Apagar a turma', botao: 'Apagar para sempre', perigo: true, aoEnviar,
    corpo: `<p>Canais, provas e avisos somem para todo mundo, e não dá para desfazer. Para confirmar, digite
      <strong>${esc(nome)}</strong>.</p>` + campo('nome', 'Nome da turma', { required: true })
  });
}

export function formPessoa({ pessoa, eu, canais, aoEnviar, aoTirar }) {
  const dono = eu.papel === 'dono' && pessoa.papel !== 'dono';
  const niveis = [['membro', 'Acompanha, ou publica só nos canais marcados'], ['admin', 'Administra a turma inteira'],
    ['dono', 'Passa a ser o dono no seu lugar']];
  abrir({
    titulo: esc(pessoa.nome), botao: 'Salvar',
    extra: pessoa.papel !== 'dono' && pessoa.id !== eu.id
      ? '<button type="button" class="btn perigo" data-tirar>Tirar da turma</button>' : '',
    corpo: campo('titulo', 'Cargo', { value: pessoa.titulo, maxlength: 40, placeholder: 'Representante, monitor…',
      dica: 'Só um nome ao lado da pessoa. O que ela pode fazer é escolhido abaixo' }) +
      (dono ? `<label class="campo"><span>O que pode fazer</span><select name="papel">${opcoes(niveis, pessoa.papel)}
        </select></label>` : '') +
      `<fieldset data-canais><legend>Publica nestes canais</legend><div class="lista-marcar">${canais
        .filter(c => !c.arquivado || pessoa.cuida.includes(c.id))
        .map(c => marcar(`c${c.id}`, esc(c.nome), pessoa.cuida.includes(c.id))).join('')}</div></fieldset>`,
    aoAbrir: f => {
      const mostra = () => { f.querySelector('[data-canais]').hidden = (f.papel?.value || pessoa.papel) !== 'membro'; };
      f.papel?.addEventListener('change', mostra);
      f.querySelector('[data-tirar]')?.addEventListener('click', aoTirar);
      mostra();
    },
    aoEnviar: c => aoEnviar({
      titulo: c.titulo, papel: c.papel || pessoa.papel, cuida: canais.filter(x => c[`c${x.id}`]).map(x => x.id)
    })
  });
}

// ---------- canal ----------
const linhaDeAula = ([dia, i, f] = [1, '', '']) => `<div class="aula-linha">
  <select aria-label="Dia" data-dia>${opcoes([1, 2, 3, 4, 5, 6].map(n => [n, DIAS[n]]), dia)}</select>
  <input type="time" aria-label="Começa" value="${i}" data-i><input type="time" aria-label="Termina" value="${f}" data-f>
  <button type="button" class="mini" data-menos aria-label="Tirar este horário">${icone('fechar')}</button></div>`;

export function formCanal({ canal, admin, aoEnviar, aoArquivar, aoApagar }) {
  const c = canal || { nome: '', tipo: 'materia', professor: '', sala: '', link: '', aulas: [] };
  const mexe = canal && admin && c.tipo !== 'geral';
  abrir({
    titulo: canal ? 'Editar canal' : 'Novo canal', botao: canal ? 'Salvar' : 'Criar canal',
    extra: mexe ? `<button type="button" class="btn perigo" data-apagar>Apagar</button>
      <button type="button" class="btn" data-arquivar>${c.arquivado ? 'Reativar' : 'Arquivar'}</button>` : '',
    corpo: (canal ? '' : `<label class="campo"><span>Tipo</span><select name="tipo">${opcoes([['materia', 'Matéria'],
      ['livre', 'Outro assunto, como estágio ou formatura']], 'materia')}</select></label>`) +
      campo('nome', 'Nome', { value: c.nome, required: true, minlength: 2, maxlength: 80 }) +
      `<div data-materia><div class="par">${campo('professor', 'Professor', { value: c.professor, maxlength: 80 })}
        ${campo('sala', 'Sala', { value: c.sala, maxlength: 40 })}</div>
      <fieldset><legend>Aulas</legend><div data-aulas>${c.aulas.map(linhaDeAula).join('')}</div>
        <button type="button" class="link" data-mais>Adicionar horário</button></fieldset></div>` +
      campo('link', 'Link do material', { value: c.link, type: 'url', maxlength: 500, placeholder: 'https://' }),
    aoAbrir: f => {
      const mostra = () => { f.querySelector('[data-materia]').hidden = (f.tipo?.value || c.tipo) !== 'materia'; };
      f.tipo?.addEventListener('change', mostra);
      mostra();
      f.addEventListener('click', e => {
        if (e.target.closest('[data-menos]')) e.target.closest('.aula-linha').remove();
        if (e.target.closest('[data-mais]')) {
          f.querySelector('[data-aulas]').insertAdjacentHTML('beforeend', linhaDeAula());
          f.querySelector('.aula-linha:last-child select').focus();
        }
      });
      f.querySelector('[data-arquivar]')?.addEventListener('click', aoArquivar);
      f.querySelector('[data-apagar]')?.addEventListener('click', aoApagar);
    },
    aoEnviar: (v, f) => {
      const aulas = [...f.querySelectorAll('.aula-linha')].map(l =>
        [+l.querySelector('[data-dia]').value, l.querySelector('[data-i]').value, l.querySelector('[data-f]').value]);
      if (aulas.some(a => !a[1] || !a[2])) throw new Error('Preencha o começo e o fim de cada aula.');
      return aoEnviar({ tipo: v.tipo, nome: v.nome, professor: v.professor, sala: v.sala, link: v.link, aulas });
    }
  });
}

export function formInfo({ info, aoEnviar, aoApagar }) {
  abrir({
    titulo: info ? 'Editar informação' : 'Nova informação', botao: 'Salvar',
    extra: info ? '<button type="button" class="btn perigo" data-apagar>Apagar</button>' : '',
    corpo: campo('titulo', 'Título', { value: info?.titulo, required: true, minlength: 2, maxlength: 120,
      placeholder: 'Como as notas são divididas' }) +
      campo('texto', 'Texto', { value: info?.texto || '', area: true, rows: 8, required: true, maxlength: 5000 }),
    aoAbrir: f => f.querySelector('[data-apagar]')?.addEventListener('click', aoApagar), aoEnviar
  });
}

// ---------- publicacao ----------
export function formPost({ d, post, canal, aoEnviar }) {
  const p = post || { tipo: 'aviso', canal: canal || ondePublica(d)[0].id, titulo: '', texto: '' };
  const lugares = d.canais.filter(c => ondePublica(d).includes(c) || c.id === p.canal);
  abrir({
    titulo: post ? 'Editar publicação' : 'Publicar', botao: post ? 'Salvar' : 'Publicar',
    corpo: `<fieldset class="seg"><legend class="so-leitor">Tipo</legend>${Object.entries(TIPOS).map(([v, t]) =>
      `<label><input type="radio" name="tipo" value="${v}" ${v === p.tipo ? 'checked' : ''}><span>${t.nome}</span></label>`)
      .join('')}</fieldset>
      <label class="campo"><span>Canal</span><select name="canal">${opcoes(lugares.map(c => [c.id, c.nome]), p.canal)}
      </select></label>` +
      campo('titulo', 'Título', { value: p.titulo, required: true, minlength: 2, maxlength: 120 }) +
      `<div class="par">${campo('data', 'Data', { type: 'date', value: p.data, min: '2020-01-01', max: '2100-12-31' })}
        ${campo('hora', 'Hora', { type: 'time', value: p.hora })}</div>
      <div class="par" data-extra>${campo('local', 'Local', { value: p.local, maxlength: 80 })}
        ${campo('valor', 'Valor', { value: p.valor, maxlength: 40, placeholder: '25 pontos', classe: 'valor' })}</div>` +
      campo('texto', 'Detalhes', { value: p.texto, area: true, maxlength: 5000 }) +
      campo('link', 'Link', { value: p.link, type: 'url', maxlength: 500, placeholder: 'https://' }) +
      marcar('fixado', 'Fixar no topo dos avisos', p.fixado),
    aoAbrir: f => {
      const ajusta = () => {
        const t = f.tipo.value, aviso = t === 'aviso';
        f.data.required = !aviso;
        f.data.labels[0].querySelector('span').textContent = aviso ? 'Data, se tiver' : t === 'trabalho' ? 'Entregar até'
          : 'Data';
        f.querySelector('[data-extra]').hidden = aviso;
        f.querySelector('.valor').hidden = t === 'evento';
        f.fixado.closest('label').hidden = !aviso;
      };
      f.addEventListener('change', e => e.target.name === 'tipo' && ajusta());
      ajusta();
      f.titulo.focus();
    },
    aoEnviar: c => {
      const aviso = c.tipo === 'aviso';
      return aoEnviar({
        ...c, canal: +c.canal, fixado: aviso && !!c.fixado, local: aviso ? '' : c.local,
        valor: aviso || c.tipo === 'evento' ? '' : c.valor
      });
    }
  });
}
