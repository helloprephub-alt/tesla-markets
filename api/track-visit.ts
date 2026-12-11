import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
type Request = IncomingMessage & { body?: unknown };
type VisitPayload = { page?: unknown; visitorId?: unknown; referrer?: unknown; landingPath?: unknown; utmSource?: unknown; utmMedium?: unknown; utmCampaign?: unknown };
const countryNames: Record<string,string> = { US:'United States', GB:'United Kingdom', NG:'Nigeria', CA:'Canada', AU:'Australia', IE:'Ireland', DE:'Germany', FR:'France', NL:'Netherlands', AL:'Albania', ZA:'South Africa', IN:'India', AE:'United Arab Emirates', SG:'Singapore' };
const value = (input: unknown, max = 180) => typeof input === 'string' ? input.trim().slice(0,max) : '';
const decodeHeader = (input: string) => { try { return decodeURIComponent(input).slice(0,120); } catch { return input.slice(0,120); } };
function getHeader(req: Request, name: string): string { const raw=req.headers[name.toLowerCase()]; return Array.isArray(raw) ? raw[0] || '' : raw || ''; }
function classify(userAgent: string) {
 const ua=userAgent.toLowerCase();
 const device=/ipad|tablet/.test(ua)?'tablet':/mobile|iphone|android/.test(ua)?'mobile':'desktop';
 const browser=/edg\\//i.test(userAgent)?'Edge':/firefox\\//i.test(userAgent)?'Firefox':/chrome\\//i.test(userAgent)?'Chrome':/safari\\//i.test(userAgent)?'Safari':'Other';
 const os=/windows/i.test(userAgent)?'Windows':/android/i.test(userAgent)?'Android':/iphone|ipad|ios/i.test(userAgent)?'iOS':/mac os/i.test(userAgent)?'macOS':/linux/i.test(userAgent)?'Linux':'Other';
 return {device,browser,os};
}
function safeReferrerHost(referrer: string): string | null { try { return referrer ? new URL(referrer).hostname.toLowerCase().slice(0,180) : null; } catch { return null; } }
export default async function handler(req: Request,res: ServerResponse) {
 const send=(status:number,body:Record<string,unknown>)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(body));};
 if(req.method==='OPTIONS'){res.statusCode=204;res.end();return;}
 if(req.method!=='POST')return send(405,{error:'Method not allowed'});
 const host=(getHeader(req,'x-forwarded-host')||getHeader(req,'host')).split(',')[0].trim().toLowerCase();
 const origin=getHeader(req,'origin');
 const allowedHost=host==='teslamarketsofficial.com'||host==='www.teslamarketsofficial.com'||/^tesla-markets-[a-z0-9-]+-tesla-5c9c\\.vercel\\.app$/.test(host);
 if(!allowedHost)return send(403,{error:'Origin not allowed'});
 if(origin){try{if(new URL(origin).host.toLowerCase()!==host)return send(403,{error:'Origin not allowed'});}catch{return send(403,{error:'Origin not allowed'});}}
 if(getHeader(req,'dnt')==='1'||getHeader(req,'sec-gpc')==='1')return send(202,{ok:true,tracked:false,reason:'privacy-preference'});\n const userAgent=getHeader(req,'user-agent');
 if(!userAgent||/bot|crawler|spider|slurp|facebookexternalhit|whatsapp|telegrambot|headless|lighthouse|pagespeed/i.test(userAgent))return send(202,{ok:true,tracked:false,reason:'automated-or-unidentified-client'});
 let payload: VisitPayload;
 try{const raw=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!raw||typeof raw!=='object')return send(400,{error:'Invalid visit payload'});payload=raw as VisitPayload;}catch{return send(400,{error:'Invalid visit payload'});}
 const page=value(payload.page,120),visitorId=value(payload.visitorId,100);
 if(!page||!visitorId||!visitorId.startsWith('visitor_'))return send(400,{error:'Page and visitor ID are required'});
 if(/^(admin|chat|login|signup|dashboard|portfolio|history|profile|orders)(:|$)/i.test(page))return send(202,{ok:true,tracked:false,reason:'private-page'});
 const supabaseUrl=process.env.VITE_SUPABASE_URL,serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!supabaseUrl||!serviceKey)return send(503,{error:'Visitor analytics are not configured'});
 const db=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const recentSince=new Date(Date.now()-5000).toISOString();
 const {data:duplicate,error:duplicateError}=await db.from('site_visits').select('id').eq('visitor_id',visitorId).eq('page',page).gte('created_at',recentSince).limit(1).maybeSingle();
 if(duplicateError)return send(500,{error:'Could not verify visit event'});
 if(duplicate)return send(200,{ok:true,tracked:false,reason:'duplicate'});
 const countryCode=getHeader(req,'x-vercel-ip-country').toUpperCase().slice(0,2);
 const city=decodeHeader(getHeader(req,'x-vercel-ip-city')),region=decodeHeader(getHeader(req,'x-vercel-ip-country-region'));
 const referrerHost=safeReferrerHost(value(payload.referrer,1000)),utmSource=value(payload.utmSource,120),utmMedium=value(payload.utmMedium,120),utmCampaign=value(payload.utmCampaign,160);
 const agent=classify(userAgent);
 const row={page,visitor_id:visitorId,source:utmSource||referrerHost||'direct',referrer_host:referrerHost,country_code:countryCode||null,country_name:countryNames[countryCode]||countryCode||null,city:city||null,region:region||null,device_type:agent.device,browser_name:agent.browser,os_name:agent.os,utm_source:utmSource||null,utm_medium:utmMedium||null,utm_campaign:utmCampaign||null,landing_path:value(payload.landingPath,500)||'/',location_source:countryCode?'vercel-edge':'unavailable',is_visible:true};
 const {error}=await db.from('site_visits').insert(row);
 if(error)return send(500,{error:'Could not record visit'});
 return send(200,{ok:true,tracked:true,locationAvailable:Boolean(countryCode)});
}
