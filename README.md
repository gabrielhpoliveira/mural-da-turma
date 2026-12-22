# Mural da Turma

Central de avisos do semestre. Quem organiza a turma publica provas, entregas, eventos e comunicados, e o resto acompanha por um link, sem precisar de conta.

**Acesse: [mural.gabrielhpo.duckdns.org](https://mural.gabrielhpo.duckdns.org)** ou veja a [turma de exemplo](https://mural.gabrielhpo.duckdns.org/#/t/exemplo/inicio).

![Início da turma com a próxima prova, as semanas do semestre, as próximas datas e os avisos](docs/mural.png)

## O que dá para fazer

- **Início:** a próxima prova, as semanas do semestre com o que cai em cada uma, as próximas datas e os avisos.
- **Calendário:** o mês da turma, que também pode ser assinado no Google Agenda e no iPhone.
- **Horário:** as aulas da semana, com professor e sala, e aviso quando duas batem.
- **Canais:** um geral, um por matéria e outros que a turma quiser, cada um com datas, avisos e informações.
- **Cargos:** o dono e os administradores cuidam da turma inteira. Outras pessoas podem publicar só nos canais escolhidos.
- **Grupo do WhatsApp:** copiar uma publicação ou o resumo da semana, já formatados.
- **Matérias prontas:** Engenharia de Computação da UEMG Divinópolis, com professor, sala e horário quando publicados.
- **Várias turmas:** qualquer pessoa com conta cria a sua.

## Quem pode o quê

| | Vê a turma | Publica | Cria canais e dá cargos | Escolhe administradores |
|---|---|---|---|---|
| Convidado, só com o link | Sim* | | | |
| Membro, com conta | Sim | | | |
| Responsável por um canal | Sim | No canal dele | | |
| Administrador | Sim | Em todos | Sim | |
| Dono | Sim | Em todos | Sim | Sim |

\* A turma pode exigir conta de quem abre o link.

## Como foi feito

- **Site:** HTML, CSS e JavaScript puro, sem framework e sem build. Funciona no celular e guarda uma cópia para abrir sem internet.
- **Servidor:** Python e SQLite, só com a biblioteca padrão, em `servidor/mural.py`. Toda permissão é conferida nele.
- **Testes:** `node:test` e `unittest`, cobrindo cada ação por cargo, datas, calendário e textos perigosos.
- **Hospedagem:** VPS própria com Caddy e HTTPS automático.

| Pasta | Conteúdo |
|---|---|
| `site/` | O site, pronto para publicar |
| `servidor/` | Contas, turmas e publicações |
| `ferramentas/` | Servidor local, testes e geração de dados |
| `vps/` | O que roda no servidor e a publicação |
| `docs/` | [Operação](docs/operacao.md) |

## Rodar no computador

```sh
python ferramentas/servir.py
```

Abra http://localhost:5180. Para rodar os testes: `python ferramentas/conferir.py`. Precisa de Python 3.10 e Node 20, ou mais novos.

---

Projeto independente, sem vínculo oficial com a UEMG.
