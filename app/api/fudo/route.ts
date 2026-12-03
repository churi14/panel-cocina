import { NextRequest, NextResponse } from 'next/server';

const FUDO_AUTH_URL  = 'https://auth.fu.do/api';
const FUDO_API_BASE  = 'https://api.fu.do/v1alpha1';
const API_KEY        = process.env.FUDO_API_KEY!;
const API_SECRET     = process.env.FUDO_API_SECRET!;

let cachedToken: string | null = null;
let tokenExp: number           = 0;

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() / 1000 < tokenExp - 60) return cachedToken;
  const res = await fetch(FUDO_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ apiKey: API_KEY, apiSecret: API_SECRET }),
  });
  if (!res.ok) throw new Error(`Fudo auth error: ${res.status}`);
  const data = await res.json();
  cachedToken = data.token;
  tokenExp    = data.exp;
  return cachedToken!;
}

async function fudoFetch(path: string, params: Record<string, string> = {}) {
  const token = await getToken();
  const url   = new URL(`${FUDO_API_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res   = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Fudo API error ${res.status}: ${path} — ${body.slice(0, 400)}`);
  }
  return res.json();
}

// Paginar y traer todo — maneja formato JSON:API {data: [...], included: [...]}
async function fudoGetAll(path: string, params: Record<string, string> = {}, maxPages = 20) {
  let pageNumber = 1;
  const allData: any[]     = [];
  const allIncluded: any[] = [];
  while (pageNumber <= maxPages) {
    const res  = await fudoFetch(path, { 'page[size]': '500', 'page[number]': String(pageNumber), ...params });
    const data     = Array.isArray(res) ? res : (res.data ?? []);
    const included = res.included ?? [];
    allData.push(...data);
    allIncluded.push(...included);
    if (data.length < 500) break;
    pageNumber++;
  }
  return { data: allData, included: allIncluded };
}

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action');

  try {
    // ── DEBUG: ver estructura cruda ──────────────────────────────────────────
    if (action === 'debug') {
      const token = await getToken();
      const res   = await fetch(`${FUDO_API_BASE}/sales?page[size]=2&include=items,subitems`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      const body = await res.json();
      return NextResponse.json({ status: res.status, body });
    }

    // ── DEBUG: ver modificadores de producto (ej: elegir carne/pollo) ────────
    if (action === 'modifiers') {
      const token = await getToken();
      const res = await fetch(`${FUDO_API_BASE}/productModifiersGroups?page[size]=100&include=productModifiers`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      const body = await res.json();
      // También traer una venta reciente con subitems para ver si los modificadores aparecen ahí
      const salesRes = await fetch(`${FUDO_API_BASE}/sales?page[size]=10&include=items,subitems`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      const salesBody = await salesRes.json();
      return NextResponse.json({ status: res.status, modifierGroups: body, sampleSales: salesBody });
    }

    // ── RECETAS: productos con sus ingredientes ───────────────────────────────
    if (action === 'recipes') {
      const token = await getToken();
      // Traer productos con ingredientes incluidos
      const res = await fetch(`${FUDO_API_BASE}/products?page[size]=500&include=ingredients`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      const body = await res.json();
      // Si no soporta include, traer ingredients por separado
      const ingredients_res = await fetch(`${FUDO_API_BASE}/ingredients?page[size]=500`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      const ingredients_body = await ingredients_res.json();
      return NextResponse.json({
        products: body,
        ingredients: ingredients_body,
      });
    }

    // ── RECETAS COMPLETAS (solo lectura): cada producto con sus ingredientes y cantidades ──
    // Fudo guarda la receta como "proportions" (producto → ingrediente + cantidad + unidad).
    if (action === 'recipes_full') {
      const { data: products, included } = await fudoGetAll('/products', { include: 'proportions.ingredient.unit' });
      const inc = new Map<string, any>();
      for (const i of included) inc.set(`${i.type}:${i.id}`, i);
      const ref = (r: any) => (r?.data ? inc.get(`${r.data.type}:${r.data.id}`) : undefined);

      const recetas = products
        .map((p: any) => {
          const refs: any[] = p.relationships?.proportions?.data ?? [];
          const lineas = refs.map(r => {
            const prop = inc.get(`${r.type}:${r.id}`);
            const ing  = ref(prop?.relationships?.ingredient);
            const uni  = ref(ing?.relationships?.unit) ?? ref(prop?.relationships?.unit);
            return {
              ingrediente: ing?.attributes?.name ?? null,
              cantidad:    prop?.attributes?.quantity ?? prop?.attributes?.proportion ?? prop?.attributes ?? null,
              unidad:      uni?.attributes?.name ?? uni?.attributes?.symbol ?? uni?.attributes?.abbreviation ?? null,
            };
          });
          return { producto: p.attributes?.name ?? '', activo: p.attributes?.enabled ?? p.attributes?.active ?? true, lineas };
        })
        .filter((r: any) => r.producto.trim() !== '')
        .sort((a: any, b: any) => a.producto.localeCompare(b.producto));

      // muestra cruda para poder ajustar nombres de campos si hace falta
      const muestra = included.filter((i: any) => i.type === 'Proportion').slice(0, 2);
      const unidades = included.filter((i: any) => /unit/i.test(i.type)).slice(0, 2);
      return NextResponse.json({ total: recetas.length, conReceta: recetas.filter((r: any) => r.lineas.length).length, recetas, muestra, unidades });
    }

    // ── LECTURA CRUDA de un recurso de Fudo (solo GET, lista cerrada) ─────────
    if (action === 'raw') {
      const path = req.nextUrl.searchParams.get('path') ?? '';
      if (!['proportions', 'recipeCards', 'ingredients', 'units', 'products'].includes(path)) {
        return NextResponse.json({ error: 'path no permitido' }, { status: 400 });
      }
      const params: Record<string, string> = { 'page[size]': req.nextUrl.searchParams.get('size') ?? '3' };
      const include = req.nextUrl.searchParams.get('include');
      if (include) params.include = include;
      return NextResponse.json(await fudoFetch(`/${path}`, params));
    }

    // ── LISTAR PRODUCTOS del catálogo ────────────────────────────────────────
    if (action === 'products') {
      const { data } = await fudoGetAll('/products');
      return NextResponse.json({ products: data });
    }

    // ── LISTADO LIMPIO de productos para armar recetas ───────────────────────
    if (action === 'all_products') {
      const { data } = await fudoGetAll('/products', { include: 'productCategory' });
      const clean = data
        .map((p: any) => ({
          id:       p.id,
          nombre:   p.attributes?.name ?? '',
          precio:   p.attributes?.price ?? null,
          activo:   p.attributes?.enabled ?? p.attributes?.active ?? true,
        }))
        .filter((p: any) => p.nombre.trim() !== '')
        .sort((a: any, b: any) => a.nombre.localeCompare(b.nombre));
      return NextResponse.json({ total: clean.length, products: clean });
    }

    // ── VENTAS por mes (solo lectura): suma el total en pesos de cada mes, sin devolver ventas sueltas ──
    // Uso: ?action=sales_monthly&from=1&to=6 → recorre las páginas 1 a 6 (500 ventas c/u, de la más nueva a la más vieja).
    // Devuelve `fin: true` cuando ya no hay más páginas. Los meses se cuentan en hora argentina (UTC-3).
    if (action === 'sales_monthly') {
      const from = Math.max(1, Number(req.nextUrl.searchParams.get('from') ?? '1'));
      const to   = Math.min(from + 9, Number(req.nextUrl.searchParams.get('to') ?? String(from + 4)));
      const porMes: Record<string, { ventas: number; total: number; porEstado: Record<string, { ventas: number; total: number }> }> = {};
      let fin = false; let campos: string[] = [];
      for (let page = from; page <= to; page++) {
        const res = await fudoFetch('/sales', { 'page[size]': '500', 'page[number]': String(page), sort: '-createdAt' });
        const data: any[] = Array.isArray(res) ? res : (res.data ?? []);
        if (page === from) campos = Object.keys(data[0]?.attributes ?? {});
        for (const s of data) {
          const a = s.attributes ?? {};
          const ts = a.createdAt ?? a.openedAt ?? '';
          if (!ts) continue;
          const mes = new Date(new Date(ts).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 7);
          const total = Number(a.total) || 0;
          const estado = String(a.saleState ?? a.state ?? a.status ?? (a.canceled || a.cancelled ? 'cancelada' : 'sin estado'));
          const m = (porMes[mes] ??= { ventas: 0, total: 0, porEstado: {} });
          m.ventas++; m.total += total;
          const e = (m.porEstado[estado] ??= { ventas: 0, total: 0 });
          e.ventas++; e.total += total;
        }
        if (data.length < 500) { fin = true; break; }
      }
      return NextResponse.json({ from, to, fin, campos, porMes });
    }

    // ── VENTAS por mes y producto (solo lectura): unidades vendidas de cada producto por mes ──
    // Uso: ?action=sales_items_monthly&from=1&to=3 → páginas de 500 ventas (máx 5 por llamada). Excluye ventas canceladas/anuladas.
    if (action === 'sales_items_monthly') {
      const from = Math.max(1, Number(req.nextUrl.searchParams.get('from') ?? '1'));
      const to   = Math.min(from + 4, Number(req.nextUrl.searchParams.get('to') ?? String(from + 2)));
      const { data: productsData } = await fudoGetAll('/products');
      const productById: Record<string, string> = {};
      for (const p of productsData) productById[p.id] = p.attributes?.name ?? `Producto #${p.id}`;
      const porMes: Record<string, Record<string, number>> = {};
      const estados: Record<string, number> = {};
      let fin = false; let excluidas = 0;
      for (let page = from; page <= to; page++) {
        const res = await fudoFetch('/sales', { 'page[size]': '500', 'page[number]': String(page), sort: '-createdAt', include: 'items' });
        const data: any[] = Array.isArray(res) ? res : (res.data ?? []);
        const itemsById: Record<string, { q: number; p: string }> = {};
        for (const inc of (res.included ?? [])) {
          if (inc.type === 'Item') itemsById[inc.id] = { q: inc.attributes?.quantity ?? 1, p: inc.relationships?.product?.data?.id ?? '' };
        }
        for (const s of data) {
          const a = s.attributes ?? {};
          const ts = a.createdAt ?? a.openedAt ?? '';
          if (!ts) continue;
          const estado = String(a.saleState ?? a.state ?? a.status ?? 'sin estado');
          estados[estado] = (estados[estado] ?? 0) + 1;
          if (/cancel|anul|void/i.test(estado) || a.canceled || a.cancelled) { excluidas++; continue; }
          const mes = new Date(new Date(ts).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 7);
          const m = (porMes[mes] ??= {});
          for (const ref of (s.relationships?.items?.data ?? [])) {
            const it = itemsById[ref.id]; if (!it || it.q <= 0) continue;
            const nombre = productById[it.p] ?? `Producto #${it.p}`;
            m[nombre] = (m[nombre] ?? 0) + it.q;
          }
        }
        if (data.length < 500) { fin = true; break; }
      }
      return NextResponse.json({ from, to, fin, estados, excluidas, porMes });
    }

    // ── VENTAS con items y nombres de producto ───────────────────────────────
    if (action === 'sales') {
      const desde = req.nextUrl.searchParams.get('desde') ?? '';
      const hasta = req.nextUrl.searchParams.get('hasta') ?? '';

      // 1+2. Traer productos y ventas en paralelo
      // Ventas: sort por createdAt desc para tener las más recientes primero, máx 3 páginas (1500)
      const [{ data: productsData }, { data: salesData, included }] = await Promise.all([
        fudoGetAll('/products'),
        fudoGetAll('/sales', { include: 'items', sort: '-createdAt' }, 3),
      ]);
      const productById: Record<string, string> = {};
      for (const p of productsData) {
        productById[p.id] = p.attributes?.name ?? p.attributes?.nombre ?? `Producto #${p.id}`;
      }

      // 3. Crear mapa de items incluidos: itemId → { quantity, productId }
      const itemsById: Record<string, { quantity: number; productId: string }> = {};
      for (const inc of included) {
        if (inc.type === 'Item') {
          itemsById[inc.id] = {
            quantity:  inc.attributes?.quantity ?? 1,
            productId: inc.relationships?.product?.data?.id ?? '',
          };
        }
      }

      // 4. Filtrar por fecha ART (UTC-3). desde/hasta son fechas en hora Argentina.
      //    new Date('YYYY-MM-DD') = UTC midnight; + ART_OFFSET = inicio del dia ART en UTC
      const ART_OFFSET = 3 * 3600 * 1000;
      const desdeMs = desde ? (new Date(desde).getTime() + ART_OFFSET) : 0;
      const hastaMs = hasta ? (new Date(hasta).getTime() + 86400000 + ART_OFFSET - 1) : Number.MAX_SAFE_INTEGER;

      const sales = salesData
        .filter((s: any) => {
          const ts = s.attributes?.createdAt ?? s.attributes?.openedAt ?? s.attributes?.closedAt ?? '';
          if (!ts) return false;
          const ms = new Date(ts).getTime();
          if (desde && ms < desdeMs) return false;
          if (hasta && ms > hastaMs) return false;
          return true;
        })
        .map((s: any) => {
          const itemRefs: any[] = s.relationships?.items?.data ?? [];
          const items = itemRefs
            .map((ref: any) => {
              const item      = itemsById[ref.id];
              const productId = item?.productId ?? '';
              return {
                id:        ref.id,
                name:      productById[productId] ?? `Producto #${productId}`,
                productId,
                quantity:  item?.quantity ?? 1,
              };
            })
            .filter((i: any) => i.quantity > 0);
          // Usar createdAt (apertura) como fecha de referencia para turnos
          const fechaRef: string = s.attributes?.createdAt || s.attributes?.openedAt || '';
          return {
            id:       s.id,
            fecha:    fechaRef,
            total:    s.attributes?.total || 0,
            saleType: s.attributes?.saleType || '',
            items,
          };
        });

      return NextResponse.json({ sales, total_raw: salesData.length });
    }

    return NextResponse.json({ error: 'action no reconocida' }, { status: 400 });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
