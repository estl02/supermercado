# SuperOnline — etapa 1: CRUDs, autenticação e autorização

Node.js + Express + Sequelize + EJS, HTML e SQLite Local.
Supabase, React e Pure CSS entram nas próximas etapas.

## Rodar
```
cp .env.example .env
npm install
npm run seed     # cria o banco (dev.sqlite), usuários, produtos e eventos de exemplo
npm start        # http://localhost:3000
```

## Usuários de teste (CPF / senha)
| Papel | CPF | Senha |
|---|---|---|
| admin | 00000000191 | admin123 |
| estoquista | 11111111111 | estoque123 |
| atendente | 22222222222 | atende123 |
| cliente | 33333333333 | cliente123 |
| cliente parceiro | 44444444444 | cliente123 (senha dos eventos exclusivos: `vip12345`) |

## Models e associações
`Cliente`, `ClienteParceiro`, `Carrinho`, `Evento`, `Comida`, `Bebida`, `Limpeza`, `Utensilio` (`src/models/index.js`).
- 1:1 Cliente ↔ Carrinho (pelo CPF; criado junto com o cliente) e Cliente ↔ ClienteParceiro
- 1:N Carrinho → Produtos (`carrinhoId` em cada tabela de produto)
- N:N Produtos ↔ Eventos (tabelas `evento_comidas`, `evento_bebidas`, `evento_limpezas`, `evento_utensilios`)

## Onde está cada coisa
- `src/resources.js` — descrição dos campos de cada CRUD (as telas são geradas daqui)
- `src/routes/crud.js` — listar / criar / editar / excluir genéricos
- `src/routes/auth.js` — login, cadastro, logout (senha com bcrypt, sessão em JWT num cookie httpOnly)
- `src/permissoes.js` + `src/middleware/auth.js` — autorização por papel (RBAC)
- `src/routes/loja.js` — loja, carrinho e promoções (evento exclusivo exige a senha de parceiro)
- `views/` — telas EJS

## Autorização
| Papel | Acesso |
|---|---|
| admin | tudo |
| estoquista | CRUD de produtos e eventos |
| atendente | CRUD de clientes (só contas "cliente"), parceiros e carrinhos |
| cliente | loja, carrinho, promoções |

Telas fora do papel retornam 403 e não aparecem no menu.

## Próximas etapas
1. Supabase: trocar `src/db.js` por `DATABASE_URL` (postgres + SSL) e instalar `pg`/`pg-hstore`.
2. Pure CSS nas views.
3. App React listando uma tabela (exigirá uma rota JSON + CORS).
