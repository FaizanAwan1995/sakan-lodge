import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
test('public maps config publishes only the dedicated browser key and never server secrets',async()=>{
 const key='AIza'+'x'.repeat(35),env={GOOGLE_MAPS_BROWSER_KEY:key,SUPABASE_SECRET_KEY:'private-server-secret',GMAIL_CLIENT_SECRET:'private-gmail-secret'};
 const response=await worker.fetch(new Request('https://sakanlodge.com/api/public/maps-config'),env);
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{key,properties:{}});assert.equal(response.headers.get('cache-control'),'no-store');
 const missing=await worker.fetch(new Request('https://sakanlodge.com/api/public/maps-config'),{});assert.deepEqual(await missing.json(),{key:null,properties:{}});
 const invalid=await worker.fetch(new Request('https://sakanlodge.com/api/public/maps-config'),{GOOGLE_MAPS_BROWSER_KEY:'private-server-secret'});assert.deepEqual(await invalid.json(),{key:null,properties:{}});
 const post=await worker.fetch(new Request('https://sakanlodge.com/api/public/maps-config',{method:'POST'}),env);assert.equal(post.status,405);
});

test('public map configuration allows only approved suburb point coordinates and strips private fields',async()=>{
 const {publicMapProperties}=await import('./public-map-config.js');
 assert.deepEqual(publicMapProperties('invalid'),{});
 assert.deepEqual(publicMapProperties(JSON.stringify({fulham:{lat:-34.928296,lng:138.511307,address:'must not be exposed'},unknown:{lat:0,lng:0},clapham:{lat:0,lng:0}})),{fulham:{lat:-34.928296,lng:138.511307}});
});


test('public CBD previews expose only approved route fields for a current public pin',async()=>{
 const origin={lat:-34.901,lng:138.551};
 const entry={shape:'??abcXYZ',distanceMeters:6000};
 const endpoint='https://sakanlodge.com/api/public/cbd-preview';
 const config={PUBLIC_PROPERTY_MAP_POINTS:JSON.stringify({fulham:origin}),PUBLIC_CBD_ROUTE_PREVIEWS:JSON.stringify({fulham:{origin,...entry,streetAddress:'not public'},unknown:{origin,...entry}}),GOOGLE_MAPS_BROWSER_KEY:'unused'};
 const load=(slug,env=config)=>worker.fetch(new Request(endpoint+'?suburb='+slug),env);
 const valid=await load('fulham');assert.equal(valid.status,200);assert.deepEqual(await valid.json(),entry);
 assert.equal((await load('unknown')).status,404);
 assert.equal((await load('__proto__')).status,404);
 assert.equal((await load('fulham',{})).status,404);
 assert.equal((await load('fulham',{...config,PUBLIC_PROPERTY_MAP_POINTS:JSON.stringify({fulham:{lat:origin.lat-.001,lng:origin.lng}})})).status,404);
 assert.equal((await load('fulham',{...config,PUBLIC_CBD_ROUTE_PREVIEWS:'invalid'})).status,404);
 assert.equal((await worker.fetch(new Request(endpoint,{method:'POST'}),config)).status,405);
});
