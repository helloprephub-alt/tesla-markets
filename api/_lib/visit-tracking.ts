export function buildVisitTrackingScript(page: string): string {
  const safePage = JSON.stringify(page).replace(/</g, '\\u003c');
  return '<script>(function(){try{' +
    'var key="tesla-markets-visitor-id";' +
    'var id=localStorage.getItem(key);' +
    'if(!id){id="visitor_"+crypto.randomUUID();localStorage.setItem(key,id);}' +
    'var q=new URLSearchParams(location.search);' +
    'var payload={page:' + safePage + ',visitorId:id,referrer:document.referrer,landingPath:location.pathname,utmSource:q.get("utm_source"),utmMedium:q.get("utm_medium"),utmCampaign:q.get("utm_campaign")};' +
    'fetch("/api/track-visit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),keepalive:true}).catch(function(){});' +
    '}catch(_){}})();</script>';
}
