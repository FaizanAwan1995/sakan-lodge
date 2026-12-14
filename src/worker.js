import {couplesApplicationApi} from './couples-application-api.js';
import {enquiryInboxApi,syncEnquiryInbox} from './enquiry-inbox.js';
import {contractSigningApi} from './contract-signing-api.js';
import {roomAssistant} from './room-assistant.js';
import {legacyLedgerPath} from './ledger-routing.js';
import { enquiriesApi } from './enquiries-api.js';
import { processIncomingAlerts } from './incoming-alerts.js';
import {publicMapProperties} from './public-map-config.js';
import {publicCbdPreview} from './public-cbd-preview.js';
import { rentInvoiceApi, processRentInvoices } from './rent-invoice-api.js';
import { reviewsApi, reviewsEnabled } from './reviews-api.js';
import { renderReviewSection } from './reviews.js';
import { renderSegmentChoices } from './accommodation-segments.js';
import { loadSegmentPhotos } from './public-site.js';
import { databaseRpc } from './public-site.js';
import { bookingContractApi } from './booking-contract-api.js';
export { GmailOAuthState } from './gmail-oauth-state.js';
import { gmailCallback, gmailStart } from './gmail-oauth-callback.js';
import { gmailSend } from './gmail-send.js';
import {reservationEmail} from './reservation-email.js';
import {handlePublicSite} from './public-site.js';

function normalizeLedgerPath(pathname) {
  if (pathname === '/ledger' || pathname === '/ledger/') return '/';
  if (pathname.startsWith('/ledger/')) return pathname.slice('/ledger'.length) || '/';
  return pathname;
}

async function fetchFromAssets(env, request, assetPath) {
  try {
    return await env.ASSETS.fetch(new Request(new URL(assetPath, request.url).toString(), request));
  } catch {
    return null;
  }
}

async function handleRequest(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if(['GET','HEAD'].includes(request.method)) {
      const target=pathname==='/ledger'?'/ledger/':legacyLedgerPath(pathname);
      if(target)return new Response(null,{status:308,headers:{location:new URL(target+url.search,url.origin).href,'cache-control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
    }

    if (['GET','HEAD'].includes(request.method)) {
      const canonicalPaths = {'/index.html':'/ledger/', '/privacy/':'/privacy', '/privacy.html':'/privacy', '/terms/':'/terms', '/terms.html':'/terms', '/enquire/':'/enquire'};
      const canonical = canonicalPaths[pathname];
      if (canonical) return new Response(null,{status:308,headers:{location:new URL(canonical+url.search,url.origin).href,'cache-control':'no-store'}});
    }

    if (pathname.startsWith('/cleaning-receipt/')) {
      const key = pathname.slice('/cleaning-receipt/'.length);
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return new Response('Invalid confirmation link', {status:404});
      const headers = {'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"};
      let body, status = 200;
      if (request.method === 'POST') {
        const confirmed = await databaseRpc(env,'confirm_cleaning_receipt',{receipt_key:key},{admin:true});
        body = confirmed === true ? '<h1>Receipt confirmed</h1><p>Thank you. The SAKAN Lodge team can now see that you received your cleaning reminder.</p>' : '<h1>This reminder is no longer available</h1><p>Please reply to your reminder email if you have a question.</p>';
        status = confirmed === true ? 200 : 410;
      } else if (request.method === 'GET' || request.method === 'HEAD') {
        body = '<h1>Cleaning reminder</h1><p>Let the SAKAN Lodge team know you received your reminder.</p><form method="post"><button type="submit">Confirm receipt</button></form>';
      } else return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD, POST'}});
      return new Response(request.method==='HEAD' ? null : '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cleaning reminder | SAKAN Lodge</title><main>'+body+'</main></html>',{headers,status});
    }
    // Keep the conventional favicon URL usable for browsers and crawlers.
    if(pathname==='/favicon.ico') return Response.redirect(new URL('/sakan-logo-circle-main.png', url).href,301);

    if(pathname==='/api/rent-invoices/pdf'||pathname==='/api/rent-invoices/preview')return rentInvoiceApi(request,env);
    if(pathname==='/api/public/cbd-preview') {
      if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:{allow:'GET'}});
      const route=publicCbdPreview(env,url.searchParams.get('suburb'));
      return Response.json(route,{status:route?200:404,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
    }
    if(pathname==='/api/public/maps-config') {
      if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:{allow:'GET'}});
      // This deliberately publishes only the website-restricted browser key.
      // Never substitute any server, Gmail, Supabase or unrestricted key here.
      const key=String(env.GOOGLE_MAPS_BROWSER_KEY || '').trim();
      return Response.json({key:/^AIza[\w-]{30,50}$/.test(key)?key:null,properties:publicMapProperties(env.PUBLIC_PROPERTY_MAP_POINTS)},{headers:{'cache-control':'no-store'}});
    }
    if(pathname==='/api/reservations/signing-link'||pathname.startsWith('/api/contract-signing/'))return contractSigningApi(request,env);
    if(pathname==='/sign'||pathname==='/sign/') {
      if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
      const asset=await fetchFromAssets(env,request,'/sign.html');
      if(!asset||asset.status!==200)return new Response('Signing page temporarily unavailable',{status:503,headers:{'cache-control':'no-store'}});
      return new Response(request.method==='HEAD'?null:asset.body,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store, private','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}});
    }
    if(pathname==='/sign.html')return Response.redirect(new URL('/sign',url.origin),301);
    if(pathname==='/api/reservations/couples')return couplesApplicationApi(request,env);
    if(pathname==='/api/room-assistant')return roomAssistant(request,env);
    if(pathname==='/api/enquiries')return enquiriesApi(request,env);
    if(pathname==='/api/reviews')return reviewsApi(request,env);
    if(pathname==='/api/reservations/contract-pdf')return bookingContractApi(request,env);
    if(pathname==='/api/reservations/email')return reservationEmail(request,env);
    const publicResponse=await handlePublicSite(request,env);
    if(publicResponse)return publicResponse;

    if (pathname === '/api/gmail/start') return gmailStart(request, env);
    if (pathname === '/api/gmail/callback') return gmailCallback(request, env);
    if (pathname === '/api/gmail/preview' || pathname === '/api/gmail/send') return gmailSend(request, env);

    if (pathname === '/enquire' || pathname === '/enquire/') {
      if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed', {status:405,headers:{allow:'GET, HEAD'}});
      const asset = await fetchFromAssets(env, request, '/landing.html');
      if (!asset || asset.status !== 200) return new Response('Enquiry page unavailable', {status:503});
      const source = await asset.text();
      // Use the existing website and enquiry dialog at a shareable URL.
      // The enquiry client opens the same form automatically on this route.
      const page = source.replace(/<title>[^<]*<\/title>/, '<title>Enquire about a room | SAKAN Lodge</title>').replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="https://sakanlodge.com/enquire">').replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex,follow">').replace(/<meta property="og:url"[^>]*>/, '<meta property="og:url" content="https://sakanlodge.com/enquire">');
      return new Response(request.method==='HEAD'?null:page,{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
    }

    if(pathname==='/landing.html')return Response.redirect(new URL('/'+url.search,url.origin),301);
    if (pathname === '/') {
      const response = await fetchFromAssets(env, request, '/landing.html');
      if (response && response.status !== 404) {
        let reviews = [], reviewsUnavailable = false;
        const [reviewResult,galleries]=await Promise.all([databaseRpc(env,'published_testimonials').then(value=>({value})).catch(()=>({unavailable:true})),loadSegmentPhotos(env)]);
        reviews=reviewResult.value||[];reviewsUnavailable=!!reviewResult.unavailable;
        const page = (await response.text()).replace(/<section class="section stay-paths"[\s\S]*?<\/section>/,renderSegmentChoices(galleries)).replace('<!--SAKAN_REVIEWS-->', renderReviewSection(Array.isArray(reviews) ? reviews : [], { siteKey: env.TURNSTILE_SITE_KEY, enabled: reviewsEnabled(env), unavailable: reviewsUnavailable }));
        return new Response(page, {
          status: response.status,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }

      return new Response('<!doctype html><html><head><meta charset="utf-8"><title>SAKAN Lodge</title></head><body style="margin:0;background:#f3efe6;color:#1b1a17;font-family:Arial,sans-serif;display:grid;place-items:center;min-height:100vh;"><main style="text-align:center;padding:2rem"><h1 style="font-size:2.5rem;letter-spacing:-0.05em;margin:0 0 1rem;">SAKAN Lodge</h1><p style="margin:0;color:#58534d;">The landing page is loading.</p></main></body></html>', {
        status: 503,
        headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after':'300', 'cache-control':'no-store' },
      });
    }

    if (pathname === '/privacy' || pathname === '/privacy/' || pathname === '/terms' || pathname === '/terms/') {
      const page = pathname.startsWith('/privacy') ? '/privacy.html' : '/terms.html';
      const response = await fetchFromAssets(env, request, page);
      if (response && response.status === 200) {
        return new Response(response.body, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' },
        });
      }
      return new Response('Page unavailable', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    if (pathname === '/landing.css') {
      const response = await fetchFromAssets(env, request, '/landing.css');
      if (response && response.status !== 404) {
        return new Response(await response.text(), {
          status: response.status,
          headers: {
            'content-type': 'text/css; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }
      return new Response('', { status: 204, headers: { 'content-type': 'text/css; charset=utf-8' } });
    }

    if (pathname === '/api/enquiry-inbox/connect') return gmailStart(request,env);
    if (pathname.startsWith('/api/enquiry-inbox/')) return enquiryInboxApi(request,env);

    if (pathname === '/ledger' || pathname.startsWith('/ledger/')) {
      if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{allow:'GET, HEAD'}});
      const assetPath=normalizeLedgerPath(pathname);
      // Every navigation gets the SPA shell even when a restored mobile tab omits
      // browser navigation headers. Asset files still retain real 404 responses.
      const documentPath=!assetPath.includes('.');
      const response=await env.ASSETS.fetch(new Request(new URL(documentPath?'/index.html':assetPath,request.url),request));
      if(!documentPath)return response;
      if(response.status!==200)return new Response('Ledger is temporarily unavailable. Please reload.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
      return new Response(response.body,{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
    }

    if (
      pathname === '/favicon.ico' ||
      pathname === '/sakan-logo.jpg' ||
      pathname === '/sakan-logo-circle-main.png' ||
      pathname === '/sakan-logo-circle-trimmed.svg' ||
      pathname === '/sakan-logo-cropped.png' ||
      pathname === '/sakan-logo-trimmed.svg' ||
      pathname === '/shared-room-1.png' ||
      pathname === '/private-room-1.png' ||
      pathname.startsWith('/assets/') ||
      pathname.startsWith('/manifest') ||
      pathname === '/icon.svg' ||
      pathname.startsWith('/sakan-') ||
      pathname.startsWith('/shared-') ||
      pathname.startsWith('/private-')
    ) {
      return env.ASSETS.fetch(request);
    }

    if (pathname.includes('.')) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
}

export default {
  async scheduled(controller,env,ctx){ctx.waitUntil(syncEnquiryInbox(env).catch(()=>{console.error('Shared enquiry inbox sync unavailable.');}));ctx.waitUntil(processIncomingAlerts(env).catch(()=>{console.error('Incoming alert delivery unavailable; submissions remain saved.');}));ctx.waitUntil(processRentInvoices(env).catch(()=>{console.error('Invoice queue processing unavailable; recorded payments remain saved.');}));},
  async fetch(request, env) {
    let response;
    try { response = await handleRequest(request, env); } catch { response = new Response('Service temporarily unavailable', {status:503,headers:{'cache-control':'no-store'}}); }
    const headers = new Headers(response.headers);
    if (new URL(request.url).pathname.startsWith('/ledger') || new URL(request.url).pathname.startsWith('/api/')) headers.set('X-Robots-Tag','noindex, nofollow');
    headers.set('X-Content-Type-Options', 'nosniff');
    if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    if (new URL(request.url).protocol === 'https:') {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};
