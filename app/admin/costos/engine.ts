// ─────────────────────────────────────────────────────────────────────────────
// Motor de costos — puro (sin React ni base de datos).
//  · cada insumo tiene un precio por unidad (kg, lt o u)
//  · un insumo "elaborado" (pan, salsas) se calcula solo a partir de su receta de cocina
//  · un producto (lomito, burger…) suma el costo de todos los insumos de su receta
// (las recetas de productos están en la tabla recetas_fudo, solo por cómo se cargaron).
// ─────────────────────────────────────────────────────────────────────────────
import { INITIAL_RECIPES } from '../../data/recipes';
import { matchStock, convertir, norm, FIAMBRE_PROD_MAP, FIAMBRE_STOCK_MAP, type StockRow } from '../../components/kitchenHelpers';

export type Precios = Record<string, { precio: number; unidad: string; nombre: string }>;
export type FuenteCosto = 'manual' | 'receta' | 'crudo' | 'falta';
export type CostoInfo = {
  precio: number | null;     // costo por `unidad`
  unidad: string;            // kg | lt | u
  fuente: FuenteCosto;
  incompleto: boolean;       // falta algún dato para que el número sea confiable
  detalle?: string;
  faltantes?: string[];      // insumos sin precio que impiden calcular (para avisar qué cargar)
};
export type RecetaFudoRow = { producto_fudo: string; ingrediente: string; cantidad: number; unidad: string; tabla_origen: string };
export type LineaProducto = {
  ingrediente: string; tabla: string; cantidad: number; unidad: string;
  info: CostoInfo; costo: number | null; problema: string | null;
};
export type ResultadoProducto = { lineas: LineaProducto[]; total: number; incompleto: boolean; faltan: number };

export const CLAVE_VENTA = 'venta::';
export const unidadBase = (u: string) => (u === 'g' || u === 'gr' ? 'kg' : u === 'ml' ? 'lt' : u === 'uds' ? 'u' : u);

/** Mano de obra por medallón de hamburguesa (pesos), valor calculado por cocina. A futuro: medirlo día a día con tiempos reales. */
export const MANO_OBRA_MEDALLON = 400;

/** Medallón de hamburguesa: peso (kg) y parte de carne de la mezcla (el resto es grasa). */
export const MEDALLON_KG = 0.12;
export const MEDALLON_PCT_CARNE = 0.66;

/** El agua de las recetas no tiene costo. */
export const esAgua = (nombre: string) => /^agua( |$)/.test(norm(nombre));

/**
 * Insumos que las recetas piden con un nombre y que se compran con otro:
 * la receta dice "Aceite" y el precio cargado es el del aceite de girasol.
 * (clave pedida → clave del precio cargado; sirve solo si la pedida no tiene precio propio)
 */
export const ALIAS_PRECIO: Record<string, string> = {
  'aceite': 'aceite girasol',
  'aceite eloico': 'aceite alto oleico',
  'pan kalis': 'pan kalis golden',   // es el mismo pan
  'bolsa burger': 'bolsas deli burguer', // bolsa de delivery (factura: 50 por unidad)
  'mostaza': 'savora',              // la mostaza que se compra es Savora
  'nalga bife': 'nalga',             // el bife se corta de la nalga
  'mejorador concentrado': 'mejorador mejormiga', // el mejorador que se compra es Mejormiga
  'harina': 'harina 000',            // la harina de las recetas (cebolla crispy) es 000
  'mayo club': 'mayonesa',           // la mayo de los combos es la mayonesa cargada
  'milanesa carne stock prod': 'nalga',   // las milanesas de carne se hacen con nalga
  'milanesa pollo stock prod': 'pollo',
  'relish': 'pepino encurtido',      // el relish es pepino encurtido picado
  'cream chesse': 'queso crema',     // mismo queso crema (escrito distinto en Fudo)
  'morron colorado': 'morron',    // mismo precio que el morrón cargado
};
/** Nombres de Fudo que son una receta de cocina del panel con otro nombre. */
export const ALIAS_RECETA: Record<string, string> = {
  'salsa napo': 'salsa napolitana',
  'salsa de ajo club': 'salsa de ajo',
};
/** Milanesas que se arman en cocina: qué menjunje usan y cuánto pesa cada unidad (kg) si Fudo las cuenta por unidad. */
export const MILANESA_ARMADA: Record<string, { menjunje: string; porUnidad?: number }> = {
  'milanesa': { menjunje: 'Menjunje Milanesa Carne' },
  'milanesa de carne empanada': { menjunje: 'Menjunje Milanesa Carne', porUnidad: 0.3 },
  'milanesa suprema': { menjunje: 'Menjunje Milanesa Pollo' },
  'milanesa de pollo empanada': { menjunje: 'Menjunje Milanesa Pollo', porUnidad: 0.3 },
};
const MENJUNJE_POR_KG_MILA = 200 / 300; // 200 g de carne cruda (con su menjunje) por cada 300 g de milanesa armada; el resto es empanado
const PAN_RALLADO_POR_KG_MILA = 0.15; // kg por kg de milanesa (igual que el descuento de stock)
const HUEVOS_POR_KG_MILA = 1;          // huevos por kg de milanesa
/**
 * Insumos que Fudo cuenta por unidad pero se compran por kilo: clave del precio cargado y peso de cada unidad (kg).
 * Feta de cheddar: 140 fetas = 1,66 kg (remito Tonadita) → ~11,9 g.
 */
export const PESO_POR_UNIDAD: Record<string, { clave: string; kg: number }> = {
  'queso chedar': { clave: 'cheddar en feta', kg: 1.66 / 140 },
  // Pesados en cocina: lámina Folex 25x37 = 2 g; hoja de aluminio térmico = 7 g
  'folex': { clave: 'folex', kg: 0.002 },
  'papel termico aluminio': { clave: 'aluminio', kg: 0.007 },
};
/**
 * Verduras procesadas en cocina: precio del kilo crudo y rendimiento (kg útiles por kg crudo).
 * Medido (producciones de cocina, bruto vs desperdicio): lechuga 85%, tomate 92%.
 * Estimado (sin medición confiable): cebolla brunoise 90%, morrón 80%, cebolla caramelizada 40% (se reduce al cocinarse).
 */
export const RENDIMIENTO_VERDURA: Record<string, { clave: string; rinde: number; origen: 'medido' | 'estimado' }> = {
  'lechuga preparada':    { clave: 'lechuga',         rinde: 0.85, origen: 'medido' },
  'tomate producido':     { clave: 'tomate de cajon', rinde: 0.92, origen: 'medido' },
  'cebolla brunoise':     { clave: 'cebolla',         rinde: 0.90, origen: 'estimado' },
  'cebolla caramelizada': { clave: 'cebolla',         rinde: 0.40, origen: 'estimado' },
  'morron preparado':     { clave: 'morron',          rinde: 0.80, origen: 'estimado' },
};
export const precioCargado = (precios: Precios, ...claves: (string | undefined)[]) => {
  for (const c of claves) {
    if (!c) continue;
    const p = precios[c] ?? precios[ALIAS_PRECIO[c] ?? ''];
    if (p) return p;
  }
  return undefined;
};

/** Recetas de cocina que sirven para calcular el costo de un insumo elaborado. */
export const RECETAS_CALCULABLES = INITIAL_RECIPES.filter(r =>
  r.ingredients.length > 0 && !['fraccion', 'verdura', 'fiambre', 'empanado'].includes(r.recipeType ?? ''));

export function crearResolver(stockRows: StockRow[], precios: Precios, manoObraMedallon: number = MANO_OBRA_MEDALLON) {
  const cache = new Map<string, CostoInfo>();
  const recetaPorNombre = new Map(RECETAS_CALCULABLES.map(r => [norm(r.name), r]));
  // Fiambres elaborados = el mismo kilo del fiambre crudo (1:1)
  const crudoPorProducido = new Map(
    Object.entries(FIAMBRE_PROD_MAP).map(([id, prodNombre]) => [norm(prodNombre), FIAMBRE_STOCK_MAP[id]]));

  const falta = (unidad: string, detalle?: string, faltantes?: string[]): CostoInfo => ({ precio: null, unidad, fuente: 'falta', incompleto: true, detalle, faltantes });

  const resolver = (nombre: string, depth = 0): CostoInfo => {
    const k = norm(nombre);
    const guardado = cache.get(k);
    if (guardado) return guardado;
    const r = calcular(nombre, depth);
    if (depth === 0) cache.set(k, r);
    return r;
  };

  const costoDeReceta = (rec: (typeof RECETAS_CALCULABLES)[number], depth: number): CostoInfo => {
    const items: { name: string; qty: number; unit: string }[] = [];
    let salida: number; let unidad: string;
    if (rec.recipeType === 'percent') {
      const ratio = rec.ingredients.reduce((s, i) => s + i.qty / 100, 0);
      rec.ingredients.forEach(i => items.push({ name: i.name, qty: ((i.isBase ? 100 : i.qty) / 100) * 1000, unit: 'g' })); // para 1 kg de base
      salida = ratio; unidad = 'kg';
    } else {
      rec.ingredients.forEach(i => items.push({ name: i.name, qty: i.qty, unit: i.unit }));
      salida = rec.baseYield; unidad = unidadBase(rec.unit);
    }
    let total = 0; let faltan = 0;
    const sinPrecio: string[] = [];
    for (const it of items) {
      const info = resolver(it.name, depth + 1);
      const q = info.precio !== null ? convertir(it.qty, it.unit, info.unidad) : null;
      if (info.precio === null || q === null) {
        faltan++;
        // si el insumo es otro elaborado, se avisa lo que le falta a él; si no, el insumo mismo
        sinPrecio.push(...(info.faltantes?.length ? info.faltantes : [it.name]));
        continue;
      }
      if (info.incompleto) { faltan++; sinPrecio.push(...(info.faltantes ?? [])); }
      total += info.precio * q;
    }
    const faltantes = [...new Set(sinPrecio)];
    const aviso = faltantes.length ? `falta cargar: ${faltantes.join(', ')}` : undefined;
    if (!(salida > 0) || total === 0) return falta(unidad, aviso, faltantes);
    return {
      precio: total / salida, unidad, fuente: 'receta', incompleto: faltan > 0, faltantes,
      detalle: aviso ?? 'calculado con la receta de cocina',
    };
  };

  const calcular = (nombre: string, depth: number): CostoInfo => {
    const base = calcularBase(nombre, depth);
    // mano de obra: cada medallón suma su hora-hombre (~$45.000 la media jornada ÷ ~200 medallones)
    if (norm(nombre) === 'medallones burger' && base.precio !== null && base.unidad === 'u')
      return { ...base, precio: base.precio + manoObraMedallon, detalle: `${base.detalle ? base.detalle + ' · ' : ''}incluye $${manoObraMedallon} de mano de obra` };
    return base;
  };

  const calcularBase = (nombre: string, depth: number): CostoInfo => {
    const k = norm(nombre);
    const row = matchStock(nombre, stockRows);
    // 1) precio cargado a mano (por el nombre o por el insumo de stock que coincide)
    // (si la receta lo cuenta por unidad y el precio está por kilo, manda el peso por unidad)
    const porU0 = PESO_POR_UNIDAD[k];
    const pk0 = porU0 ? precioCargado(precios, porU0.clave) : undefined;
    if (porU0 && pk0 && unidadBase(pk0.unidad) === 'kg') return { precio: pk0.precio * porU0.kg, unidad: 'u', fuente: 'manual', incompleto: false, detalle: `${Math.round(porU0.kg * 1000 * 10) / 10} g por unidad · ${porU0.clave}` };
    const m = precioCargado(precios, k, row ? norm(row.nombre) : undefined);
    if (m) return { precio: m.precio, unidad: m.unidad, fuente: 'manual', incompleto: false };
    // verdura procesada = precio del crudo ÷ rendimiento
    const verd = RENDIMIENTO_VERDURA[k];
    if (verd) {
      const pk = precioCargado(precios, verd.clave);
      if (pk && unidadBase(pk.unidad) === 'kg') return { precio: pk.precio / verd.rinde, unidad: 'kg', fuente: 'crudo', incompleto: false, detalle: `${verd.clave} ÷ rinde ${Math.round(verd.rinde * 100)}% (${verd.origen})` };
    }
    // insumo que la receta cuenta por unidad y se compra por kilo (ej. feta de cheddar)
    const porU = PESO_POR_UNIDAD[k];
    if (porU) {
      const pk = precioCargado(precios, porU.clave);
      if (pk && unidadBase(pk.unidad) === 'kg') return { precio: pk.precio * porU.kg, unidad: 'u', fuente: 'manual', incompleto: false, detalle: `${Math.round(porU.kg * 1000 * 10) / 10} g por unidad · ${porU.clave}` };
    }
    // el agua de las recetas no tiene costo (si alguien carga un precio, manda ese)
    if (esAgua(nombre)) return { precio: 0, unidad: 'kg', fuente: 'crudo', incompleto: false, detalle: 'agua: sin costo' };
    if (depth > 4) return falta(row?.unidad ?? 'kg');
    // milanesa armada en cocina: menjunje (carne/pollo + huevo, ajo, limón, sal, perejil) + empanado (0,15 kg de pan rallado y 1 huevo por kg)
    const mila = MILANESA_ARMADA[k];
    if (mila) {
      const mj = resolver(mila.menjunje, depth + 1);
      const pan = resolver('pan rallado', depth + 1);
      const hue = resolver('huevo', depth + 1);
      if (mj.precio === null || pan.precio === null || hue.precio === null || !mj.unidad.startsWith('kg') || pan.unidad !== 'kg')
        return falta(mila.porUnidad ? 'u' : 'kg', undefined, [...new Set([...(mj.faltantes ?? []), ...(mj.precio === null ? [mila.menjunje] : []), ...(pan.precio === null ? ['Pan rallado'] : []), ...(hue.precio === null ? ['Huevo'] : [])])]);
      const porKg = MENJUNJE_POR_KG_MILA * mj.precio + PAN_RALLADO_POR_KG_MILA * pan.precio + HUEVOS_POR_KG_MILA * hue.precio;
      const incompleto = mj.incompleto || pan.incompleto || hue.incompleto;
      return mila.porUnidad
        ? { precio: porKg * mila.porUnidad, unidad: 'u', fuente: 'receta', incompleto, faltantes: mj.faltantes, detalle: `${mila.porUnidad * 1000} g por unidad · menjunje + empanado` }
        : { precio: porKg, unidad: 'kg', fuente: 'receta', incompleto, faltantes: mj.faltantes, detalle: 'menjunje + empanado (pan rallado y huevo)' };
    }
    // 2) elaborado con receta de cocina
    const rec = recetaPorNombre.get(k) ?? recetaPorNombre.get(ALIAS_RECETA[k] ?? '');
    if (rec) return costoDeReceta(rec, depth);
    // el medallón se arma con su mezcla: 120 g, 66% carne (cuadril) y 34% grasa
    if (k === 'medallones burger') {
      const carne = resolver('cuadril', depth + 1), grasa = resolver('grasa', depth + 1);
      const faltan = [carne.precio === null ? 'cuadril' : '', grasa.precio === null ? 'grasa' : ''].filter(Boolean);
      if (faltan.length) return falta('u', `falta cargar: ${faltan.join(', ')}`, faltan);
      const porKg = MEDALLON_PCT_CARNE * carne.precio! + (1 - MEDALLON_PCT_CARNE) * grasa.precio!;
      return { precio: porKg * MEDALLON_KG, unidad: 'u', fuente: 'receta', incompleto: false, detalle: `${MEDALLON_KG * 1000} g · ${MEDALLON_PCT_CARNE * 100}% cuadril, ${Math.round((1 - MEDALLON_PCT_CARNE) * 100)}% grasa` };
    }
    // 3) fiambre elaborado = crudo 1:1
    const crudo = crudoPorProducido.get(k);
    if (crudo) {
      const c = resolver(crudo, depth + 1);
      if (c.precio !== null) return { ...c, fuente: 'crudo', detalle: `igual al precio de ${crudo}` };
    }
    return falta(row?.unidad ?? 'kg');
  };

  return resolver;
}

export type Resolver = ReturnType<typeof crearResolver>;

export function costoProducto(rows: RecetaFudoRow[], resolver: Resolver): ResultadoProducto {
  const lineas: LineaProducto[] = rows.map(r => {
    const cantidad = Number(r.cantidad) || 0;
    const info = resolver(r.ingrediente);
    let costo: number | null = null; let problema: string | null = null;
    if (info.precio !== null) {
      const q = convertir(cantidad, r.unidad, info.unidad);
      if (q === null) problema = `unidad ${r.unidad} no compatible con ${info.unidad}`;
      else costo = q * info.precio;
    }
    return { ingrediente: r.ingrediente, tabla: r.tabla_origen, cantidad, unidad: r.unidad, info, costo, problema };
  });
  const faltan = lineas.filter(l => l.costo === null || l.info.incompleto).length;
  return { lineas, total: lineas.reduce((s, l) => s + (l.costo ?? 0), 0), incompleto: faltan > 0, faltan };
}

/** Clasifica un producto por su nombre, para filtrar la lista. */
export function categoriaProducto(nombre: string): 'Lomitos' | 'Burgers' | 'Milanesas' | 'Sánguches' | 'Promos' {
  const n = nombre.toLowerCase();
  if (/promo/.test(n)) return 'Promos';
  if (/^1 lomo/.test(n)) return 'Lomitos';
  if (/milanesa|suprema/.test(n)) return 'Milanesas';
  if (/tucumano/.test(n)) return 'Sánguches';
  return 'Burgers';
}

/** Dónde se guarda el precio de un insumo (clave) y en qué unidad se expresa. */
export function destinoPrecio(nombre: string, stockRows: StockRow[], unidadUso: string): { clave: string; unidad: string } {
  const row = matchStock(nombre, stockRows);
  const rec = RECETAS_CALCULABLES.find(r => norm(r.name) === norm(nombre));
  return {
    clave: norm(row?.nombre ?? nombre),
    unidad: row?.unidad ?? (rec ? (rec.recipeType === 'percent' ? 'kg' : unidadBase(rec.unit)) : unidadBase(unidadUso || 'kg')),
  };
}

export { norm };
