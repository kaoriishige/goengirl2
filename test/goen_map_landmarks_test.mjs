import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {selectFacilities, areaBounds, facilityLabels} from "../goen-map/landmarks.mjs";
const places=JSON.parse(fs.readFileSync("goen-map/data/landmarks.geojson")),areas=JSON.parse(fs.readFileSync("goen-map/data/municipalities.geojson"));
test("three real municipalities, unique IDs, valid coordinates, explicit non-check-in content",()=>{
 assert.equal(areas.features.length,3);assert.equal(new Set(places.features.map(f=>f.properties.id)).size,places.features.length);
 for(const city of ["那須塩原市","大田原市","那須町"]){const rows=selectFacilities(places.features,{municipality:city});assert.ok(rows.length>100);const [min,max]=areaBounds(areas.features,city);for(const f of rows){const [x,y]=f.geometry.coordinates;assert.ok(x>=min[0]&&x<=max[0]&&y>=min[1]&&y<=max[1]);assert.equal(f.properties.checkinEnabled,false);assert.equal(f.properties.kind,"landmark");assert.ok(facilityLabels[f.properties.category]);assert.equal(f.properties.points,undefined);assert.equal(f.properties.storeId,undefined);}}
});
test("public facilities respect city, category, store type, prefecture and name search",()=>{
 assert.equal(selectFacilities(places.features,{type:"panel"}).length,0);assert.equal(selectFacilities(places.features,{region:"福島県"}).length,0);
 const rows=selectFacilities(places.features,{q:"那須どうぶつ王国",type:"landmark",region:"栃木県",municipality:"那須町"});assert.equal(rows.length,1);
 assert.ok(selectFacilities(places.features,{category:"図書館"}).every(f=>f.properties.category==="library"));
 assert.equal(selectFacilities(places.features,{municipality:"大田原市",q:"那須どうぶつ王国"}).length,0);
});
test("facility attribution and source metadata are retained",()=>{assert.equal(places.metadata.license,"ODbL-1.0");assert.ok(places.metadata.licenseUrl.startsWith("https://www.openstreetmap.org/"));assert.ok(areas.features.every(f=>f.properties.source.startsWith("https://geoshape.ex.nii.ac.jp/")));});
