# Diário do Bebê — guia de instalação e uso

App: **https://dilanzao.github.io/bebe-diario/**

## 1. Instalar no celular (Dilan e Bruna, Android)

1. Abra o **Chrome** no celular.
2. Acesse `https://dilanzao.github.io/bebe-diario/`
3. Toque nos **três pontinhos** (canto superior direito) → **"Adicionar à tela inicial"** (ou "Instalar aplicativo").
4. Confirme. O ícone da mamadeira aparece na tela inicial. Abre em tela cheia, sem barra de endereço, e funciona mesmo sem internet depois da primeira vez que abrir.

## 2. Configurar a sincronização pelo Google Drive (feito uma vez só, pelo Dilan)

**Já feito em 14/12/2026 — não precisa repetir.** Fica aqui só como referência (projeto `Diario do Bebe` no Google Cloud).

Tudo gratuito. Passo a passo no Google Cloud Console:

1. Acesse `console.cloud.google.com` e entre com sua conta Google.
2. No topo, **"Selecionar projeto" → "Novo projeto"**. Nome: `Diário do Bebê`. Criar.
3. Com o projeto selecionado: **"APIs e serviços" → "Biblioteca"**. Busque `Google Drive API` → **Ativar**. Faça o mesmo pra `Google Picker API`.
4. **"APIs e serviços" → "Tela de permissão OAuth"**:
   - Tipo de usuário: **Externo** → Criar.
   - Nome do app: `Diário do Bebê`. E-mail de suporte e e-mail do desenvolvedor: o seu. Salvar e continuar (pode pular a tela de escopos).
   - Em **"Usuários de teste"**, adicione o seu e-mail do Google e o da Bruna. Salvar.
5. **"APIs e serviços" → "Credenciais" → "Criar credenciais" → "ID do cliente OAuth"**:
   - Tipo de aplicativo: **Aplicativo da Web**.
   - Em "Origens JavaScript autorizadas": adicione `https://dilanzao.github.io`
   - Criar. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`).
6. **"Credenciais" → "Criar credenciais" → "Chave de API"**. Copie a chave.
   - Clique em "Restringir chave": em "Restrições de API" marque só `Google Picker API`; em "Restrições de aplicativo" escolha "Referenciadores HTTP" e adicione `https://dilanzao.github.io/*`. Salvar.
7. Me mande o **ID do cliente** e a **chave de API** aqui no chat. Não são senhas — são identificadores públicos do app (é assim que todo site com "Entrar com o Google" funciona) — mas mesmo assim ficam restritos ao endereço do app, então ninguém mais consegue usá-los. Eu coloco no `config.js` e publico de novo.

## 3. Conectar os dois celulares

1. Combinem quem conecta primeiro. Nesse celular: app → **Mais** → **"Sou o primeiro a conectar"**. Faça login com a conta Google desse celular.
   - O Google vai mostrar **"O Google não verificou este app"**. É normal: o app é só de vocês dois e não passou pela verificação pública do Google. Toque em **Continuar** e depois permita o acesso ao Drive.
2. O app cria o arquivo `bebediario-dados.json` no Google Drive dessa conta e avisa: compartilhe esse arquivo com a outra pessoa.
   - Abra o Google Drive (app ou site), ache `bebediario-dados.json`, toque em **Compartilhar**, adicione o e-mail do Google da outra pessoa com permissão de **Editor**.
3. No outro celular: app → **Mais** → **"Já existe um diário"**. Faça login com a conta Google desse celular e escolha o arquivo compartilhado na lista.
4. Pronto. A partir daí, sempre que tiver internet, os dois celulares sincronizam sozinhos (poucos segundos depois de cada registro).

## 4. Cópia de segurança

- **Mais → "Fazer cópia de segurança"**: baixa um arquivo `.json` com tudo. Guarde de vez em quando em algum lugar seguro (e-mail pra você mesmo, Google Fotos/Drive, etc.).
- **Mais → "Restaurar cópia de segurança"**: escolhe um desses arquivos e substitui os dados do celular pelo conteúdo dele.

## 5. Exportar em planilha

- **Mais → "Exportar tudo em planilha"**: baixa um `.csv` que abre direto no Excel, Google Sheets ou similar, com todos os registros, um por linha.

## Sobre custos

- Hospedagem (GitHub Pages): grátis, sem limite de tempo.
- Google Drive API / Picker API: grátis — o uso de dois celulares não chega nem perto de qualquer limite do Google.
- Nada aqui tem anúncio, cadastro em serviço de terceiro ou cobrança.
