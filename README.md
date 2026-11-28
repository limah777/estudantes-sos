# Estudantes S.O.S.

Sistema para estudantes relatarem problemas de infraestrutura da escola, com painel administrativo.

- **Site e API:** Vercel (pastas `public/` e `api/`).
- **Banco de dados:** um único documento JSON (o "db.json") guardado no Supabase, na tabela `estudantes_sos_db`. Cada cadastro, relato, resposta e mudança de status atualiza esse JSON.
- **Fotos:** Supabase Storage, numa pasta privada chamada `fotos`.

Sem as chaves do Supabase, o mesmo projeto roda no computador com `npm start` e grava em `data/db.json`.

---

## Colocar no ar (Vercel + Supabase, grátis)

### 1. Supabase (banco de dados)
1. Crie uma conta em https://supabase.com e clique em **New project**.
2. Dê um nome (ex.: `estudantes-sos`), crie uma senha para o banco (guarde-a, mas o sistema não usa) e escolha a região **East US (North Virginia)**, que fica perto da Vercel.
3. Espere o projeto terminar de criar (1 a 2 minutos).
4. No menu da esquerda, abra **SQL Editor** › **New query**, cole todo o conteúdo do arquivo `supabase.sql` e clique em **Run**. Deve aparecer "Success. No rows returned".
5. Pegue as duas informações que vão para a Vercel:
   - **Project URL:** botão **Connect** no topo, ou **Project Settings › Data API**. É algo como `https://abcdxyz.supabase.co`.
   - **Chave secreta:** **Project Settings › API Keys**. Use a *Secret key* (`sb_secret_…`) ou, em "Legacy API keys", a `service_role`.
   - ⚠️ Essa chave dá acesso total ao banco. Ela vai só na Vercel. Nunca coloque no código nem no GitHub.

### 2. GitHub (onde ficam os arquivos)
1. Crie uma conta em https://github.com.
2. Clique em **+ › New repository**, nome `estudantes-sos`, deixe **Private** e clique em **Create repository**.
3. Clique em **uploading an existing file** e arraste **o conteúdo** da pasta `estudantes-sos`: as pastas `api`, `lib`, `public`, `scripts`, `data` e os arquivos `package.json`, `vercel.json`, `server.js`, `supabase.sql` e `README.md`.
4. Clique em **Commit changes**.

O `package.json` e o `vercel.json` precisam ficar na raiz do repositório, não dentro de outra pasta.

### 3. Vercel (o site)
1. Crie uma conta em https://vercel.com com **Continue with GitHub**.
2. Clique em **Add New… › Project**, escolha o repositório `estudantes-sos` e clique em **Import**.
3. Em **Framework Preset**, deixe **Other**. Não mude nada em Build.
4. Abra **Environment Variables** e adicione:

   | Nome | Valor |
   |---|---|
   | `SUPABASE_URL` | a Project URL do Supabase |
   | `SUPABASE_SERVICE_KEY` | a chave secreta do Supabase |
   | `ADMIN_RA` | o login do administrador, ex.: `DIRECAO` |
   | `ADMIN_SENHA` | a senha do administrador (8 caracteres ou mais) |
   | `ADMIN_NOME` | o nome do administrador |

5. Clique em **Deploy**. Em 1 minuto aparece o endereço, como `estudantes-sos.vercel.app`.

Se você adicionar ou mudar variáveis depois do primeiro deploy, vá em **Deployments**, abra os três pontinhos do último e clique em **Redeploy**.

### 4. Testar
1. Abra o endereço e entre com o `ADMIN_RA` e a `ADMIN_SENHA`. Preencha **Dados da escola**.
2. Saia, crie uma conta de aluno em **Registra-se** e envie um relato com foto.
3. Entre de novo como admin e marque o relato como resolvido.
4. No Supabase, abra **Table Editor › estudantes_sos_db**: a coluna `dados` é o JSON com tudo. Para ver formatado, rode no SQL Editor:
   ```sql
   select jsonb_pretty(dados) from estudantes_sos_db where id = 1;
   ```
5. No painel admin, **Registro e backup › Baixar backup JSON** baixa o banco inteiro em `.json`.

### Atualizar o site depois
Envie os arquivos alterados no GitHub (**Add file › Upload files**). A Vercel publica sozinha em cerca de 1 minuto. Os dados não são apagados, porque ficam no Supabase.

---

## Rodar no computador (opcional)

Precisa do Node.js 18 ou mais novo.

```
npm run criar-admin -- DIRECAO umaSenhaForte123 "Nome do Diretor"
npm start
```

Abra http://localhost:3000. Sem as variáveis do Supabase, tudo fica em `data/db.json` e as fotos em `data/uploads/`. Com `SUPABASE_URL` e `SUPABASE_SERVICE_KEY` definidas, usa o mesmo banco da Vercel.

## Como o banco funciona

```json
{
  "versao": 1,
  "escola": { "nome": "", "campus": "", "endereco": "", "cidade": "", "email": "", "telefone": "" },
  "usuarios": [{ "id": "u_…", "papel": "aluno | admin", "nome": "", "ra": "", "senhaHash": "scrypt$…", "cpfMascarado": "***.982.247-**", "turma": "", "bloqueado": false }],
  "relatos": [{ "id": "r_…", "protocolo": "ES…", "alunoId": "u_…", "titulo": "", "descricao": "", "local": "", "categoria": "", "fotos": ["f_….jpg"], "status": "recebido | analise | resolvido | nao_resolvido", "respostas": [], "historico": [] }],
  "notificacoes": [], "mensagens": [], "auditoria": []
}
```

- A cada requisição, a API lê o JSON, faz a alteração e grava de volta.
- A coluna `versao` impede que duas gravações ao mesmo tempo apaguem uma à outra: se alguém gravou antes, a API lê de novo e refaz a alteração. Nos testes, 20 gravações simultâneas foram todas salvas.

## Segurança

- Senhas guardadas com scrypt. Do CPF, só um hash (para impedir conta duplicada) e os dígitos do meio.
- Login em cookie `HttpOnly` e `Secure`, válido por 7 dias. Trocar a senha ou suspender a conta encerra as sessões.
- A tabela e as fotos são privadas: só a API, com a chave secreta, acessa. As fotos só abrem para o aluno autor e para administradores.
- Depois de 10 senhas erradas, aquele RA fica bloqueado por 15 minutos.

## Limites dos planos grátis

- **Supabase Free:** 500 MB de banco e 1 GB de fotos. O projeto é **pausado depois de uma semana sem uso**. Os dados não se perdem; para reativar, entre no painel do Supabase e clique em **Restore**.
- **Vercel Hobby:** grátis para uso não comercial, com 1 milhão de chamadas por mês. Cada envio pode ter no máximo 4,5 MB (o site já reduz as fotos antes de enviar).
- Guardar tudo num único JSON é ótimo para uma escola. Para muitas escolas ou muitos acessos, o próximo passo é separar em tabelas.
