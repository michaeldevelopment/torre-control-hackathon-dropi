/* Módulo B — Auditor de novedades. Contrato: docs/CONTRATO_MODULOS.md
 * Patrones de novedad por transportadora, transportadora + ciudad y subtipo; evidencia para
 * verificar la visita con el comprador y reclamo listo para copiar a la transportadora.
 */
(function () {
  'use strict';

  var MIN_PEDIDOS = 3;      // mínimo de pedidos por grupo para evaluar si es anómalo
  var FACTOR = 2;           // tasa del grupo ≥ FACTOR × tasa global

  function txt(v) { return v == null ? '' : String(v); }
  function clave(s) { return txt(s).trim().toLowerCase(); }

  // Novedades de un pedido: un tramo con estado base "novedad" es una novedad.
  // El subtipo del tramo es "cliente" si alguna entrada del tramo lo es (es lo que audita
  // este módulo); si no, el de su última entrada. El tramo en curso usa el subtipo actual.
  function novedadesDe(o, engine) {
    var tl = o.timeline || [];
    var tr = engine.tramos(tl);
    var out = [];
    tr.forEach(function (t, i) {
      if (t.base_state !== 'novedad') return;
      var ini = Date.parse(t.inicio), fin = t.fin ? Date.parse(t.fin) : Infinity;
      var entradas = tl.filter(function (e) {
        var a = Date.parse(e.at);
        return e.base_state === 'novedad' && a >= ini && a < fin;
      });
      if (!entradas.length) entradas = [t.ultimo];
      var enCurso = i === tr.length - 1 && o.current && o.current.base_state === 'novedad';
      var cli = entradas.filter(function (e) { return e.subtype === 'cliente'; });
      var sub = cli.length ? 'cliente' : (enCurso && o.current.subtype) || t.ultimo.subtype || 'generica';
      var ref = cli.length ? cli[cli.length - 1] : entradas[0];
      out.push({ inicio: t.inicio, at: ref.at, raw_status: ref.raw_status, subtype: sub, activa: enCurso });
    });
    return out;
  }

  // Agrupa y calcula tasas. Sin red, sin base de datos, sin DOM: la usan marcas() y la vista.
  function analiza(lista, engine) {
    var pedidos = (lista || []).map(function (o) { return { o: o, nov: novedadesDe(o, engine) }; });
    var total = pedidos.length;
    var conNov = pedidos.filter(function (p) { return p.nov.length; }).length;
    var global = total ? conNov / total : 0;
    var grupos = {};
    function g(dim, k, etiqueta) {
      var id = dim + '|' + k;
      return grupos[id] || (grupos[id] = { id: id, dim: dim, etiqueta: etiqueta, pedidos: 0, conNov: 0, novedades: 0, subtipos: {} });
    }
    pedidos.forEach(function (p) {
      var o = p.o;
      var car = txt(o.carrier) || 'Sin transportadora';
      var ciu = txt(o.dest_city) || 'Sin ciudad';
      [g('carrier', clave(car), car), g('ruta', clave(car) + '|' + clave(ciu), car + ' · ' + ciu)].forEach(function (gr) {
        gr.pedidos++;
        if (p.nov.length) gr.conNov++;
        p.nov.forEach(function (n) { gr.novedades++; gr.subtipos[n.subtype] = (gr.subtipos[n.subtype] || 0) + 1; });
      });
      var vistos = {};
      p.nov.forEach(function (n) {
        var gs = g('subtipo', n.subtype, n.subtype);
        gs.novedades++;
        gs.subtipos[n.subtype] = (gs.subtipos[n.subtype] || 0) + 1;
        if (!vistos[n.subtype]) { vistos[n.subtype] = true; gs.conNov++; }
      });
    });
    var lst = Object.keys(grupos).map(function (k) {
      var gr = grupos[k];
      if (gr.dim === 'subtipo') gr.pedidos = total;   // participación del subtipo sobre todos los pedidos
      gr.tasa = gr.pedidos ? gr.conNov / gr.pedidos : 0;
      gr.pesoCliente = gr.novedades ? (gr.subtipos.cliente || 0) / gr.novedades : 0;
      var dom = null;
      Object.keys(gr.subtipos).forEach(function (s) { if (!dom || gr.subtipos[s] > gr.subtipos[dom]) dom = s; });
      gr.dominante = dom;
      if (gr.dim === 'subtipo') gr.estado = 'referencia';
      else if (gr.pedidos < MIN_PEDIDOS) gr.estado = 'pocos';
      else gr.estado = global > 0 && gr.tasa >= FACTOR * global ? 'anomalo' : 'normal';
      return gr;
    });
    var porId = {};
    lst.forEach(function (gr) { porId[gr.id] = gr; });
    return { pedidos: pedidos, total: total, conNov: conNov, global: global, grupos: lst, porId: porId };
  }

  function grupoRuta(a, o) { return a.porId['ruta|' + clave(txt(o.carrier) || 'Sin transportadora') + '|' + clave(txt(o.dest_city) || 'Sin ciudad')]; }
  function grupoCarrier(a, o) { return a.porId['carrier|' + clave(txt(o.carrier) || 'Sin transportadora')]; }
  // Grupo anómalo más específico al que pertenece el pedido (transportadora + ciudad primero).
  function anomaloDe(a, o) {
    var r = grupoRuta(a, o), c = grupoCarrier(a, o);
    if (r && r.estado === 'anomalo') return r;
    if (c && c.estado === 'anomalo') return c;
    return null;
  }
  function r3(x) { return Math.round(x * 1000) / 1000; }

  function marcas(entrada) {
    var a = analiza(entrada.lista, entrada.engine);
    var out = [];
    a.pedidos.forEach(function (p) {
      var o = p.o;
      if (o.historico || !o.current || o.current.base_state !== 'novedad' || o.current.subtype !== 'cliente') return;
      var gr = anomaloDe(a, o);
      if (!gr) return;
      out.push({ order_id: o.order_id, flag: 'en_riesgo', reason_code: 'AUDITOR_PATRON_SOSPECHOSO', severity: 2,
        detail: { combinacion: gr.etiqueta, tasa: r3(gr.tasa), promedio: r3(a.global) } });
    });
    return out;
  }

  // ------------------------------------------------------------------ vista
  var SUBTIPOS = { cliente: 'Cliente', direccion_zona: 'Dirección o zona', externo: 'Externa', incidencia: 'Incidencia', generica: 'Genérica' };
  var RESPUESTAS = { si: 'Sí me visitaron', no: 'No me visitaron', sin: 'Sin respuesta' };
  var DIMS = { carrier: 'Transportadora', ruta: 'Transportadora + ciudad', subtipo: 'Subtipo' };
  var EST = { anomalo: 'anómalo', normal: 'normal', pocos: 'pocos datos', referencia: 'referencia' };

  // Estado del módulo: respuestas del comprador (de la base o en memoria) y paneles abiertos.
  var S = { resp: {}, abiertos: {}, suscrito: false, ctx: null, sec: null, error: '' };

  function pct(x) { return Math.round(x * 100) + '%'; }
  function veces(t, g) { return g > 0 ? (t / g).toFixed(1).replace('.', ',') + '×' : '—'; }
  function subLbl(s) { return SUBTIPOS[s] || txt(s) || '—'; }
  function cuenta(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function digitos(t) { return txt(t).replace(/\D/g, ''); }

  function css() {
    var p = '[data-modulo="B"] ';
    return '<style>' +
      p + '.aud-resumen{font-family:var(--display);font-size:16px;margin:8px 0 2px;color:var(--ink)}' +
      p + '.aud-aviso{border-left:3px solid var(--warn);padding:6px 10px;margin:10px 0;background:var(--surface-2)}' +
      p + 'h4{font-family:var(--display);font-weight:600;font-size:14px;margin:22px 0 6px;color:var(--ink)}' +
      p + '.aud-est{font-family:var(--mono);font-size:11px;border:1px solid var(--line);border-radius:2px;padding:2px 6px;white-space:nowrap}' +
      p + '.aud-est.anomalo{color:var(--crit);border-color:var(--crit)}' +
      p + '.aud-est.pocos,' + p + '.aud-est.referencia{color:var(--muted)}' +
      p + '.aud-est.normal{color:var(--ok);border-color:var(--ok)}' +
      p + '.aud-ver{font-family:var(--mono);font-size:11px;padding:5px 9px;color:var(--accent);border-color:var(--accent)}' +
      p + '.aud-panel td{background:var(--surface)}' +
      p + '.aud-panel .msgbox{margin:8px 0}' +
      p + '.aud-panel .msgbox p{white-space:pre-line}' +
      p + '.aud-resp{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}' +
      p + '.aud-resp button[aria-pressed="true"]{background:var(--accent);color:var(--surface)}' +
      p + '.aud-err{color:var(--crit)}' +
      '</style>';
  }

  function filaPatron(gr, a, max) {
    var ancho = max > 0 ? Math.round(Math.min(1, gr.tasa / max) * 100) : 0;
    var tasaTxt = gr.dim === 'subtipo'
      ? pct(gr.tasa) + ' de los pedidos'
      : pct(gr.tasa) + ' · ' + veces(gr.tasa, a.global) + ' el promedio';
    var domTxt = gr.dominante ? subLbl(gr.dominante) : '—';
    var cli = gr.dim !== 'subtipo' && gr.novedades ? 'cliente: ' + pct(gr.pesoCliente) + ' de sus novedades' : '';
    var estSub = gr.estado === 'pocos' ? gr.pedidos + ' pedido(s), mínimo ' + MIN_PEDIDOS
      : gr.estado === 'referencia' ? 'no se evalúa' : '';
    var e = S.ctx.util.esc;
    return '<tr>' +
      '<td data-label="Combinación"><span class="estado">' + e(gr.dim === 'subtipo' ? subLbl(gr.etiqueta) : gr.etiqueta) + '</span><span class="sub2">' + e(DIMS[gr.dim]) + '</span></td>' +
      '<td data-label="Pedidos" class="num">' + e(gr.pedidos) + '</td>' +
      '<td data-label="Novedades" class="num">' + e(gr.novedades) + '</td>' +
      '<td data-label="Tasa frente al promedio"><span class="bar' + (gr.estado === 'anomalo' ? ' sobre' : '') + '"><i style="width:' + ancho + '%"></i></span><span class="sub2">' + e(tasaTxt) + '</span></td>' +
      '<td data-label="Subtipo dominante">' + e(domTxt) + (cli ? '<span class="sub2">' + e(cli) + '</span>' : '') + '</td>' +
      '<td data-label="Estado"><span class="aud-est ' + e(gr.estado) + '">' + e(EST[gr.estado]) + '</span>' + (estSub ? '<span class="sub2">' + e(estSub) + '</span>' : '') + '</td>' +
      '</tr>';
  }

  // Novedades de cliente a verificar: pedidos activos cuya novedad de cliente más reciente
  // sigue en curso o es la última novedad del pedido.
  function casosCliente(a) {
    var out = [];
    a.pedidos.forEach(function (p) {
      if (p.o.historico || !p.nov.length) return;
      var ult = p.nov[p.nov.length - 1];
      if (ult.subtype !== 'cliente') return;
      out.push({ p: p, n: ult });
    });
    return out.sort(function (x, y) { return Date.parse(y.n.at) - Date.parse(x.n.at); });
  }

  function historialComprador(a, caso) {
    var o = caso.p.o, tel = digitos(o.customer_phone);
    var h = [];
    caso.p.nov.forEach(function (n) { if (n !== caso.n) h.push({ oid: o.order_id, n: n }); });
    if (tel.length >= 7) {
      a.pedidos.forEach(function (q) {
        if (q.o === o || digitos(q.o.customer_phone) !== tel) return;
        q.nov.forEach(function (n) { h.push({ oid: q.o.order_id, n: n }); });
      });
    }
    return h.sort(function (x, y) { return Date.parse(x.n.at) - Date.parse(y.n.at); });
  }

  function textoRuta(a, o) {
    var gr = grupoRuta(a, o);
    var donde = (txt(o.carrier) || 'la transportadora') + ' en ' + (txt(o.dest_city) || 'esta ciudad');
    if (!gr || gr.pedidos < MIN_PEDIDOS) return 'Tasa de novedad de ' + donde + ': pocos datos (' + (gr ? gr.pedidos : 0) + ' pedido(s) en la cuenta).';
    return 'Tasa de novedad de ' + donde + ': ' + pct(gr.tasa) + ' (' + gr.conNov + ' de ' + gr.pedidos + ' pedidos) frente a ' +
      pct(a.global) + ' de promedio de la cuenta (' + a.conNov + ' de ' + a.total + ').';
  }

  function cuando(at, ahora) {
    var d = new Date(at), h = new Date(ahora);
    return d.toDateString() === h.toDateString() ? 'hoy' : 'el ' + S.ctx.util.fecha(at);
  }

  function mensajeComprador(caso) {
    var o = caso.p.o, car = txt(o.carrier) || 'la transportadora';
    var c = cuando(caso.n.at, S.ctx.ahora);
    return 'Hola, te escribimos de la tienda por tu pedido #' + o.order_id + '. ' +
      '¿Te visitó ' + c + ' el mensajero de ' + car + '? Reportaron "' + txt(caso.n.raw_status).toLowerCase() + '". ' +
      'Si no pasó, respóndenos "no" y lo reclamamos para que te lo entreguen pronto. ¿Qué horario te queda bien para recibir?';
  }

  function reclamo(a, caso) {
    var o = caso.p.o, f = S.ctx.util.fecha;
    var l = [];
    l.push('Reclamo por novedad no verificada — ' + (txt(o.carrier) || 'transportadora'));
    l.push('Guía: ' + (txt(o.tracking_code) || 'sin guía registrada') + ' · Pedido #' + o.order_id);
    l.push('Novedad reportada: "' + txt(caso.n.raw_status) + '" el ' + f(caso.n.at) + '.');
    l.push('Destino: ' + (txt(o.dest_city) || '—') + (o.dest_department ? ', ' + o.dest_department : '') + '.');
    var r = S.resp[o.order_id];
    if (r && r.respuesta === 'no') l.push('El comprador confirma que no recibió visita del mensajero (respuesta del ' + f(r.at) + ').');
    var h = historialComprador(a, caso);
    if (h.length) {
      l.push('Historial de novedades del mismo comprador: ' + h.map(function (x) {
        return '#' + x.oid + ' "' + txt(x.n.raw_status) + '" (' + f(x.n.at) + ')';
      }).join('; ') + '.');
    }
    l.push(textoRuta(a, o));
    l.push('Solicito la prueba de la visita (foto, geolocalización y hora del intento) y un nuevo intento de entrega sin costo.');
    return l.join('\n');
  }

  function filaCaso(a, caso) {
    var o = caso.p.o, e = S.ctx.util.esc, u = S.ctx.util;
    var gr = grupoRuta(a, o);
    var anom = anomaloDe(a, o);
    var r = S.resp[o.order_id];
    var abierto = !!S.abiertos[o.order_id];
    var comb = gr && gr.pedidos >= MIN_PEDIDOS ? pct(gr.tasa) + ' vs ' + pct(a.global) + ' prom.' : 'pocos datos (' + (gr ? gr.pedidos : 0) + ')';
    var bloqueado = S.ctx.db && !S.ctx.puedeEditar;
    var nota = !S.ctx.db ? 'Sin base de datos: la respuesta queda solo en esta vista y no se guarda la marca.'
      : bloqueado ? 'Solo lectura: no tienes permiso para guardar la respuesta.' : '';
    var html = '<tr>' +
      '<td data-label="Pedido"><button class="aud-ver" type="button" data-aud-abrir="' + e(o.order_id) + '">#' + e(o.order_id) + '</button><span class="sub2">' + e(o.carrier || '—') + ' · ' + e(o.dest_city || '—') + '</span></td>' +
      '<td data-label="Novedad"><span class="estado">' + e(caso.n.raw_status) + '</span><span class="sub2">' + e(u.fecha(caso.n.at)) + (caso.n.activa ? ' · en curso' : ' · anterior') + '</span></td>' +
      '<td data-label="Transportadora + ciudad">' + e(comb) + (anom ? '<span class="sub2">patrón anómalo: ' + e(anom.etiqueta) + '</span>' : '') + '</td>' +
      '<td data-label="Respuesta del comprador">' + e(r ? RESPUESTAS[r.respuesta] : 'sin registrar') + '</td>' +
      '<td data-label="Acción"><button class="aud-ver" type="button" data-aud-ver="' + e(o.order_id) + '" aria-expanded="' + abierto + '">' + (abierto ? 'Ocultar' : 'Verificar visita') + '</button></td>' +
      '</tr>';
    html += '<tr class="aud-panel"' + (abierto ? '' : ' hidden') + '><td colspan="5">' +
      '<div class="msgbox"><span class="label">1. Mensaje para el comprador (WhatsApp)</span><p>' + e(mensajeComprador(caso)) + '</p><button class="copy" type="button">Copiar mensaje</button></div>' +
      '<div class="aud-resp"><span class="sub2" style="margin:0">2. Respuesta del comprador:</span>' +
      Object.keys(RESPUESTAS).map(function (k) {
        return '<button class="mini" type="button" data-aud-resp="' + k + '" data-oid="' + e(o.order_id) + '" aria-pressed="' + !!(r && r.respuesta === k) + '"' + (bloqueado ? ' disabled' : '') + '>' + e(RESPUESTAS[k]) + '</button>';
      }).join('') + '</div>' +
      (nota ? '<span class="sub2">' + e(nota) + '</span>' : '') +
      '<div class="msgbox"><span class="label">3. Reclamo para la transportadora</span><p>' + e(reclamo(a, caso)) + '</p><button class="copy" type="button">Copiar mensaje</button></div>' +
      '</td></tr>';
    return html;
  }

  function dibuja() {
    var sec = S.sec, ctx = S.ctx;
    if (!sec || !ctx) return;
    var e = ctx.util.esc;
    var a = analiza(ctx.pedidos, ctx.engine);
    var ids = {};
    ctx.pedidos.forEach(function (o) { ids[o.order_id] = true; });
    var anomalos = a.grupos.filter(function (g) { return g.estado === 'anomalo'; });
    var sosp = marcas({ lista: ctx.pedidos, engine: ctx.engine }).length;
    var negadas = Object.keys(S.resp).filter(function (k) { return ids[k] && S.resp[k].respuesta === 'no'; }).length;

    var h = '<b>Auditor de novedades</b>';
    if (!a.total) { sec.innerHTML = h + '<p class="vacio">Todavía no hay pedidos para auditar.</p>' + css(); return; }
    h += '<p class="aud-resumen">' + e(cuenta(anomalos.length, 'combinación anómala', 'combinaciones anómalas') + ' · ' +
      cuenta(sosp, 'novedad activa con patrón sospechoso', 'novedades activas con patrón sospechoso') + ' · ' +
      cuenta(negadas, 'visita negada', 'visitas negadas')) + '</p>';
    h += '<span class="sub2">' + e('Promedio de la cuenta: ' + pct(a.global) + ' de los pedidos tuvo al menos una novedad (' + a.conNov + ' de ' + a.total + ', incluye históricos). ' +
      'Anómalo = tasa ≥ ' + FACTOR + '× el promedio con al menos ' + MIN_PEDIDOS + ' pedidos.') + '</span>';
    var pocos = a.grupos.filter(function (g) { return g.estado === 'pocos'; }).length;
    if (!anomalos.length) {
      h += '<p class="aud-aviso">' + e('Sin combinaciones anómalas por ahora. Con ' + a.total + ' pedidos y ' + a.conNov + ' con novedad hay pocos datos: ' +
        pocos + ' grupo(s) tienen menos de ' + MIN_PEDIDOS + ' pedidos y no se evalúan. La tabla muestra igual los patrones.') + '</p>';
    }
    if (S.error) h += '<p class="aud-err">' + e(S.error) + '</p>';

    // Tabla de patrones: transportadoras, rutas con novedades y subtipos.
    var orden = { anomalo: 0, normal: 1, pocos: 2, referencia: 3 };
    var dimOrden = { carrier: 0, ruta: 1, subtipo: 2 };
    var filas = a.grupos.filter(function (g) { return g.dim !== 'ruta' || g.novedades > 0; });
    var ocultas = a.grupos.length - filas.length;
    filas.sort(function (x, y) { return dimOrden[x.dim] - dimOrden[y.dim] || orden[x.estado] - orden[y.estado] || y.tasa - x.tasa || y.pedidos - x.pedidos; });
    var max = filas.reduce(function (m, g) { return Math.max(m, g.tasa); }, 0);
    h += '<h4>Patrones de novedad</h4>' +
      '<div class="tablewrap"><table><thead><tr><th>Combinación</th><th>Pedidos</th><th>Novedades</th><th>Tasa frente al promedio</th><th>Subtipo dominante</th><th>Estado</th></tr></thead><tbody>' +
      filas.map(function (g) { return filaPatron(g, a, max); }).join('') + '</tbody></table></div>';
    if (ocultas) h += '<span class="sub2">' + e(ocultas + ' combinación(es) transportadora + ciudad sin novedades no se muestran.') + '</span>';

    // Evidencia por pedido.
    var casos = casosCliente(a);
    h += '<h4>Verificar visita en novedades de cliente</h4>';
    if (!casos.length) {
      h += '<p class="vacio">No hay pedidos activos cuya última novedad sea de cliente (ausente, intento de entrega, cerrado o no hay quien reciba).</p>';
    } else {
      h += '<div class="tablewrap"><table><thead><tr><th>Pedido</th><th>Novedad</th><th>Transportadora + ciudad</th><th>Respuesta del comprador</th><th>Acción</th></tr></thead><tbody>' +
        casos.map(function (c) { return filaCaso(a, c); }).join('') + '</tbody></table></div>';
    }
    sec.innerHTML = h + css();
  }

  function buscaCaso(oid) {
    var a = analiza(S.ctx.pedidos, S.ctx.engine);
    var c = casosCliente(a).filter(function (x) { return String(x.p.o.order_id) === String(oid); })[0];
    return c || null;
  }

  // Guarda la respuesta del comprador. Solo se llama desde un clic.
  function responde(oid, r) {
    var ctx = S.ctx, caso = buscaCaso(oid);
    if (!caso || !RESPUESTAS[r]) return;
    var previa = S.resp[oid] && S.resp[oid].respuesta;
    var reg = { order_id: String(oid), respuesta: r, at: new Date().toISOString(),
      novedad_at: caso.n.at, raw_status: caso.n.raw_status, carrier: caso.p.o.carrier || null };
    S.error = '';
    if (ctx.db) {
      if (!ctx.puedeEditar) return;
      S.resp[oid] = reg; dibuja();
      var marca = { order_id: String(oid), flag: 'en_riesgo', reason_code: 'AUDITOR_VISITA_NEGADA', severity: 3,
        detail: { novedad_at: caso.n.at, raw_status: caso.n.raw_status, carrier: caso.p.o.carrier || null } };
      Promise.resolve(ctx.db.doc('mod_auditor/' + ctx.engine.safeId(oid)).set(reg)).then(function () {
        if (r === 'no') return ctx.escribeMarca('auditor', marca);
        if (previa === 'no') return ctx.escribeMarca('auditor', Object.assign({}, marca, { active: false }));
      }).catch(function (err) {
        S.error = 'No se pudo guardar la respuesta: ' + ((err && err.message) || err);
        dibuja();
      });
    } else {
      S.resp[oid] = reg;
      dibuja();
    }
  }

  function suscribe(ctx) {
    if (S.suscrito || !ctx.db) return;
    S.suscrito = true;
    ctx.db.collection('mod_auditor').onSnapshot(function (snap) {
      var m = {};
      snap.docs.forEach(function (d) { var v = d.data(); if (v && v.order_id) m[v.order_id] = v; });
      S.resp = m;
      dibuja();
    }, function (err) { S.error = 'No se pudo leer mod_auditor: ' + ((err && err.message) || err); dibuja(); });
  }

  function alClic(ev) {
    var b = ev.target.closest('[data-aud-ver],[data-aud-resp],[data-aud-abrir]');
    if (!b || !S.sec.contains(b)) return;
    if (b.hasAttribute('data-aud-abrir')) { S.ctx.abrirPedido(b.getAttribute('data-aud-abrir')); return; }
    if (b.hasAttribute('data-aud-ver')) {
      var oid = b.getAttribute('data-aud-ver');
      S.abiertos[oid] = !S.abiertos[oid];
      dibuja();
      return;
    }
    responde(b.getAttribute('data-oid'), b.getAttribute('data-aud-resp'));
  }

  window.TorreModulos.registrar({
    id: 'B',
    modulo: 'auditor',
    version: '1.0.0',
    motivos: {
      AUDITOR_PATRON_SOSPECHOSO: 'Patrón de novedad sospechoso',
      AUDITOR_VISITA_NEGADA: 'Comprador niega la visita'
    },
    marcas: marcas,
    _analiza: analiza,   // expuesto para verificar las cifras desde pruebas
    montar: function (seccion, ctx) {
      S.sec = seccion; S.ctx = ctx;
      seccion.addEventListener('click', alClic);
      suscribe(ctx);
    },
    actualizar: function (seccion, ctx) {
      S.sec = seccion; S.ctx = ctx;
      suscribe(ctx);
      dibuja();
    }
  });
})();
