import json, random
from datetime import datetime, timedelta, timezone

random.seed(7)
TZ = timezone(timedelta(hours=-5))
REF = datetime(2026, 12, 13, 0, 0, tzinfo=TZ)

def iso(d): return d.isoformat(timespec='minutes')

CADENAS = {
  'Envia': ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA', 'DESPACHADA', 'EN TRANSITO', 'EN BODEGA DESTINO', 'EN REPARTO', 'ENTREGADA'],
  'Coordinadora': ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA', 'A RECIBIR POR COORDINADORA', 'EN TERMINAL ORIGEN', 'EN TRANSPORTE', 'EN TERMINAL DESTINO', 'EN REPARTO', 'ENTREGADA'],
  'Interrapidisimo': ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA', 'ENVÍO ADMITIDO', 'INGRESADO A BODEGA', 'VIAJANDO EN RUTA NACIONAL', 'EN DISTRIBUCIÓN URBANA', 'ENTREGA EXITOSA'],
  'Domina': ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA', 'EN PROCESO', 'CARGADO EN BASE', 'TRANSPORTE NACIONAL', 'BODEGA DESTINO', 'ASIGNADO A COURIER', 'DESPACHO EFECTIVO'],
  'Veloces': ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA', 'RECOLECCION', 'RECOGIDO', 'EN TRANSITO', 'BODEGA DESTINO', 'EN RUTA', 'ENTREGADO'],
}

def historia(carrier, inicio, prefijo_hasta, final_raw, final_hace_h, pre_h=20):
    """Construye la cadena del carrier hasta el índice prefijo_hasta (exclusivo)
    y agrega el estado final, que entra final_hace_h horas antes de REF."""
    cad = CADENAS[carrier][:prefijo_hasta]
    fin = REF - timedelta(hours=final_hace_h)
    n = len(cad)
    total = (fin - inicio).total_seconds() / 3600
    # 3 primeros estados = pre_despacho (pre_h horas en total), el resto reparte el tiempo
    pasos = []
    t = inicio
    for i, raw in enumerate(cad):
        pasos.append({'at': iso(t), 'raw_status': raw})
        if i < 2: t += timedelta(hours=pre_h * 0.3)
        elif i == 2: t += timedelta(hours=pre_h * 0.4)
        else:
            resto = n - 3
            t += timedelta(hours=max(1.0, (total - pre_h) / max(1, resto)))
    pasos.append({'at': iso(fin), 'raw_status': final_raw})
    return pasos

PEDIDOS = [
  # id, carrier, dept, city, total, nombre, tel, dir, producto, prefijo, final, horas_en_estado, dias_desde_creacion, huella
  ('93211042', 'Envia', 'Cundinamarca', 'Bogota D.C.', 219800, 'Comprador Dos', '3012347390', 'Carrera 7 #45-12', 'Maleta Manos Libre x2', 6, 'NOVEDAD', 30, 6, (88, 5, 'Critica', 'Frecuente')),
  ('93204655', 'Interrapidisimo', 'Atlantico', 'Soledad', 149900, 'Comprador Cuatro', '3034564821', 'Calle 30 #8-21', 'Brazalete Pulsera Capibara x3', 7, 'PARA NUEVO INTENTO ENTREGA', 4, 5, (15, 70, 'Probable', 'Frecuente')),
  ('93198771', 'Domina', 'Putumayo', 'Puerto Asis', 189900, 'Comprador Tres', '3023451265', 'Barrio Centro, casa 14', 'Maleta Manos Libre x1', 6, 'NO SE CUBRE LA ZONA', 10, 6, (12, 80, 'Confiable', 'Esporadico')),
  ('93207913', 'Coordinadora', 'Valle del Cauca', 'Cali', 259800, 'Comprador Uno', '3001236648', 'Calle 10 #20-30', 'Reloj Q12 para Ninos x2', 7, 'CERRADO POR INCIDENCIA, VER CAUSA', 100, 10, None),
  ('93215588', 'Domina', 'Antioquia', 'Medellin', 99900, 'Comprador Ocho', '3078900514', 'Carrera 70 #44-16', 'Maleta Manos Libre x1', 6, 'PROBLEMAS DE ORDEN PUBLICO', 8, 5, (50, 22, 'Critica', 'Frecuente')),
  ('93189336', 'Interrapidisimo', 'Santander', 'Bucaramanga', 129900, 'Comprador Seis', '3056789077', 'Calle 56 #19-40', 'Brazalete Pulsera Capibara x2', 6, 'RECLAME EN OFICINA', 96, 9, None),
  ('93176452', 'Coordinadora', 'Valle del Cauca', 'Cali', 84900, 'Comprador Siete', '3067895903', 'Transversal 9 #3-18', 'Brazalete Pulsera Capibara x1', 7, 'EN PUNTO DROOP', 24, 6, None),
  ('93231882', 'Envia', 'Valle del Cauca', 'Cali', 159900, 'Comprador Once', '3101233344', 'Avenida 6 #23-40', 'Reloj Q12 para Ninos x1', 6, 'EN REPARTO', 6, 4, None),
  ('93220104', 'Envia', 'Meta', 'Villavicencio', 174900, 'Comprador Cinco', '3045673182', 'Carrera 40 #12-05 apto', 'Maleta Manos Libre x1', 5, 'SIN MOVIMIENTOS', 40, 6, None),
  ('93233590', 'Coordinadora', 'Valle del Cauca', 'Cali', 389900, 'Comprador Trece', '3123455566', 'Calle 5 #66-20', 'Reloj Q12 para Ninos x3', 5, 'EN TRANSPORTE', 130, 7, None),
  ('93232004', 'Interrapidisimo', 'Santander', 'Bucaramanga', 94900, 'Comprador Doce', '3112344455', 'Calle 36 #22-14', 'Brazalete Pulsera Capibara x1', 2, 'GUIA_GENERADA', 5, 1, None),
  ('93230011', 'Interrapidisimo', 'Cundinamarca', 'Bogota D.C.', 139900, 'Comprador Nueve', '3089011122', 'Calle 93 #11-30', 'Brazalete Pulsera Capibara x2', 7, 'ENTREGA EXITOSA', 20, 5, None),
  ('93230540', 'Envia', 'Antioquia', 'Medellin', 109900, 'Comprador Diez', '3090122233', 'Calle 10 sur #30-11', 'Maleta Manos Libre x1', 7, 'DEVOLUCION', 48, 9, None),
  ('93234401', 'Interrapidisimo', 'Atlantico', 'Barranquilla', 179900, 'Comprador Catorce', '3134566677', 'Carrera 46 #80-15', 'Reloj Q12 para Ninos x1', 6, 'EN INVESTIGACIÓN', 72, 9, None),
  ('93235012', 'Veloces', 'Risaralda', 'Pereira', 119900, 'Comprador Quince', '3145677788', 'Calle 19 #9-50', 'Maleta Manos Libre x1', 6, 'EN VALIDACION DE RUTA', 30, 5, None),
]

pedidos = []
for (oid, car, dep, city, tot, nom, tel, dire, prod, pref, fin, hes, dias, hu) in PEDIDOS:
    inicio = REF - timedelta(days=dias)
    h = historia(car, inicio, pref, fin, hes)
    p = {'order_id': oid, 'carrier': car, 'tracking_code': '24' + oid[-8:] + '17', 'dest_city': city, 'dest_department': dep,
         'total': tot, 'payment_method': 'CON RECAUDO', 'customer_name': nom, 'customer_phone': tel, 'address': dire,
         'product_summary': prod, 'created_at': h[0]['at'], 'history': h}
    if hu: p['huella'] = {'return_probability': hu[0], 'delivery_probability': hu[1], 'risk_label': hu[2], 'buyer_type': hu[3]}
    pedidos.append(p)

# Históricos entregados: alimentan los tiempos normales por ruta.
RUTAS_H = [
  ('Envia', 'Cundinamarca', 'Bogota D.C.', 5, (40, 70)),
  ('Coordinadora', 'Valle del Cauca', 'Cali', 5, (55, 85)),
  ('Interrapidisimo', 'Santander', 'Bucaramanga', 5, (45, 75)),
  ('Envia', 'Antioquia', 'Medellin', 3, (35, 60)),
  ('Domina', 'Atlantico', 'Barranquilla', 2, (50, 80)),
]
historicos = []
n = 0
for car, dep, city, cnt, (lo, hi) in RUTAS_H:
    for i in range(cnt):
        n += 1
        cad = CADENAS[car]
        inicio = REF - timedelta(days=random.randint(14, 40), hours=random.randint(0, 23))
        pre = random.uniform(14, 30)
        ruta_h = random.uniform(lo, hi)
        t = inicio
        hist = []
        for j, raw in enumerate(cad):
            hist.append({'at': iso(t), 'raw_status': raw})
            if j < 2: t += timedelta(hours=pre * 0.3)
            elif j == 2: t += timedelta(hours=pre * 0.4)
            elif j < len(cad) - 1: t += timedelta(hours=ruta_h / (len(cad) - 4))
        oid = str(93100000 + n)
        historicos.append({'order_id': oid, 'carrier': car, 'tracking_code': '23' + oid[-8:] + '09', 'dest_city': city,
                           'dest_department': dep, 'total': random.choice([89900, 109900, 129900, 149900, 169900]),
                           'payment_method': 'CON RECAUDO', 'customer_name': 'Histórico %d' % n,
                           'customer_phone': '31%08d' % (n * 7311), 'address': 'Dirección simulada %d' % n,
                           'product_summary': 'Producto simulado x1', 'created_at': hist[0]['at'], 'history': hist})

pasos = [
  {'nombre': 'Paso 1', 'cambios': [
    {'order_id': '93231882', 'raw_status': 'ENTREGADA'},
    {'order_id': '93204655', 'raw_status': 'EN DISTRIBUCIÓN URBANA'},
    {'order_id': '93232004', 'raw_status': 'ENVÍO ADMITIDO'}]},
  {'nombre': 'Paso 2', 'cambios': [
    {'order_id': '93211042', 'raw_status': 'NOVEDAD SOLUCIONADA'},
    {'order_id': '93176452', 'raw_status': 'ENTREGADA'}]},
  {'nombre': 'Paso 3', 'cambios': [
    {'order_id': '93189336', 'raw_status': 'DEVOLUCIÓN POR CONFIRMACIÓN DEL CLIENTE'},
    {'order_id': '93207913', 'raw_status': 'DEVOLUCION'},
    {'order_id': '93234401', 'raw_status': 'INDEMNIZADA POR DROPI'}]},
  {'nombre': 'Paso 4 (sin cambios)', 'cambios': []},
]

esc = {
  '_nota': 'Datos simulados para el demo. Nombres, teléfonos, direcciones y guías son inventados. Fechas relativas al 13-dic-2026 00:00 (-05:00).',
  'referencia': iso(REF),
  'pedidos': pedidos, 'historicos': historicos, 'pasos': pasos,
  'unmapped_sugerencias': {
    'VELOCES__EN-VALIDACION-DE-RUTA': {'base_state': 'en_ruta', 'subtype': None,
      'justificacion': 'Por el nombre parece una verificación interna de la ruta antes del reparto; el paquete sigue con la transportadora.'}
  }
}
json.dump(esc, open('mock-escenario.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(pedidos), len(historicos))
