<a href="https://github.com/texugo7badger"><img src="banner.svg" width="1280" alt="7badger — engenheiro de software e construtor de automações"></a>

**Engenheiro de software e construtor de automações — agentes, integrações, sistemas sob medida.**

## O que eu construo

- **Workspaces multiagente** que planejam, despacham, executam e verificam projetos de verdade, do início ao fim.
- **Produtos próprios**, com auth própria, camada de dados própria e design de interação próprio.
- **Sistemas sob medida e automações** para operações reais — feitos para continuar rodando depois da entrega.

## Projetos

**5 projetos — 2 com código público.** Cada projeto abaixo tem um SVG animado próprio — o trabalho em si, não um mockup. Link de repositório só onde o repo é público; os projetos privados ganham link público em **15/dez** — até lá, nenhum link falso.

### OLYMPUS — público · AGPL-3.0 · TypeScript · Electron + Next.js

> Workspace multiagente com 10 deuses: planeja, despacha e verifica projetos de verdade.

**Repo:** [github.com/texugo7badger/OLYMPUS](https://github.com/texugo7badger/OLYMPUS)

*Tudo que o OLYMPUS faz, eu faço também. Ele é orgânico, vivo, sempre atualizado — e sempre gratuito.*

### aime+ — repo privado

App de descoberta de anime: um deck de swipe que molda um perfil de gosto vivo, um orçamento de energia que decide quando é hora de parar de assistir e auth própria — sem provedor de identidade de terceiros.

Link público em 15/dez.

<img src="assets/aime-deck.svg" width="480" alt="aime+ — deck de swipe com o medidor de gosto chegando a 87%">

### 7badger — repo privado

O estúdio em si: uma casa de software e automações — sistemas sob medida do schema do banco até o pixel do navegador, agentes de IA para atendimento e suporte (**Faro**, **Guarda**, **Toca**) e pipelines de leads, clientes e suporte.

Link público em 15/dez.

<img src="assets/badger-signal.svg" width="720" alt="7badger — campo de sinal com onda diagonal atravessando a grade de pontos">

### SubAlchemy — público · Bun + TypeScript · addon de legendas para Stremio

Addon universal de legendas para Stremio + PC como servidor: 5 fontes, conversão de VTT, ASS, SSA e arquivos ZIP, XZ ou GZ em SRT limpo na hora, com cabeçalhos seguros para TV.

**Repo:** [github.com/texugo7badger/subalchemy](https://github.com/texugo7badger/subalchemy)

<img src="assets/subalchemy-cc.svg" width="480" alt="SubAlchemy — selo CC pulsando enquanto barras de legenda digitam em um frame seguro para TV">

### mirante — repo privado

Suíte de IA para professores da rede pública brasileira: questões alinhadas exclusivamente à BNCC, com gabaritos comentados e distratores pedagógicos, planos de aula exportáveis em PDF e um radar de aprendizagem por habilidade. Next.js 16 + TypeScript, local-first — e uma regra acima de todas: *a IA apoia o professor e nunca o substitui*.

Link público em 15/dez.

## Como o OLYMPUS funciona

<img src="assets/olympus-flow.svg" width="720" alt="Pipeline do OLYMPUS — cinco estágios pulsando enquanto um traço âmbar cruza o trilho">

1. **Planejar** — um deus compõe o projeto em um plano de execução congelado, com portões de qualidade.
2. **Despachar** — deuses especialistas recebem tarefas assinadas e rodam em ondas paralelas.
3. **Executar em hops** — cada deus entrega um artefato autocontido; a espinha o verifica de forma determinística.
4. **Persistir memória** — os resultados alimentam o vault, para a próxima rodada começar mais esperta.

## Linguagens & níveis

Honesta, qualitativa e amarrada ao que de fato existe aqui — sem porcentagem inventada.

| Linguagem | Nível | Onde aparece |
| --- | --- | --- |
| TypeScript | **produção** | OLYMPUS (Electron + Next.js), SubAlchemy (Bun), app do aime+, mirante (Next.js 16), camada de interação do site 7badger (esbuild) |
| JavaScript | **produção** | runtime do site 7badger — scripts de canvas, tooling de build e interações de navegador desta lane |
| Docker | **produção** | imagens multi-stage + deploy com Traefik para o 7badger.com (Dockerfile, compose, healthcheck) |
| CSS | **produção** | design system token-first no site (camadas graphite, um único acento âmbar) |
| Rust | **domínio** | servidor web axum do 7badger.com — fmt/clippy/test travados no CI, deploy pendente |
| SQL | **domínio** | camada de dados do aime+ (Prisma + SQLite); schema Postgres para sistemas do estúdio |
| Python | **estudo** | scripts de automação e experimentos; ainda não em trabalho entregue |

## Trabalho privado

Além do que está fixado aqui, a maior parte do meu trabalho é privada: pipelines de automação, agentes de IA e ferramentas internas construídos para operações reais. Posso apresentar cada um e o que ele faz em conversa — sem nomes de cliente e nada prometido sem ver.

## Contato

- **GitHub:** [github.com/texugo7badger](https://github.com/texugo7badger)
- **ko-fi:** <!-- TODO(dono): colar a URL do ko-fi aqui antes de publicar -->
- **7badger.com** — em 15/dez
- **WhatsApp** — em 15/dez

---

*Feito à mão, como tudo que leva a bandeira 7badger.*
