// ============================================================
// CONFIGURAÇÃO DO APP — altere só a linha API_URL
// Cole aqui a URL do "App da Web" gerada no Google Apps Script
// (termina em /exec). Veja o LEIA-ME, passo 2.
// ============================================================
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbzt0MUjJtbjAaL8Y5USF38P8M3wax9aV-LCPi0d3sHKOaefTPz3yR7xji7rJplznkSY/exec',
  // segundos que a tela da senha fica aberta antes de voltar ao início
  TEMPO_TELA_SENHA: 25,
  // app Comanda do posto (aba Comanda no painel do caixa, com o mesmo login). Vazio = sem a aba (outras filiais)
  COMANDA_URL: 'https://apoio-escada.github.io/comanda/',
  // app Parciais (botão 📞 do painel abre a agenda de contatos do posto). Vazio = sem o botão
  PARCIAIS_URL: 'https://apoio-escada.github.io/parciais-venda/'
};
