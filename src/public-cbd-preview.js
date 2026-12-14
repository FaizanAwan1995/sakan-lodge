import {publicMapProperties} from './public-map-config.js';

const suburbs=new Set(['fulham','clapham','oaklands-park']);

/** Publish only a bounded, independently calculated preview for the current public pin. */
export function publicCbdPreview(env,slug){
 if(!suburbs.has(slug))return null;
 const pin=publicMapProperties(env.PUBLIC_PROPERTY_MAP_POINTS)[slug];
 if(!pin)return null;
 let route;
 try{route=JSON.parse(env.PUBLIC_CBD_ROUTE_PREVIEWS || '{}')[slug];}catch{return null;}
 if(!route||Math.abs(route.origin?.lat-pin.lat)>1e-6||Math.abs(route.origin?.lng-pin.lng)>1e-6
  ||!Number.isFinite(route.origin?.lat)||!Number.isFinite(route.origin?.lng))return null;
 const {shape,distanceMeters}=route;
 if(typeof shape!=='string'||!/^[?-~]{8,3000}$/.test(shape)
  ||!Number.isInteger(distanceMeters)||distanceMeters<1000||distanceMeters>30000)return null;
 return {shape,distanceMeters};
}
