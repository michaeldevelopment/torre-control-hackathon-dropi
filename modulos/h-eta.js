/* Módulo H — Predicción de llegada y aviso al cliente. Contrato: docs/CONTRATO_MODULOS.md
 * ETA = lo que le falta en su estado actual (p50 − horas que lleva, mínimo 0) + p50 de en_ruta si está en pre-despacho.
 * "A más tardar" usa p90 con la misma suma. Los tiempos normales salen del motor (engine.baselinePara).
 */
(function () {
  'use strict';

  var H = 3600000;
  var TZ_CO = -5 * H;            // Colombia no tiene horario de verano
  var MIN_PRECISION = 5;         // casos entregados mínimos para mostrar la precisión
  var ESTADOS = ['pre_despacho', 'en_ruta'];

  // ------------------------------------------------------------ cálculo (puro)
  function diaCO(ms) { return Math.floor((ms + TZ_CO) / 86400000); }
  function r1(x) { return x == null ? null : Math.round(x * 10) / 10; }

  // Tiempos de un tramo: p50 puede faltar (valor por defecto); entonces el probable usa p90.
  function tiempos(b) {
    if (!b || !b.p90_horas) return null;
    return { p50: b.p50_horas != null ? b.p50_horas : b.p90_horas, p90: b.p90_horas, sinP50: b.p50_horas == null,
      level: b.level, muestras: b.muestras || 0 };
  }

  // ETA de un pedido activo en pre_despacho o en_ruta. Devuelve null si no aplica o faltan tiempos.
  function calculaEta(o, baselines, cfg, engine, ahoraMs) {
    if (!o || o.historico || !o.current || o.current.is_final) return null;
    var estado = o.current.base_state;
    if (ESTADOS.indexOf(estado) < 0) return null;
    var lleva = engine.horas(o.current.entered_at, new Date(ahoraMs).toISOString());
    if (lleva == null) lleva = o.current.hours_in_state || 0;
    var actual = tiempos(engine.baselinePara(baselines, o, estado, cfg));
    if (!actual) return null;
    var tramos = [{ estado: estado, t: actual }];
    var faltaP50 = Math.max(0, actual.p50 - lleva);
    var faltaP90 = Math.max(0, actual.p90 - lleva);
    if (estado === 'pre_despacho') {
      var ruta = tiempos(engine.baselinePara(baselines, o, 'en_ruta', cfg));
      if (!ruta) return null;
      tramos.push({ estado: 'en_ruta', t: ruta });
      faltaP50 += ruta.p50;
      faltaP90 += ruta.p90;
    }
    var p50 = ahoraMs + faltaP50 * H;
    var p90 = ahoraMs + faltaP90 * H;
    // Para atrasado se compara contra la fecha límite sin el piso de 0: horas en el estado vs. p90 acumulado.
    var limite = Date.parse(o.current.entered_at) + (actual.p90 + (tramos[1] ? tramos[1].t.p90 : 0)) * H;
    if (isNaN(limite)) limite = p90;
    var atraso = (ahoraMs - limite) / H;
    var dias = diaCO(p50) - diaCO(ahoraMs);
    var grupo = atraso > 0 ? 'atrasado' : dias <= 0 ? 'hoy' : dias === 1 ? 'manana' : 'despues';
    return {
      order_id: o.order_id, estado: estado, lleva: r1(lleva),
      eta_p50: new Date(p50).toISOString(), eta_p90: new Date(atraso > 0 ? limite : p90).toISOString(),
      horas_de_atraso: atraso > 0 ? r1(atraso) : 0, grupo: grupo, tramos: tramos
    };
  }

  function calculaTodas(lista, baselines, cfg, engine, ahora) {
    var ms = Date.parse(ahora);
    if (isNaN(ms)) ms = Date.now();
    var out = [];
    (lista || []).forEach(function (o) {
      var e = calculaEta(o, baselines, cfg, engine, ms);
      if (e) { e.pedido = o; out.push(e); }
    });
    return out;
  }

  // Precisión: para cada pedido entregado, la ETA que habría dado el modelo al salir de pre-despacho
  // (p50/p90 de en_ruta), calculada sin ese pedido en los tiempos normales (deja uno fuera).
  function calculaPrecision(pedidos, cfg, engine) {
    var completos = (pedidos || []).filter(function (o) { return !o.timeline_partial && o.timeline && o.timeline.length; });
    var casos = [];
    completos.forEach(function (o) {
      if (!o.current || o.current.base_state !== 'entregado') return;
      var tr = engine.tramos(o.timeline);
      var pre = null, ent = null;
      tr.forEach(function (t) {
        if (t.base_state === 'pre_despacho' && t.fin && !pre) pre = t;
        if (t.base_state === 'entregado' && !ent) ent = t;
      });
      if (!pre || !ent) return;
      var salida = Date.parse(pre.fin), llegada = Date.parse(ent.inicio);
      if (isNaN(salida) || isNaN(llegada) || llegada < salida) return;
      var otros = completos.filter(function (x) { return x !== o; });
      var b = tiempos(engine.baselinePara(engine.calculaBaselines(otros, cfg), o, 'en_ruta', cfg));
      if (!b) return;
      var real = (llegada - salida) / H;
      casos.push({ order_id: o.order_id, real: real, error: Math.abs(real - b.p50), dentro: real <= b.p90 });
    });
    if (casos.length < MIN_PRECISION) return { casos: casos.length, pocos: true };
    var err = casos.reduce(function (s, c) { return s + c.error; }, 0) / casos.length;
    var dentro = casos.filter(function (c) { return c.dentro; }).length;
    return { casos: casos.length, pocos: false, error_medio_horas: r1(err), pct_a_tiempo: Math.round(dentro / casos.length * 100) };
  }

  // ------------------------------------------------------------ mensaje al cliente
  function conRecaudo(pm) {
    var t = String(pm || '').toUpperCase();
    if (!t || /SIN\s*RECAUDO|PAGAD|ANTICIPAD/.test(t)) return false;
    return /RECAUDO|CONTRA\s*ENTREGA|CONTRAENTREGA|COD/.test(t);
  }
  function mensaje(o, util) {
    var prod = o.product_summary ? 'de ' + String(o.product_summary).replace(/\s+x1\b/g, '') + ' ' : '';
    var carrier = o.carrier ? ' con ' + o.carrier : '';
    var pago = conRecaudo(o.payment_method) && o.total != null
      ? 'Ten listos ' + util.plata(o.total) + ' en efectivo y a alguien que reciba en la dirección de entrega.'
      : 'Asegúrate de que haya alguien que reciba en la dirección de entrega.';
    return 'Hola, tu pedido ' + prod + 'llega mañana' + carrier + '. ' + pago + ' Si necesitas cambiar algo, respóndenos hoy y lo coordinamos.';
  }

  // ------------------------------------------------------------ interfaz
  var GRUPOS = [
    ['atrasado', 'Atrasados', 'Ya pasaron la fecha "a más tardar". Revisa con la transportadora.'],
    ['hoy', 'Llegan hoy', ''],
    ['manana', 'Llegan mañana', 'Avisa hoy al cliente para que tenga el pago listo y alguien que reciba.'],
    ['despues', 'En 2 o más días', '']
  ];
  var CSS = '[data-modulo="H"] h3{font-family:var(--display);font-size:var(--fs-h3);font-weight:600;margin:0;color:var(--ink)}' +
    '[data-modulo="H"] h3 .n{font-family:var(--mono);font-size:var(--fs-micro);font-weight:500;color:var(--muted);margin-left:6px}' +
    '[data-modulo="H"] h3.atrasado{color:var(--crit)}' +
    '[data-modulo="H"] .h-g{border:1px solid var(--line);border-left:3px solid var(--line);border-radius:3px;margin-top:20px;overflow:hidden;background:var(--surface)}' +
    '[data-modulo="H"] .h-g.atrasado{border-left-color:var(--crit)}' +
    '[data-modulo="H"] .h-g.hoy{border-left-color:var(--ok)}' +
    '[data-modulo="H"] .h-g.manana{border-left-color:var(--warn)}' +
    '[data-modulo="H"] .h-cab{background:var(--surface-2);border-bottom:1px solid var(--line);padding:11px 14px}' +
    '[data-modulo="H"] .h-cab .hint{margin:4px 0 0}' +
    '[data-modulo="H"] .h-g thead th{padding-top:12px}' +
    '[data-modulo="H"] .h-g tbody tr:last-child td{border-bottom:0}' +
    // En móvil cada fila ya es una tarjeta: hay que despegarla del marco del grupo.
    '@media (max-width:720px){[data-modulo="H"] .h-g .tablewrap{padding:10px 10px 0}}' +
    '[data-modulo="H"] .h-prec{display:flex;flex-wrap:wrap;gap:8px 22px;margin:10px 0 0;padding-bottom:18px;border-bottom:1px solid var(--line);font-size:var(--fs-small);color:var(--muted)}' +
    '[data-modulo="H"] .h-prec b{font-family:var(--display);font-size:var(--fs-h2);color:var(--ink);margin-right:4px}' +
    '[data-modulo="H"] .h-av{color:var(--ok);font-family:var(--mono);font-size:var(--fs-micro);display:block;margin-top:6px}' +
    '[data-modulo="H"] .msgbox{margin-top:8px}' +
    '[data-modulo="H"] .h-acc{display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
    '[data-modulo="H"] .h-dia{display:block;font-family:var(--display);font-size:var(--fs-h2);font-weight:600;line-height:1.2}';

  function fechaCorta(iso, util) { return util.fecha(iso); }
  function dia(iso) { var d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' }); }
  function hora(iso) { var d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }); }
  // "llega el 15 de dic, entre las 03:17 p. m. y las 09:41 a. m. del 16 de dic"
  function franja(p50, p90) {
    var d1 = dia(p50), d2 = dia(p90);
    return 'llega el ' + d1 + ', entre las ' + hora(p50) + ' y las ' + hora(p90) + (d1 === d2 ? '' : ' del ' + d2);
  }

  function fila(e, ctx, avisos) {
    var u = ctx.util, o = e.pedido, oid = String(o.order_id);
    var av = avisos[oid];
    var acciones = '<span class="h-acc"><button class="toggle" type="button" data-h-abrir="' + u.esc(oid) + '">Ver pedido #' + u.esc(oid) + '</button>';
    if (e.grupo === 'manana') {
      acciones += av ? '' : ' <button class="toggle" type="button" data-h-avisar="' + u.esc(oid) + '" data-h-eta="' + u.esc(e.eta_p50) + '">Marcar como avisado</button>';
    }
    acciones += '</span>';
    var extra = '';
    if (e.grupo === 'manana') {
      extra = (av ? '<span class="h-av">Avisado ' + u.esc(fechaCorta(av.avisado_at, u)) + '</span>' : '') +
        '<div class="msgbox"><span class="label">Aviso para el comprador</span><p>' + u.esc(mensaje(o, u)) + '</p><button class="copy" type="button">Copiar mensaje</button></div>';
    }
    var cuando = e.grupo === 'atrasado'
      ? '<span class="pill s2">' + u.esc(u.fmtH(e.horas_de_atraso)) + ' de atraso</span><span class="sub2">a más tardar ' + u.esc(fechaCorta(e.eta_p90, u)) + '</span>'
      : '<span class="h-dia">' + u.esc(dia(e.eta_p50)) + '</span><span class="sub2">' + u.esc(franja(e.eta_p50, e.eta_p90)) + '</span>';
    return '<tr>' +
      '<td data-label="Llegada">' + cuando + '</td>' +
      '<td data-label="Valor" class="num"><span class="valor">' + u.esc(u.plata(o.total)) + '</span></td>' +
      '<td data-label="Destino">' + u.esc(o.dest_city || '—') + '<span class="sub2">' + u.esc(o.carrier || '—') + '</span></td>' +
      '<td data-label="Estado">' + u.pillBase(e.estado) + '<span class="guia">' + u.esc(o.current.raw_status) + ' · lleva ' + u.esc(u.fmtH(e.lleva)) + '</span></td>' +
      '<td data-label="Acción">' + acciones + extra + '</td></tr>';
  }

  function dibuja(seccion, ctx, st) {
    var u = ctx.util;
    var bl = ctx.engine.calculaBaselines(ctx.pedidos, ctx.cfg);
    var etas = calculaTodas(ctx.activos, bl, ctx.cfg, ctx.engine, ctx.ahora);
    var prec = calculaPrecision(ctx.pedidos, ctx.cfg, ctx.engine);
    var html = '<b>Predicción de llegada</b><style>' + CSS + '</style>';
    html += '<div class="h-prec">' + (prec.pocos
      ? '<span>Precisión del modelo: pocos datos (' + u.esc(prec.casos) + ' casos entregados con historial completo; se necesitan ' + MIN_PRECISION + ').</span>'
      : '<span><b>' + u.esc(u.fmtH(prec.error_medio_horas)) + '</b>error medio frente a la entrega real</span>' +
        '<span><b>' + u.esc(prec.pct_a_tiempo) + ' %</b>llegó antes de la fecha "a más tardar"</span>' +
        '<span>sobre ' + u.esc(prec.casos) + ' pedidos entregados, calculando cada uno sin él mismo en los tiempos normales</span>') + '</div>';
    if (!etas.length) {
      html += '<p class="vacio">Ningún pedido en pre-despacho o en ruta con tiempos normales para estimar.</p>';
    }
    GRUPOS.forEach(function (g) {
      var del = etas.filter(function (e) { return e.grupo === g[0]; })
        .sort(function (a, b) { return g[0] === 'atrasado' ? b.horas_de_atraso - a.horas_de_atraso : Date.parse(a.eta_p50) - Date.parse(b.eta_p50); });
      if (!etas.length) return;
      html += '<section class="h-g ' + g[0] + '"><div class="h-cab"><h3 class="' + g[0] + '">' + u.esc(g[1]) + '<span class="n">' + del.length + '</span></h3>' +
        (g[2] && del.length ? '<p class="hint">' + u.esc(g[2]) + '</p>' : '') + '</div>' +
        '<div class="tablewrap"><table><thead><tr><th>Llegada</th><th>Valor</th><th>Destino</th><th>Estado</th><th>Acción</th></tr></thead><tbody>' +
        (del.length ? del.map(function (e) { return fila(e, ctx, st.avisos); }).join('') : '<tr><td colspan="5" class="vacio">Ninguno.</td></tr>') +
        '</tbody></table></div></section>';
    });
    if (st.error) html += '<p class="nota" style="color:var(--crit)">' + u.esc(st.error) + '</p>';
    if (!(ctx.db && ctx.puedeEditar)) html += '<p class="nota">Sin base de datos o sin permiso: "Marcar como avisado" queda solo en esta vista y no se guarda.</p>';
    seccion.innerHTML = html;
  }

  var st = { avisos: {}, ctx: null, seccion: null, sub: false, error: null };

  async function marcaAvisado(oid, eta) {
    var ctx = st.ctx;
    var doc = { avisado_at: new Date().toISOString(), eta_probable: eta || null };
    st.error = null;
    if (ctx.db && ctx.puedeEditar) {
      try { await ctx.db.doc('mod_eta/' + ctx.engine.safeId(oid)).set(Object.assign({ order_id: oid }, doc)); }
      catch (err) { st.error = 'No se pudo guardar el aviso: ' + ((err && err.message) || err); }
    }
    if (!st.error) st.avisos[oid] = doc;
    dibuja(st.seccion, st.ctx, st);
  }

  window.TorreModulos.registrar({
    id: 'H',
    modulo: 'eta',
    version: '1.1.0',
    motivos: {
      ETA_LLEGA_MANANA: 'Llega mañana: avisar al cliente',
      ETA_ATRASADO: 'Atrasado: pasó la fecha "a más tardar"'
    },
    marcas: function (entrada) {
      var out = [];
      calculaTodas(entrada.lista, entrada.baselines, entrada.cfg, entrada.engine, entrada.ahora).forEach(function (e) {
        if (e.grupo === 'manana') {
          out.push({ order_id: e.order_id, flag: 'aviso', reason_code: 'ETA_LLEGA_MANANA', severity: 1,
            detail: { eta_p50: e.eta_p50, eta_p90: e.eta_p90 } });
        } else if (e.grupo === 'atrasado') {
          out.push({ order_id: e.order_id, flag: 'estancado', reason_code: 'ETA_ATRASADO', severity: 2,
            detail: { eta_p90: e.eta_p90, horas_de_atraso: e.horas_de_atraso } });
        }
      });
      return out;
    },
    montar: function (seccion, ctx) {
      st.seccion = seccion; st.ctx = ctx;
      seccion.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-h-abrir]');
        if (a) { st.ctx.abrirPedido(a.getAttribute('data-h-abrir')); return; }
        var b = ev.target.closest('[data-h-avisar]');
        if (b) { b.disabled = true; marcaAvisado(b.getAttribute('data-h-avisar'), b.getAttribute('data-h-eta')); }
      });
      if (ctx.db && !st.sub) {
        st.sub = true;
        try {
          ctx.db.collection('mod_eta').onSnapshot(function (snap) {
            var m = {};
            snap.docs.forEach(function (d) { var v = d.data(); m[String(v.order_id || d.id)] = v; });
            st.avisos = m;
            if (st.seccion && st.ctx) dibuja(st.seccion, st.ctx, st);
          }, function () {});
        } catch (err) { st.sub = false; }
      }
    },
    actualizar: function (seccion, ctx) {
      st.seccion = seccion; st.ctx = ctx;
      dibuja(seccion, ctx, st);
    },
    // Expuesto para pruebas y para la tarea programada; no forma parte del contrato.
    _calculaEta: calculaTodas,
    _calculaPrecision: calculaPrecision
  });
})();
