# Waffle - WhatsApp CRM Light

Extensao Chrome MV3 para adicionar tags e notas a contatos do WhatsApp Web via
side panel.

## Como rodar

1. Instale dependencias:
   - `npm install`
2. Gere o build:
   - `npm run build`
3. No Chrome, abra `chrome://extensions`, ative o modo desenvolvedor e carregue
   a pasta `dist` como extensao descompactada.
4. Abra o WhatsApp Web e aponte o side panel da extensao.

## Dicas de uso

- Para sincronizar participantes de um grupo, abra o painel de informacoes do
  grupo no WhatsApp Web e clique em "Sincronizar".
- Os dados sao armazenados localmente no IndexedDB do navegador.

## Google Calendar (follow-up)

Para criar eventos de follow-up no Google Calendar, a extensao usa OAuth via
`chrome.identity`.

### Como criar o OAuth Client (Google Cloud Console)

1. Crie/seleciona um projeto no Google Cloud Console.
2. Ative a API do Google Calendar.
3. Em **APIs & Services → Credentials**, crie **OAuth client ID** do tipo
   **Chrome extension**.
4. Use o **Extension ID** da extensao (em `chrome://extensions`).
5. Copie o `client_id` gerado e substitua `REPLACE_ME.apps.googleusercontent.com`
   em `[manifest.json](manifest.json)`.

Escopo usado: `https://www.googleapis.com/auth/calendar.events`.
