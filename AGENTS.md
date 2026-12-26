# AGENTS.md — texugo-profile

## Contexto
Portfólio estático (PT em `/`, EN em `/en/`) publicado na Vercel em
`texugo.7badger.com`. Sem formulários, sem auth, sem pagamentos. Headers em
[`vercel.json`](vercel.json); contato de segurança em
[`.well-known/security.txt`](.well-known/security.txt).

## Regras OLYMPUS (obrigatórias)
- **Probe-verified claims:** só afirme estado no ar com probe (curl/DNS/TLS) e
  cite a saída; o resto é `[TO-MEASURE]`.
- **Tags de evidência:** `MEASURED`, `MEASURED-STATIC`, `TO-MEASURE`,
  `DESIGN` em todo número/afirmação.
- **Economia:** mudanças mínimas e localizadas; não reescreva o HTML gerado à
  mão sem necessidade (as duas páginas são espelhos PT/EN — mantenha paridade).
- **Atos externos** (push, deploy Vercel) exigem aprovação humana explícita.

## Invariantes de segurança
- CSP restritiva + `X-Frame-Options: DENY` + `nosniff` + `Referrer-Policy` +
  `Permissions-Policy` em `vercel.json`; nada de script/estilo de terceiros.
- `/.well-known/security.txt` espelhado do apex (`contato@7badger.com`).
- Não expor versões/arquitetura de produtos privados (OSINT): descreva
  capacidades, não stacks exatas de projetos não públicos.
- Links de doação/suporte canônicos apontam para o apex; nunca cookies
  `Domain=7badger.com`.

## Projetos e doações
- **Fonte única de verdade:** `data/projects.json` governa o resumo de projetos
  (slug, ordem, visibilidade, links, figuras); `data/site.json` governa os canais
  de doação. Não edite os blocos gerados à mão — rode o sincronizador.
- **Comandos:** `npm test` (suíte `node --test`), `npm run check` (valida que as
  páginas batem com o manifesto), `npm run privacy` (varredura de privacidade).
- **Privacidade:** projetos privados (aime+, 7badger, mirante, HOLY FLIP,
  Digital Spiral Chamber) aparecem só como capacidades — nunca stack, versão,
  arquitetura, nomes internos ou link de repositório. Projetos públicos
  (OLYMPUS, SubAlchemy) podem mostrar licença, stack e repositório; links de
  projetos privados só para os sites públicos na allowlist do sincronizador.
- **Publicação:** push e deploy continuam exigindo aprovação explícita do dono.
