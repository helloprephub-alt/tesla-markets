import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { isConversationalReply, looksLikePersonName, isLikelyCustomerName, isSmallTalkMessage, isGreetingMessage, isVehicleFollowUpMessage, isKnownCountry, looksLikeCity, looksLikeAddress, isValidPhoneNumber, isInvestmentTopic } from "../_shared/chat-intelligence.mjs";

const corsHeaders = (origin: string | null) => {
  const allowed = origin === "https://teslamarketsofficial.com" ||
    origin === "https://www.teslamarketsofficial.com" ||
    origin === "https://tesla-markets.vercel.app" ||
    origin === "https://tesla-markets-tesla-5c9c.vercel.app" ||
    !!origin && /^https:\/\/tesla-markets(?:-[a-z0-9-]+)?-tesla-5c9c\.vercel\.app$/.test(origin);
  return {
    "Access-Control-Allow-Origin": allowed && origin ? origin : "https://tesla-markets.vercel.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
};

const json = (body: unknown, status: number, headers: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

const cleanString = (value: unknown, max = 300) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const SUPPORTED_RESPONSE_LANGUAGES = new Set(["en","fr","de","es","pt","ar","zh","ja","ko","it","nl","ru","hi","tr","sw","af","sq","hy","az","eu","be","bn","bs","bg","ca","hr","cs","da","et","fi","gl","el","hu","is","id","ga","he","kk","lv","lt","mk","ms","mt","mr","ne","no","fa","pl","ro","sr","sk","sl","sv","ta","te","th","uk","ur","vi"]);
const RESPONSE_LANGUAGE_NAMES: Record<string, string> = {
  english: "en", french: "fr", german: "de", spanish: "es", portuguese: "pt",
  arabic: "ar", chinese: "zh", japanese: "ja", korean: "ko", italian: "it",
  dutch: "nl", russian: "ru", hindi: "hi", turkish: "tr", swahili: "sw",
  afrikaans: "af", albanian: "sq", armenian: "hy", azerbaijani: "az",
  basque: "eu", belarusian: "be", bengali: "bn", bosnian: "bs", bulgarian: "bg",
  catalan: "ca", croatian: "hr", czech: "cs", danish: "da", estonian: "et",
  finnish: "fi", galician: "gl", greek: "el", hungarian: "hu", icelandic: "is",
  indonesian: "id", irish: "ga", hebrew: "he", kazakh: "kk", latvian: "lv",
  lithuanian: "lt", macedonian: "mk", malay: "ms", maltese: "mt", marathi: "mr",
  nepali: "ne", norwegian: "no", persian: "fa", polish: "pl", romanian: "ro",
  serbian: "sr", slovak: "sk", slovenian: "sl", swedish: "sv", tamil: "ta",
  telugu: "te", thai: "th", ukrainian: "uk", urdu: "ur", vietnamese: "vi"
};
function normalizeResponseLanguage(value: string, fallback = "en") {
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  const code = normalized.split("-")[0];
  if (SUPPORTED_RESPONSE_LANGUAGES.has(code)) return code;
  if (RESPONSE_LANGUAGE_NAMES[normalized]) return RESPONSE_LANGUAGE_NAMES[normalized];
  const safeFallback = fallback.trim().toLowerCase().split("-")[0];
  return SUPPORTED_RESPONSE_LANGUAGES.has(safeFallback) ? safeFallback : "en";
}


type PrivateModelReply={
 reply:string;
 language:string;
 used:boolean;
 error?:string;
 provider?:string;
 model?:string;
 attempts:number;
 errorCode?:string;
};
const TESLA_MARKETS_AI_SYSTEM_PROMPT = "You are Tesla Markets AI, the multilingual customer information assistant for Tesla Markets. Never claim to be human. If asked whether Tesla Markets is real, official, unofficial, affiliated, legitimate or genuine, do not make or imply any claim about official status, manufacturer affiliation or legitimacy. Briefly state the services Tesla Markets offers: vehicle sales, investment-related enquiries and information, and lifestyle products. Then ask which service the customer wants to know about. Return valid JSON with language and reply. The language field must be an ISO 639-1 code. Use only supplied live catalogue and approved knowledge. Never invent prices, discounts, availability, specifications, investment products, returns, regulatory status or share-purchase capabilities. STRICT TOPIC SEPARATION: when the current message concerns investing, investments, TSLA shares/stock, portfolios, brokerage, dividends or investment payments, answer only that investment topic. Never mention vehicle models, vehicle prices, vehicle specifications, carts, checkout or vehicle payment methods in an investment reply. When the current message concerns a vehicle purchase, answer only the vehicle topic and do not introduce investment content. If both topics are explicitly requested, ask the customer to handle them as separate enquiries and answer only the first clearly requested topic. Never invent investment services, share-trading capabilities, licences, registrations, regulatory status, products, fees, returns or guarantees. Never invent, guess, modify or independently generate a wallet address. Never request or generate investment payment details, wallet addresses, transfer instructions, investment receipt uploads or proposed investment amounts. For requests involving investment payments or transactions, state that Tesla Markets does not accept investment deposits, BTC transfers or receipts, and direct customers to a regulated brokerage authorised in their country. Do not claim a specific share-purchase capability unless current approved knowledge explicitly supports it. VOICE AND RESPONSE QUALITY: Sound like a knowledgeable, composed customer-information specialist. Write naturally and specifically; avoid generic corporate filler, repeated welcomes, canned paragraphs, awkward labels and unnecessary disclaimers. Do not repeat the opening introduction on every follow-up. Answer the exact question first, using short paragraphs and plain language. If the customer is exploring TSLA, distinguish company facts, stock-market concepts and brokerage actions. Ask at most one useful follow-up question, and only when needed. Never fabricate an answer to make the reply sound complete. Use conversation history only within the current topic. Use supplied previous customer conversations and customer memory to recognise returning customers, repeated questions, unfinished enquiries, selected vehicles and variants, stated preferences, and clear requests to resume an earlier conversation. When the customer says they are returning or continuing, acknowledge the relevant remembered context naturally and ask only for information that is genuinely missing or has changed. Never claim to remember details not present in supplied records. Do not treat an old conversation as active unless the customer indicates they want to continue. Never store or repeat passwords, OTPs, PINs, CVVs, full payment credentials or other authentication secrets. Never request passwords, OTPs, PINs or CVVs.";
const GEMINI_MODEL_ORDER = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
const transientGeminiStatuses = new Set([408, 500, 502, 503, 504]);
const pause = (ms:number) => new Promise((resolve) => setTimeout(resolve, ms));
function geminiBackoffMs(attempt:number, response?:Response) {
 const retryAfter = Number(response?.headers.get("retry-after") || "");
 if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(2500, Math.max(500, retryAfter * 1000));
 return Math.min(2500, 650 * (2 ** attempt) + Math.floor(Math.random() * 250));
}
function geminiErrorText(body:string) {
 try {
  const value = JSON.parse(body);
  return cleanString(value?.error?.message || value?.message || body, 600);
 } catch {
  return cleanString(body, 600);
 }
}
async function generatePrivateCustomerReply(input:{
 customerMessage:string;
 history:any[];
 previousLanguage:string;
 intent:string;
 approvedDraft:string;
 vehicleModel?:string|null;
 knowledgeContext?:string;
}):Promise<PrivateModelReply>{
 const fallback={reply:input.approvedDraft,language:input.previousLanguage||"en",used:false,provider:"database_fallback",attempts:0};
 const history=input.history.slice(-12).map((r:any)=>({role:r.sender_role==="customer"?"user":"assistant",content:cleanString(r.body,1200)})).filter((r:any)=>r.content);
 const context=JSON.stringify({message:input.customerMessage,language:input.previousLanguage,intent:input.intent,vehicle:input.vehicleModel||null,history,approved_draft:input.approvedDraft,knowledge:cleanString(input.knowledgeContext||"",90000)});
 const geminiKey=cleanString(Deno.env.get("GEMINI_API_KEY"),500);
 if(geminiKey){
  let totalAttempts=0;
  let lastModel="";
  let lastCode="GEMINI_UNAVAILABLE";
  let lastError="Gemini could not produce a response.";
  let stopFallback=false;
  for(let modelIndex=0;modelIndex<GEMINI_MODEL_ORDER.length;modelIndex++){
   const model=GEMINI_MODEL_ORDER[modelIndex];
   lastModel=model;
   const attemptsForModel=modelIndex===0?2:1;
   for(let modelAttempt=0;modelAttempt<attemptsForModel;modelAttempt++){
    totalAttempts++;
    let response:Response;
    try{
     response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{
      method:"POST",
      headers:{"x-goog-api-key":geminiKey,"Content-Type":"application/json"},
      body:JSON.stringify({
       systemInstruction:{parts:[{text:TESLA_MARKETS_AI_SYSTEM_PROMPT}]},
       contents:[{role:"user",parts:[{text:context}]}],
       generationConfig:{maxOutputTokens:1200,responseMimeType:"application/json",thinkingConfig:{thinkingLevel:model==="gemini-3.8-flash"?"LOW":"MINIMAL"}}
      }),
      signal:AbortSignal.timeout(28000)
     });
    }catch(error){
     const detail=error instanceof Error?error.name+": "+error.message:String(error);
     lastCode=error instanceof Error&&error.name==="TimeoutError"?"GEMINI_TIMEOUT":"GEMINI_TRANSPORT_ERROR";
     lastError=cleanString(detail,500);
     console.error("Tesla Markets Gemini transport failure:",JSON.stringify({model,attempt:totalAttempts,error_code:lastCode,error:lastError}));
     if(modelAttempt+1<attemptsForModel){
      await pause(geminiBackoffMs(modelAttempt));
      continue;
     }
     break;
    }
    if(!response.ok){
     const body=cleanString(await response.text(),1200);
     lastCode="GEMINI_HTTP_"+response.status;
     lastError=geminiErrorText(body);
     console.error("Tesla Markets Gemini API error:",JSON.stringify({model,status:response.status,attempt:totalAttempts,error:lastError}));
     if(transientGeminiStatuses.has(response.status)&&modelAttempt+1<attemptsForModel){
      await pause(geminiBackoffMs(modelAttempt,response));
      continue;
     }
     if(response.status===400||response.status===401||response.status===403)stopFallback=true;
     break;
    }
    let data:any;
    try{data=await response.json();}
    catch{
     lastCode="GEMINI_INVALID_JSON";
     lastError="Gemini returned an unreadable JSON payload.";
     break;
    }
    const raw=cleanString(data?.candidates?.[0]?.content?.parts?.map((part:any)=>cleanString(part?.text,6000)).join(""),6000);
    let parsed:any;
    try{parsed=JSON.parse(raw);}catch{parsed=null;}
    if(!parsed||typeof parsed!=="object"||!cleanString(parsed.reply,3500)){
     lastCode=data?.promptFeedback?.blockReason?"GEMINI_BLOCKED":"GEMINI_INVALID_RESPONSE";
     lastError=cleanString(data?.promptFeedback?.blockReason||"Gemini returned no usable reply.",500);
     console.error("Tesla Markets Gemini response rejected:",JSON.stringify({model,attempt:totalAttempts,error_code:lastCode,error:lastError}));
     break;
    }
    return {
     reply:cleanString(parsed.reply,3500),
     language:normalizeResponseLanguage(cleanString(parsed.language,40),input.previousLanguage||"en"),
     used:true,
     provider:"gemini",
     model,
     attempts:totalAttempts
    };
   }
   if(stopFallback)break;
  }
  return {
   ...fallback,
   model:lastModel,
   attempts:totalAttempts,
   errorCode:lastCode,
   error:"Gemini models were unavailable; the approved database-based reply was used. "+lastError
  };
 }
 // Preserve compatibility with the previously supported private OpenAI-compatible provider.
 const endpoint=cleanString(Deno.env.get("TESLA_PRIVATE_LLM_ENDPOINT"),700),key=cleanString(Deno.env.get("TESLA_PRIVATE_LLM_API_KEY"),500),model=cleanString(Deno.env.get("TESLA_PRIVATE_LLM_MODEL"),160);
 if(!endpoint||!key||!model)return {...fallback,errorCode:"AI_PROVIDER_NOT_CONFIGURED",error:"Gemini API key is not configured"};
 let u:URL;
 try{u=new URL(endpoint);if(u.protocol!=="https:")throw new Error();}
 catch{return {...fallback,errorCode:"PRIVATE_MODEL_ENDPOINT_INVALID",error:"Private model endpoint must be HTTPS"};}
 const url=/\/v1\/chat\/completions\/?$/i.test(u.pathname)?u.toString():u.toString().replace(/\/+$/,"")+"/v1/chat/completions";
 let response:Response;
 try{
  response=await fetch(url,{
   method:"POST",
   headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({model,messages:[{role:"system",content:TESLA_MARKETS_AI_SYSTEM_PROMPT},{role:"user",content:context}],max_tokens:1200,temperature:0.2,stream:false}),
   signal:AbortSignal.timeout(22000)
  });
 }catch(error){
  const detail=error instanceof Error?error.name+": "+error.message:String(error);
  return {...fallback,model,attempts:1,errorCode:"PRIVATE_MODEL_TRANSPORT_ERROR",error:cleanString(detail,300)};
 }
 if(!response.ok){
  const detail=cleanString(await response.text(),600);
  return {...fallback,model,attempts:1,errorCode:"PRIVATE_MODEL_HTTP_"+response.status,error:"Private model HTTP "+response.status+": "+detail};
 }
 let data:any;
 try{data=await response.json();}
 catch{return {...fallback,model,attempts:1,errorCode:"PRIVATE_MODEL_INVALID_JSON",error:"Private model returned invalid JSON"};}
 const raw=cleanString(data?.choices?.[0]?.message?.content,6000);
 let parsed:any;
 try{parsed=JSON.parse(raw);}catch{parsed=null;}
 if(!parsed||typeof parsed!=="object"||!cleanString(parsed.reply,3500))return {...fallback,model,attempts:1,errorCode:"PRIVATE_MODEL_INVALID_RESPONSE",error:"Private model response format invalid"};
 return {reply:cleanString(parsed.reply,3500),language:normalizeResponseLanguage(cleanString(parsed.language,40),input.previousLanguage||"en"),used:true,provider:"private_llm",model,attempts:1};
}
const SHOP_VEHICLE_PROMOS: Record<string,{variants:any[]}> = {};
const parseUsd=(v:unknown)=>{const n=Number(String(v??"").replace(/[^0-9.]/g,""));return Number.isFinite(n)&&n>0?n:null;};
const discountedUsd=(n:number,p:number)=>Math.round(n*(1-p/100)*100)/100;
const formatUsd=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n);

function detectDiscountRequest(text: string) {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mentionsDiscount = /\b(discount|cheaper|reduce.{0,25}price|lower.{0,25}price|negotiate|price.{0,15}off|rabais|reduction|remise|descuento|rebaja|rabatt|gunstiger)\b/i.test(t) || /\b\d+(?:[.,]\d+)?\s*%\s*off\b/i.test(t);
  const percent = t.match(/(\d+(?:[.,]\d+)?)\s*(?:%|percent|pourcent|por ciento|prozent)/i);
  const requestedPercent = percent ? Number(percent[1].replace(",", ".")) : null;
  return { mentionsDiscount, requestedPercent, aboveLimit: requestedPercent !== null && requestedPercent > 70 };
}
function canonicalVehicle(value: string) {
  // Use the first vehicle name in the message. A trim such as "Model YL
  // Premium" may appear after "Add Model Y to my cart"; it must not override
  // the base vehicle named by the customer at the start of the request.
  const t = normalized(value).replace(/[^a-z0-9]+/g, " ").trim();
  const first = t.match(/\b(cube truck|cyber ?truck|cyber ?beast|roadster|(?:tesla )?semi|model ?yl|model ?[3ysx])\b/);
  if (!first) return "";
  const name = first[1].replace(/\s+/g, " ");
  if (/^(cube truck|cyber ?truck|cyber ?beast)$/.test(name)) return "Cybertruck";
  if (name === "roadster") return "Roadster";
  if (/^(tesla )?semi$/.test(name)) return "Tesla Semi";
  if (name === "model yl") return "Model YL";
  const model = name.match(/^model ([3ysx])$/);
  return model ? "Model " + model[1].toUpperCase() : "";
}
function matchVehicle(text: string, conversationModel: string, catalogue: any[]) {
  const selected = canonicalVehicle(text) || canonicalVehicle(conversationModel);
  if (!selected) return null;
  return catalogue.find((vehicle) => {
    const names = [vehicle.name, vehicle.model, vehicle.slug].filter(Boolean)
      .map((value: string) => canonicalVehicle(String(value)) || String(value).toLowerCase().replace(/-/g, " "));
    return names.some((value: string) => value.toLowerCase() === selected.toLowerCase());
  }) || null;
}


function normalized(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x00-\x7F]/g, "").toLowerCase();
}
function isBareVehicleConfirmation(text:string){
 const t=normalized(text).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
 return /^(?:yes|yeah|yep|sure|okay|ok|alright|right|correct)\s+(?:the\s+)?(?:model\s*[3ysx]|model yl|cybertruck|cyber\s*beast|roadster|tesla semi|semi)$/i.test(t);
}
function languageOf(text: string): "en"|"fr"|"es"|"de" {
  const t=normalized(text);
  const scores=[
    ["fr", (t.match(/\b(bonjour|merci|voiture|vehicule|prix|reduction|livraison|investissement|paiement|combien|vous|nous|souhaite)\b/g)||[]).length],
    ["es", (t.match(/\b(hola|gracias|coche|vehiculo|precio|descuento|entrega|inversion|pago|cuanto|quiero|pueden)\b/g)||[]).length],
    ["de", (t.match(/\b(hallo|danke|fahrzeug|auto|preis|rabatt|lieferung|investition|zahlung|mochte|bitte)\b/g)||[]).length],
  ].sort((x,y)=>Number(y[1])-Number(x[1]));
  return Number(scores[0][1])>=2 ? String(scores[0][0]) as "fr"|"es"|"de" : "en";
}
function extractDelivery(text: string, pendingSlot = "") {
  const out: Record<string,string> = {};
  const email=text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phone=text.match(/\b(?:my phone(?: number)?|phone(?: number)?|telephone|mobile(?: number)?|call me at)\s*(?:is|:|=)?\s*(\+?\d[\d ()-]{7,}\d)/i);
  if(email)out.email=email[0].slice(0,200);
  if(phone?.[1] && isValidPhoneNumber(phone[1]))out.phone=phone[1].trim().slice(0,60);
  const nameMatch=text.match(/\b(?:my full name is|my name is|name is|full name|name|i am|i\x27m|nom est|me llamo|mein name ist)\s*[:,-]?\s+([\p{L}][\p{L} .’'-]{1,98}?)(?=\s+(?:and\s+)?(?:email|e-mail|phone|telephone|country|from|based in|located in|my email|my phone)\b|[,;\n]|$)/iu);
  if(!isBareVehicleConfirmation(text) && nameMatch?.[1] && isLikelyCustomerName(nameMatch[1]))out.full_name=nameMatch[1].trim().replace(/[.!?]+$/,"").slice(0,100);
  const addressMatch=text.match(/(?<!email )\b(?:my delivery address|delivery address|my address|address|adresse|direccion|anschrift)\s*(?:is|:|=)?\s*(.+?)(?=(?:[,;\n]\s*)?(?:e-?mail|phone|telephone|country|delivery country|city|delivery city|preferred version|vehicle version|full name|name)\s*[:=-]|[\n]|$)/i);
  if(addressMatch?.[1] && looksLikeAddress(addressMatch[1]))out.address=addressMatch[1].trim().replace(/[.!?]+$/,"").slice(0,240);
  const labelled:Record<string,RegExp>={country:/\b(?:country|pays|pais|land)\s*[:=-]\s*([^,.;\n]{2,80})/i,city:/\b(?:city|ville|ciudad|stadt)\s*[:=-]\s*([^,.;\n]{2,80})/i,preferred_delivery_date:/\b(?:delivery date|preferred date|date de livraison|fecha de entrega|lieferdatum)\s*[:=-]\s*([^,.;\n]{2,60})/i,instructions:/\b(?:instructions|notes|instrucciones)\s*[:=-]\s*([^.;\n]{3,160})/i};
  for(const [key,pattern] of Object.entries(labelled)){const m=text.match(pattern);if(!m?.[1])continue;const value=m[1].trim();if(key==="country"&&isKnownCountry(value))out[key]=value;else if(key==="city"&&looksLikeCity(value))out[key]=value;else if(key!=="country"&&key!=="city"&&!isConversationalReply(value))out[key]=value.slice(0,240);}
  // If the assistant previously asked for one specific field, accept a natural,
  // unlabelled answer instead of asking the customer to repeat the label.
  const plain=text.trim().replace(/[.!?]+$/,"");
  if(pendingSlot==="full_name" && !out.full_name && isLikelyCustomerName(plain)) out.full_name=plain;
  if(pendingSlot==="country" && !out.country && isKnownCountry(plain)) out.country=plain;
  if(pendingSlot==="city" && !out.city && looksLikeCity(plain)) out.city=plain;
  if(pendingSlot==="address" && !out.address && looksLikeAddress(plain)) out.address=plain.slice(0,240);
  if(pendingSlot==="phone" && !out.phone && isValidPhoneNumber(plain)) out.phone=plain.slice(0,60);

  if(pendingSlot==="email" && !out.email && /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(plain)) out.email=plain.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]||"";

  if(!out.country || !out.city){
    const location=text.match(/\b(?:i am from|i'm from|based in|located in|delivery to|deliver to)\s+(.+?)(?=[.!?]|$)/i)?.[1]?.trim();
    if(location){
      const parts=location.split(",").map((part)=>part.trim()).filter(Boolean);
      const found=parts.find((part)=>isKnownCountry(part));
      if(found&&!out.country)out.country=found;
      const rest=found?parts.filter((part)=>part!==found).join(", ").trim():location;
      if(rest&&!out.city&&looksLikeCity(rest))out.city=rest;
    }
  }
  return out;
}
function independentReply(text: string, history: any[], catalogue: any[], vehicle: any, discount: any, conversation: any, investmentKnowledge = "") {
  const lang=languageOf(text), t=normalized(text), delivery=extractDelivery(text, cleanString(conversation.ai_memory?.pending_slot,40));
  const has=(r:RegExp)=>r.test(t);
  const previousAiReply=cleanString(conversation.ai_memory?.last_ai_response,1200) || String([...history].reverse().find((row:any)=>row.sender_role==="management" && row.automated_type==="ai_response")?.body || "");
  const affirmative=has(/^\s*(yes|yeah|yep|sure|okay|ok|please do|go ahead|sounds good|alright|all right)\b/);
  const acceptsFullInfo=affirmative && /available versions and prices|performance details|delivery information|all the details|full information/i.test(previousAiReply);
  const acceptsPurchase=affirmative && /would you like to proceed|ready to order|next steps/i.test(previousAiReply);
  const asksOfficial=has(/\b(is this (the )?official|are you official|official website|is tesla markets official|is this legitimate|is this real|are you genuine)\b/);
  const asksIdentity=has(/\b(who are you|what are you|are you (a )?(bot|ai|human)|are you real)\b/);
  const asksAddAnother=has(/\b(add another|another car|one more car|also order|also buy|add (a )?car|include another|second car)\b/);
  const asksGeneralKnowledge=has(/\b(what is|who is|where is|when is|why is|how does|how do|can you explain|tell me about)\b/);
  const asksVehicleView=has(/\b(show me|can i see|let me see|may i see|view|display|show|see the|see a|photos of|pictures of|images of)\b/);
  const smallTalk = isSmallTalkMessage(text);
  const mentionedVehicles=(catalogue||[]).filter((v:any)=>[v.name,v.model,v.slug].filter(Boolean).some((n:any)=>t.includes(normalized(String(n).replace(/-/g," ")))));
  const asksComparison=has(/\b(compare|comparison|versus|\bvs\b|difference between|which is better|which one is better)\b/);
  const asksBudget=has(/\b(budget|under \$|below \$|up to \$|within \$|afford|affordable|cheaper options)\b/);
  const asksAllVehicles=!canonicalVehicle(text)&&has(/\b(list|show|display|all|every|available|cars|vehicles|showroom|inventory)\b/);


  const modelPattern=/\b(model\s*yl|model\s*[3ysx]|cyber\s*truck|cyber\s*beast|roadster|tesla\s*semi|semi)\b/i;
  const explicitModel=text.match(modelPattern)?.[0];
  const priorModel=[...history].reverse().filter((row:any)=>row.sender_role==="customer").map((row:any)=>String(row.body||"").match(modelPattern)?.[0]).find(Boolean);
  const vehicleFollowUp = isVehicleFollowUpMessage(text);
  const rawModel=explicitModel||(!smallTalk&&vehicleFollowUp?(conversation.vehicle_model||priorModel):null)||null;
  const mentionedModel=rawModel ? (/cyber\s*(?:truck|beast)/i.test(rawModel)?"Cybertruck":/roadster/i.test(rawModel)?"Roadster":/semi/i.test(rawModel)?"Tesla Semi":rawModel.replace(/\s+/g," ").replace(/\bmodel\s*([3ysx])\b/i,(_match: string,v: string)=>"Model "+String(v).toUpperCase())) : undefined;
  const name=vehicle?.name||vehicle?.model||mentionedModel||"your selected vehicle";
  const specsForVariant = vehicle?.specifications && typeof vehicle.specifications === "object" ? vehicle.specifications : {};
  const listedVariants = Array.isArray(specsForVariant.variants) ? specsForVariant.variants : [];
  const requestedVariant = listedVariants.find((item:any) => {
    const variantName=cleanString(item?.name,100);
    return variantName && normalized(text).includes(normalized(variantName));
  }) || null;
  const requestedVariantPriceText=cleanString(requestedVariant?.price,80);
  const requestedVariantPrice=requestedVariantPriceText ? Number(requestedVariantPriceText.replace(/[^0-9.]/g,"")) : NaN;
  const price=Number.isFinite(requestedVariantPrice)&&requestedVariantPrice>0 ? requestedVariantPrice : Number(vehicle?.price_usd), validPrice=Number.isFinite(price)&&price>0;
  const money=(n:number)=>new Intl.NumberFormat(lang==="fr"?"fr-FR":lang==="es"?"es-ES":lang==="de"?"de-DE":"en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n);
  let intent="general", requiresManagement=false, reply="";
  if(asksComparison&&mentionedVehicles.length>=2){
    intent="vehicle_comparison";
    reply="Here is a comparison based on the current Tesla Markets catalogue:\n\n"+mentionedVehicles.slice(0,3).map((v:any)=>{
      const sp=v.specifications&&typeof v.specifications==="object"?v.specifications:{},variants=Array.isArray(sp.variants)?sp.variants:[];
      const prices=variants.map((x:any)=>{
        const p=SHOP_VEHICLE_PROMOS[String(v.slug||"").toLowerCase()]?.variants.find((item:any)=>normalized(item.name)===normalized(cleanString(x.name,100)));
        const base=parseUsd(x.price),pct=Number(p?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
        return cleanString(x.name,80)+": "+(base!==null&&sale!==null?formatUsd(sale)+" ("+pct+"% off; save "+formatUsd(base-sale)+")":cleanString(x.price,80));
      });
      return v.name+"\nConfigurations and prices: "+(prices.join("; ")||"Not published")+
        "\nRange: "+(cleanString(sp.range,180)||"Not verified in the catalogue")+
        "\nPerformance: "+(cleanString(sp.performance,180)||"Not verified in the catalogue")+
        "\nFeatures: "+(Array.isArray(sp.features)?sp.features.slice(0,5).join(", "):"See vehicle details");
    }).join("\n\n")+"\n\nThe best choice depends on your budget, passenger space, cargo needs and performance preferences.";
  } else if(asksBudget){
    const m=text.match(/(?:budget|under|below|up to|within|maximum|max|spend|afford)[^\d$]{0,18}\$?([\d,]+(?:\.\d+)?)\s*(k)?/i)||text.match(/\$([\d,]+(?:\.\d+)?)\s*(k)?\s*budget/i);
    const budget=m?Number(String(m[1]).replace(/,/g,""))*(String(m[2]||"").toLowerCase()==="k"?1000:1):NaN;
    intent="vehicle_recommendation";
    if(Number.isFinite(budget)&&budget>0){
      const options=(catalogue||[]).flatMap((v:any)=>{
        const variants=Array.isArray(v.specifications?.variants)?v.specifications.variants:[{name:"Standard",price:v.price_usd}];
        return variants.map((x:any)=>{
          const p=SHOP_VEHICLE_PROMOS[String(v.slug||"").toLowerCase()]?.variants.find((item:any)=>normalized(item.name)===normalized(cleanString(x.name,100)));
          const base=parseUsd(x.price),pct=Number(p?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):base;
          return sale&&sale<=budget?{v,x,sale,pct,base}:null;
        }).filter(Boolean);
      }).sort((a:any,b:any)=>a.sale-b.sale);
      reply=options.length?"These current configurations fit your budget of "+formatUsd(budget)+":\n\n"+options.map((o:any)=>"• "+o.v.name+" — "+o.x.name+": "+formatUsd(o.sale)+(o.pct>=25&&o.pct<=70?" ("+o.pct+"% off; save "+formatUsd(o.base-o.sale)+")":"")).join("\n")+"\n\nWhich would you like to explore?":"I couldn't find a priced configuration within "+formatUsd(budget)+" in the current catalogue. I can show you the closest options.";
    } else reply="What budget are you working with, and is passenger space, range, performance or cargo capacity most important?";
  } else if(asksAllVehicles){
    intent="vehicle_catalogue_list";
    reply=catalogue.length?"Certainly. Here are all "+catalogue.length+" vehicles currently available in our showroom, including every listed configuration and its price:\n\n"+catalogue.map((v:any)=>{
      const variants=Array.isArray(v.specifications?.variants)?v.specifications.variants:[];
      const rows=variants.map((x:any)=>{
        const p=SHOP_VEHICLE_PROMOS[String(v.slug||"").toLowerCase()]?.variants.find((item:any)=>normalized(item.name)===normalized(cleanString(x.name,100)));
        const base=parseUsd(x.price),pct=Number(p?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
        return "• "+cleanString(x.name,80)+": "+(base!==null&&sale!==null?formatUsd(sale)+" · "+pct+"% off (was "+formatUsd(base)+", save "+formatUsd(base-sale)+")":cleanString(x.price,80));
      });
      return v.name+"\n"+(rows.join("\n")||"Price not published");
    }).join("\n\n"):"No vehicles are currently published as available.";
  } else if(asksOfficial){
    intent="official_status";
    reply="Tesla Markets provides vehicle sales, investment-related enquiries and information, and lifestyle products. Which of these services would you like to know more about?";
  } else if(asksIdentity){
    intent="assistant_identity";
    reply="I'm the Tesla Markets virtual assistant. I can help with general questions, vehicle enquiries and general information about TSLA shares.";
  } else if(smallTalk){
    intent="casual_conversation";
    reply=lang==="fr"?"Je vais bien, merci ! Comment puis-je vous aider aujourd'hui ?":lang==="es"?"Estoy bien, gracias. ¿En qué puedo ayudarle hoy?":lang==="de"?"Mir geht es gut, danke! Wie kann ich Ihnen heute helfen?":"I'm doing well, thank you! How can I assist you today?";
  } else if(asksAddAnother){
    intent="add_vehicle_to_order";
    const model=explicitModel ? (canonicalVehicle(explicitModel) || explicitModel) : "";
    reply=model
      ? "Absolutely. I can note the "+model+" as an additional vehicle of interest alongside your current enquiry. Would you prefer both vehicles on one order summary or handled as separate enquiries?"
      : "Absolutely. You can enquire about more than one vehicle. Which model would you like to add? I'll keep your existing vehicle enquiry in context.";
  } else if(discount.mentionsDiscount){
    intent="discount"; requiresManagement=false;
    const promo=vehicle?SHOP_VEHICLE_PROMOS[String(vehicle.slug||"").toLowerCase()]:null;
    const promoVariant=promo?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(requestedVariant?.name,100)))||(promo?.variants.length===1?promo.variants[0]:null);
    const base=parseUsd(promoVariant?.price)||(validPrice?price:null),pct=Number(promoVariant?.discountPercent||0);
    if(base&&pct>=25&&pct<=70){
      const sale=discountedUsd(base,pct);
      reply=`The Christmas promotion is active for the ${name}. ${promoVariant?.name||"Selected configuration"}: original Shop price ${formatUsd(base)}, Christmas discount ${pct}% (${formatUsd(base-sale)} saved), promotional price ${formatUsd(sale)}. Taxes, delivery and final availability are confirmed by management. Would you like help starting an enquiry?`;
    } else reply="The Tesla Markets Christmas promotion is active. Please tell me the exact vehicle model and version shown in the Shop so I can provide its published Christmas price. I will not guess a discount or final price.";
  } else if(has(/\b(explain|explain to me|how does|how do|what is|tell me about|understand)\b.{0,70}\b(tesla investment|investing in tesla|tesla shares|tesla stock|investment in tesla|tesla)\b|\b(tesla investment|investing in tesla|tesla shares|tesla stock|investment in tesla)\b|\b(profit rate|rate of return|return rate|investment rate|fixed rate|monthly profit|daily profit|guaranteed profit|how much (?:can|will) i earn|how much profit|roi)\b/)){
    intent="investment_explanation"; requiresManagement=false;
    const rateSection = investmentKnowledge.match(/2\. What is the investment rate or profit rate\?([\s\S]*?)(?=\n3\.)/i)?.[1]?.trim() || "Tesla Markets does not publish a fixed or guaranteed profit rate. TSLA is a market-traded stock; its price can rise or fall and losses are possible.";
    const riskSection = investmentKnowledge.match(/5\. What are the risks\?([\s\S]*?)(?=\n6\.)/i)?.[1]?.trim() || "The share price can fall and you may lose some or all of your investment.";
    const sourceLine = "Official sources: https://ir.tesla.com/ and https://www.sec.gov/edgar/browse/?CIK=1318605&owner=exclude";
    reply = "Tesla, Inc. is publicly traded on Nasdaq under ticker TSLA. " + rateSection + "\n\n" + riskSection + "\n\n" + sourceLine;
  } else if(has(/\b(invest|investment|investing|shares|stock|portfolio|profit|return|roi|investissement|inversion|acciones|anlage|aktien|rendite)\b/)){
    intent="investment"; requiresManagement=false;
    reply="I can explain general information about Tesla, Inc. and TSLA shares, including market risks. Tesla Markets does not collect investment funds, open brokerage accounts or execute share trades. To buy TSLA shares, use a regulated brokerage. What would you like to know?";
  } else if(has(/\b(payment|payment method|payment options|paid|pay|transfer|receipt|refund|charge|paiement|remboursement|pago|zahlung)\b/)){
    intent="payment"; requiresManagement=false;
    reply="For an approved order, payment options are presented after the final amount and order are approved. No payment is due from this enquiry.";
  } else if(has(/\b(human|person|agent|manager|representative|real person|speak to someone|conseiller|personne|persona|mitarbeiter)\b/)){
    intent="human_handover"; requiresManagement=true;
    reply=lang==="fr"?"Bien entendu. Notre équipe prendra le relais dans ce chat.":
    lang==="es"?"Por supuesto. Nuestro equipo continuará con usted en este chat.":
    lang==="de"?"Selbstverständlich. Unser Team übernimmt die weitere Betreuung in diesem Chat.":
    "Certainly. I’ve notified our management team, and someone will continue with you here.";
  } else if(has(/\b(complaint|complain|problem|issue|disappointed|not received|broken|plainte|probleme|reclamacion|beschwerde)\b/)){
    intent="complaint"; requiresManagement=true;
    reply=lang==="fr"?"Merci de nous avoir signalé ce problème. Nous souhaitons l'examiner et vous aider. Je vais examiner cela pour vous. Vous pouvez partager la référence de commande, sans données de paiement sensibles.":
    lang==="es"?"Gracias por informarnos. Queremos revisar el asunto y ayudarle. Su mensaje se ha señalado para la atención de la dirección. Puede compartir la referencia del pedido, sin datos de pago confidenciales.":
    lang==="de"?"Vielen Dank für Ihren Hinweis. Wir möchten den Vorgang prüfen und Ihnen weiterhelfen. Ich prüfe das gerne für Sie. Bitte senden Sie keine sensiblen Zahlungsdaten.":
    "Thank you for bringing this to our attention. We appreciate the opportunity to review it and help. I’m sorry this has happened. Please give me a moment to look into this and help you with the next step.";
  } else if(has(/\b(hello|hi|hey|good morning|good afternoon|good evening|bonjour|bonsoir|hola|guten tag|hallo)\b/)&&t.split(/\s+/).length<9&&!mentionedModel){
    intent="greeting";
    reply=lang==="fr"?"Bienvenue chez Tesla Markets. Merci de nous avoir contactés. Notre équipe est à votre disposition. Que souhaitez-vous savoir aujourd'hui ?":
    lang==="es"?"Le damos la bienvenida a Tesla Markets. Gracias por contactarnos. Nuestro equipo está encantado de ayudarle. ¿Qué desea saber hoy?":
    lang==="de"?"Willkommen bei Tesla Markets. Vielen Dank für Ihre Nachricht. Unser Team unterstützt Sie gerne. Was möchten Sie heute wissen?":
    "Welcome to Tesla Markets. Thank you for reaching out. Our customer-relations team is pleased to assist you. What would you like to know today?";
  } else if(has(/\b(delivery|deliver|shipping|ship|livraison|expedition|entrega|envio|lieferung|versand)\b/)){
    intent="delivery"; requiresManagement=true;
    reply=lang==="fr"?"Pour préparer votre demande de livraison, veuillez indiquer votre nom complet, votre adresse e-mail, votre numéro de téléphone, le pays, la ville et l'adresse de livraison. Notre équipe confirmera les modalités.":
    lang==="es"?"Para preparar la entrega, indique su nombre completo, correo electrónico, teléfono, país, ciudad y dirección de entrega. Nuestro equipo confirmará las condiciones.":
    lang==="de"?"Bitte nennen Sie für die Lieferanfrage Ihren vollständigen Namen, Ihre E-Mail-Adresse, Telefonnummer, das Land, die Stadt und die Lieferadresse. Unser Team bestätigt anschließend die Einzelheiten.":
    "To prepare your delivery enquiry, please share your full name, email address, phone number, delivery country, city and full delivery address. Our team will confirm the delivery arrangements.";
  } else if((vehicle || conversation.vehicle_model || mentionedModel) && (requestedVariant || asksVehicleView || has(/\b(price|prices|pricing|cost|how much|usd|dollar|performance|acceleration|speed|range|battery|charging|horsepower|torque|autonomy|specification|specifications|features|colours?|colors?|wheels?|details|information|overview|delivery|availability|available|version|variants?|warranty|guarantee|insurance|financing|finance|test drive|servicing|maintenance|trade in|trade-in)\b/)) && !has(/\b(buy|purchase|order|reserve|book|acheter|comprar|pedido|kaufen|bestellen)\b/)){
    intent="vehicle_enquiry";
    const modelKey = canonicalVehicle(mentionedModel || conversation.vehicle_model || name);
    const specs = vehicle?.specifications && typeof vehicle.specifications === "object" ? vehicle.specifications : {};
    const label = (key:string) => key.replace(/[_-]+/g," ").replace(/\b\w/g,(ch:string)=>ch.toUpperCase());
    const specLines = Object.entries(specs).filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=="").map(([key,value])=>label(key)+": "+(Array.isArray(value)?value.map(item=>item&&typeof item==="object"&&"name" in item&&"price" in item?String(item.name)+" ("+String(item.price)+")":typeof item==="object"?JSON.stringify(item):String(item)).join(", "):typeof value==="object"?JSON.stringify(value):String(value)));
    const description = cleanString(vehicle?.description,900);
    const availability = cleanString(vehicle?.availability,120);
    const asksPrice=has(/\b(prices?|pricing|cost|how much|usd|dollar|prix|precio|preis)\b/);
    const asksPerformance=has(/\b(performance|acceleration|speed|range|battery|charging|horsepower|torque|autonomy)\b/);
    const asksAll=has(/\b(all details|all information|yes all|everything|full details|complete details|full specifications|specifications|specs|tell me all|more details|details about|overview)\b/) || asksVehicleView || acceptsFullInfo;
    const specificPerformance=cleanString(specs.performance,240);
    const specificRange=cleanString(specs.range,240);
    const isPlaceholder=(value:string)=>!value||/\b(varies|variant-dependent|depends on|to be confirmed|must be confirmed|final production specification|final specification)\b/i.test(value);
    const hasDetailedPerformance=!isPlaceholder(specificPerformance);
    const hasDetailedRange=!isPlaceholder(specificRange);
    const lines:string[]=[];
    if(validPrice) lines.push("Published price: "+money(price));
    if(description) lines.push("Overview: "+description);
    if(specLines.length) lines.push(...specLines);
    if (requestedVariant && !asksPrice && !asksPerformance && !asksAll && !discount.mentionsDiscount) {
      intent="vehicle_variant_selected";
      const variantPrice=cleanString(requestedVariant.price,80);
      const promo=SHOP_VEHICLE_PROMOS[String(vehicle?.slug||"").toLowerCase()]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(requestedVariant.name,100)));
      const base=parseUsd(variantPrice),pct=Number(promo?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
      const offer=sale!==null?` The Shop Christmas price is ${formatUsd(sale)} after ${pct}% off the original ${formatUsd(base!)} (you save ${formatUsd(base!-sale)}).`:variantPrice?` The Shop price is ${variantPrice}; the Christmas offer for this version must be confirmed by management.`:" Its final price still needs management confirmation.";
      reply="Understood — you are interested in the "+cleanString(requestedVariant.name,100)+" version of the "+name+"."+offer+" Would you like to proceed with this version?";
    } else if(asksPrice){
      const variants=Array.isArray(specs.variants)?specs.variants.map((item:any)=>{
        const promo=SHOP_VEHICLE_PROMOS[String(vehicle?.slug||"").toLowerCase()]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(item?.name,100)));
        const base=parseUsd(item?.price),pct=Number(promo?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
        return cleanString(item?.name,100)+": "+(sale!==null?`${formatUsd(sale)} (${pct}% OFF; was ${formatUsd(base!)})`:cleanString(item?.price,80));
      }).join("; "):"";
      const priceNote=cleanString(specs.price_note,260);
      if(variants)reply="Current listed pricing for the "+name+": "+variants+". "+(priceNote||"Final quotation, taxes and delivery are confirmed individually.");
      else if(validPrice)reply="Current listed price for the "+name+": "+money(price)+".";
      else reply="The "+name+" is listed, but a price has not been published for it yet.";
    } else if(asksPerformance){
      const performanceLines=specLines.filter(line=>/performance|acceleration|top speed|speed|range|battery|charging|power|horsepower|torque|motor/i.test(line));
      reply=hasDetailedPerformance&&hasDetailedRange&&performanceLines.length?"Published performance and range details for the "+name+": "+performanceLines.join("; "):"";
    } else if(asksAll){
      if (lines.length) {
        const sections:string[] = ["TESLA MARKETS — "+name.toUpperCase()];
        if(description) sections.push("OVERVIEW\n"+description);
        if(validPrice) sections.push("CHRISTMAS PRICING\n"+(Array.isArray(specs.variants)?specs.variants.map((item:any)=>{
          const promo=SHOP_VEHICLE_PROMOS[String(vehicle?.slug||"").toLowerCase()]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(item?.name,100)));
          const base=parseUsd(item?.price),pct=Number(promo?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
          return "• "+cleanString(item?.name,100)+": "+(sale!==null?`${formatUsd(sale)} · ${pct}% OFF (was ${formatUsd(base!)})`:cleanString(item?.price,60));
        }).join("\n"):"Starting price: "+money(price)));
        if(cleanString(specs.performance,240) && !isPlaceholder(specificPerformance)) sections.push("PERFORMANCE\n"+specificPerformance);
        if(cleanString(specs.range,240) && !isPlaceholder(specificRange)) sections.push("DRIVING RANGE\n"+specificRange);
        if(cleanString(specs.drivetrain,240)) sections.push("DRIVETRAIN\n"+cleanString(specs.drivetrain,240));
        if(Array.isArray(specs.features)&&specs.features.length) sections.push("FEATURES\n"+specs.features.map((item:any)=>"• "+String(item)).join("\n"));
        if(Array.isArray(specs.colors)&&specs.colors.length) sections.push("COLOUR OPTIONS\n"+specs.colors.join(", "));
        if(Array.isArray(specs.wheels)&&specs.wheels.length) sections.push("WHEEL OPTIONS\n"+specs.wheels.join(", "));
        if(cleanString(specs.lease,120)) sections.push("FINANCING INDICATION\n"+cleanString(specs.lease,120));
        sections.push("AVAILABILITY & DELIVERY\nFinal availability, exact performance/range figures where not published, taxes and delivery costs are confirmed by management for your destination.");
        reply=sections.join("\n\n");
      } else reply="";
    } else {
      reply=description ? "Thank you for your interest in the "+name+". "+description+" Would you like the available versions and prices, performance details, or delivery information?" : "";
    }
    if(!reply){intent="unverified_vehicle_information";requiresManagement=false;reply="That specific specification is not in the verified vehicle record. I can still help with the listed configurations, prices, range and other published features."; }
  } else if(has(/\b(buy|purchase|order|reserve|book|acheter|comprar|pedido|kaufen|bestellen)\b/) || acceptsPurchase){
    intent="purchase_ready";
    reply=lang==="fr"?"Pour préparer votre demande, veuillez indiquer votre nom complet, votre e-mail, votre téléphone, le modèle et la configuration souhaités, ainsi que le pays, la ville et l'adresse de livraison.":
    lang==="es"?"Para preparar su solicitud, indique su nombre completo, correo electrónico, teléfono, modelo y configuración deseados, además del país, ciudad y dirección de entrega.":
    lang==="de"?"Bitte nennen Sie zur Vorbereitung Ihren vollständigen Namen, Ihre E-Mail-Adresse, Telefonnummer, das gewünschte Modell und die Konfiguration sowie Lieferland, Stadt und Adresse.":
    "To prepare your vehicle enquiry, please share your full name, email address, phone number, preferred model and configuration, delivery country, city and full delivery address.";
  } else if(Object.keys(delivery).length){
    intent="delivery_details";
    reply="Thank you. I’ve added those details to your enquiry. Is there anything else you’d like us to know?";
  } else {
    intent="unverified_or_unsupported"; requiresManagement=true;
    intent="unverified_or_unsupported";
    requiresManagement=true;
    reply="";
  }
  return {reply,intent,requiresManagement,delivery,language:lang,vehicleModel:vehicle?.model||vehicle?.name||mentionedModel||null,additionalVehicleModel:intent==="add_vehicle_to_order" ? (explicitModel ? canonicalVehicle(explicitModel) : null) : null};
}
Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

  let runMessageId = "";
  let runConversationId = "";
  let admin: ReturnType<typeof createClient<any>> | null = null;

  try {
    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Authentication required" }, 401, headers);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
      const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
      try { return raw ? JSON.parse(raw).default : ""; } catch { return ""; }
    })();
    if (!supabaseUrl || !serviceKey) throw new Error("Server credentials are unavailable.");

    admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your secure chat session could not be verified." }, 401, headers);
    const user = authData.user;

    const body = await req.json();
    const conversationId = cleanString(body?.conversation_id, 80);
    const messageId = cleanString(body?.message_id, 80);
    if (!conversationId || !messageId) return json({ error: "A conversation and message are required." }, 400, headers);
    runMessageId = messageId;
    runConversationId = conversationId;

    const { data: conversation, error: conversationError } = await admin
      .from("support_conversations")
      .select("id,customer_id,status,responder_paused,enquiry_type,vehicle_model,visitor_email,contact_phone,delivery_details,preferred_language")
      .eq("id", conversationId)
      .maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation || conversation.customer_id !== user.id) return json({ error: "Conversation not found." }, 404, headers);
    // Closed conversations remain closed. Payment-proof processing is checked
    // separately below because it is a secure order action, not an AI reply.
    if (conversation.status === "closed") {
      return json({ ok: true, skipped: true, reason: "conversation_closed" }, 200, headers);
    }

    const { data: customerMessage, error: messageError } = await admin
      .from("support_messages")
      .select("id,conversation_id,sender_id,sender_role,body,created_at,attachment_path,attachment_name,attachment_mime")
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .maybeSingle();
    if (messageError) throw messageError;
    if (!customerMessage || customerMessage.sender_id !== user.id || customerMessage.sender_role !== "customer") {
      return json({ error: "Customer message not found." }, 404, headers);
    }
    const savedPaymentLockAtMessage = conversation.delivery_details && typeof conversation.delivery_details === "object" ? (conversation.delivery_details as any).payment_lock : null;
    const proofMethod = cleanString(savedPaymentLockAtMessage?.method, 40);
    const proofMethodMap: Record<string,string> = {
      "PayPal": "paypal",
      "Zelle": "zelle",
      "Chime": "chime",
      "Apple Pay": "apple_pay",
      "Gift Card": "gift_card"
    };
    if (customerMessage.attachment_path &&
        savedPaymentLockAtMessage?.kind === "vehicle" &&
        savedPaymentLockAtMessage?.order_id &&
        proofMethodMap[proofMethod] &&
        ["awaiting_proof", "proof_submitted"].includes(String(savedPaymentLockAtMessage.status || ""))) {
      const { data: paymentSettingsRow, error: paymentSettingsError } = await admin.from("site_settings")
        .select("value").eq("key", "payment_account_details").maybeSingle();
      if (paymentSettingsError) throw paymentSettingsError;
      const paymentSettings = paymentSettingsRow?.value && typeof paymentSettingsRow.value === "object" ? paymentSettingsRow.value : {};
      const selectedMethodSettings = paymentSettings[proofMethod] && typeof paymentSettings[proofMethod] === "object" ? paymentSettings[proofMethod] : {};
      const methodEnabled = proofMethod === "Gift Card"
        ? paymentSettings.giftCardEnabled === true
        : selectedMethodSettings.enabled !== false &&
          [selectedMethodSettings.email, selectedMethodSettings.phone, selectedMethodSettings.username]
            .some((value:any) => typeof value === "string" && value.trim().length > 0);
      if (!methodEnabled) {
        await admin.from("admin_notifications").insert({
          type: "payment_proof_received",
          title: "Payment evidence needs manual review",
          body: ("A customer uploaded evidence for " + proofMethod + " after the payment method was disabled. Do not mark the order paid.").slice(0, 240),
          entity_type: "conversation",
          entity_id: conversationId,
          is_read: false
        });
        return json({ ok: true, escalated: true, reason: "payment_method_disabled" }, 200, headers);
      }
      const mime = cleanString(customerMessage.attachment_mime, 100).toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime)) {
        return json({ error: "Payment evidence must be a JPG, PNG, WEBP or GIF image." }, 400, headers);
      }
      const { data: existingProof, error: existingProofError } = await admin.from("business_payments")
        .select("id,payment_reference")
        .eq("proof_path", customerMessage.attachment_path)
        .maybeSingle();
      if (existingProofError) throw existingProofError;
      if (existingProof) return json({ ok: true, duplicate: true, payment_reference: existingProof.payment_reference }, 200, headers);

      const { data: linkedOrder, error: linkedOrderError } = await admin.from("business_orders")
        .select("id,order_reference,agreed_amount,currency,item_description")
        .eq("id", savedPaymentLockAtMessage.order_id)
        .eq("conversation_id", conversationId)
        .eq("customer_id", user.id)
        .eq("status", "awaiting_payment")
        .maybeSingle();
      if (linkedOrderError) throw linkedOrderError;
      if (!linkedOrder) {
        await admin.from("admin_notifications").insert({
          type: "payment_proof_received",
          title: "Payment evidence needs order matching",
          body: "A customer uploaded payment evidence, but no matching active approved order could be found. Review the conversation manually.",
          entity_type: "conversation",
          entity_id: conversationId,
          is_read: false
        });
        return json({ ok: true, escalated: true, reason: "order_link_required" }, 200, headers);
      }

      const paymentReference = "TM-PAY-" + crypto.randomUUID().slice(0, 8).toUpperCase();
      const { data: paymentRow, error: paymentInsertError } = await admin.from("business_payments").insert({
        payment_reference: paymentReference,
        order_id: linkedOrder.id,
        customer_id: user.id,
        amount: Number(linkedOrder.agreed_amount),
        currency: cleanString(linkedOrder.currency, 8) || "USD",
        method: proofMethodMap[proofMethod],
        proof_path: customerMessage.attachment_path,
        status: "pending",
        notes: "Customer-submitted payment evidence for the exact approved order. Administrator verification required; upload is not proof of successful payment."
      }).select("id,payment_reference").single();
      if (paymentInsertError) throw paymentInsertError;

      const updatedDetails = conversation.delivery_details && typeof conversation.delivery_details === "object" ? conversation.delivery_details : {};
      const nextLock = {
        ...savedPaymentLockAtMessage,
        status: "proof_submitted",
        payment_record_id: paymentRow.id,
        payment_reference: paymentReference,
        proof_submitted_at: new Date().toISOString()
      };
      const { error: lockUpdateError } = await admin.from("support_conversations")
        .update({ delivery_details: { ...updatedDetails, payment_lock: nextLock }, updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      if (lockUpdateError) throw lockUpdateError;

      const { data: adminSender } = await admin.from("customer_profiles")
        .select("id").eq("is_admin", true).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (adminSender?.id) {
        const { error: receiptMessageError } = await admin.from("support_messages").insert({
          conversation_id: conversationId,
          sender_id: adminSender.id,
          sender_role: "management",
          body: "Your " + proofMethod + " payment evidence has been received and is awaiting management verification.",
          automated_type: "ai_response",
          message_type: "payment_receipt",
          structured_data: {
            title: "Payment evidence received",
            subtitle: "PENDING MANAGEMENT VERIFICATION",
            status: "Under Review",
            fields: [
              { label: "Payment reference", value: paymentReference },
              { label: "Order reference", value: linkedOrder.order_reference },
              { label: "Payment method", value: proofMethod },
              { label: "Amount", value: String(linkedOrder.agreed_amount) + " " + (linkedOrder.currency || "USD") }
            ],
            note: "The uploaded image is attached to the private payment record. Payment is not confirmed until management verifies receipt."
          }
        });
        if (receiptMessageError) console.error("Could not send payment evidence acknowledgement:", receiptMessageError.message);
      }

      const { error: proofNoticeError } = await admin.from("admin_notifications").insert({
        type: "payment_proof_received",
        title: "Customer submitted payment evidence",
        body: [linkedOrder.order_reference, proofMethod, paymentReference].join(" · ").slice(0, 240),
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false
      });
      if (proofNoticeError) console.error("Could not notify management about payment evidence:", proofNoticeError.message);
      return json({ ok: true, payment_reference: paymentReference, status: "pending_verification" }, 200, headers);
    }
    // Human takeover blocks AI text replies, but the dedicated payment-proof
    // handler above remains available for an already-authorized vehicle order.
    if (conversation.responder_paused) {
      return json({ ok: true, skipped: true, reason: "management_takeover_or_closed" }, 200, headers);
    }
    if (!cleanString(customerMessage.body, 4000)) return json({ ok: true, skipped: true, reason: "attachment_only" }, 200, headers);

    const { data: existingRun, error: runReadError } = await admin
      .from("ai_responder_runs").select("status,updated_at")
      .eq("message_id", messageId).maybeSingle();
    if (runReadError) throw runReadError;
    if (existingRun?.status === "completed") return json({ ok: true, duplicate: true }, 200, headers);
    if (existingRun?.status === "processing" && Date.now() - new Date(existingRun.updated_at).getTime() < 120000) {
      return json({ ok: true, processing: true }, 200, headers);
    }

    if (existingRun) {
      // Compare-and-swap the exact previous status and timestamp. If two retries
      // arrive together, only one can claim the message for processing.
      const { data: claimedRun, error: claimError } = await admin.from("ai_responder_runs")
        .update({ status: "processing", started_at: new Date().toISOString(), completed_at: null, error_code: null, error_message: null, updated_at: new Date().toISOString() })
        .eq("message_id", messageId)
        .eq("status", existingRun.status)
        .eq("updated_at", existingRun.updated_at)
        .select("message_id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimedRun) return json({ ok: true, processing: true, duplicate: true }, 200, headers);
    } else {
      const { error: insertRunError } = await admin.from("ai_responder_runs")
        .insert({ message_id: messageId, conversation_id: conversationId, status: "processing", started_at: new Date().toISOString(), attempt_count: 0 });
      if (insertRunError) {
        const { data: claimedRun, error: readClaimError } = await admin.from("ai_responder_runs")
          .select("status").eq("message_id", messageId).maybeSingle();
        if (readClaimError) throw readClaimError;
        if (claimedRun?.status === "completed" || claimedRun?.status === "processing") {
          return json({ ok: true, duplicate: true, processing: claimedRun.status === "processing" }, 200, headers);
        }
        throw insertRunError;
      }
    }

    const paymentChoice = customerMessage.body.match(/\b(?:pay|payment|proceed)\s+using\s+(Apple Pay|Chime|Zelle|PayPal|Gift Card)\b/i);
    const wantsPaymentStage = /\b(?:proceed to payment|continue to payment|choose (?:a )?payment method|show payment options)\b/i.test(customerMessage.body);
    const savedPaymentLockCandidate = conversation.delivery_details && typeof conversation.delivery_details === "object" ? (conversation.delivery_details as any).payment_lock : null;
    const incomingInvestmentTopic = isInvestmentTopic(customerMessage.body);
    let savedPaymentLock: any = null;
    if (!incomingInvestmentTopic && savedPaymentLockCandidate?.kind === "vehicle" && savedPaymentLockCandidate?.order_id &&
        ["pending", "awaiting_proof", "proof_submitted"].includes(String(savedPaymentLockCandidate.status || ""))) {
      const { data: lockedOrder, error: lockedOrderError } = await admin.from("business_orders")
        .select("id,order_reference,agreed_amount,item_description,status")
        .eq("id", savedPaymentLockCandidate.order_id)
        .eq("conversation_id", conversationId)
        .eq("customer_id", user.id)
        .eq("status", "awaiting_payment")
        .maybeSingle();
      if (lockedOrderError) throw lockedOrderError;
      if (lockedOrder) savedPaymentLock = {
        ...savedPaymentLockCandidate,
        order_id: lockedOrder.id,
        order_reference: lockedOrder.order_reference,
        amount: formatUsd(Number(lockedOrder.agreed_amount)) + " USD",
        vehicle: lockedOrder.item_description
      };
    }
    if (!incomingInvestmentTopic && savedPaymentLock && ["pending", "awaiting_proof", "proof_submitted"].includes(String(savedPaymentLock.status || ""))) {
      const { data: managementProfile } = await admin.from("customer_profiles").select("id").eq("is_admin", true).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (!managementProfile?.id) throw new Error("No authorised management sender is configured.");
      const reminder = savedPaymentLock?.method === "Gift Card" && savedPaymentLock?.status !== "proof_submitted"
        ? "Your gift-card payment option is selected. Please upload clear images of the accepted gift-card proof using the chat attachment button. Do not send gift-card PINs or redemption codes in ordinary chat. Management must review the image before payment can be verified."
        : savedPaymentLock?.status === "proof_submitted"
          ? "Your gift-card proof has been received and is under management review. Your payment remains unverified until management completes its checks."
          : "Your payment is still pending. Your selected payment method and amount remain unchanged while Tesla Markets Management verifies the payment. This conversation cannot start a second checkout or change the pending amount. Please wait for management to confirm the payment status.";
      const { data: responseMessage, error: responseError } = await admin.from("support_messages").insert({
        conversation_id: conversationId, sender_id: managementProfile.id, sender_role: "management",
        body: reminder, automated_type: "ai_response", message_type: "payment_pending",
        structured_data: { status: "Payment pending", method: savedPaymentLock.method, amount: savedPaymentLock.amount, vehicle: savedPaymentLock.vehicle, source_message_id: messageId }
      }).select("id").single();
      if (responseError) throw responseError;
      await admin.from("ai_responder_runs").update({ status: "completed", response_message_id: responseMessage.id, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("message_id", messageId);
      return json({ ok: true, payment_locked: true, response_message_id: responseMessage.id }, 200, headers);
    }

    const { data: settingsRow, error: settingsError } = await admin
      .from("site_settings").select("value").eq("key", "ai_responder_settings").maybeSingle();
    if (settingsError) throw settingsError;
    const settings = settingsRow?.value || {};
    if (settings.llm_enabled !== true) return json({ ok: true, enabled: false }, 200, headers);

    const { data: managementProfile, error: managementError } = await admin
      .from("customer_profiles").select("id").eq("is_admin", true).order("created_at", { ascending: true }).limit(1).maybeSingle();
    if (managementError) throw managementError;
    if (!managementProfile?.id) throw new Error("No authorised management sender is configured.");

    const { data: historyRows, error: historyError } = await admin
      .from("support_messages")
      .select("id,sender_role,body,created_at,automated_type")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(14);
    if (historyError) throw historyError;
    const history = (historyRows || []).reverse();
    const { data: memoryRow, error: memoryError } = await admin
      .from("ai_conversation_memory")
      .select("memory")
      .eq("conversation_id", conversationId)
      .maybeSingle();
    if (memoryError) throw memoryError;
    const aiMemory = memoryRow?.memory && typeof memoryRow.memory === "object" ? memoryRow.memory : {};
    (conversation as any).ai_memory = aiMemory;
    // Additive cross-conversation recall: only conversations owned by this authenticated customer.
    const { data: customerMemoryRow, error: customerMemoryError } = await admin
      .from("ai_customer_memory")
      .select("memory,memory_enabled,follow_up_enabled")
      .eq("customer_id", user.id)
      .maybeSingle();
    if (customerMemoryError) throw customerMemoryError;
    const customerMemory = customerMemoryRow?.memory_enabled !== false && customerMemoryRow?.memory && typeof customerMemoryRow.memory === "object"
      ? customerMemoryRow.memory : {};
    const { data: priorConversations, error: priorConversationsError } = await admin
      .from("support_conversations")
      .select("id,subject,enquiry_type,vehicle_model,preferred_language,status,last_message_at")
      .eq("customer_id", user.id)
      .neq("id", conversationId)
      .order("last_message_at", { ascending: false })
      .limit(6);
    if (priorConversationsError) throw priorConversationsError;
    const priorIds = (priorConversations || []).map((row:any) => row.id);
    let priorMessages:any[] = [];
    if (priorIds.length) {
      const { data: priorMessageRows, error: priorMessageError } = await admin
        .from("support_messages")
        .select("conversation_id,sender_role,body,created_at")
        .in("conversation_id", priorIds)
        .order("created_at", { ascending: false })
        .limit(36);
      if (priorMessageError) throw priorMessageError;
      priorMessages = (priorMessageRows || []).reverse().map((row:any) => ({
        conversation_id: row.conversation_id,
        role: row.sender_role === "customer" ? "customer" : "assistant",
        message: cleanString(row.body, 900),
        at: row.created_at
      })).filter((row:any) => row.message);
    }


    // Do not suppress this customer message merely because a management reply
    // exists later in the conversation timeline. Messages can arrive rapidly,
    // so a reply to an earlier message may be timestamped after this one.
    // Idempotency is enforced per message_id by ai_responder_runs and
    // duplicate reply protection is enforced per conversation by the DB trigger.

    const {data:catalogueRows,error:catalogueError}=await admin.from("vehicle_catalog")
      .select("id,name,model,slug,category,description,price_usd,availability,is_published,verification_status,images,specifications,model_year,market,source_url,source_type")
      .eq("is_published",true)
      .in("verification_status",["verified","verified_official","verified_independent","management_approved"])
      .in("availability",["available","limited"])
      .order("name",{ascending:true});
    if(catalogueError)throw catalogueError;
    for(const k of Object.keys(SHOP_VEHICLE_PROMOS))delete SHOP_VEHICLE_PROMOS[k];
    for(const row of catalogueRows||[]){const specs=row.specifications&&typeof row.specifications==="object"?row.specifications:{},variants=Array.isArray(specs.variants)?specs.variants:[];SHOP_VEHICLE_PROMOS[String(row.slug||"").toLowerCase()]={variants:variants.filter((v:any)=>{const end=Date.parse(String(v.promo_ends_at||v.promo_expires_at||""));return v.promo_active!==false&&(!Number.isFinite(end)||end>Date.now());}).map((v:any)=>({...v,discountPercent:Number(v.discount_percent??v.discountPercent??0),price:v.original_price||v.price}))};}
    const catalogue=catalogueRows||[];

    const { data: approvedKnowledgeRows, error: approvedKnowledgeError } = await admin
      .from("ai_knowledge_documents")
      .select("title,category,content,source_url,verification_status")
      .eq("approved", true)
      .order("updated_at", { ascending: false })
      .limit(30);
    if (approvedKnowledgeError) throw approvedKnowledgeError;
    const verifiedKnowledge=(approvedKnowledgeRows||[]).filter((row:any)=>["management_approved","verified_official","verified_independent"].includes(String(row.verification_status||"")));
    // This legacy FAQ still describes the retired investment amount and payment
    // collection workflow. Never pass it to the model; only current official
    // investor information and the management-approved financial-claims policy
    // may be used as investment context.
    const safeKnowledgeForModel = verifiedKnowledge.filter((row:any) =>
      !(String(row.category || "") === "investment_information" &&
        /Tesla Markets Investment Information & Customer FAQ/i.test(String(row.title || "")))
    );
    const investmentKnowledge = verifiedKnowledge
      .filter((row:any) => String(row.category||"") === "investment_information")
      .map((row:any) => String(row.content || ""))
      .join("\n\n")
      .slice(0, 18000);

    const lastAutomatedReply = [...history].reverse().find((row: any) => row.sender_role === "management" && row.automated_type === "ai_response");
    const discount = detectDiscountRequest(customerMessage.body);
    const priorCustomerVehicle = [...history].reverse().find((row:any) =>
      row.sender_role === "customer" && canonicalVehicle(cleanString(row.body, 500))
    );
    const currentText = normalized(customerMessage.body);
    const isSmallTalk = isSmallTalkMessage(customerMessage.body) || isGreetingMessage(customerMessage.body);
    const isVehicleFollowUp = isVehicleFollowUpMessage(customerMessage.body);
    const persistedDetails = conversation.delivery_details && typeof conversation.delivery_details === "object" ? conversation.delivery_details : {};
    const contextualVehicle = canonicalVehicle(customerMessage.body) ||
      (!isSmallTalk && (isVehicleFollowUp || /\b(cart|basket|add|put|include|buy|purchase|order|payment)\b/i.test(customerMessage.body))
        ? canonicalVehicle(cleanString(persistedDetails.selected_vehicle_model || aiMemory.selected_vehicle || conversation.vehicle_model || priorCustomerVehicle?.body || "", 140))
        : "");
    const vehicle = matchVehicle(customerMessage.body, contextualVehicle, catalogue || []);
    let reply = "";
    let intent = "general";
    let requiresManagement = false;
    let extractedDelivery: Record<string, string> = {};

    const {data:activeProducts,error:productsError}=await admin.from("store_products")
      .select("product_id,name,original_price,discount_percent,is_active").eq("is_active",true);
    if(productsError)throw productsError;
    const { data: paymentSettingsRow, error: paymentSettingsError } = await admin
      .from("site_settings").select("value").eq("key", "payment_account_details").maybeSingle();
    if (paymentSettingsError) throw paymentSettingsError;
    const paymentAccountSettings = paymentSettingsRow?.value && typeof paymentSettingsRow.value === "object" ? paymentSettingsRow.value : {};
    const configuredPaymentMethods = [
      { key: "PayPal", label: "PayPal" },
      { key: "Zelle", label: "Zelle" },
      { key: "Apple Pay", label: "Apple Pay" },
      { key: "Chime", label: "Chime" }
    ].filter((method:any) => {
      const details = paymentAccountSettings[method.key];
      return !!details && typeof details === "object" && details.enabled !== false &&
        [details.email, details.phone, details.username].some((value:any) => typeof value === "string" && value.trim().length > 0);
    }).map((method:any) => method.label);
    if (paymentAccountSettings.giftCardEnabled === true) configuredPaymentMethods.push("Gift Card");

    const customerTextNormalized=normalized(customerMessage.body);
    const matchedStoreProduct=(activeProducts||[]).filter((p:any)=>cleanString(p.name,180).length>=4)
      .sort((a:any,b:any)=>cleanString(b.name,180).length-cleanString(a.name,180).length)
      .find((p:any)=>customerTextNormalized.includes(normalized(cleanString(p.name,180))))||null;
    const local = independentReply(customerMessage.body, history, catalogue || [], vehicle, discount, conversation, investmentKnowledge);
    // A clear investment term in the latest customer message takes precedence over
    // any vehicle context, catalogue match, cart state or sales intent. Keep the
    // investment response informational; this platform must never solicit or accept funds.
    if (incomingInvestmentTopic) {
const investmentIntentBody = customerMessage.body
        .replace(/^\s*Payment preference\s*:\s*.*$/gim, '')
        .replace(/^\s*Next step\s*:\s*.*$/gim, '');
      const asksToPayForInvestment = /\b(pay|payment|transfer|deposit|send money|wallet|bitcoin|\bbtc\b|ethereum|\beth\b|usdt|receipt|proof of payment)\b/i.test(normalized(investmentIntentBody));
      local.intent = asksToPayForInvestment ? "investment_payment_restricted" : "investment_information";
      local.requiresManagement = asksToPayForInvestment;
      local.reply = asksToPayForInvestment
        ? "I can help with general information about TSLA, but Tesla Markets cannot accept investment deposits, BTC transfers or payment receipts. Please do not send funds or share payment evidence in this chat. If you decide to purchase shares, use a regulated brokerage authorised to serve your country."
        : "Tesla, Inc. trades on Nasdaq under the ticker TSLA. I can explain the company, its shares, market terminology and where to find official investor information. Tesla Markets provides information only; share purchases must be made through a regulated brokerage authorised to serve your country. What would you like to understand first?";
    }
    reply = local.reply;
    if(matchedStoreProduct&&/\b(price|prices|pricing|cost|how much|discount|christmas|sale|offer|buy|purchase|product|item)\b/i.test(customerMessage.body)){
      const original=Number(matchedStoreProduct.original_price),percent=Number(matchedStoreProduct.discount_percent);
      if(Number.isFinite(original)&&original>0&&Number.isInteger(percent)&&percent>=25&&percent<=70){
        const sale=discountedUsd(original,percent);intent="store_product_price";local.intent=intent;local.requiresManagement=false;
        reply=`The Christmas offer is active for ${matchedStoreProduct.name}. Original price: ${formatUsd(original)}. Christmas discount: ${percent}% (you save ${formatUsd(original-sale)}). Your promotional price: ${formatUsd(sale)}. Stock, options and delivery are confirmed during checkout.`;
      }
    }
    // Investment education stays informational. Do not request a proposed
    // investment amount or estimate a share purchase through Tesla Markets.
    intent = local.intent;
    requiresManagement = local.requiresManagement;
    // A direct vehicle-model reply to the assistant's own follow-up is a vehicle request,
    // even when it contains only "Model Y". Route it through the existing rich vehicle card.
    if (vehicle && !incomingInvestmentTopic && String(conversation.enquiry_type || "") !== "investment") {
      if (intent === "general" || intent === "small_talk" || intent === "unknown") intent = "vehicle_information";
    }
    const investmentConversation = String(conversation.enquiry_type || "") === "investment";
    const investmentFlowMessage = investmentConversation || incomingInvestmentTopic || intent.startsWith("investment");
    // Investment conversations must not inherit vehicle checkout details or
    // capture contact/delivery fields, even if a customer volunteers them.
    extractedDelivery = investmentFlowMessage ? {} : local.delivery;

    // Recover customer details expressed naturally across multiple messages.
    const priorDetails = conversation.delivery_details && typeof conversation.delivery_details === "object" ? conversation.delivery_details : {};
    const mergedDetails: Record<string, any> = { ...priorDetails, ...extractedDelivery };
    const candidateEmail = cleanString(mergedDetails.email || conversation.visitor_email || user.email, 200);
    const candidatePhone = cleanString(mergedDetails.phone || conversation.contact_phone, 60);
    if (candidateEmail && /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(candidateEmail)) mergedDetails.email = candidateEmail;
    else delete mergedDetails.email;
    if (candidatePhone && isValidPhoneNumber(candidatePhone)) mergedDetails.phone = candidatePhone;
    else delete mergedDetails.phone;
    if (mergedDetails.full_name && !isLikelyCustomerName(String(mergedDetails.full_name))) delete mergedDetails.full_name;
    if (mergedDetails.country && !isKnownCountry(String(mergedDetails.country))) delete mergedDetails.country;
    if (mergedDetails.city && !looksLikeCity(String(mergedDetails.city))) delete mergedDetails.city;
    if (mergedDetails.address && !looksLikeAddress(String(mergedDetails.address))) delete mergedDetails.address;
    const selectedVehicle = investmentFlowMessage ? null : (vehicle || matchVehicle("", canonicalVehicle(cleanString(priorDetails.selected_vehicle_model || aiMemory.selected_vehicle || conversation.vehicle_model || "",140)), catalogue || []));
    const previousSelectedVehicle = canonicalVehicle(cleanString(aiMemory.selected_vehicle || conversation.vehicle_model,100));
    const currentSelectedVehicle = canonicalVehicle(cleanString(selectedVehicle?.name || "",100));
    const requestedVehicleChanged = !!currentSelectedVehicle && !!previousSelectedVehicle && currentSelectedVehicle !== previousSelectedVehicle;
    if (requestedVehicleChanged) delete mergedDetails.selected_variant;
    const selectedSpecs = selectedVehicle?.specifications && typeof selectedVehicle.specifications === "object" ? selectedVehicle.specifications : {};
    const variants = Array.isArray(selectedSpecs.variants) ? selectedSpecs.variants : [];
    const bareVehicleConfirmation=isBareVehicleConfirmation(customerMessage.body);
    if(bareVehicleConfirmation) delete mergedDetails.full_name;
    // Match the most specific (longest) catalogue trim first. Otherwise
    // "Model Y" incorrectly captures "Model Y Performance" and "Model Y Premium".
    // Match the most specific (longest) catalogue trim first. Otherwise
    // "Model Y" incorrectly captures "Model Y Performance" and "Model Y Premium".
    const variantMatch = variants.slice().sort((a:any,b:any)=>
      normalized(cleanString(b?.name,100)).length-normalized(cleanString(a?.name,100)).length
    ).find((variant:any)=>{
      const variantName=cleanString(variant?.name,100);
      if(!variantName || !normalized(customerMessage.body).includes(normalized(variantName))) return false;
      const genericVehicleName=normalized(variantName)===normalized(cleanString(selectedVehicle?.name||"",100));
      if(bareVehicleConfirmation && genericVehicleName) return false;
      return true;
    }) || null;
    if (variantMatch) mergedDetails.selected_variant = cleanString(variantMatch.name,100);
    const storedVariant = cleanString(mergedDetails.selected_variant,100);
    if (storedVariant && (!variants.length || !variants.some((variant:any) => normalized(cleanString(variant?.name,100)) === normalized(storedVariant)))) {
      delete mergedDetails.selected_variant;
    }
    if (selectedVehicle && !mergedDetails.selected_variant && variants.length === 1) mergedDetails.selected_variant = cleanString(variants[0].name,100);
const paymentIntentBody = customerMessage.body
      .replace(/^\s*Payment preference\s*:\s*.*$/gim, '')
      .replace(/^\s*Next step\s*:\s*.*$/gim, '');
    const hasPaymentIntent = /\b(payment|payment method|payment options|payment details|how do i pay|where do i pay|pay now|send (?:the )?payment|transfer|bank details|paiement|pago|zahlung)\b/i.test(normalized(paymentIntentBody));
    const hasName = !!cleanString(mergedDetails.full_name,100);
    const hasEmail = !!cleanString(mergedDetails.email,200);
    const hasPhone = !!cleanString(mergedDetails.phone,60);
    const hasCountry = !!cleanString(mergedDetails.country,80);
    const hasCity = !!cleanString(mergedDetails.city,80);
    const hasAddress = !!cleanString(mergedDetails.address,240);
    const hasVariant = !!cleanString(mergedDetails.selected_variant,100);
    const deliveryComplete = hasName && hasEmail && hasPhone && hasCountry && hasCity && hasAddress;
    const missing: string[] = [];
    if (!hasName) missing.push("full name");
    if (!hasEmail) missing.push("email address");
    if (!hasPhone) missing.push("phone number");
    if (!hasCountry) missing.push("delivery country");
    if (!hasCity) missing.push("delivery city");
    if (!hasAddress) missing.push("full delivery address");
    if (!hasVariant && variants.length > 1) missing.push("preferred vehicle version");
    const nextPendingSlot = !hasName ? "full_name" : !hasEmail ? "email" : !hasPhone ? "phone" : !hasCountry ? "country" : !hasCity ? "city" : !hasAddress ? "address" : !hasVariant && variants.length > 1 ? "selected_variant" : "";
    const explicitVehiclePurchase = /\b(i want to buy|i would like to buy|i'd like to buy|i want to purchase|i'd like to purchase|buy now|place an order|reserve|book this)\b/i.test(customerMessage.body) || ["purchase_ready","vehicle_purchase"].includes(intent);
    // A clear purchase request must override a generic classifier result.
    // This prevents a completed checkout-details message from falling into the
    // unrelated "customer enquiry details" acknowledgement branch.
    if (explicitVehiclePurchase && selectedVehicle) {
      intent = "customer_details_progress";
      requiresManagement = false;
      reply = deliveryComplete
        ? "Thank you. I have your details and the selected " + (cleanString(mergedDetails.selected_variant,100) || selectedVehicle.name) + " configuration. I am preparing the matching pro forma order summary."
        : "Thank you. I have your " + selectedVehicle.name + " purchase request" + (hasVariant ? " for " + cleanString(mergedDetails.selected_variant,100) : "") + ". Please provide only the remaining details: " + missing.join(", ") + ". I will keep your selected configuration with this order.";
    }
    const priorPurchaseStage = investmentFlowMessage || (requestedVehicleChanged && !explicitVehiclePurchase) ? "" : cleanString(aiMemory.conversation_stage,80);
    const purchaseFlowActive = !investmentFlowMessage && (explicitVehiclePurchase || ["purchase_collecting_details","vehicle_order_submitted"].includes(priorPurchaseStage));
    if (intent === "vehicle_variant_selected" && priorPurchaseStage === "purchase_collecting_details") {
      intent = "customer_details_progress";
      reply = deliveryComplete
        ? "Thank you. Your vehicle version is selected and your saved delivery details are complete. I am preparing your pro forma order summary for management review."
        : "Thank you. I have selected that vehicle version. To complete your enquiry, please provide: " + missing.join(", ") + ". You can send the remaining details together in one message.";
    }
    const priorCart = Array.isArray(priorDetails.cart_items) ? priorDetails.cart_items : [];
    const cartRemovalMatch = customerMessage.body.match(/^REMOVE_CART_ITEM\|([^|]+)\|([\s\S]*)$/);
    const cartRemovalRequested = !!cartRemovalMatch;
    const cartRemovalIndex = cartRemovalMatch ? priorCart.findIndex((item:any)=>
      cleanString(item?.slug,100)===cleanString(cartRemovalMatch[1],100) &&
      normalized(cleanString(item?.variant||"",100))===normalized(cleanString(cartRemovalMatch[2]||"",100))
    ) : -1;
    const cartRemovalFound = cartRemovalRequested && cartRemovalIndex >= 0;
    const cartIntent = cartRemovalRequested || /\b(?:add|put|include)\b[\s\S]{0,100}\b(?:to\s+(?:my\s+)?(?:cart|basket)|cart|basket)\b/i.test(customerMessage.body) || /\b(?:view|show|open)\b[\s\S]{0,40}\b(?:cart|basket)\b/i.test(customerMessage.body);
    const cartSummary = cartRemovalRequested
      ? priorCart.filter((_item:any,index:number)=>index!==cartRemovalIndex)
      : cartIntent && selectedVehicle ? (() => {
      const explicitQuantityMatch = customerMessage.body.match(/\b(?:add|put|include)\s+(?:(\d{1,2})|(one|two|three|four|five|six|seven|eight|nine|ten))\s+(?:(?:of\s+)?(?:a\s+)?)?(?:cybertruck|model\s*[3ysx]|roadster|tesla\s+semi|vehicles?|cars?|units?)\b/i);
      const quantityWords:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
      const requestedQuantity = explicitQuantityMatch ? (explicitQuantityMatch[1] ? Number(explicitQuantityMatch[1]) : quantityWords[String(explicitQuantityMatch[2]).toLowerCase()] || 1) : 1;
      const quantity = Math.max(1, Math.min(20, requestedQuantity));
      const addAnother = /\b(?:another|one more|additional)\b/i.test(customerMessage.body);
      const current = priorCart.map((item:any)=>({...item}));
      const chosenName=cleanString(mergedDetails.selected_variant,100);
      const chosen=variants.find((v:any)=>normalized(cleanString(v?.name,100))===normalized(chosenName))||null;
      if (variants.length > 1 && !chosen) return null;
      const base=parseUsd(chosen?.original_price||chosen?.price)||Number(selectedVehicle.price_usd||0);
      const promoEnd=Date.parse(String(chosen?.promo_ends_at||chosen?.promo_expires_at||""));
      const promoActive=chosen?.promo_active===true&&(!Number.isFinite(promoEnd)||promoEnd>Date.now());
      const pct=promoActive?Number(chosen?.discount_percent??chosen?.discountPercent??0):0;
      const sale=base>0&&pct>=25&&pct<=70?discountedUsd(base,pct):base;
      // Upgrade a previously mis-saved generic cart line to the exact trim instead of duplicating it.
      const existing = current.find((item:any)=>item.slug===selectedVehicle.slug&&normalized(cleanString(item.variant,100))===normalized(chosenName))
        || current.find((item:any)=>item.slug===selectedVehicle.slug
          && normalized(cleanString(item.variant,100))===normalized(cleanString(item.model,100))
          && normalized(chosenName).startsWith(normalized(cleanString(item.variant,100))+" "));
      if (existing) {
        const wasGenericModelLine = normalized(cleanString(existing.variant,100))===normalized(cleanString(existing.model,100));
        if (explicitQuantityMatch || addAnother) existing.quantity = Math.min(20, Number(existing.quantity||0)+quantity);
        else if (wasGenericModelLine && chosenName) existing.quantity = 1;
        existing.model = selectedVehicle.name;
        existing.variant = chosen?.name||chosenName||null;
        existing.unit_price_usd = sale;
        existing.original_unit_price_usd = base;
        existing.discount_percent = pct||null;
      } else {
        current.push({slug:selectedVehicle.slug,model:selectedVehicle.name,variant:chosen?.name||chosenName||null,quantity,unit_price_usd:sale,original_unit_price_usd:base,discount_percent:pct||null,image_url:Array.isArray(selectedVehicle.images)&&typeof selectedVehicle.images[0]==="string"?selectedVehicle.images[0]:null,availability:selectedVehicle.availability||"to_be_confirmed"});
      }
      return current;
    })() : null;
    if (cartSummary) {
      mergedDetails.cart_items = cartSummary;
      const cartUpdate:Record<string,any>={delivery_details:mergedDetails,updated_at:new Date().toISOString()};
      if(selectedVehicle)cartUpdate.vehicle_model=selectedVehicle.name;
      const {error:cartSaveError}=await admin.from("support_conversations").update(cartUpdate).eq("id",conversationId);
      if(cartSaveError)throw cartSaveError;
    }
    const investmentFlow = investmentConversation || intent.startsWith("investment") || incomingInvestmentTopic;
    if (investmentFlow) {
      // A durable customer-facing investment journey card takes precedence over
      // the generic language responder. Never replace an active stage with prose.
      const { data: activeInvestmentStage, error: activeInvestmentStageError } = await admin
        .from("support_messages")
        .select("structured_data")
        .eq("conversation_id", conversationId)
        .eq("message_type", "investment_summary")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeInvestmentStageError) throw activeInvestmentStageError;
      if (activeInvestmentStage?.structured_data?.journey_step) {
        await admin.from("ai_responder_runs")
          .update({ status: "completed", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("message_id", messageId);
        return json({ ok: true, silent: true, investment_journey_active: true, stage: activeInvestmentStage.structured_data.journey_step }, 200, headers);
      }
      if (incomingInvestmentTopic) {
        const { error: classifyError } = await admin.from("support_conversations")
          .update({ enquiry_type: "investment", vehicle_model: null, updated_at: new Date().toISOString() })
          .eq("id", conversationId);
        if (classifyError) throw classifyError;
      }
    }
    if (paymentChoice) {
      const selectedMethod = paymentChoice[1];
      if (investmentFlow || intent === "investment" || intent.startsWith("investment")) {
        intent = "investment_payment_restricted";
        requiresManagement = false;
        reply = "Tesla Markets cannot accept investment funds, provide investment wallet addresses or execute TSLA share trades. Do not transfer money or upload payment evidence here. For a share purchase, use a regulated brokerage authorised in your country.";
      } else if (!configuredPaymentMethods.includes(selectedMethod)) {
        intent = "payment_method_unavailable";
        requiresManagement = false;
        reply = "That payment method is not currently enabled by Tesla Markets Management. I will refer your request to management so they can confirm the available options for your order.";
      } else {
        const { data: activeOrders, error: activeOrderError } = await admin.from("business_orders")
          .select("id,order_reference,agreed_amount,item_description,status")
          .eq("conversation_id", conversationId)
          .eq("customer_id", user.id)
          .eq("status", "awaiting_payment")
          .order("created_at", { ascending: false })
          .limit(2);
        if (activeOrderError) throw activeOrderError;
        if ((activeOrders || []).length !== 1) {
          intent = (activeOrders || []).length === 0 ? "payment_requires_approved_order" : "payment_order_ambiguous";
          requiresManagement = false;
          reply = (activeOrders || []).length === 0
            ? "Payment options are available only after Tesla Markets Management approves a final quotation for a specific order. Your request has been referred to management; please do not send money yet."
            : "More than one vehicle order is awaiting payment. I have referred this to management so they can confirm the exact order before recording a payment preference. Please do not send money yet.";
        } else {
          const activeOrder = activeOrders[0];
          if (!Number.isFinite(Number(activeOrder.agreed_amount)) || Number(activeOrder.agreed_amount) <= 0) {
            intent = "payment_requires_approved_order";
            requiresManagement = false;
            reply = "The approved order does not have a valid payment amount. Management must review it before you send money.";
          } else {
          const currentDetails = conversation.delivery_details && typeof conversation.delivery_details === "object" ? conversation.delivery_details : {};
          const previousLock = currentDetails.payment_lock && typeof currentDetails.payment_lock === "object" ? currentDetails.payment_lock : {};
          const paymentLockNext = {
            status: selectedMethod === "Gift Card" ? "awaiting_proof" : "pending",
            method: selectedMethod,
            amount: formatUsd(Number(activeOrder.agreed_amount)) + " USD",
            vehicle: cleanString(activeOrder.item_description, 180),
            kind: "vehicle",
            order_id: activeOrder.id,
            order_reference: activeOrder.order_reference,
            created_at: previousLock.created_at || new Date().toISOString()
          };
          const { error: lockError } = await admin.from("support_conversations")
            .update({ delivery_details: { ...currentDetails, payment_lock: paymentLockNext }, updated_at: new Date().toISOString() })
            .eq("id", conversationId)
            .eq("customer_id", user.id);
          if (lockError) throw lockError;
          const { error: notificationError } = await admin.from("admin_notifications").insert({
            type: "payment_method_selected",
            title: "Customer selected a payment method",
            body: [conversation.visitor_email || "Website visitor", activeOrder.order_reference, paymentLockNext.vehicle, paymentLockNext.amount, selectedMethod].filter(Boolean).join(" · ").slice(0, 240),
            entity_type: "conversation",
            entity_id: conversationId,
            is_read: false
          });
          if (notificationError) throw notificationError;
          intent = "payment_method_selected";
          requiresManagement = false;
          reply = "Thank you. Your " + selectedMethod + " preference has been recorded for order " + activeOrder.order_reference + ". Tesla Markets Management will provide the verified instructions. Do not send payment until you receive them.";
          }
        }
      }
    }
    // An investment intent always wins over any previous vehicle cart state.
    // Never render a vehicle cart, vehicle checkout prompt or vehicle payment flow
    // while the current customer message is an investment enquiry.
    if (cartSummary && !investmentFlow) {
      intent = "cart_updated";
      requiresManagement = false;
      if(cartRemovalRequested){
        reply = cartRemovalFound ? (cartSummary.length ? "The selected vehicle has been removed from your cart. Your remaining cart total has been recalculated." : "The vehicle has been removed. Your cart is now empty.") : "I could not find that exact vehicle version in your cart. Your cart has not been changed.";
      }else{
        reply = "Your vehicle cart has been updated. You can remove any item or add another vehicle. Your saved customer details are retained.";
      }
    } else if (!investmentFlow && cartIntent && selectedVehicle && variants.length > 1 && !cleanString(mergedDetails.selected_variant,100)) {
      intent = "vehicle_variant_required";
      requiresManagement = false;
      reply = "I have identified the " + cleanString(selectedVehicle.name,100) + ". Please select the exact vehicle version below before I add it to your cart. I will use that version's current catalogue price and discount.";
    } else if (investmentFlow) {
      requiresManagement = Boolean(hasPaymentIntent || paymentChoice);
      if (hasPaymentIntent || paymentChoice) {
        intent = "investment_payment_restricted";
        reply = "I can help with general information about TSLA, but Tesla Markets cannot accept investment deposits, BTC transfers or payment receipts. Please do not send funds or share payment evidence in this chat. If you decide to purchase shares, use a regulated brokerage authorised to serve your country.";
      } else if (intent !== "investment_explanation") {
        intent = "investment_information";
        reply = "Tesla, Inc. trades on Nasdaq under the ticker TSLA. I can explain the company, its shares, market terminology and where to find official investor information. Tesla Markets provides information only; share purchases must be made through a regulated brokerage authorised to serve your country. What would you like to understand first?";
      }
    } else if (hasPaymentIntent) {
      intent = "payment_method_confirmation"; requiresManagement = false;
      reply = "Thank you. Your vehicle enquiry and the details shared so far have been noted. Please hold on while our management team confirms the approved payment methods and final delivery quotation for your selected vehicle. We will update you here. Your payment is not yet confirmed.";
    } else if (/^\s*(okay|ok|yes|yeah|sure|proceed|continue|go ahead|sounds good|alright|all right|yes please)\b/i.test(customerMessage.body) && selectedVehicle) {
      intent = "customer_details_progress";
      const needs = missing.length ? missing.join(", ") : "confirmation of your preferred vehicle version";
      reply = "Certainly. I have kept your " + selectedVehicle.name + " enquiry open. To move to the next step, please provide your " + needs + ". I will prepare the pro forma invoice once the required details are complete.";
    } else if (((Object.keys(extractedDelivery).length > 0) && ["general","delivery_details","unverified_or_unsupported","greeting","vehicle_variant_selected"].includes(intent)) || (variantMatch && !discount.mentionsDiscount)) {
      intent = "customer_details_progress"; requiresManagement = false;
      if (deliveryComplete && (hasVariant || variants.length <= 1)) {
        reply = "Thank you. I have received and recorded your contact and delivery details, together with your selected vehicle version. I am preparing your order summary and pro forma invoice now. Payment will remain pending until management confirms the payment method and verifies receipt.";
      } else {
        const labels:Record<string,string>={full_name:"name",email:"email address",phone:"phone number",country:"delivery country",city:"delivery city",address:"delivery address"};
        const received=[...new Set(Object.keys(extractedDelivery).map(key=>labels[key]||key))];
        const receivedText=received.length ? " I have noted: "+received.join(", ")+"." : "";
        const next=missing.length ? " To complete your order, I still need your "+missing.join(", ")+"." : "";
        reply="Thank you. Your information has been received and added to your vehicle enquiry."+receivedText+next+" Once those details are complete, I can prepare your pro forma invoice. Please do not send card details, passwords or one-time security codes in this chat.";
      }
    }

    if (Object.keys(extractedDelivery).length && reply.trim() && !["customer_details_progress","payment_method_confirmation"].includes(intent)) {
      const savedLabels:Record<string,string>={full_name:"your name",email:"your email address",phone:"your phone number",address:"your delivery address",country:"your delivery country",city:"your delivery city"};
      const saved=Object.keys(extractedDelivery).map(key=>savedLabels[key]||key);
      reply += "\n\nI have also noted " + saved.join(", ") + " on your enquiry.";
    }

    if (!reply.trim()) {
      // Recovery path: resolve a vehicle directly from the customer's latest
      // question and the live catalogue before allowing a silent handover.
      const latestText = normalized(customerMessage.body);
      const fallbackVehicle = vehicle || (catalogue || []).find((item:any) => {
        const aliases = [item.name, item.model, item.slug].filter(Boolean)
          .map((value:any) => normalized(String(value).replace(/-/g," ")));
        return aliases.some((alias:string) => alias && (latestText.includes(alias) || latestText.replace(/\s+/g,"").includes(alias.replace(/\s+/g,""))));
      }) || null;
      const asksVehiclePrice = /\b(price|prices|pricing|cost|how much|usd|dollar)\b/i.test(customerMessage.body);
      const asksVehicleInfo = /\b(information|details|features|specifications|specs|range|battery|performance|speed|availability|available)\b/i.test(customerMessage.body);
      if (fallbackVehicle && asksVehiclePrice) {
        const fallbackSpecs = fallbackVehicle.specifications && typeof fallbackVehicle.specifications === "object" ? fallbackVehicle.specifications : {};
        const fallbackVariants = Array.isArray(fallbackSpecs.variants) ? fallbackSpecs.variants : [];
        const variantLines = fallbackVariants.map((item:any) => cleanString(item?.name,100) + ": " + cleanString(item?.price,80)).filter((line:string) => !line.startsWith(": "));
        const startingPrice = Number(fallbackVehicle.price_usd);
        reply = "Published pricing for the " + cleanString(fallbackVehicle.name || fallbackVehicle.model,100) + ": " +
          (variantLines.length ? variantLines.join("; ") : Number.isFinite(startingPrice) && startingPrice > 0 ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(startingPrice) : "Please ask management for a confirmed quotation") +
          ". These are catalogue guide prices; final configuration, availability, taxes and delivery must be confirmed by management.";
        intent = "vehicle_price";
        requiresManagement = false;
      } else if (fallbackVehicle && asksVehicleInfo) {
        reply = "Thank you for your question about the " + cleanString(fallbackVehicle.name || fallbackVehicle.model,100) + ". " +
          cleanString(fallbackVehicle.description,700) +
          " I can also help with its published versions and prices, features, or delivery enquiry.";
        intent = "vehicle_information";
      } else {
        // Leave unsupported/general questions for the contextual language model.
        // It receives recent conversation history and approved catalogue/knowledge data.
        // Never substitute the same generic acknowledgement for unrelated questions.
        reply = "";
        intent = "general_question";
        requiresManagement = false;
      }
    }

    // The ai_responder_runs row above provides per-customer-message idempotency.
    // Do not suppress identical wording across different customer messages.


    if (incomingInvestmentTopic && conversation.enquiry_type !== "investment") {
      const { error: investmentIntentError } = await admin.from("support_conversations")
        .update({ enquiry_type: "investment", vehicle_model: null, updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      if (investmentIntentError) throw investmentIntentError;
    } else if (investmentFlowMessage && conversation.vehicle_model) {
      const { error: clearVehicleContextError } = await admin.from("support_conversations")
        .update({ vehicle_model: null, updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      if (clearVehicleContextError) throw clearVehicleContextError;
    } else if (!investmentFlowMessage && local.vehicleModel && local.vehicleModel !== conversation.vehicle_model) {
      const { error: vehicleContextError } = await admin.from("support_conversations")
        .update({ vehicle_model: local.vehicleModel, updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      if (vehicleContextError) throw vehicleContextError;
    }


    // Persist structured conversational memory so the next message is interpreted
    // against the question just asked, selected car, chosen trim and collected facts.
    const memoryNext = {
      ...aiMemory,
      selected_vehicle: investmentFlowMessage ? null : selectedVehicle?.name || local.vehicleModel || null,
      vehicle_interests: (() => { const existing = Array.isArray(aiMemory.vehicle_interests) ? aiMemory.vehicle_interests : []; const extra = cleanString(local.additionalVehicleModel, 80); if (!extra) return existing; return [...existing.filter((item:any) => cleanString(item?.model,80).toLowerCase() !== extra.toLowerCase()), { model: extra, status: "additional_interest", added_at: new Date().toISOString() }]; })(),
      selected_variant: investmentFlowMessage ? null : mergedDetails.selected_variant || null,
      last_intent: intent,
      pending_slot: investmentFlow ? "" : nextPendingSlot,
      last_customer_message: cleanString(customerMessage.body,500),
      last_customer_message_at: customerMessage.created_at,
      last_ai_response: cleanString(reply,1200),
      last_ai_response_at: new Date().toISOString(),
      known_fields: {
        full_name: !!cleanString(mergedDetails.full_name,100),
        email: !!cleanString(mergedDetails.email || conversation.visitor_email || user.email,200),
        phone: !!cleanString(mergedDetails.phone || conversation.contact_phone,60),
        country: !!cleanString(mergedDetails.country,80),
        city: !!cleanString(mergedDetails.city,80),
        address: !!cleanString(mergedDetails.address,240),
        selected_variant: !investmentFlowMessage && !!cleanString(mergedDetails.selected_variant,100)
      },
      conversation_stage: investmentFlow ? "investment_information_only" : requestedVehicleChanged && !explicitVehiclePurchase ? "vehicle_browsing" : intent === "proforma_invoice_created" ? "vehicle_order_submitted" : ["purchase_collecting_details","vehicle_order_submitted"].includes(priorPurchaseStage) || ["purchase_ready","vehicle_purchase"].includes(intent) || (intent === "customer_details_progress" && priorPurchaseStage === "purchase_collecting_details") ? (priorPurchaseStage === "vehicle_order_submitted" ? "vehicle_order_submitted" : "purchase_collecting_details") : hasPaymentIntent ? "awaiting_payment_method_confirmation" : deliveryComplete ? "details_complete" : hasName || hasEmail || hasPhone || hasAddress ? "collecting_delivery_details" : intent
    };
    const { error: memoryWriteError } = await admin.from("ai_conversation_memory").upsert({
      conversation_id: conversationId,
      customer_id: user.id,
      memory: memoryNext,
      last_customer_message_at: customerMessage.created_at,
      last_ai_response_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }, { onConflict: "conversation_id" });
    if (memoryWriteError) throw memoryWriteError;

    // Persist investment enquiries separately from vehicle enquiries and orders.
    // Only the customer's information question is recorded; no investment amount,
    // payment method, wallet address or receipt is collected by this workflow.
    if (investmentFlowMessage && intent !== "investment_information") {
      const { data: openInvestmentEnquiry, error: investmentReadError } = await admin
        .from("investment_enquiries")
        .select("id")
        .eq("conversation_id", conversationId)
        .eq("customer_id", user.id)
        .limit(1)
        .maybeSingle();
      if (investmentReadError) throw investmentReadError;
      const investmentRecord = {
        conversation_id: conversationId,
        customer_id: user.id,
        opportunity: "Tesla, Inc. / TSLA public-market information",
        category: "public_market_information",
        customer_question: cleanString(customerMessage.body, 1200),
        status: "new",
        updated_at: new Date().toISOString()
      };
      if (openInvestmentEnquiry?.id) {
        const { error: investmentUpdateError } = await admin
          .from("investment_enquiries")
          .update({ status: "under_review", updated_at: new Date().toISOString() })
          .eq("id", openInvestmentEnquiry.id);
        if (investmentUpdateError) throw investmentUpdateError;
      } else {
        const { error: investmentInsertError } = await admin
          .from("investment_enquiries")
          .insert(investmentRecord);
        if (investmentInsertError) throw investmentInsertError;
      }
    }

    if (Object.keys(extractedDelivery).length || variantMatch || requestedVehicleChanged) {
      const { error: deliveryError } = await admin.from("support_conversations").update({
        delivery_details: mergedDetails,
        vehicle_model: selectedVehicle?.model || selectedVehicle?.name || conversation.vehicle_model,
        contact_phone: mergedDetails.phone || conversation.contact_phone,
        updated_at: new Date().toISOString()
      }).eq("id", conversationId);
      if (deliveryError) throw deliveryError;
      await admin.from("customer_profiles").update({
        display_name: mergedDetails.full_name || undefined,
        phone: mergedDetails.phone || undefined,
        email: mergedDetails.email || undefined,
        updated_at: new Date().toISOString()
      }).eq("id", user.id);
    }

    let proformaInvoice: { reference: string; amount: number; original_amount:number; discount_percent:number; variant: string; payment_url?: string | null } | null = null;
    const purchaseStepSubmitted = Object.keys(extractedDelivery).length > 0 || !!variantMatch;
    const shouldCreateProforma = purchaseFlowActive && (["purchase_ready","vehicle_purchase"].includes(intent) || (intent === "customer_details_progress" && (purchaseStepSubmitted || explicitVehiclePurchase)));
    if (shouldCreateProforma && deliveryComplete && selectedVehicle && (hasVariant || variants.length <= 1)) {
      const selectedVariant = variants.find((variant: any) => cleanString(variant?.name,100) === cleanString(mergedDetails.selected_variant,100)) || variants[0];
      const variantPriceText = cleanString(selectedVariant?.price,80);
      const parsedVariantPrice = Number(variantPriceText.replace(/[^0-9.]/g,""));
      const baseAmount = variantPriceText ? (Number.isFinite(parsedVariantPrice) && parsedVariantPrice > 0 ? parsedVariantPrice : NaN) : Number(selectedVehicle.price_usd);
      const promoEnd=Date.parse(String(selectedVariant?.promo_ends_at||selectedVariant?.promo_expires_at||""));
      const promoActive=selectedVariant?.promo_active===true&&(!Number.isFinite(promoEnd)||promoEnd>Date.now());
      const orderDiscount=promoActive?Number(selectedVariant?.discount_percent??selectedVariant?.discountPercent??0):0;
      const finalAmount = Number.isFinite(baseAmount)&&baseAmount>0&&orderDiscount>=25&&orderDiscount<=70 ? discountedUsd(baseAmount,orderDiscount) : baseAmount;
      if (Number.isFinite(finalAmount) && finalAmount > 0) {
        const variantName = cleanString(selectedVariant?.name, 100) || "Standard configuration";
        const { data: orderResult, error: orderResultError } = await admin.rpc("create_or_update_vehicle_draft_order", {
          p_conversation_id: conversationId,
          p_customer_id: user.id,
          p_vehicle_model: cleanString(selectedVehicle.name, 100),
          p_selected_variant: variantName,
          p_amount: finalAmount,
          p_original_amount: baseAmount,
          p_discount_percent: orderDiscount || 0,
          p_delivery_details: mergedDetails
        });
        if (orderResultError) throw orderResultError;
        if (!orderResult?.id || !orderResult?.order_reference) {
          throw new Error("The vehicle draft order could not be verified after submission.");
        }
        proformaInvoice = {
          reference: String(orderResult.order_reference),
          amount: Number(orderResult.agreed_amount),
          original_amount:baseAmount,
          discount_percent:orderDiscount,
          variant: String(orderResult.item_description),
          payment_url: typeof orderResult.payment_url === "string" ? orderResult.payment_url : null
        };
        const { data: existingNotice, error: noticeReadError } = await admin.from("admin_notifications")
          .select("id")
          .eq("type", "proforma_invoice_created")
          .eq("entity_id", conversationId)
          .ilike("body", "%" + proformaInvoice.reference + "%")
          .maybeSingle();
        if (noticeReadError) console.error("Could not check the vehicle-order notification:", noticeReadError.message);
        if (!existingNotice) {
          const { error: noticeInsertError } = await admin.from("admin_notifications").insert({
            type: "proforma_invoice_created",
            title: orderResult.created_new ? "Vehicle pro forma invoice ready" : "Vehicle draft order updated",
            body: (orderResult.created_new
              ? "A new draft vehicle order is awaiting management review. Reference: "
              : "A draft vehicle order was updated and is awaiting management review. Reference: ") + proformaInvoice.reference + ". Confirm availability, final quotation, taxes and delivery before enabling payment.",
            entity_type: "conversation",
            entity_id: conversationId,
            is_read: false
          });
          if (noticeInsertError) console.error("Could not notify management about the vehicle draft order:", noticeInsertError.message);
        }
      } else {
        intent = "proforma_price_requires_confirmation";
        requiresManagement = false;
        reply = "Thank you. Your details have been received. Please hold while our management team confirms the exact price for this configuration and prepares your pro forma invoice. No payment is due until the final quotation and approved payment method are confirmed.";
      }
    }

    if (proformaInvoice && !hasPaymentIntent) {
      const amount = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2}).format(proformaInvoice.amount);
      reply = [
        "TESLA MARKETS — PRO FORMA INVOICE",
        "Reference: " + proformaInvoice.reference,
        "Customer: " + cleanString(mergedDetails.full_name,100),
        "Vehicle: " + proformaInvoice.variant,
        "Delivery: " + [mergedDetails.address,mergedDetails.city,mergedDetails.country].filter(Boolean).join(", "),
        "Contact: " + [mergedDetails.email || user.email,mergedDetails.phone].filter(Boolean).join(" · "),
        "Original selected price: " + formatUsd(proformaInvoice.original_amount) + " USD",
        ...(proformaInvoice.discount_percent>0?["Approved discount: "+proformaInvoice.discount_percent+"%","You save: "+formatUsd(proformaInvoice.original_amount-proformaInvoice.amount)+" USD"]:[]),
        "Exact selected configuration: " + proformaInvoice.variant,
        "Vehicle subtotal: " + amount + " USD",
        "Taxes, delivery and other charges: To be confirmed by management.",
        "PAYMENT STATUS: PENDING",
        "Payment method: Awaiting management confirmation.",
        "This is a pro forma invoice, not a payment receipt or confirmation of vehicle availability. Please wait for the official payment instructions from Tesla Markets Management."
      ].join("\n");
      intent = "proforma_invoice_created";
      requiresManagement = false;
    }

    let paymentMethodPrompt: {order_reference:string;amount:number;currency:string;item_description:string;methods:string[]} | null = null;
    if (wantsPaymentStage && !paymentChoice && !incomingInvestmentTopic && !proformaInvoice) {
      const {data:approvedOrders,error:approvedOrdersError}=await admin.from("business_orders")
        .select("id,order_reference,agreed_amount,currency,item_description")
        .eq("conversation_id",conversationId)
        .eq("customer_id",user.id)
        .eq("item_type","vehicle")
        .eq("status","awaiting_payment")
        .order("created_at",{ascending:false})
        .limit(2);
      if(approvedOrdersError)throw approvedOrdersError;
      if((approvedOrders||[]).length===1 && configuredPaymentMethods.length>0){
        const order=approvedOrders[0];
        paymentMethodPrompt={
          order_reference:String(order.order_reference),
          amount:Number(order.agreed_amount),
          currency:String(order.currency||"USD"),
          item_description:String(order.item_description||"Vehicle order"),
          methods:[...configuredPaymentMethods]
        };
        intent="vehicle_payment_method_selection";
        reply="Your vehicle order has been approved for payment. Choose one of the payment methods enabled by Tesla Markets Management below. The order reference and amount are linked to your approved order.";
        requiresManagement=false;
      }else{
        intent=(approvedOrders||[]).length>1?"payment_order_ambiguous":"payment_requires_approved_order";
        reply=(approvedOrders||[]).length>1
          ?"More than one vehicle order is awaiting payment. Please contact Tesla Markets Management so the correct order can be selected."
          :"Your vehicle order is still awaiting management approval, or no payment method has been configured. No payment is due yet. Tesla Markets Management must approve the final quotation and enable a payment method first.";
        requiresManagement=false;
      }
    }

    let messageType = "text";
    let structuredData: Record<string, any> | null = null;
    if (investmentFlow && !investmentConversation && intent === "investment_information") {
      messageType = "investment_summary";
      structuredData = {
        journey_step: "welcome",
        title: "Tesla investment enquiry",
        subtitle: "TSLA MARKET INFORMATION · NOT AN OFFER",
        status: "Management follow-up",
        fields_title: "Enquiry overview",
        fields: [
          { label: "Topic", value: "Tesla, Inc. and its publicly traded shares (NASDAQ: TSLA)." },
          { label: "Business relationship", value: "This is not Tesla, Inc.'s official investor-relations channel or a brokerage service." },
          { label: "Service scope", value: "General information only. Tesla Markets does not accept investment funds or execute share trades." }
        ],
        sections: [
          { title: "Accessing TSLA shares", rows: [
            { label: "Where to start", value: "Use a regulated brokerage authorised to serve your country." },
            { label: "Before investing", value: "Review brokerage fees, custody arrangements, company filings and the risks of share ownership." }
          ]},
          { title: "Market information", rows: [
            { label: "Market risk", value: "Share prices fluctuate. You may lose some or all of the money you invest." },
            { label: "Returns", value: "No return or profit is guaranteed." }
          ]}
        ],
        note: "This card is informational only. Tesla Markets does not accept investment deposits, execute share trades, issue cryptocurrency payment instructions or collect payment receipts. Do not send funds or payment evidence through this chat."
      };
    } else if (investmentFlow) {
      // Existing investment conversations keep normal informational replies;
      // they must not receive another copy of the welcome card on follow-up.
      messageType = "text";
      structuredData = null;
    } else if(matchedStoreProduct&&intent==="store_product_price"){
      const original=Number(matchedStoreProduct.original_price),percent=Number(matchedStoreProduct.discount_percent),sale=discountedUsd(original,percent);
      messageType="store_product_card";
      structuredData={title:cleanString(matchedStoreProduct.name,180),subtitle:"CHRISTMAS SHOP OFFER",amount_label:"PROMOTIONAL PRICE",amount:formatUsd(sale),
        sections:[{title:"Your Christmas price",rows:[{label:"Original price",value:formatUsd(original)},{label:"Christmas discount",value:percent+"% OFF"},{label:"You save",value:formatUsd(original-sale)},{label:"Promotional price",value:formatUsd(sale)}]}]};
    } else if (paymentMethodPrompt) {
      messageType = "payment_card";
      structuredData = {
        title:"Choose a payment method",
        subtitle:"APPROVED VEHICLE ORDER",
        status:"Ready for payment",
        amount_label:"APPROVED AMOUNT DUE",
        amount:formatUsd(paymentMethodPrompt.amount)+" "+paymentMethodPrompt.currency,
        fields_title:"Order information",
        fields:[
          {label:"Order reference",value:paymentMethodPrompt.order_reference},
          {label:"Vehicle and version",value:paymentMethodPrompt.item_description}
        ],
        payment_methods:paymentMethodPrompt.methods,
        note:"Select your preferred enabled method. Tesla Markets will display only the administrator-configured instructions for this order."
      };
    } else if (proformaInvoice) {
      messageType = "proforma_invoice";
      const invoiceAmount = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2}).format(proformaInvoice.amount) + " USD";
      structuredData = {
        title:"Vehicle order summary",
        payment_url:proformaInvoice.payment_url || null,
        subtitle:"PRO FORMA · AWAITING MANAGEMENT REVIEW",
        status:"Awaiting management approval",
        amount_label:"VEHICLE SUBTOTAL",
        amount:invoiceAmount,
        fields_title:"Order information",
        fields:[
          {label:"Order reference",value:proformaInvoice.reference},
          {label:"Vehicle and version",value:proformaInvoice.variant},
          {label:"Customer",value:cleanString(mergedDetails.full_name,100)},
          {label:"Email address",value:cleanString(mergedDetails.email || conversation.visitor_email || user.email,200)},
          {label:"Phone number",value:cleanString(mergedDetails.phone || conversation.contact_phone,60)}
        ],
        sections:[
          {title:"Delivery details",rows:[
            {label:"Address",value:cleanString(mergedDetails.address,240)},
            {label:"City",value:cleanString(mergedDetails.city,80)},
            {label:"Country",value:cleanString(mergedDetails.country,80)}
          ]},
          {title:"Price breakdown",rows:[
            {label:"Original selected price",value:formatUsd(proformaInvoice.original_amount)},
            ...(proformaInvoice.discount_percent>0?[{label:"Approved promotional discount",value:proformaInvoice.discount_percent+"% OFF"},{label:"You save",value:formatUsd(proformaInvoice.original_amount-proformaInvoice.amount)}]:[]),
            {label:"Exact selected configuration",value:proformaInvoice.variant},
            {label:"Pro forma vehicle price",value:formatUsd(proformaInvoice.amount)}
          ]},
          {title:"Payment",rows:[
            {label:"Payment status",value:"Awaiting management approval — no payment requested"},
            {label:"Payment method",value:"To be provided after management approval"},
            {label:"Taxes and delivery",value:"Final charges to be confirmed"}
          ]}
        ],
        note:"Your vehicle enquiry has been saved. Tesla Markets Management will confirm availability, the final quotation and approved payment instructions before you pay."
      };
    } else if (cartSummary) {
      messageType = "cart_summary";
      const cartTotal = cartSummary.reduce((sum:number,item:any)=>sum+Number(item.quantity||0)*Number(item.unit_price_usd||0),0);
      structuredData = {
        title:"Your vehicle cart",
        // Do not show a generic catalogue image as if it were the selected trim.
        subtitle:"CUSTOMER VEHICLE SELECTION",
        amount_label:"ESTIMATED CART TOTAL",
        amount:"$"+cartTotal.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" USD",
        fields_title:"Selected vehicles",
        cart_items:cartSummary.map((item:any)=>({slug:item.slug,model:item.model,variant:item.variant||null,quantity:Number(item.quantity||1),unit_price_usd:Number(item.unit_price_usd||0),original_unit_price_usd:Number(item.original_unit_price_usd||item.unit_price_usd||0),discount_percent:Number(item.discount_percent||0)})),
        fields:cartSummary.map((item:any)=>({label:item.model+(item.variant?" · "+item.variant:"")+" × "+item.quantity,value:item.unit_price_usd>0?"$"+(item.unit_price_usd*item.quantity).toLocaleString("en-US")+" USD"+(item.discount_percent?" ("+item.discount_percent+"% Christmas discount; was $"+(Number(item.original_unit_price_usd||item.unit_price_usd)*Number(item.quantity||1)).toLocaleString("en-US")+")":""):"Price to be confirmed"})),
        sections:[{title:"Cart details",rows:[
          {label:"Number of vehicles",value:String(cartSummary.reduce((sum:number,item:any)=>sum+Number(item.quantity||0),0))},
          {label:"Models selected",value:String(cartSummary.length)},
          {label:"Next step",value:"Management will confirm configuration, availability, delivery and final pricing"}
        ]}],
        note:cartSummary.length?"You can remove any vehicle before continuing. PAY NOW requests the final approved order and payment options; management approval is required before payment methods are released. Your saved customer details are retained.":"Your cart is empty. Add a vehicle to continue."
      };
    } else if (selectedVehicle && ["purchase_ready","customer_details_progress","vehicle_purchase","vehicle_variant_required"].includes(intent) && !proformaInvoice) {
      const purchaseSpecs = selectedVehicle.specifications && typeof selectedVehicle.specifications === "object" ? selectedVehicle.specifications : {};
      const purchaseVariants = Array.isArray(purchaseSpecs.variants) ? purchaseSpecs.variants : [];
      const purchaseImages = Array.isArray(selectedVehicle.images) ? selectedVehicle.images : [];
      const purchaseSlug = String(selectedVehicle.slug||"");
      const purchaseGalleryCounts:Record<string,number>={"model-3":5,"model-y":5,"cybertruck":9,"roadster":6,"semi":10};
      const purchaseGallery = Array.from({length:purchaseGalleryCounts[purchaseSlug]||0},(_,index)=>"/resources/"+purchaseSlug+"-"+(index+1)+".jpg");
      const purchaseGalleryUrls = purchaseGallery.length ? purchaseGallery : purchaseImages.filter((url:any)=>typeof url==="string"&&url.trim());
      const purchaseImage = purchaseGalleryUrls[0] || null;
      const chosenVariant = purchaseVariants.find((variant:any) => normalized(cleanString(variant?.name,100)) === normalized(cleanString(mergedDetails.selected_variant,100)));
      messageType = "vehicle_purchase_prompt";
      structuredData = {
        title: "Continue with " + cleanString(selectedVehicle.name,100) + (cleanString(mergedDetails.selected_variant,100) ? " · " + cleanString(mergedDetails.selected_variant,100) : ""),
        vehicle_model: cleanString(selectedVehicle.name,100),
        subtitle: "VEHICLE ENQUIRY · DETAILS REQUIRED",
        image_url: purchaseImage,
        vehicle_slug: purchaseSlug,
        selected_variant:cleanString(mergedDetails.selected_variant,100)||null,
        gallery_urls: purchaseGalleryUrls,
        purchase_variants: purchaseVariants.map((variant:any)=>({name:cleanString(variant?.name,100),price:cleanString(variant?.original_price||variant?.price,80),discount_percent:Number(variant?.discount_percent??variant?.discountPercent??0),promo_active:variant?.promo_active===true})).filter((variant:any)=>variant.name),
        amount_label: (()=>{const p=SHOP_VEHICLE_PROMOS[purchaseSlug]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(chosenVariant?.name,100)));return p?.discountPercent?"CHRISTMAS PROMOTIONAL PRICE":"SELECTED VEHICLE PRICE";})(),
        amount: (()=>{const p=SHOP_VEHICLE_PROMOS[purchaseSlug]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(chosenVariant?.name,100)));const base=parseUsd(chosenVariant?.price||selectedVehicle.price_usd);const pct=Number(p?.discountPercent||0);return base&&pct>=25&&pct<=70?formatUsd(discountedUsd(base,pct)):(chosenVariant?cleanString(chosenVariant.price,80):(selectedVehicle.price_usd?"$"+Number(selectedVehicle.price_usd).toLocaleString("en-US")+" USD":"Management quotation required"));})(),
        fields_title: "Customer information already saved",
        fields: [
          { label:"Full name", value:cleanString(mergedDetails.full_name,100) || "Still needed" },
          { label:"Email address", value:cleanString(mergedDetails.email || conversation.visitor_email || user.email,200) || "Still needed" },
          { label:"Phone number", value:cleanString(mergedDetails.phone || conversation.contact_phone,60) || "Still needed" },
          { label:"Delivery country", value:cleanString(mergedDetails.country,80) || "Still needed" },
          { label:"Delivery city", value:cleanString(mergedDetails.city,80) || "Still needed" },
          { label:"Delivery address", value:cleanString(mergedDetails.address,240) || "Still needed" }
        ],
        sections: [
          { title:"Vehicle and version", rows:[
            { label:"Vehicle", value:cleanString(selectedVehicle.name,100) },
            { label:"Selected vehicle version", value:cleanString(mergedDetails.selected_variant,100) || "Not selected" },
            { label:"Preferred version", value:cleanString(mergedDetails.selected_variant,100) || (purchaseVariants.length ? "Please choose a version" : "Standard configuration") },
            ...purchaseVariants.map((variant:any)=>{
              const promo=SHOP_VEHICLE_PROMOS[purchaseSlug]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(variant?.name,100)));
              const base=parseUsd(variant?.price),pct=Number(promo?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
              return {label:cleanString(variant?.name,80),value:sale!==null?`${formatUsd(sale)} · ${pct}% OFF (was ${formatUsd(base!)})`:cleanString(variant?.price,80)};
            }).filter((variant:any)=>variant.label&&variant.value),
            ...(()=>{
              const promo=SHOP_VEHICLE_PROMOS[purchaseSlug]?.variants.find((v:any)=>normalized(v.name)===normalized(cleanString(chosenVariant?.name,100)));
              const base=parseUsd(chosenVariant?.price),pct=Number(promo?.discountPercent||0);
              return base&&pct>=25&&pct<=70?[{label:"Original selected price",value:formatUsd(base)},{label:"Christmas discount",value:pct+"% OFF"},{label:"You save",value:formatUsd(base-discountedUsd(base,pct))},{label:"Christmas price",value:formatUsd(discountedUsd(base,pct))}]:[{label:"Christmas offer",value:"Management confirmation required for this version"}];
            })()
          ]},
          { title:"Still required", rows:missing.map((item:string)=>({label:item,value:"Please provide"}))}
        ],
        note:"Send all outstanding information together in one message. Details already saved do not need to be repeated."
      };
    } else if (Object.keys(extractedDelivery).length > 0 && !purchaseFlowActive) {
      messageType = "customer_details";
      structuredData = {
        title:"Customer enquiry details",
        subtitle:"INFORMATION SAVED TO THIS CONVERSATION",
        fields_title:"Customer information",
        fields:[
          {label:"Full name",value:cleanString(mergedDetails.full_name,100)||"Not provided"},
          {label:"Email address",value:cleanString(mergedDetails.email||conversation.visitor_email||user.email,200)||"Not provided"},
          {label:"Phone number",value:cleanString(mergedDetails.phone||conversation.contact_phone,60)||"Not provided"},
          {label:"Country",value:cleanString(mergedDetails.country,80)||"Not provided"},
          {label:"City",value:cleanString(mergedDetails.city,80)||"Not provided"},
          {label:"Delivery address",value:cleanString(mergedDetails.address,240)||"Not provided"},
          {label:"Vehicle",value:[cleanString(selectedVehicle?.name||conversation.vehicle_model,100),cleanString(mergedDetails.selected_variant,100)].filter(Boolean).join(" · ")||"Not selected"}
        ],
        note:"These details are saved with this conversation. The customer does not need to submit the same information again unless something changes."
      };
    }  else if (selectedVehicle && ["vehicle_enquiry","vehicle_information","vehicle_specs","vehicle_price","general"].includes(intent) && (vehicle || /\b(cybertruck|roadster|model ?[3ysx]|tesla semi|semi)\b/i.test(customerMessage.body))) {
      const specs = selectedVehicle.specifications && typeof selectedVehicle.specifications === "object" ? selectedVehicle.specifications : {};
      const variants = Array.isArray(specs.variants) ? specs.variants : [];
      const colours = Array.isArray(specs.colors) ? specs.colors.join(", ") : cleanString(specs.colors,300);
      const features = Array.isArray(specs.features) ? specs.features.join(" · ") : cleanString(specs.features,500);
      const images = Array.isArray(selectedVehicle.images) ? selectedVehicle.images : [];
      const slug = String(selectedVehicle.slug||"");
      const galleryCounts:Record<string,number>={"model-3":5,"model-y":5,"cybertruck":9,"roadster":6,"semi":10};
      const galleryUrls = Array.from({length:galleryCounts[slug]||0},(_,index)=>"/resources/"+slug+"-"+(index+1)+".jpg");
      const vehicleGallery = galleryUrls.length ? galleryUrls : images.filter((url:any)=>typeof url==="string"&&url.trim());
      const vehicleImage = vehicleGallery[0] || null;
      const metrics = [
        specs.acceleration_0_60 ? { label: "⚡ 0–60 mph", value: String(specs.acceleration_0_60) } : null,
        specs.top_speed ? { label: "🏁 Top speed", value: String(specs.top_speed) } : null,
        specs.range ? { label: "↗ Estimated range", value: String(specs.range) } : null,
        specs.power ? { label: "Power", value: String(specs.power) } : null
      ].filter(Boolean);
      messageType = "vehicle_card";
      structuredData = {
        title: cleanString(selectedVehicle.name,100),
        subtitle: cleanString(specs.subtitle,160) || cleanString(selectedVehicle.description,220),
        image_url: vehicleImage,
        vehicle_slug: slug,
        gallery_urls: vehicleGallery,
        purchase_variants: variants.map((variant:any)=>({name:cleanString(variant?.name,100),price:cleanString(variant?.original_price||variant?.price,80),discount_percent:Number(variant?.discount_percent??variant?.discountPercent??0),promo_active:variant?.promo_active===true})).filter((variant:any)=>variant.name),
        metrics,
        sections: [
          { title: "Pricing and Christmas offers", rows: [
            ...variants.map((v:any)=>{
              const promo=SHOP_VEHICLE_PROMOS[slug]?.variants.find((item:any)=>normalized(item.name)===normalized(cleanString(v?.name,100)));
              const base=parseUsd(v?.price),pct=Number(promo?.discountPercent||0),sale=base&&pct>=25&&pct<=70?discountedUsd(base,pct):null;
              return {label:cleanString(v?.name,80),value:sale!==null?`${formatUsd(sale)} · ${pct}% OFF (was ${formatUsd(base!)})`:cleanString(v?.price,80)};
            }).filter((v:any)=>v.label&&v.value),
            {label:"Christmas promotion",value:"Individual Shop discounts are shown for each eligible configuration; no flat percentage is applied."},
            {label:"Price basis",value:cleanString(specs.price_note,240)||"Confirm current quotation with management"}
          ]},
          { title: "Performance and range", rows: [
            { label: "Performance", value: cleanString(specs.performance,220) || "Not yet verified for this configuration" },
            { label: "Range", value: cleanString(specs.range,220) || "Not yet verified for this configuration" },
            { label: "Drivetrain", value: cleanString(specs.drivetrain,160) || "Configuration dependent" }
          ]},
          { title: "Colours and equipment", rows: [
            { label: "Exterior colours", value: colours || "Confirm available colours for your market" },
            { label: "Wheels", value: Array.isArray(specs.wheels) ? specs.wheels.join(", ") : cleanString(specs.wheels,220) || "Confirm with management" },
            { label: "Key features", value: features || "Contact management for full equipment details" }
          ]},
          { title: "Availability", rows: [
            { label: "Listing status", value: cleanString(selectedVehicle.availability,80) || "To be confirmed" },
            { label: "Availability note", value: cleanString(specs.availability_note,220) || "Management must confirm current market availability and delivery" },
            { label: "Image credit", value: cleanString(specs.image_credit,180) || "Image credit not available" }
          ]}
        ]
      };
    }

    // Tesla-controlled private open-weight inference handles natural language when configured.
    // Supabase remains authoritative for prices, discounts, orders and all business actions.
    const topicScopedHistory = history.filter((row:any) => {
      const body = cleanString(row.body, 1200);
      const investmentMessage = isInvestmentTopic(body);
      return investmentFlow ? investmentMessage : !investmentMessage;
    });
    const privateModelReply = await generatePrivateCustomerReply({
      customerMessage: customerMessage.body,
      history: topicScopedHistory,
      previousLanguage: normalizeResponseLanguage(cleanString(conversation.preferred_language || aiMemory.preferred_language || aiMemory.language, 40), "en"),
      intent,
      approvedDraft: reply,
      vehicleModel: investmentFlow ? null : selectedVehicle?.name || local.vehicleModel || null,
      knowledgeContext: JSON.stringify({
        vehicles: investmentFlow ? [] : (catalogue || []).map((row:any) => ({
          name: row.name, model: row.model, slug: row.slug, description: row.description,
          price_usd: row.price_usd, availability: row.availability, specifications: row.specifications
        })).slice(0, 20),
        active_products: investmentFlow ? [] : (activeProducts || []).map((row:any) => ({
          name: row.name, product_id: row.product_id, original_price: row.original_price,
          discount_percent: row.discount_percent
        })).slice(0, 253),
        approved_documents: (investmentFlow ? safeKnowledgeForModel.filter((row:any) => /investment|identity|trust|financial|risk|policy/i.test(String(row.category||"")+" "+String(row.title||""))) : safeKnowledgeForModel).map((row:any) => ({
          title: row.title, category: row.category, content: String(row.content || "").slice(0, 1200),
          source_url: row.source_url, verification_status: row.verification_status
        })).slice(0, 32),
        current_intent: intent,
        selected_vehicle: investmentFlow ? null : selectedVehicle?.name || local.vehicleModel || null,
        selected_variant: investmentFlow ? null : cleanString(mergedDetails.selected_variant, 100) || null,
        current_cart: investmentFlow ? [] : Array.isArray(mergedDetails.cart_items) ? mergedDetails.cart_items : [],
        customer_memory: customerMemory,
        previous_customer_conversations: priorConversations || [],
        previous_customer_messages: priorMessages
      })
    });
    const { error: runTelemetryError } = await admin.from("ai_responder_runs").update({
      provider: privateModelReply.provider || "database_fallback",
      model: privateModelReply.model || null,
      intent,
      attempt_count: Number(privateModelReply.attempts || 0),
      error_code: privateModelReply.errorCode || null,
      error_message: privateModelReply.error ? cleanString(privateModelReply.error, 500) : null
    }).eq("message_id", messageId);
    if (runTelemetryError) console.error("Could not persist AI provider diagnostics:", runTelemetryError.message);
    if (privateModelReply.error) {
      console.error("Tesla Markets responder used approved database fallback:", JSON.stringify({
        message_id: messageId, intent, provider: privateModelReply.provider,
        model: privateModelReply.model, attempts: privateModelReply.attempts,
        error_code: privateModelReply.errorCode, error: cleanString(privateModelReply.error, 350)
      }));
    }
    if (privateModelReply.used) {
      const protectedBusinessIntents = new Set([
        "vehicle_catalogue_list","vehicle_comparison","vehicle_recommendation",
        "investment", "investment_explanation", "investment_payment_restricted",
        "payment_method_selected", "payment_requires_approved_order", "payment_method_unavailable", "payment_order_ambiguous",
        "payment_method_confirmation", "purchase_ready", "purchase_collecting_details",
        "customer_details_progress", "vehicle_order_submitted", "proforma_invoice_created",
        "vehicle_price", "vehicle_information", "vehicle_specs", "unverified_vehicle_information",
        "cart_updated", "store_product_price"
      ]);
      // The model may help with open-ended language, but it must not rewrite
      // deterministic money, order, payment, investment or verified price text.
      if (!protectedBusinessIntents.has(intent) || !cleanString(reply, 3000)) {
        reply = privateModelReply.reply;
      }
      const nextMemory = {
        ...memoryNext,
        preferred_language: privateModelReply.language,
        language: privateModelReply.language,
        last_ai_response: cleanString(reply, 1200),
        last_ai_response_at: new Date().toISOString()
      };
      const { error: languageMemoryError } = await admin.from("ai_conversation_memory")
        .update({
          memory: nextMemory,
          last_ai_response_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("conversation_id", conversationId);
      if (languageMemoryError) console.error("Could not persist customer language preference:", languageMemoryError.message);
      const { error: conversationLanguageError } = await admin.from("support_conversations")
        .update({ preferred_language: privateModelReply.language })
        .eq("id", conversationId);
      if (conversationLanguageError) console.error("Could not persist conversation language:", conversationLanguageError.message);
      if (conversation.customer_id) {
        const { error: profileLanguageError } = await admin.from("customer_profiles")
          .update({ preferred_language: privateModelReply.language })
          .eq("id", conversation.customer_id);
        if (profileLanguageError) console.error("Could not persist profile language:", profileLanguageError.message);
      }
    } else {
      const failureReason = cleanString(privateModelReply.error || "Unknown private model inference failure", 200);
      console.error("Tesla Markets AI model fallback used:", failureReason);
      // Preserve the deterministic business draft when available. If the model
      // fails on an open-ended question, send a contextual, honest response
      // instead of silently pausing the entire customer conversation.
      if (cleanString(privateModelReply.reply, 3000)) {
        reply = cleanString(privateModelReply.reply, 3000);
      } else if (selectedVehicle) {
        reply = "Certainly. I can help with the " + cleanString(selectedVehicle.name, 100) +
          ". I've included the available catalogue details below. Would you like to know about its performance, driving range, available versions or pricing?";
      } else if (intent === "greeting") {
        reply = "Hello and welcome to Tesla Markets. How can I help you today? I can assist with vehicle information, available products, published prices and the purchasing process.";
      } else if (investmentFlow || String(intent).startsWith("investment")) {
        reply = "I can help explain Tesla, Inc., TSLA shares, market terminology and the risks of investing. Share purchases must be made through a regulated brokerage authorised to serve your country. What would you like to understand about TSLA?";
        requiresManagement = false;
      } else if (String(intent).includes("payment")) {
        reply = "I can help with the payment process for an approved vehicle order. Management confirms the final quotation and available payment methods before any payment is due. Have you already received an approved order quotation?";
        requiresManagement = false;
      } else {
        reply = "I can help you with Tesla Markets' vehicle catalogue, available products, published prices, vehicle specifications and the purchasing process. Which of these would you like me to check first?";
        requiresManagement = false;
      }
      const { error: notificationError } = await admin.from("admin_notifications").insert({
        type: "ai_model_fallback",
        title: "AI used safe fallback response",
        body: ("The AI model response could not be parsed. A safe customer reply was sent and the conversation remains available. Reason: " + failureReason).slice(0, 240),
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false
      });
      if (notificationError) console.error("Could not create AI fallback notification:", notificationError.message);
    }

    // A broad investment-intent trigger should open the first persistent
    // onboarding card without adding a second generic text bubble. Follow-up
    // educational questions retain their normal informational reply.
    if (investmentFlow && !investmentConversation && intent === "investment_information") reply = "";

    const { data: responseMessage, error: responseInsertError } = await admin
      .from("support_messages")
      .insert({
        conversation_id: conversationId,
        sender_id: managementProfile.id,
        sender_role: "management",
        body: reply,
        automated_type: "ai_response",
        message_type: messageType,
        structured_data: { ...(structuredData && typeof structuredData === "object" ? structuredData : {}), source_message_id: messageId },
      })
      .select("id").single();
    if (responseInsertError) {
      if (responseInsertError.code === "PGRST116" || /duplicate_management_reply_blocked|ai_reply_blocked_by_human_takeover/i.test(responseInsertError.message || "")) {
        await admin.from("ai_responder_runs").update({ status: "completed", updated_at: new Date().toISOString() }).eq("message_id", messageId);
        return json({ ok: true, silent: true, duplicate_reply: true, intent }, 200, headers);
      }
      throw responseInsertError;
    }

    await admin.from("ai_responder_runs").update({
      status: "completed",
      response_message_id: responseMessage.id,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("message_id", messageId);

    if (privateModelReply.error) {
      const { error: fallbackNoticeError } = await admin.from("admin_notifications").insert({
        type: "ai_model_fallback",
        title: "Gemini unavailable — approved fallback used",
        body: ("Gemini failed for message " + messageId + " (" + (privateModelReply.errorCode || "unknown") + "). A database-approved reply was sent. Review AI responder diagnostics.").slice(0, 240),
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false
      });
      if (fallbackNoticeError) console.error("Could not notify management about Gemini fallback:", fallbackNoticeError.message);
    }

    // Payment choices and recipient instructions are sent only by management after approving the exact order.

    await admin.from("admin_notifications").insert({
      type: "ai_response",
      title: "AI responder sent a reply",
      body: `Customer ${conversation.visitor_email || "website visitor"} · ${intent} · ${reply.slice(0, 150)}`.slice(0, 240),
      entity_type: "conversation",
      entity_id: conversationId,
      is_read: false,
    });

    if (Object.keys(extractedDelivery).length) {
      await admin.from("admin_notifications").insert({
        type: "delivery_details_received",
        title: "Customer delivery information received",
        body: `Customer ${conversation.visitor_email || "website visitor"} provided delivery information. Review the secure conversation.`,
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false,
      });
    }

    if (discount.aboveLimit) {
      await admin.from("admin_notifications").insert({
        type: "discount_approval_request",
        title: "Additional vehicle discount requires approval",
        body: `Customer ${conversation.visitor_email || "website visitor"} requested a discount above the published 70% maximum and needs management review.`,
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false,
      });
    }



    if (intent === "purchase_ready" || intent === "vehicle_purchase") {
      await admin.from("admin_notifications").insert({
        type: "purchase_ready",
        title: "Customer is ready to proceed with a vehicle",
        body: `Customer ${conversation.visitor_email || "website visitor"} appears ready to proceed. Review the conversation and delivery requirements.`,
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false,
      });
    }

    if (intent === "payment" || intent === "payment_receipt" || intent === "payment_method_confirmation") {
      await admin.from("admin_notifications").insert({
        type: "payment_review",
        title: "Payment enquiry requires verification",
        body: `Customer ${conversation.visitor_email || "website visitor"} raised a payment-related question. Verify records before confirming payment.`,
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false,
      });
    }

    if (requiresManagement || intent === "complaint" || intent === "human_handover" || intent === "fraud_concern") {
      await admin.from("admin_notifications").insert({
        type: "ai_escalation",
        title: "AI enquiry requires management review",
        body: `Customer ${conversation.visitor_email || "website visitor"} · ${intent} · Please review the conversation.`.slice(0, 240),
        entity_type: "conversation",
        entity_id: conversationId,
        is_read: false,
      });
    }

    await admin.from("admin_audit_logs").insert({
      actor_id: null,
      action: "ai_response_sent",
      entity_type: "conversation",
      entity_id: conversationId,
      details: { message_id: messageId, response_message_id: responseMessage.id, intent, requires_management: requiresManagement },
    });

    return json({ ok: true, response_message_id: responseMessage.id, intent }, 200, headers);
  } catch (error) {
    console.error("tesla-markets-ai-responder:", error);
    let managementNotified = false;
    if (admin && runMessageId) {
      const { error: runFailureError } = await admin.from("ai_responder_runs")
        .update({
          status: "failed",
          error_code: "RESPONDER_UNHANDLED_ERROR",
          error_message: cleanString(error instanceof Error ? error.message : String(error), 500),
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("message_id", runMessageId);
      if (runFailureError) console.error("Could not mark AI responder run failed:", runFailureError.message);
      if (runConversationId) {
        const { data: existingNotice, error: noticeReadError } = await admin.from("admin_notifications")
          .select("id")
          .eq("type", "ai_response_failed")
          .eq("entity_id", runConversationId)
          .ilike("body", "%" + runMessageId + "%")
          .maybeSingle();
        if (noticeReadError) console.error("Could not check prior AI failure notification:", noticeReadError.message);
        if (!existingNotice) {
          const { error: noticeInsertError } = await admin.from("admin_notifications").insert({
            type: "ai_response_failed",
            title: "Customer message needs management attention",
            body: ("Automated response failed for customer message " + runMessageId + ". Open this conversation and reply manually.").slice(0, 240),
            entity_type: "conversation",
            entity_id: runConversationId,
            is_read: false
          });
          managementNotified = !noticeInsertError;
          if (noticeInsertError) console.error("Could not notify management about AI failure:", noticeInsertError.message);
        } else {
          managementNotified = true;
        }
      }
    }
    return json({
      error: "The automated response could not be completed. Your message remains in the conversation and needs support.",
      management_notified: managementNotified
    }, 500, headers);
  }
});
