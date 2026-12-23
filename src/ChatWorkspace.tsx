import { publicText, type PublicLanguage } from './public-i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import './investment-experience.css';
import './investment-payment.css';
import { supabase, isCurrentUserAdmin } from './lib/supabase';
import { recordVisitorActivity } from './visitor-intelligence';
import { ArrowLeft, ArrowRight, BadgeCheck, CheckCheck, CircleDollarSign, Copy, FileImage, Languages, LoaderCircle, LockKeyhole, MessageCircle, Moon, Plus, RefreshCw, Send, ShieldCheck, Sun, Upload, X } from 'lucide-react';

type Message = { id: string; sender: 'visitor'|'admin'; text: string; attachmentUrl?: string|null; messageType?: string; structuredData?: any; createdAt: number };
type Thread = { id: string; customerId?:string; visitorName: string; visitorEmail: string; enquiryType?:string; hasInvestmentEnquiry?:boolean; enquirySource?:string; vehicleModel?:string; phone?:string; preferredLanguage?:string; visitorId?:string|null; visitorCountry?:string|null; visitorCity?:string|null; visitorRegion?:string|null; visitorSource?:string|null; updatedAt: number; lastMessage: string; status?: string; responderPaused?: boolean };
type VehicleCheckoutDraft = { title:string; slug:string; mode:'cart'|'purchase'; variants:{name:string;price:string}[]; colors:string[]; wheels:string[] };
type VehicleCheckoutForm = { fullName:string; email:string; phone:string; country:string; city:string; address:string; variant:string; color:string; wheels:string; instructions:string };
const emptyVehicleCheckoutForm:VehicleCheckoutForm={fullName:'',email:'',phone:'',country:'',city:'',address:'',variant:'',color:'',wheels:'',instructions:''};

const normalizeIntentText=(value:string)=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'');

const isLikelyCustomerName=(value:string)=>{
 const candidate=String(value||'').trim().replace(/[.!?]+$/g,'');
 const words=candidate.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/\s+/).filter(Boolean);
 const blocked=new Set(['yes','yeah','yep','sure','okay','ok','alright','right','correct','thanks','thank','please','model','tesla','cybertruck','roadster','semi','performance','premium','standard','long','range','version','variant','interested','want','would','like','buy','purchase','continue','proceed','choose','selected','vehicle','car','enquiry','customer']);
 return words.length>=2&&words.length<=5&&words.every(word=>/^[a-z][a-z'’-]*$/i.test(word)&&!blocked.has(word));
};

const errorText = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Please try again.';
const isInvestmentThread = (thread?:Thread) => thread?.enquiryType==='investment' || thread?.hasInvestmentEnquiry===true;
const timeLabel = (stamp:number) => new Date(stamp).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
export function ThemeToggle({className=''}:{className?:string}) {
 const [theme,setTheme]=useState<'light'|'dark'>(()=>{try{return localStorage.getItem('tesla-markets-theme')==='dark'?'dark':'light';}catch{return 'light';}});
 useEffect(()=>{const sync=()=>{let next:'light'|'dark'='light';try{next=localStorage.getItem('tesla-markets-theme')==='dark'?'dark':'light';}catch{}document.documentElement.dataset.theme=next;setTheme(next);};sync();window.addEventListener('tesla-theme-change',sync);return()=>window.removeEventListener('tesla-theme-change',sync);},[]);
 const toggle=()=>{const next=theme==='dark'?'light':'dark';try{localStorage.setItem('tesla-markets-theme',next);localStorage.setItem('tesla-admin-theme',next);}catch{}document.documentElement.dataset.theme=next;setTheme(next);window.dispatchEvent(new Event('tesla-theme-change'));};
 return <button type="button" className={'theme-toggle-button '+className} onClick={toggle} aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} title={theme==='dark'?'Light mode':'Dark mode'}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}<span>{theme==='dark'?'Light':'Dark'}</span></button>;
}


function ManagementAvatar({className='chat-avatar'}:{className?:string}) {
  const [profileUrl,setProfileUrl] = useState('');
  const [fallbackFailed,setFallbackFailed] = useState(false);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      const {data,error}=await supabase.from('site_settings').select('value').eq('key','management_profile').maybeSingle();
      if(!active)return;
      if(!error && typeof data?.value?.url==='string')setProfileUrl(data.value.url);
    };
    void load();
    const channel=supabase.channel('management-profile-live')
      .on('postgres_changes',{event:'*',schema:'public',table:'site_settings',filter:'key=eq.management_profile'},payload=>{
        const next=(payload.new as {value?:{url?:string}}|undefined)?.value?.url;
        if(typeof next==='string')setProfileUrl(next);
      }).subscribe();
    return ()=>{active=false;void supabase.removeChannel(channel);};
  },[]);
  return <span className={'management-avatar '+className}>{profileUrl || !fallbackFailed ? <img src={profileUrl || '/resources/tesla-management-profile'} alt="Tesla Markets Management profile" loading="eager" decoding="async" onError={()=>{if(profileUrl)setProfileUrl('');else setFallbackFailed(true);}}/> : <span className="management-avatar-fallback">TM</span>}</span>;
}

async function ensureCustomerSession(details?:{name:string;email:string;phone:string}) {
  let { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw new Error('Secure customer chat could not start. Anonymous sign-in may need to be enabled in Supabase Authentication settings. ' + error.message);
    user = data.user;
  }
  if (!user) throw new Error('Could not establish a secure customer session.');
  // Never let an authenticated management account become the owner of a public customer conversation.
  // This prevents management replies sent from the public chat route being stored as customer messages.
  const { data: currentProfile, error: roleError } = await supabase.from('customer_profiles').select('is_admin,display_name,email,phone').eq('id',user.id).maybeSingle();
  if (roleError) throw roleError;
  if (currentProfile?.is_admin) throw new Error('You are signed in with the management account. Sign out of management or open the public website in a private browser window to test customer chat.');
  // Reuse verified account/profile details when the enquiry was started from an
  // existing signed-in account. Never overwrite saved contact data with blanks.
  const metadataName = typeof user.user_metadata?.name === 'string' ? user.user_metadata.name.trim() : '';
  const resolvedName = details?.name?.trim() || currentProfile?.display_name?.trim() || metadataName || 'Website visitor';
  const resolvedEmail = details?.email?.trim() || currentProfile?.email?.trim() || user.email || null;
  const resolvedPhone = details?.phone?.trim() || currentProfile?.phone?.trim() || null;
  const { error: profileError } = await supabase.from('customer_profiles').upsert({
    id:user.id, display_name:resolvedName, email:resolvedEmail, phone:resolvedPhone, is_admin:false
  }, { onConflict:'id' });
  if (profileError) throw profileError;
  return user;
}

async function fetchMessages(conversationId:string, viewerId:string):Promise<Message[]> {
  const { data, error } = await supabase.from('support_messages').select('id,sender_id,sender_role,body,attachment_path,created_at,message_type,structured_data').eq('conversation_id',conversationId).order('created_at',{ascending:true});
  if (error) throw error;
  return Promise.all((data||[]).map(async row=>{
    let attachmentUrl:string|null=null;
    if(row.attachment_path){ const {data:asset}=await supabase.storage.from('support-attachments').createSignedUrl(row.attachment_path,3600); attachmentUrl=asset?.signedUrl||null; }
    return { id:row.id, sender:row.sender_role==='management'?'admin':'visitor', text:row.body||'', attachmentUrl, messageType:row.message_type||'text', structuredData:row.structured_data||null, createdAt:new Date(row.created_at).getTime() };
  }));
}

async function invokeCustomerResponder(conversationId:string,messageId:string) {
  const {data,error}=await supabase.functions.invoke('tesla-markets-ai-responder',{body:{conversation_id:conversationId,message_id:messageId}});
  if(error)throw error;
  if(data?.error)throw new Error(String(data.error));
  if(data?.enabled===false)throw new Error('Automated customer replies are currently disabled. Please contact Tesla Markets Management.');
  if(data?.skipped&&data?.reason==='management_takeover_or_closed')throw new Error('This conversation is currently being handled by management.');
  if(data?.ok===false)throw new Error('The automated reply could not be completed. Please try again or contact management.');
  return data;
}

async function uploadAttachment(file:File,userId:string,conversationId:string) {
  if(file.size>3*1024*1024) throw new Error('Choose an image smaller than 3 MB.');
  if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WEBP or GIF image.');
  const ext=file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
  const path=`${userId}/${conversationId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const {error}=await supabase.storage.from('support-attachments').upload(path,file,{contentType:file.type,upsert:false});
  if(error) throw error;
  return path;
}


function RichMessageCard({type,data,onAddToCart,onBuyNow,onSelectVariant,onChoosePaymentMethod,onProceedToPayment,onRemoveCartItem,onPayNow,onInvestmentContinue,onInvestmentStep}:{type?:string;data?:any;onAddToCart?:(data:any)=>void;onBuyNow?:(data:any)=>void;onSelectVariant?:(variant:string,data:any)=>void;onChoosePaymentMethod?:(method:string)=>void;onProceedToPayment?:()=>void;onRemoveCartItem?:(item:any)=>void;onPayNow?:()=>void;onInvestmentContinue?:()=>void;onInvestmentStep?:(action:string,payload:any)=>void}) {
  const [selectedColor,setSelectedColor]=useState(String(data?.selected_color||""));
  const [selectedVariant,setSelectedVariant]=useState(String(data?.selected_variant||""));
  useEffect(()=>{setSelectedVariant(String(data?.selected_variant||""));},[data?.selected_variant]);
  const [selectedWheels,setSelectedWheels]=useState(String(data?.selected_wheels||""));
  const [investmentAmount,setInvestmentAmount]=useState(String(data?.amount||""));
  const [investmentName,setInvestmentName]=useState(String(data?.customer_name||""));
  const [investmentEmail,setInvestmentEmail]=useState(String(data?.customer_email||""));
  const [investmentPhone,setInvestmentPhone]=useState(String(data?.customer_phone||""));
  const [investmentCountry,setInvestmentCountry]=useState(String(data?.customer_country||""));
  const [btcAddressCopied,setBtcAddressCopied]=useState(false);
  const [btcCopyError,setBtcCopyError]=useState("");
  const [btcPaymentConfirmOpen,setBtcPaymentConfirmOpen]=useState(false);
  useEffect(()=>{setBtcAddressCopied(false);setBtcCopyError("");setBtcPaymentConfirmOpen(false);},[data?.wallet_address]);
  const customization=data?.customization&&typeof data.customization==="object"?data.customization:{};
  const colorOptions=Array.isArray(customization.colors)?customization.colors.filter((value:any)=>typeof value==="string"&&value.trim()):[];
  const wheelOptions=Array.isArray(customization.wheels)?customization.wheels.filter((value:any)=>typeof value==="string"&&value.trim()):[];
  const variantOptions=Array.isArray(data?.purchase_variants)?data.purchase_variants:[];
  const activeVariant=variantOptions.find((item:any)=>String(item?.name||"")===selectedVariant);
  const variantBase=Number(String(activeVariant?.price||"").replace(/[^0-9.]/g,""));
  const variantDiscount=Number(activeVariant?.discount_percent||0);
  const variantPromo=activeVariant?.promo_active===true&&Number.isInteger(variantDiscount)&&variantDiscount>=25&&variantDiscount<=70&&Number.isFinite(variantBase)&&variantBase>0;
  const variantSale=variantPromo?Math.round(variantBase*(1-variantDiscount/100)*100)/100:variantBase;
  const money=(amount:number)=>"$"+amount.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  const configuredData={...data,selected_variant:selectedVariant||null,selected_color:selectedColor||null,selected_wheels:selectedWheels||null};
  if(!type || type==='text' || !data || typeof data!=='object') return null;
  const journeyStep=type==='investment_summary'?String(data.journey_step||''):'';
  if(journeyStep){
    const usd=(value:string)=>{const n=Number(value);return Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n):'—';};
    const amountValid=investmentAmount.trim()!==''&&Number.isFinite(Number(investmentAmount))&&Number(investmentAmount)>0&&Number(investmentAmount)<=1000000000000;
    const detailsValid=investmentName.trim().length>=2&&/^\S+@\S+\.\S+$/.test(investmentEmail.trim())&&investmentPhone.trim().length>=5&&investmentCountry.trim().length>=2;
    return <article className="tm-rich-card tm-rich-card-investment_summary tm-investment-stage-card">
      <div className="tm-rich-card-top"><span className="tm-rich-card-brand">TESLA MARKETS</span><span className="tm-investment-stage-step">{journeyStep==='welcome'?'WELCOME':journeyStep==='amount'?'STEP 01 OF 04':journeyStep==='details'?'STEP 02 OF 04':journeyStep==='review'?'STEP 03 OF 04':journeyStep==='submitted'?'CONFIRMATION':['payment_info','payment_waiting','payment_method_review','payment_address','payment_reported','payment_verified'].includes(journeyStep)?'INFORMATION UPDATE':'CONFIRMATION'}</span></div>
      {journeyStep==='welcome'&&<>
        <div className="tm-rich-card-heading"><h3>Welcome to Tesla Markets</h3><p>Your investment information journey starts here.</p></div>
        <section className="tm-investment-overview"><div className="tm-investment-overview-kicker">MARKET IDENTIFIER · NASDAQ</div><div className="tm-investment-symbol-row"><strong>TSLA</strong><span>NASDAQ · COMMON STOCK</span></div><p className="tm-investment-positive-copy">Explore Tesla, Inc. and its publicly traded shares (NASDAQ: TSLA) through a guided, step-by-step conversation.</p><div className="tm-investment-next-step"><span>YOUR NEXT STEP</span><b>Select Continue to begin. We will guide you through each stage.</b></div></section>
        {onInvestmentStep&&<button type="button" className="tm-investment-continue-button" onClick={()=>onInvestmentStep('continue',{})}>Continue <ArrowRight size={17}/></button>}
      </>}
      {journeyStep==='amount'&&<>
        <div className="tm-rich-card-heading"><h3>How much would you like to invest?</h3><p>Enter your intended amount in US dollars.</p></div>
        {onInvestmentStep?<form className="tm-investment-stage-form" onSubmit={event=>{event.preventDefault();if(amountValid)onInvestmentStep('amount',{amount:Number(investmentAmount)});}}>
          <label htmlFor="tm-chat-investment-amount">AMOUNT (USD)</label><div className="tm-investment-currency-input"><span>$</span><input id="tm-chat-investment-amount" type="number" inputMode="decimal" min="0.01" max="1000000000000" step="0.01" required value={investmentAmount} onChange={event=>setInvestmentAmount(event.target.value)} placeholder="Enter amount in USD"/></div>
          <small>Currency: USD · US dollars only</small><button className="tm-investment-continue-button" type="submit" disabled={!amountValid}>Continue <ArrowRight size={17}/></button>
        </form>:<p className="tm-rich-card-note">The customer is entering an amount in USD.</p>}
      </>}
      {journeyStep==='details'&&<>
        <div className="tm-rich-card-heading"><h3>Your contact information</h3><p>Provide the details management can use to respond to your enquiry.</p></div>
        {onInvestmentStep?<form className="tm-investment-stage-form" onSubmit={event=>{event.preventDefault();if(detailsValid)onInvestmentStep('details',{name:investmentName.trim(),email:investmentEmail.trim(),phone:investmentPhone.trim(),country:investmentCountry.trim(),amount:data.amount});}}>
          <label htmlFor="tm-chat-investment-name">FULL NAME</label><input id="tm-chat-investment-name" required maxLength={120} value={investmentName} onChange={event=>setInvestmentName(event.target.value)} placeholder="Your full name"/>
          <label htmlFor="tm-chat-investment-email">EMAIL ADDRESS</label><input id="tm-chat-investment-email" type="email" required maxLength={254} value={investmentEmail} onChange={event=>setInvestmentEmail(event.target.value)} placeholder="you@example.com"/>
          <label htmlFor="tm-chat-investment-phone">PHONE NUMBER</label><input id="tm-chat-investment-phone" type="tel" required maxLength={40} value={investmentPhone} onChange={event=>setInvestmentPhone(event.target.value)} placeholder="Include country code"/>
          <label htmlFor="tm-chat-investment-country">COUNTRY</label><input id="tm-chat-investment-country" required maxLength={80} value={investmentCountry} onChange={event=>setInvestmentCountry(event.target.value)} placeholder="Your country"/>
          <button className="tm-investment-continue-button" type="submit" disabled={!detailsValid}>Review enquiry <ArrowRight size={17}/></button>
        </form>:<p className="tm-rich-card-note">Investment amount: {usd(String(data.amount||''))} USD. Customer contact details are being collected in the conversation.</p>}
      </>}
      {journeyStep==='review'&&<>
        <div className="tm-rich-card-heading"><h3>Review your enquiry</h3><p>Check the information below before submitting it to management.</p></div>
        <section className="tm-rich-card-section"><h4>Investment enquiry summary</h4><dl><div><dt>Requested amount</dt><dd>{usd(String(data.amount||''))} USD</dd></div><div><dt>Full name</dt><dd>{String(data.customer_name||'')}</dd></div><div><dt>Email address</dt><dd>{String(data.customer_email||'')}</dd></div><div><dt>Phone number</dt><dd>{String(data.customer_phone||'')}</dd></div><div><dt>Country</dt><dd>{String(data.customer_country||'')}</dd></div></dl></section>
        {onInvestmentStep&&<button type="button" className="tm-investment-continue-button" onClick={()=>onInvestmentStep('submit',data)}>Submit enquiry <ArrowRight size={17}/></button>}
      </>}
      {journeyStep==='submitted'&&<>
        <div className="tm-rich-card-heading"><h3>Thank you</h3><p>Your enquiry has been received. Management will coordinate the next step in this conversation.</p></div>
        <div className="tm-investment-next-step"><span>ENQUIRY STATUS</span><b>Submitted · Conversation open</b></div>
      </>}
      {journeyStep==='payment_info'&&<>
        <div className="tm-rich-card-heading"><h3>Bitcoin payment information</h3><p>Your selected payment method is Bitcoin. Review the exact amount below before continuing.</p></div>
        <div className="tm-btc-payment-brand"><span className="tm-btc-coin">₿</span><div><b>Bitcoin (BTC)</b><small>BITCOIN NETWORK</small></div></div>
        <section className="tm-btc-payment-amount"><span>EXACT REQUESTED AMOUNT</span><strong>{usd(String(data.amount||''))} USD</strong><p>Send exactly the amount shown. The BTC wallet address will be supplied separately by Tesla Markets Management.</p></section>
        {onInvestmentStep&&<button type="button" className="tm-investment-continue-button" onClick={()=>onInvestmentStep('payment_continue',{})}>Continue <ArrowRight size={17}/></button>}
      </>}
      {journeyStep==='payment_waiting'&&<>
        <div className="tm-rich-card-heading"><h3>Preparing your BTC address</h3><p>Your payment request is with an authorized representative. Please wait while the broker-provided address is confirmed and sent to you.</p></div>
        <div className="tm-btc-waiting"><span className="tm-btc-spinner"/><b>Waiting for payment address</b><small>Keep this conversation open. Do not send funds until the address appears in this chat.</small></div>
        <section className="tm-btc-payment-amount"><span>EXACT REQUESTED AMOUNT</span><strong>{usd(String(data.amount||''))} USD</strong></section>
      </>}
      {journeyStep==='payment_method_review'&&<>
        <div className="tm-rich-card-heading"><h3>Payment method review update</h3><p>Tesla Markets Management has posted an update. The previous waiting status is no longer active. Please wait for any further information from management.</p></div>
        <div className="tm-investment-next-step"><span>ENQUIRY STATUS</span><b>Management update sent · Waiting status cleared</b></div>
      </>}
      {journeyStep==='payment_address'&&<>
        <div className="tm-rich-card-heading"><h3>Your Bitcoin payment address</h3><p>Use the BTC address provided by management and send exactly the requested amount over the Bitcoin network.</p></div>
        <div className="tm-btc-payment-brand"><span className="tm-btc-coin">₿</span><div><b>Bitcoin (BTC)</b><small>NETWORK · BTC ONLY</small></div></div>
        <section className="tm-btc-payment-amount"><span>EXACT REQUESTED AMOUNT</span><strong>{usd(String(data.amount||''))} USD</strong></section>
        <div className="tm-btc-address-box"><span>AUTHORIZED BROKER BTC ADDRESS</span><code onCopy={()=>{setBtcAddressCopied(true);setBtcCopyError('');}}>{String(data.wallet_address||'')}</code><button type="button" aria-live="polite" onClick={async()=>{try{await navigator.clipboard.writeText(String(data.wallet_address||''));setBtcAddressCopied(true);setBtcCopyError('');}catch{setBtcAddressCopied(false);setBtcCopyError('Clipboard access was blocked. Please select and copy the address manually.');}}}><Copy size={15}/> {btcAddressCopied?'Address copied ✓':'Copy address'}</button>{btcAddressCopied&&<small className="tm-btc-copy-status">Address copied on this device.</small>}{btcCopyError&&<small className="tm-btc-copy-error" role="alert">{btcCopyError}</small>}</div>
        <p className="tm-rich-card-note">Network: Bitcoin (BTC). Confirm the address and network carefully before sending. Transfers may be irreversible.</p>
        {onInvestmentStep&&<button type="button" className="tm-investment-continue-button" onClick={()=>setBtcPaymentConfirmOpen(true)}>I have sent payment <ArrowRight size={17}/></button>}
        {btcPaymentConfirmOpen&&<div className="tm-btc-confirm-overlay"><section className="tm-btc-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="tm-btc-payment-title"><span className="tm-btc-confirm-kicker">SECOND CONFIRMATION</span><h3 id="tm-btc-payment-title">Are you sure you have sent the Bitcoin payment?</h3><p>Only confirm if you have actually sent the requested Bitcoin payment. This notifies management to verify your payment; it does not mean the funds have been received.</p><div className="tm-btc-confirm-actions"><button type="button" className="tm-btc-confirm-secondary" onClick={()=>setBtcPaymentConfirmOpen(false)}>No, go back</button><button type="button" className="tm-btc-confirm-primary" onClick={()=>{setBtcPaymentConfirmOpen(false);onInvestmentStep?.('payment_sent',{});}}>Yes, I sent it</button></div></section></div>}
      </>}
      {journeyStep==='payment_reported'&&<>
        <div className="tm-rich-card-heading"><h3>Payment notification received</h3><p>Thank you for letting us know. Management is now checking the payment status with the authorized broker. No receipt upload is required.</p></div>
        <div className="tm-btc-waiting"><span className="tm-btc-spinner"/><b>Awaiting payment verification</b><small>Keep this conversation open. We will send an update here when verification is complete.</small></div>
      </>}
      {journeyStep==='payment_verified'&&<>
        <div className="tm-rich-card-heading"><h3>Thank you for investing with Tesla Markets</h3><p>Your payment has been verified with the authorized broker. Thank you for choosing Tesla Markets.</p></div>
        <div className="tm-investment-next-step"><span>PAYMENT STATUS</span><b>Successfully verified by management</b></div>
        <p className="tm-rich-card-note">Your broker remains the source of official account and investment records.</p>
      </>}
    </article>;
  }
  const rows=(value:any)=>Array.isArray(value)?value.filter((x:any)=>x&&typeof x.label==='string'&&x.value!==undefined):[];
  const title=String(data.title|| (type==='vehicle_card'?'Vehicle information':type==='investment_summary'?'Investment enquiry summary':type==='customer_details'?'Customer information':'Tesla Markets information'));
  const slug=String(data.vehicle_slug||(/cybertruck/i.test(title)?'cybertruck':/roadster/i.test(title)?'roadster':/semi/i.test(title)?'semi':/model\s*3/i.test(title)?'model-3':/model\s*y/i.test(title)?'model-y':''));
  // Cart cards must not invent a generic vehicle photo when the exact selected
  // trim has no verified matching image. Other vehicle cards keep their fallback.
  const fallbackImage=type==='cart_summary'?'':(slug?'/resources/'+slug+'-1.jpg':'');
  const imageUrl=type==='investment_summary'||type==='cart_summary'?'':(typeof data.image_url==='string'&&data.image_url.trim()?data.image_url:fallbackImage);
  const galleryCounts:Record<string,number>={'model-3':5,'model-y':5,'cybertruck':10,'roadster':5,'semi':10};
  const gallery=type==='investment_summary'?[]:(Array.isArray(data.gallery_urls)&&data.gallery_urls.length?data.gallery_urls.filter((url:any)=>typeof url==='string'&&url.trim()):Array.from({length:galleryCounts[slug]||0},(_,index)=>'/resources/'+slug+'-'+(index+1)+'.jpg'));
  const metrics=rows(data.metrics), fields=rows(data.fields);
  const sections=Array.isArray(data.sections)?data.sections.filter((x:any)=>x&&typeof x.title==='string'):[];
  return <article className={'tm-rich-card tm-rich-card-'+type}>
    <div className="tm-rich-card-top"><span className="tm-rich-card-brand">TESLA MARKETS</span>{data.status&&type!=='investment_summary'&&<span className={'tm-rich-card-status '+(String(data.status).toLowerCase().includes('pending')?'pending':'')}>{String(data.status).toUpperCase()}</span>}</div>
    {imageUrl&&<img className="tm-rich-card-image" src={imageUrl} alt={title+' vehicle'} loading="lazy" decoding="async" onError={event=>{const image=event.currentTarget;if(fallbackImage&&image.dataset.fallback!=='tried'&&image.src!==new URL(fallbackImage,window.location.origin).href){image.dataset.fallback='tried';image.src=fallbackImage;}else{image.style.display='none';}}}/>}
    {gallery.length>1&&<div className="tm-rich-card-gallery">{gallery.slice(1,4).map((url:string,index:number)=><img key={url} src={url} alt={title+' gallery '+(index+2)} loading="lazy" decoding="async" onError={event=>{event.currentTarget.style.display='none';}}/>)}</div>}
    <div className="tm-rich-card-heading"><h3>{type==='investment_summary'?'Tesla, Inc. shares':title}</h3>{type!=='investment_summary'&&data.subtitle&&<p>{String(data.subtitle)}</p>}{type!=='investment_summary'&&data.description&&<p className="tm-rich-card-description">{String(data.description)}</p>}</div>
    {type==='investment_summary'&&<section className="tm-investment-overview" aria-label="TSLA share information">
      <div className="tm-investment-overview-kicker">MARKET IDENTIFIER · NASDAQ</div>
      <div className="tm-investment-symbol-row"><strong>TSLA</strong><span>NASDAQ · COMMON STOCK</span></div>
      <p className="tm-investment-positive-copy">Tesla, Inc. is listed on Nasdaq under the ticker symbol TSLA. Explore verified company and market information before making independent decisions.</p>
      <div className="tm-investment-next-step"><span>IN THIS CONVERSATION</span><b>Ask about the company, its shares or market terminology.</b></div>
    </section>}
    {type==='investment_summary'&&onInvestmentContinue&&<button type="button" className="tm-investment-continue-button" onClick={onInvestmentContinue}>Continue <ArrowRight size={17}/></button>}
    {data.amount&&<div className="tm-rich-card-amount"><span>{variantPromo?"PROMOTIONAL PRICE":String(data.amount_label||'AMOUNT')}</span><strong>{variantBase>0?money(variantSale):String(data.amount)}</strong>{variantPromo&&<small>{variantDiscount}% OFF · Was {money(variantBase)}</small>}</div>}
    {(type==='vehicle_card'||type==='vehicle_purchase_prompt')&&(colorOptions.length>0||wheelOptions.length>0)&&<section className="tm-rich-card-section tm-vehicle-customisation"><h4>Customise your vehicle</h4>{colorOptions.length>0&&<div className="tm-custom-option"><label htmlFor={'tm-color-'+slug}>Preferred exterior colour</label><select id={'tm-color-'+slug} value={selectedColor} onChange={event=>setSelectedColor(event.target.value)}><option value="">Choose a colour</option>{colorOptions.map((value:string,i:number)=><option key={i} value={value}>{value}</option>)}</select></div>}{wheelOptions.length>0&&<div className="tm-custom-option"><label htmlFor={'tm-wheel-'+slug}>Preferred wheels</label><select id={'tm-wheel-'+slug} value={selectedWheels} onChange={event=>setSelectedWheels(event.target.value)}><option value="">Choose wheels</option>{wheelOptions.map((value:string,i:number)=><option key={i} value={value}>{value}</option>)}</select></div>}<p>Preferences are subject to the selected version, market availability and management confirmation.</p></section>}
    {metrics.length>0&&<div className="tm-rich-card-metrics">{metrics.map((item:any,i:number)=><div className="tm-rich-card-metric" key={i}><strong>{String(item.value)}</strong><span>{String(item.label)}</span></div>)}</div>}
    {type==='cart_summary'&&Array.isArray(data.cart_items)?<section className="tm-rich-card-section tm-cart-items-section"><h4>Selected vehicles</h4>{data.cart_items.length>0?data.cart_items.map((item:any,i:number)=><div key={String(item.slug)+'-'+String(item.variant||'')+'-'+i} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'12px 0',borderBottom:'1px solid #e5e7eb'}}><div style={{minWidth:0,flex:1}}><strong style={{display:'block',fontSize:13}}>{String(item.model||item.slug)}{item.variant?' · '+String(item.variant):''} × {Number(item.quantity||1)}</strong><span style={{display:'block',fontSize:12,color:'#69727b',marginTop:4}}>{money(Number(item.unit_price_usd||0)*Number(item.quantity||1))}{Number(item.discount_percent||0)>0?' ('+Number(item.discount_percent)+'% discount; was '+money(Number(item.original_unit_price_usd||item.unit_price_usd||0)*Number(item.quantity||1))+')':''}</span></div><button type="button" onClick={()=>onRemoveCartItem?.(item)} disabled={!onRemoveCartItem} aria-label={'Remove '+String(item.model||item.slug)+' from cart'} style={{border:'1px solid #d8dce0',background:'#fff',color:'#b42318',borderRadius:8,padding:'8px 12px',fontWeight:700,fontSize:12,whiteSpace:'nowrap'}}>Remove</button></div>):<p>Your cart is empty. Add a vehicle to continue.</p>}</section>:fields.length>0&&type!=='investment_summary'&&<section className="tm-rich-card-section"><h4>{String(data.fields_title||'Customer information')}</h4><dl>{fields.map((item:any,i:number)=><div key={i}><dt>{String(item.label)}</dt><dd>{String(item.value)}</dd></div>)}</dl></section>}
    {type!=='investment_summary'&&sections.map((section:any,i:number)=><section className="tm-rich-card-section" key={i}><h4>{section.title}</h4><dl>{rows(section.rows).map((item:any,j:number)=>{let value=item.value;if(section.title==="Vehicle and version"&&activeVariant){if(item.label==="Preferred version")value=selectedVariant;if(item.label==="Original selected price"&&variantBase>0)value=money(variantBase);if(item.label==="Christmas discount")value=variantPromo?variantDiscount+"% OFF":"No active discount";if(item.label==="You save"&&variantBase>0)value=money(variantBase-variantSale);if(item.label==="Christmas price"&&variantBase>0)value=money(variantSale);}return <div key={j}><dt>{String(item.label)}</dt><dd>{String(value)}</dd></div>})}</dl></section>)}
    {(type==='vehicle_purchase_prompt'||type==='vehicle_card')&&Array.isArray(data.purchase_variants)&&data.purchase_variants.length>1&&<section className="tm-rich-card-section"><h4>Choose your preferred version</h4><p>Select the exact configuration you want. You can change it before submitting your enquiry.</p><div className="tm-variant-choice-list">{data.purchase_variants.map((variant:any,i:number)=>{const selected=selectedVariant===String(variant.name||'');const original=Number(String(variant.original_price||variant.price||'').replace(/[^0-9.]/g,''));const discount=Number(variant.discount_percent||0);const active=variant.promo_active===true&&Number.isInteger(discount)&&discount>=25&&discount<=70&&original>0;const sale=active?Math.round(original*(1-discount/100)*100)/100:original;const saved=active?original-sale:0;const priceLabel=active?("$"+sale.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" · "+discount+"% OFF · Save $"+saved.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" · Was $"+original.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})):String(variant.price||'Price to be confirmed');return <button type="button" aria-pressed={selected} className={'tm-variant-choice '+(selected?'selected':'')} key={variant.name||i} onClick={()=>{const next=String(variant.name);setSelectedVariant(next);onSelectVariant?.(next,data);}}><span><b>{String(variant.name)}</b><small>{priceLabel}</small></span><strong>{selected?'Selected':'Select version'}</strong></button>})}</div><p className="tm-variant-selected-hint" aria-live="polite">{selectedVariant?selectedVariant+' selected. Next, enter your details to continue.':'Choose a version, then enter your details to continue.'}</p></section>}{(type==='vehicle_card'||type==='vehicle_purchase_prompt')&&onBuyNow&&<button type="button" className="tm-buy-now-button" onClick={()=>onBuyNow(configuredData)}>{type==='vehicle_purchase_prompt'?'Enter or edit details':'Start purchase'}</button>}{(type==='vehicle_card'||type==='vehicle_purchase_prompt')&&onAddToCart&&<button type="button" className="tm-add-cart-button" onClick={()=>onAddToCart(configuredData)}>Add to cart</button>}
    {Array.isArray(data.payment_methods)&&data.payment_methods.length>0&&<section className="tm-payment-method-grid" aria-label="Payment methods">{data.payment_methods.filter((method:any)=>['Apple Pay','Chime','Zelle','PayPal','Gift Card'].includes(String(method))).map((method:string)=><button type="button" key={method} onClick={()=>onChoosePaymentMethod?.(method)}><img className="tm-payment-method-logo" src={'https://cdn.simpleicons.org/'+method.toLowerCase().replace(/\s+/g,'')} alt={method+' logo'} loading="lazy" style={{width:34,height:34,objectFit:'contain'}} onError={event=>{event.currentTarget.style.display='none';const fallback=event.currentTarget.nextElementSibling as HTMLElement|null;if(fallback)fallback.style.display='grid';}}/><span className="tm-payment-method-fallback" style={{display:'none'}}>{method==='Apple Pay'?'':method==='Chime'?'C':method==='Zelle'?'Z':method==='Gift Card'?'G':'P'}</span><b>{method}</b><span className="tm-payment-method-arrow">›</span></button>)}</section>}{type==='cart_summary'&&Array.isArray(data.cart_items)&&data.cart_items.length>0&&onPayNow&&<button type="button" className="tm-buy-now-button" onClick={onPayNow}>PAY NOW</button>}{type==='proforma_invoice'&&onProceedToPayment&&<button type="button" className="tm-buy-now-button" onClick={onProceedToPayment}>PROCEED TO PAYMENT</button>}{data.note&&type!=='investment_summary'&&<p className="tm-rich-card-note">{String(data.note)}</p>}
    {type==='payment_card'&&typeof data.payment_url==='string'&&/^https:\/\//i.test(data.payment_url)&&<a className="tm-buy-now-button" href={data.payment_url} target="_blank" rel="noopener noreferrer">Pay securely</a>}
  </article>;
}

type SupportEmailAccess = {
  session_token: string;
  conversation_id: string;
  customer_id: string;
  expires_at?: string;
};

function getSupportEmailAccessToken(): string {
  try {
    const fragment = window.location.hash.replace(/^#/, "");
    const params = new URLSearchParams(fragment);
    const token = params.get("access") || "";
    return /^[0-9a-f]{64}$/.test(token) ? token : "";
  } catch {
    return "";
  }
}

function readStoredSupportEmailAccess(): SupportEmailAccess | null {
  try {
    const value = JSON.parse(sessionStorage.getItem("tesla-markets-support-email-session") || "null");
    if (value && /^[0-9a-f]{64}$/.test(value.session_token) &&
      /^[0-9a-f-]{36}$/i.test(value.conversation_id) &&
      /^[0-9a-f-]{36}$/i.test(value.customer_id)) return value as SupportEmailAccess;
  } catch {}
  return null;
}

function hasSupportEmailAccess(): boolean {
  try {
    return Boolean(getSupportEmailAccessToken() || readStoredSupportEmailAccess());
  } catch {
    return Boolean(getSupportEmailAccessToken());
  }
}

function EmailLinkedSupportChat({ onBack, language = 'en' }: { onBack: () => void; language?: PublicLanguage }) {
  const tr = (value: string) => publicText(value, language);
  const [access, setAccess] = useState<SupportEmailAccess | null>(() => readStoredSupportEmailAccess());
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const messageListRef = useRef<HTMLDivElement | null>(null);

  const invokeAccess = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("tesla-support-access", { body });
    if (error) throw error;
    if (data?.error) throw new Error(String(data.error));
    return data;
  };

  const applyMessages = (rows: any[]) => {
    setMessages((rows || []).map((row: any) => ({
      id: String(row.id),
      sender: row.sender_role === "management" ? "admin" : "visitor",
      text: String(row.body || ""),
      attachmentUrl: row.attachment_url || null,
      messageType: row.message_type || "text",
      structuredData: row.structured_data || null,
      createdAt: new Date(row.created_at).getTime(),
    })));
  };

  const refresh = async (session: SupportEmailAccess) => {
    const data = await invokeAccess({ action: "get_messages", session_token: session.session_token });
    applyMessages(data.messages || []);
  };

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        let current = readStoredSupportEmailAccess();
        const emailToken = getSupportEmailAccessToken();
        const requestedConversation = new URLSearchParams(window.location.search).get("conversation") || "";
        if (emailToken) {
          // The credential is carried in the URL fragment (never sent to the web server).
          // Remove it immediately so browser history and copied URLs do not retain it.
          window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
        }

        // Reopening an email in the same browser can reuse its still-valid session.
        // If that session has expired, exchange the fresh one-time token in the email.
        if (current && requestedConversation && current.conversation_id === requestedConversation) {
          try {
            await refresh(current);
          } catch {
            current = null;
          }
        }
        if (!current && emailToken) {
          const data = await invokeAccess({ action: "exchange", token: emailToken });
          current = {
            session_token: String(data.session_token || ""),
            conversation_id: String(data.conversation_id || ""),
            customer_id: String(data.customer_id || ""),
            expires_at: String(data.expires_at || ""),
          };
          if (!/^[0-9a-f]{64}$/.test(current.session_token) ||
            !/^[0-9a-f-]{36}$/i.test(current.conversation_id) ||
            !/^[0-9a-f-]{36}$/i.test(current.customer_id) ||
            (requestedConversation && current.conversation_id !== requestedConversation)) {
            throw new Error("The secure conversation session could not be established.");
          }
          sessionStorage.setItem("tesla-markets-support-email-session", JSON.stringify(current));
        }
        if (!current) throw new Error("Open the latest support email to return to your conversation.");
        if (!requestedConversation || current.conversation_id !== requestedConversation) {
          await refresh(current);
        }
        if (active) {
          setAccess(current);
          setProblem("");
        }
      } catch (error) {
        try { sessionStorage.removeItem("tesla-markets-support-email-session"); } catch {}
        if (active) setProblem(errorText(error));
      } finally {
        if (active) setLoading(false);
      }
    };
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!access) return;
    let active = true;
    const timer = window.setInterval(() => {
      void refresh(access).then(() => {
        if (active) setProblem("");
      }).catch(error => {
        if (active) setProblem(errorText(error));
      });
    }, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [access?.session_token]);

  useEffect(() => {
    messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !access || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await invokeAccess({ action: "send_message", session_token: access.session_token, message });
      setDraft("");
      await refresh(access);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return <section className="chat-fullscreen customer-chat-screen">
    <header className="chat-appbar">
      <button type="button" onClick={onBack} aria-label={tr("Back to website")}><ArrowLeft size={18}/><span>{tr("Back")}</span></button>
      <div className="chat-appbar-brand"><ManagementAvatar className="chat-brand-avatar"/><div><b>Tesla Markets Management <BadgeCheck className="chat-verified-badge" size={16} fill="#1685e8" color="#1685e8" aria-label="Verified management profile"/></b><small>SECURE CONVERSATION</small></div></div>
      <ThemeToggle className="chat-theme-toggle"/>
    </header>
    <div className="chat-full-body"><div className="chat-conversation-shell">
      <div className="chat-panel live-chat-panel">
        <div ref={messageListRef} className="chat-messages live-chat-messages">
          <div className="chat-day-divider"><span>{tr("Your saved conversation")}</span></div>
          {messages.map(message => {
            const investmentPrompt = message.messageType === "investment_summary" && !!message.structuredData?.journey_step;
            const mine = message.sender === "visitor" && !investmentPrompt;
            return <div key={message.id} className={"chat-message-row " + (mine ? "mine" : "theirs")}>
              <div className={"chat-bubble " + (mine ? "you" : "team")}>
                {message.messageType && message.messageType !== "text" && <RichMessageCard type={message.messageType} data={message.structuredData}/>}
                {message.text && (!message.messageType || message.messageType === "text" || !message.structuredData) && <p data-no-translate>{message.text}</p>}
                {message.attachmentUrl && <a href={message.attachmentUrl} target="_blank" rel="noreferrer"><img className="chat-attachment" src={message.attachmentUrl} alt="Shared attachment"/></a>}
                <small>{message.sender === "admin" || investmentPrompt ? tr("Tesla Markets Management") : tr("You")} · {timeLabel(message.createdAt)}</small>
              </div>
            </div>;
          })}
          {loading && <p className="chat-error" role="status">{tr("Opening your saved conversation…")}</p>}
          {!loading && !messages.length && <p className="chat-context-card">{tr("Your conversation is ready. Send a message to continue.")}</p>}
        </div>
        {problem && <p className="chat-error" role="alert">{problem}</p>}
        <form className="chat-compose live-chat-compose" onSubmit={send}>
          <textarea value={draft} rows={1} maxLength={4000} onChange={event=>setDraft(event.target.value)} placeholder={tr("Type a message…")} aria-label={tr("Write your message")} onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();event.currentTarget.form?.requestSubmit();}}}/>
          <button className="chat-send-button" disabled={busy || loading || !access || !draft.trim()} aria-label={tr("Send message")}>{busy ? <LoaderCircle className="spin" size={18}/> : <Send size={17}/>}</button>
        </form>
        <p className="tm-chat-return-note"><LockKeyhole size={13}/> Your messages remain in this conversation.</p>
      </div>
    </div></div>
  </section>;
}


function LegacyChatWorkspace({ onBack, language = 'en' }: { onBack: () => void; language?: PublicLanguage }) {
  const tr = (value: string) => publicText(value, language);
  const [threadId,setThreadId] = useState('');
    const [messages,setMessages] = useState<Message[]>([]);
  const [draft,setDraft] = useState('');
  const [busy,setBusy] = useState(false);
  const [isTyping,setIsTyping] = useState(false);
  const [problem,setProblem] = useState('');
  const [images,setImages] = useState<File[]>([]);
  const [attachOpen,setAttachOpen] = useState(false);
  const [context,setContext] = useState(()=>{try{return JSON.parse(localStorage.getItem('tesla-markets-enquiry-intent')||sessionStorage.getItem('tesla-markets-enquiry-intent')||'null')?.context||localStorage.getItem('tesla-markets-chat-context')||sessionStorage.getItem('tesla-markets-chat-context')||'';}catch{return localStorage.getItem('tesla-markets-chat-context')||sessionStorage.getItem('tesla-markets-chat-context')||'';}});
  const [intent] = useState<any>(()=>{try{return JSON.parse(localStorage.getItem('tesla-markets-enquiry-intent')||sessionStorage.getItem('tesla-markets-enquiry-intent')||'null');}catch{return null;}});
  const [customerDetails,setCustomerDetails] = useState<{name:string;email:string;phone:string}>(()=>{try{return JSON.parse(localStorage.getItem('tesla-markets-customer-details')||'null')||JSON.parse(sessionStorage.getItem('tesla-markets-customer-details')||'null')||{name:'',email:'',phone:''};}catch{return {name:'',email:'',phone:''};}});
  const [vehicleCheckout,setVehicleCheckout]=useState<VehicleCheckoutDraft|null>(null);
  const [vehicleCheckoutForm,setVehicleCheckoutForm]=useState<VehicleCheckoutForm>(emptyVehicleCheckoutForm);
  const [checkoutSubmitting,setCheckoutSubmitting]=useState(false);
  const checkoutSubmitLock=useRef(false);
  const [enquiryKind,setEnquiryKind] = useState('Buying');
  const [booting,setBooting] = useState(true);
  const [viewerId,setViewerId] = useState('');
  const investmentActionLock=useRef(false);
  const messagesRef = useRef<HTMLDivElement|null>(null);
  const nearBottomRef = useRef(true);
  const lastMessageIdRef = useRef('');
  const initializedIntentRef = useRef(false);
  useEffect(() => {
    let active=true;
    (async()=>{
      const isInvestmentIntent=intent?.type==='investment';
      try {
        // Vehicle enquiries must still open when an existing signed-in customer
        // has no cached browser contact details. ensureCustomerSession restores
        // their saved profile/email instead of silently leaving a dead composer.
        const user=await ensureCustomerSession(customerDetails.name?customerDetails:undefined);
        if(!active)return;
        setViewerId(user.id);
        let id=localStorage.getItem('tesla-markets-enquiry-id')||'';
        if(id){
          const {data,error}=await supabase.from('support_conversations').select('id').eq('id',id).eq('customer_id',user.id).maybeSingle();
          if(error)throw error;
          if(!data)id='';
        }
        // An enquiry intent creates one fresh conversation for this component
        // instance only. Re-renders or profile edits must not create duplicates.
        if(intent && !initializedIntentRef.current){
          id='';
          localStorage.removeItem('tesla-markets-enquiry-id');
          initializedIntentRef.current=true;
        }
        let createdNewConversation=false;
        if(!id){
          const {data,error}=await supabase.from('support_conversations').insert({
            customer_id:user.id,
            subject:(intent?.type==='investment'?'TSLA information enquiry':context.slice(0,160)||'Website enquiry').slice(0,160),
            status:'open',
            preferred_language:language,
            visitor_id:localStorage.getItem('tesla-markets-visitor-id')||null,
            visitor_email:customerDetails.email||user.email||null,
            contact_phone:customerDetails.phone||null,
            enquiry_type:intent?.type==='vehicle'?'vehicle':(intent?.type||'general'),
            enquiry_source:intent?.source||'Website chat',
            vehicle_model:intent?.vehicleModel||null
          }).select('id').single();
          if(error)throw error;
          id=data.id;
          createdNewConversation=true;
          localStorage.setItem('tesla-markets-enquiry-id',id);
          if(intent?.type==='investment') recordVisitorActivity('investment_started','investment','Investment enquiry journey opened');
          else if(intent?.type==='vehicle') recordVisitorActivity('vehicle_enquiry_started','vehicle-'+(intent.vehicleModel||'unknown'),'Vehicle enquiry journey opened',{model_id:intent.vehicleModel||null});
          else recordVisitorActivity('enquiry_started','enquiry','Website enquiry journey opened');
        }
        if(intent){
          localStorage.removeItem('tesla-markets-enquiry-intent');
          sessionStorage.removeItem('tesla-markets-enquiry-intent');
        }
        if(active){setThreadId(id);setBooting(false);}

        // Investment onboarding is a sequence of durable chat cards. It must not
        // send the completed form as one opening message to the generic AI responder.
        if(isInvestmentIntent){
          const {data:existingCard,error:existingCardError}=await supabase.from('support_messages')
            .select('id').eq('conversation_id',id).eq('message_type','investment_summary')
            .contains('structured_data',{journey_step:'welcome'}).limit(1).maybeSingle();
          if(existingCardError)throw existingCardError;
          if(!existingCard){
            const {error:welcomeError}=await supabase.from('support_messages').insert({
              conversation_id:id,sender_id:user.id,sender_role:'customer',body:'Welcome to Tesla Markets — your guided investment information enquiry starts here.',
              message_type:'investment_summary',
              structured_data:{journey_step:'welcome',title:'Tesla, Inc. shares',subtitle:'NASDAQ LISTED · TSLA'}
            });
            if(welcomeError)throw welcomeError;
          }
          if(active)setMessages(await fetchMessages(id,user.id));
        } else if(context.trim()&&(createdNewConversation||!!intent)){
          const initialBody=intent?.type==='vehicle'?'Vehicle enquiry details: '+context.trim():intent?.type==='investment'?['I would like information about Tesla, Inc. and its publicly traded shares (NASDAQ: TSLA).',context.trim()].filter(Boolean).join('\n'):context.trim();
          const {data:existingInitial,error:existingInitialError}=await supabase.from('support_messages')
            .select('id')
            .eq('conversation_id',id)
            .eq('sender_id',user.id)
            .eq('sender_role','customer')
            .eq('body',initialBody)
            .order('created_at',{ascending:true})
            .limit(1)
            .maybeSingle();
          if(existingInitialError)throw existingInitialError;
          let initialMessageId=existingInitial?.id||'';
          if(!initialMessageId){
            const {data:initial,error:initialError}=await supabase.from('support_messages').insert({
              conversation_id:id,
              sender_id:user.id,
              sender_role:'customer',
              body:initialBody
            }).select('id').single();
            if(initialError)throw initialError;
            initialMessageId=initial.id;
            if(intent?.type==='vehicle') recordVisitorActivity('vehicle_enquiry_submitted','vehicle-'+(intent.vehicleModel||'unknown'),'Vehicle enquiry submitted',{model_id:intent.vehicleModel||null});
            else if(intent?.type!=='investment') recordVisitorActivity('enquiry_submitted','enquiry','Website enquiry submitted');
          }
          if(active){setIsTyping(true);setBusy(true);}
          try{
            // The edge function's message-id claim makes retries safe: completed
            // opening messages are ignored; failed or interrupted runs can retry.
            await invokeCustomerResponder(id,initialMessageId);
          }catch(error){
            if(active)setProblem(errorText(error));
          }finally{
            if(active){
              try{setMessages(await fetchMessages(id,user.id));}
              catch(error){setProblem(errorText(error));}
              setIsTyping(false);
              setBusy(false);
            }
          }
        }
      } catch(e){if(active)setProblem(errorText(e));}
      finally{if(active)setBooting(false);}
    })();
    return()=>{active=false;};
  },[intent,customerDetails.name,customerDetails.email,customerDetails.phone]);

  const refresh=async()=>{if(!threadId||!viewerId)return;try{setMessages(await fetchMessages(threadId,viewerId));setProblem('');}catch(e){setProblem(errorText(e));}};

  useEffect(()=>{if(!threadId)return;void refresh();const timer=window.setInterval(()=>void refresh(),4000);return()=>window.clearInterval(timer);},[threadId,viewerId]);
  useEffect(()=>{const latest=messages[messages.length-1]?.id||'';if(latest && latest!==lastMessageIdRef.current && nearBottomRef.current){messagesRef.current?.scrollTo({top:messagesRef.current.scrollHeight,behavior:'smooth'});}lastMessageIdRef.current=latest;},[messages]);
  const runIndependentResponder=async(messageId:string,messageText:string)=>{
    setIsTyping(true);
    const started=Date.now();
    try{
      await invokeCustomerResponder(threadId,messageId);
    }finally{
      const minimum=Math.min(3400,Math.max(1750,950+messageText.length*16));
      const remaining=Math.max(0,minimum-(Date.now()-started));
      if(remaining)await new Promise(resolve=>window.setTimeout(resolve,remaining));
      await refresh();
      setIsTyping(false);
    }
  };
  const handleInvestmentStep=async(action:string,payload:any)=>{
    if(investmentActionLock.current||busy||!threadId||!viewerId)return;
    investmentActionLock.current=true;setBusy(true);setProblem('');
    const insertStage=async(data:any)=>{
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:String(data?.title||data?.journey_step||'Investment enquiry'),
        message_type:'investment_summary',structured_data:data
      });
      if(error)throw error;
      await refresh();
    };
    try{
      const expectedStage:Record<string,string>={continue:'welcome',amount:'amount',details:'details',submit:'review',payment_continue:'payment_info',payment_sent:'payment_address'};
      const {data:latestStage,error:latestStageError}=await supabase.from('support_messages').select('structured_data').eq('conversation_id',threadId).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(1).maybeSingle();
      if(latestStageError)throw latestStageError;
      if(!latestStage||latestStage.structured_data?.journey_step!==expectedStage[action])return;
      if(action==='continue'){
        await insertStage({journey_step:'amount',title:'Investment amount',currency:'USD'});
      }else if(action==='amount'){
        const amount=Number(payload?.amount);
        if(!Number.isFinite(amount)||amount<=0||amount>1000000000000)throw new Error('Enter a valid investment amount in USD.');
        const amountLabel=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(amount);
        const {error:answerError}=await supabase.from('support_messages').insert({conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:amountLabel+' USD'});
        if(answerError)throw answerError;
        await insertStage({journey_step:'details',title:'Customer information',amount});
        recordVisitorActivity('investment_option_selected','investment','Investment amount option selected');
      }else if(action==='details'){
        const details={name:String(payload?.name||'').trim(),email:String(payload?.email||'').trim(),phone:String(payload?.phone||'').trim(),country:String(payload?.country||'').trim()};
        if(details.name.length<2||!/^\S+@\S+\.\S+$/.test(details.email)||details.phone.length<5||details.country.length<2)throw new Error('Complete all customer information fields with valid details.');
        const amount=Number(payload?.amount);
        const {error:profileError}=await supabase.from('customer_profiles').update({display_name:details.name,email:details.email,phone:details.phone}).eq('id',viewerId);
        if(profileError)throw profileError;
        // Keep personal details in the secure profile and structured review card; never echo them as a raw chat message.
        await insertStage({journey_step:'review',title:'Review your enquiry',amount,customer_name:details.name,customer_email:details.email,customer_phone:details.phone,customer_country:details.country});
        recordVisitorActivity('investment_details_submitted','investment','Investment enquiry details completed');
      }else if(action==='payment_continue'){
        await insertStage({journey_step:'payment_waiting',title:'Waiting for Bitcoin address',amount:Number(latestStage.structured_data?.amount||0),currency:'USD',payment_method:'BTC'});
      }else if(action==='payment_sent'){
        const amount=Number(latestStage.structured_data?.amount||0);
        await insertStage({journey_step:'payment_reported',title:'Payment reported',amount,currency:'USD',payment_method:'BTC',verification_status:'awaiting_management'});
      }else if(action==='submit'){
        const amount=Number(payload?.amount);
        const name=String(payload?.customer_name||'').trim();
        const email=String(payload?.customer_email||'').trim();
        const phone=String(payload?.customer_phone||'').trim();
        const country=String(payload?.customer_country||'').trim();
        if(!Number.isFinite(amount)||amount<=0||!name||!/^\S+@\S+\.\S+$/.test(email)||!phone||!country)throw new Error('The enquiry details are incomplete. Please review the information.');
        const {data:existing,error:existingError}=await supabase.from('investment_enquiries').select('id').eq('conversation_id',threadId).eq('customer_id',viewerId).maybeSingle();
        if(existingError)throw existingError;
        const question=['Requested investment amount: '+amount.toFixed(2)+' USD','Customer name: '+name,'Customer email: '+email,'Customer phone: '+phone,'Customer country: '+country,'Enquiry type: investment enquiry relating to Tesla, Inc. and publicly traded TSLA shares.'].join('\\n');
        if(!existing){
          const {error:enquiryError}=await supabase.from('investment_enquiries').insert({customer_id:viewerId,conversation_id:threadId,opportunity:'Tesla, Inc. / TSLA share information',category:'public_market_information',customer_question:question,status:'new'});
          if(enquiryError)throw enquiryError;
          recordVisitorActivity('investment_enquiry_submitted','investment','Investment enquiry submitted');
        }
        await insertStage({journey_step:'submitted',title:'Enquiry submitted',status:'new'});
        await insertStage({journey_step:'payment_info',title:'Bitcoin payment information',amount,currency:'USD',payment_method:'BTC',management_action_required:true});
      }
    }catch(error){setProblem(errorText(error));}
    finally{investmentActionLock.current=false;setBusy(false);}
  };
  const sendQuickMessage=async(messageText:string):Promise<boolean>=>{
    if(busy||!threadId||!viewerId)return false;
    setBusy(true);setProblem('');
    try{
      const hasInvestmentJourney=messages.some(message=>message.messageType==='investment_summary'&&!!message.structuredData?.journey_step);
      const startsInvestmentJourney=/\b(invest(?:ment|ing)?|tsla|shares?|stock\s+(?:market|price|ticker)|portfolio|brokerage|dividend)\b/i.test(normalizeIntentText(messageText));
      const {data:insertedMessage,error}=await supabase.from('support_messages').insert({conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:messageText}).select('id').single();
      if(error)throw error;
      if(startsInvestmentJourney&&!hasInvestmentJourney){
        const {error:cardError}=await supabase.from('support_messages').insert({
          conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:'Welcome to Tesla Markets — your guided investment information enquiry starts here.',
          message_type:'investment_summary',
          structured_data:{journey_step:'welcome',title:'Tesla Markets investment information enquiry',subtitle:'TSLA MARKET INFORMATION',status:'Information enquiry',note:'This is an information enquiry only. No investment funds, cryptocurrency transfers or payment receipts are collected in this chat.'}
        });
        if(cardError)throw cardError;
      }else{
        // Keep the conversation active after the structured enquiry is submitted.
        // The responder remains subject to management takeover and the
        // information-only investment safeguards in the edge function.
        await runIndependentResponder(insertedMessage.id,messageText);
      }
      await refresh();
      return true;
    }catch(e){setProblem(errorText(e));return false;}finally{setBusy(false);}
  };
  const openVehicleCheckout=(data:any,mode:'cart'|'purchase')=>{
    const title=String(data?.title||'Selected Tesla vehicle').replace(/^Continue with\s+/i,'').trim();
    const slug=String(data?.vehicle_slug||(/cybertruck/i.test(title)?'cybertruck':/roadster/i.test(title)?'roadster':/semi/i.test(title)?'semi':/model\s*3/i.test(title)?'model-3':/model\s*y/i.test(title)?'model-y':''));
    const variants=Array.isArray(data?.purchase_variants)?data.purchase_variants.filter((item:any)=>item&&typeof item.name==='string').map((item:any)=>({name:String(item.name),price:String(item.price||'Price to be confirmed')})):[];
    const field=(label:string)=>String(data?.fields?.find((item:any)=>String(item?.label||'').toLowerCase()===label.toLowerCase())?.value||'').replace(/^Still needed$/i,'').trim();
    const savedVariant=field('Vehicle version')||String(data?.selected_variant||'');
    setVehicleCheckoutForm({
      fullName:isLikelyCustomerName(customerDetails.name)?customerDetails.name:(isLikelyCustomerName(field('Full name'))?field('Full name'):''),
      email:customerDetails.email||field('Email address'),
      phone:customerDetails.phone||field('Phone number'),
      country:field('Delivery country'),
      city:field('Delivery city'),
      address:field('Delivery address'),
      variant:variants.length===1?variants[0].name:(variants.some((item:any)=>item.name===savedVariant)?savedVariant:''),
      color:String(data?.selected_color||''),
      wheels:String(data?.selected_wheels||''),
      instructions:''
    });
    setProblem('');
    const customization=data?.customization&&typeof data.customization==='object'?data.customization:{};
    setVehicleCheckout({title,slug,mode,variants,colors:Array.isArray(customization.colors)?customization.colors:[],wheels:Array.isArray(customization.wheels)?customization.wheels:[]});
    recordVisitorActivity('vehicle_checkout_started','vehicle-'+slug,title,{mode});
  };
  const submitVehicleCheckout=async(event:FormEvent)=>{
    event.preventDefault();
    if(!vehicleCheckout||checkoutSubmitLock.current||checkoutSubmitting||busy)return;
    const form=vehicleCheckoutForm;
    if(!isLikelyCustomerName(form.fullName)){setProblem('Please enter your real full name (first and last name).');return;}
     if(!form.email.trim()||!form.phone.trim()||!form.country.trim()||!form.city.trim()||!form.address.trim()){
      setProblem('Please complete all required contact and delivery details.');
      return;
    }
    if(vehicleCheckout.variants.length>1&&!form.variant){
      setProblem('Please select your preferred vehicle version.');
      return;
    }
    checkoutSubmitLock.current=true;
    setCheckoutSubmitting(true);
    const saved={name:form.fullName.trim(),email:form.email.trim(),phone:form.phone.trim()};
    try{
      localStorage.setItem('tesla-markets-customer-details',JSON.stringify(saved));
      sessionStorage.setItem('tesla-markets-customer-details',JSON.stringify(saved));
      const message=[
        vehicleCheckout.mode==='cart'?'Add '+vehicleCheckout.title+' to my cart.':'I want to buy '+vehicleCheckout.title+'.',
        form.variant?'Vehicle version: '+form.variant:'',
        form.color?'Preferred exterior colour: '+form.color:'',
        form.wheels?'Preferred wheels: '+form.wheels:'',
        'Full name: '+form.fullName.trim(),
        'Email: '+form.email.trim(),
        'Phone: '+form.phone.trim(),
        'Country: '+form.country.trim(),
        'City: '+form.city.trim(),
        'Delivery address: '+form.address.trim(),
        form.instructions.trim()?'Instructions: '+form.instructions.trim():''
      ].filter(Boolean).join('\n');
      // Avoid a duplicate checkout enquiry if the customer double-taps or retries after a slow connection.
      const cutoff=new Date(Date.now()-5*60*1000).toISOString();
      const {data:recentDuplicates,error:duplicateError}=await supabase.from('support_messages')
        .select('id').eq('conversation_id',threadId).eq('sender_id',viewerId).eq('sender_role','customer').eq('body',message).gte('created_at',cutoff).limit(1);
      if(duplicateError)throw duplicateError;
      const sent=recentDuplicates?.length ? true : await sendQuickMessage(message);
      if(sent){recordVisitorActivity('vehicle_enquiry_submitted','vehicle-'+vehicleCheckout.slug,vehicleCheckout.title+' purchase enquiry submitted',{model_id:vehicleCheckout.slug,mode:vehicleCheckout.mode});setVehicleCheckout(null);}
    }catch(e){setProblem(errorText(e));}
    finally{checkoutSubmitLock.current=false;setCheckoutSubmitting(false);}
  };
  const send=async(e:FormEvent)=>{
    e.preventDefault(); if((!draft.trim()&&!images.length)||busy||!threadId||!viewerId)return;
    setBusy(true);setProblem('');
    try{
      if(images.length){
        const uploaded=await Promise.all(images.map(file=>uploadAttachment(file,viewerId,threadId)));
        const rows=uploaded.map((attachmentPath,index)=>({conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:index===0?draft.trim():'',attachment_path:attachmentPath,attachment_name:images[index].name,attachment_mime:images[index].type}));
        const {data:insertedRows,error}=await supabase.from('support_messages').insert(rows).select('id,body');
        if(error)throw error;
        const responderMessage=insertedRows?.[0];
        if(responderMessage){await runIndependentResponder(responderMessage.id,draft.trim()||'Customer uploaded a payment proof image.');}
      }else{
        const messageText=draft.trim();
        const hasInvestmentJourney=messages.some(message=>message.messageType==='investment_summary'&&!!message.structuredData?.journey_step);
        const startsInvestmentJourney=/\b(invest(?:ment|ing)?|tsla|shares?|stock\s+(?:market|price|ticker)|portfolio|brokerage|dividend)\b/i.test(normalizeIntentText(messageText));
        const {data:insertedMessage,error}=await supabase.from('support_messages').insert({conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:messageText}).select('id').single();
        if(error)throw error;
        const hasPriorCustomerMessage=messages.some(message=>message.sender==='visitor'&&message.messageType!=='investment_summary');
        if(!hasPriorCustomerMessage) recordVisitorActivity('enquiry_submitted','enquiry','Customer message submitted');
        if(startsInvestmentJourney&&!hasInvestmentJourney){
          recordVisitorActivity('investment_started','investment','Investment enquiry journey started');
          // Open the guided welcome card immediately in the chat. This preview
          // path avoids the older production responder's generic paragraph.
          const {error:cardError}=await supabase.from('support_messages').insert({
            conversation_id:threadId,sender_id:viewerId,sender_role:'customer',body:'Welcome to Tesla Markets — your guided investment information enquiry starts here.',
            message_type:'investment_summary',
            structured_data:{
              journey_step:'welcome',
              title:'Tesla Markets investment information enquiry',
              subtitle:'TSLA MARKET INFORMATION',
              status:'Information enquiry',
              note:'This is an information enquiry only. No investment funds, cryptocurrency transfers or payment receipts are collected in this chat.'
            }
          });
          if(cardError)throw cardError;
        }else if(!hasInvestmentJourney){
          await runIndependentResponder(insertedMessage.id,messageText);
        }
      }
      setDraft('');setImages([]);setAttachOpen(false);if(!isTyping)await refresh();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  return <section className="chat-fullscreen customer-chat-screen">
    <header className="chat-appbar"><button onClick={onBack} aria-label={tr("Back to website")}><ArrowLeft size={18}/><span>{tr("Back")}</span></button><div className="chat-appbar-brand"><ManagementAvatar className="chat-brand-avatar"/><div><b>Tesla Markets Management <BadgeCheck className="chat-verified-badge" size={16} fill="#1685e8" color="#1685e8" aria-label="Verified management profile"/></b></div></div><ThemeToggle className="chat-theme-toggle"/></header>
    <div className="chat-full-body"><div className="chat-conversation-shell">
      <div className="chat-panel live-chat-panel"><div ref={messagesRef} onScroll={e=>{const el=e.currentTarget;nearBottomRef.current=el.scrollHeight-el.scrollTop-el.clientHeight<90;}} className="chat-messages live-chat-messages"><div className="chat-day-divider"><span>{tr("Conversation started")}</span></div>{context&&intent?.type!=='investment'&&<div className="chat-context-card"><b>{tr("About your enquiry")}</b><span>{context}</span></div>}{messages.map((m)=>{
        const investmentPrompt=m.messageType==='investment_summary'&&!!m.structuredData?.journey_step;
        const mine=m.sender==='visitor'&&!investmentPrompt;
        return (
          <div key={m.id} className={'chat-message-row '+(mine?'mine':'theirs')}>
            <div className={'chat-bubble '+(mine?'you':'team')}>
              {m.messageType&&m.messageType!=='text'&&<RichMessageCard
                type={m.messageType}
                data={m.structuredData}
                onSelectVariant={m.sender==='admin'&&(m.messageType==='vehicle_card'||m.messageType==='vehicle_purchase_prompt')?async(variant,data)=>{
                  const model=String(data?.vehicle_model||data?.model||data?.title||'').replace(/^Continue with\s+/i,'').trim();
                  if(!model||!threadId||!viewerId)return;
                  const {error}=await supabase.rpc('save_vehicle_variant_selection',{p_conversation_id:threadId,p_vehicle_model:model,p_selected_variant:variant,p_cart_items:null});
                  if(error)setProblem(errorText(error));
                }:undefined}
                onProceedToPayment={m.sender==='admin'&&m.messageType==='proforma_invoice'?()=>{void sendQuickMessage('Please proceed to payment for my vehicle order.');}:undefined}
                onRemoveCartItem={m.sender==='admin'&&m.messageType==='cart_summary'?(item)=>{void sendQuickMessage('REMOVE_CART_ITEM|'+String(item.slug||'')+'|'+String(item.variant||''));}:undefined}
                onPayNow={m.sender==='admin'&&m.messageType==='cart_summary'?()=>{void sendQuickMessage('Pay now for my cart.');}:undefined}
                onChoosePaymentMethod={async(method)=>{await sendQuickMessage('I would like to pay using '+method+' for this order.');}}
                onBuyNow={m.sender==='admin'&&(m.messageType==='vehicle_card'||m.messageType==='vehicle_purchase_prompt')?(data)=>openVehicleCheckout(data,'purchase'):undefined}
                onAddToCart={m.sender==='admin'&&(m.messageType==='vehicle_card'||m.messageType==='vehicle_purchase_prompt')?(data)=>openVehicleCheckout(data,'cart'):undefined}
                onInvestmentContinue={m.sender==='admin'&&m.messageType==='investment_summary'?()=>{void handleInvestmentStep('continue',{});}:undefined}
                onInvestmentStep={investmentPrompt?handleInvestmentStep:undefined}
              />}
              {m.text&&(!m.messageType||m.messageType==='text'||!m.structuredData)&&<p data-no-translate>{m.text}</p>}
              {m.attachmentUrl&&<a href={m.attachmentUrl} target="_blank" rel="noreferrer"><img className="chat-attachment" src={m.attachmentUrl} alt="Shared attachment"/></a>}
              <small>{m.sender==='admin'||investmentPrompt?tr('Tesla Markets Management'):tr('You')} · {timeLabel(m.createdAt)} {m.sender==='visitor'&&<CheckCheck size={12}/>}</small>
            </div>
          </div>
        );
      })}{isTyping&&<><style>{`@keyframes tmTypingBounce{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}.tm-typing-bubble{display:flex;align-items:center;gap:5px;padding:13px 16px;min-width:64px}.tm-typing-bubble i{display:block;width:7px;height:7px;border-radius:50%;background:#87919b;animation:tmTypingBounce 1.05s infinite}.tm-typing-bubble i:nth-child(2){animation-delay:.15s}.tm-typing-bubble i:nth-child(3){animation-delay:.3s}`}</style><div className="chat-message-row theirs"><div className="chat-bubble team tm-typing-bubble" aria-label="Tesla Markets is typing"><i/><i/><i/></div></div></>}
      </div>
      {images.length>0&&<div className="chat-image-previews" aria-label={images.length+' images selected'}><div className="chat-image-preview-heading">{images.length} {tr(images.length===1?'image selected':'images selected')}</div><div className="chat-image-preview-list">{images.map((file,index)=><div className="chat-image-preview-item" key={file.name+'-'+file.size+'-'+file.lastModified}><FileImage size={13}/><span>{file.name}</span><button type="button" onClick={()=>setImages(current=>current.filter((_,i)=>i!==index))} aria-label={'Remove '+file.name}><X size={13}/></button></div>)}</div></div>}{(problem||booting)&&<p className="chat-error" role="status">{problem||tr('Opening secure chat…')}</p>}
      <form className="chat-compose live-chat-compose" onSubmit={send}><div className="chat-attach-wrap"><button type="button" className={'chat-plus-button '+(attachOpen?'active':'')} onClick={()=>setAttachOpen(!attachOpen)} aria-label={tr('Add attachments')}><Plus size={19}/></button>{attachOpen&&<div className="chat-attach-menu"><button type="button" onClick={()=>document.getElementById('customer-chat-file')?.click()}><FileImage size={17}/> {tr('Choose images')}</button><small>{tr("Select multiple JPG, PNG, WEBP or GIF images. Each image can be up to 3 MB.")}</small></div>}<input id="customer-chat-file" className="chat-file-input" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{const selected=Array.from(e.target.files||[]);setImages(current=>[...current,...selected.filter(file=>!current.some(existing=>existing.name===file.name&&existing.size===file.size&&existing.lastModified===file.lastModified))]);setAttachOpen(false);e.currentTarget.value='';}}/></div><textarea value={draft} rows={1} onChange={e=>setDraft(e.target.value)} placeholder={tr("Type a message…")} aria-label={tr('Write your message')} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/><button className="chat-send-button" disabled={busy||booting||!threadId||!viewerId||(!draft.trim()&&!images.length)} aria-label="Send message">{busy?<LoaderCircle className="spin" size={18}/>:<Send size={17}/>}</button></form>
      </div></div></div>
    {vehicleCheckout&&<div className="tm-checkout-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!checkoutSubmitting&&!busy)setVehicleCheckout(null);}}>
      <section className="tm-checkout-dialog" role="dialog" aria-modal="true" aria-labelledby="tm-checkout-title">
        <header className="tm-checkout-head"><div><span className="tm-checkout-eyebrow">TESLA MARKETS · SECURE ENQUIRY</span><h2 id="tm-checkout-title">{vehicleCheckout.mode==='cart'?'Add to cart':'Start your purchase'}</h2><p>{vehicleCheckout.title}</p></div><button type="button" onClick={()=>setVehicleCheckout(null)} disabled={checkoutSubmitting||busy} aria-label="Close checkout"><X size={20}/></button></header>
        <form className="tm-checkout-form" onSubmit={submitVehicleCheckout}>
          {vehicleCheckout.variants.length>1&&<label>Preferred vehicle version<select required value={vehicleCheckoutForm.variant} onChange={event=>setVehicleCheckoutForm(current=>({...current,variant:event.target.value}))}><option value="">Select a version</option>{vehicleCheckout.variants.map(item=><option key={item.name} value={item.name}>{item.name} · {item.price}</option>)}</select></label>}
          {vehicleCheckout.colors.length>0&&<label>Preferred exterior colour <span>(subject to availability)</span><select value={vehicleCheckoutForm.color} onChange={event=>setVehicleCheckoutForm(current=>({...current,color:event.target.value}))}><option value="">Choose a colour</option>{vehicleCheckout.colors.map((value,i)=><option key={i} value={value}>{value}</option>)}</select></label>}
          {vehicleCheckout.wheels.length>0&&<label>Preferred wheels <span>(subject to availability)</span><select value={vehicleCheckoutForm.wheels} onChange={event=>setVehicleCheckoutForm(current=>({...current,wheels:event.target.value}))}><option value="">Choose wheels</option>{vehicleCheckout.wheels.map((value,i)=><option key={i} value={value}>{value}</option>)}</select></label>}
          <div className="tm-checkout-section-title">Your contact details</div>
          <div className="tm-checkout-grid"><label>Full name<input required autoComplete="name" value={vehicleCheckoutForm.fullName} onChange={event=>setVehicleCheckoutForm(current=>({...current,fullName:event.target.value}))} placeholder="Enter your full name"/></label><label>Email address<input required type="email" autoComplete="email" value={vehicleCheckoutForm.email} onChange={event=>setVehicleCheckoutForm(current=>({...current,email:event.target.value}))} placeholder="you@example.com"/></label><label>Phone number<input required type="tel" inputMode="tel" autoComplete="tel" value={vehicleCheckoutForm.phone} onChange={event=>setVehicleCheckoutForm(current=>({...current,phone:event.target.value}))} placeholder="Include country code"/></label></div>
          <div className="tm-checkout-section-title">Delivery address</div>
          <div className="tm-checkout-grid tm-checkout-grid-two"><label>Country<input required autoComplete="country-name" value={vehicleCheckoutForm.country} onChange={event=>setVehicleCheckoutForm(current=>({...current,country:event.target.value}))} placeholder="Delivery country"/></label><label>City<input required autoComplete="address-level2" value={vehicleCheckoutForm.city} onChange={event=>setVehicleCheckoutForm(current=>({...current,city:event.target.value}))} placeholder="Delivery city"/></label></div>
          <label>Full delivery address<textarea required rows={3} autoComplete="street-address" value={vehicleCheckoutForm.address} onChange={event=>setVehicleCheckoutForm(current=>({...current,address:event.target.value}))} placeholder="Street, house/building number and postal code"/></label>
          <label>Additional delivery instructions <span>(optional)</span><textarea rows={2} value={vehicleCheckoutForm.instructions} onChange={event=>setVehicleCheckoutForm(current=>({...current,instructions:event.target.value}))} placeholder="Anything management should know?"/></label>
          <p className="tm-checkout-security-note">{vehicleCheckout.mode==='purchase'?'Submits your vehicle and delivery details for management review. Management must approve the final quotation before payment methods or verified recipient instructions are provided.':'Your details will be saved to your Tesla Markets enquiry and sent to management. No payment is taken here.'} Management must confirm availability, final quotation and approved payment instructions.</p>
          {problem&&<p className="tm-checkout-error" role="alert">{problem}</p>}
          <div className="tm-checkout-actions"><button type="button" className="tm-checkout-cancel" onClick={()=>setVehicleCheckout(null)} disabled={checkoutSubmitting||busy}>Cancel</button><button type="submit" className="tm-checkout-submit" disabled={checkoutSubmitting||busy||booting||!threadId||!viewerId}>{checkoutSubmitting||busy?'Submitting securely…':vehicleCheckout.mode==='cart'?'Add to cart':'Submit purchase enquiry'}</button></div>
        </form>
      </section>
    </div>}
  </section>;
}

export function AdminInbox() {
  const [user,setUser]=useState<{id:string;email?:string}|null>(null);
  const [checking,setChecking]=useState(true);
  const [threads,setThreads]=useState<Thread[]>([]);
  const [selected,setSelected]=useState(()=>new URLSearchParams(window.location.search).get('conversation')||new URLSearchParams(window.location.hash.split('?')[1]||'').get('conversation')||'');
  const [messages,setMessages]=useState<Message[]>([]);
  const [translatedMessages,setTranslatedMessages]=useState<Record<string,string>>({});
  const [translatingMessageId,setTranslatingMessageId]=useState<string|null>(null);
  const [draft,setDraft]=useState('');
  const [images,setImages]=useState<File[]>([]);
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const [mobileConversation,setMobileConversation]=useState(false);
  const [actionDrawerOpen,setActionDrawerOpen]=useState(false);
  const [pauseBusy,setPauseBusy]=useState(false);
  const [cardMode,setCardMode]=useState(false);
  const [cardTitle,setCardTitle]=useState('');
  const [cardSubtitle,setCardSubtitle]=useState('');
  const [cardRows,setCardRows]=useState('');
  const [paymentAccountMode,setPaymentAccountMode]=useState(false);
  const [paymentAccountMethod,setPaymentAccountMethod]=useState('PayPal');
  const [paymentAccountName,setPaymentAccountName]=useState('');
  const [paymentAccountDetails,setPaymentAccountDetails]=useState('');
  const [paymentAccountInstructions,setPaymentAccountInstructions]=useState('');
  const [manualVehicles,setManualVehicles]=useState<any[]>([]);
  const [manualVehicleSlug,setManualVehicleSlug]=useState('');
  const [investmentProgressStage,setInvestmentProgressStage]=useState<'under_review'|'payment_method_review'|'broker_follow_up'|'completed'>('payment_method_review');
  const [manualInvestmentStage,setManualInvestmentStage]=useState<'welcome'|'amount'|'details'|'review'|'submitted'|'payment_info'|'payment_waiting'|'payment_reported'>('welcome');
  const [manualInvestmentAmount,setManualInvestmentAmount]=useState('');
  const [manualInvestmentWalletAddress,setManualInvestmentWalletAddress]=useState('');
  useEffect(()=>{let active=true;isCurrentUserAdmin().then(({user:current,isAdmin})=>{if(active)setUser(current&&isAdmin?{id:current.id,email:current.email||''}:null);}).catch(e=>setProblem(errorText(e))).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
  useEffect(()=>{let active=true;supabase.from('vehicle_catalog').select('name,model,slug,description,price_usd,availability,images,specifications').eq('is_published',true).in('verification_status',['verified','verified_official','verified_independent','management_approved']).in('availability',['available','limited']).then(({data,error})=>{if(active){if(error)setProblem(error.message);else setManualVehicles(data||[]);}});return()=>{active=false;};},[]);
  const loadThreads=async()=>{try{const {data,error}=await supabase.from('support_conversations').select('id,customer_id,subject,status,updated_at,last_message_at,visitor_email,enquiry_type,enquiry_source,vehicle_model,contact_phone,responder_paused,preferred_language,visitor_id,visitor_country,visitor_city,visitor_region,visitor_source').order('last_message_at',{ascending:false,nullsFirst:false});if(error)throw error;const rows=data||[];const ids=rows.map(r=>r.customer_id);const [{data:profiles},{data:investmentRows,error:investmentError},{data:investmentStageRows,error:investmentStageError}]=await Promise.all([ids.length?supabase.from('customer_profiles').select('id,display_name,email,phone').in('id',ids):Promise.resolve({data:[]}),supabase.from('investment_enquiries').select('conversation_id').not('conversation_id','is',null),supabase.from('support_messages').select('conversation_id').eq('message_type','investment_summary')]);if(investmentError)throw investmentError;if(investmentStageError)throw investmentStageError;const submittedInvestmentConversationIds=new Set((investmentRows||[]).map(row=>row.conversation_id).filter(Boolean));const investmentConversationIds=new Set([...submittedInvestmentConversationIds,...(investmentStageRows||[]).map(row=>row.conversation_id).filter(Boolean)]);const names=new Map((profiles||[]).map(p=>[p.id,p]));const mapped=await Promise.all(rows.map(async r=>{const {data:last}=await supabase.from('support_messages').select('body,sender_role,created_at').eq('conversation_id',r.id).order('created_at',{ascending:false}).limit(1).maybeSingle();const profile=names.get(r.customer_id);return{id:r.id,customerId:r.customer_id,visitorName:profile?.display_name||'Website visitor',visitorEmail:r.visitor_email||profile?.email||'',phone:r.contact_phone||profile?.phone||'',preferredLanguage:r.preferred_language||'en',enquiryType:r.enquiry_type==='investment'||investmentConversationIds.has(r.id)?'investment':r.enquiry_type||'general',hasInvestmentEnquiry:submittedInvestmentConversationIds.has(r.id)||investmentStageRows?.some(row=>row.conversation_id===r.id)||false,enquirySource:r.enquiry_source||'Website chat',vehicleModel:r.vehicle_model||'',visitorId:r.visitor_id||null,visitorCountry:r.visitor_country||null,visitorCity:r.visitor_city||null,visitorRegion:r.visitor_region||null,visitorSource:r.visitor_source||r.enquiry_source||null,updatedAt:new Date(r.updated_at).getTime(),lastMessage:(last?.sender_role==='management'?'Tesla Markets Management: ':'Customer: ')+(last?.body||r.subject||'Conversation opened'),status:r.status,responderPaused:r.responder_paused===true};}));setThreads(mapped);const requestedConversation=new URLSearchParams(window.location.search).get('conversation')||new URLSearchParams(window.location.hash.split('?')[1]||'').get('conversation');if(requestedConversation&&mapped.some(thread=>thread.id===requestedConversation)){setSelected(requestedConversation);setMobileConversation(true);}setProblem('');}catch(e){setProblem(errorText(e));}};
  useEffect(()=>{if(!user)return;void loadThreads();const t=window.setInterval(()=>void loadThreads(),6000);return()=>window.clearInterval(t);},[user?.id]);
  const loadMessages=async()=>{if(!selected||!user)return;try{setMessages(await fetchMessages(selected,user.id));}catch(e){setProblem(errorText(e));}};
  useEffect(()=>{if(!selected)return;void loadMessages();const t=window.setInterval(()=>void loadMessages(),3500);return()=>window.clearInterval(t);},[selected,user?.id]);
  const recordAdminAction=async(action:string,details:Record<string,unknown>={})=>{
    if(!selected||!user)return;
    try{
      const {error}=await supabase.from('admin_audit_logs').insert({
        actor_id:user.id,action,entity_type:'support_conversation',entity_id:selected,
        details:{source:'admin_inbox',...details}
      });
      if(error)setProblem('Action completed, but its audit record could not be saved: '+error.message);
    }catch(error){setProblem('Action completed, but its audit record could not be saved: '+errorText(error));}
  };
  const reply=async(e:FormEvent)=>{
    e.preventDefault();
    if((!draft.trim()&&!images.length)||busy||!selected||!user)return;
    setBusy(true);setProblem('');
    try{
      // Persist human takeover before sending the first management reply.
      const {error:pauseError}=await supabase.from('support_conversations')
        .update({responder_paused:true,updated_at:new Date().toISOString()})
        .eq('id',selected);
      if(pauseError)throw pauseError;
      const uploaded=await Promise.all(images.map(file=>uploadAttachment(file,user.id,selected)));
      const rows=images.length
        ? images.map((file,index)=>({conversation_id:selected,sender_id:user.id,sender_role:'management',body:index===0?draft.trim():'',attachment_path:uploaded[index],attachment_name:file.name,attachment_mime:file.type}))
        : [{conversation_id:selected,sender_id:user.id,sender_role:'management',body:draft.trim()}];
      const {error}=await supabase.from('support_messages').insert(rows);
      if(error){
        if((error as any).code==='PGRST116'||/duplicate_management_reply_blocked/i.test(error.message||'')){
          setProblem('This message was blocked because the same message has already been sent to a customer. Please write a new, specific reply.');
          return;
        }
        throw error;
      }
      await recordAdminAction('admin_chat_reply_sent',{attachments:images.length,has_text:Boolean(draft.trim())});
      setDraft('');setImages([]);
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}
    finally{setBusy(false);}
  };
  const translateVisitorMessageToEnglish=async(message:Message)=>{
    if(!message.id||translatingMessageId)return;
    setTranslatingMessageId(message.id);setProblem('');
    try{
      const {data,error}=await supabase.functions.invoke('tesla-markets-translate',{
        body:{target_language:'en',source_language:'auto',component:'admin-inbox-message',texts:[{key:'message',text:message.text}]}
      });
      if(error)throw error;
      const translated=Array.isArray(data?.translations)?data.translations.find((row:any)=>row.key==='message')?.text:'';
      if(!translated)throw new Error(data?.error||'No English translation was returned.');
      setTranslatedMessages(current=>({...current,[message.id]:String(translated)}));
    }catch(error){setProblem(errorText(error));}
    finally{setTranslatingMessageId(null);}
  };
  const sendFormattedCard=async()=>{
    if(!selected||!user||busy||!cardTitle.trim())return;
    const rows=cardRows.split('\\n').map(line=>line.split('|')).filter(parts=>parts.length>=2&&parts[0].trim()&&parts.slice(1).join('|').trim()).map(parts=>({label:parts[0].trim().slice(0,80),value:parts.slice(1).join('|').trim().slice(0,400)}));
    if(!rows.length){setProblem('Add at least one row using Label | Value.');return;}
    setBusy(true);setProblem('');
    try{
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:cardTitle.trim(),message_type:'management_card',
        structured_data:{title:cardTitle.trim(),subtitle:cardSubtitle.trim(),fields_title:'Information',fields:rows,disclaimer:'Information supplied by Tesla Markets Management. Please contact management to confirm current details.'},
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(error)throw error;
      await recordAdminAction('admin_formatted_card_sent',{message_type:'management_card',field_count:rows.length});
      setCardTitle('');setCardSubtitle('');setCardRows('');setCardMode(false);await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendPaymentAccountCard=async()=>{
    if(!selected||!user||busy||!paymentAccountName.trim()||!paymentAccountDetails.trim())return;
    setBusy(true);setProblem('');
    try{
      const [{data:orders,error:orderError},{data:settingsRow,error:settingsError},{data:conversation,error:conversationError}]=await Promise.all([
        supabase.from('business_orders').select('id,order_reference,agreed_amount,item_description,status').eq('conversation_id',selected).eq('status','awaiting_payment').order('created_at',{ascending:false}).limit(2),
        supabase.from('site_settings').select('value').eq('key','payment_account_details').maybeSingle(),
        supabase.from('support_conversations').select('delivery_details').eq('id',selected).maybeSingle()
      ]);
      if(orderError)throw orderError;
      if(settingsError)throw settingsError;
      if(conversationError)throw conversationError;
      if((orders||[]).length!==1)throw new Error((orders||[]).length===0?'No management-approved vehicle order is awaiting payment in this conversation.':'More than one vehicle order is awaiting payment. Please handle one order at a time so payment instructions cannot be attached to the wrong vehicle.');
      const order=orders[0];
      if(!Number.isFinite(Number(order.agreed_amount))||Number(order.agreed_amount)<=0)throw new Error('The approved vehicle order has an invalid amount.');
      const settings=settingsRow?.value&&typeof settingsRow.value==='object'?settingsRow.value:{};
      const saved=settings[paymentAccountMethod]&&typeof settings[paymentAccountMethod]==='object'?settings[paymentAccountMethod]:{};
      const savedValues=[saved.email,saved.phone,saved.username].filter((value:any)=>typeof value==='string'&&value.trim());
      if(saved.enabled===false||!savedValues.length)throw new Error('This payment method is not enabled with verified recipient details in Settings.');
      const supplied=paymentAccountDetails.trim().toLowerCase();
      if(!savedValues.some((value:string)=>value.trim().toLowerCase()===supplied))throw new Error('The recipient detail must exactly match a verified value saved in Settings.');
      if(!saved.accountName||saved.accountName.trim().toLowerCase()!==paymentAccountName.trim().toLowerCase())throw new Error('Enter the exact account name saved in Settings before sending payment instructions.');
      const amount=Number(order.agreed_amount);
      const formattedAmount=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2}).format(amount)+' USD';
      const previousDetails=conversation?.delivery_details&&typeof conversation.delivery_details==='object'?conversation.delivery_details:{};
      const paymentLock={status:'awaiting_proof',method:paymentAccountMethod,amount:formattedAmount,vehicle:String(order.item_description||'Vehicle order'),kind:'vehicle',order_id:order.id,order_reference:order.order_reference,created_at:new Date().toISOString()};
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,delivery_details:{...previousDetails,payment_lock:paymentLock},updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:'Verified '+paymentAccountMethod+' payment details for order '+order.order_reference,
        message_type:'payment_account_card',
        structured_data:{
          title:paymentAccountMethod+' payment details',
          subtitle:'VERIFIED PAYMENT INSTRUCTIONS',
          amount:formattedAmount,amount_label:'AMOUNT TO SEND',
          fields_title:'Payment account',
          fields:[
            {label:'Order reference',value:order.order_reference},
            {label:'Payment method',value:paymentAccountMethod},
            {label:'Account name',value:paymentAccountName.trim()},
            {label:'Account details',value:paymentAccountDetails.trim()},
            ...(paymentAccountInstructions.trim()?[{label:'Instructions',value:paymentAccountInstructions.trim()}]:[]),
            ...(typeof saved.instructions==='string'&&saved.instructions.trim()?[{label:'Saved instructions',value:saved.instructions.trim()}]:[])
          ],
          status:'Awaiting payment verification',
          note:'Send only the exact amount shown for this order. Tesla Markets Management will verify the transaction before confirming payment.'
        },
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(error)throw error;
      await recordAdminAction('admin_vehicle_payment_account_card_sent',{method:paymentAccountMethod,order_reference:order.order_reference,amount});
      setPaymentAccountName('');setPaymentAccountDetails('');setPaymentAccountInstructions('');setPaymentAccountMode(false);
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendManualInvestmentJourneyCard=async()=>{
    if(!selected||!user||busy)return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!isInvestmentThread(activeThread)){
      setProblem('Open an investment conversation before sending an investment journey card.');
      return;
    }
    if(manualInvestmentStage==='payment_reported'&&!window.confirm('Confirm that the customer explicitly reported sending the BTC payment. This records the payment as REPORTED only; management must still verify it independently with the appointed broker.'))return;
    setBusy(true);setProblem('');
    try{
      let structuredData:any={journey_step:manualInvestmentStage};
      if(manualInvestmentStage==='welcome'){
        structuredData={journey_step:'welcome',title:'Tesla Markets information enquiry',subtitle:'TSLA MARKET INFORMATION'};
      }else if(manualInvestmentStage==='amount'){
        structuredData={journey_step:'amount',title:'Investment amount',currency:'USD'};
      }else if(manualInvestmentStage==='details'){
        const amount=Number(manualInvestmentAmount);
        if(!Number.isFinite(amount)||amount<=0||amount>1000000000000)throw new Error('Enter a valid intended amount in USD before sending the contact-details card.');
        structuredData={journey_step:'details',title:'Customer information',amount};
      }else{
        const {data:stages,error:latestError}=await supabase.from('support_messages')
          .select('structured_data')
          .eq('conversation_id',selected)
          .eq('message_type','investment_summary')
          .order('created_at',{ascending:false})
          .limit(12);
        if(latestError)throw latestError;
        const latest=(stages||[]).map(row=>row.structured_data||{}).find(data=>data.journey_step);
        const amount=Number((stages||[]).map(row=>row.structured_data?.amount).find(value=>Number.isFinite(Number(value))&&Number(value)>0)||0);
        if(manualInvestmentStage==='review'){
          if(latest?.journey_step!=='details'&&latest?.journey_step!=='review')throw new Error('Send the customer details card before the review card.');
          structuredData={journey_step:'review',title:'Review your enquiry',amount,customer_name:latest?.customer_name||'',customer_email:latest?.customer_email||'',customer_phone:latest?.customer_phone||'',customer_country:latest?.customer_country||''};
        }else if(manualInvestmentStage==='submitted'){
          if(latest?.journey_step!=='review'&&latest?.journey_step!=='submitted')throw new Error('Send the review card before the submission confirmation.');
          structuredData={journey_step:'submitted',title:'Enquiry submitted',status:'new',amount};
        }else if(['payment_info','payment_waiting','payment_reported'].includes(manualInvestmentStage)){
          if(!Number.isFinite(amount)||amount<=0)throw new Error('A valid investment amount is required before sending payment-stage cards.');
          structuredData={journey_step:manualInvestmentStage,title:manualInvestmentStage==='payment_info'?'Bitcoin payment information':manualInvestmentStage==='payment_waiting'?'Waiting for Bitcoin address':'Payment reported',amount,currency:'USD',payment_method:'BTC',network:'Bitcoin',verification_status:manualInvestmentStage==='payment_reported'?'awaiting_management':undefined,reported_by_management:manualInvestmentStage==='payment_reported',reported_at:manualInvestmentStage==='payment_reported'?new Date().toISOString():undefined};
        }else{
          throw new Error('Use the dedicated broker-address action to send a wallet address, so the address is validated and audited.');
        }
      }
      const {error:pauseError}=await supabase.from('support_conversations')
        .update({responder_paused:true,updated_at:new Date().toISOString()})
        .eq('id',selected);
      if(pauseError)throw pauseError;
      const {error:messageError}=await supabase.from('support_messages').insert({
        conversation_id:selected,
        sender_id:user.id,
        sender_role:'management',
        body:'Investment journey stage: '+manualInvestmentStage,
        message_type:'investment_summary',
        structured_data:structuredData,
        attachment_path:null,
        attachment_name:null,
        attachment_mime:null
      });
      if(messageError)throw messageError;
      const {error:auditError}=await supabase.from('admin_audit_logs').insert({
        actor_id:user.id,
        action:'manual_investment_journey_card_sent',
        entity_type:'support_conversation',
        entity_id:selected,
        details:{journey_step:manualInvestmentStage}
      });
      if(auditError)throw auditError;
      await loadMessages();
      await loadThreads();
      setActionDrawerOpen(false);
    }catch(e){setProblem(errorText(e));}
    finally{setBusy(false);}
  };
  const sendManualInvestmentPaymentCard=async()=>{
    if(!selected||!user||busy)return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!isInvestmentThread(activeThread)){setProblem('Open an investment conversation first.');return;}
    setBusy(true);setProblem('');
    try{
      const {data:stages,error:latestError}=await supabase.from('support_messages').select('structured_data').eq('conversation_id',selected).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(12);
      if(latestError)throw latestError;
      const latestJourney=(stages||[]).find(row=>row.structured_data?.journey_step)?.structured_data;
      const amount=Number((stages||[]).map(row=>row.structured_data?.amount).find(value=>Number.isFinite(Number(value))&&Number(value)>0)||0);
      if(latestJourney?.journey_step!=='submitted'||!Number.isFinite(amount)||amount<=0)throw new Error('The customer must complete the investment enquiry before payment coordination can begin.');
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({conversation_id:selected,sender_id:user.id,sender_role:'management',body:'Bitcoin payment coordination · exact amount '+amount.toFixed(2)+' USD',message_type:'investment_summary',structured_data:{journey_step:'payment_info',title:'Bitcoin payment information',amount,currency:'USD',payment_method:'BTC',network:'Bitcoin',logo:'bitcoin',status:'awaiting_customer_continue'}});
      if(error)throw error;
      await recordAdminAction('admin_investment_btc_payment_card_sent',{amount,currency:'USD',payment_method:'BTC'});
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendManualInvestmentWalletCard=async()=>{
    if(!selected||!user||busy||!manualInvestmentWalletAddress.trim())return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!isInvestmentThread(activeThread)){setProblem('Open an investment conversation first.');return;}
    setBusy(true);setProblem('');
    try{
      const {data:stages,error:latestError}=await supabase.from('support_messages').select('structured_data').eq('conversation_id',selected).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(18);
      if(latestError)throw latestError;
      const journeyRows=(stages||[]).map(row=>row.structured_data||{}).filter(data=>data.journey_step);
      const latestJourney=journeyRows[0];
      const amount=Number(journeyRows.map(data=>data.amount).find(value=>Number.isFinite(Number(value))&&Number(value)>0)||0);
      const address=manualInvestmentWalletAddress.trim();
      const {data:paymentSettingsRow,error:paymentSettingsError}=await supabase.from('site_settings').select('value').eq('key','payment_account_details').maybeSingle();
      if(paymentSettingsError)throw paymentSettingsError;
      const configuredBtc=paymentSettingsRow?.value?.['Bitcoin (BTC)'];
      if(configuredBtc?.enabled!==true)throw new Error('Bitcoin (BTC) must be enabled in Admin Payment Settings before an address can be sent.');
      if(configuredBtc?.brokerVerified!==true||configuredBtc?.managementApproved!==true||configuredBtc?.approvedForInvestment!==true)throw new Error('Bitcoin investment payments are not approved yet. Broker verification, management approval and investment approval must all be completed in Admin Payment Settings before a wallet address can be sent.');
      if(String(configuredBtc?.address||'').trim()!==address)throw new Error('The address must exactly match the saved Bitcoin (BTC) wallet in Admin Payment Settings.');
      if(!/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,90}$/.test(address))throw new Error('Enter the valid saved Bitcoin mainnet address from Admin Payment Settings.');
      if(!Number.isFinite(amount)||amount<=0)throw new Error('A valid saved investment amount is required before sending a broker address.');
      const currentStep=String(latestJourney?.journey_step||'');
      const canSendAddress=['submitted','payment_info','payment_waiting'].includes(currentStep)||(currentStep==='payment_address'&&latestJourney?.wallet_address===address);
      if(!canSendAddress)throw new Error('A broker address can only be sent after the enquiry is submitted and before the customer reports payment. A previously sent identical address may be resent.');
      if(currentStep==='submitted'||currentStep==='payment_info'){
        const {error:waitingError}=await supabase.from('support_messages').insert({conversation_id:selected,sender_id:user.id,sender_role:'management',body:'Waiting for Bitcoin address',message_type:'investment_summary',structured_data:{journey_step:'payment_waiting',title:'Waiting for Bitcoin address',amount,currency:'USD',payment_method:'BTC',network:'Bitcoin',status:'waiting_for_broker_address'}});
        if(waitingError)throw waitingError;
      }
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({conversation_id:selected,sender_id:user.id,sender_role:'management',body:'Authorized broker Bitcoin payment address',message_type:'investment_summary',structured_data:{journey_step:'payment_address',title:'Your Bitcoin payment address',amount,currency:'USD',payment_method:'BTC',network:'Bitcoin',wallet_address:address,source:'admin_supplied_authorized_broker'}});
      if(error)throw error;
      await recordAdminAction('admin_investment_btc_address_sent',{amount,currency:'USD',network:'Bitcoin',address_suffix:address.slice(-8)});
      setManualInvestmentWalletAddress('');await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendManualInvestmentVerificationCard=async()=>{
    if(!selected||!user||busy)return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!isInvestmentThread(activeThread)){setProblem('Open an investment conversation before verifying payment.');return;}
    if(!window.confirm('Confirm that you have independently verified this BTC payment with the authorized broker and its transaction records?'))return;
    setBusy(true);setProblem('');
    try{
      const {data:stages,error:latestError}=await supabase.from('support_messages').select('structured_data').eq('conversation_id',selected).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(18);
      if(latestError)throw latestError;
      const latestJourney=(stages||[]).find(row=>row.structured_data?.journey_step)?.structured_data;
      if(latestJourney?.journey_step!=='payment_reported')throw new Error('The customer must report payment before verification can be completed.');
      const amount=Number(latestJourney.amount||0);
      if(!Number.isFinite(amount)||amount<=0)throw new Error('The reported payment does not contain a valid investment amount.');
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({conversation_id:selected,sender_id:user.id,sender_role:'management',body:'Bitcoin payment verified by management',message_type:'investment_summary',structured_data:{journey_step:'payment_verified',title:'Payment verification completed',amount,currency:'USD',payment_method:'BTC',verification_status:'verified_by_management',verified_at:new Date().toISOString()}});
      if(error)throw error;
      await recordAdminAction('admin_investment_btc_payment_verified',{amount,currency:'USD',payment_method:'BTC',verification:'authorized_broker_confirmed'});
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };

  const sendInvestmentInfoCard=async()=>{
    if(!selected||!user||busy)return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!isInvestmentThread(activeThread)){
      setProblem('This information card can only be sent inside an investment enquiry. Open the correct investment conversation first.');
      return;
    }
    setBusy(true);setProblem('');
    try{
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:'Tesla and TSLA investment information',
        message_type:'investment_summary',
        structured_data:{
          title:'TSLA shares',
          subtitle:'NASDAQ LISTED · TSLA',
          status:'Share enquiry',
          description:'Tesla, Inc. common stock is listed on Nasdaq under ticker TSLA.',
          note:'For share access, use a brokerage authorised to serve your country.'
        },
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(error)throw error;
      await recordAdminAction('admin_investment_information_card_sent',{message_type:'investment_summary'});
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendInvestmentProgressCard=async()=>{
    if(!selected||!user||busy)return;
    const activeThread=threads.find(thread=>thread.id===selected);
    if(!activeThread?.customerId){
      setProblem('Open the customer conversation linked to the submitted investment enquiry before sending a status update.');
      return;
    }
    if(investmentProgressStage==='completed'&&!window.confirm('Confirm that the broker has directly verified completion? This sends the final thank-you card and closes the investment enquiry.'))return;
    const updates={
      under_review:{
        status:'under_review',
        title:'Your enquiry is under review',
        subtitle:'MANAGEMENT REVIEW',
        label:'Under review',
        body:'Tesla Markets Management is reviewing your investment enquiry. We will share the next update in this conversation.'
      },
      payment_method_review:{
        status:'under_review',
        title:'Payment method review',
        subtitle:'MANAGEMENT UPDATE',
        label:'Payment method under review',
        body:'Tesla Markets Management is reviewing the saved payment-method information for this enquiry. We will post the next update in this conversation. Please do not make a payment while this review is in progress.'
      },
      broker_follow_up:{
        status:'referred_for_verification',
        title:'Broker follow-up',
        subtitle:'REFERRED TO BROKER',
        label:'Broker follow-up',
        body:'Your enquiry has been referred to the broker, who will coordinate the next steps directly with you.'
      },
      completed:{
        status:'closed',
        title:'Thank you',
        subtitle:'BROKER CONFIRMATION RECEIVED',
        label:'Completed',
        body:'The broker has confirmed completion of your requested process. Thank you for working with Tesla Markets Management. Your broker remains the source for your official account and transaction records.'
      }
    } as const;
    const update=updates[investmentProgressStage];
    setBusy(true);setProblem('');
    try{
      if(investmentProgressStage==='completed'){
        const {data:latestStages,error:latestStageError}=await supabase.from('support_messages').select('structured_data').eq('conversation_id',selected).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(1);
        if(latestStageError)throw latestStageError;
        if(latestStages?.[0]?.structured_data?.journey_step!=='payment_verified')throw new Error('Send the independently verified BTC payment and final thank-you card before closing this investment enquiry.');
      }
      let enquiry:any=null;
      const {data:linkedEnquiry,error:enquiryReadError}=await supabase.from('investment_enquiries')
        .select('id,status,assigned_to')
        .eq('conversation_id',selected)
        .eq('customer_id',activeThread.customerId)
        .maybeSingle();
      if(enquiryReadError)throw enquiryReadError;
      enquiry=linkedEnquiry;
      if(!enquiry){
        const {data:legacyEnquiries,error:legacyReadError}=await supabase.from('investment_enquiries')
          .select('id,status,assigned_to')
          .eq('customer_id',activeThread.customerId)
          .is('conversation_id',null)
          .order('created_at',{ascending:false})
          .limit(2);
        if(legacyReadError)throw legacyReadError;
        if((legacyEnquiries||[]).length===1){
          const {data:claimedEnquiry,error:claimError}=await supabase.from('investment_enquiries')
            .update({conversation_id:selected})
            .eq('id',legacyEnquiries[0].id)
            .is('conversation_id',null)
            .select('id,status,assigned_to')
            .maybeSingle();
          if(claimError)throw claimError;
          enquiry=claimedEnquiry;
          if(!enquiry){
            const {data:retryEnquiry,error:retryError}=await supabase.from('investment_enquiries')
              .select('id,status,assigned_to')
              .eq('conversation_id',selected)
              .eq('customer_id',activeThread.customerId)
              .maybeSingle();
            if(retryError)throw retryError;
            enquiry=retryEnquiry;
          }
        }else if((legacyEnquiries||[]).length>1){
          throw new Error('Multiple older investment enquiries exist for this customer. The system refused to attach this update to the wrong conversation.');
        }
      }
      if(!enquiry)throw new Error('No saved investment enquiry is linked to this conversation yet. Refresh the inbox and try again.');
      const {error:pauseError}=await supabase.from('support_conversations')
        .update({responder_paused:true,status:investmentProgressStage==='completed'?'closed':investmentProgressStage==='broker_follow_up'?'pending':'open',updated_at:new Date().toISOString()})
        .eq('id',selected);
      if(pauseError)throw pauseError;
      const {error:statusError}=await supabase.from('investment_enquiries')
        .update({status:update.status,assigned_to:user.id,updated_at:new Date().toISOString()})
        .eq('id',enquiry.id);
      if(statusError){
        await supabase.from('support_conversations')
          .update({responder_paused:activeThread.responderPaused===true,status:activeThread.status||'open',updated_at:new Date().toISOString()})
          .eq('id',selected);
        throw statusError;
      }
      const {error:messageError}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:update.body,
        message_type:'investment_progress',
        structured_data:{
          title:update.title,
          subtitle:update.subtitle,
          status:update.label,
          description:update.body
        },
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(messageError){
        await Promise.all([
          supabase.from('investment_enquiries')
            .update({status:enquiry.status,assigned_to:enquiry.assigned_to,updated_at:new Date().toISOString()})
            .eq('id',enquiry.id),
          supabase.from('support_conversations')
            .update({responder_paused:activeThread.responderPaused===true,status:activeThread.status||'open',updated_at:new Date().toISOString()})
            .eq('id',selected)
        ]);
        throw messageError;
      }
      if(investmentProgressStage==='payment_method_review'){
        const {data:waitingRows,error:waitingReadError}=await supabase.from('support_messages').select('id,structured_data').eq('conversation_id',selected).eq('message_type','investment_summary').order('created_at',{ascending:false}).limit(20);
        if(waitingReadError)throw waitingReadError;
        const waitingRow=(waitingRows||[]).find((row:any)=>row.structured_data?.journey_step==='payment_waiting');
        if(waitingRow){
          const {error:clearWaitingError}=await supabase.from('support_messages').update({body:'Payment method review update',structured_data:{...(waitingRow.structured_data||{}),journey_step:'payment_method_review',title:'Payment method review update',status:'management_update_sent',waiting_cleared:true,updated_at:new Date().toISOString()}}).eq('id',waitingRow.id);
          if(clearWaitingError)throw clearWaitingError;
        }
      }
      await recordAdminAction('admin_investment_progress_card_sent',{stage:investmentProgressStage,status:update.status,waiting_state_cleared:investmentProgressStage==='payment_method_review'});
      await loadMessages();await loadThreads();
      setActionDrawerOpen(false);
    }catch(e){setProblem(errorText(e));}
    finally{setBusy(false);}
  };
  const sendPaymentMethodsCard=async()=>{
    if(!selected||!user||busy)return;
    setBusy(true);setProblem('');
    try{
      const [{data:orders,error:orderError},{data:settingsRow,error:settingsError}]=await Promise.all([
        supabase.from('business_orders').select('id,order_reference,agreed_amount,item_description,status').eq('conversation_id',selected).eq('status','awaiting_payment').order('created_at',{ascending:false}).limit(2),
        supabase.from('site_settings').select('value').eq('key','payment_account_details').maybeSingle()
      ]);
      if(orderError)throw orderError;
      if(settingsError)throw settingsError;
      if((orders||[]).length!==1)throw new Error((orders||[]).length===0?'Approve the final quotation and set the order to awaiting payment before sending payment methods.':'More than one vehicle order is awaiting payment. Please handle one order at a time so payment methods cannot be attached to the wrong vehicle.');
      const order=orders[0];
      const settings=settingsRow?.value&&typeof settingsRow.value==='object'?settingsRow.value:{};
      const methods=['PayPal','Zelle','Chime','Apple Pay'].filter(method=>{
        const details=settings[method]&&typeof settings[method]==='object'?settings[method]:{};
        return details.enabled!==false&&[details.email,details.phone,details.username].some((value:any)=>typeof value==='string'&&value.trim().length>0);
      });
      if(settings.giftCardEnabled===true)methods.push('Gift Card');
      if(!methods.length)throw new Error('No payment methods are enabled with verified details in Settings.');
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:'Available payment methods for order '+order.order_reference,message_type:'payment_methods',
        structured_data:{title:'Choose a payment method',subtitle:'APPROVED ORDER · '+order.order_reference,amount_label:'APPROVED ORDER AMOUNT',amount:new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2}).format(Number(order.agreed_amount))+' USD',payment_methods:methods,note:'Choose a method for this approved order. Management will provide the verified recipient instructions. Do not send payment until you receive them.'},
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(error)throw error;
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendReceiptPendingCard=async()=>{
    if(!selected||!user||busy)return;
    setBusy(true);setProblem('');
    try{
      const {error:pauseError}=await supabase.from('support_conversations').update({responder_paused:true,updated_at:new Date().toISOString()}).eq('id',selected);
      if(pauseError)throw pauseError;
      const {error}=await supabase.from('support_messages').insert({
        conversation_id:selected,sender_id:user.id,sender_role:'management',
        body:'Payment receipt received — pending verification',
        message_type:'payment_receipt',
        structured_data:{title:'Payment receipt received',subtitle:'PENDING VERIFICATION',status:'Awaiting management verification',note:'Management will confirm once the funds have been checked.'},
        attachment_path:null,attachment_name:null,attachment_mime:null
      });
      if(error)throw error;
      await recordAdminAction('admin_payment_receipt_acknowledged',{message_type:'payment_receipt'});
      await loadMessages();await loadThreads();
    }catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const sendVehicleInfoCard=async()=>{
    if(!selected||!user||busy||!manualVehicleSlug)return;
    const vehicle=manualVehicles.find(item=>item.slug===manualVehicleSlug);
    if(!vehicle)return;
    const catalogueSpecs=vehicle.specifications&&typeof vehicle.specifications==="object"?vehicle.specifications:{};
    const officialSpecs=catalogueSpecs.official_specifications&&typeof catalogueSpecs.official_specifications==="object"?catalogueSpecs.official_specifications:{};
    const specs={...catalogueSpecs,...officialSpecs};
    delete specs.official_specifications;
    const metrics=[["Range",specs.range],["0–60 mph",specs.acceleration_0_60],["Top speed",specs.top_speed],["Power",specs.power]].filter(([,value])=>value&&String(value).trim()).map(([label,value])=>({label:String(label),value:String(value)}));
    const rows=[["Model",vehicle.model||vehicle.name],["Published guide price",vehicle.price_usd?"$"+Number(vehicle.price_usd).toLocaleString("en-US")+" USD":"Contact management"],["Drivetrain",specs.drivetrain],["Performance",specs.performance],["Charging",specs.charging||specs.charging_time||specs.charging_details],["Battery",specs.battery],["Tyres",specs.tyres||specs.tires||specs.tyre_size||specs.tire_size],["Availability",vehicle.availability],["Price note",specs.price_note],["Specification source",specs.spec_source_url]].filter(([,value])=>value&&String(value).trim()).map(([label,value])=>({label:String(label),value:String(value)}));
    const sections:any[]=[{title:"Vehicle overview",rows:[{label:"Description",value:String(vehicle.description||"Description to be confirmed by management")}]}];
    if(Array.isArray(specs.features)&&specs.features.length)sections.push({title:"Key features",rows:specs.features.map((value:string)=>({label:"Feature",value:String(value)}))});
    if(Array.isArray(specs.variants)&&specs.variants.length)sections.push({title:"Available versions",rows:specs.variants.map((item:any)=>({label:String(item.name||"Version"),value:String(item.price||"Price to be confirmed")}))});
    if(Array.isArray(specs.colors)&&specs.colors.length)sections.push({title:"Colour preferences",rows:[{label:"Options",value:specs.colors.join(", ")}]});
    if(Array.isArray(specs.wheels)&&specs.wheels.length)sections.push({title:"Wheel preferences",rows:[{label:"Options",value:specs.wheels.join(", ")}]});
    const charging=specs.charging||specs.charging_time||specs.charging_details||specs.supercharging||specs.home_charging;
    if(charging)sections.push({title:"Charging",rows:[{label:"Charging information",value:typeof charging==="string"?charging:JSON.stringify(charging)},{label:"Battery",value:typeof specs.battery==="string"?specs.battery:specs.battery?JSON.stringify(specs.battery):"Confirm exact battery specification"}]});
    const tyres=specs.tyres||specs.tires||specs.tyre_specification||specs.tire_specification||specs.tyre_size||specs.tire_size;
    if(tyres)sections.push({title:"Tyres",rows:[{label:"Tyre specification",value:typeof tyres==="string"?tyres:JSON.stringify(tyres)}]});
    sections.push({title:"Availability and delivery",rows:[{label:"Status",value:String(vehicle.availability||"To be confirmed")},{label:"Next step",value:"Management must confirm market availability, final specification, price, taxes and delivery."}]});
    const data={title:String(vehicle.name||vehicle.model),subtitle:String(specs.subtitle||"TESLA VEHICLE INFORMATION"),vehicle_slug:String(vehicle.slug||""),description:String(vehicle.description||""),image_url:Array.isArray(vehicle.images)?vehicle.images[0]||"": "",gallery_urls:Array.isArray(vehicle.images)?vehicle.images:[],metrics,fields_title:"Vehicle details",fields:rows,sections,purchase_variants:Array.isArray(specs.variants)?specs.variants:[],customization:{colors:Array.isArray(specs.colors)?specs.colors:[],wheels:Array.isArray(specs.wheels)?specs.wheels:[]},note:"This card is sent by Tesla Markets Management. Configuration preferences are not a confirmed factory order.",disclaimer:"Prices and specifications must be checked against the destination market and selected version. Unreleased or unverified specifications are not guaranteed."};
    setBusy(true);setProblem("");
    try{const {error:pauseError}=await supabase.from("support_conversations").update({responder_paused:true,updated_at:new Date().toISOString()}).eq("id",selected);if(pauseError)throw pauseError;const {error}=await supabase.from("support_messages").insert({conversation_id:selected,sender_id:user.id,sender_role:"management",body:"Vehicle information: "+vehicle.name,message_type:"vehicle_card",structured_data:data,attachment_path:null,attachment_name:null,attachment_mime:null});if(error)throw error;await recordAdminAction('admin_vehicle_information_card_sent',{vehicle_slug:vehicle.slug,vehicle_name:vehicle.name});setManualVehicleSlug("");await loadMessages();await loadThreads();}catch(e){setProblem(errorText(e));}finally{setBusy(false);}
  };
  const toggleResponder=async()=>{if(!selected||!user||pauseBusy)return;const thread=threads.find(item=>item.id===selected);const next=!(thread?.responderPaused??false);setPauseBusy(true);setProblem("");try{const {error}=await supabase.from("support_conversations").update({responder_paused:next,updated_at:new Date().toISOString()}).eq("id",selected);if(error)throw error;await recordAdminAction(next?'admin_ai_paused_for_conversation':'admin_ai_resumed_for_conversation',{responder_paused:next});await loadThreads();}catch(e){setProblem(errorText(e));}finally{setPauseBusy(false);}};
  if(checking)return <div className="admin-auth-state"><LoaderCircle className="spin"/> Checking administrator access…</div>;
  if(!user)return <div className="admin-auth-state"><ShieldCheck size={30}/><h2>Administrator session required</h2><p>Sign in through the secure Admin Console. This inbox does not issue separate administrator sign-in links.</p>{problem&&<p className="chat-error">{problem}</p>}<a className="btn btn-dark" href="/admin">Return to secure Admin sign-in</a></div>;
  return <div className={'admin-inbox-layout '+(mobileConversation?'show-conversation':'')}><aside className="admin-thread-list"><div className="admin-inbox-heading"><div><b>Messages</b><small>{threads.length} conversations</small></div><button className="icon-btn" onClick={()=>void loadThreads()} aria-label="Refresh messages"><RefreshCw size={16}/></button></div>{threads.length===0?<div className="empty-state"><MessageCircle/><b>No conversations yet</b><span>New customer messages will appear here.</span></div>:threads.map(t=><button key={t.id} className={'admin-thread '+(selected===t.id?'selected':'')} onClick={()=>{setSelected(t.id);setMobileConversation(true);}}><span className="admin-thread-avatar">{t.visitorName.slice(0,1).toUpperCase()}</span><span className="admin-thread-copy"><b>{t.visitorName}</b><small>{t.enquiryType==='vehicle'?'Vehicle enquiry':t.enquiryType==='investment'?'Investment enquiry':t.enquiryType||'Website enquiry'}{t.vehicleModel?' · '+t.vehicleModel:''}{t.enquirySource?' · '+t.enquirySource:''} · {(t.preferredLanguage||'en').toUpperCase()}</small><span>{t.lastMessage}</span></span><time>{new Date(t.updatedAt).toLocaleDateString([], {month:'short',day:'numeric'})}</time></button>)}</aside>
  <section className="admin-conversation"><div className="admin-conversation-head"><button className="admin-mobile-back" onClick={()=>setMobileConversation(false)}><ArrowLeft size={17}/> All messages</button><span className="admin-thread-avatar">{selected?(threads.find(t=>t.id===selected)?.visitorName||'V').slice(0,1).toUpperCase():'TM'}</span><div><b>{selected?(threads.find(t=>t.id===selected)?.visitorName||'Customer'):'Select a conversation'}</b><small>{selected?[threads.find(t=>t.id===selected)?.visitorEmail,threads.find(t=>t.id===selected)?.phone,[threads.find(t=>t.id===selected)?.visitorCity,threads.find(t=>t.id===selected)?.visitorCountry].filter(Boolean).join(', '),threads.find(t=>t.id===selected)?.visitorSource,threads.find(t=>t.id===selected)?.enquiryType,threads.find(t=>t.id===selected)?.vehicleModel,threads.find(t=>t.id===selected)?.preferredLanguage?.toUpperCase()].filter(Boolean).join(' · '):'Customer support inbox'} · {user.email}</small></div>{selected&&<button type="button" className={'btn '+(threads.find(t=>t.id===selected)?.responderPaused?'btn-outline':'btn-dark')} onClick={toggleResponder} disabled={pauseBusy} aria-pressed={!(threads.find(t=>t.id===selected)?.responderPaused??false)}>{pauseBusy?'Updating…':threads.find(t=>t.id===selected)?.responderPaused?'HUMAN TAKEOVER · Resume AI':'AI ON · Pause AI'}</button>}</div>
  {selected?<><div className="chat-messages admin-chat-messages">{messages.map(m=><div key={m.id} className={'chat-message-row '+(m.sender==='admin'?'mine':'theirs')}><div className={'chat-bubble '+(m.sender==='admin'?'you':'team')}>{m.messageType&&m.messageType!=='text'&&m.structuredData?<RichMessageCard type={m.messageType} data={m.structuredData}/>:m.text&&<><p data-no-translate>{m.text}</p>{m.sender==='visitor'&&<div className='tm-message-translation-tools'>{translatedMessages[m.id]?<p className='tm-message-english-translation'><strong>English translation:</strong> {translatedMessages[m.id]}</p>:null}<button type='button' className='btn btn-outline btn-small' disabled={translatingMessageId===m.id} onClick={()=>void translateVisitorMessageToEnglish(m)}><Languages size={13}/>{translatingMessageId===m.id?'Translating…':translatedMessages[m.id]?'Translate again':'Translate to English'}</button></div>}</>}{m.attachmentUrl&&<a href={m.attachmentUrl} target="_blank" rel="noreferrer"><img className="chat-attachment" src={m.attachmentUrl} alt="Shared attachment"/></a>}<small>{m.sender==='admin'?'Tesla Markets Management':'Customer'} · {timeLabel(m.createdAt)}</small></div></div>)}</div>{actionDrawerOpen&&<div className="tm-admin-action-drawer"><div className="tm-admin-action-drawer-head"><b>Conversation actions</b><button type="button" onClick={()=>setActionDrawerOpen(false)}>Close</button></div>{paymentAccountMode&&<div className="tm-card-composer"><b>Send verified payment account details</b><select value={paymentAccountMethod} onChange={e=>setPaymentAccountMethod(e.target.value)}><option>PayPal</option><option>Zelle</option><option>Chime</option><option>Apple Pay</option></select><small>The amount is taken directly from the management-approved order.</small><input value={paymentAccountName} onChange={e=>setPaymentAccountName(e.target.value)} placeholder="Account name"/><textarea rows={2} value={paymentAccountDetails} onChange={e=>setPaymentAccountDetails(e.target.value)} placeholder="Verified payment account details (email, tag, or approved account identifier)"/><textarea rows={2} value={paymentAccountInstructions} onChange={e=>setPaymentAccountInstructions(e.target.value)} placeholder="Optional payment instructions"/><div><button type="button" onClick={()=>setPaymentAccountMode(false)}>Cancel</button><button type="button" disabled={busy||!paymentAccountName.trim()||!paymentAccountDetails.trim()} onClick={()=>void sendPaymentAccountCard()}>{busy?'Sending…':'Send account details'}</button></div></div>}{cardMode&&<div className="tm-card-composer"><b>Send a formatted information card</b><input value={cardTitle} onChange={e=>setCardTitle(e.target.value)} placeholder="Card title"/><input value={cardSubtitle} onChange={e=>setCardSubtitle(e.target.value)} placeholder="Section subtitle (optional)"/><textarea rows={3} value={cardRows} onChange={e=>setCardRows(e.target.value)} placeholder={"One item per line: Label | Value\nTop speed | 130 mph\nRange | 320 miles"}/><div><button type="button" onClick={()=>setCardMode(false)}>Cancel</button><button type="button" disabled={busy||!cardTitle.trim()} onClick={()=>void sendFormattedCard()}>{busy?'Sending…':'Send card'}</button></div></div>}{images.length>0&&<div className="chat-image-previews"><div className="chat-image-preview-heading">{images.length} image{images.length===1?'':'s'} selected</div><div className="chat-image-preview-list">{images.map((file,index)=><div className="chat-image-preview-item" key={file.name+'-'+file.size+'-'+file.lastModified}><FileImage size={13}/><span>{file.name}</span><button type="button" onClick={()=>setImages(current=>current.filter((_,i)=>i!==index))} aria-label={'Remove '+file.name}><X size={13}/></button></div>)}</div></div>}{isInvestmentThread(threads.find(thread=>thread.id===selected))&&<section className="tm-admin-investment-workspace">
  <div className="tm-admin-workspace-heading">
    <div><b>Investment management</b><small>Manual investment journey control · customer cards and management actions stay in this conversation</small></div>
    <span className="tm-admin-workspace-mode">{threads.find(thread=>thread.id===selected)?.responderPaused?'ADMIN CONTROL':'AI ACTIVE'}</span>
  </div>
  <div className="tm-admin-workspace-status">
    <div><span>CUSTOMER STAGE</span><strong>{messages.filter(message=>message.messageType==='investment_summary'&&message.structuredData?.journey_step).slice(-1)[0]?.structuredData?.journey_step||'Not started'}</strong></div>
    <div><span>CONTROL MODE</span><strong>{threads.find(thread=>thread.id===selected)?.responderPaused?'Human takeover':'AI enabled'}</strong></div>
  </div>
  <div className="tm-admin-workspace-group">
    <div className="tm-admin-workspace-group-heading"><b>01 · Customer journey cards</b><small>Choose a stage and send it directly. Management sends automatically pause the AI.</small></div>
    <label>Journey stage
      <select aria-label="Investment journey stage" value={manualInvestmentStage} onChange={e=>setManualInvestmentStage(e.target.value as 'welcome'|'amount'|'details'|'review'|'submitted'|'payment_info'|'payment_waiting'|'payment_reported')}>
        <option value="welcome">Welcome card</option><option value="amount">Investment amount card</option><option value="details">Contact details card</option><option value="review">Review card</option><option value="submitted">Submission confirmation</option><option value="payment_info">BTC payment information</option><option value="payment_waiting">Waiting for broker BTC address</option><option value="payment_reported">Payment reported · pending verification</option>
      </select>
    </label>
    {manualInvestmentStage==='details'&&<label>Intended investment amount (USD)<input type="number" min="0.01" max="1000000000000" step="0.01" value={manualInvestmentAmount} onChange={e=>setManualInvestmentAmount(e.target.value)} placeholder="Enter amount in USD"/></label>}
    <button type="button" disabled={busy||!selected||(manualInvestmentStage==='details'&&(!manualInvestmentAmount.trim()||Number(manualInvestmentAmount)<=0))} onClick={()=>void sendManualInvestmentJourneyCard()}>{busy?'Sending…':'Send selected journey card'}</button>
  </div>
  <div className="tm-admin-workspace-group">
    <div className="tm-admin-workspace-group-heading"><b>02 · Broker payment coordination</b><small>Use only the exact BTC mainnet address supplied by the appointed broker. Never generate or guess wallet details.</small></div>
    <button type="button" onClick={()=>void sendManualInvestmentPaymentCard()} disabled={busy||!selected}>Send BTC payment information</button>
    <label>Broker-supplied BTC wallet address<input value={manualInvestmentWalletAddress} onChange={e=>setManualInvestmentWalletAddress(e.target.value)} placeholder="Paste the broker-approved BTC address" autoComplete="off" spellCheck={false}/></label>
    <button type="button" onClick={()=>void sendManualInvestmentWalletCard()} disabled={busy||!manualInvestmentWalletAddress.trim()}>{busy?'Sending…':'Send broker BTC address'}</button>
    <button type="button" className="tm-admin-verify-action" onClick={()=>void sendManualInvestmentVerificationCard()} disabled={busy}>Verify BTC payment</button>
    <small className="tm-admin-workspace-note">Verification is available only after the customer reports payment and management independently confirms it with the broker.</small>
  </div>
  <div className="tm-admin-workspace-group">
    <div className="tm-admin-workspace-group-heading"><b>03 · Additional investment actions</b><small>Information and status cards for the same customer conversation.</small></div>
    <button type="button" onClick={()=>void sendInvestmentInfoCard()} disabled={busy||!selected}>Send investment information card</button>
    <label>Enquiry status<select aria-label="Investment enquiry progress" value={investmentProgressStage} onChange={e=>setInvestmentProgressStage(e.target.value as 'under_review'|'broker_follow_up'|'completed')}><option value="under_review">Under review</option><option value="payment_method_review">Saved payment method · review update</option><option value="broker_follow_up">Regulated brokerage information</option><option value="completed">Close information enquiry</option></select></label>
    <button type="button" onClick={()=>void sendInvestmentProgressCard()} disabled={busy||!selected}>{busy?'Sending…':'Send investment status card'}</button>
  </div>
</section>}
<div className="tm-admin-compose-tools">
  <select aria-label="Choose a vehicle information card" value={manualVehicleSlug} onChange={e=>setManualVehicleSlug(e.target.value)}><option value="">Vehicle information card…</option>{manualVehicles.map(vehicle=><option key={vehicle.slug} value={vehicle.slug}>{vehicle.name}</option>)}</select>
  <button type="button" disabled={!manualVehicleSlug||busy} onClick={()=>void sendVehicleInfoCard()}>Send vehicle card</button>
  {!isInvestmentThread(threads.find(thread=>thread.id===selected))&&<><button type="button" disabled={busy||!selected} onClick={()=>void sendPaymentMethodsCard()}>Send vehicle payment methods</button><button type="button" disabled={busy||!selected} onClick={()=>setPaymentAccountMode(v=>!v)}>Vehicle payment account details</button><button type="button" disabled={busy||!selected} onClick={()=>void sendReceiptPendingCard()}>Acknowledge vehicle receipt</button></>}
  <button type="button" onClick={()=>setCardMode(v=>!v)}>Create formatted card</button><button type="button" className="tm-admin-attach-action" onClick={()=>document.getElementById('admin-chat-file')?.click()}>Attach image</button>
</div></div>}<form className="chat-compose admin-compose" onSubmit={reply}><button type="button" className="chat-plus-button tm-admin-actions-toggle" onClick={()=>setActionDrawerOpen(v=>!v)} aria-label={actionDrawerOpen?'Close conversation actions':'Open conversation actions'} aria-expanded={actionDrawerOpen}><Plus size={20}/></button><input id="admin-chat-file" className="chat-file-input" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{const selected=Array.from(e.target.files||[]);setImages(current=>[...current,...selected.filter(file=>!current.some(existing=>existing.name===file.name&&existing.size===file.size&&existing.lastModified===file.lastModified))]);e.currentTarget.value="";}}/><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Type a reply…" aria-label="Type a reply"/><button className="chat-send-button" disabled={busy||(!draft.trim()&&!images.length)} aria-label="Send reply">{busy?<LoaderCircle className="spin" size={18}/>:<Send size={18}/>}</button></form></>:<div className="admin-empty-conversation"><MessageCircle size={34}/><b>Your conversations</b><span>Select a customer on the left to read and reply.</span></div>}{problem&&<p className="chat-error admin-chat-error">{problem}</p>}</section></div>;
}

export function GeneratedGallery() { return null; }

export function ChatWorkspace(props: { onBack: () => void; language?: PublicLanguage }) {
  return hasSupportEmailAccess()
    ? <EmailLinkedSupportChat {...props}/>
    : <LegacyChatWorkspace {...props}/>;
}
