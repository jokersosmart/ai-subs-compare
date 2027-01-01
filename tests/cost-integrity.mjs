import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const elements=new Map();
function mock(id,value=''){return {id,value,min:'0',max:'10000',textContent:'—',dataset:{},style:{setProperty(){}},classList:{toggle(){}},events:{},addEventListener(k,fn){this.events[k]=fn;}}}
for(const [,id] of html.matchAll(/id="([^"]+)"/g)) elements.set(id,mock(id));
Object.assign(elements.get('input-hc'),{value:'40',min:'1',max:'5000'});
Object.assign(elements.get('input-req'),{value:'600',min:'0',max:'10000'});
Object.assign(elements.get('slider-hc'),{value:'40',min:'1',max:'500'});
Object.assign(elements.get('slider-req'),{value:'600',min:'0',max:'5000'});
const buttons=[...html.matchAll(/<button[^>]+data-target="([^"]+)"[^>]+data-v="([^"]+)"/g)].map(([,target,v])=>Object.assign(mock('button'),{dataset:{target,v}}));
const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context=vm.createContext({document:{getElementById:id=>elements.get(id)||null,querySelectorAll:()=>buttons}});
vm.runInContext(code,context);
const plans={
"chatgpt":[25,1500,.05],"chatgpt-plus":[20,null,null],"chatgpt-pro100":[100,null,null],"chatgpt-pro200":[200,null,null],
"claude":[25,1500,.05],"claude-pro":[20,null,null],"claude-max5":[100,null,null],"claude-max20":[200,null,null],
"supergrok":[25,null,null],"supergrok-heavy":[250,null,null],"copilot-prop":[39,7000,.01],"copilot-max":[100,20000,.01],
"copilot-b":[19,1900,.01],"copilot-e":[60,3900,.01],"gemini-pro":[20,1000,null],"gemini-ultra5":[100,null,null],"gemini-ultra20":[200,25000,null]
};
const fmt=n=>n===null?'總費未知':'$'+n.toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2});
const cases=[[1,0],[1,1],[1,999],[1,1000],[1,1001],[1,1499],[1,1500],[1,1501],[1,1899],[1,1900],[1,1901],[1,3899],[1,3900],[1,3901],[1,6999],[1,7000],[1,7001],[40,600],[5000,10000]];
const checks=[];
function check(name,test,actual){checks.push({name,pass:test,...(!test?{actual}: {})});}
check('historical note',/<p id="historical-model-note"[^>]*>[\s\S]*?歷史[\s\S]*?單位[\s\S]*?下限/.test(html),null);
check('17 cards, 17 table rows',[...elements.keys()].filter(x=>x.startsWith('card-total-')).length===17&&[...elements.keys()].filter(x=>x.startsWith('t2-total-')).length===17);
const get=id=>elements.get(id).textContent;
for(const [persons,usage] of cases){
 elements.get('input-hc').value=String(persons);
 elements.get('input-hc').events.input();
 elements.get('input-req').value=String(usage);
 elements.get('input-req').events.input();
 for(const [name,[seat,inc,rate]] of Object.entries(plans)){
   const sub=seat*persons,extra=inc===null?null:Math.max(0,usage-inc);
   const over=usage===0||extra===0?0:(rate===null||extra===null?null:Math.round(rate*extra*persons*100)/100);
   const total=over===null?null:sub+over;
   const actual=[get('card-total-'+name),get('t2-total-'+name),get('card-sub-'+name),get('t2-sub-'+name),get('card-over-'+name),get('t2-over-'+name)];
   const expected=[fmt(total),total===null?'總費未知':fmt(total)+'/月',fmt(sub),fmt(sub)+'/月',over===null?'待補':fmt(over),over===null?'未公開':over===0?'$0':fmt(over)+'/月'];
   check(persons+'/'+usage+'/'+name,actual.every((x,i)=>x===expected[i]),{actual,expected});
 }
}
// Limits beyond the UI's historical 10,000 maximum are tested at the pure-calculator
// boundary, not by pretending the UI accepts those values.
for(const [plan,limit,rate,seat] of [["copilotMax",20000,.01,100],["geminiUltra20",25000,null,200]]){
 for(const usage of [limit-1,limit,limit+1]){
   const expectedOver=usage<=limit?0:rate===null?null:rate;
   const expectedTotal=expectedOver===null?null:seat+expectedOver;
   const actual=vm.runInContext(`calc(PLANS[${JSON.stringify(plan)}],1,${usage})`,context);
   check(plan+'/'+usage+'/direct',actual.over===expectedOver&&actual.total===expectedTotal,{actual,expectedOver,expectedTotal});
 }
}
const failed=checks.filter(x=>!x.pass);console.log(JSON.stringify({checks:checks.length,passed:checks.length-failed.length,failed:failed.length,examples:failed.slice(0,8)},null,2));
process.exitCode=failed.length?1:0;
