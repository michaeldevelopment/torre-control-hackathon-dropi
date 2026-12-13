/* Módulo F — Rescate en oficina. Contrato: docs/CONTRATO_MODULOS.md
 * Plan de 3 recordatorios por pedido en oficina (llegada, mitad, último aviso), mensajes para copiar,
 * registro de envío (mod_oficina/<pedido> o memoria) y tasa de rescate desde la línea de tiempo.
 */
(function () {
  'use strict';

  var HORA = 3600000;
  var MOMENTOS = [
    { k: 'llegada', t: 'Llegada', tono: 'informativo' },
    { k: 'mitad', t: 'Mitad', tono: 'recordatorio' },
    { k: 'ultimo', t: 'Último aviso', tono: 'urgente' }
  ];
  var ESTADOS = { hecho: 'enviado', futuro: 'pendiente', toca: 'toca ahora', atrasado: 'atrasado' };
  var MIN_CASOS = 5;

  // ------------------------------------------------------------ cálculo puro (lo usan marcas() y la vista)
  function enOficina(o) {
    return o && !o.historico && o.current && o.current.base_state === 'en_oficina' && !isNaN(Date.parse(o.current.entered_at));
  }

  // Momentos del plan desde current.entered_at y la custodia. Cada momento es "atrasado" cuando ya
  // llegó el siguiente (el último, cuando vence la custodia) sin registro de envío.
  function plan(o, cfg, ahora, enviados) {
    var t0 = Date.parse(o.current.entered_at);
    var cust = (Number(cfg.custodia_oficina_dias) || 5) * 24 * HORA;
    var vence = t0 + cust;
    var ultimo = Math.max(t0, vence - 24 * HORA);
    var at = { llegada: t0, mitad: Math.min(t0 + cust / 2, ultimo), ultimo: ultimo };
    var fin = { llegada: at.mitad, mitad: at.ultimo, ultimo: vence };
    var now = Date.parse(ahora);
    var reg = enviados || {};
    var momentos = MOMENTOS.map(function (m) {
      var hecho = reg[m.k + '_at'];
      var estado = hecho ? 'hecho' : now < at[m.k] ? 'futuro' : now < fin[m.k] ? 'toca' : 'atrasado';
      return { k: m.k, t: m.t, tono: m.tono, at: new Date(at[m.k]).toISOString(), estado: estado, enviado_at: hecho || null };
    });
    return { vence: new Date(vence).toISOString(), horas_restantes: (vence - now) / HORA, momentos: momentos };
  }

  function marcas(entrada) {
    var out = [];
    (entrada.lista || []).filter(enOficina).forEach(function (o) {
      var p = plan(o, entrada.cfg || {}, entrada.ahora);
      var atrasados = p.momentos.filter(function (m) { return m.estado === 'atrasado'; }).map(function (m) { return m.k; });
      if (atrasados.length) {
        out.push({ order_id: o.order_id, flag: 'en_riesgo', reason_code: 'OFICINA_RECORDATORIO_PENDIENTE', severity: 2, detail: { momentos: atrasados } });
      }
      if (p.horas_restantes < 24) {
        out.push({ order_id: o.order_id, flag: 'en_riesgo', reason_code: 'OFICINA_ULTIMO_DIA', severity: 3,
          detail: { horas_restantes: Math.round(Math.max(0, p.horas_restantes) * 10) / 10, vencida: p.horas_restantes <= 0 } });
      }
    });
    return out;
  }

  // Pedidos que pasaron por oficina y ya terminaron: entregado = rescatado, devolución = venta perdida.
  function resultados(pedidos) {
    var r = { entregados: 0, devoluciones: 0 };
    (pedidos || []).forEach(function (o) {
      if (!o.current || !(o.timeline || []).some(function (e) { return e.base_state === 'en_oficina'; })) return;
      if (o.current.base_state === 'entregado') r.entregados++;
      else if (o.current.base_state === 'devolucion') r.devoluciones++;
    });
    r.casos = r.entregados + r.devoluciones;
    return r;
  }

  // ------------------------------------------------------------ mensajes
  function esRecaudo(pm) { return /recaudo|contra\s*entrega|contraentrega|\bcod\b/i.test(String(pm || '')); }
  function diaLimite(vence) {
    // Último día completo para recoger (la custodia vence al empezar el día siguiente).
    var d = new Date(Date.parse(vence) - 1);
    try { return d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' }); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }
  function mensaje(k, o, p, ctx) {
    var carrier = o.carrier || 'la transportadora';
    var lugar = o.office_address
      ? 'la oficina de ' + carrier + ' en ' + ctx.util.enmascara('dir', o.office_address) + (o.dest_city ? ', ' + o.dest_city : '')
      : 'la oficina de ' + carrier + (o.dest_city ? ' en ' + o.dest_city : '');
    var guia = o.tracking_code ? ' Guía ' + carrier + ' ' + o.tracking_code + '.' : '';
    var pago = esRecaudo(o.payment_method) && o.total ? ' Ten listo el pago de ' + ctx.util.plata(o.total) + ' (pago contraentrega).' : '';
    var llevar = ' Lleva tu cédula y el número de guía.';
    var limite = diaLimite(p.vence);
    if (k === 'llegada') {
      return 'Hola, soy de la tienda. Tu pedido ya llegó a ' + lugar + ' y está listo para que lo recojas.' + guia + pago + llevar +
        ' Puedes recogerlo hasta el ' + limite + '.';
    }
    if (k === 'mitad') {
      return 'Hola, te recuerdo que tu pedido te está esperando en ' + lugar + '.' + guia + pago + llevar +
        ' Tienes hasta el ' + limite + ' para recogerlo; después la transportadora lo devuelve.';
    }
    return 'Hola, último aviso: si tu pedido no se recoge hoy (' + limite + ') en ' + lugar + ', la transportadora lo devuelve y se pierde el envío.' +
      guia + pago + llevar + ' Si no puedes ir, respóndeme y buscamos una solución.';
  }

  // ------------------------------------------------------------ vista
  var CSS = '<style>' +
    '[data-modulo="F"] .f-res{font-family:var(--display);font-size:17px;margin:2px 0 4px;color:var(--ink)}' +
    '[data-modulo="F"] .f-res b{font-weight:600}' +
    '[data-modulo="F"] .f-res .alerta{color:var(--crit)}' +
    '[data-modulo="F"] .f-ped{border:1px solid var(--line);border-radius:3px;padding:12px 14px;margin-top:14px;background:var(--surface)}' +
    '[data-modulo="F"] .f-ped.urg{border-left:3px solid var(--crit)}' +
    '[data-modulo="F"] .f-cab{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline}' +
    '[data-modulo="F"] .f-tl{display:flex;margin:14px 0 4px;padding:0;list-style:none}' +
    '[data-modulo="F"] .f-tl li{flex:1;position:relative;padding-top:18px;font-size:12.5px;min-width:0}' +
    '[data-modulo="F"] .f-tl li::before{content:"";position:absolute;top:5px;left:0;right:0;height:2px;background:var(--line)}' +
    '[data-modulo="F"] .f-tl li:first-child::before{left:6px}' +
    '[data-modulo="F"] .f-tl li:last-child::before{right:calc(100% - 6px)}' +
    '[data-modulo="F"] .f-tl li::after{content:"";position:absolute;top:0;left:0;width:12px;height:12px;border-radius:50%;border:2px solid var(--muted);background:var(--surface);box-sizing:border-box}' +
    '[data-modulo="F"] .f-tl li.hecho::after{background:var(--ok);border-color:var(--ok)}' +
    '[data-modulo="F"] .f-tl li.toca::after{border-color:var(--warn);background:var(--warn-soft)}' +
    '[data-modulo="F"] .f-tl li.atrasado::after{border-color:var(--crit);background:var(--crit)}' +
    '[data-modulo="F"] .f-tl li.urg::after{box-shadow:0 0 0 3px var(--crit-soft)}' +
    '[data-modulo="F"] .f-tl .n{display:block;font-weight:600;color:var(--ink)}' +
    '[data-modulo="F"] .f-tl .e{display:block;font-family:var(--mono);font-size:11px;color:var(--muted)}' +
    '[data-modulo="F"] .f-tl li.toca .e{color:var(--warn)}' +
    '[data-modulo="F"] .f-tl li.atrasado .e,[data-modulo="F"] .f-tl li.urg .e{color:var(--crit)}' +
    '[data-modulo="F"] .f-tl li.hecho .e{color:var(--ok)}' +
    '[data-modulo="F"] .f-msgs{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-top:10px}' +
    '[data-modulo="F"] .msgbox.urg{border-color:var(--crit)}' +
    '[data-modulo="F"] .msgbox.urg .label{color:var(--crit)}' +
    '[data-modulo="F"] .msgbox .mini{margin-top:10px}' +
    '[data-modulo="F"] .f-out{margin-top:20px;border-top:1px solid var(--line);padding-top:12px}' +
    '</style>';

  function htmlPedido(o, p, ctx) {
    var u = ctx.util, esc = u.esc;
    var r = p.horas_restantes;
    var urg = r < 24;
    var restante = r <= 0 ? 'custodia vencida' : 'quedan ' + (r / 24).toFixed(1).replace('.', ',') + ' días';
    var sev = r < 24 ? 3 : r / 24 <= (ctx.cfg.oficina_alerta_dias_restantes || 2) ? 2 : 1;
    var editable = !ctx.db || ctx.puedeEditar;
    var tl = p.momentos.map(function (m) {
      var cls = m.estado + (m.k === 'ultimo' && urg && m.estado !== 'hecho' ? ' urg' : '');
      var det = m.estado === 'hecho' ? 'enviado ' + u.fecha(m.enviado_at) : ESTADOS[m.estado] + ' · ' + u.fecha(m.at);
      return '<li class="' + esc(cls) + '"><span class="n">' + esc(m.t) + '</span><span class="e">' + esc(det) + '</span></li>';
    }).join('');
    var msgs = p.momentos.map(function (m) {
      var urgM = m.k === 'ultimo' && urg && m.estado !== 'hecho';
      var boton = m.estado === 'hecho'
        ? '<span class="sub2">Enviado ' + esc(u.fecha(m.enviado_at)) + '</span>'
        : editable ? '<button class="mini" type="button" data-f-enviar="' + esc(m.k) + '" data-oid="' + esc(o.order_id) + '">Marcar como enviado</button>'
          : '<span class="sub2">Sin permiso para registrar</span>';
      return '<div class="msgbox' + (urgM ? ' urg' : '') + '"><span class="label">' + esc(m.t + ' · ' + m.tono + (urgM ? ' · último día' : '')) + '</span>' +
        '<p>' + esc(mensaje(m.k, o, p, ctx)) + '</p>' +
        '<button class="copy" type="button">Copiar mensaje</button> ' + boton + '</div>';
    }).join('');
    return '<div class="f-ped' + (urg ? ' urg' : '') + '" data-oid="' + esc(o.order_id) + '">' +
      '<div class="f-cab"><span class="pill s' + sev + '">' + esc(restante) + '</span>' +
      '<span class="valor">' + esc(u.plata(o.total)) + '</span>' +
      '<span class="sub2">' + esc((o.carrier || '—') + (o.tracking_code ? ' · ' + o.tracking_code : '') + ' · #' + o.order_id + ' · ' + (o.dest_city || '—')) + '</span>' +
      '<button class="mini" type="button" data-f-abrir="' + esc(o.order_id) + '">Ver pedido</button></div>' +
      '<span class="estado">' + esc(o.current.raw_status) + '</span>' +
      '<span class="sub2">Llegó a oficina ' + esc(u.fecha(o.current.entered_at)) + ' · custodia hasta ' + esc(u.fecha(p.vence)) + ' (' + esc(ctx.cfg.custodia_oficina_dias) + ' días, supuesto)</span>' +
      '<ol class="f-tl">' + tl + '</ol>' +
      '<div class="f-msgs">' + msgs + '</div></div>';
  }

  function htmlResultados(r, esc) {
    var det = r.entregados + ' entregado' + (r.entregados === 1 ? '' : 's') + ' y ' + r.devoluciones + ' devuelto' + (r.devoluciones === 1 ? '' : 's');
    var cifra;
    if (!r.casos) cifra = 'Todavía no hay pedidos que hayan pasado por oficina y terminado.';
    else if (r.casos < MIN_CASOS) cifra = 'Pocos datos: ' + r.casos + ' caso' + (r.casos === 1 ? '' : 's') + ' (' + det + '). La tasa de rescate se muestra desde ' + MIN_CASOS + ' casos.';
    else cifra = 'Tasa de rescate: ' + Math.round(100 * r.entregados / r.casos) + ' % (' + det + ', ' + r.casos + ' casos).';
    return '<div class="f-out"><span class="label">Resultados en oficina</span><p>' + esc(cifra) + '</p>' +
      '<span class="sub2">Cuenta los pedidos cuya línea de tiempo pasó por oficina y hoy están entregados o en devolución.</span></div>';
  }

  function dibuja(seccion, ctx, est) {
    var esc = ctx.util.esc;
    var lista = ctx.activos.filter(enOficina).map(function (o) {
      return { o: o, p: plan(o, ctx.cfg, ctx.ahora, est.enviados[String(o.order_id)]) };
    }).sort(function (a, b) { return a.p.horas_restantes - b.p.horas_restantes; });
    var enJuego = lista.reduce(function (s, x) { return s + (x.o.total || 0); }, 0);
    var atrasados = lista.reduce(function (s, x) { return s + x.p.momentos.filter(function (m) { return m.estado === 'atrasado'; }).length; }, 0);
    var nota = ctx.db ? (ctx.puedeEditar ? 'Los envíos se guardan en la base de datos.' : 'Solo lectura: no puedes registrar envíos.')
      : 'Sin base de datos: los envíos que marques se guardan solo en esta sesión.';
    seccion.innerHTML = '<b>Rescate en oficina</b>' + CSS +
      '<p class="f-res"><b>' + lista.length + '</b> pedido' + (lista.length === 1 ? '' : 's') + ' en oficina · <b>' + esc(ctx.util.plata(enJuego)) + '</b> en juego · ' +
      '<b class="' + (atrasados ? 'alerta' : '') + '">' + atrasados + '</b> recordatorio' + (atrasados === 1 ? '' : 's') + ' atrasado' + (atrasados === 1 ? '' : 's') + '</p>' +
      '<span class="sub2">Tres avisos por pedido: al llegar, a la mitad de la custodia y 24 h antes de que venza. Tú los envías por tu canal; aquí registras que salieron. ' + esc(nota) + '</span>' +
      (lista.length ? lista.map(function (x) { return htmlPedido(x.o, x.p, ctx); }).join('') : '<p class="vacio">Ningún pedido esperando en oficina.</p>') +
      htmlResultados(resultados(ctx.pedidos), esc);
  }

  // ------------------------------------------------------------ estado del módulo
  var est = { enviados: {}, ctx: null, seccion: null, suscrito: false };

  function suscribe(ctx) {
    if (est.suscrito || !ctx.db) return;
    est.suscrito = true;
    ctx.db.collection('mod_oficina').onSnapshot(function (snap) {
      var m = {};
      snap.docs.forEach(function (d) { var x = d.data() || {}; m[String(x.order_id || d.id)] = x; });
      est.enviados = m;
      if (est.seccion && est.ctx) dibuja(est.seccion, est.ctx, est);
    }, function () { est.suscrito = false; });
  }

  function registra(oid, k, boton) {
    var ctx = est.ctx;
    if (!ctx) return;
    var previo = est.enviados[oid] || {};
    var doc = { order_id: oid, llegada_at: previo.llegada_at || null, mitad_at: previo.mitad_at || null, ultimo_at: previo.ultimo_at || null };
    doc[k + '_at'] = new Date().toISOString();
    if (ctx.db) {
      if (!ctx.puedeEditar) return;
      boton.disabled = true; boton.textContent = 'Guardando…';
      Promise.resolve(ctx.db.doc('mod_oficina/' + ctx.engine.safeId(oid)).set(doc)).then(function () {
        est.enviados[oid] = doc; dibuja(est.seccion, est.ctx, est);
      }, function () { boton.disabled = false; boton.textContent = 'No se pudo guardar · reintentar'; });
    } else {
      est.enviados[oid] = doc;
      dibuja(est.seccion, est.ctx, est);
    }
  }

  window.TorreModulos.registrar({
    id: 'F',
    modulo: 'oficina',
    version: '1.0.0',
    motivos: {
      OFICINA_RECORDATORIO_PENDIENTE: 'Recordatorio de oficina atrasado',
      OFICINA_ULTIMO_DIA: 'Último día de custodia'
    },
    marcas: marcas,
    montar: function (seccion, ctx) {
      est.seccion = seccion;
      seccion.addEventListener('click', function (e) {
        var env = e.target.closest('[data-f-enviar]');
        if (env) { e.stopPropagation(); registra(env.getAttribute('data-oid'), env.getAttribute('data-f-enviar'), env); return; }
        var ab = e.target.closest('[data-f-abrir]');
        if (ab && est.ctx) { e.stopPropagation(); est.ctx.abrirPedido(ab.getAttribute('data-f-abrir')); }
      });
    },
    actualizar: function (seccion, ctx) {
      est.seccion = seccion; est.ctx = ctx;
      suscribe(ctx);
      dibuja(seccion, ctx, est);
    },
    // Expuesto solo para pruebas y lectura; no forma parte del contrato.
    _calculo: { plan: plan, resultados: resultados, mensaje: mensaje }
  });
})();
