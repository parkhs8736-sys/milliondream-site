// Public Latpeed storefront. IDs remain stable when the seller edits option names.
const ids = {
  'field-class': '6b22209f4a69c225d5b4f176',
  'coaching-one': '6ac5646a239762e8cb9487fb'
};
function period({ startedAt, finishedAt }, now) {
  const start = startedAt ? Date.parse(startedAt) : -Infinity;
  const end = finishedAt ? Date.parse(finishedAt) : Infinity;
  if (Number.isNaN(start) || Number.isNaN(end)) throw Error('invalid dates');
  return start > now ? 'upcoming' : end <= now ? 'closed' : 'open';
}
function optionPrice(option, now) {
  const {price, discount, earlyBird} = option;
  if (!Number.isSafeInteger(price) || price < 0 || earlyBird) return null;
  if (!discount || period(discount, now) !== 'open') return price;
  if (discount.earlyBirdEnabled) return null;
  if (Number.isSafeInteger(discount.amount) && discount.amount >= 0 && discount.amount <= price && !discount.ratio)
    return price - discount.amount;
  // Do not guess the rounding rule for percentage discounts.
  return null;
}
export function parseCatalog(html, now = Date.now()) {
  const raw = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  const p = JSON.parse(raw).props.pageProps.product;
  if (p.shortId !== 'SHXmi' || !p.hasOption || !Array.isArray(p.options) || !p.name?.trim()) throw Error('unexpected product');
  const courses = {};
  for (const [key, id] of Object.entries(ids)) {
    const o = p.options.find(x => x._id === id && !x.deletedAt);
    if (!o || !o.name?.trim()) continue;
    const full = [p,o].some(x => x.isQuantityLimited && Number.isInteger(x.quantityLimit) && x.paymentCount >= x.quantityLimit);
    const state = p.isBanned || full ? 'closed' : period(p, now);
    courses[key] = {name:o.name.trim(), price:optionPrice(o, now), state};
  }
  return {title:p.name.trim(), courses};
}

let pending;
export async function catalog() {
  if (!pending) {
    pending = fetch('https://www.latpeed.com/products/SHXmi', {
      redirect:'error', headers:{'Cache-Control':'no-cache'}, signal:AbortSignal.timeout(6000)
    }).then(async response => {
      if (!response.ok) throw Error('storefront unavailable');
      return parseCatalog(await response.text());
    }).finally(() => { pending = undefined; });
  }
  return pending;
}
