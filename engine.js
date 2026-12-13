/* Torre de control de entregas — motor compartido (navegador + Node).
 * Normaliza estados, construye la línea de tiempo, calcula tiempos normales
 * por ruta y marcas. Lo usan la página ("Sincronizar ahora") y la tarea
 * programada (CLI: node engine.js entrada.json > salida.json).
 */
(function (root) {
  'use strict';

  var ACTIVOS = ['pre_despacho', 'en_ruta', 'en_oficina', 'novedad', 'sin_clasificar'];
  var CON_BASELINE = ['pre_despacho', 'en_ruta', 'en_oficina', 'novedad'];
  var MAX_TIMELINE = 40;
  var MAX_HISTORIAL = 20;

  var CONFIG_DEFECTO = {
    modo: 'simulado',
    paso_simulacion: 0,
    plazo_novedad_horas: 120,
    custodia_oficina_dias: 5,
    novedad_sin_gestion_horas: 12,
    oficina_alerta_dias_restantes: 2,
    p90_defecto_horas: { pre_despacho: 24, en_ruta: 96, en_oficina: 72, novedad: 24 },
    min_muestras_baseline: 5,
    mapping_version: 1
  };

  // ------------------------------------------------------------ utilidades
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }
  function safeId(s) {
    var out = String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9_\-.~:@+]+/g, '-').replace(/^-+|-+$/g, '');
    return (out || 'x').slice(0, 180);
  }
  function horas(desde, hasta) {
    var a = Date.parse(desde), b = Date.parse(hasta);
    if (isNaN(a) || isNaN(b)) return null;
    return Math.max(0, (b - a) / 3600000);
  }
  function percentil(arr, p) {
    if (!arr.length) return null;
    var s = arr.slice().sort(function (x, y) { return x - y; });
    var i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  }
  function r1(x) { return x == null ? null : Math.round(x * 10) / 10; }
  function clon(o) { return JSON.parse(JSON.stringify(o)); }
  function cfgCompleta(c) {
    var out = clon(CONFIG_DEFECTO);
    Object.keys(c || {}).forEach(function (k) { out[k] = c[k]; });
    out.p90_defecto_horas = Object.assign({}, CONFIG_DEFECTO.p90_defecto_horas, (c || {}).p90_defecto_horas || {});
    return out;
  }

  // ------------------------------------------------------------ normalización
  function crearMapper(mapping, overrides) {
    var m = {};
    (mapping && mapping.entries || []).forEach(function (e) {
      m[norm(e.carrier) + '||' + e.norm_key] = e;
    });
    (overrides || []).forEach(function (o) {
      var key = norm(o.carrier) + '||' + norm(o.raw_status || o.norm_key);
      m[key] = Object.assign({}, o, { norm_key: norm(o.raw_status || o.norm_key), confidence: 'manual' });
    });
    return function (carrier, raw) {
      var k = norm(raw);
      var hit = m[norm(carrier) + '||' + k] || m['||' + k];
      if (hit) return hit;
      return { carrier: carrier || '', raw_status: raw, norm_key: k, base_state: 'sin_clasificar',
        subtype: null, is_final: false, confidence: 'ninguna', desconocido: true };
    };
  }

  // Tramos: entradas seguidas con el mismo estado base forman un tramo.
  function tramos(timeline) {
    var out = [];
    (timeline || []).forEach(function (e) {
      var u = out[out.length - 1];
      if (u && u.base_state === e.base_state) { u.ultimo = e; return; }
      if (u) u.fin = e.at;
      out.push({ base_state: e.base_state, inicio: e.at, fin: null, ultimo: e });
    });
    return out;
  }

  function routeKey(o) {
    return [o.carrier || '?', o.dest_department || '?', o.dest_city || '?'].join('|');
  }

  function recalculaActual(doc, mapear, ahora) {
    var t = tramos(doc.timeline);
    var ult = t[t.length - 1];
    var e = ult.ultimo;
    var info = mapear(e.carrier || doc.carrier, e.raw_status);
    doc.current = {
      raw_status: e.raw_status,
      base_state: info.base_state,
      subtype: info.subtype || null,
      is_final: !!info.is_final,
      entered_at: ult.inicio,
      hours_in_state: r1(horas(ult.inicio, ahora))
    };
    return doc;
  }

  // Aplica una observación (un pedido visto ahora) sobre el documento existente.
  function aplicaObservacion(existente, obs, mapear, ahora, fuente) {
    var desconocidos = [];
    var doc = existente ? clon(existente) : null;
    var nuevo = !doc;
    var cambio = false;
    function entrada(raw, at, carrier) {
      var info = mapear(carrier, raw);
      if (info.desconocido) desconocidos.push({ carrier: carrier || '', raw_status: raw });
      return { at: at, raw_status: raw, carrier: carrier || '', base_state: info.base_state,
        subtype: info.subtype || null, source: fuente };
    }
    if (nuevo) {
      doc = {
        order_id: String(obs.order_id), fuente: fuente, historico: !!obs.historico,
        carrier: obs.carrier || '', tracking_code: obs.tracking_code || null,
        dest_city: obs.dest_city || null, dest_department: obs.dest_department || null,
        total: obs.total != null ? Number(obs.total) : null, payment_method: obs.payment_method || null,
        customer_name: obs.customer_name || null, customer_phone: obs.customer_phone || null,
        address: obs.address || null, product_summary: obs.product_summary || null,
        created_at: obs.created_at || null, huella: obs.huella || null,
        timeline: [], timeline_partial: !obs.history
      };
      doc.route_key = routeKey(doc);
      if (obs.history && obs.history.length) {
        doc.timeline = obs.history.map(function (h) { return entrada(h.raw_status, h.at, h.carrier || doc.carrier); });
      } else {
        doc.timeline = [entrada(obs.raw_status, obs.at || ahora, doc.carrier)];
      }
      cambio = true;
    } else {
      var u = doc.timeline[doc.timeline.length - 1];
      var carrier = obs.carrier || doc.carrier;
      if (norm(u.raw_status) !== norm(obs.raw_status) || norm(u.carrier || doc.carrier) !== norm(carrier)) {
        var at = obs.at && Date.parse(obs.at) > Date.parse(u.at) ? obs.at : ahora;
        doc.timeline.push(entrada(obs.raw_status, at, carrier));
        if (doc.timeline.length > MAX_TIMELINE) {
          doc.timeline = [doc.timeline[0]].concat(doc.timeline.slice(-(MAX_TIMELINE - 1)));
        }
        if (obs.carrier && norm(obs.carrier) !== norm(doc.carrier)) { doc.carrier = obs.carrier; doc.route_key = routeKey(doc); }
        cambio = true;
      }
      if (obs.huella && !doc.huella) { doc.huella = obs.huella; cambio = true; }
    }
    recalculaActual(doc, mapear, ahora);
    if (cambio) doc.updated_at = ahora;
    return { doc: doc, cambio: cambio, nuevo: nuevo, desconocidos: desconocidos };
  }

  // ------------------------------------------------------------ tiempos normales
  function calculaBaselines(ordenes, cfg) {
    var muestras = {};
    function push(nivel, clave, estado, h) {
      var k = nivel + '__' + clave + '__' + estado;
      (muestras[k] = muestras[k] || { level: nivel, key: clave, base_state: estado, v: [] }).v.push(h);
    }
    ordenes.forEach(function (o) {
      if (o.timeline_partial) return;
      var dept = (o.carrier || '?') + '|' + (o.dest_department || '?');
      tramos(o.timeline).forEach(function (t) {
        if (!t.fin || CON_BASELINE.indexOf(t.base_state) < 0) return;
        var h = horas(t.inicio, t.fin);
        if (h == null) return;
        push('route', o.route_key, t.base_state, h);
        push('carrier_dept', dept, t.base_state, h);
        push('carrier', o.carrier || '?', t.base_state, h);
        push('global', 'global', t.base_state, h);
      });
    });
    var out = {};
    Object.keys(muestras).forEach(function (k) {
      var m = muestras[k];
      out[k] = { level: m.level, key: m.key, base_state: m.base_state,
        p50_horas: r1(percentil(m.v, 0.5)), p90_horas: r1(percentil(m.v, 0.9)), muestras: m.v.length };
    });
    return out;
  }

  function baselinePara(indice, orden, estado, cfg) {
    var niveles = [
      ['route', orden.route_key],
      ['carrier_dept', (orden.carrier || '?') + '|' + (orden.dest_department || '?')],
      ['carrier', orden.carrier || '?'],
      ['global', 'global']
    ];
    for (var i = 0; i < niveles.length; i++) {
      var b = indice[niveles[i][0] + '__' + niveles[i][1] + '__' + estado];
      if (b && b.muestras >= cfg.min_muestras_baseline) return b;
    }
    var d = cfg.p90_defecto_horas[estado];
    return d ? { level: 'defecto', key: 'config', base_state: estado, p50_horas: null, p90_horas: d, muestras: 0 } : null;
  }

  // ------------------------------------------------------------ marcas
  function calculaMarcas(ordenes, indice, cfg, ahora) {
    var activos = ordenes.filter(function (o) {
      if (o.historico || !o.current || o.current.is_final) return false;
      return ACTIVOS.indexOf(o.current.base_state) >= 0 || o.current.base_state === 'perdido';
    });
    var totales = activos.map(function (o) { return o.total || 0; });
    var p75 = percentil(totales, 0.75) || Infinity;
    var marcas = [];
    function m(o, flag, code, sev, detail) {
      marcas.push({ id: safeId(o.order_id + '__core__' + code), data: {
        order_id: o.order_id, module: 'core', flag: flag, reason_code: code, severity: sev,
        detail: detail || {}, active: true, computed_at: ahora } });
    }
    activos.forEach(function (o) {
      var c = o.current, h = horas(c.entered_at, ahora) || 0;
      var estancado = false;
      if (['pre_despacho', 'en_ruta', 'en_oficina'].indexOf(c.base_state) >= 0) {
        var b = baselinePara(indice, o, c.base_state, cfg);
        if (b && h > b.p90_horas) {
          estancado = true;
          m(o, 'estancado', 'TIEMPO_SOBRE_P90', 2, { horas: r1(h), p90: b.p90_horas, nivel: b.level });
        }
      }
      if (c.subtype === 'sin_movimiento') {
        estancado = true;
        m(o, 'estancado', 'ESTADO_SIN_MOVIMIENTO', 2, { estado: c.raw_status });
      }
      if (c.base_state === 'novedad') {
        if (h > cfg.novedad_sin_gestion_horas) m(o, 'en_riesgo', 'NOVEDAD_SIN_GESTION', 3, { horas: r1(h) });
        var resta = cfg.plazo_novedad_horas - h;
        if (resta <= 24) m(o, 'en_riesgo', 'PLAZO_NOVEDAD_POR_VENCER', 3, { horas_restantes: r1(Math.max(0, resta)) });
      }
      if (c.base_state === 'en_oficina') {
        var dr = cfg.custodia_oficina_dias - h / 24;
        if (dr <= cfg.oficina_alerta_dias_restantes) m(o, 'en_riesgo', 'OFICINA_POR_VENCER', 3, { dias_restantes: r1(Math.max(0, dr)) });
      }
      if (estancado && (o.total || 0) >= p75) m(o, 'en_riesgo', 'ESTANCADO_ALTO_VALOR', 2, { total: o.total });
      if (c.base_state === 'perdido' && !c.is_final) m(o, 'en_riesgo', 'RECLAMO_POSIBLE', 2, { estado: c.raw_status });
      if (c.base_state === 'sin_clasificar' && h > 24) m(o, 'en_riesgo', 'SIN_CLASIFICAR', 1, { estado: c.raw_status });
    });
    return marcas;
  }

  // ------------------------------------------------------------ pedidos desde el MCP
  var CANDIDATOS = {
    order_id: ['order_id', 'id'],
    raw_status: ['status', 'estado', 'status_name', 'order_status'],
    carrier: ['distribution_company', 'distribution_company_name', 'carrier', 'shipping_company', 'transportadora'],
    tracking_code: ['tracking_code', 'tracking_number', 'guide_number', 'guia'],
    dest_city: ['city', 'city_name', 'destination_city', 'ciudad'],
    dest_department: ['department', 'department_name', 'state', 'departamento'],
    total: ['total', 'total_order', 'order_total', 'amount', 'valor'],
    payment_method: ['payment_method', 'metodo_pago'],
    customer_name: ['customer_name', 'client_name', 'receiver_name', 'name', 'nombre'],
    customer_phone: ['customer_phone', 'phone', 'telephone', 'celular', 'telefono'],
    address: ['address', 'customer_address', 'delivery_address', 'direccion'],
    created_at: ['created_at', 'date', 'fecha'],
    updated_at: ['updated_at', 'status_date', 'last_status_date', 'date_updated']
  };
  function texto(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'object') return v.name || v.nombre || v.city || null;
    return String(v);
  }
  function campo(o, k) {
    var c = CANDIDATOS[k];
    for (var i = 0; i < c.length; i++) if (o[c[i]] != null && o[c[i]] !== '') return o[c[i]];
    return null;
  }
  function observacionesDesdeApi(items) {
    return (items || []).map(function (o) {
      var prods = Array.isArray(o.items) ? o.items.map(function (i) { return (i.name || '?') + ' x' + (i.quantity || 1); }).join(', ') : null;
      return {
        order_id: texto(campo(o, 'order_id')), raw_status: texto(campo(o, 'raw_status')),
        carrier: texto(campo(o, 'carrier')), tracking_code: texto(campo(o, 'tracking_code')),
        dest_city: texto(campo(o, 'dest_city')), dest_department: texto(campo(o, 'dest_department')),
        total: campo(o, 'total'), payment_method: texto(campo(o, 'payment_method')),
        customer_name: texto(campo(o, 'customer_name')), customer_phone: texto(campo(o, 'customer_phone')),
        address: texto(campo(o, 'address')), product_summary: prods,
        created_at: texto(campo(o, 'created_at')), at: texto(campo(o, 'updated_at'))
      };
    }).filter(function (o) { return o.order_id && o.raw_status; });
  }

  // ------------------------------------------------------------ escenario simulado
  function observacionesSemilla(esc) {
    return (esc.pedidos || []).concat((esc.historicos || []).map(function (h) { return Object.assign({ historico: true }, h); }))
      .map(function (p) {
        var last = p.history[p.history.length - 1];
        return Object.assign({}, p, { raw_status: last.raw_status });
      });
  }
  function observacionesPaso(esc, paso) {
    var p = (esc.pasos || [])[paso];
    if (!p) return null;
    return (p.cambios || []).map(function (c) { return { order_id: String(c.order_id), raw_status: c.raw_status, carrier: c.carrier }; });
  }

  // ------------------------------------------------------------ sincronización completa
  /* entrada: {
   *   modo, config, ahora,
   *   ordenes:   { id: doc },          estado actual en la base de datos
   *   marcas:    { id: doc },          colección flags
   *   unmapped:  { id: doc },
   *   historial: doc | null,           runs/historial
   *   mapping, overrides: [ ... ],
   *   escenario,                       modo simulado
   *   itemsApi,                        modo real: items crudos de list_orders
   *   semilla: bool                    carga inicial del escenario
   * }
   * salida: { escrituras: [{path, data}], resumen, config }
   */
  function sincroniza(e) {
    var ahora = e.ahora || new Date().toISOString();
    var cfg = cfgCompleta(e.config);
    var mapear = crearMapper(e.mapping, e.overrides);
    var ordenes = clon(e.ordenes || {});
    var escrituras = [];
    var errores = [];
    var obs = [];
    var fuente = cfg.modo === 'real' ? 'mcp' : 'simulado';
    var paso = null;

    if (e.semilla) {
      obs = observacionesSemilla(e.escenario);
    } else if (cfg.modo === 'simulado') {
      paso = cfg.paso_simulacion || 0;
      var p = observacionesPaso(e.escenario || {}, paso);
      if (p) { obs = p; cfg.paso_simulacion = paso + 1; }
      else obs = [];
    } else {
      obs = observacionesDesdeApi(e.itemsApi);
    }

    var cambios = 0, nuevos = 0, desconocidos = {};
    obs.forEach(function (o) {
      var ex = ordenes[o.order_id] || null;
      if (!ex && !e.semilla && cfg.modo === 'simulado') { errores.push('Pedido ' + o.order_id + ' no existe en la base'); return; }
      var r = aplicaObservacion(ex, o, mapear, ahora, fuente);
      r.desconocidos.forEach(function (d) { desconocidos[safeId(norm(d.carrier) + '__' + norm(d.raw_status))] = d; });
      if (r.cambio) {
        ordenes[o.order_id] = r.doc;
        escrituras.push({ path: 'orders/' + safeId(o.order_id), data: r.doc });
        cambios++;
        if (r.nuevo) nuevos++;
      }
    });

    var lista = Object.keys(ordenes).map(function (k) {
      // horas en estado siempre al día para el cálculo de marcas
      return recalculaActual(clon(ordenes[k]), mapear, ahora);
    });

    var indice = calculaBaselines(lista, cfg);
    if (cambios > 0) {
      // Un solo documento con todo el índice: más barato que uno por ruta.
      escrituras.push({ path: 'baselines/indice', data: { items: indice, computed_at: ahora } });
    }

    var nuevas = calculaMarcas(lista, indice, cfg, ahora);
    var previas = e.marcas || {};
    var vistos = {};
    nuevas.forEach(function (mk) {
      vistos[mk.id] = true;
      var ant = previas[mk.id];
      if (!ant || ant.active !== true) escrituras.push({ path: 'flags/' + mk.id, data: mk.data });
    });
    Object.keys(previas).forEach(function (id) {
      var ant = previas[id];
      if (ant.module === 'core' && ant.active === true && !vistos[id]) {
        escrituras.push({ path: 'flags/' + id, data: Object.assign({}, ant, { active: false, cleared_at: ahora }) });
      }
    });

    var prevUnm = e.unmapped || {};
    Object.keys(desconocidos).forEach(function (id) {
      if (prevUnm[id]) return;
      var d = desconocidos[id];
      escrituras.push({ path: 'unmapped/' + id, data: { carrier: d.carrier, raw_status: d.raw_status,
        norm_key: norm(d.raw_status), first_seen: ahora, estado: 'pendiente', sugerencia: null } });
    });

    var activas = nuevas.length;
    var resumen = { at: ahora, modo: cfg.modo, paso: paso, pedidos_leidos: obs.length, cambios: cambios,
      nuevos: nuevos, marcas_activas: activas, desconocidos: Object.keys(desconocidos).length, errores: errores };
    escrituras.push({ path: 'runs/ultimo', data: resumen });
    var hist = (e.historial && e.historial.items) || [];
    hist = [resumen].concat(hist).slice(0, MAX_HISTORIAL);
    escrituras.push({ path: 'runs/historial', data: { items: hist } });

    if (e.semilla || cfg.paso_simulacion !== (e.config || {}).paso_simulacion) {
      escrituras.push({ path: 'config/main', data: cfg });
    }
    return { escrituras: escrituras, resumen: resumen, config: cfg };
  }

  var API = {
    CONFIG_DEFECTO: CONFIG_DEFECTO, ACTIVOS: ACTIVOS,
    norm: norm, safeId: safeId, horas: horas, tramos: tramos, routeKey: routeKey,
    crearMapper: crearMapper, aplicaObservacion: aplicaObservacion, recalculaActual: recalculaActual,
    calculaBaselines: calculaBaselines, baselinePara: baselinePara, calculaMarcas: calculaMarcas,
    observacionesDesdeApi: observacionesDesdeApi, cfgCompleta: cfgCompleta, sincroniza: sincroniza
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.TorreEngine = API;

  // ------------------------------------------------------------ CLI (tarea programada)
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    var fs = require('fs');
    var entrada = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    var r = sincroniza(entrada);
    process.stdout.write(JSON.stringify(r, null, 1));
  }
})(typeof window !== 'undefined' ? window : this);
