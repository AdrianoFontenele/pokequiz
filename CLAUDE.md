# PokéQuiz do Carvalhobot

App web público e instalável (PWA) de quiz de Pokémon, feito para o aniversário de Sofia (12) e Matias (9) e para jogar com amiguinhos. Abre por link ou QR Code, sem login e sem conta. Visual e comportamento seguem o protótipo `PokeQuiz_arquivos/referencia/index.html`, que manda em caso de dúvida.

## Stack
- Next.js (App Router) + TypeScript estrito, deploy na Vercel (projeto `pokequiz`, equipe `PokeQuiz`).
- Neon Postgres (projeto `PokeQuiz`, região `aws-sa-east-1`) via `@neondatabase/serverless`. Variável `DATABASE_URL`.
- PWA com service worker manual (`public/sw.js`), offline completo depois da primeira visita.
- Sem autenticação, sem analytics, sem cookies de terceiros.

## Produção
- URL oficial: https://pokequiz.head-sys.com (CNAME no Cloudflare, sem proxy, para a Vercel; TXT `_vercel` de verificação). Também respondem `pokequiz-poke-quiz1.vercel.app` e `pokequiz-pied.vercel.app`. Vercel: equipe `PokeQuiz`, projeto `pokequiz`, região gru1. SSO desativado de propósito: o app abre sem login.
- O DNS de `head-sys.com` é no Cloudflare e só o Adriano mexe nele.
- Deploy: push na `main` publica em produção (repositório GitHub `AdrianoFontenele/pokequiz`).
- QR Code: `public/qr-missao-treinador.png` (e `.svg`). Aponta para o domínio oficial. Para refazer: `npm run qr -- <url>` e rasterizar o SVG.

## Onde está o contexto
- Prompt e material originais: `PokeQuiz_arquivos/` (`PROMPT_Claude_Code.md`, `referencia/`, `icones/`, `perguntas.json`). Não editar; é a fonte da verdade.
- Plano de produto: ainda não criado. Ao criar, colocar o link aqui e ler só a seção "Pendências e próximos passos" ao começar.
- Arquitetura em uma linha: o estado do jogo (baralho e "prêmio já visto") fica só no aparelho (`localStorage`); o servidor guarda apenas perguntas e resultados agregados. Não há código de família nem sincronização entre aparelhos (decisão do Adriano em 11/12/2026): trocou de aparelho, recomeça nele. Repetir pergunta não tem problema; a distribuição é sempre aleatória.

## Temas
- Pokémon (padrão), Dragon Ball Z, Cavaleiros do Zodíaco e Yu Yu Hakusho. Lista e músicas em `src/lib/themes.ts`; o tema escolhido fica em `localStorage` (`pokequiz_theme_v1`). O seletor só aparece depois do prêmio visto.
- Perguntas dos temas novos: fonte em `scripts/temas/*.txt` (uma por linha), gerar com `node scripts/build-temas.mjs` (escreve `src/data/perguntas-<tema>.json`), depois `npm run db:setup`. IDs com prefixo (`DBZ-M01`); a coluna `questions.theme` separa os temas.
- O robô muda de roupa por tema (`src/components/Robot.tsx`). O prêmio do fim da partida também: Pokébola, Esfera do Dragão, Caixa da Armadura e Ovo do Puu (`prize` em `themes.ts`, classes `bt-*` no CSS). Em sala, robô e prêmio seguem o tema da sala. No fim da partida em sala: "Jogar de novo" (quem não quer sai), votação de tema de 10 s entre os 4, empate vota de novo só entre os empatados, novo empate sorteia (`rooms.candidates`, `vote_round`, fases `theme` e `picked`). Cada tema tem a sua música (`public/fundo.m4a`, `musica-dbz.m4a`, `musica-cdz.m4a`, `musica-yyh.m4a`). O 5º tema, "Todos os temas" (`todos`), mistura as perguntas dos 4 e toca as 4 músicas em ordem aleatória (terminou uma, sorteia outra, nunca a mesma em seguida; cada celular sorteia a sua, sem sincronia). Prêmio do "todos": um dos 4, estável pela semente (código da sala).

## Ambientes
- **Ambiente único, que é produção** (decisão do Adriano em 11/12/2026: projeto pequeno, um só banco Neon). Não há dev separado, então: conferir `DATABASE_URL` antes de qualquer comando de banco e nunca rodar comando destrutivo (`drop`, `truncate`, `delete` sem `where`).
- `npm run db:setup` aplica `db/schema.sql` e faz seed das 120 perguntas (idempotente, usa `on conflict`).
- Variáveis vêm da Vercel para `.env.local` pelo CLI, sem passar pelo chat.

## Privacidade (crianças)
- Nunca salvar nomes nem idades dos amiguinhos no banco. Ficam só no aparelho.
  - **Exceção, só no modo "Jogar em vários celulares"** (decisão do Adriano em 11/12/2026): o apelido (sem idade) e o personagem ficam numa sala temporária no servidor (`rooms`, `room_players`, `room_answers`). Quem cria a sala joga e a inicia; os outros entram pelo código ou por `/sala/CODIGO`. Não há tela principal. A sala é apagada quando o criador encerra, 30 min depois do fim do jogo ou 4 h depois de criada. Nunca guardar apelido fora dessas tabelas. O id secreto do jogador (`room_players.id`) nunca sai do servidor: o estado da sala mostra só o id público (`pub`). Sala de 4 a 15 perguntas, só por botões prontos. Sala vence em 4 h no máximo desde a criação (teto fixo, a revanche não estende); sala vencida some das consultas e um cron diário (`vercel.json` → `/api/cron/cleanup`) apaga as vencidas. Só entra gente no lobby; apelido expulso não volta; apelido é normalizado (NFKC, sem invisíveis) e precisa ter letra ou número; sala sem jogadores é apagada. O rate limit usa HMAC do IP (`RATE_SALT` opcional, senão deriva de `DATABASE_URL`). "Sair" remove o jogador do servidor (`/api/rooms/[code]/leave`).
- O banco guarda apenas: perguntas e resultados agregados (modo, nº de jogadores, acertos, total). A tabela `families` ficou órfã em produção e só sai com o OK do Adriano.
- IP só entra no rate limit como hash, nunca em claro e nunca em log.

## Regras próprias
- Fidelidade ao protótipo: paleta, textos em português, animações, sons e comportamento não mudam sem pedido.
- O prêmio de R$ 150 aparece **uma única vez** por aparelho. Nunca voltar o "prêmio já visto" (`pokequiz_prize_v2`) de `1` para `0`.
- Não usar imagens nem músicas oficiais de Pokémon.
- `#reiniciar` na URL limpa o estado local (só para testes) e pede confirmação antes de apagar.

## Ações que só o Adriano faz em painéis
- Autorizar conectores (Vercel, Neon) com a conta do projeto.
- Integração Neon na Vercel (injeta `DATABASE_URL`) e variáveis marcadas Sensitive.
- Desativar a Deployment Protection (SSO) da Vercel para o app abrir sem login.
- Mesclar PRs.
