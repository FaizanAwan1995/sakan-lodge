import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {renderSuburbMap,renderSuburbLocationCards,suburbMapLinks} from './suburb-maps.js';
const mapScript=fs.readFileSync(new URL('../public/suburb-maps.js',import.meta.url),'utf8');
function client(extra={}){const context={module:{exports:{}},URLSearchParams,setTimeout,clearTimeout,...extra};context.globalThis=context;vm.runInNewContext(mapScript,context);return context.module.exports;}
function controller(adapter){return client().createViewController(adapter);}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('native satellite widgets have accessible category controls and no eager Google iframes',()=>{
 for(const [slug,name] of [['fulham','Fulham'],['clapham','Clapham'],['oaklands-park','Oaklands Park']]){
  const m=suburbMapLinks(slug),html=renderSuburbMap(slug);assert.ok(m.center.lat<-34&&m.center.lat>-36);assert.ok(m.center.lng>138&&m.center.lng<139);
  assert.ok(html.includes(`aria-label="Interactive satellite map of ${name}`));assert.ok(!html.includes('<iframe'));assert.ok(!html.includes('maps.googleapis.com'));assert.equal((html.match(/data-map-view=/g)||[]).length,5);assert.ok(html.includes('data-map-results'));assert.ok(html.includes('data-map-retry hidden'));assert.ok(html.includes('Property pins show house names only'));
 }
 assert.equal(renderSuburbMap('unknown'),'');assert.equal(suburbMapLinks('<script>'),null);
 const html=fs.readFileSync(new URL('../public/landing.html',import.meta.url),'utf8');assert.ok(html.includes(renderSuburbLocationCards()));
 for(const [slug,name] of [['fulham','Fulham'],['clapham','Clapham'],['oaklands-park','Oaklands Park']]){assert.ok(html.indexOf(`<h3>${name}</h3>`)<html.indexOf(`data-suburb-map="${slug}"`));assert.ok(html.includes(`href="/locations/${slug}/"`));}
});
test('category changes keep the map and deduplicate nearby and route requests per page session',async()=>{
 const loaded=[],paints=[],calls=[];const c=controller({load:async()=>loaded.push(true),loading:()=>{},error:e=>assert.fail(e),paint:(...a)=>paints.push(a),nearby:async view=>{calls.push(view);return ['result'];},route:async()=>{calls.push('route');return {path:[]};}});
 await c.select('Overview');assert.equal(calls.length,0);
 await c.select('Parks');await c.select('Overview');await c.select('Parks');assert.deepEqual(calls,['Parks']);assert.deepEqual(paints.at(-1),['Parks',['result']]);
 await c.select('CBD route');await c.select('CBD route');assert.deepEqual(calls,['Parks','route']);
});
test('late results and failures cannot replace a newer selection',async()=>{
 const park=deferred(),transport=deferred(),paint=[],errors=[];
 const c=controller({load:async()=>{},loading:()=>{},paint:(view,data)=>paint.push([view,data]),error:(...a)=>errors.push(a),nearby:view=>view==='Parks'?park.promise:transport.promise});
 const first=c.select('Transport');await flush();const second=c.select('Parks');await flush();park.resolve(['park']);await second;transport.reject(new Error('late failure'));await first;assert.equal(paint.length,1);assert.deepEqual(paint[0],['Parks',['park']]);assert.equal(errors.length,0);
});
test('failure is explicit, can be retried and never announces a successful result',async()=>{
 const events=[];let count=0;const c=controller({load:async()=>{},loading:v=>events.push(['loading',v]),paint:v=>events.push(['paint',v]),error:v=>events.push(['error',v]),nearby:async()=>{if(++count===1)throw new Error('quota');return [];}});
 await c.select('Parks');assert.deepEqual(events,[['loading','Parks'],['error','Parks']]);await c.select('Parks');assert.deepEqual(events.at(-1),['paint','Parks']);assert.equal(count,2);
});
test('repeated clicks while a request is running share the same request',async()=>{
 const pending=deferred();let calls=0;const painted=[];const c=controller({load:async()=>{},loading:()=>{},paint:v=>painted.push(v),error:()=>assert.fail(),nearby:()=>{calls++;return pending.promise;}});
 const one=c.select('Parks');await flush();const two=c.select('Parks');await flush();assert.equal(calls,1);pending.resolve([]);await Promise.all([one,two]);assert.deepEqual(painted,['Parks']);
});

test('suburb outlines match the correct locality and property labels contain no address or coordinate data',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('../public/suburb-boundaries.geojson',import.meta.url),'utf8'));
 assert.equal(data.features.length,3);
 function inside(point,ring){let result=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if(((yi>point.lat)!==(yj>point.lat))&&(point.lng<(xj-xi)*(point.lat-yi)/(yj-yi)+xi))result=!result;}return result;}
 for(const [slug,label] of [['fulham','Sakan Fulham'],['clapham','Sakan Clapham'],['oaklands-park','Sakan Oaklands Park']]){
  const m=suburbMapLinks(slug),feature=data.features.find(f=>f.properties.suburb===m.name.toUpperCase());assert.ok(feature);assert.equal(feature.geometry.type,'Polygon');const ring=feature.geometry.coordinates[0];assert.deepEqual(ring[0],ring.at(-1));assert.ok(ring.length>30);assert.ok(inside(m.center,ring),label+' suburb centre must be inside its suburb');assert.deepEqual(Object.keys(m.property),['name']);assert.equal(m.property.name,label);const html=renderSuburbMap(slug);assert.ok(html.includes('Locate '+label));assert.ok(html.includes('data-map-boundary hidden'));assert.ok(html.includes('Suburb boundaries: Government of South Australia'));
 }
});


test('CBD directions use the exact public pin or the clearly named suburb, without requiring a key',()=>{
 const {cbdDirectionsUrl}=client();
 const origin={lat:-34.901,lng:138.551};
 const exact=new URL(cbdDirectionsUrl(origin,'Fulham'));
 assert.equal(exact.origin+exact.pathname,'https://www.google.com/maps/dir/');
 assert.equal(exact.searchParams.get('api'),'1');
 assert.equal(exact.searchParams.get('origin'),'-34.901,138.551');
 assert.equal(exact.searchParams.get('destination'),'-34.9285,138.6007');
 assert.equal(exact.searchParams.get('travelmode'),'driving');
 assert.equal(exact.searchParams.has('key'),false);
 for(const suburb of ['Fulham','Clapham','Oaklands Park']){
  assert.equal(new URL(cbdDirectionsUrl(undefined,suburb)).searchParams.get('origin'),suburb+', South Australia, Australia');
 }
});

test('CBD preview uses the same endpoints as the link, and never displays bogus times or distances',async()=>{
 const {loadCbdRoute,routeSummary}=client();
 const origin={lat:-34.901,lng:138.551};let response={routes:[]},requested;
 const api={async importLibrary(name){assert.equal(name,'routes');return {Route:{async computeRoutes(request){requested=request;return response;}}};}};
 await assert.rejects(loadCbdRoute(api,origin),/no-route/);
 assert.equal(requested.origin,origin);
 assert.equal(requested.destination.lat,-34.9285);assert.equal(requested.destination.lng,138.6007);
 assert.equal(requested.travelMode,'DRIVING');
 response={routes:[{path:[origin,requested.destination],distanceMeters:5850,durationMillis:720000}]};
 assert.equal(routeSummary(await loadCbdRoute(api,origin)),'Driving to Adelaide CBD: 5.8 km · approximately 12 min.');
 assert.equal(routeSummary({distanceMeters:0,durationMillis:Infinity}),'Driving route to Adelaide CBD shown on the map.');
});

function mapFixtures(){
 function element(){
  return {dataset:{},style:{},listeners:{},hidden:false,attributes:{},items:[],
   setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];},
   toggleAttribute(k,yes){if(yes)this.attributes[k]='';else delete this.attributes[k];},
   addEventListener(k,fn){this.listeners[k]=fn;},append(...nodes){this.items.push(...nodes);},
   before(node){this.previous=node;},replaceChildren(){this.items=[];}
  };
 }
 const cards=['Fulham','Clapham','Oaklands Park'].map(name=>{
  const panel=element(),slug=name.toLowerCase().replace(' ','-');
  panel.dataset={suburbName:name,suburbMap:slug,mapCenter:'{"lat":-34.9,"lng":138.5}',mapProperty:JSON.stringify({name:'Sakan '+name})};
  const dom=Object.fromEntries(['canvas','status','results','retry','tools','tools-toggle'].map(slot=>['[data-map-'+slot+']',element()]));
  const buttons=['Overview','CBD route','Parks'].map(view=>{const b=element();b.dataset.mapView=view;return b;});
  panel.querySelector=selector=>dom[selector]??null;panel.querySelectorAll=()=>buttons;
  return {panel,dom,buttons,name,slug};
 });
 return {cards,doc:{querySelectorAll:()=>cards.map(c=>c.panel),createElement:element,addEventListener(){}}};
}
test('all map cards offer a suburb directions link when the Maps SDK is unavailable',async()=>{
 const {cards,doc}=mapFixtures();
 let failMaps;const request=new Promise((_,reject)=>{failMaps=reject;});
 const {initSuburbMaps}=client({fetch:()=>request,IntersectionObserver:class {observe(){}}});
 const controllers=initSuburbMaps(doc);
 const active=controllers.map(c=>c.select('CBD route'));
 await flush();
 for(const {dom,name} of cards){
  const directions=dom['[data-map-results]'].previous;const [link,label]=directions.items;
  assert.equal(directions.hidden,false);assert.equal(label.textContent,` (from ${name})`);
  assert.equal(new URL(link.href).searchParams.get('origin'),name+', South Australia, Australia');
  assert.equal(link.rel,'noopener noreferrer');
 }
 failMaps(new Error('maps service unavailable'));await Promise.all(active);
 for(const {dom,buttons} of cards){
  assert.equal(dom['[data-map-retry]'].hidden,false);
  assert.equal(dom['[data-map-results]'].previous.hidden,false);
  assert.equal(dom['[data-map-status]'].textContent,'The route preview is unavailable. You can still get directions in Google Maps.');
  assert.equal(buttons[1].attributes['aria-pressed'],'true');
 }
 await Promise.all(controllers.map(c=>c.select('Overview')));
 for(const {dom} of cards)assert.equal(dom['[data-map-results]'].previous.hidden,true);
});


test('if satellite maps load but route calculation fails, all three exact-pin links stay usable',async()=>{
 const {cards,doc}=mapFixtures();
 const points=Object.fromEntries(cards.map(({slug},i)=>[slug,{lat:-34.91-i/100,lng:138.51+i/100}]));
 const routeOrigins=[];
 class GoogleMap {constructor(canvas){canvas.mapLoaded=true;} addListener(){} setCenter(){} setZoom(){}}
 const api={
  async importLibrary(name){
   if(name==='maps')return {Map:GoogleMap,InfoWindow:class{close(){}}};
   if(name==='routes')return {Route:{async computeRoutes(request){routeOrigins.push(request.origin);throw new Error('REQUEST_DENIED');}}};
  },
  OverlayView:class{setMap(){}},event:{addListenerOnce(_map,_event,fn){fn();}},
 };
 const env={google:{maps:api},fetch:async path=>path==='/api/public/maps-config'
  ?{ok:true,json:async()=>({key:'AIza'+ 'a'.repeat(35),properties:points})}:{ok:false},IntersectionObserver:class{observe(){}}};
 const context={module:{exports:{}},URLSearchParams,setTimeout,clearTimeout,...env};
 context.globalThis=context;
 doc.head={appendChild(){context.sakanMapsLoaded();}};
 vm.runInNewContext(mapScript,context);
 const controllers=context.module.exports.initSuburbMaps(doc);
 await Promise.all(controllers.map(c=>c.select('CBD route')));
 assert.deepEqual(routeOrigins,Object.values(points));
 for(const {slug,dom} of cards){
  assert.equal(dom['[data-map-canvas]'].mapLoaded,true);
  const directions=dom['[data-map-results]'].previous,[link,hint]=directions.items;
  assert.equal(directions.hidden,false);
  const {lat,lng}=points[slug];assert.equal(new URL(link.href).searchParams.get('origin'),`${lat},${lng}`);
  assert.equal(hint.textContent,'');
  assert.match(dom['[data-map-status]'].textContent,/route preview is unavailable/);
 }
 await Promise.all(controllers.map(c=>c.select('Overview')));
 for(const {dom} of cards)assert.equal(dom['[data-map-results]'].previous.hidden,true);
});


function encodeFixture(points){
 let prevLat=0,prevLng=0,out='';
 function n(num){let v=num<0?~(num<<1):num<<1;while(v>=32){out+=String.fromCharCode((32|(v&31))+63);v>>=5;}out+=String.fromCharCode(v+63);}
 for(const {lat,lng} of points){const y=Math.round(lat*1e6),x=Math.round(lng*1e6);n(y-prevLat);n(x-prevLng);prevLat=y;prevLng=x;}
 return out;
}

test('a rejected or stalled live route falls back to a same-origin route ending at the CBD',async()=>{
 const origin={lat:-34.901,lng:138.551},end={lat:-34.9285,lng:138.6007};
 const fixture={shape:encodeFixture([origin,{lat:-34.925,lng:138.58},end]),distanceMeters:7200};
 const requests=[];
 const {resilientCbdRoute,routeSummary}=client({fetch:async(url,opts)=>{requests.push([url,opts.credentials]);return {ok:true,json:async()=>fixture};}});
 const api=(impl)=>({importLibrary:async()=>({Route:{computeRoutes:impl}})});
 const failed=await resilientCbdRoute(api(async()=>{throw new Error('Maps blocked');}),origin,'clapham');
 const timedOut=await resilientCbdRoute(api(()=>new Promise(()=>{})),origin,'fulham',{liveMs:5});
 assert.equal(failed.indicative,true);assert.equal(timedOut.indicative,true);
 assert.deepEqual({...timedOut.path[0]},origin);assert.deepEqual({...timedOut.path[timedOut.path.length-1]},end);
 assert.match(routeSummary(timedOut),/Indicative drive to Adelaide CBD: 7\.2 km/);
 assert.deepEqual(requests,[['/api/public/cbd-preview?suburb=clapham','same-origin'],['/api/public/cbd-preview?suburb=fulham','same-origin']]);
 const direct={path:[origin,end]};assert.equal(await resilientCbdRoute(api(async()=>({routes:[direct]})),origin,'fulham'),direct);
 assert.equal(requests.length,2);
 await assert.rejects(resilientCbdRoute(api(async()=>{throw new Error('Maps blocked');}),{lat:-34.941,lng:138.51},'fulham'),/preview-endpoints/);
});

test('preview polylines render with attribution when the satellite map loads but live directions fail',async()=>{
 const {cards,doc}=mapFixtures();
 const points=Object.fromEntries(cards.map(({slug},i)=>[slug,{lat:-34.91-i/100,lng:138.51+i/100}]));
 const draws=[];
 class GoogleMap {constructor(canvas){canvas.mapLoaded=true;} addListener(){} setCenter(){} setZoom(){} fitBounds(){} getZoom(){return 14;}}
 class Polyline {constructor({path}){draws.push(path);}setMap(){}}
 class NoopCircle {addListener(){}setMap(){}}
 const api={
  async importLibrary(name){
   if(name==='maps')return {Map:GoogleMap,Polyline,InfoWindow:class{close(){}}};
   if(name==='routes')return {Route:{async computeRoutes(){throw new Error('live route unavailable');}}};
  },
  OverlayView:class{setMap(){}},LatLngBounds:class{extend(){}},Circle:NoopCircle,event:{addListenerOnce(_map,_event,fn){fn();}},
 };
 const env={google:{maps:api},fetch:async path=>{
  if(path==='/api/public/maps-config')return {ok:true,json:async()=>({key:'AIza'+'a'.repeat(35),properties:points})};
  if(path.startsWith('/api/public/cbd-preview?')){
   const from=points[new URL(path,'https://sakanlodge.test').searchParams.get('suburb')];
   const shape=encodeFixture([from,{lat:-34.932,lng:138.58},{lat:-34.9285,lng:138.6007}]);
   return {ok:true,json:async()=>({shape,distanceMeters:8400})};
  }
  return {ok:false};
 },IntersectionObserver:class{observe(){}}};
 const context={module:{exports:{}},URLSearchParams,setTimeout,clearTimeout,...env};
 context.globalThis=context;doc.head={appendChild(){context.sakanMapsLoaded();}};
 vm.runInNewContext(mapScript,context);
 const controllers=context.module.exports.initSuburbMaps(doc);
 await Promise.all(controllers.map(c=>c.select('CBD route')));
 assert.equal(draws.length,3);
 for(const {dom} of cards){
  assert.match(dom['[data-map-status]'].textContent,/Indicative drive to Adelaide CBD/);
  assert.equal(dom['[data-map-retry]'].hidden,true);
  const results=dom['[data-map-results]'];
  assert.equal(results.items[1].items[0].href,'https://www.openstreetmap.org/copyright');
  assert.equal(results.previous.hidden,false);
 }
});
