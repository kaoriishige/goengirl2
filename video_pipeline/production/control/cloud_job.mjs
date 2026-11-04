import {environmentStore} from './server.mjs';
import {runJob} from './worker.mjs';
const id=process.env.PRODUCTION_JOB_ID,action=process.env.PRODUCTION_JOB_ACTION;if(!/^[a-f0-9]{24}$/.test(id||'')||!['prepare','generate'].includes(action))throw Error('Cloud job id/action is invalid');
await runJob(environmentStore(),id,{action});
