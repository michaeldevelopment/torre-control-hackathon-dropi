/* Módulo I — Reglas de despacho aprendidas. Contrato: docs/CONTRATO_MODULOS.md
 * Lee el historial de pedidos cerrados, busca combinaciones de 1 o 2 atributos que terminan mal
 * (o bien) mucho más que el promedio y las aplica a los pedidos que aún no se entregan.
 * Todo se calcula en vivo; el módulo no escribe en la base de datos.
 */
(function () {
  'use strict';

  var MIN_SOPORTE = 5;      // pedidos cerrados mínimos por combinación
  var LIFT_RIESGO = 1.5;    // tasa ≥ 1,5 × promedio
  var LIFT_SEGURA = 0.5;    // tasa ≤ 0,5 × promedio
  var MIN_PRELIM = 2;       // por debajo de esto ni siquiera se muestra como preliminar
  var APLICA_A = ['pre_despacho', 'en_ruta'];

  // ------------------------------------------------------------------ atributos
  function banda(total) {
    if (total === null || total === undefined || total === '' || isNaN(Number(total))) return null;
    var t = Number(total);
    return t < 100000 ? 'b1' : t < 200000 ? 'b2' : 'b3';
  }
  var BANDAS = { b1: 'menos de $100.000', b2: '$100.000 a $199.999', b3: '$200.000 o más' };
  function estados(o) { return (o.timeline || []).map(function (e) { return e.base_state; }); }
  function pasoPor(o, estado) { return estados(o).indexOf(estado) >= 0; }

  // "oficina" solo se sabe cuando el pedido terminó: en un pedido activo queda como desconocido,
  // para que una regla con "pasó por oficina" no se aplique a pedidos que aún no llegan.
  var ATRIBUTOS = [
    { k: 'carrier', nombre: 'Transportadora', val: function (o) { return o.carrier || null; }, txt: function (v) { return v; } },
    { k: 'depto', nombre: 'Departamento', val: function (o) { return o.dest_department || null; }, txt: function (v) { return v; } },
    { k: 'ciudad', nombre: 'Ciudad', val: function (o) { return o.dest_city ? (o.dest_department || '') + '|' + o.dest_city : null; }, txt: function (v) { return v.split('|').slice(1).join('|'); } },
    { k: 'valor', nombre: 'Valor', val: function (o) { return banda(o.total); }, txt: function (v) { return BANDAS[v] || v; } },
    { k: 'pago', nombre: 'Pago', val: function (o) { return o.payment_method || null; }, txt: function (v) { return 'pago ' + String(v).toLowerCase(); } },
    { k: 'oficina', nombre: 'Pasó por oficina', val: function (o, cerrado) { return cerrado ? (pasoPor(o, 'en_oficina') ? 'si' : 'no') : null; }, txt: function (v) { return v === 'si' ? 'pasó por oficina' : 'sin paso por oficina'; } }
  ];
  var POR_K = {};
  ATRIBUTOS.forEach(function (a) { POR_K[a.k] = a; });
  // La ciudad ya implica el departamento: ese par no agrega nada.
  var PARES_INUTILES = { 'depto|ciudad': true };

  function atributosDe(o, cerrado) {
    var out = {};
    ATRIBUTOS.forEach(function (a) { var v = a.val(o, cerrado); if (v !== null && v !== undefined && v !== '') out[a.k] = String(v); });
    return out;
  }

  // ------------------------------------------------------------------ resultado
  function cerrado(o) {
    var c = o.current || {};
    return !!c.is_final || c.base_state === 'devolucion' || c.base_state === 'perdido';
  }
  // éxito = entregado sin novedad; fracaso = devolución, perdido o pasó por novedad antes de terminar.
  // Otros finales (anulado) no cuentan: no llegaron a probar la ruta.
  function resultado(o) {
    if (!cerrado(o)) return null;
    var b = o.current.base_state;
    var tuvoNovedad = pasoPor(o, 'novedad');
    if (b === 'entregado') return { fracaso: tuvoNovedad, tuvoNovedad: tuvoNovedad, final: b };
    if (b === 'devolucion' || b === 'perdido') return { fracaso: true, tuvoNovedad: tuvoNovedad, final: b };
    return null;
  }

  // ------------------------------------------------------------------ minería
  function claveDe(claves) { return claves.map(function (c) { return c.k + '=' + c.v; }).join('&'); }
  function combinaciones(attrs) {
    var ks = ATRIBUTOS.map(function (a) { return a.k; }).filter(function (k) { return attrs[k] !== undefined; });
    var out = [];
    ks.forEach(function (k, i) {
      out.push([{ k: k, v: attrs[k] }]);
      for (var j = i + 1; j < ks.length; j++) {
        if (PARES_INUTILES[k + '|' + ks[j]]) continue;
        out.push([{ k: k, v: attrs[k] }, { k: ks[j], v: attrs[ks[j]] }]);
      }
    });
    return out;
  }
  function textoClaves(claves) { return claves.map(function (c) { return POR_K[c.k].txt(c.v); }).join(' + '); }
  function pct(x) { return Math.round(x * 100) + ' %'; }
  function textoRegla(r, global) {
    return textoClaves(r.claves) + ': ' + r.fracasos + ' de ' + r.soporte + ' pedido' + (r.soporte === 1 ? '' : 's') +
      ' terminaron mal (' + pct(r.tasa) + ', el promedio es ' + pct(global) + ')';
  }

  function mina(lista) {
    var cerrados = [], anulados = 0, parciales = 0;
    (lista || []).forEach(function (o) {
      if (!o || !o.current) return;
      var r = resultado(o);
      if (!r) { if (cerrado(o)) anulados++; return; }
      if (o.timeline_partial) parciales++;
      cerrados.push({ id: String(o.order_id), r: r, attrs: atributosDe(o, true) });
    });
    var n = cerrados.length;
    var fr = cerrados.filter(function (c) { return c.r.fracaso; }).length;
    var global = n ? fr / n : null;
    var nov = cerrados.filter(function (c) { return c.r.tuvoNovedad; }).length;
    var combos = {};
    cerrados.forEach(function (c) {
      combinaciones(c.attrs).forEach(function (claves) {
        var k = claveDe(claves);
        var x = combos[k] || (combos[k] = { clave: k, claves: claves, ids: [], soporte: 0, fracasos: 0, novedades: 0 });
        x.ids.push(c.id); x.soporte++;
        if (c.r.fracaso) x.fracasos++;
        if (c.r.tuvoNovedad) x.novedades++;
      });
    });
    var todas = Object.keys(combos).map(function (k) {
      var x = combos[k];
      x.tasa = x.fracasos / x.soporte;
      x.lift = global ? x.tasa / global : null;
      x.puntaje = global === null ? 0 : (x.tasa - global) * x.soporte;
      x.tipo = x.lift === null ? null : x.lift >= LIFT_RIESGO ? 'riesgo' : x.lift <= LIFT_SEGURA ? 'segura' : null;
      x.valida = x.soporte >= MIN_SOPORTE && x.tipo !== null;
      x.texto = global === null ? '' : textoRegla(x, global);
      return x;
    });
    // Si un par cubre exactamente los mismos pedidos que una regla más simple, se queda la simple.
    todas.sort(function (a, b) { return a.claves.length - b.claves.length || b.soporte - a.soporte; });
    var vistas = {};
    var unicas = todas.filter(function (x) {
      var firma = x.ids.slice().sort().join(',');
      if (vistas[firma]) return false;
      vistas[firma] = true; return true;
    });
    var validas = unicas.filter(function (x) { return x.valida; });
    var riesgo = validas.filter(function (x) { return x.tipo === 'riesgo'; }).sort(function (a, b) { return b.puntaje - a.puntaje; });
    var seguras = validas.filter(function (x) { return x.tipo === 'segura'; }).sort(function (a, b) { return a.puntaje - b.puntaje; });
    var preliminares = unicas.filter(function (x) {
      return !x.valida && x.soporte >= MIN_PRELIM && x.soporte < MIN_SOPORTE && x.tipo === 'riesgo';
    }).sort(function (a, b) { return b.soporte - a.soporte || b.puntaje - a.puntaje; }).slice(0, 5);
    var maxSoporte = unicas.reduce(function (m, x) { return Math.max(m, x.claves.length === 2 ? x.soporte : 0); }, 0);
    return { n: n, fracasos: fr, novedades: nov, global: global, anulados: anulados, parciales: parciales, combos: combos,
      riesgo: riesgo, seguras: seguras, preliminares: preliminares, maxSoporte: maxSoporte };
  }

  function cumple(attrs, regla) {
    return regla.claves.every(function (c) { return attrs[c.k] === c.v; });
  }
  function activoAplicable(o) {
    return o && o.current && !o.historico && !o.current.is_final && APLICA_A.indexOf(o.current.base_state) >= 0;
  }
  // Para cada pedido activo, la regla de riesgo de mayor puntaje que cumple (si hay).
  function aplica(lista, m) {
    var out = [];
    if (!m.riesgo.length) return out;
    (lista || []).forEach(function (o) {
      if (!activoAplicable(o)) return;
      var attrs = atributosDe(o, false);
      var reglas = m.riesgo.filter(function (r) { return cumple(attrs, r); });
      if (reglas.length) out.push({ o: o, attrs: attrs, reglas: reglas, regla: reglas[0] });
    });
    return out;
  }

  // ------------------------------------------------------------------ marcas en vivo
  function marcas(entrada) {
    var lista = (entrada && entrada.lista) || [];
    var m = mina(lista);
    return aplica(lista, m).map(function (a) {
      return {
        order_id: a.o.order_id, flag: 'en_riesgo', reason_code: 'REGLA_RIESGO_HISTORICO', severity: 2,
        detail: { regla: a.regla.texto, tasa: Math.round(a.regla.tasa * 1000) / 1000, global: Math.round(m.global * 1000) / 1000, soporte: a.regla.soporte }
      };
    });
  }

  // ------------------------------------------------------------------ acciones sugeridas
  // Mejor transportadora alternativa en el mismo departamento, solo si tiene soporte suficiente.
  function alternativa(m, carrier, depto, tasaActual) {
    var mejor = null;
    Object.keys(m.combos).forEach(function (k) {
      var x = m.combos[k];
      if (x.claves.length !== 2 || x.claves[0].k !== 'carrier' || x.claves[1].k !== 'depto') return;
      if (x.claves[1].v !== depto || x.claves[0].v === carrier || x.soporte < MIN_SOPORTE || x.tasa >= tasaActual) return;
      if (!mejor || x.tasa < mejor.tasa || (x.tasa === mejor.tasa && x.soporte > mejor.soporte)) mejor = x;
    });
    return mejor;
  }
  function tiene(regla, k) { return regla.claves.some(function (c) { return c.k === k; }); }
  function accion(a, m) {
    var o = a.o, r = a.regla, prod = o.product_summary ? ' (' + o.product_summary + ')' : '';
    if (o.current.base_state !== 'pre_despacho') {
      return { tipo: 'WhatsApp', titulo: 'Ya salió: confirmar por WhatsApp que el comprador va a estar para recibirlo',
        msg: 'Hola, soy de la tienda. Tu pedido' + prod + ' ya va en camino' + (o.carrier ? ' con ' + o.carrier : '') + '. ¿Me confirmas que vas a estar disponible para recibirlo en la dirección que nos diste?' };
    }
    var nota = '';
    if (tiene(r, 'carrier')) {
      var alt = o.dest_department ? alternativa(m, o.carrier, o.dest_department, r.tasa) : null;
      if (alt) {
        return { tipo: 'Transportadora', titulo: 'Cambiar a ' + alt.claves[0].v + ': en ' + o.dest_department + ' ' + alt.fracasos + ' de ' + alt.soporte + ' terminaron mal (' + pct(alt.tasa) + ')', msg: null };
      }
      nota = 'Ninguna otra transportadora tiene ' + MIN_SOPORTE + ' pedidos cerrados en ' + (o.dest_department || 'este departamento') + ' para sugerir un cambio. ';
    }
    if (tiene(r, 'valor') || tiene(r, 'pago')) {
      return { tipo: 'Anticipo', titulo: nota + 'Pedir anticipo antes de despachar',
        msg: 'Hola, soy de la tienda. Para despachar tu pedido' + prod + ' te pedimos un anticipo que se descuenta del total. ¿Te envío los datos para el pago?' };
    }
    return { tipo: 'WhatsApp', titulo: nota + 'Confirmar por WhatsApp antes del despacho',
      msg: 'Hola, soy de la tienda. Antes de despachar tu pedido' + prod + ' queremos confirmar: ¿la dirección es correcta y vas a estar disponible para recibirlo?' };
  }

  // ------------------------------------------------------------------ dibujo
  var CSS = '<style>' +
    '[data-modulo="I"] h3{font-family:var(--display);font-size:var(--fs-h3);margin:26px 0 6px}' +
    '[data-modulo="I"] .i-resumen{display:flex;flex-wrap:wrap;gap:8px 22px;margin:8px 0 4px}' +
    '[data-modulo="I"] .i-resumen b{font-family:var(--display);font-size:var(--fs-h2);display:block}' +
    '[data-modulo="I"] .i-aviso{border-left:3px solid var(--warn);background:var(--warn-soft);padding:10px 12px;margin:12px 0;font-size:var(--fs-body);max-width:80ch}' +
    '[data-modulo="I"] .i-r{color:var(--crit)}[data-modulo="I"] .i-s{color:var(--ok)}' +
    '[data-modulo="I"] .i-prelim{border:1px dashed var(--line);border-radius:3px;padding:6px 12px;margin:6px 0;max-width:80ch;font-size:var(--fs-body)}' +
    '[data-modulo="I"] details{margin-top:6px}[data-modulo="I"] summary{cursor:pointer;font-size:var(--fs-small);color:var(--accent)}' +
    '[data-modulo="I"] .i-claude{margin-top:10px;white-space:pre-wrap;max-width:80ch}' +
    '</style>';
  var estado = { sample: null, pidiendo: false, respuesta: '', error: '', seccion: null, ctx: null };

  function tablaReglas(reglas, u, clase) {
    return '<div class="tablewrap"><table><thead><tr><th>Regla</th><th>Casos</th><th>Terminaron mal</th><th>Frente al promedio</th></tr></thead><tbody>' +
      reglas.map(function (r) {
        var poco = r.tipo === 'riesgo' && r.fracasos < 2 ? '<span class="sub2">pocos datos: se apoya en 1 solo pedido que terminó mal</span>' : '';
        return '<tr><td data-label="Regla">' + u.esc(r.texto) + poco + '</td>' +
          '<td data-label="Casos" class="num">' + u.esc(r.soporte) + '</td>' +
          '<td data-label="Terminaron mal" class="num">' + u.esc(r.fracasos) + (r.novedades ? '<span class="sub2">' + u.esc(r.novedades) + ' con novedad</span>' : '') + '</td>' +
          '<td data-label="Frente al promedio" class="num ' + clase + '">' + u.esc(r.lift.toFixed(1).replace('.', ',')) + ' ×</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function dibuja(seccion, ctx) {
    var u = ctx.util, m = mina(ctx.pedidos), apl = aplica(ctx.pedidos, m), h = [CSS];
    h.push('<p class="hint">Reglas sacadas de tus propios pedidos cerrados. Una regla vale si tiene al menos ' + MIN_SOPORTE +
      ' pedidos y su tasa de fracaso es 1,5 veces el promedio o más (de riesgo) o la mitad o menos (segura). Fracaso = devolución, perdido o pasó por novedad.</p>');
    if (!m.n) {
      h.push('<p class="vacio">Todavía no hay pedidos cerrados (entregados, devueltos o perdidos). Las reglas aparecen cuando haya historial.</p>');
      seccion.innerHTML = h.join(''); return;
    }
    h.push('<div class="i-resumen">' +
      '<span><b>' + u.esc(m.n) + '</b><span class="label">pedidos cerrados</span></span>' +
      '<span><b>' + u.esc(m.fracasos) + '</b><span class="label">terminaron mal' + (m.novedades ? ' (' + u.esc(m.novedades) + ' tuvo novedad)' : '') + '</span></span>' +
      '<span><b>' + u.esc(pct(m.global)) + '</b><span class="label">promedio de fracaso</span></span>' +
      '<span><b>' + u.esc(m.riesgo.length + m.seguras.length) + '</b><span class="label">reglas válidas</span></span></div>');
    if (m.anulados) h.push('<p class="nota">' + u.esc(m.anulados) + ' pedido(s) anulados no cuentan: no llegaron a probar la ruta.</p>');
    if (m.parciales) h.push('<p class="nota">' + u.esc(m.parciales) + ' pedido(s) cerrados tienen historial incompleto: si pasaron por novedad, puede no verse.</p>');
    if (!m.fracasos) {
      h.push('<div class="i-aviso">Ningún pedido cerrado terminó mal, así que no hay contra qué comparar: no se pueden sacar reglas de riesgo todavía.</div>');
    } else if (m.n < 30) {
      h.push('<div class="i-aviso">Pocos datos: ' + u.esc(m.n) + ' pedidos cerrados y ' + u.esc(m.fracasos) + ' que terminaron mal. Toma las reglas como indicios, no como certezas.</div>');
    }

    // Aplicación hoy
    h.push('<h3>Pedidos de hoy que cumplen una regla de riesgo</h3>');
    if (!m.riesgo.length) {
      h.push('<p class="vacio">Sin reglas de riesgo válidas, no hay pedidos que marcar.</p>');
    } else if (!apl.length) {
      h.push('<p class="vacio">Ningún pedido en pre-despacho o en ruta cumple una regla de riesgo.</p>');
    } else {
      h.push('<div class="tablewrap"><table><thead><tr><th>Pedido</th><th>Estado</th><th>Destino</th><th>Regla que cumple</th><th>Acción sugerida</th><th>Valor</th></tr></thead><tbody>');
      apl.forEach(function (a) {
        var o = a.o, ac = accion(a, m);
        h.push('<tr><td data-label="Pedido"><button type="button" class="mini" data-i-abrir="' + u.esc(o.order_id) + '">#' + u.esc(o.order_id) + '</button><span class="sub2">' + u.esc(o.carrier || '—') + '</span></td>' +
          '<td data-label="Estado">' + u.pillBase(o.current.base_state) + '<span class="sub2">' + u.esc(o.current.raw_status) + '</span></td>' +
          '<td data-label="Destino">' + u.esc(o.dest_city || '—') + '<span class="sub2">' + u.esc(o.dest_department || '') + '</span></td>' +
          '<td data-label="Regla que cumple">' + u.esc(a.regla.texto) + (a.reglas.length > 1 ? '<span class="sub2">y ' + u.esc(a.reglas.length - 1) + ' regla(s) más</span>' : '') + '</td>' +
          '<td data-label="Acción sugerida"><span class="tag">' + u.esc(ac.tipo) + '</span> ' + u.esc(ac.titulo) +
          (ac.msg ? '<details><summary>Mensaje</summary><div class="msgbox"><span class="label">Mensaje para el comprador</span><p>' + u.esc(ac.msg) + '</p><button class="copy" type="button">Copiar mensaje</button></div></details>' : '') + '</td>' +
          '<td data-label="Valor" class="num"><span class="valor">' + u.esc(u.plata(o.total)) + '</span></td></tr>');
      });
      h.push('</tbody></table></div><p class="nota">La torre recomienda; el cambio se hace en Dropi o en tu canal de WhatsApp.</p>');
    }

    // Reglas
    if (m.riesgo.length) { h.push('<h3 class="i-r">Reglas de riesgo</h3>'); h.push(tablaReglas(m.riesgo, u, 'i-r')); }
    if (m.seguras.length) { h.push('<h3 class="i-s">Combinaciones seguras</h3>'); h.push(tablaReglas(m.seguras, u, 'i-s')); }
    if (!m.riesgo.length && !m.seguras.length) {
      h.push('<div class="i-aviso">Aún no hay reglas válidas: se necesitan al menos ' + MIN_SOPORTE + ' pedidos cerrados por combinación; hoy hay ' +
        u.esc(m.n) + ' pedidos cerrados y la combinación de dos atributos más grande tiene ' + u.esc(m.maxSoporte) + '.</div>');
    }
    if (m.preliminares.length) {
      h.push('<h3>En observación <span class="tag">preliminar</span></h3><p class="nota">Combinaciones que terminan mal más que el promedio pero tienen menos de ' + MIN_SOPORTE + ' pedidos. No marcan pedidos.</p>');
      m.preliminares.forEach(function (r) { h.push('<div class="i-prelim"><span class="tag">preliminar</span> ' + u.esc(r.texto) + '</div>'); });
    }

    // Explicar con Claude (solo si la página tiene la capacidad sample)
    if (estado.sample && (m.riesgo.length || m.seguras.length || m.preliminares.length)) {
      h.push('<h3>Explicación</h3><button type="button" class="mini" data-i-claude' + (estado.pidiendo ? ' disabled' : '') + '>' + (estado.pidiendo ? 'Pensando…' : 'Explicar con Claude') + '</button>');
      h.push('<div class="i-claude msgbox"' + (estado.respuesta || estado.error ? '' : ' hidden') + '></div>');
    }
    seccion.innerHTML = h.join('');
    var caja = seccion.querySelector('.i-claude');
    if (caja) caja.textContent = estado.error || estado.respuesta;
  }

  function pideClaude() {
    var ctx = estado.ctx, m = mina(ctx.pedidos);
    var lineas = [].concat(
      m.riesgo.map(function (r) { return '- Riesgo: ' + r.texto; }),
      m.seguras.map(function (r) { return '- Segura: ' + r.texto; }),
      m.preliminares.map(function (r) { return '- Preliminar (menos de ' + MIN_SOPORTE + ' casos): ' + r.texto; }));
    var prompt = 'Eres analista de logística de una tienda de dropshipping en Colombia. Con base SOLO en estas reglas sacadas del historial (' +
      m.n + ' pedidos cerrados, ' + m.fracasos + ' terminaron mal), explica en español de Colombia, en 4 a 6 frases cortas y sin inventar cifras, ' +
      'qué deberían hacer antes de despachar y qué tan confiables son las reglas dado el número de casos.\n' + lineas.join('\n');
    estado.pidiendo = true; estado.respuesta = ''; estado.error = '';
    dibuja(estado.seccion, ctx);
    estado.sample(prompt, {
      modelTier: 'quick',
      onText: function (p) { estado.respuesta = p.text; var c = estado.seccion.querySelector('.i-claude'); if (c) { c.hidden = false; c.textContent = p.text; } }
    }).then(function (res) {
      estado.respuesta = (res && res.text) || estado.respuesta;
    }, function (err) {
      if (err && err.code === 'not_granted') { estado.sample = null; return; }
      estado.error = err && err.code === 'rate_limited' ? 'Claude está ocupado. Intenta en un rato.' : 'No se pudo obtener la explicación.';
    }).then(function () { estado.pidiendo = false; dibuja(estado.seccion, estado.ctx); });
  }

  window.TorreModulos.registrar({
    id: 'I',
    modulo: 'reglas',
    version: '1.0.0',
    motivos: { REGLA_RIESGO_HISTORICO: 'Cumple una regla de riesgo de tu historial' },
    marcas: marcas,
    montar: function (seccion, ctx) {
      estado.seccion = seccion; estado.ctx = ctx;
      seccion.addEventListener('click', function (e) {
        var b = e.target.closest('[data-i-abrir]');
        if (b) { estado.ctx.abrirPedido(b.getAttribute('data-i-abrir')); return; }
        if (e.target.closest('[data-i-claude]') && estado.sample && !estado.pidiendo) pideClaude();
      });
      if (window.claude && typeof window.claude.use === 'function') {
        Promise.resolve(window.claude.use('sample')).then(function (s) {
          if (typeof s === 'function') { estado.sample = s; dibuja(estado.seccion, estado.ctx); }
        }, function () {});
      }
    },
    actualizar: function (seccion, ctx) {
      estado.seccion = seccion; estado.ctx = ctx;
      dibuja(seccion, ctx);
    },
    _interno: { mina: mina, aplica: aplica, accion: accion, resultado: resultado, atributosDe: atributosDe }
  });
})();
