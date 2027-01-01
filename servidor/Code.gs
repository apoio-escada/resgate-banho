/**
 * RESGATE DE BANHO CLUBPETRO – SERVIDOR (Google Apps Script)
 * Postos Pichilau · TI 08.3.2
 *
 * Fica dentro da Planilha Google "Resgate Banho – Controle".
 * Atende 3 clientes:
 *   - Tela do cliente (totem)  -> PIN_POSTO
 *   - Painel do caixa          -> usuário e senha de cada caixa (aprovados por e-mail);
 *                                 usuário "admin" entra com o PIN_CAIXA
 *   - Robô do DP002            -> ROBO_TOKEN
 *
 * LGPD: CPF e data de nascimento NUNCA vão para a planilha.
 * Ficam só no cache do Google por até 15 min, até o robô buscar,
 * e são apagados na hora em que o robô pega o pedido.
 */

const TZ = 'America/Recife';
const VERSAO_SERVIDOR = '2.32.0';   // 01/01/2027: 2.32.0 o caixa logado aqui entra nos outros apps sem digitar o PIN (quem_externa) e pode entrar aqui com o código dos apps (acesso_apps); tudo em Configurações › Conexões, desligado nas filiais. Código do funcionário nos turnos lidos pela Conferência. 29/12/2026: 2.31.0 a Troca de Óleo vê e usa as impressoras de todos os computadores (documento em HTML, 80 mm ou A4). 29/12/2026: 2.30.0 a Conferência de Caixas lê o EVO de cada turno (Pichilau+ e fichas pagas) para bater com a OPNF do fechamento. 28/12/2026: 2.29.0 a calculadora do celular vê os caixas abertos e o fechamento anexado sai igual ao PDF em qualquer computador. 27/12/2026: 2.28.0 aba Troca de Óleo e janela de canto a canto (liga/desliga). 26/12/2026: 2.27.0 erros agrupados (iguais juntos, com dias e horários) e marcar grupo/todos como resolvido com observação. 26/12/2026: 2.26.0 a calculadora pré-fechamento imprime em qualquer computador com agente (liga/desliga por posto). 2.25.0 aba Calculadora pré-fechamento (liga/desliga por posto) e ligação opcional com o Fechamento de Caixa. 21/12/2026: 2.24.1 opnf_externa (Parciais: OPNF por caixa e abertura no horário). 20/12/2026: 2.24.0 pergunta no Teams quando o caixa ainda não abriu (Sim/Não; sem resposta até 1 min antes do fim da tolerância, aplica) e escala do dia vinda do Parciais. 2.23.0 regra de abertura do caixa (quem abre depois da tolerância recebe os resgates sem OPNF desde o início do seu turno; chave e tolerância em Gestão). 19/12/2026: 2.22.1 propaganda pelo menu do totem (chave geral desligada; todos ou só este) e cronômetro automático = tempo médio + 10 s. 2.22.0: erros falsos do EVO (tempos na mensagem) não viram mais erro; fichas pagas do EVO na fita (fora do app) e OPNF separadas; telas de espera do totem (cronômetro + imagens/vídeos); economia de papel (dia, caixa, mês, ano, ranking; Parciais lê com chave); anotações e sugestões. Antes: 12/12/2026: impressoras e testes no caixa (PDV, totem, robô) com motivo; senha do totem não sai mais no PDV do caixa (duplicava); 11/12/2026: consulta leva o nome do totem (aba fixa do ClubPetro por totem); 07/12/2026: fechamento térmico cabe no papel; 05/12/2026: código do funcionário (login no Comanda); abas do caixa configuráveis; imagem da senha pela memória rápida; ficha paga em paralelo ao resgate (robô 2.16); ficha paga já com OPNF; usa o login EVO do caixa do turno (2.19.0: totem escolhe qualquer impressora)
const ESPERA_MESMO_CPF_SEG = 190;   // ClubPetro exige 3 min entre resgates do mesmo CPF (+10 s de folga)
const ABAS = {
  Resgates: ['ID', 'Turno', 'Data/hora', 'CPF (mascarado)', 'Status', 'Etapa', 'Mensagem',
             'Código resgate', 'Ticket EVO', 'Concluído em', 'Arquivo PDF',
             'OK caixa', 'OK em', 'Lote', 'OPNF', 'Qtd fichas', 'Tipo', 'Cliente', 'Totem'],
  Turnos:   ['ID', 'Posto', 'Caixa', 'Abertura', 'Fechamento', 'Status', 'Qtd resgates', 'Caixa EVO', 'Obs', 'Operador (usuário)', 'Aberto por', 'Qtd EVO (B.PICHILAUMAIS)'],
  Lotes:    ['Lote', 'Turno', 'Criado em', 'Caixa', 'Qtd', 'Códigos', 'OPNF'],
  Comandos: ['ID', 'Tipo', 'Referência', 'Status', 'Criado em', 'Atualizado em', 'Mensagem'],
  Usuarios: ['Usuário', 'Nome', 'Senha (protegida)', 'Status', 'Criado em', 'Atualizado em', 'Último acesso', 'Perfil', 'Login EVO', 'Código funcionário'],
  Solicitacoes: ['ID', 'Usuário', 'Nome', 'Tipo', 'Status', 'Pedido em', 'Decidido em'],
  Config:   ['Chave', 'Valor', 'Para que serve']
};
const R = {}; ABAS.Resgates.forEach((h, i) => R[h] = i + 1);
const T = {}; ABAS.Turnos.forEach((h, i) => T[h] = i + 1);
const U = {}; ABAS.Usuarios.forEach((h, i) => U[h] = i + 1);
const PERFIS = ['CAIXA', 'TOTEM', 'AUDITOR'];
// senhas do EVO de cada caixa ficam nas Propriedades do script (não aparecem na planilha)

// ------------------------------------------------------------------ instalação

function configurarPlanilha() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(ABAS).forEach(nome => {
    let sh = ss.getSheetByName(nome);
    if (!sh) sh = ss.insertSheet(nome);
    const cab = ABAS[nome];
    sh.getRange(1, 1, 1, cab.length).setValues([cab])
      .setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  });
  const cfg = ss.getSheetByName('Config');
  cfg.getRange('B:B').setNumberFormat('@');
  const padrao = [
    ['POSTO', 'Escada BR', 'Nome que aparece nas telas e no relatório'],
    ['PIN_POSTO', '', 'PIN digitado uma vez no aparelho do totem (tela do cliente)'],
    ['PIN_CAIXA', '', 'Senha do usuário admin no painel do caixa (só para o gerente)'],
    ['ROBO_TOKEN', Utilities.getUuid().replace(/-/g, ''), 'Senha do robô do DP002 (copie para o config.json do robô)'],
    ['ROBO_ONLINE_SEG', '45', 'Segundos sem sinal do robô até a tela do cliente bloquear'],
    ['PRODUTO_CLUBPETRO', 'Banho', 'Nome do prêmio no ClubPetro (Por categoria › Serviço)'],
    ['EMAIL_APROVACAO', 'apoio.escadabr@gmail.com', 'E-mail que recebe os pedidos de acesso e de nova senha para aprovar ou negar'],
    ['IMPRESSORA', '', 'Impressora da senha do cliente, escolhida no painel (vazio = padrão do Windows no DP002)'],
    ['IMPRESSORA_FECHAMENTO', '', 'Impressora do fechamento do EVO e do relatório do turno (vazio = mesma da senha)'],
    ['EVO_URL', '', 'Site do EVO deste posto (vazio = o do config.json do robô). Altere pela engrenagem › Configurações do posto'],
    ['EVO_BOTAO', '', 'Nome do cartão do EVO usado no resgate (vazio = B.PICHILAUMAIS)'],
    ['CLUBPETRO_LOGIN', '', 'Login do portal ClubPetro usado pelo robô (a senha fica protegida, fora da planilha)'],
    ['CONFIG_VERSAO', '', 'Controle interno: muda quando a configuração do posto é salva'],
    ['AGENTE_TOKEN', Utilities.getUuid().replace(/-/g, ''), 'Senha dos agentes de impressão dos caixas (copie para o config.json do agente)'],
    ['EMAIL_ERROS', '', 'E-mail que recebe os avisos de erro (vazio = o EMAIL_APROVACAO)'],
    ['TEAMS_WEBHOOK', '', 'Endereço do fluxo/Webhook do Teams que recebe os avisos de erro (opcional)'],
    ['MAX_FICHAS', '1', 'Quantas fichas de banho o cliente pode resgatar de uma vez no totem (1 a 10)'],
    ['FICHAS_PAGAS', '', 'Fichas pagas do EVO que o caixa gera na tela (JSON). Vazio = B. PAGO $5 (pede placa/empresa) e B. PAGO $7'],
    ['FECHAR_SO_COM_OPNF', 'NAO', 'SIM = o caixa só fecha o turno quando todos os resgates concluídos já tiverem OPNF'],
    ['EMAIL_OBS', '', 'E-mail que recebe as observações dos caixas (vazio = o EMAIL_APROVACAO)'],
    ['AGENTE_UNICO_URL', '', 'Servidor do agente impressor único (Comanda). Preenchido por Configurações › Agente impressor único'],
    ['AGENTE_UNICO_POSTO', '', 'Código do posto no agente impressor único (Comanda)']
  ];
  const existentes = cfg.getLastRow() > 1 ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  padrao.forEach(l => { if (existentes.indexOf(l[0]) < 0) cfg.appendRow(l); });
  // datas, códigos, senhas e OPNF como texto: a planilha não converte nem tira zeros
  const texto = { Resgates: ['C', 'H', 'I', 'J', 'M', 'O'], Turnos: ['D', 'E'], Lotes: ['A', 'C', 'F', 'G'], Comandos: ['E', 'F'],
                  Usuarios: ['A', 'C', 'E', 'F', 'G', 'I'], Solicitacoes: ['F', 'G'] };
  Object.keys(texto).forEach(n => texto[n].forEach(c => ss.getSheetByName(n).getRange(c + ':' + c).setNumberFormat('@')));
  ss.getSheetByName('Resgates').getRange('H:H').setFontFamily('Consolas');
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Página1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  CacheService.getScriptCache().removeAll(padrao.map(l => 'cfg:' + l[0]));
  Logger.log('Pronto. Envio de e-mail liberado (cota de hoje: ' + MailApp.getRemainingDailyQuota() + ').');
  Logger.log('Pasta das imagens das impressões: ' + pastaImagens().getName());
  abaErros(); abaImpressoes();
  try { UrlFetchApp.getRequest('https://example.com'); } catch (e) {}   // pede a permissão de avisar no Teams
  Logger.log('O ROBO_TOKEN está na aba Config.');
}

// ------------------------------------------------------------------ util

function cfgValor(chave) {
  const c = CacheService.getScriptCache();
  const hit = c.get('cfg:' + chave);
  if (hit !== null) return hit;
  const sh = SpreadsheetApp.getActive().getSheetByName('Config');
  const vals = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues();
  let v = '';
  vals.forEach(r => { c.put('cfg:' + r[0], String(r[1]), 300); if (r[0] === chave) v = String(r[1]); });
  return v;
}

function setCfg(chave, valor) {
  const sh = aba('Config');
  const l = linhaPorId(sh, chave);
  if (l) sh.getRange(l, 2).setNumberFormat('@').setValue(valor);
  else sh.appendRow([chave, valor, '']);
  CacheService.getScriptCache().remove('cfg:' + chave);
}

function agora() { return new Date(); }
function fmt(d, p) {
  if (!d) return '';
  if (typeof d === 'string') return d;              // datas ficam como texto dd/MM/aaaa HH:mm:ss na planilha
  return Utilities.formatDate(d, TZ, p || 'dd/MM/yyyy HH:mm:ss');
}
function aba(n) { return SpreadsheetApp.getActive().getSheetByName(n); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function erro(msg, extra) { return Object.assign({ ok: false, erro: msg }, extra || {}); }

function linhaPorId(sh, id) {
  if (!id) return 0;
  const f = sh.getRange('A:A').createTextFinder(String(id)).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}

function novoId(prefixo) {
  return prefixo + Utilities.formatDate(agora(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
}

function mascararCpf(cpf) {
  return '***.' + cpf.substr(3, 3) + '.' + cpf.substr(6, 3) + '-**';
}

function hashCpf(cpf) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'banho:' + cpf));
}

function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (let t = 9; t < 11; t++) {
    let s = 0;
    for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(c[t])) return false;
  }
  return true;
}

function nascValido(n) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(n);
  if (!m) return false;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const ano = new Date().getFullYear();
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && m[3] > ano - 110 && m[3] <= ano - 14;
}

// Fila guardada no cache (rápido) com cópia nas propriedades (segura)
function lerFila(nome) {
  const c = CacheService.getScriptCache();
  let v = c.get('fila:' + nome);
  if (v === null) {
    v = PropertiesService.getScriptProperties().getProperty('FILA_' + nome) || '[]';
    c.put('fila:' + nome, v, 21600);
  }
  return JSON.parse(v);
}
function gravarFila(nome, arr) {
  const v = JSON.stringify(arr);
  CacheService.getScriptCache().put('fila:' + nome, v, 21600);
  PropertiesService.getScriptProperties().setProperty('FILA_' + nome, v);
}

function roboOnline() {
  const visto = CacheService.getScriptCache().get('robo_visto');
  const lim = Number(cfgValor('ROBO_ONLINE_SEG') || 45) * 1000;
  return !!visto && (Date.now() - Number(visto)) < lim;
}

// Vários turnos podem ficar abertos ao mesmo tempo: um por caixa (operador).
function turnosAbertos() {
  const c = CacheService.getScriptCache();
  const hit = c.get('turnos_abertos');
  if (hit !== null) return JSON.parse(hit);
  const sh = aba('Turnos');
  const n = sh.getLastRow();
  const lista = [];
  if (n > 1) {
    const vals = sh.getRange(2, 1, n - 1, ABAS.Turnos.length).getValues();
    vals.forEach(v => {
      if (v[T['Status'] - 1] === 'ABERTO') lista.push({ id: v[0], caixa: v[2], abertura: fmt(v[3]), operador: String(v[T['Operador (usuário)'] - 1] || '') });
    });
  }
  c.put('turnos_abertos', JSON.stringify(lista), 600);
  return lista;
}
function limparCacheTurnos() { CacheService.getScriptCache().removeAll(['turnos_abertos', 'turno_aberto']); }
// turno aberto de um caixa; sem caixa informado, devolve o primeiro aberto (compatibilidade)
function turnoAberto(operador) {
  const lista = turnosAbertos();
  if (operador) return lista.find(t => t.operador === operador) || null;
  return lista[0] || null;
}
function turnoPorId(id) { return turnosAbertos().find(t => t.id === id) || null; }

function statusCache(id, obj) {
  CacheService.getScriptCache().put('st:' + id, JSON.stringify(obj), 3600);
}

// ------------------------------------------------------------------ usuários e sessões

function normUsuario(u) { return String(u || '').trim().toLowerCase(); }

function hashSenha(senha, sal) {
  sal = sal || Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  return sal + ':' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + senha));
}
function senhaConfere(senha, guardado) {
  const sal = String(guardado || '').split(':')[0];
  return !!sal && hashSenha(senha, sal) === String(guardado);
}

const SESSAO_HORAS = 14;
function criarSessao(u) {
  const tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  const horas = u.perfil === 'TOTEM' ? 24 * 400 : SESSAO_HORAS;     // o totem fica logado
  const s = JSON.stringify({ u: u.usuario, n: u.nome, a: !!u.admin, p: u.perfil || 'CAIXA', exp: Date.now() + horas * 3600 * 1000 });
  CacheService.getScriptCache().put('sess:' + tok, s, 21600);
  PropertiesService.getScriptProperties().setProperty('SESS_' + tok, s);
  return tok;
}
function lerSessao(tok) {
  if (!tok) return null;
  const c = CacheService.getScriptCache();
  let s = c.get('sess:' + tok);
  if (!s) { s = PropertiesService.getScriptProperties().getProperty('SESS_' + tok); if (s) c.put('sess:' + tok, s, 21600); }
  if (!s) return null;
  const o = JSON.parse(s);
  return o.exp > Date.now() ? o : null;
}
function encerrarSessoes(filtro) {
  const props = PropertiesService.getScriptProperties();
  const tudo = props.getProperties();
  Object.keys(tudo).forEach(k => {
    if (k.indexOf('SESS_') !== 0) return;
    const o = JSON.parse(tudo[k]);
    if (o.exp < Date.now() || (filtro && filtro(o))) { props.deleteProperty(k); CacheService.getScriptCache().remove('sess:' + k.slice(5)); }
  });
}

function enviarEmailAprovacao(id, token, usuario, nome, tipo) {
  const url = ScriptApp.getService().getUrl();
  const link = url + '?acao=decidir&id=' + encodeURIComponent(id) + '&t=' + token;
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#14213D">' +
    '<h2 style="color:#0A3A8C;margin:0 0 8px">Resgate de banho: ' + esc(tipo.toLowerCase()) + '</h2>' +
    '<p><b>' + esc(nome) + '</b> (usuário <b>' + esc(usuario) + '</b>) pediu ' +
    (tipo === 'NOVO USUÁRIO' ? 'acesso ao painel do caixa' : 'uma nova senha para o painel do caixa') + ' em ' + fmt(agora()) + '.</p>' +
    '<p>A senha escolhida fica protegida e não aparece neste e-mail. Abra o pedido para aprovar ou negar:</p>' +
    '<p><a href="' + link + '" style="display:inline-block;background:#F07F00;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir pedido</a></p>' +
    '<p style="color:#5B6B85;font-size:13px">Se você não reconhece este pedido, abra e toque em Negar.</p></div>';
  MailApp.sendEmail({ to: cfgValor('EMAIL_APROVACAO'), subject: 'Resgate de banho: ' + tipo.toLowerCase() + ' de ' + nome, htmlBody: html, name: 'Resgate de banho' });
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function paginaDecisao(id, t) {
  const raw = PropertiesService.getScriptProperties().getProperty('SOL_' + id);
  const base = '<meta name="viewport" content="width=device-width, initial-scale=1"><div style="font-family:Arial,sans-serif;max-width:520px;margin:40px auto;padding:0 20px;color:#14213D">';
  if (!raw) return base + '<h2>Este pedido já foi decidido ou não existe.</h2></div>';
  const s = JSON.parse(raw);
  if (s.token !== t) return base + '<h2>Link inválido.</h2></div>';
  return base + '<h2 style="color:#0A3A8C">' + esc(s.tipo === 'NOVO USUÁRIO' ? 'Novo usuário' : 'Nova senha') + '</h2>' +
    '<p><b>' + esc(s.nome) + '</b> · usuário <b>' + esc(s.usuario) + '</b><br>Pedido em ' + esc(s.em) + '</p>' +
    '<p><button id="s" style="font-size:17px;padding:12px 24px;background:#1E8E4E;color:#fff;border:0;border-radius:8px">Aprovar</button> ' +
    '<button id="n" style="font-size:17px;padding:12px 24px;background:#C62828;color:#fff;border:0;border-radius:8px">Negar</button></p>' +
    '<p id="r" style="font-size:17px;font-weight:bold"></p></div>' +
    '<script>function d(a){document.getElementById("s").disabled=document.getElementById("n").disabled=true;document.getElementById("r").textContent="Registrando...";' +
    'google.script.run.withSuccessHandler(function(m){document.getElementById("r").textContent=m;}).withFailureHandler(function(e){document.getElementById("r").textContent="Erro: "+e.message;})' +
    '.decidirSolicitacao(' + JSON.stringify(id) + ',' + JSON.stringify(t) + ',a);}' +
    'document.getElementById("s").onclick=function(){d(true)};document.getElementById("n").onclick=function(){d(false)};</script>';
}

// chamada pelo botão da página de decisão (roda como o dono da planilha)
function decidirSolicitacao(id, t, aprovar) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty('SOL_' + id);
    if (!raw) return 'Este pedido já foi decidido.';
    const s = JSON.parse(raw);
    if (s.token !== t) return 'Link inválido.';
    if (aprovar) {
      const us = aba('Usuarios'); const l = linhaPorId(us, s.usuario);
      if (l) { us.getRange(l, 3).setValue(s.hash); us.getRange(l, 4).setValue('ATIVO'); us.getRange(l, 6).setValue(fmt(agora())); }
      else us.appendRow([s.usuario, s.nome, s.hash, 'ATIVO', fmt(agora()), fmt(agora()), '', 'CAIXA', '']);
      encerrarSessoes(o => o.u === s.usuario);
    }
    const sh = aba('Solicitacoes'); const sl = linhaPorId(sh, id);
    if (sl) { sh.getRange(sl, 5).setValue(aprovar ? 'APROVADA' : 'NEGADA'); sh.getRange(sl, 7).setValue(fmt(agora())); }
    props.deleteProperty('SOL_' + id);
    return aprovar ? 'Aprovado. ' + s.nome + ' já pode entrar com a nova senha.' : 'Negado. Nada foi alterado para ' + s.nome + '.';
  } finally { lock.releaseLock(); }
}

// ------------------------------------------------------------------ login do EVO de cada caixa

// ================================================================ v2.23.0: REGRA DE ABERTURA DO CAIXA
// Quem abre o caixa do banho depois do início do seu turno + tolerância recebe os resgates (concluídos e ainda sem OPNF)
// que caíram em outro caixa aberto desde o início do seu turno. O caixa de origem vê esses resgates como "migrados" (não entram na OPNF dele).
// Padrão: ligada só no Escada BR (as filiais ligam em Gestão). Início do turno: o digitado em Gestão ou o do Parciais (código do funcionário).
function regraAbertura() {
  let o = null; try { o = JSON.parse(cfgValor('REGRA_ABERTURA') || 'null'); } catch (e) {}
  if (!o) o = { ativo: /escada/i.test(cfgValor('POSTO') || ''), tolerancia: 30, horarios: {} };
  const tol = Number(o.tolerancia) >= 0 ? Number(o.tolerancia) : 30;
  return { ativo: !!o.ativo, tolerancia: tol, horarios: o.horarios || {}, alterado: o.alterado || '',
           perguntar: o.perguntar !== false, perguntarApos: Number(o.perguntarApos) >= 0 ? Number(o.perguntarApos) : Math.max(0, tol - 15) };
}
function inicioDoCaixa(usuario) {
  const us = aba('Usuarios'), l = linhaPorId(us, usuario); if (!l) return { codFunc: '', parciais: '' };
  const iCod = ABAS.Usuarios.indexOf('Código funcionário');
  const cod = iCod >= 0 ? String(us.getRange(l, iCod + 1).getValue() || '').trim() : '';
  let lista = []; try { lista = JSON.parse(cfgValor('COLABORADORES') || '[]'); } catch (e) {}
  const k = cod ? lista.find(x => String(x.cod) === cod) : null;
  return { codFunc: cod, parciais: k && k.ini ? k.ini : '', colab: k || null };
}
function aplicarRegraAbertura(turnoNovo, operador, nome) {
  const RG = regraAbertura(); if (!RG.ativo || !operador) return null;
  const hhmm = RG.horarios[operador] || inicioDoCaixa(operador).parciais; if (!hhmm) return null;
  const ag = agora(), ini = new Date(ag); ini.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)), 0, 0);
  if (ini.getTime() - ag.getTime() > 3 * 3600000) ini.setDate(ini.getDate() - 1);   // turno da noite: o início foi ontem
  const atraso = Math.round((ag.getTime() - ini.getTime()) / 60000);
  if (atraso <= RG.tolerancia || atraso > 12 * 60) return null;                     // abriu em dia (ou fora do turno)
  { const pk = 'ABAV_' + operador + '_' + isoDia(ini).replace(/-/g, ''); let dv = null; try { dv = JSON.parse(PropertiesService.getScriptProperties().getProperty(pk) || 'null'); } catch (e) {}
    if (dv && dv.r === 'nao') return { qtd: 0, dispensado: true, inicio: hhmm, atraso, tolerancia: RG.tolerancia, quem: dv.quem || '' }; }
  const outros = turnosAbertos().filter(t => t.id !== turnoNovo); if (!outros.length) return null;
  const nomeDe = {}; outros.forEach(t => nomeDe[t.id] = t.caixa || t.operador || '');
  const sh = aba('Resgates'), n = sh.getLastRow(); if (n < 2) return null;
  const k = Math.min(1500, n - 1), base = n - k + 1, v = sh.getRange(base, 1, k, ABAS.Resgates.length).getDisplayValues();
  const dt = x => { const m = /(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)/.exec(x || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) : null; };
  const pr = PropertiesService.getScriptProperties(), entrada = [], saidaPor = {};
  v.forEach((r, i) => {
    const tur = String(r[R['Turno'] - 1] || ''); if (!nomeDe.hasOwnProperty(tur)) return;
    if (r[R['Status'] - 1] !== 'CONCLUIDO' || String(r[R['Lote'] - 1] || '').trim() || String(r[R['OPNF'] - 1] || '').trim()) return;
    const h = dt(r[R['Data/hora'] - 1]); if (!h || h < ini) return;
    sh.getRange(base + i, R['Turno']).setValue(turnoNovo);
    const item = { id: r[0], hora: r[R['Data/hora'] - 1], codigo: r[R['Código resgate'] - 1] || '', ticket: r[R['Ticket EVO'] - 1] || '', qtd: Number(r[R['Qtd fichas'] - 1]) || 1 };
    entrada.push(Object.assign({ de: tur, deNome: nomeDe[tur] }, item));
    (saidaPor[tur] = saidaPor[tur] || []).push(Object.assign({ para: turnoNovo, paraNome: nome }, item));
  });
  const info = { inicio: hhmm, tolerancia: RG.tolerancia, atraso, em: fmt(ag) };
  pr.setProperty('MIG_IN_' + turnoNovo, JSON.stringify(Object.assign({ itens: entrada }, info)).slice(0, 9000));
  Object.keys(saidaPor).forEach(tur => { let ant = { itens: [] }; try { ant = JSON.parse(pr.getProperty('MIG_OUT_' + tur) || '{"itens":[]}'); } catch (e) {}
    ant.itens = ant.itens.concat(saidaPor[tur]); pr.setProperty('MIG_OUT_' + tur, JSON.stringify(ant).slice(0, 9000)); });
  return { qtd: entrada.length, inicio: hhmm, atraso, tolerancia: RG.tolerancia, de: [...new Set(entrada.map(x => x.deNome))].join(', ') };
}
// ---- v2.24.0: pergunta no Teams quando o caixa ainda não abriu
function isoDia(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function urlServidor() { return cfgValor('SERVIDOR_URL') || ScriptApp.getService().getUrl(); }
// mesma conta do Parciais: diario, par, impar, 5x2, lista (folgas do mês), 12x36/6x1/6x2 (ciclo a partir da base)
function escalaNoDia(k, d) {
  const L = (k && k.escalas && k.escalas.length ? k.escalas : [{ desde: '', tipo: (k && k.escala) || 'diario', base: '' }]).filter(e => !e.desde || e.desde <= d).sort((a, b) => (a.desde || '') < (b.desde || '') ? -1 : 1);
  return L[L.length - 1] || { tipo: 'diario' };
}
function trabalhaNoDia(k, d) {
  const e = escalaNoDia(k, d), t = e.tipo || 'diario'; if (t === 'diario') return true;
  const dia = +d.slice(8); if (t === 'lista') return !(e.folgas || []).includes(dia);
  if (t === 'par') return dia % 2 === 0; if (t === 'impar') return dia % 2 === 1;
  if (t === '5x2') { const ds = new Date(d + 'T12:00:00').getDay(); return ds >= 1 && ds <= 5; }
  const c = { '12x36': [2, 1], '6x1': [7, 6], '6x2': [8, 6] }[t]; if (!c || !e.base) return true;
  const n = Math.round((new Date(d + 'T12:00:00') - new Date(e.base + 'T12:00:00')) / 864e5); return ((n % c[0]) + c[0]) % c[0] < c[1];
}
function nomeEscala(k, d) { const t = escalaNoDia(k, d).tipo || 'diario'; return ({ diario: 'todos os dias', par: 'dias pares', impar: 'dias ímpares', '12x36': '12x36', '6x1': '6x1', '6x2': '6x2', '5x2': 'seg a sex', lista: 'folgas do mês' })[t] || t; }
function inicioTurnoDe(hhmm, ag) { const ini = new Date(ag); ini.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)), 0, 0); if (ini.getTime() - ag.getTime() > 3 * 3600000) ini.setDate(ini.getDate() - 1); return ini; }
// chamada pelo robô (no máximo 1x por minuto): quem passou do "perguntar depois de" sem abrir o caixa gera uma pergunta (1 por caixa por dia)
function verificarAberturas(forcar) {
  const c = CacheService.getScriptCache();
  if (!forcar) { if (c.get('ab_chk')) return []; c.put('ab_chk', '1', 300); }
  const RG = regraAbertura(); if (!RG.ativo) return [];
  const ag = agora(), pr = PropertiesService.getScriptProperties();
  // colaboradores do Parciais atualizados 1x por dia (escala e horário)
  // v2.24.2: importação diária do Parciais saiu do robô (deixava lento); conferência a cada 5 min
  if (!RG.perguntar) return [];
  const us = aba('Usuarios'), n = us.getLastRow(); if (n < 2) return [];
  const uv = us.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues();
  const iPerfil = ABAS.Usuarios.indexOf('Perfil'), iStatus = ABAS.Usuarios.indexOf('Status');
  // última abertura de cada caixa (últimas 300 linhas de Turnos)
  const ts = aba('Turnos'), tn = ts.getLastRow(), ult = {};
  const dataDe = v => v instanceof Date ? v : (m => m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) : null)(/(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)/.exec(String(v || '')));
  if (tn > 1) { const k = Math.min(300, tn - 1); ts.getRange(tn - k + 1, 1, k, ABAS.Turnos.length).getValues().forEach(v => {
    const op = String(v[T['Operador (usuário)'] - 1] || ''); const d = dataDe(v[3]); if (op && d && (!ult[op] || d > ult[op])) ult[op] = d; }); }
  const enviados = [], abertosAgora = turnosAbertos().map(t => t.operador);
  uv.filter(u => u[0] && String(u[iStatus]) === 'ATIVO' && String(u[iPerfil] || 'CAIXA') === 'CAIXA').forEach(u => {
    const usuario = String(u[0]), info = inicioDoCaixa(usuario), hhmm = RG.horarios[usuario] || info.parciais; if (!hhmm) return;
    const ini = inicioTurnoDe(hhmm, ag), min = (ag.getTime() - ini.getTime()) / 60000;
    if (min < RG.perguntarApos || min >= RG.tolerancia - 1) return;                        // fora da janela da pergunta
    if (info.colab && !trabalhaNoDia(info.colab, isoDia(ini))) return;                    // folga pela escala do Parciais
    if (ult[usuario] && ult[usuario].getTime() >= ini.getTime() - 3 * 3600000) return;    // já abriu neste turno
    if (abertosAgora.indexOf(usuario) >= 0) return;                                       // caixa aberto
    const key = 'ABAV_' + usuario + '_' + isoDia(ini).replace(/-/g, ''); if (pr.getProperty(key)) return;
    const prazo = new Date(ini.getTime() + (RG.tolerancia - 1) * 60000), token = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const reg = { t: token, u: usuario, nome: String(u[1]), ini: hhmm, data: isoDia(ini), prazoMs: prazo.getTime(), prazo: Utilities.formatDate(prazo, Session.getScriptTimeZone(), 'HH:mm'), env: fmt(ag), tol: RG.tolerancia };
    pr.setProperty(key, JSON.stringify(reg));
    const r = enviarPerguntaAbertura({ nome: reg.nome, ini: hhmm, prazo: reg.prazo, min: Math.floor(min), link: urlServidor() + '?acao=abertura&k=' + encodeURIComponent(key) + '&t=' + token });
    reg.canal = r.canal || ''; reg.envio = r.ok ? 'ok' : (r.erro || 'falhou'); pr.setProperty(key, JSON.stringify(reg)); enviados.push(reg);
  });
  return enviados;
}
function enviarPerguntaAbertura(o, teste) {
  const posto = cfgValor('POSTO') || '';
  const linhas = [(teste ? 'TESTE · ' : '') + '⏰ Caixa banho ainda não aberto · ' + posto,
    o.nome + ' começou às ' + o.ini + ' e ainda não abriu o caixa banho' + (o.min ? ' (' + o.min + ' min)' : '') + '.',
    'Aplicar a regra de tolerância? Os resgates sem OPNF desde ' + o.ini + ' que foram para outro caixa passam para o caixa de ' + o.nome + ' quando abrir.',
    'Sem resposta até ' + o.prazo + ', a regra será aplicada.'];
  const hook = cfgValor('ABERTURA_WEBHOOK') || cfgValor('TEAMS_WEBHOOK');
  if (hook) {
    const card = { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: { type: 'AdaptiveCard', version: '1.4', $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      body: linhas.map((t, i) => ({ type: 'TextBlock', text: t, wrap: true, weight: i === 0 ? 'Bolder' : 'Default', spacing: i ? 'Small' : 'None' })),
      actions: [{ type: 'Action.OpenUrl', title: 'Responder: aplicar sim ou não', url: o.link }] } }] };
    try { const r = UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(card) });
      const cd = r.getResponseCode(); if (cd >= 200 && cd < 300) return { ok: true, canal: 'teams' };
      if (!cfgValor('EMAIL_APROVACAO') && !cfgValor('EMAIL_ERROS')) return { ok: false, canal: 'teams', erro: 'Teams respondeu ' + cd }; } catch (e) {}
  }
  const para = cfgValor('EMAIL_APROVACAO') || cfgValor('EMAIL_ERROS');
  if (!para) return { ok: false, erro: 'Sem Teams e sem e-mail configurados.' };
  try { MailApp.sendEmail(para, linhas[0], linhas.slice(1).join('\n\n') + '\n\nResponder: ' + o.link); return { ok: true, canal: 'email' }; } catch (e) { return { ok: false, canal: 'email', erro: String(e.message || e) }; }
}
function paginaAbertura(k, t) {
  const base = '<meta name="viewport" content="width=device-width, initial-scale=1"><div style="font-family:Arial,sans-serif;max-width:520px;margin:40px auto;padding:0 20px;color:#14213D">';
  let s = null; try { s = JSON.parse(PropertiesService.getScriptProperties().getProperty(String(k || '').slice(0, 80)) || 'null'); } catch (e) {}
  if (!s || s.t !== t) return base + '<h2>Link inválido ou vencido.</h2></div>';
  const cab = '<h2 style="color:#0A3A8C">Caixa banho · ' + esc(s.nome) + '</h2><p>Turno começou às <b>' + esc(s.ini) + '</b> (' + esc(s.data.split('-').reverse().join('/')) + '). Tolerância: ' + esc(s.tol) + ' min.</p>';
  if (s.r) return base + cab + '<p style="font-size:18px"><b>Já respondido: ' + (s.r === 'nao' ? 'NÃO aplicar' : 'aplicar') + '</b> (' + esc(s.quando || '') + ').</p></div>';
  if (Date.now() > s.prazoMs) return base + cab + '<p style="font-size:18px"><b>Prazo encerrado às ' + esc(s.prazo) + ': a regra será aplicada</b> quando o caixa abrir.</p></div>';
  return base + cab + '<p>Aplicar a regra? Os resgates sem OPNF desde ' + esc(s.ini) + ' que foram para outro caixa passam para o caixa de ' + esc(s.nome) + ' quando ele abrir. Sem resposta até <b>' + esc(s.prazo) + '</b>, a regra é aplicada.</p>' +
    '<p><button id="s" style="font-size:17px;padding:12px 24px;background:#1E8E4E;color:#fff;border:0;border-radius:8px">Sim, aplicar</button> ' +
    '<button id="n" style="font-size:17px;padding:12px 24px;background:#C62828;color:#fff;border:0;border-radius:8px">Não aplicar</button></p><p id="r" style="font-size:17px;font-weight:bold"></p></div>' +
    '<script>function d(a){document.getElementById("s").disabled=document.getElementById("n").disabled=true;document.getElementById("r").textContent="Registrando...";' +
    'google.script.run.withSuccessHandler(function(m){document.getElementById("r").textContent=m;}).withFailureHandler(function(e){document.getElementById("r").textContent="Erro: "+e.message;})' +
    '.decidirAbertura(' + JSON.stringify(k) + ',' + JSON.stringify(t) + ',a);}document.getElementById("s").onclick=function(){d(true)};document.getElementById("n").onclick=function(){d(false)};</script>';
}
// chamada pelo botão da página (roda como o dono da planilha)
function decidirAbertura(k, t, aplicar) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const pr = PropertiesService.getScriptProperties(); let s = null; try { s = JSON.parse(pr.getProperty(String(k || '').slice(0, 80)) || 'null'); } catch (e) {}
    if (!s || s.t !== t) return 'Link inválido.';
    if (s.r) return 'Já respondido: ' + (s.r === 'nao' ? 'NÃO aplicar.' : 'aplicar.');
    if (Date.now() > s.prazoMs) return 'Prazo encerrado às ' + s.prazo + ': a regra será aplicada.';
    s.r = aplicar ? 'sim' : 'nao'; s.quando = fmt(agora()); let quem = ''; try { quem = Session.getActiveUser().getEmail(); } catch (e) {} s.quem = quem;
    pr.setProperty(String(k).slice(0, 80), JSON.stringify(s));
    return aplicar ? 'Registrado: a regra será aplicada quando ' + s.nome + ' abrir o caixa.' : 'Registrado: NÃO aplicar hoje. Quando ' + s.nome + ' abrir, os resgates ficam onde estão.';
  } finally { lock.releaseLock(); }
}
function migracaoDoTurno(turnoId) {
  const pr = PropertiesService.getScriptProperties(); let e = null, s = null;
  try { e = JSON.parse(pr.getProperty('MIG_IN_' + turnoId) || 'null'); } catch (x) {}
  try { s = JSON.parse(pr.getProperty('MIG_OUT_' + turnoId) || 'null'); } catch (x) {}
  const ent = e ? e.itens || [] : [], sai = s ? s.itens || [] : [];
  return { entrada: ent, saida: sai, inicio: e ? e.inicio : '', tolerancia: e ? e.tolerancia : '', atraso: e ? e.atraso : '',
           de: [...new Set(ent.map(x => x.deNome))].join(', '), para: [...new Set(sai.map(x => x.paraNome))].join(', ') };
}

// ================================================================ v2.22.0: ECONOMIA DE PAPEL E USO DO APP
// Medidas (cm) editáveis no painel (Config BENEFICIO_PARAMS). Padrões até o José medir no posto.
const PARAMS_ECO = { cmClub: 12, cmVia: 9, cmOpnf: 15, cmOpnfItem: 1, cmRel: 25, precoMetro: 0.18, minSemApp: 3, minComApp: 0.5 };
function limparParamsEco(o) { const r = {}; Object.keys(PARAMS_ECO).forEach(k => { const v = Number(String(o && o[k] !== undefined ? o[k] : PARAMS_ECO[k]).replace(',', '.')); r[k] = isNaN(v) || v < 0 ? PARAMS_ECO[k] : Math.min(v, 1000); }); return r; }
function paramsEco() { let o = {}; try { o = JSON.parse(cfgValor('BENEFICIO_PARAMS') || '{}'); } catch (e) {} return limparParamsEco(Object.assign({}, PARAMS_ECO, o)); }
function economiaExterna(p) {
  const k = PropertiesService.getScriptProperties().getProperty('ECONOMIA_CHAVE');
  if (!k || String(p.chave || '') !== k) return erro('Chave do Banho inválida. Confira em Parciais › Ajustes › Banho.');
  return economiaDados(p.de, p.ate);
}
/* v2.24.1 (21/12/2026): Parciais › Relatórios › "Banho: OPNF e caixas" (mesma chave da economia).
   opnf: uma linha por OPNF (resgates do app; fichas pagas marcadas), com caixa, quem abriu e quantidade.
   turnos: abertura × início do turno do operador (Gestão ou Parciais), atraso em minutos e resgates migrados (entrada/saída). Sem CPF e sem cliente. */
// 2.32.0: login dos apps do posto (opcional). O Parciais confirma de quem é a sessão do painel; sem a chave ou com a conexão desligada, não responde
function luLigado() { const v = abasCaixaCfg().lu; return v == null ? !!PropertiesService.getScriptProperties().getProperty('ECONOMIA_CHAVE') : v; }
function usuarioLinha(u) { const sh = aba('Usuarios'), l = linhaPorId(sh, u); return l ? sh.getRange(l, 1, 1, ABAS.Usuarios.length).getValues()[0] : null; }
function quemExterna(p) {
  const k = PropertiesService.getScriptProperties().getProperty('ECONOMIA_CHAVE');
  if (!k || String(p.chave || '') !== k) return erro('Chave do Banho inválida.');
  if (!luLigado()) return erro('A conexão com o login dos apps está desligada nas Configurações do posto.');
  const s = lerSessao(String(p.sessao || '')); if (!s || s.a || s.p === 'TOTEM' || s.p === 'AUDITOR') return erro('Sessão do Banho sem login de caixa.');
  const v = usuarioLinha(s.u); if (!v || v[3] !== 'ATIVO') return erro('Usuário bloqueado no Banho.');
  return { ok: true, usuario: String(v[0]), nome: String(v[1]), cod: String(v[U['Código funcionário'] - 1] || '').trim() };
}
/** Entrar no painel com o código e o PIN dos apps: o navegador faz o login no Parciais e manda só a sessão; aqui ela é conferida no servidor do Parciais. */
function urlParciais() { const c = CacheService.getScriptCache(); let u = c.get('url_parciais'); if (u) return u; u = (UrlFetchApp.fetch('https://apoio-escada.github.io/parciais-venda/config.js?t=' + Date.now(), { muteHttpExceptions: true }).getContentText().match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/) || [])[0] || ''; if (u) c.put('url_parciais', u, 21600); return u; }
function nomesDe(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length > 2); }
function mesmaPessoa(a, b) { const x = nomesDe(a), y = nomesDe(b); return x.length > 1 && y.length > 1 && x[0] === y[0] && x.slice(1).some(z => y.slice(1).indexOf(z) >= 0); }
function acessoApps(p) {
  if (!luLigado()) return erro('Entrar com o código dos apps está desligado neste posto. Use o usuário do Banho.');
  const tok = String(p.tok || ''); if (!/^U[0-9a-f]{40}$/.test(tok)) return erro('Login inválido. Tente de novo.');
  const url = urlParciais(); let j = null; try { j = JSON.parse(UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ action: 'luSessao', tok: tok }), muteHttpExceptions: true }).getContentText()); } catch (e) { }
  const pe = j && j.ok && j.pessoa; if (!pe) return erro('Não consegui confirmar o seu login. Tente de novo ou use o usuário do Banho.');
  if (pe.admin) return erro('O administrador entra com o usuário do Banho.');
  const sh = aba('Usuarios'), n = sh.getLastRow(), L = n > 1 ? sh.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues() : [], iC = U['Código funcionário'] - 1, iP = U['Perfil'] - 1;
  let i = L.findIndex(v => String(v[iC]).trim().toLowerCase() === String(pe.codigo).toLowerCase());
  if (i < 0) { const c = L.map((v, q) => q).filter(q => !String(L[q][iC]).trim() && L[q][3] === 'ATIVO' && (L[q][iP] || 'CAIXA') === 'CAIXA' && mesmaPessoa(L[q][1], pe.nome)); if (c.length === 1) { i = c[0]; sh.getRange(i + 2, iC + 1).setValue(String(pe.codigo)); } }   // achou pelo nome, sem dúvida: guarda o código
  if (i < 0) return erro('O código ' + pe.codigo + ' ainda não está no cadastro do Banho. Entre com o usuário do Banho ou peça ao líder para pôr o código no seu usuário.');
  const v = L[i]; if (v[3] !== 'ATIVO') return erro('Usuário bloqueado. Fale com o gerente.'); if ((v[iP] || 'CAIXA') !== 'CAIXA') return erro('Este usuário entra com a senha do Banho.');
  sh.getRange(i + 2, 7).setValue(fmt(agora())); encerrarSessoes();
  return { ok: true, sessao: criarSessao({ usuario: String(v[0]), nome: String(v[1]), perfil: 'CAIXA' }), usuario: String(v[0]), nome: String(v[1]), admin: false, perfil: 'CAIXA', codFunc: String(pe.codigo) };
}
function opnfExterna(p) {
  const k = PropertiesService.getScriptProperties().getProperty('ECONOMIA_CHAVE');
  if (!k || String(p.chave || '') !== k) return erro('Chave do Banho inválida. Confira em Parciais › Ajustes › Banho.');
  const de = String(p.de || '0000'), ate = String(p.ate || '9999');
  const ymd = x => { const m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(String(x || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
  const ler = (nome, n) => { const sh = aba(nome); return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, n).getDisplayValues(); };
  const tv = ler('Turnos', ABAS.Turnos.length), rv = ler('Resgates', ABAS.Resgates.length), TI = {};
  tv.forEach(t => TI[t[0]] = { caixa: t[T['Caixa'] - 1] || '', op: t[T['Operador (usuário)'] - 1] || '', nome: t[T['Aberto por'] - 1] || t[T['Operador (usuário)'] - 1] || '' });
  const O = {};
  rv.forEach(r => { const op = String(r[R['OPNF'] - 1] || '').trim(); if (!op || r[R['Status'] - 1] !== 'CONCLUIDO') return;
    const tur = String(r[R['Turno'] - 1] || ''), paga = tur.indexOf('PAGO:') === 0, ti = TI[tur.replace(/^(REF|PAGO):/, '')] || {};
    const k2 = op + '|' + (paga ? 'P' : 'R'), d = ymd(r[R['Data/hora'] - 1]);
    const o = O[k2] = O[k2] || { opnf: op, paga, d, hora: String(r[R['Data/hora'] - 1]).slice(11, 16), caixa: ti.caixa || '', op: ti.op || '', nome: ti.nome || '', qtd: 0, tipo: r[R['Tipo'] - 1] || 'banho' };
    o.qtd += Number(r[R['Qtd fichas'] - 1]) || 1; if (d && d < o.d) o.d = d; });
  const FP = fichasPagasConfig(), RG = regraAbertura(), PP = PropertiesService.getScriptProperties().getProperties(), turnos = [], IC = {}, CF = {}; ler('Usuarios', ABAS.Usuarios.length).forEach(v => { CF[v[0]] = String(v[U['Código funcionário'] - 1] || '').trim(); });   // 2.24.2: uma leitura só (antes lia Usuarios e as propriedades a cada turno)
  const ini = op => { if (!(op in IC)) IC[op] = RG.horarios[op] || (op ? inicioDoCaixa(op).parciais : '') || ''; return IC[op]; };
  tv.forEach(t => { const ab = String(t[T['Abertura'] - 1] || ''), d = ymd(ab); if (!d || d < de || d > ate) return;
    const op = t[T['Operador (usuário)'] - 1] || '', hhmm = ini(op);
    let atraso = null; if (hhmm && /^\d\d:\d\d/.test(ab.slice(11, 16))) { const am = (+ab.slice(11, 13)) * 60 + (+ab.slice(14, 16)), im = (+hhmm.slice(0, 2)) * 60 + (+hhmm.slice(3, 5)); let x = am - im; if (x < -12 * 60) x += 1440; if (x > 12 * 60) x -= 1440; atraso = x; }
    let mi = null, mo = null; try { mi = JSON.parse(PP['MIG_IN_' + t[0]] || 'null'); } catch (e) {} try { mo = JSON.parse(PP['MIG_OUT_' + t[0]] || 'null'); } catch (e) {}
    turnos.push({ id: t[0], d, abertura: ab.slice(11, 16), fechamento: String(t[T['Fechamento'] - 1] || '').slice(11, 16), caixa: t[T['Caixa'] - 1] || '', op, cod: CF[op] || '', nome: t[T['Aberto por'] - 1] || op, inicio: hhmm, atraso, evo: evoDoTurno(t, PP, FP),
      migIn: mi && mi.itens ? mi.itens.reduce((a, x) => a + (x.qtd || 1), 0) : 0, migOut: mo && mo.itens ? mo.itens.reduce((a, x) => a + (x.qtd || 1), 0) : 0, qtd: Number(t[T['Qtd resgates'] - 1]) || 0 }); });
  return { ok: true, posto: cfgValor('POSTO'), de, ate, tolerancia: RG.tolerancia, regraAtiva: RG.ativo,
    opnf: Object.keys(O).map(x => O[x]).filter(o => o.d >= de && o.d <= ate).sort((a, b) => (a.d + a.hora).localeCompare(b.d + b.hora)), turnos, geradoEm: fmt(agora()) };
}
/* v2.30.0: total do papel de fechamento do EVO por tipo de ficha. null = o robô não leu e ninguém informou no painel */
function evoDoTurno(t, PP, FP) {
  const q = String(t[T['Qtd EVO (B.PICHILAUMAIS)'] - 1] || '').trim(); let pg = null; try { pg = JSON.parse(PP['EVOPAGAS_' + t[0]] || 'null'); } catch (e) {}
  return { pichilau: q === '' || isNaN(Number(q)) ? null : Number(q), manual: !!(PP['EVOMAN_' + t[0]] || PP['EVOPAGASMAN_' + t[0]]),
    pagas: FP.map(f => ({ nome: f.nome, valor: f.valor, evo: pg && pg[f.botaoEvo] !== undefined && pg[f.botaoEvo] !== null && !isNaN(Number(pg[f.botaoEvo])) ? Number(pg[f.botaoEvo]) : null })) };
}
// linhas por dia e caixa (sem CPF, sem nome de cliente)
function economiaDados(de, ate) {
  de = String(de || '0000'); ate = String(ate || '9999');
  const ymd = x => { const m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(String(x || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
  const dentro = d => d && d >= de && d <= ate;
  const ler = (nome, n) => { const sh = aba(nome); return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, n).getDisplayValues(); };
  const tv = ler('Turnos', ABAS.Turnos.length), rv = ler('Resgates', ABAS.Resgates.length), lv = ler('Lotes', 7);
  const caixaDe = {}; tv.forEach(t => caixaDe[t[0]] = t[T['Caixa'] - 1] || '—');
  const linhas = {}, horas = Array(24).fill(0), semana = Array(7).fill(0), roboTurno = {};
  const L = (d, cx) => linhas[d + '|' + cx] = linhas[d + '|' + cx] || { d, cx, app: 0, ref: 0, pagas: 0, ext: 0, cancel: 0, erros: 0, ok: 0, comLote: 0, lotes: 0, itensLote: 0, turnos: 0 };
  rv.forEach(r => {
    const turno = String(r[R['Turno'] - 1] || ''), st = r[R['Status'] - 1], tipo = r[R['Tipo'] - 1] || 'banho', q = Number(r[R['Qtd fichas'] - 1]) || 1;
    const paga = turno.indexOf('PAGO:') === 0, cx = caixaDe[turno.replace(/^(REF|PAGO):/, '')] || '—';
    if (st === 'CONCLUIDO' && tipo === 'banho' && !paga) roboTurno[turno] = (roboTurno[turno] || 0) + q;
    const d = ymd(r[R['Data/hora'] - 1]); if (!dentro(d)) return;
    const o = L(d, cx);
    if (st === 'CONCLUIDO') {
      if (paga) o.pagas += q; else if (tipo === 'banho') o.app += q; else o.ref += q;
      if (!paga) { const h = Number(String(r[R['Data/hora'] - 1]).slice(11, 13)); if (h >= 0 && h < 24) horas[h] += q;
        const dt = new Date(d + 'T12:00:00'); semana[dt.getDay()] += q; }
      if (r[R['OK caixa'] - 1] === 'TRUE' || r[R['OK caixa'] - 1] === true || r[R['OK caixa'] - 1] === 'VERDADEIRO') o.ok++;
      if (r[R['Lote'] - 1]) o.comLote++;
    } else if (st === 'CANCELADO') o.cancel++;
    else if (st === 'ERRO' || st === 'VERIFICAR') { if (!/PONTOS|CPF|NASC|CADASTR|DADOS/i.test(String(r[R['Etapa'] - 1] || ''))) o.erros++; }
  });
  tv.forEach(t => {
    const d = ymd(t[T['Abertura'] - 1]); if (!dentro(d)) return;
    const o = L(d, t[T['Caixa'] - 1] || '—'); o.turnos++;
    const ev = String(t[T['Qtd EVO (B.PICHILAUMAIS)'] - 1]);
    if (ev !== '' && !isNaN(Number(ev))) o.ext += Math.max(0, Number(ev) - (roboTurno[t[0]] || 0));
  });
  lv.forEach(l => { const d = ymd(l[2]); if (!dentro(d)) return; const o = L(d, caixaDe[l[1]] || l[3] || '—'); o.lotes++; o.itensLote += Number(l[4]) || 0; });
  return { ok: true, posto: cfgValor('POSTO'), de, ate, linhas: Object.keys(linhas).sort().map(k => linhas[k]), horas, semana, params: paramsEco(), geradoEm: fmt(agora()) };
}

// v2.22.0: telas de espera do totem (consulta e resgate): cronômetro regressivo e imagens/vídeos, ajustados no caixa
const ESPERA_PADRAO = { consulta: { seg: 25, titulo: 'Consultando seus pontos', texto: 'Estamos buscando seus dados no Pichilau+.', midias: [] },
                        resgate: { seg: 45, titulo: 'Gerando sua senha', texto: 'Aguarde aqui, leva menos de um minuto.', midias: [] }, trocaSeg: 7 };
function limparEspera(o) {
  o = o && typeof o === 'object' ? o : {};
  const m = x => ({ tipo: ['img', 'video', 'youtube'].indexOf(x && x.tipo) >= 0 ? x.tipo : 'img', url: String((x && x.url) || '').slice(0, 500), seg: Math.min(120, Math.max(0, Math.floor(Number(x && x.seg) || 0))), nome: String((x && x.nome) || '').slice(0, 80) });
  const et = (x, pad) => { x = x && typeof x === 'object' ? x : {}; return { segModo: x.segModo === 'fixo' ? 'fixo' : 'auto', seg: Math.min(300, Math.max(5, Math.floor(Number(x.seg) || pad.seg))), titulo: String(x.titulo || pad.titulo).slice(0, 80), texto: String(x.texto === undefined ? pad.texto : x.texto).slice(0, 160),
    midias: (Array.isArray(x.midias) ? x.midias : []).map(m).filter(y => /^https:\/\//.test(y.url)).slice(0, 12) }; };
  return { propaganda: o.propaganda === true, consulta: et(o.consulta, ESPERA_PADRAO.consulta), resgate: et(o.resgate, ESPERA_PADRAO.resgate), trocaSeg: Math.min(60, Math.max(3, Math.floor(Number(o.trocaSeg) || ESPERA_PADRAO.trocaSeg))) };
}
// v2.22.1: tempo médio real (s) da consulta e do resgate; o cronômetro automático = média + 10 s
function mediasTempo() {
  const c = CacheService.getScriptCache(), hit = c.get('mediasTempo'); if (hit) return JSON.parse(hit);
  let consulta = null, resgate = null;
  try { const q = JSON.parse(PropertiesService.getScriptProperties().getProperty('TEMPOS_CONSULTA') || '[]'); if (q.length >= 3) consulta = Math.round(q.reduce((t, x) => t + x, 0) / q.length); } catch (e) {}
  try {
    const sh = aba('Resgates'), n = sh.getLastRow();
    if (n > 1) {
      const k = Math.min(200, n - 1), v = sh.getRange(n - k + 1, 1, k, ABAS.Resgates.length).getDisplayValues(), t = [];
      v.forEach(r => { if (r[R['Status'] - 1] !== 'CONCLUIDO' || String(r[R['Turno'] - 1]).indexOf('PAGO:') === 0) return; const m = /Tempo (\d+)s/.exec(r[R['Mensagem'] - 1] || ''); if (m && +m[1] > 3 && +m[1] < 300) t.push(+m[1]); });
      const u = t.slice(-60); if (u.length >= 3) { u.sort((a, b) => a - b); const corte = u.slice(Math.floor(u.length * .05), Math.ceil(u.length * .95)); resgate = Math.round(corte.reduce((a, b) => a + b, 0) / corte.length); }
    }
  } catch (e) {}
  const o = { consulta, resgate }; c.put('mediasTempo', JSON.stringify(o), 1800); return o;
}
function salvarEspera(o) {
  const atual = (() => { try { return JSON.parse(cfgValor('TOTEM_ESPERA') || '{}'); } catch (e) { return {}; } })();
  o = o || {}; const novo = Object.assign({}, atual, o);   // só o que veio muda (ex.: só a chave da propaganda)
  ['consulta', 'resgate'].forEach(k => { if (o[k] && typeof o[k] === 'object') novo[k] = Object.assign({}, atual[k] || {}, o[k]); });
  setCfg('TOTEM_ESPERA', JSON.stringify(limparEspera(novo)));
}
function enviarMidia(p) {
  const tipo = String(p.mime || ''); if (!/^(image|video)\//.test(tipo)) return erro('Envie uma imagem (JPG, PNG, GIF, WEBP) ou um vídeo (MP4, WEBM).');
  const bytes = Utilities.base64Decode(String(p.base64 || ''));
  if (bytes.length > 24 * 1024 * 1024) return erro('Arquivo grande demais (máximo 24 MB). Para vídeos maiores, use um link do YouTube.');
  const arq = pastaMidias().createFile(Utilities.newBlob(bytes, tipo, String(p.nome || 'midia').slice(0, 80)));
  try { arq.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  const id = arq.getId(), video = /^video\//.test(tipo);
  return { ok: true, midia: { tipo: video ? 'video' : 'img', nome: arq.getName(), url: video ? 'https://drive.google.com/uc?export=download&id=' + id : 'https://lh3.googleusercontent.com/d/' + id } };
}
function abaAnotacoes() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('Anotacoes');
  if (!sh) { sh = ss.insertSheet('Anotacoes'); sh.getRange(1, 1, 1, 7).setValues([['ID', 'Data', 'Quem', 'Tipo', 'Texto', 'Situação', 'Resposta']]).setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF'); sh.setFrozenRows(1); }
  return sh;
}
function totemEspera() {
  let o = null; try { o = JSON.parse(cfgValor('TOTEM_ESPERA') || 'null'); } catch (e) {}
  const E = limparEspera(o), M = mediasTempo();
  ['consulta', 'resgate'].forEach(k => { E[k].media = M[k]; if (E[k].segModo === 'auto') E[k].seg = Math.min(300, Math.max(10, (M[k] || ESPERA_PADRAO[k].seg) + 10)); });
  return E;
}
function pastaMidias() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_MIDIAS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const pasta = DriveApp.createFolder('Resgate Banho - imagens e vídeos do totem (' + cfgValor('POSTO') + ')');
  props.setProperty('PASTA_MIDIAS', pasta.getId());
  return pasta;
}
function pastaImagens() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_IMAGENS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const pasta = DriveApp.createFolder('Resgate Banho - imagens das impressões (' + cfgValor('POSTO') + ')');
  props.setProperty('PASTA_IMAGENS', pasta.getId());
  return pasta;
}

function nomeDoUsuario(usuario) {
  const sh = aba('Usuarios'); const l = linhaPorId(sh, usuario);
  return l ? String(sh.getRange(l, U['Nome']).getValue()) : usuario;
}

// v2.20.1: texto grande na memória rápida (em pedaços de 90 mil caracteres; até ~1,8 MB)
// v2.20.2: abas do painel do caixa (ordem, tela principal e filtro inicial dos Códigos) definidas pelo auditor
const ABAS_CX = ['codigos', 'lotes', 'refeicao', 'resumo', 'comanda', 'troca', 'calc', 'obs'];
const FILTROS_CX = ['tudo', 'semlote', 'comlote', 'resolver', 'erros', 'cancelados', 'dia'];
function abasCaixaLimpo(a) {
  a = a || {};
  const ordem = (Array.isArray(a.ordem) ? a.ordem : []).map(String).filter((x, i, l) => ABAS_CX.indexOf(x) >= 0 && l.indexOf(x) === i);
  if (ordem.length && ordem.indexOf('troca') < 0) ordem.splice(ordem.indexOf('comanda') + 1, 0, 'troca');   // 2.28.0: aba nova entra ao lado da Comanda
  ABAS_CX.forEach(x => { if (ordem.indexOf(x) < 0) ordem.push(x); });
  return { ordem: ordem, principal: ABAS_CX.indexOf(String(a.principal)) >= 0 ? String(a.principal) : 'codigos',
           filtro: FILTROS_CX.indexOf(String(a.filtro)) >= 0 ? String(a.filtro) : 'semlote',
           calc: a.calc !== false, calcRede: a.calcRede !== false, cores: a.cores !== false, cheia: a.cheia !== false, janPre: a.janPre !== false, comanda: a.comanda === true || a.comanda === false ? a.comanda : null, troca: a.troca === true || a.troca === false ? a.troca : null, lu: a.lu === true || a.lu === false ? a.lu : null, fechPdv: a.fechPdv === true || a.fechPdv === false ? a.fechPdv : null,   // null = padrão do site (ligado só no posto que já tem o Fechamento)
           fechUrl: /^https:\/\/[^\s"'<>]+$/.test(String(a.fechUrl || '')) ? String(a.fechUrl).slice(0, 200) : '' };
}
function abasCaixaCfg() { let a = null; try { a = JSON.parse(cfgValor('ABAS_CAIXA') || 'null'); } catch (e) { } return abasCaixaLimpo(a); }
function colabLimpos(lista) {
  const vistos = {};
  return (Array.isArray(lista) ? lista : []).map(k => ({
    cod: String(k.cod == null ? '' : k.cod).trim().slice(0, 20), nome: String(k.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    funcao: String(k.funcao || '').trim().slice(0, 40), ini: /^\d\d:\d\d$/.test(k.ini || '') ? k.ini : '', fim: /^\d\d:\d\d$/.test(k.fim || '') ? k.fim : '',
    escala: String(k.escala || '').trim().slice(0, 20),
    escalas: (Array.isArray(k.escalas) ? k.escalas : []).slice(-12).map(e => ({ desde: /^\d{4}-\d\d-\d\d$/.test(e && e.desde || '') ? e.desde : '', tipo: String(e && e.tipo || '').slice(0, 10),
      base: /^\d{4}-\d\d-\d\d$/.test(e && e.base || '') ? e.base : '', folgas: Array.isArray(e && e.folgas) ? e.folgas.filter(n => n >= 1 && n <= 31).slice(0, 31) : undefined })) }))
    .filter(k => /^[0-9A-Za-z._-]{1,20}$/.test(k.cod) && k.nome && !vistos[k.cod] && (vistos[k.cod] = 1)).slice(0, 400);
}
function gravarColabs(l, fonte) {
  l.sort((a, b) => a.nome.localeCompare(b.nome));
  setCfg('COLABORADORES', JSON.stringify(l)); setCfg('COLABORADORES_FONTE', fonte); setCfg('COLABORADORES_EM', fmt(agora()));
}
// v2.21.0: totens registrados, destino da senha definido pelo caixa e registro de troca de impressora
function totensReg() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('TOTENS') || '{}'); } catch (e) { return {}; } }
function totemDestinos() { try { return JSON.parse(cfgValor('TOTEM_DEST') || '{}'); } catch (e) { return {}; } }
function logImpressora(s, onde, de, para, motivo) {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('LogImpressoras');
  if (!sh) { sh = ss.insertSheet('LogImpressoras'); sh.getRange(1, 1, 1, 6).setValues([['Data', 'Usuário', 'Onde', 'De', 'Para', 'Motivo']]).setFontWeight('bold'); }
  s = s || {};
  sh.appendRow([fmt(agora()), (s.n || s.u || '') + (s.u ? ' (' + s.u + ')' : ''), onde, de, para, motivo]);
}
// PDF pequeno (80 x 60 mm) só com texto, para teste de impressão no agente
function pdfTeste(linhas) {
  const W = 226, H = 170;
  const esc = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1');
  const conteudo = linhas.map((l, i) => 'BT /F1 ' + (i ? 9 : 12) + ' Tf 10 ' + (H - 22 - i * 16) + ' Td (' + esc(l) + ') Tj ET').join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ' + conteudo.length + ' >>\nstream\n' + conteudo + '\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = pdf.length;
  pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
  return Utilities.newBlob(pdf, 'application/pdf', 'teste.pdf');
}
// v2.26: cupom de texto (32 colunas, 80 mm, altura conforme as linhas) para sair no agente de outro computador
// linha = 'texto' ou { t: texto, b: negrito, g: letra maior }
function pdfCupom(linhas) {
  const esc = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?').slice(0, 32).replace(/([()\\])/g, '\\$1');
  const L = linhas.map(l => typeof l === 'object' && l ? l : { t: l }), alt = l => l.g ? 21 : 13;
  const W = 226, H = 24 + L.reduce((t, l) => t + alt(l), 0); let y = H - 8;
  const conteudo = L.map(l => { y -= alt(l); return 'BT /F' + (l.b ? 2 : 1) + ' ' + (l.g ? '17 Tf 62 Tz' : '10.6 Tf 100 Tz') + ' 11 ' + (y + 3) + ' Td (' + esc(l.t) + ') Tj ET'; }).join('\n');
  const fonte = n => '<< /Type /Font /Subtype /Type1 /BaseFont /' + n + ' >>';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    '<< /Length ' + conteudo.length + ' >>\nstream\n' + conteudo + '\nendstream', fonte('Courier'), fonte('Courier-Bold')];
  let pdf = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = pdf.length;
  return pdf + 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
}
// v2.26: soma da calculadora na impressora de outro computador (agente ligado ao Banho). O cupom fica só no cache (1 h), nada no Drive.
function agenteDesde(v, a, b) { const x = String(v || '').split('.').map(Number); return (x[0] || 0) > a || ((x[0] || 0) === a && (x[1] || 0) >= b); }
function somaImprimir(p) {
  if (abasCaixaCfg().calcRede === false) return erro('A impressão em outros computadores está desligada nas Configurações do posto.');
  const nome = String(p.agente || ''), imp = String(p.impressora || '').slice(0, 120), linhas = (Array.isArray(p.linhas) ? p.linhas : []).slice(0, 600);
  const ag = (TOTEM.totem_agentes().agentes || []).filter(a => a.nome === nome)[0];
  if (!ag) return erro('Não achei o computador ' + nome.slice(0, 40) + '. Escolha a impressora de novo.');
  if (!ag.ligado) return erro('O computador ' + nome + ' está desligado ou sem o agente. Escolha outra impressora.');
  if (imp && ag.lista.indexOf(imp) < 0) return erro('Essa impressora não está mais no computador ' + nome + '. Escolha de novo.');
  // v2.31: documento em HTML (O.S. da Troca de Óleo): quem transforma em papel é o agente do computador escolhido (1.5.0+)
  const html = String(p.html || '');
  if (html) {
    if (html.length > 400000 || /<\s*(script|iframe|object|embed|link|base|form)\b|javascript:/i.test(html)) return erro('Documento grande demais ou com conteúdo não permitido.');
    if (!agenteDesde(ag.versao, 1, 5)) return erro('O agente impressor do computador ' + nome + ' ainda está se atualizando. Tente de novo em meia hora ou escolha outra impressora.');
  }
  // v2.29: arquivo pronto (o PDF anexado, sem redesenhar). Só PDF, até 1,6 MB em base64; fica no cache como a soma
  const pdf = String(p.pdf || ''); if (pdf && (pdf.indexOf('JVBERi') !== 0 || pdf.length > 1600000 || !/^[A-Za-z0-9+\/=]+$/.test(pdf))) return erro('Arquivo grande demais ou que não é PDF.');
  if (!linhas.length && !pdf && !html) return erro('Nada para imprimir.');
  const trava = LockService.getScriptLock(); try { trava.waitLock(10000); } catch (e) { return erro('Muita gente imprimindo agora. Tente de novo.'); }
  try {
    const c = CacheService.getScriptCache(); let id = Date.now(); const ult = Number(c.get('ult_impressao') || 0); if (id <= ult) id = ult + 1;
    const ref = 'SOMA' + id;
    cacheGrandePut('cupom:' + ref, html ? JSON.stringify({ html: html, formato: p.formato === 'A4' ? 'A4' : '80mm', alturaMm: Math.min(3000, Math.max(0, Number(p.alturaMm) || 0)), titulo: String(p.titulo || 'Documento').slice(0, 80), app: String(p.app || 'APP').slice(0, 20) }).replace(/[\u0080-\uffff]/g, c => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)) : pdf || Utilities.base64Encode(pdfCupom(linhas)));
    if (imp) c.put('destImp:' + ref, imp, 3600);
    abaImpressoes().appendRow([String(id), 'soma', ref, '', '', fmt(agora()), 'CACHE:' + ref, nome, 'CACHE:' + ref]); SpreadsheetApp.flush();
    c.put('ult_impressao', String(id), 21600);
  } finally { trava.releaseLock(); }
  return { ok: true, msg: 'Enviado para ' + nome + '.' };
}
// v2.26: o PDV Fechamento (celular ou computador) usa a mesma lista; quem confere o login é o servidor do próprio PDV Fechamento
// v2.31: a Troca de Óleo confere o login no servidor dela (o trocador não entra no PDV)
function trocaLogin(tok) {
  tok = String(tok || ''); if (!/^U[\w-]{20,80}$/.test(tok)) return false;
  if (abasCaixaCfg().troca === false) return false;
  const c = CacheService.getScriptCache(), k = 'troca_tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tok)).slice(0, 43);
  if (c.get(k)) return true;
  let url = c.get('troca_url');
  if (!url) {
    url = (UrlFetchApp.fetch('https://apoio-escada.github.io/troca-oleo/config.js?t=' + Date.now(), { muteHttpExceptions: true }).getContentText().match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/) || [])[0];
    if (!url) return false; c.put('troca_url', url, 21600);
  }
  let j = null; try { j = JSON.parse(UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ acao: 'quemSou', token: tok }), muteHttpExceptions: true }).getContentText()); } catch (e) { }
  const pm = j && j.ok === true && j.usuario && j.usuario.perms || [];
  if (pm.indexOf('imprimir') < 0 && pm.indexOf('*') < 0) return false;
  c.put(k, '1', 600); return true;
}
function somaLogin(tok) {
  tok = String(tok || ''); if (!/^U[\w-]{20,80}$/.test(tok)) return false;
  const a = abasCaixaCfg(); if (a.fechPdv === false) return false;
  const c = CacheService.getScriptCache(), k = 'soma_tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tok)).slice(0, 43);
  if (c.get(k)) return true;
  let url = c.get('soma_url');
  if (!url) {
    const base = (a.fechUrl || 'https://apoio-escada.github.io/fechamento-caixa/').replace(/\/?$/, '/');
    url = (UrlFetchApp.fetch(base + 'config.js?t=' + Date.now(), { muteHttpExceptions: true }).getContentText().match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/) || [])[0];
    if (!url) return false; c.put('soma_url', url, 21600);
  }
  let j = null; try { j = JSON.parse(UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ action: 'pdvSomas', tok: tok }), muteHttpExceptions: true }).getContentText()); } catch (e) { }
  if (!j || j.ok !== true) return false;
  c.put(k, '1', 600); return true;
}
function somaExterna(a, p) {
  if (abasCaixaCfg().calcRede === false) return { ok: true, desligado: true, agentes: [] };
  if (!(p.de === 'troca' && a !== 'soma_caixas' ? trocaLogin(p.tok) : somaLogin(p.tok))) return erro('Entre de novo no app para usar as impressoras dos outros computadores.');
  if (a === 'soma_caixas') return somaCaixas();
  return a === 'soma_imprimir' ? somaImprimir(p) : { ok: true, agentes: TOTEM.totem_agentes().agentes || [] };
}
// v2.29: caixas com turno aberto agora, para a calculadora do celular. Só primeiro e segundo nome, código e hora; sem valores
function somaCaixas() {
  const us = aba('Usuarios'), n = us.getLastRow(), cod = {};
  if (n > 1) us.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues().forEach(v => { cod[String(v[0])] = String(v[U['Código funcionário'] - 1] || '').trim(); });
  return { ok: true, caixas: turnosAbertos().map(t => ({ nome: String(t.caixa).split(' ').slice(0, 2).join(' '), codigo: cod[t.operador] || '', desde: String(t.abertura).slice(11, 16) })) };
}
function cacheGrandePut(chave, txt) {
  try {
    txt = String(txt || ''); if (!txt || txt.length > 1800000) return;
    const c = CacheService.getScriptCache(), m = {}, n = Math.ceil(txt.length / 90000);
    for (let i = 0; i < n; i++) m[chave + ':' + i] = txt.slice(i * 90000, (i + 1) * 90000);
    m[chave + ':n'] = String(n);
    c.putAll(m, 3600);
  } catch (e) { }
}
function cacheGrandeGet(chave) {
  try {
    const c = CacheService.getScriptCache(), n = Number(c.get(chave + ':n') || 0); if (!n) return '';
    const ks = []; for (let i = 0; i < n; i++) ks.push(chave + ':' + i);
    const v = c.getAll(ks); let t = '';
    for (const k of ks) { if (v[k] === undefined || v[k] === null) return ''; t += v[k]; }
    return t;
  } catch (e) { return ''; }
}
function credEvoDoUsuario(usuario) {
  if (!usuario) return null;
  const sh = aba('Usuarios'); const l = linhaPorId(sh, usuario);
  if (!l) return null;
  const login = String(sh.getRange(l, U['Login EVO']).getValue() || '').trim();
  const senha = PropertiesService.getScriptProperties().getProperty('EVO_' + usuario) || '';
  return login && senha ? { usuario: login, senha: senha } : null;
}
function credEvoDoTurno(turnoId) {
  const sh = aba('Turnos'); const l = linhaPorId(sh, turnoId);
  if (!l) return null;
  return credEvoDoUsuario(String(sh.getRange(l, T['Operador (usuário)']).getValue() || ''));
}

// ------------------------------------------------------------------ roteador

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.acao === 'decidir') return HtmlService.createHtmlOutput(paginaDecisao(p.id, p.t)).setTitle('Resgate de banho · aprovação');
  if (p.acao === 'abertura') return HtmlService.createHtmlOutput(paginaAbertura(p.k, p.t)).setTitle('Resgate de banho · abertura do caixa');
  return json({ ok: true, app: 'resgate-banho', hora: fmt(agora()) });
}

function doPost(e) {
  let p;
  try { p = JSON.parse(e.postData.contents); } catch (x) { return json(erro('Pedido inválido')); }
  const a = p.acao || '';
  try {
    if (a.indexOf('robo_') === 0) {
      if (!p.token || p.token !== cfgValor('ROBO_TOKEN')) return json(erro('Token do robô inválido'));
      return json(ROBO[a] ? ROBO[a](p) : erro('Ação desconhecida'));
    }
    if (a.indexOf('agente_') === 0) {
      if (!p.token || p.token !== agenteToken()) return json(erro('Token do agente de impressão inválido'));
      return json(AGENTE[a] ? AGENTE[a](p) : erro('Ação desconhecida'));
    }
    if (a.indexOf('acesso_') === 0) {
      return json(ACESSO[a] ? ACESSO[a](p) : erro('Ação desconhecida'));
    }
    if (a === 'arquivo_baixar') return json(auBaixar(p));   // v2.17: o agente único busca a senha/fechamento pronto
    if (a === 'economia_externa') return json(economiaExterna(p));
    if (a === 'soma_impressoras' || a === 'soma_imprimir' || a === 'soma_caixas') return json(somaExterna(a, p));   // v2.26
    if (a === 'quem_externa') return json(quemExterna(p));           // 2.32.0: o Parciais pergunta de quem é a sessão do painel (com a chave)
    if (a === 'opnf_externa') return json(opnfExterna(p));           // v2.24.1: Parciais (gerente) – OPNF por caixa e abertura no horário   // v2.22.0: Parciais (login de líder) lê a economia com a chave
    if (a.indexOf('caixa_') === 0) {
      const s = lerSessao(p.sessao);
      if (!s) return json(erro('Sessão expirada. Entre de novo.', { sessaoInvalida: true }));
      if (s.p === 'TOTEM') return json(erro('Este usuário é só do totem. Entre com um usuário de caixa ou auditor.', { sessaoInvalida: true }));
      if (SO_AUDITOR.indexOf(a) >= 0 && !(s.a || s.p === 'AUDITOR')) return json(erro('Só o auditor pode fazer isso.'));
      if (SO_DO_TURNO.indexOf(a) >= 0 && !ehAuditor(s) && (!p.turnoId || !podeVerTurno(s, p.turnoId))) return json(erro('Esse turno é de outro caixa. Só ele ou o auditor podem ver.'));
      const negado = acessoNegadoCaixa(a, s, p);
      if (negado) return json(erro(negado));
      p._sessao = s;
      p.caixa = s.n;                       // quem fez a ação fica registrado com o nome do usuário logado
      return json(CAIXA[a] ? CAIXA[a](p) : erro('Ação desconhecida'));
    }
    if (a.indexOf('totem_') === 0) {
      const st = lerSessao(p.sessao);
      const okSessao = st && (st.p === 'TOTEM' || st.p === 'AUDITOR' || st.a);
      const okPin = p.pin && cfgValor('PIN_POSTO') && String(p.pin) === cfgValor('PIN_POSTO');
      if (!okSessao && !okPin) return json(erro('Acesso do totem expirou ou PIN incorreto', { pinErrado: true }));
      return json(TOTEM[a] ? TOTEM[a](p) : erro('Ação desconhecida'));
    }
    return json(erro('Ação desconhecida'));
  } catch (x) {
    console.error(x);
    return json(erro('Falha no servidor: ' + x.message));
  }
}

const SO_DO_TURNO_EXTRA = ['caixa_imagem'];
const SO_AUDITOR = ['caixa_resolverErros', 'caixa_codigoAgente', 'caixa_novosPostos', 'caixa_atualizacaoRobo', 'caixa_codigoInstalacao', 'caixa_modalidades', 'caixa_salvarModalidades', 'caixa_usuarios', 'caixa_salvarUsuario', 'caixa_definirSenhaUsuario', 'caixa_configPosto', 'caixa_salvarConfigPosto', 'caixa_erros', 'caixa_decidirErro', 'caixa_agenteUnicoLigar', 'caixa_colaboradores', 'caixa_salvarColaboradores', 'caixa_importarParciais'];

// O caixa só vê e mexe nos turnos dele; o auditor vê todos.
function ehAuditor(s) { return !!(s && (s.a || s.p === 'AUDITOR')); }
// v2 (07/11/2026): turno com operador definido é só desse operador (abrir para outro não dá mais acesso).
function turnoEhDoUsuario(s, v) {           // v = linha da aba Turnos (getValues)
  if (ehAuditor(s)) return true;
  const operador = String(v[T['Operador (usuário)'] - 1] || '');
  if (operador) return operador === s.u;
  const meuNome = String(s.n || '').trim().toLowerCase();
  const abertoPor = String(v[T['Aberto por'] - 1] || '').trim().toLowerCase();
  return !!meuNome && (abertoPor === meuNome || String(v[T['Caixa'] - 1] || '').trim().toLowerCase() === meuNome);   // turnos antigos sem operador
}
// turno de um resgate (aba Resgates, coluna Turno)
function turnoDoResgate(id) {
  const rs = aba('Resgates'); const l = linhaPorId(rs, id);
  return l ? String(rs.getRange(l, R['Turno']).getValue()) : '';
}
// turno de um lote (aba Lotes, coluna B)
function turnoDoLote(lote) {
  const ls = aba('Lotes'); const l = linhaPorId(ls, lote);
  return l ? String(ls.getRange(l, 2).getValue()) : '';
}
// O caixa só mexe em resgates, lotes e comandos dos turnos dele. Devolve a mensagem de erro ou ''.
function acessoNegadoCaixa(a, s, p) {
  if (ehAuditor(s)) return '';
  const OUTRO = 'Isso é de outro caixa. Só ele ou o auditor podem ver ou mexer.';
  const doTurno = t => !!t && podeVerTurno(s, String(t).replace(/^(REF|PAGO):/, ''));
  if (a === 'caixa_marcarOk' || a === 'caixa_criarLote') {
    const ids = p.ids || [];
    if (a === 'caixa_criarLote' && ids.some(id => [String(p.turnoId), 'PAGO:' + p.turnoId].indexOf(turnoDoResgate(id)) < 0)) return 'Selecione só resgates deste turno.';
    if (ids.some(id => !doTurno(turnoDoResgate(id)))) return OUTRO;
  }
  if ((a === 'caixa_reimprimir' || a === 'caixa_resolverManual') && p.todosDoDia) { /* v2.14: filtro Todos do dia (reimprimir e resolver de qualquer caixa) */ }
  else if (a === 'caixa_reimprimir' || a === 'caixa_cancelar' || a === 'caixa_resolverManual' || a === 'caixa_destravar') {
    if (!doTurno(turnoDoResgate(p.id))) return OUTRO;
  }
  if (a === 'caixa_salvarOpnf' && !doTurno(turnoDoLote(p.lote))) return OUTRO;
  if (a === 'caixa_comando') {
    const sh = aba('Comandos'); const l = linhaPorId(sh, p.id);
    if (l) {
      const v = sh.getRange(l, 1, 1, 3).getValues()[0];
      const ref = String(v[2] || '');
      const turno = ref.charAt(0) === 'T' ? ref : turnoDoResgate(ref);
      if (!doTurno(turno)) return OUTRO;
    }
  }
  if (a === 'caixa_abrirTurno' && p.operador && normUsuario(p.operador) !== s.u) return 'Você só pode abrir o seu próprio turno.';
  return '';
}
function podeVerTurno(s, turnoId) {
  const sh = aba('Turnos'); const l = linhaPorId(sh, turnoId);
  if (!l) return false;
  return turnoEhDoUsuario(s, sh.getRange(l, 1, 1, ABAS.Turnos.length).getValues()[0]);
}
const SO_DO_TURNO = ['caixa_fichaPaga', 'caixa_pagasDoTurno', 'caixa_relatorioHtml', 'caixa_informarTotalEvo', 'caixa_painel', 'caixa_fecharTurno', 'caixa_relatorio', 'caixa_criarLote', 'caixa_reimprimirFechamento', 'caixa_imprimirRelatorio'];

// ------------------------------------------------------------------ acesso (login e pedidos de senha)

const ACESSO = {
  // v2.15: o instalador do agente de impressão troca o código (gerado no painel) pelo token dos agentes
  acesso_pareamentoAgente(p) {
    const c = CacheService.getScriptCache(); const cod = String(p.codigo || '').replace(/\D/g, '');
    if (cod.length !== 6 || !c.get('pareAgente:' + cod)) return erro('Código inválido ou vencido. Gere outro no painel.');
    c.remove('pareAgente:' + cod);
    return { ok: true, token: agenteToken(), posto: cfgValor('POSTO') };
  },
  // v2.14: assistente de instalação de posto (página Instalar). Só funciona num servidor novo, ainda sem caixas.
  acesso_setupStatus() {
    const configurado = cfgValor('POSTO_CONFIGURADO') === 'SIM' || (aba('Usuarios') && aba('Usuarios').getLastRow() > 1);
    return { ok: true, configurado, posto: configurado ? cfgValor('POSTO') : '' };
  },
  acesso_setupInicial(p) {
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      configurarPlanilha();
      if (cfgValor('POSTO_CONFIGURADO') === 'SIM' || aba('Usuarios').getLastRow() > 1) return erro('Este posto já está configurado.');
      const ps = p.posto || {}, em = p.emails || {}, evo = p.evo || {}, club = p.clubpetro || {}, cx = Array.isArray(p.caixas) ? p.caixas : [];
      const nome = String(ps.nome || '').trim().slice(0, 60), cod = String(ps.codigo || '').replace(/\D/g, '').slice(0, 6);
      if (nome.length < 3 || !cod) return erro('Informe o nome e o código interno do posto.');
      if (String(p.adminSenha || '').length < 6) return erro('A senha do administrador precisa de 6 ou mais caracteres.');
      if (!/^https?:\/\/[\w.\-:]+/.test(String(evo.url || ''))) return erro('Endereço do EVO inválido.');
      if (!club.login || !club.senha) return erro('Informe o login e a senha do ClubPetro.');
      if (!cx.length) return erro('Cadastre ao menos um caixa.');
      const props = PropertiesService.getScriptProperties(), agoraTxt = fmt(agora());
      setCfg('POSTO', nome); setCfg('CODIGO_POSTO', cod);
      setCfg('EVO_URL', String(evo.url).trim()); setCfg('EVO_BOTAO', String(evo.botao || 'B.PICHILAUMAIS').trim());
      setCfg('CLUBPETRO_LOGIN', String(club.login).trim()); props.setProperty('CLUBPETRO_SENHA', String(club.senha));
      setCfg('EMAIL_APROVACAO', String(em.auditor || '').trim()); setCfg('EMAIL_ERROS', String(em.auditor || '').trim());
      setCfg('EMAILS_POSTO', JSON.stringify({ auditor: em.auditor || '', adm: em.adm || '', gerente: em.gerente || '', redefinir: em.redefinir || '' }));
      setCfg('PIN_CAIXA', String(p.adminSenha));
      let pin = cfgValor('PIN_POSTO'); if (!pin) { pin = String(Math.floor(100000 + Math.random() * 900000)); setCfg('PIN_POSTO', pin); }
      if (!cfgValor('ROBO_TOKEN')) setCfg('ROBO_TOKEN', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
      const sh = aba('Usuarios'); const cab = ABAS.Usuarios; const vistos = {};
      for (const c of cx) {
        const u = normUsuario(c.usuario); if (!/^[\w.\-]{3,}$/.test(u) || vistos[u] || u === 'admin') return erro('Usuário inválido ou repetido: ' + u);
        vistos[u] = 1;
        if (String(c.senha || '').length < 4) return erro('Senha do app muito curta para ' + u + '.');
        const lin = cab.map(h => ({ 'Usuário': u, 'Nome': String(c.nome || u).slice(0, 60), 'Senha (protegida)': hashSenha(String(c.senha)), 'Status': 'ATIVO', 'Criado em': agoraTxt,
          'Atualizado em': agoraTxt, 'Último acesso': '', 'Perfil': 'CAIXA', 'Login EVO': String(c.evoLogin || '').trim() }[h] ?? ''));
        sh.appendRow(lin);
        if (c.evoSenha) props.setProperty('EVO_' + u, String(c.evoSenha));
      }
      setCfg('POSTO_CONFIGURADO', 'SIM'); setCfg('CONFIG_VERSAO', String(Date.now()));
      let codigo = ''; for (let i = 0; i < 6; i++) codigo += Math.floor(Math.random() * 10);
      CacheService.getScriptCache().put('pareamento:' + codigo, '1', 900);
      return { ok: true, pin, codigoInstalacao: codigo, posto: nome };
    } finally { lock.releaseLock(); }
  },
  // v2.12: o instalador do robô troca o código de 6 números (gerado no painel) pelo token do robô
  acesso_pareamentoRobo(p) {
    const c = CacheService.getScriptCache(); const cod = String(p.codigo || '').replace(/\D/g, '');
    const tent = Number(c.get('pareTent') || 0); if (tent > 30) return erro('Muitas tentativas. Gere um código novo em 15 minutos.');
    c.put('pareTent', String(tent + 1), 900);
    if (cod.length !== 6 || !c.get('pareamento:' + cod)) return erro('Código inválido ou vencido. Gere outro no painel.');
    c.remove('pareamento:' + cod);
    return { ok: true, token: cfgValor('ROBO_TOKEN'), posto: cfgValor('POSTO') };
  },
  acesso_login(p) {
    const usuario = normUsuario(p.usuario), senha = String(p.senha || '');
    const c = CacheService.getScriptCache(), kf = 'falhas:' + usuario;
    const falhas = Number(c.get(kf) || 0);
    if (falhas >= 8) return erro('Muitas tentativas. Aguarde 15 minutos ou peça nova senha.');
    let u = null;
    if (usuario === 'admin') {
      const pin = cfgValor('PIN_CAIXA');
      if (pin && senha === pin) u = { usuario: 'admin', nome: 'Administrador', admin: true, perfil: 'AUDITOR' };
    } else {
      const sh = aba('Usuarios'); const l = linhaPorId(sh, usuario);
      if (l) {
        const v = sh.getRange(l, 1, 1, ABAS.Usuarios.length).getValues()[0];
        if (v[3] !== 'ATIVO') return erro('Usuário bloqueado. Fale com o gerente.');
        if (senhaConfere(senha, v[2])) { u = { usuario: usuario, nome: v[1], perfil: v[U['Perfil'] - 1] || 'CAIXA', codFunc: String(v[U['Código funcionário'] - 1] || '').trim() }; sh.getRange(l, 7).setValue(fmt(agora())); }
      }
    }
    if (!u) { c.put(kf, String(falhas + 1), 900); return erro('Usuário ou senha incorretos.'); }
    c.remove(kf);
    encerrarSessoes();
    if (p.paraTotem && !(u.perfil === 'TOTEM' || u.perfil === 'AUDITOR')) return erro('Este usuário não é do totem.');
    return { ok: true, sessao: criarSessao(u), usuario: u.usuario, nome: u.nome, admin: !!u.admin, perfil: u.perfil || 'CAIXA', codFunc: u.codFunc || '' };   // v2.20.3: codFunc = login no Comanda
  },

  acesso_info() { return { ok: true, lu: luLigado() }; },   // tela de entrada: mostra ou não o login pelo código dos apps
  acesso_apps(p) { return acessoApps(p); },

  acesso_solicitar(p) {
    const usuario = normUsuario(p.usuario), nome = String(p.nome || '').trim(), senha = String(p.senha || '');
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario) || usuario === 'admin') return erro('Usuário: de 3 a 30 letras ou números, sem espaço. Exemplo: claudio.f', { campo: 'usuario' });
    if (senha.length < 6) return erro('A senha precisa ter pelo menos 6 caracteres.', { campo: 'senha' });
    const sh = aba('Usuarios'); const l = linhaPorId(sh, usuario);
    if (!l && nome.length < 3) return erro('Informe seu nome completo.', { campo: 'nome' });
    const c = CacheService.getScriptCache(), k = 'pedidos:' + usuario, n = Number(c.get(k) || 0);
    if (n >= 3) return erro('Já foram feitos 3 pedidos hoje para este usuário. Fale com o gerente.');
    c.put(k, String(n + 1), 21600);
    const nomeFinal = l ? String(sh.getRange(l, 2).getValue()) : nome;
    const tipo = l ? 'NOVA SENHA' : 'NOVO USUÁRIO';
    const id = novoId('S'), token = Utilities.getUuid().replace(/-/g, '');
    aba('Solicitacoes').appendRow([id, usuario, nomeFinal, tipo, 'PENDENTE', fmt(agora()), '']);
    PropertiesService.getScriptProperties().setProperty('SOL_' + id, JSON.stringify({
      token: token, hash: hashSenha(senha), usuario: usuario, nome: nomeFinal, tipo: tipo, em: fmt(agora()) }));
    enviarEmailAprovacao(id, token, usuario, nomeFinal, tipo);
    return { ok: true, id: id, tipo: tipo };
  },

  acesso_status(p) {
    const sh = aba('Solicitacoes'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Pedido não encontrado');
    return { ok: true, status: sh.getRange(l, 5).getValue() };
  }
};

// ------------------------------------------------------------------ totem (cliente)

const TOTEM = {
  totem_estado(p) {
    const abertos = turnosAbertos(), op = normUsuario(p.operador);
    let turno = null, trocou = false;
    if (p.auto) turno = abertos[0] || null;
    else if (op) {
      turno = turnoAberto(op);
      if (!turno && abertos.length) { turno = abertos[0]; trocou = true; }   // o caixa fechou: passa para um aberto
    } else turno = abertos[0] || null;
    return { ok: true, posto: cfgValor('POSTO'), turno: turno, roboOnline: roboOnline(), trocou: trocou,
             maxFichas: Math.max(1, Number(cfgValor('MAX_FICHAS') || 1)), modalidades: modalidadesPublicas(),
             abertos: abertos.map(t => ({ operador: t.operador, caixa: t.caixa })), espera: totemEspera() };
  },

  // agentes de impressão, para escolher a impressora deste totem
  // v2.15: agentes novos no totem (com a impressora da senha escolhida no painel) + os antigos
  totem_agentes(p) {
    p = p || {};
    // v2.21.0: o totem se registra (nome, agente do computador dele e onde está imprimindo agora) e recebe o destino
    // da senha definido pelo caixa (Configurações › Impressoras e testes), se houver
    let destServidor = '';
    if (p.totem) {
      const nome = String(p.totem).slice(0, 40), k = nome.toLowerCase();
      const reg = totensReg(); reg[k] = { nome, agente: String(p.agente || '').slice(0, 40), efetivo: String(p.efetivo || '').slice(0, 160), em: Date.now() };
      PropertiesService.getScriptProperties().setProperty('TOTENS', JSON.stringify(reg));
      destServidor = totemDestinos()[k] || '';
    }
    const velhos = nomesAgentes() || []; let ags = {}, cfg = {}; const roboPc = String(PropertiesService.getScriptProperties().getProperty('ROBO_MAQUINA') || '').toLowerCase();
    try { ags = JSON.parse(PropertiesService.getScriptProperties().getProperty('AGENTES2') || '{}'); } catch (e) {}
    try { cfg = JSON.parse(PropertiesService.getScriptProperties().getProperty('AGENTES_CFG') || '{}'); } catch (e) {}
    const novos = Object.keys(ags).map(n => ({ nome: n, ligado: Date.now() - (ags[n].visto || 0) < 180000, impressora: (cfg[n] || {}).senha || ags[n].padrao || '', lista: ags[n].lista || [], padrao: ags[n].padrao || '', computador: ags[n].computador || '', versao: ags[n].versao || '', robo: !!roboPc && String(ags[n].computador || '').toLowerCase() === roboPc }));   // v2.19: lista completa; v2.29: marca o computador do robô
    const ja = {}; novos.forEach(a => ja[a.nome] = 1);
    return { ok: true, agentes: novos, destServidor };   // v2.16: só os agentes novos (os antigos não imprimem mais)
  },

  // v2.17: agentes únicos (um por computador, os mesmos do Comanda) com as impressoras de cada um
  totem_agentesUnico() { return auListaPublica(); },
  // v2.19: o totem liga o agente impressor do próprio computador ao Banho
  totem_ligarAgente() { return { ok: true, token: agenteToken() }; },

  // caixas que podem ser associados a um totem
  totem_operadores() {
    const sh = aba('Usuarios'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, operadores: [] };
    const vals = sh.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues();
    return { ok: true, operadores: vals.filter(v => v[3] === 'ATIVO' && (v[U['Perfil'] - 1] || 'CAIXA') === 'CAIXA')
      .map(v => ({ usuario: v[0], nome: v[1] })).sort((a, b) => String(a.nome).localeCompare(String(b.nome))) };
  },

  totem_solicitar(p) {
    const cpf = String(p.cpf || '').replace(/\D/g, '');
    const nasc = String(p.nasc || '');
    if (!cpfValido(cpf)) return erro('CPF inválido. Confira os números.', { campo: 'cpf' });
    if (!nascValido(nasc)) return erro('Data de nascimento inválida. Use dia/mês/ano.', { campo: 'nasc' });
    const maxF = Math.max(1, Number(cfgValor('MAX_FICHAS') || 1));
    let qtd = Math.min(maxF, Math.max(1, Math.floor(Number(p.qtd || 1))));
    // v2.9: modalidade do resgate (banho, refeição...). Refeição: 1 por pedido e fora do turno do banho (Turno = REF:id)
    const modSol = modalidadePorId(p.tipo || 'banho');
    if (!modSol || !modSol.ativo) return erro('Esta opção de resgate não está disponível.');
    const tipoMod = modSol.id;
    garantirColunaTipo();
    // v2.10: refeição com quantidade (antes era sempre 1)
    const op = normUsuario(p.operador);
    const abertos = turnosAbertos();
    let turno = null;
    if (p.auto && abertos.length) {
      // alterna entre os caixas abertos a cada resgate
      const c0 = CacheService.getScriptCache();
      const n = (Number(c0.get('rodizio') || 0) + 1) % abertos.length;
      c0.put('rodizio', String(n), 21600);
      turno = abertos[n];
    } else turno = (op ? turnoAberto(op) : null) || abertos[0] || null;
    if (!turno) return erro('Caixa fechado. Dirija-se ao caixa para resgatar seu banho.');
    if (!roboOnline()) return erro('Resgate indisponível no momento. Procure o caixa.');

    const c = CacheService.getScriptCache();
    const h = hashCpf(cpf);
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      // o ClubPetro só aceita novo resgate do mesmo CPF depois de 3 minutos
      const ultimo = Number(c.get('cpfok:' + h + ':' + tipoMod) || 0);
      if (ultimo) {
        const falta = Math.ceil((ultimo + ESPERA_MESMO_CPF_SEG * 1000 - Date.now()) / 1000);
        if (falta > 0) return erro('Este CPF acabou de resgatar. Aguarde ' + (falta > 90 ? Math.round(falta / 60) + ' minutos' : falta + ' segundos') + ' para um novo resgate.');
      }
      // clique duplo / pedido repetido enquanto o anterior ainda está andando: devolve o mesmo pedido
      const repetido = c.get('cpfh:' + h + ':' + tipoMod);
      if (repetido) {
        const st = JSON.parse(c.get('st:' + repetido) || '{}');
        if (['AGUARDANDO', 'PROCESSANDO', 'SENHA_GERADA'].indexOf(st.status) >= 0) return { ok: true, id: repetido, repetido: true };
      }

      const id = novoId('R');
      aba('Resgates').appendRow([id, (tipoMod === 'banho' ? turno.id : 'REF:' + turno.id), fmt(agora()), mascararCpf(cpf), 'AGUARDANDO', 'RECEBIDO',
        '', '', '', '', '', false, '', '', '', qtd, tipoMod, '', String(p.origem || '').slice(0, 80)]);
      if (p.impTotem) c.put('impTotem:' + id, '1', 21600);   // v2.12: o totem imprime esta senha
    c.put('dados:' + id, JSON.stringify({ cpf: cpf, nasc: nasc, qtd: qtd, tipo: tipoMod, consultaId: String(p.consultaId || '').slice(0, 30), impTotem: !!p.impTotem, impressora: String(p.impressora || '').slice(0, 80), imprimir: p.imprimir !== false }), 900);
      c.put('cpfh:' + h + ':' + tipoMod, id, 600);
      c.put('cpfid:' + id, h, 1800);
      if (p.agente) { c.put('dest:' + id, String(p.agente).slice(0, 40), 21600); if (p.impAgente) c.put('destImp:' + id, String(p.impAgente).slice(0, 120), 21600); }   // senha sai no agente (v2.19: na impressora escolhida)
      auGuardarDestino(id, p.du);                     // v2.17: senha sai no agente único escolhido neste totem
      const fila = lerFila('RESGATE'); fila.push(id); gravarFila('RESGATE', fila);
      statusCache(id, { status: 'AGUARDANDO', etapa: 'RECEBIDO', posicao: fila.length });
      return { ok: true, id: id, caixa: turno.caixa, operador: turno.operador };
    } finally { lock.releaseLock(); }
  },

  // v2.9: o cliente consulta os pontos (o robô busca no ClubPetro e não resgata nada)
  // v2.12: imagem da senha para o próprio totem imprimir
  // v2.12.3: lista de impressoras do robô para o totem escolher, e pedido para o robô reler
  totem_impressoras() {
    let info = {}; try { info = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMPRESSORAS') || '{}'); } catch (e) {}
    return { ok: true, lista: info.lista || [], padrao: info.padrao || '', em: info.em || '' };
  },
  totem_atualizarImpressoras() { return { ok: true, comando: criarComando('LISTAR_IMPRESSORAS', '-') }; },
  totem_imagem(p) {
    const fid = PropertiesService.getScriptProperties().getProperty('IMG_senha_' + p.id);
    if (!fid) return { ok: true, pronta: false };
    return { ok: true, pronta: true, png: Utilities.base64Encode(DriveApp.getFileById(fid).getBlob().getBytes()) };
  },
  // v2.22.1: propaganda pelo menu do totem (Ajustes): chave geral (todos os totens) e envio de imagens/vídeos
  totem_espera(p) {
    const pinOk = p.pin && String(p.pin) === String(cfgValor('PIN_POSTO')), s = lerSessao(p.sessao);
    if (!pinOk && !s) return erro('Entre de novo nos Ajustes do totem.');
    if (p.midia) return enviarMidia(p.midia);
    if (p.salvar) salvarEspera(p.salvar);
    return { ok: true, espera: totemEspera() };
  },
  totem_consultarPontos(p) {
    const cpf = String(p.cpf || '').replace(/\D/g, '');
    if (!cpfValido(cpf)) return erro('CPF inválido. Confira os números.', { campo: 'cpf' });
    if (!roboOnline()) return erro('Consulta indisponível no momento. Procure o caixa.');
    const c = CacheService.getScriptCache();
    const id = novoId('Q');
    c.put('dados:' + id, JSON.stringify({ cpf: cpf, consulta: true, totem: String(p.totem || '').slice(0, 40) }), 600);   // v2.20.5: robô usa a aba fixa deste totem
    const fila = lerFila('CONSULTA'); fila.push(id); gravarFila('CONSULTA', fila);
    statusCache(id, { status: 'AGUARDANDO', etapa: 'CONSULTA', posicao: fila.length });
    c.put('qini:' + id, String(Date.now()), 900);   // v2.22.1: mede o tempo da consulta (cronômetro automático)
    return { ok: true, id: id };
  },
  // v2.7: o cliente anotou a senha ou pediu a impressão (Enter) no totem
  totem_imprimir(p) {
    const sh = aba('Resgates'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Pedido não encontrado');
    const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
    if (!String(v[R['Ticket EVO'] - 1] || '').trim()) return erro('A senha ainda não foi gerada.');
    const c = CacheService.getScriptCache(); const k = 'impTotem:' + p.id;
    const n = Number(c.get(k) || 0);
    if (n >= 2) return erro('O comprovante já foi enviado para a impressora.');
    c.put(k, String(n + 1), 3600);
    criarComando('REIMPRIMIR', String(p.id));
    return { ok: true };
  },
  totem_consultar(p) {
    const hit = CacheService.getScriptCache().get('st:' + p.id);
    if (hit) return Object.assign({ ok: true }, JSON.parse(hit));
    const sh = aba('Resgates');
    const l = linhaPorId(sh, p.id);
    if (!l) return erro('Pedido não encontrado');
    const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
    return { ok: true, status: v[R['Status'] - 1], etapa: v[R['Etapa'] - 1],
             mensagem: v[R['Mensagem'] - 1], ticket: v[R['Ticket EVO'] - 1] };
  }
};

function pegarTarefaRobo(resp, soConsulta, aceitaPaga) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // v2.10: consultas de pontos têm fila própria (rápidas; o robô as atende mesmo durante um resgate)
    const fq = lerFila('CONSULTA');
    while (fq.length) {
      const qid = fq.shift(); gravarFila('CONSULTA', fq);
      const cq = CacheService.getScriptCache(); const dq = cq.get('dados:' + qid); cq.remove('dados:' + qid);
      if (dq) { const x = JSON.parse(dq); resp.tarefa = { tipo: 'CONSULTA', id: qid, cpf: x.cpf, totem: x.totem || '', modalidades: modalidadesConfig() }; return true; }
    }
    // v2.20: com um resgate em andamento, o robô (2.16+) aceita uma ficha paga em paralelo (outra aba do EVO): o caixa não espera
    let soPaga = null;
    if (soConsulta) {
      if (!aceitaPaga) return false;
      const fr = lerFila('RESGATE'), cc = CacheService.getScriptCache();
      const i = fr.findIndex(x => { const d = cc.get('dados:' + x); try { return !!(d && JSON.parse(d).semClub); } catch (e) { return false; } });
      if (i < 0) return false;
      soPaga = fr.splice(i, 1); gravarFila('RESGATE', fr);
    }
    if (!soPaga) {
    // comandos (fechar caixa EVO, reimprimir) têm prioridade
    const cmds = lerFila('CMD');
    if (cmds.length) {
      const cid = cmds.shift(); gravarFila('CMD', cmds);
      const sh = aba('Comandos'); const l = linhaPorId(sh, cid);
      if (l) {
        const v = sh.getRange(l, 1, 1, 3).getValues()[0];
        sh.getRange(l, 4).setValue('EXECUTANDO'); sh.getRange(l, 6).setValue(fmt(agora()));
        const tarefa = { tipo: 'COMANDO', id: cid, comando: v[1], ref: v[2] };
        if (v[1] === 'ENTRAR_EVO' || v[1] === 'FECHAR_CAIXA_EVO') tarefa.evo = credEvoDoTurno(v[2]);
        if (v[1] === 'FECHAR_CAIXA_EVO') tarefa.pagas = fichasPagasConfig().map(f => f.botaoEvo);   // v2.22.0: robô lê também as fichas pagas no fechamento
        if (v[1] === 'IMPRIMIR_RELATORIO') tarefa.relatorio = montarRelatorio(v[2]);
        if (v[1] === 'FECHAR_CAIXA_EVO' || v[1] === 'IMPRIMIR_RELATORIO') tarefa.imprimirLocal = !pdvImprime(v[2], 'fech') && !(v[1] === 'FECHAR_CAIXA_EVO' && CacheService.getScriptCache().get('fechAqui:' + v[2])) && !(v[1] === 'REIMPRIMIR' && CacheService.getScriptCache().get('dest:' + v[2]));   // v2.12
        if (['REIMPRIMIR', 'FECHAR_CAIXA_EVO', 'REIMPRIMIR_FECHAMENTO'].indexOf(v[1]) >= 0) auAjustarTarefa(tarefa, v[1] === 'REIMPRIMIR' ? v[2] : 'F:' + v[2]);
        if (v[1] === 'REIMPRIMIR') {
          const rs = aba('Resgates'); const rl = linhaPorId(rs, v[2]);
          if (rl) {
            const rv = rs.getRange(rl, 1, 1, ABAS.Resgates.length).getValues()[0];
            tarefa.ticket = rv[R['Ticket EVO'] - 1];
            tarefa.codigo = rv[R['Código resgate'] - 1];
          }
        }
        resp.tarefa = tarefa;
        return true;
      }
    }
    }
    const fila = soPaga || lerFila('RESGATE');
    while (fila.length) {
      const id = fila.shift();
      const c = CacheService.getScriptCache();
      const dados = c.get('dados:' + id);
      c.remove('dados:' + id);           // LGPD: sai do servidor no momento em que o robô pega
      if (!soPaga) gravarFila('RESGATE', fila);
      if (!dados) {
        atualizarResgate(id, { status: 'ERRO', etapa: 'RECEBIDO', mensagem: 'Pedido expirou antes do robô buscar' });
        continue;
      }
      atualizarResgate(id, { status: 'PROCESSANDO', etapa: 'CLUBPETRO' });
      const d = JSON.parse(dados);
      // v2.9: consulta de pontos (sem resgate)
      if (d.consulta) { resp.tarefa = { tipo: 'CONSULTA', id: id, cpf: d.cpf, totem: d.totem || '', modalidades: modalidadesConfig() }; return true; }
      // o EVO usado é o do caixa do turno deste resgate
      const rs = aba('Resgates'); const rl = linhaPorId(rs, id);
      const turnoId = rl ? String(rs.getRange(rl, R['Turno']).getValue()).replace(/^(REF|PAGO):/, '') : '';   // v2.19.1: ficha paga (PAGO:<turno>) também usa o login EVO do caixa do turno
      resp.tarefa = { tipo: 'RESGATE', id: id, cpf: d.cpf, nasc: d.nasc, qtd: d.qtd || 1, imprimir: d.imprimir !== false, tipoResgate: d.tipo || 'banho', consultaId: d.consultaId || '', impTotem: !!d.impTotem, impressora: d.impressora || '', imprimirLocal: !d.impTotem && !pdvImprime(turnoId, 'senha') && !destinoSenhaAgente() && !CacheService.getScriptCache().get('dest:' + id), modalidade: d.mod || modalidadePorId(d.tipo || 'banho'), produto: cfgValor('PRODUTO_CLUBPETRO') || 'Banho',
                      turnoId: turnoId, evo: turnoId ? credEvoDoTurno(turnoId) : null };
      if (d.semClub) { resp.tarefa.semClub = true; resp.tarefa.motivo = d.motivo || ''; }   // v2.18: ficha paga: direto no EVO, sem ClubPetro
      auAjustarTarefa(resp.tarefa, id);
      return true;
    }
    return false;
  } finally { lock.releaseLock(); }
}

// ------------------------------------------------------------------ robô

const ROBO = {
  robo_proximo(p) {
    // v2.11: só um computador roda o robô (o último que "assumiu"); os outros ficam em espera
    { const maq = String(p.maquina || '').slice(0, 60); const props = PropertiesService.getScriptProperties(); const ativa = props.getProperty('ROBO_MAQUINA') || '';
      if (maq && (p.assumir || !ativa)) { if (ativa !== maq) { props.setProperty('ROBO_MAQUINA', maq); props.setProperty('ROBO_MAQUINA_EM', fmt(agora())); } }
      else if (ativa && maq !== ativa) return { ok: true, substituido: { maquina: ativa, desde: props.getProperty('ROBO_MAQUINA_EM') || '' }, intervalo: 60 };
    }
    CacheService.getScriptCache().put('robo_visto', String(Date.now()), 300);
    if (p.versao) CacheService.getScriptCache().put('robo_versao', String(p.versao), 3600);
    if (!CacheService.getScriptCache().get('ab_chk')) { try { verificarAberturas(false); } catch (e) { console.error('verificarAberturas', e); } }   // v2.24.0
    const abertos = turnosAbertos();
    const resp = { ok: true, turnoAberto: abertos.length > 0, intervalo: abertos.length ? 2 : 10, tarefa: null,
                   impressora: cfgValor('IMPRESSORA'), impressoraFechamento: cfgValor('IMPRESSORA_FECHAMENTO'),
                   versaoConfig: cfgValor('CONFIG_VERSAO') };

    // Espera curta no servidor ("long-poll"): o robô recebe o pedido assim que o totem manda,
    // sem precisar perguntar a cada 2 segundos. Só para robôs que pedem (esperar: true).
    if (pegarTarefaRobo(resp, p.soConsulta, p.aceitaPaga)) return resp;
    if (p.esperar && abertos.length) {
      try {
        const fim = Date.now() + 8000;
        while (Date.now() < fim) {
          Utilities.sleep(350);
          if (lerFila('CMD').length || lerFila('RESGATE').length || lerFila('CONSULTA').length) { if (pegarTarefaRobo(resp, p.soConsulta, p.aceitaPaga)) return resp; }
        }
        resp.intervalo = 0;            // volta a perguntar na hora
      } catch (e) { /* sem espera: o robô pergunta de novo no intervalo normal */ }
    }
    return resp;
  },

  robo_sinal(p) {
    { const ativa = PropertiesService.getScriptProperties().getProperty('ROBO_MAQUINA') || ''; if (ativa && String(p.maquina || '') !== ativa) return { ok: true, substituido: { maquina: ativa } }; }
    CacheService.getScriptCache().put('robo_visto', String(Date.now()), 300);
    if (p.versao) CacheService.getScriptCache().put('robo_versao', String(p.versao), 3600);
    return { ok: true, turnoAberto: turnosAbertos().length > 0, impressora: cfgValor('IMPRESSORA'), impressoraFechamento: cfgValor('IMPRESSORA_FECHAMENTO') };
  },

  // configuração do posto para o robô (site do EVO, botão do EVO, prêmio e login do ClubPetro)
  robo_config() {
    const senhaClub = PropertiesService.getScriptProperties().getProperty('CLUBPETRO_SENHA') || '';
    const loginClub = cfgValor('CLUBPETRO_LOGIN');
    return { ok: true, posto: cfgValor('POSTO'), evoUrl: cfgValor('EVO_URL'), evoBotao: cfgValor('EVO_BOTAO'),
             produto: cfgValor('PRODUTO_CLUBPETRO'),
             clubpetro: loginClub && senhaClub ? { usuario: loginClub, senha: senhaClub } : null,
             imprimirNoRobo: cfgValor('IMPRIMIR_NO_ROBO') !== 'NAO',
             modalidades: modalidadesConfig(), atualizarHora: (x => x === 'MANUAL' ? '' : (x || '03:00'))(cfgValor('ROBO_ATUALIZAR_HORA')), versaoConfig: cfgValor('CONFIG_VERSAO') };
  },

  // o robô manda a imagem (PNG) de cada impressão; fica numa pasta do Google Drive da conta do servidor
  robo_imagem(p) {
    if (['senha', 'fechamento', 'relatorio'].indexOf(p.tipo) < 0 || !p.ref || !p.png) return erro('Imagem inválida');
    // v2.20.1: guarda já na memória rápida (o caixa imprime sem esperar o Drive)
    cacheGrandePut('imgc:' + p.tipo + ':' + p.ref, p.png);
    if (p.pdf) cacheGrandePut('pdfc:' + p.tipo + ':' + p.ref, p.pdf);
    const nome = p.tipo + '-' + p.ref + '.png';
    const pasta = pastaImagens();
    const antigos = pasta.getFilesByName(nome);
    while (antigos.hasNext()) antigos.next().setTrashed(true);
    const arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(p.png), 'image/png', nome));
    PropertiesService.getScriptProperties().setProperty('IMG_' + p.tipo + '_' + p.ref, arq.getId());
    // fila para os agentes de impressão dos caixas
    let turnoId = p.ref;
    if (p.tipo === 'senha') { const rs = aba('Resgates'); const rl = linhaPorId(rs, p.ref); turnoId = rl ? String(rs.getRange(rl, R['Turno']).getValue()).replace(/^(REF|PAGO):/, '') : ''; }   // v2.9: refeição imprime igual à senha do banho
    const ts = aba('Turnos'); const tl = turnoId ? linhaPorId(ts, turnoId) : 0;
    const operador = tl ? String(ts.getRange(tl, T['Operador (usuário)']).getValue() || '') : '';
    const c = CacheService.getScriptCache();
    let idn = Date.now(); const ult = Number(c.get('ult_impressao') || 0);
    if (idn <= ult) idn = ult + 1;                 // IDs sempre crescentes, mesmo no mesmo milissegundo
    c.put('ult_impressao', String(idn), 21600);
    const destino = c.get('dest:' + p.ref) || (p.tipo === 'senha' && !c.get('impTotem:' + p.ref) ? destinoSenhaAgente() : '') || '';   // v2.15
    // o PDF (mesma qualidade da impressão do robô) vai junto para o agente imprimir
    let pdfId = '';
    if (p.pdf) pdfId = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(p.pdf), 'application/pdf', p.tipo + '-' + p.ref + '.pdf')).getId();
    if (pdfId) PropertiesService.getScriptProperties().setProperty('PDF_' + p.tipo + '_' + p.ref, pdfId);
    // v2.17: destino no agente único (escolhido no totem ou no computador do caixa): imprime lá e os agentes antigos não
    const unico = auEnviarImagem(p.tipo, p.ref);
    abaImpressoes().appendRow([String(idn), p.tipo, p.ref, turnoId, operador, fmt(agora()), arq.getId(), unico ? 'UNICO:' + unico : destino, pdfId]);
    return { ok: true };
  },

  robo_impressoras(p) {
    PropertiesService.getScriptProperties().setProperty('IMPRESSORAS', JSON.stringify({
      lista: (p.lista || []).slice(0, 40), padrao: p.padrao || '', em: fmt(agora()) }));
    return { ok: true, impressora: cfgValor('IMPRESSORA'), impressoraFechamento: cfgValor('IMPRESSORA_FECHAMENTO') };
  },

  // v2.9: resultado da consulta de pontos (só no cache, nada vai para a planilha)
  robo_consulta(p) {
    try {   // v2.22.1: guarda o tempo das últimas 30 consultas
      const c = CacheService.getScriptCache(), ini = Number(c.get('qini:' + p.id) || 0);
      if (ini && !p.erro) { const seg = Math.round((Date.now() - ini) / 1000); if (seg > 1 && seg < 300) { const pr = PropertiesService.getScriptProperties(); let q = []; try { q = JSON.parse(pr.getProperty('TEMPOS_CONSULTA') || '[]'); } catch (e) {} q.push(seg); pr.setProperty('TEMPOS_CONSULTA', JSON.stringify(q.slice(-30))); } }
    } catch (e) {}
    CacheService.getScriptCache().put('st:' + p.id, JSON.stringify({ status: p.erro ? 'ERRO' : 'CONCLUIDO', etapa: 'CONSULTA',
      pontos: p.pontos !== undefined ? Number(p.pontos) : null, custos: p.custos || {}, mensagem: p.erro || '' }), 900);
    return { ok: true };
  },
  // v2.9: lista de prêmios lida no ClubPetro (para escolher o prêmio de cada modalidade nas Configurações)
  robo_premios(p) {
    const lista = (p.lista || []).slice(0, 80).map(x => ({ nome: String(x.nome || '').slice(0, 80), categoria: String(x.categoria || '').slice(0, 40), pontos: Number(x.pontos) || 0 }));
    if (lista.length) PropertiesService.getScriptProperties().setProperty('PREMIOS', JSON.stringify({ lista: lista, em: fmt(agora()) }));
    return { ok: true };
  },
  // v2.10: o OneDrive do robô falhou: guarda o PDF do resgate no Google Drive (pasta das imagens › Comprovantes)
  robo_arquivo(p) {
    if (!p.pdf) return erro('PDF vazio.');
    const raiz = pastaImagens(); const it = raiz.getFoldersByName('Comprovantes');
    const pasta = it.hasNext() ? it.next() : raiz.createFolder('Comprovantes');
    const arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(p.pdf), 'application/pdf', String(p.nome || (p.ref + '.pdf')).slice(0, 150)));
    return { ok: true, id: arq.getId() };
  },
  robo_atualizar(p) {
    atualizarResgate(p.id, p);
    return { ok: true };
  },

  robo_comando(p) {
    const sh = aba('Comandos'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Comando não encontrado');
    sh.getRange(l, 4).setValue(p.status || 'OK');
    sh.getRange(l, 6).setValue(fmt(agora()));
    sh.getRange(l, 7).setValue(p.mensagem || '');
    const v = sh.getRange(l, 1, 1, 3).getValues()[0];
    if (p.status === 'ERRO') registrarErro({ origem: 'comando', ref: v[0], etapa: v[1], mensagem: p.mensagem });
    if (v[1] === 'FECHAR_CAIXA_EVO') {
      const ts = aba('Turnos'); const tl = linhaPorId(ts, v[2]);
      if (tl) ts.getRange(tl, T['Caixa EVO']).setValue(p.status === 'OK' ? 'FECHADO ' + fmt(agora(), 'HH:mm') : 'ERRO: ' + (p.mensagem || ''));
      // o total informado pelo caixa (do papel do EVO) vale mais que a leitura do robô
      const manual = PropertiesService.getScriptProperties().getProperty('EVOMAN_' + v[2]);
      if (p.qtdEvoPagas && typeof p.qtdEvoPagas === 'object' && !PropertiesService.getScriptProperties().getProperty('EVOPAGASMAN_' + v[2]))
        PropertiesService.getScriptProperties().setProperty('EVOPAGAS_' + v[2], JSON.stringify(p.qtdEvoPagas).slice(0, 500));
      if (tl && !manual && p.qtdEvo !== undefined && p.qtdEvo !== null && p.qtdEvo !== '' && !(Number(p.qtdEvo) === 0 && ((montarRelatorioBase(v[2]) || {}).qtdTotalRobo || 0) > 0)) /* v2.10.1: EVO 0 com resgates no app = leitura errada */ ts.getRange(tl, T['Qtd EVO (B.PICHILAUMAIS)']).setValue(Number(p.qtdEvo));
      // v2.17: com destino no agente único, o relatório do app sai logo depois do fechamento do EVO (sem esperar o robô)
      if (auDestino('R:' + v[2])) { try { auImprimirRelatorio(v[2]); } catch (e) { registrarErro({ origem: 'agente único', ref: v[2], etapa: 'RELATORIO', mensagem: e.message }); } }
    }
    return { ok: true };
  }
};

// ------------------------------------------------------------------ erros: diagnóstico + sugestão + correção
// Cada regra: quando a mensagem combina, explica a causa, sugere o que fazer e, se der, oferece uma correção automática.
const REGRAS_ERRO = [
  // v2.27.0: erros do ClubPetro que apareciam como "não identificado"
  { re: /Não apareceu a confirmação do ClubPetro depois de Finalizar/i, cod: 'CLUB_SEM_CONFIRMACAO', causa: 'O ClubPetro não mostrou a confirmação depois de Finalizar (site lento).', sug: 'Confira no Histórico do ClubPetro se o resgate aconteceu. Se aconteceu, entregue o banho e marque Resolvido; se não, peça ao cliente para tentar de novo no totem.', fix: '' },
  { re: /não consegui ler o código no comprovante/i, cod: 'CLUB_SEM_CODIGO', causa: 'O resgate foi feito no ClubPetro, mas o robô não leu o código no comprovante.', sug: 'Pegue o código no Histórico do ClubPetro e confira o resgate no painel; depois marque Resolvido.', fix: '' },
  { re: /^Destravado por /i, cod: 'DESTRAVADO', causa: 'Resgate travado e destravado à mão pelo caixa.', sug: 'Confira no Histórico do ClubPetro se houve resgate; se não houve, cancele no painel do app.', fix: '' },
  { re: /LOGIN_EVO/i, cod: 'LOGIN_EVO', causa: 'O robô não conseguiu entrar no EVO com o login do caixa.',
    sug: 'Confira em Usuários se o caixa tem login e senha do EVO corretos. Depois, repita o resgate ou o comando.', fix: 'REPETIR' },
  { re: /LOGIN_CLUBPETRO/i, cod: 'LOGIN_CLUBPETRO', causa: 'O ClubPetro pediu login e o robô não conseguiu entrar.',
    sug: 'Confira login e senha do portal ClubPetro em Configurações do posto.', fix: '' },
  { re: /ticket|senha do evo|n[uú]mero do ticket/i, cod: 'EVO_TICKET', causa: 'O EVO não mostrou o número da senha a tempo (lentidão ou mudança na tela).',
    sug: 'Confira no EVO se a senha saiu. Se saiu, use Resolver com o número. Se acontecer várias vezes, mande a pasta diagnostico do robô para a TI.', fix: '' },
  { re: /Adicionar pr[eê]mio|bot[aã]o \+|pr[eê]mio/i, cod: 'CLUB_PREMIO', causa: 'O robô não achou o botão do prêmio no ClubPetro (a tela pode ter mudado).',
    sug: 'Confira no ClubPetro se o Banho aparece em Serviço. Se a tela mudou, envie a pasta diagnostico do robô para a TI ajustar.', fix: '' },
  { re: /impress|imprimir|printer|pdf-to-printer/i, cod: 'IMPRESSAO', causa: 'Falha ao imprimir (impressora desligada, sem papel ou nome trocado).',
    sug: 'Confira a impressora (ligada, com papel) e a escolhida na engrenagem. A correção reimprime.', fix: 'REIMPRIMIR' },
  { re: /Target page|browser has been closed|Navegador fechado|context.*closed/i, cod: 'NAVEGADOR', causa: 'A janela do navegador do robô foi fechada no meio do trabalho.',
    sug: 'Não feche as janelas do robô. A correção repete a tarefa.', fix: 'REPETIR' },
  { re: /Timeout|timed out|net::|ERR_|ECONN|fetch failed/i, cod: 'REDE', causa: 'Lentidão ou queda de internet/rede (ClubPetro, EVO ou servidor).',
    sug: 'Confira a internet e a rede do posto. A correção repete a tarefa.', fix: 'REPETIR' },
];
// v2.22.0: tira da mensagem os tempos de cada passo ("Tempo 40s · ClubPetro 23s [...] · EVO 10s [ticket 5 · impressão 0 ...]")
function semTempos(msg) { return String(msg || '').replace(/\[[^\]]*\]/g, '').replace(/Tempo \d+s( · [A-Za-zÀ-ú]+ \d+s( \([^)]*\))?)*/g, '').trim(); }
function diagnosticar(msg) {
  const r = REGRAS_ERRO.find(x => x.re.test(semTempos(msg)));
  return r || { cod: 'OUTRO', causa: 'Erro não identificado automaticamente.', sug: 'Envie a mensagem e a pasta diagnostico do robô para a TI analisar.', fix: '' };
}
function chaveErro(origem, etapa, causa) { return [origem, etapa, String(causa || '').replace(/\d{2,}/g, '#')].join(' | '); }
function gruposDeErros(erros) {   // erros já do mais novo para o mais velho
  const g = {}, ordem = [];
  erros.forEach(e => {
    const k = chaveErro(e.origem, e.etapa, e.causa);
    if (!g[k]) { g[k] = { chave: k, origem: e.origem, etapa: e.etapa, causa: e.causa, sugestao: e.sugestao, correcao: e.correcao, total: 0, pendentes: 0, ultimo: e.data, primeiro: e.data, caixas: {}, dias: {}, ocorrencias: [] }; ordem.push(k); }
    const x = g[k]; x.total++; if (e.situacao === 'PENDENTE') x.pendentes++; x.primeiro = e.data;
    if (e.caixa) x.caixas[e.caixa] = 1; const dia = String(e.data).slice(0, 10); x.dias[dia] = (x.dias[dia] || 0) + 1;
    if (x.ocorrencias.length < 150) x.ocorrencias.push({ id: e.id, data: e.data, caixa: e.caixa, ref: e.ref, mensagem: String(e.mensagem || '').slice(0, 300), situacao: e.situacao, correcao: e.correcao, resultado: e.resultado });
  });
  return ordem.map(k => g[k]).map(x => Object.assign(x, { caixas: Object.keys(x.caixas), dias: Object.keys(x.dias).map(d => ({ dia: d, qtd: x.dias[d] })) }))
    .sort((a, b) => (b.pendentes > 0) - (a.pendentes > 0));
}
const CAB_ERROS = ['ID', 'Data', 'Origem', 'Referência', 'Caixa', 'Etapa', 'Mensagem', 'Diagnóstico', 'Sugestão', 'Correção automática', 'Aplicar?', 'Situação', 'Resultado', 'Decidido por'];
function abaErros() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('Erros');
  if (!sh) {
    sh = ss.insertSheet('Erros');
    sh.getRange(1, 1, 1, CAB_ERROS.length).setValues([CAB_ERROS]).setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}
function registrarErro(o) {
  try {
    const d = diagnosticar(o.mensagem);
    const fix = d.fix === 'REIMPRIMIR' && o.origem !== 'resgate' ? 'REPETIR' : d.fix;
    if (fix === 'REPETIR' && o.origem === 'resgate') { /* resgate: só o robô sabe retomar; vira REPETIR_RESGATE se o resgate já passou do ClubPetro */ }
    const id = novoId('E');
    abaErros().appendRow([id, fmt(agora()), o.origem, o.ref || '', o.caixa || '', o.etapa || '', String(o.mensagem || '').slice(0, 500),
      d.causa, d.sug, fix ? (fix === 'REIMPRIMIR' ? 'Reimprimir' : 'Repetir') : '', '', 'PENDENTE', '', '']);
    avisarErro(o, d, id);
  } catch (e) { console.error('registrarErro', e); }
}
// aviso por e-mail (e Teams, se configurado), no máximo 1 por tipo de erro a cada 30 min
function avisarErro(o, d, id) {
  const c = CacheService.getScriptCache();
  if (c.get('aviso_erro:' + d.cod)) return;
  c.put('aviso_erro:' + d.cod, '1', 1800);
  const assunto = 'Resgate de banho · ' + cfgValor('POSTO') + ' · erro: ' + d.causa;
  const corpo = 'Origem: ' + o.origem + (o.caixa ? ' · Caixa: ' + o.caixa : '') + '\nMensagem: ' + String(o.mensagem || '').slice(0, 300) +
    '\n\nDiagnóstico: ' + d.causa + '\nSugestão: ' + d.sug + '\n\nVeja e decida em: painel › engrenagem › Erros e sugestões (ID ' + id + ').';
  const para = cfgValor('EMAIL_ERROS') || cfgValor('EMAIL_APROVACAO');
  try { if (para) MailApp.sendEmail(para, assunto, corpo); } catch (e) {}
  const hook = cfgValor('TEAMS_WEBHOOK');
  if (hook) {
    try { UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ text: assunto + '\n\n' + corpo }) }); } catch (e) {}
  }
}

function atualizarResgate(id, p) {
  const sh = aba('Resgates');
  const l = linhaPorId(sh, id);
  if (!l) return;
  const set = (col, val) => { if (val !== undefined && val !== null) sh.getRange(l, R[col]).setValue(val); };
  set('Status', p.status);
  set('Etapa', p.etapa);
  set('Mensagem', p.mensagem);
  if (p.codigo) sh.getRange(l, R['Código resgate']).setNumberFormat('@').setValue(p.codigo);
  if (p.cliente) {   // v2.12.4: nome e último sobrenome do cliente (para o caixa conferir)
    if (sh.getRange(1, R['Cliente']).getValue() !== 'Cliente') sh.getRange(1, R['Cliente'], 1, 2).setValues([['Cliente', 'Totem']]).setFontWeight('bold');
    sh.getRange(l, R['Cliente']).setValue(String(p.cliente).slice(0, 40));
  }
  if (p.ticket) sh.getRange(l, R['Ticket EVO']).setNumberFormat('@').setValue(String(p.ticket));
  set('Arquivo PDF', p.arquivo);
  if (p.status === 'CONCLUIDO') {
    sh.getRange(l, R['Concluído em']).setValue(fmt(agora()));
    const h = CacheService.getScriptCache().get('cpfid:' + id);
    if (h) CacheService.getScriptCache().put('cpfok:' + h + ':' + String(sh.getRange(l, R['Tipo']).getValue() || 'banho'), String(Date.now()), ESPERA_MESMO_CPF_SEG + 30);
  }
  const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
  const tecnico = p.status === 'VERIFICAR' || (p.status === 'ERRO' && p.etapa === 'FALHA') ||
                  (p.status === 'CONCLUIDO' && (p.etapa === 'SEM_IMPRESSAO' || /impressora falhou|n[aã]o imprimiu/i.test(semTempos(p.mensagem))));   // v2.22.0: os tempos ("impressão 0", "ticket 5") não são erro
  if (tecnico) {
    const tl = linhaPorId(aba('Turnos'), String(v[R['Turno'] - 1]));
    registrarErro({ origem: 'resgate', ref: id, etapa: p.etapa || v[R['Etapa'] - 1], mensagem: p.mensagem || v[R['Mensagem'] - 1],
                    caixa: tl ? aba('Turnos').getRange(tl, T['Caixa']).getValue() : '' });
  }
  const ant = JSON.parse(CacheService.getScriptCache().get('st:' + id) || '{}');
  statusCache(id, {
    status: v[R['Status'] - 1], etapa: v[R['Etapa'] - 1],
    mensagem: p.msgCliente || v[R['Mensagem'] - 1], ticket: v[R['Ticket EVO'] - 1],
    pontos: p.pontos !== undefined ? Number(p.pontos) : ant.pontos,      // saldo do cliente (para o totem)
    custo: p.custo !== undefined ? Number(p.custo) : ant.custo           // pontos deste resgate
  });
}

// ------------------------------------------------------------------ agente de impressão (computador de cada caixa)

function agenteToken() {
  let t = cfgValor('AGENTE_TOKEN');
  if (!t) { t = Utilities.getUuid().replace(/-/g, ''); setCfg('AGENTE_TOKEN', t); }
  return t;
}
function abaImpressoes() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('Impressoes');
  if (!sh) {
    sh = ss.insertSheet('Impressoes');
    const cab = ['ID', 'Tipo', 'Referência', 'Turno', 'Operador', 'Criado em', 'Arquivo', 'Destino (agente)'];
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@'); sh.getRange('F:F').setNumberFormat('@');
  }
  if (sh.getRange(1, 8).getValue() === '') sh.getRange(1, 8).setValue('Destino (agente)').setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF');
  if (sh.getRange(1, 9).getValue() === '') sh.getRange(1, 9).setValue('Arquivo PDF').setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF');
  return sh;
}
function nomesAgentes() {
  const a = JSON.parse(PropertiesService.getScriptProperties().getProperty('AGENTES') || '{}');
  return Object.keys(a).sort().map(k => ({ nome: k, ligado: Date.now() - a[k].visto < 90000 }));
}

const AGENTE = {
  // v2.15: o agente (oculto) informa as impressoras do computador e recebe as escolhidas no painel
  agente_registrar(p) {
    const props = PropertiesService.getScriptProperties(); const nome = String(p.nome || 'agente').slice(0, 40);
    let ags = {}; try { ags = JSON.parse(props.getProperty('AGENTES2') || '{}'); } catch (e) {}
    ags[nome] = { lista: (p.lista || []).slice(0, 30), padrao: String(p.padrao || ''), visto: Date.now(), versao: String(p.versao || ''), computador: String(p.computador || '').slice(0, 60) };
    props.setProperty('AGENTES2', JSON.stringify(ags));
    let cfg = {}; try { cfg = JSON.parse(props.getProperty('AGENTES_CFG') || '{}')[nome] || {}; } catch (e) {}
    return { ok: true, cfg };
  },
  // sinal de vida + o que o agente está usando (aparece na engrenagem do painel)
  agente_sinal(p) {
    const props = PropertiesService.getScriptProperties();
    const ags = JSON.parse(props.getProperty('AGENTES') || '{}');
    ags[String(p.nome || 'agente').slice(0, 40)] = { visto: Date.now(), versao: p.versao || '', impressoras: p.impressoras || {}, operadores: p.operadores || [] };
    props.setProperty('AGENTES', JSON.stringify(ags));
    return { ok: true };
  },
  agente_operadores() {
    const sh = aba('Usuarios'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, operadores: [] };
    const vals = sh.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues();
    return { ok: true, operadores: vals.filter(v => v[3] === 'ATIVO' && (v[U['Perfil'] - 1] || 'CAIXA') === 'CAIXA')
      .map(v => ({ usuario: v[0], nome: v[1] })).sort((a, b) => String(a.nome).localeCompare(String(b.nome))) };
  },
  // impressões novas (depois do ID 'desde'), dos caixas escolhidos no agente (vazio = todos)
  agente_pendentes(p) {
    // espera curta: devolve assim que chegar impressão nova (o robô grava o último ID no cache)
    if (p.esperar) {
      try {
        const c = CacheService.getScriptCache(), desde0 = Number(p.desde || 0), fim = Date.now() + 8000;
        while (Date.now() < fim && Number(c.get('ult_impressao') || 0) <= desde0) Utilities.sleep(300);
      } catch (e) { /* sem espera */ }
    }
    const sh = abaImpressoes(); const n = sh.getLastRow();
    const desde = Number(p.desde || 0), ops = p.operadores || [];
    if (n < 2) return { ok: true, itens: [], ultimo: String(desde) };
    const ini = Math.max(2, n - 199);
    const vals = sh.getRange(ini, 1, n - ini + 1, 9).getValues();
    const eu = String(p.nome || '');
    let ultimo = desde;
    const itens = [];
    vals.forEach(v => {
      const id = Number(v[0]);
      if (id > ultimo) ultimo = id;
      if (id <= desde) return;
      const destino = String(v[7] || '');
      if (destino) { if (destino !== eu) return; }                 // tem dono: só o agente escolhido imprime
      else if (ops.length && ops.indexOf(String(v[4])) < 0) return; // sem dono: vale o filtro de caixas
      itens.push({ id: String(v[0]), tipo: v[1], ref: v[2], operador: v[4], arquivo: v[6], pdf: v[8] || '', impressora: CacheService.getScriptCache().get('destImp:' + v[2]) || '' });   // v2.19: impressora escolhida no totem/caixa
    });
    return { ok: true, itens: itens.slice(0, 20), ultimo: String(ultimo) };
  },
  agente_imagem(p) {
    if (String(p.arquivo || '').indexOf('CACHE:') === 0) { const t = cacheGrandeGet('cupom:' + String(p.arquivo).slice(6)); if (t && t.charAt(0) === '{') return Object.assign({ ok: true }, JSON.parse(t)); return t ? { ok: true, png: t } : erro('Esse cupom venceu. Imprima de novo.'); }
    try { return { ok: true, png: Utilities.base64Encode(DriveApp.getFileById(p.arquivo).getBlob().getBytes()) }; }
    catch (e) { return erro('Imagem não encontrada'); }
  }
};

// ------------------------------------------------------------------ caixa

const CAIXA = {
  caixa_estado(p) {
    const s = p._sessao, abertos = turnosAbertos();
    const meus = abertos.filter(t => podeVerTurno(s, t.id));
    let turno = null;
    if (p.turnoId) turno = meus.find(t => t.id === p.turnoId) || null;
    if (!turno && !p.lista && !ehAuditor(s) && meus.length === 1) turno = meus[0];     // um só: entra direto
    if (turno) turno.meu = true;
    return { ok: true, posto: cfgValor('POSTO'), turno: turno, roboOnline: roboOnline(),
             abertos: meus, imprimirNoRobo: cfgValor('IMPRIMIR_NO_ROBO') !== 'NAO',
             errosPendentes: ehAuditor(s) ? (() => { const e = SpreadsheetApp.getActive().getSheetByName('Erros'); if (!e || e.getLastRow() < 2) return 0;
               return e.getRange(2, 12, e.getLastRow() - 1, 1).getValues().filter(x => x[0] === 'PENDENTE').length; })() : 0,
             agentes: (() => { const a = JSON.parse(PropertiesService.getScriptProperties().getProperty('AGENTES') || '{}');
               return Object.keys(a).map(k => ({ nome: k, ligado: Date.now() - a[k].visto < 90000, impressoras: a[k].impressoras, operadores: ehAuditor(s) ? a[k].operadores : (a[k].operadores || []).filter(o => o === s.u) })); })(),
             roboVersao: CacheService.getScriptCache().get('robo_versao') || '',
             fecharSoComOpnf: cfgValor('FECHAR_SO_COM_OPNF') === 'SIM', agenteUnico: !!auCfg().url, servidorVersao: VERSAO_SERVIDOR, fichasPagas: fichasPagasConfig(), abasCaixa: abasCaixaCfg(),
             usuario: p._sessao.u, nome: p._sessao.n, admin: p._sessao.a,
             perfil: p._sessao.a ? 'AUDITOR' : (p._sessao.p || 'CAIXA') };
  },

  // nomes para o menu de abertura de turno (caixas ativos)
  caixa_operadores(p) {
    const sh = aba('Usuarios'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, operadores: [] };
    const vals = sh.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues();
    const auditor = ehAuditor(p._sessao);
    const ops = vals.filter(v => v[3] === 'ATIVO' && (v[U['Perfil'] - 1] || 'CAIXA') === 'CAIXA' && (auditor || v[0] === p._sessao.u))
      .map(v => ({ usuario: v[0], nome: v[1], temEvo: !!credEvoDoUsuario(v[0]), aberto: !!turnoAberto(v[0]) }))
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
    return { ok: true, operadores: ops };
  },

  // ---------- tela do auditor
  caixa_usuarios() {
    const sh = aba('Usuarios'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, usuarios: [] };
    const props = PropertiesService.getScriptProperties();
    const vals = sh.getRange(2, 1, n - 1, ABAS.Usuarios.length).getDisplayValues();
    return { ok: true, usuarios: vals.map(v => ({
      usuario: v[0], nome: v[1], status: v[3], ultimo: v[6], perfil: v[U['Perfil'] - 1] || 'CAIXA',
      loginEvo: v[U['Login EVO'] - 1], temSenhaEvo: !!props.getProperty('EVO_' + v[0]), codFunc: v[U['Código funcionário'] - 1] || '' })) };
  },

  // v2.20.3: lista de colaboradores para escolher o código do funcionário (do Parciais ou de planilha anexada)
  caixa_colaboradores() {
    let l = []; try { l = JSON.parse(cfgValor('COLABORADORES') || '[]'); } catch (e) { l = []; }
    return { ok: true, lista: l, fonte: cfgValor('COLABORADORES_FONTE'), em: cfgValor('COLABORADORES_EM'),
             parciais: cfgValor('PARCIAIS_PLANILHA'), parciaisPosto: cfgValor('PARCIAIS_POSTO') };
  },
  caixa_salvarColaboradores(p) {
    const l = colabLimpos(p.lista);
    if (!l.length) return erro('A planilha não tem colaboradores (colunas: codigo, nome, funcao).');
    gravarColabs(l, 'PLANILHA');
    return { ok: true, qtd: l.length };
  },
  caixa_importarParciais(p) {
    const ref = String(p.planilha || cfgValor('PARCIAIS_PLANILHA') || '').trim();
    const id = (/\/d\/([\w-]{20,})/.exec(ref) || [])[1] || (/^[\w-]{20,}$/.test(ref) ? ref : '');
    if (!id) return erro('Cole o link da planilha "Parciais de Venda – Controle".');
    const posto = String(p.posto || cfgValor('PARCIAIS_POSTO') || '').trim();
    // lê pela exportação da própria conta (sem permissão nova): aba Config, uma linha por posto com o JSON
    const r = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:csv&sheet=Config&headers=1',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return erro('Não consegui abrir a planilha do Parciais (' + r.getResponseCode() + '). Confira o link e se a conta do Banho tem acesso.');
    const linhas = Utilities.parseCsv(r.getContentText());
    if (linhas.length < 2) return erro('A aba Config do Parciais está vazia.');
    const cab = linhas[0].map(c => String(c).trim().toLowerCase()), iP = cab.indexOf('posto'), iJ = cab.indexOf('json');
    if (iP < 0 || iJ < 0) return erro('A aba Config do Parciais não tem as colunas Posto e JSON.');
    const corpo = linhas.slice(1).filter(x => x[iP]);
    const row = corpo.find(x => String(x[iP]).trim().toUpperCase() === posto.toUpperCase()) || (corpo.length === 1 ? corpo[0] : null);
    if (!row) return erro('Posto "' + posto + '" não encontrado no Parciais. Postos lá: ' + corpo.map(x => x[iP]).join(', '));
    let js = {}; try { js = JSON.parse(row[iJ]); } catch (e) { return erro('Não consegui ler o JSON do posto no Parciais.'); }
    const l = colabLimpos((js.colaboradores || []).filter(k => k && k.ativo !== false).map(k => ({ cod: k.cod, nome: k.nome, funcao: k.funcao, ini: k.ini, fim: k.fim,
      escala: (Array.isArray(k.escalas) && k.escalas.length ? k.escalas[k.escalas.length - 1].tipo : k.escala) || '', escalas: k.escalas })));
    if (!l.length) return erro('O posto ' + row[iP] + ' não tem colaboradores ativos no Parciais.');
    setCfg('PARCIAIS_PLANILHA', id); setCfg('PARCIAIS_POSTO', String(row[iP]).trim());
    gravarColabs(l, 'PARCIAIS ' + String(row[iP]).trim());
    return { ok: true, qtd: l.length };
  },

  caixa_salvarUsuario(p) {
    const usuario = normUsuario(p.usuario), nome = String(p.nome || '').trim();
    const perfil = String(p.perfil || 'CAIXA').toUpperCase(), status = p.status === 'BLOQUEADO' ? 'BLOQUEADO' : 'ATIVO';
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario) || usuario === 'admin') return erro('Usuário: de 3 a 30 letras ou números, sem espaço.');
    if (nome.length < 3) return erro('Informe o nome completo.');
    if (PERFIS.indexOf(perfil) < 0) return erro('Perfil inválido.');
    const codFunc = String(p.codFunc || '').trim();   // v2.20.3: código do funcionário (o mesmo do Parciais/Comanda)
    if (codFunc && !/^[0-9A-Za-z._-]{1,20}$/.test(codFunc)) return erro('Código do funcionário: só números ou letras, sem espaço.');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const sh = aba('Usuarios'); let l = linhaPorId(sh, usuario);
      if (!String(sh.getRange(1, U['Código funcionário']).getValue() || '')) sh.getRange(1, U['Código funcionário']).setValue('Código funcionário');
      const novo = !l;
      if (novo) {
        if (String(p.senha || '').length < 6) return erro('Defina uma senha inicial com pelo menos 6 caracteres.');
        sh.appendRow([usuario, nome, hashSenha(String(p.senha)), status, fmt(agora()), fmt(agora()), '', perfil, String(p.loginEvo || '').trim(), '']);
        l = sh.getLastRow();
        sh.getRange(l, U['Código funcionário']).setNumberFormat('@').setValue(codFunc);
      } else {
        sh.getRange(l, U['Nome']).setValue(nome);
        sh.getRange(l, U['Status']).setValue(status);
        sh.getRange(l, U['Perfil']).setValue(perfil);
        sh.getRange(l, U['Login EVO']).setNumberFormat('@').setValue(String(p.loginEvo || '').trim());
        if (p.codFunc !== undefined) sh.getRange(l, U['Código funcionário']).setNumberFormat('@').setValue(codFunc);
        sh.getRange(l, U['Atualizado em']).setValue(fmt(agora()));
        if (status === 'BLOQUEADO') encerrarSessoes(o => o.u === usuario);
      }
      const props = PropertiesService.getScriptProperties();
      if (p.senhaEvo) props.setProperty('EVO_' + usuario, String(p.senhaEvo));
      if (p.apagarSenhaEvo) props.deleteProperty('EVO_' + usuario);
      aba('Solicitacoes').appendRow([novoId('S'), usuario, nome, novo ? 'CADASTRO PELO AUDITOR' : 'ALTERAÇÃO PELO AUDITOR',
        'FEITO POR ' + p.caixa, fmt(agora()), fmt(agora())]);
      return { ok: true };
    } finally { lock.releaseLock(); }
  },

  caixa_definirSenhaUsuario(p) {
    const usuario = normUsuario(p.usuario), senha = String(p.senha || '');
    if (senha.length < 6) return erro('A senha precisa ter pelo menos 6 caracteres.');
    const sh = aba('Usuarios'); const l = linhaPorId(sh, usuario);
    if (!l) return erro('Usuário não encontrado.');
    sh.getRange(l, U['Senha (protegida)']).setValue(hashSenha(senha));
    sh.getRange(l, U['Atualizado em']).setValue(fmt(agora()));
    encerrarSessoes(o => o.u === usuario);
    aba('Solicitacoes').appendRow([novoId('S'), usuario, sh.getRange(l, U['Nome']).getValue(), 'SENHA DEFINIDA PELO AUDITOR',
      'FEITO POR ' + p.caixa, fmt(agora()), fmt(agora())]);
    return { ok: true };
  },

  // imagem de uma impressão para o navegador do caixa imprimir
  caixa_imagem(p) {
    let turnoId = p.ref;
    if (p.tipo === 'senha') {
      const rs = aba('Resgates'); const rl = linhaPorId(rs, p.ref);
      if (!rl) return erro('Resgate não encontrado');
      turnoId = String(rs.getRange(rl, R['Turno']).getValue()).replace(/^(REF|PAGO):/, '');   // v2.18: refeição e ficha paga
    }
    if (!podeVerTurno(p._sessao, turnoId)) return erro('Esse turno é de outro caixa.');
    { const pc = cacheGrandeGet('imgc:' + p.tipo + ':' + p.ref);   // v2.20.1: memória rápida primeiro
      if (pc) return { ok: true, pronta: true, png: pc, pdf: cacheGrandeGet('pdfc:' + p.tipo + ':' + p.ref) || '' }; }
    const fid = PropertiesService.getScriptProperties().getProperty('IMG_' + p.tipo + '_' + p.ref);
    if (!fid) return { ok: true, pronta: false };
    return { ok: true, pronta: true, png: Utilities.base64Encode(DriveApp.getFileById(fid).getBlob().getBytes()) };
  },

  // ---------- erros e sugestões (auditor)
  caixa_erros() {
    const sh = abaErros(); const n = sh.getLastRow();
    if (n < 2) return { ok: true, erros: [], grupos: [] };
    const ini = Math.max(2, n - 1999);   // v2.27.0: últimos 2000, agrupados
    const vals = sh.getRange(ini, 1, n - ini + 1, CAB_ERROS.length).getDisplayValues().reverse();
    const erros = vals.map(v => ({ id: v[0], data: v[1], origem: v[2], ref: v[3], caixa: v[4], etapa: v[5], mensagem: v[6],
      causa: v[7], sugestao: v[8], correcao: v[9], aplicar: v[10], situacao: v[11], resultado: v[12] }));
    erros.forEach(e => { if (/não identificado/i.test(e.causa)) { const d = diagnosticar(e.mensagem); if (d.cod !== 'OUTRO') { e.causa = d.causa; e.sugestao = d.sug; } } });   // erros antigos ganham o diagnóstico novo
    return { ok: true, erros: erros.slice(0, 100), grupos: gruposDeErros(erros) };
  },
  // v2.27.0: marca como resolvido (ou ignorado) um grupo inteiro de erros pendentes, ou todos, com observação
  caixa_resolverErros(p) {
    const sh = abaErros(); const n = sh.getLastRow(); if (n < 2) return { ok: true, qtd: 0 };
    const ini = Math.max(2, n - 1999), vals = sh.getRange(ini, 1, n - ini + 1, CAB_ERROS.length).getDisplayValues();
    const obs = String(p.obs || '').trim().slice(0, 300), sit = p.ignorar ? 'IGNORADA' : 'RESOLVIDA';
    const quem = (p.caixa || '') + ' · ' + fmt(agora());
    const res = (p.ignorar ? 'Ignorado' : 'Resolvido sem o Claude') + (obs ? ': ' + obs : '.');
    let qtd = 0;
    vals.forEach((v, i) => {
      if (v[11] !== 'PENDENTE') return;
      let causa = v[7]; if (/não identificado/i.test(causa)) { const d = diagnosticar(v[6]); if (d.cod !== 'OUTRO') causa = d.causa; }
      if (!p.todos && chaveErro(v[2], v[5], causa) !== p.chave) return;
      sh.getRange(ini + i, 11, 1, 4).setValues([['NÃO', sit, res, quem]]); qtd++;
    });
    return { ok: true, qtd };
  },
  caixa_decidirErro(p) {
    const sh = abaErros(); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Erro não encontrado.');
    const v = sh.getRange(l, 1, 1, CAB_ERROS.length).getValues()[0];
    if (v[11] !== 'PENDENTE') return erro('Esse erro já foi decidido.');
    let resultado = 'Nada feito.';
    if (p.aplicar) {
      const correcao = v[9], origem = v[2], ref = String(v[3]);
      if (correcao === 'Reimprimir' && origem === 'resgate') { criarComando('REIMPRIMIR', ref); resultado = 'Reimpressão enviada ao robô.'; }
      else if (correcao === 'Repetir' && origem === 'comando') {
        const cs = aba('Comandos'); const cl = linhaPorId(cs, ref);
        if (cl) { const cv = cs.getRange(cl, 1, 1, 3).getValues()[0]; criarComando(cv[1], cv[2]); resultado = 'Comando ' + cv[1] + ' enviado de novo ao robô.'; }
      } else if (correcao === 'Repetir' && origem === 'resgate') {
        resultado = 'Peça ao cliente para tentar de novo no totem (nenhum ponto foi gasto se o resgate não passou do ClubPetro). Se passou, use Resolver.';
      } else resultado = 'Sem correção automática: siga a sugestão.';
    }
    sh.getRange(l, 11, 1, 4).setValues([[p.aplicar ? 'SIM' : 'NÃO', p.aplicar ? 'APLICADA' : 'IGNORADA', resultado, p.caixa + ' · ' + fmt(agora())]]);
    return { ok: true, resultado: resultado };
  },

  // ---------- configuração do posto (auditor)
  // v2.9: modalidades de resgate (auditor)
  caixa_modalidades() {
    let premios = {};
    try { premios = JSON.parse(PropertiesService.getScriptProperties().getProperty('PREMIOS') || '{}'); } catch (e) {}
    return { ok: true, modalidades: modalidadesConfig(), premios: premios };
  },
  caixa_salvarModalidades(p) {
    const lista = (p.modalidades || []).filter(x => x && x.id && x.id !== 'banho').slice(0, 10).map(x => ({
      id: String(x.id).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20), nome: String(x.nome || '').trim().slice(0, 30),
      categoria: String(x.categoria || '').trim().slice(0, 40), produto: String(x.produto || '').trim().slice(0, 80),
      usaEvo: !!x.usaEvo, botaoEvo: String(x.botaoEvo || '').trim().slice(0, 40), ativo: x.ativo !== false }));
    for (const x of lista) if (!x.id || !x.nome || !x.produto) return erro('Cada modalidade precisa de nome e prêmio do ClubPetro.');
    setCfg('MODALIDADES', JSON.stringify(lista));
    setCfg('CONFIG_VERSAO', String(Date.now()));
    return { ok: true, modalidades: modalidadesConfig() };
  },
  // v2.9: resgates de refeição e outras modalidades (só consulta no painel)
  caixa_refeicoes(p) {
    const sh = aba('Resgates'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, lista: [] };
    const v = sh.getRange(2, 1, n - 1, ABAS.Resgates.length).getDisplayValues();
    const dia = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
    const de = String(p.de || ''), ate = String(p.ate || '9999');
    const mods = {}; modalidadesConfig().forEach(x => mods[x.id] = x.nome);
    const lista = v.filter(r => r[R['Tipo'] - 1] && r[R['Tipo'] - 1] !== 'banho')
      .filter(r => { const d = dia(r[R['Data/hora'] - 1]); return d >= de && d <= ate; })
      .map(r => ({ id: r[0], data: r[R['Data/hora'] - 1], tipo: r[R['Tipo'] - 1], nome: mods[r[R['Tipo'] - 1]] || r[R['Tipo'] - 1],
        status: r[R['Status'] - 1], codigo: r[R['Código resgate'] - 1], mensagem: r[R['Mensagem'] - 1], cliente: R['Cliente'] ? r[R['Cliente'] - 1] : '' }))
      .reverse().slice(0, 1000);
    return { ok: true, lista: lista };
  },
  // v2.12: código para instalar o robô em outro computador (15 min, uma vez)
  caixa_codigoInstalacao() {
    const c = CacheService.getScriptCache(); let cod = '';
    for (let i = 0; i < 6; i++) cod += Math.floor(Math.random() * 10);
    c.put('pareamento:' + cod, '1', 900);
    return { ok: true, codigo: cod };
  },
  // v2.12: resumo dos resgates do dia
  caixa_resumoDia(p) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p.data || '')); if (!m) return erro('Data inválida.');
    const br = m[3] + '/' + m[2] + '/' + m[1];
    const sh = aba('Resgates'); const n = sh.getLastRow();
    const v = n < 2 ? [] : sh.getRange(2, 1, n - 1, ABAS.Resgates.length).getDisplayValues();
    const doDia = v.filter(r => String(r[R['Data/hora'] - 1]).indexOf(br) === 0);
    const ts = aba('Turnos'); const nt = ts.getLastRow();
    const tv = nt < 2 ? [] : ts.getRange(2, 1, nt - 1, ABAS.Turnos.length).getDisplayValues();
    const caixaDoTurno = {}; tv.forEach(t => caixaDoTurno[t[0]] = t[T['Caixa'] - 1]);
    const mods = {}; modalidadesConfig().forEach(x => mods[x.id] = x.nome);
    const fichas = r => Number(r[R['Qtd fichas'] - 1]) || 1;
    const porTipo = {}, porCaixa = {}, recusas = {};
    doDia.forEach(r => {
      const tipo = r[R['Tipo'] - 1] || 'banho', st = r[R['Status'] - 1];
      const cx = caixaDoTurno[String(r[R['Turno'] - 1]).replace(/^(REF|PAGO):/, '')] || '—';
      const o = porTipo[tipo] = porTipo[tipo] || { nome: mods[tipo] || tipo, resgates: 0, fichas: 0, recusados: 0, cancelados: 0, emAndamento: 0 };
      const c = porCaixa[cx] = porCaixa[cx] || { caixa: cx, banho: 0, refeicao: 0, outros: 0, recusados: 0 };
      if (st === 'CONCLUIDO') { o.resgates++; o.fichas += fichas(r); if (tipo === 'banho') c.banho += fichas(r); else if (tipo === 'refeicao') c.refeicao += fichas(r); else c.outros += fichas(r); }
      else if (st === 'CANCELADO') o.cancelados++;
      else if (st === 'ERRO') { o.recusados++; c.recusados++; const mot = r[R['Etapa'] - 1] || 'OUTRO'; recusas[mot] = (recusas[mot] || 0) + 1; }
      else o.emAndamento++;
    });
    const turnos = tv.filter(t => String(t[T['Abertura'] - 1]).indexOf(br) === 0 || String(t[T['Fechamento'] - 1]).indexOf(br) === 0).map(t => {
      const rel = completarRelatorio(montarRelatorioBase(t[0])) || {};
      return { caixa: t[T['Caixa'] - 1], abertura: t[T['Abertura'] - 1], fechamento: t[T['Fechamento'] - 1], totalRobo: rel.qtdTotalRobo, totalEvo: rel.qtdEvo, externo: rel.qtdExterno };
    });
    return { ok: true, data: br, total: doDia.length, porTipo: Object.values(porTipo), porCaixa: Object.values(porCaixa), recusas, turnos };
  },
  // v2.12: "Impressão neste PDV" — o PDV avisa o que imprime e recebe o que é dele
  caixa_pdvImpressoes(p) {
    const c = CacheService.getScriptCache(); let mp = {};
    try { mp = JSON.parse(c.get('PDVS') || '{}'); } catch (e) {}
    mp[String(p.pdvId || 'pdv').slice(0, 40)] = { ops: (p.ops || []).slice(0, 20), todos: !!p.todos, senha: !!p.senha, fech: !!p.fech, em: Date.now() };
    c.put('PDVS', JSON.stringify(mp), 600);
    const sh = abaImpressoes(); const n = sh.getLastRow();
    const v = n < 2 ? [] : sh.getRange(Math.max(2, n - 80), 1, Math.min(81, n - 1), 9).getValues();
    const ultimo = v.reduce((a, r) => Math.max(a, Number(r[0]) || 0), Number(p.desde) || 0);
    if (p.desde === undefined || p.desde === null || p.desde === '') return { ok: true, itens: [], ultimo };
    const ops = (p.ops || []).map(normUsuario);
    const itens = v.filter(r => Number(r[0]) > Number(p.desde) && !String(r[7] || ''))
      .filter(r => r[1] !== 'senha' && p.fech && (r[1] === 'fechamento' || r[1] === 'relatorio'))   // v2.20.6: PDV não imprime senha (duplicava a do totem)
      .filter(r => p.todos || ops.indexOf(normUsuario(r[4])) >= 0)
      .map(r => ({ idn: Number(r[0]), tipo: r[1], ref: String(r[2]) }));
    return { ok: true, itens, ultimo };
  },
  // v2.12: pede ao robô a lista de impressoras do computador dele de novo
  caixa_atualizarImpressoras() { return { ok: true, comando: criarComando('LISTAR_IMPRESSORAS', '-') }; },
  // v2.21.0: Configurações do caixa › Impressoras e testes (PDV fechamento, totem senha/resgate, app robô)
  caixa_painelImpressoras() {
    const reg = totensReg(), dest = totemDestinos();
    const totens = Object.keys(reg).filter(k => Date.now() - (reg[k].em || 0) < 7 * 86400000)
      .map(k => ({ nome: reg[k].nome, agente: reg[k].agente, efetivo: reg[k].efetivo, dest: dest[k] || '', ligado: Date.now() - (reg[k].em || 0) < 15 * 60000 }));
    const info = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMPRESSORAS') || '{"lista":[],"padrao":""}');
    const sh = SpreadsheetApp.getActive().getSheetByName('LogImpressoras'); let log = [];
    if (sh && sh.getLastRow() > 1) { const n = sh.getLastRow(), ini = Math.max(2, n - 7); log = sh.getRange(ini, 1, n - ini + 1, 6).getDisplayValues().reverse().map(r => ({ quando: r[0], quem: r[1], onde: r[2], de: r[3], para: r[4], motivo: r[5] })); }
    return { ok: true, totens, agentes: TOTEM.totem_agentes().agentes || [], robo: { impressora: cfgValor('IMPRESSORA') || '', padrao: info.padrao || '' }, log };
  },
  caixa_definirImpressoraTotem(p) {
    const motivo = String(p.motivo || '').trim().slice(0, 150);
    if (motivo.length < 4) return erro('Escreva o motivo da troca de impressora.');
    const k = String(p.totem || '').toLowerCase().slice(0, 40); if (!k) return erro('Totem não informado.');
    const d = totemDestinos(), de = d[k] || '', para = String(p.dest || '').slice(0, 160);
    if (para && !/^A\|[^|]+\|/.test(para)) return erro('Destino inválido.');
    if (para) d[k] = para; else delete d[k];
    setCfg('TOTEM_DEST', JSON.stringify(d));
    logImpressora(p._sessao, 'Totem ' + (p.totem || '') + ' · senha/resgate', de || 'definido no totem', para || 'definido no totem', motivo);
    return { ok: true };
  },
  caixa_logImpressora(p) {
    const motivo = String(p.motivo || '').trim().slice(0, 150);
    if (motivo.length < 4) return erro('Escreva o motivo da troca de impressora.');
    logImpressora(p._sessao, String(p.onde || '').slice(0, 80), String(p.de || '').slice(0, 120), String(p.para || '').slice(0, 120), motivo);
    return { ok: true };
  },
  caixa_testeImpressao(p) {
    if (p.alvo === 'robo') return { ok: true, comando: criarComando('TESTE_IMPRESSAO', '-'), msg: 'Teste enviado ao robô.' };
    if (p.alvo !== 'totem') return erro('Teste inválido.');
    const k = String(p.totem || '').toLowerCase(), reg = totensReg()[k];
    let d = String(p.dest || totemDestinos()[k] || '').split('|'), agente = '', imp = '';
    if (d[0] === 'A') { agente = d[1]; imp = d.slice(2).join('|'); }
    else if (reg) { const e = String(reg.efetivo || '').split('|'); agente = e[0] === 'L' || e[0] === '' ? reg.agente : e[0] === 'A' ? e[1] : ''; imp = e[0] === 'A' ? e.slice(2).join('|') : e.slice(1).join('|'); }
    if (!agente) return erro('Esse totem não informou o agente dele (abra a tela do totem e espere 1 minuto).');
    const s = p._sessao || {};
    const ref = 'TESTE' + Date.now();
    const pdf = pdfTeste(['Teste de impressao', 'Banho - senha/resgate do totem', 'Totem: ' + (p.totem || ''), 'Agente: ' + agente, 'Impressora: ' + (imp || 'padrao'), 'Por: ' + (s.n || s.u || ''), fmt(agora())]);
    const pasta = pastaImagens(), arqPdf = pasta.createFile(pdf.setName(ref + '.pdf'));
    const c = CacheService.getScriptCache();
    let idn = Date.now(); const ult = Number(c.get('ult_impressao') || 0); if (idn <= ult) idn = ult + 1; c.put('ult_impressao', String(idn), 21600);
    if (imp) c.put('destImp:' + ref, imp.slice(0, 120), 3600);
    abaImpressoes().appendRow([String(idn), 'teste', ref, '', '', fmt(agora()), arqPdf.getId(), agente, arqPdf.getId()]);
    return { ok: true, msg: 'Teste enviado ao agente ' + agente + (imp ? ' (' + imp + ')' : '') + '.' };
  },
  // v2.13: atualização do robô (horário agendado ou agora)
  caixa_atualizacaoRobo(p) {
    if (p.hora !== undefined) {
      const h = String(p.hora || '').trim().toUpperCase();
      if (h !== 'MANUAL' && !/^\d{2}:\d{2}$/.test(h)) return erro('Horário inválido.');
      setCfg('ROBO_ATUALIZAR_HORA', h); setCfg('CONFIG_VERSAO', String(Date.now()));
    }
    const comando = p.agora ? criarComando('ATUALIZAR_ROBO', '-') : '';
    let nova = ''; try { nova = JSON.parse(UrlFetchApp.fetch('https://raw.githubusercontent.com/apoio-escada/resgate-banho/main/robo/versao.json?t=' + Date.now(), { muteHttpExceptions: true }).getContentText()).versao || ''; } catch (e) {}
    const x = cfgValor('ROBO_ATUALIZAR_HORA');
    return { ok: true, hora: x === 'MANUAL' ? '' : (x || '03:00'), versaoRobo: CacheService.getScriptCache().get('robo_versao') || '', versaoNova: nova, comando };
  },
  // v2.13.1: reimpressão com justificativa (fica escrita no resgate: quem, quando e por quê)
  caixa_reimprimirJust(p) {
    { const cc = CacheService.getScriptCache(); if (p.agente) { cc.put('dest:' + p.id, String(p.agente).slice(0, 40), 21600); if (p.impAgente) cc.put('destImp:' + p.id, String(p.impAgente).slice(0, 120), 21600); else cc.remove('destImp:' + p.id); } else cc.remove('dest:' + p.id); }   // v2.16: reimpressão no agente do PDV que pediu
    auGuardarDestino(p.id, p.du);                     // v2.17: reimpressão no agente único deste computador
    const motivo = String(p.motivo || '').trim().slice(0, 120);
    if (motivo.length < 4) return erro('Escreva o motivo da reimpressão.');
    const sh = aba('Resgates'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Resgate não encontrado.');
    const s = p._sessao || {};
    if (!ehAuditor(s) && !p.todosDoDia) {
      const tId = String(sh.getRange(l, R['Turno']).getValue() || '').replace(/^(REF|PAGO):/, '');
      const ts = aba('Turnos'); const tl = linhaPorId(ts, tId);
      if (!tl || !turnoEhDoUsuario(s, ts.getRange(tl, 1, 1, ABAS.Turnos.length).getValues()[0])) return erro('Esse resgate é de outro caixa.');
    }
    const msg = String(sh.getRange(l, R['Mensagem']).getValue() || '');
    sh.getRange(l, R['Mensagem']).setValue((msg ? msg + ' | ' : '') + 'Reimpresso ' + fmt(agora(), 'dd/MM HH:mm') + ' por ' + (s.n || s.u || 'caixa') + ': ' + motivo);
    return { ok: true, comando: criarComando('REIMPRIMIR', String(p.id)) };
  },
  // v2.14: links de instalação dos servidores de novos postos já preparados pela TI (conta central)
  caixa_novosPostos(p) {
    const props = PropertiesService.getScriptProperties();
    let lista = []; try { lista = JSON.parse(props.getProperty('POSTOS_NOVOS') || '[]'); } catch (e) {}
    if (!lista.length) lista = ['AKfycbxXgp3i8w8X8wjEQQey6WhYg_Gpp_2YrlNlkJ7BSBJLsecT93h9vQrUn9hR4d2cuSWK', 'AKfycbz0iPLLW4mhRwdgnE7RzGy4krN7vckN8lZIFHXygiSfb9-XZH9VxW9eG68GN8t-cZ14'];
    const novo = String(p.adicionar || '').trim();
    if (novo) {
      const mm = /macros\/s\/([\w-]+)\/exec/.exec(novo) || /^([\w-]{40,})$/.exec(novo);
      if (!mm) return erro('Cole a URL do servidor (termina em /exec).');
      if (lista.indexOf(mm[1]) < 0) lista.push(mm[1]);
    }
    props.setProperty('POSTOS_NOVOS', JSON.stringify(lista));
    const urls = lista.map(id => 'https://script.google.com/macros/s/' + id + '/exec');
    const resp = UrlFetchApp.fetchAll(urls.map(u => ({ url: u, method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify({ acao: 'acesso_setupStatus' }), muteHttpExceptions: true })));
    const site = 'https://apoio-escada.github.io/resgate-banho/';
    const postos = urls.map((u, i) => { let r = {}; try { r = JSON.parse(resp[i].getContentText()); } catch (e) {}
      return { numero: i + 1, servidor: u, ok: !!r.ok, configurado: !!r.configurado, posto: r.posto || '',
        linkInstalacao: site + 'instalar/?servidor=' + encodeURIComponent(u), linkPainel: site + '?servidor=' + encodeURIComponent(u) + '#caixa' }; });
    return { ok: true, postos, disponiveis: postos.filter(x => x.ok && !x.configurado).length };
  },
  // v2.14: todos os resgates do dia, de todos os caixas (só para reimprimir e resolver)
  caixa_resgatesDoDia() {
    const hoje = fmt(agora()).slice(0, 10);
    const ts = aba('Turnos'); const n = ts.getLastRow();
    const tv = n < 2 ? [] : ts.getRange(2, 1, n - 1, ABAS.Turnos.length).getDisplayValues();
    const lista = [];
    tv.filter(t => String(t[T['Abertura'] - 1]).indexOf(hoje) === 0 || String(t[T['Fechamento'] - 1]).indexOf(hoje) === 0 || t[T['Status'] - 1] === 'ABERTO')
      .forEach(t => (resgatesDoTurno(t[0]) || []).forEach(r => { if (String(r.hora || '').indexOf(hoje) === 0) lista.push(Object.assign({ caixa: t[T['Caixa'] - 1], turnoId: t[0] }, r)); }));
    lista.sort((a, b) => String(b.id).localeCompare(String(a.id)));
    return { ok: true, lista };
  },
  // v2.15: todas as impressoras (robô e agentes dos PDVs) e onde imprimir a senha
  caixa_impressaoGeral(p) {
    const props = PropertiesService.getScriptProperties();
    if (p.salvar) {
      if (!ehAuditor(p._sessao || {})) return erro('Só o auditor ou o administrador muda as impressoras.');
      setCfg('DEST_SENHA', String(p.destSenha || '').slice(0, 120));
      props.setProperty('AGENTES_CFG', JSON.stringify(p.agentesCfg || {}));
      setCfg('CONFIG_VERSAO', String(Date.now()));
    }
    let ags = {}, cfg = {}, robo = {};
    try { ags = JSON.parse(props.getProperty('AGENTES2') || '{}'); } catch (e) {}
    try { cfg = JSON.parse(props.getProperty('AGENTES_CFG') || '{}'); } catch (e) {}
    try { robo = JSON.parse(props.getProperty('IMPRESSORAS') || '{}'); } catch (e) {}
    const agentes = Object.keys(ags).map(n => Object.assign({ nome: n, online: Date.now() - (ags[n].visto || 0) < 3 * 60 * 1000, cfg: cfg[n] || {} }, ags[n]));
    return { ok: true, destSenha: cfgValor('DEST_SENHA') || '', agentes, robo: { lista: robo.lista || [], padrao: robo.padrao || '' }, impressoraRobo: cfgValor('IMPRESSORA') || '' };
  },
  caixa_codigoAgente() {
    let cod = ''; for (let i = 0; i < 6; i++) cod += Math.floor(Math.random() * 10);
    CacheService.getScriptCache().put('pareAgente:' + cod, '1', 900);
    return { ok: true, codigo: cod };
  },
  // v2.16: base de dados dos benefícios (app x externo) por dia, hora e caixa; parâmetros de papel e tempo editáveis
  caixa_beneficios(p) {
    if (!ehAuditor(p._sessao || {})) return erro('Só auditor, gerente ou administrador vê os benefícios.');
    if (p.salvarParams) setCfg('BENEFICIO_PARAMS', JSON.stringify(p.salvarParams).slice(0, 2000));
    const ymd = s => { const m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(String(s || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
    const de = String(p.de || '0000'), ate = String(p.ate || '9999');
    const dentro = d => d && d >= de && d <= ate;
    const ts = aba('Turnos'), rs = aba('Resgates'), ls = aba('Lotes');
    const tv = ts.getLastRow() < 2 ? [] : ts.getRange(2, 1, ts.getLastRow() - 1, ABAS.Turnos.length).getDisplayValues();
    const rv = rs.getLastRow() < 2 ? [] : rs.getRange(2, 1, rs.getLastRow() - 1, ABAS.Resgates.length).getDisplayValues();
    const lv = ls.getLastRow() < 2 ? [] : ls.getRange(2, 1, ls.getLastRow() - 1, ABAS.Lotes.length).getDisplayValues();
    const caixaDe = {}; tv.forEach(t => caixaDe[t[0]] = t[T['Caixa'] - 1]);
    const dias = {}, horas = Array(24).fill(0), caixas = {}, roboTurno = {};
    const D = d => dias[d] = dias[d] || { app: 0, ref: 0, ext: 0, lotes: 0, itensLote: 0, cancel: 0, erros: 0 };
    const C = n => caixas[n] = caixas[n] || { app: 0, ref: 0, ext: 0, ok: 0, comLote: 0, erros: 0, turnos: 0 };
    rv.forEach(r => {
      const d = ymd(r[R['Data/hora'] - 1]); const turno = String(r[R['Turno'] - 1] || ''); const st = r[R['Status'] - 1];
      const tipo = r[R['Tipo'] - 1] || 'banho'; const q = Number(r[R['Qtd fichas'] - 1]) || 1;
      const cx = caixaDe[turno.replace(/^(REF|PAGO):/, '')] || '—';
      if (st === 'CONCLUIDO' && tipo === 'banho') roboTurno[turno] = (roboTurno[turno] || 0) + q;
      if (!dentro(d)) return;
      if (st === 'CONCLUIDO') {
        if (tipo === 'banho') { D(d).app += q; C(cx).app += q; } else { D(d).ref += q; C(cx).ref += q; }
        const h = Number(String(r[R['Data/hora'] - 1]).slice(11, 13)); if (h >= 0 && h < 24) horas[h] += q;
        if (r[R['OK caixa'] - 1]) C(cx).ok++;
        if (r[R['Lote'] - 1]) C(cx).comLote++;
      } else if (st === 'CANCELADO') D(d).cancel++;
      else { D(d).erros++; C(cx).erros++; }
    });
    tv.forEach(t => {
      const d = ymd(t[T['Abertura'] - 1]); if (!dentro(d)) return;
      const ev = String(t[T['Qtd EVO (B.PICHILAUMAIS)'] - 1]); const cx = t[T['Caixa'] - 1] || '—'; C(cx).turnos++;
      if (ev !== '' && !isNaN(Number(ev))) { const ext = Math.max(0, Number(ev) - (roboTurno[t[0]] || 0)); D(d).ext += ext; C(cx).ext += ext; }
    });
    lv.forEach(l => { const d = ymd(l[2]); if (!dentro(d)) return; D(d).lotes++; D(d).itensLote += Number(l[4]) || 0; });
    let params = {}; try { params = JSON.parse(cfgValor('BENEFICIO_PARAMS') || '{}'); } catch (e) {}
    return { ok: true, posto: cfgValor('POSTO'), de, ate, dias, horas, caixas, params };
  },
  // v2.22.0: economia de papel e uso do app (dia, caixa, mês, ano, ranking) para líder, gerente, auditor e administrador
  caixa_economia(p) {
    if (!ehAuditor(p._sessao || {})) return erro('Só auditor, gerente ou administrador vê a economia.');
    if (p.salvarParams) setCfg('BENEFICIO_PARAMS', JSON.stringify(limparParamsEco(p.salvarParams)));
    return economiaDados(p.de, p.ate);
  },
  // chave que o Parciais usa para ler a economia (só leitura, sem dados de clientes)
  caixa_economiaChave(p) {
    if (!(p._sessao || {}).a) return erro('Só o administrador vê ou troca a chave do Parciais.');
    const props = PropertiesService.getScriptProperties();
    if (p.nova || !props.getProperty('ECONOMIA_CHAVE')) props.setProperty('ECONOMIA_CHAVE', Utilities.getUuid().replace(/-/g, ''));
    return { ok: true, chave: props.getProperty('ECONOMIA_CHAVE') };
  },
  // v2.23.0: regra de abertura do caixa (ligar/desligar, tolerância, início do turno de cada caixa)
  caixa_regraAbertura(p) {
    if (!ehAuditor(p._sessao || {})) return erro('Só auditor, gerente ou administrador vê a regra de abertura.');
    if (p.salvar) {
      const o = p.salvar || {}, h = {};
      Object.keys(o.horarios || {}).forEach(u => { const v = String(o.horarios[u] || '').trim(); if (/^\d\d:\d\d$/.test(v)) h[normUsuario(u)] = v; });
      const tol = Math.min(240, Math.max(0, Math.floor(Number(o.tolerancia)))) || 0;
      const apos = Math.min(Math.max(0, tol - 2), Math.max(0, Math.floor(Number(o.perguntarApos)) || 0));
      setCfg('REGRA_ABERTURA', JSON.stringify({ ativo: !!o.ativo, tolerancia: tol, horarios: h, perguntar: o.perguntar !== false, perguntarApos: apos, alterado: fmt(agora()) + ' · ' + ((p._sessao || {}).n || '') }));
      if (o.webhook !== undefined && String(o.webhook).trim() !== '') {
        const w = String(o.webhook).trim();
        if (w === '-') setCfg('ABERTURA_WEBHOOK', '');
        else if (/^https:\/\/[\w.-]+\.(logic\.azure\.com|office\.com|office365\.com|microsoft\.com|powerplatform\.com)(:\d+)?\//i.test(w)) setCfg('ABERTURA_WEBHOOK', w);
        else return erro('Endereço do Teams inválido. Cole o endereço do fluxo (Power Automate / Workflows).');
      }
    }
    if (p.testar) { const r = enviarPerguntaAbertura({ nome: 'TESTE', ini: '00:00', prazo: '(teste)', min: 0, link: urlServidor() }, true); return { ok: r.ok, erro: r.erro, canal: r.canal }; }
    const R0 = regraAbertura(), us = aba('Usuarios'), n = us.getLastRow();
    const uv = n < 2 ? [] : us.getRange(2, 1, n - 1, ABAS.Usuarios.length).getValues();
    const iPerfil = ABAS.Usuarios.indexOf('Perfil'), iStatus = ABAS.Usuarios.indexOf('Status');
    const caixas = uv.filter(u => u[0] && String(u[iStatus]) === 'ATIVO' && String(u[iPerfil] || 'CAIXA') === 'CAIXA')
      .map(u => { const ini = inicioDoCaixa(String(u[0])); return { usuario: String(u[0]), nome: String(u[1]), codFunc: ini.codFunc, iniParciais: ini.parciais, ini: R0.horarios[String(u[0])] || '',
        hoje: ini.colab ? trabalhaNoDia(ini.colab, isoDia(agora())) : null, escala: ini.colab ? nomeEscala(ini.colab, isoDia(agora())) : '' }; });
    const canal = cfgValor('ABERTURA_WEBHOOK') ? 'teams' : cfgValor('TEAMS_WEBHOOK') ? 'teams-erros' : (cfgValor('EMAIL_APROVACAO') || cfgValor('EMAIL_ERROS')) ? 'email' : '';
    return { ok: true, regra: R0, caixas, canal, colabEm: cfgValor('COLABORADORES_EM') || '', colabFonte: cfgValor('COLABORADORES_FONTE') || '' };
  },
  // v2.22.0: anotações e sugestões compartilhadas do posto (aba Anotacoes)
  caixa_anotacoes(p) {
    const sh = abaAnotacoes(), s = p._sessao || {};
    if (p.texto !== undefined) {
      const t = String(p.texto || '').trim(); if (t.length < 3) return erro('Escreva a anotação.');
      sh.appendRow([novoId('N'), fmt(agora()), s.n || p.caixa || '', p.tipo === 'sugestao' ? 'SUGESTÃO' : 'ANOTAÇÃO', t.slice(0, 2000), 'ABERTO', '']);
    }
    if (p.situacao && p.id) {
      if (!ehAuditor(s)) return erro('Só auditor, gerente ou administrador muda a situação.');
      const l = linhaPorId(sh, p.id); if (!l) return erro('Anotação não encontrada.');
      sh.getRange(l, 6).setValue(String(p.situacao).slice(0, 20)); if (p.resposta !== undefined) sh.getRange(l, 7).setValue(String(p.resposta || '').slice(0, 1000) + (p.resposta ? ' — ' + (s.n || '') : ''));
    }
    const n = sh.getLastRow(); const v = n < 2 ? [] : sh.getRange(Math.max(2, n - 149), 1, Math.min(150, n - 1), 7).getDisplayValues();
    return { ok: true, podeResponder: ehAuditor(s), lista: v.reverse().map(r => ({ id: r[0], em: r[1], quem: r[2], tipo: r[3], texto: r[4], situacao: r[5], resposta: r[6] })) };
  },
  // v2.22.0: telas de espera do totem (cronômetro + mídias)
  caixa_esperaTotem(p) {
    if (p.salvar) {
      if (!ehAuditor(p._sessao || {})) return erro('Só auditor, gerente ou administrador muda as telas do totem.');
      salvarEspera(p.salvar);
    }
    return { ok: true, espera: totemEspera() };
  },
  caixa_enviarMidia(p) {
    if (!ehAuditor(p._sessao || {})) return erro('Só auditor, gerente ou administrador envia imagens e vídeos.');
    return enviarMidia(p);
    const tipo = String(p.mime || ''); if (!/^(image|video)\//.test(tipo)) return erro('Envie uma imagem (JPG, PNG, GIF, WEBP) ou um vídeo (MP4, WEBM).');
    const bytes = Utilities.base64Decode(String(p.base64 || ''));
    if (bytes.length > 24 * 1024 * 1024) return erro('Arquivo grande demais (máximo 24 MB). Para vídeos maiores, use um link do YouTube.');
    const arq = pastaMidias().createFile(Utilities.newBlob(bytes, tipo, String(p.nome || 'midia').slice(0, 80)));
    try { arq.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    const id = arq.getId(), video = /^video\//.test(tipo);
    return { ok: true, midia: { tipo: video ? 'video' : 'img', nome: arq.getName(), url: video ? 'https://drive.google.com/uc?export=download&id=' + id : 'https://lh3.googleusercontent.com/d/' + id } };
  },
  caixa_configPosto() {
    return { ok: true, posto: cfgValor('POSTO'), evoUrl: cfgValor('EVO_URL'), evoBotao: cfgValor('EVO_BOTAO'),
             produto: cfgValor('PRODUTO_CLUBPETRO'), clubLogin: cfgValor('CLUBPETRO_LOGIN'),
             temSenhaClub: !!PropertiesService.getScriptProperties().getProperty('CLUBPETRO_SENHA'),
             emailAprovacao: cfgValor('EMAIL_APROVACAO'), imprimirNoRobo: cfgValor('IMPRIMIR_NO_ROBO') !== 'NAO',
             emailErros: cfgValor('EMAIL_ERROS'), teamsWebhook: cfgValor('TEAMS_WEBHOOK'), maxFichas: Number(cfgValor('MAX_FICHAS') || 1),
             fecharSoComOpnf: cfgValor('FECHAR_SO_COM_OPNF') === 'SIM', emailObs: cfgValor('EMAIL_OBS'), abasCaixa: abasCaixaCfg() };
  },

  caixa_salvarConfigPosto(p) {
    const posto = String(p.posto || '').trim(), evoUrl = String(p.evoUrl || '').trim();
    if (posto.length < 2) return erro('Informe o nome do posto.');
    if (evoUrl && !/^https?:\/\/[^\s]+$/i.test(evoUrl)) return erro('O site do EVO precisa começar com http:// ou https:// (ex.: http://192.168.194.230/).');
    if (p.emailAprovacao && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(p.emailAprovacao).trim())) return erro('E-mail de aprovação inválido.');
    setCfg('POSTO', posto);
    setCfg('EVO_URL', evoUrl);
    setCfg('EVO_BOTAO', String(p.evoBotao || '').trim());
    setCfg('PRODUTO_CLUBPETRO', String(p.produto || 'Banho').trim() || 'Banho');
    setCfg('CLUBPETRO_LOGIN', String(p.clubLogin || '').trim());
    if (p.emailAprovacao) setCfg('EMAIL_APROVACAO', String(p.emailAprovacao).trim());
    const props = PropertiesService.getScriptProperties();
    if (p.clubSenha) props.setProperty('CLUBPETRO_SENHA', String(p.clubSenha));
    if (p.apagarSenhaClub) props.deleteProperty('CLUBPETRO_SENHA');
    if (p.imprimirNoRobo !== undefined) setCfg('IMPRIMIR_NO_ROBO', p.imprimirNoRobo ? 'SIM' : 'NAO');
    if (p.emailErros !== undefined) setCfg('EMAIL_ERROS', String(p.emailErros || '').trim());
    if (p.fecharSoComOpnf !== undefined) setCfg('FECHAR_SO_COM_OPNF', p.fecharSoComOpnf ? 'SIM' : 'NAO');
    if (p.abasCaixa !== undefined) setCfg('ABAS_CAIXA', JSON.stringify(abasCaixaLimpo(p.abasCaixa)));   // v2.20.2: ordem das abas e tela principal
    if (p.emailObs !== undefined) {
      const eo = String(p.emailObs || '').trim();
      if (eo && !/^[^@\s]+@[^@\s]+\.[^@\s]+(\s*[,;]\s*[^@\s]+@[^@\s]+\.[^@\s]+)*$/.test(eo)) return erro('E-mail das observações inválido.');
      setCfg('EMAIL_OBS', eo);
    }
    if (p.maxFichas !== undefined) setCfg('MAX_FICHAS', String(Math.min(10, Math.max(1, Math.floor(Number(p.maxFichas) || 1)))));
    if (p.teamsWebhook !== undefined) {
      const w = String(p.teamsWebhook || '').trim();
      if (w && !/^https:\/\//.test(w)) return erro('O endereço do Teams precisa começar com https://');
      setCfg('TEAMS_WEBHOOK', w);
    }
    setCfg('CONFIG_VERSAO', String(Date.now()));              // o robô percebe e recarrega
    aba('Solicitacoes').appendRow([novoId('S'), '-', posto, 'CONFIGURAÇÃO DO POSTO ALTERADA', 'FEITO POR ' + p.caixa, fmt(agora()), fmt(agora())]);
    return { ok: true };
  },

  // reimpressão do fechamento do EVO (o robô guarda o PDF de cada turno)
  caixa_reimprimirFechamento(p) {
    if (!p.turnoId) return erro('Turno não informado.');
    if (p.agente) CacheService.getScriptCache().put('dest:' + p.turnoId, String(p.agente).slice(0, 40), 21600);
    if (p.du && p.du.agente) {   // v2.17: o PDF do fechamento já está guardado: vai direto ao agente único, sem o robô
      auGuardarDestino('F:' + p.turnoId, p.du);
      if (PropertiesService.getScriptProperties().getProperty('PDF_fechamento_' + p.turnoId) || PropertiesService.getScriptProperties().getProperty('IMG_fechamento_' + p.turnoId)) {
        auEnviarImagem('fechamento', p.turnoId); return { ok: true, unico: true, msg: 'Fechamento do EVO enviado para ' + p.du.agente + '.' };
      }
    }
    return { ok: true, comando: criarComando('REIMPRIMIR_FECHAMENTO', p.turnoId) };
  },

  caixa_impressoras() {
    const info = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMPRESSORAS') || '{"lista":[],"padrao":"","em":""}');
    return { ok: true, lista: info.lista, padrao: info.padrao, atualizadoEm: info.em,
             escolhida: cfgValor('IMPRESSORA'), escolhidaFechamento: cfgValor('IMPRESSORA_FECHAMENTO') };
  },

  // tipo 'senha' = comprovante do cliente; tipo 'fechamento' = fechamento do EVO e relatório do turno
  caixa_definirImpressora(p) {
    const nome = String(p.nome || '');
    const info = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMPRESSORAS') || '{"lista":[]}');
    if (nome && info.lista.indexOf(nome) < 0) return erro('Essa impressora não está na lista do computador do robô.');
    setCfg(p.tipo === 'fechamento' ? 'IMPRESSORA_FECHAMENTO' : 'IMPRESSORA', nome);
    return { ok: true, escolhida: nome };
  },

  // relatório do turno em formato de bobina (80 mm), impresso pelo robô na impressora do fechamento
  caixa_imprimirRelatorio(p) {
    if (!p.turnoId) return erro('Turno não informado.');
    if (p.agente) CacheService.getScriptCache().put('dest:' + p.turnoId, String(p.agente).slice(0, 40), 21600);
    if (p.du && p.du.agente) {   // v2.17: o servidor monta o relatório e manda direto ao agente único (segundos, sem o robô)
      auGuardarDestino('R:' + p.turnoId, p.du);
      const r = auImprimirRelatorio(p.turnoId);
      return { ok: true, unico: true, msg: r.msg };
    }
    return { ok: true, comando: criarComando('IMPRIMIR_RELATORIO', p.turnoId) };
  },

  caixa_sair(p) {
    PropertiesService.getScriptProperties().deleteProperty('SESS_' + p.sessao);
    CacheService.getScriptCache().remove('sess:' + p.sessao);
    return { ok: true };
  },

  caixa_abrirTurno(p) {
    let nome = '', operador = '';
    if (!ehAuditor(p._sessao)) p.operador = p._sessao.u;     // caixa só abre o próprio turno
    if (p.operador) {
      const us = aba('Usuarios'); const ul = linhaPorId(us, normUsuario(p.operador));
      if (!ul) return erro('Caixa não encontrado. Atualize a página.');
      const uv = us.getRange(ul, 1, 1, ABAS.Usuarios.length).getValues()[0];
      if (uv[3] !== 'ATIVO') return erro('Esse caixa está bloqueado.');
      operador = uv[0]; nome = String(uv[1]);
    } else {
      nome = p._sessao.a ? String(p.nome || 'Administrador').trim() : String(p._sessao.n || '').trim();
    }
    if (nome.length < 3) return erro('Escolha o caixa que está abrindo o turno.');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      limparCacheTurnos();
      if (operador && turnoAberto(operador)) return erro('O caixa ' + nome + ' já está com o turno aberto.');
      if (!operador && turnosAbertos().some(t => !t.operador)) return erro('Já existe um turno aberto sem caixa definido. Feche-o antes.');
      const id = novoId('T');
      aba('Turnos').appendRow([id, cfgValor('POSTO'), nome, fmt(agora()), '', 'ABERTO', 0, '', '', operador, p._sessao.n]);
      criarComando('ENTRAR_EVO', id);       // o robô já entra no EVO ao abrir o turno
      limparCacheTurnos();
      let migracao = null; try { migracao = aplicarRegraAbertura(id, operador, nome); } catch (e) { console.error('regra abertura', e); }
      if (migracao) limparCacheTurnos();
      return { ok: true, turno: turnoPorId(id), migracao: migracao };
    } finally { lock.releaseLock(); }
  },

  caixa_fecharTurno(p) {
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const sh = aba('Turnos'); const l = linhaPorId(sh, p.turnoId);
      if (!l) return erro('Turno não encontrado');
      const lista = resgatesDoTurno(p.turnoId);
      const andamento = lista.filter(r => r.status === 'AGUARDANDO' || r.status === 'PROCESSANDO' || r.status === 'SENHA_GERADA');
      if (andamento.length) return erro('Há ' + andamento.length + ' resgate(s) em andamento. Aguarde terminar ou, se estiver travado há mais de 3 minutos, use o botão Destravar na linha do resgate.');
      // v2.17: Configurações do posto › "Só fechar com OPNF": todos os concluídos precisam ter OPNF
      if (cfgValor('FECHAR_SO_COM_OPNF') === 'SIM') {
        const sem = lista.concat(resgatesDoTurno('PAGO:' + p.turnoId)).filter(r => r.status === 'CONCLUIDO' && !String(r.opnf || '').trim() && !String(r.lote || '').trim());   // v2.18.1: fichas pagas também
        if (sem.length) return erro('Há ' + sem.length + ' resgate(s) concluído(s) sem OPNF (' + sem.slice(0, 6).map(r => (r.hora || '').slice(11, 16) + ' ' + (r.codigo || '')).join(', ') + (sem.length > 6 ? '…' : '') + '). Gere a OPNF desses resgates antes de fechar o turno.', { semOpnf: sem.map(r => r.id) });
      }
      const qtd = lista.filter(r => r.status === 'CONCLUIDO').length;
      let comando = '';
      sh.getRange(l, T['Fechamento']).setValue(fmt(agora()));
      sh.getRange(l, T['Status']).setValue('FECHADO');
      sh.getRange(l, T['Qtd resgates']).setValue(qtd);
      if (p.fecharEvo) {
        sh.getRange(l, T['Caixa EVO']).setValue('PENDENTE');
        comando = criarComando('FECHAR_CAIXA_EVO', p.turnoId);
      }
      if (p.agente) CacheService.getScriptCache().put('dest:' + p.turnoId, String(p.agente).slice(0, 40), 21600);   // fechamentos saem onde o caixa fechou
      if (p.totalEvo !== undefined && p.totalEvo !== null && String(p.totalEvo).trim() !== '') gravarTotalEvo(p.turnoId, p.totalEvo);
      if (p.imprimirAqui) CacheService.getScriptCache().put('fechAqui:' + p.turnoId, '1', 3600);   // v2.14: o PDV que fechou imprime o EVO
      // v2.17: agente único deste computador: fechamento do EVO e relatório saem nele; o relatório o servidor monta na hora
      auGuardarDestino('F:' + p.turnoId, p.duFech);
      auGuardarDestino('R:' + p.turnoId, p.duRel);
      let unicoMsg = '';
      if (p.relAqui) { /* v2.18: o computador do caixa imprime o relatório no agente local (caixa_relatorioHtml) */ }
      else if (p.duRel && p.duRel.agente) {
        if (!p.fecharEvo) { unicoMsg = auImprimirRelatorio(p.turnoId).msg; }   // com o EVO: sai logo depois do fechamento do EVO (robo_comando)
      } else {
        // depois do fechamento do EVO (fila em ordem), o robô imprime o relatório do turno no mesmo papel
        const cmdRel = criarComando('IMPRIMIR_RELATORIO', p.turnoId);
        if (!comando) comando = cmdRel;
      }
      limparCacheTurnos();
      return { ok: true, relatorio: montarRelatorio(p.turnoId), comando: comando, unicoMsg: unicoMsg };
    } finally { lock.releaseLock(); }
  },

  // o painel acompanha o fechamento do EVO antes de mostrar o relatório do app
  caixa_comando(p) {
    const sh = aba('Comandos'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Comando não encontrado');
    const v = sh.getRange(l, 1, 1, 7).getValues()[0];
    return { ok: true, status: v[3], mensagem: v[6] };
  },

  caixa_painel(p) {
    const turno = turnoPorId(p.turnoId);           // null quando esse turno já foi fechado
    if (turno) turno.meu = true;
    let info = null;
    const ts = aba('Turnos'); const tl = linhaPorId(ts, p.turnoId);
    if (tl) { const tv = ts.getRange(tl, 1, 1, ABAS.Turnos.length).getValues()[0];
      info = { id: tv[0], caixa: tv[2], abertura: fmt(tv[3]), fechamento: fmt(tv[4]), status: tv[5], caixaEvo: tv[7] }; }
    return { ok: true, fichasPagas: fichasPagasConfig(), resgates: resgatesDoTurno(p.turnoId).concat(pagasParaPainel(p.turnoId)), lotes: lotesDoTurno(p.turnoId),
             roboOnline: roboOnline(), turno: turno, info: info, migracao: migracaoDoTurno(p.turnoId) };
  },

  caixa_marcarOk(p) {
    const sh = aba('Resgates');
    (p.ids || []).forEach(id => {
      const l = linhaPorId(sh, id); if (!l) return;
      sh.getRange(l, R['OK caixa']).setValue(!!p.ok);
      sh.getRange(l, R['OK em']).setValue(p.ok ? fmt(agora()) : '');
    });
    return { ok: true };
  },

  // O número do lote é a própria OPNF informada pelo caixa.
  caixa_criarLote(p) {
    const ids = p.ids || [];
    const opnf = String(p.opnf || '').trim();
    if (!ids.length) return erro('Selecione os resgates do lote.');
    if (!/^[0-9A-Za-z.\-\/]{1,20}$/.test(opnf)) return erro('Informe o número da OPNF.');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const ls = aba('Lotes');
      const existente = linhaPorId(ls, opnf);
      if (existente && String(ls.getRange(existente, 2).getValue()) !== String(p.turnoId))
        return erro('A OPNF ' + opnf + ' já foi usada em outro turno. Confira o número.');
      const sh = aba('Resgates');
      const codigos = [];
      // v2.18.1: fichas pagas também viram OPNF, mas uma OPNF para cada tipo (resgate do app, R$ 5, R$ 7)
      const tipos = {};
      ids.forEach(id => { const l = linhaPorId(sh, id); if (l) tipos[String(sh.getRange(l, R['Tipo']).getValue() || 'banho')] = 1; });
      if (Object.keys(tipos).length > 1) return erro('Faça uma OPNF para cada tipo: resgates do app, fichas de R$ 5 e fichas de R$ 7 separados.');
      ids.forEach(id => {
        const l = linhaPorId(sh, id); if (!l) return;
        const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
        if (v[R['Lote'] - 1]) return;     // já está em outro lote
        sh.getRange(l, R['Lote']).setNumberFormat('@').setValue(opnf);
        sh.getRange(l, R['OPNF']).setNumberFormat('@').setValue(opnf);
        if (!v[R['OK caixa'] - 1]) { sh.getRange(l, R['OK caixa']).setValue(true); sh.getRange(l, R['OK em']).setValue(fmt(agora())); }
        codigos.push(v[R['Código resgate'] - 1] || (v[R['Ticket EVO'] - 1] ? 'SENHA' + v[R['Ticket EVO'] - 1] : 'FICHA ' + (v[R['Tipo'] - 1] || '')));
      });
      if (!codigos.length) return erro('Esses resgates já estão em outro lote.');
      if (existente) {                   // mesma OPNF de novo neste turno: junta no mesmo lote
        const qtd = Number(ls.getRange(existente, 5).getValue() || 0) + codigos.length;
        ls.getRange(existente, 5).setValue(qtd);
        ls.getRange(existente, 6).setValue(String(ls.getRange(existente, 6).getValue() || '') + ' ' + codigos.join(' '));
      } else {
        ls.appendRow(['', p.turnoId, fmt(agora()), p.caixa || '', codigos.length, codigos.join(' '), '']);
        const nl = ls.getLastRow();
        ls.getRange(nl, 1).setNumberFormat('@').setValue(opnf);
        ls.getRange(nl, 7).setNumberFormat('@').setValue(opnf);
      }
      return { ok: true, lote: opnf, qtd: codigos.length };
    } finally { lock.releaseLock(); }
  },
  // corrigir a OPNF de um lote (o número do lote muda junto)
  caixa_salvarOpnf(p) {
    const nova = String(p.opnf || '').trim();
    if (!/^[0-9A-Za-z.\-\/]{1,20}$/.test(nova)) return erro('Informe o número da OPNF.');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const ls = aba('Lotes'); const l = linhaPorId(ls, p.lote);
      if (!l) return erro('Lote não encontrado');
      if (nova !== String(p.lote) && linhaPorId(ls, nova)) return erro('Já existe um lote com a OPNF ' + nova + '.');
      ls.getRange(l, 1).setNumberFormat('@').setValue(nova);
      ls.getRange(l, 7).setNumberFormat('@').setValue(nova);
      const sh = aba('Resgates');
      sh.getRange('N:N').createTextFinder(String(p.lote)).matchEntireCell(true).findAll().forEach(c => {
        sh.getRange(c.getRow(), R['Lote']).setNumberFormat('@').setValue(nova);
        sh.getRange(c.getRow(), R['OPNF']).setNumberFormat('@').setValue(nova);
      });
      return { ok: true, lote: nova };
    } finally { lock.releaseLock(); }
  },

  caixa_reimprimir(p) {
    criarComando('REIMPRIMIR', p.id);
    return { ok: true };
  },

  // Destravar: resgate parado "em andamento" há mais de 3 min vira Verificar, para o caixa conferir e fechar o turno.
  // corrigir/informar depois o total B.PICHILAUMAIS do fechamento do EVO
  caixa_informarTotalEvo(p) {
    const temPagas = p.pagas && typeof p.pagas === 'object' && Object.keys(p.pagas).length ? gravarPagasEvo(p.turnoId, p.pagas) : false;   // v2.22.0
    const temTotal = p.total !== undefined && p.total !== null && String(p.total).trim() !== '';
    if (temTotal && !gravarTotalEvo(p.turnoId, p.total)) return erro('Informe um número válido.');
    if (!temTotal && !temPagas) return erro('Informe ao menos uma quantidade.');
    let msg = '';
    if (p.du && p.du.agente) { auGuardarDestino('R:' + p.turnoId, p.du); msg = auImprimirRelatorio(p.turnoId).msg; }   // v2.17
    return { ok: true, relatorio: montarRelatorio(p.turnoId), msg: msg };
  },

  caixa_destravar(p) {
    const sh = aba('Resgates'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Resgate não encontrado.');
    const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
    const st = v[R['Status'] - 1];
    if (['AGUARDANDO', 'PROCESSANDO', 'SENHA_GERADA'].indexOf(st) < 0) return erro('Esse resgate não está em andamento.');
    const dh = v[R['Data/hora'] - 1];
    const md = /(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(String(dh));
    let criado = 0;
    if (dh instanceof Date) criado = dh.getTime();
    else if (md) { try { criado = Utilities.parseDate(md[0], TZ, 'dd/MM/yyyy HH:mm').getTime(); } catch (e) { criado = 0; } }
    if (criado && Date.now() - criado < 3 * 60 * 1000) return erro('Esse resgate começou há menos de 3 minutos. Aguarde mais um pouco.');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const fila = lerFila('RESGATE'); const i = fila.indexOf(p.id);
      if (i >= 0) { fila.splice(i, 1); gravarFila('RESGATE', fila); }       // ainda na fila: sai dela
      CacheService.getScriptCache().remove('dados:' + p.id);
    } finally { lock.releaseLock(); }
    const etapa = v[R['Etapa'] - 1];
    const temCodigo = !!v[R['Código resgate'] - 1];
    atualizarResgate(p.id, { status: 'VERIFICAR', etapa: etapa,
      mensagem: 'Destravado por ' + p.caixa + ' em ' + fmt(agora(), 'dd/MM HH:mm') + ' (estava em ' + etapa + '). ' +
        (temCodigo ? 'Já tem código: confira a senha no EVO e use Resolver.' : 'Sem código: confira no ClubPetro se houve resgate; se não houve, Cancelar.') });
    return { ok: true };
  },

  caixa_cancelar(p) {
    const motivo = String(p.motivo || '').trim();
    if (motivo.length < 5) return erro('Escreva o motivo do cancelamento.');
    const sh = aba('Resgates'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Resgate não encontrado.');
    const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getValues()[0];
    const st = v[R['Status'] - 1];
    if (['AGUARDANDO', 'PROCESSANDO', 'SENHA_GERADA'].indexOf(st) >= 0) return erro('Esse resgate ainda está em andamento. Aguarde terminar.');
    if (st === 'CANCELADO') return erro('Esse resgate já está cancelado.');
    if (v[R['Lote'] - 1]) return erro('Esse resgate já está num lote com OPNF. Fale com o gerente.');
    atualizarResgate(p.id, { status: 'CANCELADO', etapa: st,
      mensagem: 'Cancelado por ' + (p.caixa || 'caixa') + ' em ' + fmt(agora(), 'dd/MM HH:mm') + ': ' + motivo });
    sh.getRange(l, R['OK caixa']).setValue(false);
    return { ok: true };
  },

  // v2.14: registra no resgate qual caixa resolveu (pode ser de outro caixa, pelo filtro Todos do dia)
  caixa_resolverManual(p) {
    const r = this.caixa_resolverManual_v1(p);
    if (r && r.ok) { try { const sh = aba('Resgates'); const l = linhaPorId(sh, p.id); const s = p._sessao || {};
      if (l) { const msg = String(sh.getRange(l, R['Mensagem']).getValue() || ''); sh.getRange(l, R['Mensagem']).setValue((msg ? msg + ' | ' : '') + 'Resolvido ' + fmt(agora(), 'dd/MM HH:mm') + ' por ' + (s.n || s.u || 'caixa')); } } catch (e) {} }
    return r;
  },
  caixa_resolverManual_v1(p) {
    const codigo = String(p.codigo || '').trim();
    if (!codigo) return erro('Informe o código do resgate.');
    atualizarResgate(p.id, { status: 'CONCLUIDO', etapa: 'MANUAL', codigo: codigo, ticket: p.ticket || '',
                             mensagem: 'Resolvido manualmente por ' + (p.caixa || 'caixa') });
    return { ok: true };
  },

  caixa_turnos(p) {
    const sh = aba('Turnos'); const n = sh.getLastRow();
    if (n < 2) return { ok: true, turnos: [] };
    const ini = Math.max(2, n - 299);
    const vals = sh.getRange(ini, 1, n - ini + 1, ABAS.Turnos.length).getValues().reverse()
      .filter(v => turnoEhDoUsuario(p._sessao, v)).slice(0, 30);
    return { ok: true, turnos: vals.map(v => ({ id: v[0], caixa: v[2], abertura: fmt(v[3]), fechamento: fmt(v[4]), status: v[5], qtd: v[6], caixaEvo: v[7] })) };
  },

  caixa_relatorio(p) {
    return { ok: true, relatorio: montarRelatorio(p.turnoId) };
  },

  // v2.17: observação do caixa: fica na aba Observacoes e chega por e-mail (Config EMAIL_OBS)
  caixa_obs(p) {
    const texto = String(p.texto || '').trim().slice(0, 2000);
    if (texto.length < 3) return erro('Escreva a observação.');
    const tipo = String(p.tipo || 'Observação').slice(0, 40);
    const s = p._sessao || {}, c = CacheService.getScriptCache(), kq = 'obsq:' + (s.u || 'x') + ':' + fmt(agora(), 'yyyyMMdd');
    const n = Number(c.get(kq) || 0); if (n >= 30) return erro('Limite de 30 observações por dia atingido.');
    c.put(kq, String(n + 1), 86400);
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('Observacoes');
    if (!sh) { sh = ss.insertSheet('Observacoes'); sh.getRange(1, 1, 1, 7).setValues([['ID', 'Data/hora', 'Caixa', 'Usuário', 'Turno', 'Tipo', 'Texto']]).setFontWeight('bold').setBackground('#0A3A8C').setFontColor('#FFFFFF'); sh.setFrozenRows(1); sh.getRange('A:B').setNumberFormat('@'); }
    const id = novoId('O'), quando = fmt(agora());
    sh.appendRow([id, quando, s.n || p.caixa || '', s.u || '', String(p.turnoId || ''), tipo, texto]);
    const para = cfgValor('EMAIL_OBS') || cfgValor('EMAIL_APROVACAO');
    let enviado = false;
    if (para) {
      try {
        MailApp.sendEmail({ to: para, name: 'Resgate de banho', subject: 'Banho · ' + tipo + ' do caixa ' + (s.n || s.u || '') + ' (' + cfgValor('POSTO') + ')',
          htmlBody: '<p><b>' + esc(tipo) + '</b> · ' + esc(quando) + '</p><p>Caixa: <b>' + esc(s.n || s.u || '') + '</b>' + (p.turnoId ? ' · turno ' + esc(p.turnoId) : '') + '</p><div style="border-left:4px solid #0A3A8C;padding:8px 12px;background:#F2F5FB;white-space:pre-wrap">' + esc(texto) + '</div><p style="color:#666;font-size:12px">Registrada no painel do Resgate de banho (aba Observacoes). ID ' + id + '</p>' });
        enviado = true;
      } catch (e) { registrarErro({ origem: 'observação', ref: id, etapa: 'EMAIL', mensagem: e.message }); }
    }
    return { ok: true, id: id, enviado: enviado };
  },
  caixa_minhasObs(p) {
    const s = p._sessao || {}; const sh = SpreadsheetApp.getActive().getSheetByName('Observacoes');
    if (!sh || sh.getLastRow() < 2) return { ok: true, lista: [] };
    const n = sh.getLastRow(), ini = Math.max(2, n - 300);
    const v = sh.getRange(ini, 1, n - ini + 1, 7).getDisplayValues().filter(r => ehAuditor(s) || r[3] === s.u).reverse().slice(0, 30);
    return { ok: true, lista: v.map(r => ({ id: r[0], quando: r[1], caixa: r[2], tipo: r[5], texto: r[6] })) };
  },

  // v2.18: relatório do turno em HTML (bobina 80 mm) para o agente impressor deste computador
  caixa_relatorioHtml(p) {
    const R = montarRelatorio(p.turnoId);
    if (!R) return erro('Turno não encontrado.');
    return { ok: true, html: htmlRelatorioTermico(R), alturaMm: 170 + 6 * ((R.lotes || []).length + (R.semOpnf || []).length + (R.verificar || []).length + (R.pagas || []).length) };
  },
  // v2.18: ficha paga do EVO (B. PAGO $5, B. PAGO $7…): o caixa gera na tela, o robô emite direto no EVO (sem ClubPetro)
  caixa_fichaPaga(p) {
    const f = fichasPagasConfig().find(x => x.id === String(p.ficha || ''));
    if (!f) return erro('Ficha não encontrada.');
    const motivo = String(p.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (f.motivo && motivo.length < 3) return erro('Escreva a placa e o nome da empresa.');
    // v2.19.2: o caixa gera a OPNF antes e informa aqui; a ficha já nasce no lote dessa OPNF
    const opnf = String(p.opnf || '').trim();
    if (!/^[0-9A-Za-z.\-\/]{1,20}$/.test(opnf)) return erro('Informe o número da OPNF.');
    { const ls = aba('Lotes'), le = linhaPorId(ls, opnf);
      if (le && String(ls.getRange(le, 2).getValue()) !== String(p.turnoId)) return erro('A OPNF ' + opnf + ' já foi usada em outro turno. Confira o número.'); }
    const qtd = Math.min(5, Math.max(1, Math.floor(Number(p.qtd || 1))));
    const t = turnoPorId(p.turnoId);
    if (!t) return erro('Abra o turno para gerar fichas.');
    if (!roboOnline()) return erro('Robô sem sinal. Gere a ficha direto no EVO.');
    garantirColunaTipo();
    const s = p._sessao || {}, id = novoId('R');
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      aba('Resgates').appendRow([id, 'PAGO:' + t.id, fmt(agora()), '-', 'AGUARDANDO', 'RECEBIDO', '', '', '', '', '', false, '', '', '', qtd, f.id, f.motivo ? motivo : '', 'Caixa ' + (s.n || s.u || '')]);
      const c = CacheService.getScriptCache();
      c.put('impTotem:' + id, '1', 21600);   // a senha volta para o computador do caixa que gerou (não imprime no robô)
      c.put('dados:' + id, JSON.stringify({ cpf: '', nasc: '', qtd: qtd, tipo: f.id, semClub: true, motivo: f.motivo ? motivo : '', impTotem: true, imprimir: true,
        mod: { id: f.id, nome: f.nome, ativo: true, usaEvo: true, botaoEvo: f.botaoEvo, produto: f.botaoEvo, motivo: !!f.motivo } }), 900);
      const fila = lerFila('RESGATE'); fila.push(id); gravarFila('RESGATE', fila);
      statusCache(id, { status: 'AGUARDANDO', etapa: 'RECEBIDO', posicao: fila.length });
    } finally { lock.releaseLock(); }
    const lt = CAIXA.caixa_criarLote({ ids: [id], opnf: opnf, turnoId: t.id, caixa: (p._sessao && (p._sessao.n || p._sessao.u)) || '', _sessao: p._sessao });
    return { ok: true, id: id, opnf: lt && lt.ok ? opnf : '', avisoOpnf: lt && !lt.ok ? lt.erro : '' };
  },
  caixa_pagasDoTurno(p) { return { ok: true, lista: pagasDoTurno(p.turnoId), fichas: fichasPagasConfig() }; },
  caixa_statusResgate(p) {
    const st = JSON.parse(CacheService.getScriptCache().get('st:' + String(p.id || '')) || 'null');
    if (st) return { ok: true, status: st.status, etapa: st.etapa, ticket: st.ticket || '', mensagem: st.mensagem || st.msgCliente || '' };
    const sh = aba('Resgates'); const l = linhaPorId(sh, p.id);
    if (!l) return erro('Não encontrado.');
    const v = sh.getRange(l, 1, 1, ABAS.Resgates.length).getDisplayValues()[0];
    return { ok: true, status: v[R['Status'] - 1], etapa: v[R['Etapa'] - 1], ticket: v[R['Ticket EVO'] - 1], mensagem: v[R['Mensagem'] - 1] };
  },

  // v2.17: agente impressor único (o mesmo do Comanda): lista para os computadores dos caixas escolherem
  caixa_agentesUnico() { return auListaPublica(); },
  // v2.19: o painel liga o agente impressor do próprio computador ao Banho; e lista os agentes ligados
  caixa_ligarAgente() { return { ok: true, token: agenteToken() }; },
  caixa_agentesBanho() { return TOTEM.totem_agentes(); },
  // v2.26: cada caixa escolhe a cor do painel; o liga/desliga fica nas Configurações do posto
  caixa_cor(p) {
    const k = 'COR_' + String(p._sessao.u || '').toLowerCase().slice(0, 60), props = PropertiesService.getScriptProperties(); let t = {}; try { t = JSON.parse(props.getProperty(k) || '{}'); } catch (e) {}
    if (p.cor !== undefined || p.visto) {
      if (p.cor !== undefined) { const c = p.cor, h = c && Number(c.h), s = c && Number(c.s); t.cor = c && isFinite(h) && isFinite(s) ? { h: Math.max(0, Math.min(360, Math.round(h))), s: Math.max(0, Math.min(1, s)) } : null; }
      if (p.visto) t.visto = true; props.setProperty(k, JSON.stringify(t));
    }
    return { ok: true, on: abasCaixaCfg().cores !== false, cor: t.cor || null, visto: !!t.visto };
  },
  caixa_imprimirSoma(p) { return somaImprimir(p); },   // v2.26
  // auditor: liga o Banho ao servidor do agente único (lê o endereço do Comanda e a chave de apps)
  caixa_agenteUnicoLigar(p) { return auLigar(p); }
};

function criarComando(tipo, ref) {
  const id = novoId('C');
  aba('Comandos').appendRow([id, tipo, ref, 'PENDENTE', fmt(agora()), '', '']);
  const f = lerFila('CMD'); f.push(id); gravarFila('CMD', f);
  return id;
}

function resgatesDoTurno(turnoId) {
  const sh = aba('Resgates');
  const cells = sh.getRange('B:B').createTextFinder(String(turnoId)).matchEntireCell(true).findAll();
  return cells.map(c => {
    const v = sh.getRange(c.getRow(), 1, 1, ABAS.Resgates.length).getDisplayValues()[0];
    return {
      id: v[0], hora: v[2], cpf: v[3], status: v[4], etapa: v[5], mensagem: v[6],
      codigo: v[7], ticket: v[8], concluido: v[9], arquivo: v[10],
      ok: v[11] === 'TRUE' || v[11] === 'VERDADEIRO', okEm: v[12], lote: v[13], opnf: v[14], cliente: v[17] || '', totem: v[18] || '', qtd: Number(v[15] || 1), tipo: v[16] || 'banho'
    };
  });
}

function lotesDoTurno(turnoId) {
  const sh = aba('Lotes');
  return sh.getRange('B:B').createTextFinder(String(turnoId)).matchEntireCell(true).findAll().map(c => {
    const v = sh.getRange(c.getRow(), 1, 1, 7).getDisplayValues()[0];
    return { lote: v[0], criado: v[2], caixa: v[3], qtd: v[4], codigos: v[5], opnf: v[6] };
  });
}

// total do cartão B.PICHILAUMAIS informado pelo caixa (papel do fechamento do EVO)
function gravarTotalEvo(turnoId, valor) {
  const n = Math.floor(Number(String(valor).replace(',', '.')));
  if (isNaN(n) || n < 0 || n > 9999) return false;
  const ts = aba('Turnos'); const tl = linhaPorId(ts, turnoId);
  if (!tl) return false;
  ts.getRange(tl, T['Qtd EVO (B.PICHILAUMAIS)']).setValue(n);
  PropertiesService.getScriptProperties().setProperty('EVOMAN_' + turnoId, '1');
  return true;
}
// v2.22.0: fichas pagas do papel do EVO (lidas pelo robô ou informadas pelo caixa): { "B. PAGO $5": 3, ... }
function gravarPagasEvo(turnoId, pagas) {
  const o = {}; fichasPagasConfig().forEach(f => { const v = pagas[f.botaoEvo]; if (v !== undefined && v !== null && String(v).trim() !== '') { const n = Math.floor(Number(String(v).replace(',', '.'))); if (!isNaN(n) && n >= 0 && n <= 9999) o[f.botaoEvo] = n; } });
  if (!Object.keys(o).length) return false;
  let ant = {}; try { ant = JSON.parse(PropertiesService.getScriptProperties().getProperty('EVOPAGAS_' + turnoId) || '{}'); } catch (e) {}
  PropertiesService.getScriptProperties().setProperty('EVOPAGAS_' + turnoId, JSON.stringify(Object.assign(ant, o)));
  PropertiesService.getScriptProperties().setProperty('EVOPAGASMAN_' + turnoId, '1');
  return true;
}
// por ficha paga: EVO (papel), app (geradas pelo caixa no app) e fora do app = EVO − app
function pagasEvoResumo(turnoId, pagasApp) {
  let lidas = null; try { lidas = JSON.parse(PropertiesService.getScriptProperties().getProperty('EVOPAGAS_' + turnoId) || 'null'); } catch (e) {}
  const man = !!PropertiesService.getScriptProperties().getProperty('EVOPAGASMAN_' + turnoId);
  return fichasPagasConfig().map(f => {
    const app = (pagasApp || []).filter(x => x.ficha === f.id && x.status === 'CONCLUIDO').reduce((t, x) => t + (Number(x.qtd) || 1), 0);
    const evo = lidas && lidas[f.botaoEvo] !== undefined ? Number(lidas[f.botaoEvo]) : null;
    return { id: f.id, nome: f.nome, botao: f.botaoEvo, valor: f.valor, app, evo, fora: evo === null ? null : evo - app, informado: man };
  });
}
function montarRelatorio(turnoId) { return completarRelatorio(montarRelatorioBase(turnoId)); }
function montarRelatorioBase(turnoId) {
  const sh = aba('Turnos'); const l = linhaPorId(sh, turnoId);
  if (!l) return null;
  const v = sh.getRange(l, 1, 1, ABAS.Turnos.length).getDisplayValues()[0];
  // v2.6.0: fechamento robô = erros sem senha / cancelados / erro com senha / concluídos (em fichas)
  const todos = resgatesDoTurno(turnoId);
  const lista = todos.filter(r => r.status === 'CONCLUIDO' || r.status === 'VERIFICAR' || r.status === 'CANCELADO');
  const fichas = r => Number(r.qtd) || 1;
  const temSenha = r => !!String(r.ticket || '').trim();
  // v2.10.1: recusa do cliente (sem pontos, CPF não cadastrado, dados) não é erro do robô
  const recusaCliente = r => r.status === 'ERRO' && /PONTOS|CPF|NASC|CADASTR|DADOS/i.test(String(r.etapa || ''));
  const soma = f => todos.filter(f).reduce((t, r) => t + (recusaCliente(r) ? 0 : fichas(r)), 0);
  const conc = soma(r => r.status === 'CONCLUIDO');
  const canc = soma(r => r.status === 'CANCELADO');
  const errCom = soma(r => (r.status === 'ERRO' || r.status === 'VERIFICAR') && temSenha(r));
  const errSem = soma(r => (r.status === 'ERRO' || r.status === 'VERIFICAR') && !temSenha(r));
  const total = conc + canc + errCom;
  return {
    id: v[0], posto: v[1], caixa: v[2], abertura: v[3], fechamento: v[4], status: v[5], caixaEvo: v[7],
    qtd: lista.filter(r => r.status === 'CONCLUIDO').length,
    qtdConcluidos: conc, qtdCancelados: canc, qtdErroComSenha: errCom, qtdErroSemSenha: errSem,
    qtdTotalRobo: total,
    qtdRobo: total,
    qtdEvo: v[T['Qtd EVO (B.PICHILAUMAIS)'] - 1] === '' ? null : Number(v[T['Qtd EVO (B.PICHILAUMAIS)'] - 1]),
    qtdOk: lista.filter(r => r.ok && r.status !== 'CANCELADO').length,
    resgates: lista, lotes: lotesDoTurno(turnoId),
    // v2.17: resgates concluídos sem OPNF e os que precisam de conferência saem listados no fechamento
    semOpnf: todos.concat(resgatesDoTurno('PAGO:' + turnoId)).filter(r => r.status === 'CONCLUIDO' && !String(r.opnf || '').trim() && !String(r.lote || '').trim())
      .map(r => ({ hora: String(r.hora || '').slice(11, 16), codigo: r.codigo || ('ficha paga' + (r.cliente ? ' · ' + r.cliente : '')), ticket: r.ticket, qtd: fichas(r) })),
    verificar: todos.filter(r => r.status === 'VERIFICAR').map(r => ({ hora: String(r.hora || '').slice(11, 16), codigo: r.codigo, ticket: r.ticket, qtd: fichas(r) })),
    pagas: pagasDoTurno(turnoId),          // v2.18: fichas pagas geradas pelo caixa (não entram no B.PICHILAUMAIS)
    geradoEm: fmt(agora())
  };
}
function completarRelatorio(r) {
  if (!r) return r;
  // externo = Total EVO − TOTAL ROBÔ (negativo = robô maior que o EVO: conferir)
  const mg = migracaoDoTurno(r.id); r.migracao = mg;   // v2.23.0
  const fx = l => (l || []).reduce((t, x) => t + (Number(x.qtd) || 1), 0);
  r.qtdRoboEvo = r.qtdTotalRobo - fx(mg.entrada) + fx(mg.saida);   // as senhas dos migrados saíram no EVO do caixa de origem
  r.qtdExterno = r.qtdEvo === null || isNaN(r.qtdEvo) ? null : r.qtdEvo - r.qtdRoboEvo;
  r.qtdEvoManual = !!PropertiesService.getScriptProperties().getProperty('EVOMAN_' + r.id);
  r.pagasEvo = pagasEvoResumo(r.id, r.pagas);   // v2.22.0: fichas pagas no EVO × app (fora do app)
  return r;
}

// ---------------------------------------------------------------- v2.9: modalidades de resgate
// Banho vem da configuração do posto (produto e botão do EVO). As outras ficam em Config › MODALIDADES (JSON).
function modalidadesConfig() {
  let lista = [];
  try { lista = JSON.parse(cfgValor('MODALIDADES') || '[]'); } catch (e) { lista = []; }
  const out = [{ id: 'banho', nome: 'Banho', categoria: 'Serviço', produto: cfgValor('PRODUTO_CLUBPETRO') || 'Banho', usaEvo: true,
    botaoEvo: cfgValor('EVO_BOTAO') || 'B.PICHILAUMAIS', ativo: true, fixa: true }];
  (Array.isArray(lista) ? lista : []).forEach(x => { if (x && x.id && x.id !== 'banho') out.push(x); });
  if (!out.some(x => x.id === 'refeicao')) out.push({ id: 'refeicao', nome: 'Refeição', categoria: 'Serviço',
    produto: 'Vale Refeição - Restaurante Gaúcha', usaEvo: false, botaoEvo: '', ativo: true });
  return out;
}
function modalidadePorId(id) { return modalidadesConfig().find(x => x.id === (id || 'banho')) || null; }
function modalidadesPublicas() { return modalidadesConfig().filter(x => x.ativo).map(x => ({ id: x.id, nome: x.nome, produto: x.produto, usaEvo: !!x.usaEvo })); }
function garantirColunaTipo() {
  const c = CacheService.getScriptCache();
  if (c.get('colTipo')) return;
  const sh = aba('Resgates');
  if (sh.getRange(1, R['Tipo']).getValue() !== 'Tipo') sh.getRange(1, R['Tipo']).setValue('Tipo').setFontWeight('bold');
  c.put('colTipo', '1', 21600);
}

// ---------------------------------------------------------------- v2.12: quem imprime (totem, PDV ou robô)
function pdvsAtivos() {
  try { const mp = JSON.parse(CacheService.getScriptCache().get('PDVS') || '{}'); const ag = Date.now(); return Object.keys(mp).map(k => mp[k]).filter(x => ag - x.em < 180000); }
  catch (e) { return []; }
}
function operadorDoTurno(turnoId) {
  const id = String(turnoId || '').replace(/^(REF|PAGO):/, ''); if (!id) return '';
  const ts = aba('Turnos'); const l = linhaPorId(ts, id); if (!l) return '';
  return String(ts.getRange(l, T['Operador (usuário)']).getValue() || ts.getRange(l, T['Caixa']).getValue() || '');
}
function pdvImprime(turnoId, tipo) {
  if (tipo === 'senha') return false;   // v2.20.6: senha do totem sai só onde o totem manda (nunca no PDV do caixa)
  const ativos = pdvsAtivos().filter(x => x[tipo]); if (!ativos.length) return false;
  const op = normUsuario(operadorDoTurno(turnoId));
  return ativos.some(x => x.todos || (x.ops || []).map(normUsuario).indexOf(op) >= 0);
}

// v2.15: senha configurada para sair num agente de impressão (painel › Impressoras): "agente:NOME"
function destinoSenhaAgente() { const d = String(cfgValor('DEST_SENHA') || ''); return d.indexOf('agente:') === 0 ? d.slice(7) : ''; }


// =================================================================== v2.17: AGENTE IMPRESSOR ÚNICO
// O mesmo agente do Comanda (C:\AgentePichilau): um por computador, com nome (ex.: CAIXA1, TOTEM) e as impressoras dele.
// O navegador de cada computador (totem ou caixa) guarda qual agente/impressora usar para cada impressão e manda junto
// no pedido (p.du = {agente, impressora}). O servidor guarda por 6 h e, quando a imagem/PDF fica pronta, manda ao Comanda.
// Senha e fechamento do EVO: o agente busca o PDF aqui (arquivo_baixar, token de uso curto). Relatório: HTML montado aqui.
function auCfg() {
  return { url: cfgValor('AGENTE_UNICO_URL'), posto: cfgValor('AGENTE_UNICO_POSTO'),
           chave: PropertiesService.getScriptProperties().getProperty('AGENTE_UNICO_CHAVE') || '' };
}
function auChamar(corpo) {
  const c = auCfg();
  if (!c.url || !c.chave) throw new Error('Agente impressor único não ligado (Configurações › Agente impressor único).');
  const r = UrlFetchApp.fetch(c.url, { method: 'post', contentType: 'text/plain', payload: JSON.stringify(Object.assign({ appChave: c.chave, posto: c.posto }, corpo)), muteHttpExceptions: true, followRedirects: true });
  let j; try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('Servidor do agente único respondeu ' + r.getResponseCode()); }
  if (j.erro) throw new Error(j.erro);
  return j;
}
function auAgentes(forcar) {
  const cc = CacheService.getScriptCache();
  const hit = !forcar && cc.get('au_agentes');
  if (hit) return JSON.parse(hit);
  const j = auChamar({ acao: 'agentesExterno' });
  const l = (j.agentes || []).map(a => ({ nome: a.nome, computador: a.computador, impressoras: a.impressoras || [], padrao: a.padrao || '', online: !!a.online, versao: a.versao || '' }));
  cc.put('au_agentes', JSON.stringify(l), 20);
  return l;
}
function auListaPublica() {
  if (!auCfg().url) return { ok: true, ligado: false, agentes: [] };
  try { return { ok: true, ligado: true, agentes: auAgentes(), roboComputador: PropertiesService.getScriptProperties().getProperty('ROBO_MAQUINA') || '' }; }
  catch (e) { return { ok: true, ligado: true, agentes: [], erroAgentes: e.message }; }
}
function auGuardarDestino(ref, du) {
  if (!ref) return;
  const cc = CacheService.getScriptCache();
  if (!du || !du.agente) { cc.remove('du:' + ref); return; }
  const d = { agente: String(du.agente).slice(0, 60), impressora: String(du.impressora || '').slice(0, 120) };
  if (du.computador) { d.computador = String(du.computador).slice(0, 60); d.versao = String(du.versao || ''); }   // o navegador já sabe (lista de agentes)
  else { try { const a = auAgentes().find(x => x.nome === d.agente); if (a) { d.computador = a.computador || ''; d.versao = a.versao || ''; } } catch (e) {} }
  // senha e fechamento do EVO precisam do agente 1.1.0+ (busca o PDF); agente antigo: só o relatório (HTML) vai para ele
  if (String(ref).indexOf('R:') !== 0 && !auNoRobo(d) && !auVersaoOk(d.versao)) { cc.remove('du:' + ref); return; }
  cc.put('du:' + ref, JSON.stringify(d), 21600);
}
function auVersaoOk(v) { const x = String(v || '0').split('.').map(Number); return (x[0] || 0) > 1 || ((x[0] || 0) === 1 && (x[1] || 0) >= 1); }
function auDestino(ref) { try { return JSON.parse(CacheService.getScriptCache().get('du:' + ref) || 'null'); } catch (e) { return null; } }
// O agente escolhido está no mesmo computador do robô? Então o robô imprime direto (mais rápido) na impressora escolhida.
function auNoRobo(d) {
  const maq = String(PropertiesService.getScriptProperties().getProperty('ROBO_MAQUINA') || '').toLowerCase();
  return !!(d && d.computador && maq && String(d.computador).toLowerCase() === maq);
}
function auAjustarTarefa(t, ref) {
  const d = auDestino(ref);
  if (!d) return;
  if (auNoRobo(d)) { t.imprimirLocal = true; t.impressora = d.impressora || t.impressora || ''; t.forcarLocal = true; CacheService.getScriptCache().put('duLocal:' + ref, '1', 21600); }
  else t.imprimirLocal = false;
}
function auEnviarImagem(tipo, ref) {
  const chave = tipo === 'fechamento' ? 'F:' + ref : ref;
  const d = auDestino(chave), cc = CacheService.getScriptCache();
  if (!d) return '';
  if (cc.get('duLocal:' + chave)) { cc.remove('duLocal:' + chave); return d.agente + ' (robô)'; }   // o robô já imprimiu ali
  if (tipo === 'relatorio') return d.agente;   // o relatório o servidor manda em HTML (auImprimirRelatorio)
  const tk = Utilities.getUuid().replace(/-/g, '');
  cc.put('baixar:' + tk, JSON.stringify({ tipo: tipo, ref: ref }), 21600);
  const url = cfgValor('SERVIDOR_URL') || ScriptApp.getService().getUrl();
  try {
    auChamar({ acao: 'imprimirExterno', app: 'BANHO', titulo: (tipo === 'senha' ? 'Senha do banho ' : 'Fechamento EVO ') + ref, formato: '80mm',
               html: 'BUSCAR:' + JSON.stringify({ url: url, corpo: { acao: 'arquivo_baixar', t: tk } }), agente: d.agente, impressora: d.impressora, usuario: 'Banho' });
  } catch (e) { registrarErro({ origem: 'agente único', ref: ref, etapa: tipo, mensagem: e.message }); return ''; }
  if (tipo === 'senha') cc.remove('du:' + chave);
  return d.agente;
}
function auBaixar(p) {
  const cc = CacheService.getScriptCache(); const x = JSON.parse(cc.get('baixar:' + String(p.t || '')) || 'null');
  if (!x) return erro('Link de impressão vencido.');
  const props = PropertiesService.getScriptProperties();
  const pdf = props.getProperty('PDF_' + x.tipo + '_' + x.ref), png = props.getProperty('IMG_' + x.tipo + '_' + x.ref);
  try {
    if (pdf) return { ok: true, pdf: Utilities.base64Encode(DriveApp.getFileById(pdf).getBlob().getBytes()) };
    if (png) return { ok: true, png: Utilities.base64Encode(DriveApp.getFileById(png).getBlob().getBytes()) };
  } catch (e) { return erro('Arquivo não encontrado: ' + e.message); }
  return erro('Ainda gerando.', { esperar: true });
}
function auImprimirRelatorio(turnoId) {
  const d = auDestino('R:' + turnoId);
  if (!d) return { msg: '' };
  const R = montarRelatorio(turnoId);
  if (!R) return { msg: 'Turno não encontrado.' };
  const html = htmlRelatorioTermico(R);
  const altura = 150 + 6 * ((R.lotes || []).length + (R.semOpnf || []).length + (R.verificar || []).length);
  const j = auChamar({ acao: 'imprimirExterno', app: 'BANHO', titulo: 'Fechamento do app ' + (R.caixa || ''), formato: '80mm', alturaMm: altura, html: html, agente: d.agente, impressora: d.impressora, usuario: 'Banho' });
  return { msg: 'Relatório do turno enviado para ' + d.agente + (d.impressora ? ' (' + d.impressora + ')' : '') + (j.agentesOnline ? '.' : ' – o agente está desligado; sai quando ligar.') };
}
// liga ao servidor do Comanda: endereço pelo config.js publicado e chave dos apps pela planilha do Comanda (mesma conta)
function auLigar(p) {
  const props = PropertiesService.getScriptProperties();
  if (p.desligar) { setCfg('AGENTE_UNICO_URL', ''); props.deleteProperty('AGENTE_UNICO_CHAVE'); return { ok: true, ligado: false }; }
  let url = String(p.url || '').trim();
  if (!url) {
    const js = UrlFetchApp.fetch('https://raw.githubusercontent.com/apoio-escada/comanda/main/config.js?t=' + Date.now(), { muteHttpExceptions: true }).getContentText();
    const m = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/.exec(js); url = m ? m[0] : '';
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) return erro('Não encontrei o endereço do servidor do Comanda.');
  let chave = String(p.chave || '').trim();
  if (!chave) {
    try {
      const it = DriveApp.searchFiles('title contains "Comanda" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false');
      while (it.hasNext() && !chave) {
        const sh = SpreadsheetApp.openById(it.next().getId()).getSheetByName('Config'); if (!sh || sh.getLastRow() < 2) continue;
        const v = sh.getRange(1, 1, sh.getLastRow(), Math.min(3, sh.getLastColumn())).getValues();
        const iC = v[0].indexOf('Chave'), iV = v[0].indexOf('Valor');
        v.forEach(r => { if (iC >= 0 && iV >= 0 && r[iC] === 'APP_CHAVE' && r[iV]) chave = String(r[iV]); });
      }
    } catch (e) { return erro('Não consegui ler a chave do Comanda (' + e.message + '). Cole a chave: Comanda › Ajustes › Agente impressor › Ligar outros apps › Copiar.'); }
  }
  if (!chave) return erro('O Comanda ainda não tem a chave dos apps. No Comanda: Ajustes › Agente impressor › Ligar outros apps (gerente) e tente de novo, ou cole a chave aqui.');
  setCfg('AGENTE_UNICO_URL', url); props.setProperty('AGENTE_UNICO_CHAVE', chave);
  let j;
  try { j = auChamar({ acao: 'agentesExterno', posto: '' }); }
  catch (e) { setCfg('AGENTE_UNICO_URL', ''); props.deleteProperty('AGENTE_UNICO_CHAVE'); return erro('O servidor do Comanda recusou: ' + e.message + '. Ele precisa estar na versão 1.12.0 ou mais nova.'); }
  const postos = j.postos || [];
  let posto = String(p.posto || cfgValor('AGENTE_UNICO_POSTO') || '');
  if (!posto) { const nome = String(cfgValor('POSTO') || '').toLowerCase(); const ach = postos.find(x => String(x.nome || '').toLowerCase().indexOf(nome) >= 0 || nome.indexOf(String(x.nome || '').toLowerCase()) >= 0); posto = ach ? ach.codigo : (postos[0] ? postos[0].codigo : ''); }
  setCfg('AGENTE_UNICO_POSTO', posto);
  CacheService.getScriptCache().remove('au_agentes');
  return { ok: true, ligado: true, posto: posto, postos: postos, agentes: (j.agentes || []).filter(a => !posto || a.posto === posto).length };
}

// relatório do turno em bobina de 80 mm (o mesmo do robô) + lista dos resgates sem OPNF e para conferir
function htmlRelatorioTermico(R) {
  const e = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const res = R.resgates || [], fichas = x => Number(x.qtd) || 1;
  const fichasDoLote = l => { const d = res.filter(x => x.status === 'CONCLUIDO' && ((l.lote && String(x.lote) === String(l.lote)) || (l.opnf && String(x.opnf) === String(l.opnf)))); return d.length ? d.reduce((t, x) => t + fichas(x), 0) : Number(l.qtd) || 0; };
  // v2.22.0: OPNF dos resgates separadas das OPNF das fichas pagas
  const loteDaPaga = {}; (R.pagas || []).forEach(x => { if (x.lote) { const k = String(x.lote); loteDaPaga[k] = loteDaPaga[k] || { nome: x.nome, qtd: 0 }; if (x.status === 'CONCLUIDO') loteDaPaga[k].qtd += Number(x.qtd) || 1; } });
  const todosLotes = (R.lotes || []).map(l => ({ hora: (String(l.criado || '').match(/\d{2}:\d{2}/) || ['-'])[0], opnf: l.opnf || l.lote || '-', chave: String(l.lote || l.opnf || ''), qtd: fichasDoLote(l) }));
  const lotes = todosLotes.filter(l => !loteDaPaga[l.chave]);
  const lotesPagas = todosLotes.filter(l => loteDaPaga[l.chave]).map(l => Object.assign(l, { nome: loteDaPaga[l.chave].nome, qtd: loteDaPaga[l.chave].qtd || l.qtd }));
  const fichasLotes = lotes.reduce((t, l) => t + l.qtd, 0);
  const lin = (rot, val, cls) => '<div class="l ' + (cls || '') + '"><span>' + e(rot) + '</span><b>' + e(val) + '</b></div>';
  const tab = (lista, vazio) => lista.length ? '<table><tr><th>#</th><th>Hora</th><th>Código</th><th>Senha</th><th class="n">Qtd</th></tr>' + lista.map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + e(x.hora) + '</td><td>' + e(x.codigo || '—') + '</td><td>' + e(x.ticket || '—') + '</td><td class="n">' + e(x.qtd) + '</td></tr>').join('') + '</table>' : '<p>' + vazio + '</p>';
  const semFichas = (R.semOpnf || []).reduce((t, x) => t + fichas(x), 0);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,sans-serif;width:66mm;margin:3mm 7mm 3mm 3mm;color:#000;font-size:9.2pt;box-sizing:border-box;overflow-wrap:anywhere}h1{font-size:11.6pt;margin:0 0 1mm;text-align:center}.c{text-align:center}' +
    '.linha{border-top:1px dashed #000;margin:2mm 0}dl{display:grid;grid-template-columns:auto 1fr;gap:.4mm 3mm;margin:0}dd{margin:0;font-weight:bold}' +
    '.l{display:flex;justify-content:space-between;padding:.3mm 0}.l.forte{font-size:10.7pt}.l.forte span{font-weight:bold}h2{font-size:10pt;margin:1mm 0}' +
    '.aviso{border:1px solid #000;padding:1mm;margin-top:1.5mm;font-size:8.5pt;font-weight:bold;text-align:center}' +
    'table{width:100%;border-collapse:collapse;font-size:8.25pt}th{text-align:left;border-bottom:1px solid #000}td{padding:.6mm .3mm}td.n,th.n{text-align:center}td.ok{text-align:center;white-space:nowrap}' +
    '.ass{margin-top:12mm;border-top:1px solid #000;text-align:center;padding-top:1mm;font-size:8.5pt}p{margin:1mm 0}</style></head><body>' +
    '<h1>RESGATE DE BANHO PICHILAU+</h1><div class="c">Fechamento do app</div><div class="c">Postos Pichilau · ' + e(R.posto) + '</div><div class="linha"></div>' +
    '<dl><dt>Data</dt><dd>' + e(String(R.abertura).slice(0, 10)) + '</dd><dt>Caixa</dt><dd>' + e(R.caixa) + '</dd><dt>Início</dt><dd>' + e(String(R.abertura).slice(11, 16)) + '</dd><dt>Fim</dt><dd>' + e(R.fechamento ? String(R.fechamento).slice(11, 16) : 'em aberto') + '</dd></dl><div class="linha"></div>' +
    lin('Erros sem senha', R.qtdErroSemSenha) + lin('Cancelados robô', R.qtdCancelados) + lin('Erro com senha', R.qtdErroComSenha) + lin('Concluídos robô', R.qtdConcluidos) +
    lin('TOTAL ROBÔ', R.qtdTotalRobo, 'forte') +
    (R.migracao && (R.migracao.entrada.length || R.migracao.saida.length) ? (R.migracao.entrada.length ? lin('Recebidos (abertura atrasada)', R.migracao.entrada.length + ' de ' + R.migracao.de) : '') + (R.migracao.saida.length ? lin('Migrados p/ outro caixa', R.migracao.saida.length + ' → ' + R.migracao.para) : '') + lin('Robô no EVO deste caixa', R.qtdRoboEvo) : '') + lin('Registro externo', R.qtdExterno == null ? '-' : R.qtdExterno) + lin('Total EVO', R.qtdEvo == null ? 'não lido' : R.qtdEvo, 'forte') +
    (R.qtdEvo == null ? '<div class="aviso">Total EVO não lido: informe no painel o total B.PICHILAUMAIS do papel do EVO e reimprima.</div>' : '') +
    (R.qtdExterno != null && R.qtdExterno < 0 ? '<div class="aviso">Robô maior que o EVO: conferir cancelados e erros com senha.</div>' : '') +
    '<div class="linha"></div>' + lin('OPNF RESGATES ' + lotes.length, '(' + fichasLotes + ' resgates)') +
    (lotes.length ? '<table><tr><th>#</th><th>Hora</th><th>OPNF</th><th class="n">Qtd</th><th class="n">OK</th></tr>' + lotes.map((l, i) => '<tr><td>' + (i + 1) + '</td><td>' + e(l.hora) + '</td><td>' + e(l.opnf) + '</td><td class="n">' + e(l.qtd) + '</td><td class="ok">(&nbsp;&nbsp;&nbsp;)</td></tr>').join('') + '</table>' : '<p>Nenhuma OPNF no turno.</p>') +
    '<div class="linha"></div><h2>SEM OPNF: ' + (R.semOpnf || []).length + ' (' + semFichas + ' fichas)</h2>' + tab(R.semOpnf || [], 'Todos os concluídos têm OPNF.') +
    ((R.verificar || []).length ? '<div class="linha"></div><h2>PARA CONFERIR (Verificar): ' + R.verificar.length + '</h2>' + tab(R.verificar, '') : '') +
    (() => {   // v2.22.0: fichas pagas no fechamento do EVO (sempre que houver no EVO, feitas ou não pelo app)
      const pe = (R.pagasEvo || []).filter(x => x.evo || x.app);
      const lidas = (R.pagasEvo || []).some(x => x.evo !== null);
      if (!pe.length && !lotesPagas.length) return lidas || !(R.pagasEvo || []).length ? '' : '<div class="linha"></div><div class="aviso">Fichas pagas do EVO não lidas: informe no painel (Relatório › Informar).</div>';
      const rs = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
      let h = '<div class="linha"></div><h2>FICHAS PAGAS NO EVO</h2><table><tr><th>Ficha</th><th class="n">EVO</th><th class="n">App</th><th class="n">Fora app</th></tr>' +
        pe.map(x => '<tr><td>' + e(x.botao) + '</td><td class="n">' + e(x.evo === null ? '?' : x.evo) + '</td><td class="n">' + e(x.app) + '</td><td class="n"><b>' + e(x.fora === null ? '?' : x.fora) + '</b></td></tr>').join('') + '</table>';
      const tEvo = pe.reduce((t, x) => t + (x.evo || 0), 0), tApp = pe.reduce((t, x) => t + x.app, 0), tFora = pe.reduce((t, x) => t + Math.max(0, x.fora || 0), 0);
      const vEvo = pe.reduce((t, x) => t + (x.evo || 0) * x.valor, 0), vFora = pe.reduce((t, x) => t + Math.max(0, x.fora || 0) * x.valor, 0);
      h += '<p style="font-size:8.5pt"><b>Resumo:</b> ' + tEvo + ' no EVO · ' + tApp + ' pelo app · <b>' + tFora + ' fora do app</b></p>' + lin('Valor no EVO', rs(vEvo), 'forte') + (tFora ? lin('Valor fora do app', rs(vFora)) : '') +
        (pe.some(x => x.fora !== null && x.fora < 0) ? '<div class="aviso">App maior que o EVO em alguma ficha: conferir.</div>' : '') +
        (pe.some(x => x.informado) ? '<p style="font-size:7.5pt">Quantidades do EVO informadas pelo caixa.</p>' : '');
      if (lotesPagas.length) h += lin('OPNF FICHAS PAGAS ' + lotesPagas.length, '(' + lotesPagas.reduce((t, l) => t + l.qtd, 0) + ' fichas)') +
        '<table><tr><th>Hora</th><th>Ficha</th><th>OPNF</th><th class="n">Qtd</th><th class="n">OK</th></tr>' + lotesPagas.map(l => '<tr><td>' + e(l.hora) + '</td><td>' + e(String(l.nome).replace(/^Banho pago /, '')) + '</td><td>' + e(l.opnf) + '</td><td class="n">' + e(l.qtd) + '</td><td class="ok">(&nbsp;&nbsp;&nbsp;)</td></tr>').join('') + '</table>';
      return h;
    })() +
    (() => {   // v2.18: fichas pagas geradas pelo caixa (cobradas no B2Click; não entram no B.PICHILAUMAIS)
      const pg = (R.pagas || []).filter(x => x.status === 'CONCLUIDO');
      if (!(R.pagas || []).length) return '';
      const tot = {}; pg.forEach(x => { const k = x.nome; tot[k] = tot[k] || { q: 0, v: 0 }; tot[k].q += x.qtd; tot[k].v += x.qtd * (x.valor || 0); });
      const totV = Object.keys(tot).reduce((t, k) => t + tot[k].v, 0);
      return '<div class="linha"></div><h2>FICHAS PAGAS PELO APP (caixa)</h2>' + Object.keys(tot).map(k => lin(k, tot[k].q + ' · R$ ' + tot[k].v.toFixed(2).replace('.', ','))).join('') + lin('Total pago', 'R$ ' + totV.toFixed(2).replace('.', ','), 'forte') +
        '<table><tr><th>Hora</th><th>Ficha</th><th>Senha</th><th>Descrição</th></tr>' + (R.pagas || []).map(x => '<tr><td>' + e(x.hora) + '</td><td>' + e((x.valor ? 'R$' + x.valor : x.nome) + (x.qtd > 1 ? ' ×' + x.qtd : '')) + '</td><td>' + e(x.status === 'CONCLUIDO' ? (x.ticket || '—') : x.status) + '</td><td>' + e(x.motivo || '') + '</td></tr>').join('') + '</table>';
    })() +
    '<div class="linha"></div><div class="ass">' + e(R.caixa) + ' · Caixa</div><div class="ass">Conferente</div>' +
    '<div class="c" style="font-size:7.5pt;margin-top:3mm">Impresso em ' + e(fmt(agora(), 'dd/MM/yyyy HH:mm')) + ' · servidor v' + VERSAO_SERVIDOR + '</div></body></html>';
}


// =================================================================== v2.18: FICHAS PAGAS DO EVO (geradas pelo caixa)
// Cartões do EVO que não são do ClubPetro. Padrão (Escada BR, 05/12/2026): B. PAGO $5 (R$ 5,00, pede descrição:
// placa e empresa — cliente cadastrado no B2Click) e B. PAGO $7 (R$ 7,00, o clique já gera a senha).
// Outro posto: Config FICHAS_PAGAS = [{"id":"pago5","nome":"Banho R$ 5","botaoEvo":"B. PAGO $5","valor":5,"motivo":true}, …]
function fichasPagasConfig() {
  let l = null;
  try { l = JSON.parse(cfgValor('FICHAS_PAGAS') || 'null'); } catch (e) { l = null; }
  if (!Array.isArray(l) || !l.length) l = [
    { id: 'pago5', nome: 'Banho pago R$ 5', botaoEvo: 'B. PAGO $5', valor: 5, motivo: true },
    { id: 'pago7', nome: 'Banho pago R$ 7', botaoEvo: 'B. PAGO $7', valor: 7, motivo: false }];
  return l.filter(x => x && x.id && x.botaoEvo && x.ativo !== false).map(x => ({ id: String(x.id), nome: String(x.nome || x.botaoEvo), botaoEvo: String(x.botaoEvo), valor: Number(x.valor) || 0, motivo: !!x.motivo }));
}
function pagasDoTurno(turnoId) {
  if (!turnoId) return [];
  const fx = {}; fichasPagasConfig().forEach(f => fx[f.id] = f);
  const sh = aba('Resgates');
  return sh.getRange('B:B').createTextFinder('PAGO:' + turnoId).matchEntireCell(true).findAll().map(c => {
    const v = sh.getRange(c.getRow(), 1, 1, ABAS.Resgates.length).getDisplayValues()[0];
    const f = fx[v[R['Tipo'] - 1]] || { nome: v[R['Tipo'] - 1], valor: 0 };
    return { id: v[0], hora: String(v[2]).slice(11, 16), status: v[4], ticket: v[8], qtd: Number(v[15] || 1), ficha: v[R['Tipo'] - 1], nome: f.nome, valor: f.valor, motivo: v[17] || '', mensagem: v[6], lote: v[13] || '' };
  });
}

// v2.18.1: fichas pagas na lista do caixa (entram em OPNF como os resgates). "Código" para copiar no B2Click:
// a descrição (placa e empresa) na de R$ 5; o número da senha na de R$ 7.
function pagasParaPainel(turnoId) {
  const fx = {}; fichasPagasConfig().forEach(f => fx[f.id] = f);
  return resgatesDoTurno('PAGO:' + turnoId).map(r => {
    const f = fx[r.tipo] || { nome: r.tipo, valor: 0 };
    return Object.assign(r, { paga: true, fichaNome: f.nome + (f.valor ? '' : ''), codigo: r.status === 'CONCLUIDO' ? (r.cliente || ('SENHA ' + (r.ticket || ''))) : '', totem: (f.botaoEvo || f.nome) + (f.valor ? ' · R$ ' + f.valor.toFixed(2).replace('.', ',') : '') + (r.totem ? ' · ' + r.totem : ''), cliente: '' });
  });
}
