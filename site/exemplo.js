// Turma inventada para conhecer o site sem criar conta. As datas acompanham o dia de hoje.
import { somar, segundaDe, diaDaSemana } from './logica.js';

export function turmaDeExemplo(hoje, agora = Math.floor(Date.now() / 1000)) {
  const canal = (id, nome, cor, resto = {}) => ({
    id, nome, cor, tipo: 'materia', professor: '', sala: '', link: '', aulas: [], arquivado: false, infos: [], ...resto
  });
  const canais = [
    canal(1, 'Geral', 0, {
      tipo: 'geral', infos: [
        { id: 1, titulo: 'Como funciona este mural', texto: 'Tudo que tem data vai para o calendário.\n' +
          'Cada matéria tem um canal, com um responsável que publica as provas e entregas.\n' +
          'Faltou alguma coisa? Fale com o representante.' },
        { id: 2, titulo: 'Secretaria', texto: 'Atendimento de segunda a sexta, das 13h às 21h, no bloco A.' }]
    }),
    canal(2, 'Banco de Dados', 1, {
      professor: 'Helena Prado', sala: 'Laboratório 2', aulas: [[1, '18:30', '20:10'], [3, '20:25', '22:05']],
      infos: [{ id: 3, titulo: 'Avaliação', texto: 'Duas provas de 30 pontos e um projeto de 40 pontos.' }]
    }),
    canal(3, 'Cálculo III', 2, {
      professor: 'Otávio Lins', sala: '204', aulas: [[2, '18:30', '20:10'], [4, '18:30', '20:10']],
      infos: [{ id: 4, titulo: 'Avaliação', texto: 'Três provas de 25 pontos e listas que somam 25.' }]
    }),
    canal(4, 'Física III', 5, {
      professor: 'Marta Quintão', sala: '204', aulas: [[1, '20:25', '22:05'], [5, '18:30', '20:10']]
    }),
    canal(5, 'Sistemas Operacionais', 4, {
      professor: 'Rui Salgado', sala: 'Laboratório 1', aulas: [[2, '20:25', '22:05'], [4, '20:25', '22:05']]
    })
  ];
  const posts = [];
  const util = d => diaDaSemana(d) === 0 ? somar(d, 1) : diaDaSemana(d) === 6 ? somar(d, 2) : d;
  const por = (c, tipo, titulo, dias, resto = {}) => posts.push({
    id: posts.length + 1, canal: c, tipo, titulo, texto: '', data: dias === null ? null : util(somar(hoje, dias)),
    hora: null, local: '', valor: '', link: '', fixado: false, autor: 'Lia Moura', meu: false,
    criado: agora - (posts.length + 1) * 19000, editado: null, ...resto
  });
  por(3, 'prova', 'P2: integrais duplas e triplas', 3, {
    hora: '18:30', local: 'Sala 204', valor: '25 pontos',
    texto: 'Cai do capítulo 15.1 ao 15.8. Pode levar uma folha de consulta escrita à mão.'
  });
  por(1, 'aviso', 'Mudança de sala nesta semana', null, {
    fixado: true, texto: 'O bloco B está em manutenção. As aulas da sala 204 passam para a 310 até sexta.'
  });
  por(2, 'trabalho', 'Projeto, parte 2: consultas SQL', 6, {
    hora: '23:59', valor: '15 pontos', autor: 'Davi Rocha', texto: 'Em grupos de até 4. Um integrante envia por todos.'
  });
  por(4, 'aviso', 'Lista 5 disponível', null, {
    autor: 'Nina Teles', texto: 'Não vale nota, mas a prova segue o mesmo estilo.'
  });
  por(1, 'evento', 'Semana da Computação', 10, { hora: '19:00', local: 'Auditório' });
  por(5, 'trabalho', 'Simulador de escalonamento', 12, { hora: '23:59', valor: '20 pontos' });
  por(4, 'prova', 'P2: magnetismo', 13, { hora: '20:25', local: 'Sala 204', valor: '30 pontos' });
  por(5, 'aviso', 'Monitoria às quartas', null, { texto: 'Das 17h às 18h20, no Laboratório 1.', autor: 'Davi Rocha' });
  por(2, 'prova', 'P1: modelagem e normalização', -20, { hora: '20:25', valor: '30 pontos' });
  por(3, 'prova', 'P1: séries', -24, { hora: '18:30', valor: '25 pontos' });
  por(4, 'prova', 'P1: eletrostática', -18, { hora: '20:25', valor: '30 pontos' });
  por(5, 'prova', 'P1: processos', -16, { hora: '20:25', valor: '30 pontos' });
  por(2, 'trabalho', 'Projeto, parte 1: diagrama', -9, { hora: '23:59', valor: '10 pontos' });
  por(3, 'trabalho', 'Lista 3', -3, { valor: '5 pontos' });
  por(3, 'trabalho', 'Lista 4', 27, { valor: '5 pontos' });
  por(2, 'prova', 'P2: SQL e transações', 45, { hora: '20:25', valor: '30 pontos' });
  por(5, 'prova', 'P2: memória e arquivos', 47, { hora: '20:25', valor: '30 pontos' });
  por(3, 'prova', 'P3: cálculo vetorial', 48, { hora: '18:30', valor: '25 pontos' });
  por(4, 'prova', 'P3: ondas', 50, { hora: '20:25', valor: '40 pontos' });
  por(2, 'trabalho', 'Projeto, entrega final', 53, { hora: '23:59', valor: '15 pontos' });
  por(1, 'evento', 'Exames finais', 62, {});
  const comeco = segundaDe(somar(hoje, -42));
  return {
    turma: {
      id: 0, codigo: 'exemplo', agenda: '', nome: 'Computação, 4º período', curso: 'Turma de exemplo',
      semestre: 'Semestre atual', inicio: comeco, fim: somar(comeco, 18 * 7 - 2), aberta: true, versao: 1
    },
    eu: null, canais, posts, feitos: [], pessoas: []
  };
}
