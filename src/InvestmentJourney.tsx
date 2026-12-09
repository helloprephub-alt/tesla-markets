import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleDollarSign } from 'lucide-react';
import './investment-experience.css';

type Details={name:string;email:string;phone:string};
const INVESTMENT_DRAFT_KEY='tesla-markets-investment-draft';
const readInvestmentDraft=()=>{
 try{
  const saved=JSON.parse(sessionStorage.getItem(INVESTMENT_DRAFT_KEY)||'null');
  return {
   step:Number.isInteger(saved?.step)&&saved.step>=0&&saved.step<=2?saved.step:0,
   amount:typeof saved?.amount==='string'?saved.amount:'',
   method:'Bitcoin',
   details:{
    name:typeof saved?.details?.name==='string'?saved.details.name:'',
    email:typeof saved?.details?.email==='string'?saved.details.email:'',
    phone:typeof saved?.details?.phone==='string'?saved.details.phone:''
   },
   country:typeof saved?.country==='string'?saved.country:''
  };
 }catch{return {step:0,amount:'',method:'Bitcoin',details:{name:'',email:'',phone:''},country:''};}
};
export function InvestmentJourney({onBack,onComplete}:{onBack:()=>void;onComplete:(details:Details,context:string)=>void}) {
 const [step,setStep]=useState(()=>readInvestmentDraft().step);
 const [amount,setAmount]=useState(()=>readInvestmentDraft().amount);
 const [method,setMethod]=useState(()=>readInvestmentDraft().method);
 const [details,setDetails]=useState<Details>(()=>readInvestmentDraft().details);
 const [country,setCountry]=useState(()=>readInvestmentDraft().country);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  try{sessionStorage.setItem(INVESTMENT_DRAFT_KEY,JSON.stringify({step,amount,method,details,country}));}catch{}
 },[step,amount,method,details,country]);
 const finish=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(busy||!amount.trim()||!details.name.trim()||!details.email.trim()||!country.trim())return;
  setBusy(true);
  const context=[
   'Investment enquiry',
   'Requested investment amount: '+amount.trim(),
   'Customer name: '+details.name.trim(),
   'Customer email: '+details.email.trim(),
   'Customer phone: '+(details.phone.trim()||'Not provided'),
   'Customer country: '+country.trim(),
   'Payment preference: '+method,
   'Next step: broker-managed follow-up. No payment receipt was collected in this enquiry.'
  ].join('\n');
  try{
   localStorage.setItem('tesla-markets-chat-context',context);
   sessionStorage.setItem('tesla-markets-chat-context',context);
   localStorage.setItem('tesla-markets-customer-details',JSON.stringify(details));
   sessionStorage.setItem('tesla-markets-customer-details',JSON.stringify(details));
   sessionStorage.removeItem(INVESTMENT_DRAFT_KEY);
   onComplete(details,context);
  }finally{setBusy(false);}
 };
 return <section className="tm-investment-intake-screen">
  <header className="tm-investment-intake-header"><div className="tm-investment-brand-lockup"><span className="tm-investment-brand-monogram">TM</span><span><b>TESLA MARKETS</b><small>INVESTMENT ENQUIRY</small></span></div><button type="button" onClick={onBack}><ArrowLeft size={15}/> Back to website</button></header>
  <main className="tm-investment-intake-main">
   <div className="tm-investment-intake-intro"><span className="tm-investment-eyebrow"><i/> INVESTMENT ENQUIRY</span><h1>Let's begin your <em>investment inquiry.</em></h1><p>Complete the steps below so the management team can coordinate the next stage with the broker.</p></div>
   <div className="tm-investment-conversation">
    <div className="tm-investment-conversation-top"><span className="tm-investment-live-dot"/> INVESTMENT ENQUIRY <span className="tm-investment-secure-label">STEP {step+1} OF 3</span></div>
    <div className="tm-investment-chat-log">
     <div className="tm-investment-message tm-investment-message-assistant"><span className="tm-investment-message-avatar">TM</span><div><small>TESLA MARKETS</small><p>{step===0?'Enter the amount you would like to enquire about.':step===1?'Provide your contact details for the enquiry.':'Choose your preferred payment method to record with your enquiry.'}</p></div></div>
    </div>
    {step===0&&<div className="tm-investment-input-card"><div className="tm-investment-card-heading"><span>YOUR ENQUIRY</span><span>STEP 01</span></div><h2>Investment amount</h2><label className="tm-investment-field-label" htmlFor="tm-investment-amount">Amount (USD)</label><input className="tm-investment-text-input" id="tm-investment-amount" type="number" min="1" step="0.01" placeholder="Enter amount in USD" value={amount} onChange={e=>setAmount(e.target.value)}/><button className="tm-investment-primary-button" type="button" disabled={!amount.trim()||Number(amount)<=0} onClick={()=>setStep(1)}>Continue <ArrowRight size={17}/></button></div>}
    {step===1&&<form className="tm-investment-input-card" onSubmit={e=>{e.preventDefault();setStep(2);}}><div className="tm-investment-card-heading"><span>CONTACT DETAILS</span><span>STEP 02</span></div><h2>Customer information</h2><label className="tm-investment-field-label" htmlFor="tm-investment-name">Full name</label><input className="tm-investment-text-input" id="tm-investment-name" required maxLength={120} value={details.name} onChange={e=>setDetails(v=>({...v,name:e.target.value}))} placeholder="Your full name"/><label className="tm-investment-field-label" htmlFor="tm-investment-email">Email address</label><input className="tm-investment-text-input" id="tm-investment-email" type="email" required maxLength={254} value={details.email} onChange={e=>setDetails(v=>({...v,email:e.target.value}))} placeholder="you@example.com"/><label className="tm-investment-field-label" htmlFor="tm-investment-phone">Phone number</label><input className="tm-investment-text-input" id="tm-investment-phone" type="tel" required maxLength={40} value={details.phone} onChange={e=>setDetails(v=>({...v,phone:e.target.value}))} placeholder="Include country code"/><label className="tm-investment-field-label" htmlFor="tm-investment-country">Country</label><input className="tm-investment-text-input" id="tm-investment-country" required maxLength={80} value={country} onChange={e=>setCountry(e.target.value)} placeholder="Your country"/><button className="tm-investment-primary-button" type="submit">Continue <ArrowRight size={17}/></button></form>}
    {step===2&&<form className="tm-investment-input-card" onSubmit={finish}><div className="tm-investment-card-heading"><span>PAYMENT PREFERENCE</span><span>STEP 03</span></div><h2>Preferred method</h2><button type="button" className={'tm-investment-method-choice '+(method==='Bitcoin'?'selected':'')} onClick={()=>setMethod('Bitcoin')}><CircleDollarSign size={24}/><span><b>Bitcoin</b><small>Record Bitcoin as your preferred method</small></span>{method==='Bitcoin'&&<Check size={18}/>}</button><p className="tm-investment-no-payment-note">No payment requested here. The broker coordinates any payment arrangements directly.</p><div className="tm-investment-summary-review"><b>Enquiry summary</b><span>Amount: ${Number(amount).toLocaleString('en-US')} USD</span><span>Payment preference: {method}</span><span>Next: broker-managed follow-up</span></div><button className="tm-investment-primary-button" type="submit" disabled={busy}>Submit enquiry <ArrowRight size={17}/></button></form>}
    {step>0&&<button type="button" className="tm-investment-back-step" onClick={()=>setStep((s:number)=>s-1)}>Back</button>}
   </div>
  </main>
 </section>;
}
