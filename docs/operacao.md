# Operação

Como publicar e cuidar do Mural da Turma no servidor.

## Publicar

```sh
bash vps/publicar.sh
```

Roda os testes, envia o que está no último commit e reinicia o serviço. O banco não é tocado.

## Senha esquecida

O site não manda e-mail. Quem cuida do servidor gera um link, que vale uma vez, por 48 horas:

```sh
sudo -u mural python3 /usr/local/lib/mural/mural.py link EMAIL
```

Confirme antes que o pedido veio mesmo do dono da conta.

## Turma pronta para alguém assumir

Cria uma turma sem dono a partir de um JSON, com os mesmos campos do site, e mostra o link da turma e o de posse:

```sh
sudo -u mural python3 /usr/local/lib/mural/mural.py turma ARQUIVO
```

Quem abrir o link de posse e entrar com uma conta vira o dono. Ele vale uma vez, por 30 dias: mande só para essa pessoa.

## Cópia de segurança

O `mural-copia.timer` guarda uma cópia por dia em `/var/lib/mural/copias`, às 4h40, e mantém as 14 últimas. Elas ficam no mesmo servidor: se ele for perdido, vão junto.

Para voltar uma cópia, confira, pare o serviço e troque o arquivo:

```sh
sudo -u mural python3 /usr/local/lib/mural/mural.py conferir /var/lib/mural/copias/ARQUIVO
sudo systemctl stop mural
sudo rm -f /var/lib/mural/mural.db-wal /var/lib/mural/mural.db-shm
sudo install -o mural -g mural -m 600 /var/lib/mural/copias/ARQUIVO /var/lib/mural/mural.db
sudo systemctl start mural
```

## Matérias prontas

`site/dados/modelos.json` vem do projeto [grade-uemg](https://github.com/gabrielhpoliveira/grade-uemg). Quando sair o horário de um semestre novo lá:

```sh
python ferramentas/gerar_modelos.py ../grade-uemg/site/dados
```
