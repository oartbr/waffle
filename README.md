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
