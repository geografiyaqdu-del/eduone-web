// @ts-nocheck
// V252: publish only complete, automatically validated translation groups.
const REVISION = "eduone-v252-auto-4";
const MAX_JOBS = 8;
const MAX_BODY = 120000;
const MAX_SLOT = 900;
const encoder = new TextEncoder();
const json = (body, status=200) => new Response(JSON.stringify(body), {
 status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}
});
const sourceTokens=/(?:https?:\/\/|www\.)[^\s<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|`[^`\n]+`|\$[^$\n]+\$|\b[A-Z0-9]+(?:[_-][A-Z0-9]+)+\b|(?<![\p{L}\p{N}])[\p{L}\d.]+(?:[ ]*[=+−×÷^√<>≤≥*/][ ]*[\p{L}\d.]+)+|\b(?:[A-Z][a-z]?\d*){2,}\b|\d+(?:[.,:/-]\d+)*[%°]?|EduOne|Geografiya Info/gu;
const normalize=s=>s.normalize("NFC").replace(/[ʻʼ‘’`]/g,"'").replace(/\s+/gu," ").trim().toLocaleLowerCase("uz");
const coordinates=/(?<![\p{L}\d])[-+−]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}\s*['′](?:\s*\d{1,2}(?:[.,]\d+)?\s*["″])?)?\s*[NSEWСЮВЗ](?![\p{L}\d])/gu;
const extraNumbers=/(?<![\p{L}\d])(?:(?:[-+−]\s*)?\d+(?:[.,]\d+)?\s*°\s*[CF](?!\p{L})|[-+−]\s*\d+(?:[.,]\d+)?|(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?!\d))/gu;
const scientificInline=/(?<![\p{L}\d])(?:[+−-]?\d+(?:[.,]\d+)?\s*(?:km|cm|mm|m|kg|g|t|ha|hPa|Pa|m\/s)(?:[²³]|\^[23])?|H₂O|CO₂|SO₂|NH₃|H2O|CO2|SO2|NH3|NaCl|pH)(?![\p{L}\d])/gu;
const math=/(?<![\p{L}\d])[-−+]?(?:√\s*)?[\p{L}\d.]+(?:\s*[=+−×÷^<>≤≥*/]\s*[-−+]?(?:√\s*)?[\p{L}\d.]+)+|[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu;
/* Only exact, explicitly language-independent forms can stand in for translations. */
const edu249Identifier=/^(?:[A-D]|[IVXLCDM]{1,6}|ATP|DNA|RNA|NASA|UNESCO|GPS|pH|Cu|Fe|NaCl|H2O|H₂O|CO2|CO₂|SO₂)$/u;
const edu249Num=String.raw`[+\-−]?(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?`;
const edu249Measure=new RegExp(String.raw`^${edu249Num}(?:\s*(?:%|‰|°(?:\s*[CF])?|(?:km|cm|mm|m|kg|g|t|ha|hPa|Pa|m/s)(?:[²³]|\^[23])?))?$`,'u');
const edu249Coordinate=String.raw`[+−-]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}\s*['′](?:\s*\d{1,2}(?:[.,]\d+)?\s*["″])?)?\s*[NSEWСЮВЗ]`;
const edu249CoordinateOnly=new RegExp(String.raw`^${edu249Coordinate}(?:\s*[,;]\s*${edu249Coordinate})?$`,'u');
const edu249Math=/^[0-9A-Za-zπθφλρσΔΩ()+−\-×÷*/=<>≤≥^√. ,₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]+$/u;
function edu249Neutral(source){
 const s=source.trim();
 if(!s||s.length>200)return false;
 if(s==='EduOne'||s==='Geografiya Info'||edu249Identifier.test(s)||edu249Measure.test(s)||edu249CoordinateOnly.test(s))return true;
 if(!edu249Math.test(s)||!/[=+−×÷*\/<>≤≥^√⁰¹²³⁴⁵⁶⁷⁸⁹-]/u.test(s)||!/[\dA-Za-zπθφλρσΔΩ]/u.test(s))return false;
 // Reject ordinary words, adjacent unknown variables, and strings of punctuation.
 const rest=s.replace(/(?<![A-Za-z])(?:sin|cos|tan|ln|log|sqrt)(?=\s*\()/gu,"f");
 return !/[A-Za-z]{2,}/u.test(rest)&&!/^[A-Za-z]\s*[+-]\s*$/u.test(s);
}
const noControls=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
function unsafeText(text){
 return /https?:\/\/|www\.|@|<\s*[!/?]|<\/?[\p{L}][\p{L}\d:-]*(?:\s+[^<>]*)?\/?>/iu.test(text)||noControls.test(text);
}
function literalList(s,pattern){return (s.match(pattern)||[]).sort()}
function sameLiterals(a,b,pattern){return JSON.stringify(literalList(a,pattern))===JSON.stringify(literalList(b,pattern))}
function xmlEscape(s){return s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}
const xmlEntity=/&(amp|lt|gt|quot|apos|#(?:[0-9]{1,7}|x[a-f0-9]{1,6}));/gi;
function xmlDecode(s){
 if(s.replace(xmlEntity,"").includes("&"))return null;
 let valid=true;
 const result=s.replace(xmlEntity,(_,key)=>{
   const named={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
   if(key[0]!=="#"){
    if(!Object.hasOwn(named,key)){valid=false;return ""}
    return named[key];
   }
   const n=key[1]?.toLowerCase()==="x"?parseInt(key.slice(2),16):Number(key.slice(1));
   if(!(n===9||n===10||n===13||n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)&&n!==0xfffe&&n!==0xffff)){valid=false;return ""}
   return String.fromCodePoint(n);
 });
 return valid?result:null;
}
function protectedInput(source){
 // Honor wider coordinate/formula spans before their contained numeric tokens.
 const order=[coordinates,extraNumbers,scientificInline,math,sourceTokens];
 const used=[];
 for(const pattern of order)for(const m of source.matchAll(pattern)){
   const start=m.index,end=start+m[0].length;
   if(used.some(x=>start<x.end&&end>x.start))continue;
   used.push({start,end,text:m[0],rangeMeter:pattern===scientificInline && exactRangeMeter.test(m[0]) && rangeLeftBound.test(source.slice(0,start))});
   if(used.length>1500)return {error:"provider_too_many_protected_tokens"};
 }
 used.sort((x,y)=>x.start-y.start);
 let i=0, xml="", residual="";
 for(const [id,x] of used.entries()){
   const raw=source.slice(i,x.start);
   residual+=raw;
   xml+=xmlEscape(raw)+'<keep id="'+id+'">'+xmlEscape(x.text)+'</keep>';
   i=x.end;
 }
 const tail=source.slice(i);
 return {tokens:used,text:used.length?"<edu>"+xml+xmlEscape(tail)+"</edu>":source,residual:residual+tail};
}

// DeepL can expand the trailing "m" inside an ignored tag. Permit only the
// target-language spelling of that exact unit on the second bound, and then
// restore the original spelling. Numbers, marker order, and other units stay exact.
const exactRangeMeter=/^([+−-]?\d+(?:[.,]\d+)?)([ \u00a0\u202f]+)m$/u;
const rangeLeftBound=/(?<![\p{L}\d])\d+(?:[.,]\d+)?\s*[-–—]\s*$/u;
function sameProtectedContent(value, token, locale) {
 if(value===token.text)return true;
 if(!token.rangeMeter||value===null)return false;
 const bound=exactRangeMeter.exec(token.text)?.[1];
 if(!bound||!value.startsWith(bound))return false;
 const translatedUnit=value.slice(bound.length);
 if(locale==="ru")return /^[ \u00a0\u202f]+(?:м|метр|метра|метров|метрам|метрами|метрах)$/u.test(translatedUnit);
 if(locale==="en")return /^[ \u00a0\u202f]+(?:meter|meters|metre|metres)$/u.test(translatedUnit);
 return false;
}
function fromProtectedXML(raw,tokens,locale){
 const root=/^\s*<edu>([\s\S]*)<\/edu>\s*$/u.exec(raw);
 if(!root)return {error:"provider_xml_missing_root"};
 const inner=root[1], tag=/<keep\s+id\s*=\s*(?:"(\d+)"|'(\d+)')\s*>([^<>]*)<\/keep\s*>/gu;
 const seen=new Set();
 let out="", offset=0;
 for(const m of inner.matchAll(tag)){
   const gap=inner.slice(offset,m.index), id=Number(m[1]??m[2]);
   const decoded=xmlDecode(gap);
   if(/[<>]/u.test(gap)||decoded===null)return {error:"provider_xml_unexpected_markup"};
   if(!Number.isSafeInteger(id)||!tokens[id])return {error:"provider_token_unknown"};
   if(seen.has(id))return {error:"provider_token_duplicate"};
   if(id!==seen.size)return {error:"provider_token_order"};
   if(!sameProtectedContent(xmlDecode(m[3]),tokens[id],locale))return {error:"provider_token_changed"};
   seen.add(id);out+=decoded+tokens[id].text;offset=m.index+m[0].length;
 }
 const tail=inner.slice(offset),decoded=xmlDecode(tail);
 if(/[<>]/u.test(tail)||decoded===null)return {error:"provider_xml_unexpected_markup"};
 if(seen.size!==tokens.length)return {error:"provider_token_missing"};
 return {text:out+decoded};
}

// Conservative lexical protection is a guard, not proof of semantic fidelity.
const terminology = [
 [/kondensats|kondenslan|quyuqlash/iu, /конденсац|конденсир|сжиже/iu, /condens(?:ation|e|ing)|liquef/iu],
 [/bug['‘’ʻʼ]?lan|bug['‘’ʻʼ]?ga ayl/iu,/испарен|испаря|парообраз/iu,/evaporat|vapori[sz]/iu],
 [/sublimats/iu,/сублимац|возгон/iu,/sublimat/iu],
 [/muzla|qotish/iu,/замерза|замёрз|замерз|затвердев/iu,/freez|solidif/iu],
 [/eri(?:sh|ydi|gan)|suyuqla/iu,/плавлен|плавит|таяни|тает/iu,/melt|fusion/iu],
 [/litosfer/iu,/литосфер/iu,/lithospher/iu],
 [/atmosfer/iu,/атмосфер/iu,/atmospher/iu],
 [/gidrosfer/iu,/гидросфер/iu,/hydrospher/iu],
 [/biosfer/iu,/биосфер/iu,/biospher/iu],
 [/meridian/iu,/меридиан/iu,/meridian/iu],
 [/ekvator/iu,/экватор/iu,/equator/iu],
];
const canon = s => s.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(" ") || "";
// Exact short Geography source strings only. Never replace arbitrary substrings or use the answer key.
const geographyGlossary = new Map([
 ["shimoliy tropik",["Северный тропик","Tropic of Cancer"]],
 ["janubiy qutb doirasi",["Южный полярный круг","Antarctic Circle"]],
 ["gigrometr",["Гигрометр","Hygrometer"]],
 ["balxash ko li",["Озеро Балхаш","Lake Balkhash"]],
 ["issiqko l",["Иссык-Куль","Issyk-Kul"]],
 ["orol dengizi",["Аральское море","Aral Sea"]],
 ["kaspiy dengizi",["Каспийское море","Caspian Sea"]],
 ["bosh meridian",["Нулевой меридиан","Prime Meridian"]],
 ["ikkalasi ham aholisiz",["Оба необитаемы.","Both are uninhabited."]],
 ["ikkalasi ham quruqlik qismidir",["Оба представляют собой участки суши.","Both are land areas."]],
 ["bulut hosil bo lib yog in yog ishi mumkin",["Образуется облако, возможны осадки.","A cloud forms, and precipitation may occur."]],
]);
function stabilizeGeography(source,translated,locale){
 const term=geographyGlossary.get(canon(source));
 if(term)return term[locale==="ru"?0:1];
 if(!/suv havzasiga/iu.test(source))return translated;
 return locale==="ru"
  ?translated.replace(/^В какой водосборный бассейн(?=\s)/u,"В какой водоём")
  :translated.replace(/^Which water basin\b/u,"Which body of water");
}
function containsTerm(stem, phrase) {
 const t=canon(phrase);
 return t.length>=5 && (" "+canon(stem)+" ").includes(" "+t+" ");
}
function clueIssues(source, target, locale) {
 const idx=locale==="ru"?1:2;
 const result=new Set();
 for (const pair of terminology) {
  for(let i=0;i<5;i++){
   const orig=pair[0].test(source[i]), translated=pair[idx].test(target[i]);
   if (orig&&!translated) result.add("terminology_changed");
   if (i===0&&!orig&&translated) result.add("stem_term_added");
  }
 }
 for(let i=1;i<5;i++){
  if(!edu249Neutral(source[i])&&containsTerm(target[0],target[i])&&!containsTerm(source[0],source[i]))
   result.add("stem_option_added");
 }
 return [...result].sort();
}
const forbiddenResult=/(?:\b(?:correct answer|answer key|the correct option|choose option|explanation|translator(?:'s)? note)\b|правильн[а-яё]*\s+ответ|пояснени[ея]\s*:|ответ\s*:\s*[A-D]\b)/iu;
const allowedQuizInstruction=/(?:to[’‘'ʻʼ`]?g[’‘'ʻʼ`]?ri\s+javob|javob\s*:\s*[A-D]\b|izoh\s*:)/iu;
function unsafeGroupShape(source,out){
 return out.some((s,i)=>{const limit=Math.max(90,Math.ceil(source[i].length*3.2));return s.length>limit||forbiddenResult.test(s)&&!forbiddenResult.test(source[i])&&!allowedQuizInstruction.test(source[i]);});
}
function shapeGroup(source) {
 return Array.isArray(source) && source.length===5 &&
  source.every(s=>typeof s==="string"&&[...s].length<=MAX_SLOT&&s.trim()&&!unsafeText(s));
}
function rspRetry(state,data){
 // A successful, readable but incomplete response is safe to retry with a cap.
 return state==="failed" && data!==null ? "pending" : state;
}
function prepareGroup(source) {
 if(!shapeGroup(source))return null;
 const entries=source.map((s,i)=>{
  if(i>0&&edu249Neutral(s)) return {neutral:true,text:s,tokens:[]};
  const protectedText=protectedInput(s);
  if(protectedText.error)return null;
  // Use one format for the entire batch, including fields without a protected token.
  return {neutral:false,text:protectedText.tokens.length?protectedText.text:"<edu>"+xmlEscape(s)+"</edu>",tokens:protectedText.tokens};
 });
 return entries.some(e=>!e)?null:entries;
}
function decodeOutput(entry, provider, source, locale) {
 if(!provider || typeof provider.text!=="string" || !provider.text.trim() || provider.text.length>14000)return null;
 const detected=typeof provider.detected_source_language==="string"?provider.detected_source_language.trim().toUpperCase():"";
 if(!/^(?:UZ|UZ[-_](?:LATN|CYRL))$/u.test(detected))return null;
 const extracted=fromProtectedXML(provider.text,entry.tokens,locale);
 if(extracted.error)return null;
 const text=extracted.text.trim();
 if(!text||[...text].length>MAX_SLOT||unsafeText(text)||canon(text)===canon(source)||!sameLiterals(source,text,sourceTokens)||
   !sameLiterals(source,text,coordinates)||!sameLiterals(source,text,extraNumbers)||!sameLiterals(source,text,scientificInline)||!sameLiterals(source,text,math))return null;
 if(locale==="ru"&&!/\p{Script=Cyrillic}/u.test(text))return null;
 if(locale==="en"&&(!/[A-Za-z]/u.test(text)||/\p{Script=Cyrillic}/u.test(protectedInput(text).residual||"")))return null;
 return text;
}
// EN and Uzbek can both use Latin letters. This check supplies positive English
// evidence, while abstaining on unresolved short labels. It is not a semantic model.
const englishFunctionWords=new Set("a an the and are is was were be been being to of in on at as by for from with into through over under before after above below between during toward upon about down up if this that these those it its they their there what which who where when why how some each both either any all no not only more most less than may might can could will would do does did has have had".split(" "));
const englishGeoWords=new Set("north northern south southern east eastern west western hemisphere hemispheres land area areas side sides water sea ocean lake river lakes rivers oceans seas latitude longitude equator meridian tropic circle delta cloud clouds rain storm snow wind winds monsoon mountains mountain mountainside polar continent island mainland air atmosphere surface level elevation range height high low precipitation scale map speed flow climate humidity temperature barometer anemometer hygrometer seismograph condensation evaporation sublimation freezing melting compass pressure density forest desert glacier distance earth lakebed valley coast coastal basin plain plateau waterway slope volcano erosion sediment drainage territory population number value correct answer option gravity mass force cell energy ion solution acid base tectonic geographic geography geology lithosphere hydrosphere biosphere ecosystem atmospheric magnetic oceanic terrestrial".split(" "));
const uzLatin=/\b(?:shahar(?:i|lar[i]?)?|tuman(?:i|lar[i]?)?|viloyat(?:i|lar[i]?)?|daryo(?:si|lar[i]?)?|dengiz(?:i|lar[i]?)?|tog(?:i|lar[i]?)?|suv(?:i|lar[i]?)?|ko[’‘ʻʼ']l(?:i|lar[i]?)?|quruqlik|qaysi|qayerda|qanday|uchun|bilan|nisbatan|bo[’‘ʻʼ']l\p{L}*|ko[’‘ʻʼ']rsat\p{L}*|yog[’‘ʻʼ']in)\b/iu;
const uzCyrillic=/[ўқғҳ]|(?<!\p{L})(?:шаҳар|вилоят|дарё|денгиз|қайси|учун|билан)(?!\p{L})/iu;
function confirmedLocale(source,text,locale){
 if(geographyGlossary.get(canon(source))?.[locale==="ru"?0:1]===text)return true;
 const residual=protectedInput(text).residual||"";
 if(locale==="ru")return /\p{Script=Cyrillic}/u.test(residual)&&!uzCyrillic.test(residual)&&!/[A-Za-z]/u.test(residual);
 if(locale!=="en"||uzLatin.test(text)||/[ʻʼ‘’]l(?:i|ar)?\b/iu.test(text))return false;
 const words=canon(residual).match(/[a-z]+/g)||[];
 const grammar=words.filter(w=>englishFunctionWords.has(w)).length;
 const geo=words.filter(w=>englishGeoWords.has(w)).length;
 if(words.length===1)return geo===1;
 // Proper names may be part of phrases, but a group of names is not language evidence.
 return geo>=1&&(grammar>=1||geo>=2)||grammar>=2&&words.length>=4&&grammar*3>=words.length;
}
function optionKey(s){
 if(edu249Neutral(s))return "neutral:"+normalize(s).replace(/[−–]/gu,"-").replace(/\s+/gu,"");
 const operators=s.normalize("NFC").replace(/−/gu,"-").match(/(?:[+\-±]\s*\d+(?:[.,]\d+)?|[=×÷^≤≥<>√])/gu)||[];
 return canon(s)+"\u0000"+operators.map(v=>v.replace(/\s+/gu,"")).join(" ");
}
async function secretEquals(provided, expected) {
 const p=typeof provided==="string"&&provided.length<=512?provided:"";
 const a=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(p)));
 const b=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(expected)));
 let diff=0;
 for(let i=0;i<a.length;i++) diff|=a[i]^b[i];
 return diff===0 && p.length>=32;
}
async function parseClaim(response) {
 if(!response.ok)return null;
 const rows=await response.json();
 return Array.isArray(rows) && rows.length<=MAX_JOBS?rows:null;
}
const validRef = s=>typeof s==="string"&&s.length>=1&&s.length<=200&&/^[A-Za-z0-9_-]+$/u.test(s);
export async function handler(req, deps={}) {
 const env=deps.env || (k=>Deno.env.get(k));
 const fetcher=deps.fetcher || fetch;
 if(req.method!=="POST")return json({ok:false,code:"method_not_allowed"},405);
 const token=env("EDUONE_V252_WORKER_TOKEN");
 const ref=env("EDUONE_V252_PROJECT_REF");
 const db=env("SUPABASE_URL");
 const service=env("SUPABASE_SERVICE_ROLE_KEY");
 const key=env("EDUONE_V252_DEEPL_KEY")||env("DEEPL_API_KEY");
 if(typeof token!=="string"||token.length<32||token.length>512||typeof ref!=="string"||!/^[a-z0-9]{20}$/u.test(ref)||
    (db!==("https://"+ref+".supabase.co")&&db!==("https://"+ref+".supabase.co/"))||
    typeof service!=="string"||!service||typeof key!=="string"||!key)
  return json({ok:false,code:"worker_configuration"},503);
 if(!await secretEquals(req.headers.get("x-eduone-v252-token"),token))
  return json({ok:false,code:"worker_unauthorized"},401);
 // Scheduler trigger accepts no user-chosen IDs, locale, endpoints, backfill, or provider flags.
 const headers={authorization:"Bearer "+service,apikey:service,"content-type":"application/json"};
 const dbRoot="https://"+ref+".supabase.co/rest/v1/rpc/";
 const rpc=(name,body)=>fetcher(dbRoot+name,{method:"POST",headers,body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(6000)});
 const stats={claimed:0,approved:0,pending:0,failed:0,uncertain:0,not_saved:0,provider_calls:0};
 let jobs;
 try{jobs=await parseClaim(await rpc("edu_v252_worker_claim",{p_limit:MAX_JOBS}));}catch(_){jobs=null}
 if(!jobs)return json({ok:false,code:"claim_unavailable"},503);
 stats.claimed=jobs.length;
 const groups={ru:[],en:[]};
 const finish=async (job,state,candidate,issues)=>{
  try{
   const r=await rpc("edu_v252_worker_finish",{p_job_id:job.job_id,p_claim:job.claim,p_state:state,p_candidate:candidate,p_issues:issues});
   if(!r.ok||await r.json()!==true){stats.not_saved++;return}
   stats[state]++;
  }catch(_){stats.not_saved++;}
 };
 for(const job of jobs){
  if(!job||!validRef(job.job_id)||!validRef(job.claim)){stats.not_saved++;continue}
  if(job.locale!=="ru"&&job.locale!=="en"){
   await finish(job,"failed",null,["invalid_locale"]);continue;
  }
  const entries=prepareGroup(job.source);
  if(!entries){await finish(job,"failed",null,["invalid_source_group"]);continue}
  groups[job.locale].push({job,entries});
 }
 const provider="https://api"+(key.endsWith(":fx")?"-free":"")+".deepl.com/v2/translate";
 let stopped=null;
 for(const locale of ["ru","en"]){
  const groupsInLocale=groups[locale];
  if(!groupsInLocale.length)continue;
  if(stopped){
   // No request is made after a credential, quota, rate-limit, or ambiguous prior failure.
   for(const {job} of groupsInLocale)await finish(job,stopped==="provider_rate_limit"?"pending":"failed",null,["provider_batch_not_sent"]);
   continue;
  }
  const entries=groupsInLocale.flatMap(g=>g.entries.filter(e=>!e.neutral));
  const body=JSON.stringify({
   text:entries.map(e=>e.text),source_lang:"UZ",target_lang:locale==="ru"?"RU":"EN-US",
   model_type:"quality_optimized",tag_handling:"xml",tag_handling_version:"v2",ignore_tags:["keep"],non_splitting_tags:["keep"],preserve_formatting:true
  });
  if(!entries.length||entries.length>50||encoder.encode(body).length>MAX_BODY){
   for(const {job} of groupsInLocale)await finish(job,"failed",null,["provider_batch_limit"]);
   continue;
  }
  let data=null, state="failed", issue="provider_invalid_response";
  try{
   stats.provider_calls++;
   const r=await fetcher(provider,{method:"POST",headers:{authorization:"DeepL-Auth-Key "+key,"content-type":"application/json"},
    body,redirect:"error",signal:AbortSignal.timeout(22000)});
   if(r.ok){
    try{data=await r.json()}catch(_){state="uncertain";issue="provider_response_unreadable";stopped=issue;}
   }else if(r.status>=500||r.status===408){
    state="uncertain";issue="provider_availability_unknown";stopped=issue;
   }else if([401,403,429,456].includes(r.status)){
    issue=r.status===456?"provider_quota":r.status===429?"provider_rate_limit":"provider_auth";if(r.status===429)state="pending";stopped=issue;
   }else{
    issue=r.status===400?"provider_rejected_batch":"provider_rejected_request";
   }
  }catch(_){state="uncertain";issue="provider_request_unknown";stopped=issue;}
  if(!Array.isArray(data?.translations)||data.translations.length!==entries.length){
   for(const {job} of groupsInLocale)await finish(job,rspRetry(state,data),null,[issue]);
   continue;
  }
  let offset=0;
  for(const {job,entries:slots} of groupsInLocale){
   const texts=slots.map((entry,i)=>{
    if(entry.neutral)return entry.text;
    const translated=decodeOutput(entry,data.translations[offset++],job.source[i],locale);
    return translated===null?null:stabilizeGeography(job.source[i],translated,locale);
   });
   if(texts.length!==5||texts.some(t=>typeof t!=="string")){await finish(job,"pending",null,["provider_incomplete_or_invalid_group"]);continue}
   const issues=clueIssues(job.source,texts,locale);
   if(new Set(texts.slice(1).map(optionKey)).size!==4)issues.push("provider_option_collision");
   if(unsafeGroupShape(job.source,texts))issues.push("provider_answer_or_instruction_leak");
   if(issues.length){await finish(job,"pending",null,issues);continue}
   if(texts.some((t,i)=>!slots[i].neutral&&!confirmedLocale(job.source[i],t,locale))){await finish(job,"failed",null,["provider_target_locale_unconfirmed"]);continue}
   await finish(job,"approved",texts,[]);
  }
 }
 return json({ok:stats.not_saved===0,revision:REVISION,...stats},stats.not_saved?502:200);
}
if(typeof Deno!=="undefined")Deno.serve(handler);
