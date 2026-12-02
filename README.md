# Project Manager para o Termix

Plugin do [Termix](https://github.com/Termix-SSH/Termix) inspirado na extensão
[Project Manager](https://github.com/alefragnani/vscode-project-manager) do VS Code. Você salva projetos (um
host, uma pasta e, se quiser, um comando) e, com um clique, abre uma aba de terminal nesse host já dentro da
pasta, com o comando rodando.

O Termix não tem diretório inicial nem "startup command" por aba. Este plugin resolve isso.

## O que ele faz

- Cadastro manual de projetos: nome, host (entre os hosts SSH do Termix), pasta, tags e comando opcional
  (por exemplo `claude` ou `npm run dev`).
- Painel na barra lateral que lista os hosts e, clicando num host, os projetos dele, com busca (nome, pasta, host e tags), filtro por tag (qualquer uma das escolhidas,
  ou "Sem tags"), visão agrupada por tag ou por host e ordenação por ordem salva, nome, host e pasta, ou abertos
  recentemente.
- Clique no projeto: abre uma aba de terminal nova no host, faz o `cd` e roda o comando.
- Os projetos também aparecem na paleta de comandos, com os abertos recentemente primeiro.
- Editar, desativar (some da lista e da paleta) e excluir projetos.
- Cada usuário vê só os próprios projetos. Excluir um host exclui os projetos dele.

Não há descoberta automática de projetos: nada varre pastas ou repositórios.

## Requisitos

- Termix 26.11.2 ou mais novo, servidor ou app desktop.
- O plugin oficial **SSH Terminal** ligado. É ele que abre a aba e recebe o `cd` e o comando.

## Como o terminal abre

- O plugin abre a aba, espera a sessão nova desse host conectar e digita `cd <pasta> && clear && <comando>`
  em uma linha só. O `clear` deixa a tela limpa, só com o prompt já na pasta: a linha digitada e a mensagem
  de boas-vindas do host somem. O comando nunca roda antes do `cd` nem em outra pasta.
- O `~` fica fora das aspas para o shell expandir.
- Uma sessão SSH não tem como começar numa pasta sem algo digitar o `cd`, por isso ele aparece por um
  instante antes do `clear`.
- Se a sessão não conectar em 20 segundos, nada é digitado: a aba continua aberta e um aviso explica o que
  aconteceu. Não há plano alternativo.

O caminho tem de ser absoluto (`/home/dev/repos/app`) ou começar com `~/`. O comando é uma linha só. O `cd`
usa sintaxe POSIX (bash, zsh, sh), então hosts Windows não funcionam.

## Instalar

### Pelo registry do GitHub (recomendado)

Este repositório serve um registry de plugins do Termix. Instalando por ele, as versões novas aparecem em
**Plugins → Updates**.

1. Em **Plugins → Registries**, clique em **Add registry** e cole:

   ```
   https://raw.githubusercontent.com/jnerytech/termix-project-manager/main/registry/index.json
   ```

2. Confira se a impressão digital da chave que o Termix mostra é a desta chave pública e confirme:

   ```
   TGc924TavR4+HmiiiOex6SCKWTSrDBfOV3ch2e6xO8A=
   ```

3. Em **Plugins → Browse**, procure **Project Manager** e instale. Aprove as permissões pedidas.

O Termix confere cada download contra o sha256 e a assinatura Ed25519 do índice, com a chave fixada quando
o registry foi adicionado. Um índice adulterado não consegue fazer instalar outro arquivo.

### Por arquivo

Também dá para instalar um `.tmxplug` direto, por exemplo um gerado localmente (veja [Gerar o
`.tmxplug`](#gerar-o-tmxplug)) ou baixado das
[releases](https://github.com/jnerytech/termix-project-manager/releases).

#### No app desktop (Windows)

O app desktop tem um backend próprio e roda plugins sem servidor.

1. No app, abra **Settings** e, na seção **General** das configurações de admin, ligue **Plugin developer
   mode**.
2. Abra **Plugins**. Na aba **Installed**, clique em **Install from file** (fica na barra da lista, ao lado
   da ordenação). Ele não aparece em **Registries**.
3. Escolha o `.tmxplug`. Se ele foi gerado no WSL, o Explorer do Windows encontra o arquivo em
   `\\wsl.localhost\Ubuntu-24.04\home\dev\repos\ws-termix-plugin\termix-project-manager\`.
4. Aprove as permissões pedidas e ligue o plugin. O ícone **Projetos** aparece na barra lateral.

Para atualizar, gere um `.tmxplug` novo e instale de novo do mesmo jeito.

#### Num servidor Termix

1. Entre como admin. Em **Settings → General**, ligue **Plugin developer mode**.
2. Em **Plugins → Install from file**, envie o `.tmxplug`.
3. Aprove as permissões e ligue o plugin.

Se o servidor tiver `TERMIX_REQUIRE_SIGNED_PLUGINS=true`, a instalação por arquivo fica bloqueada: é preciso
assinar o pacote (`npm run sign`) com uma chave que o servidor aceite.

Durante o desenvolvimento, `npx termix-plugin dev --server http://<servidor>:<porta> --key tmx_...` (a API
key é criada em **Settings → API keys**) reconstrói e reinstala o plugin a cada alteração. Depois de cada
reinstalação, recarregue a página.

#### Instalações por arquivo aparecem como "unverified"

Isso é normal para plugins instalados por arquivo. Pelo registry eles chegam assinados.

## Gerar o `.tmxplug`

Precisa de Node 22.12 ou mais novo.

```bash
npm install
npm run build
npm run pack      # gera project-manager-<versão>.tmxplug na raiz do repositório
```

## Publicar uma versão

A chave privada do registry fica em `~/.config/termix-plugin/termix-plugin-signing.key`, fora do
repositório. Guarde uma cópia em lugar seguro: sem ela não dá para publicar versões que os apps já
configurados aceitem.

1. Suba `version` em `manifest.json` e `package.json` e escreva a seção da versão no `CHANGELOG.md`.
2. Gere, assine e registre:

   ```bash
   npm run build && npm run pack
   TERMIX_PLUGIN_SIGNING_KEY="$(cat ~/.config/termix-plugin/termix-plugin-signing.key)" \
     npx termix-plugin sign project-manager-<versão>.tmxplug
   npm run registry      # confere a assinatura e atualiza registry/index.json
   ```

3. Crie a release com os dois arquivos e publique o índice:

   ```bash
   gh release create v<versão> project-manager-<versão>.tmxplug project-manager-<versão>.tmxplug.sig \
     --notes-file <(npx termix-plugin changelog --version <versão>)
   git add registry/index.json && git commit -m "chore: publish <versão> to the registry" && git push
   ```

   Crie a release **antes** de subir o índice, para o índice nunca apontar para um arquivo que ainda não
   existe.

## Usar

1. Clique em **Projetos** na barra lateral. O painel lista seus hosts SSH com a quantidade de projetos de
   cada um, e **Todos os projetos** no topo. A busca acha o host pelo nome ou pelos projetos dele.
2. Clique num host para ver os projetos dele; a seta volta para os hosts.
3. Clique em **Novo projeto**. Dentro de um host, ele já vem selecionado. Informe a pasta e, se quiser, tags
   e um comando. Clique em **Save**.
4. Clique no projeto para abrir o terminal. Pelo teclado, abra a paleta de comandos e digite o nome do
   projeto.

Para usar as pastas do WSL a partir do app do Windows, cadastre o WSL como host SSH no Termix: um `sshd`
rodando no WSL e o host apontando para `localhost`.

## Desenvolvimento

```bash
npm test             # testes (Vitest): validação, repositório, rotas, painel, abertura do terminal
npm run typecheck
npm run validate     # manifest, migrations, changelog e docs
npm run format:check
npx termix-plugin migrations --check
```

Estrutura:

| Arquivo                          | O que faz                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `src/backend/tables.ts`          | Tabela `p_project_manager_projects`                                             |
| `src/backend/validation.ts`      | Regras de entrada (nome, pasta, tags, comando)                                  |
| `src/backend/repository.ts`      | CRUD por usuário                                                                |
| `src/backend/routes.ts`          | `GET/POST /projects`, `PATCH/DELETE /projects/:id`, `POST /projects/:id/opened` |
| `src/frontend/ProjectsPanel.tsx` | Painel: lista, busca, filtro, agrupamento, ordenação                            |
| `src/frontend/ProjectDialog.tsx` | Criar e editar                                                                  |
| `src/frontend/open-project.ts`   | Abrir a aba, esperar a conexão e enviar `cd` e comando                          |
| `src/frontend/filtering.ts`      | Busca, filtro por tag, agrupamento e ordenação                                  |

Mais detalhes para quem for mexer no código estão em [AGENTS.md](AGENTS.md).

## Licença

Apache-2.0. Veja [LICENSE](LICENSE).
