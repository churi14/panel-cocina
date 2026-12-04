"use client";
import React, { useEffect, useMemo, useState } from 'react';
import { ReceiptText, HelpCircle, Plus, Trash2, Search, ChevronDown, ChevronUp, RotateCcw, AlertTriangle, Check, Banknote } from 'lucide-react';
import { supabase } from '../supabase';
import { norm } from '../components/kitchenHelpers';
import { formatNumero, formatPlata } from './format';
import HopeSwitch from './HopeSwitch';
import { PrecioInput, usePrecios } from './costos/shared';
import { FACTURAS_SEED, type Factura, type ItemFactura, type Pago } from './facturas/seed';

// ─────────────────────────────────────────────────────────────────────────────
// Registro de facturas: lo que se compró, a qué proveedor y a qué precio.
//  Facturas   → cada factura con sus renglones, todo editable
//  Por insumo → el precio por kg / lt / u de cada insumo, comparando compras
// Se guarda en la tabla `facturas_registro` (sql/20261106_facturas_registro.sql); sin la tabla, en este navegador. "Pasar a Costos" manda el precio a Costos.
// ─────────────────────────────────────────────────────────────────────────────

const LS = 'registro_facturas_v1';
type Vista = 'facturas' | 'pagos' | 'insumos';
const UC: ItemFactura['uc'][] = ['kg', 'lt', 'u'];

const fecha = (iso: string) => { const [y, m, d] = iso.split('-'); return d ? `${d}/${m}/${y}` : iso; };
const ppu = (i: ItemFactura) => (i.precio !== null && i.cont ? i.precio / i.cont : null);
const totalItem = (i: ItemFactura) => (i.precio !== null ? i.cant * i.precio : 0);
const totalFactura = (f: Factura) => f.items.reduce((s, i) => s + totalItem(i), 0);
const duda = (i: ItemFactura) => !!i.duda || i.precio === null || !i.cont;
const nuevoId = () => `f${Date.now().toString(36)}`;
const hoy = () => new Date().toLocaleDateString('en-CA');

// ── Pagos ──
// Sin lista de pagos = "sin registrar" (facturas de antes del control de pagos): no se las trata como deuda.
export const totalAPagar = (f: Factura) => f.total ?? totalFactura(f);
export const pagado = (f: Factura) => (f.pagos ?? []).reduce((s, p) => s + p.monto, 0);
export const saldo = (f: Factura) => Math.max(0, totalAPagar(f) - pagado(f));
type EstadoPago = 'sin_registrar' | 'pendiente' | 'parcial' | 'pagada' | 'de_mas';
export const estadoPago = (f: Factura): EstadoPago => {
  if (!f.pagos) return 'sin_registrar';
  const t = totalAPagar(f), p = pagado(f);
  if (p <= 0) return 'pendiente';
  if (t > 0 && p > t + 1) return 'de_mas';
  if (t > 0 && p < t - 1) return 'parcial';
  return 'pagada';
};
export const ESTADO: Record<EstadoPago, { texto: string; cls: string }> = {
  sin_registrar: { texto: 'Pago sin registrar', cls: 'text-slate-400 bg-slate-500/10' },
  pendiente: { texto: 'Por pagar', cls: 'text-amber-400 bg-amber-500/15' },
  parcial: { texto: 'Pago parcial', cls: 'text-amber-400 bg-amber-500/15' },
  pagada: { texto: 'Pagada', cls: 'text-emerald-400 bg-emerald-500/15' },
  de_mas: { texto: 'Pagada de más', cls: 'text-red-400 bg-red-500/20' },
};
const MEDIOS: Pago['medio'][] = ['transferencia', 'tarjeta', 'efectivo', 'otro'];
const sinDetalle = (p: Pago) => !!p.nota?.startsWith('Marcada como pagada');
const dias = (a: string, b: string) => Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 86400000);
const mismoProveedor = (a: Factura, b: Factura) => !!norm(a.proveedor) && norm(a.proveedor) === norm(b.proveedor);

/** Pagos que se parecen a otro: mismo proveedor, mismo monto y a menos de 15 días. Devuelve los ids de pago sospechosos. */
function pagosDobles(facturas: Factura[]): Set<string> {
  const todos = facturas.flatMap(f => (f.pagos ?? []).filter(p => !sinDetalle(p)).map(p => ({ f, p })));
  const out = new Set<string>();
  for (let i = 0; i < todos.length; i++) for (let j = i + 1; j < todos.length; j++) {
    const a = todos[i], b = todos[j];
    if (mismoProveedor(a.f, b.f) && Math.abs(a.p.monto - b.p.monto) < 1 && dias(a.p.fecha, b.p.fecha) <= 15) { out.add(a.p.id); out.add(b.p.id); }
  }
  return out;
}

/** Avisos antes de guardar un pago nuevo (pago de más, factura ya pagada, mismo monto al mismo proveedor). */
function avisosPago(facturas: Factura[], f: Factura, nuevo: Pago): string[] {
  const av: string[] = [];
  const est = estadoPago(f);
  if (est === 'pagada' || est === 'de_mas') av.push(`Esta factura ya figura como pagada (${formatPlata(pagado(f))}).`);
  else if (totalAPagar(f) > 0 && nuevo.monto > saldo(f) + 1) av.push(`El pago (${formatPlata(nuevo.monto)}) es mayor a lo que falta pagar (${formatPlata(saldo(f))}).`);
  facturas.forEach(o => (o.pagos ?? []).filter(p => !sinDetalle(p)).forEach(p => {
    if (mismoProveedor(o, f) && Math.abs(p.monto - nuevo.monto) < 1 && dias(p.fecha, nuevo.fecha) <= 15)
      av.push(`Ya hay un pago de ${formatPlata(p.monto)} a ${o.proveedor} el ${fecha(p.fecha)} (factura ${o.numero || 'sin número'}, ${p.medio}${p.cuenta ? ' · ' + p.cuenta : ''}).`);
  }));
  return av;
}

const inputCls = 'bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-sm font-bold outline-none focus:border-blue-500';

function Texto({ valor, onCommit, placeholder, className = '' }: { valor: string; onCommit: (v: string) => void; placeholder?: string; className?: string }) {
  const [t, setT] = useState(valor);
  useEffect(() => setT(valor), [valor]);
  return (
    <input value={t} placeholder={placeholder} onChange={e => setT(e.target.value)}
      onBlur={() => { if (t !== valor) onCommit(t); }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className={`${inputCls} ${className}`} />
  );
}

/** Botón (?) que abre una explicación corta. Se cierra al tocar de nuevo o al salir. */
function Ayuda({ children, ancho = 'w-72' }: { children: React.ReactNode; ancho?: string }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <span className="relative inline-flex align-middle">
      <button type="button" aria-label="Ayuda" onClick={e => { e.preventDefault(); e.stopPropagation(); setAbierto(v => !v); }} onBlur={() => setAbierto(false)}
        className={`ml-1 rounded-full ${abierto ? 'text-blue-400' : 'text-slate-500 hover:text-blue-400'}`}>
        <HelpCircle size={14} />
      </button>
      {abierto && (
        <span role="tooltip" className={`absolute z-30 left-0 top-full mt-1.5 ${ancho} max-w-[80vw] rounded-xl border border-blue-500/40 bg-slate-950 p-3 text-xs font-medium normal-case tracking-normal leading-relaxed text-slate-200 shadow-xl`}>
          {children}
        </span>
      )}
    </span>
  );
}

const rotulo = 'text-[10px] text-slate-500 uppercase font-bold mb-1 flex items-center';

/** Lo que el sistema entendió de un renglón, dicho en palabras (o qué falta). */
function resumen(i: ItemFactura): { ok: boolean; texto: string } {
  if (i.precio === null) return { ok: false, texto: 'Falta el precio de la factura.' };
  if (!i.cont) return { ok: false, texto: 'Falta cuánto trae cada unidad (kg, lt o unidades).' };
  if (!i.cant) return { ok: false, texto: 'La cantidad está en 0: poné cuánto se compró.' };
  const tot = i.cant * i.cont;
  const comprado = i.cont === 1 ? `${formatNumero(i.cant)} ${i.uc}` : `${formatNumero(i.cant)} × ${formatNumero(i.cont)} ${i.uc} = ${formatNumero(tot)} ${i.uc}`;
  return { ok: true, texto: `Entendí: compraste ${comprado}, a ${formatPlata(i.precio / i.cont)} el ${i.uc}. Total de la factura: ${formatPlata(i.cant * i.precio)}.` };
}

export default function TabRegistro({ onIA }: { onIA?: () => void } = {}) {
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [listo, setListo] = useState(false);
  const [modo, setModo] = useState<'cargando' | 'nube' | 'local'>('cargando');
  const [vista, setVista] = useState<Vista>('facturas');
  const [q, setQ] = useState('');
  const [soloDudas, setSoloDudas] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [stockNombres, setStockNombres] = useState<string[]>([]);
  const { precios, guardar } = usePrecios();
  const [aviso, setAviso] = useState('');
  const [soloImpagas, setSoloImpagas] = useState(false);
  const [soloPagadas, setSoloPagadas] = useState(false);
  const [prov, setProv] = useState('');
  const [todas, setTodas] = useState(false);
  type FormPago = { fid: string; monto: number | null; fecha: string; medio: Pago['medio']; cuenta: string; por: string; nota: string };
  const [formPago, setFormPago] = useState<FormPago | null>(null);

  useEffect(() => {
    (async () => {
      let local: Factura[] | null = null;
      try { const raw = localStorage.getItem(LS); if (raw) local = JSON.parse(raw); } catch { /* sin localStorage */ }
      const { data, error } = await supabase.from('facturas_registro').select('id, data');
      if (!error && data) {
        setModo('nube');
        if (data.length > 0) setFacturas(data.map((r: any) => r.data as Factura));
        else {
          // tabla vacía: se sube lo que había en este navegador (o los datos originales)
          const inicial = local ?? FACTURAS_SEED;
          setFacturas(inicial);
          await supabase.from('facturas_registro').upsert(inicial.map(f => ({ id: f.id, data: f, updated_at: new Date().toISOString() })));
        }
      } else {
        setModo('local');
        setFacturas(local ?? FACTURAS_SEED);
      }
      setListo(true);
    })();
    supabase.from('stock').select('nombre').then(({ data }) => { if (data) setStockNombres([...new Set(data.map((r: any) => r.nombre as string))].sort()); });
  }, []);

  const persistir = async (lista: Factura[]) => {
    const antes = new Map(facturas.map(f => [f.id, JSON.stringify(f)]));
    setFacturas(lista);
    try { localStorage.setItem(LS, JSON.stringify(lista)); } catch { /* sin localStorage */ }  // copia de respaldo
    if (modo !== 'nube') return;
    const cambiadas = lista.filter(f => antes.get(f.id) !== JSON.stringify(f));
    const borradas = facturas.filter(f => !lista.some(x => x.id === f.id)).map(f => f.id);
    if (cambiadas.length) await supabase.from('facturas_registro').upsert(cambiadas.map(f => ({ id: f.id, data: f, updated_at: new Date().toISOString() })));
    if (borradas.length) await supabase.from('facturas_registro').delete().in('id', borradas);
  };
  const editarFactura = (id: string, patch: Partial<Factura>) => persistir(facturas.map(f => f.id === id ? { ...f, ...patch } : f));
  const editarItem = (id: string, idx: number, patch: Partial<ItemFactura>) =>
    persistir(facturas.map(f => f.id === id ? { ...f, items: f.items.map((i, k) => k === idx ? { ...i, ...patch } : i) } : f));
  const quitarItem = (id: string, idx: number) =>
    persistir(facturas.map(f => f.id === id ? { ...f, items: f.items.filter((_, k) => k !== idx) } : f));
  const agregarItem = (id: string) =>
    persistir(facturas.map(f => f.id === id ? { ...f, items: [...f.items, { desc: '', insumo: '', cant: 1, precio: null, cont: 1, uc: 'kg' as const }] } : f));
  const nuevaFactura = () => {
    const f: Factura = { id: nuevoId(), proveedor: '', numero: '', fecha: hoy(), items: [], pagos: [] };
    persistir([f, ...facturas]); setAbierta(f.id); setVista('facturas');
  };
  const borrarFactura = (f: Factura) => {
    if (window.confirm(`¿Borrar la factura ${f.numero || ''} de ${f.proveedor || 'sin proveedor'}?`)) persistir(facturas.filter(x => x.id !== f.id));
  };
  const recordar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin localStorage */ } };
  const recordado = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
  const abrirFormPago = (f: Factura) => setFormPago({
    fid: f.id, monto: saldo(f) || null, fecha: hoy(), medio: (recordado('registro_pago_medio') as Pago['medio']) || 'transferencia',
    cuenta: recordado('registro_pago_cuenta'), por: recordado('registro_pago_por'), nota: '',
  });
  const guardarPago = (f: Factura, x: FormPago) => {
    if (!x.monto || x.monto <= 0) { window.alert('Poné cuánto se pagó.'); return; }
    const nuevo: Pago = { id: `p${Date.now().toString(36)}`, fecha: x.fecha, monto: x.monto, medio: x.medio, cuenta: x.cuenta.trim(), por: x.por.trim(), nota: x.nota.trim() || undefined };
    const av = avisosPago(facturas, f, nuevo);
    if (av.length && !window.confirm(`⚠ Ojo, puede ser un pago doble:\n\n• ${av.join('\n• ')}\n\n¿Registrar el pago igual?`)) return;
    recordar('registro_pago_medio', x.medio); recordar('registro_pago_cuenta', nuevo.cuenta); recordar('registro_pago_por', nuevo.por);
    editarFactura(f.id, { pagos: [...(f.pagos ?? []), nuevo] });
    setFormPago(null); setAviso(`Pago de ${formatPlata(nuevo.monto)} registrado`); setTimeout(() => setAviso(''), 3500);
  };
  const quitarPago = (f: Factura, p: Pago) => {
    if (window.confirm(`¿Borrar el pago de ${formatPlata(p.monto)} del ${fecha(p.fecha)}?`)) editarFactura(f.id, { pagos: (f.pagos ?? []).filter(x => x.id !== p.id) });
  };
  const marcarPagadaSinDetalle = (f: Factura) => {
    if (!window.confirm('¿Marcar como ya pagada, sin cargar los datos del pago?')) return;
    editarFactura(f.id, { pagos: [{ id: `p${Date.now().toString(36)}`, fecha: f.fecha, monto: totalAPagar(f), medio: 'otro', cuenta: '', por: '', nota: 'Marcada como pagada, sin detalle' }] });
  };
  const marcarSinPagar = (f: Factura) => editarFactura(f.id, { pagos: [] });
  const marcarTodasPagadas = () => {
    const viejas = facturas.filter(f => !f.pagos);
    if (!window.confirm(`¿Marcar las ${viejas.length} facturas sin registrar como ya pagadas? Después podés corregir cualquiera.`)) return;
    persistir(facturas.map(f => f.pagos ? f : { ...f, pagos: [{ id: `p${f.id}`, fecha: f.fecha, monto: totalAPagar(f), medio: 'otro' as const, cuenta: '', por: '', nota: 'Marcada como pagada, sin detalle' }] }));
  };
  const restaurar = () => {
    if (window.confirm('Esto borra TODO lo que corregiste y vuelve a los datos leídos de las fotos. ¿Seguro?')) { persistir(FACTURAS_SEED); setAviso('Datos originales restaurados'); }
  };

  const existeEnStock = (n: string) => stockNombres.some(s => norm(s) === norm(n));
  const pasarACostos = async (insumo: string, valor: number, uc: string) => {
    await guardar(norm(insumo), insumo, Math.round(valor * 100) / 100, uc);
    setAviso(`${insumo}: ${formatPlata(valor)} por ${uc} pasado a Costos`);
    setTimeout(() => setAviso(''), 3500);
  };

  const filtradas = useMemo(() => {
    const t = norm(q);
    return [...facturas]
      .filter(f => !soloDudas || f.items.some(duda))
      .filter(f => !soloImpagas || ['pendiente', 'parcial'].includes(estadoPago(f)))
      .filter(f => !soloPagadas || estadoPago(f) === 'pagada')
      .filter(f => !prov || norm(f.proveedor) === prov)
      .filter(f => !t || norm(`${f.proveedor} ${f.numero} ${f.items.map(i => `${i.desc} ${i.insumo}`).join(' ')}`).includes(t))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [facturas, q, soloDudas, soloImpagas, soloPagadas, prov]);
  const proveedoresChips = useMemo(() => {
    const m = new Map<string, { nombre: string; n: number }>();
    facturas.forEach(f => { const k = norm(f.proveedor); if (!k) return; const e = m.get(k) ?? { nombre: f.proveedor, n: 0 }; e.n++; m.set(k, e); });
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n || a[1].nombre.localeCompare(b[1].nombre));
  }, [facturas]);

  // Vista por insumo: la última compra de cada uno y la anterior, para ver cuánto cambió
  const porInsumo = useMemo(() => {
    const m = new Map<string, { insumo: string; uc: string; compras: { fecha: string; proveedor: string; p: number }[]; dudas: number }>();
    facturas.forEach(f => f.items.forEach(i => {
      if (!i.insumo.trim()) return;
      const k = norm(i.insumo);
      const e = m.get(k) ?? { insumo: i.insumo, uc: i.uc, compras: [], dudas: 0 };
      const p = ppu(i);
      if (p !== null) e.compras.push({ fecha: f.fecha, proveedor: f.proveedor, p }); else e.dudas++;
      m.set(k, e);
    }));
    return [...m.values()]
      .map(e => ({ ...e, compras: e.compras.sort((a, b) => b.fecha.localeCompare(a.fecha)) }))
      .filter(e => !norm(q) || norm(e.insumo).includes(norm(q)))
      .sort((a, b) => a.insumo.localeCompare(b.insumo));
  }, [facturas, q]);

  const cuentas = useMemo(() => [...new Set(facturas.flatMap(f => (f.pagos ?? []).map(p => p.cuenta)).filter(Boolean))].sort(), [facturas]);
  const personas = useMemo(() => [...new Set(facturas.flatMap(f => (f.pagos ?? []).map(p => p.por)).filter(Boolean))].sort(), [facturas]);
  const dobles = useMemo(() => pagosDobles(facturas), [facturas]);
  const impagas = useMemo(() => facturas.filter(f => ['pendiente', 'parcial'].includes(estadoPago(f))), [facturas]);
  const sinRegistrar = facturas.filter(f => !f.pagos).length;
  const deudaPorProveedor = useMemo(() => {
    const m = new Map<string, { proveedor: string; total: number; facturas: Factura[] }>();
    impagas.forEach(f => { const k = norm(f.proveedor) || 'sin proveedor'; const e = m.get(k) ?? { proveedor: f.proveedor || 'Sin proveedor', total: 0, facturas: [] }; e.total += saldo(f); e.facturas.push(f); m.set(k, e); });
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [impagas]);
  const pagosLista = useMemo(() => facturas.flatMap(f => (f.pagos ?? []).filter(p => p.medio !== 'otro' || p.cuenta || p.por).map(p => ({ f, p }))).sort((a, b) => b.p.fecha.localeCompare(a.p.fecha)), [facturas]);
  const nDudas = facturas.reduce((s, f) => s + f.items.filter(duda).length, 0);

  const enInicio = !prov && !soloImpagas && !soloPagadas && !soloDudas && !todas && !q.trim();
  const volverInicio = () => { setProv(''); setSoloImpagas(false); setSoloPagadas(false); setSoloDudas(false); setTodas(false); setQ(''); };

  if (!listo) return <p className="text-slate-500 font-bold py-16 text-center">Cargando…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ReceiptText className="text-blue-400" size={22} />
          <div>
            <h2 className="text-xl font-black text-white flex items-center">Facturas
              <Ayuda ancho="w-80"><b>¿Cómo cargo una factura nueva?</b><br />1. Tocá <b>+ Factura</b> y completá proveedor, número y fecha.<br />2. Abrí la factura y tocá <b>Agregar renglón</b> por cada producto.<br />3. Completá insumo, cantidad, precio y cuánto trae cada una (tocá el <b>?</b> de cada campo si dudás).<br />4. Mirá la línea gris: dice lo que entendió el sistema. Si está en amarillo, falta algo.<br />5. Si el precio está bien, tocá <b>Pasar a Costos</b>.<br />Los cambios se guardan solos.</Ayuda>
            </h2>
            <p className="text-xs text-slate-500">{facturas.length} facturas · {nDudas} renglones para revisar · {modo === 'nube' ? 'guardado en la base · lo ve todo el equipo' : 'solo en este navegador (falta correr el SQL)'}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {onIA && <button onClick={onIA} className="px-3 py-2 text-xs font-black text-indigo-300 hover:text-white border border-indigo-500/40 rounded-xl flex items-center gap-1.5">📷 Cargar con IA / ingresos a stock</button>}
          <button onClick={restaurar} className="px-3 py-2 text-xs font-bold text-slate-400 hover:text-white border border-slate-700 rounded-xl flex items-center gap-1.5"><RotateCcw size={14} /> Datos originales</button>
          <button onClick={nuevaFactura} className="px-4 py-2 text-sm font-black bg-blue-600 hover:bg-blue-500 text-white rounded-xl flex items-center gap-1.5"><Plus size={16} /> Factura</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <HopeSwitch fit name="registro-vista" value={vista} onChange={setVista}
          options={[{ id: 'facturas', label: <span>🧾 Facturas</span> }, { id: 'pagos', label: <span>💸 Pagos{impagas.length ? ` (${impagas.length})` : ''}</span> }, { id: 'insumos', label: <span>💲 Por insumo</span> }]} />
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar proveedor, número o insumo"
            className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-700 bg-slate-800 text-white outline-none focus:border-blue-500" />
        </div>
      </div>

      {vista === 'facturas' && enInicio && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { t: 'Por pagar', n: impagas.length, c: 'border-red-500/50 text-red-300', f: () => setSoloImpagas(true) },
              { t: 'Pagadas', n: facturas.filter(f => estadoPago(f) === 'pagada').length, c: 'border-emerald-500/50 text-emerald-300', f: () => setSoloPagadas(true) },
              { t: 'Con dudas', n: facturas.filter(f => f.items.some(duda)).length, c: 'border-amber-500/50 text-amber-300', f: () => setSoloDudas(true) },
              { t: 'Todas las facturas', n: facturas.length, c: 'border-blue-500/50 text-blue-300', f: () => setTodas(true) },
            ].map(b => (
              <button key={b.t} onClick={b.f} className={`p-4 rounded-2xl border bg-slate-900 hover:bg-slate-800 text-left ${b.c}`}>
                <p className="text-2xl font-black">{b.n}</p>
                <p className="text-sm font-black">{b.t}</p>
              </button>
            ))}
          </div>
          <div>
            <p className="text-xs font-black text-slate-400 uppercase mb-2">Proveedores</p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
              {proveedoresChips.map(([k, e]) => (
                <button key={k} onClick={() => setProv(k)} className="p-3 rounded-xl border border-slate-700 bg-slate-900 hover:border-blue-500 text-left">
                  <p className="text-sm font-black text-white truncate">{e.nombre}</p>
                  <p className="text-xs text-slate-500">{e.n} {e.n === 1 ? 'factura' : 'facturas'}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {vista === 'facturas' && !enInicio && (
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={volverInicio} className="px-3 py-2 text-xs font-black rounded-xl border border-slate-700 text-slate-300 hover:text-white">← Volver</button>
          {prov && <span className="px-3 py-1.5 text-xs font-black rounded-full bg-blue-600 text-white">{proveedoresChips.find(([k]) => k === prov)?.[1].nombre}</span>}
          {soloImpagas && <span className="px-3 py-1.5 text-xs font-black rounded-full bg-red-500/20 text-red-300">Por pagar</span>}
          {soloPagadas && <span className="px-3 py-1.5 text-xs font-black rounded-full bg-emerald-500/20 text-emerald-300">Pagadas</span>}
          {soloDudas && <span className="px-3 py-1.5 text-xs font-black rounded-full bg-amber-500/20 text-amber-300">Con dudas</span>}
          <span className="text-xs text-slate-500">{filtradas.length} facturas</span>
        </div>
      )}

      {aviso && <p className="text-sm font-bold text-emerald-400">✓ {aviso}</p>}

      <datalist id="pagos-cuentas">{cuentas.map(n => <option key={n} value={n} />)}</datalist>
      <datalist id="pagos-personas">{personas.map(n => <option key={n} value={n} />)}</datalist>
      <datalist id="insumos-stock">{stockNombres.map(n => <option key={n} value={n} />)}</datalist>

      {/* ───────── FACTURAS ───────── */}
      {vista === 'facturas' && !enInicio && (
        <div className="space-y-3">
          {filtradas.length === 0 && <p className="text-center text-slate-500 font-bold py-16">No hay facturas que coincidan</p>}
          {filtradas.map(f => {
            const abre = abierta === f.id;
            const nd = f.items.filter(duda).length;
            return (
              <div key={f.id} className="bg-slate-900 border border-slate-800 rounded-2xl">
                <button onClick={() => setAbierta(abre ? null : f.id)} className="w-full flex items-center justify-between gap-3 p-4 text-left">
                  <div className="min-w-0">
                    <p className="font-black text-white truncate">{f.proveedor || 'Sin proveedor'} <span className="text-slate-500 font-bold text-xs">· {f.numero || 'sin número'}</span></p>
                    <p className="text-xs text-slate-500 truncate">{fecha(f.fecha)} · {f.items.map(i => i.insumo || i.desc).filter(Boolean).join(', ') || 'sin renglones'}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {nd > 0 && <span className="text-[11px] font-black text-amber-400 bg-amber-500/10 rounded-full px-2 py-0.5">{nd} por revisar</span>}
                    <span className={`text-[11px] font-black rounded-full px-2 py-0.5 ${ESTADO[estadoPago(f)].cls}`}>{ESTADO[estadoPago(f)].texto}{estadoPago(f) === 'parcial' ? ` · falta ${formatPlata(saldo(f))}` : ''}</span>
                    <span className="font-black text-white">{totalAPagar(f) ? formatPlata(totalAPagar(f)) : '—'}</span>
                    {abre ? <ChevronUp size={18} className="text-slate-500" /> : <ChevronDown size={18} className="text-slate-500" />}
                  </div>
                </button>

                {abre && (
                  <div className="border-t border-slate-800 p-4 space-y-4">
                    <div className="grid sm:grid-cols-3 gap-3">
                      <label className="block"><span className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Proveedor</span>
                        <Texto valor={f.proveedor} onCommit={v => editarFactura(f.id, { proveedor: v })} className="w-full" /></label>
                      <label className="block"><span className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Número</span>
                        <Texto valor={f.numero} onCommit={v => editarFactura(f.id, { numero: v })} className="w-full" /></label>
                      <label className="block"><span className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Fecha</span>
                        <input type="date" value={f.fecha} onChange={e => e.target.value && editarFactura(f.id, { fecha: e.target.value })} className={`${inputCls} w-full`} /></label>
                    </div>

                    <div className="rounded-xl border border-slate-700 bg-slate-950/40 p-3 space-y-3">
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <label className="block"><span className={rotulo}>Total a pagar ($)<Ayuda>Lo que dice la factura que hay que pagar (con IVA y percepciones). Si lo dejás vacío se usa la suma de los renglones: {formatPlata(totalFactura(f))}.</Ayuda></span>
                            <PrecioInput ancho="w-32" valor={f.total ?? null} placeholder={totalFactura(f) ? formatNumero(totalFactura(f), 0) : '0'} onCommit={v => editarFactura(f.id, { total: v ?? undefined })} /></label>
                          <label className="block"><span className={rotulo}>Vence</span>
                            <input type="date" value={f.vence ?? ''} onChange={e => editarFactura(f.id, { vence: e.target.value || undefined })} className={inputCls} /></label>
                        </div>
                        <div className="text-right">
                          <span className={`text-[11px] font-black rounded-full px-2 py-0.5 ${ESTADO[estadoPago(f)].cls}`}>{ESTADO[estadoPago(f)].texto}</span>
                          <p className="text-xs text-slate-400 mt-1">Pagado {formatPlata(pagado(f))}{f.pagos ? ` · falta ${formatPlata(saldo(f))}` : ''}</p>
                        </div>
                      </div>

                      {!f.pagos && (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs text-slate-400 mr-auto">Todavía no se registró si esta factura se pagó.</p>
                          <button onClick={() => marcarPagadaSinDetalle(f)} className="px-3 py-1.5 text-xs font-black rounded-lg bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30">Ya está pagada</button>
                          <button onClick={() => marcarSinPagar(f)} className="px-3 py-1.5 text-xs font-black rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500/25">Falta pagarla</button>
                        </div>
                      )}

                      {(f.pagos ?? []).map(pg => (
                        <div key={pg.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-xs ${dobles.has(pg.id) ? 'bg-red-500/10 border border-red-500/40' : 'bg-slate-900'}`}>
                          <span className="font-black text-white">{formatPlata(pg.monto)}</span>
                          <span className="text-slate-400">{fecha(pg.fecha)}</span>
                          <span className="text-slate-300 capitalize">{pg.medio}</span>
                          {pg.cuenta && <span className="text-slate-400">{pg.cuenta}</span>}
                          {pg.por && <span className="text-slate-400">pagó {pg.por}</span>}
                          {pg.nota && <span className="text-slate-500">{pg.nota}</span>}
                          {dobles.has(pg.id) && <span className="font-black text-red-400">⚠ posible pago doble</span>}
                          <button onClick={() => quitarPago(f, pg)} aria-label="Borrar pago" className="ml-auto text-slate-500 hover:text-red-400"><Trash2 size={14} /></button>
                        </div>
                      ))}

                      {formPago?.fid === f.id ? (
                        <div className="rounded-lg border border-blue-500/40 p-3 space-y-3">
                          <div className="flex flex-wrap items-end gap-3">
                            <label className="block"><span className={rotulo}>Monto pagado ($)</span>
                              <PrecioInput ancho="w-32" valor={formPago.monto} onCommit={v => setFormPago({ ...formPago, monto: v })} /></label>
                            <label className="block"><span className={rotulo}>Fecha del pago</span>
                              <input type="date" value={formPago.fecha} onChange={e => e.target.value && setFormPago({ ...formPago, fecha: e.target.value })} className={inputCls} /></label>
                            <label className="block"><span className={rotulo}>Cómo se pagó</span>
                              <select value={formPago.medio} onChange={e => setFormPago({ ...formPago, medio: e.target.value as Pago['medio'] })} className={`${inputCls} capitalize`}>
                                {MEDIOS.map(m => <option key={m} value={m}>{m}</option>)}
                              </select></label>
                            <label className="block"><span className={rotulo}>Cuenta o tarjeta<Ayuda>De dónde salió la plata. Ej: "Galicia cuenta corriente", "Visa de Julián", "Caja". Queda guardado para elegirlo la próxima vez.</Ayuda></span>
                              <input list="pagos-cuentas" value={formPago.cuenta} onChange={e => setFormPago({ ...formPago, cuenta: e.target.value })} className={`${inputCls} w-48`} placeholder="Ej: Galicia" /></label>
                            <label className="block"><span className={rotulo}>Quién pagó</span>
                              <input list="pagos-personas" value={formPago.por} onChange={e => setFormPago({ ...formPago, por: e.target.value })} className={`${inputCls} w-36`} placeholder="Ej: Erika" /></label>
                          </div>
                          <Texto valor={formPago.nota} placeholder="Nota (opcional): nº de operación, a qué cuenta del proveedor…" onCommit={v => setFormPago({ ...formPago, nota: v })} className="w-full text-xs" />
                          <div className="flex gap-2">
                            <button onClick={() => guardarPago(f, formPago)} className="px-4 py-2 text-sm font-black bg-blue-600 hover:bg-blue-500 text-white rounded-xl">Guardar pago</button>
                            <button onClick={() => setFormPago(null)} className="px-4 py-2 text-sm font-bold text-slate-400 border border-slate-700 rounded-xl">Cancelar</button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button onClick={() => abrirFormPago(f)} className="text-sm font-black text-blue-400 hover:text-blue-300 flex items-center gap-1.5"><Plus size={15} /> Registrar pago</button>
                          {f.pagos && f.pagos.length === 0 && <span className="text-xs text-amber-400 font-bold self-center">Falta pagar {formatPlata(totalAPagar(f))}</span>}
                        </div>
                      )}
                    </div>

                    {f.items.map((i, idx) => {
                      const p = ppu(i);
                      const enCostos = precios[norm(i.insumo)];
                      return (
                        <div key={idx} className={`rounded-xl border p-3 space-y-2.5 ${duda(i) ? 'border-amber-500/40 bg-amber-500/5' : 'border-slate-800 bg-slate-950/40'}`}>
                          <div className="flex gap-2">
                            <Texto valor={i.desc} placeholder="Descripción como figura en la factura" onCommit={v => editarItem(f.id, idx, { desc: v })} className="flex-1 min-w-0" />
                            <button onClick={() => quitarItem(f.id, idx)} aria-label="Quitar renglón" className="p-2 text-slate-500 hover:text-red-400"><Trash2 size={16} /></button>
                          </div>
                          <div className="flex flex-wrap items-end gap-3">
                            <label className="block"><span className={rotulo}>Insumo (Stock / Costos)<Ayuda>El nombre del producto <b>como está en Stock</b>. Elegilo de la lista que aparece al escribir, así el precio llega bien a Costos. Ej: Muzzarella, Harina 000, Lomo.</Ayuda></span>
                              <input list="insumos-stock" defaultValue={i.insumo} key={i.insumo}
                                onBlur={e => e.target.value !== i.insumo && editarItem(f.id, idx, { insumo: e.target.value })}
                                className={`${inputCls} w-52`} placeholder="Ej: Muzzarella" /></label>
                            <label className="block"><span className={rotulo}>Cantidad<Ayuda>Cuánto se compró.<br />• Si se vende <b>por kilo</b> (carne, queso en barra, verdura, fiambre): los <b>kilos totales</b>. Ej: 30,2<br />• Si viene en <b>bolsas, cajas o latas</b>: <b>cuántas</b> bolsas, cajas o latas. Ej: 3<br />Las piezas sueltas no cuentan.</Ayuda></span>
                              <PrecioInput ancho="w-24" valor={i.cant} onCommit={v => editarItem(f.id, idx, { cant: v ?? 0 })} /></label>
                            <label className="block"><span className={rotulo}>Precio c/u ($)<Ayuda>El precio de <b>UNA unidad</b>, como figura en la factura (si hay descuento, el ya descontado).<br />• Por kilo: el precio del kilo.<br />• Por bolsa o caja: el precio de una bolsa o caja.</Ayuda></span>
                              <PrecioInput ancho="w-32" valor={i.precio} onCommit={v => editarItem(f.id, idx, { precio: v })} /></label>
                            <label className="block"><span className={rotulo}>Trae cada una<Ayuda>Cuánto trae <b>cada unidad</b> de la cantidad.<br />• Se vende por kilo → <b>1 kg</b><br />• Bolsa de 25 kg → <b>25 kg</b><br />• Paquete de 500 g → <b>0,5 kg</b><br />• Bidón de 5 litros → <b>5 lt</b><br />• Caja de 48 panes → <b>48 u</b><br />Si no lo sabés, dejalo vacío y escribí la duda en la nota.</Ayuda></span>
                              <span className="flex items-center gap-1.5">
                                <PrecioInput ancho="w-20" valor={i.cont} onCommit={v => editarItem(f.id, idx, { cont: v })} />
                                <select value={i.uc} onChange={e => editarItem(f.id, idx, { uc: e.target.value as ItemFactura['uc'] })} className={`${inputCls} py-1.5`}>
                                  {UC.map(u => <option key={u} value={u}>{u}</option>)}
                                </select>
                              </span></label>
                            <div className="ml-auto text-right">
                              <p className="text-[10px] text-slate-500 uppercase font-bold">Precio por {i.uc}</p>
                              <p className="text-lg font-black text-white">{p !== null ? formatPlata(p) : '—'}</p>
                              <p className="text-[11px] text-slate-500">Total {i.precio !== null ? formatPlata(totalItem(i)) : '—'}</p>
                            </div>
                          </div>
                          {(() => { const r = resumen(i); return (
                            <p className={`text-xs font-semibold ${r.ok ? 'text-slate-400' : 'text-amber-400'}`}>{r.ok ? '' : '⚠ '}{r.texto}</p>
                          ); })()}
                          <div className="flex flex-wrap items-center gap-2">
                            <Ayuda ancho="w-72"><b>Nota / duda.</b> Si algo no se lee o no estás seguro (no sabés cuánto trae, no se ve el precio), escribilo acá: el renglón queda marcado en amarillo para que alguien lo revise. Si está todo bien, dejala vacía.</Ayuda>
                            <Texto valor={i.duda ?? ''} placeholder="Nota / duda (se borra si lo dejás vacío)" onCommit={v => editarItem(f.id, idx, { duda: v.trim() || undefined })}
                              className={`flex-1 min-w-[200px] text-xs ${i.duda ? 'text-amber-300' : ''}`} />
                            {i.duda && (
                              <button onClick={() => editarItem(f.id, idx, { duda: undefined })}
                                className="px-3 py-1.5 text-xs font-black rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 flex items-center gap-1.5">
                                <Check size={13} /> Ya lo resolví
                              </button>
                            )}
                            {p !== null && i.insumo.trim() && (
                              <button onClick={() => pasarACostos(i.insumo.trim(), p, i.uc)}
                                className="px-3 py-1.5 text-xs font-black rounded-lg bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 flex items-center gap-1.5">
                                <Check size={13} /> Pasar a Costos{enCostos ? ` (hoy ${formatPlata(enCostos.precio)})` : ''}
                              </button>
                            )}
                            {p !== null && i.insumo.trim() && (
                              <Ayuda ancho="w-72"><b>Pasar a Costos</b> manda este precio por {i.uc} a la pantalla Costos, y las recetas lo usan para calcular cuánto cuesta cada producto. Reemplaza el precio anterior de ese insumo. Si no lo apretás, Costos no cambia.</Ayuda>
                            )}
                            {i.insumo.trim() && !existeEnStock(i.insumo) && stockNombres.length > 0 && (
                              <span className="text-[11px] text-slate-500">no figura en Stock con ese nombre</span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex items-center justify-between">
                      <button onClick={() => agregarItem(f.id)} className="text-sm font-black text-blue-400 hover:text-blue-300 flex items-center gap-1.5"><Plus size={15} /> Agregar renglón</button>
                      <button onClick={() => borrarFactura(f)} className="text-xs font-bold text-slate-500 hover:text-red-400 flex items-center gap-1.5"><Trash2 size={14} /> Borrar factura</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ───────── PAGOS ───────── */}
      {vista === 'pagos' && (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <p className="text-[10px] text-slate-500 uppercase font-bold">Falta pagar</p>
              <p className="text-2xl font-black text-white">{formatPlata(impagas.reduce((s, f) => s + saldo(f), 0))}</p>
              <p className="text-xs text-slate-500">{impagas.length} factura{impagas.length === 1 ? '' : 's'}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <p className="text-[10px] text-slate-500 uppercase font-bold">Pagado en los últimos 30 días</p>
              <p className="text-2xl font-black text-white">{formatPlata(facturas.flatMap(f => f.pagos ?? []).filter(p => !sinDetalle(p) && dias(p.fecha, hoy()) <= 30).reduce((s, p) => s + p.monto, 0))}</p>
            </div>
            <div className={`border rounded-2xl p-4 ${dobles.size ? 'bg-red-500/10 border-red-500/40' : 'bg-slate-900 border-slate-800'}`}>
              <p className="text-[10px] text-slate-500 uppercase font-bold">Posibles pagos dobles</p>
              <p className={`text-2xl font-black ${dobles.size ? 'text-red-400' : 'text-white'}`}>{dobles.size ? dobles.size / 2 : 0}</p>
              <p className="text-xs text-slate-500">mismo proveedor y monto, a menos de 15 días</p>
            </div>
          </div>

          {sinRegistrar > 0 && (
            <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 flex flex-wrap items-center gap-3">
              <p className="text-sm text-slate-300 mr-auto"><b className="text-white">{sinRegistrar} facturas</b> son de antes del control de pagos y no dicen si se pagaron. Abrí cada una y marcala, o si ya están todas pagadas:</p>
              <button onClick={marcarTodasPagadas} className="px-3 py-2 text-xs font-black rounded-xl bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30">Marcar todas como pagadas</button>
            </div>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <p className="px-5 py-3 text-xs uppercase font-bold text-slate-500 bg-slate-800/50">Lo que falta pagar, por proveedor</p>
            {deudaPorProveedor.length === 0 ? <p className="px-5 py-8 text-center text-slate-500 font-bold">No hay facturas por pagar 🎉</p> : (
              <div className="divide-y divide-slate-800">
                {deudaPorProveedor.map(d => (
                  <div key={d.proveedor} className="px-5 py-3">
                    <div className="flex justify-between gap-3"><p className="font-black text-white">{d.proveedor}</p><p className="font-black text-white">{formatPlata(d.total)}</p></div>
                    {d.facturas.sort((a, b) => a.fecha.localeCompare(b.fecha)).map(f => {
                      const vencida = !!f.vence && f.vence < hoy();
                      return (
                        <button key={f.id} onClick={() => { setVista('facturas'); setAbierta(f.id); }} className="w-full flex justify-between gap-3 text-xs text-slate-400 hover:text-white py-0.5 text-left">
                          <span>{fecha(f.fecha)} · {f.numero || 'sin número'}{f.vence ? ` · vence ${fecha(f.vence)}` : ''}{vencida && <b className="text-red-400"> · VENCIDA</b>}</span>
                          <span className="font-bold">{formatPlata(saldo(f))}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <p className="px-5 py-3 text-xs uppercase font-bold text-slate-500 bg-slate-800/50">Pagos registrados</p>
            {pagosLista.length === 0 ? <p className="px-5 py-8 text-center text-slate-500 font-bold">Todavía no hay pagos registrados</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-slate-500 text-xs uppercase"><tr>
                    <th className="px-5 py-2 text-left">Fecha</th><th className="px-3 py-2 text-left">Proveedor</th><th className="px-3 py-2 text-left">Factura</th>
                    <th className="px-3 py-2 text-right">Monto</th><th className="px-3 py-2 text-left">Cómo</th><th className="px-3 py-2 text-left">Cuenta</th><th className="px-5 py-2 text-left">Pagó</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {pagosLista.map(({ f, p }) => (
                      <tr key={p.id} onClick={() => { setVista('facturas'); setAbierta(f.id); }} className={`cursor-pointer hover:bg-slate-800/30 ${dobles.has(p.id) ? 'bg-red-500/10' : ''}`}>
                        <td className="px-5 py-2 text-slate-300 whitespace-nowrap">{fecha(p.fecha)}</td>
                        <td className="px-3 py-2 font-bold text-white">{f.proveedor || '—'}{dobles.has(p.id) && <span className="ml-2 text-[11px] font-black text-red-400">⚠ doble?</span>}</td>
                        <td className="px-3 py-2 text-slate-400">{f.numero || '—'}</td>
                        <td className="px-3 py-2 text-right font-black text-white whitespace-nowrap">{formatPlata(p.monto)}</td>
                        <td className="px-3 py-2 text-slate-400 capitalize">{p.medio}</td>
                        <td className="px-3 py-2 text-slate-400">{p.cuenta || '—'}</td>
                        <td className="px-5 py-2 text-slate-400">{p.por || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────── POR INSUMO ───────── */}
      {vista === 'insumos' && (
        <div className="grid lg:grid-cols-2 gap-3">
          {porInsumo.length === 0 && <p className="text-center text-slate-500 font-bold py-16 lg:col-span-2">No hay insumos que coincidan</p>}
          {porInsumo.map(e => {
            const ult = e.compras[0], ant = e.compras[1];
            const var_ = ult && ant ? ((ult.p - ant.p) / ant.p) * 100 : null;
            const enCostos = precios[norm(e.insumo)];
            return (
              <div key={e.insumo} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-black text-white">{e.insumo}</h3>
                    <p className="text-xs text-slate-500">{e.compras.length} compra{e.compras.length === 1 ? '' : 's'}{e.dudas ? ` · ${e.dudas} sin precio por ${e.uc}` : ''}</p>
                  </div>
                  {ult ? (
                    <div className="text-right">
                      <p className="text-xl font-black text-white">{formatPlata(ult.p)}<span className="text-xs text-slate-500 font-bold"> /{e.uc}</span></p>
                      {var_ !== null && Math.abs(var_) >= 0.5 && (
                        <p className={`text-[11px] font-black ${var_ > 0 ? 'text-red-400' : 'text-emerald-400'}`}>{var_ > 0 ? '▲' : '▼'} {formatNumero(Math.abs(var_), 1)}% vs compra anterior</p>
                      )}
                    </div>
                  ) : <span className="text-xs text-amber-400 font-bold">Falta el precio</span>}
                </div>
                {e.compras.slice(0, 3).map((c, k) => (
                  <p key={k} className="text-xs text-slate-400 flex justify-between"><span>{fecha(c.fecha)} · {c.proveedor}</span><span className="font-bold">{formatPlata(c.p)}</span></p>
                ))}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500">{enCostos ? `En Costos hoy: ${formatPlata(enCostos.precio)} /${enCostos.unidad}` : 'Todavía no está en Costos'}</span>
                  {ult && (
                    <button onClick={() => pasarACostos(e.insumo, ult.p, e.uc)}
                      className="px-3 py-1.5 text-xs font-black rounded-lg bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 flex items-center gap-1.5"><Check size={13} /> Pasar a Costos</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
