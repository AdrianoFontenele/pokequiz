# PokéQuiz do Carvalhobot: versão instalável (Vercel + Neon)

## Missão

Construir, **de uma só vez e sem pedir confirmação por etapas**, um app web público e instalável (PWA) que seja **idêntico** ao protótipo que já existe em `./referencia/index.html`, hospedado na **Vercel**, com banco de dados no **Neon (Postgres)**. Qualquer pessoa com o link ou o QR Code abre **sem login e sem conta**.

Se faltar alguma credencial (Vercel, Neon), deixe tudo pronto, rode tudo o que for possível localmente e, no fim, liste exatamente o que falta e o comando para concluir. Não pare no meio para perguntar.

## O que você recebeu nesta pasta

| Caminho | Para que serve |
|---|---|
| `referencia/index.html` | **Implementação de referência completa e funcionando** (HTML, CSS e JS em um arquivo). É a fonte da verdade de visual, textos, comportamento e animações. |
| `referencia/fundo.mp3` | Áudio de fundo em loop (gravado pelo Adriano). Copiar para `public/fundo.mp3`. |
| `referencia/telas/*.png` | Capturas de tela do protótipo, para comparar o resultado final. Nelas as fontes aparecem trocadas por uma fonte padrão, porque a captura foi feita sem internet. O correto é Lilita One (títulos) e Nunito (texto), como está no CSS. |
| `icones/*.png` | Ícones do app (192, 512, maskable 512 e apple-touch-icon 180). Copiar para `public/icons/`. |
| `perguntas.json` | **120 perguntas** (60 pool `S` e 60 pool `M`). Usar como seed do banco. |

### Sobre as "imagens"

O protótipo **não usa arquivos de imagem**. Tudo o que é visual está dentro de `referencia/index.html`:

- O **Professor Carvalhobot** (robô) é um **SVG inline** na variável `ROBOT`. Reaproveite o SVG como componente, sem redesenhar.
- A **Pokébola** é feita com **CSS** (classes `.ball`, `.h`, `.band`, `.btn`).
- As **estrelinhas** são emojis animados por CSS.
- Os ícones do app já estão prontos em `icones/`.

Não baixe nem use imagens ou músicas oficiais de Pokémon. O robô é um personagem original. O Pokémon aparece só como tema e nos textos das perguntas.

## Stack (decidida, não discutir)

- **Next.js (App Router) + TypeScript**, deploy na **Vercel**.
- **Neon Postgres** com `@neondatabase/serverless`. Variável de ambiente `DATABASE_URL`.
- **PWA instalável**: `manifest.webmanifest`, service worker (pode usar `serwist` ou um SW manual simples), ícones, `display: standalone`, `theme_color #14275e`, `background_color #14275e`, `lang pt-BR`, nome "PokéQuiz do Carvalhobot", nome curto "PokéQuiz".
- Sem autenticação. Sem analytics. Sem cookies de terceiros.
- Fontes: Google Fonts "Lilita One" e "Nunito" (use `next/font` para servir localmente).

## Regra de ouro: fidelidade

Porte o protótipo para componentes React **mantendo exatamente**: paleta, tipografia, espaçamentos, textos em português (todos), animações (estrelinhas, boca do robô mexendo, Pokébola tremendo e abrindo, foil do cartão de prêmio, ranking animado), sons e comportamento. Em caso de dúvida, o `referencia/index.html` manda. Depois compare cada tela com `referencia/telas/*.png`.

## Comportamento (resumo; o detalhe está no código de referência)

**Jogadores e perguntas**
- Modo `duo`: Sofia (12 anos, pool `S`, mais difícil) e Matias (9 anos, pool `M`, mais fácil).
- Modo `friends`: de 2 a 6 jogadores com nome e idade, no mesmo celular. Idade ≥ 10 usa o pool `S`. Idade menor usa o pool `M`. Esse modo só fica disponível **depois** que o prêmio da primeira vez foi revelado.
- Cada jogador responde **4 perguntas** por partida, alternando a vez entre eles.
- Sorteio por **baralho embaralhado por pool**, sem repetir até esgotar as 60 de cada pool. Depois reembaralha. A ordem das alternativas também é embaralhada.

**Pontuação**
- Tempo por pergunta: 20 s. Pontos = `round((500 + segundosRestantes * 25) * (segundaTentativa ? 0.5 : 1))`.
- Primeiro erro ou tempo esgotado: mostra dica e permite uma segunda tentativa (vale metade). Segundo erro: mostra a resposta certa e 0 ponto.
- Barra de progresso de acertos no topo ("X de N acertos").
- Depois de cada pergunta (acerto ou erro final): **ranking animado** com mensagem de ultrapassagem ("X ultrapassou Y!", "X está na frente!"). Troféu para 1º, medalhas para 2º e 3º, empates dividem a posição.
- Final: classificação ordenada, vencedor (ou empate) no topo, Pokébola abre.

**Robô, voz e som**
- Telas de vez ("Sua vez, Sofia!", "Agora é a vez do Matias!") e a tela "Como funciona" (só na primeira partida de cada modo na sessão).
- Voz via Web Speech API em pt-BR. Escolher a melhor voz disponível (preferir "natural/neural/premium/google"). Botão "Voz: natural / robô" e botão 🔊/🔇 de silenciar tudo.
- Áudio de fundo `fundo.mp3` em loop pela Web Audio API, com **ducking** (abaixa quando o robô fala e volta depois). Fallback: musiquinha 8 bits gerada em código, como no protótipo. Efeitos sonoros de acerto, erro e fanfarra da Pokébola.
- Respeitar `prefers-reduced-motion`.

**Presente (R$ 150) só uma vez**
- Primeira vez da família: Pokébola abre e mostra o cartão de prêmio ("R$ 150 para cada um", "O prêmio já está na conta da mamãe…", "Feliz aniversário!", "Agora aproveite o jogo e jogue com seus amiguinhos!").
- Depois disso, **nunca mais** mostra o prêmio. Mostra a mensagem de parabéns do jogo. A tela inicial vira "Oi de novo, treinadores!" e aparecem os botões "Jogar com Sofia e Matias" e "Jogar com amigos".
- No final aparecem sempre os botões "Jogar com amiguinhos" e "Jogar de novo…".

## Banco de dados (Neon)

Crie as migrações em SQL (`db/schema.sql`) e um script `npm run db:setup` que aplica o schema e faz o seed.

```sql
create table if not exists questions (
  id text primary key,                -- ex.: S01, M17
  pool text not null check (pool in ('S','M')),
  question text not null,
  options jsonb not null,             -- array com 4 textos
  answer_index int not null check (answer_index between 0 and 3),
  hint text not null,
  explanation text not null,
  active boolean not null default true
);

create table if not exists families (
  code text primary key,              -- 6 caracteres, sem 0/O/1/I
  prize_seen boolean not null default false,
  decks jsonb not null default '{"S":[],"M":[]}',   -- ids ainda não usados em cada pool
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists games (
  id bigserial primary key,
  family_code text references families(code) on delete cascade,
  mode text not null,                 -- 'duo' | 'friends'
  players_count int not null,
  hits int not null,
  total int not null,
  created_at timestamptz not null default now()
);
```

**Privacidade (crianças):** **não** salve nomes nem idades dos amiguinhos no banco. Eles ficam só no aparelho. O banco guarda apenas perguntas, o código da família, o estado do baralho, o aviso de "prêmio já visto" e resultados agregados.

**API (rotas do Next, runtime Node):**
- `GET /api/questions` devolve as perguntas ativas (cache curto).
- `POST /api/family` cria uma família e devolve `{ code }`.
- `GET /api/family/[code]` devolve `{ prizeSeen, decks }`.
- `PUT /api/family/[code]` atualiza `prizeSeen` e `decks` (validar com zod, tamanho máximo, só ids existentes).
- `POST /api/games` registra o resultado agregado.
- Rate limit simples por IP nas rotas de escrita. Sem dados pessoais em log.

**"Código da família" (para trocar de aparelho sem login):** na primeira abertura, gerar um código de 6 caracteres e guardá-lo no aparelho. Mostrar o código em um cantinho discreto, em "Configurações" (engrenagem pequena na tela inicial), com a opção "Entrar com um código" para vincular outro celular. É isso que faz o sorteio sem repetição e o "presente só uma vez" valerem em qualquer aparelho.

## Offline e instalação

- O app inteiro (HTML/JS/CSS, fontes, `fundo.mp3`, ícones e as 120 perguntas) deve ser pré-cacheado pelo service worker. O jogo funciona **offline**.
- Estado local (`localStorage`) é a fonte primária. Sincronizar com o Neon em segundo plano quando houver internet, com "última escrita vence" e união dos ids já usados nos baralhos.
- Botão discreto "Instalar app" quando `beforeinstallprompt` existir. No iPhone, mostrar uma dica curta "Compartilhar → Adicionar à Tela de Início".
- Tela cheia no celular, `viewport-fit=cover` com `env(safe-area-inset-*)`.

## Implantação

1. Criar o projeto Neon (ou usar o existente) e guardar `DATABASE_URL` como variável de ambiente local (`.env.local`, no `.gitignore`) e na Vercel (Production e Preview). **Nunca** commitar segredos.
2. `npm run db:setup` (schema + seed das 120 perguntas).
3. Deploy na Vercel (CLI ou MCP, o que estiver disponível).
4. **Deixar o deploy público:** desativar "Vercel Authentication / Deployment Protection" em Production, para abrir sem login por qualquer pessoa.
5. Gerar o **QR Code** (PNG) apontando para a URL de produção, no mesmo estilo do cartão "Missão: Treinador" (moldura amarela e azul, Pokébola no centro, módulos arredondados em azul-marinho `#14275e`, correção de erro H). Salvar em `public/qr-missao-treinador.png`.

## Critérios de aceite (rode e confirme antes de dizer que terminou)

- [ ] `npm run build` e `npm run lint` sem erros. TypeScript estrito.
- [ ] Um jogo completo no modo `duo` funciona de ponta a ponta (8 perguntas, ranking, Pokébola, prêmio da primeira vez).
- [ ] Na segunda partida, e depois de recarregar a página, o prêmio **não** aparece mais.
- [ ] Modo `friends` com 4 jogadores (idades mistas) completa as partidas, com ranking e vencedor/empate corretos.
- [ ] Em 15 partidas `duo` seguidas, nenhuma pergunta se repete dentro de cada pool.
- [ ] Segundo aparelho (ou aba anônima) com o mesmo código de família herda `prizeSeen` e o baralho.
- [ ] Lighthouse PWA: instalável. Funciona em modo avião depois da primeira visita.
- [ ] Layout correto em 360×640 e 390×844, sem rolagem horizontal. Foco visível nos botões.
- [ ] URL de produção abre em aba anônima, sem pedir login.
- [ ] Capturas de tela finais lado a lado com `referencia/telas/` mostrando que o visual está idêntico.

## Entrega final

Responda em português com: URL de produção, caminho do QR Code, como rodar localmente, variáveis de ambiente usadas e qualquer pendência (se houver).
