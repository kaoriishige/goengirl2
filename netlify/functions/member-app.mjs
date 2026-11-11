import {getStore,getDeployStore} from "@netlify/blobs";
import Stripe from "stripe";
import {BlobRepository} from "../../member_service/store.mjs";
import {createMemberApi} from "../../member_service/api.mjs";
import {verifyLineSessionToken} from "../../member_service/domain.mjs";
import {verifyMember} from "../../map_service/auth.mjs";
export default async function handler(request,context){
 const production=context.deploy?.published===true,env={...process.env};
 // A review deploy must never charge through an inherited live Stripe key.
 const keyMode=production?/^(sk|rk)_live_/:/^(sk|rk)_test_/;
 if(!keyMode.test(env.STRIPE_SECRET_KEY||"")){delete env.STRIPE_SECRET_KEY;env.MEMBER_BILLING_ENABLED="false";}
 const store=production?getStore({name:"goen-member-app-v1",consistency:"strong"}):getDeployStore({name:"goen-member-app-preview-v1",consistency:"strong"});
 const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY):null;
 const talk=async({message,character})=>{
  const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},signal:AbortSignal.timeout(20000),body:JSON.stringify({model:env.MEMBER_TALK_MODEL||"gpt-4o-mini",store:false,instructions:`あなたはご縁アプリの会話案内役です。選択されたキャラクター名は「${character}」です。明るく丁寧な日本語で180文字程度の短い返答をします。未確認の店舗営業情報・特典・公式設定を創作しないでください。実在の人物の代理や現地にいるとは主張しないでください。`,input:message,max_output_tokens:400})});
  if(!r.ok)throw Error("Provider unavailable");const data=await r.json();return (data.output||[]).flatMap(o=>o.content||[]).filter(c=>c.type==="output_text").map(c=>c.text).join("");
 };
 const authenticate=async(token)=>{
  const lineClaims=verifyLineSessionToken(token,env);
  if(lineClaims)return lineClaims;
  return verifyMember(token);
 };
 return createMemberApi({repo:new BlobRepository(store),authenticate,stripe,env,talk,production})(request);
}
export const config={path:"/api/member-app/*"};
