/* Economia do app Resgate Banho – painel (dashboard) usado no próprio Banho e no Parciais.
 * v1.0.0 · 19/12/2026
 * Uso: EconomiaBanho.montar(elemento, { buscar: (de, ate) => Promise<dados>, salvarParams?: p => Promise<dados>, titulo? })
 * "dados" = resposta do servidor do Banho (caixa_economia / economia_externa): { linhas:[{d,cx,app,ref,pagas,ext,cancel,erros,ok,comLote,lotes,itensLote,turnos}], horas[24], semana[7], params, posto }
 */
(function () {
  const CSS = `
.eco{--eco-azul:#0A3A8C;--eco-azul2:#2F6FD6;--eco-tinta:#14213D;--eco-suave:#5B6B85;--eco-linha:#D5DDE8;--eco-fundo:#F6F8FB;--eco-ok:#1B7F3B;--eco-ruim:#B3261E;font:14px/1.4 system-ui,Segoe UI,Roboto,Arial,sans-serif;color:var(--eco-tinta)}
.eco *{box-sizing:border-box}
.eco h3{margin:0;font-size:20px}.eco h4{margin:18px 0 8px;font-size:15px}
.eco .eco-filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0 14px;padding:10px;background:var(--eco-fundo);border-radius:12px}
.eco label{display:flex;flex-direction:column;font-size:12px;color:var(--eco-suave);gap:2px}
.eco input,.eco select{font:inherit;padding:6px 8px;border:1px solid var(--eco-linha);border-radius:8px;background:#fff;color:var(--eco-tinta)}
.eco button{font:inherit;padding:7px 12px;border-radius:8px;border:1px solid var(--eco-azul);background:#fff;color:var(--eco-azul);cursor:pointer;font-weight:600}
.eco button.p{background:var(--eco-azul);color:#fff}
.eco .eco-seg{display:inline-flex;border:1px solid var(--eco-linha);border-radius:8px;overflow:hidden}
.eco .eco-seg button{border:0;border-radius:0;padding:7px 10px;font-weight:500}.eco .eco-seg button.on{background:var(--eco-azul);color:#fff}
.eco .eco-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.eco .eco-kpi{background:#fff;border:1px solid var(--eco-linha);border-radius:12px;padding:12px}
.eco .eco-kpi b{display:block;font-size:26px;line-height:1.1;color:var(--eco-azul)}.eco .eco-kpi span{font-size:12px;color:var(--eco-suave)}
.eco .eco-kpi small{display:block;font-size:11px;color:var(--eco-suave);margin-top:4px}
.eco .eco-card{background:#fff;border:1px solid var(--eco-linha);border-radius:12px;padding:12px;margin-top:12px}
.eco svg text{font:11px system-ui,Arial,sans-serif;fill:var(--eco-suave)}
.eco .eco-bar{fill:var(--eco-azul2)}.eco .eco-bar:hover{fill:var(--eco-azul)}
.eco table{border-collapse:collapse;width:100%;font-size:13px}.eco th,.eco td{padding:5px 6px;border-bottom:1px solid #EEF1F6;text-align:right;white-space:nowrap}
.eco th{color:var(--eco-suave);font-weight:600;font-size:12px}.eco td:first-child,.eco th:first-child{text-align:left}
.eco .eco-mini{display:inline-block;height:8px;border-radius:4px;background:var(--eco-azul2);vertical-align:middle;margin-right:6px}
.eco .eco-med{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}
.eco .eco-tip{position:fixed;pointer-events:none;background:#14213D;color:#fff;padding:6px 8px;border-radius:6px;font-size:12px;z-index:99999;display:none;max-width:260px}
.eco .eco-nota{font-size:12px;color:var(--eco-suave)}
.eco .eco-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
@media print{.eco .eco-filtros,.eco .eco-noprint{display:none!important}.eco .eco-card{break-inside:avoid}}
`;
  const ROT = { cmClub: 'Comprovante do ClubPetro (cm) – não é mais impresso', cmVia: 'Via do caixa do EVO (cm) – vai só para o PDF', cmOpnf: 'OPNF de 1 item no B2Click (cm)',
    cmOpnfItem: 'Cada código a mais na mesma OPNF (cm)', cmRel: 'Fita do fechamento do app por turno (cm) – gasto', precoMetro: 'Preço do metro de bobina (R$)',
    minSemApp: 'Minutos por resgate sem o app', minComApp: 'Minutos do caixa por resgate com o app' };
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n0 = v => Math.round(v).toLocaleString('pt-BR'), n1 = v => (Math.round(v * 10) / 10).toLocaleString('pt-BR'), rs = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const pad = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const br = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  function semanaDe(s) { const d = new Date(s + 'T12:00:00'); const dia = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dia); return iso(d); }

  // economia de uma linha (ou soma de linhas), em cm, com as medidas
  function calcular(o, P) {
    const resg = o.app + o.ref;
    const opnfSem = o.itensLote * P.cmOpnf, opnfCom = o.lotes * P.cmOpnf + Math.max(0, o.itensLote - o.lotes) * P.cmOpnfItem;
    const club = o.app * P.cmClub, via = (o.app + o.pagas) * P.cmVia, opnf = Math.max(0, opnfSem - opnfCom), gasto = o.turnos * P.cmRel;
    const cm = club + via + opnf - gasto;
    const min = (o.app + o.pagas) * Math.max(0, P.minSemApp - P.minComApp);
    return { resg, cm, m: cm / 100, rs: cm / 100 * P.precoMetro, horas: min / 60, club, via, opnf, gasto,
      pctApp: o.app + o.ext ? o.app / (o.app + o.ext) : null, correto: o.app ? Math.min(1, o.comLote / (o.app + o.pagas || 1)) : null };
  }
  const somar = L => L.reduce((t, x) => { ['app', 'ref', 'pagas', 'ext', 'cancel', 'erros', 'ok', 'comLote', 'lotes', 'itensLote', 'turnos'].forEach(k => t[k] += Number(x[k]) || 0); return t; },
    { app: 0, ref: 0, pagas: 0, ext: 0, cancel: 0, erros: 0, ok: 0, comLote: 0, lotes: 0, itensLote: 0, turnos: 0 });

  function agrupar(L, por) {
    const g = {};
    L.forEach(x => {
      const k = por === 'dia' ? x.d : por === 'semana' ? semanaDe(x.d) : por === 'mes' ? x.d.slice(0, 7) : por === 'ano' ? x.d.slice(0, 4) : x.cx;
      (g[k] = g[k] || []).push(x);
    });
    return Object.keys(g).sort().map(k => ({ k, s: somar(g[k]) }));
  }
  const rotulo = (k, por) => por === 'dia' ? k.slice(8, 10) + '/' + k.slice(5, 7) : por === 'semana' ? 'sem ' + k.slice(8, 10) + '/' + k.slice(5, 7) : por === 'mes' ? MES[+k.slice(5, 7) - 1] + '/' + k.slice(2, 4) : k;

  // barras verticais (uma série) com dica ao passar o dedo/mouse
  function barras(itens, fmt, alt) {
    alt = alt || 190; const W = Math.max(640, itens.length * 34), pl = 46, pb = 26, pt = 10, h = alt - pb - pt, w = W - pl - 8;
    const max = Math.max(1, ...itens.map(i => i.v)), passo = w / Math.max(1, itens.length), bw = Math.max(6, Math.min(34, passo - 6));
    const nice = (() => { const e = Math.pow(10, Math.floor(Math.log10(max))); const f = max / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; })();
    const y = v => pt + h - (v / nice) * h;
    let s = `<svg viewBox="0 0 ${W} ${alt}" width="100%" style="max-width:${W}px;display:block" role="img">`;
    for (let i = 0; i <= 4; i++) { const v = nice * i / 4; s += `<line x1="${pl}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="#EEF1F6"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(v))}</text>`; }
    const cada = Math.ceil(itens.length / 16);
    itens.forEach((it, i) => {
      const x = pl + passo * i + (passo - bw) / 2, yy = y(Math.max(0, it.v)), hh = pt + h - yy;
      s += `<rect class="eco-bar" x="${x}" y="${yy}" width="${bw}" height="${Math.max(0, hh)}" rx="${Math.min(4, bw / 2)}" data-tip="${esc(it.tip || it.r + ': ' + fmt(it.v))}"/>`;
      if (i % cada === 0) s += `<text x="${x + bw / 2}" y="${alt - 8}" text-anchor="middle">${esc(it.r)}</text>`;
    });
    return s + '</svg>';
  }

  function montar(el, op) {
    if (!document.getElementById('eco-css')) { const st = document.createElement('style'); st.id = 'eco-css'; st.textContent = CSS; document.head.appendChild(st); }
    const hoje = new Date(), S = { per: 'mes', por: 'dia', de: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), ate: iso(hoje), dados: null, medida: 'm', cx: '' };
    el.classList.add('eco');
    const tip = document.createElement('div'); tip.className = 'eco-tip'; el.appendChild(tip);
    el.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'); if (!t) { tip.style.display = 'none'; return; } tip.textContent = t.dataset.tip; tip.style.display = 'block'; tip.style.left = Math.min(innerWidth - 270, e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });
    el.addEventListener('mouseleave', () => tip.style.display = 'none');
    const periodo = p => { const d = new Date(); S.per = p;
      if (p === 'hoje') S.de = S.ate = iso(d);
      else if (p === '7') { S.ate = iso(d); d.setDate(d.getDate() - 6); S.de = iso(d); }
      else if (p === 'mes') { S.ate = iso(d); S.de = iso(new Date(d.getFullYear(), d.getMonth(), 1)); }
      else if (p === 'mesant') { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1); S.de = iso(a); S.ate = iso(new Date(d.getFullYear(), d.getMonth(), 0)); }
      else if (p === 'ano') { S.ate = iso(d); S.de = d.getFullYear() + '-01-01'; }
      else if (p === 'tudo') { S.de = '2026-01-01'; S.ate = iso(d); }
      if (p === 'ano' || p === 'tudo') S.por = 'mes'; else if (p === 'hoje') S.por = 'caixa'; else if (S.por === 'mes' || S.por === 'ano') S.por = 'dia'; };
    async function carregar() {
      pintar(true);
      try { S.dados = await op.buscar(S.de, S.ate); if (!S.dados || S.dados.ok === false) throw new Error((S.dados && S.dados.erro) || 'Não foi possível ler os dados.'); S.erro = ''; }
      catch (e) { S.erro = e.message || String(e); S.dados = null; }
      pintar();
    }
    function pintar(carregando) {
      const D = S.dados, P = Object.assign({}, D && D.params || {});
      const Ltodas = D ? D.linhas : [], L = S.cx ? Ltodas.filter(x => x.cx === S.cx) : Ltodas, tot = somar(L), c = calcular(tot, P);
      const caixas = [...new Set(Ltodas.map(x => x.cx))].sort();
      const G = agrupar(L, S.por).map(g => Object.assign(g, { c: calcular(g.s, P) }));
      const med = { m: { r: 'Papel economizado (metros)', f: v => n1(v), v: g => g.c.m }, rs: { r: 'Valor economizado (R$)', f: v => rs(v), v: g => g.c.rs },
        res: { r: 'Resgates pelo app', f: v => n0(v), v: g => g.s.app + g.s.pagas }, h: { r: 'Tempo do caixa poupado (horas)', f: v => n1(v), v: g => g.c.horas } }[S.medida];
      const rank = agrupar(Ltodas, 'caixa').map(g => Object.assign(g, { c: calcular(g.s, P) })).sort((a, b) => (b.s.app + b.s.pagas) - (a.s.app + a.s.pagas));
      const maxR = Math.max(1, ...rank.map(r => r.s.app + r.s.pagas));
      const pico = (D && D.horas || []).map((v, h) => ({ r: pad(h) + 'h', v, tip: pad(h) + 'h: ' + v + ' resgates' }));
      const sem = (D && D.semana || []).map((v, i) => ({ r: DS[i], v, tip: DS[i] + ': ' + v + ' resgates' }));
      const hp = pico.reduce((a, b) => b.v > a.v ? b : a, { v: -1 });
      el.querySelectorAll(':scope > :not(.eco-tip)').forEach(x => x.remove());
      el.insertAdjacentHTML('beforeend', `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h3>${esc(op.titulo || 'Economia com o app do banho')}${D && D.posto ? ' · ' + esc(D.posto) : ''}</h3>
          <div class="eco-noprint" style="display:flex;gap:6px"><button data-a="pdf" class="p">Gerar PDF</button><button data-a="csv">Baixar planilha (CSV)</button></div></div>
        <div class="eco-filtros">
          <div class="eco-seg">${[['hoje', 'Hoje'], ['7', '7 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado'], ['ano', 'Este ano'], ['tudo', 'Tudo']].map(([k, r]) => `<button data-per="${k}" class="${S.per === k ? 'on' : ''}">${r}</button>`).join('')}</div>
          <label>De<input type="date" data-f="de" value="${S.de}"></label><label>Até<input type="date" data-f="ate" value="${S.ate}"></label>
          <label>Agrupar por<select data-f="por">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano'], ['caixa', 'Caixa']].map(([k, r]) => `<option value="${k}" ${S.por === k ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          <label>Caixa<select data-f="cx"><option value="">Todos</option>${caixas.map(x => `<option ${S.cx === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
          <button data-a="atualizar">Atualizar</button></div>
        ${carregando ? '<p class="eco-nota">Carregando…</p>' : S.erro ? `<p style="color:var(--eco-ruim)">${esc(S.erro)}</p>` : `
        <p class="eco-nota">Período: ${br(S.de)} a ${br(S.ate)}${S.cx ? ' · caixa ' + esc(S.cx) : ''}. Gerado em ${esc(D.geradoEm || '')}.</p>
        <div class="eco-kpis">
          <div class="eco-kpi"><span>Papel economizado</span><b>${n1(c.m)} m</b><small>${n0(c.cm)} cm de bobina 80 mm</small></div>
          <div class="eco-kpi"><span>Valor economizado</span><b>${rs(c.rs)}</b><small>a ${rs(P.precoMetro)} o metro</small></div>
          <div class="eco-kpi"><span>Tempo do caixa poupado</span><b>${n1(c.horas)} h</b><small>${n0(tot.app + tot.pagas)} resgates/fichas pelo app</small></div>
          <div class="eco-kpi"><span>Uso do app</span><b>${c.pctApp == null ? '—' : Math.round(c.pctApp * 100) + '%'}</b><small>${n0(tot.app)} pelo app · ${n0(tot.ext)} fora do app (EVO)</small></div>
          <div class="eco-kpi"><span>OPNF em lote</span><b>${n0(tot.lotes)}</b><small>${n0(tot.itensLote)} itens · ${n0(Math.max(0, tot.itensLote - tot.lotes))} OPNF a menos</small></div>
          <div class="eco-kpi"><span>Erros / cancelados</span><b>${n0(tot.erros)} / ${n0(tot.cancel)}</b><small>${tot.ref ? n0(tot.ref) + ' refeições · ' : ''}${n0(tot.pagas)} fichas pagas</small></div>
        </div>
        <div class="eco-card"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;align-items:center"><b>${esc(med.r)} por ${({ dia: 'dia', semana: 'semana', mes: 'mês', ano: 'ano', caixa: 'caixa' })[S.por]}</b>
          <div class="eco-seg eco-noprint">${[['m', 'Metros'], ['rs', 'R$'], ['res', 'Resgates'], ['h', 'Horas']].map(([k, r]) => `<button data-med="${k}" class="${S.medida === k ? 'on' : ''}">${r}</button>`).join('')}</div></div>
          ${G.length ? barras(G.map(g => ({ r: rotulo(g.k, S.por), v: med.v(g), tip: rotulo(g.k, S.por) + ': ' + med.f(med.v(g)) + ' · ' + (g.s.app + g.s.pagas) + ' resgates' })), med.f) : '<p class="eco-nota">Sem dados no período.</p>'}
          <details class="eco-noprint"><summary class="eco-nota">Ver tabela</summary><table><tr><th>${S.por === 'caixa' ? 'Caixa' : 'Período'}</th><th>App</th><th>Pagas</th><th>Fora do app</th><th>OPNF</th><th>Papel (m)</th><th>R$</th><th>Horas</th></tr>
            ${G.map(g => `<tr><td>${esc(rotulo(g.k, S.por))}</td><td>${g.s.app}</td><td>${g.s.pagas}</td><td>${g.s.ext}</td><td>${g.s.lotes}</td><td>${n1(g.c.m)}</td><td>${rs(g.c.rs)}</td><td>${n1(g.c.horas)}</td></tr>`).join('')}</table></details></div>
        <div class="eco-card"><b>Ranking dos caixas que mais usam o app</b>
          <table><tr><th>#</th><th style="text-align:left">Caixa</th><th style="text-align:left">Resgates pelo app</th><th>Fora do app</th><th>% no app</th><th>Em OPNF</th><th>Erros</th><th>Papel (m)</th></tr>
          ${rank.map((r, i) => `<tr><td>${i + 1}º</td><td style="text-align:left">${esc(r.k)}</td><td style="text-align:left"><span class="eco-mini" style="width:${Math.round(110 * (r.s.app + r.s.pagas) / maxR)}px"></span>${r.s.app + r.s.pagas}</td><td>${r.s.ext}</td>
            <td>${r.c.pctApp == null ? '—' : Math.round(r.c.pctApp * 100) + '%'}</td><td>${r.c.correto == null ? '—' : Math.round(r.c.correto * 100) + '%'}</td><td>${r.s.erros}</td><td>${n1(r.c.m)}</td></tr>`).join('') || '<tr><td colspan="8">Sem dados.</td></tr>'}</table>
          <p class="eco-nota">% no app = resgates pelo app ÷ (app + feitos direto no EVO). Em OPNF = resgates do app que já entraram em OPNF (quanto mais perto de 100%, mais correto).</p></div>
        <div class="eco-card"><b>Horários de pico</b>${hp.v > 0 ? ` <span class="eco-nota">· mais movimento às ${hp.r}</span>` : ''}${barras(pico, v => n0(v), 160)}
          <b style="display:block;margin-top:8px">Dias da semana</b>${barras(sem, v => n0(v), 150)}</div>
        <div class="eco-card"><b>De onde vem a economia</b>
          <table><tr><th>Item</th><th>cm</th><th>metros</th></tr>
          <tr><td>Comprovante do ClubPetro que não é mais impresso</td><td>${n0(c.club)}</td><td>${n1(c.club / 100)}</td></tr>
          <tr><td>Via do caixa do EVO (só no PDF)</td><td>${n0(c.via)}</td><td>${n1(c.via / 100)}</td></tr>
          <tr><td>OPNF em lote (uma OPNF com vários códigos)</td><td>${n0(c.opnf)}</td><td>${n1(c.opnf / 100)}</td></tr>
          <tr><td>Gasto: fita do fechamento do app</td><td>−${n0(c.gasto)}</td><td>−${n1(c.gasto / 100)}</td></tr>
          <tr><th>Total</th><th>${n0(c.cm)}</th><th>${n1(c.m)}</th></tr></table>
          <details class="eco-noprint" ${op.salvarParams ? '' : ''}><summary class="eco-nota">Medidas usadas no cálculo${op.salvarParams ? ' (ajustar)' : ''}</summary>
            <div class="eco-med">${Object.keys(ROT).map(k => `<label>${ROT[k]}<input data-p="${k}" inputmode="decimal" value="${esc(String(P[k]).replace('.', ','))}" ${op.salvarParams ? '' : 'disabled'}></label>`).join('')}</div>
            ${op.salvarParams ? '<button data-a="salvarp" style="margin-top:8px">Salvar medidas</button>' : '<p class="eco-nota">Só o auditor/administrador do Banho muda as medidas.</p>'}</details></div>`}`);
      ligar();
    }
    function ligar() {
      el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { periodo(b.dataset.per); carregar(); });
      el.querySelectorAll('[data-med]').forEach(b => b.onclick = () => { S.medida = b.dataset.med; pintar(); });
      el.querySelectorAll('[data-f]').forEach(i => i.onchange = () => { const k = i.dataset.f; S[k] = i.value; if (k === 'de' || k === 'ate') { S.per = ''; carregar(); } else pintar(); });
      const a = k => el.querySelector(`[data-a="${k}"]`);
      if (a('atualizar')) a('atualizar').onclick = carregar;
      if (a('csv')) a('csv').onclick = () => { if (!S.dados) return; const P = S.dados.params;
        const lin = [['Data', 'Caixa', 'Resgates app', 'Refeições', 'Fichas pagas', 'Fora do app (EVO)', 'Cancelados', 'Erros', 'OPNF', 'Itens em OPNF', 'Turnos', 'Papel (m)', 'Valor (R$)', 'Horas poupadas']]
          .concat(S.dados.linhas.map(x => { const c = calcular(x, P); return [br(x.d), x.cx, x.app, x.ref, x.pagas, x.ext, x.cancel, x.erros, x.lotes, x.itensLote, x.turnos, c.m.toFixed(2).replace('.', ','), c.rs.toFixed(2).replace('.', ','), c.horas.toFixed(2).replace('.', ',')]; }));
        const blob = new Blob(['\ufeff' + lin.map(l => l.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = 'economia-banho-' + S.de + '-a-' + S.ate + '.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 3000); };
      if (a('pdf')) a('pdf').onclick = () => {
        const w = window.open('', '_blank'); if (!w) { alert('Libere as janelas (pop-up) para gerar o PDF.'); return; }
        w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Economia app banho ${br(S.de)} a ${br(S.ate)}</title><style>${CSS}@page{size:A4;margin:12mm}body{margin:0}.eco details{display:block}.eco details>summary{display:none}</style></head><body><div class="eco">${el.innerHTML}</div><p style="font:11px Arial;color:#666">Desenvolvido por José Magno · Postos Pichilau</p><scr` + `ipt>document.querySelectorAll('details').forEach(d=>d.open=true);setTimeout(()=>print(),500)</scr` + `ipt></body></html>`);
        w.document.close(); };
      if (a('salvarp')) a('salvarp').onclick = async () => { const p = {}; el.querySelectorAll('[data-p]').forEach(i => p[i.dataset.p] = i.value);
        try { const r = await op.salvarParams(p); if (r && r.ok !== false) { S.dados = r; pintar(); } else alert((r && r.erro) || 'Não salvou.'); } catch (e) { alert(e.message || 'Não salvou.'); } };
    }
    carregar();
    return { recarregar: carregar };
  }
  window.EconomiaBanho = { montar, calcular, versao: '1.0.0' };
})();
