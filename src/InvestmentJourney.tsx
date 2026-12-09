import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import './investment-experience.css';

type Details={name:string;email:string;phone:string};
type InvestmentDraft={step:number;amount:string;details:Details;country:string};
const INVESTMENT_DRAFT_KEY='tesla-markets-investment-draft';
const emptyDraft=():InvestmentDraft=>({step:0,amount:'',details:{name:'',email:'',phone:''},country:''});
const readInvestmentDraft=():InvestmentDraft=>{
 try{
  const saved=JSON.parse(sessionStorage.getItem(INVESTMENT_DRAFT_KEY)||'null');
  return {
   step:Number.isInteger(saved?.step)&&saved.step>=0&&saved.step<=2?saved.step:0,
   amount:typeof saved?.amount==='string'?saved.amount:'',
   details:{
    name:typeof saved?.details?.name==='string'?saved.details.name:'',
    email:typeof saved?.details?.email==='string'?saved.details.email:'',
    phone:typeof saved?.details?.phone==='string'?saved.details.phone:''
   },
   country:typeof saved?.country==='string'?saved.country:''
  };
 }catch{return emptyDraft();}
};
const formatUsd=(value:string)=>{
 const amount=Number(value);
 return Number.isFinite(amount)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(amount):'—';
};
export function InvestmentJourney({onComplete}:{onComplete:(details:Details,context:string)=>void}) {
 const [draft,setDraft]=useState<InvestmentDraft>(readInvestmentDraft);
 const [busy,setBusy]=useState(false);
 const update=(patch:Partial<InvestmentDraft>)=>setDraft(current=>({...current,...patch}));
 useEffect(()=>{
  try{sessionStorage.setItem(INVESTMENT_DRAFT_KEY,JSON.stringify(draft));}catch{}
 },[draft]);
 const amount=Number(draft.amount);
 const validAmount=draft.amount.trim()!==''&&Number.isFinite(amount)&&amount>0&&amount<=1000000000000;
 const finish=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(busy||!validAmount||!draft.details.name.trim()||!/^\S+@\S+\.\S+$/.test(draft.details.email.trim())||!draft.details.phone.trim()||!draft.country.trim())return;
  setBusy(true);
  const context=[
   'Tesla investment information enquiry',
   'Requested investment amount: '+formatUsd(draft.amount)+' USD',
   'Customer name: '+draft.details.name.trim(),
   'Customer email: '+draft.details.email.trim(),
   'Customer phone: '+draft.details.phone.trim(),
   'Customer country: '+draft.country.trim(),
   'Enquiry type: non-binding request for general information about Tesla, Inc. and publicly traded TSLA shares.',
   'Service scope: general information only. Tesla Markets does not accept investment funds, BTC transfers or payment receipts, and does not execute share trades.',
   'Next step: management follow-up with verified informational resources.'
  ].join('\\n');
  try{
   sessionStorage.removeItem(INVESTMENT_DRAFT_KEY);
   onComplete(draft.details,context);
  }finally{setBusy(false);}
 };
 return <div className="tm-investment-inline">
   <div className="tm-investment-conversation">
    <div className="tm-investment-conversation-top"><span className="tm-investment-live-dot"/> TESLA MARKETS INFORMATION <span className="tm-investment-secure-label">STEP {draft.step+1} OF 3</span></div>
    <div className="tm-investment-chat-log">
     <div className="tm-investment-message tm-investment-message-assistant"><span className="tm-investment-message-avatar">TM</span><div><small>TESLA MARKETS</small><p>{draft.step===0?'How much would you like to invest? Enter your intended amount in US dollars.':draft.step===1?'Share your contact details so management can respond in this conversation.':'Review your investment information enquiry before submitting it to management.'}</p></div></div>
    </div>
    {draft.step===0&&<form className="tm-investment-input-card" onSubmit={event=>{event.preventDefault();if(validAmount)update({step:1});}}>
      <div className="tm-investment-card-heading"><span>INVESTMENT AMOUNT</span><span>STEP 01</span></div>
      <h2>How much would you like to invest?</h2>
      <p className="tm-investment-amount-description">Enter the amount in US dollars (USD).</p>
      <label className="tm-investment-field-label" htmlFor="tm-investment-amount">AMOUNT (USD)</label>
      <div className="tm-investment-currency-input"><span>$</span><input id="tm-investment-amount" type="number" inputMode="decimal" min="0.01" max="1000000000000" step="0.01" required value={draft.amount} onChange={event=>update({amount:event.target.value})} placeholder="Enter amount in USD" aria-label="Investment amount in US dollars"/></div>
      <div className="tm-investment-amount-hint">Currency: USD · US dollars only</div>
      <button className="tm-investment-primary-button" type="submit" disabled={!validAmount}>Continue <ArrowRight size={17}/></button>
    </form>}
    {draft.step===1&&<form className="tm-investment-input-card" onSubmit={event=>{event.preventDefault();update({step:2});}}>
      <div className="tm-investment-card-heading"><span>CUSTOMER DETAILS</span><span>STEP 02</span></div>
      <h2>Your information</h2>
      <div className="tm-investment-amount-recap"><span>REQUESTED AMOUNT · USD</span><strong>{formatUsd(draft.amount)}</strong><button type="button" onClick={()=>update({step:0})}>Edit</button></div>
      <label className="tm-investment-field-label" htmlFor="tm-investment-name">Full name</label><input className="tm-investment-text-input" id="tm-investment-name" required maxLength={120} value={draft.details.name} onChange={event=>update({details:{...draft.details,name:event.target.value}})} placeholder="Your full name"/>
      <label className="tm-investment-field-label" htmlFor="tm-investment-email">Email address</label><input className="tm-investment-text-input" id="tm-investment-email" type="email" required maxLength={254} value={draft.details.email} onChange={event=>update({details:{...draft.details,email:event.target.value}})} placeholder="you@example.com"/>
      <label className="tm-investment-field-label" htmlFor="tm-investment-phone">Phone number</label><input className="tm-investment-text-input" id="tm-investment-phone" type="tel" required maxLength={40} value={draft.details.phone} onChange={event=>update({details:{...draft.details,phone:event.target.value}})} placeholder="Include country code"/>
      <label className="tm-investment-field-label" htmlFor="tm-investment-country">Country</label><input className="tm-investment-text-input" id="tm-investment-country" required maxLength={80} value={draft.country} onChange={event=>update({country:event.target.value})} placeholder="Your country"/>
      <button className="tm-investment-primary-button" type="submit">Review enquiry <ArrowRight size={17}/></button>
    </form>}
    {draft.step===2&&<form className="tm-investment-input-card" onSubmit={finish}>
      <div className="tm-investment-card-heading"><span>REVIEW YOUR ENQUIRY</span><span>STEP 03</span></div>
      <h2>Investment enquiry summary</h2>
      <div className="tm-investment-summary-review"><b>Enquiry details</b><span>Requested amount (USD): {formatUsd(draft.amount)}</span><span>Full name: {draft.details.name}</span><span>Email: {draft.details.email}</span><span>Phone: {draft.details.phone}</span><span>Country: {draft.country}</span></div>
      <p className="tm-investment-no-payment-note">This is a non-binding information enquiry. No payment is requested or collected in this chat. Share purchases, if desired, must be handled through a regulated brokerage authorised in your country.</p>
      <button className="tm-investment-primary-button" type="submit" disabled={busy||!validAmount}>{busy?'Submitting…':'Submit information enquiry'} <ArrowRight size={17}/></button>
    </form>}
    {draft.step>0&&<button type="button" className="tm-investment-back-step" onClick={()=>update({step:draft.step-1})}>Back</button>}
   </div>
 </div>;
}
