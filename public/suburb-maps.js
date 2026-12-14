(function(root){
 'use strict';
 const types={Transport:['bus_stop','bus_station','train_station','light_rail_station','transit_station'],Groceries:['supermarket','grocery_store'],Parks:['park','national_park']};
 // One SDK load per page, and one request per category per suburb per visit.
 // Session-only results are never persisted or shared between visitors.
 let sdkPromise,boundariesPromise;
 const cbd={lat:-34.9285,lng:138.6007},cbdLabel='Adelaide CBD',cbdView='CBD route';
 function cbdDirectionsUrl(origin,suburb){
  const from=Number.isFinite(origin?.lat)&&Number.isFinite(origin?.lng)
   ? `${origin.lat},${origin.lng}` : `${suburb}, South Australia, Australia`;
  return 'https://www.google.com/maps/dir/?'+new URLSearchParams({
   api:'1',origin:from,destination:`${cbd.lat},${cbd.lng}`,travelmode:'driving',
  });
 }
 async function loadCbdRoute(api,origin){
  const {Route}=await api.importLibrary('routes');
  const response=await Route.computeRoutes({origin,destination:cbd,travelMode:'DRIVING',fields:['path','distanceMeters','durationMillis','warnings']});
  const route=response.routes?.[0];
  if(!Array.isArray(route?.path)||route.path.length<2)throw new Error('no-route');
  return route;
 }
 // The secondary preview comes from this site, not from a second client-side maps API.
 // Valhalla writes coordinates using encoded-polyline precision 6.
 function decodePreview(encoded){
  if(typeof encoded!=='string'||encoded.length>3000)throw new Error('preview-shape');
  const points=[];let index=0,lat=0,lng=0;
  function next(){
   let value=0,shift=0,part;
   do{
    if(index>=encoded.length||shift>25)throw new Error('preview-shape');
    part=encoded.charCodeAt(index++)-63;if(part<0||part>63)throw new Error('preview-shape');
    value|=(part&31)<<shift;shift+=5;
   }while(part>=32);
   return value&1?~(value>>1):value>>1;
  }
  while(index<encoded.length){
   lat+=next();lng+=next();const point={lat:lat/1e6,lng:lng/1e6};
   if(point.lat< -35.2||point.lat> -34.7||point.lng<138.35||point.lng>138.8)throw new Error('preview-region');
   points.push(point);
  }
  if(points.length<3)throw new Error('preview-shape');
  return points;
 }
 async function getCbdPreview(suburb,origin){
  const response=await root.fetch('/api/public/cbd-preview?'+new URLSearchParams({suburb}),{credentials:'same-origin'});
  if(!response.ok)throw new Error('preview-unavailable');
  const {shape,distanceMeters}=await response.json();
  const path=decodePreview(shape);
  const near=(a,b)=>Math.abs(a.lat-b.lat)<=.0015&&Math.abs(a.lng-b.lng)<=.0015;
  if(!near(path[0],origin)||!near(path[path.length-1],cbd)||!Number.isFinite(distanceMeters))throw new Error('preview-endpoints');
  return {path,distanceMeters,indicative:true};
 }
 async function resilientCbdRoute(api,origin,suburb,{liveMs=6500,previewMs=3500}={}){
  try{return await deadline(loadCbdRoute(api,origin),liveMs);}
  catch{return deadline(getCbdPreview(suburb,origin),previewMs);}
 }
 function routeSummary(route){
  const details=[];
  if(Number.isFinite(route.distanceMeters)&&route.distanceMeters>0)details.push(`${(route.distanceMeters/1000).toFixed(1)} km`);
  if(Number.isFinite(route.durationMillis)&&route.durationMillis>0)details.push(`approximately ${Math.max(1,Math.round(route.durationMillis/60000))} min`);
  const prefix=route.indicative?'Indicative drive to':'Driving to';
  return details.length?`${prefix} ${cbdLabel}: ${details.join(' · ')}.`:`Driving route to ${cbdLabel} shown on the map.`;
 }
 function loadBoundaries(){if(!boundariesPromise)boundariesPromise=deadline(root.fetch('/suburb-boundaries.geojson')).then(response=>{if(!response.ok)throw new Error('boundary');return response.json();}).catch(error=>{boundariesPromise=null;throw error;});return boundariesPromise;}
 function suburbBoundary(collection,name){return collection?.features?.find(feature=>feature.properties?.suburb===name.toUpperCase()&&feature.geometry?.type==='Polygon') || null;}
 function deadline(promise,ms=18000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=root.setTimeout(()=>reject(new Error('timeout')),ms);})]).finally(()=>root.clearTimeout(timer));}
 function loadGoogle(doc){
  if(sdkPromise)return sdkPromise;
  sdkPromise=(async()=>{
   const response=await deadline(root.fetch('/api/public/maps-config',{credentials:'same-origin',cache:'no-store'}));
   if(!response.ok)throw new Error('configuration');
   const config=await response.json();if(!/^AIza[\w-]{30,50}$/.test(config.key || ''))throw new Error('configuration');
   await deadline(new Promise((resolve,reject)=>{
    const script=doc.createElement('script');script.async=true;
    root.sakanMapsLoaded=()=>{delete root.sakanMapsLoaded;resolve();};
    root.gm_authFailure=()=>{doc.dispatchEvent(new root.Event('sakan-map-auth-error'));reject(new Error('authentication'));};
    script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key:config.key,v:'weekly',loading:'async',callback:'sakanMapsLoaded',language:'en',region:'AU'});
    script.onerror=()=>{script.remove();reject(new Error('connection'));};doc.head.appendChild(script);
   }));
   return {api:root.google.maps,properties:config.properties || {}};
  })().catch(error=>{sdkPromise=null;throw error;});return sdkPromise;
 }
 function createViewController(adapter){
  let sequence=0;const pending=new Map();
  async function request(view){
   if(!pending.has(view)){
    const task=Promise.resolve().then(()=>view===cbdView?adapter.route():adapter.nearby(view));pending.set(view,task);
    task.catch(()=>{if(pending.get(view)===task)pending.delete(view);});
   }return pending.get(view);
  }
  return {async select(view){
   if(view!=='Overview'&&view!==cbdView&&!types[view])return;
   const current=++sequence;adapter.loading(view);
   try{await adapter.load();if(current!==sequence)return;
    const data=view==='Overview'?null:await request(view);
    if(current!==sequence)return;adapter.paint(view,data);
   }catch(error){if(current===sequence)adapter.error(view,error);}
  }};
 }
 function initSuburbMaps(doc){
  const panels=[...doc.querySelectorAll('[data-suburb-map]')],visible=new Set(),controllers=[];
  const text=(tag,value)=>{const e=doc.createElement(tag);e.textContent=value;return e;};
  for(const panel of panels){
   if(panel.dataset.mapEnhanced)continue;panel.dataset.mapEnhanced='true';
   const canvas=panel.querySelector('[data-map-canvas]'),status=panel.querySelector('[data-map-status]'),results=panel.querySelector('[data-map-results]'),retry=panel.querySelector('[data-map-retry]'),buttons=[...panel.querySelectorAll('[data-map-view]')];
   if(!canvas)continue;
   const name=panel.dataset.suburbName,center=JSON.parse(panel.dataset.mapCenter),property=JSON.parse(panel.dataset.mapProperty);
   function houseLabel(){const label=text('span','');label.className='sakan-house-label';const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:'18',height:'18',focusable:'false',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z');svg.appendChild(path);label.append(svg,text('strong',property.name));return label;}
   const toolsPanel=panel.querySelector('[data-map-tools]'),toolsToggle=panel.querySelector('[data-map-tools-toggle]');
   function setToolsOpen(open){if(!toolsPanel||!toolsToggle)return;toolsPanel.hidden=!open;toolsToggle.setAttribute('aria-expanded',String(open));}
   toolsToggle?.addEventListener('click',()=>setToolsOpen(toolsPanel.hidden));
   toolsPanel?.addEventListener('keydown',event=>{if(event.key==='Escape'){setToolsOpen(false);toolsToggle.focus();}});
   let origin;
   let api,map,info,Polyline,initializing,boundaryPoints=[],overlays=[],lastView='Overview',failed=false;
   // Keep a plain Maps link independent of the preview API and its credentials.
   const directionsLink=text('a','Open CBD directions in Google Maps');
   const directionsHint=text('span','');
   const directions=text('p','');directions.className='suburb-map-directions';directions.hidden=true;
   directionsLink.target='_blank';directionsLink.rel='noopener noreferrer';
   directions.append(directionsLink,directionsHint);results.before(directions);
   function setDirections(view){
    directions.hidden=view!==cbdView;
    if(directions.hidden)return;
    directionsLink.href=cbdDirectionsUrl(origin,name);
    directionsHint.textContent=origin?'':` (from ${name})`;
   }
   function setStatus(value){status.textContent=value;}
   function clear(){info?.close();for(const overlay of overlays)overlay.setMap(null);overlays=[];results.replaceChildren();}
   function boundsFor(points){const bounds=new api.LatLngBounds();bounds.extend(origin);for(const point of points)bounds.extend(point);map.fitBounds(bounds,36);}
   function showPlace(place){map.moveCamera({center:place.location,zoom:16});const content=text('div','');content.append(text('strong',place.displayName || 'Nearby place'),text('p',place.formattedAddress || ''));info.setContent(content);info.setPosition(place.location);info.open({map,shouldFocus:false});}
   function markerRadius(point,pixels){return pixels*156543.03392*Math.cos(point.lat*Math.PI/180)/Math.pow(2,map.getZoom());}
   function dot(point,title,color='#173d32',pixels=8){const literal=typeof point.lat==='function'?{lat:point.lat(),lng:point.lng()}:point;const circle=new api.Circle({map,center:point,radius:markerRadius(literal,pixels),strokeColor:'#fff',strokeWeight:2,fillColor:color,fillOpacity:.95});circle.sakanMarker={point:literal,pixels};if(title)circle.addListener('click',()=>{info.setContent(text('strong',title));info.setPosition(point);info.open({map,shouldFocus:false});});overlays.push(circle);return circle;}
   async function load(){
    if(map)return;if(initializing)return initializing;
    initializing=(async()=>{
     const config=await loadGoogle(doc);api=config.api;origin=config.properties[panel.dataset.suburbMap];if(!origin)throw new Error('property-configuration');const {Map:GoogleMap,InfoWindow,Polyline:GooglePolyline}=await api.importLibrary('maps');Polyline=GooglePolyline;
     canvas.replaceChildren();
     map=new GoogleMap(canvas,{center,zoom:14,minZoom:10,maxZoom:18,mapTypeId:'hybrid',renderingType:'RASTER',gestureHandling:'greedy',tilt:0,streetViewControl:false,mapTypeControl:false,rotateControl:false,fullscreenControl:true,zoomControl:true,clickableIcons:false});
     info=new InfoWindow();
     // Keep the verified house pin independent of transient nearby/route overlays.
     class HousePin extends api.OverlayView {
      onAdd(){this.element=text('button','');this.element.appendChild(houseLabel());this.element.type='button';this.element.className='sakan-property-pin';this.element.setAttribute('aria-label',property.name+' property location');this.element.addEventListener('click',()=>{info.setContent(houseLabel());info.setPosition(origin);info.open({map,shouldFocus:false});});this.getPanes().overlayMouseTarget.appendChild(this.element);api.OverlayView.preventMapHitsAndGesturesFrom(this.element);}
      draw(){const position=this.getProjection().fromLatLngToDivPixel(new api.LatLng(origin));if(position&&this.element){this.element.style.left=position.x+'px';this.element.style.top=position.y+'px';}}
      onRemove(){this.element?.remove();}
     }
     const housePin=new HousePin();housePin.setMap(map);

     // Boundary data is a small first-party asset, independent of Places/API quotas.
     void loadBoundaries().then(collection=>{
      const feature=suburbBoundary(collection,name);if(!feature)return;
      map.data.addGeoJson({type:'FeatureCollection',features:[feature]});
      map.data.setStyle({strokeColor:'#f6c85f',strokeOpacity:1,strokeWeight:3,fillColor:'#f6c85f',fillOpacity:.12,clickable:false,zIndex:1});
      boundaryPoints=feature.geometry.coordinates[0].map(([lng,lat])=>({lat,lng}));
      const legend=panel.querySelector('[data-map-boundary]');if(legend){legend.hidden=false;legend.textContent=`Gold outline: ${name} suburb`;}
      if(lastView==='Overview')boundsFor(boundaryPoints,14);
     }).catch(()=>{const legend=panel.querySelector('[data-map-boundary]');if(legend){legend.hidden=false;legend.textContent='Suburb outline unavailable. The map is still interactive.';}});

     map.addListener('zoom_changed',()=>{for(const overlay of overlays){const marker=overlay.sakanMarker;if(marker)overlay.setRadius(markerRadius(marker.point,marker.pixels));}});
     await deadline(new Promise(resolve=>api.event.addListenerOnce(map,'tilesloaded',resolve)));
    })().catch(error=>{map=null;initializing=null;throw error;});return initializing;
   }
   const controller=createViewController({load,
    loading(view){lastView=view;failed=false;retry.hidden=true;setDirections(view);panel.setAttribute('aria-busy','true');buttons.forEach(b=>b.toggleAttribute('data-map-pending',b.dataset.mapView===view));setStatus(view==='Overview'?`Loading ${name} satellite map…`:`Finding ${view===cbdView?'a driving route to Adelaide CBD':view.toLowerCase()+' near '+name}…`);},
    async nearby(view){const {Place,SearchNearbyRankPreference}=await api.importLibrary('places');const response=await deadline(Place.searchNearby({fields:['displayName','location','formattedAddress','attributions'],locationRestriction:{center:origin,radius:2500},includedTypes:types[view],rankPreference:SearchNearbyRankPreference.DISTANCE,maxResultCount:6}));return response.places || [];},
    async route(){if(lastView===cbdView)setDirections(cbdView);return resilientCbdRoute(api,origin,panel.dataset.suburbMap);},
    paint(view,data){
     clear();panel.removeAttribute('aria-busy');buttons.forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.mapView===view));b.removeAttribute('data-map-pending');});

     if(view==='Overview'){if(boundaryPoints.length)boundsFor(boundaryPoints,14);else{map.setCenter(center);map.setZoom(14);}setStatus(`Explore ${name} in satellite view.`);return;}
     if(view===cbdView){
      setDirections(view);
      const path=data.path.map(point=>({lat:point.lat,lng:point.lng}));
      overlays.push(new (Polyline || api.Polyline)({map,path,strokeColor:'#2769c9',strokeOpacity:1,strokeWeight:5}));
      boundsFor(path);dot(cbd,cbdLabel,'#2769c9',10);
      setStatus(routeSummary(data));
      if(data.indicative){
       const credits=text('p','Road data: '),link=text('a','© OpenStreetMap contributors');
       link.href='https://www.openstreetmap.org/copyright';link.target='_blank';link.rel='noopener noreferrer';credits.append(link);
       results.append(text('p','Typical route from the marked house. For live travel times and directions, use Google Maps.'),credits);
      }else results.append(text('p','Indicative driving route from the marked house. Travel time varies.'));
      for(const warning of data.warnings || [])results.append(text('p',warning));return;
     }
     const places=data.filter(p=>p.location);setStatus(places.length?`${places.length} ${view.toLowerCase()} places near ${name}. Tap a place to locate it.`:`No ${view.toLowerCase()} places found within 2.5 km. Try another category.`);
     if(!places.length){map.setCenter(center);map.setZoom(14);return;}
     boundsFor(places.map(p=>p.location));const list=doc.createElement('ul');
     for(const place of places){const circle=dot(place.location,place.displayName);circle.addListener('click',()=>showPlace(place));const item=doc.createElement('li'),button=text('button',place.displayName || 'Nearby place');button.type='button';button.addEventListener('click',()=>showPlace(place));item.append(button,text('small',place.formattedAddress || ''));
      for(const attribution of place.attributions || []){const note=text('small',''),label=text('a',attribution.provider || '');if(/^https:\/\//.test(attribution.providerURI || '')){label.href=attribution.providerURI;label.target='_blank';label.rel='noopener noreferrer';}note.append(label);if(label.textContent)item.append(note);}list.append(item);
     }results.append(list);
    },
    error(view){setToolsOpen(true);failed=true;panel.removeAttribute('aria-busy');buttons.forEach(b=>b.removeAttribute('data-map-pending'));retry.hidden=false;
     if(view===cbdView){clear();setDirections(view);buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapView===view)));
      setStatus('The route preview is unavailable. You can still get directions in Google Maps.');return;}
     setStatus(map?`Couldn’t load ${view.toLowerCase()}. Your map is still available. Try again.`:'The map couldn’t load. Check your connection and try again.');}
   });
   for(const button of buttons)button.addEventListener('click',()=>{void controller.select(button.dataset.mapView);});
   panel.querySelector('[data-map-property-focus]')?.addEventListener('click',()=>{void load().then(()=>{lastView='Property';map.moveCamera({center:origin,zoom:16});info.setContent(houseLabel());info.setPosition(origin);info.open({map,shouldFocus:false});}).catch(()=>controller.select('Overview'));});
   retry.addEventListener('click',()=>{void controller.select(lastView);});
   doc.addEventListener('sakan-map-auth-error',()=>{setToolsOpen(true);failed=true;setStatus(lastView===cbdView?'The route preview is unavailable. You can still get directions in Google Maps.':'The map is temporarily unavailable. Please try again later.');retry.hidden=false;});
   if(root.IntersectionObserver){const observer=new root.IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){visible.add(panel);if(!initializing&&!failed)void controller.select('Overview');}else visible.delete(panel);}doc.body?.classList.toggle('suburb-map-in-view',visible.size>0);},{threshold:.05});observer.observe(panel);}else void controller.select('Overview');
   controllers.push(controller);
  }return controllers;
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={initSuburbMaps,createViewController,suburbBoundary,cbdDirectionsUrl,loadCbdRoute,routeSummary,resilientCbdRoute};
 root.initSakanSuburbMaps=initSuburbMaps;
 if(root.document){if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',()=>initSuburbMaps(root.document),{once:true});else initSuburbMaps(root.document);}
})(typeof window!=='undefined'?window:globalThis);
