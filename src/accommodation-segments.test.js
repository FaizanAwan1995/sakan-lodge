import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePublicSite,renderListing} from './public-site.js';
import {renderSegmentPage,renderSegmentChoices} from './accommodation-segments.js';
import fs from 'node:fs';
test('each accommodation path renders without depending on database availability',async()=>{
 for(const key of ['men','women','couples']){
  const response=await handlePublicSite(new Request(`https://sakanlodge.com/accommodation/${key}/`),{});
  assert.equal(response.status,200);const body=await response.text();assert.ok(body.includes(`data-stay-segment="${key}"`));assert.ok(body.includes(`rel="canonical" href="https://sakanlodge.com/accommodation/${key}/"`));
  for(const contact of ['https://wa.me/61426721787','https://m.me/SakanLodge','tel:+61426721787','mailto:sakanlodges@gmail.com','data-audience-enquiry'])assert.ok(body.includes(contact));
  const redirect=await handlePublicSite(new Request(`https://sakanlodge.com/accommodation/${key}`),{});assert.equal(redirect.status,308);
  assert.equal((await handlePublicSite(new Request(`https://sakanlodge.com/accommodation/${key}/`,{method:'POST'}),{})).status,405);
 }
});
test('women are directed to Fulham with the transition explicit; couples suitability is not assumed',()=>{
 const women=renderSegmentPage('women'),men=renderSegmentPage('men'),couples=renderSegmentPage('couples');
 assert.ok(women.includes('href="/locations/fulham/#available-heading"'));assert.ok(!women.includes('href="/locations/clapham/#available-heading"'));assert.ok(women.includes('transitioning the household'));assert.ok(!men.includes('href="/locations/fulham/#available-heading"'));assert.ok(couples.includes('Sakan Fulham · Granny flat'));assert.ok(!couples.includes('data-suburb-map="clapham"'));assert.ok(!couples.includes('data-suburb-map="oaklands-park"'));assert.ok(couples.includes('Apply / Reserve Granny Flat'));assert.equal(renderSegmentPage('unknown'),'');
 assert.ok(fs.readFileSync(new URL('../public/landing.html',import.meta.url),'utf8').includes(renderSegmentChoices()));
});
test('Fulham listing keeps the existing booking form and shows household transition notice',async()=>{
 const cat={properties:[{id:'p',suburb:'Fulham',slug:'sakan-fulham',name:'Sakan Fulham',photos:[],amenities:[]}],rooms:[{id:'r',property_id:'p',slug:'room-1',title:'Room 1',capacity:1,photos:[],amenities:[]}]};
 const body=await renderListing({kind:'room',suburb:'fulham',property:'sakan-fulham',room:'room-1'},cat,{}).text();assert.ok(body.includes('transitioning to female-only'));assert.ok(body.includes('id="reservation-form"'));assert.ok(body.includes('id="check-availability"'));
});

test('segment maps match their suburbs and link straight to available rooms',()=>{
 for(const [key,slugs] of Object.entries({women:['fulham'],men:['clapham','oaklands-park'],couples:['fulham']})){
  const body=renderSegmentPage(key);assert.equal((body.match(/data-suburb-map=/g)||[]).length,slugs.length);
  for(const slug of slugs){assert.ok(body.includes(`data-suburb-map="${slug}"`));if(key!=='couples')assert.ok(body.includes(`href="/locations/${slug}/#available-heading"`));}
  assert.equal((body.match(/data-map-view=/g)||[]).length,slugs.length*5);assert.ok(body.indexOf('id="stay-rooms"')<body.indexOf('class="stay-values"'));if(key==='couples')assert.ok(body.includes('/rooms/granny-flat/#reservation-form'));else assert.ok(body.includes('data-enquiry-location='));
 }
});

test('couples search metadata describes the Fulham offer on the existing canonical route', async () => {
 const response=await handlePublicSite(new Request('https://sakanlodge.com/accommodation/couples/'),{});
 const body=await response.text();
 assert.match(body, /<title>Granny Flat for Rent in Fulham \| \$500\/week, Bills Included \| SAKAN Lodge<\/title>/);
 assert.match(body, /rel="canonical" href="https:\/\/sakanlodge.com\/accommodation\/couples\/"/);
 assert.match(body, /alt="Fulham granny flat kitchen with refrigerator, cooktop and cupboards"/);
 assert.match(body, /alt="Fulham granny flat bathroom with shower, vanity and washing machine"/);
 assert.doesNotMatch(body, /alt="SAKAN Lodge couples accommodation photo/);
});

test('Fulham suburb page exposes the couples offer and links to photos and the existing enquiry route', async () => {
 const body=await renderListing({kind:'location',suburb:'fulham'},{properties:[],rooms:[]},{}).text();
 assert.match(body, /Granny flat for rent in Fulham for couples/);
 assert.match(body, /\$500 per week for a couple, bills included/);
 assert.doesNotMatch(body, /11 November 2026|2026-11-11/i);
 assert.match(body, /href="\/accommodation\/couples\/"/);
 assert.match(body, /href="\/enquire\?audience=couples&amp;location=Fulham"/);
});
