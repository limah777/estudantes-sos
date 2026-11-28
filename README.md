# Estudantes S.O.S.

Sistema para alunos relatarem problemas de infraestrutura da escola, com painel administrativo para a equipe responder e acompanhar cada relato.

## Tecnologias

- Front-end: HTML, CSS e JavaScript (pasta `public`)
- API: Node.js, rodando como função na Vercel (pastas `api` e `lib`)
- Banco de dados: Supabase. Todo o banco fica em um documento JSON na tabela `estudantes_sos_db`
- Fotos: Supabase Storage (bucket privado `fotos`)

## Como publicar

1. No Supabase, crie um projeto e rode o arquivo `supabase.sql` no SQL Editor.
2. Envie os arquivos para um repositório no GitHub.
3. Na Vercel, importe o repositório com o preset **Other** e cadastre as variáveis:

```
SUPABASE_URL=
SUPABASE_SERVICE_KEY=
ADMIN_RA=
ADMIN_SENHA=
ADMIN_NOME=
```

4. Faça o deploy. O administrador é criado no primeiro acesso, com o RA e a senha das variáveis.

## Rodar no computador

```
npm start
```

Sem as variáveis do Supabase, os dados ficam em `data/db.json` e as fotos em `data/uploads`.

Para criar um administrador pelo terminal:

```
npm run criar-admin -- LOGIN SENHA "Nome Completo"
```

## Funcionalidades

**Aluno:** cadastro com RA e CPF, relatos com até 5 fotos, protocolo, status, respostas da escola, notificações, estatísticas, suporte e configurações de privacidade.

**Administrador:** painel com resumo, filtros, mudança de status, respostas, remoção de relatos, gestão de usuários, mensagens do suporte, dados da escola, registro de ações e backup do banco em JSON.
