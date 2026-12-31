# EVMag · Fiabilidade da rede de carregamento

Recolhe de 30 em 30 minutos o estado de todas as tomadas públicas de carregamento em Portugal (Ponto de Acesso Nacional, publicado pela MOBI.E no portal Mobi.Data) e publica ficheiros JSON para a ferramenta do [EVMag](https://evmag.pt).

## Como funciona

- `recolher.mjs` lê `https://data.mobie.pt/data/nap.json`, atualiza o histórico de cada tomada e escreve os ficheiros públicos.
- `.github/workflows/recolha.yml` corre o recolhedor de 30 em 30 minutos, guarda o histórico no ramo `dados` (sempre um só commit, para o repositório não crescer) e publica os ficheiros no GitHub Pages.
- `ferramenta.html` é o bloco a colar numa página do WordPress (bloco HTML personalizado).
- `precos.mjs` (passo seguinte da mesma recolha) junta os preços de cada tomada, lidos no ficheiro DATEX II de estado da MOBI.E (`pgm.mobie.pt/integration/nap/evActualStatus`, no máximo uma vez por hora), à rede do `nap.json` e publica `precos.json` para o mapa de preços e o planeador de viagem. Se falhar, publica o último `precos.json` guardado e não trava a recolha.

## Ficheiros publicados

- `resumo.json`: totais nacionais, Tipo 2 e CCS2, operadores, lista de concelhos, postos parados há mais tempo, qualidade dos dados.
- `concelho/<slug>.json`: cada posto do concelho, com o estado de cada tomada, desde quando está nesse estado e a fiabilidade nos últimos 30 dias.
- `serie.json`: totais nacionais de cada leitura dos últimos 90 dias.
- `precos.json`: postos com coordenadas, operador, concelho e, por tomada, ficha, potência, tarifa (€/kWh, €/min, €/sessão) e estado. As tarifas vêm num dicionário (`tar`), e o significado dos campos está no próprio ficheiro (`campos`).

## Definições

- Avariada: fora de serviço (`outOfOrder`) ou inoperacional (`inoperative`).
- Totais (país, concelho, operador, tipo de tomada): avariadas sobre o total de tomadas, como no painel oficial. Cada linha da fonte é uma tomada (chave: posto + código + tipo de ficha). O painel conta códigos distintos e fica cerca de 100 tomadas abaixo, porque há códigos genéricos repetidos entre operadores.
- Fiabilidade de um posto a 30 dias: parte das verificações em que as tomadas estavam avariadas, sem contar as verificações com estado desconhecido (`unknown`).
- Posto parado: todas as tomadas avariadas.

## Armazenamento

- Ramo `dados` (sempre um só commit): `estado.json` (estado atual de cada tomada e posto), `serie.json` (totais nacionais de cada leitura), `dias/AAAA-MM-DD.json` (contadores do dia, últimos 40 dias), `dias/ids-AAAA-MM.json` (dicionário mensal de códigos de tomadas e postos), `originais/AAAA-MM-DD.json.gz` (cópia comprimida do ficheiro original, uma por dia, até o mês ser arquivado), `precos-tarifas.json` (últimas tarifas lidas) e `precos.json` (último ficheiro de preços publicado).
- Contadores diários por tomada: `[leituras, avariada, sem informação, episódios]`. Por posto: `[leituras, com avaria, todo avariado, sem informação, episódios, minutos com avaria parcial, minutos parado]`.
- `.github/workflows/arquivo.yml`: depois de cada recolha, fecha os meses anteriores num `evmag-fiabilidade-AAAA-MM.tar.gz` anexado à Release `arquivo-AAAA-MM` e retira os originais desse mês do ramo `dados`. As Releases não contam para o tamanho do repositório.

## Fecho mensal

- No primeiro dia de cada mês, o mês anterior é agregado em `meses/AAAA-MM.json` no ramo `dados` (operadores, concelhos, Tipo 2, CCS2, postos parados mais tempo) e nunca mais é recalculado. Não é publicado; serve para artigos pontuais.

## Uso por operador

- `uso/AAAA-MM.json` no ramo `dados`, desde 31/12/2026: por operador e tipo de ficha, somas de tomadas, tomadas a carregar, sem informação e avariadas, separadas por hora de Lisboa. A parte de tomadas a carregar é a soma de "a carregar" a dividir pela soma de "tomadas" menos "sem informação". Para a média do dia, calcular primeiro cada hora e só depois a média das 24, porque o portal faz pausas de madrugada.
- Não é um número de carregamentos nem de energia: mede a ocupação no momento de cada leitura. Cobre também os operadores não ligados à plataforma da MOBI.E. Não é publicado no GitHub Pages.

## Manutenção

- Correr à mão: separador Actions, "Recolha Mobi.Data", "Run workflow".
- O GitHub desliga tarefas agendadas em repositórios sem atividade durante 60 dias. Os envios do recolhedor para o ramo `dados` contam como atividade; se alguma vez aparecer o aviso, basta reativar no separador Actions.
