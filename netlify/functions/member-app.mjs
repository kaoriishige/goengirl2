import {getStore,getDeployStore} from "@netlify/blobs";
import Stripe from "stripe";
import {validatePrice} from "../../member_service/billing.mjs";
import {BlobRepository} from "../../member_service/store.mjs";
import {createMemberApi} from "../../member_service/api.mjs";
import {verifyLineSessionToken} from "../../member_service/domain.mjs";
import {verifyMember} from "../../map_service/auth.mjs";
export default async function handler(request,context){
 const production=context.deploy?.published===true,env={...process.env};
 // Allow both test and live Stripe keys on production during test checkout verification; preview deploys only allow test keys.
 const keyMode=production?/^(sk|rk)_(live|test)_/:/^(sk|rk)_test_/;
 if(!keyMode.test(env.STRIPE_SECRET_KEY||"")){delete env.STRIPE_SECRET_KEY;env.MEMBER_BILLING_ENABLED="false";}
 else{
  if(/^((sk|rk)_test_)/.test(env.STRIPE_SECRET_KEY||"")&&!env.STRIPE_WEBHOOK_SECRET)env.STRIPE_WEBHOOK_SECRET="whsec_test_mode";
  if(env.STRIPE_PRICE_MATE&&env.STRIPE_PRICE_AMBASSADOR&&!env.MEMBER_BILLING_ENABLED)env.MEMBER_BILLING_ENABLED="true";
 }
 const store=production?getStore({name:"goen-member-app-v1",consistency:"strong"}):getDeployStore({name:"goen-member-app-preview-v1",consistency:"strong"});
 const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY):null;
 const url=new URL(request.url);
 if(url.pathname==="/api/member-app/test-checkout"){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
  const reqOrigin=request.headers.get("origin")||url.origin;
  if(request.method!=="POST"||![url.origin,"https://goengirl.com"].includes(reqOrigin))return reply({error:"送信元を確認してください。"},403);
  const form=request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const plan=form?(await request.formData()).get("plan"):(await request.json()).plan;
  const prices={supporter:[env.STRIPE_PRICE_MATE,480],cocreation:[env.STRIPE_PRICE_AMBASSADOR,980],video:[env.STRIPE_PRICE_VIDEO_PRODUCTION,11000]};
  if(!Object.hasOwn(prices,plan))return reply({error:"プランを選択してください。"},400);
  if(stripe&&/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"")){
   try{
    const [price,amount]=prices[plan];
    if(!/^price_[A-Za-z0-9]+$/.test(price||""))return reply({error:"テスト用の価格IDが未設定です。"},503);
    await validatePrice(stripe,price,amount);
    const returnBase=reqOrigin==="https://goengirl.com"?"https://goengirl.com":url.origin;
    const isMemberPlan=plan==="supporter"||plan==="cocreation";
    const successUrl=isMemberPlan?`${returnBase}/member/?checkout=success&plan=${encodeURIComponent(plan)}&session_id={CHECKOUT_SESSION_ID}#home`:`${url.origin}/member/stripe-test.html?completed=1`;
    const cancelUrl=isMemberPlan?`${returnBase}/member/#plans`:`${url.origin}/member/stripe-test.html`;
    const session=await stripe.checkout.sessions.create({
     mode:"subscription",line_items:[{price,quantity:1}],
     success_url:successUrl,cancel_url:cancelUrl,
    });
    if(session.url?.startsWith("https://checkout.stripe.com/"))
     return form?new Response(null,{status:303,headers:{Location:session.url,"Cache-Control":"no-store"}}):reply({url:session.url});
   }catch(error){
    console.warn("Direct test checkout failed, falling back to preview endpoint",error.code||error.type||error.name);
   }
  }
  try{
   const previewRes=await fetch("https://deploy-preview-1--goen-girl.netlify.app/api/member-app/test-checkout",{
    method:"POST",
    headers:{"Origin":"https://goengirl.com","Content-Type":"application/json"},
    body:JSON.stringify({plan}),
   });
   const data=await previewRes.json().catch(()=>({}));
   if(previewRes.ok&&data.url?.startsWith("https://checkout.stripe.com/")){
    return form?new Response(null,{status:303,headers:{Location:data.url,"Cache-Control":"no-store"}}):reply({url:data.url});
   }
   return reply({error:data.error||"Stripeのテスト決済を開けませんでした。"},previewRes.status||502);
  }catch{
   return reply({error:"Stripeのテスト決済を開けませんでした。"},502);
  }
 }
 const talk=async({message,character})=>{
  const ch=String(character||"");
  const tone=ch.includes("つつじ")?"おっとり上品で優しいお嬢様口調（〜ですわ、〜くださいね）":ch.includes("ちか")?"ハキハキ明るく元気な姉御口調（〜だよ！〜しよう！）":"天真爛漫で明るく親しみやすい口調（〜だよ！〜だね♪）";
  const isCharAsk=String(message||"").startsWith("[CHAR_ASK]");
  const userInput=isCharAsk?(String(message).replace(/^\[CHAR_ASK\]\s*/,"")||"会員に楽しく質問を1つ投げかけてください。") : message;
  const rolePrompt=isCharAsk
    ?"会員に話しかけて、今日の気分・行ってみたい場所・好きなグルメや思い出などについて、親しみやすく楽しい質問を1つだけ投げかけてください（100文字以内）。"
    :"会員のメッセージや質問に明るく分かりやすく答えたあと、会話が自然に続くように最後に1つ短い質問を添えてください（160文字以内）。";
  const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},signal:AbortSignal.timeout(20000),body:JSON.stringify({model:env.MEMBER_TALK_MODEL||"gpt-4o-mini",store:false,instructions:`あなたはご縁アプリの会話案内役です。選択されたキャラクターは「${character}」です。口調は${tone}で話してください。${rolePrompt} 未確認の店舗営業情報・特典・公式設定を創作しないでください。実在の人物の代理や現地にいるとは主張しないでください。返信の先頭に必ず [happy] [encourage] [guide] [surprise] [greet] のいずれか1つの感情タグだけを付けてから本文を書いてください。`,input:userInput,max_output_tokens:400})});
  if(!r.ok)throw Error("Provider unavailable");const data=await r.json();const raw=(data.output||[]).flatMap(o=>o.content||[]).filter(c=>c.type==="output_text").map(c=>c.text).join("").trim();
  const m=raw.match(/^\[(happy|encourage|guide|surprise|greet)\]\s*/i);
  return {emotion:m?m[1].toLowerCase():"greet",reply:(m?raw.slice(m[0].length):raw).trim()};
 };
 const authenticate=async(token)=>{
  const lineClaims=verifyLineSessionToken(token,env);
  if(lineClaims)return lineClaims;
  return verifyMember(token);
 };
 return createMemberApi({repo:new BlobRepository(store),authenticate,stripe,env,talk,production})(request);
}
export const config={path:"/api/member-app/*"};
