// node --test ferramentas/testes.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../site/logica.js';
import { turmaDeExemplo } from '../site/exemplo.js';
import { telaTurma } from '../site/telas.js';

const p = (id, data, resto = {}) => ({ id, data, canal: 1, tipo: 'prova', titulo: `P${id}`, texto: '', ...resto });

test('contagem de dias atravessa mes, ano e bissexto', () => {
  assert.equal(L.entre('2027-12-31', '2028-01-01'), 1);
  assert.equal(L.somar('2028-02-28', 1), '2028-02-29');
  assert.equal(L.faltam('2027-03-10', '2027-03-10'), 'hoje');
  assert.equal(L.faltam('2027-03-11', '2027-03-10'), 'amanhã');
  assert.equal(L.faltam('2027-03-07', '2027-03-10'), 'há 3 dias');
});

test('semana comeca na segunda, inclusive a partir do domingo', () => {
  assert.equal(L.segundaDe('2027-03-14'), '2027-03-08');
  assert.equal(L.segundaDe('2027-03-08'), '2027-03-08');
});

test('proximas datas separam hoje, esta semana, a outra e o resto', () => {
  const g = L.grupos([p(1, '2027-03-30'), p(2, '2027-03-10'), p(3, '2027-03-14'), p(4, '2027-03-15'),
    p(5, '2027-03-09')], '2027-03-10');
  assert.deepEqual(g.map(([n, ps]) => [n, ps.map(x => x.id)]),
    [['Hoje', [2]], ['Esta semana', [3]], ['Semana que vem', [4]], ['Depois', [1]]]);
});

test('todo post do semestre cai em uma semana so', () => {
  const ps = [p(1, '2027-02-08'), p(2, '2027-02-14'), p(3, '2027-02-15'), p(4, '2027-07-03')];
  const s = L.semanas('2027-02-08', '2027-07-03', ps, '2027-02-10');
  assert.equal(s.length, 21);
  assert.deepEqual([s[0].posts.length, s[1].posts.length, s.at(-1).posts.length], [2, 1, 1]);
  assert.equal(s.filter(x => x.atual).length, 1);
  assert.deepEqual(s.map(x => x.mes).filter(Boolean), ['fev', 'mar', 'abr', 'mai', 'jun', 'jul']);
});

test('calendario do mes tem semanas inteiras', () => {
  for (const m of ['2026-02', '2027-02', '2027-05', '2026-08']) {
    const d = L.diasDoMes(m);
    assert.equal(d.length % 7, 0);
    assert.equal(L.diaDaSemana(d[0]), 0);
    assert.ok(d.filter(x => x.startsWith(m)).length >= 28 && d.at(-1) >= `${m}-28`);
  }
  assert.equal(L.outroMes('2027-01', -1), '2026-12');
  assert.equal(L.outroMes('2026-12', 1), '2027-01');
});

test('horario avisa quando duas aulas batem', () => {
  const c = (id, aulas, arquivado = false) => ({ id, aulas, arquivado });
  const h = L.horario([c(1, [[1, '07:00', '08:40']]), c(2, [[1, '08:40', '10:00'], [2, '07:00', '08:00']]),
    c(3, [[2, '07:30', '09:00']]), c(4, [[1, '07:00', '12:00']], true)]);
  assert.deepEqual(h[0].blocos.map(b => b.choque), [false, false]);
  assert.deepEqual(h[1].blocos.map(b => b.choque), [true, true]);
});

test('cargo libera so o canal da pessoa', () => {
  const canais = [{ id: 1 }, { id: 2 }, { id: 3, arquivado: true }];
  const d = (papel, cuida = []) => ({ canais, eu: papel && { papel, cuida } });
  assert.deepEqual(L.ondePublica(d('membro', [2, 3])).map(c => c.id), [2]);
  assert.deepEqual(L.ondePublica(d('admin')).map(c => c.id), [1, 2]);
  assert.deepEqual(L.ondePublica(d(null)), []);
});

test('texto da pessoa nunca vira HTML', () => {
  assert.equal(L.comLinks('<img src=x> https://a.com/x?a=1&b=2.'),
    '&lt;img src=x&gt; <a href="https://a.com/x?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">' +
    'https://a.com/x?a=1&amp;b=2</a>.');
  assert.ok(!L.comLinks('javascript:alert(1)').includes('<a'));
});

test('nenhuma tela deixa passar HTML dos dados', () => {
  const d = turmaDeExemplo('2027-03-10');
  const mau = '<img src=x onerror=1>"\'';
  const suja = v => typeof v === 'string' && !/^\d|^(aviso|prova|trabalho|evento|geral|materia|exemplo)$/.test(v) ? mau
    : Array.isArray(v) ? v.map(suja)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, suja(x)])) : v;
  const s = suja(d);
  s.canais[1].link = s.posts[0].link = `https://a.com/${mau}`;
  s.eu = { id: 1, papel: 'dono', cuida: [] };
  s.pessoas = [{ id: 1, nome: mau, papel: 'dono', titulo: mau, cuida: [1] }];
  for (const [tela, arg] of [['inicio', ''], ['calendario', ''], ['horario', ''], ['canal', '2'], ['p', '1'],
    ['pessoas', ''], ['ajustes', ''], ['canais', '']]) {
    const html = telaTurma({ d: s, tela, arg, hoje: '2027-03-10', feitos: new Set(), novo: () => true,
      conta: { nome: mau } });
    assert.ok(!html.includes('<img'), tela);
    assert.ok(!html.includes('undefined') && !html.includes('NaN'), tela);
  }
});

test('mensagem do grupo traz o que importa', () => {
  const m = L.mensagem({ tipo: 'prova', titulo: 'P1', data: '2027-03-10', hora: '18:30', local: '', valor: '25 pontos',
    texto: '', link: '' }, { tipo: 'materia', nome: 'Cálculo' }, 'https://x');
  assert.equal(m, '*Prova: P1*\nCálculo\nquarta, 10 de março, 18:30\nValor: 25 pontos\n\nhttps://x');
});

test('modelos tem dias, horas e nomes validos', () => {
  const [m] = JSON.parse(readFileSync(new URL('../site/dados/modelos.json', import.meta.url)));
  assert.ok(m.periodos.length >= 10);
  for (const x of m.periodos.flatMap(g => g.materias)) {
    assert.ok(x.nome.length >= 2 && x.nome.length <= 80 && x.professor.length <= 80 && x.sala.length <= 40, x.nome);
    for (const [d, i, f] of x.aulas) assert.ok(d >= 1 && d <= 6 && /^\d\d:\d\d$/.test(i) && i < f, x.nome);
  }
});
