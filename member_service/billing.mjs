import {createHash,randomUUID} from "node:crypto";
import {userKey} from "./store.mjs";
import {PLANS,currentPlan,formatMemberId,fail} from "./domain.mjs";
const priceId=(env,plan)=>plan==="supporter"?env.STRIPE_PRICE_MATE:plan==="cocreation"?env.STRIPE_PRICE_AMBASSADOR:null;
export function billingReady(env){return !!(env.STRIPE_SECRET_KEY&&env.STRIPE_WEBHOOK_SECRET&&env.STRIPE_PRICE_MATE&&env.STRIPE_PRICE_AMBASSADOR&&env.MEMBER_BILLING_ENABLED==="true");}
export async function validatePrice(stripe,id,amount){const p=await stripe.prices.retrieve(id);if(!p.active||p.currency!=="jpy"||p.unit_amount!==amount||p.recurring?.interval!=="month"||p.recurring.interval_count!==1)fail("月額料金の決済設定を確認中です。",503,"billing_configuration");return p;}
export async function createCheckout({repo,stripe,env,uid,email,plan,base,now=Date.now()}){
 if(!billingReady(env))fail("月額決済は接続準備中です。",503,"billing_unavailable");
 if(!priceId(env,plan))fail("プランが不正です。");
 await validatePrice(stripe,priceId(env,plan),PLANS[plan].price);
 const key=userKey(uid),nonce=randomUUID();
 const reservation=await repo.atomic(key,s=>{
  const cur=currentPlan(s,now);
  if(cur===plan||(cur==="cocreation"&&plan==="supporter"))fail("契約済みのプラン変更・解約は「契約管理」からお手続きください。",409,"existing_subscription");
  if(s.pendingCheckout&&now-s.pendingCheckout.at<30*60000){
   if(s.pendingCheckout.plan===plan){if(s.pendingCheckout.url)return {url:s.pendingCheckout.url};fail("決済画面を準備しています。しばらくお待ちください。",409);}
   if(!s.pendingCheckout.url)fail("別のプランの決済を処理中です。先の決済画面から戻ってください。",409);
  }
  const memberId=s.memberId||formatMemberId(uid);s.memberId=memberId;
  s.pendingCheckout={nonce,plan,at:now};return {customer:s.customerId,memberId};
 });
 if(reservation.url)return reservation;
 try{
  const memberId=reservation.memberId||formatMemberId(uid),targetPrice=priceId(env,plan);
  let customer=reservation.customer;
  const restricted=env.STRIPE_SECRET_KEY?.startsWith("rk_");
  if(!restricted){
   try{
    if(!customer){customer=(await stripe.customers.create({...(email?{email}:{}),metadata:{uid,memberId}},{idempotencyKey:"member-customer-"+createHash("sha256").update(uid).digest("hex")})).id;await repo.atomic(key,s=>{s.customerId=customer;});}
    // A subscription may already exist even if its webhook has not reached us yet.
    const existing=await stripe.subscriptions.list({customer,status:"all",limit:100});
    if(existing.data.some(s=>["active","trialing","past_due","unpaid","incomplete","paused"].includes(s.status)&&(!s.items?.data?.length||s.items.data.some(i=>i.price?.id===targetPrice))))fail("既存の契約があります。契約管理をご確認ください。",409,"existing_subscription");
   }catch(err){
    if(err.status===409)throw err;
    if(err.statusCode!==403&&err.type!=="StripePermissionError")throw err;
    customer=null;
   }
  }
  const session=await stripe.checkout.sessions.create({mode:"subscription",...(customer?{customer}:email?{customer_email:email}:{}),line_items:[{price:targetPrice,quantity:1}],client_reference_id:uid,subscription_data:{metadata:{uid,memberId,plan}},metadata:{uid,memberId,plan},success_url:base+`/member/?checkout=success&plan=${encodeURIComponent(plan)}&session_id={CHECKOUT_SESSION_ID}#home`,cancel_url:base+"/member/#plans",expires_at:Math.floor(now/1000)+1800},{idempotencyKey:"member-checkout-"+nonce});
  if(!session.url?.startsWith("https://checkout.stripe.com/"))throw Error("Missing hosted checkout URL");
  await repo.atomic(key,s=>{if(s.pendingCheckout?.nonce===nonce)s.pendingCheckout.url=session.url;});return {url:session.url};
 }catch(e){await repo.atomic(key,s=>{if(s.pendingCheckout?.nonce===nonce)delete s.pendingCheckout;});throw e;}
}
export async function applySubscription({repo,stripe,env,id,eventId,eventCreated,now=Date.now()}){
 let sub;try{sub=await stripe.subscriptions.retrieve(id,{expand:["latest_invoice"]});}catch(e){if(e.code==="resource_missing")return;throw e;}
 const uid=sub.metadata?.uid;if(typeof uid!=="string"||!uid||uid.length>128)return;
 const item=sub.items?.data?.[0],price=item?.price,plan=["supporter","cocreation"].find(p=>priceId(env,p)===price?.id);

 const end=Number(item.current_period_end||sub.current_period_end||0)*1000;
 const validPrice=!!plan&&price.currency==="jpy"&&price.unit_amount===PLANS[plan].price&&price.recurring?.interval==="month"&&price.recurring?.interval_count===1&&item.quantity===1;
 const active=validPrice&&sub.status==="active"&&sub.latest_invoice?.status==="paid"&&end>now;
 return repo.atomic(userKey(uid),s=>{
  if(s.billingEvents?.includes(eventId)||eventCreated<(s.billingEventCreated||0))return;
  if(eventCreated===s.billingEventCreated&&s.subscription?.status!=="active"&&active)return;
  s.memberId=s.memberId||sub.metadata?.memberId||formatMemberId(uid);
  s.subscription={id:sub.id,plan:plan||"free",status:active?"active":sub.status==="active"?"unverified":sub.status,paidUntil:active?end:0,cancelAtPeriodEnd:!!sub.cancel_at_period_end};
  s.customerId=typeof sub.customer==="string"?sub.customer:sub.customer.id;
  s.billingEventCreated=eventCreated;s.billingEvents=[...(s.billingEvents||[]).slice(-39),eventId];delete s.pendingCheckout;
 });
}
