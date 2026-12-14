/* Módulo F — Rescate en oficina. Contrato: docs/CONTRATO_MODULOS.md
 * Plan de 3 recordatorios por pedido en oficina (llegada, mitad, último aviso); la cola muestra solo
 * el aviso que toca mandar ahora, con el mensaje personalizado listo para copiar,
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
  var ESTADOS = { hecho: 'enviado', futuro: 'pendiente', toca: 'toca ahora', atrasado: 'atrasado', saltado: 'saltado' };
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
    // Si ya salió un aviso posterior, los anteriores no están atrasados: quedan saltados (ese mensaje los reemplaza).
    for (var i = momentos.length - 1, posterior = false; i >= 0; i--) {
      if (momentos[i].estado === 'hecho') posterior = true;
      else if (posterior && momentos[i].estado !== 'futuro') momentos[i].estado = 'saltado';
    }
    return { vence: new Date(vence).toISOString(), horas_restantes: (vence - now) / HORA, momentos: momentos };
  }

  // El aviso que toca mandar: el más avanzado que siga pendiente. Si se acumularon, el urgente reemplaza a los anteriores.
  function urgente(p) {
    for (var i = p.momentos.length - 1; i >= 0; i--) {
      if (p.momentos[i].estado === 'toca' || p.momentos[i].estado === 'atrasado') return p.momentos[i];
    }
    return null;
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
  // Primer nombre del comprador, pasado por el modo demo.
  function saludo(o, ctx) {
    var n = ctx.util.enmascara('nombre', String(o.customer_name || '').trim().split(/\s+/)[0] || '');
    return 'Hola' + (n ? ' ' + n : '') + ',';
  }
  function mensaje(k, o, p, ctx) {
    var carrier = o.carrier || 'la transportadora';
    var lugar = o.office_address
      ? 'la oficina de ' + carrier + ' en ' + ctx.util.enmascara('dir', o.office_address) + (o.dest_city ? ', ' + o.dest_city : '')
      : 'la oficina de ' + carrier + (o.dest_city ? ' en ' + o.dest_city : '');
    var prod = o.product_summary ? ' (' + o.product_summary + ')' : '';
    var guia = o.tracking_code ? ' Guía ' + carrier + ' ' + o.tracking_code + '.' : '';
    var pago = esRecaudo(o.payment_method) && o.total ? ' Ten listo el pago de ' + ctx.util.plata(o.total) + ' (pago contraentrega).' : '';
    var llevar = ' Lleva tu cédula y el número de guía.';
    var limite = diaLimite(p.vence);
    var hola = saludo(o, ctx);
    if (k === 'llegada') {
      return hola + ' soy de la tienda. Tu pedido' + prod + ' ya llegó a ' + lugar + ' y está listo para que lo recojas.' + guia + pago + llevar +
        ' Puedes recogerlo hasta el ' + limite + '.';
    }
    if (k === 'mitad') {
      return hola + ' te recuerdo que tu pedido' + prod + ' te está esperando en ' + lugar + '.' + guia + pago + llevar +
        ' Tienes hasta el ' + limite + ' para recogerlo; después la transportadora lo devuelve.';
    }
    return hola + ' último aviso: si tu pedido' + prod + ' no se recoge hoy (' + limite + ') en ' + lugar + ', la transportadora lo devuelve y se pierde el envío.' +
      guia + pago + llevar + ' Si no puedes ir, respóndeme y buscamos una solución.';
  }

  // ------------------------------------------------------------ vista
  var CSS = '<style>' +
    '[data-modulo="F"] .f-res{font-family:var(--display);font-size:var(--fs-h3);margin:2px 0 4px;color:var(--ink)}' +
    '[data-modulo="F"] .f-res b{font-weight:600}' +
    '[data-modulo="F"] .f-res .alerta{color:var(--crit)}' +
    '[data-modulo="F"] .f-plan{display:inline-flex;flex-wrap:wrap;gap:4px}' +
    '[data-modulo="F"] .f-plan b{font-family:var(--mono);font-size:var(--fs-micro);font-weight:500;white-space:nowrap;' +
      'border:1px solid var(--line);border-radius:2px;padding:2px 7px;color:var(--muted)}' +
    '[data-modulo="F"] .f-plan b.hecho{color:var(--ok);border-color:var(--ok)}' +
    '[data-modulo="F"] .f-plan b.toca{color:var(--warn);border-color:var(--warn);background:var(--warn-soft)}' +
    '[data-modulo="F"] .f-plan b.atrasado{color:var(--crit);border-color:var(--crit);background:var(--crit-soft)}' +
    '[data-modulo="F"] .f-plan b.saltado{text-decoration:line-through}' +
    '[data-modulo="F"] details{margin-top:6px}' +
    '[data-modulo="F"] summary{cursor:pointer;font-size:var(--fs-small);color:var(--accent)}' +
    '[data-modulo="F"] .msgbox{margin-top:6px}' +
    '[data-modulo="F"] .msgbox .mini{margin-top:10px}' +
    '[data-modulo="F"] .f-out{margin-top:20px;border-top:1px solid var(--line);padding-top:12px}' +
    '</style>';

  function htmlFila(o, p, ctx, abierto) {
    var u = ctx.util, esc = u.esc;
    var r = p.horas_restantes;
    var restante = r <= 0 ? 'custodia vencida' : 'quedan ' + (r / 24).toFixed(1).replace('.', ',') + ' días';
    var sev = r < 24 ? 3 : r / 24 <= (ctx.cfg.oficina_alerta_dias_restantes || 2) ? 2 : 1;
    var dias = (o.current.hours_in_state || 0) / 24;
    var comprador = u.enmascara('nombre', o.customer_name);
    var m = urgente(p);
    var plan3 = p.momentos.map(function (x) {
      var det = x.estado === 'hecho' ? 'enviado ' + u.fecha(x.enviado_at) : ESTADOS[x.estado] + ' · ' + u.fecha(x.at);
      return '<b class="' + esc(x.estado) + '" title="' + esc(x.t + ': ' + det) + '">' + esc(x.t) + '</b>';
    }).join('');
    var boton = !ctx.db || ctx.puedeEditar
      ? '<button class="mini" type="button" data-f-enviar="' + esc(m.k) + '" data-oid="' + esc(o.order_id) + '">Marcar como enviado</button>'
      : '<span class="sub2">Sin permiso para registrar</span>';
    return '<tr>' +
      '<td data-label="Custodia"><span class="pill s' + sev + '">' + esc(restante) + '</span>' +
        '<span class="sub2">' + esc(dias.toFixed(1).replace('.', ',')) + ' días en oficina</span></td>' +
      '<td data-label="Pedido"><button type="button" class="mini" data-f-abrir="' + esc(o.order_id) + '">#' + esc(o.order_id) + '</button>' +
        '<span class="sub2">' + esc((o.carrier || '—') + (o.tracking_code ? ' · ' + o.tracking_code : '')) + '</span>' +
        '<span class="sub2">' + esc(o.current.raw_status) + '</span></td>' +
      '<td data-label="Comprador">' + esc(comprador || '—') +
        '<span class="sub2">' + esc(o.dest_city || '—') + '</span></td>' +
      '<td data-label="Plan de avisos"><span class="f-plan">' + plan3 + '</span></td>' +
      '<td data-label="Qué toca ahora"><span class="tag">' + esc(m.t) + '</span> ' + esc(ESTADOS[m.estado] + ' · ' + u.fecha(m.at)) +
        '<details' + (abierto ? ' open' : '') + '><summary>Mensaje</summary>' +
        '<div class="msgbox"><span class="label">' + esc('Para ' + (comprador || 'el comprador') + ' · ' + m.tono) + '</span>' +
        '<p>' + esc(mensaje(m.k, o, p, ctx)) + '</p>' +
        '<button class="copy" type="button">Copiar mensaje</button> ' + boton + '</div></details></td>' +
      '<td data-label="Valor" class="num"><span class="valor">' + esc(u.plata(o.total)) + '</span></td></tr>';
  }

  function htmlResultados(r, esc) {
    var det = r.entregados + ' entregado' + (r.entregados === 1 ? '' : 's') + ' y ' + r.devoluciones + ' devuelto' + (r.devoluciones === 1 ? '' : 's');
    var cifra;
    if (!r.casos) cifra = 'Todavía no hay pedidos que hayan pasado por oficina y terminado.';
    else if (r.casos < MIN_CASOS) cifra = 'Pocos datos: ' + r.casos + ' caso' + (r.casos === 1 ? '' : 's') + ' (' + det + '). La tasa de rescate se muestra desde ' + MIN_CASOS + ' casos.';
    else cifra = 'Tasa de rescate: ' + Math.round(100 * r.entregados / r.casos) + ' % (' + det + ', ' + r.casos + ' casos).';
    return '<div class="f-out"><span class="label">Resultados en oficina</span><p>' + esc(cifra) + '</p></div>';
  }

  function dibuja(seccion, ctx, est) {
    var u = ctx.util, esc = u.esc;
    var lista = ctx.activos.filter(enOficina).map(function (o) {
      return { o: o, p: plan(o, ctx.cfg, ctx.ahora, est.enviados[String(o.order_id)]) };
    }).sort(function (a, b) { return a.p.horas_restantes - b.p.horas_restantes; });
    var cola = lista.filter(function (x) { return urgente(x.p); });
    var enJuego = lista.reduce(function (s, x) { return s + (x.o.total || 0); }, 0);
    var atrasados = lista.reduce(function (s, x) { return s + x.p.momentos.filter(function (m) { return m.estado === 'atrasado'; }).length; }, 0);
    var alDia = lista.length - cola.length;
    var nota = ctx.db ? (ctx.puedeEditar ? 'Los envíos se guardan en la base de datos.' : 'Solo lectura: no puedes registrar envíos.')
      : 'Sin base de datos: los envíos que marques se guardan solo en esta sesión.';
    var cuerpo;
    if (!lista.length) cuerpo = '<p class="vacio">Ningún pedido esperando en oficina.</p>';
    else if (!cola.length) cuerpo = '<p class="vacio">Los ' + lista.length + ' pedidos en oficina ya tienen su aviso al día.</p>';
    else cuerpo = '<div class="tablewrap"><table><thead><tr><th>Custodia</th><th>Pedido</th><th>Comprador</th>' +
      '<th>Plan de avisos</th><th>Qué toca ahora</th><th>Valor</th></tr></thead><tbody>' +
      cola.map(function (x, i) { return htmlFila(x.o, x.p, ctx, i === 0); }).join('') + '</tbody></table></div>' +
      (alDia ? '<p class="nota">' + (alDia === 1 ? 'Otro pedido en oficina ya tiene' : 'Otros ' + alDia + ' pedidos en oficina ya tienen') +
        ' su aviso al día; está en la tabla de arriba.</p>' : '');
    seccion.innerHTML = '<b>Rescate en oficina</b>' + CSS +
      '<p class="f-res"><b class="' + (cola.length ? 'alerta' : '') + '">' + cola.length + '</b> por avisar ahora · <b>' + lista.length +
      '</b> en oficina · <b>' + esc(u.plata(enJuego)) + '</b> en juego' +
      (atrasados ? ' · <b class="alerta">' + atrasados + '</b> aviso' + (atrasados === 1 ? '' : 's') + ' atrasado' + (atrasados === 1 ? '' : 's') : '') + '</p>' +
      '<span class="sub2">Tres avisos por pedido: al llegar, a la mitad de la custodia y 24 h antes de que venza. Aquí sale solo el que toca mandar; ' +
      'si se acumularon, va el más urgente y los anteriores quedan saltados. Tú lo envías por tu canal y registras que salió. ' + esc(nota) + '</span>' +
      cuerpo + htmlResultados(resultados(ctx.pedidos), esc);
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
    version: '1.1.0',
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
