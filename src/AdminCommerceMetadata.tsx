import './AdminCommerceMetadata.css';
import { useEffect, useMemo, useState } from 'react';
import { Save, RefreshCw, PackageCheck } from 'lucide-react';
import { supabase } from './lib/supabase';
import { storeProducts } from './marketplace-catalog';

type Row = {
  product_id:string; availability:string|null; shipping_rate:number|null; shipping_currency:string|null;
  shipping_country:string|null; handling_min_days:number|null; handling_max_days:number|null;
  transit_min_days:number|null; transit_max_days:number|null; return_policy_category:string|null;
  merchant_return_days:number|null; return_method:string|null; return_fees:string|null; return_country:string|null;
  brand_name:string|null; sku:string|null; gtin:string|null; mpn:string|null;
};
type Draft = {
  availability:string; shipping_rate:string; shipping_currency:string; shipping_country:string;
  handling_min_days:string; handling_max_days:string; transit_min_days:string; transit_max_days:string;
  return_policy_category:string; merchant_return_days:string; return_method:string; return_fees:string;
  return_country:string; brand_name:string; sku:string; gtin:string; mpn:string;
};
const blank:Draft={availability:'',shipping_rate:'',shipping_currency:'USD',shipping_country:'',handling_min_days:'',handling_max_days:'',transit_min_days:'',transit_max_days:'',return_policy_category:'',merchant_return_days:'',return_method:'',return_fees:'',return_country:'',brand_name:'',sku:'',gtin:'',mpn:''};
const fields:Array<[keyof Draft,string,string]>=[
 ['shipping_rate','Shipping price','number'],['shipping_currency','Shipping currency','text'],['shipping_country','Shipping destination country (2-letter ISO)','text'],
 ['handling_min_days','Handling minimum days','number'],['handling_max_days','Handling maximum days','number'],
 ['transit_min_days','Transit minimum days','number'],['transit_max_days','Transit maximum days','number'],
 ['merchant_return_days','Return window (days)','number'],['return_country','Return applicable country (2-letter ISO)','text'],
 ['brand_name','Actual product brand','text'],['sku','Merchant SKU','text'],['gtin','GTIN (only if assigned)','text'],['mpn','Manufacturer part number (if assigned)','text']
];
const toDraft=(r:Row):Draft=>({
 availability:r.availability||'',shipping_rate:r.shipping_rate===null?'':String(r.shipping_rate),shipping_currency:r.shipping_currency||'USD',
 shipping_country:r.shipping_country||'',handling_min_days:r.handling_min_days===null?'':String(r.handling_min_days),
 handling_max_days:r.handling_max_days===null?'':String(r.handling_max_days),transit_min_days:r.transit_min_days===null?'':String(r.transit_min_days),
 transit_max_days:r.transit_max_days===null?'':String(r.transit_max_days),return_policy_category:r.return_policy_category||'',
 merchant_return_days:r.merchant_return_days===null?'':String(r.merchant_return_days),return_method:r.return_method||'',
 return_fees:r.return_fees||'',return_country:r.return_country||'',brand_name:r.brand_name||'',sku:r.sku||'',gtin:r.gtin||'',mpn:r.mpn||''
});
export function AdminCommerceMetadata(){
 const [productId,setProductId]=useState(storeProducts[0]?.id||'');
 const [draft,setDraft]=useState<Draft>(blank);
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const product=useMemo(()=>storeProducts.find(p=>p.id===productId),[productId]);
 useEffect(()=>{
  let active=true;
  const load=async()=>{
   setLoading(true);setMessage('');
   const {data,error}=await supabase.from('product_commerce_metadata').select('*').eq('product_id',productId).maybeSingle();
   if(!active)return;
   if(error){setMessage('Could not load metadata: '+error.message);setDraft(blank);}
   else setDraft(data?toDraft(data as Row):{...blank,sku:productId});
   setLoading(false);
  };
  if(productId)void load();
  return()=>{active=false;};
 },[productId]);
 const change=(key:keyof Draft,value:string)=>setDraft(current=>({...current,[key]:value}));
 const save=async()=>{
  if(!productId||saving)return;
  setSaving(true);setMessage('');
  const numeric=(key:keyof Draft)=>draft[key].trim()===''?null:Number(draft[key]);
  const optional=(key:keyof Draft)=>draft[key].trim()===''?null:draft[key].trim();
  const row={
   product_id:productId,availability:optional('availability'),
   shipping_rate:numeric('shipping_rate'),shipping_currency:optional('shipping_currency')?.toUpperCase(),
   shipping_country:optional('shipping_country')?.toUpperCase(),
   handling_min_days:numeric('handling_min_days'),handling_max_days:numeric('handling_max_days'),
   transit_min_days:numeric('transit_min_days'),transit_max_days:numeric('transit_max_days'),
   return_policy_category:optional('return_policy_category'),merchant_return_days:numeric('merchant_return_days'),
   return_method:optional('return_method'),return_fees:optional('return_fees'),return_country:optional('return_country')?.toUpperCase(),
   brand_name:optional('brand_name'),sku:optional('sku'),gtin:optional('gtin'),mpn:optional('mpn'),
   updated_at:new Date().toISOString()
  };
  for(const key of ['shipping_rate','handling_min_days','handling_max_days','transit_min_days','transit_max_days','merchant_return_days'] as const){
   const value=row[key];if(value!==null&&(!Number.isFinite(value)||value<0)){setMessage('Numeric shipping and return fields must be zero or greater.');setSaving(false);return;}
  }
  if(row.shipping_country&& !/^[A-Z]{2}$/.test(row.shipping_country)){setMessage('Shipping country must be a 2-letter ISO code.');setSaving(false);return;}
  if(row.return_country&& !/^[A-Z]{2}$/.test(row.return_country)){setMessage('Return country must be a 2-letter ISO code.');setSaving(false);return;}
  if(row.gtin&& !/^(?:\\d{8}|\\d{12,14})$/.test(row.gtin)){setMessage('GTIN must be a valid 8, 12, 13 or 14 digit identifier.');setSaving(false);return;}
  const {error}=await supabase.from('product_commerce_metadata').upsert(row,{onConflict:'product_id'});
  if(error)setMessage('Save failed: '+error.message);else setMessage('Commerce metadata saved. Product share pages will use the configured values.');
  setSaving(false);
 };
 return <section className="admin-console-panel"><div className="admin-console-panel-head"><div><div className="eyebrow dark">PRODUCT GOOGLE MERCHANT DATA</div><h2>Shipping, returns & product identifiers</h2><p>Enter only confirmed operating terms and identifiers. Blank fields are omitted from structured data rather than guessed.</p></div><PackageCheck size={22}/></div>
  <div className="tm-commerce-editor"><label>Product<select value={productId} onChange={e=>setProductId(e.target.value)}>{storeProducts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  {product&&<p className="tm-commerce-current"><b>{product.name}</b> · Current catalogue price: {product.priceRange? 'Price on request': '$'+(product.originalPrice||0).toLocaleString('en-US')+' USD'} · ID: {productId}</p>}
  {loading?<p>Loading saved metadata…</p>:<>
   <div className="tm-commerce-grid">
    <label>Stock status<select value={draft.availability} onChange={e=>change('availability',e.target.value)}><option value="">Not confirmed / omit</option><option value="https://schema.org/InStock">In stock</option><option value="https://schema.org/OutOfStock">Out of stock</option><option value="https://schema.org/PreOrder">Pre-order</option><option value="https://schema.org/BackOrder">Back order</option><option value="https://schema.org/Discontinued">Discontinued</option></select></label>
    <label>Return policy type<select value={draft.return_policy_category} onChange={e=>change('return_policy_category',e.target.value)}><option value="">Not confirmed / omit</option><option value="https://schema.org/FiniteReturnWindow">Finite return window</option><option value="https://schema.org/MerchantReturnUnlimitedWindow">Unlimited return window</option><option value="https://schema.org/MerchantReturnNotPermitted">Returns not permitted</option></select></label>
    <label>Return method<select value={draft.return_method} onChange={e=>change('return_method',e.target.value)}><option value="">Not confirmed / omit</option><option value="https://schema.org/ReturnByMail">Return by mail</option><option value="https://schema.org/ReturnInStore">Return in store</option><option value="https://schema.org/ReturnAtKiosk">Return at kiosk</option></select></label>
    <label>Who pays return fees?<select value={draft.return_fees} onChange={e=>change('return_fees',e.target.value)}><option value="">Not confirmed / omit</option><option value="https://schema.org/FreeReturn">Free returns</option><option value="https://schema.org/ReturnFeesCustomerResponsibility">Customer pays return shipping</option><option value="https://schema.org/ReturnShippingFees">Return shipping fee applies</option></select></label>
    {fields.map(([key,label,type])=><label key={key}>{label}<input type={type} min={type==='number'?0:undefined} value={draft[key]} onChange={e=>change(key,e.target.value)} placeholder="Leave blank if unknown"/></label>)}
   </div>
   <p className="tm-commerce-note">Shipping markup is published only when the shipping cost, currency, destination and delivery transit range are all supplied. Return markup requires a policy type, method and fee rule. GTIN/MPN are never generated automatically.</p>
   {message&&<p role="status" className="tm-commerce-message">{message}</p>}
   <button className="btn btn-primary" disabled={saving} onClick={()=>void save()}><Save size={15}/>{saving?'Saving…':'Save product commerce data'}</button>
  </>}
  </div>
 </section>;
}
