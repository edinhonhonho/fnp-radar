# Radar

Painel da equipe de mobilidade da FNP com três seções:

- **Oportunidades:** editais e prêmios com inscrição, num radar de prazos e numa triagem para a equipe decidir.
- **Sinais:** passos de financiadores que podem virar dinheiro para mobilidade, mas ainda sem inscrição aberta.
- **Atualidade:** notícias de mobilidade urbana e segurança viária na imprensa, nos sites de governo e no Congresso, separadas em federal, estadual e municipal, com estado e cidade.

Todo dia de manhã, um robô lê as páginas de financiadores, agregadores, feeds e buscas abertas. Ele usa um modelo de linguagem para separar o que é edital, prêmio ou sinal, dá uma nota de 0 a 5 conforme a régua da equipe, remove duplicados e guarda tudo num banco. Na mesma rodada, ele busca as notícias do dia, junta a mesma notícia publicada em vários veículos e classifica cada uma por esfera, estado, município e tema.

Custo: zero, usando apenas planos gratuitos (veja "Limites dos planos gratuitos" no fim).

```
GitHub Actions (todo dia, 7h17)        Supabase (banco + login)        Vercel (painel)
  pipeline/ em Python  ───────────────►  oportunidades, fontes,  ◄─────  painel/ em React
  coleta → filtro → Gemini → dedup        buscas, histórico...           radar de prazos, triagem,
  └─ e-mail com o resumo (opcional)                                       sinais, fontes, arquivo
```

## O que tem aqui

| Pasta | O que é |
|---|---|
| `supabase/schema.sql` | Tabelas, histórico automático de mudanças e regras de acesso (só quem está na equipe vê e edita) |
| `supabase/seed.sql` | Primeiro admin, régua de avaliação, 13 páginas monitoradas e 16 buscas diárias |
| `pipeline/` | O robô em Python, com testes |
| `.github/workflows/radar-diario.yml` | Agenda a execução diária no GitHub |
| `painel/` | O painel web (Vite + React), que abre em modo demonstração sem banco configurado |

## Instalação (uns 30 minutos, uma vez só)

### 1. Banco no Supabase

1. Em [supabase.com](https://supabase.com), crie um projeto novo no plano Free (o plano grátis permite 2 projetos ativos).
2. Abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e rode.
3. Rode também `supabase/seed.sql`, depois `supabase/login-google.sql`, `supabase/somente-admin-edita.sql` e por fim `supabase/atualidade.sql`, cada um numa query nova. Quem já tinha o banco montado só precisa rodar `supabase/atualidade.sql`.
4. Login só com Google e só para contas @fnp.org.br:
   - no Google Cloud, crie um cliente OAuth do tipo **Aplicativo da Web** com o URI de redirecionamento `https://<seu-projeto>.supabase.co/auth/v1/callback`;
   - no Supabase, em **Authentication → Sign In / Providers**, ligue **Google** com o Client ID e o Client Secret, e desligue **Email**;
   - em **Authentication → URL Configuration**, ponha o endereço do painel em **Site URL**;
   - em **Authentication → Hooks**, ative **Before User Created** com a função `hook_somente_dominio`, que recusa contas de fora do domínio.
5. Em **Project Settings → API**, anote:
   - a **Project URL**;
   - a chave **anon / publishable**, que vai para o painel;
   - a chave **service_role / secret**, que vai só para o GitHub e nunca para o painel.

### 2. Chave do Gemini (grátis)

Em [aistudio.google.com](https://aistudio.google.com), clique em **Get API key** e crie uma chave. Não precisa de cartão.

> No plano gratuito, o Google pode usar as entradas para melhorar os produtos dele. Aqui só passam páginas públicas de editais e a régua da equipe, então isso não deve ser problema. Mesmo assim, não coloque nada confidencial na régua.

### 3. Robô no GitHub

1. Crie um repositório **privado** e envie esta pasta inteira para ele.
2. Em **Settings → Secrets and variables → Actions → Secrets**, crie:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - para o e-mail diário: `SMTP_USUARIO` (o Gmail que envia) e `SMTP_SENHA` (uma [senha de app](https://myaccount.google.com/apppasswords) desse Gmail). Sem eles, o e-mail fica desligado.
3. Na aba **Variables**, crie:
   - `PAINEL_URL`: o endereço do painel, que entra como link no e-mail
   - opcional, só para quem não usa Gmail (Brevo, servidor da FNP etc.): `SMTP_HOST`, `SMTP_PORTA` (465 ou 587) e `SMTP_REMETENTE` (o endereço que aparece como remetente)
   - opcional, `RESUMO_PARA`: só para testes. Se preenchida, o e-mail vai apenas para esses endereços (separados por vírgula) em vez da equipe

**E-mail diário.** Depois de cada rodada, se houver novidade, sai um e-mail com as oportunidades novas acima da nota mínima, as notícias com nota 5 e um resumo curto das outras notícias, escrito pela IA. Os endereços aparecem no campo Para, para todos verem quem recebe. Cada pessoa desliga o recebimento clicando na própria foto no painel. Para isso funcionar, rode também `supabase/equipe.sql`.
4. Em **Actions → Radar mobilidade diário → Run workflow**, marque **Teste sem gravar no banco** e rode. Confira o resumo da execução. Depois rode sem marcar a opção. A partir daí ele roda sozinho todo dia às 7h17 (horário de Brasília).

A primeira execução cria a "linha de base" de cada página. A partir da segunda, ela compara os links com os do dia anterior, e só o que for novo segue para avaliação.

### 4. Painel

**Vercel:** em **Add New → Project**, importe o repositório e em **Root Directory** escolha `painel`. Em **Environment Variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (a chave anon) e clique em Deploy.

> O painel é um site estático. Se um dia precisar sair da Vercel, ele roda igual no Cloudflare Pages com as mesmas configurações: Root directory `painel`, Build command `npm run build`, Output `dist` e as duas variáveis.

### 5. Equipe

Quem tem conta Google @fnp.org.br entra sozinho na equipe no primeiro acesso, e a primeira pessoa vira admin. A lista fica no menu da conta, que abre ao passar o mouse na foto, no canto superior direito. Ali um admin bloqueia ou libera pessoas e dá o papel de admin.

## Uso no dia a dia

- **Início:** capa no estilo de portal de notícias, com a manchete do dia, notícias em destaque, editais e prêmios com prazo mais perto, últimas notícias e sinais. Quando a página de origem tem foto de capa, ela aparece no cartão (rode `supabase/imagens.sql` uma vez para o robô guardar as fotos). Mais abaixo ficam o radar de prazos e a situação da equipe.
- **Prazos no radar (dentro do Início):** o centro é hoje e a distância até o centro é o tempo até o prazo. Cada traço é um edital ou prêmio, o comprimento é a nota, e cada financiador fica sempre na mesma direção. O círculo rosado marca os próximos 14 dias. Embaixo, a conta do que ficou fora do radar e por quê.
- **Oportunidades, Triagem:** a lista de editais e prêmios que o robô achou, separada por faixa de prazo. `↑`/`↓` (ou `j`/`k`) navegam, `Enter` abre o site e `/` busca. Admins também mudam a situação pelo teclado: `a` avaliando, `v` vamos submeter, `s` submetido, `d` descartado, `n` novo.
- **Sinais:** um sinal é um passo de quem financia (programa ou fundo novo, rodada prevista, cidade nova, parceria) que ainda não tem inscrição. A pergunta que separa sinal de notícia: alguém vai pôr dinheiro em mobilidade? Admins marcam Acompanhar ou Sem interesse.
- **Atualidade:** notícias por dia, com filtro por esfera (federal, estadual, municipal, outros países), fonte (imprensa, governo, leis e normas), estado no mapa, cidade, tema e período. "Em N veículos" mostra quando a mesma notícia saiu em vários lugares. Admins marcam destaques, por exemplo para montar um clipping.
  - De onde vêm: sites monitorados (feeds e páginas de notícias, como a Agência Senado), buscas no Google Notícias (inclusive `site:gov.br` para sites de governo) e projetos de lei apresentados na Câmara dos Deputados na última semana, pelos dados abertos da Câmara. Tudo fica em Configurações > Atualidade, junto com os critérios que a IA usa para selecionar e classificar.
- **Configurações** (botão ao lado da foto): páginas monitoradas, buscas diárias, régua de avaliação (o texto que a IA usa para dar nota), execuções do robô e o calendário de quando cada financiador abriu oportunidades.
- `Ctrl K` (ou `Cmd K`) procura qualquer oportunidade ou leva a qualquer tela. `g` seguido de `i` (início), `o` (oportunidades), `s` (sinais), `a` (atualidade) ou `c` (configurações) troca de tela.

**Quem pode mudar o quê:** todo mundo da equipe vê tudo. Só admins mudam situação, responsável, anotações, destaques, fontes, buscas e a régua. O banco garante isso, não só o painel.

**Dica para ampliar a busca de graça:** crie um [Alerta do Google](https://www.google.com/alerts) (por exemplo `"chamada pública" mobilidade`), escolha a entrega por **Feed RSS** e cole o link em Fontes como **Feed RSS**.

## Como o robô decide

1. **Coleta.** Páginas e agregadores: pega os links novos desde ontem. Feeds: pega os itens novos. Buscas: Google via Gemini (com as páginas que o Google usou como fonte) e Google Notícias.
2. **Filtro barato.** Palavras de tema (mobilidade, ônibus, road safety…) e de oportunidade (edital, grant, prêmio, anuncia…) descartam menus e rodapés antes de gastar a cota do modelo.
3. **Triagem.** O Gemini lê a página e devolve tipo, resumo, quem pode concorrer, abrangência, valor, prazo, temas e nota, com a justificativa.
4. **Duplicados.** Junta pelo endereço normalizado (sem `www`, `utm_` etc.) ou por título muito parecido do mesmo financiador. O contador "visto N×" mostra quantas vezes a mesma oportunidade apareceu.
5. **Histórico.** Nada é apagado. Links já avaliados não são reavaliados, editais vencidos há 30 dias e ainda marcados como novos vão para o arquivo, e cada mudança da equipe fica registrada.

O robô respeita o `robots.txt` dos sites e espera 2 segundos entre acessos ao mesmo site. Sites que bloqueiam robôs (como o Prosas) aparecem como "bloqueada" em Fontes. Nesse caso, use um Alerta do Google.

## Limites dos planos gratuitos

| Serviço | Limite | Uso esperado |
|---|---|---|
| GitHub Actions (repo privado) | 2.000 min/mês | ~10–15 min/dia ≈ 450 min/mês |
| Gemini 3.1 Flash-Lite | Triagem grátis, com cota diária por projeto. A busca com Google pelo Gemini só existe na chave paga; na gratuita, as buscas desse motor rodam pelo Google Notícias | 30–50 chamadas de triagem/dia |
| Supabase Free | 500 MB, 2 projetos; pausa após 7 dias sem uso | A execução diária mantém o projeto ativo |
| Vercel Hobby | Folgado para um painel interno | — |

Se a cota do Gemini acabar num dia, o que faltou é avaliado no dia seguinte. Para trocar de modelo, crie no GitHub as variáveis `MODELO_TRIAGEM` e `MODELO_BUSCA`. Para usar o Groq na triagem, crie `LLM_BASE_URL=https://api.groq.com/openai/v1`, o segredo `LLM_API_KEY` e `MODELO_TRIAGEM`.

## Desenvolvimento

```bash
# robô
cd pipeline && pip install -r requirements.txt && python -m pytest -q
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... GEMINI_API_KEY=... python -m radar --seco

# painel (sem .env.local abre em modo demonstração)
cd painel && npm install && npm run dev
```

### Horário da rodada

O agendamento do GitHub Actions não garante horário e pode atrasar horas. Por isso o disparo principal vem do Supabase,
às 7h17 de Brasília (`supabase/agendamento.sql`, com um token do GitHub guardado no Vault). O GitHub ainda tenta às 7h17,
8h17, 9h17 e 11h17 como reserva; cada tentativa confere se a rodada do dia já aconteceu e, se sim, não faz nada.



## Duas gerências

O radar atende a Gerência de Mobilidade Urbana e a Gerência de Meio Ambiente. No cabeçalho há um botão para trocar entre elas; a escolha fica guardada no navegador.

- Cada gerência tem as próprias oportunidades, notícias, sites, buscas diárias e régua. Tudo o que já existia é da gerência de mobilidade.
- O robô roda uma vez para cada gerência (`python -m radar` roda as duas; `--gerencia meio_ambiente` roda só uma).
- Cada pessoa da equipe é vinculada a uma ou às duas gerências em Conta e equipe (só admins mudam). O e-mail diário de cada gerência vai só para quem está nela; quem está nas duas recebe os dois.
- Para ativar: rode `supabase/imagens.sql` e depois `supabase/gerencias.sql` no SQL Editor. Sem o segundo, o robô segue só com mobilidade, como antes.
- O mesmo endereço (site, notícia, oportunidade) pode existir nas duas gerências, cada uma com a sua cópia.


## Cidades de interesse

Rode `supabase/cidades.sql` no Supabase. Depois, cada pessoa escolhe suas cidades no menu da foto. Sempre que o robô
achar uma notícia nova que cite uma delas (em qualquer gerência, mesmo com nota baixa), a pessoa recebe um e-mail só com
essas notícias. "Fortaleza, CE" vale como cidade com UF; só "Fortaleza" vale para qualquer estado.

## Aplicativo no celular e notificações

O painel é um PWA: no Android o Chrome oferece "Instalar o Radar" no menu da foto (ou em "Adicionar à tela inicial"); no iPhone, Compartilhar e "Adicionar à Tela de Início". Instalado, abre em tela cheia, com as abas na barra de baixo, e mostra a última tela vista mesmo sem rede.

Notificações (push), uma vez só:

1. Rode `supabase/push.sql` no SQL Editor do Supabase.
2. Em GitHub > Actions, rode o workflow "Preparar notificações no celular". Ele cria o par de chaves do envio e guarda na tabela `push_chaves` (a privada só o robô enxerga).
3. Cada pessoa liga "Notificações no celular" no menu da foto, no aparelho em que quer receber. No iPhone isso só funciona com o Radar instalado (iOS 16.4 ou mais novo).

Depois de cada rodada (7h17 e meio-dia) o robô avisa, só quem está na gerência: notícias das cidades da pessoa, notícias nota 5 e editais ou prêmios novos. Aparelho que desinstala ou cancela é removido sozinho.
