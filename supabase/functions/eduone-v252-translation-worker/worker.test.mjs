import assert from "node:assert/strict";
import {test} from "node:test";
import {handler} from "./index.ts";
const REF="abcdefghijklmnopqrst", TOKEN="worker-only-token-fixture-with-entropy-123", DB=`https://${REF}.supabase.co`;
const secret={SUPABASE_URL:DB,SUPABASE_SERVICE_ROLE_KEY:"service-role-fixture",EDUONE_V252_WORKER_TOKEN:TOKEN,EDUONE_V252_PROJECT_REF:REF,EDUONE_V252_DEEPL_KEY:"pilot-deepl-fixture:fx"};
const sample=["Suv qanday holatga o‘tadi?","Kondensatsiya","Bug‘lanish","41° 20′ N","H₂O"];
const ru=["Как меняется состояние воды?","Конденсация","Испарение","41° 20′ N","H₂O"];
const en=["How does the state of water change?","Condensation","Evaporation","41° 20′ N","H₂O"];
const req=(method="POST",token=TOKEN)=>new Request("https://worker.example.invalid/",{method,headers:{"x-eduone-v252-token":token}});
const response=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{"content-type":"application/json"}});
const job=(locale,source=sample)=>({job_id:"job-"+locale,claim:"claim-"+locale,locale,source});
function mock(opts={}){
 const calls=[],finishes=[];
 const fetcher=async (url,init)=>{
  const u=new URL(url),body=JSON.parse(init.body);
  calls.push({url,body,authorization:init.headers.authorization,redirect:init.redirect});
  if(u.host===REF+".supabase.co"){
   assert.equal(init.headers.authorization,"Bearer "+secret.SUPABASE_SERVICE_ROLE_KEY);
   if(u.pathname.endsWith("edu_v252_worker_claim"))return response(opts.jobs??[]);
   if(u.pathname.endsWith("edu_v252_worker_finish")){
    finishes.push(body);
    return response(!opts.failFinish);
   }
   assert.fail("Unexpected RPC");
  }
  assert.equal(init.headers.authorization,"DeepL-Auth-Key "+(((Object.hasOwn(opts.env||{},"EDUONE_V252_DEEPL_KEY") ? opts.env.EDUONE_V252_DEEPL_KEY : secret.EDUONE_V252_DEEPL_KEY)||opts.env?.DEEPL_API_KEY)));
  if(opts.provider)return opts.provider(url,body);
  const translated=body.target_lang==="RU"?ru:en;
  return response({translations:translated.slice(0,3).map(t=>({text:`<edu>${t}</edu>`,detected_source_language:"UZ"}))});
 };
 const env=k=>Object.hasOwn(opts.env||{},k)?opts.env[k]:secret[k];
 const run=async (request=req())=>{const r=await handler(request,{env,fetcher});return {status:r.status,data:await r.json()}};
 return {run,calls,finishes,providerCalls:()=>calls.filter(c=>c.url.includes("deepl.com"))};
}
test("POST + token + strict project host; no calls for unauthorized or mismatched deployment",async()=>{
 const m=mock();
 assert.equal((await m.run(req("GET"))).status,405);
 assert.equal((await m.run(req("POST",TOKEN+"!"))).status,401);
 assert.equal(m.calls.length,0);
 for(const url of [DB+"/evil",DB+".example.invalid",DB.replace("https:","http:"),"https://other-project.supabase.co"]){
  const wrong=mock({env:{SUPABASE_URL:url}});
  assert.equal((await wrong.run()).status,503);assert.equal(wrong.calls.length,0);
 }
});
test("empty queue makes no provider calls and does not accept user-directed work",async()=>{
 const m=mock();
 const r=await m.run(new Request("https://worker.invalid/",{method:"POST",headers:{"x-eduone-v252-token":TOKEN},body:JSON.stringify({p_limit:99999,project:"foreign"})}));
 assert.equal(r.status,200);assert.equal(r.data.claimed,0);assert.equal(m.providerCalls().length,0);
 assert.deepEqual(m.calls[0].body,{p_limit:8});
});
test("two locale provider batches, own token only, immutable neutral choices, approved automatically",async()=>{
 const m=mock({jobs:[job("ru"),job("en")]});
 const r=await m.run();
 assert.equal(r.status,200);assert.equal(r.data.approved,2);assert.equal(r.data.provider_calls,2);
 assert.deepEqual(m.finishes.map(x=>[x.p_state,x.p_candidate,x.p_issues]),[["approved",ru,[]],["approved",en,[]]]);
 for(const c of m.providerCalls()){
  assert.equal(c.url,"https://api-free.deepl.com/v2/translate");
  assert.equal(c.body.source_lang,"UZ");
  assert.equal(c.body.model_type,"quality_optimized");
  assert.equal(c.body.tag_handling_version,"v2");
  assert.deepEqual(c.body.text, sample.slice(0,3).map(t=>`<edu>${t}</edu>`));
  assert.equal(c.redirect,"error");
  assert.equal(c.body.context,undefined);
 }
 const summary=JSON.stringify(r.data);
 for(const privateValue of [TOKEN,secret.SUPABASE_SERVICE_ROLE_KEY,sample[0],ru[0],"job-ru","claim-ru"]){assert(!summary.includes(privateValue));}
});
test("same target locale combines multiple groups in one batch and routes Pro key by suffix",async()=>{
 const jobs=[job("ru"),{...job("ru"),job_id:"job-ru-2"}];
 const m=mock({jobs,env:{EDUONE_V252_DEEPL_KEY:"pro-key-fixture"},provider:(url,body)=>{
  assert.equal(url,"https://api.deepl.com/v2/translate");assert.equal(body.text.length,6);
  return response({translations:[...ru.slice(0,3),...ru.slice(0,3)].map(t=>({text:`<edu>${t}</edu>`,detected_source_language:"UZ"}))});
 }});
 assert.equal((await m.run()).data.approved,2);assert.equal(m.providerCalls().length,1);
});
test("addition of condensation answer clue to translated question is blocked",async()=>{
 const m=mock({jobs:[job("ru")],provider:()=>response({translations:["Что происходит при конденсации воды?",...ru.slice(1,3)].map(t=>({text:`<edu>${t}</edu>`,detected_source_language:"UZ"}))})});
 assert.equal((await m.run()).data.pending,1);
 assert.equal(m.finishes[0].p_candidate,null);
 assert(m.finishes[0].p_issues.includes("stem_term_added"));
});
test("source number, coordinate, and chemistry tokens cannot change inside a sentence",async()=>{
 const original=["25 °C da 41° 20′ N hududida H₂O qayerda?",...sample.slice(1)];
 let valid=true;
 const translate=(_,body)=>response({translations:body.text.map((xml,i)=>({
  text:i===0?xml.replace(" da "," в районе ").replace(" hududida "," находится ").replace(" qayerda?"," где?").replace(/25 °C/u,valid?"25 °C":"29 °C"):
    `<edu>${ru[i]}</edu>`,
  detected_source_language:"UZ"
 }))});
 const good=mock({jobs:[job("ru",original)],provider:translate});
 assert.equal((await good.run()).data.approved,1);
 assert(good.finishes[0].p_candidate[0].includes("41° 20′ N"));
 valid=false;
 const changed=mock({jobs:[job("ru",original)],provider:translate});
 assert.equal((await changed.run()).data.pending,1);
 assert.equal(changed.finishes[0].p_candidate,null);
});
test("invalid, partial, stale/mismatched provider output and markup stay out of review queue",async()=>{
 const bad=[
  {translations:[{text:"<edu>Как меняется состояние воды?</edu>"}]},
  {translations:[{text:"<edu>Как меняется состояние воды?</edu>",detected_source_language:"UZ"},{text:"<edu><b>Конденсация</b></edu>",detected_source_language:"UZ"},{text:"<edu>Испарение</edu>",detected_source_language:"UZ"}]},
  {translations:[{text:"<edu>Как меняется состояние воды?</edu>",detected_source_language:"RU"},{text:"<edu>Конденсация</edu>"},{text:"<edu>Испарение</edu>"}]},
  {translations:[{text:"<edu>Как меняется состояние воды?</edu>",detected_source_language:"UZ"},{text:"<edu>Испарение</edu>",detected_source_language:"UZ"},{text:"<edu>Испарение</edu>",detected_source_language:"UZ"}]},
 ];
 for(const payload of bad){
  const m=mock({jobs:[job("ru")],provider:()=>response(payload)});
  assert.equal((await m.run()).data.pending,1);
  assert.equal(m.finishes[0].p_candidate,null);
 }
});
test("5-field requirement rejects partial input, unsupported locale and embedded unsafe payloads",async()=>{
 const m=mock({jobs:[job("ru",sample.slice(0,4)),job("kaa"),job("en",["<b>Qayerda?</b>",...sample.slice(1)])]});
 const r=await m.run();
 assert.equal(r.data.failed,3);assert.equal(r.data.provider_calls,0);
 assert(m.finishes.every(x=>x.p_candidate===null));
});
test("timeout is uncertain, no automatic retry or second provider request",async()=>{
 const m=mock({jobs:[job("ru"),job("en")],provider:()=>{throw new DOMException("provider fixture private message","TimeoutError")}});
 const r=await m.run();
 assert.equal(r.data.uncertain,1);assert.equal(r.data.failed,1);
 assert.equal(r.data.provider_calls,1);
 assert.deepEqual(m.finishes.map(x=>[x.p_state,x.p_issues]),[["uncertain",["provider_request_unknown"]],["failed",["provider_batch_not_sent"]]]);
 assert(!JSON.stringify(r.data).includes("provider fixture"));
});
test("quota and finish persistence errors do not retry",async()=>{
 const m=mock({jobs:[job("ru"),job("en")],provider:()=>response({arbitrary_private:"not disclosed"},456),failFinish:true});
 const r=await m.run();
 assert.equal(r.status,502);assert.equal(r.data.not_saved,2);assert.equal(r.data.provider_calls,1);
 assert.equal(m.finishes.length,2);
 assert(m.finishes[0].p_issues.includes("provider_quota"));
 assert(!JSON.stringify(r.data).includes("arbitrary_private"));
});

test("900-code-point source and candidate limits prevent provider overrun and RPC rejection",async()=>{
 const oversize=mock({jobs:[job("ru",["a".repeat(901),...sample.slice(1)])]});
 assert.equal((await oversize.run()).data.failed,1);assert.equal(oversize.providerCalls().length,0);
 const oversizeResult=mock({jobs:[job("ru")],provider:()=>response({translations:["я".repeat(901),...ru.slice(1,3)].map(t=>({text:`<edu>${t}</edu>`,detected_source_language:"UZ"}))})});
 assert.equal((await oversizeResult.run()).data.pending,1);assert.equal(oversizeResult.finishes[0].p_candidate,null);
});
test("rate limiting requests capped retry; wrong-answer clues and colliding options withheld",async()=>{
 const r=mock({jobs:[job("en")],provider:()=>response({},429)});
 assert.equal((await r.run()).data.pending,1);
 assert.deepEqual(r.finishes[0].p_issues,["provider_rate_limit"]);
 for(const [translated,issue] of [
  [["How does the state of water change? Correct answer: A.", ...en.slice(1,3)],"provider_answer_or_instruction_leak"],
  [[en[0],"Same material","Same material"],"provider_option_collision"]
 ]){
  const m=mock({jobs:[job("en")],provider:()=>response({translations:translated.map(t=>({text:`<edu>${t}</edu>`,detected_source_language:"UZ"}))})});
  assert.equal((await m.run()).data.pending,1);
  assert(m.finishes[0].p_issues.includes(issue));
 }
});

const rangeStem="Tog‘ etagi dengiz sathidan 400–600 m balandlikda bo‘lsa, qaysi balandlik shu oraliqqa kiradi?";
const rangeGroup=[rangeStem,"300 m","650 m","500 m","750 m"];
const actualRange={
 RU:'<edu>Если подножие горы находится на высоте <keep id="0">400</keep>–<keep id="1">600 метров</keep> над уровнем моря, какая высота входит в этот диапазон?</edu>',
 'EN-US':'<edu>If the foot of the mountain is <keep id="0">400</keep>–<keep id="1">600 meters</keep> above sea level, which elevation falls within this range?</edu>'
};
test("real DeepL meter spelling replays with original range and correct above-sea-level meaning",async()=>{
 const x=mock({jobs:[job("ru",rangeGroup),job("en",rangeGroup)],provider:(_u,b)=>{
  assert.equal(b.text.length,1);
  assert.match(b.text[0],/<keep id="0">400<\/keep>–<keep id="1">600 m<\/keep>/);
  return response({translations:[{text:actualRange[b.target_lang],detected_source_language:"UZ"}]});
 }});
 const r=await x.run();
 assert.equal(r.data.approved,2);
 for(const f of x.finishes){
  assert.match(f.p_candidate[0],/400–600 m/);
  assert.match(f.p_candidate[0],/above sea level|над уровнем моря/);
  assert.deepEqual(f.p_candidate.slice(1),rangeGroup.slice(1));
 }
});
test("a changed number, scale, unit language or extra suffix cannot pass the range guard",async()=>{
 for(const bad of ["601 meters","6000 meters","600 kilometres","600 метров","600 meters or more"]){
  const x=mock({jobs:[job("en",rangeGroup)],provider:()=>response({translations:[{text:actualRange["EN-US"].replace("600 meters",bad),detected_source_language:"UZ"}]})});
  const r=await x.run();
  assert.equal(r.data.approved,0,bad); assert.equal(x.finishes[0].p_candidate,null,bad);
 }
});
test("confirmed geography terms and options are stabilized without reordering",async()=>{
 const geological=["Amudaryo va Sirdaryo tarixan qaysi suv havzasiga quyilgan?","Kaspiy dengizi","Balxash ko‘li","Issiqko‘l","Orol dengizi"];
 const input=["Which water basin did the Amu Darya and Syr Darya historically flow into?","Caspian Sea","Balqash Lake","Hot Lake","Sea of the Islands"];
 const rus=["В какой водосборный бассейн исторически впадали Амударья и Сырдарья?","Каспийское море","Озеро Балкаш","Иссык-Куль","Море устных экзаменов"];
 const x=mock({jobs:[job("ru",geological),job("en",geological)],provider:(_u,b)=>response({translations:(b.target_lang==="RU"?rus:input).map(text=>({text:"<edu>"+text+"</edu>",detected_source_language:"UZ"}))})});
 const r=await x.run();assert.equal(r.data.approved,2);
 assert.deepEqual(x.finishes[0].p_candidate,["В какой водоём исторически впадали Амударья и Сырдарья?","Каспийское море","Озеро Балхаш","Иссык-Куль","Аральское море"]);
 assert.deepEqual(x.finishes[1].p_candidate,["Which body of water did the Amu Darya and Syr Darya historically flow into?","Caspian Sea","Lake Balkhash","Issyk-Kul","Aral Sea"]);
});
test("a named option does not bypass a missing or invalid DeepL group",async()=>{
 const input=["Qaysi asbob namlikni o‘lchaydi?","Gigrometr","Barometr","Anemometr","Seysmograf"];
 const items=["Which instrument measures humidity?","Gygrometer","Barometer","Anemometer","Seismograph"];
 const x=mock({jobs:[job("en",input)],provider:()=>response({translations:items.map((s,i)=>({detected_source_language:"UZ",text:i===1?"<bad/>":"<edu>"+s+"</edu>"}))})});
 const r=await x.run();assert.equal(r.data.approved,0);assert.equal(x.finishes[0].p_candidate,null);
});
test("English with partly rewritten Uzbek options is not approved or requeued",async()=>{
 const u=["Qaysi shahar?","Toshkent shahri","Samarqand shahri","Buxoro shahri","Nukus shahri"];
 const examples=[
  ["Which city?","Toshkent shahar","Samarqand shahar","Buxoro shahar","Nukus shahar"],
  ["Which city?","Toshkent","Samarqand","Buxoro","Nukus"],
  ["Which city?","Toshkent shahar area","Samarqand shahar area","Buxoro shahar area","Nukus shahar area"]
 ];
 for(const v of examples){
  const x=mock({jobs:[job("en",u)],provider:()=>response({translations:v.map(text=>({text:"<edu>"+text+"</edu>",detected_source_language:"UZ"}))})});
  const r=await x.run();assert.equal(r.data.approved,0);
  assert.deepEqual([x.finishes[0].p_state,x.finishes[0].p_issues,x.finishes[0].p_candidate],["failed",["provider_target_locale_unconfirmed"],null]);
 }
});
test("negative and positive neutral temperatures stay distinct, equivalent minus glyphs collide",async()=>{
 const stems=["Qaysi harorat mos keladi?","Which temperature is correct?"];
 for(const f of [
  {v:["-5 °C","5 °C","10 °C","15 °C"],expected:1},
  {v:["−5 °C","5 °C","10 °C","15 °C"],expected:1},
  {v:["-5 °C","−5 °C","10 °C","15 °C"],expected:0},
 ]){
  const src=[stems[0],...f.v];
  const x=mock({jobs:[job("en",src)],provider:(_url,b)=>{
   assert.equal(b.text.length,1);
   return response({translations:[{text:"<edu>"+stems[1]+"</edu>",detected_source_language:"UZ"}]});
  }});
  const r=await x.run();assert.equal(r.data.approved,f.expected);
  if(f.expected)assert.deepEqual(x.finishes[0].p_candidate.slice(1),f.v);
  else assert(x.finishes[0].p_issues.includes("provider_option_collision"));
 }
});

test("Existing server-side DeepL secret works for RU and EN if dedicated secret is absent", async()=>{
 const m=mock({jobs:[job("ru"),job("en")],env:{EDUONE_V252_DEEPL_KEY:undefined,DEEPL_API_KEY:"legacy-fixture:fx"}});
 const r=await m.run();
 assert.equal(r.status,200);
 assert.equal(r.data.approved,2);
 assert.equal(r.data.provider_calls,2);
 assert(m.providerCalls().every(x=>x.url==="https://api-free.deepl.com/v2/translate"));
});
test("Dedicated secret wins, and missing both secrets fails closed before any network call",async()=>{
 const preferred=mock({jobs:[job("en")],env:{DEEPL_API_KEY:"unused-legacy-fixture"}});
 assert.equal((await preferred.run()).data.approved,1);
 assert.equal(preferred.providerCalls()[0].authorization,"DeepL-Auth-Key "+secret.EDUONE_V252_DEEPL_KEY);
 const missing=mock({env:{EDUONE_V252_DEEPL_KEY:undefined,DEEPL_API_KEY:undefined}});
 assert.deepEqual(await missing.run(),{status:503,data:{ok:false,code:"worker_configuration"}});
 assert.equal(missing.calls.length,0);
});
