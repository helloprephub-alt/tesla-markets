import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import './investment-experience.css';

type Details={name:string;email:string;phone:string};
const INVESTMENT_DRAFT_KEY='tesla-markets-investment-draft';
const topics=[
 {id:'company',label:'Tesla, Inc. company information',description:'Company background and official investor information.'},
 {id:'shares',label:'Understanding TSLA shares',description:'Ticker, Nasdaq listing and how share ownership works.'},
 {id:'brokerage',label:'How to access TSLA shares',description:'General guidance on using a regulated brokerage.'},
 {id:'risk',label:'Investment risks',description:'Share-price movements, fees and potential losses.'}
];
const readInvestmentDraft=()=>{
 try{
  const saved=JSON.parse(sessionStorage.getItem(INVESTMENT_DRAFT_KEY)||'null');
  return {
   step:Number.isInteger(saved?.step)&&saved.step>=0&&saved.step<=2?saved.step:0,
   topic:typeof saved?.topic==='string'?saved.topic:'',
   details:{
    name:typeof saved?.details?.name==='string'?saved.details.name:'',
    email:typeof saved?.details?.email==='string'?saved.details.email:'',
    phone:typeof saved?.details?.phone==='string'?saved.details.phone:''
   },
   country:typeof saved?.country==='string'?saved.country:''
  };
 }catch{return {step:0,topic:'',details:{name:'',email:'',phone:''},country:''};}
};
export function InvestmentJourney({onComplete}:{onComplete:(details:Details,context:string)=>void}) {
 const [step,setStep]=useState(()=>readInvestmentDraft().step);
 const [topic,setTopic]=useState(()=>readInvestmentDraft().topic);
 const [details,setDetails]=useState<Details>(()=>readInvestmentDraft().details);
 const [country,setCountry]=useState(()=>readInvestmentDraft().country);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  try{sessionStorage.setItem(INVESTMENT_DRAFT_KEY,JSON.stringify({step,topic,details,country}));}catch{}
 },[step,topic,details,country]);
 const finish=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(busy||!topic||!details.name.trim()||!details.email.trim()||!details.phone.trim()||!country.trim())return;
  setBusy(true);
  const selectedTopic=topics.find(item=>item.id===topic)?.label||'General TSLA information';
  const context=[
   'TSLA information enquiry',
   'Customer topic: '+selectedTopic,
   'Customer name: '+details.name.trim(),
   'Customer email: '+details.email.trim(),
   'Customer phone: '+details.phone.trim(),
   'Customer country: '+country.trim(),
   'Service scope: general information only. Tesla Markets does not accept investment funds, BTC transfers or payment receipts, and does not execute share trades.',
   'Next step: management follow-up with verified informational resources.'
  ].join('\\n');
  try{
   sessionStorage.removeItem(INVESTMENT_DRAFT_KEY);
   onComplete(details,context);
  }finally{setBusy(false);}
 };
 const selectedTopic=topics.find(item=>item.id===topic);
 return <div className="tm-investment-inline">
   <div className="tm-investment-conversation">
    <div className="tm-investment-conversation-top"><span className="tm-investment-live-dot"/> TESLA MARKETS INFORMATION <span className="tm-investment-secure-label">STEP {step+1} OF 3</span></div>
    <div className="tm-investment-chat-log">
     <div className="tm-investment-message tm-investment-message-assistant"><span className="tm-investment-message-avatar">TM</span><div><small>TESLA MARKETS</small><p>{step===0?'What would you like to know about Tesla, Inc. and its publicly traded shares?':step===1?'Share your contact details so management can respond in this conversation.':'Review your information enquiry before submitting it to management.'}</p></div></div>
    </div>
    {step===0&&<div className="tm-investment-input-card"><div className="tm-investment-card-heading"><span>YOUR TOPIC</span><span>STEP 01</span></div><h2>What would you like to explore?</h2><div className="tm-investment-topic-options">{topics.map(item=><button type="button" key={item.id} className={'tm-investment-topic-option '+(topic===item.id?'selected':'')} onClick={()=>setTopic(item.id)}><span><b>{item.label}</b><small>{item.description}</small></span>{topic===item.id&&<Check size={18}/>}</button>)}</div><button className="tm-investment-primary-button" type="button" disabled={!topic} onClick={()=>setStep(1)}>Continue <ArrowRight size={17}/></button></div>}
    {step===1&&<form className="tm-investment-input-card" onSubmit={e=>{e.preventDefault();setStep(2);}}><div className="tm-investment-card-heading"><span>CONTACT DETAILS</span><span>STEP 02</span></div><h2>Customer information</h2><label className="tm-investment-field-label" htmlFor="tm-investment-name">Full name</label><input className="tm-investment-text-input" id="tm-investment-name" required maxLength={120} value={details.name} onChange={e=>setDetails(v=>({...v,name:e.target.value}))} placeholder="Your full name"/><label className="tm-investment-field-label" htmlFor="tm-investment-email">Email address</label><input className="tm-investment-text-input" id="tm-investment-email" type="email" required maxLength={254} value={details.email} onChange={e=>setDetails(v=>({...v,email:e.target.value}))} placeholder="you@example.com"/><label className="tm-investment-field-label" htmlFor="tm-investment-phone">Phone number</label><input className="tm-investment-text-input" id="tm-investment-phone" type="tel" required maxLength={40} value={details.phone} onChange={e=>setDetails(v=>({...v,phone:e.target.value}))} placeholder="Include country code"/><label className="tm-investment-field-label" htmlFor="tm-investment-country">Country</label><input className="tm-investment-text-input" id="tm-investment-country" required maxLength={80} value={country} onChange={e=>setCountry(e.target.value)} placeholder="Your country"/><button className="tm-investment-primary-button" type="submit">Review enquiry <ArrowRight size={17}/></button></form>}
    {step===2&&<form className="tm-investment-input-card" onSubmit={finish}><div className="tm-investment-card-heading"><span>REVIEW YOUR ENQUIRY</span><span>STEP 03</span></div><h2>Information enquiry summary</h2><div className="tm-investment-summary-review"><b>Enquiry details</b><span>Topic: {selectedTopic?.label||'General TSLA information'}</span><span>Full name: {details.name}</span><span>Email: {details.email}</span><span>Phone: {details.phone}</span><span>Country: {country}</span></div><p className="tm-investment-no-payment-note">No payment requested. This chat provides general information only. No investment funds, BTC transfers or payment receipts are accepted here. Share purchases must be handled through a regulated brokerage authorised in your country.</p><button className="tm-investment-primary-button" type="submit" disabled={busy}>{busy?'Submitting…':'Submit information enquiry'} <ArrowRight size={17}/></button></form>}
    {step>0&&<button type="button" className="tm-investment-back-step" onClick={()=>setStep((s:number)=>s-1)}>Back</button>}
   </div>
 </div>;
}
