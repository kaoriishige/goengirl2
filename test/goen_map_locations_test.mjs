import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {citiesFor,validAddressResults,findAddress} from "../goen-map/locations.mjs";
const rows=JSON.parse(fs.readFileSync("goen-map/data/cities.json")).municipalities;
test("GSI cities include distinct municipalities and wards across all supported prefectures",()=>{for(const pref of ["東京都","栃木県","宮城県","青森県","福島県"]){assert.ok(citiesFor(rows,pref).length>10);assert.ok(citiesFor(rows,pref).every(c=>c.prefecture===pref));}assert.ok(citiesFor(rows,"栃木県").some(c=>c.name==="那須町"));assert.ok(citiesFor(rows,"宮城県").some(c=>c.name.includes("仙台市")));assert.deepEqual(citiesFor(rows,""),[]);});
test("address lookup validates points and titles and deduplicates candidates",()=>{const f={geometry:{type:"Point",coordinates:[140.045959,36.961594]},properties:{title:"那須塩原市共墾社"}};assert.equal(validAddressResults([f,f,{geometry:{type:"Point",coordinates:[0,0]},properties:{title:"bad"}},{}]).length,1);});
test("address search encodes text, accepts usable response, and rejects bad HTTP",async()=>{let url;const result=await findAddress("栃木県那須塩原市",{fetcher:async u=>{url=u;return new Response(JSON.stringify([{geometry:{type:"Point",coordinates:[140,37]},properties:{title:"那須塩原市"}}]));}});assert.ok(url.includes(encodeURIComponent("栃木県那須塩原市")));assert.equal(result.length,1);await assert.rejects(findAddress("栃木",{fetcher:async()=>new Response("",{status:503})}));await assert.rejects(findAddress(""));});
