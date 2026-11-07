import {test} from "node:test";import assert from "node:assert/strict";import {distanceMeters,isWalking} from "../goen-map/walker.mjs";
const a={latitude:36.96,longitude:139.98,accuracy:10,speed:null};
test("walker ignores stationary GPS jitter and inaccurate/stale fixes",()=>{assert.equal(isWalking(a,{...a,latitude:36.96001},2),false);assert.equal(isWalking(a,{...a,latitude:36.961,accuracy:150},2),false);assert.equal(isWalking(a,{...a,latitude:36.961},120),false);assert.equal(isWalking(undefined,a,1),false);});
test("walker detects reliable walking speed or meaningful displacement",()=>{assert.ok(distanceMeters(a,{...a,latitude:36.961})>100);assert.equal(isWalking(a,{...a,speed:1.1},2),true);assert.equal(isWalking(a,{...a,latitude:36.9601},8),true);});
