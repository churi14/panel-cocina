"use client";
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, Plus, Trash2, Download, RotateCcw } from 'lucide-react';
import { formatNumero, formatPlata } from '../format';
import HopeSwitch from '../HopeSwitch';
import { PrecioInput, fmtQty, hoyISO, useCostosFijos, type DatosCostos, type FilaFijo } from './shared';
import {
  CLAVE_VENTA, categoriaProducto, costoProducto, crearResolver, norm,
  type RecetaFudoRow, type ResultadoProducto,
} from './engine';

// ─────────────────────────────────────────────────────────────────────────────
// Planilla: todos los productos con costo de receta, costos fijos prorrateados, precio de venta y margen.
// Los costos fijos (servicios y sueldos) se cargan acá y se reparten en partes iguales por unidad vendida.
// El precio de venta de esta pantalla es un simulador: no cambia el precio guardado en Costos ni en Fudo.
// ─────────────────────────────────────────────────────────────────────────────

const bonito = (n: string) => n.replace(/\.$/, '').replace(/\b\p{L}/gu, c => c.toUpperCase());
type Cat = 'Todos' | 'Lomitos' | 'Burgers' | 'Milanesas' | 'Sánguches' | 'Promos';
type Orden = 'nombre' | 'margen_asc' | 'margen_desc';
const nuevoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function BloqueFijos({ titulo, tipo, filas, guardar, borrar, placeholder }: {
  titulo: string; tipo: 'servicio' | 'sueldo'; filas: FilaFijo[]; placeholder: string;
  guardar: (f: FilaFijo) => void; borrar: (id: string) => void;
}) {
  const propias = filas.filter(f => f.tipo === tipo);
  const total = propias.reduce((s, f) => s + f.monto, 0);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-black text-slate-400 uppercase">{titulo}</p>
        <p className="text-sm font-black text-white">{formatPlata(total)}</p>
      </div>
      {propias.map(f => (
        <div key={f.id} className="flex items-center gap-2">
          <input defaultValue={f.nombre} placeholder={placeholder}
            onBlur={e => { if (e.target.value !== f.nombre) guardar({ ...f, nombre: e.target.value }); }}
            className="flex-1 min-w-0 bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-sm outline-none focus:border-blue-500" />
          <PrecioInput valor={f.monto} ancho="w-28" onCommit={v => guardar({ ...f, monto: v ?? 0 })} />
          <button type="button" onClick={() => borrar(f.id)} title="Quitar" className="p-1.5 text-slate-500 hover:text-red-400"><Trash2 size={15} /></button>
        </div>
      ))}
      <button type="button" onClick={() => guardar({ id: nuevoId(), tipo, nombre: '', monto: 0 })}
        className="inline-flex items-center gap-1.5 text-xs font-black text-blue-400 hover:text-blue-300"><Plus size={14} />Agregar</button>
    </div>
  );
}

export default function CostosPlanilla({ datos }: { datos: DatosCostos }) {
  const { precios, stockRows, recetasFudo, cargado } = datos;
  const fijos = useCostosFijos();
  const [cat, setCat] = useState<Cat>('Todos');
  const [q, setQ] = useState('');
  const [orden, setOrden] = useState<Orden>('nombre');
  const [sumarFijos, setSumarFijos] = useState(true);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [simulado, setSimulado] = useState<Record<string, number>>({});   // precio de venta de prueba (solo en pantalla)
  const [preciosFudo, setPreciosFudo] = useState<Record<string, number>>({});
  const [msgFudo, setMsgFudo] = useState('');
  const [cargandoFudo, setCargandoFudo] = useState(false);
  const [mesesFudo, setMesesFudo] = useState<Record<string, number>>({});   // mes (AAAA-MM) → unidades vendidas
  const [sigPag, setSigPag] = useState(1);
  const [finFudo, setFinFudo] = useState(false);
  const [panelMeses, setPanelMeses] = useState(false);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  // Precios de venta de Fudo: se usan si el producto no tiene uno cargado a mano en Costos.
  useEffect(() => {
    fetch('/api/fudo?action=all_products').then(r => r.json()).then(j => {
      const m: Record<string, number> = {};
      (j.products ?? []).forEach((p: any) => { if (p.precio) m[norm(p.nombre)] = Number(p.precio); });
      setPreciosFudo(m);
    }).catch(() => { /* sin Fudo: queda solo lo cargado en Costos */ });
  }, []);

  const totalServicios = fijos.filas.filter(f => f.tipo === 'servicio').reduce((s, f) => s + f.monto, 0);
  const totalSueldos = fijos.filas.filter(f => f.tipo === 'sueldo').reduce((s, f) => s + f.monto, 0);
  const totalFijos = totalServicios + totalSueldos;
  const filaUnidades = fijos.filas.find(f => f.tipo === 'unidades');
  const unidades = filaUnidades?.monto ?? 0;
  const fijoPorUnidad = unidades > 0 ? totalFijos / unidades : 0;

  const guardarUnidades = (n: number) => fijos.guardar({ id: filaUnidades?.id ?? 'unidades', tipo: 'unidades', nombre: 'Unidades vendidas al mes', monto: n });

  // Lee ventas de Fudo de a 5 páginas (500 ventas c/u, de la más nueva a la más vieja) y suma las unidades por mes.
  const leerMeses = async () => {
    setCargandoFudo(true); setMsgFudo(''); setPanelMeses(true);
    try {
      const to = sigPag + 4;
      const j = await fetch(`/api/fudo?action=sales_items_monthly&from=${sigPag}&to=${to}`).then(r => r.json());
      const acum = { ...mesesFudo };
      Object.entries(j.porMes ?? {}).forEach(([m, prods]) => { acum[m] = (acum[m] ?? 0) + Object.values(prods as Record<string, number>).reduce((t, x) => t + x, 0); });
      setMesesFudo(acum); setSigPag(to + 1); setFinFudo(!!j.fin);
      const mesActual = hoyISO().slice(0, 7);
      const claves = Object.keys(acum).sort();
      const completos = claves.filter((m, i) => m < mesActual && !(i === 0 && !j.fin));
      if (completos.length) { setHasta(completos[completos.length - 1]); setDesde(completos[Math.max(0, completos.length - 3)]); }
    } catch { setMsgFudo('No se pudo leer Fudo. Probá de nuevo.'); }
    finally { setCargandoFudo(false); }
  };

  const mesActual = hoyISO().slice(0, 7);
  const listaMeses = useMemo(() => {
    const claves = Object.keys(mesesFudo).sort();
    return claves.map((m, i) => ({ m, n: mesesFudo[m], parcial: m >= mesActual || (i === 0 && !finFudo) }));
  }, [mesesFudo, finFudo, mesActual]);
  const elegibles = listaMeses.filter(x => !x.parcial);
  const enRango = elegibles.filter(x => x.m >= desde && x.m <= hasta);
  const promedio = enRango.length ? Math.round(enRango.reduce((t, x) => t + x.n, 0) / enRango.length) : 0;
  const nombreMes = (m: string) => { const [y, mm] = m.split('-'); return `${MESES[Number(mm) - 1]} ${y}`; };

  const productos = useMemo(() => {
    const resolver = crearResolver(stockRows, precios, datos.manoObra.vigente);
    const porProducto = new Map<string, RecetaFudoRow[]>();
    recetasFudo.forEach(r => porProducto.set(r.producto_fudo, [...(porProducto.get(r.producto_fudo) ?? []), r]));
    return [...porProducto.entries()].map(([nombre, rows]) => {
      const res: ResultadoProducto = costoProducto(rows, resolver);
      const k = norm(nombre);
      const ventaBase = precios[CLAVE_VENTA + k]?.precio ?? preciosFudo[k] ?? null;
      return { nombre, k, categoria: categoriaProducto(nombre), res, ventaBase };
    });
  }, [recetasFudo, stockRows, precios, datos.manoObra.vigente, preciosFudo]);

  const filas = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = productos
      .filter(p => cat === 'Todos' || p.categoria === cat)
      .filter(p => !t || p.nombre.toLowerCase().includes(t))
      .map(p => {
        const venta = simulado[p.k] ?? p.ventaBase;
        const fijo = sumarFijos ? fijoPorUnidad : 0;
        const costo = p.res.total + fijo;
        const margen = venta && p.res.total > 0 ? venta - costo : null;
        const pct = margen !== null && venta ? (margen / venta) * 100 : null;
        return { ...p, venta, fijo, costo, margen, pct };
      });
    if (orden === 'nombre') l.sort((a, b) => a.nombre.localeCompare(b.nombre));
    else l.sort((a, b) => (orden === 'margen_asc' ? 1 : -1) * ((a.pct ?? (orden === 'margen_asc' ? 1e9 : -1e9)) - (b.pct ?? (orden === 'margen_asc' ? 1e9 : -1e9))));
    return l;
  }, [productos, cat, q, orden, sumarFijos, fijoPorUnidad, simulado]);

  // Punto de equilibrio: fijos ÷ lo que deja en promedio un producto (venta − costo de receta). Promedio simple, es una referencia.
  const contribucion = useMemo(() => {
    const ok = productos.filter(p => p.ventaBase && !p.res.incompleto);
    return ok.length ? ok.reduce((s, p) => s + ((simulado[p.k] ?? p.ventaBase!) - p.res.total), 0) / ok.length : 0;
  }, [productos, simulado]);
  const equilibrio = contribucion > 0 && totalFijos > 0 ? Math.ceil(totalFijos / contribucion) : null;

  const exportarCSV = () => {
    const celda = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const cab = ['Producto', 'Categoría', 'Costo receta', 'Costo fijo', 'Costo total', 'Precio venta', 'Margen $', 'Margen %', 'Faltan precios'];
    const lineas = filas.map(p => [bonito(p.nombre), p.categoria, Math.round(p.res.total), Math.round(p.fijo), Math.round(p.costo), p.venta ?? '', p.margen !== null ? Math.round(p.margen) : '', p.pct !== null ? p.pct.toFixed(1) : '', p.res.incompleto ? p.res.faltan : 0]);
    const csv = '﻿' + [cab, ...lineas].map(r => r.map(celda).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `planilla-costos-${hoyISO()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  if (!cargado || fijos.modo === 'cargando') return <p className="text-center text-slate-500 font-bold py-16">Cargando planilla…</p>;

  const colorPct = (p: number | null, parcial: boolean) => p === null || parcial ? 'bg-slate-800 text-slate-500' : p >= 50 ? 'bg-green-500/15 text-green-400' : p >= 30 ? 'bg-amber-500/15 text-amber-400' : 'bg-red-500/15 text-red-400';

  return (
    <div className="space-y-5">
      {fijos.modo === 'local' && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-3">
          Los costos fijos se guardan <strong>solo en este navegador</strong>. Para guardarlos para todos, corré el SQL
          <code className="mx-1 px-1.5 py-0.5 rounded bg-slate-800 text-amber-200">sql/20261205_costos_fijos.sql</code> en Supabase.
        </p>
      )}

      {/* Costos fijos del mes */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
        <p className="font-black text-white">Costos fijos del mes</p>
        <div className="grid md:grid-cols-2 gap-6">
          <BloqueFijos titulo="Servicios" tipo="servicio" placeholder="Luz, gas, alquiler, internet…" filas={fijos.filas} guardar={fijos.guardar} borrar={fijos.borrar} />
          <BloqueFijos titulo="Sueldos" tipo="sueldo" placeholder="Nombre o puesto" filas={fijos.filas} guardar={fijos.guardar} borrar={fijos.borrar} />
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-slate-800 pt-4">
          <label className="block">
            <span className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Unidades que se venden al mes</span>
            <PrecioInput valor={unidades || null} ancho="w-32" onCommit={v => guardarUnidades(v ?? 0)} />
          </label>
          <button type="button" onClick={panelMeses ? () => setPanelMeses(false) : leerMeses} disabled={cargandoFudo}
            className="inline-flex items-center gap-1.5 px-3 py-2 hp-glass font-black text-xs disabled:opacity-50"><Download size={14} />{cargandoFudo ? 'Leyendo Fudo…' : panelMeses ? 'Cerrar' : 'Traer de Fudo'}</button>
          {msgFudo && <p className="text-xs text-red-400 basis-full">{msgFudo}</p>}
          {panelMeses && listaMeses.length > 0 && (
            <div className="basis-full bg-slate-800/50 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-400">
                <label className="flex items-center gap-2">Desde
                  <select value={desde} onChange={e => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(e.target.value); }} className="py-1.5 px-2 rounded-lg border border-slate-700 bg-slate-800 text-white">
                    {elegibles.map(x => <option key={x.m} value={x.m}>{nombreMes(x.m)}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2">Hasta
                  <select value={hasta} onChange={e => { setHasta(e.target.value); if (e.target.value < desde) setDesde(e.target.value); }} className="py-1.5 px-2 rounded-lg border border-slate-700 bg-slate-800 text-white">
                    {elegibles.map(x => <option key={x.m} value={x.m}>{nombreMes(x.m)}</option>)}
                  </select>
                </label>
                {!finFudo && <button type="button" onClick={leerMeses} disabled={cargandoFudo} className="text-blue-400 hover:text-blue-300 font-black disabled:opacity-50">Leer meses anteriores</button>}
              </div>
              <ul className="text-sm space-y-1">
                {[...listaMeses].reverse().map(x => {
                  const dentro = !x.parcial && x.m >= desde && x.m <= hasta;
                  return (
                    <li key={x.m} className={`flex justify-between gap-3 ${dentro ? 'text-white' : 'text-slate-500'}`}>
                      <span>{nombreMes(x.m)}{x.m >= mesActual ? ' · en curso' : x.parcial ? ' · incompleto' : ''}</span>
                      <span className="font-black">{formatNumero(x.n, 0)} u</span>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 pt-3">
                <p className="text-sm text-slate-300">Promedio de {enRango.length} {enRango.length === 1 ? 'mes' : 'meses'}: <strong className="text-white">{formatNumero(promedio, 0)} unidades por mes</strong></p>
                <button type="button" disabled={!promedio} onClick={() => { guardarUnidades(promedio); setPanelMeses(false); }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-black rounded-xl text-sm disabled:opacity-40">Usar este promedio</button>
              </div>
            </div>
          )}
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="bg-slate-800/60 rounded-xl p-3"><p className="text-[10px] text-slate-500 uppercase font-bold">Fijos totales</p><p className="text-xl font-black text-white">{formatPlata(totalFijos)}</p></div>
          <div className="bg-slate-800/60 rounded-xl p-3"><p className="text-[10px] text-slate-500 uppercase font-bold">Fijo por unidad vendida</p><p className="text-xl font-black text-white">{unidades > 0 ? formatPlata(fijoPorUnidad) : '—'}</p></div>
          <div className="bg-slate-800/60 rounded-xl p-3"><p className="text-[10px] text-slate-500 uppercase font-bold">Punto de equilibrio</p><p className="text-xl font-black text-white">{equilibrio ? `${formatNumero(equilibrio, 0)} u/mes` : '—'}</p></div>
        </div>
        <p className="text-[11px] text-slate-500">El fijo por unidad es el total dividido las unidades vendidas: el mismo monto para todos los productos. El punto de equilibrio usa lo que deja en promedio un producto sobre su costo de receta.</p>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <HopeSwitch fit name="planilla-cat"
          options={(['Todos', 'Lomitos', 'Burgers', 'Milanesas', 'Sánguches', 'Promos'] as Cat[]).map(c => ({ id: c, label: c }))}
          value={cat} onChange={setCat} />
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar producto…"
            className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-700 bg-slate-800 text-white outline-none focus:border-blue-500" />
        </div>
        <select value={orden} onChange={e => setOrden(e.target.value as Orden)}
          className="py-2.5 px-3 text-sm rounded-xl border border-slate-700 bg-slate-800 text-white outline-none">
          <option value="nombre">Orden: nombre</option>
          <option value="margen_asc">Orden: menor margen primero</option>
          <option value="margen_desc">Orden: mayor margen primero</option>
        </select>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer select-none">
          <input type="checkbox" checked={sumarFijos} onChange={e => setSumarFijos(e.target.checked)} className="accent-blue-500" />
          Sumar costos fijos
        </label>
        <button type="button" onClick={exportarCSV} className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-black text-slate-300 hover:text-white border border-slate-700 rounded-xl"><Download size={14} />Exportar a Excel</button>
      </div>

      {/* Tabla */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[1fr_6.5rem_6rem_6.5rem_8rem_6rem] gap-3 px-5 py-3 bg-slate-800/50 text-slate-500 text-xs uppercase font-bold">
            <span>Producto</span><span className="text-right">Receta</span><span className="text-right">Fijo</span><span className="text-right">Costo total</span>
            <span className="text-right">Venta</span><span className="text-right">Margen</span>
          </div>
          {filas.length === 0 && <p className="px-5 py-12 text-center text-slate-500 font-bold">Nada para mostrar</p>}
          <div className="divide-y divide-slate-800">
            {filas.map(p => {
              const open = abierto === p.nombre;
              const cambiado = p.k in simulado;
              return (
                <div key={p.nombre}>
                  <div className="grid grid-cols-[1fr_6.5rem_6rem_6.5rem_8rem_6rem] gap-3 items-center px-5 py-2.5 hover:bg-slate-800/30">
                    <button onClick={() => setAbierto(open ? null : p.nombre)} className="flex items-center gap-2 text-left min-w-0">
                      <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
                      <span className="min-w-0">
                        <span className="block font-bold text-white truncate">{bonito(p.nombre)}</span>
                        <span className="block text-[11px] text-slate-500">{p.categoria}{p.res.incompleto ? <span className="text-amber-400 font-black"> · falta{p.res.faltan === 1 ? '' : 'n'} {p.res.faltan} {p.res.faltan === 1 ? 'precio' : 'precios'}</span> : ''}</span>
                      </span>
                    </button>
                    <span className="text-right text-sm text-slate-300">{p.res.total > 0 ? `${p.res.incompleto ? '≥ ' : ''}${formatPlata(p.res.total)}` : '—'}</span>
                    <span className="text-right text-sm text-slate-400">{sumarFijos && unidades > 0 ? formatPlata(p.fijo) : '—'}</span>
                    <span className="text-right text-sm font-black text-white">{p.res.total > 0 ? formatPlata(p.costo) : '—'}</span>
                    <span className="text-right inline-flex items-center justify-end gap-1">
                      {cambiado && <button type="button" title="Volver al precio real" onClick={() => setSimulado(s => { const n = { ...s }; delete n[p.k]; return n; })} className="text-amber-400"><RotateCcw size={12} /></button>}
                      <PrecioInput valor={p.venta} ancho="w-24" onCommit={v => setSimulado(s => { const n = { ...s }; if (v === null || v === p.ventaBase) delete n[p.k]; else n[p.k] = v; return n; })} />
                    </span>
                    <span className="text-right"><span className={`inline-block px-2 py-0.5 rounded-lg text-xs font-black ${colorPct(p.pct, p.res.incompleto)}`}>{p.pct !== null ? `${p.res.incompleto ? '≤ ' : ''}${formatNumero(p.pct, 1)} %` : '—'}</span></span>
                  </div>
                  {open && (
                    <div className="bg-slate-800/30 px-5 py-3 border-t border-slate-800">
                      <table className="w-full text-sm">
                        <thead className="text-slate-500 text-[11px] uppercase"><tr><th className="py-1 text-left">Ingrediente</th><th className="py-1 text-right">Cantidad</th><th className="py-1 text-right">Costo</th></tr></thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {p.res.lineas.map((l, i) => (
                            <tr key={i}>
                              <td className="py-1.5 font-bold text-white">{l.ingrediente}</td>
                              <td className="py-1.5 text-right text-slate-300 whitespace-nowrap">{fmtQty(l.cantidad, l.unidad)}</td>
                              <td className="py-1.5 text-right font-black whitespace-nowrap">
                                {l.costo !== null ? <span className="text-white">{formatPlata(l.costo)}</span> : <span className="text-xs text-amber-400">falta precio</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-[11px] text-slate-500">El precio de venta de esta pantalla es de prueba: cambiarlo no modifica Costos ni Fudo. Verde: margen desde 50 %, amarillo: desde 30 %, rojo: menos. Con «≤» el costo está incompleto (falta algún precio), así que el margen real es menor. El costo de receta ya incluye la mano de obra por medallón.</p>
    </div>
  );
}
